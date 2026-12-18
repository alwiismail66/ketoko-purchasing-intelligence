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
  resolveLostSalesBacklogPath,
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

/**
 * Single Source of Truth katalog file input & laporan Ketoko POS.
 * Dipakai bersama oleh `ketoko help <perintah>` dan `ketoko input`.
 */
export const INPUT_CATALOG = {
  po_grup: {
    group: 'wajib',
    name: 'PO Khusus Grup (90 Hari -> SM 9 Hari)  [4 file: TSBJ, TSBS, TSSR, UTM]',
    source: 'Ketoko: Laporan Mutasi Item (/menulapmutasiitem)',
    filter: 'Rolling 90H, 1 file per gudang, WAJIB centang "Tampil stok Nol"',
    usedBy: 'transfer, po',
  },
  stok_tsgd: {
    group: 'wajib',
    name: 'Stok Ready Gudang TSGD (Flat Picking Transfer)  [1 file]',
    source: 'Ketoko: Laporan Mutasi Item (/menulapmutasiitem)',
    filter: 'Periode 1 hari (hari ini), Gudang TSGD, JANGAN centang "Tampil stok Nol"',
    usedBy: 'transfer, po, lost-sales, langka',
  },
  jual_90h: {
    group: 'disarankan',
    name: 'Laporan Jual Per Item Per Gudang (90H -> keluar sbg Invoice*.xlsx)',
    source: 'Ketoko: Laporan Penjualan Per Item (scroll ke bawah — bukan yang biasa!)',
    filter: 'Rolling 90H, Gudang "-- Semua Gudang --" (aktif Mode Net Sales)',
    usedBy: 'transfer, po, top-sales, langka',
  },
  retur_90h: {
    group: 'disarankan',
    name: 'Laporan Retur Jual Per Item (90H -> keluar sbg Invoice*.xlsx)',
    source: 'Ketoko: Laporan Retur Penjualan per Item (urutan paling atas)',
    filter: 'Rolling 90H, Gudang "-- Semua Gudang --" (pengurang retur)',
    usedBy: 'po, top-sales, langka',
  },
  outstanding_po: {
    group: 'disarankan',
    name: 'Outstanding PO Flat Excel (Pesanan Pembelian)  [1 file]',
    source: 'Ketoko: Laporan Pesanan Pembelian (/menulappesananpembelian)',
    filter: 'Status Diterima: Belum / Sebagian (cegah beli dobel)',
    usedBy: 'po, lost-sales',
  },
  po_nongrup: {
    group: 'opsional',
    name: 'PO Khusus NonGrup (90 Hari -> SM 9 Hari)  [maks 4 file]',
    source: 'Ketoko: Laporan Mutasi Item (/menulapmutasiitem)',
    filter: 'Rolling 90H, per gudang TSBJ..UTM (bila ada item tanpa grup)',
    usedBy: 'po',
  },
  jual_180h: {
    group: 'opsional',
    name: 'Laporan Jual Per Item Per Gudang (180H -> beri kata "180" di nama / rentang ~180H)',
    source: 'Ketoko: Laporan Penjualan Per Item (cukup export sesekali / bulanan)',
    filter: 'Rolling 180H, Semua Gudang (deteksi otomatis barang EX-LARIS kosong lama)',
    usedBy: 'langka',
  },
  datasheet: {
    group: 'opsional',
    name: 'Datasheet-O-*.xlsx / _master/Datasheet_Master.xlsx',
    source: 'Ketoko: Daftar Item (/listitem) -> Export Excel (saat ada SKU baru / edit Rak)',
    filter: 'Taruh di _master/ atau input/ (otomatis pilih versi paling baru)',
    usedBy: 'semua perintah',
  },
  device_master: {
    group: 'opsional',
    name: '_master/Device_Master.xlsx  (dibuat lewat "ketoko devices")',
    source: 'Master lokal Tahun Rilis & Fase HP (otomatis fallback ke seed repo)',
    filter: 'Bisa diedit manual untuk tambah tipe HP baru / override fase',
    usedBy: 'po, supplier, langka, audit',
  },
  barang_langka_master: {
    group: 'opsional',
    name: '_master/Barang_Langka.xlsx  (dibuat lewat "ketoko langka")',
    source: 'Buku catatan pusat barang langka supplier lintas-hari',
    filter: 'Otomatis dibaca "po" (advisory & EX-LARIS) dan "supplier" (alert READY)',
    usedBy: 'po, supplier, langka',
  },
  po_induk: {
    group: 'wajib',
    name: 'output/02_po_rfq/02_PO_<tgl>.xlsx  (sudah ditandai "Y" & di-Save)',
    source: 'Hasil perintah "ketoko po" setelah Anda pilih item & isi Sup 1',
    filter: 'Tandai "Y" di Sheet 1, atur Qty Beli & Sup 1 di Sheet 3, lalu Save',
    usedBy: 'rfq',
  },
  rfq_reply: {
    group: 'opsional',
    name: 'Balasan RFQ Supplier (*RFQ*.xlsx / *Balasan*.xlsx di input/)',
    source: 'File Excel RFQ yang sudah diisi kolom Qty Tersedia oleh supplier',
    filter: 'Taruh di input/, lalu jalankan "ketoko rfq --sisa" untuk estafet ke Sup 2',
    usedBy: 'rfq --sisa, langka --from-rfq',
  },
  lost_sales_json: {
    group: 'wajib',
    name: 'File JSON hasil ekstraksi Lost Sales WA (--input <file.json>)',
    source: 'Chat WA cabang (Lost_Sales.txt / Lost_Sales.pdf di input/)',
    filter: 'Proses 1x sebelum "ketoko po" (otomatis dibaca PO rolling 14 hari)',
    usedBy: 'lost-sales',
  },
  lost_sales_xlsx: {
    group: 'opsional',
    name: 'output/03_lost_sales/03_Lost_Sales_*.xlsx  (auto rolling 14 hari)',
    source: 'Hasil perintah "ketoko lost-sales" dalam 14 hari terakhir',
    filter: 'Otomatis terdeteksi lintas folder tanggal tanpa perlu copas',
    usedBy: 'po, supplier, langka',
  },
  supplier_txt: {
    group: 'wajib',
    name: 'Broadcast WA Supplier (Supplier_<Nama>.txt di input/)',
    source: 'Copy-paste daftar barang masuk dari WA supplier',
    filter: 'Bisa 1 atau beberapa file untuk supplier yang sama di input/',
    usedBy: 'supplier',
  },
  barang_langka_txt: {
    group: 'opsional',
    name: 'input/Barang_Langka.txt  (atau Kosong_Supplier.txt)',
    source: 'Copas chat WA barang yang masih kosong sampai supplier terakhir',
    filter: 'Format bebas WA atau "Nama Barang | Sup1, Sup2 | kurang 5" (atau pakai --add / --from-rfq)',
    usedBy: 'langka',
  },
};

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
    inputs: [
      { id: 'po_grup', level: 'wajib' },
      { id: 'stok_tsgd', level: 'wajib' },
      { id: 'jual_90h', level: 'disarankan' },
      { id: 'datasheet', level: 'opsional' },
    ],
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
    summary: 'Analisa Lost Sales WA + update _master/Lost_Sales_Backlog.xlsx',
    usage: 'ketoko lost-sales --input <file.json> [opsi]  |  ketoko lost-sales --sync',
    quickExample: 'ketoko lost-sales --input lost_sales.json',
    outputDir: 'output/03_lost_sales/ & _master/Lost_Sales_Backlog.xlsx',
    inputs: [
      { id: 'lost_sales_json', level: 'wajib' },
      { id: 'stok_tsgd', level: 'disarankan' },
      { id: 'po_grup', level: 'disarankan' },
      { id: 'outstanding_po', level: 'opsional' },
      { id: 'jual_90h', level: 'opsional' },
      { id: 'barang_langka_master', level: 'opsional' },
      { id: 'datasheet', level: 'opsional' },
    ],
    options: [
      { flag: '--input', value: '<file.json>', desc: 'File JSON hasil ekstraksi Lost Sales WA' },
      { flag: '--sync', value: '', desc: 'Refresh status backlog (Auto-Close cabang ready / Siap Transfer / Jual 90H)' },
      { flag: '--date', value: 'YYYY-MM-DD', desc: 'Tanggal operasional' },
    ],
    examples: [
      'ketoko lost-sales --input lost_sales.json',
      'ketoko lost-sales --sync                     # update Auto-Close cabang ready tanpa input baru',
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
    inputs: [
      { id: 'po_grup', level: 'wajib' },
      { id: 'stok_tsgd', level: 'wajib' },
      { id: 'jual_90h', level: 'disarankan' },
      { id: 'retur_90h', level: 'disarankan' },
      { id: 'outstanding_po', level: 'disarankan' },
      { id: 'po_nongrup', level: 'opsional' },
      { id: 'lost_sales_xlsx', level: 'opsional' },
      { id: 'barang_langka_master', level: 'opsional' },
      { id: 'datasheet', level: 'opsional' },
    ],
    options: [
      { flag: '--budget', value: '<Rp>', desc: 'Set pagu budget awal di Sheet 1 (default: 3000000)' },
      { flag: '--sm-fast', value: '<hari>', desc: 'Target hari cover untuk Kelas Gerak FAST (default: 14)' },
      { flag: '--sm-med', value: '<hari>', desc: 'Target hari cover untuk Kelas Gerak MEDIUM (default: 9)' },
      { flag: '--sm-slow', value: '<hari>', desc: 'Target hari cover untuk Kelas Gerak SLOW (default: 5)' },
      { flag: '--sm', value: '<hari>', desc: 'Shortcut ubah target hari MEDIUM (default: 9)' },
      { flag: '--periode', value: '<hari>', desc: 'Rentang hari data penjualan (default: 90)' },
      { flag: '--batas-laris', value: '<qty>', desc: 'Ambang minimal qty keluar untuk kategori LARIS (default: 10)' },
      { flag: '--lost-sales-days', value: '<hari>', desc: 'Window rolling hari untuk baca 03_Lost_Sales (default: 14)' },
      { flag: '--master', value: '<file.xlsx>', desc: 'Path custom Datasheet_Master.xlsx' },
    ],
    examples: [
      'ketoko po --budget 10000000',
      'ketoko po --budget 15000000 --sm-fast 21 --sm-med 9 --sm-slow 5',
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
    inputs: [
      { id: 'po_induk', level: 'wajib' },
      { id: 'rfq_reply', level: 'opsional' },
    ],
    options: [
      { flag: '--supplier', value: '<Nama>', desc: 'Gabung semua item Y ke 1 file untuk supplier tertentu' },
      { flag: '--sisa', value: '', desc: 'Export hanya item sisa yang belum terpenuhi (estafet ke Sup 2)' },
      { flag: '--wa', value: '', desc: 'Sekalian buat file .txt siap copas ke WhatsApp' },
      { flag: '--wa-qty', value: '', desc: 'Sertakan angka qty (x5) pada teks WhatsApp' },
      { flag: '--wa-batch', value: '<N>', desc: 'Pecah teks WA per N baris (default: 30; isi 0 untuk gabung 1 bagian penuh)' },
      { flag: '--reply', value: '<file.xlsx>', desc: 'Path manual file balasan supplier (opsional)' },
    ],
    examples: [
      'ketoko rfq --wa                         # pecah otomatis per Sup 1 + teks WA',
      'ketoko rfq --wa-qty --wa-batch 0        # teks WA + qty digabung 1 bagian penuh',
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
    inputs: [
      { id: 'supplier_txt', level: 'wajib' },
      { id: 'datasheet', level: 'disarankan' },
      { id: 'barang_langka_master', level: 'opsional' },
      { id: 'lost_sales_xlsx', level: 'opsional' },
    ],
    options: [
      { flag: '--name', value: '<Nama>', desc: 'Nama supplier (mis. GMT, BRADER)' },
      { flag: '--input', value: '<file.txt>', desc: 'Path manual file broadcast WA (default: auto-deteksi di input/)' },
      { flag: '--input-json', value: '<file.json>', desc: 'Jalur [AI -> CLI] fail-closed untuk gambar/PDF/teks acak' },
      { flag: '--export', value: '', desc: 'Export baris "Y" jadi 04B_Import_Ketoko_*.xlsx murni tanpa rumus' },
      { flag: '--from-master', value: '', desc: 'Dipakai bersama --export untuk cetak file import murni dari _master/Katalog_Item_Baru.xlsx (sesuai Preview_Import_Ketoko)' },
    ],
    examples: [
      'ketoko supplier --name GMT              # analisa barang baru, auto-sync Katalog_Item_Baru & cek langka READY',
      'ketoko supplier --name GMT --export     # export item "Y" dari 04_Supplier siap import Ketoko',
      'ketoko supplier --export --from-master  # setelah cek Preview_Import_Ketoko di _master/Katalog_Item_Baru.xlsx -> cetak 04B_Import_Ketoko',
    ],
  },
  {
    name: 'langka',
    group: 'adhoc',
    summary: 'Catat & sinkronkan barang langka supplier ke _master/Barang_Langka.xlsx',
    usage: 'ketoko langka [opsi]',
    quickExample: 'ketoko langka',
    outputDir: '_master/Barang_Langka.xlsx',
    inputs: [
      { id: 'barang_langka_txt', level: 'disarankan' },
      { id: 'rfq_reply', level: 'opsional' },
      { id: 'jual_90h', level: 'disarankan' },
      { id: 'jual_180h', level: 'opsional' },
      { id: 'stok_tsgd', level: 'opsional' },
      { id: 'lost_sales_xlsx', level: 'opsional' },
      { id: 'datasheet', level: 'opsional' },
      { id: 'device_master', level: 'opsional' },
    ],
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
    inputs: [
      { id: 'jual_90h', level: 'wajib' },
      { id: 'retur_90h', level: 'disarankan' },
      { id: 'datasheet', level: 'disarankan' },
    ],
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
    inputs: [
      { id: 'datasheet', level: 'wajib' },
      { id: 'device_master', level: 'disarankan' },
      { id: 'jual_90h', level: 'opsional' },
    ],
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
    name: 'alur',
    aliases: ['workflow', 'sop', 'panduan'],
    group: 'utility',
    summary: 'Tampilkan panduan alur kerja harian anti-kerja 2x (ringkas)',
    usage: 'ketoko alur',
    quickExample: 'ketoko alur',
    outputDir: '(tampil di terminal)',
    options: [],
    examples: [
      'ketoko alur                     # lihat urutan kerja pagi, ad-hoc & mingguan',
    ],
  },
  {
    name: 'input',
    aliases: ['inputs', 'laporan'],
    group: 'utility',
    summary: 'Checklist lengkap laporan Ketoko POS & filter wajib export pagi',
    usage: 'ketoko input',
    quickExample: 'ketoko input',
    outputDir: '(tampil di terminal)',
    options: [],
    examples: [
      'ketoko input                    # lihat nama template persis & filter di Ketoko POS',
    ],
  },
  {
    name: 'prompt',
    aliases: ['prompts', 'ai'],
    group: 'utility',
    summary: 'Generate prompt AI siap copas (auto tanggal/supplier + --copy)',
    usage: 'ketoko prompt [lost-sales|supplier|langka] [--date YYYY-MM-DD] [--name Sup] [--copy]',
    quickExample: 'ketoko prompt lost-sales --copy',
    outputDir: '(tampil di terminal / clipboard)',
    options: [
      { flag: '--date', value: 'YYYY-MM-DD', desc: 'Isi tanggal tertentu (default: otomatis hari ini)' },
      { flag: '--name', value: '<Supplier>', desc: 'Isi nama supplier (default: auto-deteksi dari input/)' },
      { flag: '--copy', value: '', desc: 'Langsung salin teks prompt bersih ke clipboard (tinggal Ctrl+V)' },
      { flag: '--raw', value: '', desc: 'Cetak teks prompt murni tanpa judul/hiasan' },
    ],
    examples: [
      'ketoko prompt                              # lihat semua prompt dengan tanggal hari ini',
      'ketoko prompt lost-sales --copy            # salin prompt Lost Sales hari ini ke clipboard',
      'ketoko prompt supplier --name GMT --copy   # salin prompt review supplier GMT ke clipboard',
      'ketoko prompt langka --copy                # salin prompt ekstraksi Barang Langka ke clipboard',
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
  lines.push(st.dim('Tip: ketik "ketoko alur" untuk urutan kerja harian, "ketoko input" untuk daftar export Ketoko, atau "ketoko help <perintah>".'));
  return lines.join('\n');
}

export function renderCommandHelp(cmdName, { useColor = shouldUseColor() } = {}) {
  const raw = String(cmdName || '').trim().toLowerCase();
  if (['alur', 'workflow', 'sop', 'panduan'].includes(raw)) {
    return renderAlurGuide({ useColor });
  }
  if (['input', 'inputs', 'laporan'].includes(raw)) {
    return renderInputCatalog({ useColor });
  }
  if (['prompt', 'prompts', 'ai'].includes(raw)) {
    return renderPromptTemplates('', { useColor });
  }

  const cmd = findCommand(cmdName);
  if (!cmd) return null;
  const st = makeStyle(useColor);
  const lines = [];
  lines.push(`${st.bold(st.cyan(`ketoko ${cmd.name}`))} — ${cmd.summary}`);
  lines.push('');
  lines.push(`${st.bold('Pemakaian:')}  ${cmd.usage}`);
  lines.push(`${st.bold('Output   :')}  ${cmd.outputDir}`);
  lines.push('');

  if (cmd.inputs && cmd.inputs.length > 0) {
    lines.push(st.bold('File Input & Laporan Ketoko (taruh di <tgl>/input/ kecuali _master/):'));
    for (const ref of cmd.inputs) {
      const meta = INPUT_CATALOG[ref.id];
      if (!meta) continue;
      const badge =
        ref.level === 'wajib'
          ? st.red('[WAJIB]     ')
          : ref.level === 'disarankan'
            ? st.yellow('[DISARANKAN]')
            : st.dim('[OPSIONAL]  ');
      lines.push(`  ${badge} ${st.bold(meta.name)}`);
      lines.push(`               ${st.dim(`Sumber: ${meta.source} | ${meta.filter}`)}`);
    }
    lines.push('');
  }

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
  if (['lost-sales', 'supplier', 'langka'].includes(cmd.name)) {
    lines.push('');
    lines.push(st.dim(`Butuh bantuan AI di chat baru? Ketik: ketoko prompt ${cmd.name}`));
  }
  return lines.join('\n');
}

export function renderAlurGuide({ useColor = shouldUseColor() } = {}) {
  const st = makeStyle(useColor);
  const cli = st.green('[CLI]         ');
  const aiCli = st.yellow('[AI -> CLI]   ');
  const cliOpt = st.cyan('[CLI | AI Ops]');
  const lines = [];
  lines.push(`${st.bold('ALUR KERJA HARIAN KETOKO OPS')} ${st.dim('(Anti Kerja 2x — 1x Snapshot Pagi)')}`);
  lines.push(st.dim('Legenda: [CLI] = langsung di terminal | [AI -> CLI] = buka Antigravity dulu | [CLI | AI Ops] = CLI cukup, AI opsional'));
  lines.push('');

  lines.push(st.bold(st.yellow('1. PAGI HARI (Urutan Wajib)')));
  lines.push(`  0. ${st.dim('[MANUAL]      ')} ${st.bold('Rapikan Ketoko dulu')}      ${st.dim('Input Pembelian (barang datang) & PO deal agar stok akurat')}`);
  lines.push(`  1. ${cli} ${st.cyan('ketoko init')}              ${st.dim('Buat folder hari ini -> export laporan Ketoko 1x ke input/')}`);
  lines.push(`  2. ${cli} ${st.cyan('ketoko status')}            ${st.dim('Pastikan file wajib sudah [OK] semua sebelum jalan')}`);
  lines.push(`  3. ${cli} ${st.cyan('ketoko transfer')}          ${st.dim('Cetak Sheet 2 Picking Gudang untuk tim gudang')}`);
  lines.push(`  4. ${aiCli} ${st.cyan('ketoko lost-sales ...')}    ${st.dim('Ada WA/PDF cabang? Pakai "ketoko prompt lost-sales" -> auto-sync backlog')}`);
  lines.push(`                    ${st.cyan('ketoko lost-sales --sync')} ${st.dim('(Tanpa WA baru: cukup refresh Auto-Close cabang ready)')}`);
  lines.push(`  5. ${cli} ${st.cyan('ketoko po --budget <Rp>')}  ${st.dim('Buka 02_PO -> tandai "Y", atur Qty Beli & Sup 1 -> Save')}`);
  lines.push(`  6. ${cli} ${st.cyan('ketoko rfq --wa')}          ${st.dim('Kirim RFQ ke Sup 1. Ada balasan? ->')} ${st.cyan('ketoko rfq --sisa --wa')}`);
  lines.push('');

  lines.push(st.bold(st.yellow('2. AKHIR ESTAFET & KAPAN SAJA (Ad-hoc)')));
  lines.push(`  •  ${cliOpt} ${st.cyan('ketoko langka')}            ${st.dim('Sampai Sup terakhir masih kosong? Copas WA ke input/Barang_Langka.txt')}`);
  lines.push(`                    ${st.dim('(atau "ketoko langka --from-rfq" / "--add ...") -> simpan ke _master/')}`);
  lines.push(`  •  ${cliOpt} ${st.cyan('ketoko supplier --name X')} ${st.dim('Cek barang baru + alert Langka/LS READY. Butuh review pilih Y? "ketoko prompt supplier"')}`);
  lines.push(`                    ${st.cyan('ketoko supplier --name X --export')} ${st.dim('(Setelah tandai "Y" -> file siap upload Ketoko)')}`);
  lines.push('');

  lines.push(st.bold(st.yellow('3. MINGGUAN / BULANAN')));
  lines.push(`  •  ${cli} ${st.cyan('ketoko top-sales')}         ${st.dim('Analisa item & tipe HP terlaris per kategori')}`);
  lines.push(`  •  ${cli} ${st.cyan('ketoko audit')}             ${st.dim('Audit katalog & kandidat STOP ORDER untuk HP tua')}`);
  lines.push(`  •  ${cli} ${st.cyan('ketoko langka --sync')}     ${st.dim('(+ opsional Laporan Jual 180H) Deteksi barang EX-LARIS kosong lama')}`);
  lines.push('');

  lines.push(st.dim('Pintasan: "ketoko input" (checklist export Ketoko) | "ketoko prompt" (prompt siap copas AI) | "ketoko help <cmd>"'));
  return lines.join('\n');
}

export function buildPromptBlocks({ dateStr = getLocalDateStr(), supplierName = '' } = {}) {
  const paths = resolveDayPaths(dateStr);
  const inputRel = `~/Downloads/Ketoko_Ops/${paths.dateStr}/input/`;

  // Auto-deteksi nama supplier & file Lost Sales di folder input hari itu (jika sudah ada)
  let detectedSupplier = String(supplierName || '').trim();
  let detectedLsFiles = [];
  if (fs.existsSync(paths.inputDir)) {
    const files = fs.readdirSync(paths.inputDir).filter((f) => !f.startsWith('.~lock.') && !f.startsWith('~$'));
    if (!detectedSupplier) {
      const supFile = files.find((f) => /^supplier[_\s-]+([A-Za-z0-9_-]+)/i.test(f) && f.toLowerCase().endsWith('.txt'));
      if (supFile) {
        const m = supFile.match(/^supplier[_\s-]+([A-Za-z0-9_-]+)/i);
        if (m) detectedSupplier = m[1].toUpperCase();
      }
    }
    detectedLsFiles = files.filter((f) => /lost[\s_-]*sales/i.test(f));
  }

  const supLabel = detectedSupplier || '<NAMA_SUPPLIER>';
  const lsFileHint = detectedLsFiles.length > 0 ? ` (file: ${detectedLsFiles.join(', ')})` : '';

  return [
    {
      key: 'lost-sales',
      title: '1. ANALISA LOST SALES WA/PDF  [AI -> CLI]',
      when: `Taruh file Lost_Sales.pdf / screenshot / Lost_Sales.txt di ${inputRel}, lalu copas ke chat baru Antigravity:`,
      prompt: `Proses Lost Sales tanggal ${paths.dateStr} dari ${inputRel}${lsFileHint} sesuai AGENTS.md §7 & SOP_Analisa_Lost_Sales_Excel.md. Ekstrak ke lost_sales.json sesuai schema baku (anti-duplikat kumulatif), lalu WAJIB jalankan \`ketoko lost-sales --input <json> --date ${paths.dateStr}\` agar 03_Lost_Sales & _master/Lost_Sales_Backlog.xlsx terupdate.`,
    },
    {
      key: 'supplier',
      title: '2. REVIEW BARANG BARU SUPPLIER UNTUK DATABASE  [CLI | AI Opsional]',
      when: `Taruh file Supplier_${supLabel}.txt di ${inputRel}, lalu copas ke chat baru Antigravity bila ingin dibantu pilih mana yang layak masuk DB:`,
      prompt: `Proses list supplier ${supLabel} tanggal ${paths.dateStr} dari ${inputRel} sesuai AGENTS.md §7 & docs/06-supplier-list-comparison-sop.md. Bila input berupa gambar/PDF/format acak, ekstrak dulu ke supplier_${supLabel.toLowerCase()}.json (schema: {supplier, records:[{category, item}]} lengkap dengan jenis part & kualitas) lalu WAJIB jalankan \`ketoko supplier --name ${supLabel} --date ${paths.dateStr}\` (atau \`--input-json <json>\`). Sajikan Laporan 5 Blok Eksekutif + Review Pasar Indonesia (0% asumsi, wajib bukti nyata) untuk kandidat WAJIB BELI & TES STOK agar saya tinggal isi "Y" & Qty Coba Beli.`,
    },
    {
      key: 'langka',
      title: '3. RAPIKAN CHAT/SCREENSHOT BARANG LANGKA SUPPLIER  [CLI | AI Opsional]',
      when: `Jika balasan WA supplier terakhir berupa screenshot gambar atau chat berantakan:`,
      prompt: `Ekstrak daftar barang yang MASIH KOSONG/KURANG sampai supplier terakhir dari gambar/chat ini ke ${inputRel}Barang_Langka.txt dengan format \`Nama Barang | Sup1, Sup2 | kurang N\`, lalu jalankan \`ketoko langka --date ${paths.dateStr}\` sesuai AGENTS.md §7.`,
    },
  ];
}

export function renderPromptTemplates(
  topic = '',
  { useColor = shouldUseColor(), dateStr = getLocalDateStr(), supplierName = '', raw = false } = {}
) {
  const st = makeStyle(useColor);
  const t = String(topic || '').trim().toLowerCase();
  const blocks = buildPromptBlocks({ dateStr, supplierName });
  const selected = t ? blocks.filter((b) => b.key === t || b.key.includes(t)) : blocks;
  const list = selected.length > 0 ? selected : blocks;

  if (raw) {
    return list.map((b) => b.prompt).join('\n\n');
  }

  const lines = [];
  lines.push(`${st.bold('PROMPT AI SIAP COPAS')} ${st.dim(`(Tanggal otomatis: ${dateStr} — konsisten lintas chat baru)`)}`);
  lines.push('');
  for (const b of list) {
    lines.push(st.bold(st.yellow(b.title)));
    lines.push(`  ${st.dim(b.when)}`);
    lines.push(`  ${st.cyan(b.prompt)}`);
    lines.push('');
  }
  lines.push(st.dim('Tip: tambahkan "--copy" (mis. "ketoko prompt lost-sales --copy") untuk langsung salin ke clipboard!'));
  return lines.join('\n');
}

export function renderInputCatalog({ useColor = shouldUseColor() } = {}) {
  const st = makeStyle(useColor);
  const lines = [];
  lines.push(`${st.bold('CHECKLIST EXPORT LAPORAN KETOKO POS & FILE INPUT')} ${st.dim('(Taruh di <tgl>/input/ tanpa perlu rename)')}`);
  lines.push('');

  const sections = [
    { key: 'wajib', title: 'WAJIB HARIAN (Untuk Transfer & PO)', badge: st.red('[WAJIB]') },
    { key: 'disarankan', title: 'SANGAT DISARANKAN (Akurasi Net Sales, Retur & Anti Beli Dobel)', badge: st.yellow('[DISARANKAN]') },
    { key: 'opsional', title: 'OPSIONAL / AD-HOC / MASTER', badge: st.dim('[OPSIONAL]') },
  ];

  // Hanya tampilkan file eksternal/export (bukan file internal hasil generate seperti po_induk / lost_sales_xlsx)
  const displayOrder = [
    'po_grup',
    'stok_tsgd',
    'jual_90h',
    'retur_90h',
    'outstanding_po',
    'po_nongrup',
    'jual_180h',
    'datasheet',
    'supplier_txt',
    'barang_langka_txt',
    'rfq_reply',
    'device_master',
    'barang_langka_master',
  ];

  for (const sec of sections) {
    const entries = displayOrder
      .map((id) => INPUT_CATALOG[id])
      .filter((m) => m && m.group === sec.key);
    if (entries.length === 0) continue;
    lines.push(st.bold(st.yellow(sec.title)));
    for (const m of entries) {
      lines.push(`  ${sec.badge} ${st.bold(m.name)}`);
      lines.push(`    Menu/Sumber : ${m.source}`);
      lines.push(`    Filter/Info : ${st.dim(m.filter)}  ${st.cyan(`(Dipakai: ${m.usedBy})`)}`);
    }
    lines.push('');
  }

  lines.push(st.dim('Tip: ketik "ketoko status" untuk cek file mana saja yang sudah masuk ke folder input/ hari ini.'));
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
  const lsBacklogPath = resolveLostSalesBacklogPath();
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
  lines.push(
    fs.existsSync(lsBacklogPath)
      ? `  ${okTag} Lost Sales Backlog : ${path.basename(lsBacklogPath)}`
      : `  ${warnTag} Lost Sales Backlog : Belum dibuat (otomatis dibuat saat "ketoko lost-sales")`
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
