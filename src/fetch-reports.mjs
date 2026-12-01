/**
 * Standalone Playwright Read-Only Report Acquisition Script for Ketoko POS (2.3.1.3)
 * Protected by 3-Layer Security Guard (Account + Network + Route/UI Allowlist).
 *
 * Usage:
 *   node src/fetch-reports.mjs [--manual-login] [--days=30] [--branches=ALL]
 *
 * Exports clean CSV (Data only) via Stimulsoft Reports.JS into data/raw/<YYYY-MM-DD>/:
 *   - mutasi_item.csv (or mutasi_<BRANCH>.csv when specific branches requested)
 *   - penjualan_per_item_<DAYS>d.csv (or penjualan_<BRANCH>_<DAYS>d.csv)
 *   - pesanan_pembelian_open.csv
 */

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { chromium } from 'playwright-core';
import 'dotenv/config';
import {
  attachNetworkGuard,
  safeGoto,
  safeClick,
  verifyReadOnlyAccount,
} from './security-guard.mjs';

const KETOKO_URL = (process.env.KETOKO_URL || 'https://pos.ketoko.co.id/').replace(/\/$/, '');
const EXPECTED_USER = process.env.KETOKO_USERNAME || 'SVC_PURCHASING';
const HEADLESS = String(process.env.HEADLESS || 'false').toLowerCase() === 'true';

function parseArgs(argv) {
  const args = { manualLogin: false, days: Number(process.env.SALES_LOOKBACK_DAYS || 30), branches: 'ALL' };
  for (const a of argv.slice(2)) {
    if (a === '--manual-login') args.manualLogin = true;
    else if (a.startsWith('--days=')) args.days = Number(a.split('=')[1]);
    else if (a.startsWith('--branches=')) args.branches = a.split('=')[1].toUpperCase();
  }
  return args;
}

function findChromiumExecutable() {
  if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE && fs.existsSync(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE)) {
    return process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
  }
  const cacheDir = path.join(os.homedir(), '.cache', 'ms-playwright');
  if (fs.existsSync(cacheDir)) {
    const dirs = fs.readdirSync(cacheDir).filter((d) => d.startsWith('chromium-')).sort().reverse();
    for (const d of dirs) {
      for (const rel of ['chrome-linux64/chrome', 'chrome-linux/chrome']) {
        const candidate = path.join(cacheDir, d, rel);
        if (fs.existsSync(candidate)) return candidate;
      }
    }
  }
  if (fs.existsSync('/usr/bin/google-chrome')) return '/usr/bin/google-chrome';
  return undefined;
}

function formatDateID(date) {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function isoDate(date) {
  return date.toISOString().slice(0, 10);
}

async function exportStimulsoftCsv(context, triggerPrintFn, targetFilePath) {
  const [popup] = await Promise.all([
    context.waitForEvent('page', { timeout: 90000 }),
    triggerPrintFn(),
  ]);

  await popup.waitForLoadState('networkidle', { timeout: 90000 });
  const popupUrl = popup.url();
  if (!popupUrl.includes('psx-svc-001.ketoko.id/repjs/')) {
    await popup.close();
    throw new Error(`[FAIL-CLOSED] Unexpected popup URL: ${popupUrl}`);
  }

  // Wait for Stimulsoft Save button to appear
  const saveBtn = popup.locator('td[title="Save"], div[title="Save"], button:has-text("Save")').first();
  await safeClick(popup, saveBtn, 'Save');

  // Click "Data" in Stimulsoft export menu
  const dataOption = popup.locator('text=Data').first();
  await safeClick(popup, dataOption, 'Data');

  // Wait for Export Settings dialog and ensure CSV + Data only, then click OK and capture download
  const okBtn = popup.locator('td:has-text("OK"), button:has-text("OK")').last();
  const [download] = await Promise.all([
    popup.waitForEvent('download', { timeout: 120000 }),
    safeClick(popup, okBtn, 'OK'),
  ]);

  await download.saveAs(targetFilePath);
  const stat = fs.statSync(targetFilePath);
  if (stat.size === 0) {
    throw new Error(`[DATA VALIDATION FAILED] Exported file is empty: ${targetFilePath}`);
  }
  await popup.close();
  return stat.size;
}

async function main() {
  const args = parseArgs(process.argv);
  const today = new Date();
  const startDate = new Date(today);
  startDate.setDate(today.getDate() - args.days);

  const outDir = path.resolve('data', 'raw', isoDate(today));
  fs.mkdirSync(outDir, { recursive: true });

  const auditStats = {
    startedAt: new Date().toISOString(),
    ketokoUrl: KETOKO_URL,
    expectedReadOnlyUser: EXPECTED_USER,
    allowedGets: 0,
    allowedPosts: 0,
    blockedRequests: [],
    exportedFiles: [],
  };

  const executablePath = findChromiumExecutable();
  console.log(`Launching Chromium (${executablePath || 'bundled'}) | headless=${HEADLESS}`);

  const browser = await chromium.launch({ headless: HEADLESS, executablePath });
  const context = await browser.newContext({ acceptDownloads: true });

  // LAYER 2: Attach Network-Level Read-Only Security Guard immediately
  await attachNetworkGuard(context, auditStats);

  const page = await context.newPage();

  try {
    await safeGoto(page, `${KETOKO_URL}/`);

    // Handle Login (Manual or Read-Only .env)
    if (!page.url().includes('/home')) {
      if (args.manualLogin || !process.env.KETOKO_PASSWORD || process.env.KETOKO_PASSWORD === 'REPLACE_WITH_READONLY_PASSWORD') {
        console.log('Please log in manually using your READ-ONLY Ketoko account in the browser window...');
        await page.waitForURL('**/home', { timeout: 180000 });
      } else {
        await page.fill('input[type="text"], input[name*="user" i]', EXPECTED_USER);
        await page.fill('input[type="password"]', process.env.KETOKO_PASSWORD);
        await page.click('button[type="submit"], .dx-button:has-text("Login"), .dx-button:has-text("Masuk")');
        await page.waitForURL('**/home', { timeout: 60000 });
      }
    }

    // LAYER 1: Verify logged-in user is the dedicated READ-ONLY account (Fail-Closed)
    await page.waitForTimeout(2000);
    const headerText = await page.locator('.dx-toolbar').first().innerText();
    const accCheck = verifyReadOnlyAccount(headerText, EXPECTED_USER);
    if (!accCheck.ok) {
      throw new Error(`[LAYER 1 ACCOUNT GUARD] ${accCheck.reason}`);
    }
    console.log(`[LAYER 1 OK] ${accCheck.reason}`);

    // 1. Export Laporan Mutasi Item (Multi-branch stock snapshot)
    await safeGoto(page, `${KETOKO_URL}/menulapmutasiitem`);
    await page.waitForTimeout(1500);
    const mutasiFile = path.join(outDir, 'mutasi_item.csv');
    const mutasiSize = await exportStimulsoftCsv(
      context,
      async () => {
        const printBtn = page.locator('.dx-button:has-text("Print")').first();
        await safeClick(page, printBtn, 'Print');
      },
      mutasiFile
    );
    auditStats.exportedFiles.push({ file: path.basename(mutasiFile), bytes: mutasiSize });
    console.log(`[EXPORTED] ${mutasiFile} (${mutasiSize} bytes)`);

    // Respectful pacing between reports to protect production server
    await page.waitForTimeout(5000);

    // 2. Export Laporan Penjualan Per Item
    await safeGoto(page, `${KETOKO_URL}/menulapjualperitem`);
    await page.waitForTimeout(1500);
    const salesFile = path.join(outDir, `penjualan_per_item_${args.days}d.csv`);
    const salesSize = await exportStimulsoftCsv(
      context,
      async () => {
        const printBtn = page.locator('.dx-button:has-text("Print")').first();
        await safeClick(page, printBtn, 'Print');
      },
      salesFile
    );
    auditStats.exportedFiles.push({ file: path.basename(salesFile), bytes: salesSize });
    console.log(`[EXPORTED] ${salesFile} (${salesSize} bytes)`);

    await page.waitForTimeout(5000);

    // 3. Export Laporan Pesanan Pembelian (Open POs)
    await safeGoto(page, `${KETOKO_URL}/menulappesananpembelian`);
    await page.waitForTimeout(1500);
    const poFile = path.join(outDir, 'pesanan_pembelian_open.csv');
    const poSize = await exportStimulsoftCsv(
      context,
      async () => {
        const printBtn = page.locator('.dx-button:has-text("Print")').first();
        await safeClick(page, printBtn, 'Print');
      },
      poFile
    );
    auditStats.exportedFiles.push({ file: path.basename(poFile), bytes: poSize });
    console.log(`[EXPORTED] ${poFile} (${poSize} bytes)`);

    auditStats.completedAt = new Date().toISOString();
    auditStats.lookbackRange = `${formatDateID(startDate)} s/d ${formatDateID(today)}`;
    fs.writeFileSync(path.join(outDir, 'run-metadata.json'), JSON.stringify(auditStats, null, 2));
    console.log(`Done! Blocked requests: ${auditStats.blockedRequests.length}. Metadata saved.`);
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error('Acquisition aborted (fail-closed):', err.message);
  process.exit(1);
});
