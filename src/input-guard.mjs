/**
 * Shared Input Guardrails (Fail-Closed Safety Checks) for Ketoko_Ops CLI scripts.
 *
 * Mencegah kesalahan export Ketoko yang diam-diam merusak perhitungan:
 *  1. Duplikat file di input/         -> otomatis pilih mtime terbaru + warning
 *  2. File basi / beda hari           -> warning freshness
 *  3. Cabang tidak lengkap (< 4)      -> BLOCKING (fail-closed) kecuali --force
 *  4. Lupa centang "Tampil stok Nol"  -> BLOCKING (fail-closed) kecuali --force
 *  5. Filter tanggal meleset ekstrem  -> BLOCKING (>15 hari beda) kecuali --force; warning (8..15 hari)
 *  6. Cross-check Mutasi vs Sales 90H -> warning bila rasio jomplang ekstrem
 */

import { getLocalDateStr } from './ops-paths.mjs';

export function selectNewestCandidate(matches, label) {
  if (!matches || matches.length === 0) {
    return { chosen: null, warning: '' };
  }
  const sorted = [...matches].sort((a, b) => (b.mtimeMs || 0) - (a.mtimeMs || 0));
  const chosen = sorted[0];
  const warning =
    sorted.length > 1
      ? `Ditemukan ${sorted.length} file duplikat untuk ${label} di input/ — otomatis pakai yang terbaru: ${chosen.name}`
      : '';
  return { chosen, warning };
}

export function checkFileFreshness(fileInfo, targetDateStr, label, maxAgeDays = 1) {
  if (!fileInfo || !fileInfo.mtime) return '';
  const fileDateStr = getLocalDateStr(fileInfo.mtime);
  const targetMs = new Date(`${targetDateStr}T00:00:00`).getTime();
  const fileMs = new Date(`${fileDateStr}T00:00:00`).getTime();
  if (!Number.isFinite(targetMs) || !Number.isFinite(fileMs)) return '';
  const diffDays = Math.round((targetMs - fileMs) / 86400000);
  if (diffDays > maxAgeDays) {
    return `File ${label} (${fileInfo.name}) bertanggal ${fileDateStr} (${diffDays} hari lebih lama dari tanggal proses ${targetDateStr}).`;
  }
  return '';
}

export function checkBranchCompleteness(branchMap, expectedBranches = ['TSBJ', 'TSBS', 'TSSR', 'UTM'], label = 'PO Khusus Grup') {
  const missing = expectedBranches.filter((b) => !branchMap || !branchMap[b]);
  if (missing.length === 0) {
    return { ok: true, blocking: false, missing: [], message: '' };
  }
  return {
    ok: false,
    blocking: true,
    missing,
    message: `Cabang tidak lengkap pada ${label}: hilang ${missing.join(', ')} (${expectedBranches.length - missing.length}/${expectedBranches.length} cabang). Export cabang yang kurang ke input/.`,
  };
}

export function checkZeroStockFilter(branchStats, label = 'PO Khusus Grup') {
  const messages = [];
  for (const st of branchStats || []) {
    if (st.totalRows >= 10 && st.zeroStockRows === 0) {
      messages.push(
        `Cabang ${st.branch} (${st.fileName}) punya 0 baris stok nol dari ${st.totalRows} baris pada ${label} — kemungkinan LUPA centang "Tampil stok Nol" saat export Ketoko!`
      );
    }
  }
  return {
    ok: messages.length === 0,
    blocking: messages.length > 0,
    messages,
  };
}

export function checkPeriodGuardStrict(periodResult, expectedDays = 90, label = 'Laporan Jual') {
  if (!periodResult) {
    return { ok: true, blocking: false, message: '' };
  }
  if (periodResult.effectiveDays == null) {
    return {
      ok: false,
      blocking: false,
      message: `Rentang tanggal pada ${label} tidak terbaca di header file (${periodResult.label || 'kosong'}) — pastikan filter periode benar ~${expectedDays} hari.`,
    };
  }
  const diff = Math.abs(periodResult.effectiveDays - expectedDays);
  if (diff > 15) {
    return {
      ok: false,
      blocking: true,
      message: `Filter tanggal ${label} meleset ekstrem: ~${periodResult.effectiveDays} hari (${periodResult.label}), seharusnya ~${expectedDays} hari! Cek filter tanggal di Ketoko.`,
    };
  }
  if (diff > 7) {
    return {
      ok: false,
      blocking: false,
      message: periodResult.warning || `Rentang filter ${label} ~${periodResult.effectiveDays} hari (seharusnya ~${expectedDays} hari).`,
    };
  }
  return { ok: true, blocking: false, message: '' };
}

export function checkSalesPerGudangFormat(hasGudangHeaders, fileName = 'Laporan Jual') {
  if (hasGudangHeaders) {
    return { ok: true, blocking: false, message: '' };
  }
  return {
    ok: false,
    blocking: true,
    message:
      `File ${fileName} tidak memiliki header "Gudang :" — kemungkinan salah pilih template di Ketoko! ` +
      `Pilih "Laporan Jual Per Item Per Gudang" (scroll ke bawah), bukan "Laporan Jual Per Item" biasa.`,
  };
}

export function checkSalesVsMutasiSanity(totalMutasiKeluar, totalNetSales) {
  if (!totalNetSales || totalNetSales <= 0 || !totalMutasiKeluar || totalMutasiKeluar <= 0) return '';
  const ratio = totalMutasiKeluar / totalNetSales;
  if (ratio < 0.55) {
    return `SANITY CHECK: Total Keluar PO Khusus Grup (${totalMutasiKeluar.toLocaleString('id-ID')}) jauh lebih kecil dari Laporan Jual 90H (${totalNetSales.toLocaleString('id-ID')}, rasio ${(ratio * 100).toFixed(0)}%) — cek apakah filter PO Khusus Grup lupa diset 90 hari!`;
  }
  if (ratio > 3.0) {
    return `SANITY CHECK: Total Keluar PO Khusus Grup (${totalMutasiKeluar.toLocaleString('id-ID')}) jauh lebih besar dari Laporan Jual 90H (${totalNetSales.toLocaleString('id-ID')}, rasio ${(ratio * 100).toFixed(0)}%) — cek apakah periode filter keduanya sama (90 hari)!`;
  }
  return '';
}

export function enforceGuards({ errors = [], warnings = [], force = false }) {
  if (warnings.length > 0) {
    console.warn('\n=== PERINGATAN GUARDRAIL DATA ===');
    for (const w of warnings) {
      console.warn(`  ⚠️  ${w}`);
    }
  }
  if (errors.length > 0) {
    console.error('\n=== GUARDRAIL KEAMANAN DATA (GAGAL) ===');
    for (const e of errors) {
      console.error(`  ❌  ${e}`);
    }
    if (force) {
      console.warn(`  ⚠️  Flag --force aktif: melanjutkan generate meski ada ${errors.length} pelanggaran guardrail!\n`);
      return;
    }
    throw new Error(
      `Generate DIBATALKAN oleh Guardrail Keamanan Data (${errors.length} masalah ditemukan).\n` +
        `Perbaiki file export di folder input/, atau jalankan ulang dengan --force jika memang disengaja.`
    );
  }
}
