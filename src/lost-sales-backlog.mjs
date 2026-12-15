#!/usr/bin/env node
/**
 * Ketoko Lost Sales Backlog Engine (`_master/Lost_Sales_Backlog.xlsx`)
 *
 * Buku induk lintas-hari untuk mencegah item Lost Sales hilang dari radar setelah 14 hari,
 * sekaligus mencegah backlog basi lewat Auto-Close per-cabang & batas kedaluwarsa terpisah:
 *   - EKSISTING : aktif sampai 30 hari (atau Auto-Close saat cabang peminta ready / 3 hari Siap Transfer)
 *   - ITEM_BARU : aktif sampai 90 hari (akumulasi frekuensi lintas tanggal agar muncul saat broadcast supplier)
 *
 * Alur 4 Status Utama (bekerja penuh meski tanpa Outstanding PO):
 *   1. Belum Order          : Stok TSGD = 0 & cabang peminta masih 0 -> masuk radar PO & Supplier
 *   2. Parsial (TSGD Kurang): Stok TSGD > 0 tapi < jml cabang peminta -> sisa tetap masuk PO
 *   3. Siap Transfer        : Stok TSGD >= jml cabang peminta -> KELUAR dari PO (anti beli dobel), tetap pengingat transfer
 *   4. Selesai (Auto-Close) : Semua cabang peminta sudah stok > 0 di PO Khusus Grup, ATAU >= 3 hari di Siap Transfer
 *   (+ Tunggu PO bila ada Outstanding PO, Langka di Supplier bila cocok Barang_Langka.xlsx, Kedaluwarsa bila lewat batas)
 */

import ExcelJS from 'exceljs';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  ensureDayDirs,
  expandHome,
  getLocalDateStr,
  resolveBarangLangkaPath,
  resolveDatasheetMaster,
  resolveDayPaths,
  resolveLostSalesBacklogPath,
  writeWorkbookAtomically,
} from './ops-paths.mjs';
import { loadDeviceMaster } from './device-master.mjs';
import {
  detectSalesAndReturFiles,
  loadDatasheetMeta,
  parseNum,
  readReturDetailed,
  readSalesDetailed,
} from './sales-reader.mjs';
import {
  classifyDeviceStatus,
  daysBetween,
  normKey,
  readBarangLangkaWorkbook,
} from './barang-langka.mjs';
import {
  BORDER_THIN,
  FILL_AMBER_DARK,
  FILL_EMERALD,
  FILL_INPUT,
  FILL_NAVY,
  FILL_P1,
  FILL_P2,
  FILL_P3,
  FILL_P5,
  FILL_P6,
  FILL_SLATE,
  FILL_WHITE,
  FILL_ZEBRA,
  FONT_BASE,
  FONT_BOLD,
  FONT_DANGER,
  FONT_HDR,
  FONT_MUTED,
  FONT_SUCCESS,
  FONT_WARN,
  NUM_FMT_QTY_DASH,
  applyPrintSetup,
} from './excel-theme.mjs';

export const BACKLOG_SHEET = 'Backlog_Aktif';
export const RIWAYAT_LS_SHEET = 'Riwayat_Permintaan';

export const BACKLOG_HEADERS = [
  'Kunci_LS',
  'Tipe_Item',
  'Nama_Grup_Item',
  'Device_Model',
  'Tahun_Rilis',
  'Status_Device',
  'Status_Backlog',
  'Cabang_Belum_Terpenuhi',
  'Cabang_Sudah_Ready',
  'Total_Frekuensi',
  'Tgl_Pertama_Diminta',
  'Tgl_Terakhir_Diminta',
  'Tgl_Siap_Transfer',
  'Jual_90H',
  'Stok_TSGD_Sekarang',
  'PO_Jalan_Sekarang',
  'Status_Langka_Supplier',
  'Info_Supplier_Ready',
  'Catatan_Manual',
];

export const RIWAYAT_LS_HEADERS = [
  'Tanggal',
  'Cabang',
  'Kunci_LS',
  'Tipe_Item',
  'Nama_Grup_Item',
  'Frekuensi',
  'Sumber_File',
];

export const ACTIVE_PO_STATUSES = new Set(['Belum Order', 'Parsial (TSGD Kurang)', 'Langka di Supplier']);
export const ACTIVE_SUPPLIER_STATUSES = new Set(['Belum Order', 'Parsial (TSGD Kurang)', 'Langka di Supplier']);

const BRANCH_ALIAS_MAP = {
  BANJARAN: 'TSBJ',
  TSBJ: 'TSBJ',
  BOJONGSOANG: 'TSBS',
  TSBS: 'TSBS',
  SOREANG: 'TSSR',
  TSSR: 'TSSR',
  KOPO: 'UTM',
  KOPO_SAYATI: 'UTM',
  'KOPO SAYATI': 'UTM',
  SAYATI: 'UTM',
  UTAMA: 'UTM',
  UTM: 'UTM',
};

function str(v) {
  return v === null || v === undefined ? '' : String(v).trim();
}

function cellVal(cell) {
  const v = cell?.value;
  if (v && typeof v === 'object') {
    if (v.richText) return v.richText.map((t) => t.text).join('');
    if (v.formula !== undefined || v.sharedFormula !== undefined) return v.result;
  }
  return v ?? null;
}

export function normalizeBranchCode(raw) {
  const s = str(raw).toUpperCase().replace(/[^A-Z0-9\s_]/g, '').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  if (BRANCH_ALIAS_MAP[s]) return BRANCH_ALIAS_MAP[s];
  if (s.includes('BANJARAN')) return 'TSBJ';
  if (s.includes('BOJONG')) return 'TSBS';
  if (s.includes('SOREANG')) return 'TSSR';
  if (s.includes('KOPO') || s.includes('SAYATI') || s.includes('UTAMA')) return 'UTM';
  return s;
}

export function splitBranchList(raw) {
  return [
    ...new Set(
      str(raw)
        .split(/[,;/+&]+/)
        .map((x) => normalizeBranchCode(x))
        .filter((x) => x && x !== '-')
    ),
  ].sort();
}

export function makeKunciLs(tipeItem, namaGrupItem) {
  const t = str(tipeItem).toUpperCase() === 'ITEM_BARU' ? 'ITEM_BARU' : 'EKSISTING';
  return `${t} | ${normKey(namaGrupItem)}`;
}

/**
 * Evaluasi status Lost Sales Backlog (multi-cabang aware, Auto-Close, anti beli dobel, batas umur terpisah).
 */
export function evaluateLostSalesRecord(
  rec,
  {
    branchStocksByGrup = new Map(), // normGrup -> { TSBJ: n, TSBS: n, TSSR: n, UTM: n }
    stokTsgd = 0,
    poJalan = 0,
    jual90H = null,
    statusLangkaSupplier = '',
    refDateStr = getLocalDateStr(),
    cutoffYear = 2020,
    expiryExistingDays = 30,
    expiryNewItemDays = 90,
    autoCloseTransferDays = 3,
  } = {}
) {
  const tipeItem = str(rec.tipeItem).toUpperCase() === 'ITEM_BARU' ? 'ITEM_BARU' : 'EKSISTING';
  const statusDevice = classifyDeviceStatus(rec.tahunRilis, rec.lifecycle, cutoffYear);
  const nkGrup = normKey(rec.namaGrupItem);
  const branchStockMap = tipeItem === 'EKSISTING' ? branchStocksByGrup.get(nkGrup) || null : null;

  const prevPending = splitBranchList(rec.cabangBelumTerpenuhi);
  const prevReady = splitBranchList(rec.cabangSudahReady);
  const allRequested = [...new Set([...prevPending, ...prevReady])].sort();

  // Cek per cabang peminta: cabang yang stoknya > 0 di PO Khusus Grup langsung pindah ke Cabang_Sudah_Ready!
  let cabangBelum = [...prevPending];
  const cabangReadySet = new Set(prevReady);
  if (branchStockMap && cabangBelum.length > 0) {
    const stillPending = [];
    for (const br of cabangBelum) {
      if ((branchStockMap[br] || 0) > 0) {
        cabangReadySet.add(br);
      } else {
        stillPending.push(br);
      }
    }
    cabangBelum = stillPending;
  }

  const cabangSudahReady = [...cabangReadySet].sort();
  const manualSelesai =
    str(rec.statusBacklog).toLowerCase() === 'selesai' && !rec.hasNewRequestToday;

  const daysSinceLast = daysBetween(rec.tglTerakhirDiminta, refDateStr);
  const maxAge = tipeItem === 'ITEM_BARU' ? expiryNewItemDays : expiryExistingDays;

  let tglSiapTransfer = str(rec.tglSiapTransfer);
  let statusBacklog = 'Belum Order';

  if (manualSelesai) {
    statusBacklog = 'Selesai';
  } else if (tipeItem === 'EKSISTING' && allRequested.length > 0 && cabangBelum.length === 0) {
    // Seluruh cabang peminta sudah memiliki stok > 0!
    statusBacklog = 'Selesai';
  } else if (tipeItem === 'EKSISTING' && stokTsgd > 0 && stokTsgd >= Math.max(1, cabangBelum.length)) {
    if (!tglSiapTransfer) tglSiapTransfer = refDateStr;
    const daysInTransfer = daysBetween(tglSiapTransfer, refDateStr);
    if (daysInTransfer !== null && daysInTransfer >= autoCloseTransferDays && !rec.hasNewRequestToday) {
      statusBacklog = 'Selesai';
    } else {
      statusBacklog = 'Siap Transfer';
    }
  } else if (tipeItem === 'EKSISTING' && poJalan > 0) {
    statusBacklog = 'Tunggu PO';
    tglSiapTransfer = '';
  } else if (tipeItem === 'EKSISTING' && stokTsgd > 0) {
    statusBacklog = 'Parsial (TSGD Kurang)';
    tglSiapTransfer = '';
  } else if (daysSinceLast !== null && daysSinceLast > maxAge) {
    statusBacklog = 'Kedaluwarsa';
    tglSiapTransfer = '';
  } else if (statusLangkaSupplier && /^(Kritis|Langka)$/i.test(statusLangkaSupplier)) {
    statusBacklog = 'Langka di Supplier';
    tglSiapTransfer = '';
  } else {
    statusBacklog = 'Belum Order';
    tglSiapTransfer = '';
  }

  return {
    ...rec,
    tipeItem,
    statusDevice,
    statusBacklog,
    cabangBelumTerpenuhi: cabangBelum.join(', '),
    cabangSudahReady: cabangSudahReady.join(', '),
    tglSiapTransfer,
    jual90H: jual90H !== null ? jual90H : parseNum(rec.jual90H),
    stokTsgdSekarang: stokTsgd,
    poJalanSekarang: poJalan,
    statusLangkaSupplier: statusLangkaSupplier || str(rec.statusLangkaSupplier),
  };
}

/**
 * Baca buku induk `_master/Lost_Sales_Backlog.xlsx` bila sudah ada.
 */
export async function readLostSalesBacklogWorkbook(filePath = null) {
  const target = filePath || resolveLostSalesBacklogPath();
  if (!target || !fs.existsSync(target)) {
    return { exists: false, path: target, backlog: [], riwayat: [] };
  }

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(target);

  const backlog = [];
  const ws1 = wb.getWorksheet(BACKLOG_SHEET) || wb.worksheets[0];
  if (ws1) {
    const colMap = {};
    ws1.getRow(1).eachCell((cell, c) => {
      const h = str(cellVal(cell)).toLowerCase().replace(/[^a-z0-9]+/g, '_');
      colMap[h] = c;
    });
    const getC = (row, ...keys) => {
      for (const k of keys) {
        if (colMap[k]) return cellVal(row.getCell(colMap[k]));
      }
      return '';
    };
    for (let r = 2; r <= ws1.rowCount; r++) {
      const row = ws1.getRow(r);
      const kunci = str(getC(row, 'kunci_ls'));
      if (!kunci) continue;
      backlog.push({
        kunciLs: kunci,
        tipeItem: str(getC(row, 'tipe_item')) || 'EKSISTING',
        namaGrupItem: str(getC(row, 'nama_grup_item')),
        deviceModel: str(getC(row, 'device_model')),
        tahunRilis: Number(getC(row, 'tahun_rilis')) || null,
        statusDevice: str(getC(row, 'status_device')),
        statusBacklog: str(getC(row, 'status_backlog')) || 'Belum Order',
        cabangBelumTerpenuhi: str(getC(row, 'cabang_belum_terpenuhi')),
        cabangSudahReady: str(getC(row, 'cabang_sudah_ready')),
        totalFrekuensi: parseNum(getC(row, 'total_frekuensi')),
        tglPertamaDiminta: str(getC(row, 'tgl_pertama_diminta')),
        tglTerakhirDiminta: str(getC(row, 'tgl_terakhir_diminta')),
        tglSiapTransfer: str(getC(row, 'tgl_siap_transfer')),
        jual90H: parseNum(getC(row, 'jual_90h')),
        stokTsgdSekarang: parseNum(getC(row, 'stok_tsgd_sekarang')),
        poJalanSekarang: parseNum(getC(row, 'po_jalan_sekarang')),
        statusLangkaSupplier: str(getC(row, 'status_langka_supplier')),
        infoSupplierReady: str(getC(row, 'info_supplier_ready')),
        catatanManual: str(getC(row, 'catatan_manual')),
      });
    }
  }

  const riwayat = [];
  const ws2 = wb.getWorksheet(RIWAYAT_LS_SHEET) || wb.worksheets[1];
  if (ws2) {
    const colMap = {};
    ws2.getRow(1).eachCell((cell, c) => {
      const h = str(cellVal(cell)).toLowerCase().replace(/[^a-z0-9]+/g, '_');
      colMap[h] = c;
    });
    const getC = (row, ...keys) => {
      for (const k of keys) {
        if (colMap[k]) return cellVal(row.getCell(colMap[k]));
      }
      return '';
    };
    for (let r = 2; r <= ws2.rowCount; r++) {
      const row = ws2.getRow(r);
      const tgl = str(getC(row, 'tanggal'));
      const kunci = str(getC(row, 'kunci_ls'));
      if (!tgl && !kunci) continue;
      riwayat.push({
        tanggal: tgl,
        cabang: str(getC(row, 'cabang')),
        kunciLs: kunci,
        tipeItem: str(getC(row, 'tipe_item')) || 'EKSISTING',
        namaGrupItem: str(getC(row, 'nama_grup_item')),
        frekuensi: parseNum(getC(row, 'frekuensi')) || 1,
        sumberFile: str(getC(row, 'sumber_file')),
      });
    }
  }

  return { exists: true, path: target, backlog, riwayat };
}

/**
 * Tulis buku induk `_master/Lost_Sales_Backlog.xlsx` (atomic write, 2 sheet bersih).
 */
export async function writeLostSalesBacklogWorkbook(filePath, { backlog = [], riwayat = [] }, { overwrite = true } = {}) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Ketoko Purchasing Intelligence';
  wb.created = new Date();

  const ws1 = wb.addWorksheet(BACKLOG_SHEET, { views: [{ state: 'frozen', xSplit: 3, ySplit: 1 }] });
  const h1 = ws1.getRow(1);
  h1.height = 24;
  BACKLOG_HEADERS.forEach((title, idx) => {
    const c = idx + 1;
    const cell = h1.getCell(c);
    cell.value = title;
    cell.fill = c <= 6 ? FILL_NAVY : c <= 13 ? FILL_AMBER_DARK : c <= 16 ? FILL_SLATE : FILL_EMERALD;
    cell.font = FONT_HDR;
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = BORDER_THIN;
  });

  const statusRank = {
    'Belum Order': 1,
    'Parsial (TSGD Kurang)': 2,
    'Langka di Supplier': 3,
    'Siap Transfer': 4,
    'Tunggu PO': 5,
    Selesai: 6,
    Kedaluwarsa: 7,
  };
  const sorted = [...backlog].sort((a, b) => {
    const sc = (statusRank[a.statusBacklog] || 9) - (statusRank[b.statusBacklog] || 9);
    if (sc !== 0) return sc;
    if ((b.totalFrekuensi || 0) !== (a.totalFrekuensi || 0)) return (b.totalFrekuensi || 0) - (a.totalFrekuensi || 0);
    return String(b.tglTerakhirDiminta || '').localeCompare(String(a.tglTerakhirDiminta || ''));
  });

  sorted.forEach((rec, idx) => {
    const row = ws1.getRow(idx + 2);
    row.height = 20;
    const zebra = idx % 2 === 1 ? FILL_ZEBRA : FILL_WHITE;
    const vals = [
      rec.kunciLs,
      rec.tipeItem,
      rec.namaGrupItem,
      rec.deviceModel,
      rec.tahunRilis || '',
      rec.statusDevice,
      rec.statusBacklog,
      rec.cabangBelumTerpenuhi,
      rec.cabangSudahReady,
      rec.totalFrekuensi || 0,
      rec.tglPertamaDiminta,
      rec.tglTerakhirDiminta,
      rec.tglSiapTransfer,
      rec.jual90H || 0,
      rec.stokTsgdSekarang || 0,
      rec.poJalanSekarang || 0,
      rec.statusLangkaSupplier,
      rec.infoSupplierReady,
      rec.catatanManual,
    ];
    vals.forEach((v, i) => {
      const c = i + 1;
      const cell = row.getCell(c);
      cell.value = v;
      cell.font = FONT_BASE;
      cell.fill = zebra;
      cell.border = BORDER_THIN;
      if ([2, 5, 6, 7, 11, 12, 13, 17].includes(c)) {
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      } else if ([10, 14, 15, 16].includes(c)) {
        cell.alignment = { horizontal: 'right', vertical: 'middle' };
        cell.numFmt = NUM_FMT_QTY_DASH;
      } else {
        cell.alignment = {
          horizontal: 'left',
          vertical: 'middle',
          wrapText: [3, 8, 9, 18, 19].includes(c),
        };
      }
    });

    // Badge warna Status_Backlog (kolom 7) + dropdown validasi
    const stCell = row.getCell(7);
    if (rec.statusBacklog === 'Belum Order') {
      stCell.fill = FILL_P1;
      stCell.font = FONT_DANGER;
    } else if (rec.statusBacklog === 'Parsial (TSGD Kurang)' || rec.statusBacklog === 'Langka di Supplier') {
      stCell.fill = FILL_P2;
      stCell.font = FONT_WARN;
    } else if (rec.statusBacklog === 'Siap Transfer' || rec.statusBacklog === 'Tunggu PO') {
      stCell.fill = FILL_P5;
      stCell.font = FONT_BOLD;
    } else if (rec.statusBacklog === 'Selesai') {
      stCell.fill = FILL_P6;
      stCell.font = FONT_SUCCESS;
    } else {
      stCell.font = FONT_MUTED;
    }
    stCell.dataValidation = {
      type: 'list',
      allowBlank: false,
      formulae: ['"Belum Order,Parsial (TSGD Kurang),Siap Transfer,Tunggu PO,Langka di Supplier,Selesai,Kedaluwarsa"'],
      showErrorMessage: true,
      errorStyle: 'warning',
      errorTitle: 'Status Backlog',
      error: 'Pilih status yang valid (mis. Selesai untuk menutup manual).',
    };

    if (rec.infoSupplierReady && /ready|ada/i.test(rec.infoSupplierReady)) {
      row.getCell(18).fill = FILL_P6;
      row.getCell(18).font = FONT_SUCCESS;
    }
    row.getCell(19).fill = FILL_INPUT;
  });

  [30, 12, 30, 22, 11, 14, 21, 18, 18, 12, 14, 14, 14, 11, 13, 13, 18, 24, 26].forEach((w, i) => {
    ws1.getColumn(i + 1).width = w;
  });
  ws1.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(1, sorted.length + 1), column: BACKLOG_HEADERS.length } };
  applyPrintSetup(ws1, { orientation: 'landscape', printTitlesRow: '1:1' });

  // --- Sheet 2: Riwayat_Permintaan ---
  const ws2 = wb.addWorksheet(RIWAYAT_LS_SHEET, { views: [{ state: 'frozen', ySplit: 1 }] });
  const h2 = ws2.getRow(1);
  h2.height = 22;
  RIWAYAT_LS_HEADERS.forEach((title, idx) => {
    const cell = h2.getCell(idx + 1);
    cell.value = title;
    cell.fill = FILL_SLATE;
    cell.font = FONT_HDR;
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = BORDER_THIN;
  });
  const sortedRiw = [...riwayat].sort((a, b) => String(b.tanggal || '').localeCompare(String(a.tanggal || '')));
  sortedRiw.forEach((ev, idx) => {
    const row = ws2.getRow(idx + 2);
    row.height = 19;
    const zebra = idx % 2 === 1 ? FILL_ZEBRA : FILL_WHITE;
    const vals = [ev.tanggal, ev.cabang, ev.kunciLs, ev.tipeItem, ev.namaGrupItem, ev.frekuensi || 1, ev.sumberFile];
    vals.forEach((v, i) => {
      const c = i + 1;
      const cell = row.getCell(c);
      cell.value = v;
      cell.font = FONT_BASE;
      cell.fill = zebra;
      cell.border = BORDER_THIN;
      if ([1, 2, 4].includes(c)) cell.alignment = { horizontal: 'center', vertical: 'middle' };
      else if (c === 6) {
        cell.alignment = { horizontal: 'right', vertical: 'middle' };
        cell.numFmt = NUM_FMT_QTY_DASH;
      } else {
        cell.alignment = { horizontal: 'left', vertical: 'middle' };
      }
    });
  });
  [13, 12, 30, 12, 32, 11, 28].forEach((w, i) => {
    ws2.getColumn(i + 1).width = w;
  });
  ws2.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(1, sortedRiw.length + 1), column: RIWAYAT_LS_HEADERS.length } };
  applyPrintSetup(ws2, { orientation: 'landscape', printTitlesRow: '1:1' });

  return writeWorkbookAtomically(wb, filePath, { overwrite });
}

/**
 * Bangun peta frekuensi Lost Sales aktif untuk `ketoko po` (hanya item EKSISTING yang masih butuh beli).
 */
export function buildActiveLostSalesMapForPo(backlog = []) {
  const map = new Map(); // normGrup -> totalFrekuensi
  for (const r of backlog) {
    if (r.tipeItem !== 'EKSISTING') continue;
    if (!ACTIVE_PO_STATUSES.has(r.statusBacklog)) continue;
    const nk = normKey(r.namaGrupItem);
    if (!nk) continue;
    map.set(nk, Math.max(map.get(nk) || 0, parseNum(r.totalFrekuensi) || 1));
  }
  return map;
}

/**
 * Ambil daftar item aktif (EKSISTING + ITEM_BARU) untuk dicocokkan di `ketoko supplier`.
 */
export function getActiveLostSalesForSupplier(backlog = []) {
  return backlog.filter((r) => ACTIVE_SUPPLIER_STATUSES.has(r.statusBacklog));
}

// ========================== SYNC ORCHESTRATION ==========================

async function readDailyLostSalesExcel(filePath, fallbackDateStr) {
  const events = [];
  if (!filePath || !fs.existsSync(filePath)) return events;

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(filePath);
  const srcName = path.basename(filePath);

  // 1) Kumpulkan peta cabang peminta dari 4 sheet cabang (Kopo_Sayati -> UTM, Soreang -> TSSR, Banjaran -> TSBJ, Bojongsoang -> TSBS)
  const branchesByItemKey = new Map(); // normKey(itemOrGrup) -> Set(branchCode)
  const branchSheets = [
    ['Kopo_Sayati', 'UTM'],
    ['Soreang', 'TSSR'],
    ['Banjaran', 'TSBJ'],
    ['Bojongsoang', 'TSBS'],
  ];
  for (const [sheetName, brCode] of branchSheets) {
    const wsBr = wb.getWorksheet(sheetName);
    if (!wsBr) continue;
    for (let r = 2; r <= wsBr.rowCount; r++) {
      const row = wsBr.getRow(r);
      for (let c = 1; c <= Math.min(6, row.cellCount); c++) {
        const val = str(cellVal(row.getCell(c)));
        if (!val || val.length < 3 || /^\d+$/.test(val)) continue;
        const nk = normKey(val);
        if (!branchesByItemKey.has(nk)) branchesByItemKey.set(nk, new Set());
        branchesByItemKey.get(nk).add(brCode);
      }
    }
  }

  const lookupBranches = (itemName, explicitColVal = '') => {
    const fromCol = splitBranchList(explicitColVal);
    if (fromCol.length > 0) return fromCol;
    const nk = normKey(itemName);
    if (branchesByItemKey.has(nk)) return [...branchesByItemKey.get(nk)].sort();
    return ['ALL'];
  };

  // 2) Sheet Rekomendasi_Order -> EKSISTING (lewati baris "Item Baru" agar tidak dobel dengan Item_Baru_B)
  const wsRek = wb.getWorksheet('Rekomendasi_Order');
  if (wsRek) {
    let colItem = 0;
    let colFreq = 0;
    let colCab = 0;
    let colRek = 0;
    let hdr = 1;
    for (let r = 1; r <= Math.min(5, wsRek.rowCount); r++) {
      const row = wsRek.getRow(r);
      for (let c = 1; c <= row.cellCount; c++) {
        const h = str(cellVal(row.getCell(c))).toLowerCase();
        if (!colItem && (h.includes('grup') || h.includes('nama') || h.includes('item'))) colItem = c;
        if (!colFreq && (h.includes('frekuensi') || h.includes('kali') || h.includes('freq') || h.includes('total'))) colFreq = c;
        if (!colCab && h.includes('cabang')) colCab = c;
        if (!colRek && (h.includes('rekomendasi') || h.includes('status'))) colRek = c;
      }
      if (colItem) {
        hdr = r;
        break;
      }
    }
    if (colItem) {
      for (let r = hdr + 1; r <= wsRek.rowCount; r++) {
        const row = wsRek.getRow(r);
        const item = str(cellVal(row.getCell(colItem)));
        if (!item || /^total/i.test(item)) continue;
        const rekVal = colRek ? str(cellVal(row.getCell(colRek))) : '';
        if (/item\s+baru/i.test(rekVal)) continue; // Ditangani sebagai ITEM_BARU di sheet Item_Baru_B
        const freq = colFreq ? Math.max(1, parseNum(cellVal(row.getCell(colFreq)))) : 1;
        const branches = lookupBranches(item, colCab ? cellVal(row.getCell(colCab)) : '');
        for (const br of branches) {
          events.push({
            tanggal: fallbackDateStr,
            cabang: br,
            tipeItem: 'EKSISTING',
            namaGrupItem: item,
            frekuensi: freq,
            sumberFile: srcName,
          });
        }
      }
    }
  }

  // 3) Sheet Item_Baru_B -> ITEM_BARU
  const wsBaru = wb.getWorksheet('Item_Baru_B');
  if (wsBaru) {
    let colItem = 0;
    let colFreq = 0;
    let colCab = 0;
    let hdr = 1;
    for (let r = 1; r <= Math.min(5, wsBaru.rowCount); r++) {
      const row = wsBaru.getRow(r);
      for (let c = 1; c <= row.cellCount; c++) {
        const h = str(cellVal(row.getCell(c))).toLowerCase();
        if (!colItem && (h.includes('item') || h.includes('nama'))) colItem = c;
        if (!colFreq && (h.includes('frekuensi') || h.includes('kali') || h.includes('freq') || h.includes('jumlah'))) colFreq = c;
        if (!colCab && h.includes('cabang')) colCab = c;
      }
      if (colItem) {
        hdr = r;
        break;
      }
    }
    if (colItem) {
      for (let r = hdr + 1; r <= wsBaru.rowCount; r++) {
        const row = wsBaru.getRow(r);
        const item = str(cellVal(row.getCell(colItem)));
        if (!item || /^total/i.test(item)) continue;
        const freq = colFreq ? Math.max(1, parseNum(cellVal(row.getCell(colFreq)))) : 1;
        const branches = lookupBranches(item, colCab ? cellVal(row.getCell(colCab)) : '');
        for (const br of branches) {
          events.push({
            tanggal: fallbackDateStr,
            cabang: br,
            tipeItem: 'ITEM_BARU',
            namaGrupItem: item,
            frekuensi: freq,
            sumberFile: srcName,
          });
        }
      }
    }
  }

  return events;
}

async function readBranchStocksFromInput(inputDir) {
  const byGrup = new Map(); // normGrup -> { TSBJ: n, TSBS: n, TSSR: n, UTM: n }
  if (!inputDir || !fs.existsSync(inputDir)) return byGrup;
  const files = fs
    .readdirSync(inputDir)
    .filter((f) => f.toLowerCase().endsWith('.xlsx') && !f.startsWith('~$') && /po\s+khusus\s+grup/i.test(f));

  for (const f of files) {
    try {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.readFile(path.join(inputDir, f));
      const ws = wb.worksheets[0];
      if (!ws) continue;
      const branch = str(cellVal(ws.getRow(2).getCell(1))).toUpperCase();
      if (!['TSBJ', 'TSBS', 'TSSR', 'UTM'].includes(branch)) continue;

      let colGrup = 1;
      let colStok = 0;
      let hdr = 4;
      for (let r = 1; r <= Math.min(8, ws.rowCount); r++) {
        const row = ws.getRow(r);
        for (let c = 1; c <= row.cellCount; c++) {
          const h = str(cellVal(row.getCell(c))).toLowerCase();
          if (h.includes('grup') || h === 'rak') colGrup = c;
          if (h.includes('sisa stok') || h === 'akhir' || h.includes('stok akhir') || h === 'stok') colStok = c;
        }
        if (colStok) {
          hdr = r;
          break;
        }
      }
      if (!colStok) continue;
      for (let r = hdr + 1; r <= ws.rowCount; r++) {
        const row = ws.getRow(r);
        const rawG = str(cellVal(row.getCell(colGrup)));
        const grup = rawG.includes('|') ? rawG.slice(0, rawG.indexOf('|')).trim() : rawG;
        if (!grup || /^total/i.test(grup)) continue;
        const stok = parseNum(cellVal(row.getCell(colStok)));
        const nk = normKey(grup);
        if (!byGrup.has(nk)) byGrup.set(nk, {});
        byGrup.get(nk)[branch] = (byGrup.get(nk)[branch] || 0) + stok;
      }
    } catch {
      // ignore unreadable file
    }
  }
  return byGrup;
}

async function readStokTsgdMap(inputDir, masterMeta = new Map()) {
  const byGrup = new Map();
  if (!inputDir || !fs.existsSync(inputDir)) return byGrup;
  const f = fs
    .readdirSync(inputDir)
    .find((x) => x.toLowerCase().endsWith('.xlsx') && !x.startsWith('~$') && /stok\s*ready/i.test(x));
  if (!f) return byGrup;
  try {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(path.join(inputDir, f));
    const ws = wb.worksheets[0];
    if (!ws) return byGrup;
    let colKode = 1;
    let colGrup = 0;
    let colStok = 0;
    let hdr = 1;
    for (let r = 1; r <= Math.min(8, ws.rowCount); r++) {
      const row = ws.getRow(r);
      let colRakFallback = 0;
      for (let c = 1; c <= row.cellCount; c++) {
        const h = str(cellVal(row.getCell(c))).toLowerCase();
        if (h.includes('kode')) colKode = c;
        if (!colGrup && h.includes('grup')) colGrup = c;
        else if (!colRakFallback && h === 'rak') colRakFallback = c;
        if (h === 'stok' || h.includes('stok ready') || h === 'jumlah') colStok = c;
      }
      if (!colGrup && colRakFallback) colGrup = colRakFallback;
      if (colGrup && colStok) {
        hdr = r;
        break;
      }
    }
    if (!colStok) return byGrup;
    for (let r = hdr + 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const rawG = colGrup ? str(cellVal(row.getCell(colGrup))) : '';
      const kode = colKode ? str(cellVal(row.getCell(colKode))) : '';
      const grup = rawG
        ? rawG.includes('|')
          ? rawG.slice(0, rawG.indexOf('|')).trim()
          : rawG
        : masterMeta.get(kode)?.grup || '';
      const qty = parseNum(cellVal(row.getCell(colStok)));
      if (!grup || qty <= 0) continue;
      const nk = normKey(grup);
      byGrup.set(nk, (byGrup.get(nk) || 0) + qty);
    }
  } catch {
    // ignore
  }
  return byGrup;
}

async function readOutstandingPoMap(inputDir, masterMeta) {
  const byGrup = new Map();
  if (!inputDir || !fs.existsSync(inputDir)) return byGrup;
  const f = fs
    .readdirSync(inputDir)
    .find((x) => x.toLowerCase().endsWith('.xlsx') && !x.startsWith('~$') && /(outstanding\s*po|pesanan\s*pembelian)/i.test(x));
  if (!f) return byGrup;
  try {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(path.join(inputDir, f));
    const ws = wb.worksheets[0];
    if (!ws) return byGrup;
    let colKode = 0;
    let colGrup = 0;
    let colQty = 0;
    let hdr = 1;
    for (let r = 1; r <= Math.min(8, ws.rowCount); r++) {
      const row = ws.getRow(r);
      for (let c = 1; c <= row.cellCount; c++) {
        const h = str(cellVal(row.getCell(c))).toLowerCase();
        if (h.includes('kode')) colKode = c;
        if (h.includes('rak') || h.includes('grup')) colGrup = c;
        if (h.includes('pesan') || h.includes('sisa') || h === 'jumlah' || h === 'qty') colQty = c;
      }
      if ((colKode || colGrup) && colQty) {
        hdr = r;
        break;
      }
    }
    if (!colQty) return byGrup;
    for (let r = hdr + 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const kode = colKode ? str(cellVal(row.getCell(colKode))) : '';
      const rawG = colGrup ? str(cellVal(row.getCell(colGrup))) : '';
      const grup = rawG
        ? rawG.includes('|')
          ? rawG.slice(0, rawG.indexOf('|')).trim()
          : rawG
        : masterMeta.get(kode)?.grup || '';
      const qty = parseNum(cellVal(row.getCell(colQty)));
      if (!grup || qty <= 0) continue;
      const nk = normKey(grup);
      byGrup.set(nk, (byGrup.get(nk) || 0) + qty);
    }
  } catch {
    // ignore
  }
  return byGrup;
}

function parseArgs(argv) {
  const args = {
    date: getLocalDateStr(),
    file: null,
    lsFile: null,
    cutoffYear: 2020,
    expiryExistingDays: 30,
    expiryNewItemDays: 90,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--date' && argv[i + 1]) args.date = argv[++i].trim();
    else if (a === '--file' && argv[i + 1]) args.file = path.resolve(expandHome(argv[++i]));
    else if (a === '--ls-file' && argv[i + 1]) args.lsFile = path.resolve(expandHome(argv[++i]));
    else if (a === '--cutoff-year' && argv[i + 1]) args.cutoffYear = Number(argv[++i]) || 2020;
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv);
  const dayPaths = ensureDayDirs(args.date);
  const backlogPath = resolveLostSalesBacklogPath(args.file);
  const masterPath = resolveDatasheetMaster({ inputDir: dayPaths.inputDir });

  const existing = await readLostSalesBacklogWorkbook(backlogPath);
  const masterMeta = await loadDatasheetMeta(masterPath);
  const deviceMaster = await loadDeviceMaster();
  const branchStocksByGrup = await readBranchStocksFromInput(dayPaths.inputDir);
  const stokTsgdMap = await readStokTsgdMap(dayPaths.inputDir, masterMeta);
  const poJalanMap = await readOutstandingPoMap(dayPaths.inputDir, masterMeta);

  const { salesFile, returFile } = await detectSalesAndReturFiles(dayPaths.inputDir, args.date);
  const sales90 = salesFile ? await readSalesDetailed(salesFile.path, masterMeta) : null;
  const retur90 = returFile ? await readReturDetailed(returFile.path, masterMeta) : null;

  // Baca status langka dari _master/Barang_Langka.xlsx bila ada
  const langkaByGrup = new Map();
  try {
    const langkaData = await readBarangLangkaWorkbook(resolveBarangLangkaPath());
    for (const lr of langkaData.rekap) {
      if (!lr.statusLangka || lr.statusLangka === 'Pulih') continue;
      const nk = normKey(lr.kodeGrup || lr.namaGrupItem);
      if (nk) langkaByGrup.set(nk, lr.statusLangka);
    }
  } catch {
    // opsional
  }

  // Deteksi file 03_Lost_Sales_*.xlsx hari ini (atau explicit --ls-file)
  const lsFilesToday = [];
  if (args.lsFile && fs.existsSync(args.lsFile)) {
    lsFilesToday.push(args.lsFile);
  } else if (fs.existsSync(dayPaths.outputDirs.lostSales)) {
    const found = fs
      .readdirSync(dayPaths.outputDirs.lostSales)
      .filter((f) => f.toLowerCase().endsWith('.xlsx') && /^03_Lost_Sales_/i.test(f) && !f.startsWith('~$'))
      .map((f) => path.join(dayPaths.outputDirs.lostSales, f));
    lsFilesToday.push(...found);
  }

  const riwayat = [...existing.riwayat];
  const evSet = new Set(riwayat.map((e) => `${e.tanggal}::${e.cabang}::${normKey(e.kunciLs)}`));
  const backlogMap = new Map();
  for (const r of existing.backlog) {
    backlogMap.set(normKey(r.kunciLs), { ...r });
  }

  let newEventsCount = 0;
  for (const f of lsFilesToday) {
    const parsed = await readDailyLostSalesExcel(f, args.date);
    for (const ev of parsed) {
      const kunciLs = makeKunciLs(ev.tipeItem, ev.namaGrupItem);
      const dedup = `${ev.tanggal}::${ev.cabang}::${normKey(kunciLs)}`;
      if (!evSet.has(dedup)) {
        evSet.add(dedup);
        riwayat.push({ ...ev, kunciLs });
        newEventsCount++;
      }
      const nk = normKey(kunciLs);
      const cur = backlogMap.get(nk);
      const dm = deviceMaster.matchText(ev.namaGrupItem);
      if (!cur) {
        backlogMap.set(nk, {
          kunciLs,
          tipeItem: ev.tipeItem,
          namaGrupItem: ev.namaGrupItem,
          deviceModel: dm.matched ? dm.devicesText : '',
          tahunRilis: dm.latestYear || null,
          lifecycle: dm.lifecycle || '',
          statusDevice: '',
          statusBacklog: 'Belum Order',
          cabangBelumTerpenuhi: ev.cabang === 'ALL' ? '' : ev.cabang,
          cabangSudahReady: '',
          totalFrekuensi: ev.frekuensi,
          tglPertamaDiminta: ev.tanggal,
          tglTerakhirDiminta: ev.tanggal,
          tglSiapTransfer: '',
          jual90H: 0,
          stokTsgdSekarang: 0,
          poJalanSekarang: 0,
          statusLangkaSupplier: '',
          infoSupplierReady: '',
          catatanManual: '',
          hasNewRequestToday: true,
        });
      } else {
        cur.tglTerakhirDiminta = ev.tanggal;
        cur.hasNewRequestToday = true;
        if (ev.cabang && ev.cabang !== 'ALL') {
          const pending = new Set(splitBranchList(cur.cabangBelumTerpenuhi));
          pending.add(ev.cabang);
          cur.cabangBelumTerpenuhi = [...pending].sort().join(', ');
          // Jika cabang ini sebelumnya sudah ready tapi minta lagi hari ini, keluarkan dari ready
          const ready = splitBranchList(cur.cabangSudahReady).filter((b) => b !== ev.cabang);
          cur.cabangSudahReady = ready.join(', ');
        }
        if (!cur.deviceModel && dm.matched) {
          cur.deviceModel = dm.devicesText;
          cur.tahunRilis = dm.latestYear;
          cur.lifecycle = dm.lifecycle;
        }
      }
    }
  }

  // Hitung ulang total frekuensi dari riwayat + evaluasi status multi-cabang
  const finalBacklog = [];
  for (const rec of backlogMap.values()) {
    const matchingRiw = riwayat.filter((e) => normKey(e.kunciLs) === normKey(rec.kunciLs));
    if (matchingRiw.length > 0) {
      // Agregasi frekuensi unik per tanggal agar multi-cabang di hari yang sama tidak dobel hitung
      const maxPerDate = new Map();
      for (const e of matchingRiw) {
        const prev = maxPerDate.get(e.tanggal) || 0;
        maxPerDate.set(e.tanggal, Math.max(prev, e.frekuensi || 1));
      }
      rec.totalFrekuensi = [...maxPerDate.values()].reduce((a, b) => a + b, 0);
    }

    const nkGrup = normKey(rec.namaGrupItem);
    let jual90H = null;
    if (sales90) {
      const rawKey = [...sales90.byGrup.keys()].find((k) => normKey(k) === nkGrup);
      if (rawKey) {
        jual90H = Math.max(0, (sales90.byGrup.get(rawKey) || 0) - (retur90?.byGrup.get(rawKey)?.qty || 0));
      } else {
        jual90H = 0;
      }
    }

    const evaluated = evaluateLostSalesRecord(rec, {
      branchStocksByGrup,
      stokTsgd: stokTsgdMap.get(nkGrup) || 0,
      poJalan: poJalanMap.get(nkGrup) || 0,
      jual90H,
      statusLangkaSupplier: langkaByGrup.get(nkGrup) || '',
      refDateStr: args.date,
      cutoffYear: args.cutoffYear,
      expiryExistingDays: args.expiryExistingDays,
      expiryNewItemDays: args.expiryNewItemDays,
    });
    finalBacklog.push(evaluated);
  }

  const savedPath = await writeLostSalesBacklogWorkbook(
    backlogPath,
    { backlog: finalBacklog, riwayat },
    { overwrite: true }
  );

  const countBelum = finalBacklog.filter((r) => ACTIVE_PO_STATUSES.has(r.statusBacklog)).length;
  const countTransfer = finalBacklog.filter((r) => r.statusBacklog === 'Siap Transfer').length;
  const countSelesai = finalBacklog.filter((r) => r.statusBacklog === 'Selesai').length;

  console.log('\n=== RINGKASAN LOST SALES BACKLOG ===');
  console.log(`  Permintaan baru disync : ${newEventsCount}`);
  console.log(`  Belum Order / Aktif PO : ${countBelum} | Siap Transfer: ${countTransfer} | Selesai: ${countSelesai}`);
  console.log(`  Tersimpan di           : ${savedPath}`);
}

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isDirectRun) {
  main().catch((err) => {
    console.error('[ERROR lost-sales-backlog]', err.message || err);
    process.exit(1);
  });
}
