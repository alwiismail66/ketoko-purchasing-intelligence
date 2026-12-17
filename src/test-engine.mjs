#!/usr/bin/env node
/**
 * Unit & Regression Tests for Ketoko_Ops Core Engine:
 *   - ops-paths (validateDateStr, atomic write)
 *   - input-guard (fail-closed checks, sales-per-gudang format, period guard)
 *   - sales-reader (parseNum US/ID, evaluatePeriodGuard with refDateStr)
 *   - generate-po (per-branch Net Sales anti-masking, HPP fallback, priority)
 *   - generate-transfer-picking (conflict allocation priority)
 *   - device-master (tablet vs phone false-match prevention: Tab S9 Plus != Galaxy S9)
 *   - generate-rfq (dynamic header + key-based Sheet 3 matching)
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ExcelJS from 'exceljs';

import { validateDateStr, writeTextAtomically } from './ops-paths.mjs';
import {
  checkBranchCompleteness,
  checkPeriodGuardStrict,
  checkSalesPerGudangFormat,
  checkZeroStockFilter,
} from './input-guard.mjs';
import { classifyFsnPerCategory, evaluatePeriodGuard, parseNum } from './sales-reader.mjs';
import {
  readKatalogItemBaruWorkbook,
  syncKatalogItemBaru,
  writeKatalogItemBaruWorkbook,
} from './new-item-catalog.mjs';
import { buildRows, computeBranchRebalance, computePriority, enrichRowsWithLangka } from './generate-po.mjs';
import { allocateRow } from './generate-transfer-picking.mjs';
import { loadDeviceMaster } from './device-master.mjs';
import { readPickedItemsFromPo } from './generate-rfq.mjs';
import {
  buildLangkaLookupForPo,
  evaluateScarcityRecord,
  extractGradeVarian,
  matchSupplierItemsAgainstLangka,
  parseBarangLangkaTxt,
  readBarangLangkaWorkbook,
  writeBarangLangkaWorkbook,
} from './barang-langka.mjs';
import {
  buildActiveLostSalesMapForPo,
  evaluateLostSalesRecord,
  getActiveLostSalesForSupplier,
  readLostSalesBacklogWorkbook,
  writeLostSalesBacklogWorkbook,
} from './lost-sales-backlog.mjs';
import {
  renderAlurGuide,
  renderCommandHelp,
  renderCommandList,
  renderCompletionScript,
  renderInputCatalog,
  renderPromptTemplates,
  suggestCommand,
} from './cli-meta.mjs';

let passed = 0;
async function test(name, fn) {
  await fn();
  console.log(`  [PASS] ${name}`);
  passed++;
}

async function run() {
  console.log('Running Ketoko_Ops Engine Unit Tests...');

  await test('validateDateStr rejects invalid format & path traversal', () => {
    assert.equal(validateDateStr('2026-12-12'), '2026-12-12');
    assert.throws(() => validateDateStr('12-12-2026'));
    assert.throws(() => validateDateStr('../../etc'));
    assert.throws(() => validateDateStr('2026-02-30'));
  });

  await test('writeTextAtomically preserves old file on failure and archives on success', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ketoko-test-'));
    try {
      const target = path.join(tmpDir, '02_po_rfq', 'sample.txt');
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, 'v1-content', 'utf8');

      await writeTextAtomically('v2-content', target, { overwrite: false });
      assert.equal(fs.readFileSync(target, 'utf8'), 'v2-content');
      const archived = path.join(tmpDir, '_history', 'sample_v1.txt');
      assert.ok(fs.existsSync(archived), 'Old version should be archived to _history/');
      assert.equal(fs.readFileSync(archived, 'utf8'), 'v1-content');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  await test('parseNum handles US and Indonesian number formats safely', () => {
    assert.equal(parseNum(1500), 1500);
    assert.equal(parseNum('1,500'), 1500);
    assert.equal(parseNum('1,500.25'), 1500.25);
    assert.equal(parseNum('1.500,50'), 1500.5);
    assert.equal(parseNum('Rp 1.250.000'), 1250000);
    assert.equal(parseNum(''), 0);
  });

  await test('evaluatePeriodGuard respects refDateStr for historical --date runs', () => {
    const res = evaluatePeriodGuard('2026-09-12 - 2026-12-10', 90, '2026-12-10');
    assert.equal(res.effectiveDays, 90);
    assert.equal(res.ok, true);
  });

  await test('input-guard fails closed on missing branches, zero-stock filter, missing Gudang header, and unreadable period', () => {
    assert.equal(checkBranchCompleteness({ TSBJ: {} }).blocking, true);
    assert.equal(checkZeroStockFilter([{ branch: 'TSBJ', fileName: 'a.xlsx', totalRows: 50, zeroStockRows: 0 }]).blocking, true);
    assert.equal(checkSalesPerGudangFormat(false, 'Invoice.xlsx').blocking, true);
    const unreadablePeriod = checkPeriodGuardStrict({ effectiveDays: null, label: '' }, 90);
    assert.equal(unreadablePeriod.ok, false);
  });

  await test('PO buildRows calculates Net Sales per-branch (overstock Cab A does not mask stockout Cab B) & falls back to HPP', () => {
    const aggMap = new Map([
      [
        'LCD TEST',
        {
          key: 'LCD TEST',
          subLabel: 'LCD TOUCHSCREEN',
          branches: new Set(['TSBJ', 'TSBS']),
          branchStocks: { TSBJ: 20, TSBS: 0 }, // TSBJ overstock 20, TSBS stockout 0!
          totalKeluar: 100,
          totalStokCab: 20,
          totalKebutuhan: 0, // sengaja 0 agar test HPP fallback juga jalan
          totalEstPo: 0,
        },
      ],
    ]);
    const salesByBranchMap = new Map([
      ['TSBJ::LCD TEST', 10], // SM 9H = ceil(1) = 1, stock 20 -> need 0
      ['TSBS::LCD TEST', 50], // SM 9H = ceil(5) = 5, stock 0 -> need 5!
    ]);
    const salesMap = new Map([['LCD TEST', 60]]);
    const hppMap = new Map([['LCD TEST', 125000]]);

    const rows = buildRows(
      aggMap,
      new Map(),
      new Map(),
      new Map(),
      { salesByBranchMap, salesMap, returMap: new Map(), hppMap, useNetSales: true },
      { periode: 90, sm: 9, batasLaris: 10 }
    );
    assert.equal(rows.length, 1);
    assert.equal(rows[0].stokPerCab, 'BJ:20 BS:0 SR:✓ UT:✓', 'Should show ✓ for safe branches not in PO Khusus Grup');
    assert.equal(rows[0].totalKebutuhan, 5, 'Cabang TSBS stockout must NOT be masked by TSBJ overstock');
    assert.equal(rows[0].saranBeli, 5);
    assert.equal(rows[0].estHargaSatuan, 125000, 'Must fall back to Datasheet HPP when totalKebutuhan raw is 0');
    assert.equal(rows[0].estTotal, 625000);
    assert.ok(rows[0].rebalance, 'Must flag Inter-Branch Rebalancing when TSBJ has safe surplus');
    assert.equal(rows[0].rebalance.saranTf, 5);
    assert.equal(rows[0].rebalance.hematBudget, 625000);
    assert.equal(rows[0].rebalance.label, 'BJ(+17) → BS(5)');
    assert.equal(computePriority(5, 0, 60, 0, 10), 'P1 - KOSONG & LARIS');

    // Buffer aman: jika stok hanya SM+1 (tidak memenuhi buffer 1.5x SM & SM+2), TIDAK boleh disarankan tarik
    const noRebal = computeBranchRebalance(
      [
        { branch: 'TSBJ', stock: 5, sm: 4, need: 0 },
        { branch: 'TSBS', stock: 0, sm: 3, need: 3 },
      ],
      3,
      50000
    );
    assert.equal(noRebal, null, 'Must NOT suggest transfer when donor stock is below safe buffer');
  });

  await test('Transfer allocateRow prioritizes stockout branch (stock=0) first on conflict', () => {
    const { alloc, isConflict } = allocateRow(
      1,
      { TSBJ: 3, TSBS: 0, TSSR: 0, UTM: 5 },
      { TSBJ: 0, TSBS: 2, TSSR: 2, UTM: 2 } // TSBJ is stockout (0), UTM has stock 2
    );
    assert.equal(isConflict, true);
    assert.equal(alloc.TSBJ, 1, 'Stockout branch TSBJ must win over non-stockout UTM');
    assert.equal(alloc.UTM, 0);
  });

  await test('Device Master does NOT falsely match Samsung Tab S9 Plus to Galaxy S9 (2018)', async () => {
    const dm = await loadDeviceMaster({ refYear: 2026 });
    const res = dm.matchText('lcd+ts sam tab s9 plus');
    const matchedPhoneS9 = res.matches.some((m) => m.model_name === 'S9' || m.model_name === 'GALAXY S9');
    assert.equal(matchedPhoneS9, false, 'TAB S9 PLUS must not match phone Galaxy S9');

    // Regresi pemisahan alias beda tahun rilis & latestYear multi-kompatibel
    assert.equal(dm.matchText('BATT IPHONE SE 2020').latestYear, 2020, 'iPhone SE 2020 must resolve to 2020, not iPhone 8 (2017)');
    assert.equal(dm.matchText('PCB CHG OPPO A12 2020').latestYear, 2020, 'OPPO A12 2020 must resolve to 2020, not A5S (2019)');
    assert.equal(dm.matchText('LCD TS VIVO Y02 Y02T Y02A Y11 2023 BLACK').latestYear, 2023, 'Multi-compatible group must pick latestYear 2023');
    assert.equal(dm.matchText('BACK COVER XMI REDMI A1 2022/A2 2023 + ANTENA BLACK').latestYear, 2023);
  });

  await test('RFQ readPickedItemsFromPo matches Sheet 3 by item key even if order differs from Sheet 1', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ketoko-rfq-'));
    try {
      const poPath = path.join(tmpDir, '02_PO_test.xlsx');
      const wb = new ExcelJS.Workbook();
      const s1 = wb.addWorksheet('1_Hasil_PO_Grup');
      // Row 1 memuat kalimat instruksi yang mengandung kata "Pilih" -> tidak boleh menipu detectPoSheetColumns!
      s1.getCell('H1').value = 'Pilih "Y" di kol A & ubah Qty Beli di kol H.';
      s1.getRow(4).values = ['Pilih (Y)', 'Prioritas', 'Nama Grup', 'Jenis', 'Fase HP', 'Stok Per Cab', 'Saran Beli', 'Qty Beli'];
      s1.getRow(5).values = ['Y', 'P1', 'ITEM ALPHA', 'LCD', '2024 • PRIME', 'BJ:0 BS:✓ SR:✓ UT:✓', 5, null];
      s1.getRow(6).values = ['Y', 'P1', 'ITEM BETA', 'LCD', '2024 • PRIME', 'BJ:1 BS:✓ SR:✓ UT:✓', 3, 4];

      const s3 = wb.addWorksheet('3_Kerja_PO_Estafet');
      s3.getRow(4).values = ['Tipe', 'Nama Grup / Kode Item', 'Jenis', 'Prioritas', 'Saran Beli', 'Est. Harga', 'Qty Final', 'Est. Total', 'Total Deal', 'Sup 1', 'Deal 1', 'Sisa 1', 'Sup 2', 'Deal 2', 'Sisa 2', 'Sup 3', 'Deal 3'];
      // Sengaja dibalik urutannya di Sheet 3!
      s3.getRow(5).values = ['GRUP', 'ITEM BETA', 'LCD', 'P1', 3, 10000, 4, 40000, 2, 'SUP_B', 2];
      s3.getRow(6).values = ['GRUP', 'ITEM ALPHA', 'LCD', 'P1', 5, 10000, 5, 50000, 1, 'SUP_A', 1];
      await wb.xlsx.writeFile(poPath);

      const picked = await readPickedItemsFromPo(poPath);
      assert.equal(picked.length, 2);
      assert.equal(picked[0].namaBarang, 'ITEM ALPHA');
      assert.equal(picked[0].sup1, 'SUP_A', 'Must match SUP_A by item key, not row index');
      assert.equal(picked[0].dealSheet3, 1);
      assert.equal(picked[1].namaBarang, 'ITEM BETA');
      assert.equal(picked[1].qtyOrder, 4, 'Must respect Qty Beli override');
      assert.equal(picked[1].sup1, 'SUP_B');
      assert.equal(picked[1].dealSheet3, 2);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  await test('CLI meta renders list, per-command help, completion, and typo suggestions from Single Source of Truth', () => {
    const listText = renderCommandList({ useColor: false });
    assert.ok(listText.includes('ALUR HARIAN'));
    assert.ok(listText.includes('transfer'));
    assert.ok(listText.includes('status'));

    const poHelp = renderCommandHelp('po', { useColor: false });
    assert.ok(poHelp.includes('--budget'));
    assert.ok(poHelp.includes('ketoko po --budget'));
    assert.ok(poHelp.includes('[WAJIB]'), 'Help PO must display required input files');
    assert.ok(poHelp.includes('PO Khusus Grup'), 'Help PO must include Ketoko template name');

    const alurText = renderAlurGuide({ useColor: false });
    assert.ok(alurText.includes('ALUR KERJA HARIAN'));
    assert.ok(alurText.includes('[CLI]'));
    assert.ok(alurText.includes('[AI -> CLI]'));
    assert.ok(alurText.includes('ketoko langka'));

    const promptText = renderPromptTemplates('', { useColor: false, dateStr: '2026-12-15', supplierName: 'GMT' });
    assert.ok(promptText.includes('AGENTS.md'));
    assert.ok(promptText.includes('2026-12-15'), 'Prompt must auto-fill date');
    assert.ok(promptText.includes('--name GMT'), 'Prompt must auto-fill supplier name');
    assert.ok(promptText.includes('ketoko lost-sales'));
    assert.ok(promptText.includes('ketoko supplier'));
    assert.ok(promptText.includes('ketoko langka'));
    const rawPrompt = renderPromptTemplates('lost-sales', { useColor: false, dateStr: '2026-12-15', raw: true });
    assert.ok(!rawPrompt.includes('PROMPT AI SIAP COPAS'), 'Raw prompt must be clean copy-paste text');

    const inputText = renderInputCatalog({ useColor: false });
    assert.ok(inputText.includes('PO Khusus Grup'));
    assert.ok(inputText.includes('Laporan Jual Per Item Per Gudang'));

    assert.equal(suggestCommand('trasnfer'), 'transfer');
    assert.equal(suggestCommand('stat'), 'status');
    assert.equal(suggestCommand('supplir'), 'supplier');

    const bashComp = renderCompletionScript('bash');
    assert.ok(bashComp.includes('complete -F _ketoko_completions ketoko'));
    assert.ok(bashComp.includes('--budget'));
    assert.ok(listText.includes('langka'));
    assert.ok(listText.includes('alur'));
    assert.ok(listText.includes('input'));
    assert.ok(listText.includes('prompt'));
  });

  await test('Barang Langka: WA parser, Grade/Varian extraction, EOL deadstock guard, Ex-Laris 180H, Supplier Ready alert & PO enrichment', async () => {
    // 1. Parse WA chat (natural + pipe)
    const waSample = [
      'Supplier: GMT, BRADER',
      '[14/12, 10:20] Sales GMT: - LCD SAM A15 OLED kosong',
      '2. BATT VIVO Y12 cuma ada 2/10',
      'LCD INF HOT 30 INCELL | GMT, BRADER | kurang 5',
      'Terima kasih bos',
    ].join('\n');
    const parsed = parseBarangLangkaTxt(waSample);
    assert.equal(parsed.length, 3);
    assert.equal(extractGradeVarian(parsed[0].rawName), 'OLED');
    assert.equal(parsed[1].qtyDapat, 2);
    assert.equal(parsed[1].qtyMinta, 10);
    assert.equal(parsed[1].qtyKurang, 8);
    assert.equal(parsed[2].qtyKurang, 5);

    // 2. Active device + Laris + 2x OOS -> Kritis + Buffer > 0 (capped)
    const activeEval = evaluateScarcityRecord(
      {
        kunciLangka: 'LCD SAM A15 | OLED',
        kodeGrup: 'LCD SAM A15',
        namaGrupItem: 'LCD SAM A15',
        gradeVarian: 'OLED',
        tahunRilis: 2024,
        lifecycle: 'PRIME',
        tglTerakhirKosong: '2026-12-14',
        baselineJual90H: 45,
        jual90HSekarang: 30,
        jual180H: 90,
        lostSales14H: 2,
        stokTotalSekarang: 0,
        sisaKurangTerakhir: 5,
      },
      {
        riwayat90H: [
          { tanggal: '2026-12-01', supplierDitanya: 'GMT' },
          { tanggal: '2026-12-14', supplierDitanya: 'GMT, BRADER' },
        ],
        refDateStr: '2026-12-14',
      }
    );
    assert.equal(activeEval.statusLangka, 'Kritis');
    assert.equal(activeEval.statusDevice, 'Aktif');
    assert.ok(activeEval.saranBufferQty > 0, 'Active scarce item should get buffer');

    // 3. Old/EOL device (2018) -> buffer MUST be 0 (anti-deadstock!)
    const eolEval = evaluateScarcityRecord(
      {
        kunciLangka: 'LCD SAM J4 | UMUM',
        kodeGrup: 'LCD SAM J4',
        namaGrupItem: 'LCD SAM J4',
        gradeVarian: 'UMUM',
        tahunRilis: 2018,
        lifecycle: 'LEGACY',
        tglTerakhirKosong: '2026-12-14',
        baselineJual90H: 30,
        jual90HSekarang: 0,
        jual180H: 40,
        stokTotalSekarang: 0,
      },
      {
        riwayat90H: [
          { tanggal: '2026-12-01', supplierDitanya: 'GMT' },
          { tanggal: '2026-12-14', supplierDitanya: 'BRADER' },
        ],
        refDateStr: '2026-12-14',
      }
    );
    assert.equal(eolEval.statusDevice, 'Tua/EOL');
    assert.equal(eolEval.saranBufferQty, 0, 'EOL device must never get overstock buffer');

    // 4. Ex-Laris 180H (Jual 90H = 0, Baseline/180H ramai, Device Aktif) -> pulled back into PO!
    const exLarisEval = evaluateScarcityRecord(
      {
        kunciLangka: 'LCD REDMI 13C | INCELL',
        kodeGrup: 'LCD REDMI 13C',
        namaGrupItem: 'LCD REDMI 13C',
        gradeVarian: 'INCELL',
        tahunRilis: 2023,
        lifecycle: 'PRIME',
        tglTerakhirKosong: '2026-12-10',
        baselineJual90H: 36,
        jual90HSekarang: 0,
        jual180H: 72,
        stokTotalSekarang: 0,
      },
      {
        riwayat90H: [{ tanggal: '2026-12-10', supplierDitanya: 'GMT, BRADER' }],
        refDateStr: '2026-12-14',
      }
    );
    assert.equal(exLarisEval.isExLaris, true);
    assert.equal(exLarisEval.statusLangka, 'Kritis');
    assert.ok(exLarisEval.saranBufferQty > 0);

    // 5. Workbook round-trip write & read
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ketoko-langka-'));
    try {
      const wbPath = path.join(tmpDir, 'Barang_Langka.xlsx');
      await writeBarangLangkaWorkbook(
        wbPath,
        {
          rekap: [activeEval, eolEval, exLarisEval],
          riwayat: [
            {
              tanggal: '2026-12-14',
              sumber: 'WA',
              kunciLangka: activeEval.kunciLangka,
              kodeGrup: activeEval.kodeGrup,
              namaItem: 'LCD SAM A15 OLED',
              gradeVarian: 'OLED',
              supplierDitanya: 'GMT, BRADER',
              qtyMinta: 5,
              qtyDapat: 0,
              qtyKurang: 5,
              keterangan: 'Kosong sampai supplier terakhir',
            },
          ],
        },
        { overwrite: true }
      );
      const reloaded = await readBarangLangkaWorkbook(wbPath);
      assert.equal(reloaded.exists, true);
      assert.equal(reloaded.rekap.length, 3);
      assert.equal(reloaded.riwayat.length, 1);

      // 6. Supplier READY alert respects Grade (OLED matches OLED, does NOT falsely match INCELL)
      const supAlerts = matchSupplierItemsAgainstLangka(
        [
          { rawItem: 'LCD SAM A15 INCELL HITAM' }, // beda grade!
          { rawItem: 'LCD SAM A15 OLED SUPER' }, // cocok grade OLED!
        ],
        reloaded.rekap
      );
      assert.equal(supAlerts.length, 1);
      assert.equal(supAlerts[0].supplierItem, 'LCD SAM A15 OLED SUPER');

      // 7. PO enrichment pulls EX-LARIS back into PO rows & skips EOL
      const poRows = [{ key: 'LCD SAM A15', totalKeluar: 30, saranBeli: 4 }];
      const lookup = buildLangkaLookupForPo(reloaded.rekap);
      const { matchedCount, exLarisPulled } = enrichRowsWithLangka(poRows, lookup);
      assert.equal(matchedCount, 2);
      assert.equal(exLarisPulled, 1, 'EX-LARIS active device must be pulled back into PO');
      assert.ok(poRows.some((r) => r.key === 'LCD REDMI 13C' && /EX-LARIS/i.test(r.statusLangka)));
      assert.equal(poRows.some((r) => r.key === 'LCD SAM J4'), false, 'EOL device must not be pulled as EX-LARIS');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  await test('Lost Sales Backlog: multi-branch Auto-Close, TSGD Siap Transfer anti-double-PO, 30d vs 90d expiry & workbook round-trip', async () => {
    // 1. Multi-branch partial ready: UTM ready (>0), TSBJ still 0 -> UTM moves to ready, TSBJ stays pending
    const partialBranch = evaluateLostSalesRecord(
      {
        kunciLs: 'EKSISTING | LCD SAM A15',
        tipeItem: 'EKSISTING',
        namaGrupItem: 'LCD SAM A15',
        tahunRilis: 2024,
        lifecycle: 'PRIME',
        cabangBelumTerpenuhi: 'TSBJ, UTM',
        cabangSudahReady: '',
        totalFrekuensi: 3,
        tglPertamaDiminta: '2026-11-25',
        tglTerakhirDiminta: '2026-11-26', // 19 hari lalu (>14H, masih <30H!)
      },
      {
        branchStocksByGrup: new Map([['LCD SAM A15', { TSBJ: 0, UTM: 2 }]]),
        stokTsgd: 0,
        refDateStr: '2026-12-15',
      }
    );
    assert.equal(partialBranch.cabangBelumTerpenuhi, 'TSBJ');
    assert.equal(partialBranch.cabangSudahReady, 'UTM');
    assert.equal(partialBranch.statusBacklog, 'Belum Order', 'Item >14H but <30H must stay active in PO radar');

    // 2. When TSBJ also becomes ready -> Auto-Close Selesai!
    const allReady = evaluateLostSalesRecord(partialBranch, {
      branchStocksByGrup: new Map([['LCD SAM A15', { TSBJ: 1, UTM: 2 }]]),
      stokTsgd: 0,
      refDateStr: '2026-12-15',
    });
    assert.equal(allReady.statusBacklog, 'Selesai');
    assert.equal(allReady.cabangBelumTerpenuhi, '');

    // 3. Stok TSGD ready (no Outstanding PO needed) -> Siap Transfer & excluded from PO radar; auto-closes after 3 days
    const siapTf = evaluateLostSalesRecord(partialBranch, {
      branchStocksByGrup: new Map([['LCD SAM A15', { TSBJ: 0, UTM: 2 }]]),
      stokTsgd: 5,
      refDateStr: '2026-12-15',
    });
    assert.equal(siapTf.statusBacklog, 'Siap Transfer');
    assert.equal(buildActiveLostSalesMapForPo([siapTf]).size, 0, 'Siap Transfer must NOT trigger PO double-buy');

    const autoClosedTf = evaluateLostSalesRecord(siapTf, {
      branchStocksByGrup: new Map([['LCD SAM A15', { TSBJ: 0, UTM: 2 }]]),
      stokTsgd: 5,
      refDateStr: '2026-12-18', // 3 hari di Siap Transfer tanpa permintaan ulang
    });
    assert.equal(autoClosedTf.statusBacklog, 'Selesai');

    // 4. Separate expiry: EKSISTING >30H -> Kedaluwarsa, ITEM_BARU 45H -> tetap aktif untuk Supplier!
    const expiredExisting = evaluateLostSalesRecord(
      {
        kunciLs: 'EKSISTING | BATT OLD',
        tipeItem: 'EKSISTING',
        namaGrupItem: 'BATT OLD',
        cabangBelumTerpenuhi: 'TSBJ',
        tglTerakhirDiminta: '2026-11-01',
      },
      { refDateStr: '2026-12-15' }
    );
    assert.equal(expiredExisting.statusBacklog, 'Kedaluwarsa');

    const activeNewItem = evaluateLostSalesRecord(
      {
        kunciLs: 'ITEM_BARU | LCD INF HOT 50 PRO',
        tipeItem: 'ITEM_BARU',
        namaGrupItem: 'LCD INF HOT 50 PRO',
        tahunRilis: 2024,
        lifecycle: 'NEW',
        cabangBelumTerpenuhi: 'TSBJ, TSSR',
        totalFrekuensi: 4,
        tglPertamaDiminta: '2026-10-30',
        tglTerakhirDiminta: '2026-10-31', // 45 hari lalu (<90H)
      },
      { refDateStr: '2026-12-15' }
    );
    assert.equal(activeNewItem.statusBacklog, 'Belum Order');
    assert.equal(getActiveLostSalesForSupplier([expiredExisting, activeNewItem]).length, 1);

    // 5. Workbook round-trip
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ketoko-ls-backlog-'));
    try {
      const wbPath = path.join(tmpDir, 'Lost_Sales_Backlog.xlsx');
      await writeLostSalesBacklogWorkbook(
        wbPath,
        {
          backlog: [partialBranch, allReady, activeNewItem],
          riwayat: [
            {
              tanggal: '2026-11-26',
              cabang: 'TSBJ',
              kunciLs: partialBranch.kunciLs,
              tipeItem: 'EKSISTING',
              namaGrupItem: 'LCD SAM A15',
              frekuensi: 3,
              sumberFile: '03_Lost_Sales_2026-11-26.xlsx',
            },
          ],
        },
        { overwrite: true }
      );
      const reloaded = await readLostSalesBacklogWorkbook(wbPath);
      assert.equal(reloaded.exists, true);
      assert.equal(reloaded.backlog.length, 3);
      assert.equal(reloaded.riwayat.length, 1);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  await test('FSN Per-Category: independent cutoffs, tiny-category guard, 0-sales NON-MOVING & dynamic smFast/smMed/smSlow in buildRows', async () => {
    const fsn = classifyFsnPerCategory([
      { category: 'LCD TOUCHSCREEN', netQty: 100 },
      { category: 'LCD TOUCHSCREEN', netQty: 60 },
      { category: 'LCD TOUCHSCREEN', netQty: 40 },
      { category: 'LCD TOUCHSCREEN', netQty: 20 },
      { category: 'LCD TOUCHSCREEN', netQty: 10 },
      { category: 'BACKDOOR', netQty: 10 },
      { category: 'BACKDOOR', netQty: 6 },
      { category: 'BACKDOOR', netQty: 4 },
      { category: 'BACKDOOR', netQty: 2 },
      { category: 'BACKDOOR', netQty: 1 },
      { category: 'TINY_LOW', netQty: 2 },
      { category: 'TINY_HIGH', netQty: 12 },
    ]);

    assert.equal(fsn.classify('LCD TOUCHSCREEN', 100), 'FAST');
    assert.equal(fsn.classify('LCD TOUCHSCREEN', 10), 'SLOW');
    assert.equal(fsn.classify('BACKDOOR', 10), 'FAST', '10 pcs in BACKDOOR must be FAST while 10 pcs in LCD is SLOW');
    assert.equal(fsn.classify('TINY_LOW', 2), 'SLOW', '1-item category with 2 pcs must not be promoted to FAST');
    assert.equal(fsn.classify('TINY_HIGH', 12), 'FAST');
    assert.equal(fsn.classify('LCD TOUCHSCREEN', 0), 'NON-MOVING');
    assert.equal(fsn.classify('LCD TOUCHSCREEN', -5), 'NON-MOVING');
    assert.equal(fsn.classify('', 1), 'SLOW');

    const aggMap = new Map([
      ['LCD FAST', { key: 'LCD FAST', subLabel: 'LCD', branches: new Set(['UTM']), branchStocks: { UTM: 0 }, branchKeluar: { UTM: 90 }, totalKeluar: 90, totalStokCab: 0, totalKebutuhan: 9, totalEstPo: 900000 }],
      ['LCD MED', { key: 'LCD MED', subLabel: 'LCD', branches: new Set(['UTM']), branchStocks: { UTM: 0 }, branchKeluar: { UTM: 30 }, totalKeluar: 30, totalStokCab: 0, totalKebutuhan: 3, totalEstPo: 300000 }],
      ['LCD SLOW', { key: 'LCD SLOW', subLabel: 'LCD', branches: new Set(['UTM']), branchStocks: { UTM: 0 }, branchKeluar: { UTM: 10 }, totalKeluar: 10, totalStokCab: 0, totalKebutuhan: 1, totalEstPo: 100000 }],
      ['LCD SLOW2', { key: 'LCD SLOW2', subLabel: 'LCD', branches: new Set(['UTM']), branchStocks: { UTM: 0 }, branchKeluar: { UTM: 5 }, totalKeluar: 5, totalStokCab: 0, totalKebutuhan: 1, totalEstPo: 100000 }],
      ['LCD SLOW3', { key: 'LCD SLOW3', subLabel: 'LCD', branches: new Set(['UTM']), branchStocks: { UTM: 0 }, branchKeluar: { UTM: 2 }, totalKeluar: 2, totalStokCab: 0, totalKebutuhan: 1, totalEstPo: 100000 }],
      ['LCD ZERO', { key: 'LCD ZERO', subLabel: 'LCD', branches: new Set(['UTM']), branchStocks: { UTM: 0 }, branchKeluar: { UTM: 0 }, totalKeluar: 0, totalStokCab: 0, totalKebutuhan: 0, totalEstPo: 0 }],
    ]);

    const rows = buildRows(
      aggMap,
      new Map(),
      new Map(),
      new Map(),
      { useNetSales: false },
      { periode: 90, sm: 9, smFast: 14, smMed: 9, smSlow: 5, batasLaris: 10 }
    );
    const byKey = new Map(rows.map((r) => [r.key, r]));
    assert.equal(byKey.get('LCD FAST').kelasGerak, 'FAST');
    assert.equal(byKey.get('LCD FAST').saranBeli, 14, 'FAST (90/90 * 14 = 14) must get 14-day buffer');
    assert.equal(byKey.get('LCD MED').kelasGerak, 'MEDIUM');
    assert.equal(byKey.get('LCD MED').saranBeli, 3, 'MEDIUM (30/90 * 9 = 3) must get 9-day buffer');
    assert.equal(byKey.get('LCD SLOW').kelasGerak, 'SLOW');
    assert.equal(byKey.get('LCD SLOW').saranBeli, 1, 'SLOW (ceil(10/90 * 5) = 1) must get 5-day buffer');
    assert.equal(byKey.get('LCD ZERO').kelasGerak, 'NON-MOVING');
    assert.equal(byKey.get('LCD ZERO').saranBeli, 0, 'NON-MOVING must get 0 Saran Beli');
  });

  // 14. Katalog_Item_Baru: auto-sync, auto-close, re-evaluasi naik kelas, auto-archive >90H, & workbook round-trip
  await test('Katalog_Item_Baru: auto-sync, auto-close, re-evaluate upgrade & auto-archive >90d', async () => {
    const firstSync = syncKatalogItemBaru({
      existing: { active: [], archived: [] },
      incomingBaru: [
        {
          rawItem: 'lcd+ts vivo y28 bl ogs',
          suggestedName: 'LCD TS VIVO Y28 BLACK OGS',
          suggestedRak: 'LCD TS VIVO Y28 BLACK',
          keterangan: 'VIVO Y28',
          category: 'LCD OG SUPER',
          saranRiset: 'TUNDA',
          buktiInternal: 'belum ada demand',
          ketokoJenis: 'LCD TOUCHSCREEN',
          ketokoMerek: 'OGS',
        },
        {
          rawItem: 'simtray opp a16 gold',
          suggestedName: 'SIMTRAY OPPO A16 GOLD',
          suggestedRak: 'SIMTRAY OPPO A16 GOLD',
          keterangan: 'OPPO A16',
          category: 'SIMTRAY',
          saranRiset: 'TUNDA',
          buktiInternal: 'HP LEGACY',
          ketokoJenis: 'SIMTRAY',
          ketokoMerek: 'OPPO',
        },
        {
          rawItem: 'batt redmi 14c bn-5q ori 100a',
          suggestedName: 'BATT XMI REDMI 14C BN-5Q ORI 100A',
          suggestedRak: 'BATT XMI REDMI 14C BN-5Q',
          keterangan: 'REDMI 14C / BN-5Q',
          category: 'BATERAI 100A',
          saranRiset: 'TES STOK',
          buktiInternal: 'HP NEW + Part Inti',
          ketokoJenis: 'BATTERY',
          ketokoMerek: 'ORI 100A',
        },
      ],
      supplierName: 'GMT',
      dateStr: '2026-09-01',
    });
    assert.equal(firstSync.active.length, 3);
    assert.equal(firstSync.summary.addedCount, 3);

    // 100 hari kemudian:
    // - batt redmi 14c sudah masuk Datasheet -> Auto-Close (SUDAH MASUK DB)
    // - lcd vivo y28 sekarang dicari di Lost Sales -> Naik Kelas (TUNDA -> WAJIB BELI)
    // - simtray opp a16 tetap TUNDA > 90 hari & tidak ditandai Y -> Auto-Archive
    const secondSync = syncKatalogItemBaru({
      existing: firstSync,
      incomingBaru: [],
      supplierName: 'GMT',
      dateStr: '2026-12-17',
      isInDatasheetFn: (rec) => rec.rawItem.includes('redmi 14c'),
      reEvaluateFn: (rec) => {
        if (rec.rawItem.includes('vivo y28')) {
          return { saranRiset: 'WAJIB BELI', buktiInternal: 'Dicari di Lost Sales' };
        }
        return { saranRiset: rec.saranRiset, buktiInternal: rec.buktiInternal };
      },
      archiveAfterDays: 90,
    });
    assert.equal(secondSync.summary.autoClosedCount, 1, 'Item masuk DB harus auto-close');
    assert.equal(secondSync.summary.autoArchivedCount, 1, 'Item TUNDA >90H harus auto-archive');
    assert.equal(secondSync.summary.upgradedCount, 1, 'Item lama yang ramai harus naik kelas');
    assert.equal(secondSync.active.length, 1);
    assert.equal(secondSync.active[0].saranRiset, 'WAJIB BELI');
    assert.ok(secondSync.active[0].statusKatalog.startsWith('NAIK KELAS'));

    // Workbook round-trip test
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ketoko-katalog-test-'));
    try {
      const target = path.join(tmpDir, 'Katalog_Item_Baru.xlsx');
      secondSync.active[0].pilih = 'Y';
      secondSync.active[0].qtyCobaBeli = 2;
      await writeKatalogItemBaruWorkbook(target, secondSync, { overwrite: true });
      const reloaded = await readKatalogItemBaruWorkbook(target);
      assert.equal(reloaded.exists, true);
      assert.equal(reloaded.active.length, 1);
      assert.equal(reloaded.active[0].pilih, 'Y');
      assert.equal(reloaded.active[0].qtyCobaBeli, 2);
      assert.equal(reloaded.archived.length, 2);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  console.log(`\nALL ${passed} ENGINE UNIT TESTS PASSED.`);
}

run().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
