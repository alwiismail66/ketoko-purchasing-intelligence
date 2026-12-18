#!/usr/bin/env node
/**
 * compare-supplier-list.mjs
 *
 * Membandingkan daftar barang masuk dari broadcast WA supplier terhadap
 * database master lokal (data/master/Datasheet_Master.xlsx) dan menghasilkan
 * workbook Excel 2 sheet yang bersih di ~/Downloads/List Item Supplier/.
 *
 * Usage:
 *   node scripts/compare-supplier-list.mjs \
 *     --input /path/to/supplier_list.txt \
 *     --supplier GMT \
 *     [--date 2026-12-10] \
 *     [--master data/master/Datasheet_Master.xlsx] \
 *     [--outdir "$HOME/Downloads/List Item Supplier"]
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import ExcelJS from "exceljs";
import {
  ensureDayDirs,
  expandHome,
  getLocalDateStr,
  resolveBarangLangkaPath,
  resolveDatasheetMaster,
  resolveKatalogItemBaruPath,
  resolveLostSalesBacklogPath,
  writeWorkbookAtomically,
} from "../src/ops-paths.mjs";
import { loadDeviceMaster } from "../src/device-master.mjs";
import {
  readKatalogItemBaruWorkbook,
  syncKatalogItemBaru,
  writeKatalogItemBaruWorkbook,
} from "../src/new-item-catalog.mjs";
import {
  matchSupplierItemsAgainstLangka,
  readBarangLangkaWorkbook,
  writeBarangLangkaWorkbook,
  writeReadyLangkaAlertWorkbook,
} from "../src/barang-langka.mjs";
import {
  getActiveLostSalesForSupplier,
  readLostSalesBacklogWorkbook,
  writeLostSalesBacklogWorkbook,
} from "../src/lost-sales-backlog.mjs";
import {
  applyPickedRowHighlightCF,
  applyPrintSetup,
  applyYesDropdownValidation,
} from "../src/excel-theme.mjs";
import { classifyFsnPerCategory, readSalesDetailed } from "../src/sales-reader.mjs";

// ---------------------------------------------------------------------------
// 1. CLI Argument Parsing
// ---------------------------------------------------------------------------
function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith("--")) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) {
        args[key] = true;
      } else {
        args[key] = next;
        i++;
      }
    }
  }
  return args;
}

// ---------------------------------------------------------------------------
// 2. Parser Broadcast WA Supplier
// ---------------------------------------------------------------------------
const BRAND_SUBHEADERS = new Set([
  "INFINIX",
  "OPPO",
  "SAMSUNG",
  "VIVO",
  "XMI REDMI",
  "XIAOMI",
  "REDMI",
  "HUAWEI",
  "POCO",
  "AZUS",
  "ASUS",
  "SONY",
  "NOKIA",
  "IPHONE",
  "REALME",
  "ITEL",
  "TECNO",
  "ZTE",
]);

const IGNORE_LINES_REGEX = [
  /^_+$/,
  /^-+$/,
  /^=+$/,
  /^barang\s+masukk+/i,
  /^selamat\s+(pagi|siang|sore|malam)/i,
  /^info\s+barang\s+masuk/i,
  /^update\s+stok/i,
  /^ready\s+bos/i,
];

function stripWaFormatting(line) {
  return line
    // Remove emojis, enclosed alphanumeric symbols (🆕), & dingbats
    .replace(/[\u{1F100}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, " ")
    // Remove WA bold/italic/strikethrough markers
    .replace(/[*_~]/g, " ")
    // Collapse whitespace
    .replace(/\s+/g, " ")
    .trim();
}

function isLikelyCategoryHeader(rawLine, cleanLine) {
  if (!cleanLine) return false;
  if (BRAND_SUBHEADERS.has(cleanLine.toUpperCase())) return false;
  // Leading "- " means bullet item, not header
  if (/^\s*[-•]\s+/.test(rawLine.replace(/[*_]/g, ""))) return false;

  const upper = cleanLine.toUpperCase();
  const isWrappedInWaMarkers =
    /^\s*[📌🔥✨🆕]*\s*[*_]{1,2}/.test(rawLine) &&
    /[*_]{1,2}\s*[📌🔥✨🆕🥰🛒🛍️]*\s*$/.test(rawLine);

  const knownHeaders = [
    /^NEWW?\s+TYPE/i,
    /^LCD\b/i,
    /^FLEXI?\b/i,
    /^KEYPAD\b/i,
    /^TOOLS?\b/i,
    /^ALAT\s+ALAT\s+TOOLS?/i,
    /^MIDDLE\b/i,
    /^SIMTRAY\b/i,
    /^UI\s+BOARD/i,
    /^UI\s+HF\b/i,
    /^BACK\s*COVER\b/i,
    /^BATERAI\b/i,
    /^BATTERY\b/i,
    /^BEZZEL\b/i,
    /^CASING\b/i,
    /^HOUSING\b/i,
    /^CAM(?:ERA)?\b/i,
    /^CON\s+T\/C\b/i,
    /^BUZZER\b/i,
  ];

  // Slash diperbolehkan untuk header kategori standar (UI BOARD + C/C, CON T/C, FLEXI O/F, FLEXI CON T/C)
  const isSlashHeader = /^(UI\s+BOARD\s*\+\s*C\/C|CON\s+T\/C|FLEXI?\s+(?:ORI\s+)?(?:CON\s+T\/C|O\/F(?:\+VOL)?|C\/C))$/i.test(
    cleanLine
  );
  if (/\//.test(cleanLine) && !isSlashHeader) {
    return false;
  }
  if (cleanLine.length <= 40 && (isWrappedInWaMarkers || upper === cleanLine || isSlashHeader)) {
    if (knownHeaders.some((re) => re.test(cleanLine))) {
      return true;
    }
  }
  // Support plain short LCD brand headers like "LCD Meetoo" without asterisks
  if (/^LCD\s+(MEETOO|MOSHI|NEW\s+SUNSHINE|OG\s+SUPER|OG\s+PLUS|OG\s+OLED|TICTOC|SHINESTAR|OLED|IPHONE)$/i.test(cleanLine)) {
    return true;
  }
  return false;
}

function normalizeCategoryLabel(label) {
  const u = label.toUpperCase().replace(/\s+/g, " ").trim();
  if (/^NEWW?\s+TYPE/.test(u)) return "NEW TYPE & QUALITY";
  if (/^ALAT\s+ALAT\s+TOOLS?/.test(u)) return "TOOLS";
  if (/^UI\s+BOARD/.test(u)) return "UI BOARD + C/C";
  if (/^BATERAI/.test(u)) return u;
  return u;
}

const HAS_EXPLICIT_PART_RE =
  /^\s*(LCD|CAM(?:ERA)?|KACA\s+KAMERA|FLEXI?|FLX|CON\s+|BATT|BATERAI|SIMTRAY|KEYPAD|TOMBOL|MIDDLE|BEZZEL|BEZEL|FRAME|B\s*COVER|BACK\s*COVER|BACKDOOR|CASING|HOUSING|UI\s+|PCB\s+|BUZZER|SPEAKER|LEM\s+|OBENG|SCREWDRIVER|TANG\s+|OPENING|TWEEZERS?|THERMAL|STORAGE|SOLDER(?:ING)?)\b/i;

/**
 * Pewarisan konteks header (Context Inheritance):
 * Jika baris item belum mencantumkan jenis part (mis. gaya WA SURYA: "*Lcd Meetoo*" -> "Opp F17 Pro B"),
 * gabungkan jenis + kualitas dari header kategori agar matching, dedupe, & Saran NamaItem tetap akurat.
 */
function applyHeaderContext(category, itemText) {
  if (!category || category === "UMUM" || category === "NEW TYPE & QUALITY" || category === "TOOLS") {
    return itemText;
  }
  if (HAS_EXPLICIT_PART_RE.test(itemText)) {
    return itemText;
  }
  const cat = category.toUpperCase();
  if (cat.startsWith("LCD")) {
    const qual = cat
      .replace(/^LCD\s+FRAME\s+/i, "")
      .replace(/^LCD\s+/i, "")
      .replace(/\bIPHONE\b/i, "")
      .trim();
    const prefix = /^LCD\s+FRAME\b/i.test(cat) ? "lcd+ts+frame" : "lcd+ts";
    const hasQual = qual && itemText.toUpperCase().includes(qual);
    return `${prefix} ${itemText}${qual && !hasQual ? ` ${qual.toLowerCase()}` : ""}`.trim();
  }
  if (/^CAM(?:ERA)?\b/.test(cat)) return `camera ${itemText}`;
  if (/^CON\s+T\/C\b/.test(cat)) return `con t/c ${itemText}`;
  if (/^FLEXI?\s+ORI\s+CON\s+T\/C\b/.test(cat)) return `flex c/c ${itemText} ori`;
  if (/^FLEXI?\s+CON\s+T\/C\b/.test(cat)) return `flex c/c ${itemText}`;
  if (/^FLEXI?\s+O\/F\+VOL\b/.test(cat)) return `flex on/off+vol ${itemText}`;
  if (/^FLEXI?\s+O\/F\b/.test(cat)) return `flex on/off ${itemText}`;
  if (/^FLEXI?\s+VOL\b/.test(cat)) return `flex vol ${itemText}`;
  if (/^FLEXI?\s+HOME\s+FINGER\b/.test(cat)) return `flex home finger ${itemText}`;
  if (/^FLEXI?\b/.test(cat)) return `flex ${itemText}`;
  if (/^BATERAI\b|^BATTERY\b/.test(cat)) return `batt ${itemText}`;
  if (/^SIMTRAY\b/.test(cat)) return `simtray ${itemText}`;
  if (/^BACK\s*COVER\b/.test(cat)) return `b cover ${itemText}`;
  if (/^CASING\b|^HOUSING\b/.test(cat)) return `casing/housing ${itemText}`;
  if (/^MIDDLE\b/.test(cat)) return `middle ${itemText}`;
  if (/^BEZZEL\b/.test(cat)) return `bezzel ${itemText}`;
  if (/^KEYPAD\s+VOL\b/.test(cat)) return `keypad vol ${itemText}`;
  if (/^KEYPAD\b/.test(cat)) return `keypad on/off+vol ${itemText}`;
  if (/^BUZZER\b/.test(cat)) return `buzzer ${itemText}`;
  return itemText;
}

function parseSupplierFiles(fileEntries) {
  // fileEntries: [{ label, content }] ordered oldest -> newest
  const items = [];
  const seenMap = new Map(); // dedupeKey -> item index
  let duplicateCount = 0;

  for (const entry of fileEntries) {
    const lines = entry.content.split(/\r?\n/);
    let currentCategory = "UMUM";

    for (const rawLine of lines) {
      const clean = stripWaFormatting(rawLine);
      if (!clean) continue;

      if (IGNORE_LINES_REGEX.some((re) => re.test(clean))) continue;
      if (BRAND_SUBHEADERS.has(clean.toUpperCase())) continue;

      if (isLikelyCategoryHeader(rawLine, clean)) {
        currentCategory = normalizeCategoryLabel(clean);
        continue;
      }

      const rawCleanItem = clean.replace(/^[-•]\s*/, "").replace(/\s+/g, " ").trim();
      if (!rawCleanItem || rawCleanItem.length < 3) continue;

      // Apply header context inheritance BEFORE deduplication & matching!
      const effectiveItem = applyHeaderContext(currentCategory, rawCleanItem);
      const dedupeKey = `${currentCategory.toLowerCase()}::${effectiveItem.toLowerCase().replace(/\s+/g, " ")}`;
      if (seenMap.has(dedupeKey)) {
        duplicateCount++;
        const existing = items[seenMap.get(dedupeKey)];
        if (!existing.sources.includes(entry.label)) {
          existing.sources.push(entry.label);
        }
        continue;
      }

      seenMap.set(dedupeKey, items.length);
      items.push({
        category: currentCategory,
        rawItem: effectiveItem,
        originalText: rawCleanItem,
        sources: [entry.label],
      });
    }
  }

  return { items, duplicateCount };
}

/**
 * Validasi fail-closed untuk jalur [AI -> CLI] (--input-json <supplier.json>)
 */
function parseSupplierJsonFile(jsonPath) {
  const raw = fs.readFileSync(jsonPath, "utf8");
  let data;
  try {
    data = JSON.parse(raw);
  } catch (err) {
    throw new Error(`File JSON supplier tidak valid (${jsonPath}): ${err.message}`);
  }
  const list = Array.isArray(data) ? data : data.records || data.items;
  if (!Array.isArray(list) || list.length === 0) {
    throw new Error(`Schema JSON supplier wajib memiliki array 'records' (atau 'items') yang tidak kosong.`);
  }
  const items = [];
  const seen = new Set();
  let duplicateCount = 0;
  const label = path.basename(jsonPath);
  for (let i = 0; i < list.length; i++) {
    const rec = list[i];
    if (!rec || typeof rec !== "object") {
      throw new Error(`Record JSON #${i + 1} bukan object.`);
    }
    const cat = normalizeCategoryLabel(String(rec.category || rec.kategori || "UMUM"));
    const itemRaw = String(rec.item || rec.rawItem || rec.nama || "").replace(/\s+/g, " ").trim();
    if (!itemRaw || itemRaw.length < 4) {
      throw new Error(`Record JSON #${i + 1} memiliki 'item' kosong atau terlalu pendek (<4 karakter).`);
    }
    const effective = applyHeaderContext(cat, itemRaw);
    const key = `${cat.toLowerCase()}::${effective.toLowerCase()}`;
    if (seen.has(key)) {
      duplicateCount++;
      continue;
    }
    seen.add(key);
    items.push({
      category: cat,
      rawItem: effective,
      originalText: itemRaw,
      sources: [label],
    });
  }
  return {
    items,
    duplicateCount,
    supplierFromJson: typeof data.supplier === "string" ? data.supplier.trim() : "",
  };
}

// ---------------------------------------------------------------------------
// 3. Domain Feature Extraction (Sparepart HP)
// ---------------------------------------------------------------------------
function detectPartType(text, dbJenis = "") {
  const u = ` ${text.toUpperCase()} `;
  const j = dbJenis.toUpperCase();

  // Tools first
  if (
    j === "TOOL" ||
    /\b(LEM\s+TOUCH|LEM\s+LCD|ZHANLIDA|OBENG|SCREWDRIVER|TANG\s+POTONG|OPENING\s+TOOLS|KAISI|RELIFE|PLAT\s+CETAKAN|BOARD\s+LCD\s+JC|MICROSCOPE|BLOWER|POWER\s+SUPPLY|TWEEZERS?|THERMAL\s+PASTE|STORAGE\s+BOX|SOLDER(?:ING)?|SUNSHINE\s+SL|FLUX\b|MULTITESTER|DINAMO\s+PENGGERAK)\b/.test(
      u
    )
  ) {
    return "tool";
  }

  // Antenna (KABEL ANTENA)
  if (j === "ANTENNA" || /\bKABEL\s+ANTENA?\b/.test(u)) {
    return "antenna";
  }

  // Connector (CON T/C, CON PCB, CON BATT, CON SIM)
  if (j === "CONNECTOR" || /^\s*CON\s+(T\/C|PCB|BATT|SIM|LCD|FPC)\b/.test(u)) {
    return "connector";
  }

  // LCD + Frame
  if (
    /\bLCD\b/.test(u) &&
    (/\+FRAME\b/.test(u) || /\+\s*FRAME\b/.test(u) || /\bFULLSET\s+FRAME\b/.test(u))
  ) {
    return "lcd_frame";
  }

  // LCD regular (exclude frame/bezzel lcd & lem lcd)
  if (
    (j === "LCD TOUCHSCREEN" || /\bLCD\s*\+?\s*TS\b/.test(u) || /\bLCD\s+TAB\b/.test(u)) &&
    !/\b(BEZZEL|BEZEL|DUDUKAN\s+LCD|FRAME\s+LCD)\b/.test(u)
  ) {
    return "lcd";
  }

  // Battery
  if (
    j === "BATTERY" ||
    j === "BATT FAST MOVING" ||
    /^\s*(BATT|BATERAI|BATRAI)\b/.test(u)
  ) {
    return "batt";
  }

  // Camera lens / kaca kamera
  if (
    j === "KACA KAMERA" ||
    /\b(CAMERA\s+LENS|KACA\s+KAMERA|LENSA\s+KAMERA)\b/.test(u)
  ) {
    return "camera_lens";
  }

  // Camera module
  if (
    j.startsWith("KAMERA") ||
    /^\s*(CAMERA|KAMERA|CAM)\b/.test(u)
  ) {
    return "camera";
  }

  // Simtray
  if (j === "SIMTRAY" || /\bSIMTRAY\b/.test(u) || /\bSIM\s+TRAY\b/.test(u)) {
    return "simtray";
  }

  // Keypad / Tombol luar
  if (
    j === "TOMBOL LUAR" ||
    /\b(KEYPAD|TOMBOL\s+LUAR)\b/.test(u)
  ) {
    return "keypad";
  }

  // Back cover / backdoor
  if (
    j === "BACKDOOR" ||
    /\b(B\s*COVER|BACK\s*COVER|BACKDOOR)\b/.test(u)
  ) {
    return "back_cover";
  }

  // Casing / housing
  if (
    j === "HOUSING" ||
    /\b(CASING|HOUSING)\b/.test(u)
  ) {
    return "casing";
  }

  // Middle / Bezzel / Frame LCD
  if (
    j === "FRAME & BEZZEL" ||
    /\b(MIDDLE|BEZZEL|BEZEL|DUDUKAN\s+LCD|TULANG\s+TENGAH)\b/.test(u) ||
    /^\s*FRAME\b/.test(u)
  ) {
    return "middle_frame";
  }

  // UI Board / PCB Charger
  if (
    /^\s*UI\s+/.test(u) ||
    /\b(PCB\s+CHG|PAPAN\s+CHARGER|BOARD\s+CHARGER|UI\s+BOARD|UI\s+C\/C)\b/.test(u) ||
    /\bCON\s+T\/C\b/.test(u)
  ) {
    return "ui_board";
  }

  // Flex Fingerprint / Home
  if (
    /\b(FINGER|FINGERPRINT|FLX\s+FP|FLEX\s+FP|HOME\s+FINGER)\b/.test(u)
  ) {
    return "flex_finger";
  }

  // Flex Charger (C/C)
  if (
    /\b(FLEX\s+C\/C|FLX\s+CHG|FLEX\s+CHG|FLX\s+C\/C)\b/.test(u)
  ) {
    return "flex_cc";
  }

  // Flex On/Off & Volume
  if (
    /\b(FLEX|FLX)\b/.test(u) &&
    /\b(ON\/OFF|ON\s+OFF|VOL|VOLUME|POWER)\b/.test(u)
  ) {
    return "flex_onoff";
  }

  // Flex other (vibra, nfc, board/connect, antenna, speaker)
  if (j === "FLEXIBLE" || /\b(FLEX|FLX)\b/.test(u)) {
    return "flex_other";
  }

  // Buzzer / Speaker
  if (j === "BUZZER" || /\b(BUZZER|BUZZ\s+SET|SPEAKER\s+MESH|JARING\s+PENUTUP)\b/.test(u) || /^\s*SPEAKER\b/.test(u)) {
    return "buzzer";
  }

  // Fallback for DB items with BOARD & FLX CHARGER
  if (j === "BOARD & FLX CHARGER") {
    return /\bFLX\b|\bFLEX\b/.test(u) ? "flex_cc" : "ui_board";
  }

  return "other";
}

function detectBrands(text) {
  const u = ` ${text.toUpperCase()} `;
  const brands = new Set();

  if (/\b(IPH|IP|IPHONE|IPAD|APPLE)\b/.test(u)) brands.add("iphone");
  if (/\b(SAM|SMS|SM|SAMSUNG)\b/.test(u)) brands.add("samsung");
  if (/\b(OPP|OPPO|REALME|RL|NARZO|RENO)\b/.test(u)) brands.add("oppo");
  if (/\b(INF|INFINIX)\b/.test(u)) brands.add("infinix");
  if (/\b(XMI|XM|XIAOMI|REDMI|RDM|POCO|POCOPHONE|MI\d+|MIA\d+|MI\s+\d+)\b/.test(u))
    brands.add("xiaomi");
  if (/\b(VIVO|VIV|IQOO)\b/.test(u)) brands.add("vivo");
  if (/\b(HUAWEI|HONOR)\b/.test(u)) brands.add("huawei");
  if (/\b(NOK|NOKIA)\b/.test(u)) brands.add("nokia");
  if (/\b(AZUS|ASUS|ZFN|ZF|ZENFONE)\b/.test(u)) brands.add("asus");
  if (/\b(SNY|SONY|XPERIA)\b/.test(u)) brands.add("sony");
  if (/\b(ITEL)\b/.test(u)) brands.add("itel");
  if (/\b(TECNO|TEC)\b/.test(u)) brands.add("tecno");
  if (/\b(ZTE|NUBIA)\b/.test(u)) brands.add("zte");

  return brands;
}

function detectQuality(text, partType) {
  const u = ` ${text.toUpperCase()} `;

  if (partType === "lcd" || partType === "lcd_frame") {
    if (/\bMEETOO\b/.test(u)) return "meetoo";
    if (/\bMOSHI\b/.test(u)) return "moshi";
    if (/\bNEW\s+SUNSHINE\b/.test(u)) return "new_sunshine";
    if (/\bAAX\b/.test(u)) return "aax";
    if (/\bJH\b/.test(u)) return "jh";
    if (/\bJK\b/.test(u)) {
      if (/\bOLED\b/.test(u)) return "jk_oled";
      if (/\b(INC|INCELL|FHD)\b/.test(u)) return "jk_inc";
      return "jk";
    }
    if (/\b(SHINESTAR|S\.STAR|SSTAR)\b/.test(u)) return "shinestar";
    if (/\bTICTOC\b/.test(u)) return "tictoc";
    if (/\b(OG\s*SUPER|OGS)\b/.test(u)) return "og_super";
    if (/\b(OG\s*PLUS|OGP|OG\+)\b/.test(u)) return "og_plus";
    if (/\b(OG\s*OLED|OLED\s*OG)\b/.test(u)) return "og_oled";
    if (/\bGX\b/.test(u)) return "gx";
    if (/\b(INCELL|INC)\b/.test(u)) return "incell";
    if (/\bOLED\b/.test(u)) return "oled";
    if (/\b(ORG|ORI|ORIGINAL)\b/.test(u)) return "org";
    return null;
  }

  if (partType === "batt") {
    if (/\b100A\b/.test(u)) return "ori_100a";
    if (/\b(MAC\+|ORI\s*MAC|MACPLUS)\b/.test(u)) return "mac";
    if (/\bBT-?ACC\b/.test(u)) return "bt_acc";
    if (/\b(ORG|ORI|ORIGINAL)\b/.test(u)) return "org";
    return null;
  }

  if (partType === "ui_board") {
    if (/\b(OG\s*SUPER|OGS)\b/.test(u)) return "og_super";
    if (/\b(MAC\+|ORI\s*MAC|MACPLUS)\b/.test(u)) return "mac";
    if (/\b(ORG|ORI|ORIGINAL)\b/.test(u)) return "org";
    return null;
  }

  return null;
}

const COLOR_MAP = [
  ["rosegold", /\b(ROSE\s*GOLD|ROSEGOLD)\b/],
  ["burgundy", /\bBURGUNDY\b/],
  ["black", /\b(BLACK|BL|HITAM|MIDNIGHT\s+BL|MIDNIGHT\s+BLACK)\b/],
  ["white", /\b(WHITE|PUTIH|STARLIGHT)\b/],
  ["gold", /\b(GOLD|GOLDEN|SANDY\s+GOLD)\b/],
  ["silver", /\bSILVER\b/],
  ["blue", /\b(BLUE|BIRU)\b/],
  ["green", /\b(GREEN|HIJAU|MINT)\b/],
  ["purple", /\b(PURPLE|UNGU)\b/],
  ["red", /\b(RED|MERAH)\b/],
  ["grey", /\b(GREY|GRAY|ABU|GRAPHITE|COSMIC\s+GREY)\b/],
  ["pink", /\bPINK\b/],
  ["orange", /\bORANGE\b/],
  ["yellow", /\bYELLOW\b/],
  ["clear", /\b(CLEAR|BENING)\b/],
];

function detectColors(text) {
  const u = ` ${text.toUpperCase()} `;
  // Remove battery codes like BL-58BX, BLP-875 so "BL" isn't confused with black
  const cleaned = u
    .replace(/\bBL[A-Z]?-?\d+[A-Z0-9]*\b/g, " ")
    .replace(/\bB-[A-Z0-9]+\b/g, " ");
  const colors = new Set();
  for (const [name, re] of COLOR_MAP) {
    if (re.test(cleaned)) colors.add(name);
  }
  return colors;
}

function extractBatteryCodes(text) {
  const u = text.toUpperCase();
  const codes = new Set();
  const patterns = [
    /\b(BLP-?[A-Z0-9]{3,5})\b/g,
    /\b(BL-?[0-9A-Z]{3,6})\b/g,
    /\b(BN-?[0-9A-Z]{2,4})\b/g,
    /\b(BM-?[0-9A-Z]{2,4})\b/g,
    /\b(EB-?[A-Z0-9]{6,10})\b/g,
    /\b(AB\d{6}[A-Z]{2})\b/g,
    /\b(C11P\d{4})\b/g,
    /\b(LIS\d{4}[A-Z]{4})\b/g,
    /\b(B-[A-Z0-9]{2,3})\b/g,
  ];
  for (const re of patterns) {
    let m;
    while ((m = re.exec(u)) !== null) {
      codes.add(m[1].replace(/-/g, ""));
    }
  }
  return codes;
}

const STOP_WORDS = new Set([
  "LCD",
  "TS",
  "FRAME",
  "FULLSET",
  "FLEX",
  "FLX",
  "FLEXI",
  "FLEXIBLE",
  "HOME",
  "FINGER",
  "FINGERPRINT",
  "FP",
  "ON",
  "OFF",
  "VOL",
  "VOLUME",
  "KEYPAD",
  "TOMBOL",
  "LUAR",
  "MIDDLE",
  "BEZZEL",
  "BEZEL",
  "DUDUKAN",
  "TULANG",
  "TENGAH",
  "SIMTRAY",
  "UI",
  "BOARD",
  "PCB",
  "CHG",
  "CHARGER",
  "C",
  "CON",
  "T",
  "HF",
  "H",
  "F",
  "MIC",
  "SIM",
  "IC",
  "VIBRA",
  "NFC",
  "ANT",
  "ANTENNA",
  "WIFI",
  "SPEAKER",
  "SENSOR",
  "BUZZER",
  "SET",
  "B",
  "COVER",
  "BACK",
  "BACKDOOR",
  "CASING",
  "HOUSING",
  "BATT",
  "BATERAI",
  "BATRAI",
  "CAMERA",
  "KAMERA",
  "CAM",
  "LENS",
  "KACA",
  "ONLY",
  // Brands
  "IPH",
  "IPHONE",
  "SAM",
  "SMS",
  "SAMSUNG",
  "OPP",
  "OPPO",
  "INF",
  "INFINIX",
  "XMI",
  "XIAOMI",
  "REDMI",
  "POCO",
  "POCOPHONE",
  "VIVO",
  "VIV",
  "HUAWEI",
  "HONOR",
  "NOK",
  "NOKIA",
  "AZUS",
  "ASUS",
  "SNY",
  "SONY",
  "ITEL",
  "TECNO",
  "ZTE",
  "NUBIA",
  "REALME",
  // Qualities & misc
  "OG",
  "OGS",
  "OGP",
  "SUPER",
  "PLUS",
  "OLED",
  "SOFT",
  "TICTOC",
  "SHINESTAR",
  "SSTAR",
  "STAR",
  "JK",
  "AAX",
  "JH",
  "GX",
  "INC",
  "INCELL",
  "FHD",
  "MOVE",
  "ORI",
  "ORG",
  "ORIGINAL",
  "SIZE",
  "NEW",
  "MAC",
  "MACPLUS",
  "100A",
  "100",
  "UNIV",
  "UNIVERSAL",
  "NO",
  "NON",
  "BIG",
  "SMALL",
  "GLASS",
  "INNER",
  "IND",
  "INDONESIA",
  "INDONESIAN",
  "VERSION",
  "VERSI",
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "0",
  "COPY",
  "OC",
  "GC",
  "ZS",
  "LF",
  "AA",
  "BT",
  "ACC",
  // Colors
  "BL",
  "BLACK",
  "WHITE",
  "GOLD",
  "GOLDEN",
  "SILVER",
  "BLUE",
  "DARK",
  "LIGHT",
  "GREEN",
  "MINT",
  "PURPLE",
  "RED",
  "GRAY",
  "GREY",
  "GRAPHITE",
  "PINK",
  "ROSE",
  "ROSEGOLD",
  "BURGUNDY",
  "ORANGE",
  "YELLOW",
  "CLEAR",
  "MIDNIGHT",
  "SANDY",
  "COSMIC",
  "SPACE",
  "GEM",
  "GLITTER",
  "STARRY",
  "STARLIGHT",
  "NITRO",
  "SUNSHOWER",
  "LAKE",
]);

function extractModelTokens(text) {
  let u = text.toUpperCase();
  // Normalize common multi-word model names into compound tokens BEFORE splitting
  const compounds = [
    [/\b(\d{1,2})\s+PRO\s+MAX\b/g, "$1PROMAX"],
    [/\b(\d{1,2})\s+PRO\b/g, "$1PRO"],
    [/\b(\d{1,2})\s+PLUS\b/g, "$1PLUS"],
    [/\b(\d{1,2})\s+MINI\b/g, "$1MINI"],
    [/\b([A-Z]\d{1,3}[A-Z]?)\s+PRO\s+MAX\b/g, "$1PROMAX"],
    [/\b([A-Z]\d{1,3}[A-Z]?)\s+PRO\s+PLUS\b/g, "$1PROPLUS"],
    [/\b([A-Z]\d{1,3}[A-Z]?)\s+PRO\b/g, "$1PRO"],
    [/\b([A-Z]\d{1,3}[A-Z]?)\s+PLUS\b/g, "$1PLUS"],
    [/\b([A-Z]\d{1,3}[A-Z]?)\s+ULTRA\b/g, "$1ULTRA"],
    [/\b([A-Z]\d{1,3}[A-Z]?)\s+LITE\b/g, "$1LITE"],
    [/\b([A-Z]\d{1,3}[A-Z]?)\s+PRIME\b/g, "$1PRIME"],
    [/\b([A-Z]\d{1,3}[A-Z]?)\s+NEO\b/g, "$1NEO"],
    [/\b([A-Z]\d{1,3}[A-Z]?)\s+FE\b/g, "$1FE"],
    [/\b([A-Z]\d{1,3}[A-Z]?)\s+SE\b/g, "$1SE"],
    [/\b([A-Z]\d{1,3}[A-Z]?)\s+PLAY\b/g, "$1PLAY"],
    [/\bNOTE\s+(\d{1,2}[A-Z]?)\s+PRO\s+PLUS\b/g, "NOTE$1PROPLUS"],
    [/\bNOTE\s+(\d{1,2}[A-Z]?)\s+PRO\b/g, "NOTE$1PRO"],
    [/\bNOTE\s+(\d{1,2}[A-Z]?)\s+LITE\b/g, "NOTE$1LITE"],
    [/\bNOTE\s+(\d{1,2}[A-Z]?)\b/g, "NOTE$1"],
    [/\bRENO\s+(\d{1,2}[A-Z]?)\s+PRO\b/g, "RENO$1PRO"],
    [/\bRENO\s+(\d{1,2}[A-Z]?)\b/g, "RENO$1"],
    [/\bHOT\s+(\d{1,2}[A-Z]?)\s+PLAY\b/g, "HOT$1PLAY"],
    [/\bHOT\s+(\d{1,2}[A-Z]?)\b/g, "HOT$1"],
    [/\bSMART\s+(\d{1,2}[A-Z]?)\s+PLUS\b/g, "SMART$1PLUS"],
    [/\bSMART\s+(\d{1,2}[A-Z]?)\s+HD\b/g, "SMART$1HD"],
    [/\bSMART\s+(\d{1,2}[A-Z]?)\s+PRO\b/g, "SMART$1PRO"],
    [/\bSMART\s+(\d{1,2}[A-Z]?)\b/g, "SMART$1"],
    [/\bZERO\s+(\d{1,2}[A-Z]?)\b/g, "ZERO$1"],
    [/\bZERO\s+ULTRA\b/g, "ZEROULTRA"],
    [/\bSPARK\s+(\d{1,2}[A-Z]?)\b/g, "SPARK$1"],
    [/\bSPARK\s+GO\s*(\d{1,4})?\b/g, "SPARKGO$1"],
    [/\bPOVA\s+(\d{1,2}[A-Z]?)\s+PRO\b/g, "POVA$1PRO"],
    [/\bPOVA\s+(\d{1,2}[A-Z]?)\b/g, "POVA$1"],
    [/\bNARZO\s+(\d{1,2}[A-Z]?)\b/g, "NARZO$1"],
    [/\bFIND\s+N(\d+)\s+FLIP\b/g, "FINDN$1FLIP"],
    [/\bZ\s+FOLD\s*(\d+)\b/g, "ZFOLD$1"],
    [/\bPAD\s+SE\b/g, "PADSE"],
    [/\bPAD\s+(\d+)\b/g, "PAD$1"],
    [/\bTAB\s+([A-Z]?\d+[A-Z]?)\s+PLUS\b/g, "TAB$1PLUS"],
    [/\bTAB\s+([A-Z]?\d+[A-Z]?)\s+LITE\b/g, "TAB$1LITE"],
    [/\bTAB\s+([A-Z]?\d+[A-Z]?)\b/g, "TAB$1"],
    [/\bIPAD\s+PRO\s+([\d.]+)\b/g, "IPADPRO$1"],
    [/\bXS\s+MAX\b/g, "XSMAX"],
    [/\bMI\s+(\d{1,2}[A-Z]?)\s+PRO\b/g, "MI$1PRO"],
    [/\bMI\s+(\d{1,2}[A-Z]?)\b/g, "MI$1"],
    [/\bMAX\s+PRO\s+M(\d+)\b/g, "MAXPROM$1"],
    [/\bMAX\s+M(\d+)\b/g, "MAXM$1"],
    [/\bS7\s+EDGE\b/g, "S7EDGE"],
    [/\bNOVA\s+(\d+[A-Z]?)\b/g, "NOVA$1"],
    [/\bHONOR\s+(\d+[A-Z]?)\s+PRO\b/g, "HONOR$1PRO"],
    [/\bHONOR\s+(\d+[A-Z]?)\s+LITE\b/g, "HONOR$1LITE"],
    [/\bHONOR\s+(\d+[A-Z]?)\b/g, "HONOR$1"],
    [/\bVISION\s+(\d+)\b/g, "VISION$1"],
    [/\bBLADE\s+([A-Z]\d+)\b/g, "BLADE$1"],
    [/\bGT\s+NEO\s+(\d+)\b/g, "GTNEO$1"],
    [/\bGT\s+(\d+)\s+PRO\b/g, "GT$1PRO"],
    [/\bRL-?(\d+)\b/g, "RL$1"],
    [/\bK-?(\d{3,4})\b/g, "K$1"],
    [/\b(B7000|T7000|E8000)\b/g, "$1"],
    [/\b(\d+ML)\b/g, "$1"],
  ];

  for (const [re, rep] of compounds) {
    u = u.replace(re, rep);
  }

  // Replace separators with spaces
  u = u.replace(/[()[\]\/+,.:`"'!?]/g, " ");
  const rawTokens = u.split(/\s+/).filter(Boolean);

  const tokens = new Set();
  for (let t of rawTokens) {
    // Normalize hyphenated model codes like TA-1546 -> TA1546, YAL-L21 -> YALL21
    if (/^[A-Z]{1,4}-\d/.test(t) || /^[A-Z]+-[A-Z]\d/.test(t)) {
      t = t.replace(/-/g, "");
    }
    if (STOP_WORDS.has(t)) continue;
    if (t.length < 2) continue;
    // Skip pure years like 2017..2025 as primary model tokens
    if (/^20(1\d|2\d)$/.test(t)) continue;
    // Skip 4G / 5G standalone (handled separately)
    if (t === "4G" || t === "5G") continue;
    tokens.add(t);
  }

  // Keep standalone iPhone single/double digit models ONLY when not followed by PRO/PLUS/MINI
  if (/\b(IPH|IPHONE)\b/.test(text.toUpperCase())) {
    const iphClean = text
      .toUpperCase()
      .replace(/\b(\d{1,2})\s+(PRO\s+MAX|PRO|PLUS|MINI)\b/g, " ")
      .replace(/\bXS\s+MAX\b/g, " ");
    const iphNums = iphClean.match(/\b(6G|7G|8G|1[1-7]E?|X|XR|XS|6|7|8)\b/g);
    if (iphNums) {
      for (const n of iphNums) {
        tokens.add(`IPH${n.replace(/G$/, "")}`);
      }
    }
  }

  // Keep standalone Redmi/Realme single/double digits like "REDMI 8", "REDMI 9", "REDMI 7"
  const redmiNum = text.toUpperCase().match(/\bREDMI\s+(\d{1,2}[A-Z]?)\b/);
  if (redmiNum) tokens.add(`REDMI${redmiNum[1]}`);

  return tokens;
}

function detectNetworkGen(text) {
  const u = text.toUpperCase();
  const has4g = /\b4G\b/.test(u);
  const has5g = /\b5G\b/.test(u);
  if (has4g && has5g) return "both";
  if (has5g) return "5g";
  if (has4g) return "4g";
  return null;
}

function buildFeatureRecord(name, dbJenis = "") {
  const partType = detectPartType(name, dbJenis);
  return {
    name,
    dbJenis,
    isStopOrder: dbJenis.toUpperCase() === "STOP ORDER",
    partType,
    brands: detectBrands(name),
    quality: detectQuality(name, partType),
    colors: detectColors(name),
    battCodes: partType === "batt" ? extractBatteryCodes(name) : new Set(),
    models: extractModelTokens(name),
    netGen: detectNetworkGen(name),
  };
}

// ---------------------------------------------------------------------------
// 4. Matching Engine (3 Kondisi: Nama DB / Perlu Cek / Baru)
// ---------------------------------------------------------------------------
function arePartTypesCompatible(supType, dbType) {
  if (supType === dbType) return true;
  // Supplier "flex c/c" sometimes stored under ui_board or vice versa
  if (
    (supType === "flex_cc" && dbType === "ui_board") ||
    (supType === "ui_board" && dbType === "flex_cc")
  ) {
    return true;
  }
  // Supplier "middle_frame" vs "casing"
  if (supType === "middle_frame" && dbType === "casing") return true;
  return false;
}

function hasBrandOverlap(a, b) {
  if (a.size === 0 || b.size === 0) return true;
  for (const x of a) {
    if (b.has(x)) return true;
  }
  return false;
}

function setIntersection(a, b) {
  const out = [];
  for (const x of a) {
    if (b.has(x)) out.push(x);
  }
  return out;
}

function isColorSensitive(partType) {
  return (
    partType === "simtray" ||
    partType === "back_cover" ||
    partType === "casing" ||
    partType === "keypad" ||
    partType === "middle_frame" ||
    partType === "flex_finger"
  );
}

function scoreMatch(sup, db) {
  if (!arePartTypesCompatible(sup.partType, db.partType)) return null;
  if (!hasBrandOverlap(sup.brands, db.brands)) return null;

  // Special exact check for Tools (Zhanlida B7000 15ml, Kaisi 5222, Relife RL-730)
  if (sup.partType === "tool") {
    const overlap = setIntersection(sup.models, db.models);
    if (overlap.length === 0) return null;
    // Require strong token overlap for tools
    const ratio = overlap.length / Math.max(1, sup.models.size);
    if (overlap.length >= 2 || ratio >= 0.6) {
      const colorOk =
        sup.colors.size === 0 ||
        db.colors.size === 0 ||
        setIntersection(sup.colors, db.colors).length > 0;
      return {
        score: 80 + overlap.length * 10 + (colorOk ? 10 : -15),
        exactQuality: true,
        exactColor: colorOk,
        overlapCount: overlap.length,
        strongModelMatch: overlap.length >= 2 || ratio >= 0.75,
        exactPartType: sup.partType === db.partType,
      };
    }
    return null;
  }

  // Battery code match is super strong
  let battCodeMatch = false;
  if (sup.partType === "batt" && sup.battCodes.size > 0 && db.battCodes.size > 0) {
    const codeOverlap = setIntersection(sup.battCodes, db.battCodes);
    if (codeOverlap.length > 0) {
      battCodeMatch = true;
    }
  }

  const modelOverlap = setIntersection(sup.models, db.models);
  if (!battCodeMatch && modelOverlap.length === 0) return null;

  // Check if overlap only consists of overly generic tokens (like "PAD", "TAB", "MINI", "PRO")
  const meaningfulOverlap = modelOverlap.filter(
    (t) => !/^(PRO|PLUS|MAX|MINI|LITE|ULTRA|NEO|PLAY|PRIME|SE|FE|PAD|TAB|CORE|EDGE|GO|POWER|NOTE|SMART|HOT|SPARK|ZERO|RENO|FIND)$/.test(t)
  );
  if (!battCodeMatch && meaningfulOverlap.length === 0) return null;

  // Compute model similarity score
  const supCoverage = meaningfulOverlap.length / Math.max(1, sup.models.size);
  const dbCoverage = meaningfulOverlap.length / Math.max(1, db.models.size);
  let score = 0;

  if (battCodeMatch) {
    score += 75;
  }
  score += Math.min(60, meaningfulOverlap.length * 22);
  score += Math.round(supCoverage * 25 + dbCoverage * 20);

  // Exact partType bonus
  const exactPartType = sup.partType === db.partType;
  if (!exactPartType) score -= 25;

  // Quality comparison
  let exactQuality = true;
  if (sup.partType === "lcd" || sup.partType === "lcd_frame") {
    if (sup.quality && db.quality) {
      if (sup.quality === db.quality) {
        score += 30;
      } else {
        exactQuality = false;
        score -= 20;
      }
    } else if (sup.quality && !db.quality) {
      exactQuality = false;
      score -= 10;
    }
  } else if (sup.partType === "batt") {
    if (sup.quality && db.quality) {
      if (sup.quality === db.quality) {
        score += 20;
      } else {
        exactQuality = false;
        score -= 10;
      }
    }
  }

  // Color comparison
  let exactColor = true;
  if (isColorSensitive(sup.partType) || sup.partType === "lcd" || sup.partType === "lcd_frame") {
    if (sup.colors.size > 0 && db.colors.size > 0) {
      const colorOverlap = setIntersection(sup.colors, db.colors);
      if (colorOverlap.length > 0) {
        score += 15;
      } else {
        exactColor = false;
        score -= isColorSensitive(sup.partType) ? 20 : 12;
      }
    } else if (isColorSensitive(sup.partType) && sup.colors.size > 0 && db.colors.size === 0) {
      exactColor = false;
      score -= 10;
    }
  }

  // 4G vs 5G conflict penalty
  let netConflict = false;
  if (
    sup.netGen &&
    db.netGen &&
    sup.netGen !== "both" &&
    db.netGen !== "both" &&
    sup.netGen !== db.netGen
  ) {
    netConflict = true;
    score -= 20;
  }

  // Stop order penalty (prefer active items over stop order)
  if (db.isStopOrder) {
    score -= 15;
  }

  const strongModelMatch =
    battCodeMatch ||
    meaningfulOverlap.length >= 2 ||
    (meaningfulOverlap.length === 1 && (supCoverage >= 0.5 || dbCoverage >= 0.5));

  return {
    score,
    exactQuality,
    exactColor,
    netConflict,
    overlapCount: meaningfulOverlap.length,
    strongModelMatch,
    exactPartType,
    battCodeMatch,
  };
}

function findBestMatch(supRec, dbIndexByPart) {
  const candidates = [];
  for (const [dbPart, list] of dbIndexByPart.entries()) {
    if (!arePartTypesCompatible(supRec.partType, dbPart)) continue;
    for (const dbRec of list) {
      const res = scoreMatch(supRec, dbRec);
      if (res && res.score >= 35) {
        candidates.push({ dbRec, ...res });
      }
    }
  }

  if (candidates.length === 0) {
    return { status: "BARU", display: "Baru", matchedDb: null };
  }

  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0];

  // Decide: COCOK vs PERLU CEK vs BARU
  const isConfident =
    best.strongModelMatch &&
    best.exactPartType &&
    best.exactQuality &&
    best.exactColor &&
    !best.netConflict &&
    !best.dbRec.isStopOrder &&
    best.score >= 70;

  if (isConfident) {
    return {
      status: "ADA",
      display: best.dbRec.name,
      matchedDb: best.dbRec,
      score: best.score,
    };
  }

  // If model matches strongly (or battery code matches), flag as Perlu Cek
  if (best.strongModelMatch && best.score >= 45) {
    const suffix = best.dbRec.isStopOrder ? " [STOP ORDER]" : "";
    let reason = "lainnya";
    if (best.dbRec.isStopOrder) reason = "stopOrder";
    else if (!best.exactQuality) reason = "bedaKualitas";
    else if (!best.exactColor) reason = "bedaWarna";
    return {
      status: "PERLU_CEK",
      display: `Perlu Cek: ${best.dbRec.name}${suffix}`,
      matchedDb: best.dbRec,
      score: best.score,
      reason,
    };
  }

  return { status: "BARU", display: "Baru", matchedDb: null };
}

// ---------------------------------------------------------------------------
// 5. Saran Nama Database (mengikuti konvensi Datasheet_Master.xlsx)
// ---------------------------------------------------------------------------
function suggestDatabaseName(rawItem, partType) {
  let s = rawItem.toUpperCase().trim();

  // Normalize part prefixes to Datasheet_Master.xlsx conventions
  s = s
    .replace(/^LCD\+TS\+FRAME\b/, "LCD TS + FRAME")
    .replace(/^LCD\+TS\b/, "LCD TS")
    .replace(/^KEYPAD\s+ON\/OFF\+VOL\b/, "TOMBOL LUAR ON/OFF + VOLUME")
    .replace(/^KEYPAD\s+VOL\b/, "TOMBOL LUAR VOLUME")
    .replace(/^UI\s+BOARD\+C\/C\+MIC\+HF\b/, "PCB CHG + MIC + HF")
    .replace(/^UI\s+BOARD\+MIC\+HF\b/, "PCB CHG + MIC + HF")
    .replace(/^UI\s+C\/C\+CON\s+SIM\b/, "PCB CHG + CON SIM")
    .replace(/^UI\s+C\/C\b/, "PCB CHG")
    .replace(/^FLEX\s+C\/C\b/, "FLX CHG")
    .replace(/^FLEX\s+HOME\s+FINGERPRINT\+ON\/OFF\b/, "FLX ON/OFF + HOME FINGERPRINT")
    .replace(/^FLEX\s+HOME\s+FINGER\s*\+ON\/OFF\b/, "FLX ON/OFF + HOME FINGERPRINT")
    .replace(/^FLEX\s+HOME\s+FINGER\b/, "FLX FINGERPRINT")
    .replace(/^FLEX\s+ON\/OFF\+VOL\b/, "FLX ON/OFF + VOLUME")
    .replace(/^FLEX\s+ON\/OFF\b/, "FLX ON/OFF")
    .replace(/^FLEX\s+VOL\b/, "FLX VOLUME")
    .replace(/^FLEX\s+BOARD\/CONNECT\b/, "FLX BOARD")
    .replace(/^FLEX\s+ANT\s+WIFI\b/, "FLX ANTENNA WIFI")
    .replace(/^FLEX\s+VIBRA\b/, "FLX VIBRA")
    .replace(/^FLEX\+NFC\b/, "FLX NFC")
    .replace(/^FLEX\+SPEAKER\+SENSOR\b/, "FLX SPEAKER + SENSOR")
    .replace(/^B\s+COVER\b/, "BACK COVER")
    .replace(/^CASING\/HOUSING\b/, "CASING FULLSET HOUSING")
    .replace(/^BEZZEL\/FRAME\s+LCD\/DUDUKAN\s+LCD\b/, "FRAME LCD / BEZZEL")
    .replace(/^MIDDLE\s+FRAME\/TULANG\s+TENGAH\b/, "FRAME / MIDDLE")
    .replace(/^MIDDLE\b/, "FRAME / MIDDLE")
    .replace(/^CAMERA\s+LENS\b/, "KACA KAMERA")
    .replace(/^CAMERA\b/, "CAM")
    .replace(/^LEM\s+TOUCH\b/, "LEM LCD");

  // Brand standardization
  s = s
    .replace(/\b(IPH|IP)\b/g, "IPHONE")
    .replace(/\b(SMS|SM)\b/g, "SAM")
    .replace(/\bOPP\b/g, "OPPO")
    .replace(/\bVIV\b/g, "VIVO")
    .replace(/\bRL\b/g, "REALME")
    .replace(/\bTEC\b/g, "TECNO")
    .replace(/\bAZUS\b/g, "ASUS")
    .replace(/\bSNY\b/g, "SONY")
    .replace(/\bNOK\b/g, "NOKIA")
    .replace(/\bXM\s+RDM\b/g, "XMI REDMI")
    .replace(/(?<!XMI\s)\bRDM\b/g, "XMI REDMI")
    .replace(/(?<!XMI\s)\bREDMI\b/g, "XMI REDMI")
    .replace(/(?<!XMI\s)\bPOCOPHONE\b/g, "XMI POCO")
    .replace(/(?<!XMI\s)\bPOCO\b/g, "XMI POCO");

  // Color & quality standardization
  s = s
    .replace(/\bBL\b(?!-|\d)/g, "BLACK")
    .replace(/\bB\b(?=\s+(?:MEETOO|MOSHI|NEW\s+SUNSHINE|OGS|OG\s+SUPER|TICTOC|SHINESTAR|OLED|$))/g, "BLACK")
    .replace(/\bS\.STAR\b/g, "SHINESTAR")
    .replace(/\bOG\s+SUPER\b/g, "OGS")
    .replace(/\bORI\s+SIZE\s+OG\s+OLED\b/g, "OLED OG")
    .replace(/\bINCELL\b/g, "INC")
    .replace(/``/g, '"')
    .replace(/\s+/g, " ")
    .trim();

  // Remove redundant parenthetical prefix when already repeated right after, keep readable
  return s;
}

function suggestKetokoJenis(partType, rawItem) {
  const u = rawItem.toUpperCase();
  switch (partType) {
    case "lcd":
    case "lcd_frame":
      return "LCD TOUCHSCREEN";
    case "batt":
      return "BATTERY";
    case "ui_board":
    case "flex_cc":
      return "BOARD & FLX CHARGER";
    case "flex_finger":
    case "flex_onoff":
    case "flex_other":
      return "FLEXIBLE";
    case "simtray":
      return "SIMTRAY";
    case "back_cover":
      return "BACKDOOR";
    case "keypad":
      return "TOMBOL LUAR";
    case "middle_frame":
      return "FRAME & BEZZEL";
    case "casing":
      return "HOUSING";
    case "camera_lens":
      return "KACA KAMERA";
    case "camera":
      return /\bSMALL\b/.test(u) ? "KAMERA DEPAN (SMALL)" : "KAMERA BELAKANG (BIG)";
    case "buzzer":
      return "BUZZER";
    case "antenna":
      return "ANTENNA";
    case "connector":
      return "CONNECTOR";
    case "tool":
      return "TOOL";
    default:
      return "SPAREPART";
  }
}

function brandSetToKetokoMerek(brands) {
  const map = {
    samsung: "SAMSUNG",
    oppo: "OPPO",
    vivo: "VIVO",
    xiaomi: "XIAOMI",
    iphone: "APPLE",
    infinix: "INFINIX",
    tecno: "TECNO",
    itel: "ITEL",
    huawei: "HUAWEI",
    nokia: "NOKIA",
    asus: "ASUS",
    sony: "SONY",
    zte: "ZTE",
  };
  for (const b of brands) {
    if (map[b]) return map[b];
  }
  return "";
}

function suggestKetokoMerek(supRec, rawItem) {
  const u = rawItem.toUpperCase();
  if (supRec.partType === "lcd" || supRec.partType === "lcd_frame") {
    const qMap = {
      meetoo: "MEETOO",
      moshi: "MOSHI",
      new_sunshine: "NEW SUNSHINE",
      aax: "AAX",
      jh: "JH",
      jk_oled: "JK",
      jk_inc: "JK",
      jk: "JK",
      shinestar: "SHINESTAR",
      tictoc: "TICTOC",
      og_super: "OGS",
      og_plus: "OG PLUS",
      og_oled: "OG OLED",
      gx: "GX",
      oled: "OLED",
    };
    if (supRec.quality && qMap[supRec.quality]) return qMap[supRec.quality];
    return brandSetToKetokoMerek(supRec.brands);
  }
  if (supRec.partType === "batt") {
    if (supRec.quality === "ori_100a") return "ORI 100A";
    if (supRec.quality === "mac") return "MAC+";
    if (supRec.quality === "bt_acc") return "BT-ACC";
    return brandSetToKetokoMerek(supRec.brands);
  }
  if (supRec.partType === "tool") {
    if (/\bZHANLIDA\b/.test(u)) return "ZHANLIDA";
    if (/\bKAISI\b/.test(u)) return "KAISI";
    if (/\bRELIFE\b/.test(u)) return "RELIFE";
    return "";
  }
  return brandSetToKetokoMerek(supRec.brands);
}

function suggestKetokoGrupRak(suggestedName, supRec) {
  let r = suggestedName.toUpperCase().trim();

  if (supRec.partType === "lcd" || supRec.partType === "lcd_frame") {
    // Pisahkan tier harga: OLED / SOFT OLED / ORG tetap di Rak;
    // merek tier standar (OGS, TICTOC, SHINESTAR, AAX, JH, JK INC, OG PLUS, FHD, INC) dilepas agar menyatu
    const isOled = /\bOLED\b/.test(r);
    const isOrg = /\bORG\b/.test(r) && !/\bOLED\b/.test(r);
    const isIphoneMoveIc = /\bIPHONE\b/.test(r) && /\bMOVE\s+IC\b/.test(r) && !isOled;

    r = r
      .replace(/\(JK\)|\(JH\)|\(GX\)/g, " ")
      .replace(/\b(OGS|OG\s+SUPER|OG\s+PLUS|OGP|TICTOC|SHINESTAR|S\.STAR|MEETOO|MOSHI|NEW\s+SUNSHINE|AAX|JH|JK|GX|FHD|INC|INCELL|SOFT|OLED\s+OG|OG\s+OLED|OLED|ORG|ORI|ORIGINAL|MOVE\s+IC|UNIV|UNIVERSAL)\b/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    if (isOled) r = `${r} OLED`;
    else if (isOrg) r = `${r} ORG`;
    else if (isIphoneMoveIc) r = `${r} MOVE IC`;
    return r.replace(/\s+/g, " ").trim();
  }

  if (supRec.partType === "batt") {
    // Baterai disatukan per model + kode baterai tanpa merek kualitas
    return r
      .replace(/(?:ORI\s+100A|ORI\s+100%|100A|100%|MAC\+|ORI\s+MAC|MACPLUS|BT-?ACC|\bORIGINAL\b|\bORG\b|\bORI\b)/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  // Untuk part bervarian warna (Backdoor, Simtray, Tombol Luar, Flex FP, Housing, Middle)
  // warna tetap dipertahankan di Rak; cukup buang merek supplier seperti (MAC+), ORG, NEW, +IC
  return r
    .replace(/\(MAC\+\)|\(ORG\s*1:1\)/g, " ")
    .replace(/(?:MAC\+|ORI\s+MAC|MACPLUS|\bOGS\b|\bOG\s+SUPER\b|\bORG\b|\bORI\b|\bORIGINAL\b|\bNEW\b)/g, " ")
    .replace(/\+IC\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractCompatibleKeterangan(rawItem) {
  let s = rawItem.toUpperCase().trim();
  // Strip leading part prefix
  s = s
    .replace(/^(LCD\+TS\+FRAME|LCD\+TS|KEYPAD\s+ON\/OFF\+VOL|KEYPAD\s+VOL|UI\s+BOARD\+C\/C\+MIC\+HF|UI\s+BOARD\+MIC\+HF|UI\s+C\/C\+CON\s+SIM|UI\s+C\/C|FLEX\s+HOME\s+FINGERPRINT\+ON\/OFF|FLEX\s+HOME\s+FINGER\s*\+ON\/OFF|FLEX\s+HOME\s+FINGER|FLEX\s+ON\/OFF\+VOL|FLEX\s+ON\/OFF|FLEX\s+VOL|FLEX\s+C\/C|FLEX\s+BOARD\/CONNECT|FLEX\s+ANT\s+WIFI|FLEX\s+VIBRA|FLEX\+NFC|FLEX\+SPEAKER\+SENSOR|B\s+COVER|CASING\/HOUSING|BEZZEL\/FRAME\s+LCD\/DUDUKAN\s+LCD|MIDDLE\s+FRAME\/TULANG\s+TENGAH|MIDDLE|SIMTRAY|BATT|CAMERA\s+LENS|CAMERA|BUZZER\s+SET|LEM\s+TOUCH)\s+/i, "")
    // Strip trailing quality & color suffixes
    .replace(/\((JK|JH|GX|MAC\+|ORG\s*1:1)\)/g, " ")
    .replace(/(?:ORI\s+SIZE\s+OG\s+OLED|OG\s+SUPER|OG\s+PLUS|OG\s+OLED|SOFT\s+OLED|ORI\s+100A|ORI\s+100%|100%|MAC\+)/g, " ")
    .replace(/\b(OLED|TICTOC|S\.STAR|SHINESTAR|AAX|FHD|INCELL|MOVE\s+IC|ORG|ORI|NEW|UNIV|BLACK|WHITE|GOLD|GOLDEN|SILVER|BLUE|DARK\s+BLUE|LIGHT\s+BLUE|GREEN|MINT|PURPLE|RED|GRAY|GREY|GRAPHITE|PINK|ROSE\s+GOLD|BURGUNDY|ORANGE|YELLOW|CLEAR)\b/g, " ")
    .replace(/\bBL\b(?!-|\d)/g, " ")
    .replace(/``/g, '"')
    .replace(/\+IC\b/g, " ")
    .replace(/\s*\/\s*/g, " / ")
    .replace(/\s+/g, " ")
    .trim();
  return s;
}

// ---------------------------------------------------------------------------
// 6. Excel Workbook Writer (3 Sheets: Barang Baru [Pilih Y], Full List, Siap_Import_Ketoko)
// ---------------------------------------------------------------------------
async function writeOutputWorkbook({
  outputPath,
  supplierName,
  results,
  overwrite = false,
}) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Ketoko Purchasing Intelligence";
  wb.created = new Date();

  const headerFill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF1E3A5F" },
  };
  const headerFont = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
  const bodyFont = { size: 10.5, color: { argb: "FF1F2937" } };
  const borderThin = {
    top: { style: "thin", color: { argb: "FFE5E7EB" } },
    left: { style: "thin", color: { argb: "FFE5E7EB" } },
    bottom: { style: "thin", color: { argb: "FFE5E7EB" } },
    right: { style: "thin", color: { argb: "FFE5E7EB" } },
  };

  const fillPick = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FFFFFBEB" }, // soft yellow input cell
  };
  const fillLostSales = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FFFFEDD5" }, // soft orange highlight
  };
  const fontLostSales = { size: 10.5, bold: true, color: { argb: "FF9A3412" } };

  const fillBaru = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FFD1FAE5" }, // soft green
  };
  const fontBaru = { size: 10.5, bold: true, color: { argb: "FF065F46" } };

  const fillCek = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FFFEF3C7" }, // soft yellow
  };
  const fontCek = { size: 10.5, color: { argb: "FF92400E" } };

  // --- Sheet 1: Barang Baru (Bersih + Pilih Y + Saran Nama/Grup/Kompatibel) ---
  const wsBaru = wb.addWorksheet("Barang Baru", {
    views: [{ state: "frozen", xSplit: 3, ySplit: 1 }],
  });
  wsBaru.columns = [
    { header: "Pilih (Y)", key: "pilih", width: 11 },
    { header: "Jenis (Ketoko)", key: "jenisKetoko", width: 24 },
    { header: "Item Supplier", key: "rawItem", width: 52 },
    { header: "Saran NamaItem", key: "suggestedName", width: 52 },
    { header: "Saran Grup (Rak)", key: "suggestedRak", width: 46 },
    { header: "Kompatibel (Keterangan)", key: "keterangan", width: 42 },
    { header: "_Jenis", key: "jenis", width: 18, hidden: true },
    { header: "_Merek", key: "merek", width: 14, hidden: true },
    { header: "_PickIdx", key: "pickIdx", width: 10, hidden: true },
    { header: "Tahun Rilis", key: "releaseYear", width: 13 },
    { header: "Fase Device", key: "deviceLifecycle", width: 15 },
    { header: "Saran Riset", key: "saranRiset", width: 16 },
    { header: "Bukti Internal", key: "buktiInternal", width: 34 },
    { header: "Qty Coba Beli", key: "qtyCobaBeli", width: 14 },
  ];

  wsBaru.getRow(1).eachCell((cell) => {
    cell.fill = headerFill;
    cell.font = headerFont;
    cell.alignment = { vertical: "middle", horizontal: "left" };
    cell.border = borderThin;
  });
  wsBaru.getRow(1).getCell(1).alignment = { vertical: "middle", horizontal: "center" };
  wsBaru.getRow(1).getCell(12).alignment = { vertical: "middle", horizontal: "center" };
  wsBaru.getRow(1).getCell(14).alignment = { vertical: "middle", horizontal: "center" };
  wsBaru.getRow(1).height = 24;

  // Sort Barang Baru: WAJIB BELI -> TES STOK -> KATALOG SAJA -> TUNDA
  const onlyBaru = results
    .filter((r) => r.match.status === "BARU")
    .sort((a, b) => (a.researchRank || 9) - (b.researchRank || 9));

  for (let i = 0; i < onlyBaru.length; i++) {
    const r = onlyBaru[i];
    const rowNum = i + 2;
    const row = wsBaru.addRow({
      pilih: "",
      jenisKetoko: r.ketokoJenis || "SPAREPART",
      rawItem: r.rawItem,
      suggestedName: r.suggestedName,
      suggestedRak: r.suggestedRak,
      keterangan: r.keterangan,
      jenis: r.ketokoJenis,
      merek: r.ketokoMerek,
      pickIdx: { formula: `IF(UPPER(TRIM(A${rowNum}))="Y",COUNTIF($A$2:A${rowNum},"Y"),"")` },
      releaseYear: r.releaseYear || "",
      deviceLifecycle: r.deviceLifecycle || "",
      saranRiset: r.saranRiset || "TUNDA",
      buktiInternal: r.buktiInternal || "-",
      qtyCobaBeli: "",
    });
    row.eachCell((cell, colNumber) => {
      cell.font = bodyFont;
      cell.border = borderThin;
      cell.alignment = { vertical: "middle", wrapText: false };
      if (colNumber === 1 || colNumber === 14) {
        cell.fill = fillPick;
        cell.alignment = { vertical: "middle", horizontal: "center" };
        cell.font = { size: 11, bold: true, color: { argb: "FF1E3A5F" } };
      } else if (colNumber === 2 && r.isLostSales) {
        cell.fill = fillLostSales;
        cell.font = fontLostSales;
      } else if (colNumber === 10) {
        cell.alignment = { vertical: "middle", horizontal: "center" };
      } else if (colNumber === 11) {
        cell.alignment = { vertical: "middle", horizontal: "center" };
        if (r.deviceLifecycle === "NEW" || r.deviceLifecycle === "PRIME") {
          cell.fill = fillBaru;
          cell.font = { size: 10, bold: true, color: { argb: "FF166534" } };
        } else if (r.deviceLifecycle === "MATURE") {
          cell.fill = fillCek;
          cell.font = { size: 10, bold: true, color: { argb: "FF92400E" } };
        } else if (r.deviceLifecycle === "LEGACY") {
          cell.fill = fillLostSales;
          cell.font = { size: 10, bold: true, color: { argb: "FF991B1B" } };
        }
      } else if (colNumber === 12) {
        cell.alignment = { vertical: "middle", horizontal: "center" };
        if (r.saranRiset === "WAJIB BELI") {
          cell.fill = fillLostSales;
          cell.font = { size: 10, bold: true, color: { argb: "FF9A3412" } };
        } else if (r.saranRiset === "TES STOK") {
          cell.fill = fillBaru;
          cell.font = { size: 10, bold: true, color: { argb: "FF065F46" } };
        } else if (r.saranRiset === "KATALOG SAJA") {
          cell.fill = fillCek;
          cell.font = { size: 10, bold: true, color: { argb: "FF92400E" } };
        } else {
          cell.font = { size: 10, color: { argb: "FF6B7280" } };
        }
      }
    });
    row.height = 20;
  }
  wsBaru.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: Math.max(1, onlyBaru.length + 1), column: 14 },
  };
  applyYesDropdownValidation(wsBaru, "A", 2, Math.max(2, onlyBaru.length + 1));
  applyPickedRowHighlightCF(wsBaru, "A", 2, Math.max(2, onlyBaru.length + 1), "N");
  applyPrintSetup(wsBaru, { orientation: "landscape", fitToWidth: 1, fitToHeight: 0, printTitlesRow: "1:1" });

  // --- Sheet 2: Full List <Supplier> (Tetap 3 Kolom Bersih) ---
  const fullSheetName = `Full List ${supplierName}`.slice(0, 31);
  const wsFull = wb.addWorksheet(fullSheetName, {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  wsFull.columns = [
    { header: "Kategori", key: "category", width: 26 },
    { header: "Item Supplier", key: "rawItem", width: 58 },
    { header: "Database Kita", key: "dbStatus", width: 58 },
  ];

  wsFull.getRow(1).eachCell((cell) => {
    cell.fill = headerFill;
    cell.font = headerFont;
    cell.alignment = { vertical: "middle", horizontal: "left" };
    cell.border = borderThin;
  });
  wsFull.getRow(1).height = 24;

  for (const r of results) {
    const catLabel = r.isLostSales ? `[LOST SALES] ${r.category}` : r.category;
    const row = wsFull.addRow({
      category: catLabel,
      rawItem: r.rawItem,
      dbStatus: r.match.display,
    });
    row.eachCell((cell, colNumber) => {
      cell.font = bodyFont;
      cell.border = borderThin;
      cell.alignment = { vertical: "middle", wrapText: false };
      if (colNumber === 1 && r.isLostSales) {
        cell.fill = fillLostSales;
        cell.font = fontLostSales;
      }
      if (colNumber === 3) {
        if (r.match.status === "BARU") {
          cell.fill = fillBaru;
          cell.font = fontBaru;
        } else if (r.match.status === "PERLU_CEK") {
          cell.fill = fillCek;
          cell.font = fontCek;
        }
      }
    });
    row.height = 20;
  }
  wsFull.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: Math.max(1, results.length + 1), column: 3 },
  };
  applyPrintSetup(wsFull, { orientation: "landscape", fitToWidth: 1, fitToHeight: 0, printTitlesRow: "1:1" });

  // --- Sheet 3: Siap_Import_Ketoko (14 Kolom Persis Datasheet Ketoko, Auto-Pull baris "Y") ---
  const wsImport = wb.addWorksheet("Siap_Import_Ketoko", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  wsImport.columns = [
    { header: "KodeItem", key: "KodeItem", width: 14 },
    { header: "Barcode", key: "Barcode", width: 14 },
    { header: "SKU", key: "SKU", width: 14 },
    { header: "NamaItem", key: "NamaItem", width: 52 },
    { header: "Jenis", key: "Jenis", width: 22 },
    { header: "Merek", key: "Merek", width: 14 },
    { header: "Rak", key: "Rak", width: 46 },
    { header: "TipeItem", key: "TipeItem", width: 10 },
    { header: "Satuan", key: "Satuan", width: 10 },
    { header: "HargaPokok", key: "HargaPokok", width: 13 },
    { header: "HargaJual", key: "HargaJual", width: 13 },
    { header: "Keterangan", key: "Keterangan", width: 42 },
    { header: "Poin", key: "Poin", width: 8 },
    { header: "KomisiSales", key: "KomisiSales", width: 12 },
  ];

  wsImport.getRow(1).eachCell((cell) => {
    cell.fill = headerFill;
    cell.font = headerFont;
    cell.alignment = { vertical: "middle", horizontal: "left" };
    cell.border = borderThin;
  });
  wsImport.getRow(1).height = 24;

  const lastBaruRow = Math.max(2, onlyBaru.length + 1);
  const slotCount = Math.max(100, onlyBaru.length);
  const idxRange = `'Barang Baru'!$I$2:$I$${lastBaruRow}`;

  for (let i = 0; i < slotCount; i++) {
    const rNum = i + 2;
    const matchExpr = `MATCH(ROW()-1,${idxRange},0)`;
    const row = wsImport.addRow({
      KodeItem: "",
      Barcode: "",
      SKU: "",
      NamaItem: { formula: `IFERROR(INDEX('Barang Baru'!$D$2:$D$${lastBaruRow},${matchExpr}),"")` },
      Jenis: { formula: `IFERROR(INDEX('Barang Baru'!$B$2:$B$${lastBaruRow},${matchExpr}),"")` },
      Merek: { formula: `IFERROR(INDEX('Barang Baru'!$H$2:$H$${lastBaruRow},${matchExpr}),"")` },
      Rak: { formula: `IFERROR(INDEX('Barang Baru'!$E$2:$E$${lastBaruRow},${matchExpr}),"")` },
      TipeItem: { formula: `IF(D${rNum}="","","INV")` },
      Satuan: { formula: `IF(D${rNum}="","","PCS")` },
      HargaPokok: { formula: `IF(D${rNum}="","",0)` },
      HargaJual: { formula: `IF(D${rNum}="","",0)` },
      Keterangan: { formula: `IFERROR(INDEX('Barang Baru'!$F$2:$F$${lastBaruRow},${matchExpr}),"")` },
      Poin: { formula: `IF(D${rNum}="","",0)` },
      KomisiSales: { formula: `IF(D${rNum}="","",0)` },
    });
    row.eachCell((cell) => {
      cell.font = bodyFont;
      cell.border = borderThin;
      cell.alignment = { vertical: "middle", wrapText: false };
    });
    row.height = 20;
  }

  applyPrintSetup(wsImport, { orientation: "landscape", fitToWidth: 1, fitToHeight: 0, printTitlesRow: "1:1" });
  return writeWorkbookAtomically(wb, outputPath, { overwrite });
}

// ---------------------------------------------------------------------------
// 6B. Mode --export: Cetak File Murni Tanpa Rumus (04B_Import_Ketoko_*.xlsx)
// ---------------------------------------------------------------------------
async function runExportMode({ args, supplierName, dateStr, outDir, legacyOutDir = null }) {
  const fromMaster = Boolean(args["from-master"]);
  let sourceFile = args.file ? path.resolve(expandHome(args.file)) : null;
  if (fromMaster && !sourceFile) {
    sourceFile = resolveKatalogItemBaruPath(args["katalog-file"] || null);
  }
  if (!sourceFile) {
    const safeSup = supplierName.replace(/[^A-Za-z0-9_-]+/g, "_");
    const searchDirs = [outDir, legacyOutDir].filter((d, i, arr) => d && arr.indexOf(d) === i && fs.existsSync(d));
    const candidates = [];
    for (const d of searchDirs) {
      for (const f of fs.readdirSync(d)) {
        const l = f.toLowerCase();
        if (!l.endsWith(".xlsx") || !l.startsWith("04_supplier_") || f.startsWith(".~lock.") || f.startsWith("~$")) continue;
        if (supplierName !== "Supplier" && !l.includes(`04_supplier_${safeSup.toLowerCase()}_`)) continue;
        const full = path.join(d, f);
        candidates.push({ name: f, path: full, mtimeMs: fs.statSync(full).mtimeMs });
      }
    }
    candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);
    if (candidates.length > 0) sourceFile = candidates[0].path;
  }

  if (!sourceFile || !fs.existsSync(sourceFile)) {
    console.error(
      fromMaster
        ? `Buku induk _master/Katalog_Item_Baru.xlsx belum ada. Jalankan 'ketoko supplier --name <Supplier>' dulu.`
        : `File 04_Supplier_*.xlsx tidak ditemukan di ${outDir}. Jalankan 'ketoko supplier --name ${supplierName}' dulu.`
    );
    process.exit(1);
  }

  const wbIn = new ExcelJS.Workbook();
  await wbIn.xlsx.readFile(sourceFile);
  const wsBaru = fromMaster ? wbIn.getWorksheet("Katalog_Aktif") : wbIn.getWorksheet("Barang Baru");
  if (!wsBaru) {
    console.error(`Sheet '${fromMaster ? "Katalog_Aktif" : "Barang Baru"}' tidak ditemukan di ${sourceFile}`);
    process.exit(1);
  }

  const cellText = (cell) => {
    const v = cell.value;
    if (v === null || v === undefined) return "";
    if (typeof v === "object" && "result" in v) return String(v.result ?? "").trim();
    if (typeof v === "object" && "richText" in v) return v.richText.map((t) => t.text).join("").trim();
    return String(v).trim();
  };

  const pickedRows = [];
  for (let r = 2; r <= wsBaru.rowCount; r++) {
    const row = wsBaru.getRow(r);
    const pilih = cellText(row.getCell(1)).toUpperCase();
    if (pilih !== "Y") continue;
    const namaItem = cellText(row.getCell(fromMaster ? 7 : 4));
    const rak = cellText(row.getCell(fromMaster ? 8 : 5));
    const ket = cellText(row.getCell(fromMaster ? 9 : 6));
    // Ambil Jenis langsung dari kolom visible (E di Katalog_Aktif, B di Barang Baru) agar editan user ikut ter-export!
    const jenis = cellText(row.getCell(fromMaster ? 5 : 2)) || cellText(row.getCell(fromMaster ? 17 : 7)) || "SPAREPART";
    const merek = cellText(row.getCell(fromMaster ? 18 : 8));
    if (!namaItem) continue;
    pickedRows.push({
      KodeItem: "",
      Barcode: "",
      SKU: "",
      NamaItem: namaItem,
      Jenis: jenis,
      Merek: merek,
      Rak: rak,
      TipeItem: "INV",
      Satuan: "PCS",
      HargaPokok: 0,
      HargaJual: 0,
      Keterangan: ket,
      Poin: 0,
      KomisiSales: 0,
    });
  }

  if (pickedRows.length === 0) {
    console.error(`Belum ada baris yang ditandai 'Y' di kolom A ('Pilih (Y)') pada ${path.basename(sourceFile)}.`);
    process.exit(1);
  }

  const wbOut = new ExcelJS.Workbook();
  const wsOut = wbOut.addWorksheet("Sheet1");
  wsOut.columns = [
    { header: "KodeItem", key: "KodeItem", width: 14 },
    { header: "Barcode", key: "Barcode", width: 14 },
    { header: "SKU", key: "SKU", width: 14 },
    { header: "NamaItem", key: "NamaItem", width: 52 },
    { header: "Jenis", key: "Jenis", width: 22 },
    { header: "Merek", key: "Merek", width: 14 },
    { header: "Rak", key: "Rak", width: 46 },
    { header: "TipeItem", key: "TipeItem", width: 10 },
    { header: "Satuan", key: "Satuan", width: 10 },
    { header: "HargaPokok", key: "HargaPokok", width: 13 },
    { header: "HargaJual", key: "HargaJual", width: 13 },
    { header: "Keterangan", key: "Keterangan", width: 42 },
    { header: "Poin", key: "Poin", width: 8 },
    { header: "KomisiSales", key: "KomisiSales", width: 12 },
  ];
  for (const item of pickedRows) {
    wsOut.addRow(item);
  }

  const safeSup = fromMaster ? "KatalogMaster" : supplierName.replace(/[^A-Za-z0-9_-]+/g, "_");
  const rawOut = args.out
    ? path.resolve(expandHome(args.out))
    : path.join(outDir, `04B_Import_Ketoko_${safeSup}_${dateStr}.xlsx`);
  const finalOut = await writeWorkbookAtomically(wbOut, rawOut, { overwrite: Boolean(args.overwrite) });

  console.log(
    JSON.stringify(
      {
        mode: fromMaster ? "export-ketoko-from-master" : "export-ketoko",
        sourceFile,
        exportedItems: pickedRows.length,
        outputFile: finalOut,
      },
      null,
      2
    )
  );
}

// ---------------------------------------------------------------------------
// 7. Main
// ---------------------------------------------------------------------------
async function main() {
  const args = parseArgs(process.argv);
  const supplierName = String(args.supplier || args.name || "Supplier").trim();
  const dateStr = String(args.date || getLocalDateStr()).trim();
  const dayPaths = ensureDayDirs(dateStr);
  const inputDir = args.dir ? path.resolve(expandHome(args.dir)) : dayPaths.inputDir;
  const outDir = args.outdir ? path.resolve(expandHome(args.outdir)) : dayPaths.outputDirs.supplier;

  if (args.export) {
    await runExportMode({ args, supplierName, dateStr, outDir, legacyOutDir: dayPaths.outputDir });
    return;
  }

  const masterPath = resolveDatasheetMaster({ inputDir, explicitPath: args.master });

  if (!masterPath || !fs.existsSync(masterPath)) {
    console.error(`Master datasheet tidak ditemukan di _master/, input/, maupun data/master/Datasheet_Master.xlsx`);
    process.exit(1);
  }

  let items = [];
  let duplicateCount = 0;
  let effectiveSupplierName = supplierName;
  const fileEntries = [];

  if (args["input-json"]) {
    const jp = path.resolve(expandHome(args["input-json"]));
    if (!fs.existsSync(jp)) {
      console.error(`File --input-json tidak ditemukan: ${jp}`);
      process.exit(1);
    }
    const parsed = parseSupplierJsonFile(jp);
    items = parsed.items;
    duplicateCount = parsed.duplicateCount;
    if (effectiveSupplierName === "Supplier" && parsed.supplierFromJson) {
      effectiveSupplierName = parsed.supplierFromJson;
    }
    fileEntries.push({ label: path.basename(jp), path: jp, content: "json" });
  } else {
    if (args.input) {
      const p = path.resolve(expandHome(args.input));
      fileEntries.push({ label: path.basename(p), path: p, content: fs.readFileSync(p, "utf8") });
    } else if (!process.stdin.isTTY) {
      fileEntries.push({ label: "(stdin)", path: "(stdin)", content: fs.readFileSync(0, "utf8") });
    } else if (fs.existsSync(inputDir)) {
      const txtFiles = fs
        .readdirSync(inputDir)
        .filter((f) => f.toLowerCase().endsWith(".txt") && !/lost[\s_-]*sales/i.test(f) && !/barang[\s_-]*langka/i.test(f))
        .map((f) => {
          const full = path.join(inputDir, f);
          return { name: f, path: full, mtimeMs: fs.statSync(full).mtimeMs };
        })
        // Sort oldest -> newest so latest file is last
        .sort((a, b) => a.mtimeMs - b.mtimeMs || a.name.localeCompare(b.name));
      const supRegex = new RegExp(supplierName.replace(/[^A-Za-z0-9]+/g, ".*"), "i");
      const matchedFiles = txtFiles.filter((f) => supRegex.test(f.name));
      const selectedFiles = matchedFiles.length > 0 ? matchedFiles : txtFiles;
      for (const f of selectedFiles) {
        fileEntries.push({
          label: f.name,
          path: f.path,
          content: fs.readFileSync(f.path, "utf8"),
        });
      }
    }

    if (fileEntries.length === 0 || fileEntries.every((e) => !e.content.trim())) {
      console.error(
        `Input teks supplier kosong. Taruh file .txt di ${inputDir} atau kirim via --input <file.txt> / --input-json <file.json> / stdin.`
      );
      process.exit(1);
    }

    const parsed = parseSupplierFiles(fileEntries);
    items = parsed.items;
    duplicateCount = parsed.duplicateCount;
  }

  // Load Master Datasheet (deteksi dinamis kolom NamaItem / Nama Item & Jenis agar support semua format export Ketoko)
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(masterPath);
  const ws = wb.worksheets[0];

  let namaCol = 4;
  let jenisCol = 5;
  const hdrRow = ws.getRow(1);
  for (let c = 1; c <= hdrRow.cellCount; c++) {
    const h = String(hdrRow.getCell(c).value || "")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, "");
    if (h === "namaitem") namaCol = c;
    else if (h === "jenis") jenisCol = c;
  }

  const dbIndexByPart = new Map();
  let totalDbItems = 0;
  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const nama = String(row.getCell(namaCol).value || "").trim();
    const jenis = String(row.getCell(jenisCol).value || "").trim();
    if (!nama) continue;
    totalDbItems++;
    const rec = buildFeatureRecord(nama, jenis);
    if (!dbIndexByPart.has(rec.partType)) {
      dbIndexByPart.set(rec.partType, []);
    }
    dbIndexByPart.get(rec.partType).push(rec);
  }

  // Match each item (items sudah di-parse dari TXT atau --input-json)
  const results = items.map((item) => {
    const supRec = buildFeatureRecord(item.rawItem, "");
    const match = findBestMatch(supRec, dbIndexByPart);
    const suggestedName = suggestDatabaseName(item.rawItem, supRec.partType);
    return {
      category: item.category,
      rawItem: item.rawItem,
      sources: item.sources,
      partType: supRec.partType,
      supRec,
      suggestedName,
      suggestedRak: suggestKetokoGrupRak(suggestedName, supRec),
      keterangan: extractCompatibleKeterangan(item.rawItem),
      ketokoJenis: suggestKetokoJenis(supRec.partType, item.rawItem),
      ketokoMerek: suggestKetokoMerek(supRec, item.rawItem),
      isLostSales: false,
      match,
    };
  });

  // Optional Cross-Check with 03_Lost_Sales_<date>.xlsx in output/03_lost_sales/ or legacy outputDir
  let lostSalesMatches = [];
  let lostSalesFile = null;
  const lsSearchDirs = [dayPaths.outputDirs.lostSales, dayPaths.outputDir, outDir].filter(
    (d, i, arr) => d && arr.indexOf(d) === i && fs.existsSync(d)
  );
  const lsFiles = [];
  for (const d of lsSearchDirs) {
    for (const f of fs.readdirSync(d)) {
      if (/^03_Lost_Sales_.*\.xlsx$/i.test(f) && !f.startsWith('.~lock.') && !f.startsWith('~$')) {
        const full = path.join(d, f);
        lsFiles.push({ name: f, path: full, mtimeMs: fs.statSync(full).mtimeMs });
      }
    }
  }
  lsFiles.sort((a, b) => b.mtimeMs - a.mtimeMs);
  if (lsFiles.length > 0) {
      lostSalesFile = lsFiles[0].name;
      try {
        const lsWb = new ExcelJS.Workbook();
        await lsWb.xlsx.readFile(lsFiles[0].path);
        const lsItems = [];
        for (const sheet of lsWb.worksheets) {
          for (let r = 2; r <= Math.min(sheet.rowCount, 300); r++) {
            const row = sheet.getRow(r);
            const vals = [];
            for (let c = 1; c <= Math.min(6, sheet.columnCount); c++) {
              const v = row.getCell(c).value;
              if (v && typeof v === "string" && v.trim().length >= 5) vals.push(v.trim());
            }
            const candidate = vals.find((v) => /\b(LCD|BATT|FLEX|FLX|SIMTRAY|BACK|FRAME|PCB|TOMBOL|KACA|CAM|IC|TOUCH)\b/i.test(v));
            if (candidate && !lsItems.includes(candidate)) {
              lsItems.push(candidate);
            }
          }
        }
        const lsRecs = lsItems.map((name) => buildFeatureRecord(name, ""));
        for (const r of results) {
          for (const ls of lsRecs) {
            const m = scoreMatch(r.supRec, ls);
            if (m && m.strongModelMatch && m.score >= 65) {
              r.isLostSales = true;
              if (r.match.status !== "ADA") {
                lostSalesMatches.push({
                  status: r.match.status,
                  supplierItem: r.rawItem,
                  lostSalesItem: ls.name,
                });
              }
              break;
            }
          }
        }
      } catch {
        // Ignore if Lost Sales workbook format differs
      }
    }

  // Cocokkan juga dengan _master/Lost_Sales_Backlog.xlsx (aktif 30H eksisting / 90H item baru!)
  try {
    const backlogPath = resolveLostSalesBacklogPath();
    const backlogData = await readLostSalesBacklogWorkbook(backlogPath);
    if (backlogData.exists && backlogData.backlog.length > 0) {
      const activeLs = getActiveLostSalesForSupplier(backlogData.backlog);
      if (activeLs.length > 0) {
        const lsBacklogRecs = activeLs.map((item) => ({
          entry: item,
          feat: buildFeatureRecord(item.namaGrupItem, ""),
        }));
        let backlogUpdated = 0;
        for (const r of results) {
          for (const item of lsBacklogRecs) {
            const m = scoreMatch(r.supRec, item.feat);
            if (m && m.strongModelMatch && m.score >= 65) {
              r.isLostSales = true;
              item.entry.infoSupplierReady = `READY di ${supplierName} (${dateStr})`;
              backlogUpdated++;
              if (!lostSalesMatches.some((x) => x.supplierItem === r.rawItem)) {
                lostSalesMatches.push({
                  status: r.match.status,
                  supplierItem: r.rawItem,
                  lostSalesItem: `${item.entry.namaGrupItem} [${item.entry.tipeItem}, ${item.entry.totalFrekuensi}x]`,
                });
              }
              break;
            }
          }
        }
        if (backlogUpdated > 0) {
          await writeLostSalesBacklogWorkbook(backlogPath, backlogData, { overwrite: true });
          console.error(
            `[ALERT LOST SALES BACKLOG READY!] ${backlogUpdated} item Lost Sales (termasuk Item Baru) ditemukan READY di ${supplierName}!`
          );
        }
      }
    }
  } catch {
    // Opsional: abaikan jika backlog belum ada
  }

  // Enrich setiap item dengan Tahun Rilis & Fase Device dari Device_Master
  const deviceMaster = await loadDeviceMaster();
  for (const r of results) {
    const dmRes = deviceMaster.matchText(
      `${r.rawItem || ""} ${r.suggestedName || ""}`,
      r.keterangan || ""
    );
    r.releaseYear = dmRes.latestYear || "";
    r.deviceLifecycle = dmRes.lifecycle || (dmRes.matched ? "" : "Unmapped");
  }

  // Enrich dengan Cross-Category FSN (Single Source of Truth dari src/sales-reader.mjs)
  const fsnModelIndex = new Map(); // modelToken -> { bestFsn: 'FAST'|'MEDIUM', jenisSet: Set }
  let fsnSalesFilesUsed = 0;
  if (fs.existsSync(inputDir)) {
    const salesFiles = fs
      .readdirSync(inputDir)
      .filter((f) => {
        const l = f.toLowerCase();
        return (
          l.endsWith(".xlsx") &&
          !f.startsWith(".~lock.") &&
          !f.startsWith("~$") &&
          l.includes("po khusus grup")
        );
      })
      .map((f) => path.join(inputDir, f));

    if (salesFiles.length > 0) {
      const grupAgg = new Map();
      for (const sf of salesFiles) {
        try {
          const parsed = await readSalesDetailed(sf);
          fsnSalesFilesUsed++;
          for (const rec of parsed.rows || []) {
            const gKey = String(rec.grup || rec.namaItem || "").trim().toUpperCase();
            if (!gKey) continue;
            const prev = grupAgg.get(gKey) || { grup: gKey, jenis: rec.jenis || "LAINNYA", qty: 0 };
            prev.qty += Number(rec.qtyKeluar || 0);
            if (!prev.jenis || prev.jenis === "LAINNYA") prev.jenis = rec.jenis || prev.jenis;
            grupAgg.set(gKey, prev);
          }
        } catch {
          // Abaikan file sales yg sedang terbuka
        }
      }
      const aggArr = [...grupAgg.values()].filter((x) => x.qty > 0);
      if (aggArr.length > 0) {
        const { rowFsn } = classifyFsnPerCategory(
          aggArr,
          (x) => x.jenis,
          (x) => x.qty
        );
        for (let i = 0; i < aggArr.length; i++) {
          const fsn = rowFsn[i];
          if (fsn !== "FAST" && fsn !== "MEDIUM") continue;
          const item = aggArr[i];
          const tokens = extractModelTokens(item.grup);
          for (const t of tokens) {
            if (/^(PRO|PLUS|MAX|MINI|LITE|ULTRA|NEO|PLAY|PRIME|SE|FE|PAD|TAB)$/.test(t)) continue;
            const prev = fsnModelIndex.get(t) || { bestFsn: fsn, jenisSet: new Set() };
            if (fsn === "FAST") prev.bestFsn = "FAST";
            prev.jenisSet.add(item.jenis);
            fsnModelIndex.set(t, prev);
          }
        }
      }
    }
  }

  // Klasifikasi Saran Riset (4 label lugas: WAJIB BELI / TES STOK / KATALOG SAJA / TUNDA)
  const FLAGSHIP_NICHE_RE =
    /\b(Z\s*FOLD|Z\s*FLIP|FIND\s*N\d|IPAD\s*PRO|TAB\s*S[789]|S2[2-5]\s*ULTRA|1[567]\s*PRO\s*MAX|ZERO\s*ULTRA)\b/i;
  const CORE_FAST_PARTS = new Set(["lcd", "lcd_frame", "batt", "ui_board", "flex_onoff", "flex_cc"]);

  const evaluateResearchForItem = ({ rawItem, partType, models, deviceLifecycle, releaseYear, isLostSales }) => {
    let crossFsn = null;
    const crossJenis = new Set();
    for (const t of models) {
      const hit = fsnModelIndex.get(t);
      if (hit) {
        if (!crossFsn || hit.bestFsn === "FAST") crossFsn = hit.bestFsn;
        for (const j of hit.jenisSet) crossJenis.add(j);
      }
    }
    const isFlagshipNiche = FLAGSHIP_NICHE_RE.test(rawItem || "");
    const isNewPrime = deviceLifecycle === "NEW" || deviceLifecycle === "PRIME";
    const isCorePart = CORE_FAST_PARTS.has(partType);
    const jenisShort = [...crossJenis].slice(0, 2).join("/");

    if (isLostSales) {
      return {
        saranRiset: "WAJIB BELI",
        researchRank: 1,
        buktiInternal: crossFsn ? `Lost Sales + HP ${crossFsn} (${jenisShort})` : "Dicari di Lost Sales",
      };
    }
    if (!isFlagshipNiche && crossFsn === "FAST") {
      return {
        saranRiset: "TES STOK",
        researchRank: 2,
        buktiInternal: `HP FAST di toko (${jenisShort})`,
      };
    }
    if (!isFlagshipNiche && isNewPrime && isCorePart) {
      return {
        saranRiset: "TES STOK",
        researchRank: 2,
        buktiInternal: crossFsn
          ? `HP ${deviceLifecycle} + ${crossFsn} (${jenisShort})`
          : `HP ${deviceLifecycle} (${releaseYear || "baru"}) + Part Inti`,
      };
    }
    if (!isFlagshipNiche && crossFsn === "MEDIUM" && isCorePart) {
      return {
        saranRiset: "TES STOK",
        researchRank: 2,
        buktiInternal: `HP MEDIUM di toko (${jenisShort})`,
      };
    }
    if (isFlagshipNiche && (isNewPrime || crossFsn)) {
      return {
        saranRiset: "KATALOG SAJA",
        researchRank: 3,
        buktiInternal: "Flagship/Mahal (beli jika ada order)",
      };
    }
    if (isNewPrime) {
      return {
        saranRiset: "KATALOG SAJA",
        researchRank: 3,
        buktiInternal: `HP ${deviceLifecycle} — part non-inti/warna`,
      };
    }
    return {
      saranRiset: "TUNDA",
      researchRank: 4,
      buktiInternal: deviceLifecycle ? `HP ${deviceLifecycle}, belum ada demand` : "-",
    };
  };

  for (const r of results) {
    const ev = evaluateResearchForItem({
      rawItem: r.rawItem,
      partType: r.partType,
      models: r.supRec.models,
      deviceLifecycle: r.deviceLifecycle,
      releaseYear: r.releaseYear,
      isLostSales: r.isLostSales,
    });
    r.saranRiset = ev.saranRiset;
    r.researchRank = ev.researchRank;
    r.buktiInternal =
      r.partType === "other"
        ? `[CEK JENIS!] ${ev.buktiInternal || "Jenis part belum terdeteksi"}`
        : ev.buktiInternal;
  }

  const safeSupplier = supplierName.replace(/[^A-Za-z0-9_-]+/g, "_");
  const rawOutputFile = args.out
    ? path.resolve(expandHome(args.out))
    : path.join(outDir, `04_Supplier_${safeSupplier}_${dateStr}.xlsx`);
  const outputFile = await writeOutputWorkbook({
    outputPath: rawOutputFile,
    supplierName,
    results,
    overwrite: Boolean(args.overwrite),
  });

  const countAda = results.filter((r) => r.match.status === "ADA").length;
  const countCek = results.filter((r) => r.match.status === "PERLU_CEK").length;
  const baruList = results.filter((r) => r.match.status === "BARU");
  const countBaru = baruList.length;

  // Breakdown Barang Baru per Kategori
  const catMap = new Map();
  for (const r of baruList) {
    catMap.set(r.category, (catMap.get(r.category) || 0) + 1);
  }
  const baruByCategory = [...catMap.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([category, count]) => ({ category, count }));

  // Breakdown asal file untuk Barang Baru (jika >1 file)
  const latestLabel = fileEntries[fileEntries.length - 1].label;
  let baruOrigin = null;
  if (fileEntries.length > 1) {
    let onlyLatest = 0;
    let onlyEarlier = 0;
    let both = 0;
    for (const r of baruList) {
      const hasLatest = r.sources.includes(latestLabel);
      const hasEarlier = r.sources.some((s) => s !== latestLabel);
      if (hasLatest && hasEarlier) both++;
      else if (hasLatest) onlyLatest++;
      else onlyEarlier++;
    }
    baruOrigin = { latestFile: latestLabel, onlyLatest, onlyEarlier, both };
  }

  // Breakdown Perlu Cek
  const perluCekBreakdown = { bedaKualitas: 0, bedaWarna: 0, stopOrder: 0, lainnya: 0 };
  for (const r of results) {
    if (r.match.status === "PERLU_CEK") {
      const key = r.match.reason || "lainnya";
      perluCekBreakdown[key] = (perluCekBreakdown[key] || 0) + 1;
    }
  }

  // Highlight NEW TYPE & QUALITY
  const highlightNewType = baruList
    .filter((r) => r.category === "NEW TYPE & QUALITY")
    .slice(0, 12)
    .map((r) => r.rawItem);

  // Cek apakah ada item di _master/Barang_Langka.xlsx yang READY di broadcast supplier ini
  let readyLangkaAlerts = [];
  let readyLangkaFile = null;
  try {
    const langkaPath = resolveBarangLangkaPath(args["langka-file"] || null);
    const langkaData = await readBarangLangkaWorkbook(langkaPath);
    if (langkaData.exists && langkaData.rekap.length > 0) {
      readyLangkaAlerts = matchSupplierItemsAgainstLangka(results, langkaData.rekap);
      if (readyLangkaAlerts.length > 0) {
        const alertByKey = new Map(readyLangkaAlerts.map((a) => [a.kunciLangka, a]));
        for (const rec of langkaData.rekap) {
          if (alertByKey.has(rec.kunciLangka)) {
            rec.infoReadyTerbaru = `READY di ${supplierName} (${dateStr})`;
          }
        }
        await writeBarangLangkaWorkbook(langkaPath, langkaData, { overwrite: true });
        const rawAlertFile = path.join(outDir, `04C_Ready_Langka_${safeSupplier}_${dateStr}.xlsx`);
        readyLangkaFile = await writeReadyLangkaAlertWorkbook(
          rawAlertFile,
          { supplierName, dateStr, alerts: readyLangkaAlerts },
          { overwrite: Boolean(args.overwrite) }
        );
        console.error(
          `\n[ALERT BARANG LANGKA READY!] ${readyLangkaAlerts.length} item langka ditemukan READY di ${supplierName}:`
        );
        for (const a of readyLangkaAlerts.slice(0, 10)) {
          console.error(
            `  - [${a.statusLangka}] ${a.supplierItem} -> ${a.saranStrategi} (Saran Buffer: +${a.saranBufferQty || 0})`
          );
        }
        console.error(`  File alert tersimpan di: ${readyLangkaFile}\n`);
      }
    }
  } catch {
    // Jangan blokir proses utama compare-supplier jika file Barang_Langka belum siap
  }

  const researchSummary = {
    fsnSalesFilesUsed,
    wajibBeli: baruList.filter((r) => r.saranRiset === "WAJIB BELI").length,
    tesStok: baruList.filter((r) => r.saranRiset === "TES STOK").length,
    katalogSaja: baruList.filter((r) => r.saranRiset === "KATALOG SAJA").length,
    tunda: baruList.filter((r) => r.saranRiset === "TUNDA").length,
  };
  const topAiReviewCandidates = baruList
    .filter((r) => r.saranRiset === "WAJIB BELI" || r.saranRiset === "TES STOK")
    .sort((a, b) => (a.researchRank || 9) - (b.researchRank || 9))
    .slice(0, 20)
    .map((r) => ({
      saranRiset: r.saranRiset,
      kategori: r.category,
      itemSupplier: r.rawItem,
      faseDevice: r.deviceLifecycle,
      tahunRilis: r.releaseYear,
      buktiInternal: r.buktiInternal,
    }));

  // Sinkronisasi otomatis ke buku induk _master/Katalog_Item_Baru.xlsx (Auto-Sync + Auto-Close + Re-Evaluasi)
  let katalogMasterInfo = null;
  if (!args["no-katalog-sync"]) {
    try {
      const katalogPath = resolveKatalogItemBaruPath(args["katalog-file"] || null);
      const existingKatalog = await readKatalogItemBaruWorkbook(katalogPath);
      const activeLostSalesRecs = [];
      try {
        const blPath = resolveLostSalesBacklogPath(args["backlog-file"] || null);
        const blData = await readLostSalesBacklogWorkbook(blPath);
        if (blData.exists && blData.records.length > 0) {
          for (const ls of getActiveLostSalesForSupplier(blData.records, dateStr)) {
            activeLostSalesRecs.push(buildFeatureRecord(ls.item, ""));
          }
        }
      } catch {
        // Opsional
      }

      const synced = syncKatalogItemBaru({
        existing: existingKatalog,
        incomingBaru: baruList,
        supplierName,
        dateStr,
        isInDatasheetFn: (rec) => {
          const fRec = buildFeatureRecord(rec.rawItem || rec.suggestedName, "");
          const m = findBestMatch(fRec, dbIndexByPart);
          return m.status === "ADA";
        },
        reEvaluateFn: (rec) => {
          const fRec = buildFeatureRecord(rec.rawItem || rec.suggestedName, "");
          const dmRes = deviceMaster.matchText(`${rec.rawItem || ""} ${rec.suggestedName || ""}`, rec.keterangan || "");
          const lifecycle = dmRes.lifecycle || rec.deviceLifecycle || "";
          const releaseYear = dmRes.latestYear || rec.releaseYear || "";
          let hitLostSales = false;
          for (const ls of activeLostSalesRecs) {
            const m = scoreMatch(fRec, ls);
            if (m && m.strongModelMatch && m.score >= 65) {
              hitLostSales = true;
              break;
            }
          }
          const ev = evaluateResearchForItem({
            rawItem: rec.rawItem || rec.suggestedName,
            partType: fRec.partType,
            models: fRec.models,
            deviceLifecycle: lifecycle,
            releaseYear,
            isLostSales: hitLostSales,
          });
          return { ...ev, releaseYear, deviceLifecycle: lifecycle };
        },
      });
      await writeKatalogItemBaruWorkbook(katalogPath, synced, { overwrite: true });
      katalogMasterInfo = { file: katalogPath, ...synced.summary };
      if (synced.summary.upgradedCount > 0) {
        console.error(
          `\n[KATALOG ITEM BARU — NAIK KELAS!] ${synced.summary.upgradedCount} item lama sekarang naik menjadi WAJIB BELI / TES STOK:`
        );
        for (const u of synced.summary.upgradedItems.slice(0, 8)) {
          console.error(`  - [${u.from} -> ${u.to}] ${u.rawItem} (${u.buktiInternal}) | Sup: ${u.suppliers}`);
        }
      }
    } catch {
      // Jangan blokir output harian bila _master/Katalog_Item_Baru.xlsx sedang terbuka
    }
  }

  console.log(
    JSON.stringify(
      {
        masterFile: masterPath,
        totalDbItems,
        supplierName,
        inputFilesUsed: fileEntries.map((e) => e.label),
        totalSupplierItemsUnique: results.length,
        duplicatesRemoved: duplicateCount,
        summary: {
          sudahAda: countAda,
          perluCek: countCek,
          barangBaru: countBaru,
        },
        researchSummary,
        topAiReviewCandidates,
        katalogMaster: katalogMasterInfo,
        baruOrigin,
        baruByCategory,
        highlightNewType,
        perluCekBreakdown,
        lostSalesFile,
        lostSalesMatches: lostSalesMatches.slice(0, 15),
        readyLangkaCount: readyLangkaAlerts.length,
        readyLangkaFile,
        readyLangkaAlerts: readyLangkaAlerts.slice(0, 15),
        outputFile,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
