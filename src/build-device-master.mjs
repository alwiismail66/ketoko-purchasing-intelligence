#!/usr/bin/env node
/**
 * Generator & Syncer untuk ~/Downloads/Ketoko_Ops/_master/Device_Master.xlsx
 *
 * Pemakaian:
 *   ketoko devices             (buat baru jika belum ada; atau sync device seed baru tanpa hapus editan manual)
 *   ketoko devices --overwrite (timpa ulang dari seed)
 */

import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { getOpsRoot } from './ops-paths.mjs';
import { DEVICE_SEED_PATH, readDeviceRecords } from './device-master.mjs';

function parseArgs(argv) {
  const args = { overwrite: false, output: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--overwrite') args.overwrite = true;
    else if (a === '--output' && argv[i + 1]) args.output = argv[++i];
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const masterDir = path.join(getOpsRoot(), '_master');
  fs.mkdirSync(masterDir, { recursive: true });
  const targetPath = args.output
    ? path.resolve(args.output)
    : path.join(masterDir, 'Device_Master.xlsx');

  const seedRaw = JSON.parse(fs.readFileSync(DEVICE_SEED_PATH, 'utf8'));
  let finalRecords = seedRaw.map((r) => ({
    device_id: String(r.device_id || '').trim().toUpperCase(),
    brand: String(r.brand || '').trim().toUpperCase(),
    model_name: String(r.model_name || '').trim().toUpperCase(),
    model_codes: Array.isArray(r.model_codes) ? r.model_codes : [],
    aliases: Array.isArray(r.aliases) ? r.aliases : [],
    release_year: Number(r.release_year) || null,
    id_market: String(r.id_market || 'Resmi').trim(),
    lifecycle_override: String(r.lifecycle_override || '').trim().toUpperCase(),
  }));

  let addedCount = 0;
  let preservedCount = 0;

  if (!args.overwrite && fs.existsSync(targetPath)) {
    const { records: existing } = await readDeviceRecords(targetPath);
    const existingIds = new Set(existing.map((r) => r.device_id));
    preservedCount = existing.length;
    const merged = [...existing];
    for (const s of finalRecords) {
      if (!existingIds.has(s.device_id)) {
        merged.push(s);
        addedCount++;
      }
    }
    finalRecords = merged;
  }

  // Sort rapi: Brand A-Z, lalu Tahun Rilis terbaru dulu, lalu Model A-Z
  finalRecords.sort((a, b) => {
    if (a.brand !== b.brand) return a.brand.localeCompare(b.brand);
    const yrDiff = (b.release_year || 0) - (a.release_year || 0);
    if (yrDiff !== 0) return yrDiff;
    return a.model_name.localeCompare(b.model_name);
  });

  const wb = new ExcelJS.Workbook();
  wb.creator = 'Ketoko Purchasing Intelligence';
  wb.created = new Date();

  // ================= SHEET 1: Device_Master =================
  const ws = wb.addWorksheet('Device_Master', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  ws.columns = [
    { header: 'device_id', key: 'device_id', width: 24 },
    { header: 'brand', key: 'brand', width: 13 },
    { header: 'model_name', key: 'model_name', width: 22 },
    { header: 'model_codes', key: 'model_codes', width: 26 },
    { header: 'aliases', key: 'aliases', width: 32 },
    { header: 'release_year', key: 'release_year', width: 14 },
    { header: 'id_market', key: 'id_market', width: 12 },
    { header: 'lifecycle_override', key: 'lifecycle_override', width: 18 },
    { header: 'lifecycle_auto', key: 'lifecycle_auto', width: 16 },
  ];

  // Style header
  const headerRow = ws.getRow(1);
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A5F' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = {
      bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  });

  finalRecords.forEach((rec, idx) => {
    const rNum = idx + 2;
    const row = ws.addRow({
      device_id: rec.device_id,
      brand: rec.brand,
      model_name: rec.model_name,
      model_codes: rec.model_codes.join(' | '),
      aliases: rec.aliases.join(' | '),
      release_year: rec.release_year || '',
      id_market: rec.id_market || 'Resmi',
      lifecycle_override: rec.lifecycle_override || '',
      lifecycle_auto: {
        formula: `IF(H${rNum}<>"",H${rNum},IF(F${rNum}="","",IF(YEAR(TODAY())-F${rNum}<=1,"NEW",IF(YEAR(TODAY())-F${rNum}<=4,"PRIME",IF(YEAR(TODAY())-F${rNum}<=6,"MATURE","LEGACY")))))`,
      },
    });
    row.getCell(6).alignment = { horizontal: 'center' };
    row.getCell(7).alignment = { horizontal: 'center' };
    row.getCell(8).alignment = { horizontal: 'center' };
    row.getCell(9).alignment = { horizontal: 'center' };
    if (idx % 2 === 1) {
      row.eachCell((c) => {
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      });
    }
  });

  ws.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: finalRecords.length + 1, column: 9 },
  };

  // ================= SHEET 2: Ringkasan_Brand =================
  const wsSum = wb.addWorksheet('Ringkasan_Brand', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  wsSum.columns = [
    { header: 'Brand', key: 'brand', width: 16 },
    { header: 'Jumlah Model', key: 'count', width: 15 },
    { header: 'Rilis Tertua', key: 'minYear', width: 14 },
    { header: 'Rilis Terbaru', key: 'maxYear', width: 14 },
  ];
  wsSum.getRow(1).eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A5F' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });

  const brandStats = new Map();
  for (const r of finalRecords) {
    const s = brandStats.get(r.brand) || { brand: r.brand, count: 0, minYear: 9999, maxYear: 0 };
    s.count++;
    if (r.release_year) {
      if (r.release_year < s.minYear) s.minYear = r.release_year;
      if (r.release_year > s.maxYear) s.maxYear = r.release_year;
    }
    brandStats.set(r.brand, s);
  }
  for (const s of [...brandStats.values()].sort((a, b) => b.count - a.count)) {
    const r = wsSum.addRow({
      brand: s.brand,
      count: s.count,
      minYear: s.minYear === 9999 ? '' : s.minYear,
      maxYear: s.maxYear === 0 ? '' : s.maxYear,
    });
    r.getCell(2).alignment = { horizontal: 'center' };
    r.getCell(3).alignment = { horizontal: 'center' };
    r.getCell(4).alignment = { horizontal: 'center' };
  }

  // ================= SHEET 3: Panduan_Pengisian =================
  const wsGuide = wb.addWorksheet('Panduan_Pengisian');
  wsGuide.columns = [
    { header: 'Topik', key: 'topic', width: 28 },
    { header: 'Penjelasan & Standar', key: 'desc', width: 90 },
  ];
  wsGuide.getRow(1).eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A5F' } };
  });
  const guides = [
    ['Tujuan File Ini', 'Single Source of Truth untuk daftar HP (Brand, Model, Model Code, Tahun Rilis). Otomatis dibaca oleh ketoko supplier, ketoko lost-sales, ketoko top-sales, ketoko po, dan ketoko audit.'],
    ['Siap Migrasi Sistem Baru', 'Kolom device_id adalah kunci unik permanen (mis. SAM-A25-5G). Jangan ubah device_id yang sudah dipakai agar relasi data saat migrasi tetap utuh.'],
    ['Aturan 1 Baris = 1 Model', 'Jangan membuat baris terpisah per kode regional. Gabungkan beberapa kode di kolom model_codes dipisah tanda "|" (taruh kode resmi Indonesia/Global di urutan pertama).'],
    ['Pola Code per Merek', 'Samsung: SM-A256E | Oppo: CPH2269 | Realme: RMX3890 | Vivo: V2111 | Xiaomi/Redmi/Poco: 23129RAA4G / M2101K7AG | iPhone: A2633 | Infinix: X6532 | Tecno: KL4/BG6 | Itel: A665L'],
    ['Kolom aliases', 'Isi nama panggilan teknisi/supplier (mis. A256 | NOTE 10 4G | RN10) dipisah "|" agar auto-matching di list supplier & Lost Sales makin akurat.'],
    ['Aturan Fase (lifecycle_auto)', 'Otomatis dihitung dari tahun berjalan: NEW (0-1 thn), PRIME (2-4 thn, puncak servis!), MATURE (5-6 thn), LEGACY (7+ thn).'],
    ['Override Manual', 'Isi lifecycle_override = PRIME jika HP lama masih "sejuta umat" & laris (contoh: iPhone 11, Redmi 9A). Kosongkan untuk ikut rumus otomatis.'],
    ['Cara Tambah HP Baru', 'Cukup tambah baris baru di paling bawah Sheet Device_Master lalu Save (Ctrl+S). Semua perintah ketoko langsung membaca perubahan Anda!'],
  ];
  for (const [topic, desc] of guides) {
    const r = wsGuide.addRow({ topic, desc });
    r.getCell(1).font = { bold: true };
    r.getCell(2).alignment = { wrapText: true };
  }

  await wb.xlsx.writeFile(targetPath);

  console.log(`Device_Master.xlsx berhasil disimpan: ${targetPath}`);
  console.log(`Total model HP terdaftar: ${finalRecords.length} (${brandStats.size} brand)`);
  if (preservedCount > 0 && !args.overwrite) {
    console.log(`Mode Sync: ${preservedCount} baris lama dipertahankan, ${addedCount} model baru ditambahkan dari seed.`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
