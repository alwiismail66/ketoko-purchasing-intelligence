/**
 * Shared fast streaming reader for Ketoko Penjualan Per Item Per Gudang,
 * Retur Penjualan Per Item, Datasheet Master lookup, and Period Guard.
 */

import ExcelJS from 'exceljs';
import fs from 'node:fs';
import path from 'node:path';
import { getLocalDateStr } from './ops-paths.mjs';

export const STORE_BRANCHES = ['TSBJ', 'TSBS', 'TSSR', 'UTM'];

function str(v) {
  return v === null || v === undefined ? '' : String(v).trim();
}

function num(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const cleaned = str(v).replace(/,/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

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

export function evaluatePeriodGuard(periodeText, expectedDays = 90) {
  if (!periodeText) return { ok: true, effectiveDays: null, label: '(periode tidak terbaca)', warning: '' };
  const m = periodeText.match(/(\d{4}-\d{2}-\d{2}).*?-\s*(\d{4}-\d{2}-\d{2})/);
  if (!m) return { ok: true, effectiveDays: null, label: periodeText, warning: '' };
  const start = new Date(`${m[1]}T00:00:00`);
  const endRaw = new Date(`${m[2]}T00:00:00`);
  const today = new Date(`${getLocalDateStr()}T00:00:00`);
  const effectiveEnd = endRaw > today ? today : endRaw;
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

export async function detectSalesAndReturFiles(dir) {
  if (!dir || !fs.existsSync(dir)) return { salesFile: null, returFile: null };
  const entries = fs
    .readdirSync(dir)
    .filter(
      (f) =>
        f.toLowerCase().endsWith('.xlsx') &&
        !f.startsWith('.~lock.') &&
        !f.startsWith('~$') &&
        !/^(datasheet|po\s+khusus|stok\s+ready|outstanding\s+po|pesanan\s+pembelian)/i.test(f) &&
        !/(lost[\s_-]*sales|rfq|balasan|reply)/i.test(f)
    )
    .map((f) => {
      const full = path.join(dir, f);
      const stat = fs.statSync(full);
      return { name: f, path: full, mtimeMs: stat.mtimeMs, mtime: stat.mtime };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs);

  let salesFile = null;
  let returFile = null;
  for (const cand of entries) {
    if (salesFile && returFile) break;
    const meta = await peekReportMeta(cand.path);
    if (!meta.title) continue;
    if (!salesFile && /laporan\s+jual\s+per\s+item/i.test(meta.title)) {
      salesFile = { ...cand, periodeText: meta.periodeText };
    } else if (!returFile && /laporan\s+retur\s+jual\s+per\s+item/i.test(meta.title)) {
      returFile = { ...cand, periodeText: meta.periodeText };
    }
  }
  return { salesFile, returFile };
}

export async function loadDatasheetMeta(masterPath) {
  const byKode = new Map(); // kode -> { nama, jenis, grup }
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

  for await (const ws of reader) {
    for await (const row of ws) {
      if (row.number === 1) {
        for (let c = 1; c <= row.cellCount; c++) {
          const h = str(row.getCell(c).value).toLowerCase();
          if (h === 'kodeitem' || h === 'kode item') kodeCol = c;
          else if (h === 'namaitem' || h === 'nama item') namaCol = c;
          else if (h === 'jenis') jenisCol = c;
          else if (h === 'rak' || h === 'nama grup') rakCol = c;
        }
        continue;
      }
      const kode = str(row.getCell(kodeCol).value);
      if (!kode) continue;
      byKode.set(kode, {
        nama: str(row.getCell(namaCol).value),
        jenis: str(row.getCell(jenisCol).value),
        grup: cleanGrupName(row.getCell(rakCol).value),
      });
    }
    break;
  }
  return byKode;
}

export async function readSalesDetailed(filePath, masterByKode = new Map()) {
  const rows = []; // { branch, kode, nama, jenis, grup, qty, omzet }
  const byBranchGrup = new Map(); // `${branch}::${grup}` -> qty
  if (!filePath || !fs.existsSync(filePath)) return { rows, byBranchGrup };

  const reader = new ExcelJS.stream.xlsx.WorkbookReader(filePath, {
    sharedStrings: 'cache',
    hyperlinks: 'ignore',
    styles: 'ignore',
  });

  let currentGudang = null;
  let hasGudangHeaders = false;

  for await (const ws of reader) {
    for await (const row of ws) {
      const colA = str(row.getCell(1).value);
      const colB = str(row.getCell(2).value);
      if (colA === 'Gudang :') {
        hasGudangHeaders = true;
        currentGudang = colB.toUpperCase();
        continue;
      }
      if (!colA || colA === 'Kode Item' || /^(Sub Total|Grand Total|Total)/i.test(colA)) continue;
      if (hasGudangHeaders && !STORE_BRANCHES.includes(currentGudang)) continue;

      const qty = num(row.getCell(8).value); // Col H = Jumlah
      if (qty <= 0) continue;

      const namaRaw = str(row.getCell(4).value); // Col D = Nama Item
      const jenisRaw = str(row.getCell(7).value); // Col G = Jenis
      const omzet = num(row.getCell(13).value); // Col M = Total Harga
      const meta = masterByKode.get(colA);
      const nama = namaRaw || meta?.nama || colA;
      const jenis = (meta?.jenis && meta.jenis.toUpperCase() !== 'STOP ORDER' ? meta.jenis : jenisRaw) || 'LAINNYA';
      const grup = meta?.grup || nama;
      const branch = currentGudang || 'ALL';

      rows.push({ branch, kode: colA, nama, jenis, grup, qty, omzet });
      if (meta?.grup && currentGudang) {
        const key = `${currentGudang}::${meta.grup}`;
        byBranchGrup.set(key, (byBranchGrup.get(key) || 0) + qty);
      }
    }
    break;
  }

  return { rows, byBranchGrup };
}

export async function readReturDetailed(filePath, masterByKode = new Map()) {
  const byKode = new Map(); // kode -> { qty, omzet }
  const byGrup = new Map(); // grup -> { qty, omzet }
  let rowCount = 0;
  if (!filePath || !fs.existsSync(filePath)) return { byKode, byGrup, rowCount };

  const reader = new ExcelJS.stream.xlsx.WorkbookReader(filePath, {
    sharedStrings: 'cache',
    hyperlinks: 'ignore',
    styles: 'ignore',
  });

  for await (const ws of reader) {
    for await (const row of ws) {
      const colA = str(row.getCell(1).value);
      if (!colA || colA === 'Kode Item' || /^(Sub Total|Grand Total|Total)/i.test(colA)) continue;

      const qty = num(row.getCell(8).value); // Col H = Jumlah
      if (qty <= 0) continue;
      const omzet = num(row.getCell(12).value); // Col L = Total Harga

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
      }
    }
    break;
  }

  return { byKode, byGrup, rowCount };
}
