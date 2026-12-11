#!/usr/bin/env node
/**
 * Opsi B: 1-Click Local Transfer Picking Generator (Cross-platform: Linux, Windows, macOS)
 *
 * Reads the latest Ketoko MRT exports directly from ~/Downloads (or --dir):
 *   - Stok Ready Gudang TSGD (Flat Picking Transfer)*.xlsx
 *   - PO Khusus Grup (90 Hari -_ SM 9 Hari)*.xlsx  (auto-detects latest file per branch: TSBJ, TSBS, TSSR, UTM)
 *
 * Output (3 clean sheets, ZERO blank rows, compact 17-column layout):
 *   1. 1_Picking_Siap_Kirim     : Master active table (CEK ULANG at top, then Total Kirim & Ready TSGD DESC).
 *                                 Edit langsung di kolom KUNING (Kirim TSBJ..UTM) jika ingin mengubah jatah.
 *   2. 2_Picking_Gudang_Urut_Rak: Siap cetak untuk gudang, urut Rak TSGD A-Z, otomatis mengikuti editan di Sheet 1.
 *   3. 3_Rekap_Per_Cabang       : Ringkasan SKU & Qty per cabang + audit file sumber.
 *
 * Usage:
 *   npm run transfer:picking
 *   node src/generate-transfer-picking.mjs --dir ~/Downloads --strategy fast-pick
 *   node src/generate-transfer-picking.mjs --strategy cleanup --out output/custom.xlsx
 */

import ExcelJS from 'exceljs';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  ensureDayDirs,
  expandHome,
  getLocalDateStr,
  resolveDatasheetMaster,
  resolveDayPaths,
  resolveSafeOutputPath,
} from './ops-paths.mjs';
import {
  detectSalesAndReturFiles,
  evaluatePeriodGuard,
  loadDatasheetMeta,
  readSalesDetailed,
} from './sales-reader.mjs';
import {
  checkBranchCompleteness,
  checkFileFreshness,
  checkPeriodGuardStrict,
  checkZeroStockFilter,
  enforceGuards,
  selectNewestCandidate,
} from './input-guard.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BRANCHES = ['TSBJ', 'TSBS', 'TSSR', 'UTM'];
const PRIORITY_ORDER = ['UTM', 'TSSR', 'TSBS', 'TSBJ']; // Highest 90H volume first

function parseArgs(argv) {
  const args = {
    date: getLocalDateStr(),
    dir: null,
    out: null,
    overwrite: false,
    force: false,
    strategy: 'fast-pick', // 'fast-pick' (largest stock first) | 'cleanup' (smallest stock first)
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--date' && argv[i + 1]) args.date = argv[++i].trim();
    else if (a === '--dir' && argv[i + 1]) args.dir = path.resolve(expandHome(argv[++i]));
    else if (a === '--out' && argv[i + 1]) args.out = path.resolve(expandHome(argv[++i]));
    else if (a === '--overwrite') args.overwrite = true;
    else if (a === '--force') args.force = true;
    else if (a === '--strategy' && argv[i + 1]) args.strategy = argv[++i];
  }
  return args;
}

function cellVal(cell) {
  let v = cell?.value;
  if (v && typeof v === 'object') {
    if (v.richText) return v.richText.map((t) => t.text).join('');
    if (v.formula !== undefined || v.sharedFormula !== undefined) return v.result;
  }
  return v ?? null;
}

function str(v) {
  return v === null || v === undefined ? '' : String(v).trim();
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function extractRakTsgd(rakFisik) {
  const s = str(rakFisik);
  if (!s) return '';
  const idx = s.toUpperCase().indexOf('TSGD:');
  if (idx === -1) return s;
  const sub = s.slice(idx);
  const sp = sub.indexOf(' ');
  return sp === -1 ? sub.slice(0, 20) : sub.slice(0, sp);
}

async function detectSourceFiles(dir) {
  const entries = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.xlsx') && !f.startsWith('.~lock.') && !f.startsWith('~$'))
    .map((f) => {
      const full = path.join(dir, f);
      const stat = fs.statSync(full);
      return { name: f, path: full, mtimeMs: stat.mtimeMs, mtime: stat.mtime };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs);

  const duplicateWarnings = [];
  const tsgdRes = selectNewestCandidate(
    entries.filter((e) => /stok\s+ready\s+gudang\s+tsgd/i.test(e.name)),
    'Stok Ready TSGD'
  );
  const tsgdFile = tsgdRes.chosen;
  if (!tsgdFile) {
    throw new Error(`Tidak ditemukan file "Stok Ready Gudang TSGD*.xlsx" di ${dir}`);
  }
  if (tsgdRes.warning) duplicateWarnings.push(tsgdRes.warning);

  const poCandidates = entries.filter((e) => /po\s+khusus\s+grup/i.test(e.name));
  const poByBranch = {};
  const poDupCount = {};

  for (const cand of poCandidates) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(cand.path);
    const ws = wb.worksheets[0];
    if (!ws || ws.rowCount < 2) continue;
    const branchCode = str(cellVal(ws.getRow(2).getCell(1))).toUpperCase();
    if (!BRANCHES.includes(branchCode)) continue;
    poDupCount[branchCode] = (poDupCount[branchCode] || 0) + 1;
    if (!poByBranch[branchCode]) {
      poByBranch[branchCode] = cand;
    }
  }
  for (const [br, cnt] of Object.entries(poDupCount)) {
    if (cnt > 1) {
      duplicateWarnings.push(
        `Ditemukan ${cnt} file duplikat PO Khusus Grup cabang ${br} — otomatis pakai yang terbaru: ${poByBranch[br].name}`
      );
    }
  }

  if (Object.keys(poByBranch).length === 0) {
    throw new Error(`Tidak ditemukan file "PO Khusus Grup*.xlsx" yang valid di ${dir}`);
  }

  return { tsgdFile, poByBranch, duplicateWarnings };
}

async function readPoGrup(filePath, expectedBranch, { salesByBranchGrup = null, useNetSales = false } = {}) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(filePath);
  const ws = wb.worksheets[0];
  const needs = new Map();
  let totalRows = 0;
  let zeroStockRows = 0;

  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const cabang = str(cellVal(row.getCell(1))).toUpperCase();
    const grup = str(cellVal(row.getCell(2)));
    const sisaStok = num(cellVal(row.getCell(6)));
    const qtyOrder = num(cellVal(row.getCell(7)));
    if (!grup || cabang !== expectedBranch) continue;

    totalRows++;
    if (sisaStok <= 0) zeroStockRows++;

    let effectiveNeed = qtyOrder;
    if (useNetSales && salesByBranchGrup) {
      const branchSales = salesByBranchGrup.get(`${expectedBranch}::${grup}`) || 0;
      const netSm = Math.ceil((branchSales / 90) * 9);
      effectiveNeed = Math.max(0, netSm - sisaStok);
    }
    if (effectiveNeed <= 0) continue;
    needs.set(grup, (needs.get(grup) || 0) + effectiveNeed);
  }
  return { needs, totalRows, zeroStockRows };
}

async function readStokTsgd(filePath) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(filePath);
  const ws = wb.worksheets[0];
  const items = [];

  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const kode = str(cellVal(row.getCell(1)));
    const nama = str(cellVal(row.getCell(2)));
    const jenis = str(cellVal(row.getCell(3)));
    const sat = str(cellVal(row.getCell(4)));
    const grup = str(cellVal(row.getCell(5)));
    const rakFisik = str(cellVal(row.getCell(6)));
    const ready = num(cellVal(row.getCell(7)));
    if (!kode || ready <= 0) continue;
    items.push({
      kode,
      nama,
      jenis,
      sat,
      grup,
      rakFisik,
      rakTsgd: extractRakTsgd(rakFisik),
      ready,
    });
  }
  return items;
}

function allocateRow(ready, remNeed) {
  const result = { TSBJ: 0, TSBS: 0, TSSR: 0, UTM: 0 };
  const totalNeed = BRANCHES.reduce((s, b) => s + remNeed[b], 0);
  if (ready <= 0 || totalNeed <= 0) {
    return { alloc: result, isConflict: false, isPartialSingle: false };
  }

  const reqBranches = BRANCHES.filter((b) => remNeed[b] > 0);
  if (ready >= totalNeed) {
    for (const b of BRANCHES) result[b] = remNeed[b];
    return { alloc: result, isConflict: false, isPartialSingle: false };
  }

  if (reqBranches.length === 1) {
    result[reqBranches[0]] = Math.min(ready, remNeed[reqBranches[0]]);
    return { alloc: result, isConflict: false, isPartialSingle: true };
  }

  const ranked = [...reqBranches].sort((a, b) => {
    if (remNeed[b] !== remNeed[a]) return remNeed[b] - remNeed[a];
    return PRIORITY_ORDER.indexOf(a) - PRIORITY_ORDER.indexOf(b);
  });

  let stockLeft = ready;
  if (stockLeft >= ranked.length) {
    for (const b of ranked) {
      result[b] = 1;
      stockLeft -= 1;
    }
    for (const b of ranked) {
      if (stockLeft <= 0) break;
      const extra = Math.min(remNeed[b] - result[b], stockLeft);
      if (extra > 0) {
        result[b] += extra;
        stockLeft -= extra;
      }
    }
  } else {
    for (const b of ranked) {
      if (stockLeft <= 0) break;
      result[b] = 1;
      stockLeft -= 1;
    }
  }

  return { alloc: result, isConflict: true, isPartialSingle: false };
}

function computeAllocations(tsgdItems, needsByBranch, strategy) {
  const grupSkuCount = new Map();
  for (const it of tsgdItems) {
    if (it.grup) grupSkuCount.set(it.grup, (grupSkuCount.get(it.grup) || 0) + 1);
  }

  const ordered = [...tsgdItems].sort((a, b) => {
    if (a.grup !== b.grup) return a.grup.localeCompare(b.grup);
    return strategy === 'cleanup' ? a.ready - b.ready : b.ready - a.ready;
  });

  const remainingNeedByGrup = new Map();
  const getRemainingNeed = (grup) => {
    if (!remainingNeedByGrup.has(grup)) {
      const obj = {};
      for (const b of BRANCHES) obj[b] = needsByBranch[b]?.get(grup) || 0;
      remainingNeedByGrup.set(grup, obj);
    }
    return remainingNeedByGrup.get(grup);
  };

  const rows = [];
  for (const it of ordered) {
    if (!it.grup) continue;
    const remNeed = getRemainingNeed(it.grup);
    const snapshotNeed = { ...remNeed };
    const totalNeed = BRANCHES.reduce((s, b) => s + snapshotNeed[b], 0);
    if (totalNeed <= 0) continue;

    const { alloc, isConflict, isPartialSingle } = allocateRow(it.ready, snapshotNeed);
    const totalKirim = BRANCHES.reduce((s, b) => s + alloc[b], 0);
    if (totalKirim <= 0) continue;

    for (const b of BRANCHES) {
      remNeed[b] = Math.max(0, remNeed[b] - alloc[b]);
    }

    const isMultiSku = (grupSkuCount.get(it.grup) || 0) > 1;
    let status = 'SIAP KIRIM (AUTO)';
    if (isConflict) status = 'CEK ULANG - REBUTAN';
    else if (isPartialSingle) status = 'SIAP KIRIM (PARSIAL)';
    else if (isMultiSku) status = 'SIAP KIRIM (MULTI-SKU)';

    rows.push({
      ...it,
      need: snapshotNeed,
      totalNeed,
      kirim: alloc,
      totalKirim,
      sisaTsgd: it.ready - totalKirim,
      status,
      isConflict,
      isMultiSku,
    });
  }

  // Review order: CEK ULANG at top, then Total Kirim DESC, then Ready TSGD DESC
  rows.sort((a, b) => {
    if (a.isConflict !== b.isConflict) return a.isConflict ? -1 : 1;
    if (b.totalKirim !== a.totalKirim) return b.totalKirim - a.totalKirim;
    if (b.ready !== a.ready) return b.ready - a.ready;
    return a.rakTsgd.localeCompare(b.rakTsgd);
  });

  return rows;
}

const FONT_HEADER = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
const FONT_BANNER = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1F3864' } };
const FILL_BANNER = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9E1F2' } };
const FILL_DARK = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E78' } };
const FILL_BLUE = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2F5597' } };
const FILL_YELLOW_HDR = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFBF9000' } };
const FILL_GREEN_HDR = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF375623' } };
const FILL_KIRIM = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF2CC' } };
const FILL_FINAL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2EFDA' } };
const FILL_CONFLICT = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFEB9C' } };
const BORDER_THIN = {
  top: { style: 'thin', color: { argb: 'FFD9D9D9' } },
  left: { style: 'thin', color: { argb: 'FFD9D9D9' } },
  bottom: { style: 'thin', color: { argb: 'FFD9D9D9' } },
  right: { style: 'thin', color: { argb: 'FFD9D9D9' } },
};

function addBanner(ws, colCount, text, fill = FILL_BANNER) {
  ws.mergeCells(1, 1, 1, colCount);
  const c = ws.getCell(1, 1);
  c.value = text;
  c.font = FONT_BANNER;
  c.fill = fill;
  c.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
  ws.getRow(1).height = 30;
}

function styleHeaders(ws, rowIdx, headers, fills) {
  const row = ws.getRow(rowIdx);
  row.height = 28;
  headers.forEach((h, i) => {
    const c = row.getCell(i + 1);
    c.value = h;
    c.font = FONT_HEADER;
    c.fill = fills ? fills[i] : FILL_DARK;
    c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    c.border = BORDER_THIN;
  });
}

async function writeOutputWorkbook(outPath, rows, meta) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Ketoko Purchasing Intelligence (Opsi B Generator)';
  wb.created = new Date();
  wb.calcProperties = { fullCalcOnLoad: true };

  const conflictCount = rows.filter((r) => r.isConflict).length;
  const mainEndRow = Math.max(4, 3 + rows.length);

  // =========================================================================
  // SHEET 1: 1_Picking_Siap_Kirim (Ringkas 17 kolom, langsung edit di kuning!)
  // =========================================================================
  const s1 = wb.addWorksheet('1_Picking_Siap_Kirim', {
    views: [{ state: 'frozen', xSplit: 5, ySplit: 3 }],
  });
  addBanner(
    s1,
    17,
    `PICKING LIST AKTIF (${rows.length} SKU, 0 BARIS KOSONG | ${conflictCount} CEK ULANG di paling atas | Strategi: ${meta.strategy.toUpperCase()}): Kolom KUNING (K..N) sudah terisi rekomendasi — tinggal timpa langsung jika mau ubah jatah. Sheet 2 (Urut Rak) & Sheet 3 (Rekap) otomatis ikut berubah.`
  );
  styleHeaders(
    s1,
    3,
    [
      'Rak TSGD', 'Kode Item', 'Nama Item', 'Nama Grup', 'Ready TSGD',
      'Butuh TSBJ', 'Butuh TSBS', 'Butuh TSSR', 'Butuh UTM', 'Total Butuh',
      'Kirim TSBJ', 'Kirim TSBS', 'Kirim TSSR', 'Kirim UTM',
      'Total Kirim', 'Sisa TSGD', 'Status Alokasi',
    ],
    [
      FILL_DARK, FILL_DARK, FILL_DARK, FILL_DARK, FILL_DARK,
      FILL_BLUE, FILL_BLUE, FILL_BLUE, FILL_BLUE, FILL_BLUE,
      FILL_YELLOW_HDR, FILL_YELLOW_HDR, FILL_YELLOW_HDR, FILL_YELLOW_HDR,
      FILL_GREEN_HDR, FILL_DARK, FILL_DARK,
    ]
  );
  [14, 13, 36, 36, 10, 10, 10, 10, 10, 11, 10, 10, 10, 10, 11, 10, 24].forEach(
    (w, i) => (s1.getColumn(i + 1).width = w)
  );

  rows.forEach((item, idx) => {
    const r = 4 + idx;
    const row = s1.getRow(r);
    row.getCell(1).value = item.rakTsgd;
    row.getCell(2).value = item.kode;
    row.getCell(3).value = item.nama;
    row.getCell(4).value = item.grup;
    row.getCell(5).value = item.ready;

    row.getCell(6).value = item.need.TSBJ;
    row.getCell(7).value = item.need.TSBS;
    row.getCell(8).value = item.need.TSSR;
    row.getCell(9).value = item.need.UTM;
    row.getCell(10).value = { formula: `SUM(F${r}:I${r})`, result: item.totalNeed };

    // K..N (11..14): Direct editable Kirim cells pre-filled with recommendation
    row.getCell(11).value = item.kirim.TSBJ;
    row.getCell(12).value = item.kirim.TSBS;
    row.getCell(13).value = item.kirim.TSSR;
    row.getCell(14).value = item.kirim.UTM;

    row.getCell(15).value = { formula: `SUM(K${r}:N${r})`, result: item.totalKirim };
    row.getCell(16).value = { formula: `E${r}-O${r}`, result: item.sisaTsgd };
    row.getCell(17).value = {
      formula: `IF(O${r}>E${r},"MELEBIHI STOK TSGD!","${item.status}")`,
      result: item.status,
    };

    for (let c = 1; c <= 17; c++) {
      const cell = row.getCell(c);
      cell.border = BORDER_THIN;
      if (c >= 5 && c <= 16) cell.numFmt = '#,##0';
      if (c >= 11 && c <= 14) cell.fill = FILL_KIRIM;
      if (c === 15) cell.fill = FILL_FINAL;
      if (c === 17 && item.isConflict) {
        cell.fill = FILL_CONFLICT;
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF9C6500' } };
      }
    }
  });

  s1.autoFilter = { from: { row: 3, column: 1 }, to: { row: mainEndRow, column: 17 } };
  s1.addConditionalFormatting({
    ref: `Q4:Q${mainEndRow}`,
    rules: [
      {
        type: 'containsText',
        operator: 'containsText',
        text: 'MELEBIHI',
        style: {
          fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFFFC7CE' } },
          font: { color: { argb: 'FF9C0006' }, bold: true },
        },
      },
      {
        type: 'containsText',
        operator: 'containsText',
        text: 'CEK ULANG',
        style: {
          fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFFFEB9C' } },
          font: { color: { argb: 'FF9C6500' }, bold: true },
        },
      },
      {
        type: 'containsText',
        operator: 'containsText',
        text: 'SIAP KIRIM',
        style: {
          fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFC6EFCE' } },
          font: { color: { argb: 'FF006100' }, bold: true },
        },
      },
    ],
  });

  // =========================================================================
  // SHEET 2: 2_Picking_Gudang_Urut_Rak (Siap cetak, synced via INDEX/MATCH)
  // =========================================================================
  const s2 = wb.addWorksheet('2_Picking_Gudang_Urut_Rak', {
    views: [{ state: 'frozen', xSplit: 3, ySplit: 3 }],
  });
  addBanner(
    s2,
    12,
    'PICKING LIST GUDANG TSGD (URUT RAK A-Z, SIAP CETAK): Otomatis mengikuti angka Kirim di Sheet "1_Picking_Siap_Kirim".'
  );
  styleHeaders(
    s2,
    3,
    [
      'Rak TSGD', 'Kode Item', 'Nama Item', 'Ready TSGD',
      'Kirim TSBJ', 'Kirim TSBS', 'Kirim TSSR', 'Kirim UTM',
      'Total Ambil', 'Sisa Rak', 'Status', 'Cek Fisik',
    ],
    [
      FILL_DARK, FILL_DARK, FILL_DARK, FILL_DARK,
      FILL_GREEN_HDR, FILL_GREEN_HDR, FILL_GREEN_HDR, FILL_GREEN_HDR,
      FILL_GREEN_HDR, FILL_DARK, FILL_DARK, FILL_BLUE,
    ]
  );
  [14, 13, 40, 10, 11, 11, 11, 11, 11, 10, 22, 12].forEach((w, i) => (s2.getColumn(i + 1).width = w));

  const sortedByRak = [...rows].sort((a, b) => {
    const ra = a.rakTsgd || 'ZZZZ';
    const rb = b.rakTsgd || 'ZZZZ';
    if (ra !== rb) return ra.localeCompare(rb);
    return a.nama.localeCompare(b.nama);
  });

  sortedByRak.forEach((item, idx) => {
    const r = 4 + idx;
    const row = s2.getRow(r);
    const matchExpr = `MATCH(B${r},'1_Picking_Siap_Kirim'!$B$4:$B$${mainEndRow},0)`;
    row.getCell(1).value = item.rakTsgd || '(Tanpa Rak)';
    row.getCell(2).value = item.kode;
    row.getCell(3).value = item.nama;
    row.getCell(4).value = item.ready;
    row.getCell(5).value = {
      formula: `INDEX('1_Picking_Siap_Kirim'!$K$4:$K$${mainEndRow},${matchExpr})`,
      result: item.kirim.TSBJ,
    };
    row.getCell(6).value = {
      formula: `INDEX('1_Picking_Siap_Kirim'!$L$4:$L$${mainEndRow},${matchExpr})`,
      result: item.kirim.TSBS,
    };
    row.getCell(7).value = {
      formula: `INDEX('1_Picking_Siap_Kirim'!$M$4:$M$${mainEndRow},${matchExpr})`,
      result: item.kirim.TSSR,
    };
    row.getCell(8).value = {
      formula: `INDEX('1_Picking_Siap_Kirim'!$N$4:$N$${mainEndRow},${matchExpr})`,
      result: item.kirim.UTM,
    };
    row.getCell(9).value = { formula: `SUM(E${r}:H${r})`, result: item.totalKirim };
    row.getCell(10).value = { formula: `D${r}-I${r}`, result: item.sisaTsgd };
    row.getCell(11).value = {
      formula: `INDEX('1_Picking_Siap_Kirim'!$Q$4:$Q$${mainEndRow},${matchExpr})`,
      result: item.status,
    };
    row.getCell(12).value = '[   ]';
    for (let c = 1; c <= 12; c++) {
      const cell = row.getCell(c);
      cell.border = BORDER_THIN;
      if (c >= 4 && c <= 10) cell.numFmt = '#,##0';
      if (c >= 5 && c <= 9) cell.fill = FILL_FINAL;
      if (c === 12) cell.alignment = { horizontal: 'center' };
    }
  });

  // =========================================================================
  // SHEET 3: 3_Rekap_Per_Cabang
  // =========================================================================
  const s3 = wb.addWorksheet('3_Rekap_Per_Cabang');
  addBanner(s3, 3, 'REKAP TRANSFER TSGD PER CABANG + AUDIT FILE SUMBER');
  styleHeaders(s3, 3, ['Cabang Tujuan', 'Jumlah SKU Dikirim', 'Total Qty Dikirim']);
  [28, 22, 54].forEach((w, i) => (s3.getColumn(i + 1).width = w));

  const cols = [
    ['TSBJ', 'K'],
    ['TSBS', 'L'],
    ['TSSR', 'M'],
    ['UTM', 'N'],
  ];
  let gtSku = 0;
  let gtQty = 0;
  cols.forEach(([br, col], idx) => {
    const r = 4 + idx;
    const skuCount = rows.filter((x) => x.kirim[br] > 0).length;
    const qtySum = rows.reduce((s, x) => s + x.kirim[br], 0);
    gtSku += skuCount;
    gtQty += qtySum;
    const row = s3.getRow(r);
    row.getCell(1).value = br;
    row.getCell(2).value = {
      formula: `COUNTIF('1_Picking_Siap_Kirim'!$${col}$4:$${col}$${mainEndRow},">0")`,
      result: skuCount,
    };
    row.getCell(3).value = {
      formula: `SUM('1_Picking_Siap_Kirim'!$${col}$4:$${col}$${mainEndRow})`,
      result: qtySum,
    };
    row.getCell(2).numFmt = '#,##0';
    row.getCell(3).numFmt = '#,##0';
    for (let c = 1; c <= 3; c++) row.getCell(c).border = BORDER_THIN;
  });

  const gt = s3.getRow(8);
  gt.getCell(1).value = 'GRAND TOTAL';
  gt.getCell(2).value = { formula: 'SUM(B4:B7)', result: gtSku };
  gt.getCell(3).value = { formula: 'SUM(C4:C7)', result: gtQty };
  for (let c = 1; c <= 3; c++) {
    gt.getCell(c).font = { name: 'Calibri', size: 10, bold: true };
    gt.getCell(c).fill = FILL_FINAL;
    gt.getCell(c).border = BORDER_THIN;
  }
  gt.getCell(2).numFmt = '#,##0';
  gt.getCell(3).numFmt = '#,##0';

  styleHeaders(s3, 11, ['Sumber Data', 'Waktu File', 'Nama File yang Dipakai']);
  const auditItems = [
    [
      'Mode Velocity',
      meta.salesFile ? 'NET SALES PER CABANG' : 'MUTASI KELUAR',
      meta.salesFile
        ? `${meta.salesFile.name} [${meta.salesPeriod?.label || ''}]`
        : 'Pakai PO Khusus Grup (opsional: taruh Laporan Jual Per Item Per Gudang di input/)',
    ],
    ['Stok Ready TSGD', meta.tsgdFile.mtime.toLocaleString('id-ID'), meta.tsgdFile.name],
    ...BRANCHES.map((b) => [
      `PO Khusus Grup (${b})`,
      meta.poByBranch[b] ? meta.poByBranch[b].mtime.toLocaleString('id-ID') : 'TIDAK DITEMUKAN',
      meta.poByBranch[b] ? meta.poByBranch[b].name : '-',
    ]),
  ];
  auditItems.forEach((vals, idx) => {
    const row = s3.getRow(12 + idx);
    vals.forEach((v, i) => {
      row.getCell(i + 1).value = v;
      row.getCell(i + 1).border = BORDER_THIN;
    });
  });

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  await wb.xlsx.writeFile(outPath);
}

async function main() {
  const args = parseArgs(process.argv);
  const dayPaths = args.dir ? resolveDayPaths(args.date) : ensureDayDirs(args.date);
  const inputDir = args.dir || dayPaths.inputDir;
  if (!fs.existsSync(inputDir)) {
    throw new Error(
      `Folder input tidak ditemukan: ${inputDir}\n` +
        `Taruh file export Ketoko hari ini di folder tersebut lalu jalankan ulang perintah.`
    );
  }
  const { tsgdFile, poByBranch, duplicateWarnings } = await detectSourceFiles(inputDir);
  const { salesFile } = await detectSalesAndReturFiles(inputDir);
  const salesPeriod = salesFile ? evaluatePeriodGuard(salesFile.periodeText, 90) : null;

  let salesByBranchGrup = null;
  const useNetSales = Boolean(salesFile);
  if (useNetSales) {
    const masterPath = resolveDatasheetMaster({ inputDir });
    const masterByKode = await loadDatasheetMeta(masterPath);
    const salesData = await readSalesDetailed(salesFile.path, masterByKode);
    salesByBranchGrup = salesData.byBranchGrup;
  }

  console.log('=== FILE SUMBER TERDETEKSI OTOMATIS ===');
  console.log(`  Dir   : ${inputDir}`);
  console.log(`  TSGD  : ${tsgdFile.name}`);
  console.log(
    `  Sales : ${salesFile ? `${salesFile.name} [MODE NET SALES AKTIF! ${salesPeriod.label}]` : '(opsional, pakai Mutasi Keluar)'}`
  );

  const needsByBranch = {};
  const branchStats = [];
  for (const b of BRANCHES) {
    if (poByBranch[b]) {
      console.log(`  ${b.padEnd(5)} : ${poByBranch[b].name}`);
      const res = await readPoGrup(poByBranch[b].path, b, { salesByBranchGrup, useNetSales });
      needsByBranch[b] = res.needs;
      branchStats.push({ branch: b, fileName: poByBranch[b].name, totalRows: res.totalRows, zeroStockRows: res.zeroStockRows });
    } else {
      console.log(`  ${b.padEnd(5)} : (tidak ditemukan)`);
      needsByBranch[b] = new Map();
    }
  }

  // === GUARDRAILS KEAMANAN DATA (FAIL-CLOSED) ===
  const guardErrors = [];
  const guardWarnings = [...(duplicateWarnings || [])];

  const branchCheck = checkBranchCompleteness(poByBranch, BRANCHES, 'PO Khusus Grup');
  if (!branchCheck.ok) guardErrors.push(branchCheck.message);

  const zeroCheck = checkZeroStockFilter(branchStats, 'PO Khusus Grup');
  if (!zeroCheck.ok) guardErrors.push(...zeroCheck.messages);

  if (salesPeriod) {
    const pCheck = checkPeriodGuardStrict(salesPeriod, 90, 'Laporan Jual Per Item');
    if (!pCheck.ok) {
      if (pCheck.blocking) guardErrors.push(pCheck.message);
      else guardWarnings.push(pCheck.message);
    }
  }

  for (const [lbl, fi] of [
    ['Stok Ready TSGD', tsgdFile],
    ['Laporan Jual', salesFile],
    ...BRANCHES.map((b) => [`PO Khusus Grup ${b}`, poByBranch[b]]),
  ]) {
    const w = checkFileFreshness(fi, args.date, lbl, 1);
    if (w) guardWarnings.push(w);
  }

  enforceGuards({ errors: guardErrors, warnings: guardWarnings, force: args.force });

  const tsgdItems = await readStokTsgd(tsgdFile.path);
  const rows = computeAllocations(tsgdItems, needsByBranch, args.strategy);

  const rawOutPath = args.out || path.join(dayPaths.outputDirs.transfer, `01_Transfer_${args.date}.xlsx`);
  const outPath = resolveSafeOutputPath(rawOutPath, args.overwrite);

  await writeOutputWorkbook(outPath, rows, {
    strategy: args.strategy,
    tsgdFile,
    poByBranch,
    salesFile,
    salesPeriod,
  });

  const statusCounts = {};
  for (const r of rows) statusCounts[r.status] = (statusCounts[r.status] || 0) + 1;
  const qtyByBranch = {};
  for (const b of BRANCHES) qtyByBranch[b] = rows.reduce((s, r) => s + r.kirim[b], 0);
  const totalQty = BRANCHES.reduce((s, b) => s + qtyByBranch[b], 0);

  console.log('\n=== RINGKASAN HASIL ALOKASI ===');
  console.log(`  Strategi      : ${args.strategy}`);
  console.log(`  SKU Aktif     : ${rows.length} SKU (0 baris kosong)`);
  console.log(`  Status        :`, statusCounts);
  console.log(`  Qty per Cabang:`, qtyByBranch, `| TOTAL = ${totalQty} pcs`);
  console.log(`  Output File   : ${outPath}`);
}

main().catch((err) => {
  console.error('ERROR:', err.message);
  process.exit(1);
});
