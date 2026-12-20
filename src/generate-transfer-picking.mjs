#!/usr/bin/env node
/**
 * Opsi B: 1-Click Transfer Picking Generator — 2-Pass Group-Level Allocation
 *
 * Terintegrasi penuh dengan standar Ketoko_Ops:
 *   - Input default : ~/Downloads/Ketoko_Ops/<YYYY-MM-DD>/input/
 *   - Output default: ~/Downloads/Ketoko_Ops/<YYYY-MM-DD>/output/01_transfer/01_Transfer_<YYYY-MM-DD>.xlsx
 *   - Auto-arsip    : versi sebelumnya otomatis pindah ke output/_history/ (kecuali --overwrite)
 *   - Guardrails    : fail-closed (kelengkapan 4 cabang, lupa Tampil stok Nol, period guard 90H, freshness)
 *   - Sumber 4 cabang: prioritas "Stok Dan Mutasi Grup*.xlsx" (stok penuh 4 cabang termasuk yang aman),
 *                      fallback otomatis ke "PO Khusus Grup*.xlsx"
 *   - Fallback Grup : jika kolom Nama Grup di "Stok Ready Gudang TSGD" kosong (seperti export 15/18 Des),
 *                      otomatis lookup dari Datasheet_Master.xlsx + peringatan audit
 *
 * Logika Alokasi 2 Tahap (Berbasis Nama Grup):
 *   - Pass 1 (Wajib)     : penuhi kekurangan SM Hari - Stok Cabang (rebutan: Stok 0 -> Butuh terbesar -> UT>SR>BS>BJ)
 *   - Pass 2 (Sweep Sisa): kosongkan sisa GD (default --sweep-all; opsi --push-max-days <N> atau --no-sweep)
 *                          1 pcs demi 1 pcs ke cabang aktif dengan Days-of-Supply terendah.
 *                          Barang baru (velocity 0 semua cabang) disebar merata (TES SEBAR (BARU)).
 *
 * Output Excel (3 sheet bersih, 2-row grouped header, kode 2 huruf, Landscape Fit-1-Page):
 *   1. 1_Alokasi_Per_Grup      : Analisa keputusan per Nama Grup (Pass 1 Wajib + Pass 2 Sweep -> Total Kirim)
 *   2. 2_Picking_Item_Ketoko   : Daftar ambil fisik & input Transfer Ketoko per Kode Item (urut Nama Produk A-Z)
 *   3. 3_Rekap_Cabang_&_Audit  : Ringkasan Wajib vs Sweep per cabang + log audit file & fallback
 */

import ExcelJS from 'exceljs';
import fs from 'fs';
import path from 'path';
import {
  ensureDayDirs,
  expandHome,
  getLocalDateStr,
  resolveDatasheetMaster,
  resolveDayPaths,
  resolveSafeOutputPath,
} from './ops-paths.mjs';
import {
  detectSalesAndReturFiles,
  evaluatePeriodGuard,
  loadDatasheetMeta,
  readSalesDetailed,
} from './sales-reader.mjs';
import {
  checkBranchCompleteness,
  checkFileFreshness,
  checkPeriodGuardStrict,
  checkZeroStockFilter,
  enforceGuards,
  selectNewestCandidate,
} from './input-guard.mjs';

const BRANCHES = ['TSBJ', 'TSBS', 'TSSR', 'UTM'];
const SHORT_LABEL = { TSBJ: 'BJ', TSBS: 'BS', TSSR: 'SR', UTM: 'UT' };
const PRIORITY_ORDER = ['UTM', 'TSSR', 'TSBS', 'TSBJ'];
const RACK_PREFIX_RE = /^(ETALASE|LEMARI|KERANJANG|STYROFOAM|RAK |RAM$|RAM |CHECKED|SUDAH SO|BO:|UTM:|TSBJ:|TSBS:|TSSR:|TSGD:)/i;

function parseArgs(argv) {
  const args = {
    date: getLocalDateStr(),
    dir: null,
    out: null,
    overwrite: false,
    force: false,
    strategy: 'fast-pick', // 'fast-pick' | 'cleanup'
    smDays: 9,
    sweepMode: 'all', // 'all' | 'cap' | 'none'
    pushMaxDays: null,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--date' && argv[i + 1]) args.date = argv[++i].trim();
    else if (a === '--dir' && argv[i + 1]) args.dir = path.resolve(expandHome(argv[++i]));
    else if (a === '--out' && argv[i + 1]) args.out = path.resolve(expandHome(argv[++i]));
    else if (a === '--overwrite') args.overwrite = true;
    else if (a === '--force') args.force = true;
    else if (a === '--strategy' && argv[i + 1]) args.strategy = argv[++i].trim();
    else if (a === '--sm' && argv[i + 1]) {
      const n = Number(argv[++i]);
      if (Number.isFinite(n) && n > 0) args.smDays = n;
    } else if (a === '--sweep-all') {
      args.sweepMode = 'all';
      args.pushMaxDays = null;
    } else if (a === '--no-sweep') {
      args.sweepMode = 'none';
      args.pushMaxDays = null;
    } else if (a === '--push-max-days' && argv[i + 1]) {
      const n = Number(argv[++i]);
      if (Number.isFinite(n) && n > 0) {
        args.sweepMode = 'cap';
        args.pushMaxDays = n;
      }
    }
  }
  return args;
}

function cellVal(cell) {
  let v = cell?.value;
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
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function cleanGrupCandidate(val) {
  const s = str(val);
  if (!s) return '';
  const head = s.includes('|') ? s.slice(0, s.indexOf('|')).trim() : s;
  if (!head || RACK_PREFIX_RE.test(head)) return '';
  return head;
}

function extractRakTsgd(rakFisik) {
  const s = str(rakFisik);
  if (!s) return '';
  const idx = s.toUpperCase().indexOf('TSGD:');
  if (idx === -1) return s;
  const sub = s.slice(idx);
  const sp = sub.indexOf(' ');
  return sp === -1 ? sub.slice(0, 20) : sub.slice(0, sp);
}

async function detectSourceFiles(dir) {
  const entries = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.xlsx') && !f.startsWith('.~lock.') && !f.startsWith('~$'))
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
  if (!tsgdFile) {
    throw new Error(`Tidak ditemukan file "Stok Ready Gudang TSGD*.xlsx" di ${dir}`);
  }
  if (tsgdRes.warning) duplicateWarnings.push(tsgdRes.warning);

  // Prioritaskan template baru "Stok Dan Mutasi Grup*.xlsx" (full snapshot termasuk stok aman).
  // Fallback ke "PO Khusus Grup*.xlsx" jika template baru belum dipakai.
  const fullCandidates = entries.filter((e) => /stok\s+(dan|&)\s+mutasi\s+grup/i.test(e.name));
  const legacyCandidates = entries.filter((e) => /po\s+khusus\s+grup/i.test(e.name));
  const isFullSnapshot = fullCandidates.length > 0;
  const branchCandidates = isFullSnapshot ? fullCandidates : legacyCandidates;
  const sourceLabel = isFullSnapshot ? 'Stok Dan Mutasi Grup' : 'PO Khusus Grup';

  const branchFiles = {};
  const branchDupCount = {};
  for (const cand of branchCandidates) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(cand.path);
    const ws = wb.worksheets[0];
    if (!ws || ws.rowCount < 2) continue;
    const branchCode = str(cellVal(ws.getRow(2).getCell(1))).toUpperCase();
    if (!BRANCHES.includes(branchCode)) continue;
    branchDupCount[branchCode] = (branchDupCount[branchCode] || 0) + 1;
    if (!branchFiles[branchCode]) {
      branchFiles[branchCode] = cand;
    }
  }
  for (const [br, cnt] of Object.entries(branchDupCount)) {
    if (cnt > 1) {
      duplicateWarnings.push(
        `Ditemukan ${cnt} file duplikat ${sourceLabel} cabang ${br} — otomatis pakai yang terbaru: ${branchFiles[br].name}`
      );
    }
  }

  if (Object.keys(branchFiles).length === 0) {
    throw new Error(
      `Tidak ditemukan file "Stok Dan Mutasi Grup*.xlsx" maupun "PO Khusus Grup*.xlsx" yang valid di ${dir}`
    );
  }

  return { tsgdFile, poByBranch: branchFiles, isFullSnapshot, sourceLabel, duplicateWarnings };
}

async function readBranchGrupFile(filePath, expectedBranch) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(filePath);
  const ws = wb.worksheets[0];
  const stocks = new Map(); // grup -> sisaStok
  const keluar = new Map(); // grup -> keluar 90H
  const qtyOrders = new Map(); // grup -> qtyOrder (dari rumus file)
  let totalRows = 0;
  let zeroStockRows = 0;
  let surplusRows = 0;

  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const cabang = str(cellVal(row.getCell(1))).toUpperCase();
    const grup = str(cellVal(row.getCell(2)));
    const keluar90 = num(cellVal(row.getCell(4)));
    const sisaStok = num(cellVal(row.getCell(6)));
    const qtyOrder = num(cellVal(row.getCell(7)));
    if (!grup || cabang !== expectedBranch) continue;

    totalRows++;
    if (sisaStok <= 0) zeroStockRows++;
    if (qtyOrder <= 0) surplusRows++;

    stocks.set(grup, (stocks.get(grup) || 0) + sisaStok);
    keluar.set(grup, (keluar.get(grup) || 0) + keluar90);
    if (qtyOrder > 0) qtyOrders.set(grup, (qtyOrders.get(grup) || 0) + qtyOrder);
  }
  return { stocks, keluar, qtyOrders, totalRows, zeroStockRows, surplusRows };
}

async function readStokTsgd(filePath, masterByKode = null) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(filePath);
  const ws = wb.worksheets[0];
  const items = [];
  let rawGrupCount = 0;
  let recoveredFromMaster = 0;
  let ungroupedCount = 0;

  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const kode = str(cellVal(row.getCell(1)));
    const nama = str(cellVal(row.getCell(2)));
    const jenis = str(cellVal(row.getCell(3)));
    const sat = str(cellVal(row.getCell(4)));
    let grup = str(cellVal(row.getCell(5)));
    const rakFisik = str(cellVal(row.getCell(6)));
    const ready = num(cellVal(row.getCell(7)));
    if (!kode || ready <= 0) continue;

    if (grup) {
      rawGrupCount++;
    } else if (masterByKode && masterByKode.has(kode)) {
      const recovered = cleanGrupCandidate(masterByKode.get(kode).grup);
      if (recovered) {
        grup = recovered;
        recoveredFromMaster++;
      } else {
        ungroupedCount++;
      }
    } else {
      ungroupedCount++;
    }

    items.push({
      kode,
      nama,
      jenis,
      sat,
      grup,
      rakFisik,
      rakTsgd: extractRakTsgd(rakFisik),
      ready,
    });
  }
  return {
    items,
    stats: { totalSku: items.length, rawGrupCount, recoveredFromMaster, ungroupedCount },
  };
}

function allocatePass1Wajib(pool, need, knownStock) {
  const wajib = { TSBJ: 0, TSBS: 0, TSSR: 0, UTM: 0 };
  const totalNeed = BRANCHES.reduce((s, b) => s + need[b], 0);
  if (pool <= 0 || totalNeed <= 0) {
    return { wajib, isConflict: false, isPartialSingle: false };
  }

  const reqBranches = BRANCHES.filter((b) => need[b] > 0);
  if (pool >= totalNeed) {
    for (const b of BRANCHES) wajib[b] = need[b];
    return { wajib, isConflict: false, isPartialSingle: false };
  }

  if (reqBranches.length === 1) {
    wajib[reqBranches[0]] = Math.min(pool, need[reqBranches[0]]);
    return { wajib, isConflict: false, isPartialSingle: true };
  }

  // Conflict >= 2 cabang: Stok 0 dulu -> Butuh terbesar -> Volume (UT > SR > BS > BJ)
  const ranked = [...reqBranches].sort((a, b) => {
    const aZero = knownStock[a] === 0 ? 0 : 1;
    const bZero = knownStock[b] === 0 ? 0 : 1;
    if (aZero !== bZero) return aZero - bZero;
    if (need[b] !== need[a]) return need[b] - need[a];
    return PRIORITY_ORDER.indexOf(a) - PRIORITY_ORDER.indexOf(b);
  });

  let left = pool;
  if (left >= ranked.length) {
    for (const b of ranked) {
      wajib[b] = 1;
      left -= 1;
    }
    for (const b of ranked) {
      if (left <= 0) break;
      const extra = Math.min(need[b] - wajib[b], left);
      if (extra > 0) {
        wajib[b] += extra;
        left -= extra;
      }
    }
  } else {
    for (const b of ranked) {
      if (left <= 0) break;
      wajib[b] = 1;
      left -= 1;
    }
  }

  return { wajib, isConflict: true, isPartialSingle: false };
}

function allocatePass2Sweep(leftover, knownStock, velocity90, wajib, { smDays, sweepMode, pushMaxDays }) {
  const sweep = { TSBJ: 0, TSBS: 0, TSSR: 0, UTM: 0 };
  if (leftover <= 0 || sweepMode === 'none') {
    return { sweep, remaining: leftover, isNewSpread: false };
  }

  const activeBranches = BRANCHES.filter((b) => velocity90[b] > 0);
  let left = leftover;

  if (activeBranches.length > 0) {
    // Sebar 1 pcs per 1 pcs ke cabang aktif dengan proyeksi Days-of-Supply terendah
    while (left > 0) {
      let bestBranch = null;
      let bestDos = Infinity;
      let bestVel = -1;
      let bestPrio = 999;

      for (const b of activeBranches) {
        const daily = velocity90[b] / 90;
        // Jika full snapshot tidak tersedia (legacy PO Khusus Grup), stok null diasumsikan sudah aman = ceil(daily * smDays)
        const baseStock = knownStock[b] !== null ? knownStock[b] : Math.ceil(daily * smDays);
        const projected = baseStock + wajib[b] + sweep[b];
        if (sweepMode === 'cap' && pushMaxDays !== null && projected >= pushMaxDays * daily) {
          continue;
        }
        const dos = projected / daily;
        const prio = PRIORITY_ORDER.indexOf(b);
        if (
          dos < bestDos - 1e-9 ||
          (Math.abs(dos - bestDos) <= 1e-9 && velocity90[b] > bestVel) ||
          (Math.abs(dos - bestDos) <= 1e-9 && velocity90[b] === bestVel && prio < bestPrio)
        ) {
          bestDos = dos;
          bestVel = velocity90[b];
          bestPrio = prio;
          bestBranch = b;
        }
      }

      if (!bestBranch) break;
      sweep[bestBranch] += 1;
      left -= 1;
    }
    return { sweep, remaining: left, isNewSpread: false };
  }

  // Kasus Barang Baru / Belum Ada Histori Penjualan di Semua Cabang
  const maxPerBranch = sweepMode === 'cap' ? 1 : Infinity;
  while (left > 0) {
    let bestBranch = null;
    let bestProjected = Infinity;
    let bestPrio = 999;

    for (const b of BRANCHES) {
      if (sweep[b] >= maxPerBranch) continue;
      const baseStock = knownStock[b] !== null ? knownStock[b] : 0;
      const projected = baseStock + wajib[b] + sweep[b];
      const prio = PRIORITY_ORDER.indexOf(b);
      if (projected < bestProjected || (projected === bestProjected && prio < bestPrio)) {
        bestProjected = projected;
        bestPrio = prio;
        bestBranch = b;
      }
    }

    if (!bestBranch) break;
    sweep[bestBranch] += 1;
    left -= 1;
  }

  return { sweep, remaining: left, isNewSpread: BRANCHES.some((b) => sweep[b] > 0) };
}

function computeTwoPassAllocations(
  tsgdItems,
  branchData,
  { salesByBranchGrup, useNetSales, strategy, smDays, sweepMode, pushMaxDays, isFullSnapshot }
) {
  // Kelompokkan seluruh SKU TSGD yang punya Nama Grup
  const grupsMap = new Map();
  for (const it of tsgdItems) {
    if (!it.grup) continue;
    if (!grupsMap.has(it.grup)) grupsMap.set(it.grup, []);
    grupsMap.get(it.grup).push(it);
  }

  const groupRows = [];
  const itemRows = [];

  for (const [grup, skus] of grupsMap.entries()) {
    const orderedSkus = [...skus].sort((a, b) =>
      strategy === 'cleanup' ? a.ready - b.ready : b.ready - a.ready
    );
    const gdTotalReady = orderedSkus.reduce((s, x) => s + x.ready, 0);

    const knownStock = {};
    const velocity90 = {};
    const need = {};
    for (const b of BRANCHES) {
      const bd = branchData[b];
      if (bd && bd.stocks.has(grup)) {
        knownStock[b] = bd.stocks.get(grup);
      } else {
        // Pada full snapshot (Stok Dan Mutasi Grup), grup tidak muncul = 0 stok & 0 keluar
        knownStock[b] = isFullSnapshot ? 0 : null;
      }

      if (useNetSales && salesByBranchGrup) {
        velocity90[b] = salesByBranchGrup.get(`${b}::${grup}`) || 0;
      } else {
        velocity90[b] = bd && bd.keluar.has(grup) ? bd.keluar.get(grup) : 0;
      }

      if (useNetSales && salesByBranchGrup) {
        if (knownStock[b] !== null) {
          const sm = Math.ceil((velocity90[b] / 90) * smDays);
          need[b] = Math.max(0, sm - knownStock[b]);
        } else {
          need[b] = 0;
        }
      } else if (bd && bd.qtyOrders.has(grup) && smDays === 9) {
        need[b] = bd.qtyOrders.get(grup);
      } else if (knownStock[b] !== null) {
        const sm = Math.ceil((velocity90[b] / 90) * smDays);
        need[b] = Math.max(0, sm - knownStock[b]);
      } else {
        need[b] = 0;
      }
    }

    const totalNeed = BRANCHES.reduce((s, b) => s + need[b], 0);
    const { wajib, isConflict, isPartialSingle } = allocatePass1Wajib(gdTotalReady, need, knownStock);
    const totalWajib = BRANCHES.reduce((s, b) => s + wajib[b], 0);

    const leftoverAfterP1 = gdTotalReady - totalWajib;
    const { sweep, remaining, isNewSpread } = allocatePass2Sweep(
      leftoverAfterP1,
      knownStock,
      velocity90,
      wajib,
      { smDays, sweepMode, pushMaxDays }
    );
    const totalSweep = BRANCHES.reduce((s, b) => s + sweep[b], 0);
    const totalKirim = totalWajib + totalSweep;

    // Jika --no-sweep dan tidak ada kebutuhan & tidak ada kirim, tetap tampilkan di Rekap Grup sebagai OVERSTOCK GD bila ada stok
    if (totalKirim <= 0 && totalNeed <= 0 && sweepMode === 'none') continue;

    let status = 'SIAP KIRIM (WAJIB)';
    if (isConflict) status = totalSweep > 0 ? 'CEK ULANG - REBUTAN' : 'CEK ULANG - REBUTAN';
    else if (isPartialSingle) status = 'SIAP KIRIM (PARSIAL)';
    else if (isNewSpread && totalWajib === 0) status = remaining > 0 ? 'TES SEBAR + SISA GD' : 'TES SEBAR (BARU)';
    else if (totalWajib > 0 && totalSweep > 0) status = remaining > 0 ? 'WAJIB + SWEEP (SISA)' : 'WAJIB + SWEEP';
    else if (totalWajib === 0 && totalSweep > 0) status = remaining > 0 ? 'SWEEP + SISA GD' : 'SWEEP SISA GD';
    else if (totalKirim === 0 && remaining > 0) status = 'OVERSTOCK GD';
    else if (remaining > 0) status = 'WAJIB (SISA GD)';

    const kirim = {};
    for (const b of BRANCHES) kirim[b] = wajib[b] + sweep[b];

    groupRows.push({
      grup,
      skuCount: orderedSkus.length,
      gdTotalReady,
      knownStock,
      velocity90,
      need,
      totalNeed,
      wajib,
      totalWajib,
      sweep,
      totalSweep,
      kirim,
      totalKirim,
      sisaGd: gdTotalReady - totalKirim,
      status,
      isConflict,
      isNewSpread,
    });

    // Waterfall expansion dari Grup -> SKU (drain Pass 1 Wajib dulu, baru Pass 2 Sweep)
    const remWajib = { ...wajib };
    const remSweep = { ...sweep };
    for (const sku of orderedSkus) {
      let skuLeft = sku.ready;
      const skuWajib = { TSBJ: 0, TSBS: 0, TSSR: 0, UTM: 0 };
      const skuSweep = { TSBJ: 0, TSBS: 0, TSSR: 0, UTM: 0 };

      for (const b of BRANCHES) {
        if (skuLeft <= 0) break;
        const take = Math.min(skuLeft, remWajib[b]);
        if (take > 0) {
          skuWajib[b] = take;
          remWajib[b] -= take;
          skuLeft -= take;
        }
      }
      for (const b of BRANCHES) {
        if (skuLeft <= 0) break;
        const take = Math.min(skuLeft, remSweep[b]);
        if (take > 0) {
          skuSweep[b] = take;
          remSweep[b] -= take;
          skuLeft -= take;
        }
      }

      const skuKirim = {};
      let skuTotalKirim = 0;
      let skuTotalWajib = 0;
      let skuTotalSweep = 0;
      for (const b of BRANCHES) {
        skuKirim[b] = skuWajib[b] + skuSweep[b];
        skuTotalKirim += skuKirim[b];
        skuTotalWajib += skuWajib[b];
        skuTotalSweep += skuSweep[b];
      }
      if (skuTotalKirim <= 0) continue;

      let itemStatus = 'SIAP KIRIM (WAJIB)';
      if (isConflict && skuTotalWajib > 0) itemStatus = 'CEK ULANG - REBUTAN';
      else if (isNewSpread && skuTotalWajib === 0) itemStatus = 'TES SEBAR (BARU)';
      else if (skuTotalWajib > 0 && skuTotalSweep > 0) itemStatus = 'WAJIB + SWEEP';
      else if (skuTotalWajib === 0 && skuTotalSweep > 0) itemStatus = 'SWEEP SISA GD';
      else if (isPartialSingle) itemStatus = 'SIAP KIRIM (PARSIAL)';
      else if (orderedSkus.length > 1) itemStatus = 'WAJIB (MULTI-SKU)';

      itemRows.push({
        ...sku,
        knownStock,
        need,
        skuWajib,
        skuSweep,
        kirim: skuKirim,
        totalKirim: skuTotalKirim,
        sisaGd: sku.ready - skuTotalKirim,
        status: itemStatus,
        isConflict: isConflict && skuTotalWajib > 0,
        isSweepOnly: skuTotalWajib === 0 && skuTotalSweep > 0,
        isNewSpread: isNewSpread && skuTotalWajib === 0,
      });
    }
  }

  // Default sort: Grup A-Z di Sheet 1, Nama Produk A-Z di Sheet 2
  groupRows.sort((a, b) => a.grup.localeCompare(b.grup));
  itemRows.sort((a, b) => a.nama.localeCompare(b.nama));

  return { groupRows, itemRows };
}

// =========================================================================
// UI/UX Styling Constants
// =========================================================================
const FONT_BASE = { name: 'Calibri', size: 10, color: { argb: 'FF1E293B' } };
const FONT_BOLD = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
const FONT_HDR = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
const FONT_SUBHDR = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FFFFFFFF' } };
const FONT_BANNER = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1E3A5F' } };
const FONT_STOCKOUT = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFC00000' } };
const FONT_MUTED = { name: 'Calibri', size: 10, color: { argb: 'FF94A3B8' } };

const FILL_BANNER = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
const FILL_NAVY = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A5F' } };
const FILL_SLATE = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF475569' } };
const FILL_BLUE = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };
const FILL_PURPLE = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF6D28D9' } };
const FILL_AMBER = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFB45309' } };
const FILL_GREEN = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF15803D' } };

const FILL_ZEBRA = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
const FILL_WHITE = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFFFF' } };
const FILL_SWEEP_EVEN = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5F3FF' } };
const FILL_SWEEP_ODD = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEDE9FE' } };
const FILL_KIRIM_EVEN = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFBEB' } };
const FILL_KIRIM_ODD = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
const FILL_TOTAL_EVEN = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0FDF4' } };
const FILL_TOTAL_ODD = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCFCE7' } };
const FILL_CONFLICT = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFEDD5' } };

const THIN_GRAY = { style: 'thin', color: { argb: 'FFE2E8F0' } };
const MED_DIVIDER = { style: 'medium', color: { argb: 'FF94A3B8' } };
const NUM_FMT_DASH = '#,##0;-#,##0;"-"';
const NUM_FMT_INT = '#,##0';

function cellBorder(isLeftDivider = false, isRightDivider = false) {
  return {
    top: THIN_GRAY,
    bottom: THIN_GRAY,
    left: isLeftDivider ? MED_DIVIDER : THIN_GRAY,
    right: isRightDivider ? MED_DIVIDER : THIN_GRAY,
  };
}

function addBanner(ws, colCount, text) {
  ws.mergeCells(1, 1, 1, colCount);
  const c = ws.getCell(1, 1);
  c.value = text;
  c.font = FONT_BANNER;
  c.fill = FILL_BANNER;
  c.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
  ws.getRow(1).height = 29;
  ws.getRow(2).height = 6;
}

function applyPrintSetup(ws, repeatRows = '1:4') {
  ws.pageSetup = {
    orientation: 'landscape',
    paperSize: 9, // A4
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    printTitlesRow: repeatRows,
    margins: { left: 0.25, right: 0.25, top: 0.35, bottom: 0.35, header: 0.15, footer: 0.15 },
  };
}

function addStatusCF(ws, ref) {
  ws.addConditionalFormatting({
    ref,
    rules: [
      {
        type: 'containsText',
        operator: 'containsText',
        text: 'MELEBIHI',
        style: {
          fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFFEE2E2' } },
          font: { color: { argb: 'FFB91C1C' }, bold: true },
        },
      },
      {
        type: 'containsText',
        operator: 'containsText',
        text: 'CEK ULANG',
        style: {
          fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFFFEDD5' } },
          font: { color: { argb: 'FF9A3412' }, bold: true },
        },
      },
      {
        type: 'containsText',
        operator: 'containsText',
        text: 'TES SEBAR',
        style: {
          fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFDBEAFE' } },
          font: { color: { argb: 'FF1E40AF' }, bold: true },
        },
      },
      {
        type: 'containsText',
        operator: 'containsText',
        text: 'SWEEP',
        style: {
          fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFEDE9FE' } },
          font: { color: { argb: 'FF5B21B6' }, bold: true },
        },
      },
      {
        type: 'containsText',
        operator: 'containsText',
        text: 'OVERSTOCK',
        style: {
          fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFFEE2E2' } },
          font: { color: { argb: 'FF991B1B' }, bold: true },
        },
      },
      {
        type: 'containsText',
        operator: 'containsText',
        text: 'SIAP KIRIM',
        style: {
          fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFDCFCE7' } },
          font: { color: { argb: 'FF166534' }, bold: true },
        },
      },
    ],
  });
}

async function writeOutputWorkbook(outPath, groupRows, itemRows, meta) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Ketoko Purchasing Intelligence (Opsi B 2-Pass)';
  wb.created = new Date();
  wb.calcProperties = { fullCalcOnLoad: true };

  const startRow = 5;
  const grpEndRow = Math.max(startRow, startRow + groupRows.length - 1);
  const itemEndRow = Math.max(startRow, startRow + itemRows.length - 1);
  const modeLabel = meta.salesFile ? 'NET SALES' : 'MUTASI KELUAR';
  const sweepLabel =
    meta.sweepMode === 'all'
      ? 'KOSONGKAN GD (SWEEP ALL)'
      : meta.sweepMode === 'cap'
        ? `SWEEP MAKS ${meta.pushMaxDays} HARI`
        : 'WAJIB SAJA (NO SWEEP)';
  const snapLabel = meta.isFullSnapshot ? 'STOK 4 CABANG PENUH' : 'LEGACY PO (SEBAGIAN "-" )';

  // =========================================================================
  // SHEET 1: 1_Alokasi_Per_Grup (Decision Dashboard per Nama Grup)
  // =========================================================================
  const s1 = wb.addWorksheet('1_Alokasi_Per_Grup', {
    views: [{ state: 'frozen', xSplit: 3, ySplit: 4 }],
  });
  addBanner(
    s1,
    26,
    `ALOKASI 2-TAHAP PER GRUP (${groupRows.length} Grup | ${modeLabel} | ${sweepLabel} | ${snapLabel}): Pass 1 = WAJIB (SM ${meta.smDays}H), Pass 2 = SWEEP SISA GD (DoS terendah). Angka MERAH = Stok 0.`
  );

  const s1r3 = s1.getRow(3);
  s1r3.height = 20;
  const s1Groups = [
    { from: 1, to: 1, label: 'GRUP', fill: FILL_NAVY },
    { from: 2, to: 3, label: 'GD', fill: FILL_NAVY },
    { from: 4, to: 7, label: 'STOK CABANG', fill: FILL_SLATE },
    { from: 8, to: 11, label: meta.salesFile ? 'JUAL 90H' : 'KELUAR 90H', fill: FILL_SLATE },
    { from: 12, to: 15, label: 'P1: WAJIB', fill: FILL_BLUE },
    { from: 16, to: 19, label: 'P2: SWEEP SISA', fill: FILL_PURPLE },
    { from: 20, to: 23, label: 'TOTAL KIRIM', fill: FILL_GREEN },
    { from: 24, to: 26, label: 'RINGKASAN', fill: FILL_AMBER },
  ];
  for (const g of s1Groups) {
    if (g.from !== g.to) s1.mergeCells(3, g.from, 3, g.to);
    for (let c = g.from; c <= g.to; c++) {
      const cell = s1r3.getCell(c);
      if (c === g.from) cell.value = g.label;
      cell.font = FONT_HDR;
      cell.fill = g.fill;
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      cell.border = cellBorder(c === g.from, c === g.to);
    }
  }

  const s1r4 = s1.getRow(4);
  s1r4.height = 22;
  const s1Sub = [
    ['Nama Grup', FILL_NAVY],
    ['Stok', FILL_NAVY], ['SKU', FILL_NAVY],
    ['BJ', FILL_SLATE], ['BS', FILL_SLATE], ['SR', FILL_SLATE], ['UT', FILL_SLATE],
    ['BJ', FILL_SLATE], ['BS', FILL_SLATE], ['SR', FILL_SLATE], ['UT', FILL_SLATE],
    ['BJ', FILL_BLUE], ['BS', FILL_BLUE], ['SR', FILL_BLUE], ['UT', FILL_BLUE],
    ['BJ', FILL_PURPLE], ['BS', FILL_PURPLE], ['SR', FILL_PURPLE], ['UT', FILL_PURPLE],
    ['BJ', FILL_GREEN], ['BS', FILL_GREEN], ['SR', FILL_GREEN], ['UT', FILL_GREEN],
    ['Tot', FILL_AMBER], ['Sisa GD', FILL_AMBER], ['Status', FILL_AMBER],
  ];
  const s1Div = new Set([2, 4, 8, 12, 16, 20, 24]);
  s1Sub.forEach(([label, fill], i) => {
    const c = i + 1;
    const cell = s1r4.getCell(c);
    cell.value = label;
    cell.font = FONT_SUBHDR;
    cell.fill = fill;
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = cellBorder(s1Div.has(c), false);
  });
  [38, 6, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 6, 7, 22].forEach(
    (w, i) => (s1.getColumn(i + 1).width = w)
  );

  groupRows.forEach((g, idx) => {
    const r = startRow + idx;
    const row = s1.getRow(r);
    row.height = 20;
    const isOdd = idx % 2 === 1;
    const baseFill = isOdd ? FILL_ZEBRA : FILL_WHITE;

    row.getCell(1).value = g.grup;
    row.getCell(2).value = g.gdTotalReady;
    row.getCell(3).value = g.skuCount;

    BRANCHES.forEach((b, i) => {
      const st = g.knownStock[b];
      row.getCell(4 + i).value = st === null ? '-' : st;
      row.getCell(8 + i).value = g.velocity90[b];
      row.getCell(12 + i).value = g.wajib[b];
      row.getCell(16 + i).value = g.sweep[b];
    });
    // Live formulas: TOTAL KIRIM = WAJIB + SWEEP
    row.getCell(20).value = { formula: `L${r}+P${r}`, result: g.kirim.TSBJ };
    row.getCell(21).value = { formula: `M${r}+Q${r}`, result: g.kirim.TSBS };
    row.getCell(22).value = { formula: `N${r}+R${r}`, result: g.kirim.TSSR };
    row.getCell(23).value = { formula: `O${r}+S${r}`, result: g.kirim.UTM };
    row.getCell(24).value = { formula: `SUM(T${r}:W${r})`, result: g.totalKirim };
    row.getCell(25).value = { formula: `B${r}-X${r}`, result: g.sisaGd };
    row.getCell(26).value = {
      formula: `IF(X${r}>B${r},"MELEBIHI STOK GD!","${g.status}")`,
      result: g.status,
    };

    for (let c = 1; c <= 26; c++) {
      const cell = row.getCell(c);
      cell.font = FONT_BASE;
      cell.fill = baseFill;
      cell.border = cellBorder(s1Div.has(c), c === 26);
      cell.alignment = { vertical: 'middle', horizontal: c === 1 || c === 26 ? 'left' : 'center' };

      if (c === 2) {
        cell.numFmt = NUM_FMT_INT;
        cell.font = FONT_BOLD;
      } else if (c === 3) {
        cell.numFmt = NUM_FMT_INT;
      } else if (c >= 4 && c <= 7) {
        const st = g.knownStock[BRANCHES[c - 4]];
        if (st === null) cell.font = FONT_MUTED;
        else if (st === 0) {
          cell.numFmt = NUM_FMT_INT;
          cell.font = FONT_STOCKOUT;
        } else cell.numFmt = NUM_FMT_INT;
      } else if (c >= 8 && c <= 11) {
        cell.numFmt = NUM_FMT_DASH;
      } else if (c >= 12 && c <= 15) {
        cell.numFmt = NUM_FMT_DASH;
      } else if (c >= 16 && c <= 19) {
        cell.numFmt = NUM_FMT_DASH;
        cell.fill = isOdd ? FILL_SWEEP_ODD : FILL_SWEEP_EVEN;
      } else if (c >= 20 && c <= 23) {
        cell.numFmt = NUM_FMT_DASH;
        cell.fill = isOdd ? FILL_TOTAL_ODD : FILL_TOTAL_EVEN;
        cell.font = FONT_BOLD;
      } else if (c === 24) {
        cell.numFmt = NUM_FMT_INT;
        cell.font = FONT_BOLD;
      } else if (c === 25) {
        cell.numFmt = NUM_FMT_DASH;
      }
    }
  });
  s1.autoFilter = { from: { row: 4, column: 1 }, to: { row: grpEndRow, column: 26 } };
  addStatusCF(s1, `Z${startRow}:Z${grpEndRow}`);
  applyPrintSetup(s1, '1:4');

  // =========================================================================
  // SHEET 2: 2_Picking_Item_Ketoko (Urut Nama Produk A-Z, siap input Ketoko!)
  // =========================================================================
  const s2 = wb.addWorksheet('2_Picking_Item_Ketoko', {
    views: [{ state: 'frozen', xSplit: 5, ySplit: 4 }],
  });
  addBanner(
    s2,
    21,
    `PICKING ITEM KETOKO (${itemRows.length} SKU aktif | Urut: Nama Produk A-Z | Strategi: ${meta.strategy.toUpperCase()}): Edit langsung di blok KUNING (KIRIM) bila perlu. Rak & Nama Grup di-hide (unhide kapan saja).`
  );

  const s2r3 = s2.getRow(3);
  s2r3.height = 20;
  const s2Groups = [
    { from: 1, to: 4, label: 'IDENTITAS ITEM', fill: FILL_NAVY },
    { from: 5, to: 5, label: 'GD', fill: FILL_NAVY },
    { from: 6, to: 9, label: 'STOK CABANG', fill: FILL_SLATE },
    { from: 10, to: 14, label: 'BUTUH WAJIB', fill: FILL_BLUE },
    { from: 15, to: 18, label: 'KIRIM (EDIT)', fill: FILL_AMBER },
    { from: 19, to: 21, label: 'RINGKASAN', fill: FILL_GREEN },
  ];
  for (const g of s2Groups) {
    if (g.from !== g.to) s2.mergeCells(3, g.from, 3, g.to);
    for (let c = g.from; c <= g.to; c++) {
      const cell = s2r3.getCell(c);
      if (c === g.from) cell.value = g.label;
      cell.font = FONT_HDR;
      cell.fill = g.fill;
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      cell.border = cellBorder(c === g.from, c === g.to);
    }
  }

  const s2r4 = s2.getRow(4);
  s2r4.height = 22;
  const s2Sub = [
    ['Rak', FILL_NAVY], ['Kode', FILL_NAVY], ['Nama Item', FILL_NAVY], ['Nama Grup', FILL_NAVY],
    ['Stok', FILL_NAVY],
    ['BJ', FILL_SLATE], ['BS', FILL_SLATE], ['SR', FILL_SLATE], ['UT', FILL_SLATE],
    ['BJ', FILL_BLUE], ['BS', FILL_BLUE], ['SR', FILL_BLUE], ['UT', FILL_BLUE], ['Tot', FILL_BLUE],
    ['BJ', FILL_AMBER], ['BS', FILL_AMBER], ['SR', FILL_AMBER], ['UT', FILL_AMBER],
    ['Tot', FILL_GREEN], ['Sisa GD', FILL_GREEN], ['Status', FILL_GREEN],
  ];
  const s2Div = new Set([5, 6, 10, 15, 19]);
  s2Sub.forEach(([label, fill], i) => {
    const c = i + 1;
    const cell = s2r4.getCell(c);
    cell.value = label;
    cell.font = FONT_SUBHDR;
    cell.fill = fill;
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = cellBorder(s2Div.has(c), false);
  });
  [12, 13, 42, 34, 7, 6, 6, 6, 6, 6, 6, 6, 6, 7, 6, 6, 6, 6, 7, 8, 22].forEach(
    (w, i) => (s2.getColumn(i + 1).width = w)
  );
  s2.getColumn(1).hidden = true;
  s2.getColumn(4).hidden = true;

  itemRows.forEach((item, idx) => {
    const r = startRow + idx;
    const row = s2.getRow(r);
    row.height = 21;
    const isOdd = idx % 2 === 1;
    const baseFill = isOdd ? FILL_ZEBRA : FILL_WHITE;

    row.getCell(1).value = item.rakTsgd;
    row.getCell(2).value = item.kode;
    row.getCell(3).value = item.nama;
    row.getCell(4).value = item.grup;
    row.getCell(5).value = item.ready;

    BRANCHES.forEach((b, bIdx) => {
      const st = item.knownStock[b];
      row.getCell(6 + bIdx).value = st === null ? '-' : st;
    });
    row.getCell(10).value = item.need.TSBJ;
    row.getCell(11).value = item.need.TSBS;
    row.getCell(12).value = item.need.TSSR;
    row.getCell(13).value = item.need.UTM;
    row.getCell(14).value = {
      formula: `SUM(J${r}:M${r})`,
      result: BRANCHES.reduce((s, b) => s + item.need[b], 0),
    };

    row.getCell(15).value = item.kirim.TSBJ;
    row.getCell(16).value = item.kirim.TSBS;
    row.getCell(17).value = item.kirim.TSSR;
    row.getCell(18).value = item.kirim.UTM;
    row.getCell(19).value = { formula: `SUM(O${r}:R${r})`, result: item.totalKirim };
    row.getCell(20).value = { formula: `E${r}-S${r}`, result: item.sisaGd };
    row.getCell(21).value = {
      formula: `IF(S${r}>E${r},"MELEBIHI STOK GD!","${item.status}")`,
      result: item.status,
    };

    for (let c = 1; c <= 21; c++) {
      const cell = row.getCell(c);
      cell.font = FONT_BASE;
      cell.fill = baseFill;
      cell.border = cellBorder(s2Div.has(c), c === 21);
      cell.alignment = { vertical: 'middle', horizontal: c <= 4 || c === 21 ? 'left' : 'center' };

      if (c === 5) {
        cell.numFmt = NUM_FMT_INT;
        cell.font = FONT_BOLD;
      } else if (c >= 6 && c <= 9) {
        const st = item.knownStock[BRANCHES[c - 6]];
        if (st === null) cell.font = FONT_MUTED;
        else if (st === 0) {
          cell.numFmt = NUM_FMT_INT;
          cell.font = FONT_STOCKOUT;
        } else cell.numFmt = NUM_FMT_INT;
      } else if (c >= 10 && c <= 14) {
        cell.numFmt = NUM_FMT_DASH;
        if (c === 14) cell.font = FONT_BOLD;
      } else if (c >= 15 && c <= 18) {
        cell.numFmt = NUM_FMT_DASH;
        cell.fill = isOdd ? FILL_KIRIM_ODD : FILL_KIRIM_EVEN;
        cell.font = FONT_BOLD;
      } else if (c === 19) {
        cell.numFmt = NUM_FMT_INT;
        cell.fill = isOdd ? FILL_TOTAL_ODD : FILL_TOTAL_EVEN;
        cell.font = FONT_BOLD;
      } else if (c === 20) {
        cell.numFmt = NUM_FMT_DASH;
      }
    }
  });
  s2.autoFilter = { from: { row: 4, column: 1 }, to: { row: itemEndRow, column: 21 } };
  addStatusCF(s2, `U${startRow}:U${itemEndRow}`);
  applyPrintSetup(s2, '1:4');

  // =========================================================================
  // SHEET 3: 3_Rekap_Cabang_&_Audit
  // =========================================================================
  const s3 = wb.addWorksheet('3_Rekap_Cabang_&_Audit');
  addBanner(s3, 5, 'REKAP TRANSFER GD (WAJIB vs SWEEP SISA) + AUDIT FILE SUMBER');

  const h3 = s3.getRow(3);
  h3.height = 24;
  ['Cabang Tujuan', 'SKU Dikirim', 'Qty Wajib (P1)', 'Qty Sweep (P2)', 'Total Qty Kirim'].forEach((t, i) => {
    const c = h3.getCell(i + 1);
    c.value = t;
    c.font = FONT_HDR;
    c.fill = FILL_NAVY;
    c.alignment = { vertical: 'middle', horizontal: 'center' };
    c.border = cellBorder();
  });
  [26, 16, 16, 16, 52].forEach((w, i) => (s3.getColumn(i + 1).width = w));

  const brMeta = [
    ['TSBJ (BJ)', 'TSBJ', 'L', 'P', 'O'],
    ['TSBS (BS)', 'TSBS', 'M', 'Q', 'P'],
    ['TSSR (SR)', 'TSSR', 'N', 'R', 'Q'],
    ['UTM (UT)', 'UTM', 'O', 'S', 'R'],
  ];
  let gtSku = 0;
  let gtWajib = 0;
  let gtSweep = 0;
  let gtQty = 0;
  brMeta.forEach(([label, br, p1Col, p2Col, itemCol], idx) => {
    const r = 4 + idx;
    const skuCount = itemRows.filter((x) => x.kirim[br] > 0).length;
    const wajibSum = groupRows.reduce((s, x) => s + x.wajib[br], 0);
    const sweepSum = groupRows.reduce((s, x) => s + x.sweep[br], 0);
    const qtySum = wajibSum + sweepSum;
    gtSku += skuCount;
    gtWajib += wajibSum;
    gtSweep += sweepSum;
    gtQty += qtySum;

    const row = s3.getRow(r);
    row.height = 21;
    row.getCell(1).value = label;
    row.getCell(2).value = {
      formula: `COUNTIF('2_Picking_Item_Ketoko'!$${itemCol}$${startRow}:$${itemCol}$${itemEndRow},">0")`,
      result: skuCount,
    };
    row.getCell(3).value = {
      formula: `SUM('1_Alokasi_Per_Grup'!$${p1Col}$${startRow}:$${p1Col}$${grpEndRow})`,
      result: wajibSum,
    };
    row.getCell(4).value = {
      formula: `SUM('1_Alokasi_Per_Grup'!$${p2Col}$${startRow}:$${p2Col}$${grpEndRow})`,
      result: sweepSum,
    };
    row.getCell(5).value = {
      formula: `SUM('2_Picking_Item_Ketoko'!$${itemCol}$${startRow}:$${itemCol}$${itemEndRow})`,
      result: qtySum,
    };
    for (let c = 1; c <= 5; c++) {
      const cell = row.getCell(c);
      cell.font = FONT_BASE;
      cell.fill = idx % 2 === 1 ? FILL_ZEBRA : FILL_WHITE;
      cell.border = cellBorder();
      cell.alignment = { vertical: 'middle', horizontal: c === 1 ? 'left' : 'center' };
      if (c >= 2) cell.numFmt = NUM_FMT_INT;
    }
  });

  const gt = s3.getRow(8);
  gt.height = 23;
  gt.getCell(1).value = 'GRAND TOTAL';
  gt.getCell(2).value = { formula: 'SUM(B4:B7)', result: gtSku };
  gt.getCell(3).value = { formula: 'SUM(C4:C7)', result: gtWajib };
  gt.getCell(4).value = { formula: 'SUM(D4:D7)', result: gtSweep };
  gt.getCell(5).value = { formula: 'SUM(E4:E7)', result: gtQty };
  for (let c = 1; c <= 5; c++) {
    const cell = gt.getCell(c);
    cell.font = FONT_BOLD;
    cell.fill = FILL_TOTAL_ODD;
    cell.border = cellBorder();
    cell.alignment = { vertical: 'middle', horizontal: c === 1 ? 'left' : 'center' };
    if (c >= 2) cell.numFmt = NUM_FMT_INT;
  }

  // Audit table
  const hAudit = s3.getRow(11);
  hAudit.height = 24;
  s3.mergeCells(11, 3, 11, 5);
  ['Sumber / Parameter', 'Status / Waktu', 'Keterangan / Nama File'].forEach((t, i) => {
    const col = i === 2 ? 3 : i + 1;
    const cell = hAudit.getCell(col);
    cell.value = t;
    cell.font = FONT_HDR;
    cell.fill = FILL_SLATE;
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });
  for (let c = 1; c <= 5; c++) hAudit.getCell(c).border = cellBorder();

  const gdTotalReadyAll = groupRows.reduce((s, g) => s + g.gdTotalReady, 0);
  const gdTotalLeft = groupRows.reduce((s, g) => s + g.sisaGd, 0);

  const auditItems = [
    ['Mode Sweep Gudang', sweepLabel, `SM Pass 1 = ${meta.smDays} hari | Strategi SKU = ${meta.strategy}`],
    ['Ringkasan Pool GD (Grup)', `${gdTotalReadyAll} -> Sisa ${gdTotalLeft} pcs`, `${groupRows.length} Grup | ${itemRows.length} SKU aktif`],
    ['Jenis File 4 Cabang', meta.sourceLabel, meta.isFullSnapshot ? 'Stok penuh seluruh grup aktif (akurat untuk DoS Sweep)' : 'Legacy PO Khusus Grup (hanya grup kurang; "-" = stok belum diketahui)'],
    ['Mode Velocity', modeLabel, meta.salesFile ? `${meta.salesFile.name} [${meta.salesPeriod?.label || ''}]` : 'Memakai Kolom Keluar 90H dari file cabang'],
    [
      'Mapping Grup TSGD',
      meta.tsgdStats.recoveredFromMaster > 0 ? `FALLBACK (${meta.tsgdStats.recoveredFromMaster} SKU)` : `ASLI (${meta.tsgdStats.rawGrupCount} SKU)`,
      `Total ${meta.tsgdStats.totalSku} SKU GD | Asli: ${meta.tsgdStats.rawGrupCount} | Fallback Datasheet: ${meta.tsgdStats.recoveredFromMaster} | Non-Grup: ${meta.tsgdStats.ungroupedCount}`,
    ],
    ['Stok Ready GD', meta.tsgdFile.mtime.toLocaleString('id-ID'), meta.tsgdFile.name],
    ...BRANCHES.map((b) => [
      `${meta.sourceLabel} (${b})`,
      meta.poByBranch[b] ? meta.poByBranch[b].mtime.toLocaleString('id-ID') : 'TIDAK DITEMUKAN',
      meta.poByBranch[b] ? meta.poByBranch[b].name : '-',
    ]),
  ];
  auditItems.forEach((vals, idx) => {
    const r = 12 + idx;
    const row = s3.getRow(r);
    row.height = 20;
    s3.mergeCells(r, 3, r, 5);
    row.getCell(1).value = vals[0];
    row.getCell(2).value = vals[1];
    row.getCell(3).value = vals[2];
    for (let c = 1; c <= 5; c++) {
      const cell = row.getCell(c);
      cell.font = FONT_BASE;
      cell.fill = idx % 2 === 1 ? FILL_ZEBRA : FILL_WHITE;
      cell.border = cellBorder();
      cell.alignment = { vertical: 'middle', horizontal: 'left' };
    }
  });

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  await wb.xlsx.writeFile(outPath);
}

async function main() {
  const args = parseArgs(process.argv);
  const dayPaths = args.dir ? resolveDayPaths(args.date) : ensureDayDirs(args.date);
  const inputDir = args.dir || dayPaths.inputDir;
  if (!fs.existsSync(inputDir)) {
    throw new Error(
      `Folder input tidak ditemukan: ${inputDir}\n` +
        `Taruh file export Ketoko hari ini di folder tersebut lalu jalankan ulang perintah.`
    );
  }
  const { tsgdFile, poByBranch, isFullSnapshot, sourceLabel, duplicateWarnings } =
    await detectSourceFiles(inputDir);
  const { salesFile } = await detectSalesAndReturFiles(inputDir);
  const salesPeriod = salesFile ? evaluatePeriodGuard(salesFile.periodeText, 90) : null;

  // Muat Datasheet_Master (dipakai untuk Net Sales & fallback Nama Grup TSGD bila kosong)
  const masterPath = resolveDatasheetMaster({ inputDir });
  const masterByKode = masterPath ? await loadDatasheetMeta(masterPath) : new Map();

  let salesByBranchGrup = null;
  const useNetSales = Boolean(salesFile);
  if (useNetSales) {
    const salesData = await readSalesDetailed(salesFile.path, masterByKode);
    salesByBranchGrup = salesData.byBranchGrup;
  }

  console.log('=== FILE SUMBER TERDETEKSI OTOMATIS ===');
  console.log(`  Dir    : ${inputDir}`);
  console.log(`  GD     : ${tsgdFile.name}`);
  console.log(`  Cabang : ${sourceLabel} (${isFullSnapshot ? 'FULL SNAPSHOT' : 'LEGACY PO'})`);
  console.log(
    `  Sales  : ${salesFile ? `${salesFile.name} [MODE NET SALES AKTIF! ${salesPeriod.label}]` : '(opsional, pakai Mutasi Keluar)'}`
  );
  console.log(`  Master : ${masterPath || '(tidak ditemukan)'}`);

  const branchData = {};
  const branchStats = [];
  for (const b of BRANCHES) {
    if (poByBranch[b]) {
      console.log(`  ${b.padEnd(6)} : ${poByBranch[b].name}`);
      const res = await readBranchGrupFile(poByBranch[b].path, b);
      branchData[b] = res;
      branchStats.push({
        branch: b,
        fileName: poByBranch[b].name,
        totalRows: res.totalRows,
        zeroStockRows: res.zeroStockRows,
      });
    } else {
      console.log(`  ${b.padEnd(6)} : (tidak ditemukan)`);
      branchData[b] = null;
    }
  }

  // === GUARDRAILS KEAMANAN DATA (FAIL-CLOSED) ===
  const guardErrors = [];
  const guardWarnings = [...(duplicateWarnings || [])];

  const branchCheck = checkBranchCompleteness(poByBranch, BRANCHES, sourceLabel);
  if (!branchCheck.ok) guardErrors.push(branchCheck.message);

  const zeroCheck = checkZeroStockFilter(branchStats, sourceLabel);
  if (!zeroCheck.ok) guardErrors.push(...zeroCheck.messages);

  if (salesPeriod) {
    const pCheck = checkPeriodGuardStrict(salesPeriod, 90, 'Laporan Jual Per Item');
    if (!pCheck.ok) {
      if (pCheck.blocking) guardErrors.push(pCheck.message);
      else guardWarnings.push(pCheck.message);
    }
  }

  for (const [lbl, fi] of [
    ['Stok Ready TSGD', tsgdFile],
    ['Laporan Jual', salesFile],
    ...BRANCHES.map((b) => [`${sourceLabel} ${b}`, poByBranch[b]]),
  ]) {
    const w = checkFileFreshness(fi, args.date, lbl, 1);
    if (w) guardWarnings.push(w);
  }

  const { items: tsgdItems, stats: tsgdStats } = await readStokTsgd(tsgdFile.path, masterByKode);
  if (tsgdStats.rawGrupCount === 0 && tsgdStats.totalSku > 0) {
    if (tsgdStats.recoveredFromMaster > 0) {
      guardWarnings.push(
        `Kolom Nama Grup pada ${tsgdFile.name} kosong semua (0/${tsgdStats.totalSku}) — berhasil dipulihkan ${tsgdStats.recoveredFromMaster} SKU dari Datasheet_Master (${tsgdStats.ungroupedCount} SKU belum ada di Datasheet).`
      );
    } else {
      guardErrors.push(
        `Kolom Nama Grup pada ${tsgdFile.name} kosong semua dan gagal dipulihkan dari Datasheet_Master!`
      );
    }
  } else if (tsgdStats.recoveredFromMaster > 0) {
    guardWarnings.push(
      `${tsgdStats.recoveredFromMaster} SKU di ${tsgdFile.name} tidak memiliki Nama Grup — otomatis dipulihkan dari Datasheet_Master.`
    );
  }

  enforceGuards({ errors: guardErrors, warnings: guardWarnings, force: args.force });

  const { groupRows, itemRows } = computeTwoPassAllocations(tsgdItems, branchData, {
    salesByBranchGrup,
    useNetSales,
    strategy: args.strategy,
    smDays: args.smDays,
    sweepMode: args.sweepMode,
    pushMaxDays: args.pushMaxDays,
    isFullSnapshot,
  });

  const rawOutPath = args.out || path.join(dayPaths.outputDirs.transfer, `01_Transfer_${args.date}.xlsx`);
  const outPath = resolveSafeOutputPath(rawOutPath, args.overwrite);

  await writeOutputWorkbook(outPath, groupRows, itemRows, {
    strategy: args.strategy,
    smDays: args.smDays,
    sweepMode: args.sweepMode,
    pushMaxDays: args.pushMaxDays,
    isFullSnapshot,
    sourceLabel,
    tsgdFile,
    tsgdStats,
    poByBranch,
    salesFile,
    salesPeriod,
  });

  const statusCounts = {};
  for (const r of groupRows) statusCounts[r.status] = (statusCounts[r.status] || 0) + 1;
  const totalWajib = groupRows.reduce((s, r) => s + r.totalWajib, 0);
  const totalSweep = groupRows.reduce((s, r) => s + r.totalSweep, 0);
  const totalLeft = groupRows.reduce((s, r) => s + r.sisaGd, 0);
  const qtyByBranch = {};
  for (const b of BRANCHES) qtyByBranch[b] = groupRows.reduce((s, r) => s + r.kirim[b], 0);

  console.log('\n=== RINGKASAN HASIL ALOKASI 2-TAHAP ===');
  console.log(`  Mode Velocity : ${useNetSales ? 'NET SALES PER CABANG' : 'MUTASI KELUAR'}`);
  console.log(`  Mode Sweep    : ${args.sweepMode}${args.pushMaxDays ? ` (max ${args.pushMaxDays} hari)` : ''}`);
  console.log(`  Strategi SKU  : ${args.strategy}`);
  console.log(`  Grup Aktif    : ${groupRows.length} Grup | SKU Picking: ${itemRows.length} SKU`);
  console.log(`  Total Pcs     : Wajib ${totalWajib} + Sweep ${totalSweep} = ${totalWajib + totalSweep} pcs (Sisa GD: ${totalLeft} pcs)`);
  console.log(`  Status Grup   :`, statusCounts);
  console.log(`  Qty per Cabang:`, qtyByBranch);
  console.log(`  Output File   : ${outPath}`);
}

main().catch((err) => {
  console.error('ERROR:', err.message);
  process.exit(1);
});
