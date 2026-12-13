#!/usr/bin/env node
/**
 * Opsi B: 1-Click Local Transfer Picking Generator (Cross-platform: Linux, Windows, macOS)
 *
 * Terintegrasi penuh dengan standar Ketoko_Ops:
 *   - Input default : ~/Downloads/Ketoko_Ops/<YYYY-MM-DD>/input/
 *   - Output default: ~/Downloads/Ketoko_Ops/<YYYY-MM-DD>/output/01_transfer/01_Transfer_<YYYY-MM-DD>.xlsx
 *   - Auto-arsip    : versi sebelumnya otomatis pindah ke output/_history/ (kecuali --overwrite)
 *   - Guardrails    : fail-closed (kelengkapan 4 cabang, lupa Tampil stok Nol, period guard 90H, freshness)
 *   - Mode Velocity : otomatis pakai NET SALES PER CABANG jika Laporan Jual Per Item Per Gudang ada di input/
 *
 * UI/UX Features:
 *   - 2-Row Grouped Header dengan kode cabang singkat (GD, BJ, BS, SR, UT)
 *   - Kolom Stok Cabang (Sisa Stok) + alert merah tebal untuk stok 0 (stockout)
 *   - Prioritas rebutan: Stok Cabang 0 dulu -> Butuh terbesar -> Volume (UTM > TSSR > TSBS > TSBJ)
 *   - Rak & Nama Grup disembunyikan secara default (unhide kapan saja)
 *   - Zebra striping, 0 tampil "-", garis pemisah blok vertikal, Print Setup Landscape Fit-1-Page
 */

import ExcelJS from 'exceljs';
import fs from 'fs';
import path from 'path';
import {
  ensureDayDirs,
  expandHome,
  getLocalDateStr,
  resolveDatasheetMaster,
  resolveDayPaths,
  writeWorkbookAtomically,
} from './ops-paths.mjs';
import {
  detectSalesAndReturFiles,
  evaluatePeriodGuard,
  loadDatasheetMeta,
  parseNum,
  readSalesDetailed,
} from './sales-reader.mjs';
import {
  checkBranchCompleteness,
  checkFileFreshness,
  checkPeriodGuardStrict,
  checkSalesPerGudangFormat,
  checkZeroStockFilter,
  enforceGuards,
  selectNewestCandidate,
} from './input-guard.mjs';

const BRANCHES = ['TSBJ', 'TSBS', 'TSSR', 'UTM'];
const SHORT_LABEL = { TSBJ: 'BJ', TSBS: 'BS', TSSR: 'SR', UTM: 'UT' };
const PRIORITY_ORDER = ['UTM', 'TSSR', 'TSBS', 'TSBJ'];

function parseArgs(argv) {
  const args = {
    date: getLocalDateStr(),
    dir: null,
    out: null,
    overwrite: false,
    force: false,
    periode: 90,
    sm: 9,
    strategy: 'fast-pick', // 'fast-pick' | 'cleanup'
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--date' && argv[i + 1]) args.date = argv[++i].trim();
    else if (a === '--dir' && argv[i + 1]) args.dir = path.resolve(expandHome(argv[++i]));
    else if (a === '--out' && argv[i + 1]) args.out = path.resolve(expandHome(argv[++i]));
    else if (a === '--overwrite') args.overwrite = true;
    else if (a === '--force') args.force = true;
    else if (a === '--periode' && argv[i + 1]) args.periode = Math.max(1, Number(argv[++i]) || 90);
    else if (a === '--sm' && argv[i + 1]) args.sm = Math.max(1, Number(argv[++i]) || 9);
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
  return parseNum(v);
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
    .filter((f) => f.toLowerCase().endsWith('.xlsx') && !f.startsWith('.~lock.') && !f.startsWith('~$'))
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

async function readPoGrup(filePath, expectedBranch, { salesByBranchGrup = null, useNetSales = false, periode = 90, sm = 9 } = {}) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(filePath);
  const ws = wb.worksheets[0];
  const needs = new Map();
  const stocks = new Map();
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
    stocks.set(grup, (stocks.get(grup) || 0) + sisaStok);

    let effectiveNeed = qtyOrder;
    if (useNetSales && salesByBranchGrup) {
      const branchSales = salesByBranchGrup.get(`${expectedBranch}::${grup}`) || 0;
      const netSm = Math.ceil((branchSales / periode) * sm);
      effectiveNeed = Math.max(0, netSm - sisaStok);
    }
    if (effectiveNeed <= 0) continue;
    needs.set(grup, (needs.get(grup) || 0) + effectiveNeed);
  }
  return { needs, stocks, totalRows, zeroStockRows };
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

export function allocateRow(ready, remNeed, branchStock) {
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

  // Conflict among >= 2 branches:
  // Priority: 1) Stockout (branchStock === 0) first, 2) Highest need DESC, 3) Volume order (UTM > TSSR > TSBS > TSBJ)
  const ranked = [...reqBranches].sort((a, b) => {
    const aZero = branchStock[a] === 0 ? 0 : 1;
    const bZero = branchStock[b] === 0 ? 0 : 1;
    if (aZero !== bZero) return aZero - bZero;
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

export function computeAllocations(tsgdItems, needsByBranch, stocksByBranch, strategy) {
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

    const branchStock = {};
    for (const b of BRANCHES) {
      branchStock[b] = stocksByBranch[b]?.has(it.grup) ? stocksByBranch[b].get(it.grup) : null;
    }

    const { alloc, isConflict, isPartialSingle } = allocateRow(it.ready, snapshotNeed, branchStock);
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
      branchStock,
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

  // Default sort: Nama Item (A-Z)
  rows.sort((a, b) => a.nama.localeCompare(b.nama));

  return rows;
}

// =========================================================================
// UI/UX Styling Constants (Best Practice Visual Hierarchy)
// =========================================================================
const FONT_BASE = { name: 'Calibri', size: 10, color: { argb: 'FF1E293B' } };
const FONT_BOLD = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
const FONT_HDR = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
const FONT_SUBHDR = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FFFFFFFF' } };
const FONT_BANNER = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1E3A5F' } };
const FONT_STOCKOUT = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFC00000' } };
const FONT_MUTED = { name: 'Calibri', size: 10, color: { argb: 'FF94A3B8' } };

const FILL_BANNER = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
const FILL_NAVY = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A5F' } };
const FILL_SLATE = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF475569' } };
const FILL_BLUE = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };
const FILL_AMBER = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFB45309' } };
const FILL_GREEN = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF15803D' } };

const FILL_ZEBRA = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
const FILL_WHITE = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFFFF' } };
const FILL_KIRIM_EVEN = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFBEB' } };
const FILL_KIRIM_ODD = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
const FILL_TOTAL_EVEN = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0FDF4' } };
const FILL_TOTAL_ODD = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCFCE7' } };
const FILL_CONFLICT = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFEDD5' } };

const THIN_GRAY = { style: 'thin', color: { argb: 'FFE2E8F0' } };
const MED_DIVIDER = { style: 'medium', color: { argb: 'FF94A3B8' } };
const NUM_FMT_DASH = '#,##0;-#,##0;"-"';
const NUM_FMT_INT = '#,##0';

function cellBorder(isLeftDivider = false, isRightDivider = false) {
  return {
    top: THIN_GRAY,
    bottom: THIN_GRAY,
    left: isLeftDivider ? MED_DIVIDER : THIN_GRAY,
    right: isRightDivider ? MED_DIVIDER : THIN_GRAY,
  };
}

function addBanner(ws, colCount, text) {
  ws.mergeCells(1, 1, 1, colCount);
  const c = ws.getCell(1, 1);
  c.value = text;
  c.font = FONT_BANNER;
  c.fill = FILL_BANNER;
  c.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
  ws.getRow(1).height = 28;
  ws.getRow(2).height = 6;
}

function applyPrintSetup(ws, repeatRows = '1:4') {
  ws.pageSetup = {
    orientation: 'landscape',
    paperSize: 9, // A4
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    printTitlesRow: repeatRows,
    margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
  };
}

async function writeOutputWorkbook(outPath, rows, meta) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Ketoko Purchasing Intelligence (Opsi B Generator)';
  wb.created = new Date();
  wb.calcProperties = { fullCalcOnLoad: true };

  const conflictCount = rows.filter((r) => r.isConflict).length;
  const startRow = 5;
  const mainEndRow = Math.max(startRow, startRow + rows.length - 1);
  const modeLabel = meta.salesFile ? 'NET SALES' : 'MUTASI KELUAR';

  // =========================================================================
  // SHEET 1: 1_Picking_Siap_Kirim (2-Row Grouped Header, Compact, Stockout Alert)
  // =========================================================================
  const s1 = wb.addWorksheet('1_Picking_Siap_Kirim', {
    views: [{ state: 'frozen', xSplit: 5, ySplit: 4 }],
  });
  addBanner(
    s1,
    21,
    `PICKING TRANSFER GD -> CABANG (${rows.length} SKU | ${conflictCount} CEK ULANG | Urut: Nama Produk A-Z | Mode: ${modeLabel} | Strategi: ${meta.strategy.toUpperCase()}): Edit langsung di blok KUNING (KIRIM). Angka MERAH di Stok Cabang = stok cabang 0 (kosong). Kolom Rak & Nama Grup di-hide.`
  );

  const r3 = s1.getRow(3);
  r3.height = 20;
  const groups = [
    { from: 1, to: 4, label: 'IDENTITAS ITEM', fill: FILL_NAVY },
    { from: 5, to: 5, label: 'GD', fill: FILL_NAVY },
    { from: 6, to: 9, label: 'STOK CABANG', fill: FILL_SLATE },
    { from: 10, to: 14, label: 'BUTUH (PO)', fill: FILL_BLUE },
    { from: 15, to: 18, label: 'KIRIM (EDIT)', fill: FILL_AMBER },
    { from: 19, to: 21, label: 'RINGKASAN', fill: FILL_GREEN },
  ];
  for (const g of groups) {
    if (g.from !== g.to) s1.mergeCells(3, g.from, 3, g.to);
    for (let c = g.from; c <= g.to; c++) {
      const cell = r3.getCell(c);
      if (c === g.from) cell.value = g.label;
      cell.font = FONT_HDR;
      cell.fill = g.fill;
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      cell.border = cellBorder(c === g.from, c === g.to);
    }
  }

  const r4 = s1.getRow(4);
  r4.height = 22;
  const subHeaders = [
    ['Rak', FILL_NAVY], ['Kode', FILL_NAVY], ['Nama Item', FILL_NAVY], ['Nama Grup', FILL_NAVY],
    ['Stok', FILL_NAVY],
    ['BJ', FILL_SLATE], ['BS', FILL_SLATE], ['SR', FILL_SLATE], ['UT', FILL_SLATE],
    ['BJ', FILL_BLUE], ['BS', FILL_BLUE], ['SR', FILL_BLUE], ['UT', FILL_BLUE], ['Tot', FILL_BLUE],
    ['BJ', FILL_AMBER], ['BS', FILL_AMBER], ['SR', FILL_AMBER], ['UT', FILL_AMBER],
    ['Tot', FILL_GREEN], ['Sisa GD', FILL_GREEN], ['Status', FILL_GREEN],
  ];
  const dividerLeftCols = new Set([5, 6, 10, 15, 19]);
  subHeaders.forEach(([label, fill], i) => {
    const c = i + 1;
    const cell = r4.getCell(c);
    cell.value = label;
    cell.font = FONT_SUBHDR;
    cell.fill = fill;
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = cellBorder(dividerLeftCols.has(c), false);
  });

  const widths = [12, 13, 42, 34, 7, 6, 6, 6, 6, 6, 6, 6, 6, 7, 6, 6, 6, 6, 7, 8, 22];
  widths.forEach((w, i) => (s1.getColumn(i + 1).width = w));
  s1.getColumn(1).hidden = true;
  s1.getColumn(4).hidden = true;

  rows.forEach((item, idx) => {
    const r = startRow + idx;
    const row = s1.getRow(r);
    row.height = 21;
    const isOdd = idx % 2 === 1;
    const baseFill = isOdd ? FILL_ZEBRA : FILL_WHITE;

    row.getCell(1).value = item.rakTsgd;
    row.getCell(2).value = item.kode;
    row.getCell(3).value = item.nama;
    row.getCell(4).value = item.grup;
    row.getCell(5).value = item.ready;

    BRANCHES.forEach((b, bIdx) => {
      const c = 6 + bIdx;
      const st = item.branchStock[b];
      row.getCell(c).value = st === null ? '-' : st;
    });

    row.getCell(10).value = item.need.TSBJ;
    row.getCell(11).value = item.need.TSBS;
    row.getCell(12).value = item.need.TSSR;
    row.getCell(13).value = item.need.UTM;
    row.getCell(14).value = { formula: `SUM(J${r}:M${r})`, result: item.totalNeed };

    row.getCell(15).value = item.kirim.TSBJ;
    row.getCell(16).value = item.kirim.TSBS;
    row.getCell(17).value = item.kirim.TSSR;
    row.getCell(18).value = item.kirim.UTM;

    row.getCell(19).value = { formula: `SUM(O${r}:R${r})`, result: item.totalKirim };
    row.getCell(20).value = { formula: `E${r}-S${r}`, result: item.sisaTsgd };
    row.getCell(21).value = {
      formula: `IF(S${r}>E${r},"MELEBIHI STOK GD!","${item.status}")`,
      result: item.status,
    };

    for (let c = 1; c <= 21; c++) {
      const cell = row.getCell(c);
      cell.font = FONT_BASE;
      cell.fill = baseFill;
      cell.border = cellBorder(dividerLeftCols.has(c), c === 21);
      cell.alignment = {
        vertical: 'middle',
        horizontal: c <= 4 || c === 21 ? 'left' : 'center',
      };

      if (c === 5) {
        cell.numFmt = NUM_FMT_INT;
        cell.font = FONT_BOLD;
      } else if (c >= 6 && c <= 9) {
        const st = item.branchStock[BRANCHES[c - 6]];
        if (st === null) {
          cell.font = FONT_MUTED;
        } else if (st === 0) {
          cell.numFmt = NUM_FMT_INT;
          cell.font = FONT_STOCKOUT;
        } else {
          cell.numFmt = NUM_FMT_INT;
        }
      } else if (c >= 10 && c <= 14) {
        cell.numFmt = NUM_FMT_DASH;
        if (c === 14) cell.font = FONT_BOLD;
      } else if (c >= 15 && c <= 18) {
        cell.numFmt = NUM_FMT_DASH;
        cell.fill = isOdd ? FILL_KIRIM_ODD : FILL_KIRIM_EVEN;
        cell.font = FONT_BOLD;
      } else if (c === 19) {
        cell.numFmt = NUM_FMT_INT;
        cell.fill = isOdd ? FILL_TOTAL_ODD : FILL_TOTAL_EVEN;
        cell.font = FONT_BOLD;
      } else if (c === 20) {
        cell.numFmt = NUM_FMT_DASH;
      } else if (c === 21 && item.isConflict) {
        cell.fill = FILL_CONFLICT;
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF9A3412' } };
      }
    }
  });

  s1.autoFilter = { from: { row: 4, column: 1 }, to: { row: mainEndRow, column: 21 } };
  s1.addConditionalFormatting({
    ref: `U${startRow}:U${mainEndRow}`,
    rules: [
      {
        type: 'containsText',
        operator: 'containsText',
        text: 'MELEBIHI',
        style: {
          fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFFEE2E2' } },
          font: { color: { argb: 'FFB91C1C' }, bold: true },
        },
      },
      {
        type: 'containsText',
        operator: 'containsText',
        text: 'CEK ULANG',
        style: {
          fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFFFEDD5' } },
          font: { color: { argb: 'FF9A3412' }, bold: true },
        },
      },
      {
        type: 'containsText',
        operator: 'containsText',
        text: 'SIAP KIRIM',
        style: {
          fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFDCFCE7' } },
          font: { color: { argb: 'FF166534' }, bold: true },
        },
      },
    ],
  });
  applyPrintSetup(s1, '1:4');

  // =========================================================================
  // SHEET 2: 2_Picking_Gudang_Urut_Rak (Siap cetak, synced via INDEX/MATCH)
  // =========================================================================
  const s2 = wb.addWorksheet('2_Picking_Gudang_Urut_Rak', {
    views: [{ state: 'frozen', xSplit: 3, ySplit: 4 }],
  });
  addBanner(
    s2,
    11,
    'PICKING LIST GUDANG GD (SIAP CETAK): Otomatis mengikuti editan di Sheet 1. Kolom Rak di-hide sementara (unhide jika rak sudah aktif).'
  );

  const s2r3 = s2.getRow(3);
  s2r3.height = 20;
  const s2Groups = [
    { from: 1, to: 3, label: 'IDENTITAS ITEM', fill: FILL_NAVY },
    { from: 4, to: 4, label: 'GD', fill: FILL_NAVY },
    { from: 5, to: 8, label: 'KIRIM KE CABANG', fill: FILL_GREEN },
    { from: 9, to: 11, label: 'KONTROL GUDANG', fill: FILL_SLATE },
  ];
  for (const g of s2Groups) {
    if (g.from !== g.to) s2.mergeCells(3, g.from, 3, g.to);
    for (let c = g.from; c <= g.to; c++) {
      const cell = s2r3.getCell(c);
      if (c === g.from) cell.value = g.label;
      cell.font = FONT_HDR;
      cell.fill = g.fill;
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      cell.border = cellBorder(c === g.from, c === g.to);
    }
  }

  const s2r4 = s2.getRow(4);
  s2r4.height = 22;
  const s2Sub = [
    ['Rak', FILL_NAVY], ['Kode', FILL_NAVY], ['Nama Item', FILL_NAVY],
    ['Stok', FILL_NAVY],
    ['BJ', FILL_GREEN], ['BS', FILL_GREEN], ['SR', FILL_GREEN], ['UT', FILL_GREEN],
    ['Ambil', FILL_SLATE], ['Sisa GD', FILL_SLATE], ['Cek', FILL_SLATE],
  ];
  const s2Div = new Set([4, 5, 9]);
  s2Sub.forEach(([label, fill], i) => {
    const c = i + 1;
    const cell = s2r4.getCell(c);
    cell.value = label;
    cell.font = FONT_SUBHDR;
    cell.fill = fill;
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = cellBorder(s2Div.has(c), false);
  });
  [12, 13, 46, 7, 7, 7, 7, 7, 8, 8, 9].forEach((w, i) => (s2.getColumn(i + 1).width = w));
  s2.getColumn(1).hidden = true;

  const sortedForPrint = [...rows].sort((a, b) => {
    const ra = a.rakTsgd || 'ZZZZ';
    const rb = b.rakTsgd || 'ZZZZ';
    if (ra !== rb) return ra.localeCompare(rb);
    return a.nama.localeCompare(b.nama);
  });

  sortedForPrint.forEach((item, idx) => {
    const r = startRow + idx;
    const row = s2.getRow(r);
    row.height = 21;
    const isOdd = idx % 2 === 1;
    const baseFill = isOdd ? FILL_ZEBRA : FILL_WHITE;
    const matchExpr = `MATCH(B${r},'1_Picking_Siap_Kirim'!$B$${startRow}:$B$${mainEndRow},0)`;

    row.getCell(1).value = item.rakTsgd || '';
    row.getCell(2).value = item.kode;
    row.getCell(3).value = item.nama;
    row.getCell(4).value = item.ready;
    row.getCell(5).value = {
      formula: `INDEX('1_Picking_Siap_Kirim'!$O$${startRow}:$O$${mainEndRow},${matchExpr})`,
      result: item.kirim.TSBJ,
    };
    row.getCell(6).value = {
      formula: `INDEX('1_Picking_Siap_Kirim'!$P$${startRow}:$P$${mainEndRow},${matchExpr})`,
      result: item.kirim.TSBS,
    };
    row.getCell(7).value = {
      formula: `INDEX('1_Picking_Siap_Kirim'!$Q$${startRow}:$Q$${mainEndRow},${matchExpr})`,
      result: item.kirim.TSSR,
    };
    row.getCell(8).value = {
      formula: `INDEX('1_Picking_Siap_Kirim'!$R$${startRow}:$R$${mainEndRow},${matchExpr})`,
      result: item.kirim.UTM,
    };
    row.getCell(9).value = { formula: `SUM(E${r}:H${r})`, result: item.totalKirim };
    row.getCell(10).value = { formula: `D${r}-I${r}`, result: item.sisaTsgd };
    row.getCell(11).value = '[   ]';

    for (let c = 1; c <= 11; c++) {
      const cell = row.getCell(c);
      cell.font = FONT_BASE;
      cell.fill = baseFill;
      cell.border = cellBorder(s2Div.has(c), c === 11);
      cell.alignment = { vertical: 'middle', horizontal: c <= 3 ? 'left' : 'center' };
      if (c === 4) cell.numFmt = NUM_FMT_INT;
      else if (c >= 5 && c <= 8) {
        cell.numFmt = NUM_FMT_DASH;
        cell.font = FONT_BOLD;
      } else if (c === 9) {
        cell.numFmt = NUM_FMT_INT;
        cell.fill = isOdd ? FILL_TOTAL_ODD : FILL_TOTAL_EVEN;
        cell.font = FONT_BOLD;
      } else if (c === 10) cell.numFmt = NUM_FMT_DASH;
    }
  });
  applyPrintSetup(s2, '1:4');

  // =========================================================================
  // SHEET 3: 3_Rekap_Per_Cabang
  // =========================================================================
  const s3 = wb.addWorksheet('3_Rekap_Per_Cabang');
  addBanner(s3, 3, 'REKAP TRANSFER GD PER CABANG + AUDIT FILE SUMBER');

  const h3 = s3.getRow(3);
  h3.height = 24;
  ['Cabang Tujuan', 'Jumlah SKU Dikirim', 'Total Qty Dikirim'].forEach((t, i) => {
    const c = h3.getCell(i + 1);
    c.value = t;
    c.font = FONT_HDR;
    c.fill = FILL_NAVY;
    c.alignment = { vertical: 'middle', horizontal: 'center' };
    c.border = cellBorder();
  });
  [26, 24, 58].forEach((w, i) => (s3.getColumn(i + 1).width = w));

  const cols = [
    ['TSBJ (BJ)', 'TSBJ', 'O'],
    ['TSBS (BS)', 'TSBS', 'P'],
    ['TSSR (SR)', 'TSSR', 'Q'],
    ['UTM (UT)', 'UTM', 'R'],
  ];
  let gtSku = 0;
  let gtQty = 0;
  cols.forEach(([label, br, col], idx) => {
    const r = 4 + idx;
    const skuCount = rows.filter((x) => x.kirim[br] > 0).length;
    const qtySum = rows.reduce((s, x) => s + x.kirim[br], 0);
    gtSku += skuCount;
    gtQty += qtySum;
    const row = s3.getRow(r);
    row.height = 21;
    row.getCell(1).value = label;
    row.getCell(2).value = {
      formula: `COUNTIF('1_Picking_Siap_Kirim'!$${col}$${startRow}:$${col}$${mainEndRow},">0")`,
      result: skuCount,
    };
    row.getCell(3).value = {
      formula: `SUM('1_Picking_Siap_Kirim'!$${col}$${startRow}:$${col}$${mainEndRow})`,
      result: qtySum,
    };
    for (let c = 1; c <= 3; c++) {
      const cell = row.getCell(c);
      cell.font = FONT_BASE;
      cell.fill = idx % 2 === 1 ? FILL_ZEBRA : FILL_WHITE;
      cell.border = cellBorder();
      cell.alignment = { vertical: 'middle', horizontal: c === 1 ? 'left' : 'center' };
      if (c >= 2) cell.numFmt = NUM_FMT_INT;
    }
  });

  const gt = s3.getRow(8);
  gt.height = 23;
  gt.getCell(1).value = 'GRAND TOTAL';
  gt.getCell(2).value = { formula: 'SUM(B4:B7)', result: gtSku };
  gt.getCell(3).value = { formula: 'SUM(C4:C7)', result: gtQty };
  for (let c = 1; c <= 3; c++) {
    const cell = gt.getCell(c);
    cell.font = FONT_BOLD;
    cell.fill = FILL_TOTAL_ODD;
    cell.border = cellBorder();
    cell.alignment = { vertical: 'middle', horizontal: c === 1 ? 'left' : 'center' };
    if (c >= 2) cell.numFmt = NUM_FMT_INT;
  }

  const hAudit = s3.getRow(11);
  hAudit.height = 24;
  ['Sumber Data', 'Waktu / Mode', 'Nama File yang Dipakai'].forEach((t, i) => {
    const c = hAudit.getCell(i + 1);
    c.value = t;
    c.font = FONT_HDR;
    c.fill = FILL_SLATE;
    c.alignment = { vertical: 'middle', horizontal: 'center' };
    c.border = cellBorder();
  });
  const auditItems = [
    [
      'Mode Velocity',
      meta.salesFile ? 'NET SALES PER CABANG' : 'MUTASI KELUAR',
      meta.salesFile
        ? `${meta.salesFile.name} [${meta.salesPeriod?.label || ''}]`
        : 'Pakai PO Khusus Grup (opsional: taruh Laporan Jual Per Item Per Gudang di input/)',
    ],
    ['Stok Ready GD', meta.tsgdFile.mtime.toLocaleString('id-ID'), meta.tsgdFile.name],
    ...BRANCHES.map((b) => [
      `PO Khusus Grup (${b} / ${SHORT_LABEL[b]})`,
      meta.poByBranch[b] ? meta.poByBranch[b].mtime.toLocaleString('id-ID') : 'TIDAK DITEMUKAN',
      meta.poByBranch[b] ? meta.poByBranch[b].name : '-',
    ]),
  ];
  auditItems.forEach((vals, idx) => {
    const row = s3.getRow(12 + idx);
    row.height = 20;
    vals.forEach((v, i) => {
      const cell = row.getCell(i + 1);
      cell.value = v;
      cell.font = FONT_BASE;
      cell.fill = idx % 2 === 1 ? FILL_ZEBRA : FILL_WHITE;
      cell.border = cellBorder();
    });
  });

  return writeWorkbookAtomically(wb, outPath, { overwrite: meta.overwrite });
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
  const { salesFile, duplicateWarnings: salesDupWarnings } = await detectSalesAndReturFiles(inputDir);
  const salesPeriod = salesFile ? evaluatePeriodGuard(salesFile.periodeText, args.periode, args.date) : null;

  let salesByBranchGrup = null;
  let salesHasGudangHeaders = true;
  const useNetSales = Boolean(salesFile);
  if (useNetSales) {
    const masterPath = resolveDatasheetMaster({ inputDir });
    const masterByKode = await loadDatasheetMeta(masterPath);
    const salesData = await readSalesDetailed(salesFile.path, masterByKode);
    salesByBranchGrup = salesData.byBranchGrup;
    salesHasGudangHeaders = salesData.hasGudangHeaders;
  }

  console.log('=== FILE SUMBER TERDETEKSI OTOMATIS ===');
  console.log(`  Dir   : ${inputDir}`);
  console.log(`  GD    : ${tsgdFile.name}`);
  console.log(
    `  Sales : ${salesFile ? `${salesFile.name} [MODE NET SALES AKTIF! ${salesPeriod.label}]` : '(opsional, pakai Mutasi Keluar)'}`
  );

  const needsByBranch = {};
  const stocksByBranch = {};
  const branchStats = [];
  for (const b of BRANCHES) {
    if (poByBranch[b]) {
      console.log(`  ${b.padEnd(5)} : ${poByBranch[b].name}`);
      const res = await readPoGrup(poByBranch[b].path, b, {
        salesByBranchGrup,
        useNetSales,
        periode: args.periode,
        sm: args.sm,
      });
      needsByBranch[b] = res.needs;
      stocksByBranch[b] = res.stocks;
      branchStats.push({
        branch: b,
        fileName: poByBranch[b].name,
        totalRows: res.totalRows,
        zeroStockRows: res.zeroStockRows,
      });
    } else {
      console.log(`  ${b.padEnd(5)} : (tidak ditemukan)`);
      needsByBranch[b] = new Map();
      stocksByBranch[b] = new Map();
    }
  }

  // === GUARDRAILS KEAMANAN DATA (FAIL-CLOSED) ===
  const guardErrors = [];
  const guardWarnings = [...(duplicateWarnings || []), ...(salesDupWarnings || [])];

  const branchCheck = checkBranchCompleteness(poByBranch, BRANCHES, 'PO Khusus Grup');
  if (!branchCheck.ok) guardErrors.push(branchCheck.message);

  const zeroCheck = checkZeroStockFilter(branchStats, 'PO Khusus Grup');
  if (!zeroCheck.ok) guardErrors.push(...zeroCheck.messages);

  if (salesFile) {
    const gudangCheck = checkSalesPerGudangFormat(salesHasGudangHeaders, salesFile.name);
    if (!gudangCheck.ok) guardErrors.push(gudangCheck.message);
  }

  if (salesPeriod) {
    const pCheck = checkPeriodGuardStrict(salesPeriod, args.periode, 'Laporan Jual Per Item');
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
  const rows = computeAllocations(tsgdItems, needsByBranch, stocksByBranch, args.strategy);

  const rawOutPath = args.out || path.join(dayPaths.outputDirs.transfer, `01_Transfer_${args.date}.xlsx`);
  const outPath = await writeOutputWorkbook(rawOutPath, rows, {
    strategy: args.strategy,
    tsgdFile,
    poByBranch,
    salesFile,
    salesPeriod,
    overwrite: args.overwrite,
  });

  const statusCounts = {};
  for (const r of rows) statusCounts[r.status] = (statusCounts[r.status] || 0) + 1;
  const qtyByBranch = {};
  for (const b of BRANCHES) qtyByBranch[b] = rows.reduce((s, r) => s + r.kirim[b], 0);
  const totalQty = BRANCHES.reduce((s, b) => s + qtyByBranch[b], 0);

  console.log('\n=== RINGKASAN HASIL ALOKASI ===');
  console.log(`  Mode Velocity : ${useNetSales ? 'NET SALES PER CABANG' : 'MUTASI KELUAR'}`);
  console.log(`  Strategi      : ${args.strategy}`);
  console.log(`  SKU Aktif     : ${rows.length} SKU (0 baris kosong)`);
  console.log(`  Status        :`, statusCounts);
  console.log(`  Qty per Cabang:`, qtyByBranch, `| TOTAL = ${totalQty} pcs`);
  console.log(`  Output File   : ${outPath}`);
}

const isCli = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isCli) {
  main().catch((err) => {
    console.error('ERROR:', err.message);
    process.exit(1);
  });
}
