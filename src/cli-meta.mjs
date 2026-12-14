/**
 * Single Source of Truth for `ketoko` CLI metadata, help renderer,
 * typo suggestion, daily `ketoko status` checker, and Bash/Zsh tab completion.
 */

import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import {
  REPO_ROOT,
  getLocalDateStr,
  resolveBarangLangkaPath,
  resolveDatasheetMaster,
  resolveDayPaths,
} from './ops-paths.mjs';
import { resolveDeviceMasterPath } from './device-master.mjs';
import { detectSalesAndReturFiles, evaluatePeriodGuard } from './sales-reader.mjs';

const PKG_PATH = path.join(REPO_ROOT, 'package.json');
export const CLI_VERSION = (() => {
  try {
    return JSON.parse(fs.readFileSync(PKG_PATH, 'utf8')).version || '0.2.0';
  } catch {
    return '0.2.0';
  }
})();

export const GLOBAL_OPTIONS = [
  { flag: '--date', value: 'YYYY-MM-DD', desc: 'Proses tanggal tertentu (default: hari ini)' },
  { flag: '--overwrite', value: '', desc: 'Timpa file lama langsung (default: arsipkan ke _history/)' },
  { flag: '--force', value: '', desc: 'Tetap jalan meski Guardrail mendeteksi cabang kurang / periode meleset' },
  { flag: '--help', value: '', desc: 'Tampilkan panduan & contoh lengkap untuk perintah ini' },
];

export const COMMAND_GROUPS = [
  { id: 'daily', title: 'ALUR HARIAN (Berurutan)' },
  { id: 'adhoc', title: 'KAPAN SAJA (Ad-hoc)' },
  { id: 'periodic', title: 'MINGGUAN / MASTER' },
  { id: 'utility', title: 'UTILITAS & BANTUAN' },
];

export const COMMANDS = [
  {
    name: 'init',
    group: 'daily',
    summary: 'Buat folder harian input/ & output/ + 5 subfolder',
    usage: 'ketoko init [YYYY-MM-DD]',
    quickExample: 'ketoko init',
    outputDir: '<tgl>/input & <tgl>/output/',
    options: [
      { flag: '--date', value: 'YYYY-MM-DD', desc: 'Buat folder untuk tanggal tertentu' },
    ],
    examples: [
      'ketoko init                     # buat folder hari ini',
      'ketoko init 2026-12-12          # buat folder tanggal tertentu',
    ],
  },
  {
    name: 'status',
    group: 'daily',
    summary: 'Cek kesiapan file input/ & daftar output hari ini',
    usage: 'ketoko status [--date YYYY-MM-DD]',
    quickExample: 'ketoko status',
    outputDir: '(tampil di terminal)',
    options: [
      { flag: '--date', value: 'YYYY-MM-DD', desc: 'Cek kesiapan tanggal tertentu' },
    ],
    examples: [
      'ketoko status                   # cek kesiapan folder hari ini',
      'ketoko status --date 2026-12-12 # cek kesiapan tanggal 2026-12-12',
    ],
  },
  {
    name: 'transfer',
    group: 'daily',
    summary: 'Generate picking transfer TSGD -> 4 cabang (01_Transfer)',
    usage: 'ketoko transfer [opsi]',
    quickExample: 'ketoko transfer',
    outputDir: 'output/01_transfer/',
    options: [
      { flag: '--strategy', value: 'fast-pick|cleanup', desc: 'Prioritas ambil stok besar dulu (default) atau habiskan stok tanggung' },
      { flag: '--periode', value: '90', desc: 'Periode hari penjualan untuk mode Net Sales (default: 90)' },
      { flag: '--sm', value: '9', desc: 'Target Safety/Stok Minimal dalam hari (default: 9)' },
      { flag: '--dir', value: '<folder>', desc: 'Gunakan folder input custom' },
      { flag: '--out', value: '<file.xlsx>', desc: 'Simpan output ke path custom' },
    ],
    examples: [
      'ketoko transfer                         # mode standar (fast-pick)',
      'ketoko transfer --strategy cleanup      # habiskan stok tanggung dulu',
      'ketoko transfer --date 2026-12-12       # proses data tanggal tertentu',
    ],
  },
  {
    name: 'lost-sales',
    group: 'daily',
    summary: 'Analisa Lost Sales dari chat WA cabang (03_Lost_Sales)',
    usage: 'ketoko lost-sales --input <file.json> [opsi]',
    quickExample: 'ketoko lost-sales --input lost_sales.json',
    outputDir: 'output/03_lost_sales/',
    options: [
      { flag: '--input', value: '<file.json>', desc: 'File JSON hasil ekstraksi Lost Sales WA' },
      { flag: '--date', value: 'YYYY-MM-DD', desc: 'Tanggal operasional' },
    ],
    examples: [
      'ketoko lost-sales --input lost_sales.json',
      'ketoko lost-sales --input lost_sales.json --date 2026-12-12',
    ],
  },
  {
    name: 'po',
    group: 'daily',
    summary: 'Buat Rencana PO Induk + Budget & Estafet (02_PO)',
    usage: 'ketoko po [opsi]',
    quickExample: 'ketoko po --budget 10000000',
    outputDir: 'output/02_po_rfq/',
    options: [
      { flag: '--budget', value: '<Rp>', desc: 'Set pagu budget awal di Sheet 1 (default: 3000000)' },
      { flag: '--sm', value: '<hari>', desc: 'Target hari Safety Stock / SM (default: 9)' },
      { flag: '--periode', value: '<hari>', desc: 'Rentang hari data penjualan (default: 90)' },
      { flag: '--batas-laris', value: '<qty>', desc: 'Ambang minimal qty keluar untuk kategori LARIS (default: 10)' },
      { flag: '--lost-sales-days', value: '<hari>', desc: 'Window rolling hari untuk baca 03_Lost_Sales (default: 14)' },
      { flag: '--master', value: '<file.xlsx>', desc: 'Path custom Datasheet_Master.xlsx' },
    ],
    examples: [
      'ketoko po --budget 10000000',
      'ketoko po --budget 20000000 --sm 14 --batas-laris 15',
      'ketoko po --date 2026-12-12 --overwrite',
    ],
  },
  {
    name: 'rfq',
    group: 'daily',
    summary: 'Export RFQ bersih siap kirim supplier + teks WA (02B_RFQ)',
    usage: 'ketoko rfq [opsi]',
    quickExample: 'ketoko rfq --wa',
    outputDir: 'output/02_po_rfq/',
    options: [
      { flag: '--supplier', value: '<Nama>', desc: 'Gabung semua item Y ke 1 file untuk supplier tertentu' },
      { flag: '--sisa', value: '', desc: 'Export hanya item sisa yang belum terpenuhi (estafet ke Sup 2)' },
      { flag: '--wa', value: '', desc: 'Sekalian buat file .txt siap copas ke WhatsApp' },
      { flag: '--wa-qty', value: '', desc: 'Sertakan angka qty (x5) pada teks WhatsApp' },
      { flag: '--wa-batch', value: '<N>', desc: 'Pecah teks WA per N baris (default: 30)' },
      { flag: '--reply', value: '<file.xlsx>', desc: 'Path manual file balasan supplier (opsional)' },
    ],
    examples: [
      'ketoko rfq --wa                         # pecah otomatis per Sup 1 + teks WA',
      'ketoko rfq --supplier GMT --wa          # gabung semua item Y ke GMT',
      'ketoko rfq --sisa --supplier BRADER --wa # estafet sisa order ke BRADER',
    ],
  },
  {
    name: 'supplier',
    group: 'adhoc',
    summary: 'Bandingkan broadcast list supplier vs Datasheet (04_Supplier + Alert Langka)',
    usage: 'ketoko supplier --name <Nama> [opsi]',
    quickExample: 'ketoko supplier --name GMT',
    outputDir: 'output/04_supplier/',
    options: [
      { flag: '--name', value: '<Nama>', desc: 'Nama supplier (mis. GMT, BRADER)' },
      { flag: '--input', value: '<file.txt>', desc: 'Path manual file broadcast WA (default: auto-deteksi di input/)' },
      { flag: '--export', value: '', desc: 'Export baris "Y" jadi 04B_Import_Ketoko_*.xlsx murni tanpa rumus' },
    ],
    examples: [
      'ketoko supplier --name GMT              # analisa barang baru & cek barang langka READY',
      'ketoko supplier --name GMT --export     # export item "Y" siap import Ketoko',
    ],
  },
  {
    name: 'langka',
    group: 'adhoc',
    summary: 'Catat & sinkronkan barang langka supplier ke _master/Barang_Langka.xlsx',
    usage: 'ketoko langka [opsi]',
    quickExample: 'ketoko langka',
    outputDir: '_master/Barang_Langka.xlsx',
    options: [
      { flag: '--txt', value: '<file.txt>', desc: 'Path manual copas chat WA kosong (default: input/Barang_Langka.txt)' },
      { flag: '--from-rfq', value: '', desc: 'Tarik otomatis sisa akhir kurang dari 02B_RFQ_SISA*.xlsx' },
      { flag: '--sync', value: '', desc: 'Sinkronisasi ulang Jual 90H/180H, Stok, Device & deteksi Ex-Laris' },
      { flag: '--add', value: '"<Nama>"', desc: 'Tambah cepat 1 item kosong langsung dari terminal' },
      { flag: '--supplier', value: '<Sup1,Sup2>', desc: 'Daftar supplier yang sudah ditanya' },
      { flag: '--qty', value: '<N>', desc: 'Qty sisa kurang (dipakai bersama --add)' },
      { flag: '--cutoff-year', value: '<YYYY>', desc: 'Batas tahun device tua/EOL tanpa buffer (default: 2020)' },
    ],
    examples: [
      'ketoko langka                                                  # proses input/Barang_Langka.txt & sync',
      'ketoko langka --from-rfq                                       # tarik sisa akhir estafet RFQ',
      'ketoko langka --add "LCD SAM A15 OLED" --supplier "GMT,BRADER" --qty 5',
      'ketoko langka --sync                                           # sync 90H/180H + deteksi Ex-Laris',
    ],
  },
  {
    name: 'top-sales',
    group: 'periodic',
    summary: 'Analisa item & tipe HP terlaris per kategori (05_Top_Sales)',
    usage: 'ketoko top-sales [opsi]',
    quickExample: 'ketoko top-sales',
    outputDir: 'output/05_analisa/',
    options: [
      { flag: '--top-tabs', value: '<N>', desc: 'Jumlah tab kategori terlaris (default: 5)' },
      { flag: '--master', value: '<file.xlsx>', desc: 'Path custom Datasheet_Master.xlsx' },
    ],
    examples: [
      'ketoko top-sales',
      'ketoko top-sales --top-tabs 8 --date 2026-12-12',
    ],
  },
  {
    name: 'audit',
    group: 'periodic',
    summary: 'Audit kesehatan katalog & kandidat STOP ORDER (06_Audit)',
    usage: 'ketoko audit [opsi]',
    quickExample: 'ketoko audit',
    outputDir: 'output/05_analisa/',
    options: [
      { flag: '--cutoff-year', value: '<YYYY>', desc: 'Batas tahun rilis HP kandidat STOP ORDER (default: 2019)' },
      { flag: '--master', value: '<file.xlsx>', desc: 'Path custom Datasheet_Master.xlsx' },
    ],
    examples: [
      'ketoko audit',
      'ketoko audit --cutoff-year 2019',
    ],
  },
  {
    name: 'devices',
    group: 'periodic',
    summary: 'Buat / sync _master/Device_Master.xlsx (tahun rilis & fase HP)',
    usage: 'ketoko devices [--overwrite]',
    quickExample: 'ketoko devices',
    outputDir: '_master/Device_Master.xlsx',
    options: [
      { flag: '--overwrite', value: '', desc: 'Timpa Device_Master.xlsx dengan seed terbaru' },
    ],
    examples: [
      'ketoko devices',
      'ketoko devices --overwrite',
    ],
  },
  {
    name: 'list',
    aliases: ['ls', 'help'],
    group: 'utility',
    summary: 'Tampilkan daftar seluruh perintah, fungsi & contoh cepat',
    usage: 'ketoko list  |  ketoko help [perintah]',
    quickExample: 'ketoko list',
    outputDir: '(tampil di terminal)',
    options: [],
    examples: [
      'ketoko list                     # lihat semua perintah ringkas (1 layar)',
      'ketoko help po                  # lihat detail opsi & contoh perintah po',
      'ketoko rfq --help               # sama dengan ketoko help rfq',
    ],
  },
  {
    name: 'completion',
    group: 'utility',
    summary: 'Cetak skrip Tab Autocomplete untuk Bash atau Zsh',
    usage: 'ketoko completion [bash|zsh]',
    quickExample: 'ketoko completion bash',
    outputDir: '(tampil di terminal)',
    options: [],
    examples: [
      'source <(ketoko completion bash) # aktifkan tab autocomplete di Bash',
      'source <(ketoko completion zsh)  # aktifkan tab autocomplete di Zsh',
    ],
  },
];

export function shouldUseColor() {
  if (process.env.NO_COLOR) return false;
  if (process.env.FORCE_COLOR) return true;
  return Boolean(process.stdout.isTTY);
}

function makeStyle(useColor) {
  if (!useColor) {
    return {
      bold: (s) => s,
      cyan: (s) => s,
      green: (s) => s,
      yellow: (s) => s,
      red: (s) => s,
      dim: (s) => s,
    };
  }
  return {
    bold: (s) => `\x1b[1m${s}\x1b[0m`,
    cyan: (s) => `\x1b[36m${s}\x1b[0m`,
    green: (s) => `\x1b[32m${s}\x1b[0m`,
    yellow: (s) => `\x1b[33m${s}\x1b[0m`,
    red: (s) => `\x1b[31m${s}\x1b[0m`,
    dim: (s) => `\x1b[90m${s}\x1b[0m`,
  };
}

export function findCommand(name) {
  const n = String(name || '').trim().toLowerCase();
  return COMMANDS.find((c) => c.name === n || (c.aliases && c.aliases.includes(n))) || null;
}

function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

export function suggestCommand(input) {
  const raw = String(input || '').trim().toLowerCase();
  if (!raw) return null;
  const candidates = [];
  for (const c of COMMANDS) {
    candidates.push(c.name);
    if (c.aliases) candidates.push(...c.aliases);
  }
  let best = null;
  let bestDist = Infinity;
  for (const cand of candidates) {
    if (cand.startsWith(raw) && raw.length >= 2) return cand;
    const d = levenshtein(raw, cand);
    if (d < bestDist) {
      bestDist = d;
      best = cand;
    }
  }
  return bestDist <= Math.max(2, Math.floor(raw.length / 2)) ? best : null;
}

export function renderCommandList({ useColor = shouldUseColor() } = {}) {
  const st = makeStyle(useColor);
  const lines = [];
  lines.push(`${st.bold('ketoko')} ${st.dim(`v${CLI_VERSION}`)} — CLI Operasional Harian Ketoko Purchasing Intelligence`);
  lines.push(st.dim('Jalan dari folder mana saja tanpa cd. Ketik "ketoko help <perintah>" untuk detail opsi.'));
  lines.push('');

  for (const grp of COMMAND_GROUPS) {
    const items = COMMANDS.filter((c) => c.group === grp.id);
    if (items.length === 0) continue;
    lines.push(st.bold(st.yellow(grp.title)));
    for (const c of items) {
      const cmdLabel = st.cyan(c.name.padEnd(12));
      const summary = c.summary.padEnd(56);
      const ex = st.dim(c.quickExample);
      lines.push(`  ${cmdLabel} ${summary} ${ex}`);
    }
    lines.push('');
  }

  lines.push(st.bold('OPSI UMUM (Berlaku di hampir semua perintah)'));
  for (const opt of GLOBAL_OPTIONS) {
    const flagStr = `${opt.flag}${opt.value ? ' ' + opt.value : ''}`.padEnd(22);
    lines.push(`  ${st.green(flagStr)} ${opt.desc}`);
  }
  lines.push('');
  lines.push(st.dim('Tip: ketik "ketoko status" untuk cek kesiapan file input hari ini, atau "ketoko <perintah> --help" untuk contoh lengkap.'));
  return lines.join('\n');
}

export function renderCommandHelp(cmdName, { useColor = shouldUseColor() } = {}) {
  const cmd = findCommand(cmdName);
  if (!cmd) return null;
  const st = makeStyle(useColor);
  const lines = [];
  lines.push(`${st.bold(st.cyan(`ketoko ${cmd.name}`))} — ${cmd.summary}`);
  lines.push('');
  lines.push(`${st.bold('Pemakaian:')}  ${cmd.usage}`);
  lines.push(`${st.bold('Output   :')}  ${cmd.outputDir}`);
  lines.push('');

  if (cmd.options && cmd.options.length > 0) {
    lines.push(st.bold('Opsi Khusus:'));
    for (const opt of cmd.options) {
      const f = `${opt.flag}${opt.value ? ' ' + opt.value : ''}`.padEnd(26);
      lines.push(`  ${st.green(f)} ${opt.desc}`);
    }
    lines.push('');
  }

  lines.push(st.bold('Opsi Umum:'));
  for (const opt of GLOBAL_OPTIONS) {
    const f = `${opt.flag}${opt.value ? ' ' + opt.value : ''}`.padEnd(26);
    lines.push(`  ${st.dim(f)} ${opt.desc}`);
  }
  lines.push('');

  if (cmd.examples && cmd.examples.length > 0) {
    lines.push(st.bold('Contoh:'));
    for (const ex of cmd.examples) {
      lines.push(`  ${st.cyan(ex)}`);
    }
  }
  return lines.join('\n');
}

export function renderCompletionScript(shell = 'bash') {
  const cmdNames = COMMANDS.flatMap((c) => [c.name, ...(c.aliases || [])]).join(' ');
  const globalFlags = GLOBAL_OPTIONS.map((o) => o.flag).join(' ');
  const cases = COMMANDS.map((c) => {
    const flags = [...(c.options || []).map((o) => o.flag), ...GLOBAL_OPTIONS.map((o) => o.flag)];
    const uniqueFlags = [...new Set(flags)].join(' ');
    return `      ${c.name}) COMPREPLY=( $(compgen -W "${uniqueFlags}" -- "$cur") ) ;;`;
  }).join('\n');

  if (shell === 'zsh') {
    return `#compdef ketoko
# Tambahkan ke ~/.zshrc:  source <(ketoko completion zsh)
autoload -U +X bashcompinit && bashcompinit
${renderCompletionScript('bash')}`;
  }

  return `# Ketoko CLI Bash Completion — tambahkan ke ~/.bashrc:  source <(ketoko completion bash)
_ketoko_completions() {
  local cur prev cmd
  COMPREPLY=()
  cur="\${COMP_WORDS[COMP_CWORD]}"
  prev="\${COMP_WORDS[COMP_CWORD-1]}"
  cmd="\${COMP_WORDS[1]}"

  if [[ \${COMP_CWORD} -eq 1 ]]; then
    COMPREPLY=( $(compgen -W "${cmdNames} --version --help" -- "$cur") )
    return 0
  fi

  if [[ "$cmd" == "help" ]]; then
    COMPREPLY=( $(compgen -W "${cmdNames}" -- "$cur") )
    return 0
  fi

  case "$cmd" in
${cases}
    *) COMPREPLY=( $(compgen -W "${globalFlags}" -- "$cur") ) ;;
  esac
}
complete -F _ketoko_completions ketoko
`;
}

export async function runStatus(dateStr = getLocalDateStr(), { useColor = shouldUseColor() } = {}) {
  const st = makeStyle(useColor);
  const paths = resolveDayPaths(dateStr);
  const lines = [];

  lines.push(`${st.bold('KETOKO STATUS')} — Tanggal: ${st.cyan(paths.dateStr)}`);
  lines.push(`${st.dim('Input  :')} ${paths.inputDir}`);
  lines.push(`${st.dim('Output :')} ${paths.outputDir}`);
  lines.push('');

  const okTag = st.green('[OK]');
  const warnTag = st.yellow('[OPSIONAL]');
  const missTag = st.red('[KURANG]');

  if (!fs.existsSync(paths.inputDir)) {
    lines.push(`${missTag} Folder input belum ada. Jalankan: ${st.cyan(`ketoko init ${paths.dateStr}`)}`);
    return lines.join('\n');
  }

  const xlsxFiles = fs
    .readdirSync(paths.inputDir)
    .filter((f) => f.toLowerCase().endsWith('.xlsx') && !f.startsWith('.~lock.') && !f.startsWith('~$'))
    .map((f) => ({ name: f, path: path.join(paths.inputDir, f) }));

  // Deteksi 4 cabang PO Khusus Grup
  const branchesFound = new Set();
  for (const f of xlsxFiles.filter((e) => /po\s+khusus\s+grup/i.test(e.name))) {
    try {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.readFile(f.path);
      const ws = wb.worksheets[0];
      const br = String(ws?.getRow(2)?.getCell(1)?.value || '').trim().toUpperCase();
      if (['TSBJ', 'TSBS', 'TSSR', 'UTM'].includes(br)) branchesFound.add(br);
    } catch {
      // ignore unreadable file
    }
  }
  const missingBranches = ['TSBJ', 'TSBS', 'TSSR', 'UTM'].filter((b) => !branchesFound.has(b));
  const tsgd = xlsxFiles.find((e) => /stok\s+ready\s+gudang\s+tsgd/i.test(e.name));
  const outPo = xlsxFiles.find((e) => /outstanding\s+po|pesanan\s+pembelian/i.test(e.name));
  const { salesFile, sales180File, returFile } = await detectSalesAndReturFiles(paths.inputDir, paths.dateStr);
  const masterPath = resolveDatasheetMaster({ inputDir: paths.inputDir });
  const deviceMasterPath = resolveDeviceMasterPath();
  const langkaMasterPath = resolveBarangLangkaPath();
  const langkaTxt = fs
    .readdirSync(paths.inputDir)
    .find((f) => f.toLowerCase().endsWith('.txt') && /(barang[\s_-]*langka|kosong[\s_-]*supplier|oos[\s_-]*supplier)/i.test(f));

  lines.push(st.bold('1. KESIAPAN FILE INPUT'));
  if (missingBranches.length === 0) {
    lines.push(`  ${okTag} PO Khusus Grup     : Lengkap 4/4 cabang (TSBJ, TSBS, TSSR, UTM)`);
  } else {
    lines.push(`  ${missTag} PO Khusus Grup     : ${branchesFound.size}/4 cabang (kurang: ${missingBranches.join(', ')})`);
  }
  lines.push(
    tsgd
      ? `  ${okTag} Stok Ready TSGD    : ${tsgd.name}`
      : `  ${missTag} Stok Ready TSGD    : Belum ada di input/`
  );
  lines.push(
    salesFile
      ? `  ${okTag} Laporan Jual 90H   : ${salesFile.name} ${st.dim(`(${evaluatePeriodGuard(salesFile.periodeText, 90, paths.dateStr).label})`)}`
      : `  ${warnTag} Laporan Jual 90H   : Belum ada (PO/Transfer fallback ke Mutasi)`
  );
  if (sales180File) {
    lines.push(`  ${okTag} Laporan Jual 180H  : ${sales180File.name} ${st.dim('(Deteksi Ex-Laris aktif)')}`);
  }
  lines.push(
    returFile
      ? `  ${okTag} Laporan Retur 90H  : ${returFile.name}`
      : `  ${warnTag} Laporan Retur 90H  : Belum ada (Retur dianggap 0)`
  );
  lines.push(
    outPo
      ? `  ${okTag} Outstanding PO     : ${outPo.name}`
      : `  ${warnTag} Outstanding PO     : Belum ada (PO Berjalan dianggap 0)`
  );
  lines.push(
    masterPath
      ? `  ${okTag} Datasheet Master   : ${path.basename(masterPath)}`
      : `  ${warnTag} Datasheet Master   : Tidak ditemukan`
  );
  lines.push(
    deviceMasterPath
      ? `  ${okTag} Device Master      : ${path.basename(deviceMasterPath)}`
      : `  ${warnTag} Device Master      : Tidak ditemukan`
  );
  lines.push(
    fs.existsSync(langkaMasterPath)
      ? `  ${okTag} Barang Langka      : ${path.basename(langkaMasterPath)}${langkaTxt ? ` (+ input: ${langkaTxt})` : ''}`
      : `  ${warnTag} Barang Langka      : Belum dibuat${langkaTxt ? ` (input siap: ${langkaTxt} -> jalankan "ketoko langka")` : ''}`
  );

  lines.push('');
  lines.push(st.bold('2. OUTPUT TERSEDIA HARI INI'));
  const subdirKeys = [
    ['01_transfer', paths.outputDirs.transfer],
    ['02_po_rfq', paths.outputDirs.po],
    ['03_lost_sales', paths.outputDirs.lostSales],
    ['04_supplier', paths.outputDirs.supplier],
    ['05_analisa', paths.outputDirs.analisa],
  ];
  let anyOutput = false;
  for (const [label, dir] of subdirKeys) {
    if (!fs.existsSync(dir)) continue;
    const files = fs
      .readdirSync(dir)
      .filter((f) => !f.startsWith('.~lock.') && !f.startsWith('~$'))
      .sort();
    if (files.length > 0) {
      anyOutput = true;
      lines.push(`  ${st.cyan(label.padEnd(15))} : ${files.join(', ')}`);
    }
  }
  if (!anyOutput) {
    lines.push(st.dim('  (Belum ada output di-generate untuk tanggal ini)'));
  }

  return lines.join('\n');
}
