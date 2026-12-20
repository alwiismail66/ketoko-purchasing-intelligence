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
  resolveBarangLangkaPath,
  resolveDatasheetMaster,
  resolveDayPaths,
  resolveLostSalesBacklogPath,
  writeWorkbookAtomically,
} from './ops-paths.mjs';
import { loadDeviceMaster } from './device-master.mjs';
import { buildLangkaLookupForPo, readBarangLangkaWorkbook } from './barang-langka.mjs';
import { buildActiveLostSalesMapForPo, readLostSalesBacklogWorkbook } from './lost-sales-backlog.mjs';
import { readSupplierDaySignals } from './supplier-signals.mjs';
import {
  classifyFsnPerCategory,
  cleanGrupName,
  detectSalesAndReturFiles,
  evaluatePeriodGuard,
  loadDatasheetMeta,
  parseNum,
  readReturDetailed,
  readSalesDetailed,
} from './sales-reader.mjs';
import {
  checkBranchCompleteness,
  checkFileFreshness,
  checkPeriodGuardStrict,
  checkSalesPerGudangFormat,
  checkSalesVsMutasiSanity,
  checkZeroStockFilter,
  enforceGuards,
  selectNewestCandidate,
} from './input-guard.mjs';
import {
  BORDER_THIN,
  FILL_AMBER_DARK,
  FILL_BANNER,
  FILL_BLUE,
  FILL_EMERALD,
  FILL_INPUT,
  FILL_NAVY,
  FILL_P1,
  FILL_P2,
  FILL_PARAM,
  FILL_PURPLE,
  FILL_REBALANCE,
  FILL_SLATE,
  FILL_TOTAL,
  FILL_WHITE,
  FILL_ZEBRA,
  FONT_BASE,
  FONT_BOLD,
  FONT_DANGER,
  FONT_HDR,
  FONT_MUTED,
  FONT_REBALANCE,
  FONT_SUBHDR,
  FONT_SUBTITLE,
  FONT_SUCCESS,
  FONT_TITLE,
  FONT_WARN,
  NUM_FMT_DEC1_DASH,
  NUM_FMT_DEC2_DASH,
  NUM_FMT_QTY,
  NUM_FMT_QTY_DASH,
  NUM_FMT_RP_DASH,
  applyBudgetStatusCF,
  applyPickedRowHighlightCF,
  applyPrintSetup,
  applyYesDropdownValidation,
  lifecycleBadgeStyle,
  makeBorder,
  priorityBadgeStyle,
} from './excel-theme.mjs';

const BRANCHES = ['TSBJ', 'TSBS', 'TSSR', 'UTM'];
const SHORT_BRANCH = { TSBJ: 'BJ', TSBS: 'BS', TSSR: 'SR', UTM: 'UT' };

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
    smFast: 14,
    smMed: 9,
    smSlow: 5,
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
    else if (a === '--sm' && argv[i + 1]) {
      const v = Number(argv[++i]) || 9;
      args.sm = v;
      args.smMed = v;
    } else if (a === '--sm-fast' && argv[i + 1]) args.smFast = Number(argv[++i]) || 14;
    else if (a === '--sm-med' && argv[i + 1]) args.smMed = Number(argv[++i]) || 9;
    else if (a === '--sm-slow' && argv[i + 1]) args.smSlow = Number(argv[++i]) || 5;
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
  return parseNum(v);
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

  // Auto-detect file .txt Fix Order / Pending Order (belum masuk faktur Ketoko) di inputDir
  const pendingOrderTxtFiles = fs
    .readdirSync(dir)
    .filter((f) => f.toLowerCase().endsWith('.txt') && /(fix[_\s-]*order|cek[_\s-]*pcb|pending[_\s-]*po)/i.test(f))
    .map((f) => {
      const full = path.join(dir, f);
      const stat = fs.statSync(full);
      return { name: f, path: full, mtimeMs: stat.mtimeMs, mtime: stat.mtime };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  // Auto-detect Laporan Penjualan & Retur Penjualan via shared sales-reader
  const { salesFile, returFile, duplicateWarnings: salesDupWarnings } = await detectSalesAndReturFiles(dir);
  duplicateWarnings.push(...salesDupWarnings);

  const poGrupByBranch = {};
  const poGrupDupCount = {};
  const fullGrupCandidates = entries.filter((e) => /stok\s+(dan|&)\s+mutasi\s+grup/i.test(e.name));
  const legacyGrupCandidates = entries.filter((e) => /po\s+khusus\s+grup/i.test(e.name));
  const poGrupLabel = fullGrupCandidates.length > 0 ? 'Stok Dan Mutasi Grup' : 'PO Khusus Grup';
  const poGrupCandidates = fullGrupCandidates.length > 0 ? fullGrupCandidates : legacyGrupCandidates;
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
        `Ditemukan ${cnt} file duplikat ${poGrupLabel} cabang ${br} — otomatis pakai yang terbaru: ${poGrupByBranch[br].name}`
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
    throw new Error(`Tidak ditemukan file "Stok Dan Mutasi Grup*.xlsx" atau "PO Khusus Grup*.xlsx" (maupun NonGrup) di ${dir}`);
  }

  return {
    tsgdFile,
    outstandingPoFile,
    pendingOrderTxtFiles,
    salesFile,
    returFile,
    poGrupByBranch,
    poNonGrupByBranch,
    duplicateWarnings,
  };
}

async function readPendingFixOrderTxts(txtFiles, opsRoot) {
  const byGrup = new Map();
  let matchedCount = 0;
  let totalQty = 0;
  if (!txtFiles || txtFiles.length === 0) return { byGrup, matchedCount, totalQty };

  // Bangun peta kodeSupplier -> Nama Grup dari 02C_Rekap_Balasan_*.xlsx di folder Ketoko_Ops (14 hari terakhir)
  const codeToGrup = new Map();
  if (opsRoot && fs.existsSync(opsRoot)) {
    const dayDirs = fs
      .readdirSync(opsRoot)
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
      .sort()
      .reverse()
      .slice(0, 14);
    for (const d of dayDirs) {
      const outDir = path.join(opsRoot, d, 'output');
      const searchDirs = [outDir, path.join(outDir, '02_po_rfq')].filter((p) => fs.existsSync(p));
      for (const sd of searchDirs) {
        const rekapFiles = fs
          .readdirSync(sd)
          .filter((f) => f.toLowerCase().endsWith('.xlsx') && /rekap[_\s-]*balasan/i.test(f));
        for (const rf of rekapFiles) {
          const wb = new ExcelJS.Workbook();
          await wb.xlsx.readFile(path.join(sd, rf));
          const s1 = wb.getWorksheet('1_Siap_Order_GMT') || wb.worksheets[0];
          if (s1) {
            for (let r = 2; r <= s1.rowCount; r++) {
              const kode = str(cellVal(s1.getRow(r).getCell(2)));
              const req = str(cellVal(s1.getRow(r).getCell(4))).replace(/\s*\+\s*IC\s*$/i, '').trim();
              if (kode && req && !codeToGrup.has(kode)) codeToGrup.set(kode, req);
            }
          }
          const s2 = wb.getWorksheet('2_Perlu_Cek_Opsi_IC');
          if (s2) {
            for (let r = 2; r <= s2.rowCount; r++) {
              const req = str(cellVal(s2.getRow(r).getCell(2))).replace(/\s*\+\s*IC\s*$/i, '').trim();
              const kode = str(cellVal(s2.getRow(r).getCell(4)));
              if (kode && req && !codeToGrup.has(kode)) codeToGrup.set(kode, req);
            }
          }
        }
      }
    }
  }

  for (const tf of txtFiles) {
    const lines = fs.readFileSync(tf.path, 'utf8').split(/\r?\n/);
    for (const raw of lines) {
      const line = raw.trim();
      const m = line.match(/^-\s*\[([0-9A-Za-z]+)\].*?\bx(\d+)\s*$/i);
      if (!m) continue;
      const kode = m[1];
      const qty = Number(m[2]) || 0;
      const grup = codeToGrup.get(kode);
      if (grup && qty > 0) {
        byGrup.set(grup, (byGrup.get(grup) || 0) + qty);
        matchedCount++;
        totalQty += qty;
      }
    }
  }
  return { byGrup, matchedCount, totalQty };
}

function buildHppMaps(masterMeta) {
  const byKode = new Map();
  const grupTotals = new Map(); // grup -> { sum, count }
  for (const [kode, meta] of masterMeta.entries()) {
    if (meta.hargaPokok > 0) {
      byKode.set(kode, meta.hargaPokok);
      if (meta.grup) {
        const cur = grupTotals.get(meta.grup) || { sum: 0, count: 0 };
        cur.sum += meta.hargaPokok;
        cur.count += 1;
        grupTotals.set(meta.grup, cur);
      }
    }
  }
  const byGrup = new Map();
  for (const [grup, { sum, count }] of grupTotals.entries()) {
    byGrup.set(grup, Math.round(sum / count));
  }
  return { byGrup, byKode };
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
          branchStocks: {},
          branchKeluar: {},
          branchNeeds: {},
          totalKeluar: 0,
          totalStokCab: 0,
          totalKebutuhan: 0,
          totalEstPo: 0,
        });
      }
      const rec = map.get(grup);
      if (!rec.subLabel && jenis) rec.subLabel = jenis;
      rec.branches.add(branch);
      rec.branchStocks[branch] = (rec.branchStocks[branch] || 0) + sisaStok;
      rec.branchKeluar[branch] = (rec.branchKeluar[branch] || 0) + keluar;
      rec.branchNeeds[branch] = (rec.branchNeeds[branch] || 0) + qtyOrder;
      rec.totalKeluar += keluar;
      rec.totalStokCab += sisaStok;
      rec.totalKebutuhan += qtyOrder;
      rec.totalEstPo += qtyOrder > 0 ? estPo : 0;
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
          branchStocks: {},
          branchKeluar: {},
          branchNeeds: {},
          totalKeluar: 0,
          totalStokCab: 0,
          totalKebutuhan: 0,
          totalEstPo: 0,
        });
      }
      const rec = map.get(kode);
      if (!rec.subLabel && namaItem) rec.subLabel = namaItem;
      rec.branches.add(branch);
      rec.branchStocks[branch] = (rec.branchStocks[branch] || 0) + sisaStok;
      rec.branchKeluar[branch] = (rec.branchKeluar[branch] || 0) + keluar;
      rec.branchNeeds[branch] = (rec.branchNeeds[branch] || 0) + qtyOrder;
      rec.totalKeluar += keluar;
      rec.totalStokCab += sisaStok;
      rec.totalKebutuhan += qtyOrder;
      rec.totalEstPo += qtyOrder > 0 ? estPo : 0;
    }
  }
  return map;
}

export function computePriority(saranBeli, totalStokCab, totalKeluar, poBerjalan, batasLaris) {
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

export function computeBranchRebalance(branchDetails, saranBeli, estHargaSatuan) {
  if (!branchDetails || branchDetails.length < 2 || saranBeli <= 0) return null;
  const donors = [];
  const receivers = [];
  for (const d of branchDetails) {
    // Surplus Aman: sisakan minimal max(ceil(1.5 * SM), SM + 2) di cabang pengirim agar tidak ikut kosong
    const safeBuffer = Math.max(Math.ceil(d.sm * 1.5), d.sm + 2);
    const surplus = Math.max(0, d.stock - safeBuffer);
    if (surplus > 0) {
      donors.push({ ...d, short: SHORT_BRANCH[d.branch] || d.branch, surplus });
    } else if (d.need > 0) {
      receivers.push({ ...d, short: SHORT_BRANCH[d.branch] || d.branch });
    }
  }
  if (donors.length === 0 || receivers.length === 0) return null;

  donors.sort((a, b) => b.surplus - a.surplus);
  receivers.sort((a, b) => (a.stock === 0 ? 0 : 1) - (b.stock === 0 ? 0 : 1) || b.need - a.need);

  const totalSurplus = donors.reduce((s, d) => s + d.surplus, 0);
  const totalNeed = receivers.reduce((s, r) => s + r.need, 0);
  const saranTf = Math.min(totalSurplus, totalNeed, saranBeli);
  if (saranTf <= 0) return null;

  const donorText = donors.map((d) => `${d.short}(+${d.surplus})`).join(',');
  const recvText = receivers.map((r) => `${r.short}(${r.need})`).join(',');
  const donorDetail = donors.map((d) => `${d.branch} (Stok ${d.stock}, SM ${d.sm}, Surplus +${d.surplus})`).join('; ');
  const recvDetail = receivers.map((r) => `${r.branch} (Stok ${r.stock}, Butuh ${r.need})`).join('; ');

  return {
    donors,
    receivers,
    totalSurplus,
    saranTf,
    hematBudget: saranTf * estHargaSatuan,
    label: `${donorText} → ${recvText}`,
    donorDetail,
    recvDetail,
  };
}

export function buildRows(
  aggMap,
  stokMap,
  poMap,
  lostSalesMap,
  { salesByBranchMap, salesMap, returMap, hppMap, useNetSales },
  { periode, sm, smFast, smMed, smSlow, batasLaris }
) {
  const effSmMed = smMed ?? sm ?? 9;
  const effSmFast = smFast ?? sm ?? 14;
  const effSmSlow = smSlow ?? sm ?? 5;

  // Pass 1: Hitung effectiveKeluar per item untuk klasifikasi FSN per-kategori (FAST / MEDIUM / SLOW / NON-MOVING)
  const prelim = [];
  for (const rec of aggMap.values()) {
    const rawRetur = returMap ? returMap.get(rec.key) : 0;
    const returQty = typeof rawRetur === 'object' && rawRetur !== null ? rawRetur.qty || 0 : rawRetur || 0;
    let grossSales = 0;
    let effectiveKeluar = rec.totalKeluar;
    if (useNetSales && salesMap) {
      if (salesByBranchMap && salesByBranchMap.size > 0) {
        for (const br of rec.branches) {
          grossSales += salesByBranchMap.get(`${br}::${rec.key}`) || 0;
        }
      } else {
        grossSales = salesMap.get(rec.key) || 0;
      }
      effectiveKeluar = Math.max(0, grossSales - returQty);
    }
    prelim.push({ rec, returQty, grossSales, effectiveKeluar, category: rec.subLabel || 'UMUM' });
  }

  const fsn = classifyFsnPerCategory(prelim.map((p) => ({ category: p.category, netQty: p.effectiveKeluar })));

  const targetDaysForClass = (kelas) => {
    if (kelas === 'FAST') return effSmFast;
    if (kelas === 'MEDIUM') return effSmMed;
    if (kelas === 'SLOW') return effSmSlow;
    return 0;
  };

  const rows = [];
  for (const { rec, returQty, grossSales, effectiveKeluar, category } of prelim) {
    const stokGd = stokMap.get(rec.key) || 0;
    const poBerjalan = poMap.get(rec.key) || 0;
    const kelasGerak = fsn.classify(category, effectiveKeluar);
    const targetDays = targetDaysForClass(kelasGerak);

    let effectiveKebutuhan = rec.totalKebutuhan;
    const branchDetails = [];

    if (useNetSales && salesMap) {
      if (salesByBranchMap && salesByBranchMap.size > 0) {
        // Hitung kebutuhan PER CABANG agar overstock Cabang A tidak menyembunyikan stockout Cabang B
        let perBranchNeed = 0;
        for (const br of rec.branches) {
          const brGross = salesByBranchMap.get(`${br}::${rec.key}`) || 0;
          const brNet = grossSales > 0 ? Math.max(0, brGross - returQty * (brGross / grossSales)) : 0;
          const brSm = Math.ceil((periode > 0 ? brNet / periode : 0) * targetDays);
          const brStock = rec.branchStocks ? rec.branchStocks[br] || 0 : 0;
          const brNeed = Math.max(0, brSm - brStock);
          perBranchNeed += brNeed;
          branchDetails.push({ branch: br, stock: brStock, sm: brSm, need: brNeed });
        }
        effectiveKebutuhan = perBranchNeed;
      } else {
        const netSm = Math.ceil((periode > 0 ? effectiveKeluar / periode : 0) * targetDays);
        effectiveKebutuhan = Math.max(0, netSm - rec.totalStokCab);
      }
    } else if (rec.branchStocks) {
      let perBranchNeed = 0;
      const customFsnDays = effSmFast !== effSmMed || effSmSlow !== effSmMed;
      for (const br of rec.branches) {
        const brKeluar = rec.branchKeluar ? rec.branchKeluar[br] || 0 : 0;
        const brSm = Math.ceil((periode > 0 ? brKeluar / periode : 0) * targetDays);
        const brStock = rec.branchStocks[br] || 0;
        const brNeed = !customFsnDays && rec.branchNeeds ? rec.branchNeeds[br] || 0 : Math.max(0, brSm - brStock);
        perBranchNeed += brNeed;
        branchDetails.push({ branch: br, stock: brStock, sm: brSm, need: brNeed });
      }
      if (customFsnDays) effectiveKebutuhan = perBranchNeed;
    }

    const saranBeli = Math.max(0, effectiveKebutuhan - stokGd - poBerjalan);
    const prioritas = computePriority(saranBeli, rec.totalStokCab, effectiveKeluar, poBerjalan, batasLaris);
    const estHargaFromPo = rec.totalKebutuhan > 0 ? Math.round(rec.totalEstPo / rec.totalKebutuhan) : 0;
    const estHargaSatuan = estHargaFromPo > 0 ? estHargaFromPo : hppMap ? hppMap.get(rec.key) || 0 : 0;
    const estTotal = saranBeli * estHargaSatuan;
    const keluarPerHari = periode > 0 ? effectiveKeluar / periode : 0;
    const smQty = Math.ceil(keluarPerHari * targetDays);
    const lostSales = lostSalesMap.get(normKey(rec.key)) || lostSalesMap.get(normKey(rec.subLabel)) || 0;
    // Skip grup surplus-only dari full snapshot ("Stok Dan Mutasi Grup") agar Sheet 1 PO tetap ringkas
    if (rec.totalKebutuhan <= 0 && effectiveKebutuhan <= 0 && lostSales <= 0) continue;
    const rebalance = computeBranchRebalance(branchDetails, saranBeli, estHargaSatuan);
    const fmtBr = (br, short) => {
      if (!rec.branches || !rec.branches.has(br)) return `${short}:✓`;
      return `${short}:${rec.branchStocks ? rec.branchStocks[br] ?? 0 : 0}`;
    };
    const stokPerCab = rec.branchStocks
      ? `${fmtBr('TSBJ', 'BJ')} ${fmtBr('TSBS', 'BS')} ${fmtBr('TSSR', 'SR')} ${fmtBr('UTM', 'UT')}`
      : '-';

    // Simpan rincian per cabang (Jual 90H & Stok) untuk Sheet 6_Detail_Per_Cabang
    const branchBreakdown = {};
    for (const br of BRANCHES) {
      const inPo = Boolean(rec.branches && rec.branches.has(br));
      const brSales =
        useNetSales && salesByBranchMap
          ? salesByBranchMap.get(`${br}::${rec.key}`) || 0
          : rec.branchKeluar
            ? rec.branchKeluar[br] || 0
            : 0;
      const brStock = inPo ? (rec.branchStocks ? rec.branchStocks[br] ?? 0 : 0) : null; // null = Aman (>= SM)
      branchBreakdown[br] = { sales: brSales, stock: brStock, inPo };
    }

    rows.push({
      key: rec.key,
      subLabel: rec.subLabel,
      kelasGerak,
      targetDays,
      cabangCount: rec.branches.size,
      cabangList: [...rec.branches].sort().join(', '),
      totalKeluar: effectiveKeluar,
      returQty,
      keluarPerHari,
      smQty,
      totalStokCab: rec.totalStokCab,
      stokPerCab,
      branchBreakdown,
      stokGd,
      poBerjalan,
      totalKebutuhan: effectiveKebutuhan,
      saranBeli,
      lostSales,
      prioritas,
      estHargaSatuan,
      estTotal,
      rebalance,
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

/**
 * Enrich baris PO dengan indikator Barang Langka (advisory) & tarik kembali
 * item EX-LARIS (Jual 90H = 0 karena kosong lama, tapi Baseline/180H ramai & device aktif).
 */
export function enrichRowsWithLangka(rows, langkaLookup, { hppMap = null, deviceMaster = null } = {}) {
  if (!langkaLookup || langkaLookup.size === 0) return { matchedCount: 0, exLarisPulled: 0 };

  const existingKeys = new Set();
  let matchedCount = 0;

  for (const r of rows) {
    const nk = normKey(r.key);
    existingKeys.add(nk);
    const info = langkaLookup.get(nk);
    if (info) {
      r.statusLangka = info.shortLabel;
      r.saranBufferLangka = info.totalBufferQty || 0;
      r.saranStrategiLangka = info.saranStrategi || '';
      matchedCount++;
    } else {
      r.statusLangka = '';
      r.saranBufferLangka = 0;
      r.saranStrategiLangka = '';
    }
  }

  let exLarisPulled = 0;
  for (const [nk, info] of langkaLookup.entries()) {
    if (existingKeys.has(nk)) continue;
    if (info.statusDevice === 'Tua/EOL') continue;
    const worthy =
      info.isExLaris ||
      ((info.statusLangka === 'Kritis' || info.statusLangka === 'Langka') &&
        ((info.baselineJual90H || 0) > 0 || (info.jual180H || 0) > 0 || (info.lostSales14H || 0) > 0));
    if (!worthy) continue;

    const key = info.kodeGrup || info.namaGrupItem;
    const dm = deviceMaster ? deviceMaster.matchText(key) : null;
    rows.push({
      key,
      subLabel: 'EX-LARIS / LANGKA',
      cabangCount: 0,
      cabangList: '-',
      totalKeluar: 0,
      returQty: 0,
      keluarPerHari: 0,
      smQty: 0,
      totalStokCab: 0,
      stokPerCab: 'BJ:0 BS:0 SR:0 UT:0',
      stokGd: 0,
      poBerjalan: 0,
      totalKebutuhan: 0,
      saranBeli: 0,
      lostSales: info.lostSales14H || 0,
      prioritas: 'P3 - KOSONG (LAMBAT)',
      estHargaSatuan: hppMap ? hppMap.get(key) || 0 : 0,
      estTotal: 0,
      rebalance: null,
      releaseYear: info.tahunRilis || dm?.latestYear || '',
      deviceLifecycle: dm?.lifecycle || '',
      statusLangka: info.shortLabel,
      saranBufferLangka: info.totalBufferQty || 0,
      saranStrategiLangka: info.saranStrategi || '',
    });
    exLarisPulled++;
    matchedCount++;
  }

  if (exLarisPulled > 0) {
    rows.sort((a, b) => {
      const pCmp = a.prioritas.localeCompare(b.prioritas);
      if (pCmp !== 0) return pCmp;
      if (b.lostSales !== a.lostSales) return b.lostSales - a.lostSales;
      if (b.totalKeluar !== a.totalKeluar) return b.totalKeluar - a.totalKeluar;
      return a.key.localeCompare(b.key);
    });
  }

  return { matchedCount, exLarisPulled };
}

function kelasGerakBadgeStyle(kelas) {
  if (kelas === 'FAST') {
    return {
      fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCFCE7' } },
      font: { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF166534' } },
    };
  }
  if (kelas === 'MEDIUM') {
    return {
      fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE0F2FE' } },
      font: { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF075985' } },
    };
  }
  if (kelas === 'SLOW') {
    return {
      fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } },
      font: { name: 'Calibri', size: 10, bold: false, color: { argb: 'FF92400E' } },
    };
  }
  return { fill: null, font: FONT_MUTED };
}

function writePoResultSheet(wb, sheetName, rows, { isNonGrup, periode, sm, smFast, smMed, smSlow, batasLaris, budget }) {
  const effSmFast = smFast ?? sm ?? 14;
  const effSmMed = smMed ?? sm ?? 9;
  const effSmSlow = smSlow ?? sm ?? 5;

  const ws = wb.addWorksheet(sheetName, { views: [{ state: 'frozen', xSplit: 3, ySplit: 4 }] });
  const dataStartRow = 5;
  const lastRow = Math.max(dataStartRow, rows.length + dataStartRow - 1);

  // Row 1: Parameters (editable — mengubah C1 / E1 / G1 / I1 otomatis hitung ulang SM & Saran Beli!)
  ws.getCell('A1').value = 'Periode (H):';
  ws.mergeCells('A1:B1');
  ws.getCell('C1').value = periode;
  ws.getCell('D1').value = 'Hari FAST:';
  ws.getCell('E1').value = effSmFast;
  ws.getCell('F1').value = 'Hari MED:';
  ws.getCell('G1').value = effSmMed;
  ws.getCell('H1').value = 'Hari SLOW:';
  ws.getCell('I1').value = effSmSlow;
  ws.getCell('J1').value = 'Batas Laris:';
  ws.getCell('K1').value = batasLaris;
  ws.getCell('L1').value =
    'Pilih "Y" (kol A) & ubah Qty Beli (kol I). Ubah Hari FAST/MED/SLOW (E1/G1/I1) -> SM & Saran Beli otomatis ikut berubah!';
  ws.mergeCells('L1:R1');

  // Row 2: Budget & KPI bar
  ws.getCell('A2').value = 'Budget (Rp):';
  ws.mergeCells('A2:B2');
  ws.getCell('C2').value = budget;
  ws.getCell('C2').numFmt = NUM_FMT_QTY;
  ws.getCell('D2').value = 'Terpilih (Y) Rp:';
  ws.getCell('E2').value = { formula: `SUMIF(A${dataStartRow}:A${lastRow},"*Y*",J${dataStartRow}:J${lastRow})`, result: 0 };
  ws.mergeCells('E2:F2');
  ws.getCell('E2').numFmt = NUM_FMT_QTY;
  ws.getCell('G2').value = 'Sisa Budget:';
  ws.getCell('H2').value = { formula: 'C2-E2', result: budget };
  ws.mergeCells('H2:I2');
  ws.getCell('H2').numFmt = NUM_FMT_QTY;
  ws.getCell('J2').value = { formula: 'IF(H2<0,"OVER BUDGET!","BUDGET AMAN")', result: 'BUDGET AMAN' };
  ws.mergeCells('J2:K2');
  ws.getCell('L2').value = 'Dipilih:';
  ws.getCell('M2').value = { formula: `COUNTIF(A${dataStartRow}:A${lastRow},"*Y*")`, result: 0 };
  ws.getCell('N2').value = `/ ${rows.length} item`;
  ws.mergeCells('O2:R2');
  ws.getCell('O2').value = 'BJ=Banjaran BS=Bojong SR=Soreang UT=Utama | ✓=Aman';

  for (const rNum of [1, 2]) {
    const row = ws.getRow(rNum);
    row.height = 21;
    for (const c of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 25, 26]) {
      const cell = row.getCell(c);
      cell.fill = FILL_PARAM;
      cell.font = FONT_BOLD;
      cell.alignment = { vertical: 'middle' };
      cell.border = BORDER_THIN;
    }
  }
  ws.mergeCells('Y1:Z1');
  ws.getCell('Y1').value = 'Kolom Y-Z: Advisory Barang Langka';
  ws.getCell('Y1').font = FONT_SUBTITLE;
  ws.getCell('Y1').alignment = { horizontal: 'center', vertical: 'middle' };
  ws.mergeCells('Y2:Z2');
  ws.getCell('Y2').value = 'Sumber: _master/Barang_Langka.xlsx';
  ws.getCell('Y2').font = FONT_SUBTITLE;
  ws.getCell('Y2').alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getCell('O2').font = FONT_SUBTITLE;
  ws.getCell('O2').alignment = { horizontal: 'center', vertical: 'middle' };
  for (const addr of ['C1', 'E1', 'G1', 'I1', 'K1', 'C2']) {
    ws.getCell(addr).fill = FILL_INPUT;
    ws.getCell(addr).alignment = { horizontal: 'right', vertical: 'middle' };
  }
  ws.getCell('L1').font = FONT_SUBTITLE;
  ws.getCell('J2').alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getCell('M2').alignment = { horizontal: 'right', vertical: 'middle' };
  ws.getCell('N2').alignment = { horizontal: 'left', vertical: 'middle' };
  applyBudgetStatusCF(ws, 'J2:K2');

  // Row 3: 2-Row Grouped Section Header (Decision Flow Left-to-Right)
  const groupDefs = [
    { from: 1, to: 7, label: 'AKSI, IDENTITAS, KELAS GERAK & SEBARAN CABANG', fill: FILL_NAVY },
    { from: 8, to: 11, label: 'KEPUTUSAN ORDER', fill: FILL_EMERALD },
    { from: 12, to: 18, label: 'PENJUALAN, SM, STOK & OPSI TF CABANG', fill: FILL_SLATE },
    { from: 19, to: 24, label: 'DETAIL TEKNIS (HIDDEN)', fill: FILL_SLATE },
    { from: 25, to: 26, label: 'BARANG LANGKA (ADVISORY)', fill: FILL_AMBER_DARK },
  ];
  const gRow = ws.getRow(3);
  gRow.height = 19;
  for (const g of groupDefs) {
    ws.mergeCells(3, g.from, 3, g.to);
    for (let c = g.from; c <= g.to; c++) {
      const cell = gRow.getCell(c);
      cell.fill = g.fill;
      cell.font = FONT_SUBHDR;
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.border = makeBorder({ leftDivider: c === g.from && c > 1 });
    }
    gRow.getCell(g.from).value = g.label;
  }

  // Row 4: Table column headers (18 visible A..R + 6 hidden technical S..X + 2 visible advisory Y..Z)
  const headers = [
    'Pilih (Y)',
    'Prioritas',
    isNonGrup ? 'Kode Item' : 'Nama Grup',
    isNonGrup ? 'Nama Item' : 'Jenis',
    'Kelas Gerak',
    'Fase HP',
    'Stok Per Cab',
    'Saran Beli',
    'Qty Beli',
    'Est. Total (Rp)',
    'Lost Sales',
    { formula: '"Jual ("&C1&"H)"', result: `Jual (${periode}H)` },
    'SM (Target)',
    'Stok Cab',
    'Stok GD',
    'PO Jalan',
    'Cover (H)',
    'Opsi TF Cabang',
    'Cab. Butuh',
    'Jual/Hari',
    'Total Kebutuhan',
    'Est. Harga',
    'Tahun Rilis',
    '_PickIdx',
    'Status Langka',
    'Saran Buffer',
  ];
  const hRow = ws.getRow(4);
  hRow.height = 24;
  headers.forEach((h, idx) => {
    const c = idx + 1;
    const cell = hRow.getCell(c);
    cell.value = h;
    cell.fill =
      c <= 7
        ? FILL_NAVY
        : c <= 11
          ? FILL_EMERALD
          : c === 18
            ? FILL_PURPLE
            : c >= 25
              ? FILL_AMBER_DARK
              : FILL_SLATE;
    cell.font = FONT_HDR;
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = makeBorder({ leftDivider: c === 8 || c === 12 || c === 19 || c === 25 });
  });

  // Data rows (Row 5+)
  rows.forEach((rec, idx) => {
    const r = dataStartRow + idx;
    const row = ws.getRow(r);
    row.height = 20;
    const zebraFill = idx % 2 === 1 ? FILL_ZEBRA : FILL_WHITE;

    const faseLabel = rec.releaseYear && rec.deviceLifecycle
      ? `${rec.releaseYear} • ${rec.deviceLifecycle}`
      : rec.deviceLifecycle || '';

    row.getCell(1).value = ''; // A: Pilih (Y)
    row.getCell(2).value = {
      formula:
        `IF(H${r}>0,IF(N${r}<=0,IF(L${r}>=$K$1,"P1 - KOSONG & LARIS","P3 - KOSONG (LAMBAT)"),` +
        `IF(L${r}>=$K$1,"P2 - MENIPIS & LARIS","P4 - MENIPIS (LAMBAT)")),` +
        `IF(P${r}>0,"P5 - SUDAH ADA PO","P6 - AMAN / CUKUP GD"))`,
      result: rec.prioritas,
    };
    row.getCell(3).value = rec.key;
    row.getCell(4).value = rec.subLabel;
    row.getCell(5).value = rec.kelasGerak || 'SLOW'; // E: Kelas Gerak (FAST / MEDIUM / SLOW / NON-MOVING)
    row.getCell(6).value = faseLabel;
    row.getCell(7).value = rec.stokPerCab || '-';
    row.getCell(8).value = { formula: `MAX(0,U${r}-O${r}-P${r})`, result: rec.saranBeli };
    row.getCell(9).value = null; // I: Qty Beli override (kosong = pakai Saran Beli)
    row.getCell(10).value = { formula: `IF(I${r}="",H${r},I${r})*V${r}`, result: rec.estTotal };
    row.getCell(11).value = rec.lostSales;
    row.getCell(12).value = rec.totalKeluar;
    // M: SM (Target) — otomatis menyesuaikan Hari FAST (E1) / MED (G1) / SLOW (I1)!
    row.getCell(13).value = {
      formula: `ROUNDUP((L${r}/$C$1)*IF(E${r}="FAST",$E$1,IF(E${r}="MEDIUM",$G$1,IF(E${r}="SLOW",$I$1,0))),0)`,
      result: rec.smQty,
    };
    row.getCell(14).value = rec.totalStokCab;
    row.getCell(15).value = rec.stokGd;
    row.getCell(16).value = rec.poBerjalan;
    const coverResult = rec.keluarPerHari > 0 ? Number((rec.saranBeli / rec.keluarPerHari).toFixed(1)) : 0;
    row.getCell(17).value = { formula: `IF(T${r}>0,IF(I${r}="",H${r},I${r})/T${r},0)`, result: coverResult };
    row.getCell(18).value = rec.rebalance ? rec.rebalance.label : '-';
    // Hidden technical columns S..X
    row.getCell(19).value = rec.cabangCount;
    row.getCell(20).value = { formula: `L${r}/$C$1`, result: Number(rec.keluarPerHari.toFixed(2)) };
    // U: Total Kebutuhan — pakai kebutuhan per-cabang presisi saat parameter default, dan otomatis recalc saat C1/E1/G1/I1 diubah!
    row.getCell(21).value = {
      formula: `IF(AND($C$1=${periode},$E$1=${effSmFast},$G$1=${effSmMed},$I$1=${effSmSlow}),${rec.totalKebutuhan},MAX(0,M${r}-N${r}))`,
      result: rec.totalKebutuhan,
    };
    row.getCell(22).value = rec.estHargaSatuan;
    row.getCell(23).value = rec.releaseYear || '';
    row.getCell(24).value = {
      formula: r === dataStartRow ? `IF(UPPER(TRIM(A${r}))="Y",1,0)` : `X${r - 1}+IF(UPPER(TRIM(A${r}))="Y",1,0)`,
      result: 0,
    };
    // Visible Advisory Columns Y..Z
    row.getCell(25).value = rec.statusLangka || '-';
    row.getCell(26).value = rec.saranBufferLangka || 0;

    for (let c = 1; c <= 26; c++) {
      const cell = row.getCell(c);
      cell.font = (c >= 12 && c <= 18) || c === 7 ? FONT_MUTED : FONT_BASE;
      cell.fill = zebraFill;
      cell.border = makeBorder({ leftDivider: c === 8 || c === 12 || c === 19 || c === 25 });
      cell.alignment = {
        vertical: 'middle',
        horizontal:
          c === 1 || c === 5 || c === 6 || c === 7 || c === 11 || c === 18 || c === 19 || c === 23 || c === 25
            ? 'center'
            : [8, 9, 10, 12, 13, 14, 15, 16, 17, 20, 21, 22, 26].includes(c)
              ? 'right'
              : 'left',
      };
    }

    // Highlight input columns
    row.getCell(1).fill = FILL_INPUT;
    row.getCell(9).fill = FILL_INPUT;
    row.getCell(9).font = FONT_BOLD;
    if (rec.saranBeli > 0) row.getCell(8).font = FONT_BOLD;

    // Highlight UNGU khusus bila ada surplus aman di cabang lain (opsi tarik antar-cabang sebelum PO!)
    if (rec.rebalance) {
      row.getCell(8).fill = FILL_REBALANCE;
      row.getCell(8).font = FONT_REBALANCE;
      row.getCell(18).fill = FILL_REBALANCE;
      row.getCell(18).font = FONT_REBALANCE;
    }

    // Number formatting (0 tampil "-" agar bersih di-scanning)
    for (const c of [8, 9, 11, 12, 13, 14, 15, 16, 21, 26]) row.getCell(c).numFmt = NUM_FMT_QTY_DASH;
    for (const c of [10, 22]) row.getCell(c).numFmt = NUM_FMT_RP_DASH;
    row.getCell(17).numFmt = NUM_FMT_DEC1_DASH;
    row.getCell(20).numFmt = NUM_FMT_DEC2_DASH;

    // Highlight Status Langka & Saran Buffer (advisory)
    if (rec.statusLangka) {
      row.getCell(25).fill = /KRITIS|EX-LARIS/i.test(rec.statusLangka) ? FILL_P1 : FILL_P2;
      row.getCell(25).font = /KRITIS|EX-LARIS/i.test(rec.statusLangka) ? FONT_DANGER : FONT_WARN;
    }
    if ((rec.saranBufferLangka || 0) > 0) {
      row.getCell(26).fill = FILL_P2;
      row.getCell(26).font = FONT_WARN;
    }

    // Semantic highlights
    const ps = priorityBadgeStyle(rec.prioritas);
    if (ps.fill) row.getCell(2).fill = ps.fill;
    row.getCell(2).font = ps.font;

    const kgStyle = kelasGerakBadgeStyle(rec.kelasGerak);
    if (kgStyle.fill) row.getCell(5).fill = kgStyle.fill;
    row.getCell(5).font = kgStyle.font;

    const lcStyle = lifecycleBadgeStyle(rec.deviceLifecycle);
    if (lcStyle.fill) row.getCell(6).fill = lcStyle.fill;
    row.getCell(6).font = lcStyle.font;

    if (rec.lostSales > 0) {
      row.getCell(11).fill = FILL_P1;
      row.getCell(11).font = FONT_DANGER;
    }
    if (rec.totalStokCab <= 0 && rec.totalKeluar >= batasLaris) {
      row.getCell(14).font = FONT_DANGER;
    }
  });

  ws.columns = [
    { width: 9 }, // A: Pilih (Y)
    { width: 22 }, // B: Prioritas
    { width: isNonGrup ? 14 : 34 }, // C: Nama Grup / Kode Item
    { width: isNonGrup ? 36 : 18 }, // D: Jenis / Nama Item
    { width: 12 }, // E: Kelas Gerak (FAST / MEDIUM / SLOW)
    { width: 15 }, // F: Fase HP
    { width: 22 }, // G: Stok Per Cab (BJ/BS/SR/UT)
    { width: 11 }, // H: Saran Beli
    { width: 10 }, // I: Qty Beli
    { width: 15 }, // J: Est. Total (Rp)
    { width: 10 }, // K: Lost Sales
    { width: 11 }, // L: Jual (90H)
    { width: 11 }, // M: SM (Target)
    { width: 10 }, // N: Stok Cab
    { width: 9 }, // O: Stok GD
    { width: 9 }, // P: PO Jalan
    { width: 10 }, // Q: Cover (H)
    { width: 18 }, // R: Opsi TF Cabang
    { width: 10, hidden: true }, // S: Cab. Butuh
    { width: 10, hidden: true }, // T: Jual/Hari
    { width: 12, hidden: true }, // U: Total Kebutuhan
    { width: 13, hidden: true }, // V: Est. Harga
    { width: 10, hidden: true }, // W: Tahun Rilis
    { width: 8, hidden: true }, // X: _PickIdx
    { width: 22 }, // Y: Status Langka (advisory)
    { width: 12 }, // Z: Saran Buffer (advisory)
  ];

  ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: lastRow, column: 26 } };
  applyYesDropdownValidation(ws, 'A', dataStartRow, lastRow);
  applyPickedRowHighlightCF(ws, 'A', dataStartRow, lastRow, 'R');
  applyPrintSetup(ws, { orientation: 'landscape', fitToWidth: 1, fitToHeight: 0, printTitlesRow: '1:4' });
  return lastRow;
}

function writeKerjaEstafetSheet(wb, { grupLastRow, nonGrupLastRow, hasNonGrup, budget, maxSlots = 250 }) {
  const ws = wb.addWorksheet('3_Kerja_PO_Estafet', { views: [{ state: 'frozen', xSplit: 2, ySplit: 4 }] });
  const dataStartRow = 5;
  const lastRow = dataStartRow + maxSlots - 1;
  const gRef = `'1_Hasil_PO_Grup'`;
  const ngRef = `'2_Hasil_PO_NonGrup'`;

  ws.getCell('A1').value =
    'OTOMATIS HANYA MENAMPILKAN ITEM BERTANDA "Y" DI SHEET 1 (sudah membawa Qty Beli override Anda). Tinggal isi Sup 1-3 & Deal!';
  ws.mergeCells('A1:S1');

  ws.getCell('A2').value = 'Budget Total:';
  ws.mergeCells('A2:B2');
  ws.getCell('C2').value = { formula: `${gRef}!C2`, result: budget };
  ws.mergeCells('C2:D2');
  ws.getCell('C2').numFmt = NUM_FMT_QTY;
  ws.getCell('E2').value = 'Total PO (Rp):';
  ws.mergeCells('E2:F2');
  ws.getCell('G2').value = { formula: `SUM(H${dataStartRow}:H${lastRow})`, result: 0 };
  ws.mergeCells('G2:H2');
  ws.getCell('G2').numFmt = NUM_FMT_QTY;
  ws.getCell('I2').value = 'Sisa Budget:';
  ws.getCell('J2').value = { formula: 'C2-G2', result: budget };
  ws.mergeCells('J2:K2');
  ws.getCell('J2').numFmt = NUM_FMT_QTY;
  ws.getCell('L2').value = { formula: 'IF(J2<0,"OVER BUDGET!","BUDGET AMAN")', result: 'BUDGET AMAN' };
  ws.mergeCells('L2:M2');
  ws.getCell('N2').value = 'Grup (Y):';
  ws.getCell('O2').value = { formula: `COUNTIF(${gRef}!$A$5:$A$${grupLastRow},"*Y*")`, result: 0 };
  ws.getCell('P2').value = 'Non-Grup (Y):';
  ws.mergeCells('P2:Q2');
  ws.getCell('R2').value = hasNonGrup
    ? { formula: `COUNTIF(${ngRef}!$A$5:$A$${nonGrupLastRow},"*Y*")`, result: 0 }
    : 0;
  ws.getCell('S2').value = { formula: `O2+R2`, result: 0 };

  for (const rNum of [1, 2]) {
    const row = ws.getRow(rNum);
    row.height = 21;
    for (let c = 1; c <= 19; c++) {
      const cell = row.getCell(c);
      cell.fill = FILL_PARAM;
      cell.font = FONT_BOLD;
      cell.alignment = { vertical: 'middle' };
      cell.border = BORDER_THIN;
    }
  }
  ws.getCell('A1').font = FONT_SUBTITLE;
  ws.getCell('L2').alignment = { horizontal: 'center', vertical: 'middle' };
  applyBudgetStatusCF(ws, 'L2:M2');

  // Row 3: Grouped section header
  const gRow = ws.getRow(3);
  gRow.height = 19;
  const groups3 = [
    { from: 1, to: 4, label: 'ITEM TERPILIH (AUTO)', fill: FILL_NAVY },
    { from: 5, to: 9, label: 'RINGKASAN ORDER', fill: FILL_EMERALD },
    { from: 10, to: 12, label: 'SUPPLIER 1', fill: FILL_BLUE },
    { from: 13, to: 15, label: 'SUPPLIER 2', fill: FILL_AMBER_DARK },
    { from: 16, to: 19, label: 'SUPPLIER 3 & STATUS', fill: FILL_SLATE },
  ];
  for (const g of groups3) {
    ws.mergeCells(3, g.from, 3, g.to);
    for (let c = g.from; c <= g.to; c++) {
      const cell = gRow.getCell(c);
      cell.fill = g.fill;
      cell.font = FONT_SUBHDR;
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.border = makeBorder({ leftDivider: c === g.from && c > 1 });
    }
    gRow.getCell(g.from).value = g.label;
  }

  const headers = [
    'Tipe',
    'Nama Grup / Kode Item',
    'Jenis / Nama Item',
    'Prioritas',
    'Saran Beli',
    'Est. Harga',
    'Qty Final',
    'Est. Total (Rp)',
    'Total Deal',
    'Sup 1',
    'Deal 1',
    'Sisa 1',
    'Sup 2',
    'Deal 2',
    'Sisa 2',
    'Sup 3',
    'Deal 3',
    'Sisa Akhir',
    'Status Estafet',
  ];
  const hRow = ws.getRow(4);
  hRow.height = 24;
  headers.forEach((h, idx) => {
    const c = idx + 1;
    const cell = hRow.getCell(c);
    cell.value = h;
    cell.fill = c <= 4 ? FILL_NAVY : c <= 9 ? FILL_EMERALD : c <= 12 ? FILL_BLUE : c <= 15 ? FILL_AMBER_DARK : FILL_SLATE;
    cell.font = FONT_HDR;
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = makeBorder({ leftDivider: [5, 10, 13, 16].includes(c) });
  });

  // Referensi ke kolom Sheet 1 (data mulai Row 5, _PickIdx di kolom X, Est Harga di kolom V, Saran Beli di H, Qty Beli di I)
  const gPickRaw = (col, k) =>
    `INDEX(${gRef}!$${col}$5:$${col}$${grupLastRow},MATCH(${k},${gRef}!$X$5:$X$${grupLastRow},0))`;
  const ngPickRaw = (col, k) =>
    `INDEX(${ngRef}!$${col}$5:$${col}$${nonGrupLastRow},MATCH(${k}-$O$2,${ngRef}!$X$5:$X$${nonGrupLastRow},0))`;

  const gPick = (col, k) => `IFERROR(${gPickRaw(col, k)},"")`;
  const ngPick = (col, k) => (hasNonGrup ? `IFERROR(${ngPickRaw(col, k)},"")` : `""`);
  const gPickNum = (col, k) => `IFERROR(N(${gPickRaw(col, k)}),0)`;
  const ngPickNum = (col, k) => (hasNonGrup ? `IFERROR(N(${ngPickRaw(col, k)}),0)` : `0`);

  const gPickQty = (k) =>
    `IFERROR(IF(ISBLANK(${gPickRaw('I', k)}),N(${gPickRaw('H', k)}),N(${gPickRaw('I', k)})),0)`;
  const ngPickQty = (k) =>
    hasNonGrup
      ? `IFERROR(IF(ISBLANK(${ngPickRaw('I', k)}),N(${ngPickRaw('H', k)}),N(${ngPickRaw('I', k)})),0)`
      : `0`;

  for (let k = 1; k <= maxSlots; k++) {
    const r = dataStartRow + k - 1;
    const row = ws.getRow(r);
    row.height = 20;
    const zebraFill = k % 2 === 0 ? FILL_ZEBRA : FILL_WHITE;

    row.getCell(1).value = {
      formula: hasNonGrup
        ? `IF(${k}<=$O$2,"GRUP",IF(${k}<=$O$2+$R$2,"NON-GRUP",""))`
        : `IF(${k}<=$O$2,"GRUP","")`,
      result: '',
    };
    row.getCell(2).value = {
      formula: `IF(A${r}="","",IF(A${r}="GRUP",${gPick('C', k)},${ngPick('C', k)}))`,
      result: '',
    };
    row.getCell(3).value = {
      formula: `IF(A${r}="","",IF(A${r}="GRUP",${gPick('D', k)},${ngPick('D', k)}))`,
      result: '',
    };
    row.getCell(4).value = {
      formula: `IF(A${r}="","",IF(A${r}="GRUP",${gPick('B', k)},${ngPick('B', k)}))`,
      result: '',
    };
    row.getCell(5).value = {
      formula: `IF(A${r}="","",IF(A${r}="GRUP",${gPickNum('H', k)},${ngPickNum('H', k)}))`,
      result: '',
    };
    row.getCell(6).value = {
      formula: `IF(A${r}="",0,IF(A${r}="GRUP",${gPickNum('V', k)},${ngPickNum('V', k)}))`,
      result: 0,
    };
    row.getCell(7).value = {
      formula: `IF(A${r}="","",IF(A${r}="GRUP",${gPickQty(k)},${ngPickQty(k)}))`,
      result: '',
    };
    row.getCell(8).value = { formula: `IF(A${r}="",0,IFERROR(N(G${r})*N(F${r}),0))`, result: 0 };
    row.getCell(9).value = { formula: `IF(A${r}="",0,SUM(K${r},N${r},Q${r}))`, result: 0 };
    row.getCell(10).value = ''; // Sup 1
    row.getCell(11).value = null; // Deal Sup 1
    row.getCell(12).value = { formula: `IF(A${r}="","",MAX(0,N(G${r})-N(K${r})))`, result: '' };
    row.getCell(13).value = ''; // Sup 2
    row.getCell(14).value = null; // Deal Sup 2
    row.getCell(15).value = { formula: `IF(A${r}="","",MAX(0,N(L${r})-N(N${r})))`, result: '' };
    row.getCell(16).value = ''; // Sup 3
    row.getCell(17).value = null; // Deal Sup 3
    row.getCell(18).value = { formula: `IF(A${r}="","",MAX(0,N(O${r})-N(Q${r})))`, result: '' };
    row.getCell(19).value = {
      formula: `IF(A${r}="","",IF(N(R${r})=0,"LENGKAP",IF(N(I${r})=0,"BELUM ORDER","MASIH KURANG")))`,
      result: '',
    };

    for (let c = 1; c <= 19; c++) {
      const cell = row.getCell(c);
      cell.font = FONT_BASE;
      cell.fill = zebraFill;
      cell.border = makeBorder({ leftDivider: [5, 10, 13, 16].includes(c) });
      cell.alignment = {
        vertical: 'middle',
        horizontal: c === 1 || c === 19 ? 'center' : [5, 6, 7, 8, 9, 11, 12, 14, 15, 17, 18].includes(c) ? 'right' : 'left',
      };
    }

    for (const c of [10, 11, 13, 14, 16, 17]) {
      row.getCell(c).fill = FILL_INPUT;
    }
    row.getCell(7).font = FONT_BOLD;
    for (const c of [5, 6, 7, 8, 9, 11, 12, 14, 15, 17, 18]) {
      row.getCell(c).numFmt = NUM_FMT_QTY_DASH;
    }
  }

  ws.columns = [
    { width: 10 }, // A: Tipe
    { width: 32 }, // B: Nama Grup / Kode
    { width: 20 }, // C: Jenis / Nama Item
    { width: 22 }, // D: Prioritas
    { width: 10 }, // E: Saran Beli
    { width: 13 }, // F: Est Harga
    { width: 11 }, // G: Qty Final
    { width: 15 }, // H: Est Total Final
    { width: 10 }, // I: Total Deal
    { width: 15 }, // J: Sup 1
    { width: 9 }, // K: Deal Sup 1
    { width: 8 }, // L: Sisa 1
    { width: 15 }, // M: Sup 2
    { width: 9 }, // N: Deal Sup 2
    { width: 8 }, // O: Sisa 2
    { width: 15 }, // P: Sup 3
    { width: 9 }, // Q: Deal Sup 3
    { width: 10 }, // R: Sisa Akhir
    { width: 15 }, // S: Status Estafet
  ];
  ws.autoFilter = { from: { row: 4, column: 1 }, to: { row: lastRow, column: 19 } };
  applyPrintSetup(ws, { orientation: 'landscape', fitToWidth: 1, fitToHeight: 0, printTitlesRow: '1:4' });
  return lastRow;
}

function writeRekapAndAuditSheet(wb, { kerjaLastRow, knownSuppliers, grupRows, nonGrupRows, audit }) {
  const ws = wb.addWorksheet('4_Rekap_Supplier_Audit', { views: [{ state: 'frozen', ySplit: 3 }] });

  ws.getCell('A1').value =
    'Otomatis menjumlahkan Deal dari Sheet 3_Kerja_PO_Estafet lintas Sup 1 + Sup 2 + Sup 3. Ketik nama supplier di kolom A.';
  ws.mergeCells('A1:D1');
  ws.getCell('A1').font = FONT_SUBTITLE;

  const headers = ['Nama Supplier', 'Jumlah Baris Deal', 'Total Qty Deal', 'Total Estimasi Budget (Rp)'];
  const hRow = ws.getRow(3);
  hRow.height = 24;
  headers.forEach((h, idx) => {
    const cell = hRow.getCell(idx + 1);
    cell.value = h;
    cell.fill = FILL_NAVY;
    cell.font = FONT_HDR;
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
    const zebraFill = i % 2 === 1 ? FILL_ZEBRA : FILL_WHITE;
    row.getCell(1).value = supList[i] || '';
    row.getCell(2).value = {
      formula:
        `IF(A${r}="","",COUNTIF(${kRef}!$J$5:$J$${kerjaLastRow},A${r})+` +
        `COUNTIF(${kRef}!$M$5:$M$${kerjaLastRow},A${r})+` +
        `COUNTIF(${kRef}!$P$5:$P$${kerjaLastRow},A${r}))`,
      result: '',
    };
    row.getCell(3).value = {
      formula:
        `IF(A${r}="","",SUMIF(${kRef}!$J$5:$J$${kerjaLastRow},A${r},${kRef}!$K$5:$K$${kerjaLastRow})+` +
        `SUMIF(${kRef}!$M$5:$M$${kerjaLastRow},A${r},${kRef}!$N$5:$N$${kerjaLastRow})+` +
        `SUMIF(${kRef}!$P$5:$P$${kerjaLastRow},A${r},${kRef}!$Q$5:$Q$${kerjaLastRow}))`,
      result: '',
    };
    row.getCell(4).value = {
      formula:
        `IF(A${r}="","",SUMPRODUCT((${kRef}!$J$5:$J$${kerjaLastRow}=A${r})*(${kRef}!$K$5:$K$${kerjaLastRow})*(${kRef}!$F$5:$F$${kerjaLastRow}))+` +
        `SUMPRODUCT((${kRef}!$M$5:$M$${kerjaLastRow}=A${r})*(${kRef}!$N$5:$N$${kerjaLastRow})*(${kRef}!$F$5:$F$${kerjaLastRow}))+` +
        `SUMPRODUCT((${kRef}!$P$5:$P$${kerjaLastRow}=A${r})*(${kRef}!$Q$5:$Q$${kerjaLastRow})*(${kRef}!$F$5:$F$${kerjaLastRow})))`,
      result: '',
    };
    for (let c = 1; c <= 4; c++) {
      const cell = row.getCell(c);
      cell.font = FONT_BASE;
      cell.fill = c === 1 ? FILL_INPUT : zebraFill;
      cell.border = BORDER_THIN;
      if (c >= 2) {
        cell.numFmt = NUM_FMT_QTY_DASH;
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
  auditHeader.height = 22;
  ['Sumber', 'File Terdeteksi', 'Tanggal Modifikasi', 'Status / Catatan'].forEach((h, idx) => {
    const cell = auditHeader.getCell(idx + 1);
    cell.value = h;
    cell.fill = FILL_NAVY;
    cell.font = FONT_HDR;
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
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
      audit.masterPath ? 'Dipakai untuk lookup Kode Item -> Nama Grup & Fallback HPP' : 'Tidak tersedia',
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
      audit.salesFile ? 'NET SALES PER CABANG (Jual - Retur)' : 'MUTASI KELUAR (PO Khusus Grup)',
      '-',
      audit.salesFile
        ? '100% bebas noise Transfer antar-cabang & Retur Pembelian; anti-masking overstock'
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

  auditRows.forEach((vals, idx) => {
    const row = ws.getRow(cur++);
    row.height = 20;
    const isWarn = String(vals[3] || '').includes('PERINGATAN');
    vals.forEach((v, cIdx) => {
      const cell = row.getCell(cIdx + 1);
      cell.value = v;
      cell.font = isWarn && cIdx === 3 ? FONT_DANGER : FONT_BASE;
      cell.fill = isWarn && cIdx === 3 ? FILL_P1 : idx % 2 === 1 ? FILL_ZEBRA : FILL_WHITE;
      cell.border = BORDER_THIN;
    });
  });

  ws.columns = [{ width: 24 }, { width: 44 }, { width: 22 }, { width: 46 }];
  applyPrintSetup(ws, { orientation: 'landscape', fitToWidth: 1, fitToHeight: 0, printTitlesRow: '1:3' });
}

function writeRebalancingSheet(wb, grupRows, nonGrupRows) {
  const candidates = [
    ...grupRows.filter((r) => r.rebalance).map((r) => ({ ...r, tipe: 'GRUP' })),
    ...nonGrupRows.filter((r) => r.rebalance).map((r) => ({ ...r, tipe: 'NON-GRUP' })),
  ].sort((a, b) => b.rebalance.hematBudget - a.rebalance.hematBudget || b.rebalance.saranTf - a.rebalance.saranTf);

  const ws = wb.addWorksheet('5_Saran_TF_Antar_Cabang', {
    views: [{ state: 'frozen', xSplit: 2, ySplit: 3 }],
    properties: { tabColor: { argb: 'FF6D28D9' } },
  });

  const totalSaranTf = candidates.reduce((s, r) => s + r.rebalance.saranTf, 0);
  const totalHemat = candidates.reduce((s, r) => s + r.rebalance.hematBudget, 0);

  ws.getCell('A1').value =
    `SARAN REBALANCING / TRANSFER ANTAR-CABANG — ${candidates.length} Item | Total ${totalSaranTf} pcs | Potensi Hemat Budget PO: Rp ${totalHemat.toLocaleString('id-ID')}`;
  ws.mergeCells('A1:J1');
  ws.getCell('A1').font = FONT_TITLE;
  ws.getRow(1).height = 24;

  ws.getCell('A2').value =
    'Hanya menampilkan item yang punya Surplus Aman di cabang lain (sisa >= 1.5x SM & SM+2). Tarik dari cabang pengirim sebelum membeli ke supplier!';
  ws.mergeCells('A2:J2');
  ws.getCell('A2').font = FONT_SUBTITLE;
  ws.getRow(2).height = 18;

  const headers = [
    'No',
    'Nama Grup / Item',
    'Jenis',
    'Prioritas',
    'Cabang Pengirim (Surplus Aman)',
    'Cabang Penerima (Butuh)',
    'Saran Qty TF',
    'Saran Beli PO',
    'Est. Harga',
    'Potensi Hemat PO (Rp)',
  ];
  const hRow = ws.getRow(3);
  hRow.height = 24;
  headers.forEach((h, idx) => {
    const cell = hRow.getCell(idx + 1);
    cell.value = h;
    cell.fill = FILL_PURPLE;
    cell.font = FONT_HDR;
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = BORDER_THIN;
  });

  candidates.forEach((rec, idx) => {
    const r = 4 + idx;
    const row = ws.getRow(r);
    row.height = 20;
    const zebraFill = idx % 2 === 1 ? FILL_ZEBRA : FILL_WHITE;

    row.getCell(1).value = idx + 1;
    row.getCell(2).value = rec.key;
    row.getCell(3).value = rec.subLabel;
    row.getCell(4).value = rec.prioritas;
    row.getCell(5).value = rec.rebalance.donorDetail;
    row.getCell(6).value = rec.rebalance.recvDetail;
    row.getCell(7).value = rec.rebalance.saranTf;
    row.getCell(8).value = rec.saranBeli;
    row.getCell(9).value = rec.estHargaSatuan;
    row.getCell(10).value = { formula: `G${r}*I${r}`, result: rec.rebalance.hematBudget };

    for (let c = 1; c <= 10; c++) {
      const cell = row.getCell(c);
      cell.font = FONT_BASE;
      cell.fill = zebraFill;
      cell.border = BORDER_THIN;
      cell.alignment = {
        vertical: 'middle',
        horizontal: c === 1 ? 'center' : c >= 7 ? 'right' : 'left',
      };
    }

    const ps = priorityBadgeStyle(rec.prioritas);
    if (ps.fill) row.getCell(4).fill = ps.fill;
    row.getCell(4).font = ps.font;

    row.getCell(7).fill = FILL_REBALANCE;
    row.getCell(7).font = FONT_REBALANCE;
    for (const c of [7, 8, 9, 10]) row.getCell(c).numFmt = NUM_FMT_QTY_DASH;
  });

  const lastDataRow = Math.max(4, candidates.length + 3);
  if (candidates.length > 0) {
    const totRow = ws.getRow(lastDataRow + 1);
    totRow.height = 22;
    totRow.getCell(2).value = 'TOTAL POTENSI REBALANCING';
    totRow.getCell(7).value = { formula: `SUM(G4:G${lastDataRow})`, result: totalSaranTf };
    totRow.getCell(10).value = { formula: `SUM(J4:J${lastDataRow})`, result: totalHemat };
    for (let c = 1; c <= 10; c++) {
      const cell = totRow.getCell(c);
      cell.fill = FILL_TOTAL;
      cell.font = FONT_BOLD;
      cell.border = BORDER_THIN;
      if (c >= 7) {
        cell.numFmt = NUM_FMT_QTY_DASH;
        cell.alignment = { horizontal: 'right', vertical: 'middle' };
      }
    }
  }

  ws.columns = [
    { width: 6 },  // A: No
    { width: 34 }, // B: Nama Grup
    { width: 18 }, // C: Jenis
    { width: 22 }, // D: Prioritas
    { width: 38 }, // E: Pengirim
    { width: 34 }, // F: Penerima
    { width: 13 }, // G: Saran Qty TF
    { width: 13 }, // H: Saran Beli PO
    { width: 13 }, // I: Est Harga
    { width: 18 }, // J: Potensi Hemat
  ];
  ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: lastDataRow, column: 10 } };
  applyPrintSetup(ws, { orientation: 'landscape', fitToWidth: 1, fitToHeight: 0, printTitlesRow: '1:3' });
  return { count: candidates.length, totalSaranTf, totalHemat };
}

function writeBranchDetailSheet(wb, grupRows) {
  const ws = wb.addWorksheet('6_Detail_Per_Cabang', { views: [{ state: 'frozen', xSplit: 3, ySplit: 3 }] });
  ws.getCell('A1').value = 'RINCIAN PENJUALAN (90H) & STOK PER CABANG (TSBJ, TSBS, TSSR, UTM)';
  ws.getCell('A1').font = FONT_TITLE;
  ws.mergeCells('A1:L1');
  ws.getCell('A2').value =
    'Catatan: Tanda "✓" pada kolom Stok berarti cabang tersebut TIDAK masuk daftar butuh PO (stoknya sudah aman >= SM).';
  ws.getCell('A2').font = FONT_SUBTITLE;
  ws.mergeCells('A2:L2');

  const headers = [
    'Prioritas',
    'Nama Grup',
    'Saran Beli',
    'Jual 90H',
    'Jual BJ',
    'Stok BJ',
    'Jual BS',
    'Stok BS',
    'Jual SR',
    'Stok SR',
    'Jual UT',
    'Stok UT',
  ];
  const hRow = ws.getRow(3);
  hRow.height = 22;
  headers.forEach((h, i) => {
    const c = i + 1;
    const cell = hRow.getCell(c);
    cell.value = h;
    cell.fill = c <= 4 ? FILL_NAVY : FILL_SLATE;
    cell.font = FONT_HDR;
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = makeBorder({ leftDivider: [5, 7, 9, 11].includes(c) });
  });

  grupRows.forEach((rec, idx) => {
    const row = ws.getRow(idx + 4);
    row.height = 19;
    const zebra = idx % 2 === 1 ? FILL_ZEBRA : FILL_WHITE;
    const bb = rec.branchBreakdown || {};
    const stVal = (br) => (bb[br] && bb[br].inPo ? bb[br].stock ?? 0 : '✓');
    const slVal = (br) => (bb[br] ? bb[br].sales || 0 : 0);

    const vals = [
      rec.prioritas,
      rec.key,
      rec.saranBeli,
      rec.totalKeluar,
      slVal('TSBJ'),
      stVal('TSBJ'),
      slVal('TSBS'),
      stVal('TSBS'),
      slVal('TSSR'),
      stVal('TSSR'),
      slVal('UTM'),
      stVal('UTM'),
    ];
    vals.forEach((v, i) => {
      const c = i + 1;
      const cell = row.getCell(c);
      cell.value = v;
      cell.font = v === '✓' ? FONT_SUCCESS : FONT_BASE;
      cell.fill = zebra;
      cell.border = makeBorder({ leftDivider: [5, 7, 9, 11].includes(c) });
      if (c === 1 || v === '✓') {
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      } else if (c >= 3) {
        cell.alignment = { horizontal: 'right', vertical: 'middle' };
        cell.numFmt = NUM_FMT_QTY_DASH;
      } else {
        cell.alignment = { horizontal: 'left', vertical: 'middle' };
      }
    });
  });

  [22, 36, 11, 10, 9, 9, 9, 9, 9, 9, 9, 9].forEach((w, i) => {
    ws.getColumn(i + 1).width = w;
  });
  ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: Math.max(3, grupRows.length + 3), column: 12 } };
  applyPrintSetup(ws, { orientation: 'landscape', printTitlesRow: '1:3' });
}

async function main() {
  const args = parseArgs(process.argv);
  const dayPaths = args.dir ? resolveDayPaths(args.date) : ensureDayDirs(args.date);
  const inputDir = args.dir || dayPaths.inputDir;
  const rawOutPath = args.out || path.join(dayPaths.outputDirs.po, `02_PO_${args.date}.xlsx`);

  const {
    tsgdFile,
    outstandingPoFile,
    pendingOrderTxtFiles,
    salesFile,
    returFile,
    poGrupByBranch,
    poNonGrupByBranch,
    duplicateWarnings,
  } = await detectSourceFiles(inputDir);
  const masterPath = resolveDatasheetMaster({ inputDir, explicitPath: args.master });
  const lostSalesFiles = detectLostSalesFiles({
    explicitPath: args.lostSales,
    opsRoot: dayPaths.opsRoot,
    targetDateStr: args.date,
    windowDays: args.lostSalesDays,
    inputDir,
  });

  const salesPeriod = salesFile ? evaluatePeriodGuard(salesFile.periodeText, args.periode, args.date) : null;
  const returPeriod = returFile ? evaluatePeriodGuard(returFile.periodeText, args.periode, args.date) : null;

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

  const masterMeta = await loadDatasheetMeta(masterPath);
  const hppMaps = buildHppMaps(masterMeta);
  const tsgdData = await readStokTsgd(tsgdFile?.path);
  // Gabungkan lookup Kode Item -> Nama Grup: prioritas TSGD (live) lalu fallback Datasheet_Master
  const combinedMeta = new Map(masterMeta);
  for (const [kode, grup] of tsgdData.kodeToGrup.entries()) {
    const prev = combinedMeta.get(kode) || { nama: '', jenis: '', grup: '', hargaPokok: 0 };
    combinedMeta.set(kode, { ...prev, grup });
  }
  const combinedKodeToGrup = new Map();
  for (const [kode, meta] of combinedMeta.entries()) {
    if (meta.grup) combinedKodeToGrup.set(kode, meta.grup);
  }
  const poData = await readOutstandingPo(outstandingPoFile?.path, combinedKodeToGrup);
  const pendingOrderData = await readPendingFixOrderTxts(pendingOrderTxtFiles, dayPaths.opsRoot);
  for (const [grup, qty] of pendingOrderData.byGrup.entries()) {
    poData.byGrup.set(grup, (poData.byGrup.get(grup) || 0) + qty);
  }
  if (pendingOrderTxtFiles.length > 0) {
    console.log(
      `  Pending Order  : ${pendingOrderTxtFiles.map((f) => f.name).join(', ')} -> ${pendingOrderData.matchedCount} grup (${pendingOrderData.totalQty} pcs) dipotong sebagai PO Berjalan`
    );
  }

  let lostSalesMap = new Map();
  let usedBacklogSingleSource = false;
  // Single Source of Truth: jika _master/Lost_Sales_Backlog.xlsx ada (dan user tidak override --lost-sales),
  // baca HANYA item aktif butuh beli (Belum Order/Parsial/Langka) agar item Selesai/Siap Transfer tidak gentayangan 14H.
  if (!args.lostSales) {
    try {
      const lsBacklog = await readLostSalesBacklogWorkbook(resolveLostSalesBacklogPath());
      if (lsBacklog.exists) {
        lostSalesMap = buildActiveLostSalesMapForPo(lsBacklog.backlog);
        usedBacklogSingleSource = true;
        console.log(
          `  LS Backlog     : Single Source aktif (${lostSalesMap.size} grup Belum Order/Parsial/Langka; item Selesai/Siap Transfer disaring)`
        );
      }
    } catch {
      // Fallback ke rolling 14H di bawah bila backlog tidak terbaca
    }
  }
  if (!usedBacklogSingleSource) {
    lostSalesMap = await readLostSalesFreq(lostSalesFiles.map((f) => f.path));
  }
  const salesData = await readSalesDetailed(salesFile?.path, combinedMeta);
  const returData = await readReturDetailed(returFile?.path, combinedMeta);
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

  if (salesFile) {
    const gudangCheck = checkSalesPerGudangFormat(salesData.hasGudangHeaders, salesFile.name);
    if (!gudangCheck.ok) guardErrors.push(gudangCheck.message);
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

  const params = {
    periode: args.periode,
    sm: args.sm,
    smFast: args.smFast,
    smMed: args.smMed,
    smSlow: args.smSlow,
    batasLaris: args.batasLaris,
  };
  const grupRows = buildRows(
    grupAgg,
    tsgdData.byGrup,
    poData.byGrup,
    lostSalesMap,
    {
      salesByBranchMap: salesData.byBranchGrup,
      salesMap: salesData.byGrup,
      returMap: returData.byGrup,
      hppMap: hppMaps.byGrup,
      useNetSales,
    },
    params
  );
  const nonGrupRows = buildRows(
    nonGrupAgg,
    tsgdData.byKode,
    poData.byKode,
    lostSalesMap,
    {
      salesByBranchMap: salesData.byBranchKode,
      salesMap: salesData.byKode,
      returMap: returData.byKode,
      hppMap: hppMaps.byKode,
      useNetSales,
    },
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

  // Enrich PO Grup dengan Buku Barang Langka (_master/Barang_Langka.xlsx) — advisory + tarik EX-LARIS
  try {
    const langkaData = await readBarangLangkaWorkbook(resolveBarangLangkaPath());
    if (langkaData.exists && langkaData.rekap.length > 0) {
      const langkaLookup = buildLangkaLookupForPo(langkaData.rekap);
      const { matchedCount, exLarisPulled } = enrichRowsWithLangka(grupRows, langkaLookup, {
        hppMap: hppMaps.byGrup,
        deviceMaster,
      });
      if (matchedCount > 0) {
        console.log(
          `  Barang Langka  : ${matchedCount} grup ditandai di 02_PO (termasuk ${exLarisPulled} EX-LARIS ditarik kembali)`
        );
      }
    }
  } catch {
    // Opsional: jangan blokir generate PO jika Barang_Langka belum ada
  }

  // Enrich PO Grup dengan Sinyal 04_Supplier hari ini (Ready di Supplier + Tes Stok Barang Baru)
  let supplierSignals = { filesUsed: [], readyByItem: new Map(), readyByGrup: new Map(), cobaBeliItems: [] };
  try {
    const namaToGrup = new Map();
    for (const info of masterByKode.values()) {
      const nm = String(info.namaItem || '').trim().toUpperCase();
      const gr = String(info.grup || '').trim().toUpperCase();
      if (nm && gr) namaToGrup.set(nm, gr);
    }
    supplierSignals = await readSupplierDaySignals(dayPaths, namaToGrup);
    let readyTaggedCount = 0;
    if (supplierSignals.readyByGrup.size > 0) {
      for (const r of grupRows) {
        const sups = supplierSignals.readyByGrup.get(String(r.key || '').trim().toUpperCase());
        if (sups && sups.size > 0) {
          const readyTag = `Ready: ${[...sups].join(', ')}`;
          r.langkaStatus = r.langkaStatus ? `${r.langkaStatus} | ${readyTag}` : readyTag;
          readyTaggedCount++;
        }
      }
    }
    if (supplierSignals.filesUsed.length > 0) {
      console.log(
        `  Sinyal Supplier: ${supplierSignals.filesUsed.map((f) => f.supplier).join(', ')} ` +
          `(${readyTaggedCount} grup Ready hari ini, ${supplierSignals.cobaBeliItems.length} item Tes Stok Barang Baru)`
      );
    }
  } catch {
    // Opsional: jangan blokir generate PO jika 04_supplier belum ada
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

  const rebalSummary = writeRebalancingSheet(wb, grupRows, nonGrupRows);
  writeBranchDetailSheet(wb, grupRows);

  // Sheet 7 (Opsional): Tes Stok Barang Baru dari baris Pilih (Y) + Qty Coba Beli > 0 di 04_Supplier
  if (supplierSignals.cobaBeliItems.length > 0) {
    const wsNew = wb.addWorksheet('7_Tes_Stok_Barang_Baru', {
      views: [{ state: 'frozen', xSplit: 2, ySplit: 3 }],
    });
    wsNew.getCell('A1').value =
      'TES STOK BARANG BARU (Dari Pilih "Y" + Qty Coba Beli di 04_Supplier) — Terpisah dari FSN Reguler, otomatis ikut ketoko rfq!';
    wsNew.getCell('A1').font = FONT_TITLE;
    wsNew.mergeCells('A1:J1');
    wsNew.getRow(1).height = 22;

    wsNew.getCell('A2').value = `Total: ${supplierSignals.cobaBeliItems.length} item baru (${supplierSignals.cobaBeliItems.reduce((s, x) => s + x.qtyCobaBeli, 0)} pcs) — Ubah "Y" di Kolom A jika batal beli.`;
    wsNew.getCell('A2').font = FONT_SUBTITLE;
    wsNew.mergeCells('A2:J2');
    wsNew.getRow(2).height = 19;

    const hdrs = [
      'Pilih (Y)',
      'Supplier',
      'Saran Riset',
      'NamaItem',
      'Grup (Rak)',
      'Jenis',
      'Fase HP',
      'Qty Coba Beli',
      'Bukti Internal',
      'Keterangan',
    ];
    const widths = [11, 14, 15, 48, 42, 20, 12, 14, 34, 38];
    hdrs.forEach((h, idx) => {
      wsNew.getColumn(idx + 1).width = widths[idx];
      const cell = wsNew.getRow(3).getCell(idx + 1);
      cell.value = h;
      cell.fill = FILL_HEADER;
      cell.font = FONT_HEADER;
      cell.border = BORDER_THIN;
      cell.alignment = { vertical: 'middle', horizontal: idx === 0 || idx === 7 ? 'center' : 'left' };
    });
    wsNew.getRow(3).height = 24;

    supplierSignals.cobaBeliItems.forEach((it, idx) => {
      const rNum = idx + 4;
      const row = wsNew.getRow(rNum);
      const vals = [
        'Y',
        it.supplier,
        it.saranRiset || 'TES STOK',
        it.namaItem,
        it.grupRak,
        it.jenis,
        it.faseHp || '-',
        it.qtyCobaBeli,
        it.buktiInternal || '-',
        it.keterangan || '',
      ];
      vals.forEach((v, cIdx) => {
        const cell = row.getCell(cIdx + 1);
        cell.value = v;
        cell.font = cIdx === 0 || cIdx === 7 ? FONT_BOLD : FONT_BODY;
        cell.border = BORDER_THIN;
        cell.alignment = { vertical: 'middle', horizontal: cIdx === 0 || cIdx === 2 || cIdx === 6 || cIdx === 7 ? 'center' : 'left' };
        if (cIdx === 0 || cIdx === 7) cell.fill = FILL_INPUT;
      });
      row.height = 20;
    });
    const lastNewRow = Math.max(4, supplierSignals.cobaBeliItems.length + 3);
    applyYesDropdownValidation(wsNew, 'A', 4, lastNewRow);
    applyPickedRowHighlightCF(wsNew, 'A', 4, lastNewRow, 'J');
    applyPrintSetup(wsNew, { orientation: 'landscape', fitToWidth: 1, fitToHeight: 0, printTitlesRow: '1:3' });
  }

  const outPath = await writeWorkbookAtomically(wb, rawOutPath, { overwrite: args.overwrite });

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
  if (rebalSummary.count > 0) {
    console.log(
      `  Opsi TF Cabang : ${rebalSummary.count} item (${rebalSummary.totalSaranTf} pcs) -> Potensi Hemat PO Rp ${rebalSummary.totalHemat.toLocaleString('id-ID')} (lihat Sheet 5)`
    );
  }
  console.log(`  Output File    : ${outPath}`);
}

const isCli = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);
if (isCli) {
  main().catch((err) => {
    console.error('ERROR:', err.message);
    process.exit(1);
  });
}
