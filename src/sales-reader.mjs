/**
 * Shared fast streaming reader for Ketoko Penjualan Per Item Per Gudang,
 * Retur Penjualan Per Item, Datasheet Master lookup, and Period Guard.
 */

import ExcelJS from 'exceljs';
import fs from 'node:fs';
import path from 'node:path';
import { getLocalDateStr } from './ops-paths.mjs';
import { selectNewestCandidate } from './input-guard.mjs';

export const STORE_BRANCHES = ['TSBJ', 'TSBS', 'TSSR', 'UTM'];

function str(v) {
  return v === null || v === undefined ? '' : String(v).trim();
}

export function parseNum(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  let cleaned = str(v).replace(/^Rp\s*/i, '').replace(/\s+/g, '');
  if (!cleaned) return 0;
  // Deteksi format Indonesia (1.500,00 atau 1.500.000) vs US (1,500.00 / 1,500)
  if (/^\-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(cleaned)) {
    cleaned = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (/^\-?\d+,\d{1,2}$/.test(cleaned) && !cleaned.includes('.')) {
    cleaned = cleaned.replace(',', '.');
  } else {
    cleaned = cleaned.replace(/,/g, '');
  }
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}
const num = parseNum;

export function cleanGrupName(rawRak) {
  const s = str(rawRak);
  if (!s) return '';
  return s.includes('|') ? s.slice(0, s.indexOf('|')).trim() : s;
}

export async function peekReportMeta(filePath) {
  let title = '';
  let periodeText = '';
  try {
    const reader = new ExcelJS.stream.xlsx.WorkbookReader(filePath, {
      sharedStrings: 'cache',
      hyperlinks: 'ignore',
      styles: 'ignore',
    });
    for await (const ws of reader) {
      for await (const row of ws) {
        if (row.number > 3) break;
        for (let c = 1; c <= Math.min(14, row.cellCount); c++) {
          const val = str(row.getCell(c).value);
          if (!title && /laporan\s+(retur\s+)?jual\s+per\s+item/i.test(val)) {
            title = val;
          }
          if (!periodeText && /\d{4}-\d{2}-\d{2}.*-.*\d{4}-\d{2}-\d{2}/.test(val)) {
            periodeText = val;
          }
        }
      }
      break;
    }
  } catch {
    return { title: '', periodeText: '' };
  }
  return { title, periodeText };
}

export function evaluatePeriodGuard(periodeText, expectedDays = 90, refDateStr = null) {
  if (!periodeText) return { ok: true, effectiveDays: null, label: '(periode tidak terbaca)', warning: '' };
  const m = periodeText.match(/(\d{4}-\d{2}-\d{2}).*?-\s*(\d{4}-\d{2}-\d{2})/);
  if (!m) return { ok: true, effectiveDays: null, label: periodeText, warning: '' };
  const start = new Date(`${m[1]}T00:00:00`);
  const endRaw = new Date(`${m[2]}T00:00:00`);
  const refDate = new Date(`${refDateStr || getLocalDateStr()}T00:00:00`);
  const effectiveEnd = endRaw > refDate ? refDate : endRaw;
  const effectiveDays = Math.round((effectiveEnd - start) / 86400000) + 1;
  const ok = Math.abs(effectiveDays - expectedDays) <= 7;
  return {
    ok,
    effectiveDays,
    startStr: m[1],
    endStr: m[2],
    label: `${m[1]} s/d ${m[2]} (~${effectiveDays} hari efektif)`,
    warning: ok
      ? ''
      : `PERINGATAN: Rentang filter ~${effectiveDays} hari (seharusnya ~${expectedDays} hari)! Cek filter tanggal saat export Ketoko.`,
  };
}

export async function detectSalesAndReturFiles(dir, refDateStr = null) {
  if (!dir || !fs.existsSync(dir)) {
    return { salesFile: null, sales180File: null, returFile: null, duplicateWarnings: [] };
  }
  const entries = fs
    .readdirSync(dir)
    .filter(
      (f) =>
        f.toLowerCase().endsWith('.xlsx') &&
        !f.startsWith('.~lock.') &&
        !f.startsWith('~$') &&
        !/^(datasheet|po\s+khusus|stok\s+ready|outstanding\s+po|pesanan\s+pembelian|barang[\s_-]*langka)/i.test(f) &&
        !/(lost[\s_-]*sales|rfq|balasan|reply)/i.test(f)
    )
    .map((f) => {
      const full = path.join(dir, f);
      const stat = fs.statSync(full);
      return { name: f, path: full, mtimeMs: stat.mtimeMs, mtime: stat.mtime };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs);

  const salesCandidates = [];
  const sales180Candidates = [];
  const returCandidates = [];
  for (const cand of entries) {
    const meta = await peekReportMeta(cand.path);
    if (!meta.title) continue;
    if (/laporan\s+jual\s+per\s+item/i.test(meta.title)) {
      const guard = evaluatePeriodGuard(meta.periodeText, 90, refDateStr);
      const is180 =
        (guard.effectiveDays !== null && guard.effectiveDays >= 140) ||
        /\b180\s*(h|hari|d|days)?\b/i.test(cand.name);
      if (is180) {
        sales180Candidates.push({ ...cand, periodeText: meta.periodeText });
      } else {
        salesCandidates.push({ ...cand, periodeText: meta.periodeText });
      }
    } else if (/laporan\s+retur\s+jual\s+per\s+item/i.test(meta.title)) {
      returCandidates.push({ ...cand, periodeText: meta.periodeText });
    }
  }
  const duplicateWarnings = [];
  const salesRes = selectNewestCandidate(salesCandidates, 'Laporan Jual Per Item');
  if (salesRes.warning) duplicateWarnings.push(salesRes.warning);
  const sales180Res = selectNewestCandidate(sales180Candidates, 'Laporan Jual Per Item (180H)');
  if (sales180Res.warning) duplicateWarnings.push(sales180Res.warning);
  const returRes = selectNewestCandidate(returCandidates, 'Laporan Retur Jual');
  if (returRes.warning) duplicateWarnings.push(returRes.warning);

  return {
    salesFile: salesRes.chosen,
    sales180File: sales180Res.chosen,
    returFile: returRes.chosen,
    duplicateWarnings,
  };
}

export async function loadDatasheetMeta(masterPath) {
  const byKode = new Map(); // kode -> { nama, jenis, grup, hargaPokok }
  if (!masterPath || !fs.existsSync(masterPath)) return byKode;

  const reader = new ExcelJS.stream.xlsx.WorkbookReader(masterPath, {
    sharedStrings: 'cache',
    hyperlinks: 'ignore',
    styles: 'ignore',
  });

  let kodeCol = 1;
  let namaCol = 4;
  let jenisCol = 5;
  let rakCol = 7;
  let hppCol = 10;

  for await (const ws of reader) {
    for await (const row of ws) {
      if (row.number === 1) {
        for (let c = 1; c <= row.cellCount; c++) {
          const h = str(row.getCell(c).value).toLowerCase().replace(/[^a-z0-9]/g, '');
          if (h === 'kodeitem') kodeCol = c;
          else if (h === 'namaitem') namaCol = c;
          else if (h === 'jenis') jenisCol = c;
          else if (h === 'rak' || h === 'namagrup') rakCol = c;
          else if (h === 'hargapokok' || h === 'hargabeli' || h === 'hpp') hppCol = c;
        }
        continue;
      }
      const kode = str(row.getCell(kodeCol).value);
      if (!kode) continue;
      byKode.set(kode, {
        nama: str(row.getCell(namaCol).value),
        jenis: str(row.getCell(jenisCol).value),
        grup: cleanGrupName(row.getCell(rakCol).value),
        hargaPokok: num(row.getCell(hppCol).value),
      });
    }
    break;
  }
  return byKode;
}

export async function readSalesDetailed(filePath, masterByKode = new Map()) {
  const rows = []; // { branch, kode, nama, jenis, grup, qty, omzet }
  const byBranchGrup = new Map(); // `${branch}::${grup}` -> qty
  const byBranchKode = new Map(); // `${branch}::${kode}` -> qty
  const byGrup = new Map(); // grup -> qty
  const byKode = new Map(); // kode -> qty
  let hasGudangHeaders = false;
  let rowCount = 0;
  let unmappedCount = 0;
  if (!filePath || !fs.existsSync(filePath)) {
    return { rows, byBranchGrup, byBranchKode, byGrup, byKode, hasGudangHeaders, rowCount, unmappedCount };
  }

  const reader = new ExcelJS.stream.xlsx.WorkbookReader(filePath, {
    sharedStrings: 'cache',
    hyperlinks: 'ignore',
    styles: 'ignore',
  });

  let currentGudang = null;
  let namaCol = 4;
  let jenisCol = 7;
  let qtyCol = 8;
  let omzetCol = 13;

  for await (const ws of reader) {
    for await (const row of ws) {
      const colA = str(row.getCell(1).value);
      const colB = str(row.getCell(2).value);
      if (colA === 'Gudang :') {
        hasGudangHeaders = true;
        currentGudang = colB.toUpperCase();
        continue;
      }
      if (colA === 'Kode Item') {
        for (let c = 1; c <= row.cellCount; c++) {
          const h = str(row.getCell(c).value).toLowerCase();
          if (h.includes('nama item')) namaCol = c;
          else if (h === 'jenis') jenisCol = c;
          else if (h === 'jumlah' || h === 'qty') qtyCol = c;
          else if (h.includes('total harga') || h === 'total') omzetCol = c;
        }
        continue;
      }
      if (!colA || /^(Sub Total|Grand Total|Total)/i.test(colA)) continue;
      if (hasGudangHeaders && !STORE_BRANCHES.includes(currentGudang)) continue;

      const qty = num(row.getCell(qtyCol).value);
      if (qty <= 0) continue;

      const namaRaw = str(row.getCell(namaCol).value);
      const jenisRaw = str(row.getCell(jenisCol).value);
      const omzet = num(row.getCell(omzetCol).value);
      const meta = masterByKode.get(colA);
      const nama = namaRaw || meta?.nama || colA;
      const jenis = (meta?.jenis && meta.jenis.toUpperCase() !== 'STOP ORDER' ? meta.jenis : jenisRaw) || 'LAINNYA';
      const grup = meta?.grup || nama;
      const branch = currentGudang || 'ALL';

      rowCount++;
      rows.push({ branch, kode: colA, nama, jenis, grup, qty, omzet });
      byKode.set(colA, (byKode.get(colA) || 0) + qty);
      if (currentGudang) {
        const bk = `${currentGudang}::${colA}`;
        byBranchKode.set(bk, (byBranchKode.get(bk) || 0) + qty);
      }
      if (meta?.grup) {
        byGrup.set(meta.grup, (byGrup.get(meta.grup) || 0) + qty);
        if (currentGudang) {
          const key = `${currentGudang}::${meta.grup}`;
          byBranchGrup.set(key, (byBranchGrup.get(key) || 0) + qty);
        }
      } else {
        unmappedCount++;
      }
    }
    break;
  }

  return { rows, byBranchGrup, byBranchKode, byGrup, byKode, hasGudangHeaders, rowCount, unmappedCount };
}

export async function readReturDetailed(filePath, masterByKode = new Map()) {
  const byKode = new Map(); // kode -> { qty, omzet }
  const byGrup = new Map(); // grup -> { qty, omzet }
  let rowCount = 0;
  let unmappedCount = 0;
  if (!filePath || !fs.existsSync(filePath)) return { byKode, byGrup, rowCount, unmappedCount };

  const reader = new ExcelJS.stream.xlsx.WorkbookReader(filePath, {
    sharedStrings: 'cache',
    hyperlinks: 'ignore',
    styles: 'ignore',
  });

  let qtyCol = 8;
  let omzetCol = 12;

  for await (const ws of reader) {
    for await (const row of ws) {
      const colA = str(row.getCell(1).value);
      if (colA === 'Kode Item') {
        for (let c = 1; c <= row.cellCount; c++) {
          const h = str(row.getCell(c).value).toLowerCase();
          if (h === 'jumlah' || h === 'qty') qtyCol = c;
          else if (h.includes('total harga') || h === 'total') omzetCol = c;
        }
        continue;
      }
      if (!colA || /^(Sub Total|Grand Total|Total)/i.test(colA)) continue;

      const qty = num(row.getCell(qtyCol).value);
      if (qty <= 0) continue;
      const omzet = num(row.getCell(omzetCol).value);

      rowCount++;
      const curK = byKode.get(colA) || { qty: 0, omzet: 0 };
      curK.qty += qty;
      curK.omzet += omzet;
      byKode.set(colA, curK);

      const meta = masterByKode.get(colA);
      const grup = meta?.grup || meta?.nama;
      if (grup) {
        const curG = byGrup.get(grup) || { qty: 0, omzet: 0 };
        curG.qty += qty;
        curG.omzet += omzet;
        byGrup.set(grup, curG);
      } else {
        unmappedCount++;
      }
    }
    break;
  }

  return { byKode, byGrup, rowCount, unmappedCount };
}

/**
 * Shared Per-Category FSN Classifier (Single Source of Truth untuk ketoko po & ketoko top-sales).
 *
 * Di dalam setiap kategori (Jenis) secara terpisah:
 *   - netQty <= 0                         -> 'NON-MOVING'
 *   - Top 20% terlaris (min. >= 6 pcs/90H) -> 'FAST'
 *   - 30% berikutnya (min. >= 3 pcs/90H)   -> 'MEDIUM'
 *   - Sisanya (> 0)                        -> 'SLOW'
 */
export function classifyFsnPerCategory(
  items,
  { fastPercentile = 0.2, medPercentile = 0.5, minFastQty = 6, minMedQty = 3 } = {}
) {
  const byCat = new Map();
  for (const it of items) {
    const qty = Number(it.netQty) || 0;
    if (qty <= 0) continue;
    const cat = str(it.category).toUpperCase() || 'UMUM';
    if (!byCat.has(cat)) byCat.set(cat, []);
    byCat.get(cat).push(qty);
  }

  const cutoffsByCategory = new Map();
  for (const [cat, qtys] of byCat.entries()) {
    qtys.sort((a, b) => b - a);
    const n = qtys.length;
    const fastIdx = Math.max(0, Math.floor(n * fastPercentile) - 1);
    const medIdx = Math.max(fastIdx, Math.floor(n * medPercentile) - 1);
    const fastCut = Math.max(minFastQty, qtys[fastIdx] || minFastQty);
    const medCut = Math.max(minMedQty, Math.min(fastCut - 1, qtys[medIdx] || minMedQty));
    cutoffsByCategory.set(cat, { fastCut, medCut, activeCount: n });
  }

  function classify(category, netQty) {
    const qty = Number(netQty) || 0;
    if (qty <= 0) return 'NON-MOVING';
    const cat = str(category).toUpperCase() || 'UMUM';
    const cut = cutoffsByCategory.get(cat) || { fastCut: minFastQty, medCut: minMedQty };
    if (qty >= cut.fastCut) return 'FAST';
    if (qty >= cut.medCut) return 'MEDIUM';
    return 'SLOW';
  }

  return { classify, cutoffsByCategory };
}
