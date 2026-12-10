/**
 * Shared path & master-file resolver for Ketoko_Ops (Opsi B: 1 folder per tanggal).
 *
 * Struktur standar lintas PC (Linux / Windows / macOS):
 *   ~/Downloads/Ketoko_Ops/
 *   ├── _master/
 *   │   └── Datasheet_Master.xlsx      (opsional; dibandingkan dengan data/master/Datasheet_Master.xlsx)
 *   └── <YYYY-MM-DD>/
 *       ├── input/                     (1 folder input harian bersama untuk semua script)
 *       └── output/                    (semua hasil kerja hari itu, dipisah dengan prefix jelas)
 *           ├── 01_Transfer_<YYYY-MM-DD>.xlsx
 *           ├── 02_PO_<YYYY-MM-DD>.xlsx
 *           ├── 03_Lost_Sales_<YYYY-MM-DD>.xlsx
 *           └── 04_Supplier_<NamaSupplier>_<YYYY-MM-DD>.xlsx
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, '..');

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

export function resolveDayPaths(dateStr = getLocalDateStr()) {
  const opsRoot = getOpsRoot();
  const masterDir = path.join(opsRoot, '_master');
  const dayDir = path.join(opsRoot, dateStr);
  const inputDir = path.join(dayDir, 'input');
  const outputDir = path.join(dayDir, 'output');
  return { opsRoot, masterDir, dateStr, dayDir, inputDir, outputDir };
}

export function ensureDayDirs(dateStr = getLocalDateStr()) {
  const paths = resolveDayPaths(dateStr);
  fs.mkdirSync(paths.masterDir, { recursive: true });
  fs.mkdirSync(paths.inputDir, { recursive: true });
  fs.mkdirSync(paths.outputDir, { recursive: true });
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
 * Safe-by-default output path resolver:
 * Jika file sudah ada dan overwrite === false, otomatis tambah _v2, _v3, dst.
 */
export function resolveSafeOutputPath(targetPath, overwrite = false) {
  if (overwrite || !fs.existsSync(targetPath)) return targetPath;
  const dir = path.dirname(targetPath);
  const ext = path.extname(targetPath);
  const stem = path.basename(targetPath, ext);
  let v = 2;
  while (true) {
    const cand = path.join(dir, `${stem}_v${v}${ext}`);
    if (!fs.existsSync(cand)) return cand;
    v++;
  }
}
