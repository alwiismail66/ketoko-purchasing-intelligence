/**
 * supplier-signals.mjs
 *
 * Membaca sinyal operasional dari output 04_Supplier_<Supplier>_<tgl>*.xlsx hari itu:
 *  1. Ready Signal: item eksisting (Sudah Ada) yang sedang di-broadcast READY oleh supplier hari itu.
 *  2. Tes Stok Barang Baru: baris di Sheet 1 ('Barang Baru') yang ditandai Pilih (Y) = "Y"
 *     DAN Qty Coba Beli > 0, siap ditarik ke 02_PO (sheet terpisah 7_Tes_Stok_Barang_Baru) & ketoko rfq.
 */

import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { resolveKatalogItemBaruPath } from './ops-paths.mjs';
import { readKatalogItemBaruWorkbook } from './new-item-catalog.mjs';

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

function extractSupplierNameFromFilename(fileName) {
  const m = fileName.match(/^04_Supplier_(.+?)_\d{4}-\d{2}-\d{2}(?:_v\d+)?\.xlsx$/i);
  return m ? m[1].replace(/_/g, ' ').trim() : 'SUPPLIER';
}

/**
 * Scan folder 04_supplier/ (dan fallback output/) untuk 04_Supplier_*.xlsx terbaru per supplier.
 */
export function findLatestSupplierFiles(dayPaths) {
  const dirs = [dayPaths?.outputDirs?.supplier, dayPaths?.outputDir].filter(
    (d, idx, arr) => d && arr.indexOf(d) === idx && fs.existsSync(d)
  );
  const bySupplier = new Map();
  for (const dir of dirs) {
    for (const f of fs.readdirSync(dir)) {
      const l = f.toLowerCase();
      if (!l.endsWith('.xlsx') || !l.startsWith('04_supplier_') || f.startsWith('.~lock.') || f.startsWith('~$')) {
        continue;
      }
      const full = path.join(dir, f);
      const mtimeMs = fs.statSync(full).mtimeMs;
      const supplier = extractSupplierNameFromFilename(f).toUpperCase();
      const prev = bySupplier.get(supplier);
      if (!prev || mtimeMs > prev.mtimeMs) {
        bySupplier.set(supplier, { supplier, name: f, path: full, mtimeMs });
      }
    }
  }
  return [...bySupplier.values()].sort((a, b) => a.supplier.localeCompare(b.supplier));
}

/**
 * Membaca sinyal Ready & Tes Stok Barang Baru dari semua 04_Supplier_*.xlsx hari itu.
 * @param {object} dayPaths
 * @param {Map<string, string>} [namaItemToGrupMap] Optional map UPPER(NamaItem) -> UPPER(cleanGrup)
 */
export async function readSupplierDaySignals(dayPaths, namaItemToGrupMap = new Map()) {
  const files = findLatestSupplierFiles(dayPaths);
  const readyByItem = new Map(); // UPPER(NamaItem) -> Set<Supplier>
  const readyByGrup = new Map(); // UPPER(Grup) -> Set<Supplier>
  const cobaBeliItems = [];

  for (const f of files) {
    try {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.readFile(f.path);

      // 1. Sheet 1: Barang Baru -> cari baris Pilih (Y) = "Y" & Qty Coba Beli > 0
      const wsBaru = wb.getWorksheet('Barang Baru');
      if (wsBaru && wsBaru.rowCount >= 2) {
        // Deteksi kolom Qty Coba Beli / Saran Riset / Bukti Internal secara dinamis
        const colIdx = {
          pilih: 1,
          kategori: 2,
          itemSup: 3,
          namaItem: 4,
          grupRak: 5,
          keterangan: 6,
          jenis: 7,
          merek: 8,
          tahunRilis: 10,
          faseHp: 11,
          saranRiset: 0,
          bukti: 0,
          qtyCoba: 0,
        };
        const hdrRow = wsBaru.getRow(1);
        for (let c = 1; c <= hdrRow.cellCount; c++) {
          const h = cellText(hdrRow.getCell(c)).toLowerCase();
          if (h === 'saran riset') colIdx.saranRiset = c;
          else if (h === 'bukti internal') colIdx.bukti = c;
          else if (h.includes('qty coba')) colIdx.qtyCoba = c;
        }

        if (colIdx.qtyCoba > 0) {
          for (let r = 2; r <= wsBaru.rowCount; r++) {
            const row = wsBaru.getRow(r);
            const pilih = cellText(row.getCell(colIdx.pilih)).toUpperCase();
            const qty = cellNum(row.getCell(colIdx.qtyCoba));
            if (pilih !== 'Y' || qty <= 0) continue;
            const namaItem = cellText(row.getCell(colIdx.namaItem));
            if (!namaItem) continue;
            cobaBeliItems.push({
              supplier: f.supplier,
              sourceFile: f.name,
              kategori: cellText(row.getCell(colIdx.kategori)),
              itemSupplier: cellText(row.getCell(colIdx.itemSup)),
              namaItem,
              grupRak: cellText(row.getCell(colIdx.grupRak)) || namaItem,
              keterangan: cellText(row.getCell(colIdx.keterangan)),
              jenis: cellText(row.getCell(colIdx.kategori)) || cellText(row.getCell(colIdx.jenis)) || 'SPAREPART',
              merek: cellText(row.getCell(colIdx.merek)),
              tahunRilis: cellText(row.getCell(colIdx.tahunRilis)),
              faseHp: cellText(row.getCell(colIdx.faseHp)),
              saranRiset: colIdx.saranRiset ? cellText(row.getCell(colIdx.saranRiset)) : '',
              buktiInternal: colIdx.bukti ? cellText(row.getCell(colIdx.bukti)) : '',
              qtyCobaBeli: Math.round(qty),
            });
          }
        }
      }

      // 2. Sheet 2: Full List <Supplier> -> item eksisting yang READY di supplier hari itu
      const wsFull = wb.worksheets.find((w) => w.name.toLowerCase().startsWith('full list'));
      if (wsFull && wsFull.rowCount >= 2) {
        for (let r = 2; r <= wsFull.rowCount; r++) {
          const dbText = cellText(wsFull.getRow(r).getCell(3));
          if (!dbText || dbText === 'Baru' || dbText.startsWith('Perlu Cek:')) continue;
          const key = dbText.toUpperCase();
          if (!readyByItem.has(key)) readyByItem.set(key, new Set());
          readyByItem.get(key).add(f.supplier);

          const grup = namaItemToGrupMap.get(key);
          if (grup) {
            if (!readyByGrup.has(grup)) readyByGrup.set(grup, new Set());
            readyByGrup.get(grup).add(f.supplier);
          }
        }
      }
    } catch {
      // Abaikan file supplier yang sedang terbuka/rusak agar tidak memblokir PO
    }
  }

  // 3. Ikut baca baris Pilih (Y) = "Y" & Qty Coba Beli > 0 dari _master/Katalog_Item_Baru.xlsx (dedupe terhadap 04_Supplier hari ini)
  try {
    const katalogPath = resolveKatalogItemBaruPath();
    const katalogData = await readKatalogItemBaruWorkbook(katalogPath);
    if (katalogData.exists && katalogData.active.length > 0) {
      const existingNames = new Set(cobaBeliItems.map((x) => x.namaItem.toUpperCase()));
      for (const rec of katalogData.active) {
        const qty = Number(rec.qtyCobaBeli || 0);
        if (String(rec.pilih || '').toUpperCase() !== 'Y' || qty <= 0) continue;
        const nama = String(rec.suggestedName || rec.rawItem || '').trim();
        if (!nama || existingNames.has(nama.toUpperCase())) continue;
        existingNames.add(nama.toUpperCase());
        cobaBeliItems.push({
          supplier: (rec.suppliers && rec.suppliers[0]) || 'SUPPLIER',
          sourceFile: 'Katalog_Item_Baru.xlsx',
          kategori: rec.category || 'UMUM',
          itemSupplier: rec.rawItem || nama,
          namaItem: nama,
          grupRak: rec.suggestedRak || nama,
          keterangan: rec.keterangan || '',
          jenis: rec.ketokoJenis || 'SPAREPART',
          merek: rec.ketokoMerek || '',
          tahunRilis: rec.releaseYear || '',
          faseHp: rec.deviceLifecycle || '',
          saranRiset: rec.saranRiset || 'TES STOK',
          buktiInternal: rec.buktiInternal || '-',
          qtyCobaBeli: Math.round(qty),
        });
      }
    }
  } catch {
    // Opsional: abaikan bila Katalog_Item_Baru belum ada
  }

  return {
    filesUsed: files.map((f) => ({ supplier: f.supplier, name: f.name, path: f.path })),
    readyByItem,
    readyByGrup,
    cobaBeliItems,
  };
}
