/**
 * Shared Device Master loader & fast multi-device matcher.
 *
 * Sumber data (prioritas):
 *   1. Explicit --device-master <path>
 *   2. ~/Downloads/Ketoko_Ops/_master/Device_Master.xlsx (editable oleh user!)
 *   3. Fallback: data/devices/device-seed.json (seed publik di repo)
 */

import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { REPO_ROOT, expandHome, getOpsRoot } from './ops-paths.mjs';

export const DEVICE_SEED_PATH = path.join(REPO_ROOT, 'data', 'devices', 'device-seed.json');

export function resolveDeviceMasterPath(explicitPath = null) {
  if (explicitPath) {
    const resolved = path.resolve(expandHome(explicitPath));
    return fs.existsSync(resolved) ? resolved : null;
  }
  const opsMaster = path.join(getOpsRoot(), '_master', 'Device_Master.xlsx');
  if (fs.existsSync(opsMaster)) return opsMaster;
  if (fs.existsSync(DEVICE_SEED_PATH)) return DEVICE_SEED_PATH;
  return null;
}

export function computeLifecycle(releaseYear, refYear = new Date().getFullYear(), override = '') {
  const ov = String(override || '').trim().toUpperCase();
  if (ov) return ov;
  const yr = Number(releaseYear);
  if (!Number.isFinite(yr) || yr < 2000) return '';
  const age = refYear - yr;
  if (age <= 1) return 'NEW';
  if (age <= 4) return 'PRIME';
  if (age <= 6) return 'MATURE';
  return 'LEGACY';
}

function splitPipeList(val) {
  if (Array.isArray(val)) {
    return val.map((x) => String(x || '').trim().toUpperCase()).filter(Boolean);
  }
  return String(val || '')
    .split(/[|,;]/)
    .map((x) => x.trim().toUpperCase())
    .filter(Boolean);
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeTextForMatch(str) {
  return (
    ' ' +
    String(str || '')
      .toUpperCase()
      .replace(/[_/\\()[\],.;:]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() +
    ' '
  );
}

/**
 * Deteksi brand-brand apa saja yang disebut dalam teks item (mendukung singkatan Ketoko:
 * SAM, INF, XMI, OPP, RLM, VV, IPH, dll).
 */
const BRAND_PATTERNS = [
  { brand: 'SAMSUNG', re: /\b(?:SAMSUNG|SAM|SAMS|GALAXY|SM-[A-Z]\d{3,4}[A-Z]?)\b/ },
  { brand: 'OPPO', re: /\b(?:OPPO|OPP|RENO|CPH\d{4})\b/ },
  { brand: 'REALME', re: /\b(?:REALME|RLM|NARZO|RMX\d{4})\b/ },
  { brand: 'VIVO', re: /\b(?:VIVO|VV|V\d{4}[A-Z]?)\b/ },
  { brand: 'IQOO', re: /\b(?:IQOO)\b/ },
  { brand: 'REDMI', re: /\b(?:REDMI|RDM|XMI|XIAOMI)\b/ },
  { brand: 'XIAOMI', re: /\b(?:XIAOMI|XMI|MI\s+\d|MI\s+A\d)\b/ },
  { brand: 'POCO', re: /\b(?:POCO|POCOPHONE|XMI)\b/ },
  { brand: 'IPHONE', re: /\b(?:IPHONE|IPH|IP\s*(?:6|7|8|X|XR|XS|11|12|13|14|15|16|17))\b/ },
  { brand: 'INFINIX', re: /\b(?:INFINIX|INF|INFI|HOT\s+\d|SMART\s+\d|ZERO\s+\d|X6\d{2,3}[A-Z]?)\b/ },
  { brand: 'TECNO', re: /\b(?:TECNO|TEC|SPARK|POVA|CAMON)\b/ },
  { brand: 'ITEL', re: /\b(?:ITEL|ITL|VISION\s+\d)\b/ },
  { brand: 'ASUS', re: /\b(?:ASUS|ZENFONE|ROG\s+PHONE|ROG\s+\d)\b/ },
  { brand: 'HUAWEI', re: /\b(?:HUAWEI|NOVA\s+\d)\b/ },
  { brand: 'HONOR', re: /\b(?:HONOR)\b/ },
  { brand: 'NOKIA', re: /\b(?:NOKIA)\b/ },
  { brand: 'NUBIA', re: /\b(?:NUBIA|BLADE\s+V\d)\b/ },
];

// Kode teknis yang cukup spesifik sehingga aman dicocokkan tanpa konteks brand
function isStrongModelCode(code) {
  if (!code || code.length < 4) return false;
  if (/^SM-[A-Z]\d{3,4}/.test(code)) return true;
  if (/^(?:CPH|RMX)\d{4}/.test(code)) return true;
  if (/^V\d{4}/.test(code)) return true;
  if (/^(?:M\d{4}[A-Z0-9]{4,}|2\d{5}[A-Z0-9]{3,})/.test(code)) return true; // Xiaomi/Redmi/Poco
  if (/^X6\d{2,3}[A-Z]?$/.test(code)) return true; // Infinix
  if (/^(?:ZB|ZA|ZS)\d{3,4}[A-Z]{2}$/.test(code)) return true; // Asus
  if (/^[A-Z]{2,3}-L\d{2}$/.test(code)) return true; // Huawei/Honor
  if (/^TA-\d{4}$/.test(code)) return true; // Nokia
  if (/^[APSL]\d{3,4}[A-Z]{1,2}$/.test(code)) return true; // Itel (A665L, S665L, dll)
  return false;
}

// Istilah model yang terlalu pendek/ambigu untuk dicocokkan tanpa brand
function isSafeModelTerm(term, brand) {
  if (!term) return false;
  if (term.length >= 2) {
    // Hindari angka murni pendek di luar IPHONE (mis. "3", "5", "6" di Nokia/Realme)
    if (/^\d{1,2}$/.test(term) && brand !== 'IPHONE') return false;
    // Untuk iPhone, angka 6/7/8/11..17/X aman karena selalu dikunci brand IPHONE
    return true;
  }
  if (brand === 'IPHONE' && term === 'X') return true;
  return false;
}

export async function readDeviceRecords(sourcePath = null) {
  const resolved = resolveDeviceMasterPath(sourcePath);
  if (!resolved) {
    return { sourcePath: null, records: [] };
  }

  if (resolved.toLowerCase().endsWith('.json')) {
    const raw = JSON.parse(fs.readFileSync(resolved, 'utf8'));
    const records = raw.map((r) => ({
      device_id: String(r.device_id || '').trim().toUpperCase(),
      brand: String(r.brand || '').trim().toUpperCase(),
      model_name: String(r.model_name || '').trim().toUpperCase(),
      model_codes: splitPipeList(r.model_codes),
      aliases: splitPipeList(r.aliases),
      release_year: Number(r.release_year) || null,
      id_market: String(r.id_market || 'Resmi').trim(),
      lifecycle_override: String(r.lifecycle_override || '').trim().toUpperCase(),
    }));
    return { sourcePath: resolved, records };
  }

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(resolved);
  const ws = wb.getWorksheet('Device_Master') || wb.worksheets[0];
  if (!ws) return { sourcePath: resolved, records: [] };

  const headerMap = {};
  ws.getRow(1).eachCell((cell, col) => {
    const h = String(cell.value || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_');
    headerMap[h] = col;
  });

  const colOf = (...keys) => {
    for (const k of keys) {
      if (headerMap[k]) return headerMap[k];
    }
    return null;
  };

  const cId = colOf('device_id', 'id');
  const cBrand = colOf('brand', 'merek');
  const cModel = colOf('model_name', 'model');
  const cCodes = colOf('model_codes', 'code', 'codes');
  const cAliases = colOf('aliases', 'alias');
  const cYear = colOf('release_year', 'tahun_rilis', 'tahun_release', 'tahun');
  const cMarket = colOf('id_market', 'market', 'pasar');
  const cOv = colOf('lifecycle_override', 'override_fase', 'override');

  const records = [];
  ws.eachRow((row, r) => {
    if (r === 1) return;
    const brand = cBrand ? String(row.getCell(cBrand).value || '').trim().toUpperCase() : '';
    const model_name = cModel ? String(row.getCell(cModel).value || '').trim().toUpperCase() : '';
    if (!brand || !model_name) return;
    const device_id =
      (cId ? String(row.getCell(cId).value || '').trim().toUpperCase() : '') ||
      `${brand.slice(0, 3)}-${model_name.replace(/[^A-Z0-9]+/g, '-')}`;
    const rawYear = cYear ? row.getCell(cYear).value : null;
    const release_year =
      rawYear && typeof rawYear === 'object' && 'result' in rawYear
        ? Number(rawYear.result) || null
        : Number(rawYear) || null;
    records.push({
      device_id,
      brand,
      model_name,
      model_codes: cCodes ? splitPipeList(row.getCell(cCodes).value) : [],
      aliases: cAliases ? splitPipeList(row.getCell(cAliases).value) : [],
      release_year,
      id_market: cMarket ? String(row.getCell(cMarket).value || 'Resmi').trim() : 'Resmi',
      lifecycle_override: cOv ? String(row.getCell(cOv).value || '').trim().toUpperCase() : '',
    });
  });

  return { sourcePath: resolved, records };
}

/**
 * Memuat Device Master dan mengembalikan matcher siap pakai.
 */
export async function loadDeviceMaster({ explicitPath = null, refYear = new Date().getFullYear() } = {}) {
  const { sourcePath, records } = await readDeviceRecords(explicitPath);

  // Pre-compile matcher entries per brand & strong code
  const byBrand = new Map();
  const strongCodeEntries = [];

  for (const rec of records) {
    const entry = {
      ...rec,
      display: rec.model_name.startsWith(rec.brand) ? rec.model_name : `${rec.brand} ${rec.model_name}`,
      lifecycle: computeLifecycle(rec.release_year, refYear, rec.lifecycle_override),
      terms: [],
    };

    // Kumpulkan semua term yang valid untuk brand ini (panjang dulu agar "NOTE 10 PRO" menang atas "NOTE 10")
    const rawTerms = new Set([rec.model_name, ...rec.aliases, ...rec.model_codes]);
    for (const t of rawTerms) {
      const clean = t.replace(/\s+/g, ' ').trim();
      if (!isSafeModelTerm(clean, rec.brand)) continue;
      entry.terms.push({
        text: clean,
        len: clean.length,
        re: new RegExp(`(?<![A-Z0-9])${escapeRegex(clean)}(?![A-Z0-9])`),
      });
      if (isStrongModelCode(clean)) {
        strongCodeEntries.push({
          entry,
          code: clean,
          re: new RegExp(`(?<![A-Z0-9])${escapeRegex(clean)}(?![A-Z0-9])`),
        });
      }
    }
    entry.terms.sort((a, b) => b.len - a.len);

    if (!byBrand.has(rec.brand)) byBrand.set(rec.brand, []);
    byBrand.get(rec.brand).push(entry);
  }

  // Sort entries within each brand by longest model_name first
  for (const list of byBrand.values()) {
    list.sort((a, b) => b.model_name.length - a.model_name.length);
  }

  function matchText(namaItem, keterangan = '') {
    const primaryNorm = normalizeTextForMatch(namaItem);
    const extraNorm = keterangan && !/^[0-9]+$/.test(String(keterangan).trim())
      ? normalizeTextForMatch(keterangan)
      : '';
    const fullNorm = extraNorm ? `${primaryNorm} ${extraNorm}` : primaryNorm;

    const detectedBrands = new Set();
    for (const bp of BRAND_PATTERNS) {
      if (bp.re.test(fullNorm)) detectedBrands.add(bp.brand);
    }
    // Jika OPPO ada dan ada kata REALME atau kode C11..C75, ikutkan REALME
    if (detectedBrands.has('OPPO') && /\b(?:C\d{2}[A-Z]?|NARZO|REALME)\b/.test(fullNorm)) {
      detectedBrands.add('REALME');
    }
    // Jika REDMI ada dan ada kata POCO, ikutkan POCO; demikian sebaliknya
    if (detectedBrands.has('REDMI') && /\bPOCO\b/.test(fullNorm)) detectedBrands.add('POCO');
    if (detectedBrands.has('INFINIX') && /\b(?:SPARK|POVA|CAMON)\b/.test(fullNorm)) detectedBrands.add('TECNO');
    if (detectedBrands.has('INFINIX') && /\bITEL\b/.test(fullNorm)) detectedBrands.add('ITEL');

    const matchedMap = new Map(); // device_id -> { entry, pos, via }

    // 1) Strong model code match (brand-agnostic, presisi tinggi)
    for (const sc of strongCodeEntries) {
      const m = sc.re.exec(fullNorm);
      if (m) {
        const existing = matchedMap.get(sc.entry.device_id);
        if (!existing || m.index < existing.pos) {
          matchedMap.set(sc.entry.device_id, { entry: sc.entry, pos: m.index, via: sc.code });
        }
      }
    }

    // 2) Brand-scoped model/alias match
    // Untuk menghindari "NOTE 10" ikut ter-match di dalam "NOTE 10 PRO", kita catat rentang karakter yang sudah ter-claim per brand.
    for (const brand of detectedBrands) {
      const candidates = byBrand.get(brand);
      if (!candidates) continue;

      // Kumpulkan semua kandidat match (term terpanjang dulu)
      const hits = [];
      for (const entry of candidates) {
        const isTabletEntry = /\b(?:TAB|PAD|IPAD)\b/.test(entry.model_name);
        for (const t of entry.terms) {
          const m = t.re.exec(fullNorm);
          if (m) {
            // Cegah model HP (mis. Galaxy S9 2018) salah match ke Tablet (mis. "TAB S9 PLUS" 2023)
            if (!isTabletEntry) {
              const prefix = fullNorm.slice(Math.max(0, m.index - 12), m.index);
              if (/\b(?:TAB|PAD|IPAD)\s+$/.test(prefix)) {
                continue;
              }
            }
            hits.push({
              entry,
              term: t.text,
              len: t.len,
              start: m.index,
              end: m.index + m[0].length,
            });
            break; // 1 term terbaik per device sudah cukup
          }
        }
      }

      // Sort by term length desc agar "A54 5G" atau "NOTE 10 PRO" mengklaim span sebelum "A54" atau "NOTE 10"
      hits.sort((a, b) => b.len - a.len || a.start - b.start);
      const claimedSpans = [];
      for (const h of hits) {
        const overlapped = claimedSpans.some((s) => h.start >= s.start && h.end <= s.end);
        if (overlapped) continue;
        claimedSpans.push({ start: h.start, end: h.end });
        const existing = matchedMap.get(h.entry.device_id);
        if (!existing || h.start < existing.pos) {
          matchedMap.set(h.entry.device_id, { entry: h.entry, pos: h.start, via: h.term });
        }
      }
    }

    if (matchedMap.size === 0) {
      return {
        matched: false,
        primary: null,
        matches: [],
        latestYear: null,
        oldestYear: null,
        lifecycle: '',
        label: '',
        devicesText: '',
      };
    }

    const sorted = [...matchedMap.values()].sort((a, b) => a.pos - b.pos).map((x) => x.entry);
    const years = sorted.map((e) => e.release_year).filter((y) => Number.isFinite(y));
    const latestYear = years.length ? Math.max(...years) : null;
    const oldestYear = years.length ? Math.min(...years) : null;

    // Jika salah satu device punya override PRIME/NEW, hormati override terbaik; jika tidak, pakai latestYear
    const hasOverridePrime = sorted.some((e) => e.lifecycle_override === 'PRIME' || e.lifecycle_override === 'NEW');
    const lifecycle = hasOverridePrime
      ? sorted.find((e) => e.lifecycle_override === 'NEW' || e.lifecycle_override === 'PRIME').lifecycle_override
      : computeLifecycle(latestYear, refYear);

    const label = latestYear ? `${latestYear} • ${lifecycle}` : lifecycle;
    const devicesText = sorted.map((e) => e.display).join(', ');

    return {
      matched: true,
      primary: sorted[0],
      matches: sorted,
      latestYear,
      oldestYear,
      lifecycle,
      label,
      devicesText,
    };
  }

  return {
    sourcePath,
    refYear,
    records,
    count: records.length,
    matchText,
  };
}
