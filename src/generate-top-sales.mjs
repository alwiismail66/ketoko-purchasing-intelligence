#!/usr/bin/env node
/**
 * 1-Click Top Sales Per Category Generator (Cross-platform: Linux, Windows, macOS)
 *
 * Membaca Laporan Jual Per Item Per Gudang (Invoice*.xlsx) + opsional Laporan Retur Jual
 * + Datasheet_Master.xlsx dari ~/Downloads/Ketoko_Ops/<YYYY-MM-DD>/input/, lalu menghasilkan
 * laporan penjualan terbanyak per kategori yang rapi & siap analisa:
 *   1. 1_Ringkasan_Kategori  : Rekap semua kategori urut Net Qty terbesar (+ % Retur & Omzet).
 *   2. 2_Top_Per_Kategori    : Semua grup urut Kategori terbesar -> Rank #1..#N (+ AutoFilter).
 *   3. 3_Top_Detail_SKU      : Detail per SKU (untuk bandingkan merek/kualitas di dalam 1 grup).
 *   4..8. Top 5 Kategori     : 5 tab terpisah khusus 5 kategori terbesar (urut Rank #1..#N).
 *
 * Output default:
 *   ~/Downloads/Ketoko_Ops/<YYYY-MM-DD>/output/05_Top_Sales_<YYYY-MM-DD>.xlsx
 *
 * Usage:
 *   ketoko top-sales
 *   ketoko top-sales --date 2026-12-11
 */

import ExcelJS from 'exceljs';
import fs from 'node:fs';
import path from 'node:path';
import {
  ensureDayDirs,
  expandHome,
  getLocalDateStr,
  resolveDatasheetMaster,
  resolveDayPaths,
  writeWorkbookAtomically,
} from './ops-paths.mjs';
import { applyPrintSetup } from './excel-theme.mjs';
import {
  STORE_BRANCHES,
  classifyFsnPerCategory,
  detectSalesAndReturFiles,
  evaluatePeriodGuard,
  loadDatasheetMeta,
  readReturDetailed,
  readSalesDetailed,
} from './sales-reader.mjs';
import { loadDeviceMaster } from './device-master.mjs';
import { checkFileFreshness, checkPeriodGuardStrict, enforceGuards } from './input-guard.mjs';

function parseArgs(argv) {
  const args = {
    date: getLocalDateStr(),
    dir: null,
    out: null,
    master: null,
    topTabs: 5,
    overwrite: false,
    force: false,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--date' && argv[i + 1]) args.date = argv[++i].trim();
    else if (a === '--dir' && argv[i + 1]) args.dir = path.resolve(expandHome(argv[++i]));
    else if (a === '--out' && argv[i + 1]) args.out = path.resolve(expandHome(argv[++i]));
    else if (a === '--master' && argv[i + 1]) args.master = argv[++i];
    else if (a === '--top-tabs' && argv[i + 1]) args.topTabs = Math.max(0, Number(argv[++i]) || 5);
    else if (a === '--overwrite') args.overwrite = true;
    else if (a === '--force') args.force = true;
  }
  return args;
}

const BORDER_THIN = {
  top: { style: 'thin', color: { argb: 'FFD1D5DB' } },
  left: { style: 'thin', color: { argb: 'FFD1D5DB' } },
  bottom: { style: 'thin', color: { argb: 'FFD1D5DB' } },
  right: { style: 'thin', color: { argb: 'FFD1D5DB' } },
};
const FILL_HEADER = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A5F' } };
const FILL_TOTAL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
const FILL_ZEBRA = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
const FILL_WARN = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };
const FILL_TOP3 = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF9C3' } };

const PHASE_STYLES = {
  NEW: {
    fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDBEAFE' } },
    font: { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1E40AF' } },
  },
  PRIME: {
    fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCFCE7' } },
    font: { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF166534' } },
  },
  MATURE: {
    fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } },
    font: { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF92400E' } },
  },
  LEGACY: {
    fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } },
    font: { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF64748B' } },
  },
};

const ABC_STYLES = {
  A: {
    fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCFCE7' } },
    font: { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF166534' } },
  },
  B: {
    fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } },
    font: { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF92400E' } },
  },
  C: {
    fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } },
    font: { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF64748B' } },
  },
};

const FMT_INT = '#,##0';
const FMT_DASH = '#,##0;-#,##0;"-"';
const FMT_DEC1 = '#,##0.0';
const FMT_PCT = '0.0%';

const PHASE_LEGEND =
  'Fase: NEW (≤1 thn) | PRIME (2–4 thn) | MATURE (5–6 thn) | LEGACY (>6 thn)  •  ABC: A = 80% omzet teratas, B = 15%, C = 5%';

function applyPhaseStyle(cell, phase) {
  const key = String(phase || '').trim().toUpperCase();
  const st = PHASE_STYLES[key];
  if (st) {
    cell.fill = st.fill;
    cell.font = st.font;
  }
}

function applyAbcStyle(cell, abc) {
  const st = ABC_STYLES[abc];
  if (st) {
    cell.fill = st.fill;
    cell.font = st.font;
  }
}

function applyTop3RankStyle(cell, rank) {
  if (rank >= 1 && rank <= 3) {
    cell.fill = FILL_TOP3;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF854D0E' } };
  }
}

function applyHighReturStyle(cell, pctRetur, returQty, minQty = 3) {
  if (pctRetur >= 0.05 && returQty >= minQty) {
    cell.fill = FILL_WARN;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF991B1B' } };
  }
}

function computeAbcGrades(items, getValue) {
  const total = items.reduce((s, x) => s + Math.max(0, getValue(x) || 0), 0);
  if (total <= 0) return items.map(() => ({ share: 0, abc: 'C' }));
  let cum = 0;
  return items.map((x) => {
    const val = Math.max(0, getValue(x) || 0);
    const share = val / total;
    const prevCum = cum;
    cum += share;
    const abc = prevCum < 0.8 ? 'A' : prevCum < 0.95 ? 'B' : 'C';
    return { share, abc };
  });
}

function safeSheetName(prefix, rawName, usedNames) {
  const cleaned = rawName
    .replace(/[\\/?*\[\]:]/g, ' ')
    .replace(/\s+/g, '_')
    .replace(/^_+|_+$/g, '');
  let base = `${prefix}_${cleaned}`.slice(0, 31);
  let cand = base;
  let i = 2;
  while (usedNames.has(cand.toUpperCase())) {
    cand = `${base.slice(0, 28)}_${i++}`;
  }
  usedNames.add(cand.toUpperCase());
  return cand;
}

function styleHeaderRow(ws, rowIdx, headers) {
  const row = ws.getRow(rowIdx);
  row.height = 24;
  headers.forEach((h, idx) => {
    const cell = row.getCell(idx + 1);
    cell.value = h;
    cell.fill = FILL_HEADER;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = BORDER_THIN;
  });
}

function aggregateTopSales(salesRows, returData, deviceMaster) {
  const grupMap = new Map(); // `${jenis}::${grup}` -> agg
  const skuMap = new Map();  // `${jenis}::${kode}` -> agg

  for (const r of salesRows) {
    const jenis = r.jenis.toUpperCase();
    const gKey = `${jenis}::${r.grup}`;
    if (!grupMap.has(gKey)) {
      grupMap.set(gKey, {
        jenis,
        grup: r.grup,
        grossQty: 0,
        grossOmzet: 0,
        branches: { TSBJ: 0, TSBS: 0, TSSR: 0, UTM: 0 },
      });
    }
    const g = grupMap.get(gKey);
    g.grossQty += r.qty;
    g.grossOmzet += r.omzet;
    if (STORE_BRANCHES.includes(r.branch)) g.branches[r.branch] += r.qty;

    const sKey = `${jenis}::${r.kode}`;
    if (!skuMap.has(sKey)) {
      skuMap.set(sKey, {
        jenis,
        grup: r.grup,
        kode: r.kode,
        nama: r.nama,
        grossQty: 0,
        grossOmzet: 0,
        branches: { TSBJ: 0, TSBS: 0, TSSR: 0, UTM: 0 },
      });
    }
    const s = skuMap.get(sKey);
    s.grossQty += r.qty;
    s.grossOmzet += r.omzet;
    if (STORE_BRANCHES.includes(r.branch)) s.branches[r.branch] += r.qty;
  }

  // Kurangkan retur di level grup & SKU + enrich dengan Device_Master
  const grupList = [];
  for (const g of grupMap.values()) {
    const ret = returData.byGrup.get(g.grup) || { qty: 0, omzet: 0 };
    const netQty = Math.max(0, g.grossQty - ret.qty);
    const netOmzet = Math.max(0, g.grossOmzet - ret.omzet);
    const dm = deviceMaster ? deviceMaster.matchText(g.grup) : null;
    grupList.push({
      ...g,
      returQty: ret.qty,
      netQty,
      netOmzet,
      releaseYear: dm?.latestYear || '',
      lifecycle: dm?.lifecycle || (dm?.matched ? '' : ''),
    });
  }

  // Klasifikasi FSN per-kategori (single source of truth bersama ketoko po)
  const fsn = classifyFsnPerCategory(grupList.map((g) => ({ category: g.jenis, netQty: g.netQty })));
  for (const g of grupList) {
    g.kelasGerak = fsn.classify(g.jenis, g.netQty);
  }

  const skuList = [];
  const deviceAggMap = new Map(); // device_id -> agg lintas semua kategori
  for (const s of skuMap.values()) {
    const ret = returData.byKode.get(s.kode) || { qty: 0, omzet: 0 };
    const netQty = Math.max(0, s.grossQty - ret.qty);
    const netOmzet = Math.max(0, s.grossOmzet - ret.omzet);
    const dm = deviceMaster ? deviceMaster.matchText(`${s.nama} ${s.grup}`) : null;
    skuList.push({
      ...s,
      returQty: ret.qty,
      netQty,
      netOmzet,
      releaseYear: dm?.latestYear || '',
      lifecycle: dm?.lifecycle || '',
      primaryDevice: dm?.primary?.display || '',
    });

    if (dm?.primary && netQty > 0) {
      const p = dm.primary;
      if (!deviceAggMap.has(p.device_id)) {
        deviceAggMap.set(p.device_id, {
          deviceId: p.device_id,
          brand: p.brand,
          device: p.display,
          modelCodes: p.model_codes.join(' | '),
          releaseYear: p.release_year || '',
          lifecycle: p.lifecycle || '',
          netQty: 0,
          netOmzet: 0,
          skuCount: 0,
          byCat: new Map(),
        });
      }
      const d = deviceAggMap.get(p.device_id);
      d.netQty += netQty;
      d.netOmzet += netOmzet;
      d.skuCount += 1;
      d.byCat.set(s.jenis, (d.byCat.get(s.jenis) || 0) + netQty);
    }
  }

  const deviceList = [...deviceAggMap.values()]
    .map((d) => ({
      ...d,
      catSummary: [...d.byCat.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([k, v]) => `${k} (${v})`)
        .join(', '),
    }))
    .sort((a, b) => b.netQty - a.netQty || b.netOmzet - a.netOmzet);

  // Ringkasan per kategori
  const catMap = new Map();
  for (const g of grupList) {
    if (!catMap.has(g.jenis)) {
      catMap.set(g.jenis, {
        jenis: g.jenis,
        grossQty: 0,
        returQty: 0,
        netQty: 0,
        netOmzet: 0,
        grupCount: 0,
      });
    }
    const c = catMap.get(g.jenis);
    c.grossQty += g.grossQty;
    c.returQty += g.returQty;
    c.netQty += g.netQty;
    c.netOmzet += g.netOmzet;
    c.grupCount++;
  }

  const categories = [...catMap.values()].sort((a, b) => b.netQty - a.netQty || b.netOmzet - a.netOmzet);
  const catRankMap = new Map(categories.map((c, idx) => [c.jenis, idx]));

  // Sort grup per kategori (kategori terbesar dulu -> netQty terbesar)
  grupList.sort((a, b) => {
    const cCmp = (catRankMap.get(a.jenis) ?? 999) - (catRankMap.get(b.jenis) ?? 999);
    if (cCmp !== 0) return cCmp;
    if (b.netQty !== a.netQty) return b.netQty - a.netQty;
    return b.netOmzet - a.netOmzet;
  });

  // Beri rank per kategori
  const rankCounter = new Map();
  for (const g of grupList) {
    const r = (rankCounter.get(g.jenis) || 0) + 1;
    rankCounter.set(g.jenis, r);
    g.rankInCat = r;
  }

  skuList.sort((a, b) => {
    const cCmp = (catRankMap.get(a.jenis) ?? 999) - (catRankMap.get(b.jenis) ?? 999);
    if (cCmp !== 0) return cCmp;
    if (b.netQty !== a.netQty) return b.netQty - a.netQty;
    return b.netOmzet - a.netOmzet;
  });

  return { categories, grupList, skuList, deviceList };
}

async function writeWorkbook(rawOutPath, { categories, grupList, skuList, deviceList = [] }, { salesFile, returFile, salesPeriod, topTabs, overwrite = false }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Ketoko Purchasing Intelligence';
  wb.created = new Date();
  wb.calcProperties.fullCalcOnLoad = true;
  const usedNames = new Set();

  const effectiveDays = Math.max(1, Number(salesPeriod?.days) || 90);
  const effectiveMonths = effectiveDays / 30;
  const periodInfo = `${salesPeriod?.label || salesFile.name} (~${effectiveMonths.toFixed(1)} bln)`;

  // 1. Ringkasan Kategori
  const s1 = wb.addWorksheet('1_Ringkasan_Kategori', {
    views: [{ state: 'frozen', ySplit: 3 }],
    properties: { tabColor: { argb: 'FF1E3A5F' } },
  });
  usedNames.add('1_RINGKASAN_KATEGORI');
  s1.getCell('A1').value = `RINGKASAN PENJUALAN PER KATEGORI (${periodInfo})`;
  s1.mergeCells('A1:K1');
  s1.getCell('A1').font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FF1E3A5F' } };
  s1.getCell('A2').value = `Sumber: ${salesFile.name}${returFile ? ` | Retur: ${returFile.name}` : ' (tanpa file retur)'}  •  ${PHASE_LEGEND}`;
  s1.mergeCells('A2:K2');
  s1.getCell('A2').font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: 'FF475569' } };

  styleHeaderRow(s1, 3, [
    'Rank', 'Kategori (Jenis)', 'Net Qty', 'Avg/Bln', 'Gross Jual', 'Retur', '% Retur', 'Omzet Net (Rp)', '% Share', 'ABC', 'Jumlah Grup',
  ]);
  const catAbc = computeAbcGrades(categories, (c) => c.netOmzet);
  categories.forEach((c, idx) => {
    const r = 4 + idx;
    const row = s1.getRow(r);
    row.height = 20;
    const pctRetur = c.grossQty > 0 ? c.returQty / c.grossQty : 0;
    const avgBln = c.netQty / effectiveMonths;
    const { share, abc } = catAbc[idx];

    row.getCell(1).value = idx + 1;
    row.getCell(2).value = c.jenis;
    row.getCell(3).value = c.netQty;
    row.getCell(4).value = avgBln;
    row.getCell(5).value = c.grossQty;
    row.getCell(6).value = c.returQty;
    row.getCell(7).value = pctRetur;
    row.getCell(8).value = c.netOmzet;
    row.getCell(9).value = share;
    row.getCell(10).value = abc;
    row.getCell(11).value = c.grupCount;

    for (let col = 1; col <= 11; col++) {
      const cell = row.getCell(col);
      if (idx % 2 === 1) cell.fill = FILL_ZEBRA;
      cell.font = { name: 'Calibri', size: 10, bold: col === 3 };
      cell.border = BORDER_THIN;
      cell.alignment = { vertical: 'middle', horizontal: col === 1 || col === 10 ? 'center' : col === 2 ? 'left' : 'right' };
    }
    row.getCell(3).numFmt = FMT_INT;
    row.getCell(4).numFmt = FMT_DEC1;
    row.getCell(5).numFmt = FMT_INT;
    row.getCell(6).numFmt = FMT_DASH;
    row.getCell(7).numFmt = FMT_PCT;
    row.getCell(8).numFmt = FMT_INT;
    row.getCell(9).numFmt = FMT_PCT;
    row.getCell(11).numFmt = FMT_INT;

    applyTop3RankStyle(row.getCell(1), idx + 1);
    applyHighReturStyle(row.getCell(7), pctRetur, c.returQty, 5);
    applyAbcStyle(row.getCell(10), abc);
  });

  const lastCatRow = Math.max(4, categories.length + 3);
  const totRow = s1.getRow(lastCatRow + 1);
  totRow.height = 22;
  const sumCatNet = categories.reduce((s, x) => s + x.netQty, 0);
  const sumCatGross = categories.reduce((s, x) => s + x.grossQty, 0);
  const sumCatRet = categories.reduce((s, x) => s + x.returQty, 0);
  const sumCatOmzet = categories.reduce((s, x) => s + x.netOmzet, 0);
  const sumCatGrup = categories.reduce((s, x) => s + x.grupCount, 0);

  totRow.getCell(2).value = 'GRAND TOTAL';
  totRow.getCell(3).value = { formula: `SUBTOTAL(9,C4:C${lastCatRow})`, result: sumCatNet };
  totRow.getCell(4).value = { formula: `SUBTOTAL(9,D4:D${lastCatRow})`, result: sumCatNet / effectiveMonths };
  totRow.getCell(5).value = { formula: `SUBTOTAL(9,E4:E${lastCatRow})`, result: sumCatGross };
  totRow.getCell(6).value = { formula: `SUBTOTAL(9,F4:F${lastCatRow})`, result: sumCatRet };
  totRow.getCell(7).value = { formula: `IF(E${lastCatRow + 1}>0,F${lastCatRow + 1}/E${lastCatRow + 1},0)`, result: sumCatGross > 0 ? sumCatRet / sumCatGross : 0 };
  totRow.getCell(8).value = { formula: `SUBTOTAL(9,H4:H${lastCatRow})`, result: sumCatOmzet };
  totRow.getCell(9).value = { formula: `SUBTOTAL(9,I4:I${lastCatRow})`, result: 1 };
  totRow.getCell(11).value = { formula: `SUBTOTAL(9,K4:K${lastCatRow})`, result: sumCatGrup };
  for (let col = 1; col <= 11; col++) {
    const cell = totRow.getCell(col);
    cell.fill = FILL_TOTAL;
    cell.font = { name: 'Calibri', size: 10, bold: true };
    cell.border = BORDER_THIN;
    if (col >= 3) cell.alignment = { horizontal: col === 10 ? 'center' : 'right', vertical: 'middle' };
  }
  for (const col of [3, 5, 6, 8, 11]) totRow.getCell(col).numFmt = FMT_INT;
  totRow.getCell(4).numFmt = FMT_DEC1;
  totRow.getCell(7).numFmt = FMT_PCT;
  totRow.getCell(9).numFmt = FMT_PCT;

  s1.columns = [
    { width: 7 }, { width: 26 }, { width: 11 }, { width: 10 }, { width: 11 },
    { width: 9 }, { width: 9 }, { width: 17 }, { width: 9 }, { width: 7 }, { width: 12 },
  ];
  s1.autoFilter = { from: { row: 3, column: 1 }, to: { row: lastCatRow, column: 11 } };

  // 2. Top Per Device (Agregasi lintas semua kategori sparepart per tipe HP)
  if (deviceList.length > 0) {
    const sDev = wb.addWorksheet('2_Top_Per_Device', {
      views: [{ state: 'frozen', xSplit: 3, ySplit: 3 }],
      properties: { tabColor: { argb: 'FF1E3A5F' } },
    });
    usedNames.add('2_TOP_PER_DEVICE');
    sDev.getCell('A1').value = `TOP TIPE HP PALING LAKU LINTAS SEMUA KATEGORI SPAREPART (${deviceList.length} model HP terdeteksi — ${periodInfo})`;
    sDev.mergeCells('A1:L1');
    sDev.getCell('A1').font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF1E3A5F' } };
    sDev.getCell('A2').value = PHASE_LEGEND;
    sDev.mergeCells('A2:L2');
    sDev.getCell('A2').font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: 'FF475569' } };

    styleHeaderRow(sDev, 3, [
      'Rank', 'Brand', 'Model HP', 'Model Code', 'Tahun Rilis', 'Fase', 'Total Net Qty', 'Avg/Bln', 'Omzet Net (Rp)', '% Share', 'ABC', 'Top Kategori Terjual',
    ]);
    const devAbc = computeAbcGrades(deviceList, (d) => d.netOmzet);
    deviceList.forEach((d, idx) => {
      const r = 4 + idx;
      const row = sDev.getRow(r);
      row.height = 20;
      const { share, abc } = devAbc[idx];

      row.getCell(1).value = idx + 1;
      row.getCell(2).value = d.brand;
      row.getCell(3).value = d.device;
      row.getCell(4).value = d.modelCodes;
      row.getCell(5).value = d.releaseYear;
      row.getCell(6).value = d.lifecycle;
      row.getCell(7).value = d.netQty;
      row.getCell(8).value = d.netQty / effectiveMonths;
      row.getCell(9).value = d.netOmzet;
      row.getCell(10).value = share;
      row.getCell(11).value = abc;
      row.getCell(12).value = d.catSummary;

      for (let col = 1; col <= 12; col++) {
        const cell = row.getCell(col);
        if (idx % 2 === 1) cell.fill = FILL_ZEBRA;
        cell.font = { name: 'Calibri', size: 10, bold: col === 7 };
        cell.border = BORDER_THIN;
        cell.alignment = {
          vertical: 'middle',
          horizontal: col === 1 || col === 5 || col === 6 || col === 11 ? 'center' : col >= 7 && col <= 10 ? 'right' : 'left',
        };
      }
      row.getCell(7).numFmt = FMT_INT;
      row.getCell(8).numFmt = FMT_DEC1;
      row.getCell(9).numFmt = FMT_INT;
      row.getCell(10).numFmt = FMT_PCT;

      applyTop3RankStyle(row.getCell(1), idx + 1);
      applyPhaseStyle(row.getCell(6), d.lifecycle);
      applyAbcStyle(row.getCell(11), abc);
    });

    const lastDevRow = Math.max(4, deviceList.length + 3);
    const devTot = sDev.getRow(lastDevRow + 1);
    devTot.height = 22;
    const sumDevQty = deviceList.reduce((s, x) => s + x.netQty, 0);
    const sumDevOmzet = deviceList.reduce((s, x) => s + x.netOmzet, 0);
    devTot.getCell(3).value = 'TOTAL (SESUAI FILTER)';
    devTot.getCell(7).value = { formula: `SUBTOTAL(9,G4:G${lastDevRow})`, result: sumDevQty };
    devTot.getCell(8).value = { formula: `SUBTOTAL(9,H4:H${lastDevRow})`, result: sumDevQty / effectiveMonths };
    devTot.getCell(9).value = { formula: `SUBTOTAL(9,I4:I${lastDevRow})`, result: sumDevOmzet };
    devTot.getCell(10).value = { formula: `SUBTOTAL(9,J4:J${lastDevRow})`, result: 1 };
    for (let col = 1; col <= 12; col++) {
      const cell = devTot.getCell(col);
      cell.fill = FILL_TOTAL;
      cell.font = { name: 'Calibri', size: 10, bold: true };
      cell.border = BORDER_THIN;
      if (col >= 7 && col <= 10) cell.alignment = { horizontal: 'right', vertical: 'middle' };
    }
    devTot.getCell(7).numFmt = FMT_INT;
    devTot.getCell(8).numFmt = FMT_DEC1;
    devTot.getCell(9).numFmt = FMT_INT;
    devTot.getCell(10).numFmt = FMT_PCT;

    sDev.columns = [
      { width: 7 }, { width: 12 }, { width: 24 }, { width: 20 }, { width: 11 }, { width: 10 },
      { width: 13 }, { width: 10 }, { width: 17 }, { width: 9 }, { width: 7 }, { width: 46 },
    ];
    sDev.autoFilter = { from: { row: 3, column: 1 }, to: { row: lastDevRow, column: 12 } };
  }

  // 3. Top Per Kategori (Semua Grup)
  const s2 = wb.addWorksheet('3_Top_Per_Kategori', {
    views: [{ state: 'frozen', xSplit: 3, ySplit: 3 }],
    properties: { tabColor: { argb: 'FF2563EB' } },
  });
  usedNames.add('3_TOP_PER_KATEGORI');
  s2.getCell('A1').value = `TOP GRUP PER KATEGORI (${periodInfo}) — Filter di kolom A (Kategori), M (Tahun Rilis), N (Fase), atau O (Kelas Gerak)`;
  s2.mergeCells('A1:O1');
  s2.getCell('A1').font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF1E3A5F' } };
  s2.getCell('A2').value = PHASE_LEGEND;
  s2.mergeCells('A2:O2');
  s2.getCell('A2').font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: 'FF475569' } };

  styleHeaderRow(s2, 3, [
    'Kategori', 'Rank', 'Nama Grup', 'Net Qty', 'Avg/Bln', 'TSBJ', 'TSBS', 'TSSR', 'UTM', 'Retur', '% Retur', 'Omzet Net (Rp)', 'Tahun Rilis', 'Fase', 'Kelas Gerak',
  ]);

  grupList.forEach((g, idx) => {
    const r = 4 + idx;
    const row = s2.getRow(r);
    row.height = 20;
    const pctRetur = g.grossQty > 0 ? g.returQty / g.grossQty : 0;

    row.getCell(1).value = g.jenis;
    row.getCell(2).value = g.rankInCat;
    row.getCell(3).value = g.grup;
    row.getCell(4).value = g.netQty;
    row.getCell(5).value = g.netQty / effectiveMonths;
    row.getCell(6).value = g.branches.TSBJ;
    row.getCell(7).value = g.branches.TSBS;
    row.getCell(8).value = g.branches.TSSR;
    row.getCell(9).value = g.branches.UTM;
    row.getCell(10).value = g.returQty;
    row.getCell(11).value = pctRetur;
    row.getCell(12).value = g.netOmzet;
    row.getCell(13).value = g.releaseYear || '';
    row.getCell(14).value = g.lifecycle || '';
    row.getCell(15).value = g.kelasGerak || 'SLOW';

    for (let col = 1; col <= 15; col++) {
      const cell = row.getCell(col);
      if (idx % 2 === 1) cell.fill = FILL_ZEBRA;
      cell.font = { name: 'Calibri', size: 10, bold: col === 4 };
      cell.border = BORDER_THIN;
      cell.alignment = { vertical: 'middle', horizontal: col === 2 || col >= 13 ? 'center' : col <= 3 ? 'left' : 'right' };
    }
    row.getCell(4).numFmt = FMT_INT;
    row.getCell(5).numFmt = FMT_DEC1;
    for (let col = 6; col <= 10; col++) row.getCell(col).numFmt = FMT_DASH;
    row.getCell(11).numFmt = FMT_PCT;
    row.getCell(12).numFmt = FMT_INT;

    applyTop3RankStyle(row.getCell(2), g.rankInCat);
    applyHighReturStyle(row.getCell(11), pctRetur, g.returQty, 3);
    applyPhaseStyle(row.getCell(14), g.lifecycle);
    if (g.kelasGerak === 'FAST') {
      row.getCell(15).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCFCE7' } };
      row.getCell(15).font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF166534' } };
    } else if (g.kelasGerak === 'MEDIUM') {
      row.getCell(15).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE0F2FE' } };
      row.getCell(15).font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF075985' } };
    } else if (g.kelasGerak === 'SLOW') {
      row.getCell(15).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
      row.getCell(15).font = { name: 'Calibri', size: 10, color: { argb: 'FF92400E' } };
    }
  });

  const lastGrupRow = Math.max(4, grupList.length + 3);
  const gTot = s2.getRow(lastGrupRow + 1);
  gTot.height = 22;
  gTot.getCell(3).value = 'TOTAL (SESUAI FILTER)';
  gTot.getCell(4).value = { formula: `SUBTOTAL(9,D4:D${lastGrupRow})`, result: grupList.reduce((s, x) => s + x.netQty, 0) };
  gTot.getCell(5).value = { formula: `SUBTOTAL(9,E4:E${lastGrupRow})`, result: grupList.reduce((s, x) => s + x.netQty, 0) / effectiveMonths };
  gTot.getCell(6).value = { formula: `SUBTOTAL(9,F4:F${lastGrupRow})`, result: grupList.reduce((s, x) => s + x.branches.TSBJ, 0) };
  gTot.getCell(7).value = { formula: `SUBTOTAL(9,G4:G${lastGrupRow})`, result: grupList.reduce((s, x) => s + x.branches.TSBS, 0) };
  gTot.getCell(8).value = { formula: `SUBTOTAL(9,H4:H${lastGrupRow})`, result: grupList.reduce((s, x) => s + x.branches.TSSR, 0) };
  gTot.getCell(9).value = { formula: `SUBTOTAL(9,I4:I${lastGrupRow})`, result: grupList.reduce((s, x) => s + x.branches.UTM, 0) };
  gTot.getCell(10).value = { formula: `SUBTOTAL(9,J4:J${lastGrupRow})`, result: grupList.reduce((s, x) => s + x.returQty, 0) };
  gTot.getCell(12).value = { formula: `SUBTOTAL(9,L4:L${lastGrupRow})`, result: grupList.reduce((s, x) => s + x.netOmzet, 0) };
  for (let col = 1; col <= 15; col++) {
    const cell = gTot.getCell(col);
    cell.fill = FILL_TOTAL;
    cell.font = { name: 'Calibri', size: 10, bold: true };
    cell.border = BORDER_THIN;
    if (col >= 4 && col <= 12) cell.alignment = { horizontal: 'right', vertical: 'middle' };
  }
  for (const col of [4, 6, 7, 8, 9, 10, 12]) gTot.getCell(col).numFmt = FMT_INT;
  gTot.getCell(5).numFmt = FMT_DEC1;

  s2.columns = [
    { width: 22 }, { width: 7 }, { width: 40 }, { width: 10 }, { width: 10 },
    { width: 8 }, { width: 8 }, { width: 8 }, { width: 8 }, { width: 8 }, { width: 9 }, { width: 17 }, { width: 11 }, { width: 10 }, { width: 13 },
  ];
  s2.autoFilter = { from: { row: 3, column: 1 }, to: { row: lastGrupRow, column: 15 } };

  // 4. Detail Per SKU
  const s3 = wb.addWorksheet('4_Top_Detail_SKU', {
    views: [{ state: 'frozen', xSplit: 3, ySplit: 3 }],
    properties: { tabColor: { argb: 'FF2563EB' } },
  });
  usedNames.add('4_TOP_DETAIL_SKU');
  s3.getCell('A1').value = `RINCIAN PER SKU (${periodInfo}) — Untuk membandingkan merek/kualitas di dalam 1 grup yang sama`;
  s3.mergeCells('A1:O1');
  s3.getCell('A1').font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF1E3A5F' } };
  s3.getCell('A2').value = PHASE_LEGEND;
  s3.mergeCells('A2:O2');
  s3.getCell('A2').font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: 'FF475569' } };

  styleHeaderRow(s3, 3, [
    'Kategori', 'Nama Grup', 'Kode Item', 'Nama Item', 'Net Qty', 'Avg/Bln', 'TSBJ', 'TSBS', 'TSSR', 'UTM', 'Retur', '% Retur', 'Omzet Net (Rp)', 'Tahun Rilis', 'Fase',
  ]);

  skuList.forEach((s, idx) => {
    const r = 4 + idx;
    const row = s3.getRow(r);
    row.height = 20;
    const pctRetur = s.grossQty > 0 ? s.returQty / s.grossQty : 0;

    row.getCell(1).value = s.jenis;
    row.getCell(2).value = s.grup;
    row.getCell(3).value = s.kode;
    row.getCell(4).value = s.nama;
    row.getCell(5).value = s.netQty;
    row.getCell(6).value = s.netQty / effectiveMonths;
    row.getCell(7).value = s.branches.TSBJ;
    row.getCell(8).value = s.branches.TSBS;
    row.getCell(9).value = s.branches.TSSR;
    row.getCell(10).value = s.branches.UTM;
    row.getCell(11).value = s.returQty;
    row.getCell(12).value = pctRetur;
    row.getCell(13).value = s.netOmzet;
    row.getCell(14).value = s.releaseYear || '';
    row.getCell(15).value = s.lifecycle || '';

    for (let col = 1; col <= 15; col++) {
      const cell = row.getCell(col);
      if (idx % 2 === 1) cell.fill = FILL_ZEBRA;
      cell.font = { name: 'Calibri', size: 10, bold: col === 5 };
      cell.border = BORDER_THIN;
      cell.alignment = { vertical: 'middle', horizontal: col >= 14 ? 'center' : col <= 4 ? 'left' : 'right' };
    }
    row.getCell(5).numFmt = FMT_INT;
    row.getCell(6).numFmt = FMT_DEC1;
    for (let col = 7; col <= 11; col++) row.getCell(col).numFmt = FMT_DASH;
    row.getCell(12).numFmt = FMT_PCT;
    row.getCell(13).numFmt = FMT_INT;

    applyHighReturStyle(row.getCell(12), pctRetur, s.returQty, 3);
    applyPhaseStyle(row.getCell(15), s.lifecycle);
  });

  const lastSkuRow = Math.max(4, skuList.length + 3);
  const skuTot = s3.getRow(lastSkuRow + 1);
  skuTot.height = 22;
  skuTot.getCell(4).value = 'TOTAL (SESUAI FILTER)';
  skuTot.getCell(5).value = { formula: `SUBTOTAL(9,E4:E${lastSkuRow})`, result: skuList.reduce((s, x) => s + x.netQty, 0) };
  skuTot.getCell(6).value = { formula: `SUBTOTAL(9,F4:F${lastSkuRow})`, result: skuList.reduce((s, x) => s + x.netQty, 0) / effectiveMonths };
  skuTot.getCell(7).value = { formula: `SUBTOTAL(9,G4:G${lastSkuRow})`, result: skuList.reduce((s, x) => s + x.branches.TSBJ, 0) };
  skuTot.getCell(8).value = { formula: `SUBTOTAL(9,H4:H${lastSkuRow})`, result: skuList.reduce((s, x) => s + x.branches.TSBS, 0) };
  skuTot.getCell(9).value = { formula: `SUBTOTAL(9,I4:I${lastSkuRow})`, result: skuList.reduce((s, x) => s + x.branches.TSSR, 0) };
  skuTot.getCell(10).value = { formula: `SUBTOTAL(9,J4:J${lastSkuRow})`, result: skuList.reduce((s, x) => s + x.branches.UTM, 0) };
  skuTot.getCell(11).value = { formula: `SUBTOTAL(9,K4:K${lastSkuRow})`, result: skuList.reduce((s, x) => s + x.returQty, 0) };
  skuTot.getCell(13).value = { formula: `SUBTOTAL(9,M4:M${lastSkuRow})`, result: skuList.reduce((s, x) => s + x.netOmzet, 0) };
  for (let col = 1; col <= 15; col++) {
    const cell = skuTot.getCell(col);
    cell.fill = FILL_TOTAL;
    cell.font = { name: 'Calibri', size: 10, bold: true };
    cell.border = BORDER_THIN;
    if (col >= 5 && col <= 13) cell.alignment = { horizontal: 'right', vertical: 'middle' };
  }
  for (const col of [5, 7, 8, 9, 10, 11, 13]) skuTot.getCell(col).numFmt = FMT_INT;
  skuTot.getCell(6).numFmt = FMT_DEC1;

  s3.columns = [
    { width: 20 }, { width: 32 }, { width: 13 }, { width: 40 }, { width: 10 }, { width: 10 },
    { width: 8 }, { width: 8 }, { width: 8 }, { width: 8 }, { width: 8 }, { width: 9 }, { width: 17 }, { width: 11 }, { width: 10 },
  ];
  s3.autoFilter = { from: { row: 3, column: 1 }, to: { row: lastSkuRow, column: 15 } };

  // 5..9. Tab Terpisah Top 5 Kategori Terbesar
  const topCats = categories.slice(0, topTabs);
  topCats.forEach((cat, idx) => {
    const tabName = safeSheetName(`${5 + idx}_Top${idx + 1}`, cat.jenis, usedNames);
    const ws = wb.addWorksheet(tabName, {
      views: [{ state: 'frozen', xSplit: 2, ySplit: 3 }],
      properties: { tabColor: { argb: 'FF0D9488' } },
    });
    const items = grupList.filter((g) => g.jenis === cat.jenis);
    ws.getCell('A1').value = `TOP #${idx + 1} KATEGORI: ${cat.jenis} — ${items.length} grup | Total Net: ${cat.netQty.toLocaleString('id-ID')} pcs | Omzet: Rp ${cat.netOmzet.toLocaleString('id-ID')}`;
    ws.mergeCells('A1:M1');
    ws.getCell('A1').font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF1E3A5F' } };
    ws.getCell('A2').value = `${periodInfo}  •  ${PHASE_LEGEND}`;
    ws.mergeCells('A2:M2');
    ws.getCell('A2').font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: 'FF475569' } };

    styleHeaderRow(ws, 3, [
      'Rank', 'Nama Grup', 'Net Qty', 'Avg/Bln', 'TSBJ', 'TSBS', 'TSSR', 'UTM', 'Retur', '% Retur', 'Omzet Net (Rp)', 'Tahun Rilis', 'Fase',
    ]);

    items.forEach((g, i) => {
      const r = 4 + i;
      const row = ws.getRow(r);
      row.height = 20;
      const pctRetur = g.grossQty > 0 ? g.returQty / g.grossQty : 0;

      row.getCell(1).value = i + 1;
      row.getCell(2).value = g.grup;
      row.getCell(3).value = g.netQty;
      row.getCell(4).value = g.netQty / effectiveMonths;
      row.getCell(5).value = g.branches.TSBJ;
      row.getCell(6).value = g.branches.TSBS;
      row.getCell(7).value = g.branches.TSSR;
      row.getCell(8).value = g.branches.UTM;
      row.getCell(9).value = g.returQty;
      row.getCell(10).value = pctRetur;
      row.getCell(11).value = g.netOmzet;
      row.getCell(12).value = g.releaseYear || '';
      row.getCell(13).value = g.lifecycle || '';

      for (let col = 1; col <= 13; col++) {
        const cell = row.getCell(col);
        if (i % 2 === 1) cell.fill = FILL_ZEBRA;
        cell.font = { name: 'Calibri', size: 10, bold: col === 3 };
        cell.border = BORDER_THIN;
        cell.alignment = { vertical: 'middle', horizontal: col === 1 || col >= 12 ? 'center' : col === 2 ? 'left' : 'right' };
      }
      row.getCell(3).numFmt = FMT_INT;
      row.getCell(4).numFmt = FMT_DEC1;
      for (let col = 5; col <= 9; col++) row.getCell(col).numFmt = FMT_DASH;
      row.getCell(10).numFmt = FMT_PCT;
      row.getCell(11).numFmt = FMT_INT;

      applyTop3RankStyle(row.getCell(1), i + 1);
      applyHighReturStyle(row.getCell(10), pctRetur, g.returQty, 3);
      applyPhaseStyle(row.getCell(13), g.lifecycle);
    });

    const lastRow = Math.max(4, items.length + 3);
    const tRow = ws.getRow(lastRow + 1);
    tRow.height = 22;
    tRow.getCell(2).value = 'TOTAL (SESUAI FILTER)';
    tRow.getCell(3).value = { formula: `SUBTOTAL(9,C4:C${lastRow})`, result: items.reduce((s, x) => s + x.netQty, 0) };
    tRow.getCell(4).value = { formula: `SUBTOTAL(9,D4:D${lastRow})`, result: items.reduce((s, x) => s + x.netQty, 0) / effectiveMonths };
    tRow.getCell(5).value = { formula: `SUBTOTAL(9,E4:E${lastRow})`, result: items.reduce((s, x) => s + x.branches.TSBJ, 0) };
    tRow.getCell(6).value = { formula: `SUBTOTAL(9,F4:F${lastRow})`, result: items.reduce((s, x) => s + x.branches.TSBS, 0) };
    tRow.getCell(7).value = { formula: `SUBTOTAL(9,G4:G${lastRow})`, result: items.reduce((s, x) => s + x.branches.TSSR, 0) };
    tRow.getCell(8).value = { formula: `SUBTOTAL(9,H4:H${lastRow})`, result: items.reduce((s, x) => s + x.branches.UTM, 0) };
    tRow.getCell(9).value = { formula: `SUBTOTAL(9,I4:I${lastRow})`, result: items.reduce((s, x) => s + x.returQty, 0) };
    tRow.getCell(11).value = { formula: `SUBTOTAL(9,K4:K${lastRow})`, result: items.reduce((s, x) => s + x.netOmzet, 0) };
    for (let col = 1; col <= 13; col++) {
      const cell = tRow.getCell(col);
      cell.fill = FILL_TOTAL;
      cell.font = { name: 'Calibri', size: 10, bold: true };
      cell.border = BORDER_THIN;
      if (col >= 3 && col <= 11) cell.alignment = { horizontal: 'right', vertical: 'middle' };
    }
    for (const col of [3, 5, 6, 7, 8, 9, 11]) tRow.getCell(col).numFmt = FMT_INT;
    tRow.getCell(4).numFmt = FMT_DEC1;

    ws.columns = [
      { width: 7 }, { width: 44 }, { width: 10 }, { width: 10 },
      { width: 8 }, { width: 8 }, { width: 8 }, { width: 8 }, { width: 8 }, { width: 9 }, { width: 17 }, { width: 11 }, { width: 10 },
    ];
    ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: lastRow, column: 13 } };
  });

  for (const sheet of wb.worksheets) {
    applyPrintSetup(sheet, { orientation: 'landscape', fitToWidth: 1, fitToHeight: 0, printTitlesRow: '1:3' });
  }

  const outPath = await writeWorkbookAtomically(wb, rawOutPath, { overwrite });
  return { topTabs: topCats.map((c) => c.jenis), outPath };
}

async function main() {
  const args = parseArgs(process.argv);
  const dayPaths = args.dir ? resolveDayPaths(args.date) : ensureDayDirs(args.date);
  const inputDir = args.dir || dayPaths.inputDir;

  const { salesFile, returFile, duplicateWarnings } = await detectSalesAndReturFiles(inputDir);
  if (!salesFile) {
    throw new Error(
      `Tidak ditemukan file "Laporan Jual Per Item Per Gudang" (Invoice*.xlsx) di ${inputDir}.\n` +
        `Ekspor Laporan Jual Per Item Per Gudang (-- Semua Gudang --) ke folder input tersebut.`
    );
  }

  const salesPeriod = evaluatePeriodGuard(salesFile.periodeText, 90, args.date);
  const returPeriod = returFile ? evaluatePeriodGuard(returFile.periodeText, 90, args.date) : null;

  const guardErrors = [];
  const guardWarnings = [...(duplicateWarnings || [])];
  const pCheck = checkPeriodGuardStrict(salesPeriod, 90, 'Laporan Jual Per Item');
  if (!pCheck.ok) {
    if (pCheck.blocking) guardErrors.push(pCheck.message);
    else guardWarnings.push(pCheck.message);
  }
  if (returPeriod) {
    const rCheck = checkPeriodGuardStrict(returPeriod, 90, 'Laporan Retur Jual');
    if (!rCheck.ok) {
      if (rCheck.blocking) guardErrors.push(rCheck.message);
      else guardWarnings.push(rCheck.message);
    }
  }
  const fw1 = checkFileFreshness(salesFile, args.date, 'Laporan Jual', 1);
  if (fw1) guardWarnings.push(fw1);
  const fw2 = checkFileFreshness(returFile, args.date, 'Laporan Retur', 1);
  if (fw2) guardWarnings.push(fw2);
  enforceGuards({ errors: guardErrors, warnings: guardWarnings, force: args.force });

  const masterPath = resolveDatasheetMaster({ inputDir, explicitPath: args.master });
  const masterByKode = await loadDatasheetMeta(masterPath);
  const salesData = await readSalesDetailed(salesFile.path, masterByKode);
  const returData = await readReturDetailed(returFile?.path, masterByKode);

  console.log('=== FILE SUMBER TOP SALES ===');
  console.log(`  Input Dir  : ${inputDir}`);
  console.log(`  Penjualan  : ${salesFile.name} [${salesPeriod.label}] (${salesData.rows.length} baris)`);
  console.log(`  Retur Jual : ${returFile ? `${returFile.name} (${returData.rowCount} baris)` : '(tidak ada -> Retur = 0)'}`);
  console.log(`  Master     : ${masterPath || '(tidak ada)'}`);

  const deviceMaster = await loadDeviceMaster();
  console.log(`  Devices    : ${deviceMaster.sourcePath || '(tidak ada)'} (${deviceMaster.count} model)`);

  const agg = aggregateTopSales(salesData.rows, returData, deviceMaster);
  const rawOut = args.out || path.join(dayPaths.outputDirs.analisa, `05_Top_Sales_${args.date}.xlsx`);
  const { topTabs: topTabNames, outPath } = await writeWorkbook(rawOut, agg, {
    salesFile,
    returFile,
    salesPeriod,
    topTabs: args.topTabs,
    overwrite: args.overwrite,
  });

  console.log('\n=== RINGKASAN TOP SALES PER KATEGORI ===');
  console.log(`  Total Kategori : ${agg.categories.length} kategori | ${agg.grupList.length} grup | ${agg.skuList.length} SKU`);
  console.log(`  Top ${topTabNames.length} Tab      : ${topTabNames.join(', ')}`);
  console.log(`  Output File    : ${outPath}`);
}

main().catch((err) => {
  console.error('ERROR:', err.message);
  process.exit(1);
});
