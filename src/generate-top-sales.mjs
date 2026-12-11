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
  resolveSafeOutputPath,
} from './ops-paths.mjs';
import {
  STORE_BRANCHES,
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
const FILL_TOTAL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
const FILL_WARN = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };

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

async function writeWorkbook(outPath, { categories, grupList, skuList, deviceList = [] }, { salesFile, returFile, salesPeriod, topTabs }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Ketoko Purchasing Intelligence';
  wb.created = new Date();
  wb.calcProperties.fullCalcOnLoad = true;
  const usedNames = new Set();

  // 1. Ringkasan Kategori
  const s1 = wb.addWorksheet('1_Ringkasan_Kategori', { views: [{ state: 'frozen', ySplit: 3 }] });
  usedNames.add('1_RINGKASAN_KATEGORI');
  s1.getCell('A1').value = `RINGKASAN PENJUALAN PER KATEGORI (${salesPeriod?.label || salesFile.name})`;
  s1.mergeCells('A1:H1');
  s1.getCell('A1').font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FF1E3A5F' } };
  s1.getCell('A2').value = `Sumber: ${salesFile.name}${returFile ? ` | Retur: ${returFile.name}` : ' (tanpa file retur)'}`;
  s1.mergeCells('A2:H2');
  s1.getCell('A2').font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF475569' } };

  styleHeaderRow(s1, 3, ['Rank', 'Kategori (Jenis)', 'Net Qty', 'Gross Jual', 'Retur', '% Retur', 'Omzet Net (Rp)', 'Jumlah Grup']);
  categories.forEach((c, idx) => {
    const r = 4 + idx;
    const row = s1.getRow(r);
    row.height = 20;
    const pctRetur = c.grossQty > 0 ? c.returQty / c.grossQty : 0;
    row.getCell(1).value = idx + 1;
    row.getCell(2).value = c.jenis;
    row.getCell(3).value = c.netQty;
    row.getCell(4).value = c.grossQty;
    row.getCell(5).value = c.returQty;
    row.getCell(6).value = pctRetur;
    row.getCell(7).value = c.netOmzet;
    row.getCell(8).value = c.grupCount;

    for (let col = 1; col <= 8; col++) {
      const cell = row.getCell(col);
      cell.font = { name: 'Calibri', size: 10, bold: col === 3 };
      cell.border = BORDER_THIN;
      cell.alignment = { vertical: 'middle', horizontal: col === 1 ? 'center' : col === 2 ? 'left' : 'right' };
    }
    for (const col of [3, 4, 5, 7, 8]) row.getCell(col).numFmt = '#,##0';
    row.getCell(6).numFmt = '0.0%';
    if (pctRetur >= 0.05 && c.returQty >= 5) {
      row.getCell(6).fill = FILL_WARN;
      row.getCell(6).font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF991B1B' } };
    }
  });

  const lastCatRow = Math.max(4, categories.length + 3);
  const totRow = s1.getRow(lastCatRow + 1);
  totRow.height = 22;
  totRow.getCell(2).value = 'GRAND TOTAL';
  totRow.getCell(3).value = { formula: `SUM(C4:C${lastCatRow})`, result: categories.reduce((s, x) => s + x.netQty, 0) };
  totRow.getCell(4).value = { formula: `SUM(D4:D${lastCatRow})`, result: categories.reduce((s, x) => s + x.grossQty, 0) };
  totRow.getCell(5).value = { formula: `SUM(E4:E${lastCatRow})`, result: categories.reduce((s, x) => s + x.returQty, 0) };
  totRow.getCell(6).value = { formula: `IF(D${lastCatRow + 1}>0,E${lastCatRow + 1}/D${lastCatRow + 1},0)`, result: 0 };
  totRow.getCell(7).value = { formula: `SUM(G4:G${lastCatRow})`, result: categories.reduce((s, x) => s + x.netOmzet, 0) };
  totRow.getCell(8).value = { formula: `SUM(H4:H${lastCatRow})`, result: categories.reduce((s, x) => s + x.grupCount, 0) };
  for (let col = 1; col <= 8; col++) {
    const cell = totRow.getCell(col);
    cell.fill = FILL_TOTAL;
    cell.font = { name: 'Calibri', size: 10, bold: true };
    cell.border = BORDER_THIN;
    if (col >= 3) cell.alignment = { horizontal: 'right', vertical: 'middle' };
  }
  for (const col of [3, 4, 5, 7, 8]) totRow.getCell(col).numFmt = '#,##0';
  totRow.getCell(6).numFmt = '0.0%';

  s1.columns = [{ width: 7 }, { width: 28 }, { width: 12 }, { width: 12 }, { width: 10 }, { width: 10 }, { width: 18 }, { width: 13 }];
  s1.autoFilter = { from: { row: 3, column: 1 }, to: { row: lastCatRow, column: 8 } };

  // 2B. Top Per Device (Agregasi lintas semua kategori sparepart per tipe HP)
  if (deviceList.length > 0) {
    const sDev = wb.addWorksheet('2B_Top_Per_Device', { views: [{ state: 'frozen', xSplit: 3, ySplit: 2 }] });
    usedNames.add('2B_TOP_PER_DEVICE');
    sDev.getCell('A1').value = `TOP TIPE HP PALING LAKU LINTAS SEMUA KATEGORI SPAREPART (${deviceList.length} model HP terdeteksi dari Device_Master)`;
    sDev.mergeCells('A1:I1');
    sDev.getCell('A1').font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF1E3A5F' } };
    styleHeaderRow(sDev, 2, [
      'Rank', 'Brand', 'Model HP', 'Model Code', 'Tahun Rilis', 'Fase', 'Total Net Qty', 'Omzet Net (Rp)', 'Top Kategori Terjual',
    ]);
    deviceList.forEach((d, idx) => {
      const r = 3 + idx;
      const row = sDev.getRow(r);
      row.height = 20;
      row.getCell(1).value = idx + 1;
      row.getCell(2).value = d.brand;
      row.getCell(3).value = d.device;
      row.getCell(4).value = d.modelCodes;
      row.getCell(5).value = d.releaseYear;
      row.getCell(6).value = d.lifecycle;
      row.getCell(7).value = d.netQty;
      row.getCell(8).value = d.netOmzet;
      row.getCell(9).value = d.catSummary;
      for (let col = 1; col <= 9; col++) {
        const cell = row.getCell(col);
        cell.font = { name: 'Calibri', size: 10, bold: col === 7 };
        cell.border = BORDER_THIN;
        cell.alignment = {
          vertical: 'middle',
          horizontal: col === 1 || col === 5 || col === 6 ? 'center' : col === 7 || col === 8 ? 'right' : 'left',
        };
      }
      row.getCell(7).numFmt = '#,##0';
      row.getCell(8).numFmt = '#,##0';
    });
    sDev.columns = [
      { width: 7 }, { width: 12 }, { width: 24 }, { width: 20 },
      { width: 12 }, { width: 11 }, { width: 14 }, { width: 18 }, { width: 48 },
    ];
    sDev.autoFilter = { from: { row: 2, column: 1 }, to: { row: Math.max(2, deviceList.length + 2), column: 9 } };
  }

  // 2. Top Per Kategori (Semua Grup)
  const s2 = wb.addWorksheet('2_Top_Per_Kategori', { views: [{ state: 'frozen', xSplit: 3, ySplit: 2 }] });
  usedNames.add('2_TOP_PER_KATEGORI');
  s2.getCell('A1').value = 'Gunakan AutoFilter di kolom A (Kategori), K (Tahun Rilis), atau L (Fase) — otomatis urut Rank #1 terbanyak.';
  s2.mergeCells('A1:L1');
  s2.getCell('A1').font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF475569' } };
  styleHeaderRow(s2, 2, ['Kategori', 'Rank', 'Nama Grup', 'Net Qty', 'TSBJ', 'TSBS', 'TSSR', 'UTM', 'Retur', 'Omzet Net (Rp)', 'Tahun Rilis', 'Fase']);

  grupList.forEach((g, idx) => {
    const r = 3 + idx;
    const row = s2.getRow(r);
    row.height = 20;
    row.getCell(1).value = g.jenis;
    row.getCell(2).value = g.rankInCat;
    row.getCell(3).value = g.grup;
    row.getCell(4).value = g.netQty;
    row.getCell(5).value = g.branches.TSBJ;
    row.getCell(6).value = g.branches.TSBS;
    row.getCell(7).value = g.branches.TSSR;
    row.getCell(8).value = g.branches.UTM;
    row.getCell(9).value = g.returQty;
    row.getCell(10).value = g.netOmzet;
    row.getCell(11).value = g.releaseYear || '';
    row.getCell(12).value = g.lifecycle || '';

    for (let col = 1; col <= 12; col++) {
      const cell = row.getCell(col);
      cell.font = { name: 'Calibri', size: 10, bold: col === 4 };
      cell.border = BORDER_THIN;
      cell.alignment = { vertical: 'middle', horizontal: col === 2 || col >= 11 ? 'center' : col <= 3 ? 'left' : 'right' };
    }
    for (let col = 4; col <= 10; col++) row.getCell(col).numFmt = '#,##0';
  });
  s2.columns = [
    { width: 22 }, { width: 7 }, { width: 42 }, { width: 11 },
    { width: 9 }, { width: 9 }, { width: 9 }, { width: 9 }, { width: 9 }, { width: 17 }, { width: 12 }, { width: 11 },
  ];
  s2.autoFilter = { from: { row: 2, column: 1 }, to: { row: Math.max(2, grupList.length + 2), column: 12 } };

  // 3. Detail Per SKU
  const s3 = wb.addWorksheet('3_Top_Detail_SKU', { views: [{ state: 'frozen', xSplit: 3, ySplit: 2 }] });
  usedNames.add('3_TOP_DETAIL_SKU');
  s3.getCell('A1').value = 'Rincian per SKU (untuk membandingkan merek/kualitas di dalam 1 grup yang sama).';
  s3.mergeCells('A1:K1');
  s3.getCell('A1').font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF475569' } };
  styleHeaderRow(s3, 2, ['Kategori', 'Nama Grup', 'Kode Item', 'Nama Item', 'Net Qty', 'TSBJ', 'TSBS', 'TSSR', 'UTM', 'Retur', 'Omzet Net (Rp)']);

  skuList.forEach((s, idx) => {
    const r = 3 + idx;
    const row = s3.getRow(r);
    row.height = 20;
    row.getCell(1).value = s.jenis;
    row.getCell(2).value = s.grup;
    row.getCell(3).value = s.kode;
    row.getCell(4).value = s.nama;
    row.getCell(5).value = s.netQty;
    row.getCell(6).value = s.branches.TSBJ;
    row.getCell(7).value = s.branches.TSBS;
    row.getCell(8).value = s.branches.TSSR;
    row.getCell(9).value = s.branches.UTM;
    row.getCell(10).value = s.returQty;
    row.getCell(11).value = s.netOmzet;

    for (let col = 1; col <= 11; col++) {
      const cell = row.getCell(col);
      cell.font = { name: 'Calibri', size: 10, bold: col === 5 };
      cell.border = BORDER_THIN;
      cell.alignment = { vertical: 'middle', horizontal: col <= 4 ? 'left' : 'right' };
    }
    for (let col = 5; col <= 11; col++) row.getCell(col).numFmt = '#,##0';
  });
  s3.columns = [
    { width: 20 }, { width: 34 }, { width: 13 }, { width: 42 }, { width: 11 },
    { width: 9 }, { width: 9 }, { width: 9 }, { width: 9 }, { width: 9 }, { width: 17 },
  ];
  s3.autoFilter = { from: { row: 2, column: 1 }, to: { row: Math.max(2, skuList.length + 2), column: 11 } };

  // 4..8. Tab Terpisah Top 5 Kategori Terbesar
  const topCats = categories.slice(0, topTabs);
  topCats.forEach((cat, idx) => {
    const tabName = safeSheetName(`${4 + idx}_Top${idx + 1}`, cat.jenis, usedNames);
    const ws = wb.addWorksheet(tabName, { views: [{ state: 'frozen', xSplit: 2, ySplit: 2 }] });
    const items = grupList.filter((g) => g.jenis === cat.jenis);
    ws.getCell('A1').value = `TOP #${idx + 1} KATEGORI: ${cat.jenis} — ${items.length} grup | Total Net: ${cat.netQty.toLocaleString('id-ID')} pcs | Omzet: Rp ${cat.netOmzet.toLocaleString('id-ID')}`;
    ws.mergeCells('A1:I1');
    ws.getCell('A1').font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF1E3A5F' } };
    styleHeaderRow(ws, 2, ['Rank', 'Nama Grup', 'Net Qty', 'TSBJ', 'TSBS', 'TSSR', 'UTM', 'Retur', 'Omzet Net (Rp)']);

    items.forEach((g, i) => {
      const r = 3 + i;
      const row = ws.getRow(r);
      row.height = 20;
      row.getCell(1).value = i + 1;
      row.getCell(2).value = g.grup;
      row.getCell(3).value = g.netQty;
      row.getCell(4).value = g.branches.TSBJ;
      row.getCell(5).value = g.branches.TSBS;
      row.getCell(6).value = g.branches.TSSR;
      row.getCell(7).value = g.branches.UTM;
      row.getCell(8).value = g.returQty;
      row.getCell(9).value = g.netOmzet;

      for (let col = 1; col <= 9; col++) {
        const cell = row.getCell(col);
        cell.font = { name: 'Calibri', size: 10, bold: col === 3 };
        cell.border = BORDER_THIN;
        cell.alignment = { vertical: 'middle', horizontal: col === 1 ? 'center' : col === 2 ? 'left' : 'right' };
      }
      for (let col = 3; col <= 9; col++) row.getCell(col).numFmt = '#,##0';
    });

    ws.columns = [{ width: 7 }, { width: 46 }, { width: 11 }, { width: 9 }, { width: 9 }, { width: 9 }, { width: 9 }, { width: 9 }, { width: 17 }];
    ws.autoFilter = { from: { row: 2, column: 1 }, to: { row: Math.max(2, items.length + 2), column: 9 } };
  });

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  await wb.xlsx.writeFile(outPath);
  return topCats.map((c) => c.jenis);
}

async function main() {
  const args = parseArgs(process.argv);
  const dayPaths = args.dir ? resolveDayPaths(args.date) : ensureDayDirs(args.date);
  const inputDir = args.dir || dayPaths.inputDir;

  const { salesFile, returFile } = await detectSalesAndReturFiles(inputDir);
  if (!salesFile) {
    throw new Error(
      `Tidak ditemukan file "Laporan Jual Per Item Per Gudang" (Invoice*.xlsx) di ${inputDir}.\n` +
        `Ekspor Laporan Jual Per Item Per Gudang (-- Semua Gudang --) ke folder input tersebut.`
    );
  }

  const salesPeriod = evaluatePeriodGuard(salesFile.periodeText, 90);
  const returPeriod = returFile ? evaluatePeriodGuard(returFile.periodeText, 90) : null;

  const guardErrors = [];
  const guardWarnings = [];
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
  const outPath = resolveSafeOutputPath(rawOut, args.overwrite);
  const topTabNames = await writeWorkbook(outPath, agg, {
    salesFile,
    returFile,
    salesPeriod,
    topTabs: args.topTabs,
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
