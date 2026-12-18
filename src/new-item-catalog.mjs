/**
 * new-item-catalog.mjs
 *
 * Buku induk lintas-hari untuk riset barang baru:
 *   ~/Downloads/Ketoko_Ops/_master/Katalog_Item_Baru.xlsx
 *
 * Fitur utama:
 *   1. Auto-Sync   : setiap kali `ketoko supplier` dijalankan, item status "Baru" otomatis masuk/diperbarui.
 *   2. Auto-Close  : item yang sudah masuk Datasheet terbaru otomatis dipindahkan ke Arsip_Selesai (SUDAH MASUK DB).
 *   3. Re-Evaluasi : item lama yang masih BELUM MASUK DB dievaluasi ulang terhadap Lost Sales + FSN + Device Master
 *                    sehingga item yang dulu TUNDA bisa otomatis naik kelas menjadi WAJIB BELI / TES STOK.
 *   4. Auto-Archive: item TUNDA yang >90 hari tidak pernah muncul lagi dan tidak ditandai "Y" otomatis masuk ARSIP (>90H).
 */

import fs from 'node:fs';
import ExcelJS from 'exceljs';
import { writeWorkbookAtomically } from './ops-paths.mjs';
import {
  applyPickedRowHighlightCF,
  applyPrintSetup,
  applyYesDropdownValidation,
} from './excel-theme.mjs';

const FILL_HEADER = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A5F' } };
const FILL_INPUT = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFBEB' } };
const FONT_HEADER = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
const FONT_BODY = { name: 'Calibri', size: 10.5, color: { argb: 'FF1F2937' } };
const FONT_BOLD = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF1E3A5F' } };
const BORDER_THIN = {
  top: { style: 'thin', color: { argb: 'FFE5E7EB' } },
  left: { style: 'thin', color: { argb: 'FFE5E7EB' } },
  bottom: { style: 'thin', color: { argb: 'FFE5E7EB' } },
  right: { style: 'thin', color: { argb: 'FFE5E7EB' } },
};

const RANK_MAP = {
  'WAJIB BELI': 1,
  'TES STOK': 2,
  'KATALOG SAJA': 3,
  TUNDA: 4,
};

export function researchRankOf(label) {
  return RANK_MAP[String(label || '').trim().toUpperCase()] || 4;
}

export function normalizeCatalogKey(itemText) {
  return String(itemText || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function daysBetweenIso(d1, d2) {
  const t1 = Date.parse(`${d1}T00:00:00Z`);
  const t2 = Date.parse(`${d2}T00:00:00Z`);
  if (!Number.isFinite(t1) || !Number.isFinite(t2)) return 0;
  return Math.round((t2 - t1) / (1000 * 60 * 60 * 24));
}

function cellText(cell) {
  const v = cell?.value;
  if (v === null || v === undefined) return '';
  if (typeof v === 'object' && 'result' in v) return String(v.result ?? '').trim();
  if (typeof v === 'object' && 'richText' in v) {
    return v.richText.map((t) => t.text).join('').trim();
  }
  return String(v).trim();
}

function cellNum(cell) {
  const txt = cellText(cell).replace(/[^\d.-]/g, '');
  const n = Number(txt);
  return Number.isFinite(n) ? n : 0;
}

export async function readKatalogItemBaruWorkbook(filePath) {
  if (!filePath || !fs.existsSync(filePath)) {
    return { exists: false, active: [], archived: [] };
  }
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(filePath);

  const active = [];
  const wsActive = wb.getWorksheet('Katalog_Aktif');
  if (wsActive && wsActive.rowCount >= 2) {
    for (let r = 2; r <= wsActive.rowCount; r++) {
      const row = wsActive.getRow(r);
      const rawItem = cellText(row.getCell(6));
      const suggestedName = cellText(row.getCell(7));
      if (!rawItem && !suggestedName) continue;
      const key = cellText(row.getCell(19)) || normalizeCatalogKey(rawItem || suggestedName);
      active.push({
        key,
        pilih: cellText(row.getCell(1)).toUpperCase(),
        qtyCobaBeli: cellNum(row.getCell(2)) || '',
        saranRiset: cellText(row.getCell(3)) || 'TUNDA',
        buktiInternal: cellText(row.getCell(4)) || '-',
        category: cellText(row.getCell(5)) || 'SPAREPART',
        rawItem,
        suggestedName,
        suggestedRak: cellText(row.getCell(8)),
        keterangan: cellText(row.getCell(9)),
        releaseYear: cellText(row.getCell(10)),
        deviceLifecycle: cellText(row.getCell(11)),
        suppliers: cellText(row.getCell(12))
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        seenCount: Math.max(1, Math.round(cellNum(row.getCell(13)) || 1)),
        firstSeen: cellText(row.getCell(14)),
        lastSeen: cellText(row.getCell(15)),
        statusKatalog: cellText(row.getCell(16)) || 'BELUM MASUK DB',
        ketokoJenis: cellText(row.getCell(5)) || cellText(row.getCell(17)) || 'SPAREPART',
        ketokoMerek: cellText(row.getCell(18)),
      });
    }
  }

  const archived = [];
  const wsArch = wb.getWorksheet('Arsip_Selesai');
  if (wsArch && wsArch.rowCount >= 2) {
    for (let r = 2; r <= wsArch.rowCount; r++) {
      const row = wsArch.getRow(r);
      const rawItem = cellText(row.getCell(3));
      const suggestedName = cellText(row.getCell(4));
      if (!rawItem && !suggestedName) continue;
      archived.push({
        statusAkhir: cellText(row.getCell(1)) || 'SUDAH MASUK DB',
        closedDate: cellText(row.getCell(2)),
        rawItem,
        suggestedName,
        suppliers: cellText(row.getCell(5)),
        seenCount: Math.max(1, Math.round(cellNum(row.getCell(6)) || 1)),
        firstSeen: cellText(row.getCell(7)),
        lastSeen: cellText(row.getCell(8)),
        key: cellText(row.getCell(9)) || normalizeCatalogKey(rawItem || suggestedName),
      });
    }
  }

  return { exists: true, active, archived };
}

/**
 * Sinkronisasi murni (deterministik & testable):
 * - Gabung incomingBaru ke active (tambah baru atau update supplier/seenCount/lastSeen)
 * - Auto-Close bila sudah ada di Datasheet (isInDatasheetFn -> true)
 * - Re-evaluasi semua item aktif via reEvaluateFn(rec) -> deteksi NAIK KELAS!
 * - Auto-Archive item TUNDA yang > archiveAfterDays hari tidak muncul dan tidak ditandai Y
 */
export function syncKatalogItemBaru({
  existing = { active: [], archived: [] },
  incomingBaru = [],
  supplierName = 'SUPPLIER',
  dateStr = '',
  isInDatasheetFn = null,
  reEvaluateFn = null,
  archiveAfterDays = 90,
}) {
  const supUpper = String(supplierName || 'SUPPLIER').trim().toUpperCase();
  const activeMap = new Map();
  for (const rec of existing.active || []) {
    const key = rec.key || normalizeCatalogKey(rec.rawItem || rec.suggestedName);
    if (!key) continue;
    activeMap.set(key, {
      ...rec,
      key,
      suppliers: Array.isArray(rec.suppliers) ? [...rec.suppliers] : [],
    });
  }

  const archived = [...(existing.archived || [])];
  const archivedKeySet = new Set(archived.map((a) => a.key || normalizeCatalogKey(a.rawItem || a.suggestedName)));

  let addedCount = 0;
  let updatedCount = 0;

  // 1. Merge incomingBaru dari broadcast hari ini
  for (const inc of incomingBaru) {
    const key = normalizeCatalogKey(inc.rawItem || inc.suggestedName);
    if (!key) continue;
    const prev = activeMap.get(key);
    if (prev) {
      const sameDaySameSup = prev.lastSeen === dateStr && prev.suppliers.includes(supUpper);
      if (!prev.suppliers.includes(supUpper)) prev.suppliers.push(supUpper);
      if (!sameDaySameSup) prev.seenCount = (prev.seenCount || 1) + 1;
      prev.lastSeen = dateStr || prev.lastSeen;
      if (!prev.releaseYear && inc.releaseYear) prev.releaseYear = inc.releaseYear;
      if ((!prev.deviceLifecycle || prev.deviceLifecycle === 'Unmapped') && inc.deviceLifecycle) {
        prev.deviceLifecycle = inc.deviceLifecycle;
      }
      if (!prev.ketokoJenis && inc.ketokoJenis) prev.ketokoJenis = inc.ketokoJenis;
      if (!prev.ketokoMerek && inc.ketokoMerek) prev.ketokoMerek = inc.ketokoMerek;
      updatedCount++;
    } else {
      activeMap.set(key, {
        key,
        pilih: '',
        qtyCobaBeli: '',
        saranRiset: inc.saranRiset || 'TUNDA',
        buktiInternal: inc.buktiInternal || '-',
        category: inc.category || 'UMUM',
        rawItem: inc.rawItem || '',
        suggestedName: inc.suggestedName || '',
        suggestedRak: inc.suggestedRak || '',
        keterangan: inc.keterangan || '',
        releaseYear: inc.releaseYear || '',
        deviceLifecycle: inc.deviceLifecycle || '',
        suppliers: [supUpper],
        seenCount: 1,
        firstSeen: dateStr,
        lastSeen: dateStr,
        statusKatalog: 'BELUM MASUK DB',
        ketokoJenis: inc.ketokoJenis || 'SPAREPART',
        ketokoMerek: inc.ketokoMerek || '',
      });
      addedCount++;
    }
  }

  // 2. Auto-Close, Re-Evaluasi, dan Auto-Archive
  const nextActive = [];
  let autoClosedCount = 0;
  let autoArchivedCount = 0;
  const upgradedItems = [];

  for (const rec of activeMap.values()) {
    // 2a. Auto-Close jika sudah ditemukan di Datasheet terbaru
    if (typeof isInDatasheetFn === 'function' && isInDatasheetFn(rec)) {
      autoClosedCount++;
      if (!archivedKeySet.has(rec.key)) {
        archived.unshift({
          statusAkhir: 'SUDAH MASUK DB',
          closedDate: dateStr,
          rawItem: rec.rawItem,
          suggestedName: rec.suggestedName,
          suppliers: rec.suppliers.join(', '),
          seenCount: rec.seenCount || 1,
          firstSeen: rec.firstSeen,
          lastSeen: rec.lastSeen,
          key: rec.key,
        });
        archivedKeySet.add(rec.key);
      }
      continue;
    }

    // 2b. Re-Evaluasi terhadap Lost Sales + FSN + Device Master terbaru
    const prevLabel = rec.saranRiset || 'TUNDA';
    const prevRank = researchRankOf(prevLabel);
    rec.statusKatalog = 'BELUM MASUK DB';

    if (typeof reEvaluateFn === 'function') {
      const ev = reEvaluateFn(rec);
      if (ev && ev.saranRiset) {
        rec.saranRiset = ev.saranRiset;
        rec.buktiInternal = ev.buktiInternal || rec.buktiInternal;
        if (ev.releaseYear) rec.releaseYear = ev.releaseYear;
        if (ev.deviceLifecycle) rec.deviceLifecycle = ev.deviceLifecycle;

        const newRank = researchRankOf(rec.saranRiset);
        if (newRank < prevRank && (rec.saranRiset === 'WAJIB BELI' || rec.saranRiset === 'TES STOK')) {
          rec.statusKatalog = `NAIK KELAS (${prevLabel} -> ${rec.saranRiset})`;
          upgradedItems.push({
            rawItem: rec.rawItem,
            suggestedName: rec.suggestedName,
            from: prevLabel,
            to: rec.saranRiset,
            buktiInternal: rec.buktiInternal,
            suppliers: rec.suppliers.join(', '),
            lastSeen: rec.lastSeen,
          });
        }
      }
    }

    // 2c. Auto-Archive untuk item TUNDA yang sudah >90 hari tidak muncul & tidak ditandai Y
    const ageDays = rec.lastSeen && dateStr ? daysBetweenIso(rec.lastSeen, dateStr) : 0;
    if (rec.saranRiset === 'TUNDA' && rec.pilih !== 'Y' && ageDays > archiveAfterDays) {
      autoArchivedCount++;
      if (!archivedKeySet.has(rec.key)) {
        archived.unshift({
          statusAkhir: `ARSIP (>${archiveAfterDays}H)`,
          closedDate: dateStr,
          rawItem: rec.rawItem,
          suggestedName: rec.suggestedName,
          suppliers: rec.suppliers.join(', '),
          seenCount: rec.seenCount || 1,
          firstSeen: rec.firstSeen,
          lastSeen: rec.lastSeen,
          key: rec.key,
        });
        archivedKeySet.add(rec.key);
      }
      continue;
    }

    nextActive.push(rec);
  }

  // Sort active: WAJIB BELI -> TES STOK -> KATALOG SAJA -> TUNDA, lalu seenCount desc, lalu lastSeen desc
  nextActive.sort((a, b) => {
    const rCmp = researchRankOf(a.saranRiset) - researchRankOf(b.saranRiset);
    if (rCmp !== 0) return rCmp;
    const sCmp = (b.seenCount || 1) - (a.seenCount || 1);
    if (sCmp !== 0) return sCmp;
    return String(b.lastSeen || '').localeCompare(String(a.lastSeen || ''));
  });

  return {
    active: nextActive,
    archived: archived.slice(0, 2000),
    summary: {
      totalActive: nextActive.length,
      addedCount,
      updatedCount,
      autoClosedCount,
      autoArchivedCount,
      upgradedCount: upgradedItems.length,
      upgradedItems: upgradedItems.slice(0, 15),
    },
  };
}

export async function writeKatalogItemBaruWorkbook(filePath, catalogData, { overwrite = true } = {}) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Ketoko Purchasing Intelligence';
  wb.created = new Date();

  const fillWajib = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFEDD5' } };
  const fillTes = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD1FAE5' } };
  const fillKat = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };

  // Sheet 1: Katalog_Aktif
  const wsActive = wb.addWorksheet('Katalog_Aktif', {
    views: [{ state: 'frozen', xSplit: 3, ySplit: 1 }],
  });
  wsActive.columns = [
    { header: 'Pilih (Y)', key: 'pilih', width: 11 },
    { header: 'Qty Coba Beli', key: 'qtyCobaBeli', width: 14 },
    { header: 'Saran Riset', key: 'saranRiset', width: 15 },
    { header: 'Bukti Internal', key: 'buktiInternal', width: 34 },
    { header: 'Jenis (Ketoko)', key: 'ketokoJenisDisplay', width: 24 },
    { header: 'Item Supplier', key: 'rawItem', width: 50 },
    { header: 'Saran NamaItem', key: 'suggestedName', width: 50 },
    { header: 'Saran Grup (Rak)', key: 'suggestedRak', width: 44 },
    { header: 'Kompatibel (Keterangan)', key: 'keterangan', width: 40 },
    { header: 'Tahun Rilis', key: 'releaseYear', width: 12 },
    { header: 'Fase Device', key: 'deviceLifecycle', width: 13 },
    { header: 'Supplier', key: 'suppliers', width: 16 },
    { header: 'Muncul (x)', key: 'seenCount', width: 11 },
    { header: 'Pertama Muncul', key: 'firstSeen', width: 14 },
    { header: 'Terakhir Muncul', key: 'lastSeen', width: 14 },
    { header: 'Status Katalog', key: 'statusKatalog', width: 28 },
    { header: '_Jenis', key: 'ketokoJenis', width: 18, hidden: true },
    { header: '_Merek', key: 'ketokoMerek', width: 14, hidden: true },
    { header: '_Key', key: 'key', width: 20, hidden: true },
    { header: '_PickIdx', key: 'pickIdx', width: 10, hidden: true },
  ];

  wsActive.getRow(1).eachCell((cell) => {
    cell.fill = FILL_HEADER;
    cell.font = FONT_HEADER;
    cell.border = BORDER_THIN;
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
  });
  for (const cIdx of [1, 2, 3, 10, 11, 13, 14, 15]) {
    wsActive.getRow(1).getCell(cIdx).alignment = { vertical: 'middle', horizontal: 'center' };
  }
  wsActive.getRow(1).height = 24;

  const activeRows = catalogData.active || [];
  for (let i = 0; i < activeRows.length; i++) {
    const r = activeRows[i];
    const rowNum = i + 2;
    const row = wsActive.addRow({
      pilih: r.pilih || '',
      qtyCobaBeli: r.qtyCobaBeli || '',
      saranRiset: r.saranRiset || 'TUNDA',
      buktiInternal: r.buktiInternal || '-',
      ketokoJenisDisplay: r.ketokoJenis || r.category || 'SPAREPART',
      rawItem: r.rawItem || '',
      suggestedName: r.suggestedName || '',
      suggestedRak: r.suggestedRak || '',
      keterangan: r.keterangan || '',
      releaseYear: r.releaseYear || '',
      deviceLifecycle: r.deviceLifecycle || '',
      suppliers: Array.isArray(r.suppliers) ? r.suppliers.join(', ') : String(r.suppliers || ''),
      seenCount: r.seenCount || 1,
      firstSeen: r.firstSeen || '',
      lastSeen: r.lastSeen || '',
      statusKatalog: r.statusKatalog || 'BELUM MASUK DB',
      ketokoJenis: r.ketokoJenis || 'SPAREPART',
      ketokoMerek: r.ketokoMerek || '',
      key: r.key || '',
      pickIdx: { formula: `IF(UPPER(TRIM(A${rowNum}))="Y",COUNTIF($A$2:A${rowNum},"Y"),"")` },
    });
    row.eachCell((cell, colNumber) => {
      cell.font = FONT_BODY;
      cell.border = BORDER_THIN;
      cell.alignment = { vertical: 'middle', wrapText: false };
      if (colNumber === 1 || colNumber === 2) {
        cell.fill = FILL_INPUT;
        cell.font = FONT_BOLD;
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else if (colNumber === 3) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        if (r.saranRiset === 'WAJIB BELI') {
          cell.fill = fillWajib;
          cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF9A3412' } };
        } else if (r.saranRiset === 'TES STOK') {
          cell.fill = fillTes;
          cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF065F46' } };
        } else if (r.saranRiset === 'KATALOG SAJA') {
          cell.fill = fillKat;
          cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF92400E' } };
        }
      } else if ([10, 11, 13, 14, 15].includes(colNumber)) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else if (colNumber === 16 && String(r.statusKatalog || '').startsWith('NAIK KELAS')) {
        cell.fill = fillWajib;
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF9A3412' } };
      }
    });
    row.height = 20;
  }

  const lastActRow = Math.max(2, activeRows.length + 1);
  wsActive.autoFilter = { from: { row: 1, column: 1 }, to: { row: lastActRow, column: 16 } };
  applyYesDropdownValidation(wsActive, 'A', 2, lastActRow);
  applyPickedRowHighlightCF(wsActive, 'A', 2, lastActRow, 'P');
  applyPrintSetup(wsActive, { orientation: 'landscape', fitToWidth: 1, fitToHeight: 0, printTitlesRow: '1:1' });

  // Sheet 2: Preview_Import_Ketoko (Live 14-kolom template Ketoko, otomatis tarik baris "Y" dari Katalog_Aktif)
  const wsPrev = wb.addWorksheet('Preview_Import_Ketoko', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  wsPrev.columns = [
    { header: 'KodeItem', key: 'KodeItem', width: 14 },
    { header: 'Barcode', key: 'Barcode', width: 14 },
    { header: 'SKU', key: 'SKU', width: 14 },
    { header: 'NamaItem', key: 'NamaItem', width: 52 },
    { header: 'Jenis', key: 'Jenis', width: 22 },
    { header: 'Merek', key: 'Merek', width: 14 },
    { header: 'Rak', key: 'Rak', width: 46 },
    { header: 'TipeItem', key: 'TipeItem', width: 10 },
    { header: 'Satuan', key: 'Satuan', width: 10 },
    { header: 'HargaPokok', key: 'HargaPokok', width: 13 },
    { header: 'HargaJual', key: 'HargaJual', width: 13 },
    { header: 'Keterangan', key: 'Keterangan', width: 42 },
    { header: 'Poin', key: 'Poin', width: 8 },
    { header: 'KomisiSales', key: 'KomisiSales', width: 12 },
  ];
  wsPrev.getRow(1).eachCell((cell) => {
    cell.fill = FILL_HEADER;
    cell.font = FONT_HEADER;
    cell.border = BORDER_THIN;
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
  });
  wsPrev.getRow(1).height = 24;

  const slotCount = Math.max(100, activeRows.length);
  const idxRange = `Katalog_Aktif!$T$2:$T$${lastActRow}`;
  for (let i = 0; i < slotCount; i++) {
    const rNum = i + 2;
    const matchExpr = `MATCH(ROW()-1,${idxRange},0)`;
    const row = wsPrev.addRow({
      KodeItem: '',
      Barcode: '',
      SKU: '',
      NamaItem: { formula: `IFERROR(INDEX(Katalog_Aktif!$G$2:$G$${lastActRow},${matchExpr}),"")` },
      Jenis: { formula: `IFERROR(INDEX(Katalog_Aktif!$E$2:$E$${lastActRow},${matchExpr}),"")` },
      Merek: { formula: `IFERROR(INDEX(Katalog_Aktif!$R$2:$R$${lastActRow},${matchExpr}),"")` },
      Rak: { formula: `IFERROR(INDEX(Katalog_Aktif!$H$2:$H$${lastActRow},${matchExpr}),"")` },
      TipeItem: { formula: `IF(D${rNum}="","","INV")` },
      Satuan: { formula: `IF(D${rNum}="","","PCS")` },
      HargaPokok: { formula: `IF(D${rNum}="","",0)` },
      HargaJual: { formula: `IF(D${rNum}="","",0)` },
      Keterangan: { formula: `IFERROR(INDEX(Katalog_Aktif!$I$2:$I$${lastActRow},${matchExpr}),"")` },
      Poin: { formula: `IF(D${rNum}="","",0)` },
      KomisiSales: { formula: `IF(D${rNum}="","",0)` },
    });
    row.eachCell((cell) => {
      cell.font = FONT_BODY;
      cell.border = BORDER_THIN;
      cell.alignment = { vertical: 'middle', wrapText: false };
    });
    row.height = 20;
  }
  applyPrintSetup(wsPrev, { orientation: 'landscape', fitToWidth: 1, fitToHeight: 0, printTitlesRow: '1:1' });

  // Sheet 3: Arsip_Selesai
  const wsArch = wb.addWorksheet('Arsip_Selesai', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  wsArch.columns = [
    { header: 'Status Akhir', key: 'statusAkhir', width: 18 },
    { header: 'Tanggal Tutup', key: 'closedDate', width: 14 },
    { header: 'Item Supplier', key: 'rawItem', width: 52 },
    { header: 'Saran NamaItem', key: 'suggestedName', width: 52 },
    { header: 'Supplier', key: 'suppliers', width: 18 },
    { header: 'Muncul (x)', key: 'seenCount', width: 11 },
    { header: 'Pertama Muncul', key: 'firstSeen', width: 14 },
    { header: 'Terakhir Muncul', key: 'lastSeen', width: 14 },
    { header: '_Key', key: 'key', width: 20, hidden: true },
  ];
  wsArch.getRow(1).eachCell((cell) => {
    cell.fill = FILL_HEADER;
    cell.font = FONT_HEADER;
    cell.border = BORDER_THIN;
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
  });
  wsArch.getRow(1).height = 24;

  for (const a of catalogData.archived || []) {
    const row = wsArch.addRow(a);
    row.eachCell((cell) => {
      cell.font = FONT_BODY;
      cell.border = BORDER_THIN;
      cell.alignment = { vertical: 'middle', wrapText: false };
    });
    row.height = 20;
  }

  return writeWorkbookAtomically(wb, filePath, { overwrite });
}
