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
  writeTextAtomically,
  writeWorkbookAtomically,
} from './ops-paths.mjs';
import { parseNum } from './sales-reader.mjs';
import {
  BORDER_THIN,
  FILL_AMBER_DARK,
  FILL_EMERALD,
  FILL_INPUT,
  FILL_NAVY,
  FILL_P1,
  FILL_P2,
  FILL_P3,
  FILL_P6,
  FILL_PARAM,
  FILL_SLATE,
  FILL_TOTAL,
  FILL_WHITE,
  FILL_ZEBRA,
  FONT_BASE,
  FONT_BOLD,
  FONT_DANGER,
  FONT_HDR,
  FONT_MUTED,
  FONT_SUBTITLE,
  FONT_SUCCESS,
  FONT_TITLE,
  FONT_WARN,
  NUM_FMT_QTY_DASH,
  NUM_FMT_RP_DASH,
  applyPrintSetup,
} from './excel-theme.mjs';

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
  return parseNum(v);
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

function detectPoSheetColumns(ws, isNonGrup) {
  let headerRow = 3;
  const cols = {
    pilih: 1,
    prioritas: 2,
    key: isNonGrup ? 3 : 3,
    sub: 4,
    kelasGerak: 0,
    faseHp: 6,
    stokPerCab: 7,
    saranBeli: 8,
    qtyBeli: 9,
    lostSales: 11,
    jual90: 12,
    stokGd: 15,
    poJalan: 16,
    totalKebutuhan: 21,
    estHarga: 22,
    statusLangka: 25,
  };
  for (let r = 1; r <= Math.min(8, ws.rowCount); r++) {
    const row = ws.getRow(r);
    let pilihCol = 0;
    let hasItemHeader = false;
    for (let c = 1; c <= row.cellCount; c++) {
      const h = str(cellVal(row.getCell(c))).toLowerCase();
      if (!pilihCol && h.startsWith('pilih') && h.length <= 20) pilihCol = c;
      if (h === 'nama grup' || h === 'kode item') hasItemHeader = true;
    }
    if (pilihCol && hasItemHeader) {
      headerRow = r;
      cols.pilih = pilihCol;
      for (let c = 1; c <= row.cellCount; c++) {
        const h = str(cellVal(row.getCell(c))).toLowerCase();
        if (h === 'prioritas') cols.prioritas = c;
        else if (h === 'nama grup' || h === 'kode item') cols.key = c;
        else if (h === 'jenis' || h === 'nama item') cols.sub = c;
        else if (h === 'kelas gerak') cols.kelasGerak = c;
        else if (h === 'fase hp') cols.faseHp = c;
        else if (h === 'stok per cab') cols.stokPerCab = c;
        else if (h === 'lost sales') cols.lostSales = c;
        else if (h.startsWith('jual (')) cols.jual90 = c;
        else if (h === 'stok gd') cols.stokGd = c;
        else if (h.includes('po berjalan') || h.includes('po jalan')) cols.poJalan = c;
        else if (h.includes('total kebutuhan')) cols.totalKebutuhan = c;
        else if (h.includes('saran beli')) cols.saranBeli = c;
        else if (h.includes('qty beli')) cols.qtyBeli = c;
        else if (h.includes('est. harga') || h === 'est harga') cols.estHarga = c;
        else if (h === 'status langka') cols.statusLangka = c;
      }
      break;
    }
  }
  return { headerRow, cols };
}

export async function readPickedItemsFromPo(poFilePath) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(poFilePath);

  const picked = [];
  const readSheet = (sheetName, isNonGrup) => {
    const ws = wb.getWorksheet(sheetName);
    if (!ws) return;
    const { headerRow, cols } = detectPoSheetColumns(ws, isNonGrup);
    for (let r = headerRow + 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const pilih = str(cellVal(row.getCell(cols.pilih))).toUpperCase();
      if (pilih !== 'Y') continue;

      const key = str(cellVal(row.getCell(cols.key)));
      const sub = str(cellVal(row.getCell(cols.sub)));
      if (!key) continue;

      // Hitung Saran Beli fallback bila formula belum di-recalc di cache
      const stokGd = num(cellVal(row.getCell(cols.stokGd)));
      const poBerjalan = num(cellVal(row.getCell(cols.poJalan)));
      const totalKebutuhan = num(cellVal(row.getCell(cols.totalKebutuhan)));
      const saranCached = cellVal(row.getCell(cols.saranBeli));
      const saranBeli =
        saranCached !== null && saranCached !== undefined && str(saranCached) !== ''
          ? num(saranCached)
          : Math.max(0, totalKebutuhan - stokGd - poBerjalan);

      const qtyBeliRaw = cellVal(row.getCell(cols.qtyBeli));
      const hasOverride = qtyBeliRaw !== null && qtyBeliRaw !== undefined && str(qtyBeliRaw) !== '';
      const qtyOrder = hasOverride ? num(qtyBeliRaw) : saranBeli;
      if (qtyOrder <= 0) continue;

      const rawName = isNonGrup ? `${key} - ${sub}` : key;
      const jenis = isNonGrup ? '' : sub;
      const { displayName, note } = applyIcPreference(rawName, jenis);

      const estHarga = cols.estHarga ? num(cellVal(row.getCell(cols.estHarga))) : 0;
      const prioritas = cols.prioritas ? str(cellVal(row.getCell(cols.prioritas))) : '';
      const kelasGerak = cols.kelasGerak ? str(cellVal(row.getCell(cols.kelasGerak))) : '';
      const faseHp = cols.faseHp ? str(cellVal(row.getCell(cols.faseHp))) : '';
      const stokPerCab = cols.stokPerCab ? str(cellVal(row.getCell(cols.stokPerCab))) : '';
      const lostSales = cols.lostSales ? num(cellVal(row.getCell(cols.lostSales))) : 0;
      const jual90 = cols.jual90 ? num(cellVal(row.getCell(cols.jual90))) : 0;
      const statusLangka = cols.statusLangka ? str(cellVal(row.getCell(cols.statusLangka))) : '';

      picked.push({
        tipe: isNonGrup ? 'NON-GRUP' : 'GRUP',
        namaBarang: displayName,
        jenis,
        note,
        matchKey: normKey(displayName),
        altKey: normKey(rawName),
        rawKey: normKey(key),
        qtyOrder,
        saranBeli,
        estHarga,
        estTotal: qtyOrder * estHarga,
        prioritas,
        kelasGerak,
        faseHp,
        stokPerCab,
        lostSales,
        jual90,
        statusLangka: statusLangka === '-' ? '' : statusLangka,
        sup1: '',
        dealSheet3: 0,
      });
    }
  };

  readSheet('1_Hasil_PO_Grup', false);
  readSheet('2_Hasil_PO_NonGrup', true);

  // Baca Sheet 7_Tes_Stok_Barang_Baru (opsional, dari 04_Supplier baris Y + Qty Coba Beli > 0)
  const wsNew = wb.getWorksheet('7_Tes_Stok_Barang_Baru');
  if (wsNew && wsNew.rowCount >= 4) {
    for (let r = 4; r <= wsNew.rowCount; r++) {
      const row = wsNew.getRow(r);
      const pilih = str(cellVal(row.getCell(1))).toUpperCase();
      if (!pilih.includes('Y')) continue;
      const supplier = str(cellVal(row.getCell(2)));
      const saranRiset = str(cellVal(row.getCell(3))) || 'TES STOK';
      const namaItem = str(cellVal(row.getCell(4)));
      const jenis = str(cellVal(row.getCell(6))) || 'SPAREPART';
      const faseHp = str(cellVal(row.getCell(7)));
      const qtyOrder = Math.round(num(cellVal(row.getCell(8))));
      const bukti = str(cellVal(row.getCell(9)));
      if (!namaItem || qtyOrder <= 0) continue;
      picked.push({
        tipe: 'TES-STOK-BARU',
        namaBarang: namaItem,
        jenis,
        note: '[TES STOK BARU]',
        matchKey: normKey(namaItem),
        altKey: normKey(namaItem),
        rawKey: normKey(namaItem),
        qtyOrder,
        saranBeli: qtyOrder,
        estHarga: 0,
        estTotal: 0,
        prioritas: 'P0-NEW',
        kelasGerak: saranRiset,
        faseHp,
        stokPerCab: '-',
        lostSales: saranRiset === 'WAJIB BELI' ? 1 : 0,
        jual90: 0,
        statusLangka: `[TES STOK BARU] ${bukti || saranRiset}`,
        sup1: supplier,
        dealSheet3: 0,
      });
    }
  }

  // Baca Sup 1 & Deal Sup 1..3 dari Sheet 3_Kerja_PO_Estafet berbasis KEY Nama Barang (anti tertukar bila di-sort!)
  const ws3 = wb.getWorksheet('3_Kerja_PO_Estafet');
  if (ws3) {
    let s3HeaderRow = 3;
    let cNama = 2;
    let cSup1 = 10;
    let cD1 = 11;
    let cD2 = 14;
    let cD3 = 17;
    for (let r = 1; r <= Math.min(6, ws3.rowCount); r++) {
      const row = ws3.getRow(r);
      for (let c = 1; c <= row.cellCount; c++) {
        const h = str(cellVal(row.getCell(c))).toLowerCase();
        if (h.includes('nama grup') || h.includes('kode item')) {
          s3HeaderRow = r;
          cNama = c;
        } else if (h === 'sup 1') cSup1 = c;
        else if (h === 'deal sup 1' || h === 'deal 1') cD1 = c;
        else if (h === 'deal sup 2' || h === 'deal 2') cD2 = c;
        else if (h === 'deal sup 3' || h === 'deal 3') cD3 = c;
      }
    }

    const sheet3ByKey = new Map();
    const sheet3Positional = [];
    for (let r = s3HeaderRow + 1; r <= ws3.rowCount; r++) {
      const row = ws3.getRow(r);
      const itemKey = normKey(cellVal(row.getCell(cNama)));
      const sup1 = str(cellVal(row.getCell(cSup1)));
      const deal = num(cellVal(row.getCell(cD1))) + num(cellVal(row.getCell(cD2))) + num(cellVal(row.getCell(cD3)));
      sheet3Positional.push({ itemKey, sup1, deal });
      if (itemKey && !sheet3ByKey.has(itemKey)) {
        sheet3ByKey.set(itemKey, { sup1, deal });
      }
    }

    const hasCachedKeys = sheet3ByKey.size > 0;
    for (let idx = 0; idx < picked.length; idx++) {
      const it = picked[idx];
      if (hasCachedKeys) {
        const hit = sheet3ByKey.get(it.rawKey) || sheet3ByKey.get(it.altKey) || sheet3ByKey.get(it.matchKey);
        if (hit) {
          it.sup1 = hit.sup1;
          it.dealSheet3 = hit.deal;
        }
      } else if (idx < sheet3Positional.length) {
        // Fallback hanya bila file belum pernah dibuka/recalc di Excel sehingga cache formula Sheet 3 masih kosong
        it.sup1 = sheet3Positional[idx].sup1;
        it.dealSheet3 = sheet3Positional[idx].deal;
      }
    }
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

async function writeCleanRfqWorkbook(rawOutPath, items, { title, dateStr, overwrite = false }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Ketoko Purchasing';
  wb.created = new Date();
  wb.calcProperties.fullCalcOnLoad = true;

  const ws = wb.addWorksheet('Order_List', { views: [{ state: 'frozen', xSplit: 2, ySplit: 3 }] });

  ws.getCell('A1').value = title;
  ws.mergeCells('A1:G1');
  ws.getCell('A1').font = FONT_TITLE;
  ws.getRow(1).height = 24;

  ws.getCell('A2').value =
    `Tanggal: ${dateStr} | Mohon isi kolom kuning (Qty Tersedia & Harga Satuan), lalu kirim kembali file ini.`;
  ws.mergeCells('A2:G2');
  ws.getCell('A2').font = FONT_SUBTITLE;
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
    cell.fill = FILL_NAVY;
    cell.font = FONT_HDR;
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = BORDER_THIN;
  });

  items.forEach((it, idx) => {
    const r = 4 + idx;
    const row = ws.getRow(r);
    row.height = 20;
    const zebraFill = idx % 2 === 1 ? FILL_ZEBRA : FILL_WHITE;

    row.getCell(1).value = idx + 1;
    row.getCell(2).value = it.namaBarang;
    row.getCell(3).value = it.qtyOrder;
    row.getCell(4).value = null; // Qty Tersedia (diisi supplier)
    row.getCell(5).value = null; // Harga Satuan (opsional diisi supplier)
    row.getCell(6).value = { formula: `IF(OR(D${r}="",E${r}=""),0,D${r}*E${r})`, result: 0 };
    row.getCell(7).value = it.note || '';

    for (let c = 1; c <= 7; c++) {
      const cell = row.getCell(c);
      cell.font = FONT_BASE;
      cell.fill = zebraFill;
      cell.border = BORDER_THIN;
      cell.alignment = {
        vertical: 'middle',
        horizontal: c === 1 ? 'center' : c >= 3 && c <= 6 ? 'right' : 'left',
      };
    }
    for (const c of [4, 5, 7]) row.getCell(c).fill = FILL_INPUT;
    for (const c of [3, 4, 5, 6]) row.getCell(c).numFmt = NUM_FMT_QTY_DASH;
    row.getCell(3).font = FONT_BOLD;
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
    cell.font = FONT_BOLD;
    cell.border = BORDER_THIN;
    if (c >= 3 && c <= 6) {
      cell.numFmt = NUM_FMT_QTY_DASH;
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
  applyPrintSetup(ws, { orientation: 'portrait', fitToWidth: 1, fitToHeight: 0, printTitlesRow: '1:3' });

  return writeWorkbookAtomically(wb, rawOutPath, { overwrite });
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
    const label = args.supplier ? `SISA ORDER -> ${args.supplier}` : 'SISA ORDER (ESTAFET)';

    const sortedSisa = sortRfqItems(sisaItems);
    const outPath = await writeCleanRfqWorkbook(rawOut, sortedSisa, {
      title: `DAFTAR ${label}`,
      dateStr: args.date,
      overwrite: args.overwrite,
    });
    console.log(`\n=== HASIL RFQ SISA ===`);
    console.log(`  Item Sisa     : ${sortedSisa.length} item (${sortedSisa.reduce((s, x) => s + x.qtyOrder, 0)} pcs)`);
    console.log(`  Output File   : ${outPath}`);
    if (args.wa) {
      const txtPath = await writeTextAtomically(
        formatWaText(sortedSisa, { includeQty: args.waQty, batchSize: args.waBatch }),
        rawOut.replace(/\.xlsx$/i, '.txt'),
        { overwrite: args.overwrite }
      );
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
    const outPath = await writeCleanRfqWorkbook(rawOut, items, {
      title: `PERMINTAAN STOK / ORDER — ${supLabel}`,
      dateStr: args.date,
      overwrite: args.overwrite,
    });
    const totalQty = items.reduce((s, x) => s + x.qtyOrder, 0);
    console.log(`  [${supLabel}] ${items.length} item (${totalQty} pcs) -> ${outPath}`);
    if (args.wa) {
      const txtPath = await writeTextAtomically(
        formatWaText(items, { includeQty: args.waQty, batchSize: args.waBatch }),
        rawOut.replace(/\.xlsx$/i, '.txt'),
        { overwrite: args.overwrite }
      );
      console.log(`    Teks WA -> ${txtPath}`);
    }
  }

  // Otomatis buat 1 dokumen pengajuan internal (02C_INTERNAL_Pengajuan_PO_<tgl>.xlsx)
  const rawInternalOut = path.join(dayPaths.outputDirs.rfq, `02C_INTERNAL_Pengajuan_PO_${args.date}.xlsx`);
  const internalPath = await writeInternalApprovalWorkbook(rawInternalOut, picked, {
    dateStr: args.date,
    poFileName: poFile.name,
    overwrite: args.overwrite,
  });
  const grandTotalRp = picked.reduce((s, x) => s + (x.estTotal || 0), 0);
  console.log('\n=== DOKUMEN PENGAJUAN INTERNAL (KHUSUS ACC — JANGAN KIRIM KE SUPPLIER) ===');
  console.log(`  Total Diajukan : ${picked.length} item (${picked.reduce((s, x) => s + x.qtyOrder, 0)} pcs) | Est. Rp ${grandTotalRp.toLocaleString('id-ID')}`);
  console.log(`  File Internal  : ${internalPath}`);
}

export async function writeInternalApprovalWorkbook(targetPath, items, { dateStr, poFileName = '', overwrite = false } = {}) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Ketoko Purchasing Intelligence';
  wb.created = new Date();
  wb.calcProperties.fullCalcOnLoad = true;

  const ws = wb.addWorksheet('Pengajuan_PO_Internal', { views: [{ state: 'frozen', xSplit: 2, ySplit: 5 }] });

  const totalQty = items.reduce((s, x) => s + (x.qtyOrder || 0), 0);
  const grandTotal = items.reduce((s, x) => s + (x.estTotal || 0), 0);

  // Hitung komposisi dana per Fase HP
  const faseTotals = { active: 0, mature: 0, legacy: 0, other: 0 };
  for (const it of items) {
    const f = str(it.faseHp).toUpperCase();
    const rp = it.estTotal || 0;
    if (f.includes('NEW') || f.includes('PRIME')) faseTotals.active += rp;
    else if (f.includes('MATURE')) faseTotals.mature += rp;
    else if (f.includes('LEGACY')) faseTotals.legacy += rp;
    else faseTotals.other += rp;
  }
  const pct = (v) => (grandTotal > 0 ? `${Math.round((v / grandTotal) * 100)}%` : '0%');
  const rpFmt = (v) => `Rp ${Math.round(v).toLocaleString('id-ID')}`;

  ws.getCell('A1').value = `PENGAJUAN INTERNAL ORDER / PO (${dateStr}) — KHUSUS INTERNAL / ACC DANA (JANGAN KIRIM KE SUPPLIER!)`;
  ws.getCell('A1').font = FONT_TITLE;
  ws.mergeCells('A1:M1');

  const newItemsCount = items.filter((x) => x.tipe === 'TES-STOK-BARU').length;
  const newItemsQty = items.filter((x) => x.tipe === 'TES-STOK-BARU').reduce((s, x) => s + (x.qtyOrder || 0), 0);
  const newItemsTag = newItemsCount > 0 ? `  |  Tes Stok Barang Baru: ${newItemsCount} item (${newItemsQty} pcs)` : '';

  ws.getCell('A2').value = `Ringkasan: ${items.length} item | Total Qty: ${totalQty} pcs | Estimasi Dana: ${rpFmt(grandTotal)}${newItemsTag}${poFileName ? ` | Sumber: ${poFileName}` : ''}`;
  ws.getCell('A2').font = FONT_BOLD;
  ws.mergeCells('A2:M2');

  ws.getCell('A3').value =
    `Komposisi Fase HP:  NEW/PRIME: ${rpFmt(faseTotals.active)} (${pct(faseTotals.active)})  |  ` +
    `MATURE: ${rpFmt(faseTotals.mature)} (${pct(faseTotals.mature)})  |  ` +
    `LEGACY: ${rpFmt(faseTotals.legacy)} (${pct(faseTotals.legacy)})` +
    (faseTotals.other > 0 ? `  |  Lainnya: ${rpFmt(faseTotals.other)} (${pct(faseTotals.other)})` : '');
  ws.getCell('A3').font = FONT_SUBTITLE;
  ws.mergeCells('A3:M3');

  for (const rNum of [1, 2, 3]) {
    ws.getRow(rNum).height = 20;
    for (let c = 1; c <= 13; c++) {
      ws.getRow(rNum).getCell(c).fill = FILL_PARAM;
      ws.getRow(rNum).getCell(c).border = BORDER_THIN;
    }
  }

  const headers = [
    'No',
    'Nama Barang',
    'Jenis',
    'Fase HP',
    'Prioritas',
    'Jual (90H)',
    'Stok Per Cab',
    'Lost Sales',
    'Qty Order',
    'Est. Harga',
    'Est. Total (Rp)',
    'Supplier',
    'Status Langka / Catatan',
  ];
  const hRow = ws.getRow(5);
  hRow.height = 24;
  headers.forEach((h, i) => {
    const c = i + 1;
    const cell = hRow.getCell(c);
    cell.value = h;
    cell.fill = c <= 5 ? FILL_NAVY : c <= 8 ? FILL_SLATE : c <= 11 ? FILL_EMERALD : FILL_AMBER_DARK;
    cell.font = FONT_HDR;
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = BORDER_THIN;
  });

  const sorted = [...items].sort((a, b) => (b.estTotal || 0) - (a.estTotal || 0));
  const dataStart = 6;
  sorted.forEach((it, idx) => {
    const r = dataStart + idx;
    const row = ws.getRow(r);
    row.height = 20;
    const zebra = idx % 2 === 1 ? FILL_ZEBRA : FILL_WHITE;
    const catatan = [it.kelasGerak ? `[${it.kelasGerak}]` : '', it.statusLangka, it.note].filter(Boolean).join(' | ');

    row.getCell(1).value = idx + 1;
    row.getCell(2).value = it.namaBarang;
    row.getCell(3).value = it.jenis || '-';
    row.getCell(4).value = it.faseHp || '-';
    row.getCell(5).value = it.prioritas || '-';
    row.getCell(6).value = it.jual90 || 0;
    row.getCell(7).value = it.stokPerCab || '-';
    row.getCell(8).value = it.lostSales || 0;
    row.getCell(9).value = it.qtyOrder;
    row.getCell(10).value = it.estHarga || 0;
    row.getCell(11).value = { formula: `I${r}*J${r}`, result: it.estTotal || 0 };
    row.getCell(12).value = it.sup1 || '-';
    row.getCell(13).value = catatan || '-';

    for (let c = 1; c <= 13; c++) {
      const cell = row.getCell(c);
      cell.font = c === 7 ? FONT_MUTED : FONT_BASE;
      cell.fill = zebra;
      cell.border = BORDER_THIN;
      if ([1, 4, 7, 8, 12].includes(c)) cell.alignment = { horizontal: 'center', vertical: 'middle' };
      else if ([6, 9, 10, 11].includes(c)) cell.alignment = { horizontal: 'right', vertical: 'middle' };
      else cell.alignment = { horizontal: 'left', vertical: 'middle' };
    }
    for (const c of [6, 8, 9]) row.getCell(c).numFmt = NUM_FMT_QTY_DASH;
    for (const c of [10, 11]) row.getCell(c).numFmt = NUM_FMT_RP_DASH;
    row.getCell(9).font = FONT_BOLD;
    row.getCell(11).font = FONT_BOLD;

    // Highlight Fase HP
    const f = str(it.faseHp).toUpperCase();
    if (f.includes('NEW') || f.includes('PRIME')) {
      row.getCell(4).fill = FILL_P6;
      row.getCell(4).font = FONT_SUCCESS;
    } else if (f.includes('MATURE')) {
      row.getCell(4).fill = FILL_P3;
      row.getCell(4).font = FONT_BOLD;
    } else if (f.includes('LEGACY')) {
      row.getCell(4).fill = FILL_P1;
      row.getCell(4).font = FONT_DANGER;
    }
    if ((it.lostSales || 0) > 0) {
      row.getCell(8).fill = FILL_P1;
      row.getCell(8).font = FONT_DANGER;
    }
    if (it.statusLangka) {
      row.getCell(13).fill = FILL_P2;
      row.getCell(13).font = FONT_WARN;
    }
  });

  const lastDataRow = dataStart + sorted.length - 1;
  const totRow = ws.getRow(lastDataRow + 1);
  totRow.height = 23;
  totRow.getCell(2).value = `TOTAL PENGAJUAN (${sorted.length} ITEM)`;
  totRow.getCell(9).value = { formula: `SUM(I${dataStart}:I${lastDataRow})`, result: totalQty };
  totRow.getCell(11).value = { formula: `SUM(K${dataStart}:K${lastDataRow})`, result: grandTotal };
  for (let c = 1; c <= 13; c++) {
    const cell = totRow.getCell(c);
    cell.fill = FILL_TOTAL;
    cell.font = FONT_BOLD;
    cell.border = BORDER_THIN;
    if (c === 9) {
      cell.alignment = { horizontal: 'right', vertical: 'middle' };
      cell.numFmt = NUM_FMT_QTY_DASH;
    } else if (c === 11) {
      cell.alignment = { horizontal: 'right', vertical: 'middle' };
      cell.numFmt = NUM_FMT_RP_DASH;
    }
  }

  [5, 38, 16, 15, 20, 10, 21, 10, 10, 13, 15, 13, 22].forEach((w, i) => {
    ws.getColumn(i + 1).width = w;
  });
  ws.autoFilter = { from: { row: 5, column: 1 }, to: { row: lastDataRow, column: 13 } };
  applyPrintSetup(ws, { orientation: 'landscape', fitToWidth: 1, fitToHeight: 0, printTitlesRow: '1:5' });

  return writeWorkbookAtomically(wb, targetPath, { overwrite });
}

const isCli = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isCli) {
  main().catch((err) => {
    console.error('ERROR:', err.message);
    process.exit(1);
  });
}
