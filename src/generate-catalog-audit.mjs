#!/usr/bin/env node
/**
 * 1-Click Catalog Audit & STOP ORDER Cleanup Generator
 *
 * Menggabungkan:
 *   - Datasheet_Master.xlsx (terbaru)
 *   - Device_Master.xlsx (Latest Release Year dari seluruh tipe kompatibel!)
 *   - Laporan Penjualan 90H & Retur (opsional, dari input/ hari itu)
 *   - Stok Ready TSGD (opsional, dari input/ hari itu)
 *
 * Menghasilkan:
 *   ~/Downloads/Ketoko_Ops/<YYYY-MM-DD>/output/06_Audit_Katalog_<YYYY-MM-DD>.xlsx
 *     1. 1_Ringkasan_Audit        : Rekap jumlah SKU per status aksi & lifecycle
 *     2. 2_Kandidat_STOP_ORDER    : Daftar fokus SKU HP lama (LEGACY) dengan penjualan 90H = 0
 *     3. 3_Full_Datasheet_Audit   : Seluruh Datasheet + Tahun Rilis + Fase + Sales + Stok (AutoFilter)
 *     4. 4_Matriks_Kelengkapan_HP : Matriks kelengkapan kategori sparepart per HP NEW/PRIME
 *
 * Pemakaian:
 *   ketoko audit
 *   ketoko audit --date 2026-12-11 --cutoff-year 2019
 */

import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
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
  detectSalesAndReturFiles,
  loadDatasheetMeta,
  readReturDetailed,
  readSalesDetailed,
} from './sales-reader.mjs';
import { loadDeviceMaster } from './device-master.mjs';

function parseArgs(argv) {
  const args = {
    date: getLocalDateStr(),
    dir: null,
    out: null,
    master: null,
    cutoffYear: 2019,
    overwrite: false,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--date' && argv[i + 1]) args.date = argv[++i].trim();
    else if (a === '--dir' && argv[i + 1]) args.dir = path.resolve(expandHome(argv[++i]));
    else if (a === '--out' && argv[i + 1]) args.out = path.resolve(expandHome(argv[++i]));
    else if (a === '--master' && argv[i + 1]) args.master = argv[++i];
    else if (a === '--cutoff-year' && argv[i + 1]) args.cutoffYear = Number(argv[++i]) || 2019;
    else if (a === '--overwrite') args.overwrite = true;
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
const FILL_RED = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };
const FILL_YELLOW = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
const FILL_GREEN = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCFCE7' } };
const FILL_GRAY = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };

function cellStr(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object' && 'result' in v) return String(v.result ?? '').trim();
  if (typeof v === 'object' && 'richText' in v) return v.richText.map((t) => t.text).join('').trim();
  return String(v).trim();
}

function cellNum(v) {
  if (typeof v === 'number') return v;
  if (v && typeof v === 'object' && 'result' in v) return Number(v.result) || 0;
  const n = Number(String(v || '').replace(/[^0-9.-]/g, ''));
  return Number.isFinite(n) ? n : 0;
}

function styleHeader(ws, rowIdx, headers) {
  const row = ws.getRow(rowIdx);
  row.height = 24;
  headers.forEach((h, i) => {
    const c = row.getCell(i + 1);
    c.value = h;
    c.fill = FILL_HEADER;
    c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    c.border = BORDER_THIN;
  });
}

async function readStokTsgd(inputDir) {
  const map = new Map(); // kode -> qty
  if (!inputDir || !fs.existsSync(inputDir)) return { file: null, map };
  const files = fs
    .readdirSync(inputDir)
    .filter((f) => f.toLowerCase().endsWith('.xlsx') && !f.startsWith('.~lock.') && !f.startsWith('~$'))
    .map((f) => ({ name: f, path: path.join(inputDir, f), mtimeMs: fs.statSync(path.join(inputDir, f)).mtimeMs }))
    .sort((a, b) => b.mtimeMs - a.mtimeMs);

  let detected = null;
  for (const f of files) {
    if (/tsgd|stok.*ready|flat.*picking/i.test(f.name)) {
      detected = f;
      break;
    }
  }
  if (!detected) return { file: null, map };

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(detected.path);
  const ws = wb.worksheets[0];
  let headerRow = 1;
  let kodeCol = 1;
  let stokCol = 0;

  for (let r = 1; r <= Math.min(10, ws.rowCount); r++) {
    const vals = [];
    ws.getRow(r).eachCell((c, col) => vals.push({ col, txt: cellStr(c.value).toLowerCase() }));
    const k = vals.find((v) => /kode\s*item/.test(v.txt));
    const s = vals.find((v) => /stok\s*akhir|stok\s*ready|^stok$/.test(v.txt));
    if (k && s) {
      headerRow = r;
      kodeCol = k.col;
      stokCol = s.col;
      break;
    }
  }
  if (!stokCol) return { file: detected.name, map };

  for (let r = headerRow + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const kode = cellStr(row.getCell(kodeCol).value).toUpperCase();
    if (!kode) continue;
    const qty = cellNum(row.getCell(stokCol).value);
    map.set(kode, (map.get(kode) || 0) + qty);
  }
  return { file: detected.name, map };
}

async function readFullDatasheet(masterPath) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(masterPath);
  const ws = wb.worksheets[0];
  const headers = {};
  ws.getRow(1).eachCell((c, col) => {
    headers[cellStr(c.value).toLowerCase()] = col;
  });

  const cKode = headers['kodeitem'] || headers['kode item'] || 1;
  const cNama = headers['namaitem'] || headers['nama item'] || 4;
  const cJenis = headers['jenis'] || 5;
  const cMerek = headers['merek'] || 6;
  const cRak = headers['rak'] || 7;
  const cKet = headers['keterangan'] || 12;

  const items = [];
  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const kode = cellStr(row.getCell(cKode).value).toUpperCase();
    const nama = cellStr(row.getCell(cNama).value);
    if (!kode && !nama) continue;
    items.push({
      kode,
      nama,
      jenis: cellStr(row.getCell(cJenis).value).toUpperCase(),
      merek: cellStr(row.getCell(cMerek).value).toUpperCase(),
      rak: cellStr(row.getCell(cRak).value),
      keterangan: cellStr(row.getCell(cKet).value),
    });
  }
  return items;
}

const MATRIX_CATS = [
  { key: 'LCD', label: 'LCD', match: (j) => /LCD|TOUCHSCREEN/.test(j) },
  { key: 'BATT', label: 'Baterai', match: (j) => /BATT/.test(j) },
  { key: 'PCB', label: 'Board/Flx Cas', match: (j) => /BOARD|CHARGER/.test(j) && !/^CHARGER$/.test(j) },
  { key: 'BACK', label: 'Backdoor', match: (j) => /BACKDOOR/.test(j) },
  { key: 'FLEX', label: 'Flexible', match: (j) => /^FLEXIBLE/.test(j) },
  { key: 'SIM', label: 'Simtray', match: (j) => /SIMTRAY/.test(j) },
  { key: 'FRAME', label: 'Frame/Bezzel', match: (j) => /FRAME/.test(j) },
  { key: 'BTN', label: 'Tombol', match: (j) => /TOMBOL/.test(j) },
  { key: 'CAM', label: 'Kamera/Kaca', match: (j) => /KAMERA/.test(j) },
];

async function main() {
  const args = parseArgs(process.argv);
  const dayPaths = args.dir ? resolveDayPaths(args.date) : ensureDayDirs(args.date);
  const inputDir = args.dir || dayPaths.inputDir;

  const masterPath = resolveDatasheetMaster({ inputDir, explicitPath: args.master });
  if (!masterPath) {
    throw new Error('Datasheet_Master.xlsx tidak ditemukan di input/, _master/, maupun data/master/.');
  }

  const deviceMaster = await loadDeviceMaster();
  const items = await readFullDatasheet(masterPath);

  // Opsional: Sales 90H, Retur, Stok TSGD
  const { salesFile, returFile } = await detectSalesAndReturFiles(inputDir);
  const netSalesByKode = new Map();
  if (salesFile) {
    const masterByKode = await loadDatasheetMeta(masterPath);
    const salesData = await readSalesDetailed(salesFile.path, masterByKode);
    const returData = await readReturDetailed(returFile?.path, masterByKode);
    for (const r of salesData.rows) {
      netSalesByKode.set(r.kode, (netSalesByKode.get(r.kode) || 0) + r.qty);
    }
    for (const [kode, ret] of returData.byKode.entries()) {
      netSalesByKode.set(kode, Math.max(0, (netSalesByKode.get(kode) || 0) - ret.qty));
    }
  }
  const hasSales = Boolean(salesFile);
  const stokInfo = await readStokTsgd(inputDir);
  const hasStok = Boolean(stokInfo.file);

  // Enrich setiap item Datasheet + bangun matriks kelengkapan per device
  const deviceCoverage = new Map(); // device_id -> { rec, cats: Set, totalSku, netSales90 }
  for (const rec of deviceMaster.records) {
    deviceCoverage.set(rec.device_id, {
      rec,
      cats: new Set(),
      totalSku: 0,
      netSales90: 0,
    });
  }

  const enriched = [];
  const actionSummary = new Map();

  for (const it of items) {
    const dm = deviceMaster.matchText(`${it.nama} ${it.rak}`, it.keterangan);
    const netSales = netSalesByKode.get(it.kode) || 0;
    const stokTsgd = stokInfo.map.get(it.kode) || 0;

    let action = 'Aktif Normal';
    if (it.jenis === 'STOP ORDER') {
      action = 'Sudah STOP ORDER';
    } else if (!dm.matched) {
      action = 'Unmapped / Non-HP';
    } else if (dm.latestYear && dm.latestYear <= args.cutoffYear && dm.lifecycle === 'LEGACY') {
      if (hasSales && netSales > 0) {
        action = 'HP Legendaris (Masih Laku)';
      } else if (hasStok && stokTsgd > 0) {
        action = 'Cuci Gudang (Stok > 0)';
      } else {
        action = 'Kandidat STOP ORDER';
      }
    }

    actionSummary.set(action, (actionSummary.get(action) || 0) + 1);

    // Update coverage matrix untuk item aktif
    if (it.jenis !== 'STOP ORDER' && dm.matched) {
      const matchedCatKeys = MATRIX_CATS.filter((mc) => mc.match(it.jenis)).map((mc) => mc.key);
      for (const dev of dm.matches) {
        const cov = deviceCoverage.get(dev.device_id);
        if (!cov) continue;
        cov.totalSku++;
        cov.netSales90 += netSales;
        for (const ck of matchedCatKeys) cov.cats.add(ck);
      }
    }

    enriched.push({
      ...it,
      primaryBrand: dm.primary?.brand || '',
      matchedDevices: dm.devicesText,
      latestYear: dm.latestYear || '',
      lifecycle: dm.lifecycle || '',
      netSales,
      stokTsgd,
      action,
    });
  }

  // Kandidat STOP ORDER & Cuci Gudang (urut: Tahun tertua dulu, lalu Jenis, lalu Nama)
  const stopCandidates = enriched
    .filter((x) => x.action === 'Kandidat STOP ORDER' || x.action === 'Cuci Gudang (Stok > 0)')
    .sort((a, b) => {
      if (a.action !== b.action) return a.action.localeCompare(b.action);
      const yrDiff = (Number(a.latestYear) || 9999) - (Number(b.latestYear) || 9999);
      if (yrDiff !== 0) return yrDiff;
      if (a.jenis !== b.jenis) return a.jenis.localeCompare(b.jenis);
      return a.nama.localeCompare(b.nama);
    });

  // Matriks Kelengkapan HP (fokus HP NEW & PRIME rilis >= 2022 atau yang punya penjualan > 0)
  const matrixRows = [...deviceCoverage.values()]
    .filter((c) => (c.rec.release_year && c.rec.release_year >= 2022) || c.netSales90 >= 10)
    .sort((a, b) => b.netSales90 - a.netSales90 || (b.rec.release_year || 0) - (a.rec.release_year || 0));

  // ================= WRITE EXCEL =================
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Ketoko Purchasing Intelligence';
  wb.created = new Date();

  // Sheet 1: 1_Ringkasan_Audit
  const ws1 = wb.addWorksheet('1_Ringkasan_Audit', { views: [{ state: 'frozen', ySplit: 3 }] });
  ws1.getCell('A1').value = `AUDIT KESEHATAN KATALOG & KANDIDAT STOP ORDER (${args.date})`;
  ws1.mergeCells('A1:D1');
  ws1.getCell('A1').font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FF1E3A5F' } };
  ws1.getCell('A2').value = `Datasheet: ${path.basename(masterPath)} (${items.length} SKU) | Device_Master: ${deviceMaster.count} model | Cutoff HP Lama: <= ${args.cutoffYear}`;
  ws1.mergeCells('A2:D2');
  ws1.getCell('A2').font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF475569' } };

  styleHeader(ws1, 3, ['Status / Rekomendasi Aksi', 'Jumlah SKU', '% dari Total', 'Penjelasan']);
  const descMap = {
    'Kandidat STOP ORDER': `HP rilis <= ${args.cutoffYear}, Net Sales 90H = 0, Stok TSGD = 0 -> Aman ubah Jenis jadi STOP ORDER di Ketoko`,
    'Cuci Gudang (Stok > 0)': `HP rilis <= ${args.cutoffYear}, Net Sales 90H = 0, tapi Stok TSGD masih ada -> Habiskan / diskon dulu sebelum STOP ORDER`,
    'HP Legendaris (Masih Laku)': `HP rilis <= ${args.cutoffYear}, tapi masih ada penjualan di 90H -> Jangan di-STOP ORDER dulu, pantau stok ketat`,
    'Aktif Normal': `HP rilis > ${args.cutoffYear} (NEW / PRIME / MATURE) atau di-override PRIME`,
    'Sudah STOP ORDER': 'Sudah berstatus Jenis = STOP ORDER di Datasheet Ketoko',
    'Unmapped / Non-HP': 'Alat/IC/Charger/Aksesoris universal atau tipe HP sangat tua yang belum masuk Device_Master',
  };
  const orderKeys = [
    'Kandidat STOP ORDER',
    'Cuci Gudang (Stok > 0)',
    'HP Legendaris (Masih Laku)',
    'Aktif Normal',
    'Sudah STOP ORDER',
    'Unmapped / Non-HP',
  ];
  orderKeys.forEach((k, idx) => {
    const cnt = actionSummary.get(k) || 0;
    const row = ws1.getRow(4 + idx);
    row.height = 22;
    row.getCell(1).value = k;
    row.getCell(2).value = cnt;
    row.getCell(3).value = items.length ? cnt / items.length : 0;
    row.getCell(4).value = descMap[k] || '';
    for (let c = 1; c <= 4; c++) {
      row.getCell(c).font = { name: 'Calibri', size: 10, bold: c === 1 || c === 2 };
      row.getCell(c).border = BORDER_THIN;
      row.getCell(c).alignment = { vertical: 'middle', horizontal: c === 2 || c === 3 ? 'right' : 'left' };
    }
    row.getCell(2).numFmt = '#,##0';
    row.getCell(3).numFmt = '0.0%';
    if (k === 'Kandidat STOP ORDER') row.getCell(1).fill = FILL_RED;
    else if (k === 'Cuci Gudang (Stok > 0)') row.getCell(1).fill = FILL_YELLOW;
    else if (k === 'Aktif Normal') row.getCell(1).fill = FILL_GREEN;
    else if (k === 'Sudah STOP ORDER') row.getCell(1).fill = FILL_GRAY;
  });
  ws1.columns = [{ width: 28 }, { width: 14 }, { width: 14 }, { width: 78 }];

  // Sheet 2: 2_Kandidat_STOP_ORDER
  const ws2 = wb.addWorksheet('2_Kandidat_STOP_ORDER', { views: [{ state: 'frozen', xSplit: 2, ySplit: 2 }] });
  ws2.getCell('A1').value = `KANDIDAT PEMBERSIHAN DATA KETOKO (${stopCandidates.length} SKU HP rilis <= ${args.cutoffYear} dengan Net Sales 90H = 0). Gunakan AutoFilter untuk sortir per Jenis / Tahun.`;
  ws2.mergeCells('A1:J1');
  ws2.getCell('A1').font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF991B1B' } };
  styleHeader(ws2, 2, [
    'Rekomendasi Aksi', 'Kode Item', 'Nama Item', 'Jenis Saat Ini', 'Rak / Grup',
    'Device Terdeteksi', 'Tahun Rilis Terbaru', 'Fase', 'Net Sales 90H', 'Stok TSGD',
  ]);
  stopCandidates.forEach((x, idx) => {
    const row = ws2.getRow(3 + idx);
    row.height = 19;
    row.getCell(1).value = x.action;
    row.getCell(2).value = x.kode;
    row.getCell(3).value = x.nama;
    row.getCell(4).value = x.jenis;
    row.getCell(5).value = x.rak;
    row.getCell(6).value = x.matchedDevices;
    row.getCell(7).value = x.latestYear;
    row.getCell(8).value = x.lifecycle;
    row.getCell(9).value = x.netSales;
    row.getCell(10).value = x.stokTsgd;
    for (let c = 1; c <= 10; c++) {
      row.getCell(c).font = { name: 'Calibri', size: 10, bold: c === 1 };
      row.getCell(c).border = BORDER_THIN;
      row.getCell(c).alignment = {
        vertical: 'middle',
        horizontal: c === 7 || c === 8 ? 'center' : c >= 9 ? 'right' : 'left',
      };
    }
    row.getCell(1).fill = x.action === 'Kandidat STOP ORDER' ? FILL_RED : FILL_YELLOW;
    row.getCell(9).numFmt = '#,##0';
    row.getCell(10).numFmt = '#,##0';
  });
  ws2.columns = [
    { width: 24 }, { width: 14 }, { width: 44 }, { width: 20 }, { width: 30 },
    { width: 28 }, { width: 14 }, { width: 11 }, { width: 13 }, { width: 12 },
  ];
  ws2.autoFilter = { from: { row: 2, column: 1 }, to: { row: Math.max(2, stopCandidates.length + 2), column: 10 } };

  // Sheet 3: 3_Full_Datasheet_Audit
  const ws3 = wb.addWorksheet('3_Full_Datasheet_Audit', { views: [{ state: 'frozen', xSplit: 2, ySplit: 2 }] });
  ws3.getCell('A1').value = `SELURUH DATASHEET MASTER (${enriched.length} SKU) DIPERKAYA TAHUN RILIS & FASE DEVICE — Filter bebas tanpa merusak file Datasheet asli.`;
  ws3.mergeCells('A1:K1');
  ws3.getCell('A1').font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF475569' } };
  styleHeader(ws3, 2, [
    'Kode Item', 'Nama Item', 'Jenis', 'Rak / Grup', 'Brand HP',
    'Device Terdeteksi', 'Tahun Rilis Terbaru', 'Fase Device', 'Net Sales 90H', 'Stok TSGD', 'Rekomendasi Aksi',
  ]);
  enriched.forEach((x, idx) => {
    const row = ws3.getRow(3 + idx);
    row.getCell(1).value = x.kode;
    row.getCell(2).value = x.nama;
    row.getCell(3).value = x.jenis;
    row.getCell(4).value = x.rak;
    row.getCell(5).value = x.primaryBrand;
    row.getCell(6).value = x.matchedDevices;
    row.getCell(7).value = x.latestYear;
    row.getCell(8).value = x.lifecycle;
    row.getCell(9).value = x.netSales;
    row.getCell(10).value = x.stokTsgd;
    row.getCell(11).value = x.action;
    row.getCell(7).alignment = { horizontal: 'center' };
    row.getCell(8).alignment = { horizontal: 'center' };
    row.getCell(9).numFmt = '#,##0';
    row.getCell(10).numFmt = '#,##0';
  });
  ws3.columns = [
    { width: 14 }, { width: 44 }, { width: 20 }, { width: 30 }, { width: 12 },
    { width: 30 }, { width: 14 }, { width: 12 }, { width: 13 }, { width: 12 }, { width: 25 },
  ];
  ws3.autoFilter = { from: { row: 2, column: 1 }, to: { row: Math.max(2, enriched.length + 2), column: 11 } };

  // Sheet 4: 4_Matriks_Kelengkapan_HP
  const ws4 = wb.addWorksheet('4_Matriks_Kelengkapan_HP', { views: [{ state: 'frozen', xSplit: 3, ySplit: 2 }] });
  ws4.getCell('A1').value = 'MATRIKS KELENGKAPAN SPAREPART PER MODEL HP (HP Rilis >= 2022 atau Net Sales 90H >= 10) — Temukan lubang katalog yang belum ada di Ketoko!';
  ws4.mergeCells('A1:O1');
  ws4.getCell('A1').font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1E3A5F' } };
  styleHeader(ws4, 2, [
    'Brand', 'Model HP', 'Model Code', 'Tahun Rilis', 'Fase', 'Net Sales 90H',
    ...MATRIX_CATS.map((m) => m.label),
  ]);
  matrixRows.forEach((c, idx) => {
    const row = ws4.getRow(3 + idx);
    row.height = 19;
    row.getCell(1).value = c.rec.brand;
    row.getCell(2).value = c.rec.model_name;
    row.getCell(3).value = c.rec.model_codes.join(' | ');
    row.getCell(4).value = c.rec.release_year || '';
    row.getCell(5).value = c.rec.lifecycle || '';
    row.getCell(6).value = c.netSales90;
    MATRIX_CATS.forEach((mc, mIdx) => {
      const has = c.cats.has(mc.key);
      const cell = row.getCell(7 + mIdx);
      cell.value = has ? 'ADA' : '-';
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.border = BORDER_THIN;
      if (has) {
        cell.fill = FILL_GREEN;
        cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF166534' } };
      } else {
        cell.font = { name: 'Calibri', size: 9.5, color: { argb: 'FF94A3B8' } };
      }
    });
    for (let col = 1; col <= 6; col++) {
      row.getCell(col).font = { name: 'Calibri', size: 10, bold: col === 2 || col === 6 };
      row.getCell(col).border = BORDER_THIN;
      row.getCell(col).alignment = {
        vertical: 'middle',
        horizontal: col === 4 || col === 5 ? 'center' : col === 6 ? 'right' : 'left',
      };
    }
    row.getCell(6).numFmt = '#,##0';
  });
  ws4.columns = [
    { width: 12 }, { width: 22 }, { width: 18 }, { width: 11 }, { width: 10 }, { width: 13 },
    ...MATRIX_CATS.map(() => ({ width: 12 })),
  ];
  ws4.autoFilter = { from: { row: 2, column: 1 }, to: { row: Math.max(2, matrixRows.length + 2), column: 6 + MATRIX_CATS.length } };

  applyPrintSetup(ws1, { orientation: 'portrait', fitToWidth: 1, fitToHeight: 1, printTitlesRow: '1:3' });
  applyPrintSetup(ws2, { orientation: 'landscape', fitToWidth: 1, fitToHeight: 0, printTitlesRow: '1:2' });
  applyPrintSetup(ws3, { orientation: 'landscape', fitToWidth: 1, fitToHeight: 0, printTitlesRow: '1:2' });
  applyPrintSetup(ws4, { orientation: 'landscape', fitToWidth: 1, fitToHeight: 0, printTitlesRow: '1:2' });

  // Sheet 5: 5_Grup_Campur_Tier_Frame (urut dari Jual 90H tertinggi — prinsip 80/20!)
  const COLOR_PATTERNS = [
    ['BLACK', /\b(?:BLACK|HITAM|BLK|HTM)\b/i],
    ['WHITE', /\b(?:WHITE|PUTIH|WHT|PTH)\b/i],
    ['BLUE', /\b(?:BLUE|BIRU)\b/i],
    ['GREEN', /\b(?:GREEN|HIJAU)\b/i],
    ['GOLD', /\b(?:GOLD|EMAS)\b/i],
    ['RED', /\b(?:RED|MERAH)\b/i],
    ['PURPLE', /\b(?:PURPLE|UNGU|VIOLET)\b/i],
    ['PINK', /\b(?:PINK|ROSE)\b/i],
  ];
  const TIER_PATTERNS = [
    ['OLED/AMOLED', /\b(?:OLED|AMOLED|SUPER\s*AMOLED|SOFT\s*OLED|HARD\s*OLED)\b/i],
    ['ORI/COPOTAN', /\b(?:ORI\s*100|ORIGINAL|SEIN|SERVICE\s*PACK|COPOTAN|ORI\s*NEW)\b/i],
    ['INCELL/TFT', /\b(?:INCELL|IN-CELL|INCEL|TFT|\bINC\b)\b/i],
    ['OG/STD', /\b(?:OG|ORIGO|CROWN|SHINESTAR|LF|MGKU|MEETOO|DIAMOND|WIXEL|MOSHI|POZI|SUNSHINE)\b/i],
  ];
  const grupMap = new Map();
  for (const r of enriched) {
    if (String(r.jenis || '').toUpperCase() === 'STOP ORDER') continue;
    const rawRak = String(r.rak || '').trim();
    if (!rawRak) continue;
    const grup = rawRak.includes('|') ? rawRak.slice(0, rawRak.indexOf('|')).trim() : rawRak;
    if (!grup || /^(RAM|CHECKED|UMUM|LAINNYA)$/i.test(grup)) continue;
    const nk = grup.toUpperCase().replace(/\s+/g, ' ');
    if (!grupMap.has(nk)) {
      grupMap.set(nk, { grup, jenis: r.jenis || '', totalSales90: 0, skus: [] });
    }
    const g = grupMap.get(nk);
    g.totalSales90 += r.netSales || 0;
    g.skus.push(r);
  }

  const mixedGroups = [];
  for (const g of grupMap.values()) {
    if (g.skus.length < 2) continue;
    const tiers = new Set();
    const colors = new Set();
    let hasFrame = false;
    let hasNonFrame = false;
    const isLcd = /\bLCD\b/i.test(`${g.grup} ${g.jenis}`);
    const isColorSensitive = /\b(BACKDOOR|BACK\s*COVER|SIMTRAY|HOUSING|TOMBOL|MIDDLE|BEZZEL|BEZEL|KACA\s*KAMERA)\b/i.test(
      `${g.grup} ${g.jenis}`
    );

    for (const s of g.skus) {
      const nm = String(s.nama || '');
      for (const [tName, re] of TIER_PATTERNS) {
        if (re.test(nm)) tiers.add(tName);
      }
      if (isLcd) {
        if (/\+\s*FRAME|\bWITH\s*FRAME\b|\bW\/\s*FRAME\b/i.test(nm)) hasFrame = true;
        else hasNonFrame = true;
        // Untuk LCD hanya cek kontras BLACK vs WHITE (abaikan merek LF SILVER)
        if (/\b(?:BLACK|HITAM|BLK)\b/i.test(nm)) colors.add('BLACK');
        if (/\b(?:WHITE|PUTIH|WHT)\b/i.test(nm)) colors.add('WHITE');
      } else if (isColorSensitive) {
        for (const [cName, re] of COLOR_PATTERNS) {
          if (re.test(nm)) colors.add(cName);
        }
      }
    }

    const hasTierConflict =
      (tiers.has('OLED/AMOLED') && (tiers.has('INCELL/TFT') || tiers.has('OG/STD'))) ||
      (tiers.has('ORI/COPOTAN') && (tiers.has('INCELL/TFT') || tiers.has('OG/STD')));
    const hasFrameConflict = isLcd && hasFrame && hasNonFrame;
    const hasColorConflict = colors.size > 1;

    if (!hasTierConflict && !hasFrameConflict && !hasColorConflict) continue;

    const tags = [];
    const details = [];
    const advices = [];
    if (hasTierConflict) {
      tags.push('CAMPUR TIER');
      details.push(`Tier: ${[...tiers].join(' + ')}`);
      advices.push('Pisahkan Rak khusus OLED/ORI dari Incell/STD');
    }
    if (hasFrameConflict) {
      tags.push('CAMPUR +FRAME');
      details.push('Ada +FRAME & Non-Frame');
      advices.push('Pisahkan Rak khusus +FRAME');
    }
    if (hasColorConflict) {
      tags.push('CAMPUR WARNA');
      details.push(`Warna: ${[...colors].join(' + ')}`);
      advices.push('Pisahkan Rak per warna');
    }

    mixedGroups.push({
      grup: g.grup,
      jenis: g.jenis,
      totalSales90: g.totalSales90,
      skuCount: g.skus.length,
      conflictType: tags.join(' + '),
      detail: details.join(' | '),
      samples: g.skus
        .slice(0, 4)
        .map((x) => x.nama)
        .join(' ; '),
      advice: advices.join('; '),
    });
  }

  mixedGroups.sort((a, b) => b.totalSales90 - a.totalSales90 || b.skuCount - a.skuCount || a.grup.localeCompare(b.grup));

  const ws5 = wb.addWorksheet('5_Grup_Campur_Tier_Frame', { views: [{ state: 'frozen', xSplit: 2, ySplit: 2 }] });
  ws5.mergeCells('A1:I1');
  ws5.getCell('A1').value =
    `AUDIT GRUP CAMPUR TIER / +FRAME / WARNA (${mixedGroups.length} grup — diurutkan dari Jual 90H tertinggi, rapikan Top 20-30 dulu!)`;
  ws5.getCell('A1').font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF991B1B' } };
  styleHeader(ws5, 2, [
    'No',
    'Nama Grup (Rak)',
    'Jenis',
    'Jual 90H',
    'Jml SKU',
    'Jenis Konflik',
    'Detail Temuan',
    'Contoh SKU di Dalam Grup',
    'Saran Pemisahan',
  ]);
  mixedGroups.forEach((m, idx) => {
    const row = ws5.getRow(3 + idx);
    row.height = 20;
    const vals = [idx + 1, m.grup, m.jenis, m.totalSales90, m.skuCount, m.conflictType, m.detail, m.samples, m.advice];
    vals.forEach((v, i) => {
      const c = i + 1;
      const cell = row.getCell(c);
      cell.value = v;
      cell.font = { name: 'Calibri', size: 10, bold: c === 4 || c === 6 };
      cell.border = BORDER_THIN;
      cell.alignment = {
        vertical: 'middle',
        horizontal: c === 1 || c === 6 ? 'center' : c === 4 || c === 5 ? 'right' : 'left',
      };
      if (idx % 2 === 1) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
    });
    row.getCell(4).numFmt = '#,##0';
    row.getCell(5).numFmt = '#,##0';
    row.getCell(6).fill = m.conflictType.includes('FRAME') || m.conflictType.includes('TIER') ? FILL_RED : FILL_YELLOW;
  });
  ws5.columns = [
    { width: 6 },
    { width: 42 },
    { width: 18 },
    { width: 11 },
    { width: 10 },
    { width: 24 },
    { width: 32 },
    { width: 55 },
    { width: 36 },
  ];
  ws5.autoFilter = { from: { row: 2, column: 1 }, to: { row: Math.max(2, mixedGroups.length + 2), column: 9 } };
  applyPrintSetup(ws5, { orientation: 'landscape', fitToWidth: 1, fitToHeight: 0, printTitlesRow: '1:2' });

  const rawOut = args.out || path.join(dayPaths.outputDirs.analisa, `06_Audit_Katalog_${args.date}.xlsx`);
  const outPath = await writeWorkbookAtomically(wb, rawOut, { overwrite: args.overwrite });

  console.log('=== AUDIT KATALOG & KANDIDAT STOP ORDER ===');
  console.log(`  Datasheet      : ${masterPath} (${items.length} SKU)`);
  console.log(`  Device Master  : ${deviceMaster.sourcePath} (${deviceMaster.count} model)`);
  console.log(`  Sales 90H      : ${hasSales ? salesFile.name : '(tidak ada)'}`);
  console.log(`  Stok TSGD      : ${hasStok ? stokInfo.file : '(tidak ada)'}`);
  console.log(`  Kandidat STOP  : ${actionSummary.get('Kandidat STOP ORDER') || 0} SKU (Stok 0, Sales 0, <= ${args.cutoffYear})`);
  console.log(`  Cuci Gudang    : ${actionSummary.get('Cuci Gudang (Stok > 0)') || 0} SKU (Stok > 0, Sales 0, <= ${args.cutoffYear})`);
  console.log(`  HP Legendaris  : ${actionSummary.get('HP Legendaris (Masih Laku)') || 0} SKU (Masih laku walau <= ${args.cutoffYear})`);
  console.log(`  Grup Campur    : ${mixedGroups.length} grup (campur Tier OLED/ORI vs Incell, +Frame, atau Warna -> cek Sheet 5!)`);
  console.log(`  Output File    : ${outPath}`);
}

main().catch((err) => {
  console.error('ERROR:', err.message);
  process.exit(1);
});
