#!/usr/bin/env node
/**
 * 1-Click Local PO Generator (Cross-platform: Linux, Windows, macOS)
 *
 * Membaca file ekspor MRT Ketoko dari folder harian bersama (Opsi B):
 *   ~/Downloads/Ketoko_Ops/<YYYY-MM-DD>/input/
 *   (atau folder custom via --dir)
 *
 * File sumber yang terdeteksi otomatis (tanpa perlu rename):
 *   - WAJIB    : PO Khusus Grup*.xlsx           (auto-deteksi cabang TSBJ, TSBS, TSSR, UTM)
 *   - DISARANKAN: Stok Ready Gudang TSGD*.xlsx  (pengurang stok gudang pusat)
 *   - DISARANKAN: Outstanding PO*.xlsx          (pengurang PO berjalan)
 *   - OPSIONAL : PO Khusus NonGrup*.xlsx        (auto-deteksi cabang TSBJ..UTM; dilewati jika tidak ada)
 *   - OPSIONAL : Datasheet_Master.xlsx          (auto-lookup Kode Item -> Nama Grup untuk Outstanding PO)
 *
 * Output default:
 *   ~/Downloads/Ketoko_Ops/<YYYY-MM-DD>/output/02_PO_<YYYY-MM-DD>.xlsx
 *
 * Usage:
 *   npm run po
 *   npm run po -- --date 2026-12-10
 *   npm run po -- --dir ~/Downloads/PO-09-12-2026 --budget 5000000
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
import { loadDeviceMaster } from './device-master.mjs';
import {
  checkBranchCompleteness,
  checkFileFreshness,
  checkPeriodGuardStrict,
  checkSalesVsMutasiSanity,
  checkZeroStockFilter,
  enforceGuards,
  selectNewestCandidate,
} from './input-guard.mjs';

const BRANCHES = ['TSBJ', 'TSBS', 'TSSR', 'UTM'];

function parseArgs(argv) {
  const args = {
    date: getLocalDateStr(),
    dir: null,
    out: null,
    master: null,
    lostSales: null,
    lostSalesDays: 14,
    overwrite: false,
    force: false,
    periode: 90,
    sm: 9,
    batasLaris: 10,
    budget: 3000000,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--date' && argv[i + 1]) args.date = argv[++i].trim();
    else if (a === '--dir' && argv[i + 1]) args.dir = path.resolve(expandHome(argv[++i]));
    else if (a === '--out' && argv[i + 1]) args.out = path.resolve(expandHome(argv[++i]));
    else if (a === '--master' && argv[i + 1]) args.master = argv[++i];
    else if (a === '--lost-sales' && argv[i + 1]) args.lostSales = path.resolve(expandHome(argv[++i]));
    else if (a === '--lost-sales-days' && argv[i + 1]) args.lostSalesDays = Math.max(1, Number(argv[++i]) || 14);
    else if (a === '--overwrite') args.overwrite = true;
    else if (a === '--force') args.force = true;
    else if (a === '--periode' && argv[i + 1]) args.periode = Number(argv[++i]) || 90;
    else if (a === '--sm' && argv[i + 1]) args.sm = Number(argv[++i]) || 9;
    else if (a === '--batas-laris' && argv[i + 1]) args.batasLaris = Number(argv[++i]) || 10;
    else if (a === '--budget' && argv[i + 1]) args.budget = Number(argv[++i]) || 3000000;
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

async function detectSourceFiles(dir) {
  if (!fs.existsSync(dir)) {
    throw new Error(
      `Folder input tidak ditemukan: ${dir}\n` +
        `Taruh file export Ketoko hari ini di folder tersebut lalu jalankan ulang perintah.`
    );
  }

  const entries = fs
    .readdirSync(dir)
    .filter((f) => f.toLowerCase().endsWith('.xlsx') && !f.startsWith('.~lock.') && !f.startsWith('~$'))
    .map((f) => {
      const full = path.join(dir, f);
      const stat = fs.statSync(full);
      return { name: f, path: full, mtimeMs: stat.mtimeMs, mtime: stat.mtime };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs);

  const duplicateWarnings = [];
  const tsgdRes = selectNewestCandidate(
    entries.filter((e) => /stok\s+ready\s+gudang\s+tsgd/i.test(e.name)),
    'Stok Ready TSGD'
  );
  const tsgdFile = tsgdRes.chosen;
  if (tsgdRes.warning) duplicateWarnings.push(tsgdRes.warning);

  const poOutRes = selectNewestCandidate(
    entries.filter((e) => /outstanding\s+po/i.test(e.name) || /pesanan\s+pembelian/i.test(e.name)),
    'Outstanding PO'
  );
  const outstandingPoFile = poOutRes.chosen;
  if (poOutRes.warning) duplicateWarnings.push(poOutRes.warning);

  // Auto-detect Laporan Penjualan & Retur Penjualan by inspecting row 1 (tanpa perlu rename dari Invoice*.xlsx!)
  const salesCandidates = [];
  const returCandidates = [];
  const otherCandidates = entries.filter(
    (e) =>
      !/^(datasheet|po\s+khusus|stok\s+ready|outstanding\s+po|pesanan\s+pembelian)/i.test(e.name) &&
      !/(lost[\s_-]*sales|rfq|balasan|reply)/i.test(e.name)
  );
  for (const cand of otherCandidates) {
    const meta = await peekReportMeta(cand.path);
    if (!meta.title) continue;
    if (/laporan\s+jual\s+per\s+item/i.test(meta.title)) {
      salesCandidates.push({ ...cand, periodeText: meta.periodeText });
    } else if (/laporan\s+retur\s+jual\s+per\s+item/i.test(meta.title)) {
      returCandidates.push({ ...cand, periodeText: meta.periodeText });
    }
  }
  const salesRes = selectNewestCandidate(salesCandidates, 'Laporan Jual Per Item');
  const salesFile = salesRes.chosen;
  if (salesRes.warning) duplicateWarnings.push(salesRes.warning);

  const returRes = selectNewestCandidate(returCandidates, 'Laporan Retur Jual');
  const returFile = returRes.chosen;
  if (returRes.warning) duplicateWarnings.push(returRes.warning);

  const poGrupByBranch = {};
  const poGrupDupCount = {};
  const poGrupCandidates = entries.filter((e) => /po\s+khusus\s+grup/i.test(e.name));
  for (const cand of poGrupCandidates) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(cand.path);
    const ws = wb.worksheets[0];
    if (!ws || ws.rowCount < 2) continue;
    const branchCode = str(cellVal(ws.getRow(2).getCell(1))).toUpperCase();
    if (!BRANCHES.includes(branchCode)) continue;
    poGrupDupCount[branchCode] = (poGrupDupCount[branchCode] || 0) + 1;
    if (!poGrupByBranch[branchCode]) {
      poGrupByBranch[branchCode] = cand;
    }
  }
  for (const [br, cnt] of Object.entries(poGrupDupCount)) {
    if (cnt > 1) {
      duplicateWarnings.push(
        `Ditemukan ${cnt} file duplikat PO Khusus Grup cabang ${br} — otomatis pakai yang terbaru: ${poGrupByBranch[br].name}`
      );
    }
  }

  const poNonGrupByBranch = {};
  const poNonGrupCandidates = entries.filter((e) => /po\s+khusus\s+non[\s_-]*grup/i.test(e.name));
  for (const cand of poNonGrupCandidates) {
    if (Object.keys(poNonGrupByBranch).length === BRANCHES.length) break;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(cand.path);
    const ws = wb.worksheets[0];
    if (!ws || ws.rowCount < 2) continue;
    const branchCode = str(cellVal(ws.getRow(2).getCell(1))).toUpperCase();
    if (BRANCHES.includes(branchCode) && !poNonGrupByBranch[branchCode]) {
      poNonGrupByBranch[branchCode] = cand;
    }
  }

  if (Object.keys(poGrupByBranch).length === 0 && Object.keys(poNonGrupByBranch).length === 0) {
    throw new Error(`Tidak ditemukan file "PO Khusus Grup*.xlsx" (atau NonGrup) di ${dir}`);
  }

  return { tsgdFile, outstandingPoFile, salesFile, returFile, poGrupByBranch, poNonGrupByBranch, duplicateWarnings };
}

async function peekReportMeta(filePath) {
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

function evaluatePeriodGuard(periodeText, expectedDays = 90) {
  if (!periodeText) return { ok: true, effectiveDays: null, label: '(periode tidak terbaca)' };
  const m = periodeText.match(/(\d{4}-\d{2}-\d{2}).*?-\s*(\d{4}-\d{2}-\d{2})/);
  if (!m) return { ok: true, effectiveDays: null, label: periodeText };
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

function cleanGrupName(rawRak) {
  const s = str(rawRak);
  if (!s) return '';
  return s.includes('|') ? s.slice(0, s.indexOf('|')).trim() : s;
}

async function readSalesPerGudang(filePath, kodeToGrup) {
  const byBranchGrup = new Map(); // `${branch}::${grup}` -> qty
  const byBranchKode = new Map(); // `${branch}::${kode}` -> qty
  const byGrup = new Map();
  const byKode = new Map();
  let rowCount = 0;
  let unmappedCount = 0;
  if (!filePath || !fs.existsSync(filePath)) {
    return { byBranchGrup, byBranchKode, byGrup, byKode, rowCount, unmappedCount };
  }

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
      if (hasGudangHeaders && !BRANCHES.includes(currentGudang)) continue;

      const qty = num(row.getCell(8).value); // Kolom H = Jumlah
      if (qty <= 0) continue;

      rowCount++;
      byKode.set(colA, (byKode.get(colA) || 0) + qty);
      if (currentGudang) {
        const bk = `${currentGudang}::${colA}`;
        byBranchKode.set(bk, (byBranchKode.get(bk) || 0) + qty);
      }
      const grup = kodeToGrup.get(colA);
      if (grup) {
        byGrup.set(grup, (byGrup.get(grup) || 0) + qty);
        if (currentGudang) {
          const bg = `${currentGudang}::${grup}`;
          byBranchGrup.set(bg, (byBranchGrup.get(bg) || 0) + qty);
        }
      } else {
        unmappedCount++;
      }
    }
    break;
  }

  return { byBranchGrup, byBranchKode, byGrup, byKode, rowCount, unmappedCount };
}

async function readReturJual(filePath, kodeToGrup) {
  const byGrup = new Map();
  const byKode = new Map();
  let rowCount = 0;
  let unmappedCount = 0;
  if (!filePath || !fs.existsSync(filePath)) return { byGrup, byKode, rowCount, unmappedCount };

  const reader = new ExcelJS.stream.xlsx.WorkbookReader(filePath, {
    sharedStrings: 'cache',
    hyperlinks: 'ignore',
    styles: 'ignore',
  });

  for await (const ws of reader) {
    for await (const row of ws) {
      const colA = str(row.getCell(1).value);
      if (!colA || colA === 'Kode Item' || /^(Sub Total|Grand Total|Total)/i.test(colA)) continue;

      const qty = num(row.getCell(8).value); // Kolom H = Jumlah
      if (qty <= 0) continue;

      rowCount++;
      byKode.set(colA, (byKode.get(colA) || 0) + qty);
      const grup = kodeToGrup.get(colA);
      if (grup) {
        byGrup.set(grup, (byGrup.get(grup) || 0) + qty);
      } else {
        unmappedCount++;
      }
    }
    break;
  }

  return { byGrup, byKode, rowCount, unmappedCount };
}

async function loadDatasheetKodeToGrup(masterPath) {
  const map = new Map();
  if (!masterPath || !fs.existsSync(masterPath)) return map;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(masterPath);
  const ws = wb.worksheets[0];
  if (!ws || ws.rowCount < 2) return map;

  // Detect header columns dynamically
  const headerRow = ws.getRow(1);
  let kodeCol = 1;
  let rakCol = -1;
  for (let c = 1; c <= headerRow.cellCount; c++) {
    const h = str(cellVal(headerRow.getCell(c))).toLowerCase();
    if (h === 'kodeitem' || h === 'kode item') kodeCol = c;
    if (h === 'rak' || h === 'nama grup') rakCol = c;
  }
  if (rakCol === -1) return map;

  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const kode = str(cellVal(row.getCell(kodeCol)));
    const rak = cleanGrupName(cellVal(row.getCell(rakCol)));
    if (kode && rak) map.set(kode, rak);
  }
  return map;
}

async function readStokTsgd(filePath) {
  const byGrup = new Map();
  const byKode = new Map();
  const kodeToGrup = new Map();
  if (!filePath) return { byGrup, byKode, kodeToGrup };

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(filePath);
  const ws = wb.worksheets[0];
  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const kode = str(cellVal(row.getCell(1)));
    const grup = str(cellVal(row.getCell(5)));
    const ready = num(cellVal(row.getCell(7)));
    if (!kode) continue;
    if (grup) kodeToGrup.set(kode, grup);
    if (ready > 0) {
      byKode.set(kode, (byKode.get(kode) || 0) + ready);
      if (grup) byGrup.set(grup, (byGrup.get(grup) || 0) + ready);
    }
  }
  return { byGrup, byKode, kodeToGrup };
}

async function readOutstandingPo(filePath, kodeToGrup) {
  const byGrup = new Map();
  const byKode = new Map();
  const suppliers = new Set();
  let rowCount = 0;
  let unmappedCount = 0;
  if (!filePath) return { byGrup, byKode, suppliers, rowCount, unmappedCount };

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(filePath);
  const ws = wb.worksheets[0];
  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const kode = str(cellVal(row.getCell(1)));
    const qty = num(cellVal(row.getCell(4)));
    const supplier = str(cellVal(row.getCell(7)));
    if (!kode || qty <= 0) continue;
    rowCount++;
    if (supplier) suppliers.add(supplier);
    byKode.set(kode, (byKode.get(kode) || 0) + qty);
    const grup = kodeToGrup.get(kode);
    if (grup) {
      byGrup.set(grup, (byGrup.get(grup) || 0) + qty);
    } else {
      unmappedCount++;
    }
  }
  return { byGrup, byKode, suppliers, rowCount, unmappedCount };
}

async function readPoGrupBranches(poGrupByBranch) {
  const map = new Map();
  const branchStats = [];
  for (const branch of BRANCHES) {
    const fileInfo = poGrupByBranch[branch];
    if (!fileInfo) continue;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(fileInfo.path);
    const ws = wb.worksheets[0];
    let totalRows = 0;
    let zeroStockRows = 0;
    let totalKeluar = 0;
    for (let r = 2; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const cabang = str(cellVal(row.getCell(1))).toUpperCase();
      const grup = str(cellVal(row.getCell(2)));
      const jenis = str(cellVal(row.getCell(3)));
      const keluar = num(cellVal(row.getCell(4)));
      const sisaStok = num(cellVal(row.getCell(6)));
      const qtyOrder = num(cellVal(row.getCell(7)));
      const estPo = num(cellVal(row.getCell(8)));
      if (!grup || cabang !== branch) continue;

      totalRows++;
      totalKeluar += keluar;
      if (sisaStok <= 0) zeroStockRows++;

      if (!map.has(grup)) {
        map.set(grup, {
          key: grup,
          subLabel: jenis,
          branches: new Set(),
          totalKeluar: 0,
          totalStokCab: 0,
          totalKebutuhan: 0,
          totalEstPo: 0,
        });
      }
      const rec = map.get(grup);
      if (!rec.subLabel && jenis) rec.subLabel = jenis;
      rec.branches.add(branch);
      rec.totalKeluar += keluar;
      rec.totalStokCab += sisaStok;
      rec.totalKebutuhan += qtyOrder;
      rec.totalEstPo += estPo;
    }
    branchStats.push({ branch, fileName: fileInfo.name, totalRows, zeroStockRows, totalKeluar });
  }
  return { map, branchStats };
}

async function readPoNonGrupBranches(poNonGrupByBranch) {
  const map = new Map();
  for (const branch of BRANCHES) {
    const fileInfo = poNonGrupByBranch[branch];
    if (!fileInfo) continue;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(fileInfo.path);
    const ws = wb.worksheets[0];
    for (let r = 2; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const cabang = str(cellVal(row.getCell(1))).toUpperCase();
      const kode = str(cellVal(row.getCell(2)));
      const namaItem = str(cellVal(row.getCell(3)));
      const keluar = num(cellVal(row.getCell(6)));
      const sisaStok = num(cellVal(row.getCell(8)));
      const qtyOrder = num(cellVal(row.getCell(9)));
      const estPo = num(cellVal(row.getCell(10)));
      if (!kode || cabang !== branch) continue;

      if (!map.has(kode)) {
        map.set(kode, {
          key: kode,
          subLabel: namaItem,
          branches: new Set(),
          totalKeluar: 0,
          totalStokCab: 0,
          totalKebutuhan: 0,
          totalEstPo: 0,
        });
      }
      const rec = map.get(kode);
      if (!rec.subLabel && namaItem) rec.subLabel = namaItem;
      rec.branches.add(branch);
      rec.totalKeluar += keluar;
      rec.totalStokCab += sisaStok;
      rec.totalKebutuhan += qtyOrder;
      rec.totalEstPo += estPo;
    }
  }
  return map;
}

function computePriority(saranBeli, totalStokCab, totalKeluar, poBerjalan, batasLaris) {
  if (saranBeli > 0) {
    if (totalStokCab <= 0) {
      return totalKeluar >= batasLaris ? 'P1 - KOSONG & LARIS' : 'P3 - KOSONG (LAMBAT)';
    }
    return totalKeluar >= batasLaris ? 'P2 - MENIPIS & LARIS' : 'P4 - MENIPIS (LAMBAT)';
  }
  return poBerjalan > 0 ? 'P5 - SUDAH ADA PO' : 'P6 - AMAN / CUKUP GD';
}

function normKey(s) {
  return str(s).toUpperCase().replace(/\s+/g, ' ');
}

function detectLostSalesFiles({ explicitPath, opsRoot, targetDateStr, windowDays = 14, inputDir }) {
  if (explicitPath && fs.existsSync(explicitPath)) {
    const stat = fs.statSync(explicitPath);
    return [{ name: path.basename(explicitPath), path: explicitPath, mtimeMs: stat.mtimeMs, mtime: stat.mtime }];
  }

  const found = [];
  const targetMs = new Date(`${targetDateStr}T00:00:00`).getTime();
  const minMs = targetMs - (windowDays - 1) * 86400000;

  // Scan semua folder tanggal YYYY-MM-DD dalam window 14 hari terakhir di ~/Downloads/Ketoko_Ops/
  if (opsRoot && fs.existsSync(opsRoot)) {
    const dayDirs = fs
      .readdirSync(opsRoot)
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
      .filter((d) => {
        const ms = new Date(`${d}T00:00:00`).getTime();
        return Number.isFinite(ms) && ms >= minMs && ms <= targetMs;
      })
      .sort();

    for (const d of dayDirs) {
      const candidateDirs = [
        path.join(opsRoot, d, 'output', '03_lost_sales'),
        path.join(opsRoot, d, 'output'),
      ];
      const matches = [];
      for (const outDir of candidateDirs) {
        if (!fs.existsSync(outDir)) continue;
        for (const f of fs.readdirSync(outDir)) {
          if (
            f.toLowerCase().endsWith('.xlsx') &&
            !f.startsWith('.~lock.') &&
            !f.startsWith('~$') &&
            /^03_Lost_Sales_/i.test(f)
          ) {
            const full = path.join(outDir, f);
            const stat = fs.statSync(full);
            matches.push({ name: f, path: full, dateDir: d, mtimeMs: stat.mtimeMs, mtime: stat.mtime });
          }
        }
      }
      // Ambil hanya 1 file Lost Sales terbaru per tanggal (cegah hitung ganda)
      matches.sort((a, b) => b.mtimeMs - a.mtimeMs);
      if (matches[0]) found.push(matches[0]);
    }
  }

  // Fallback: jika tidak ada di output/, cek di inputDir
  if (found.length === 0 && inputDir && fs.existsSync(inputDir)) {
    const inFile = fs
      .readdirSync(inputDir)
      .filter(
        (f) =>
          f.toLowerCase().endsWith('.xlsx') &&
          !f.startsWith('.~lock.') &&
          !f.startsWith('~$') &&
          /lost[_\s-]*sales/i.test(f)
      )
      .map((f) => {
        const full = path.join(inputDir, f);
        const stat = fs.statSync(full);
        return { name: f, path: full, mtimeMs: stat.mtimeMs, mtime: stat.mtime };
      })
      .sort((a, b) => b.mtimeMs - a.mtimeMs)[0];
    if (inFile) found.push(inFile);
  }

  return found;
}

async function readLostSalesFreq(filePaths) {
  const byNormGrup = new Map();
  for (const filePath of filePaths) {
    if (!filePath || !fs.existsSync(filePath)) continue;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(filePath);
    const ws = wb.getWorksheet('Rekomendasi_Order') || wb.worksheets[1] || wb.worksheets[0];
    if (!ws || ws.rowCount < 2) continue;

    for (let r = 2; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const grup = normKey(cellVal(row.getCell(2)));
      const freq = num(cellVal(row.getCell(3)));
      if (!grup || freq <= 0) continue;
      byNormGrup.set(grup, (byNormGrup.get(grup) || 0) + freq);
    }
  }
  return byNormGrup;
}

function buildRows(aggMap, stokMap, poMap, lostSalesMap, { salesByBranchMap, salesMap, returMap, useNetSales }, { periode, sm, batasLaris }) {
  const rows = [];
  for (const rec of aggMap.values()) {
    const stokGd = stokMap.get(rec.key) || 0;
    const poBerjalan = poMap.get(rec.key) || 0;
    const returQty = returMap ? returMap.get(rec.key) || 0 : 0;

    let effectiveKeluar = rec.totalKeluar;
    let effectiveKebutuhan = rec.totalKebutuhan;
    if (useNetSales && salesMap) {
      let grossSales = 0;
      if (salesByBranchMap && salesByBranchMap.size > 0) {
        for (const br of rec.branches) {
          grossSales += salesByBranchMap.get(`${br}::${rec.key}`) || 0;
        }
      } else {
        grossSales = salesMap.get(rec.key) || 0;
      }
      effectiveKeluar = Math.max(0, grossSales - returQty);
      const netSm = Math.ceil((periode > 0 ? effectiveKeluar / periode : 0) * sm);
      effectiveKebutuhan = Math.max(0, netSm - rec.totalStokCab);
    }

    const saranBeli = Math.max(0, effectiveKebutuhan - stokGd - poBerjalan);
    const prioritas = computePriority(saranBeli, rec.totalStokCab, effectiveKeluar, poBerjalan, batasLaris);
    const estHargaSatuan = rec.totalKebutuhan > 0 ? Math.round(rec.totalEstPo / rec.totalKebutuhan) : 0;
    const estTotal = saranBeli * estHargaSatuan;
    const keluarPerHari = periode > 0 ? effectiveKeluar / periode : 0;
    const smQty = Math.ceil(keluarPerHari * sm);
    const lostSales = lostSalesMap.get(normKey(rec.key)) || lostSalesMap.get(normKey(rec.subLabel)) || 0;

    rows.push({
      key: rec.key,
      subLabel: rec.subLabel,
      cabangCount: rec.branches.size,
      cabangList: [...rec.branches].sort().join(', '),
      totalKeluar: effectiveKeluar,
      returQty,
      keluarPerHari,
      smQty,
      totalStokCab: rec.totalStokCab,
      stokGd,
      poBerjalan,
      totalKebutuhan: effectiveKebutuhan,
      saranBeli,
      lostSales,
      prioritas,
      estHargaSatuan,
      estTotal,
    });
  }

  // Sort: P1 -> P6, lalu Lost Sales WA terbanyak, lalu Total Keluar terbesar, lalu Nama A-Z
  rows.sort((a, b) => {
    const pCmp = a.prioritas.localeCompare(b.prioritas);
    if (pCmp !== 0) return pCmp;
    if (b.lostSales !== a.lostSales) return b.lostSales - a.lostSales;
    if (b.totalKeluar !== a.totalKeluar) return b.totalKeluar - a.totalKeluar;
    return a.key.localeCompare(b.key);
  });

  return rows;
}

// ---------------------------------------------------------------------------
// Excel Styling Helpers
// ---------------------------------------------------------------------------
const BORDER_THIN = {
  top: { style: 'thin', color: { argb: 'FFD1D5DB' } },
  left: { style: 'thin', color: { argb: 'FFD1D5DB' } },
  bottom: { style: 'thin', color: { argb: 'FFD1D5DB' } },
  right: { style: 'thin', color: { argb: 'FFD1D5DB' } },
};
const FILL_HEADER = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A5F' } };
const FILL_PARAM = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
const FILL_INPUT = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF9C3' } };
const FILL_P1 = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };
const FILL_P2 = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFEDD5' } };
const FILL_P3 = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
const FILL_P5 = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE0F2FE' } };
const FILL_P6 = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCFCE7' } };

function priorityStyle(prioritas) {
  if (prioritas.startsWith('P1')) return { fill: FILL_P1, color: 'FF991B1B', bold: true };
  if (prioritas.startsWith('P2')) return { fill: FILL_P2, color: 'FF9A3412', bold: true };
  if (prioritas.startsWith('P3')) return { fill: FILL_P3, color: 'FF92400E', bold: false };
  if (prioritas.startsWith('P5')) return { fill: FILL_P5, color: 'FF075985', bold: false };
  if (prioritas.startsWith('P6')) return { fill: FILL_P6, color: 'FF166534', bold: false };
  return { fill: null, color: 'FF374151', bold: false };
}

function writePoResultSheet(wb, sheetName, rows, { isNonGrup, periode, sm, batasLaris, budget }) {
  const ws = wb.addWorksheet(sheetName, { views: [{ state: 'frozen', xSplit: 2, ySplit: 3 }] });
  const lastRow = Math.max(4, rows.length + 3);

  // Row 1: Parameters (editable)
  ws.getCell('A1').value = 'Periode (Hari):';
  ws.mergeCells('A1:B1');
  ws.getCell('C1').value = periode;
  ws.getCell('D1').value = 'SM (Hari):';
  ws.mergeCells('D1:E1');
  ws.getCell('F1').value = sm;
  ws.getCell('G1').value = 'Batas Laris:';
  ws.mergeCells('G1:H1');
  ws.getCell('I1').value = batasLaris;
  ws.getCell('J1').value =
    'Ketik "Y" di kolom A & pangkas "Qty Beli" di kolom M (kuning) -> otomatis masuk Sheet 3_Kerja_PO_Estafet!';
  ws.mergeCells('J1:R1');

  // Row 2: Budget & KPI bar
  ws.getCell('A2').value = 'Budget Tersedia:';
  ws.mergeCells('A2:B2');
  ws.getCell('C2').value = budget;
  ws.mergeCells('C2:D2');
  ws.getCell('C2').numFmt = '#,##0';
  ws.getCell('E2').value = 'Terpilih (Y) Rp:';
  ws.mergeCells('E2:F2');
  ws.getCell('G2').value = { formula: `SUMIF(A4:A${lastRow},"Y",R4:R${lastRow})`, result: 0 };
  ws.mergeCells('G2:H2');
  ws.getCell('G2').numFmt = '#,##0';
  ws.getCell('I2').value = 'Sisa Budget:';
  ws.getCell('J2').value = { formula: 'C2-G2', result: budget };
  ws.mergeCells('J2:K2');
  ws.getCell('J2').numFmt = '#,##0';
  ws.getCell('L2').value = { formula: 'IF(J2<0,"OVER BUDGET!","BUDGET AMAN")', result: 'BUDGET AMAN' };
  ws.mergeCells('L2:N2');
  ws.getCell('O2').value = 'Terpilih (Y):';
  ws.mergeCells('O2:P2');
  ws.getCell('Q2').value = { formula: `COUNTIF(A4:A${lastRow},"Y")`, result: 0 };
  ws.getCell('R2').value = `dari ${rows.length} item`;

  for (const rNum of [1, 2]) {
    const row = ws.getRow(rNum);
    row.height = 20;
    for (let c = 1; c <= 18; c++) {
      const cell = row.getCell(c);
      cell.fill = FILL_PARAM;
      cell.font = { name: 'Calibri', size: 10, bold: true };
      cell.alignment = { vertical: 'middle' };
      cell.border = BORDER_THIN;
    }
  }
  for (const addr of ['C1', 'F1', 'I1', 'C2']) {
    ws.getCell(addr).fill = FILL_INPUT;
    ws.getCell(addr).alignment = { horizontal: 'right', vertical: 'middle' };
  }
  ws.getCell('Q2').alignment = { horizontal: 'right', vertical: 'middle' };
  ws.getCell('R2').alignment = { horizontal: 'left', vertical: 'middle' };

  // Row 3: Table headers (18 visible columns A..R + hidden helper col S for Y-index)
  const headers = [
    'Pilih (Y)',
    isNonGrup ? 'Kode Item' : 'Nama Grup',
    isNonGrup ? 'Nama Item' : 'Jenis',
    'Cabang Butuh',
    { formula: '"Total Keluar ("&C1&"H)"', result: `Total Keluar (${periode}H)` },
    'Keluar / Hari',
    { formula: '"SM ("&F1&"H)"', result: `SM (${sm}H)` },
    'Total Stok Cab.',
    'Stok GD',
    'PO Berjalan',
    'Total Kebutuhan',
    'Saran Beli',
    'Qty Beli',
    'Cover (Hari)',
    'Lost Sales',
    'Prioritas',
    'Est. Harga Satuan',
    'Est. Total (Rp)',
    '_PickIdx',
    'Tahun Rilis',
    'Fase Device',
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

  // Data rows (0 blank rows)
  rows.forEach((rec, idx) => {
    const r = 4 + idx;
    const row = ws.getRow(r);
    row.height = 20;

    row.getCell(1).value = ''; // A: Pilih (Y)
    row.getCell(2).value = rec.key;
    row.getCell(3).value = rec.subLabel;
    row.getCell(4).value = rec.cabangCount;
    row.getCell(5).value = rec.totalKeluar;
    row.getCell(6).value = { formula: `E${r}/$C$1`, result: Number(rec.keluarPerHari.toFixed(2)) };
    row.getCell(7).value = { formula: `ROUNDUP((E${r}/$C$1)*$F$1,0)`, result: rec.smQty };
    row.getCell(8).value = rec.totalStokCab;
    row.getCell(9).value = rec.stokGd;
    row.getCell(10).value = rec.poBerjalan;
    row.getCell(11).value = rec.totalKebutuhan;
    row.getCell(12).value = { formula: `MAX(0,K${r}-I${r}-J${r})`, result: rec.saranBeli };
    row.getCell(13).value = null; // M: Qty Beli (kosong = pakai Saran Beli; isi angka untuk override)
    const coverResult = rec.keluarPerHari > 0 ? Number((rec.saranBeli / rec.keluarPerHari).toFixed(1)) : 0;
    row.getCell(14).value = { formula: `IF(F${r}>0,IF(M${r}="",L${r},M${r})/F${r},0)`, result: coverResult };
    row.getCell(15).value = rec.lostSales; // O: Lost Sales (frekuensi WA dari 03_Lost_Sales_*.xlsx)
    row.getCell(16).value = {
      formula:
        `IF(L${r}>0,IF(H${r}<=0,IF(E${r}>=$I$1,"P1 - KOSONG & LARIS","P3 - KOSONG (LAMBAT)"),` +
        `IF(E${r}>=$I$1,"P2 - MENIPIS & LARIS","P4 - MENIPIS (LAMBAT)")),` +
        `IF(J${r}>0,"P5 - SUDAH ADA PO","P6 - AMAN / CUKUP GD"))`,
      result: rec.prioritas,
    };
    row.getCell(17).value = rec.estHargaSatuan;
    row.getCell(18).value = { formula: `IF(M${r}="",L${r},M${r})*Q${r}`, result: rec.estTotal };
    // S (hidden): cumulative count of "Y" rows for 100% Excel/Calc-compatible INDEX/MATCH in Sheet 3
    row.getCell(19).value = {
      formula: r === 4 ? `IF(UPPER(TRIM(A4))="Y",1,0)` : `S${r - 1}+IF(UPPER(TRIM(A${r}))="Y",1,0)`,
      result: 0,
    };

    for (let c = 1; c <= 18; c++) {
      const cell = row.getCell(c);
      cell.font = { name: 'Calibri', size: 10 };
      cell.border = BORDER_THIN;
      cell.alignment = {
        vertical: 'middle',
        horizontal: c === 1 || c === 4 || c === 15 ? 'center' : c >= 5 && c !== 16 ? 'right' : 'left',
      };
    }

    row.getCell(1).fill = FILL_INPUT;
    row.getCell(13).fill = FILL_INPUT;
    row.getCell(6).numFmt = '0.00';
    row.getCell(14).numFmt = '0.0';
    for (const c of [5, 7, 8, 9, 10, 11, 12, 13, 15, 17, 18]) {
      row.getCell(c).numFmt = '#,##0';
    }
    row.getCell(12).font = { name: 'Calibri', size: 10, bold: rec.saranBeli > 0 };
    row.getCell(13).font = { name: 'Calibri', size: 10, bold: true };
    if (rec.lostSales > 0) {
      row.getCell(15).fill = FILL_P1;
      row.getCell(15).font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF991B1B' } };
    }

    const ps = priorityStyle(rec.prioritas);
    if (ps.fill) row.getCell(16).fill = ps.fill;
    row.getCell(16).font = { name: 'Calibri', size: 10, bold: ps.bold, color: { argb: ps.color } };

    row.getCell(20).value = rec.releaseYear || '';
    row.getCell(20).alignment = { horizontal: 'center', vertical: 'middle' };
    row.getCell(20).font = { name: 'Calibri', size: 10 };
    row.getCell(20).border = BORDER_THIN;

    row.getCell(21).value = rec.deviceLifecycle || '';
    row.getCell(21).alignment = { horizontal: 'center', vertical: 'middle' };
    row.getCell(21).border = BORDER_THIN;
    if (rec.deviceLifecycle === 'LEGACY') {
      row.getCell(21).fill = FILL_P1;
      row.getCell(21).font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF991B1B' } };
    } else if (rec.deviceLifecycle === 'NEW' || rec.deviceLifecycle === 'PRIME') {
      row.getCell(21).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCFCE7' } };
      row.getCell(21).font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF166534' } };
    } else {
      row.getCell(21).font = { name: 'Calibri', size: 10, color: { argb: 'FF475569' } };
    }
  });

  ws.columns = [
    { width: 10 }, // A: Pilih (Y)
    { width: isNonGrup ? 14 : 34 }, // B: Nama Grup / Kode Item
    { width: isNonGrup ? 38 : 18 }, // C: Jenis / Nama Item
    { width: 12 }, // D: Cabang Butuh
    { width: 14 }, // E: Total Keluar
    { width: 12 }, // F: Keluar / Hari
    { width: 10 }, // G: SM
    { width: 13 }, // H: Total Stok Cab
    { width: 10 }, // I: Stok GD
    { width: 12 }, // J: PO Berjalan
    { width: 14 }, // K: Total Kebutuhan
    { width: 12 }, // L: Saran Beli
    { width: 11 }, // M: Qty Beli (Override)
    { width: 12 }, // N: Cover (Hari)
    { width: 11 }, // O: Lost Sales (WA)
    { width: 24 }, // P: Prioritas
    { width: 16 }, // Q: Est. Harga Satuan
    { width: 18 }, // R: Est. Total (Rp)
    { width: 8, hidden: true }, // S: _PickIdx (hidden helper)
    { width: 12 }, // T: Tahun Rilis
    { width: 13 }, // U: Fase Device
  ];
  ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: lastRow, column: 21 } };
  return lastRow;
}

function writeKerjaEstafetSheet(wb, { grupLastRow, nonGrupLastRow, hasNonGrup, budget, maxSlots = 250 }) {
  const ws = wb.addWorksheet('3_Kerja_PO_Estafet', { views: [{ state: 'frozen', xSplit: 2, ySplit: 3 }] });
  const lastRow = 3 + maxSlots;
  const gRef = `'1_Hasil_PO_Grup'`;
  const ngRef = `'2_Hasil_PO_NonGrup'`;

  ws.getCell('A1').value =
    'OTOMATIS HANYA MENAMPILKAN ITEM BERTANDA "Y" DI SHEET 1 (sudah membawa Qty Beli override Anda). Tinggal isi Sup 1-3 & Deal!';
  ws.mergeCells('A1:S1');

  ws.getCell('A2').value = 'Budget Total:';
  ws.mergeCells('A2:B2');
  ws.getCell('C2').value = { formula: `${gRef}!C2`, result: budget };
  ws.mergeCells('C2:D2');
  ws.getCell('C2').numFmt = '#,##0';
  ws.getCell('E2').value = 'Total PO (Rp):';
  ws.mergeCells('E2:F2');
  ws.getCell('G2').value = { formula: `SUM(H4:H${lastRow})`, result: 0 };
  ws.mergeCells('G2:H2');
  ws.getCell('G2').numFmt = '#,##0';
  ws.getCell('I2').value = 'Sisa Budget:';
  ws.getCell('J2').value = { formula: 'C2-G2', result: budget };
  ws.mergeCells('J2:K2');
  ws.getCell('J2').numFmt = '#,##0';
  ws.getCell('L2').value = { formula: 'IF(J2<0,"OVER BUDGET!","BUDGET AMAN")', result: 'BUDGET AMAN' };
  ws.mergeCells('L2:M2');
  ws.getCell('N2').value = 'Grup (Y):';
  ws.getCell('O2').value = { formula: `COUNTIF(${gRef}!$A$4:$A$${grupLastRow},"Y")`, result: 0 };
  ws.getCell('P2').value = 'Non-Grup (Y):';
  ws.mergeCells('P2:Q2');
  ws.getCell('R2').value = hasNonGrup
    ? { formula: `COUNTIF(${ngRef}!$A$4:$A$${nonGrupLastRow},"Y")`, result: 0 }
    : 0;
  ws.getCell('S2').value = { formula: `O2+R2`, result: 0 };

  for (const rNum of [1, 2]) {
    const row = ws.getRow(rNum);
    row.height = 20;
    for (let c = 1; c <= 19; c++) {
      const cell = row.getCell(c);
      cell.fill = FILL_PARAM;
      cell.font = { name: 'Calibri', size: 10, bold: true };
      cell.alignment = { vertical: 'middle' };
      cell.border = BORDER_THIN;
    }
  }

  const headers = [
    'Tipe',
    'Nama Grup / Kode Item',
    'Jenis / Nama Item',
    'Prioritas',
    'Saran Beli',
    'Est. Harga Satuan',
    'Qty Final Order',
    'Est. Total Final (Rp)',
    'Total Deal',
    'Sup 1',
    'Deal Sup 1',
    'Sisa 1',
    'Sup 2',
    'Deal Sup 2',
    'Sisa 2',
    'Sup 3',
    'Deal Sup 3',
    'Sisa Akhir',
    'Status Estafet',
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

  const gPickRaw = (col, k) =>
    `INDEX(${gRef}!$${col}$4:$${col}$${grupLastRow},MATCH(${k},${gRef}!$S$4:$S$${grupLastRow},0))`;
  const ngPickRaw = (col, k) =>
    `INDEX(${ngRef}!$${col}$4:$${col}$${nonGrupLastRow},MATCH(${k}-$O$2,${ngRef}!$S$4:$S$${nonGrupLastRow},0))`;

  const gPick = (col, k) => `IFERROR(${gPickRaw(col, k)},"")`;
  const ngPick = (col, k) => (hasNonGrup ? `IFERROR(${ngPickRaw(col, k)},"")` : `""`);

  const gPickQty = (k) =>
    `IFERROR(IF(ISBLANK(${gPickRaw('M', k)}),${gPickRaw('L', k)},${gPickRaw('M', k)}),0)`;
  const ngPickQty = (k) =>
    hasNonGrup
      ? `IFERROR(IF(ISBLANK(${ngPickRaw('M', k)}),${ngPickRaw('L', k)},${ngPickRaw('M', k)}),0)`
      : `0`;

  for (let k = 1; k <= maxSlots; k++) {
    const r = 3 + k;
    const row = ws.getRow(r);
    row.height = 20;

    row.getCell(1).value = {
      formula: hasNonGrup
        ? `IF(${k}<=$O$2,"GRUP",IF(${k}<=$O$2+$R$2,"NON-GRUP",""))`
        : `IF(${k}<=$O$2,"GRUP","")`,
      result: '',
    };
    row.getCell(2).value = {
      formula: `IF(A${r}="","",IF(A${r}="GRUP",${gPick('B', k)},${ngPick('B', k)}))`,
      result: '',
    };
    row.getCell(3).value = {
      formula: `IF(A${r}="","",IF(A${r}="GRUP",${gPick('C', k)},${ngPick('C', k)}))`,
      result: '',
    };
    row.getCell(4).value = {
      formula: `IF(A${r}="","",IF(A${r}="GRUP",${gPick('P', k)},${ngPick('P', k)}))`,
      result: '',
    };
    row.getCell(5).value = {
      formula: `IF(A${r}="","",IF(A${r}="GRUP",${gPick('L', k)},${ngPick('L', k)}))`,
      result: '',
    };
    row.getCell(6).value = {
      formula: `IF(A${r}="",0,IF(A${r}="GRUP",${gPick('Q', k)},${ngPick('Q', k)}))`,
      result: 0,
    };
    // G: Qty Final Order otomatis ambil Qty Beli (override) dari Sheet 1, fallback ke Saran Beli
    row.getCell(7).value = {
      formula: `IF(A${r}="","",IF(A${r}="GRUP",${gPickQty(k)},${ngPickQty(k)}))`,
      result: '',
    };
    row.getCell(8).value = { formula: `IF(A${r}="",0,G${r}*F${r})`, result: 0 };
    row.getCell(9).value = { formula: `IF(A${r}="",0,K${r}+N${r}+Q${r})`, result: 0 };
    row.getCell(10).value = ''; // Sup 1
    row.getCell(11).value = null; // Deal Sup 1
    row.getCell(12).value = { formula: `IF(A${r}="","",MAX(0,G${r}-K${r}))`, result: '' };
    row.getCell(13).value = ''; // Sup 2
    row.getCell(14).value = null; // Deal Sup 2
    row.getCell(15).value = { formula: `IF(A${r}="","",MAX(0,L${r}-N${r}))`, result: '' };
    row.getCell(16).value = ''; // Sup 3
    row.getCell(17).value = null; // Deal Sup 3
    row.getCell(18).value = { formula: `IF(A${r}="","",MAX(0,O${r}-Q${r}))`, result: '' };
    row.getCell(19).value = {
      formula: `IF(A${r}="","",IF(R${r}=0,"LENGKAP",IF(I${r}=0,"BELUM ORDER","MASIH KURANG")))`,
      result: '',
    };

    for (let c = 1; c <= 19; c++) {
      const cell = row.getCell(c);
      cell.font = { name: 'Calibri', size: 10 };
      cell.border = BORDER_THIN;
      cell.alignment = {
        vertical: 'middle',
        horizontal: c === 1 || c === 19 ? 'center' : [5, 6, 7, 8, 9, 11, 12, 14, 15, 17, 18].includes(c) ? 'right' : 'left',
      };
    }

    for (const c of [10, 11, 13, 14, 16, 17]) {
      row.getCell(c).fill = FILL_INPUT;
    }
    row.getCell(7).font = { name: 'Calibri', size: 10, bold: true };
    for (const c of [5, 6, 7, 8, 9, 11, 12, 14, 15, 17, 18]) {
      row.getCell(c).numFmt = '#,##0';
    }
  }

  ws.columns = [
    { width: 11 }, // A: Tipe
    { width: 32 }, // B: Nama Grup / Kode
    { width: 22 }, // C: Jenis / Nama Item
    { width: 23 }, // D: Prioritas
    { width: 11 }, // E: Saran Beli
    { width: 15 }, // F: Est Harga
    { width: 13 }, // G: Qty Final
    { width: 17 }, // H: Est Total Final
    { width: 11 }, // I: Total Deal
    { width: 18 }, // J: Sup 1
    { width: 11 }, // K: Deal Sup 1
    { width: 9 }, // L: Sisa 1
    { width: 18 }, // M: Sup 2
    { width: 11 }, // N: Deal Sup 2
    { width: 9 }, // O: Sisa 2
    { width: 18 }, // P: Sup 3
    { width: 11 }, // Q: Deal Sup 3
    { width: 11 }, // R: Sisa Akhir
    { width: 15 }, // S: Status Estafet
  ];
  ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: lastRow, column: 19 } };
  return lastRow;
}

function writeRekapAndAuditSheet(wb, { kerjaLastRow, knownSuppliers, grupRows, nonGrupRows, audit }) {
  const ws = wb.addWorksheet('4_Rekap_Supplier_Audit', { views: [{ state: 'frozen', ySplit: 3 }] });

  ws.getCell('A1').value =
    'Otomatis menjumlahkan Deal dari Sheet 3_Kerja_PO_Estafet lintas Sup 1 + Sup 2 + Sup 3. Ketik nama supplier di kolom A.';
  ws.mergeCells('A1:E1');
  ws.getCell('A1').font = { name: 'Calibri', size: 10, italic: true };

  const headers = ['Nama Supplier', 'Jumlah Baris Deal', 'Total Qty Deal', 'Total Estimasi Budget (Rp)'];
  const hRow = ws.getRow(3);
  hRow.height = 24;
  headers.forEach((h, idx) => {
    const cell = hRow.getCell(idx + 1);
    cell.value = h;
    cell.fill = FILL_HEADER;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = BORDER_THIN;
  });

  const supList = [...knownSuppliers].sort();
  const totalSlots = Math.max(15, supList.length + 5);
  const kRef = `'3_Kerja_PO_Estafet'`;
  for (let i = 0; i < totalSlots; i++) {
    const r = 4 + i;
    const row = ws.getRow(r);
    row.height = 20;
    row.getCell(1).value = supList[i] || '';
    row.getCell(1).fill = FILL_INPUT;
    row.getCell(2).value = {
      formula:
        `IF(A${r}="","",COUNTIF(${kRef}!$J$4:$J$${kerjaLastRow},A${r})+` +
        `COUNTIF(${kRef}!$M$4:$M$${kerjaLastRow},A${r})+` +
        `COUNTIF(${kRef}!$P$4:$P$${kerjaLastRow},A${r}))`,
      result: '',
    };
    row.getCell(3).value = {
      formula:
        `IF(A${r}="","",SUMIF(${kRef}!$J$4:$J$${kerjaLastRow},A${r},${kRef}!$K$4:$K$${kerjaLastRow})+` +
        `SUMIF(${kRef}!$M$4:$M$${kerjaLastRow},A${r},${kRef}!$N$4:$N$${kerjaLastRow})+` +
        `SUMIF(${kRef}!$P$4:$P$${kerjaLastRow},A${r},${kRef}!$Q$4:$Q$${kerjaLastRow}))`,
      result: '',
    };
    row.getCell(4).value = {
      formula:
        `IF(A${r}="","",SUMPRODUCT((${kRef}!$J$4:$J$${kerjaLastRow}=A${r})*(${kRef}!$K$4:$K$${kerjaLastRow})*(${kRef}!$F$4:$F$${kerjaLastRow}))+` +
        `SUMPRODUCT((${kRef}!$M$4:$M$${kerjaLastRow}=A${r})*(${kRef}!$N$4:$N$${kerjaLastRow})*(${kRef}!$F$4:$F$${kerjaLastRow}))+` +
        `SUMPRODUCT((${kRef}!$P$4:$P$${kerjaLastRow}=A${r})*(${kRef}!$Q$4:$Q$${kerjaLastRow})*(${kRef}!$F$4:$F$${kerjaLastRow})))`,
      result: '',
    };
    for (let c = 1; c <= 4; c++) {
      const cell = row.getCell(c);
      cell.font = { name: 'Calibri', size: 10 };
      cell.border = BORDER_THIN;
      if (c >= 2) {
        cell.numFmt = '#,##0';
        cell.alignment = { horizontal: 'right', vertical: 'middle' };
      }
    }
  }

  // Ringkasan Prioritas + Audit File Sumber di bawah tabel supplier
  let cur = 4 + totalSlots + 2;
  ws.getCell(`A${cur}`).value = 'AUDIT FILE SUMBER & RINGKASAN GENERATE';
  ws.getCell(`A${cur}`).font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF1E3A5F' } };
  cur++;

  const auditHeader = ws.getRow(cur);
  ['Sumber', 'File Terdeteksi', 'Tanggal Modifikasi', 'Status / Catatan'].forEach((h, idx) => {
    const cell = auditHeader.getCell(idx + 1);
    cell.value = h;
    cell.fill = FILL_HEADER;
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.border = BORDER_THIN;
  });
  cur++;

  const fmtTime = (f) => (f ? f.mtime.toLocaleString('id-ID') : '-');
  const auditRows = [
    ['Folder Input', audit.inputDir, '-', `${grupRows.length} grup unik | ${nonGrupRows.length} non-grup unik`],
    ['Stok Ready TSGD', audit.tsgdFile ? audit.tsgdFile.name : '(TIDAK ADA)', fmtTime(audit.tsgdFile), audit.tsgdFile ? 'OK' : 'Peringatan: Stok GD dianggap 0'],
    [
      'Outstanding PO',
      audit.outstandingPoFile ? audit.outstandingPoFile.name : '(TIDAK ADA)',
      fmtTime(audit.outstandingPoFile),
      audit.outstandingPoFile
        ? `OK (${audit.poSummary.rowCount} baris; ${audit.poSummary.unmappedCount} kode belum punya grup)`
        : 'Opsional: PO Berjalan dianggap 0',
    ],
    [
      'Datasheet Master',
      audit.masterPath ? path.basename(audit.masterPath) : '(TIDAK ADA)',
      audit.masterPath && fs.existsSync(audit.masterPath)
        ? fs.statSync(audit.masterPath).mtime.toLocaleString('id-ID')
        : '-',
      audit.masterPath ? 'Dipakai untuk lookup Kode Item -> Nama Grup' : 'Tidak tersedia',
    ],
    [
      'Lost Sales (WA)',
      audit.lostSalesFiles.length > 0 ? audit.lostSalesFiles.map((f) => f.name).join(', ') : '(TIDAK ADA)',
      audit.lostSalesFiles.length > 0 ? fmtTime(audit.lostSalesFiles[audit.lostSalesFiles.length - 1]) : '-',
      audit.lostSalesFiles.length > 0
        ? `OK (${audit.lostSalesFiles.length} file rolling ${audit.lostSalesDays}H, ${audit.lostSalesMatched} grup cocok di PO)`
        : 'Opsional: jalankan ketoko lost-sales dulu jika ingin menampilkan frekuensi WA',
    ],
    [
      'Mode Velocity',
      audit.salesFile ? 'NET SALES (Jual - Retur)' : 'MUTASI KELUAR (PO Khusus Grup)',
      '-',
      audit.salesFile
        ? '100% bebas noise Transfer antar-cabang & Retur Pembelian'
        : 'Opsional: taruh Laporan Jual Per Item Per Gudang di input/ untuk mode Net Sales',
    ],
    [
      'Laporan Penjualan',
      audit.salesFile ? audit.salesFile.name : '(TIDAK ADA)',
      fmtTime(audit.salesFile),
      audit.salesFile
        ? audit.salesPeriod?.ok === false
          ? `${audit.salesPeriod.warning} [${audit.salesPeriod.label}]`
          : `OK (${audit.salesSummary.rowCount} baris, 4 cabang) | ${audit.salesPeriod?.label || ''}`
        : 'Opsional',
    ],
    [
      'Laporan Retur Jual',
      audit.returFile ? audit.returFile.name : '(TIDAK ADA)',
      fmtTime(audit.returFile),
      audit.returFile
        ? audit.returPeriod?.ok === false
          ? `${audit.returPeriod.warning} [${audit.returPeriod.label}]`
          : `OK (${audit.returSummary.rowCount} baris retur) | ${audit.returPeriod?.label || ''}`
        : 'Opsional',
    ],
  ];

  for (const b of BRANCHES) {
    const f = audit.poGrupByBranch[b];
    auditRows.push([`PO Grup ${b}`, f ? f.name : '(TIDAK ADA)', fmtTime(f), f ? 'OK' : 'Dilewati']);
  }
  for (const b of BRANCHES) {
    const f = audit.poNonGrupByBranch[b];
    if (f) auditRows.push([`PO NonGrup ${b}`, f.name, fmtTime(f), 'OK (Opsional)']);
  }

  for (const vals of auditRows) {
    const row = ws.getRow(cur++);
    const isWarn = String(vals[3] || '').includes('PERINGATAN');
    vals.forEach((v, idx) => {
      const cell = row.getCell(idx + 1);
      cell.value = v;
      cell.font = { name: 'Calibri', size: 10, bold: isWarn && idx === 3, color: isWarn && idx === 3 ? { argb: 'FF991B1B' } : undefined };
      if (isWarn && idx === 3) cell.fill = FILL_P1;
      cell.border = BORDER_THIN;
    });
  }

  ws.columns = [{ width: 26 }, { width: 46 }, { width: 22 }, { width: 40 }];
}

async function main() {
  const args = parseArgs(process.argv);
  const dayPaths = args.dir ? resolveDayPaths(args.date) : ensureDayDirs(args.date);
  const inputDir = args.dir || dayPaths.inputDir;
  const rawOutPath = args.out || path.join(dayPaths.outputDirs.po, `02_PO_${args.date}.xlsx`);

  const { tsgdFile, outstandingPoFile, salesFile, returFile, poGrupByBranch, poNonGrupByBranch, duplicateWarnings } =
    await detectSourceFiles(inputDir);
  const masterPath = resolveDatasheetMaster({ inputDir, explicitPath: args.master });
  const lostSalesFiles = detectLostSalesFiles({
    explicitPath: args.lostSales,
    opsRoot: dayPaths.opsRoot,
    targetDateStr: args.date,
    windowDays: args.lostSalesDays,
    inputDir,
  });

  const salesPeriod = salesFile ? evaluatePeriodGuard(salesFile.periodeText, args.periode) : null;
  const returPeriod = returFile ? evaluatePeriodGuard(returFile.periodeText, args.periode) : null;

  console.log('=== FILE SUMBER PO TERDETEKSI OTOMATIS ===');
  console.log(`  Input Dir      : ${inputDir}`);
  console.log(`  TSGD           : ${tsgdFile ? tsgdFile.name : '(tidak ada -> Stok GD = 0)'}`);
  console.log(`  Outstanding PO : ${outstandingPoFile ? outstandingPoFile.name : '(tidak ada -> PO Berjalan = 0)'}`);
  console.log(`  Master Lookup  : ${masterPath || '(tidak ada)'}`);
  console.log(
    `  Lost Sales WA  : ${
      lostSalesFiles.length > 0
        ? `${lostSalesFiles.map((f) => f.name).join(', ')} [Rolling ${args.lostSalesDays}H]`
        : '(opsional, tidak ada -> kolom Lost Sales = 0)'
    }`
  );
  console.log(
    `  Penjualan 90H  : ${salesFile ? `${salesFile.name} [MODE NET SALES AKTIF! ${salesPeriod.label}]` : '(opsional, pakai Mutasi Keluar)'}`
  );
  console.log(
    `  Retur Jual 90H : ${returFile ? `${returFile.name} [${returPeriod.label}]` : '(opsional, tidak ada -> Retur = 0)'}`
  );
  for (const b of BRANCHES) {
    console.log(`  Grup ${b.padEnd(4)}      : ${poGrupByBranch[b] ? poGrupByBranch[b].name : '(tidak ditemukan)'}`);
  }
  const nonGrupBranches = Object.keys(poNonGrupByBranch);
  if (nonGrupBranches.length > 0) {
    for (const b of nonGrupBranches) {
      console.log(`  NonGrup ${b.padEnd(4)}   : ${poNonGrupByBranch[b].name}`);
    }
  } else {
    console.log('  NonGrup        : (opsional, tidak ada di folder input -> dilewati)');
  }

  const datasheetKodeToGrup = await loadDatasheetKodeToGrup(masterPath);
  const tsgdData = await readStokTsgd(tsgdFile?.path);
  // Gabungkan lookup Kode Item -> Nama Grup: prioritas TSGD (live) lalu fallback Datasheet_Master
  const combinedKodeToGrup = new Map([...datasheetKodeToGrup, ...tsgdData.kodeToGrup]);
  const poData = await readOutstandingPo(outstandingPoFile?.path, combinedKodeToGrup);

  const lostSalesMap = await readLostSalesFreq(lostSalesFiles.map((f) => f.path));
  const salesData = await readSalesPerGudang(salesFile?.path, combinedKodeToGrup);
  const returData = await readReturJual(returFile?.path, combinedKodeToGrup);
  const useNetSales = Boolean(salesFile);

  const { map: grupAgg, branchStats: poGrupStats } = await readPoGrupBranches(poGrupByBranch);
  const nonGrupAgg = await readPoNonGrupBranches(poNonGrupByBranch);

  // === GUARDRAILS KEAMANAN DATA (FAIL-CLOSED) ===
  const guardErrors = [];
  const guardWarnings = [...(duplicateWarnings || [])];

  if (Object.keys(poGrupByBranch).length > 0) {
    const branchCheck = checkBranchCompleteness(poGrupByBranch, BRANCHES, 'PO Khusus Grup');
    if (!branchCheck.ok) guardErrors.push(branchCheck.message);

    const zeroCheck = checkZeroStockFilter(poGrupStats, 'PO Khusus Grup');
    if (!zeroCheck.ok) guardErrors.push(...zeroCheck.messages);
  }

  if (salesPeriod) {
    const pCheck = checkPeriodGuardStrict(salesPeriod, args.periode, 'Laporan Jual Per Item');
    if (!pCheck.ok) {
      if (pCheck.blocking) guardErrors.push(pCheck.message);
      else guardWarnings.push(pCheck.message);
    }
  } else {
    guardWarnings.push(
      'Laporan Jual 90H tidak ada di input/ (fallback ke Mutasi Keluar PO Khusus Grup) — pastikan filter PO Khusus Grup benar 90 hari.'
    );
  }

  if (returPeriod) {
    const rCheck = checkPeriodGuardStrict(returPeriod, args.periode, 'Laporan Retur Jual');
    if (!rCheck.ok) {
      if (rCheck.blocking) guardErrors.push(rCheck.message);
      else guardWarnings.push(rCheck.message);
    }
  }

  // Freshness check
  for (const [lbl, fi] of [
    ['Stok Ready TSGD', tsgdFile],
    ['Outstanding PO', outstandingPoFile],
    ['Laporan Jual', salesFile],
    ['Laporan Retur', returFile],
    ...BRANCHES.map((b) => [`PO Khusus Grup ${b}`, poGrupByBranch[b]]),
  ]) {
    const w = checkFileFreshness(fi, args.date, lbl, 1);
    if (w) guardWarnings.push(w);
  }

  // Cross-check apples-to-apples Mutasi Keluar PO Khusus Grup vs Laporan Jual 90H pada grup yang sama
  if (useNetSales && grupAgg.size > 0) {
    let matchedMutasi = 0;
    let matchedSales = 0;
    for (const [grupKey, rec] of grupAgg.entries()) {
      const sQty = salesData.byGrup.get(grupKey) || 0;
      if (sQty > 0 && rec.totalKeluar > 0) {
        matchedMutasi += rec.totalKeluar;
        matchedSales += sQty;
      }
    }
    const sanityWarn = checkSalesVsMutasiSanity(matchedMutasi, matchedSales);
    if (sanityWarn) guardWarnings.push(sanityWarn);
  }

  enforceGuards({ errors: guardErrors, warnings: guardWarnings, force: args.force });

  // Baru arsipkan file lama & tentukan outPath setelah semua guardrail lulus
  const outPath = resolveSafeOutputPath(rawOutPath, args.overwrite);

  const params = { periode: args.periode, sm: args.sm, batasLaris: args.batasLaris };
  const grupRows = buildRows(
    grupAgg,
    tsgdData.byGrup,
    poData.byGrup,
    lostSalesMap,
    { salesByBranchMap: salesData.byBranchGrup, salesMap: salesData.byGrup, returMap: returData.byGrup, useNetSales },
    params
  );
  const nonGrupRows = buildRows(
    nonGrupAgg,
    tsgdData.byKode,
    poData.byKode,
    lostSalesMap,
    { salesByBranchMap: salesData.byBranchKode, salesMap: salesData.byKode, returMap: returData.byKode, useNetSales },
    params
  );
  const lostSalesMatched = [...grupRows, ...nonGrupRows].filter((r) => r.lostSales > 0).length;

  // Enrich baris PO dengan Tahun Rilis & Fase Device dari Device_Master
  const deviceMaster = await loadDeviceMaster();
  for (const r of grupRows) {
    const dm = deviceMaster.matchText(`${r.key || ''} ${r.subLabel || ''}`);
    r.releaseYear = dm.latestYear || '';
    r.deviceLifecycle = dm.lifecycle || '';
  }
  for (const r of nonGrupRows) {
    const dm = deviceMaster.matchText(`${r.subLabel || ''} ${r.key || ''}`);
    r.releaseYear = dm.latestYear || '';
    r.deviceLifecycle = dm.lifecycle || '';
  }

  const actionableRows = [
    ...grupRows.filter((r) => r.saranBeli > 0).map((r) => ({ ...r, tipe: 'GRUP' })),
    ...nonGrupRows.filter((r) => r.saranBeli > 0).map((r) => ({ ...r, tipe: 'NON-GRUP' })),
  ].sort((a, b) => {
    const pCmp = a.prioritas.localeCompare(b.prioritas);
    if (pCmp !== 0) return pCmp;
    return b.totalKeluar - a.totalKeluar;
  });

  const wb = new ExcelJS.Workbook();
  wb.creator = 'Ketoko Purchasing Intelligence';
  wb.created = new Date();
  wb.calcProperties.fullCalcOnLoad = true;

  const grupLastRow = writePoResultSheet(wb, '1_Hasil_PO_Grup', grupRows, {
    isNonGrup: false,
    ...params,
    budget: args.budget,
  });
  let nonGrupLastRow = 4;
  if (nonGrupRows.length > 0) {
    nonGrupLastRow = writePoResultSheet(wb, '2_Hasil_PO_NonGrup', nonGrupRows, {
      isNonGrup: true,
      ...params,
      budget: args.budget,
    });
  }
  const kerjaLastRow = writeKerjaEstafetSheet(wb, {
    grupLastRow,
    nonGrupLastRow,
    hasNonGrup: nonGrupRows.length > 0,
    budget: args.budget,
    maxSlots: Math.max(100, grupRows.length + nonGrupRows.length),
  });
  writeRekapAndAuditSheet(wb, {
    kerjaLastRow,
    knownSuppliers: poData.suppliers,
    grupRows,
    nonGrupRows,
    audit: {
      inputDir,
      tsgdFile,
      outstandingPoFile,
      masterPath,
      lostSalesFiles,
      lostSalesDays: args.lostSalesDays,
      lostSalesMatched,
      salesFile,
      returFile,
      salesPeriod,
      returPeriod,
      salesSummary: { rowCount: salesData.rowCount, unmappedCount: salesData.unmappedCount },
      returSummary: { rowCount: returData.rowCount, unmappedCount: returData.unmappedCount },
      poGrupByBranch,
      poNonGrupByBranch,
      poSummary: { rowCount: poData.rowCount, unmappedCount: poData.unmappedCount },
    },
  });

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  await wb.xlsx.writeFile(outPath);

  const prioCounts = {};
  for (const r of [...grupRows, ...nonGrupRows]) {
    const code = r.prioritas.slice(0, 2);
    prioCounts[code] = (prioCounts[code] || 0) + 1;
  }
  const totalEst = actionableRows.reduce((s, r) => s + r.estTotal, 0);

  console.log('\n=== RINGKASAN HASIL RENCANA PO ===');
  console.log(`  Grup Unik      : ${grupRows.length} grup`);
  if (nonGrupRows.length > 0) console.log(`  Non-Grup Unik  : ${nonGrupRows.length} item`);
  console.log(`  Perlu Beli     : ${actionableRows.length} baris (Saran Beli > 0)`);
  console.log(`  Distribusi     :`, prioCounts);
  console.log(`  Est. Total PO  : Rp ${totalEst.toLocaleString('id-ID')}`);
  console.log(`  Output File    : ${outPath}`);
}

main().catch((err) => {
  console.error('ERROR:', err.message);
  process.exit(1);
});
