/**
 * Shared path & master-file resolver for Ketoko_Ops (Opsi B: 1 folder per tanggal).
 *
 * Struktur standar lintas PC (Linux / Windows / macOS):
 *   ~/Downloads/Ketoko_Ops/
 *   ├── _master/
 *   │   ├── Datasheet_Master.xlsx      (opsional; dibandingkan dengan data/master/Datasheet_Master.xlsx)
 *   │   └── Device_Master.xlsx
 *   └── <YYYY-MM-DD>/
 *       ├── input/                     (1 folder input harian bersama untuk semua script)
 *       └── output/                    (dikelompokkan per tujuan; versi lama otomatis pindah ke _history/)
 *           ├── 01_transfer/           -> 01_Transfer_<YYYY-MM-DD>.xlsx
 *           ├── 02_po_rfq/             -> 02_PO_<YYYY-MM-DD>.xlsx, 02B_RFQ_*.xlsx/.txt
 *           ├── 03_lost_sales/         -> 03_Lost_Sales_<YYYY-MM-DD>.xlsx
 *           ├── 04_supplier/           -> 04_Supplier_<Nama>_<YYYY-MM-DD>.xlsx, 04B_Import_Ketoko_*.xlsx
 *           ├── 05_analisa/            -> 05_Top_Sales_<YYYY-MM-DD>.xlsx, 06_Audit_Katalog_<YYYY-MM-DD>.xlsx
 *           └── _history/              -> arsip otomatis versi sebelumnya saat re-generate (tanpa --overwrite)
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, '..');

export const OUTPUT_SUBDIRS = {
  transfer: '01_transfer',
  po: '02_po_rfq',
  rfq: '02_po_rfq',
  lostSales: '03_lost_sales',
  supplier: '04_supplier',
  analisa: '05_analisa',
  history: '_history',
};

export function expandHome(p) {
  if (!p) return p;
  if (p === '~') return os.homedir();
  if (p.startsWith('~/') || p.startsWith('~\\')) {
    return path.join(os.homedir(), p.slice(2));
  }
  return p;
}

export function getLocalDateStr(dateObj = new Date()) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getOpsRoot() {
  if (process.env.KETOKO_OPS_DIR) {
    return path.resolve(expandHome(process.env.KETOKO_OPS_DIR));
  }
  return path.join(os.homedir(), 'Downloads', 'Ketoko_Ops');
}

export function validateDateStr(dateStr) {
  const s = String(dateStr || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    throw new Error(
      `Format tanggal tidak valid: "${s}". Gunakan format YYYY-MM-DD (contoh: 2026-12-12).`
    );
  }
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
    throw new Error(`Tanggal tidak valid di kalender: "${s}".`);
  }
  return s;
}

export function resolveDayPaths(dateStr = getLocalDateStr()) {
  const validDate = validateDateStr(dateStr);
  const opsRoot = getOpsRoot();
  const masterDir = path.join(opsRoot, '_master');
  const dayDir = path.join(opsRoot, validDate);
  const inputDir = path.join(dayDir, 'input');
  const outputDir = path.join(dayDir, 'output');
  const outputDirs = {
    transfer: path.join(outputDir, OUTPUT_SUBDIRS.transfer),
    po: path.join(outputDir, OUTPUT_SUBDIRS.po),
    rfq: path.join(outputDir, OUTPUT_SUBDIRS.rfq),
    lostSales: path.join(outputDir, OUTPUT_SUBDIRS.lostSales),
    supplier: path.join(outputDir, OUTPUT_SUBDIRS.supplier),
    analisa: path.join(outputDir, OUTPUT_SUBDIRS.analisa),
    history: path.join(outputDir, OUTPUT_SUBDIRS.history),
  };
  return { opsRoot, masterDir, dateStr: validDate, dayDir, inputDir, outputDir, outputDirs };
}

export function ensureDayDirs(dateStr = getLocalDateStr()) {
  const paths = resolveDayPaths(dateStr);
  fs.mkdirSync(paths.masterDir, { recursive: true });
  fs.mkdirSync(paths.inputDir, { recursive: true });
  fs.mkdirSync(paths.outputDir, { recursive: true });
  for (const key of ['transfer', 'po', 'lostSales', 'supplier', 'analisa']) {
    fs.mkdirSync(paths.outputDirs[key], { recursive: true });
  }
  return paths;
}

function findNewestXlsxMatching(dir, regex) {
  if (!dir || !fs.existsSync(dir)) return null;
  const matches = fs
    .readdirSync(dir)
    .filter((f) => f.toLowerCase().endsWith('.xlsx') && !f.startsWith('.~lock.') && !f.startsWith('~$') && regex.test(f))
    .map((f) => {
      const full = path.join(dir, f);
      const stat = fs.statSync(full);
      return { name: f, path: full, mtimeMs: stat.mtimeMs, mtime: stat.mtime };
    })
    .sort((a, b) => b.mtimeMs - a.mtimeMs);
  return matches[0] || null;
}

/**
 * Resolves the freshest Datasheet_Master.xlsx automatically:
 *   1. Explicit --master path (if provided)
 *   2. Newest among:
 *      - <inputDir>/Datasheet*.xlsx
 *      - ~/Downloads/Ketoko_Ops/_master/Datasheet*.xlsx
 *      - <repo>/data/master/Datasheet_Master.xlsx
 */
export function resolveDatasheetMaster({ inputDir = null, explicitPath = null } = {}) {
  if (explicitPath) {
    const resolved = path.resolve(expandHome(explicitPath));
    return fs.existsSync(resolved) ? resolved : null;
  }

  const candidates = [];
  if (inputDir) {
    const inDay = findNewestXlsxMatching(inputDir, /datasheet/i);
    if (inDay) candidates.push(inDay);
  }

  const opsMaster = findNewestXlsxMatching(path.join(getOpsRoot(), '_master'), /datasheet/i);
  if (opsMaster) candidates.push(opsMaster);

  const repoMaster = path.join(REPO_ROOT, 'data', 'master', 'Datasheet_Master.xlsx');
  if (fs.existsSync(repoMaster)) {
    const stat = fs.statSync(repoMaster);
    candidates.push({ name: path.basename(repoMaster), path: repoMaster, mtimeMs: stat.mtimeMs, mtime: stat.mtime });
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return candidates[0].path;
}

/**
 * Resolve path buku catatan pusat Barang Langka:
 *   1. Explicit path (jika diberikan lewat --langka-file)
 *   2. Default: ~/Downloads/Ketoko_Ops/_master/Barang_Langka.xlsx
 */
export function resolveBarangLangkaPath(explicitPath = null) {
  if (explicitPath) {
    return path.resolve(expandHome(explicitPath));
  }
  return path.join(getOpsRoot(), '_master', 'Barang_Langka.xlsx');
}

/**
 * Resolve path buku induk backlog Lost Sales lintas-hari:
 *   1. Explicit path (jika diberikan lewat --backlog-file)
 *   2. Default: ~/Downloads/Ketoko_Ops/_master/Lost_Sales_Backlog.xlsx
 */
export function resolveLostSalesBacklogPath(explicitPath = null) {
  if (explicitPath) {
    return path.resolve(expandHome(explicitPath));
  }
  return path.join(getOpsRoot(), '_master', 'Lost_Sales_Backlog.xlsx');
}

/**
 * Resolve path buku induk Katalog Item Baru lintas-hari:
 *   1. Explicit path (jika diberikan lewat --katalog-file)
 *   2. Default: ~/Downloads/Ketoko_Ops/_master/Katalog_Item_Baru.xlsx
 */
export function resolveKatalogItemBaruPath(explicitPath = null) {
  if (explicitPath) {
    return path.resolve(expandHome(explicitPath));
  }
  return path.join(getOpsRoot(), '_master', 'Katalog_Item_Baru.xlsx');
}

/**
 * Resolve output directory for a specific purpose key ('transfer' | 'po' | 'rfq' | 'lostSales' | 'supplier' | 'analisa'),
 * ensuring the directory exists.
 */
export function ensureOutputSubdir(dayPaths, key) {
  const dir = dayPaths?.outputDirs?.[key] || dayPaths?.outputDir;
  if (dir) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/**
 * Safe-by-default output path resolver with automatic `_history/` archiving:
 * - Jika `overwrite === true` atau file belum ada -> langsung kembalikan `targetPath`.
 * - Jika file sudah ada dan `overwrite === false`:
 *   Pindahkan file lama ke `<outputDir>/_history/<stem>_v1<ext>` (atau `_v2`, `_v3`, dst.)
 *   sehingga file terbaru SELALU punya nama bersih yang sama di folder tujuan.
 * - Jika pemindahan gagal (misal file terkunci di Windows), fallback aman ke `_v2` di folder yang sama.
 */
export function resolveSafeOutputPath(targetPath, overwrite = false, { historyDir = null } = {}) {
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  if (overwrite || !fs.existsSync(targetPath)) return targetPath;

  const dir = path.dirname(targetPath);
  const ext = path.extname(targetPath);
  const stem = path.basename(targetPath, ext);

  // Tentukan folder _history: pakai parameter, atau sibling `_history` bila di dalam subfolder output
  let targetHistoryDir = historyDir;
  if (!targetHistoryDir) {
    const parentBase = path.basename(dir);
    const isPurposeSubdir = Object.values(OUTPUT_SUBDIRS).includes(parentBase) && parentBase !== OUTPUT_SUBDIRS.history;
    targetHistoryDir = isPurposeSubdir
      ? path.join(path.dirname(dir), OUTPUT_SUBDIRS.history)
      : path.join(dir, OUTPUT_SUBDIRS.history);
  }

  try {
    fs.mkdirSync(targetHistoryDir, { recursive: true });
    let v = 1;
    let archiveDest = path.join(targetHistoryDir, `${stem}_v${v}${ext}`);
    while (fs.existsSync(archiveDest)) {
      v++;
      archiveDest = path.join(targetHistoryDir, `${stem}_v${v}${ext}`);
    }
    fs.renameSync(targetPath, archiveDest);
    return targetPath;
  } catch {
    // Fallback jika file sedang terkunci oleh Excel/Windows
    let v = 2;
    while (true) {
      const cand = path.join(dir, `${stem}_v${v}${ext}`);
      if (!fs.existsSync(cand)) return cand;
      v++;
    }
  }
}

/**
 * Atomic safe writer: tulis ke file sementara `.tmp` terlebih dahulu.
 * Hanya jika penulisan sukses, file lama diarsipkan ke `_history/` lalu `.tmp` di-rename ke target.
 * Mencegah folder output kehilangan file lama apabila proses generate gagal di tengah jalan.
 */
export async function writeFileAtomically(targetPath, writeFn, { overwrite = false, historyDir = null } = {}) {
  const dir = path.dirname(targetPath);
  const ext = path.extname(targetPath);
  const stem = path.basename(targetPath, ext);
  fs.mkdirSync(dir, { recursive: true });

  const tmpPath = path.join(dir, `.${stem}.${process.pid}.${Date.now()}.tmp${ext}`);
  try {
    await writeFn(tmpPath);
    const finalPath = resolveSafeOutputPath(targetPath, overwrite, { historyDir });
    fs.renameSync(tmpPath, finalPath);
    return finalPath;
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore cleanup error
    }
    throw err;
  }
}

export async function writeWorkbookAtomically(wb, targetPath, opts = {}) {
  return writeFileAtomically(targetPath, (tmpPath) => wb.xlsx.writeFile(tmpPath), opts);
}

export async function writeTextAtomically(content, targetPath, opts = {}) {
  return writeFileAtomically(targetPath, (tmpPath) => fs.writeFileSync(tmpPath, content, 'utf8'), opts);
}
