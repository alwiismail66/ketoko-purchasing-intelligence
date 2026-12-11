#!/usr/bin/env node
/**
 * 1-Click Clean Supplier RFQ & Backorder (--sisa) Generator
 *
 * Membaca item terpilih ("Y") dari 02_PO_<YYYY-MM-DD>*.xlsx (beserta Qty Beli override
 * dan pembagian Sup 1 di Sheet 3_Kerja_PO_Estafet), lalu menghasilkan file Excel RFQ
 * super bersih (ZERO data stok, omzet, harga modal, maupun supplier kompetitor) yang
 * siap langsung dikirim ke supplier.
 *
 * Mode:
 *   1. Normal (`ketoko rfq`):
 *      - Jika kolom Sup 1 di Sheet 3 terisi -> otomatis pecah jadi 1 file per supplier
 *        (02B_RFQ_<Supplier>_<YYYY-MM-DD>.xlsx).
 *      - Jika kolom Sup 1 kosong semua -> hasilkan 1 file gabungan (02B_RFQ_ALL_<YYYY-MM-DD>.xlsx
 *        atau 02B_RFQ_<Supplier>_<YYYY-MM-DD>.xlsx bila --supplier diisi).
 *   2. Estafet / Sisa (`ketoko rfq --sisa`):
 *      - Otomatis membaca file balasan supplier (*RFQ*.xlsx / *Balasan*.xlsx) di folder input/
 *        (atau --reply <file.xlsx>) + angka Deal Sup 1..3 di Sheet 3_Kerja_PO_Estafet.
 *      - Menghasilkan 02B_RFQ_SISA[_<Supplier>]_<YYYY-MM-DD>.xlsx berisi HANYA item yang
 *        masih kurang (Qty Sisa > 0).
 *
 * Usage:
 *   ketoko rfq
 *   ketoko rfq --supplier GMT
 *   ketoko rfq --sisa --supplier BRADER
 *   ketoko rfq --wa
 */

import ExcelJS from 'exceljs';
import fs from 'node:fs';
import path from 'node:path';
import {
  ensureDayDirs,
  expandHome,
  getLocalDateStr,
  resolveDayPaths,
  resolveSafeOutputPath,
} from './ops-paths.mjs';

function parseArgs(argv) {
  const args = {
    date: getLocalDateStr(),
    po: null,
    supplier: null,
    sisa: false,
    reply: [],
    wa: false,
    waQty: false,
    waBatch: 30,
    overwrite: false,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--date' && argv[i + 1]) args.date = argv[++i].trim();
    else if (a === '--po' && argv[i + 1]) args.po = path.resolve(expandHome(argv[++i]));
    else if ((a === '--supplier' || a === '--name') && argv[i + 1]) args.supplier = argv[++i].trim();
    else if (a === '--sisa') args.sisa = true;
    else if (a === '--reply' && argv[i + 1]) args.reply.push(path.resolve(expandHome(argv[++i])));
    else if (a === '--wa') args.wa = true;
    else if (a === '--wa-qty') {
      args.wa = true;
      args.waQty = true;
    } else if (a === '--wa-batch' && argv[i + 1]) args.waBatch = Math.max(0, Number(argv[++i]) || 0);
    else if (a === '--overwrite') args.overwrite = true;
  }
  return args;
}

function cellVal(cell) {
  const v = cell?.value;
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
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const cleaned = str(v).replace(/,/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

function normKey(s) {
  return str(s).toUpperCase().replace(/\s+/g, ' ');
}

function isChargerBoardOrPcb(namaBarang, jenis) {
  const txt = `${namaBarang} ${jenis}`.toUpperCase();
  return /\b(PCB\s*CHG|FLX\s*CHG|FLEX\s*CHG|BOARD\s*&\s*FLX\s*CHARGER|UI\s*BOARD|UI\s*C\/C|CHARGER\s*BOARD|PCB\s*CHARGER)\b/i.test(
    txt
  );
}

function applyIcPreference(namaBarang, jenis) {
  const clean = str(namaBarang).replace(/\s+/g, ' ');
  if (!isChargerBoardOrPcb(clean, jenis)) return { displayName: clean, note: '' };
  if (/(^|[\s+])IC\b/i.test(clean)) return { displayName: clean, note: 'Wajib + IC' };
  return { displayName: `${clean} + IC`, note: 'Wajib + IC' };
}

function sortRfqItems(items) {
  return [...items].sort((a, b) => {
    const jCmp = str(a.jenis || 'ZZZ').localeCompare(str(b.jenis || 'ZZZ'));
    if (jCmp !== 0) return jCmp;
    return str(a.namaBarang).localeCompare(str(b.namaBarang));
  });
}

function safeSlug(s) {
  return str(s).replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'ALL';
}

function findLatestPoFile(dayPaths) {
  const dirsToCheck = [dayPaths.outputDirs?.po, dayPaths.outputDir].filter(Boolean);
  const matches = [];
  for (const dir of dirsToCheck) {
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir)) {
      if (
        f.toLowerCase().endsWith('.xlsx') &&
        !f.startsWith('.~lock.') &&
        !f.startsWith('~$') &&
        /^02_PO_/i.test(f)
      ) {
        const full = path.join(dir, f);
        matches.push({ name: f, path: full, mtimeMs: fs.statSync(full).mtimeMs });
      }
    }
  }
  matches.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return matches[0] || null;
}

function detectReplyFiles(inputDir, explicitReplies) {
  const files = [];
  for (const p of explicitReplies) {
    if (fs.existsSync(p)) files.push({ name: path.basename(p), path: p });
  }
  if (files.length > 0) return files;
  if (!inputDir || !fs.existsSync(inputDir)) return files;

  return fs
    .readdirSync(inputDir)
    .filter(
      (f) =>
        f.toLowerCase().endsWith('.xlsx') &&
        !f.startsWith('.~lock.') &&
        !f.startsWith('~$') &&
        /(rfq|balasan|reply)/i.test(f)
    )
    .map((f) => ({ name: f, path: path.join(inputDir, f) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

async function readPickedItemsFromPo(poFilePath) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(poFilePath);

  const picked = [];
  const readSheet = (sheetName, isNonGrup) => {
    const ws = wb.getWorksheet(sheetName);
    if (!ws) return;
    for (let r = 4; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const pilih = str(cellVal(row.getCell(1))).toUpperCase();
      if (pilih !== 'Y') continue;

      const key = str(cellVal(row.getCell(2)));
      const sub = str(cellVal(row.getCell(3)));
      if (!key) continue;

      // Hitung Saran Beli fallback bila formula belum di-recalc di cache
      const stokGd = num(cellVal(row.getCell(9)));
      const poBerjalan = num(cellVal(row.getCell(10)));
      const totalKebutuhan = num(cellVal(row.getCell(11)));
      const saranCached = cellVal(row.getCell(12));
      const saranBeli = saranCached !== null && saranCached !== undefined ? num(saranCached) : Math.max(0, totalKebutuhan - stokGd - poBerjalan);

      const qtyBeliRaw = cellVal(row.getCell(13));
      const hasOverride = qtyBeliRaw !== null && qtyBeliRaw !== undefined && str(qtyBeliRaw) !== '';
      const qtyOrder = hasOverride ? num(qtyBeliRaw) : saranBeli;
      if (qtyOrder <= 0) continue;

      const rawName = isNonGrup ? `${key} - ${sub}` : key;
      const jenis = isNonGrup ? '' : sub;
      const { displayName, note } = applyIcPreference(rawName, jenis);

      picked.push({
        tipe: isNonGrup ? 'NON-GRUP' : 'GRUP',
        namaBarang: displayName,
        jenis,
        note,
        matchKey: normKey(displayName),
        altKey: normKey(rawName),
        rawKey: normKey(key),
        qtyOrder,
        sup1: '',
        dealSheet3: 0,
      });
    }
  };

  readSheet('1_Hasil_PO_Grup', false);
  readSheet('2_Hasil_PO_NonGrup', true);

  // Baca Sup 1 & Deal Sup 1..3 dari Sheet 3_Kerja_PO_Estafet (urut persis sesuai slot picked 1..N)
  const ws3 = wb.getWorksheet('3_Kerja_PO_Estafet');
  let truncatedBySheet3 = 0;
  if (ws3) {
    for (let idx = 0; idx < picked.length; idx++) {
      const r = 4 + idx;
      if (r > ws3.rowCount) {
        truncatedBySheet3 = picked.length - idx;
        break;
      }
      const row = ws3.getRow(r);
      const sup1 = str(cellVal(row.getCell(10)));
      const d1 = num(cellVal(row.getCell(11)));
      const d2 = num(cellVal(row.getCell(14)));
      const d3 = num(cellVal(row.getCell(17)));
      picked[idx].sup1 = sup1;
      picked[idx].dealSheet3 = d1 + d2 + d3;
    }
  }
  if (truncatedBySheet3 > 0) {
    console.warn(
      `PERINGATAN: ${truncatedBySheet3} item bertanda "Y" melebihi batas baris Sheet 3 pada file PO lama ini. ` +
        `Gunakan "--supplier <Nama>" untuk menggabungkan semua item ke 1 supplier, atau generate ulang PO dengan versi terbaru.`
    );
  }

  return picked;
}

async function readSupplierReplies(replyFiles) {
  const fulfilledByKey = new Map();
  for (const rf of replyFiles) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(rf.path);
    const ws = wb.getWorksheet('Order_List') || wb.worksheets[0];
    if (!ws) continue;

    // Deteksi baris header (cari kolom Nama Barang & Qty Tersedia)
    let headerRowIdx = 1;
    let namaCol = 2;
    let readyCol = 4;
    for (let r = 1; r <= Math.min(6, ws.rowCount); r++) {
      const row = ws.getRow(r);
      for (let c = 1; c <= row.cellCount; c++) {
        const h = str(cellVal(row.getCell(c))).toLowerCase();
        if (h.includes('nama barang') || h.includes('nama grup')) {
          headerRowIdx = r;
          namaCol = c;
        }
        if (h.includes('qty tersedia') || h.includes('tersedia') || h.includes('ready')) {
          readyCol = c;
        }
      }
    }

    for (let r = headerRowIdx + 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const nama = normKey(cellVal(row.getCell(namaCol)));
      const qtyReady = num(cellVal(row.getCell(readyCol)));
      if (!nama || nama === 'TOTAL' || qtyReady <= 0) continue;
      fulfilledByKey.set(nama, (fulfilledByKey.get(nama) || 0) + qtyReady);
    }
  }
  return fulfilledByKey;
}

const BORDER_THIN = {
  top: { style: 'thin', color: { argb: 'FFD1D5DB' } },
  left: { style: 'thin', color: { argb: 'FFD1D5DB' } },
  bottom: { style: 'thin', color: { argb: 'FFD1D5DB' } },
  right: { style: 'thin', color: { argb: 'FFD1D5DB' } },
};
const FILL_HEADER = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A5F' } };
const FILL_INPUT = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF9C3' } };
const FILL_TOTAL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };

async function writeCleanRfqWorkbook(outPath, items, { title, dateStr }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Ketoko Purchasing';
  wb.created = new Date();
  wb.calcProperties.fullCalcOnLoad = true;

  const ws = wb.addWorksheet('Order_List', { views: [{ state: 'frozen', xSplit: 2, ySplit: 3 }] });

  ws.getCell('A1').value = title;
  ws.mergeCells('A1:G1');
  ws.getCell('A1').font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FF1E3A5F' } };
  ws.getRow(1).height = 22;

  ws.getCell('A2').value =
    `Tanggal: ${dateStr} | Mohon isi kolom kuning (Qty Tersedia & Harga Satuan), lalu kirim kembali file ini.`;
  ws.mergeCells('A2:G2');
  ws.getCell('A2').font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF475569' } };
  ws.getRow(2).height = 18;

  const headers = [
    'No',
    'Nama Barang',
    'Qty Order',
    'Qty Tersedia',
    'Harga Satuan',
    'Subtotal (Rp)',
    'Catatan Supplier',
  ];
  const hRow = ws.getRow(3);
  hRow.height = 24;
  headers.forEach((h, idx) => {
    const cell = hRow.getCell(idx + 1);
    cell.value = h;
    cell.fill = FILL_HEADER;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = BORDER_THIN;
  });

  items.forEach((it, idx) => {
    const r = 4 + idx;
    const row = ws.getRow(r);
    row.height = 20;

    row.getCell(1).value = idx + 1;
    row.getCell(2).value = it.namaBarang;
    row.getCell(3).value = it.qtyOrder;
    row.getCell(4).value = null; // Qty Tersedia (diisi supplier)
    row.getCell(5).value = null; // Harga Satuan (opsional diisi supplier)
    row.getCell(6).value = { formula: `IF(OR(D${r}="",E${r}=""),0,D${r}*E${r})`, result: 0 };
    row.getCell(7).value = it.note || '';

    for (let c = 1; c <= 7; c++) {
      const cell = row.getCell(c);
      cell.font = { name: 'Calibri', size: 10 };
      cell.border = BORDER_THIN;
      cell.alignment = {
        vertical: 'middle',
        horizontal: c === 1 ? 'center' : c >= 3 && c <= 6 ? 'right' : 'left',
      };
    }
    for (const c of [4, 5, 7]) row.getCell(c).fill = FILL_INPUT;
    for (const c of [3, 4, 5, 6]) row.getCell(c).numFmt = '#,##0';
    row.getCell(3).font = { name: 'Calibri', size: 10, bold: true };
  });

  const lastDataRow = Math.max(4, items.length + 3);
  const totRow = ws.getRow(lastDataRow + 1);
  totRow.height = 22;
  totRow.getCell(2).value = 'TOTAL';
  totRow.getCell(3).value = { formula: `SUM(C4:C${lastDataRow})`, result: items.reduce((s, x) => s + x.qtyOrder, 0) };
  totRow.getCell(4).value = { formula: `SUM(D4:D${lastDataRow})`, result: 0 };
  totRow.getCell(6).value = { formula: `SUM(F4:F${lastDataRow})`, result: 0 };
  for (let c = 1; c <= 7; c++) {
    const cell = totRow.getCell(c);
    cell.fill = FILL_TOTAL;
    cell.font = { name: 'Calibri', size: 10, bold: true };
    cell.border = BORDER_THIN;
    if (c >= 3 && c <= 6) {
      cell.numFmt = '#,##0';
      cell.alignment = { horizontal: 'right', vertical: 'middle' };
    }
  }

  ws.columns = [
    { width: 6 },  // A: No
    { width: 46 }, // B: Nama Barang
    { width: 12 }, // C: Qty Order
    { width: 14 }, // D: Qty Tersedia
    { width: 15 }, // E: Harga Satuan
    { width: 16 }, // F: Subtotal
    { width: 26 }, // G: Catatan
  ];
  ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: lastDataRow, column: 7 } };

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  await wb.xlsx.writeFile(outPath);
}

function formatWaText(items, { includeQty = false, batchSize = 30 } = {}) {
  const lines = items.map((it) => {
    const base = `- ${it.namaBarang}`;
    return includeQty ? `${base} x${it.qtyOrder}` : base;
  });
  if (!batchSize || lines.length <= batchSize) {
    return `${lines.join('\n')}\ncek\n`;
  }
  const blocks = [];
  for (let i = 0; i < lines.length; i += batchSize) {
    const chunk = lines.slice(i, i + batchSize);
    const batchNo = Math.floor(i / batchSize) + 1;
    const totalBatches = Math.ceil(lines.length / batchSize);
    blocks.push(`=== BAGIAN ${batchNo}/${totalBatches} ===\n${chunk.join('\n')}\ncek`);
  }
  return `${blocks.join('\n\n')}\n`;
}

async function main() {
  const args = parseArgs(process.argv);
  const dayPaths = ensureDayDirs(args.date);
  const poFile = args.po
    ? { name: path.basename(args.po), path: args.po }
    : findLatestPoFile(dayPaths);

  if (!poFile || !fs.existsSync(poFile.path)) {
    throw new Error(
      `File PO tidak ditemukan di ${dayPaths.outputDirs.po} (atau ${dayPaths.outputDir}).\n` +
        `Jalankan 'ketoko po' dulu, pilih "Y" di Sheet 1, lalu Save.`
    );
  }

  const picked = await readPickedItemsFromPo(poFile.path);
  if (picked.length === 0) {
    throw new Error(
      `Belum ada item bertanda "Y" di ${poFile.name}.\n` +
        `Buka file PO tersebut, ketik "Y" di kolom A pada Sheet 1_Hasil_PO_Grup, lalu Save (Ctrl+S).`
    );
  }

  console.log('=== SUMBER RFQ ===');
  console.log(`  File PO       : ${poFile.name} (${picked.length} item bertanda Y)`);

  if (args.sisa) {
    const replyFiles = detectReplyFiles(dayPaths.inputDir, args.reply);
    const fulfilledMap = await readSupplierReplies(replyFiles);
    console.log(
      `  File Balasan  : ${replyFiles.length > 0 ? replyFiles.map((f) => f.name).join(', ') : '(tidak ada di input/, pakai Deal Sup 1-3 di Sheet 3)'}`
    );

    const sisaItems = [];
    for (const it of picked) {
      const fromReply =
        fulfilledMap.get(it.matchKey) ||
        fulfilledMap.get(it.altKey) ||
        fulfilledMap.get(it.rawKey) ||
        0;
      const fulfilled = Math.max(fromReply, it.dealSheet3);
      const sisaQty = Math.max(0, it.qtyOrder - fulfilled);
      if (sisaQty > 0) {
        sisaItems.push({ ...it, qtyOrder: sisaQty });
      }
    }

    if (sisaItems.length === 0) {
      console.log('\nSEMUA ITEM SUDAH TERPENUHI 100%! Tidak ada sisa order.');
      return;
    }

    const supTag = args.supplier ? `_${safeSlug(args.supplier)}` : '';
    const rawOut = path.join(dayPaths.outputDirs.rfq, `02B_RFQ_SISA${supTag}_${args.date}.xlsx`);
    const outPath = resolveSafeOutputPath(rawOut, args.overwrite);
    const label = args.supplier ? `SISA ORDER -> ${args.supplier}` : 'SISA ORDER (ESTAFET)';

    const sortedSisa = sortRfqItems(sisaItems);
    await writeCleanRfqWorkbook(outPath, sortedSisa, { title: `DAFTAR ${label}`, dateStr: args.date });
    console.log(`\n=== HASIL RFQ SISA ===`);
    console.log(`  Item Sisa     : ${sortedSisa.length} item (${sortedSisa.reduce((s, x) => s + x.qtyOrder, 0)} pcs)`);
    console.log(`  Output File   : ${outPath}`);
    if (args.wa) {
      const txtPath = resolveSafeOutputPath(outPath.replace(/\.xlsx$/i, '.txt'), args.overwrite);
      fs.writeFileSync(txtPath, formatWaText(sortedSisa, { includeQty: args.waQty, batchSize: args.waBatch }), 'utf8');
      console.log(`  Teks WA       : ${txtPath}`);
    }
    return;
  }

  // Mode Normal: cek apakah kolom Sup 1 di Sheet 3 sudah diisi
  const hasAnySup1 = picked.some((it) => it.sup1);
  const groups = new Map();

  if (hasAnySup1 && !args.supplier) {
    for (const it of picked) {
      const key = it.sup1 ? it.sup1.toUpperCase() : 'TANPA_SUPPLIER';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(it);
    }
  } else {
    const label = args.supplier ? args.supplier.toUpperCase() : 'ALL';
    groups.set(label, picked);
  }

  console.log('\n=== HASIL FILE RFQ SIAP KIRIM SUPPLIER ===');
  for (const [supLabel, rawItems] of groups.entries()) {
    const items = sortRfqItems(rawItems);
    const rawOut = path.join(dayPaths.outputDirs.rfq, `02B_RFQ_${safeSlug(supLabel)}_${args.date}.xlsx`);
    const outPath = resolveSafeOutputPath(rawOut, args.overwrite);
    await writeCleanRfqWorkbook(outPath, items, {
      title: `PERMINTAAN STOK / ORDER — ${supLabel}`,
      dateStr: args.date,
    });
    const totalQty = items.reduce((s, x) => s + x.qtyOrder, 0);
    console.log(`  [${supLabel}] ${items.length} item (${totalQty} pcs) -> ${outPath}`);
    if (args.wa) {
      const txtPath = resolveSafeOutputPath(outPath.replace(/\.xlsx$/i, '.txt'), args.overwrite);
      fs.writeFileSync(txtPath, formatWaText(items, { includeQty: args.waQty, batchSize: args.waBatch }), 'utf8');
      console.log(`    Teks WA -> ${txtPath}`);
    }
  }
}

main().catch((err) => {
  console.error('ERROR:', err.message);
  process.exit(1);
});
