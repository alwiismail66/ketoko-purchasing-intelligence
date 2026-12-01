/**
 * Deterministic Purchasing Intelligence Engine & Multi-Sheet Excel Report Generator
 *
 * Reads clean Stimulsoft CSV exports from data/raw/<YYYY-MM-DD>/ and produces:
 *   output/purchasing_plan_<YYYY-MM-DD>.xlsx
 *
 * Usage:
 *   node src/analyze-purchasing.mjs [--date=2026-12-01] [--days=30] [--lead-time=5] [--target-days=0] [--budget=0]
 *
 * Notes:
 *   - If --target-days=0 (default), uses ABC-tiered coverage targets: A=28d, B=21d, C=14d.
 *   - If --target-days=N (>0), uses uniform N-day coverage for all active selling SKUs.
 *   - If --budget=N (>0), applies Priority-Based Budget Allocation (IDR).
 */

import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';

function parseArgs(argv) {
  const opts = {
    date: '',
    days: 30,
    leadTime: 5,
    safetyDays: 4,
    targetDays: 0, // 0 = ABC-tiered (A=28, B=21, C=14)
    budget: 0, // 0 = unlimited
  };
  for (const a of argv.slice(2)) {
    if (a.startsWith('--date=')) opts.date = a.split('=')[1];
    else if (a.startsWith('--days=')) opts.days = Number(a.split('=')[1]);
    else if (a.startsWith('--lead-time=')) opts.leadTime = Number(a.split('=')[1]);
    else if (a.startsWith('--safety-days=')) opts.safetyDays = Number(a.split('=')[1]);
    else if (a.startsWith('--target-days=')) opts.targetDays = Number(a.split('=')[1]);
    else if (a.startsWith('--budget=')) opts.budget = Number(a.split('=')[1]);
  }
  return opts;
}

function parseCsvLine(line) {
  const result = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  result.push(cur);
  return result;
}

function readCsv(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];
  const headers = parseCsvLine(lines[0]).map((h) => h.trim());
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const vals = parseCsvLine(lines[i]);
    const obj = {};
    for (let j = 0; j < headers.length; j++) {
      obj[headers[j]] = (vals[j] ?? '').trim();
    }
    rows.push(obj);
  }
  return rows;
}

function parseNum(str) {
  if (!str) return 0;
  const cleaned = String(str).replace(/,/g, '').trim();
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

function findLatestDateDir(rawBaseDir) {
  if (!fs.existsSync(rawBaseDir)) return null;
  const dirs = fs
    .readdirSync(rawBaseDir)
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && fs.statSync(path.join(rawBaseDir, d)).isDirectory())
    .sort()
    .reverse();
  return dirs[0] || null;
}

function formatRp(n) {
  return `Rp ${Math.round(n).toLocaleString('id-ID')}`;
}

async function main() {
  const opts = parseArgs(process.argv);
  const rawBaseDir = path.resolve('data', 'raw');
  const dateFolder = opts.date || findLatestDateDir(rawBaseDir);
  if (!dateFolder) {
    throw new Error('No dated folder found in data/raw/YYYY-MM-DD/');
  }

  const dataDir = path.join(rawBaseDir, dateFolder);
  const mutasiPath = path.join(dataDir, 'mutasi_item.csv');
  const salesPath = path.join(dataDir, `penjualan_per_item_${opts.days}d.csv`);
  const poPath = path.join(dataDir, 'pesanan_pembelian_open.csv');

  if (!fs.existsSync(mutasiPath) || !fs.existsSync(salesPath)) {
    throw new Error(`Missing required CSV files in ${dataDir} (need mutasi_item.csv and penjualan_per_item_${opts.days}d.csv)`);
  }

  const mutasiRows = readCsv(mutasiPath);
  const salesRows = readCsv(salesPath);
  const poRows = fs.existsSync(poPath) ? readCsv(poPath) : [];

  // 1. Aggregate Stock & HPP AVG from mutasi_item.csv
  // Columns: Text1=Kode Item, Text2=Nama Item, Text10=Dept, Text11=Satuan, Text32=Akhir, Text35=Nilai Akhir
  const stockMap = new Map();
  let totalStockValue = 0;
  let totalStockUnits = 0;

  for (const r of mutasiRows) {
    const code = r.Text1;
    if (!code) continue;
    const qty = parseNum(r.Text32);
    const value = parseNum(r.Text35);
    totalStockUnits += qty;
    totalStockValue += value;

    const prev = stockMap.get(code) || {
      code,
      name: r.Text2,
      unit: r.Text11 || 'PCS',
      stockQty: 0,
      stockValue: 0,
    };
    prev.stockQty += qty;
    prev.stockValue += value;
    stockMap.set(code, prev);
  }

  // 2. Aggregate Open POs from pesanan_pembelian_open.csv
  // Columns: Text6=No, Text19=Kode Item, Text21=Nama Item, Text23=Jml, Text25=Satuan, Text27=Harga, Text29=Pot%, Text31=Total
  const openPoMap = new Map();
  const openPoList = [];
  for (const r of poRows) {
    const code = r.Text19;
    if (!code) continue;
    const qty = parseNum(r.Text23);
    const price = parseNum(r.Text27);
    const total = parseNum(r.Text31);
    openPoList.push({
      no: r.Text6,
      code,
      name: r.Text21,
      qty,
      unit: r.Text25 || 'PCS',
      price,
      discountPct: parseNum(r.Text29),
      total,
    });
    const prev = openPoMap.get(code) || { openPoQty: 0, poUnitPrice: 0, openPoValue: 0 };
    prev.openPoQty += qty;
    prev.openPoValue += total;
    if (price > 0) prev.poUnitPrice = price;
    openPoMap.set(code, prev);
  }

  // 3. Aggregate 30-day Sales from penjualan_per_item_30d.csv
  // Columns: Text20=Kode Item, Text31=Nama Item, Text24=Jenis, Text6=Merek, Text10=Jumlah, Text29=Satuan, Text35=Total Harga
  const salesMap = new Map();
  let totalSalesRevenue = 0;
  let totalSalesUnits = 0;

  for (const r of salesRows) {
    const code = r.Text20;
    if (!code) continue;
    const qty = parseNum(r.Text10);
    const rev = parseNum(r.Text35);
    totalSalesUnits += qty;
    totalSalesRevenue += rev;

    const prev = salesMap.get(code) || {
      code,
      name: r.Text31,
      category: r.Text24 || '-',
      brand: r.Text6 || '-',
      unit: r.Text29 || 'PCS',
      soldQty: 0,
      soldRev: 0,
    };
    prev.soldQty += qty;
    prev.soldRev += rev;
    salesMap.set(code, prev);
  }

  // 4. ABC Classification by 30-day Revenue
  const sellingItems = Array.from(salesMap.values()).sort((a, b) => b.soldRev - a.soldRev);
  let cumRev = 0;
  for (const item of sellingItems) {
    cumRev += item.soldRev;
    const share = totalSalesRevenue > 0 ? cumRev / totalSalesRevenue : 1;
    if (share <= 0.80) item.abc = 'A';
    else if (share <= 0.95) item.abc = 'B';
    else item.abc = 'C';
  }

  // 5. Build Replenishment Recommendations for all selling SKUs
  const recommendations = [];
  let hppEstimatedCount = 0;

  for (const s of sellingItems) {
    const st = stockMap.get(s.code);
    const po = openPoMap.get(s.code);

    const stockQty = st ? st.stockQty : 0;
    const stockValue = st ? st.stockValue : 0;
    const openPoQty = po ? po.openPoQty : 0;
    const effectiveStock = stockQty + openPoQty;

    const dailyVelocity = s.soldQty / opts.days;
    const avgSellingPrice = s.soldQty > 0 ? s.soldRev / s.soldQty : 0;

    // Determine Unit Cost (HPP AVG -> PO Price -> 70% Avg Selling Price fallback)
    let unitCost = 0;
    let costSource = 'HPP_AVG';
    if (stockQty > 0 && stockValue > 0) {
      unitCost = stockValue / stockQty;
    } else if (po && po.poUnitPrice > 0) {
      unitCost = po.poUnitPrice;
      costSource = 'OPEN_PO_PRICE';
    } else {
      unitCost = avgSellingPrice * 0.7;
      costSource = 'EST_70PCT_SELL';
      hppEstimatedCount += 1;
    }

    const coverageDays = dailyVelocity > 0 ? stockQty / dailyVelocity : 999;
    const effectiveCoverageDays = dailyVelocity > 0 ? effectiveStock / dailyVelocity : 999;

    const targetDays =
      opts.targetDays > 0 ? opts.targetDays : s.abc === 'A' ? 28 : s.abc === 'B' ? 21 : 14;
    const ropDays = opts.leadTime + opts.safetyDays;

    const targetQty = Math.ceil(dailyVelocity * targetDays);
    const rawOrderQty = Math.max(0, targetQty - effectiveStock);

    let status = 'HEALTHY';
    let priorityRank = 4;
    if (stockQty <= 0 && s.soldQty > 0) {
      status = 'OUT_OF_STOCK_SELLING';
      priorityRank = 1;
    } else if (effectiveCoverageDays < opts.leadTime) {
      status = 'CRITICAL';
      priorityRank = 2;
    } else if (effectiveCoverageDays < ropDays) {
      status = 'WARNING';
      priorityRank = 3;
    } else if (coverageDays > 90) {
      status = 'OVERSTOCK';
      priorityRank = 5;
    }

    const estOrderCost = rawOrderQty * unitCost;

    if (rawOrderQty > 0 && priorityRank <= 4) {
      recommendations.push({
        priorityRank,
        status,
        abc: s.abc,
        code: s.code,
        name: s.name,
        category: s.category,
        brand: s.brand,
        unit: s.unit,
        stockQty,
        openPoQty,
        sold30d: s.soldQty,
        dailyVelocity: Number(dailyVelocity.toFixed(2)),
        coverageDays: Number(Math.min(coverageDays, 999).toFixed(1)),
        targetDays,
        suggestedOrderQty: rawOrderQty,
        unitCost: Math.round(unitCost),
        costSource,
        estOrderCost: Math.round(estOrderCost),
        rev30d: Math.round(s.soldRev),
        budgetStatus: 'IN_BUDGET',
      });
    }
  }

  // Sort by Priority Rank ASC (OOS -> Critical -> Warning -> Normal), then ABC (A -> B -> C), then 30d Revenue DESC
  recommendations.sort((a, b) => {
    if (a.priorityRank !== b.priorityRank) return a.priorityRank - b.priorityRank;
    if (a.abc !== b.abc) return a.abc.localeCompare(b.abc);
    return b.rev30d - a.rev30d;
  });

  // Apply Priority-Based Budget Allocation if --budget > 0
  let cumulativeBudget = 0;
  let inBudgetCount = 0;
  let inBudgetTotal = 0;
  for (const rec of recommendations) {
    if (opts.budget > 0) {
      if (cumulativeBudget + rec.estOrderCost <= opts.budget) {
        cumulativeBudget += rec.estOrderCost;
        rec.budgetStatus = 'IN_BUDGET';
        inBudgetCount += 1;
        inBudgetTotal += rec.estOrderCost;
      } else {
        rec.budgetStatus = 'DEFERRED_OVER_BUDGET';
      }
    } else {
      inBudgetCount += 1;
      inBudgetTotal += rec.estOrderCost;
    }
  }

  // 6. Build Dead Stock & Overstock (> 90 days coverage)
  const deadAndOverstock = [];
  let deadStockCount = 0;
  let deadStockValue = 0;
  let overstockCount = 0;
  let overstockValue = 0;

  for (const st of stockMap.values()) {
    if (st.stockQty <= 0) continue;
    const s = salesMap.get(st.code);
    if (!s || s.soldQty === 0) {
      deadStockCount += 1;
      deadStockValue += st.stockValue;
      deadAndOverstock.push({
        type: 'DEAD_STOCK_30D',
        code: st.code,
        name: st.name,
        unit: st.unit,
        stockQty: st.stockQty,
        sold30d: 0,
        coverageDays: 999,
        stockValue: Math.round(st.stockValue),
      });
    } else {
      const cov = st.stockQty / (s.soldQty / opts.days);
      if (cov > 90) {
        overstockCount += 1;
        overstockValue += st.stockValue;
        deadAndOverstock.push({
          type: 'OVERSTOCK_GT_90D',
          code: st.code,
          name: st.name,
          unit: st.unit,
          stockQty: st.stockQty,
          sold30d: s.soldQty,
          coverageDays: Number(Math.min(cov, 999).toFixed(1)),
          stockValue: Math.round(st.stockValue),
        });
      }
    }
  }
  deadAndOverstock.sort((a, b) => b.stockValue - a.stockValue);

  // 7. Generate Formatted Multi-Sheet Excel Report
  const outDir = path.resolve('output');
  fs.mkdirSync(outDir, { recursive: true });
  const budgetSuffix = opts.budget > 0 ? `_budget_${Math.round(opts.budget / 1e6)}jt` : '';
  const outPath = path.join(outDir, `purchasing_plan_${dateFolder}${budgetSuffix}.xlsx`);

  const wb = new ExcelJS.Workbook();
  wb.creator = 'Ketoko Purchasing Intelligence (Deterministic Engine)';
  wb.created = new Date();

  const headerStyle = {
    font: { bold: true, color: { argb: 'FFFFFFFF' } },
    fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E78' } },
    alignment: { vertical: 'middle', horizontal: 'center' },
  };

  // --- Sheet 1: Executive Summary ---
  const wsSummary = wb.addWorksheet('Executive_Summary');
  wsSummary.columns = [
    { header: 'Metrik / Parameter', key: 'metric', width: 42 },
    { header: 'Nilai', key: 'value', width: 28 },
    { header: 'Keterangan', key: 'note', width: 52 },
  ];
  wsSummary.getRow(1).eachCell((c) => Object.assign(c, headerStyle));

  const totalOrderEst = recommendations.reduce((acc, r) => acc + r.estOrderCost, 0);
  const oosCount = recommendations.filter((r) => r.status === 'OUT_OF_STOCK_SELLING').length;
  const critCount = recommendations.filter((r) => r.status === 'CRITICAL').length;
  const warnCount = recommendations.filter((r) => r.status === 'WARNING').length;

  wsSummary.addRows([
    { metric: 'Tanggal Data Snapshot', value: dateFolder, note: 'Sumber: Stimulsoft CSV (Data only) — Semua Cabang' },
    { metric: 'Periode Histori Penjualan', value: `${opts.days} hari`, note: 'Digunakan untuk hitung sales velocity harian & klasifikasi ABC' },
    { metric: 'Lead Time / Safety Stock Default', value: `${opts.leadTime} hari / ${opts.safetyDays} hari`, note: 'Dapat disesuaikan lewat flag --lead-time & --safety-days' },
    { metric: 'Target Coverage', value: opts.targetDays > 0 ? `${opts.targetDays} hari (seragam)` : 'ABC-Tiered (A=28d, B=21d, C=14d)', note: 'Atur lewat --target-days=N bila ingin seragam' },
    { metric: 'Plafon Budget', value: opts.budget > 0 ? formatRp(opts.budget) : 'Tidak Dibatasi', note: 'Atur lewat --budget=<IDR> untuk alokasi prioritas otomatis' },
    { metric: 'Total SKU Aktif Berstok (>0)', value: stockMap.size, note: `Total ${Math.round(totalStockUnits).toLocaleString('id-ID')} unit` },
    { metric: 'Total Nilai Persediaan (HPP AVG)', value: formatRp(totalStockValue), note: 'Gabungan seluruh cabang/gudang' },
    { metric: 'Total SKU Terjual (30 Hari)', value: salesMap.size, note: `Total ${Math.round(totalSalesUnits).toLocaleString('id-ID')} unit terjual` },
    { metric: 'Open PO Aktif (Line Items)', value: openPoList.length, note: 'Sudah dikurangkan dari rekomendasi order untuk cegah double order' },
    { metric: 'SKU Direkomendasikan Order (Total)', value: recommendations.length, note: `OOS: ${oosCount} | Kritis: ${critCount} | Waspada: ${warnCount}` },
    { metric: 'Estimasi Total Nilai Rekomendasi Order', value: formatRp(totalOrderEst), note: `${inBudgetCount} SKU masuk budget (${formatRp(inBudgetTotal)})` },
    { metric: 'Dead Stock (0 Penjualan 30 Hari)', value: deadStockCount, note: `Modal tertahan: ${formatRp(deadStockValue)}` },
    { metric: 'Overstock (>90 Hari Coverage)', value: overstockCount, note: `Modal tertahan: ${formatRp(overstockValue)}` },
  ]);

  // --- Sheet 2: Order Recommendation ---
  const wsOrder = wb.addWorksheet('Order_Recommendation');
  wsOrder.columns = [
    { header: 'Status', key: 'status', width: 22 },
    { header: 'ABC', key: 'abc', width: 6 },
    { header: 'Kode Item', key: 'code', width: 15 },
    { header: 'Nama Item', key: 'name', width: 44 },
    { header: 'Jenis', key: 'category', width: 18 },
    { header: 'Merek', key: 'brand', width: 18 },
    { header: 'Stok', key: 'stockQty', width: 9 },
    { header: 'Open PO', key: 'openPoQty', width: 10 },
    { header: `Terjual ${opts.days}d`, key: 'sold30d', width: 11 },
    { header: 'Jual/Hari', key: 'dailyVelocity', width: 10 },
    { header: 'Sisa Hari', key: 'coverageDays', width: 10 },
    { header: 'Target Hari', key: 'targetDays', width: 11 },
    { header: 'Saran Order', key: 'suggestedOrderQty', width: 12 },
    { header: 'Satuan', key: 'unit', width: 8 },
    { header: 'Est. HPP/Unit', key: 'unitCost', width: 15 },
    { header: 'Sumber HPP', key: 'costSource', width: 15 },
    { header: 'Est. Total Order', key: 'estOrderCost', width: 18 },
    { header: 'Status Budget', key: 'budgetStatus', width: 20 },
  ];
  wsOrder.getRow(1).eachCell((c) => Object.assign(c, headerStyle));
  wsOrder.views = [{ state: 'frozen', ySplit: 1 }];
  wsOrder.autoFilter = 'A1:R1';

  for (const r of recommendations) {
    const row = wsOrder.addRow(r);
    row.getCell('unitCost').numFmt = '#,##0';
    row.getCell('estOrderCost').numFmt = '#,##0';
    if (r.status === 'OUT_OF_STOCK_SELLING') {
      row.getCell('status').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFC7CE' } };
    } else if (r.status === 'CRITICAL') {
      row.getCell('status').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFEB9C' } };
    }
  }

  // --- Sheet 3: Dead & Overstock ---
  const wsDead = wb.addWorksheet('Dead_Slow_Overstock');
  wsDead.columns = [
    { header: 'Klasifikasi', key: 'type', width: 20 },
    { header: 'Kode Item', key: 'code', width: 15 },
    { header: 'Nama Item', key: 'name', width: 46 },
    { header: 'Satuan', key: 'unit', width: 8 },
    { header: 'Stok', key: 'stockQty', width: 10 },
    { header: `Terjual ${opts.days}d`, key: 'sold30d', width: 11 },
    { header: 'Sisa Hari', key: 'coverageDays', width: 11 },
    { header: 'Nilai Stok (HPP)', key: 'stockValue', width: 18 },
  ];
  wsDead.getRow(1).eachCell((c) => Object.assign(c, headerStyle));
  wsDead.views = [{ state: 'frozen', ySplit: 1 }];
  wsDead.autoFilter = 'A1:H1';
  for (const d of deadAndOverstock) {
    const row = wsDead.addRow(d);
    row.getCell('stockValue').numFmt = '#,##0';
  }

  // --- Sheet 4: Open PO Monitoring ---
  const wsPo = wb.addWorksheet('Open_PO_Monitoring');
  wsPo.columns = [
    { header: 'No', key: 'no', width: 6 },
    { header: 'Kode Item', key: 'code', width: 15 },
    { header: 'Nama Item', key: 'name', width: 46 },
    { header: 'Qty PO', key: 'qty', width: 10 },
    { header: 'Satuan', key: 'unit', width: 8 },
    { header: 'Harga Beli', key: 'price', width: 15 },
    { header: 'Pot %', key: 'discountPct', width: 8 },
    { header: 'Total PO', key: 'total', width: 18 },
  ];
  wsPo.getRow(1).eachCell((c) => Object.assign(c, headerStyle));
  wsPo.views = [{ state: 'frozen', ySplit: 1 }];
  for (const p of openPoList) {
    const row = wsPo.addRow(p);
    row.getCell('price').numFmt = '#,##0';
    row.getCell('total').numFmt = '#,##0';
  }

  // --- Sheet 5: Data Quality Log ---
  const wsLog = wb.addWorksheet('Data_Quality_Log');
  wsLog.columns = [
    { header: 'Item Validasi', key: 'item', width: 36 },
    { header: 'Status / Nilai', key: 'status', width: 64 },
  ];
  wsLog.getRow(1).eachCell((c) => Object.assign(c, headerStyle));
  wsLog.addRows([
    { item: 'Folder Sumber', status: dataDir },
    { item: 'Baris mutasi_item.csv', status: `${mutasiRows.length} baris (${stockMap.size} SKU unik)` },
    { item: `Baris penjualan_per_item_${opts.days}d.csv`, status: `${salesRows.length} baris (${salesMap.size} SKU unik)` },
    { item: 'Baris pesanan_pembelian_open.csv', status: `${poRows.length} baris` },
    { item: 'SKU OOS dengan Estimasi HPP (70% harga jual)', status: `${hppEstimatedCount} SKU (karena stok=0 sehingga HPP AVG tidak muncul di Mutasi Item)` },
    { item: 'Catatan Transfer Antarcabang', status: 'Data snapshot ini gabungan semua cabang. Untuk sheet rekomendasi transfer antarcabang, tarik mutasi & penjualan per kode gudang (TSGD, UTM, TSBJ, TSBS, TSSR).' },
  ]);

  await wb.xlsx.writeFile(outPath);

  console.log('=== PURCHASING INTELLIGENCE SUMMARY ===');
  console.log(`Date Snapshot    : ${dateFolder}`);
  console.log(`Active Stock SKUs: ${stockMap.size} | Selling SKUs (${opts.days}d): ${salesMap.size} | Open PO lines: ${openPoList.length}`);
  console.log(`Order Candidates : ${recommendations.length} SKUs (OOS=${oosCount}, Critical=${critCount}, Warning=${warnCount})`);
  console.log(`Dead Stock (30d) : ${deadStockCount} SKUs | Overstock (>90d): ${overstockCount} SKUs`);
  console.log(`Excel Generated  : ${outPath}`);
}

main().catch((err) => {
  console.error('Analysis failed:', err.message);
  process.exit(1);
});
