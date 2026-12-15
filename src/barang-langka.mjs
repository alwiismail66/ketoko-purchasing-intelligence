#!/usr/bin/env node
/**
 * Ketoko Barang Langka Engine & CLI (`ketoko langka`)
 *
 * Mengelola 1 buku catatan pusat lintas-hari di:
 *   ~/Downloads/Ketoko_Ops/_master/Barang_Langka.xlsx
 *
 * Fitur utama:
 *   1. Catat barang kosong setelah estafet supplier terakhir:
 *      - Dari copas chat WA: <tgl>/input/Barang_Langka.txt (atau Kosong_Supplier.txt)
 *      - Dari sisa akhir RFQ Excel: `ketoko langka --from-rfq`
 *      - Tambah cepat 1 item via terminal: `ketoko langka --add "LCD SAM A15 OLED" --supplier "GMT,BRADER" --qty 5`
 *   2. Kunci otomatis Baseline Penjualan 90H saat pertama kali tercatat kosong (anti Stockout Death Spiral)
 *      + dukung Laporan Jual 180H opsional untuk mendeteksi barang EX-LARIS yang terkunci kosong >90 hari.
 *   3. Sinkronisasi ke Datasheet_Master.xlsx & Device_Master.xlsx (Tahun Rilis & Status Device: Aktif/Menua/Tua/EOL)
 *      agar buffer hanya disarankan untuk device aktif — mencegah deadstock pada device tua.
 *   4. Dipakai bersama oleh `ketoko supplier` (Alert READY!) dan `ketoko po` (Flag LANGKA/EX-LARIS + Saran Buffer).
 */

import ExcelJS from 'exceljs';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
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
import {
  detectSalesAndReturFiles,
  loadDatasheetMeta,
  parseNum,
  readReturDetailed,
  readSalesDetailed,
} from './sales-reader.mjs';
import {
  BORDER_THIN,
  FILL_AMBER_DARK,
  FILL_EMERALD,
  FILL_INPUT,
  FILL_NAVY,
  FILL_P1,
  FILL_P2,
  FILL_P3,
  FILL_P5,
  FILL_P6,
  FILL_SLATE,
  FILL_WHITE,
  FILL_ZEBRA,
  FONT_BASE,
  FONT_BOLD,
  FONT_DANGER,
  FONT_HDR,
  FONT_MUTED,
  FONT_SUBTITLE,
  FONT_SUCCESS,
  FONT_TITLE,
  FONT_WARN,
  NUM_FMT_QTY_DASH,
  applyPrintSetup,
} from './excel-theme.mjs';

export const REKAP_SHEET = 'Rekap_Barang_Langka';
export const RIWAYAT_SHEET = 'Riwayat_Kosong';

export const REKAP_HEADERS = [
  'Kunci_Langka',
  'Kode_Grup',
  'Nama_Grup_Item',
  'Grade_Varian',
  'Device_Model',
  'Tahun_Rilis',
  'Status_Device',
  'Status_Langka',
  'Jml_Kejadian_90H',
  'Supplier_Kosong',
  'Tgl_Pertama_Kosong',
  'Tgl_Terakhir_Kosong',
  'Sisa_Kurang_Terakhir',
  'Baseline_Jual_90H',
  'Jual_90H_Sekarang',
  'Jual_180H',
  'Lost_Sales_14H',
  'Stok_Total_Sekarang',
  'Saran_Strategi',
  'Saran_Buffer_Qty',
  'Info_Ready_Terbaru',
  'Catatan_Manual',
];

export const RIWAYAT_HEADERS = [
  'Tanggal',
  'Sumber',
  'Kunci_Langka',
  'Kode_Grup',
  'Nama_Item',
  'Grade_Varian',
  'Supplier_Ditanya',
  'Qty_Minta',
  'Qty_Dapat',
  'Qty_Kurang',
  'Keterangan',
];

const GRADE_TOKENS = [
  { label: 'ORI', re: /\b(?:ORI|ORIGINAL|ORIG|OEM|100%|COPOTAN|SEIN|SERVICE\s*PACK)\b/i },
  { label: 'OLED', re: /\b(?:OLED|AMOLED|SUPER\s*AMOLED|SOFT\s*OLED|HARD\s*OLED|GX\s*OLED)\b/i },
  { label: 'INCELL', re: /\b(?:INCELL|IN-CELL|INCEL)\b/i },
  { label: 'OG', re: /\b(?:OG|ORIGO|ORGL)\b/i },
  { label: 'CROWN', re: /\b(?:CROWN)\b/i },
  { label: 'SHINESTAR', re: /\b(?:SHINESTAR|SHINE\s*STAR|SS)\b/i },
  { label: 'LF', re: /\b(?:LF|LIFE\s*FUTURE|LIFEFUTURE)\b/i },
  { label: 'MGKU', re: /\b(?:MGKU)\b/i },
  { label: 'MEETOO', re: /\b(?:MEETOO|MEETO)\b/i },
  { label: 'DIAMOND', re: /\b(?:DIAMOND)\b/i },
  { label: 'WIXEL', re: /\b(?:WIXEL)\b/i },
  { label: 'VIKING', re: /\b(?:VIKING)\b/i },
  { label: 'BRADER', re: /\b(?:BRADER|BRADERPARTS)\b/i },
  { label: 'VIZZ', re: /\b(?:VIZZ)\b/i },
  { label: 'HIPPO', re: /\b(?:HIPPO)\b/i },
  { label: 'LOGON', re: /\b(?:LOGON|LOG-ON)\b/i },
  { label: 'SUNSHINE', re: /\b(?:SUNSHINE)\b/i },
  { label: 'TFT', re: /\b(?:TFT)\b/i },
];

const VARIAN_TOKENS = [
  { label: '+FRAME', re: /\b(?:FRAME|WITH\s*FRAME|W\/?\s*FRAME|\+\s*FRAME|FULLSET\s*FRAME)\b/i },
  { label: 'NON-FRAME', re: /\b(?:NON[\s-]*FRAME|NO\s*FRAME|TANPA\s*FRAME)\b/i },
  { label: '+IC', re: /(?:\+\s*IC|\bWITH\s*IC\b|\bADA\s*IC\b|\bORI\s*IC\b)/i },
  { label: 'HITAM', re: /\b(?:HITAM|BLACK|BLK|HTM)\b/i },
  { label: 'PUTIH', re: /\b(?:PUTIH|WHITE|WHT|PTH)\b/i },
  { label: 'BIRU', re: /\b(?:BIRU|BLUE)\b/i },
  { label: 'HIJAU', re: /\b(?:HIJAU|GREEN)\b/i },
  { label: 'GOLD', re: /\b(?:GOLD|EMAS)\b/i },
  { label: 'SILVER', re: /\b(?:SILVER|PERAK)\b/i },
];

function str(v) {
  return v === null || v === undefined ? '' : String(v).trim();
}

function cellVal(cell) {
  const v = cell?.value;
  if (v && typeof v === 'object') {
    if (v.richText) return v.richText.map((t) => t.text).join('');
    if (v.formula !== undefined || v.sharedFormula !== undefined) return v.result;
  }
  return v ?? null;
}

export function normKey(s) {
  return str(s).toUpperCase().replace(/\s+/g, ' ');
}

export function extractGradeVarian(text) {
  const raw = str(text);
  if (!raw) return 'UMUM';
  const found = [];
  for (const t of GRADE_TOKENS) {
    if (t.re.test(raw) && !found.includes(t.label)) found.push(t.label);
  }
  for (const t of VARIAN_TOKENS) {
    if (t.re.test(raw) && !found.includes(t.label)) found.push(t.label);
  }
  return found.length > 0 ? found.join(' ') : 'UMUM';
}

export function makeKunciLangka(grupOrName, gradeVarian = '') {
  const base = normKey(grupOrName || 'UNKNOWN');
  const gv = normKey(gradeVarian || 'UMUM') || 'UMUM';
  return `${base} | ${gv}`;
}

export function daysBetween(dateA, dateB) {
  if (!dateA || !dateB) return null;
  const a = new Date(`${String(dateA).slice(0, 10)}T00:00:00`);
  const b = new Date(`${String(dateB).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return null;
  return Math.round((b - a) / 86400000);
}

export function classifyDeviceStatus(releaseYear, lifecycle = '', cutoffYear = 2020) {
  const lc = str(lifecycle).toUpperCase();
  const yr = Number(releaseYear) || 0;
  if (lc === 'LEGACY' || (yr > 0 && yr <= cutoffYear)) return 'Tua/EOL';
  if (lc === 'NEW' || lc === 'PRIME') return 'Aktif';
  if (lc === 'MATURE') return yr > cutoffYear ? 'Menua' : 'Tua/EOL';
  if (yr > cutoffYear) return 'Aktif';
  return 'Belum Terpetakan';
}

function splitSuppliers(s) {
  return [
    ...new Set(
      str(s)
        .split(/[,;/+&]+/)
        .map((x) => x.trim().toUpperCase())
        .filter((x) => x && x !== '-' && x !== 'UMUM')
    ),
  ];
}

function tokenizeForMatch(text) {
  const stop = new Set([
    'KOSONG', 'HABIS', 'OOS', 'SOLDOUT', 'SOLD', 'OUT', 'KURANG', 'SISA', 'PCS', 'BIJI', 'UNIT',
    'YANG', 'TIDAK', 'ADA', 'CUMA', 'HANYA', 'READY', 'STOK', 'STOCK', 'SUPPLIER', 'SUP',
    'BOS', 'GAN', 'KAK', 'MIN', 'MAS', 'PAK', 'BU', 'YA', 'YAA', 'OK', 'OKE', 'SIAP', 'DAN',
  ]);
  return normKey(text)
    .replace(/[^A-Z0-9+]+/g, ' ')
    .split(' ')
    .filter((t) => t.length >= 2 && !stop.has(t));
}

/**
 * Bangun indeks pencarian cepat dari Datasheet_Master (grup + nama item + kode).
 */
export function buildMasterSearchIndex(masterByKode = new Map()) {
  const grupMap = new Map(); // normGrup -> { grup, sampleNama, jenis, kodes[], tokens:Set }
  for (const [kode, meta] of masterByKode.entries()) {
    const grup = str(meta.grup || meta.nama);
    if (!grup) continue;
    const nk = normKey(grup);
    if (!grupMap.has(nk)) {
      grupMap.set(nk, {
        grup,
        sampleNama: str(meta.nama || grup),
        jenis: str(meta.jenis || ''),
        kodes: [kode],
        tokens: new Set(tokenizeForMatch(`${grup} ${meta.nama || ''}`)),
      });
    } else {
      const entry = grupMap.get(nk);
      if (entry.kodes.length < 5) entry.kodes.push(kode);
      for (const tok of tokenizeForMatch(meta.nama || '')) {
        entry.tokens.add(tok);
      }
    }
  }
  return [...grupMap.values()];
}

/**
 * Cocokkan nama barang bebas (dari WA/RFQ) ke Grup Datasheet_Master + Device_Master.
 */
export function matchItemToMaster(rawName, masterIndex = [], deviceMaster = null) {
  const cleanName = str(rawName);
  const normRaw = normKey(cleanName);
  const queryTokens = tokenizeForMatch(cleanName);
  const gradeVarian = extractGradeVarian(cleanName);
  const dm = deviceMaster ? deviceMaster.matchText(cleanName) : null;

  let best = null;
  let bestScore = 0;

  for (const entry of masterIndex) {
    const entryKey = normKey(entry.grup);
    if (entryKey === normRaw) {
      best = entry;
      bestScore = 100;
      break;
    }
    if (queryTokens.length === 0) continue;

    let hit = 0;
    for (const qt of queryTokens) {
      if (entry.tokens.has(qt)) hit++;
    }
    if (hit === 0) continue;

    const queryCov = hit / queryTokens.length;
    const entryCov = hit / Math.max(1, entry.tokens.size);
    let score = Math.round((queryCov * 0.72 + entryCov * 0.28) * 100);
    if (entryKey.includes(normRaw) || normRaw.includes(entryKey)) {
      score = Math.min(98, score + 15);
    }
    if (score > bestScore) {
      bestScore = score;
      best = entry;
    }
  }

  const confident = Boolean(best && bestScore >= 55);
  const grupName = confident ? best.grup : cleanName;
  const dmFinal =
    dm && dm.matched
      ? dm
      : deviceMaster && confident
        ? deviceMaster.matchText(`${best.grup} ${best.sampleNama}`)
        : dm;

  return {
    confident,
    matchScore: bestScore,
    kodeGrup: confident ? best.grup : '',
    namaGrupItem: confident ? best.grup : `Perlu Cek: ${cleanName}`,
    gradeVarian,
    kunciLangka: makeKunciLangka(grupName, gradeVarian),
    deviceModel: dmFinal?.matched ? dmFinal.devicesText : '',
    releaseYear: dmFinal?.latestYear || null,
    lifecycle: dmFinal?.lifecycle || '',
  };
}

/**
 * Parser luwes untuk file copas chat WA `Barang_Langka.txt`.
 *
 * Mendukung 2 gaya penulisan sekaligus:
 *   1) Terstruktur pakai pipe `|`:
 *      LCD SAM A15 OLED | GMT, BRADER | kurang 5
 *      LCD INF HOT 30 INCELL | GMT | 0/10
 *   2) Chat WA natural dengan header supplier (opsional):
 *      Supplier: GMT, BRADER
 *      - LCD SAM A15 OLED kosong
 *      - BATT VIVO Y12 cuma ada 2/10
 *      - LCD REDMI 13C habis (kurang 6)
 */
export function parseBarangLangkaTxt(content, defaultSupplier = '') {
  const lines = String(content || '').split(/\r?\n/);
  const items = [];
  let currentSupplier = str(defaultSupplier);

  const IGNORE_RE =
    /^(?:(?:terima\s*kasih|makasih|thanks|tq|siap|oke|ok|baik|noted|mohon\s*tunggu|cek\s*dulu|halo|pagi|siang|sore|malam|assalamualaikum|waalaikumsalam)(?:\s+(?:banyak|bos|boss|gan|kak|min|mas|pak|bu|ya|yaa|bang|om|bro))?|\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4})[\s!.,]*$/i;

  for (const rawLine of lines) {
    let line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith('//')) continue;

    // Buang prefix timestamp export chat WA: "[14/12, 10:20] Nama: ..." atau "14/12/26 10.20 - Nama: ..."
    line = line
      .replace(/^\[?\d{1,2}[\/.-]\d{1,2}(?:[\/.-]\d{2,4})?,?\s+\d{1,2}[:.]\d{2}(?:\s*[AP]M)?\]?\s*[-–]?\s*[^:]{1,40}:\s*/i, '')
      .trim();
    if (!line || IGNORE_RE.test(line)) continue;

    // Deteksi header supplier: "Supplier: GMT, BRADER" atau "=== GMT ==="
    const supHdr =
      line.match(/^(?:supplier|sup|toko|dari)\s*[:=-]\s*(.+)$/i) ||
      line.match(/^={2,}\s*(.+?)\s*={2,}$/);
    if (supHdr) {
      currentSupplier = supHdr[1].trim();
      continue;
    }

    // Mode 1: Format pipe `Item | Supplier | Qty/Ket`
    if (line.includes('|')) {
      const parts = line.split('|').map((p) => p.trim());
      const rawName = parts[0].replace(/^[-*•\d.)\s]+/, '').trim();
      if (!rawName) continue;
      const supplierText = parts[1] || currentSupplier || 'UNKNOWN';
      const qtyPart = parts[2] || '';
      const ketPart = parts[3] || '';

      let qtyMinta = 0;
      let qtyDapat = 0;
      let qtyKurang = 0;
      const frac = qtyPart.match(/(\d+)\s*\/\s*(\d+)/);
      if (frac) {
        qtyDapat = Number(frac[1]);
        qtyMinta = Number(frac[2]);
        qtyKurang = Math.max(0, qtyMinta - qtyDapat);
      } else {
        const n = qtyPart.match(/(\d+)/);
        qtyKurang = n ? Number(n[1]) : 1;
        qtyMinta = qtyKurang;
      }
      if (qtyKurang <= 0) continue;

      items.push({
        sumber: 'WA',
        rawName,
        supplier: supplierText,
        qtyMinta,
        qtyDapat,
        qtyKurang,
        keterangan: ketPart || qtyPart || 'Kosong sampai supplier terakhir',
      });
      continue;
    }

    // Mode 2: Baris WA natural
    let cleaned = line.replace(/^[-*•]\s*/, '').replace(/^\d+[.)]\s*/, '').trim();
    if (!cleaned || cleaned.length < 3 || IGNORE_RE.test(cleaned)) continue;

    // Ekstrak supplier dalam tanda kurung jika ada: "(GMT, BRADER)" atau "(Sup: GMT)"
    let supInline = currentSupplier;
    const parenSup = cleaned.match(/\((?:sup(?:plier)?\s*[:=-]\s*)?([A-Za-z0-9_,\s/&-]{2,40})\)\s*$/i);
    if (parenSup && !/\b(?:kosong|habis|kurang|sisa|pcs|frame|oled|incell|hitam|putih)\b/i.test(parenSup[1])) {
      supInline = parenSup[1].trim();
      cleaned = cleaned.slice(0, parenSup.index).trim();
    }

    // Ekstrak angka parsial "cuma ada 2/10" atau "2/10" atau "kurang 5" / "sisa 4"
    let qtyMinta = 0;
    let qtyDapat = 0;
    let qtyKurang = 1;
    let ket = 'Kosong di supplier';

    const frac = cleaned.match(/(?:ada|dapat|ready|cuma\s*ada|hanya\s*ada)?\s*(\d+)\s*\/\s*(\d+)/i);
    const kurangMatch = cleaned.match(/\b(?:kurang|sisa|butuh|minta)\s*[:=]?\s*(\d+)\s*(?:pcs|biji|unit)?\b/i);
    const kosongMatch = cleaned.match(/\b(?:kosong|habis|oos|sold\s*out|kosong\s*total|belum\s*ada|tidak\s*ada|gak\s*ada|ga\s*ada)\b/i);

    if (frac) {
      qtyDapat = Number(frac[1]);
      qtyMinta = Number(frac[2]);
      qtyKurang = Math.max(0, qtyMinta - qtyDapat);
      ket = `Parsial (${qtyDapat}/${qtyMinta})`;
      cleaned = cleaned.replace(frac[0], ' ').trim();
    } else if (kurangMatch) {
      qtyKurang = Number(kurangMatch[1]);
      qtyMinta = qtyKurang;
      ket = `Kurang ${qtyKurang}`;
      cleaned = cleaned.replace(kurangMatch[0], ' ').trim();
    }

    if (kosongMatch) {
      cleaned = cleaned.replace(kosongMatch[0], ' ').trim();
    }

    // Bersihkan tanda pemisah sisa di ujung
    cleaned = cleaned.replace(/[-–:,;]+$/g, '').replace(/\s+/g, ' ').trim();
    if (!cleaned || cleaned.length < 3 || qtyKurang <= 0) continue;

    items.push({
      sumber: 'WA',
      rawName: cleaned,
      supplier: supInline || 'UNKNOWN',
      qtyMinta: qtyMinta || qtyKurang,
      qtyDapat,
      qtyKurang,
      keterangan: ket,
    });
  }

  return items;
}

/**
 * Evaluasi status kelangkaan, anti Stockout Death Spiral (Ex-Laris),
 * dan saran buffer dengan cap aman + proteksi device tua (EOL).
 */
export function evaluateScarcityRecord(
  rec,
  {
    riwayat90H = [],
    refDateStr = getLocalDateStr(),
    cutoffYear = 2020,
    sm = 9,
    periode = 90,
    batasLaris = 10,
  } = {}
) {
  const statusDevice = classifyDeviceStatus(rec.tahunRilis, rec.lifecycle, cutoffYear);

  // Hitung kejadian & supplier unik dalam rolling 90 hari terakhir
  const events90 = riwayat90H.filter((ev) => {
    const d = daysBetween(ev.tanggal, refDateStr);
    return d === null || (d >= 0 && d <= 90);
  });

  const supSet = new Set();
  for (const ev of events90) {
    for (const s of splitSuppliers(ev.supplierDitanya)) supSet.add(s);
  }
  const jmlKejadian90H = events90.length;
  const jmlSupplier90H = supSet.size;
  const supplierKosong =
    supSet.size > 0 ? [...supSet].sort().join(', ') : str(rec.supplierKosong || '');

  const jual90 = Math.max(0, parseNum(rec.jual90HSekarang));
  const baseline90 = Math.max(0, parseNum(rec.baselineJual90H));
  const jual180 = Math.max(0, parseNum(rec.jual180H));
  const lostSales14 = Math.max(0, parseNum(rec.lostSales14H));
  const stokNow = Math.max(0, parseNum(rec.stokTotalSekarang));
  const sisaKurang = Math.max(0, parseNum(rec.sisaKurangTerakhir));

  // Effective demand: pakai nilai tertinggi antara 90H saat ini, Baseline terkunci, dan separuh 180H
  const effectiveDemand90H = Math.max(jual90, baseline90, Math.round(jual180 / 2));
  const isExLaris =
    jual90 === 0 &&
    stokNow <= 0 &&
    (baseline90 >= batasLaris || jual180 >= Math.round(batasLaris * 1.5));

  // Status Kelangkaan (3 level aktif + Pulih)
  const daysSinceLast = daysBetween(rec.tglTerakhirKosong, refDateStr);
  const manualPulih =
    str(rec.statusManualOverride).toLowerCase() === 'pulih' ||
    (str(rec.statusLangka).toLowerCase() === 'pulih' && !rec.hasNewEventToday);
  let statusLangka = 'Pantau';
  if (manualPulih) {
    statusLangka = 'Pulih';
  } else if (jmlKejadian90H === 0 && (daysSinceLast === null || daysSinceLast > 90) && !isExLaris) {
    statusLangka = 'Pulih';
  } else if (
    (jmlKejadian90H >= 2 || jmlSupplier90H >= 2 || isExLaris) &&
    stokNow <= 2 &&
    (effectiveDemand90H >= batasLaris || lostSales14 > 0)
  ) {
    statusLangka = 'Kritis';
  } else if (jmlKejadian90H >= 2 || jmlSupplier90H >= 2 || isExLaris) {
    statusLangka = 'Langka';
  } else {
    statusLangka = 'Pantau';
  }

  // Saran Strategi & Saran Buffer Qty (advisory, ada cap aman, 0 untuk device tua/EOL)
  let saranStrategi = 'Pantau Dulu (1x Kosong)';
  let saranBufferQty = 0;

  if (statusLangka === 'Pulih') {
    saranStrategi = 'Pulih (Normal)';
    saranBufferQty = 0;
  } else if (statusDevice === 'Tua/EOL') {
    saranStrategi = isExLaris
      ? 'Hati-hati Device Tua/EOL (Tes Pasar Saja)'
      : 'Normal 1x (Hati-hati Device Tua/EOL)';
    saranBufferQty = 0;
  } else if (statusLangka === 'Pantau') {
    saranStrategi = 'Pantau Dulu (Belum Langka Pasar)';
    saranBufferQty = 0;
  } else {
    // Status Langka / Kritis & Device Aktif / Menua / Belum Terpetakan
    const dailyRate = periode > 0 ? effectiveDemand90H / periode : 0;
    const baseNeed = Math.max(
      Math.ceil(dailyRate * sm),
      lostSales14 > 0 ? lostSales14 : 0,
      sisaKurang > 0 ? Math.min(sisaKurang, 5) : 0
    );
    const maxCoverExtra = Math.max(2, Math.ceil(dailyRate * Math.max(1, 30 - sm)));

    if (effectiveDemand90H >= batasLaris || lostSales14 > 0) {
      const rawExtra = Math.max(1, Math.ceil(baseNeed * 0.5));
      saranBufferQty = Math.min(rawExtra, maxCoverExtra, Math.max(2, Math.ceil(baseNeed * 0.5)));
      saranStrategi = isExLaris
        ? 'Ex-Laris Kosong Lama (+50%)'
        : statusDevice === 'Menua'
          ? 'Buffer +25% (Device Menua & Laris)'
          : 'Buffer +50% (Aktif & Laris)';
      if (statusDevice === 'Menua') {
        saranBufferQty = Math.max(1, Math.min(Math.ceil(baseNeed * 0.25), maxCoverExtra));
      }
    } else if (effectiveDemand90H > 0) {
      const rawExtra = Math.max(1, Math.ceil(baseNeed * 0.25));
      saranBufferQty = Math.min(rawExtra, maxCoverExtra);
      saranStrategi = 'Buffer +25% (Aktif & Sedang)';
    } else {
      saranBufferQty = 0;
      saranStrategi = 'Watchlist (Beli Sesuai Permintaan)';
    }
  }

  return {
    ...rec,
    statusDevice,
    statusLangka,
    jmlKejadian90H,
    supplierKosong,
    isExLaris,
    effectiveDemand90H,
    saranStrategi,
    saranBufferQty,
  };
}

/**
 * Baca buku catatan pusat `_master/Barang_Langka.xlsx` bila sudah ada.
 */
export async function readBarangLangkaWorkbook(filePath = null) {
  const target = filePath || resolveBarangLangkaPath();
  if (!target || !fs.existsSync(target)) {
    return { exists: false, path: target, rekap: [], riwayat: [] };
  }

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(target);

  const rekap = [];
  const wsRekap = wb.getWorksheet(REKAP_SHEET) || wb.worksheets[0];
  if (wsRekap) {
    const colMap = {};
    wsRekap.getRow(1).eachCell((cell, c) => {
      const h = str(cellVal(cell)).toLowerCase().replace(/[^a-z0-9]+/g, '_');
      colMap[h] = c;
    });
    const getC = (row, ...keys) => {
      for (const k of keys) {
        if (colMap[k]) return cellVal(row.getCell(colMap[k]));
      }
      return '';
    };
    for (let r = 2; r <= wsRekap.rowCount; r++) {
      const row = wsRekap.getRow(r);
      const kunci = str(getC(row, 'kunci_langka'));
      if (!kunci) continue;
      rekap.push({
        kunciLangka: kunci,
        kodeGrup: str(getC(row, 'kode_grup')),
        namaGrupItem: str(getC(row, 'nama_grup_item', 'nama_grup')),
        gradeVarian: str(getC(row, 'grade_varian')) || 'UMUM',
        deviceModel: str(getC(row, 'device_model')),
        tahunRilis: Number(getC(row, 'tahun_rilis')) || null,
        statusDevice: str(getC(row, 'status_device')),
        statusLangka: str(getC(row, 'status_langka')) || 'Pantau',
        jmlKejadian90H: parseNum(getC(row, 'jml_kejadian_90h')),
        supplierKosong: str(getC(row, 'supplier_kosong')),
        tglPertamaKosong: str(getC(row, 'tgl_pertama_kosong')),
        tglTerakhirKosong: str(getC(row, 'tgl_terakhir_kosong')),
        sisaKurangTerakhir: parseNum(getC(row, 'sisa_kurang_terakhir')),
        baselineJual90H: parseNum(getC(row, 'baseline_jual_90h')),
        jual90HSekarang: parseNum(getC(row, 'jual_90h_sekarang')),
        jual180H: parseNum(getC(row, 'jual_180h')),
        lostSales14H: parseNum(getC(row, 'lost_sales_14h')),
        stokTotalSekarang: parseNum(getC(row, 'stok_total_sekarang')),
        saranStrategi: str(getC(row, 'saran_strategi')),
        saranBufferQty: parseNum(getC(row, 'saran_buffer_qty')),
        infoReadyTerbaru: str(getC(row, 'info_ready_terbaru')),
        catatanManual: str(getC(row, 'catatan_manual')),
      });
    }
  }

  const riwayat = [];
  const wsRiw = wb.getWorksheet(RIWAYAT_SHEET) || wb.worksheets[1];
  if (wsRiw) {
    const colMap = {};
    wsRiw.getRow(1).eachCell((cell, c) => {
      const h = str(cellVal(cell)).toLowerCase().replace(/[^a-z0-9]+/g, '_');
      colMap[h] = c;
    });
    const getC = (row, ...keys) => {
      for (const k of keys) {
        if (colMap[k]) return cellVal(row.getCell(colMap[k]));
      }
      return '';
    };
    for (let r = 2; r <= wsRiw.rowCount; r++) {
      const row = wsRiw.getRow(r);
      const tgl = str(getC(row, 'tanggal'));
      const kunci = str(getC(row, 'kunci_langka'));
      if (!tgl && !kunci) continue;
      riwayat.push({
        tanggal: tgl,
        sumber: str(getC(row, 'sumber')) || 'WA',
        kunciLangka: kunci,
        kodeGrup: str(getC(row, 'kode_grup')),
        namaItem: str(getC(row, 'nama_item')),
        gradeVarian: str(getC(row, 'grade_varian')) || 'UMUM',
        supplierDitanya: str(getC(row, 'supplier_ditanya')),
        qtyMinta: parseNum(getC(row, 'qty_minta')),
        qtyDapat: parseNum(getC(row, 'qty_dapat')),
        qtyKurang: parseNum(getC(row, 'qty_kurang')),
        keterangan: str(getC(row, 'keterangan')),
      });
    }
  }

  return { exists: true, path: target, rekap, riwayat };
}

/**
 * Tulis buku catatan pusat `_master/Barang_Langka.xlsx` (atomic write, 2 sheet ramping).
 */
export async function writeBarangLangkaWorkbook(filePath, { rekap = [], riwayat = [] }, { overwrite = true } = {}) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Ketoko Purchasing Intelligence';
  wb.created = new Date();

  // --- Sheet 1: Rekap_Barang_Langka ---
  const ws1 = wb.addWorksheet(REKAP_SHEET, { views: [{ state: 'frozen', xSplit: 3, ySplit: 1 }] });
  const h1 = ws1.getRow(1);
  h1.height = 24;
  REKAP_HEADERS.forEach((title, idx) => {
    const c = idx + 1;
    const cell = h1.getCell(c);
    cell.value = title;
    cell.fill = c <= 7 ? FILL_NAVY : c <= 13 ? FILL_AMBER_DARK : c <= 18 ? FILL_SLATE : FILL_EMERALD;
    cell.font = FONT_HDR;
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = BORDER_THIN;
  });

  const statusOrder = { Kritis: 1, Langka: 2, Pantau: 3, Pulih: 4 };
  const sortedRekap = [...rekap].sort((a, b) => {
    const sc = (statusOrder[a.statusLangka] || 9) - (statusOrder[b.statusLangka] || 9);
    if (sc !== 0) return sc;
    const bc = (b.saranBufferQty || 0) - (a.saranBufferQty || 0);
    if (bc !== 0) return bc;
    return String(b.tglTerakhirKosong || '').localeCompare(String(a.tglTerakhirKosong || ''));
  });

  sortedRekap.forEach((rec, idx) => {
    const r = idx + 2;
    const row = ws1.getRow(r);
    row.height = 20;
    const zebra = idx % 2 === 1 ? FILL_ZEBRA : FILL_WHITE;

    const vals = [
      rec.kunciLangka,
      rec.kodeGrup,
      rec.namaGrupItem,
      rec.gradeVarian,
      rec.deviceModel,
      rec.tahunRilis || '',
      rec.statusDevice,
      rec.statusLangka,
      rec.jmlKejadian90H || 0,
      rec.supplierKosong,
      rec.tglPertamaKosong,
      rec.tglTerakhirKosong,
      rec.sisaKurangTerakhir || 0,
      rec.baselineJual90H || 0,
      rec.jual90HSekarang || 0,
      rec.jual180H || 0,
      rec.lostSales14H || 0,
      rec.stokTotalSekarang || 0,
      rec.saranStrategi,
      rec.saranBufferQty || 0,
      rec.infoReadyTerbaru || '',
      rec.catatanManual || '',
    ];

    vals.forEach((v, i) => {
      const c = i + 1;
      const cell = row.getCell(c);
      cell.value = v;
      cell.font = FONT_BASE;
      cell.fill = zebra;
      cell.border = BORDER_THIN;
      if ([6, 7, 8, 11, 12].includes(c)) {
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      } else if ([9, 13, 14, 15, 16, 17, 18, 20].includes(c)) {
        cell.alignment = { horizontal: 'right', vertical: 'middle' };
        cell.numFmt = NUM_FMT_QTY_DASH;
      } else {
        cell.alignment = {
          horizontal: 'left',
          vertical: 'middle',
          wrapText: [3, 10, 19, 21, 22].includes(c),
        };
      }
    });

    // Dropdown validasi pada kolom Status_Langka (H) agar override manual ke Pulih anti-typo
    row.getCell(8).dataValidation = {
      type: 'list',
      allowBlank: false,
      formulae: ['"Pantau,Langka,Kritis,Pulih"'],
      showErrorMessage: true,
      errorStyle: 'warning',
      errorTitle: 'Status Langka',
      error: 'Pilih salah satu: Pantau, Langka, Kritis, atau Pulih.',
    };

    // Badge warna semantik untuk Status_Langka (kolom 8)
    const stCell = row.getCell(8);
    if (rec.statusLangka === 'Kritis') {
      stCell.fill = FILL_P1;
      stCell.font = FONT_DANGER;
    } else if (rec.statusLangka === 'Langka') {
      stCell.fill = FILL_P2;
      stCell.font = FONT_WARN;
    } else if (rec.statusLangka === 'Pantau') {
      stCell.fill = FILL_P3;
      stCell.font = FONT_BOLD;
    } else if (rec.statusLangka === 'Pulih') {
      stCell.fill = FILL_P6;
      stCell.font = FONT_SUCCESS;
    }

    // Badge warna untuk Info_Ready_Terbaru (kolom 21) bila ada READY
    if (rec.infoReadyTerbaru && /ready/i.test(rec.infoReadyTerbaru)) {
      row.getCell(21).fill = FILL_P6;
      row.getCell(21).font = FONT_SUCCESS;
    }
    // Highlight Catatan_Manual sebagai kolom input user
    row.getCell(22).fill = FILL_INPUT;
  });

  const widths1 = [28, 24, 28, 14, 24, 11, 14, 12, 13, 20, 14, 14, 13, 14, 14, 11, 13, 14, 30, 14, 26, 26];
  widths1.forEach((w, i) => {
    ws1.getColumn(i + 1).width = w;
  });
  ws1.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(1, sortedRekap.length + 1), column: REKAP_HEADERS.length } };
  applyPrintSetup(ws1, { orientation: 'landscape', printTitlesRow: '1:1' });

  // --- Sheet 2: Riwayat_Kosong ---
  const ws2 = wb.addWorksheet(RIWAYAT_SHEET, { views: [{ state: 'frozen', ySplit: 1 }] });
  const h2 = ws2.getRow(1);
  h2.height = 22;
  RIWAYAT_HEADERS.forEach((title, idx) => {
    const cell = h2.getCell(idx + 1);
    cell.value = title;
    cell.fill = FILL_SLATE;
    cell.font = FONT_HDR;
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = BORDER_THIN;
  });

  const sortedRiwayat = [...riwayat].sort((a, b) => String(b.tanggal || '').localeCompare(String(a.tanggal || '')));
  sortedRiwayat.forEach((ev, idx) => {
    const row = ws2.getRow(idx + 2);
    row.height = 19;
    const zebra = idx % 2 === 1 ? FILL_ZEBRA : FILL_WHITE;
    const vals = [
      ev.tanggal,
      ev.sumber,
      ev.kunciLangka,
      ev.kodeGrup,
      ev.namaItem,
      ev.gradeVarian,
      ev.supplierDitanya,
      ev.qtyMinta || 0,
      ev.qtyDapat || 0,
      ev.qtyKurang || 0,
      ev.keterangan,
    ];
    vals.forEach((v, i) => {
      const c = i + 1;
      const cell = row.getCell(c);
      cell.value = v;
      cell.font = FONT_BASE;
      cell.fill = zebra;
      cell.border = BORDER_THIN;
      if ([1, 2].includes(c)) cell.alignment = { horizontal: 'center', vertical: 'middle' };
      else if ([8, 9, 10].includes(c)) {
        cell.alignment = { horizontal: 'right', vertical: 'middle' };
        cell.numFmt = NUM_FMT_QTY_DASH;
      } else {
        cell.alignment = { horizontal: 'left', vertical: 'middle' };
      }
    });
  });

  const widths2 = [13, 10, 28, 24, 28, 14, 22, 11, 11, 11, 28];
  widths2.forEach((w, i) => {
    ws2.getColumn(i + 1).width = w;
  });
  ws2.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(1, sortedRiwayat.length + 1), column: RIWAYAT_HEADERS.length } };
  applyPrintSetup(ws2, { orientation: 'landscape', printTitlesRow: '1:1' });

  return writeWorkbookAtomically(wb, filePath, { overwrite });
}

/**
 * Cocokkan item list supplier yang READY terhadap daftar Barang_Langka aktif.
 * Dipakai oleh `ketoko supplier` tanpa mengganggu SOP 2 sheet / 3 kolom file utama.
 */
export function matchSupplierItemsAgainstLangka(supplierResults = [], langkaRekap = []) {
  const activeLangka = langkaRekap.filter((r) => r.statusLangka && r.statusLangka !== 'Pulih');
  if (activeLangka.length === 0 || supplierResults.length === 0) return [];

  const alerts = [];
  const matchedKeys = new Set();

  for (const lr of activeLangka) {
    const targetText = `${lr.kodeGrup || ''} ${lr.namaGrupItem || ''} ${lr.gradeVarian === 'UMUM' ? '' : lr.gradeVarian}`.trim();
    const targetTokens = tokenizeForMatch(targetText);
    if (targetTokens.length === 0) continue;

    let bestHit = null;
    let bestScore = 0;

    for (const sr of supplierResults) {
      const supText = `${sr.rawItem || ''} ${sr.suggestedName || ''} ${sr.match?.bestDb?.nama || ''} ${sr.match?.bestDb?.rak || ''}`;
      const supTokens = new Set(tokenizeForMatch(supText));
      if (supTokens.size === 0) continue;

      let hit = 0;
      for (const t of targetTokens) {
        if (supTokens.has(t)) hit++;
      }
      const cov = hit / targetTokens.length;
      if (cov < 0.7) continue;

      // Jika grade spesifik dicatat (bukan UMUM), cek apakah grade juga muncul atau tidak bertabrakan
      let gradeBonus = 0;
      if (lr.gradeVarian && lr.gradeVarian !== 'UMUM') {
        const supGrade = extractGradeVarian(sr.rawItem || '');
        if (supGrade !== 'UMUM' && supGrade !== lr.gradeVarian && !supGrade.includes(lr.gradeVarian)) {
          continue; // beda grade (mis. yang langka OLED, tapi supplier cuma punya INCELL)
        }
        if (supGrade.includes(lr.gradeVarian)) gradeBonus = 15;
      }

      const score = Math.round(cov * 100) + gradeBonus;
      if (score > bestScore) {
        bestScore = score;
        bestHit = sr;
      }
    }

    if (bestHit && !matchedKeys.has(lr.kunciLangka)) {
      matchedKeys.add(lr.kunciLangka);
      alerts.push({
        kunciLangka: lr.kunciLangka,
        kodeGrup: lr.kodeGrup,
        namaGrupItem: lr.namaGrupItem,
        gradeVarian: lr.gradeVarian,
        statusLangka: lr.statusLangka,
        deviceModel: lr.deviceModel,
        tahunRilis: lr.tahunRilis,
        statusDevice: lr.statusDevice,
        baselineJual90H: lr.baselineJual90H,
        jual90HSekarang: lr.jual90HSekarang,
        saranStrategi: lr.saranStrategi,
        saranBufferQty: lr.saranBufferQty,
        supplierItem: bestHit.rawItem,
        matchScore: bestScore,
      });
    }
  }

  const order = { Kritis: 1, Langka: 2, Pantau: 3 };
  alerts.sort((a, b) => (order[a.statusLangka] || 9) - (order[b.statusLangka] || 9) || (b.saranBufferQty || 0) - (a.saranBufferQty || 0));
  return alerts;
}

/**
 * Tulis file ringkas terpisah `04C_Ready_Langka_<Sup>_<tgl>.xlsx` bila `ketoko supplier` menemukan barang langka ready.
 */
export async function writeReadyLangkaAlertWorkbook(outputPath, { supplierName, dateStr, alerts }, { overwrite = false } = {}) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Ready_Barang_Langka', { views: [{ state: 'frozen', ySplit: 3 }] });

  ws.getCell('A1').value = `ALERT RESTOCK BARANG LANGKA READY — SUPPLIER ${supplierName.toUpperCase()} (${dateStr})`;
  ws.getCell('A1').font = FONT_TITLE;
  ws.mergeCells('A1:J1');
  ws.getCell('A2').value = 'Dihasilkan otomatis dari pencocokan list supplier terhadap _master/Barang_Langka.xlsx. Cek saran strategi sebelum order.';
  ws.getCell('A2').font = FONT_SUBTITLE;
  ws.mergeCells('A2:J2');

  const headers = [
    'Status Langka',
    'Item di List Supplier',
    'Kunci Barang Langka',
    'Device & Tahun',
    'Status Device',
    'Baseline Jual 90H',
    'Jual 90H Skrg',
    'Saran Strategi',
    'Saran Buffer Qty',
    'Qty Order Final',
  ];
  const hRow = ws.getRow(3);
  hRow.height = 24;
  headers.forEach((h, i) => {
    const cell = hRow.getCell(i + 1);
    cell.value = h;
    cell.fill = i === 9 ? FILL_EMERALD : FILL_NAVY;
    cell.font = FONT_HDR;
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = BORDER_THIN;
  });

  alerts.forEach((a, idx) => {
    const row = ws.getRow(idx + 4);
    row.height = 20;
    const zebra = idx % 2 === 1 ? FILL_ZEBRA : FILL_WHITE;
    const vals = [
      a.statusLangka,
      a.supplierItem,
      a.kunciLangka,
      a.deviceModel ? `${a.deviceModel}${a.tahunRilis ? ` (${a.tahunRilis})` : ''}` : a.tahunRilis || '-',
      a.statusDevice || '-',
      a.baselineJual90H || 0,
      a.jual90HSekarang || 0,
      a.saranStrategi || '-',
      a.saranBufferQty || 0,
      null,
    ];
    vals.forEach((v, i) => {
      const c = i + 1;
      const cell = row.getCell(c);
      cell.value = v;
      cell.font = FONT_BASE;
      cell.fill = c === 10 ? FILL_INPUT : zebra;
      cell.border = BORDER_THIN;
      if ([1, 5].includes(c)) cell.alignment = { horizontal: 'center', vertical: 'middle' };
      else if ([6, 7, 9, 10].includes(c)) {
        cell.alignment = { horizontal: 'right', vertical: 'middle' };
        cell.numFmt = NUM_FMT_QTY_DASH;
      } else {
        cell.alignment = { horizontal: 'left', vertical: 'middle' };
      }
    });
    if (a.statusLangka === 'Kritis') {
      row.getCell(1).fill = FILL_P1;
      row.getCell(1).font = FONT_DANGER;
    } else if (a.statusLangka === 'Langka') {
      row.getCell(1).fill = FILL_P2;
      row.getCell(1).font = FONT_WARN;
    } else {
      row.getCell(1).fill = FILL_P5;
      row.getCell(1).font = FONT_BOLD;
    }
  });

  [14, 34, 30, 24, 14, 15, 13, 30, 15, 15].forEach((w, i) => {
    ws.getColumn(i + 1).width = w;
  });
  applyPrintSetup(ws, { orientation: 'landscape', printTitlesRow: '3:3' });

  return writeWorkbookAtomically(wb, outputPath, { overwrite });
}

/**
 * Bangun peta lookup Barang Langka untuk `ketoko po` (berdasarkan Kode_Grup / Nama_Grup).
 */
export function buildLangkaLookupForPo(langkaRekap = []) {
  const byGrup = new Map(); // normGrup -> best active langka info (aggregating grades if multiple)
  const rank = { Kritis: 3, Langka: 2, Pantau: 1, Pulih: 0 };

  for (const r of langkaRekap) {
    if (!r.statusLangka || r.statusLangka === 'Pulih') continue;
    const rawKey = r.kodeGrup || r.namaGrupItem;
    if (!rawKey || /^Perlu Cek:/i.test(rawKey)) continue;
    const nk = normKey(rawKey);

    const prev = byGrup.get(nk);
    const isExLaris =
      (r.jual90HSekarang || 0) === 0 &&
      (r.stokTotalSekarang || 0) <= 0 &&
      ((r.baselineJual90H || 0) >= 10 || (r.jual180H || 0) >= 15);

    const gradeTag = r.gradeVarian && r.gradeVarian !== 'UMUM' ? ` [${r.gradeVarian}]` : '';
    const shortLabel = isExLaris
      ? `EX-LARIS (${r.statusLangka.toUpperCase()})${gradeTag}`
      : `${r.statusLangka.toUpperCase()} (${r.jmlKejadian90H || 1}x)${gradeTag}`;

    if (!prev) {
      byGrup.set(nk, {
        ...r,
        isExLaris,
        shortLabel,
        totalBufferQty: r.saranBufferQty || 0,
        entries: [r],
      });
    } else {
      prev.entries.push(r);
      prev.totalBufferQty = Math.max(prev.totalBufferQty, r.saranBufferQty || 0);
      prev.isExLaris = prev.isExLaris || isExLaris;
      if ((rank[r.statusLangka] || 0) > (rank[prev.statusLangka] || 0)) {
        prev.statusLangka = r.statusLangka;
        prev.saranStrategi = r.saranStrategi;
        prev.shortLabel = shortLabel;
      }
    }
  }
  return byGrup;
}

// ========================== CLI & ORCHESTRATION ==========================

function parseArgs(argv) {
  const args = {
    date: getLocalDateStr(),
    file: null,
    txt: null,
    fromRfq: false,
    sync: false,
    add: null,
    supplier: '',
    qty: 1,
    cutoffYear: 2020,
    sm: 9,
    periode: 90,
    batasLaris: 10,
    overwrite: false,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--date' && argv[i + 1]) args.date = argv[++i].trim();
    else if (a === '--file' && argv[i + 1]) args.file = path.resolve(expandHome(argv[++i]));
    else if ((a === '--txt' || a === '--input') && argv[i + 1]) args.txt = path.resolve(expandHome(argv[++i]));
    else if (a === '--from-rfq') args.fromRfq = true;
    else if (a === '--sync') args.sync = true;
    else if (a === '--add' && argv[i + 1]) args.add = argv[++i].trim();
    else if ((a === '--supplier' || a === '--sup') && argv[i + 1]) args.supplier = argv[++i].trim();
    else if (a === '--qty' && argv[i + 1]) args.qty = Math.max(1, Number(argv[++i]) || 1);
    else if (a === '--cutoff-year' && argv[i + 1]) args.cutoffYear = Number(argv[++i]) || 2020;
    else if (a === '--sm' && argv[i + 1]) args.sm = Number(argv[++i]) || 9;
    else if (a === '--periode' && argv[i + 1]) args.periode = Number(argv[++i]) || 90;
    else if (a === '--batas-laris' && argv[i + 1]) args.batasLaris = Number(argv[++i]) || 10;
    else if (a === '--overwrite') args.overwrite = true;
  }
  return args;
}

function detectWaLangkaTxt(inputDir, explicitTxt) {
  if (explicitTxt) return fs.existsSync(explicitTxt) ? explicitTxt : null;
  if (!inputDir || !fs.existsSync(inputDir)) return null;
  const files = fs
    .readdirSync(inputDir)
    .filter(
      (f) =>
        f.toLowerCase().endsWith('.txt') &&
        /(barang[\s_-]*langka|kosong[\s_-]*supplier|oos[\s_-]*supplier|langka)/i.test(f)
    )
    .map((f) => {
      const full = path.join(inputDir, f);
      return { name: f, path: full, mtimeMs: fs.statSync(full).mtimeMs };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs);
  return files[0]?.path || null;
}

async function extractShortagesFromRfqSisa(dayPaths) {
  const poDir = dayPaths.outputDirs?.po || dayPaths.outputDir;
  if (!poDir || !fs.existsSync(poDir)) return [];

  // Cari file 02B_RFQ_SISA*.xlsx terbaru di output/02_po_rfq/
  const sisaFiles = fs
    .readdirSync(poDir)
    .filter((f) => f.toLowerCase().endsWith('.xlsx') && /^02B_RFQ_SISA/i.test(f) && !f.startsWith('~$'))
    .map((f) => {
      const full = path.join(poDir, f);
      return { name: f, path: full, mtimeMs: fs.statSync(full).mtimeMs };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs);

  if (sisaFiles.length === 0) return [];
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(sisaFiles[0].path);
  const ws = wb.worksheets[0];
  if (!ws) return [];

  let hdrRow = 1;
  let colNama = 2;
  let colQty = 4;
  for (let r = 1; r <= Math.min(8, ws.rowCount); r++) {
    const row = ws.getRow(r);
    for (let c = 1; c <= row.cellCount; c++) {
      const h = str(cellVal(row.getCell(c))).toLowerCase();
      if (h.includes('nama barang') || h.includes('item')) {
        hdrRow = r;
        colNama = c;
      } else if (h.includes('qty') || h.includes('sisa') || h.includes('minta')) {
        colQty = c;
      }
    }
    if (hdrRow === r && r > 1) break;
  }

  const events = [];
  for (let r = hdrRow + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const nama = str(cellVal(row.getCell(colNama)));
    const qty = parseNum(cellVal(row.getCell(colQty)));
    if (!nama || /^total/i.test(nama) || qty <= 0) continue;
    events.push({
      sumber: 'RFQ',
      rawName: nama,
      supplier: 'ESTAFET-RFQ',
      qtyMinta: qty,
      qtyDapat: 0,
      qtyKurang: qty,
      keterangan: `Sisa akhir dari ${sisaFiles[0].name}`,
    });
  }
  return events;
}

async function readStokTotalFromInput(inputDir) {
  const byGrup = new Map();
  if (!inputDir || !fs.existsSync(inputDir)) return byGrup;
  const files = fs
    .readdirSync(inputDir)
    .filter((f) => f.toLowerCase().endsWith('.xlsx') && !f.startsWith('~$') && /stok\s*ready/i.test(f));
  if (files.length === 0) return byGrup;
  try {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(path.join(inputDir, files[0]));
    const ws = wb.worksheets[0];
    if (!ws) return byGrup;
    let colGrup = 0;
    let colStok = 0;
    let hdr = 1;
    for (let r = 1; r <= Math.min(8, ws.rowCount); r++) {
      const row = ws.getRow(r);
      let colRakFallback = 0;
      for (let c = 1; c <= row.cellCount; c++) {
        const h = str(cellVal(row.getCell(c))).toLowerCase();
        if (!colGrup && h.includes('grup')) colGrup = c;
        else if (!colRakFallback && h === 'rak') colRakFallback = c;
        if (h === 'stok' || h.includes('stok ready') || h.includes('jumlah')) colStok = c;
      }
      if (!colGrup && colRakFallback) colGrup = colRakFallback;
      if (colGrup && colStok) {
        hdr = r;
        break;
      }
    }
    if (!colGrup || !colStok) return byGrup;
    for (let r = hdr + 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const rawGrup = str(cellVal(row.getCell(colGrup)));
      const grup = rawGrup.includes('|') ? rawGrup.slice(0, rawGrup.indexOf('|')).trim() : rawGrup;
      const qty = parseNum(cellVal(row.getCell(colStok)));
      if (!grup || qty <= 0) continue;
      const nk = normKey(grup);
      byGrup.set(nk, (byGrup.get(nk) || 0) + qty);
    }
  } catch {
    // ignore optional stock read errors
  }
  return byGrup;
}

async function readLostSales14H(opsRoot, targetDateStr, windowDays = 14) {
  const freqByKey = new Map();
  if (!opsRoot || !fs.existsSync(opsRoot)) return freqByKey;
  const dirs = fs
    .readdirSync(opsRoot)
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .filter((d) => {
      const diff = daysBetween(d, targetDateStr);
      return diff !== null && diff >= 0 && diff <= windowDays;
    });

  for (const d of dirs) {
    const lsDir = path.join(opsRoot, d, 'output', '03_lost_sales');
    if (!fs.existsSync(lsDir)) continue;
    const files = fs
      .readdirSync(lsDir)
      .filter((f) => f.toLowerCase().endsWith('.xlsx') && /^03_Lost_Sales_/i.test(f) && !f.startsWith('~$'));
    for (const f of files) {
      try {
        const wb = new ExcelJS.Workbook();
        await wb.xlsx.readFile(path.join(lsDir, f));
        const ws = wb.getWorksheet('Rekomendasi_Order') || wb.worksheets[1] || wb.worksheets[0];
        if (!ws) continue;
        let colItem = 0;
        let colFreq = 0;
        let hdr = 1;
        for (let r = 1; r <= Math.min(6, ws.rowCount); r++) {
          const row = ws.getRow(r);
          for (let c = 1; c <= row.cellCount; c++) {
            const h = str(cellVal(row.getCell(c))).toLowerCase();
            if (!colItem && (h.includes('grup') || h.includes('nama') || h.includes('item'))) colItem = c;
            if (!colFreq && (h.includes('frekuensi') || h.includes('kali') || h.includes('freq') || h.includes('permintaan') || h.includes('qty'))) colFreq = c;
          }
          if (colItem) {
            hdr = r;
            break;
          }
        }
        if (!colItem) continue;
        for (let r = hdr + 1; r <= ws.rowCount; r++) {
          const row = ws.getRow(r);
          const item = str(cellVal(row.getCell(colItem)));
          if (!item || /^total/i.test(item)) continue;
          const cnt = colFreq ? Math.max(1, parseNum(cellVal(row.getCell(colFreq)))) : 1;
          const nk = normKey(item);
          freqByKey.set(nk, (freqByKey.get(nk) || 0) + cnt);
        }
      } catch {
        // ignore unreadable optional lost sales file
      }
    }
  }
  return freqByKey;
}

async function main() {
  const args = parseArgs(process.argv);
  const dayPaths = ensureDayDirs(args.date);
  const langkaPath = resolveBarangLangkaPath(args.file);
  const masterPath = resolveDatasheetMaster({ inputDir: dayPaths.inputDir });

  console.log('=== KETOKO BARANG LANGKA ===');
  console.log(`  Tanggal        : ${args.date}`);
  console.log(`  Buku Master    : ${langkaPath}`);
  console.log(`  Datasheet      : ${masterPath || '(tidak ditemukan)'}`);

  const existing = await readBarangLangkaWorkbook(langkaPath);
  const masterMeta = await loadDatasheetMeta(masterPath);
  const masterIndex = buildMasterSearchIndex(masterMeta);
  const deviceMaster = await loadDeviceMaster();

  // Baca data penjualan 90H, 180H (opsional), retur, & stok gudang bila tersedia di input/
  const { salesFile, sales180File, returFile } = await detectSalesAndReturFiles(dayPaths.inputDir, args.date);
  const sales90 = salesFile ? await readSalesDetailed(salesFile.path, masterMeta) : null;
  const sales180 = sales180File ? await readSalesDetailed(sales180File.path, masterMeta) : null;
  const retur90 = returFile ? await readReturDetailed(returFile.path, masterMeta) : null;
  const stokTsgd = await readStokTotalFromInput(dayPaths.inputDir);
  const lostSales14HMap = await readLostSales14H(dayPaths.opsRoot, args.date, 14);
  // Gabungkan juga dari _master/Lost_Sales_Backlog.xlsx jika tersedia (dinamis agar hindari circular import top-level)
  try {
    const { buildActiveLostSalesMapForPo, readLostSalesBacklogWorkbook } = await import('./lost-sales-backlog.mjs');
    const lsBacklog = await readLostSalesBacklogWorkbook(resolveLostSalesBacklogPath());
    if (lsBacklog.exists && lsBacklog.backlog.length > 0) {
      const activeMap = buildActiveLostSalesMapForPo(lsBacklog.backlog);
      for (const [k, v] of activeMap.entries()) {
        lostSales14HMap.set(k, Math.max(lostSales14HMap.get(k) || 0, v));
      }
    }
  } catch {
    // opsional
  }

  if (salesFile) console.log(`  Penjualan 90H  : ${salesFile.name}`);
  if (sales180File) console.log(`  Penjualan 180H : ${sales180File.name} (Deteksi Ex-Laris aktif!)`);

  // Kumpulkan event baru dari 3 jalur input: --add, --from-rfq, atau input/Barang_Langka.txt
  const newRawEvents = [];
  if (args.add) {
    newRawEvents.push({
      sumber: 'Manual',
      rawName: args.add,
      supplier: args.supplier || 'UNKNOWN',
      qtyMinta: args.qty,
      qtyDapat: 0,
      qtyKurang: args.qty,
      keterangan: 'Input cepat via CLI',
    });
  }
  if (args.fromRfq) {
    const rfqEvents = await extractShortagesFromRfqSisa(dayPaths);
    console.log(`  Sisa RFQ       : ${rfqEvents.length} item terbaca`);
    newRawEvents.push(...rfqEvents);
  }
  const waTxtPath = detectWaLangkaTxt(dayPaths.inputDir, args.txt);
  if (waTxtPath) {
    const waText = fs.readFileSync(waTxtPath, 'utf8');
    const waEvents = parseBarangLangkaTxt(waText, args.supplier);
    console.log(`  Chat WA        : ${path.basename(waTxtPath)} -> ${waEvents.length} item terbaca`);
    newRawEvents.push(...waEvents);
  } else if (!args.add && !args.fromRfq && !args.sync) {
    console.log(`  Info           : Tidak ada file input/Barang_Langka.txt. Menjalankan mode sinkronisasi (--sync).`);
  }

  // Merge ke riwayat (hindari duplikat persis pada tanggal + kunci + supplier yang sama)
  const riwayat = [...existing.riwayat];
  const existingEvSet = new Set(
    riwayat.map((e) => `${e.tanggal}::${normKey(e.kunciLangka)}::${normKey(e.supplierDitanya)}::${e.qtyKurang}`)
  );

  const rekapMap = new Map();
  for (const r of existing.rekap) {
    rekapMap.set(normKey(r.kunciLangka), { ...r });
  }

  let addedCount = 0;
  for (const ev of newRawEvents) {
    const m = matchItemToMaster(ev.rawName, masterIndex, deviceMaster);
    const dedupKey = `${args.date}::${normKey(m.kunciLangka)}::${normKey(ev.supplier)}::${ev.qtyKurang}`;
    if (!existingEvSet.has(dedupKey)) {
      existingEvSet.add(dedupKey);
      riwayat.push({
        tanggal: args.date,
        sumber: ev.sumber,
        kunciLangka: m.kunciLangka,
        kodeGrup: m.kodeGrup,
        namaItem: ev.rawName,
        gradeVarian: m.gradeVarian,
        supplierDitanya: ev.supplier,
        qtyMinta: ev.qtyMinta,
        qtyDapat: ev.qtyDapat,
        qtyKurang: ev.qtyKurang,
        keterangan: ev.keterangan,
      });
      addedCount++;
    }

    const nk = normKey(m.kunciLangka);
    const cur = rekapMap.get(nk);
    const grupKey = normKey(m.kodeGrup);
    const netSales90 = sales90
      ? Math.max(0, (sales90.byGrup.get(m.kodeGrup) || 0) - (retur90?.byGrup.get(m.kodeGrup)?.qty || 0))
      : 0;

    if (!cur) {
      rekapMap.set(nk, {
        kunciLangka: m.kunciLangka,
        kodeGrup: m.kodeGrup,
        namaGrupItem: m.namaGrupItem,
        gradeVarian: m.gradeVarian,
        deviceModel: m.deviceModel,
        tahunRilis: m.releaseYear,
        lifecycle: m.lifecycle,
        statusDevice: '',
        statusLangka: 'Pantau',
        jmlKejadian90H: 1,
        supplierKosong: ev.supplier,
        tglPertamaKosong: args.date,
        tglTerakhirKosong: args.date,
        sisaKurangTerakhir: ev.qtyKurang,
        baselineJual90H: netSales90, // Kunci baseline pertama kali kosong!
        jual90HSekarang: netSales90,
        jual180H: sales180 ? sales180.byGrup.get(m.kodeGrup) || 0 : 0,
        lostSales14H: 0,
        stokTotalSekarang: stokTsgd.get(grupKey) || 0,
        saranStrategi: '',
        saranBufferQty: 0,
        infoReadyTerbaru: '',
        catatanManual: '',
      });
    } else {
      cur.tglTerakhirKosong = args.date;
      cur.sisaKurangTerakhir = ev.qtyKurang;
      cur.hasNewEventToday = true;
      if (!cur.kodeGrup && m.kodeGrup) cur.kodeGrup = m.kodeGrup;
      if (!cur.deviceModel && m.deviceModel) cur.deviceModel = m.deviceModel;
      if (!cur.tahunRilis && m.releaseYear) cur.tahunRilis = m.releaseYear;
      if (!cur.baselineJual90H && netSales90 > 0) cur.baselineJual90H = netSales90;
    }
  }

  // Deteksi kandidat Ex-Laris otomatis dari Laporan Jual 180H (jika ada): Jual 90H = 0, Jual 180H ramai, Stok 0
  let exLarisDetected = 0;
  if (sales180 && sales90) {
    for (const [grup, qty180] of sales180.byGrup.entries()) {
      if (qty180 < Math.round(args.batasLaris * 1.5)) continue;
      const qty90 = sales90.byGrup.get(grup) || 0;
      const stok = stokTsgd.get(normKey(grup)) || 0;
      if (qty90 > 0 || stok > 0) continue;

      const dm = deviceMaster.matchText(grup);
      const stDev = classifyDeviceStatus(dm.latestYear, dm.lifecycle, args.cutoffYear);
      if (stDev === 'Tua/EOL') continue; // Jangan tarik device tua ke Ex-Laris

      const kunci = makeKunciLangka(grup, 'UMUM');
      const nk = normKey(kunci);
      if (!rekapMap.has(nk)) {
        exLarisDetected++;
        rekapMap.set(nk, {
          kunciLangka: kunci,
          kodeGrup: grup,
          namaGrupItem: grup,
          gradeVarian: 'UMUM',
          deviceModel: dm.matched ? dm.devicesText : '',
          tahunRilis: dm.latestYear || null,
          lifecycle: dm.lifecycle || '',
          statusDevice: stDev,
          statusLangka: 'Langka',
          jmlKejadian90H: 0,
          supplierKosong: '(Auto 180H: Kosong Lama)',
          tglPertamaKosong: args.date,
          tglTerakhirKosong: args.date,
          sisaKurangTerakhir: 0,
          baselineJual90H: Math.round(qty180 / 2),
          jual90HSekarang: 0,
          jual180H: qty180,
          lostSales14H: 0,
          stokTotalSekarang: 0,
          saranStrategi: '',
          saranBufferQty: 0,
          infoReadyTerbaru: '',
          catatanManual: 'Auto-deteksi dari Penjualan 180H (90H terakhir 0)',
        });
      }
    }
  }

  // Evaluasi ulang seluruh baris rekap dengan data penjualan, stok, device, & riwayat terbaru
  const finalRekap = [];
  for (const rec of rekapMap.values()) {
    const grupKey = normKey(rec.kodeGrup || rec.namaGrupItem);
    if (sales90 && rec.kodeGrup) {
      const net90 = Math.max(0, (sales90.byGrup.get(rec.kodeGrup) || 0) - (retur90?.byGrup.get(rec.kodeGrup)?.qty || 0));
      rec.jual90HSekarang = net90;
      if (!rec.baselineJual90H && net90 > 0) rec.baselineJual90H = net90;
    }
    if (sales180 && rec.kodeGrup) {
      rec.jual180H = sales180.byGrup.get(rec.kodeGrup) || rec.jual180H || 0;
    }
    if (stokTsgd.size > 0 && grupKey) {
      rec.stokTotalSekarang = stokTsgd.get(grupKey) || 0;
    }
    if (lostSales14HMap.size > 0 && grupKey) {
      rec.lostSales14H = lostSales14HMap.get(grupKey) || lostSales14HMap.get(normKey(rec.namaGrupItem)) || rec.lostSales14H || 0;
    }
    if (!rec.deviceModel || !rec.tahunRilis) {
      const dm = deviceMaster.matchText(`${rec.kodeGrup || ''} ${rec.namaGrupItem || ''}`);
      if (dm.matched) {
        rec.deviceModel = dm.devicesText;
        rec.tahunRilis = dm.latestYear;
        rec.lifecycle = dm.lifecycle;
      }
    }

    const evList = riwayat.filter((e) => normKey(e.kunciLangka) === normKey(rec.kunciLangka));
    const evaluated = evaluateScarcityRecord(rec, {
      riwayat90H: evList,
      refDateStr: args.date,
      cutoffYear: args.cutoffYear,
      sm: args.sm,
      periode: args.periode,
      batasLaris: args.batasLaris,
    });
    finalRekap.push(evaluated);
  }

  const savedPath = await writeBarangLangkaWorkbook(
    langkaPath,
    { rekap: finalRekap, riwayat },
    { overwrite: true }
  );

  const countKritis = finalRekap.filter((r) => r.statusLangka === 'Kritis').length;
  const countLangka = finalRekap.filter((r) => r.statusLangka === 'Langka').length;
  const countPantau = finalRekap.filter((r) => r.statusLangka === 'Pantau').length;
  const countPulih = finalRekap.filter((r) => r.statusLangka === 'Pulih').length;

  console.log('\n=== RINGKASAN BARANG LANGKA ===');
  console.log(`  Kejadian baru dicatat : ${addedCount}`);
  if (exLarisDetected > 0) {
    console.log(`  Auto Ex-Laris (180H)  : ${exLarisDetected} grup`);
  }
  console.log(`  Total Rekap           : ${finalRekap.length} (Kritis: ${countKritis} | Langka: ${countLangka} | Pantau: ${countPantau} | Pulih: ${countPulih})`);
  console.log(`  Tersimpan di          : ${savedPath}`);
}

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isDirectRun) {
  main().catch((err) => {
    console.error('[ERROR ketoko langka]', err.message || err);
    process.exit(1);
  });
}
