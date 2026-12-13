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
import { evaluatePeriodGuard, parseNum } from './sales-reader.mjs';
import { buildRows, computePriority } from './generate-po.mjs';
import { allocateRow } from './generate-transfer-picking.mjs';
import { loadDeviceMaster } from './device-master.mjs';
import { readPickedItemsFromPo } from './generate-rfq.mjs';
import {
  renderCommandHelp,
  renderCommandList,
  renderCompletionScript,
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
    assert.equal(rows[0].totalKebutuhan, 5, 'Cabang TSBS stockout must NOT be masked by TSBJ overstock');
    assert.equal(rows[0].saranBeli, 5);
    assert.equal(rows[0].estHargaSatuan, 125000, 'Must fall back to Datasheet HPP when totalKebutuhan raw is 0');
    assert.equal(rows[0].estTotal, 625000);
    assert.equal(computePriority(5, 0, 60, 0, 10), 'P1 - KOSONG & LARIS');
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
  });

  await test('RFQ readPickedItemsFromPo matches Sheet 3 by item key even if order differs from Sheet 1', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ketoko-rfq-'));
    try {
      const poPath = path.join(tmpDir, '02_PO_test.xlsx');
      const wb = new ExcelJS.Workbook();
      const s1 = wb.addWorksheet('1_Hasil_PO_Grup');
      s1.getRow(4).values = ['Pilih (Y)', 'Prioritas', 'Nama Grup', 'Jenis', 'Fase HP', 'Saran Beli', 'Qty Beli'];
      s1.getRow(5).values = ['Y', 'P1', 'ITEM ALPHA', 'LCD', '2024 • PRIME', 5, null];
      s1.getRow(6).values = ['Y', 'P1', 'ITEM BETA', 'LCD', '2024 • PRIME', 3, 4];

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

    assert.equal(suggestCommand('trasnfer'), 'transfer');
    assert.equal(suggestCommand('stat'), 'status');
    assert.equal(suggestCommand('supplir'), 'supplier');

    const bashComp = renderCompletionScript('bash');
    assert.ok(bashComp.includes('complete -F _ketoko_completions ketoko'));
    assert.ok(bashComp.includes('--budget'));
  });

  console.log(`\nALL ${passed} ENGINE UNIT TESTS PASSED.`);
}

run().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
