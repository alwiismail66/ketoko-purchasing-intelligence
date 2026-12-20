# Changelog — Dokumentasi & Peta UI Ketoko

Semua perubahan versi aplikasi Ketoko, perubahan UI/UX, penambahan verifikasi laporan, atau pembaruan arsitektur dicatat di sini agar AI agent (Antigravity, Codex, dll.) mengetahui apakah dokumentasi masih mutakhir.

## [0.5.9] — 2026-12-17 (Research New Item Berbasis FSN, Sinyal Ready ke PO, Tes Stok Barang Baru & Buku Induk `_master/Katalog_Item_Baru.xlsx`)

- **Research New Item Berbasis FSN Lintas-Kategori (`scripts/compare-supplier-list.mjs`):**
  - Menggunakan langsung `classifyFsnPerCategory` dari `src/sales-reader.mjs` (*Single Source of Truth*) bersama `Lost_Sales_Backlog.xlsx` dan `Device_Master.xlsx` untuk memberi 4 label riset lugas pada Sheet 1 `Barang Baru`: **`WAJIB BELI`**, **`TES STOK`**, **`KATALOG SAJA`**, dan **`TUNDA`**, lengkap dengan kolom **`Bukti Internal`** (0% asumsi) dan **`Qty Coba Beli`**.
- **Buku Induk Lintas-Hari (`src/new-item-catalog.mjs`, `_master/Katalog_Item_Baru.xlsx`):**
  - *Auto-Sync* setiap `ketoko supplier` jalan, *Auto-Close* otomatis ke `Arsip_Selesai` (`SUDAH MASUK DB`) saat item sudah muncul di `Datasheet`, *Re-Evaluasi Otomatis* (alert **`NAIK KELAS`** saat item `TUNDA` lama menjadi `WAJIB BELI`/`TES STOK`), *Auto-Archive* >90 hari, plus dukungan **`ketoko supplier --export --from-master`**.
- **Koneksi `04_Supplier` → `02_PO`, `02C_INTERNAL`, & `ketoko rfq` (`src/supplier-signals.mjs`, `src/generate-po.mjs`, `src/generate-rfq.mjs`):**
  - Menambahkan sinyal **`Ready: <Supplier>`** pada `1_Hasil_PO_Grup` tanpa menggeser kolom rumus, serta menarik baris `Pilih (Y) = Y` + `Qty Coba Beli > 0` (baik dari `04_Supplier` hari ini maupun `_master/Katalog_Item_Baru.xlsx`) ke sheet terpisah **`7_Tes_Stok_Barang_Baru`** di `02_PO`, `02C_INTERNAL_Pengajuan_PO`, dan `ketoko rfq`.
- **Unit Test & SOP (`src/test-engine.mjs`, `src/cli-meta.mjs`, `docs/06-supplier-list-comparison-sop.md`, `AGENTS.md`):**
  - Menambahkan unit test `Katalog_Item_Baru` (**14/14** unit test engine lulus) dan mendokumentasikan aturan **Mode AI Review Berbasis Bukti (0% Asumsi)**.

## [0.5.8] — 2026-12-15 (Lost Sales Backlog Lintas-Hari + Auto-Close Per Cabang Ready & Perintah `ketoko alur` / `ketoko input`)

- **Buku Induk Lost Sales Backlog (`src/lost-sales-backlog.mjs`, `_master/Lost_Sales_Backlog.xlsx`):**
  - Mencegah item Lost Sales hilang dari radar setelah 14 hari dengan batas umur terpisah: **30 hari** untuk barang eksisting dan **90 hari** untuk `ITEM_BARU`.
  - Mendukung alur **4 Status Utama tanpa wajib `Outstanding PO`**: `Belum Order` → `Parsial (TSGD Kurang)` / `Siap Transfer` (langsung keluar dari radar beli `ketoko po` agar anti beli dobel) → **`Selesai` (*Auto-Close* per cabang begitu stok cabang peminta > 0 di `PO Khusus Grup`, atau ≥3 hari di `Siap Transfer`)**.
  - Multi-cabang aware: jika TSBJ & UTM sama-sama minta lalu baru UTM yang ready, UTM otomatis selesai sedangkan TSBJ tetap aktif sampai TSBJ juga ready.
  - Terintegrasi ke `ketoko lost-sales` (otomatis sync + opsi `--sync`), `ketoko po` (muat item aktif >14H), `ketoko supplier` (alert READY untuk backlog termasuk `ITEM_BARU` 90H + update `Info_Supplier_Ready`), `ketoko langka`, dan `ketoko status`.
- **CLI UX `ketoko alur`, `ketoko input`, & Metadata Laporan di `ketoko help <cmd>` (`src/cli-meta.mjs`):**
  - Menampilkan daftar file `[WAJIB]` / `[DISARANKAN]` / `[OPSIONAL]` lengkap dengan nama template persis Ketoko POS dan filter jebakan di setiap `ketoko help <perintah>`.

## [0.5.7] — 2026-12-14 (Fitur `ketoko langka`: Pencatatan Barang Langka Supplier, Deteksi Ex-Laris 180H & Integrasi `supplier` / `po`)

- **Engine & CLI Baru (`src/barang-langka.mjs`, `ketoko langka`):**
  - Menyimpan 1 buku catatan pusat lintas-hari di **`~/Downloads/Ketoko_Ops/_master/Barang_Langka.xlsx`** (2 sheet ramping: `Rekap_Barang_Langka` dengan dropdown validasi `Status_Langka` dan `Riwayat_Kosong`).
  - Mendukung 3 pintu input pasca-estafet supplier terakhir: copas chat WA (`input/Barang_Langka.txt`), tarik sisa akhir estafet RFQ (`--from-rfq`), dan input cepat CLI (`--add ... --supplier ... --qty ...`), plus sinkronisasi penuh (`--sync`) ke Penjualan 90H/180H, Lost Sales 14H, Stok TSGD, `Datasheet_Master.xlsx`, dan `Device_Master.xlsx`.
  - Mencatat pada level **`Group + Grade/Varian`** (`OLED`, `INCELL`, `ORI`, `OG`, `+FRAME`, `+IC`, dll.), mengunci **`Baseline_Jual_90H`** saat pertama kosong (anti *Stockout Death Spiral*), serta menerapkan **proteksi anti-*deadstock* device tua/EOL (`≤ 2020` → `Saran_Buffer_Qty = 0`)**.
- **Pemisahan Otomatis Laporan Jual 90H vs 180H (`src/sales-reader.mjs`):**
  - `detectSalesAndReturFiles` kini memisahkan otomatis file Laporan Jual `~180H` agar tidak bentrok dengan Laporan Jual `~90H` di `ketoko po`, sekaligus dibaca otomatis oleh `ketoko langka` untuk mendeteksi item **`EX-LARIS`**.
- **Integrasi `ketoko supplier` (`scripts/compare-supplier-list.mjs`):**
  - Mencocokkan broadcast list supplier terhadap `_master/Barang_Langka.xlsx` (memperhatikan kecocokan Grade/Varian), menampilkan alert READY di terminal, memperbarui `Info_Ready_Terbaru`, dan menghasilkan file terpisah **`04C_Ready_Langka_<Sup>_<tgl>.xlsx`** tanpa mengubah struktur SOP `04_Supplier_*`.
- **Integrasi `ketoko po` (`src/generate-po.mjs`):**
  - Menambahkan 2 kolom *advisory* visible (`W: Status Langka` & `X: Saran Buffer`) tanpa menggeser formula `A..V` maupun `3_Kerja_PO_Estafet`, serta menarik kembali item **`EX-LARIS`** ber-device aktif ke kelompok prioritas PO.
- **CLI & Uji Otomatis (`scripts/ketoko`, `src/cli-meta.mjs`, `src/test-engine.mjs`, `docs/09-ketoko-ops-daily-workflow.md`):**
  - Menambahkan `ketoko langka` ke daftar perintah, bantuan, autocomplete, dan `ketoko status`, serta lulus **11/11** unit test engine.

## [0.5.6] — 2026-12-10 (Analisa Lost Sales WA → Excel 7 Sheet, Snapshot per Tanggal & Cek Anti Order Dobel)

- **Script Generator Portabel (`scripts/generate_lost_sales_excel.py`):**
  - Script Python 3 *stdlib-only* (tanpa dependency eksternal, lintas OS Linux/Windows/macOS) untuk menghasilkan Excel **7 sheet ramping** (`Ringkasan`, `Rekomendasi_Order`, `Item_Baru_B`, dan 4 sheet cabang `Kopo_Sayati`, `Soreang`, `Banjaran`, `Bojongsoang`) dengan bahasa kolom non-teknis (`Kosong`, `Baru`, `STOP ORDER`) dan tanpa kolom/sheet redundan.
  - Mendukung mode **`--snapshot-dir data/snapshots/<tanggal>`** dengan deteksi file otomatis tanpa rename manual (`Datasheet`, `Stok`/`TSGD`, `Outstanding`/`PO`) serta **fallback cerdas Datasheet** ke snapshot sebelumnya atau `data/master/Datasheet_Master.xlsx`.
  - Mendukung cek silang opsional ke **`Stok_Ready_TSGD`** dan **`Outstanding_PO`** untuk membedakan rekomendasi **`Order`**, **`Transfer Gudang`**, **`Tunggu PO`**, **`Order (Item Baru)`**, dan **`Cek Dulu`** (`STOP ORDER`).
  - Output otomatis tersimpan di `~/Downloads/Analisa_Lost_Sales_<periode>.xlsx` dan anti-timpa (`_v2`, `_v3` otomatis bila tanggal sama sudah ada).
- **Dokumentasi & Mitigasi Risiko:**
  - Menambahkan **`docs/templates/SOP_Analisa_Lost_Sales_Excel.md`** (format 7 sheet, aturan anti-duplikat update kumulatif WA, struktur folder `data/snapshots/<tanggal>/`, panduan pakai, serta daftar **7 kelemahan saat ini & solusi mitigasinya**) dan memperbarui **`README.md`**.

## [0.5.6] — 2026-12-19 (Transfer 2-Pass Group-Level + `Stok_Dan_Mutasi_Grup_90H.mrt` + Fallback Grup TSGD)

- **Template MRT Baru (`docs/templates/01-paket-inti/Stok_Dan_Mutasi_Grup_90H.mrt`):**
  - Dibangun dari `PO_Khusus_Grup_90H_SM9H.mrt` dengan struktur kolom A–H identik (kompatibel penuh dengan `ketoko transfer` & `ketoko po`, tetap **4 file/hari** tanpa klik export tambahan).
  - Mengganti kondisi sembunyi `SM <= Stok` menjadi `keluar <= 0 && akhir <= 0`, sehingga **seluruh grup aktif (termasuk stok aman `Qty Order = 0`)** ikut ter-export untuk perhitungan *Days-of-Supply* dan *branch rebalance* yang 100% akurat.
- **Upgrade `ketoko transfer` (`src/generate-transfer-picking.mjs`):**
  - **2-Pass Group-Level Allocation:**
    - **Pass 1 (`WAJIB`):** menggabungkan seluruh SKU dalam 1 `Nama Grup` di TSGD untuk memenuhi kekurangan `SM Hari − Stok Cabang` (rebutan: `Stok 0` → `Butuh` terbesar → `UT > SR > BS > BJ`).
    - **Pass 2 (`SWEEP SISA GD`):** default **`--sweep-all`** (kosongkan sisa GD 1 pcs demi 1 pcs ke cabang aktif dengan *Days-of-Supply* terendah; barang baru tanpa histori jual disebar rata sebagai `TES SEBAR (BARU)`). Tersedia opsi `--push-max-days <N>` (pagar overstock) dan `--no-sweep` (Pass 1 saja).
  - **Format Excel 3 Sheet Ringkas (2-Row Grouped Header, kode cabang 2 huruf `BJ/BS/SR/UT`, zebra striping, `0` jadi `-`, Landscape Fit-1-Page):**
    1. `1_Alokasi_Per_Grup` (dashboard keputusan per `Nama Grup` — Stok Cabang, Jual 90H, P1 Wajib, P2 Sweep, Total Kirim, Sisa GD, Status).
    2. `2_Picking_Item_Ketoko` (pecahan *waterfall* per `Kode Item`, urut default **Nama Produk A–Z**, blok `KIRIM` kuning editable, `Rak` & `Nama Grup` di-hide default, alert merah stok `0`).
    3. `3_Rekap_Cabang_&_Audit` (ringkasan Wajib vs Sweep per cabang + audit file & fallback).
  - **Fallback `Nama Grup` Otomatis dari `Datasheet_Master.xlsx`:** memperbaiki kasus export `Stok Ready Gudang TSGD` tgl `2026-12-15` & `2026-12-18` yang kolom `Nama Grup`-nya kosong 100% (otomatis pulih + peringatan audit guardrail).
  - **Auto-detect `Stok Dan Mutasi Grup*.xlsx`** dengan fallback mulus ke `PO Khusus Grup*.xlsx`.
- **Kompatibilitas `src/generate-po.mjs`:**
  - Auto-detect `Stok Dan Mutasi Grup*.xlsx` (fallback ke `PO Khusus Grup*.xlsx`), menggunakan seluruh stok cabang untuk *branch rebalance*, serta melewati grup surplus-only (`totalKebutuhan <= 0 && effectiveKebutuhan <= 0 && lostSales <= 0`) agar Sheet 1 `02_PO` tetap ringkas.
- **Dokumentasi:** memperbarui **`docs/09-ketoko-ops-daily-workflow.md`**.

## [0.5.5] — 2026-12-10 (Transfer Picking TSGD: Upgrade Opsi A Excel/Calc & Generator 1-Klik Opsi B)

- **Upgrade Template Opsi A (`docs/templates/Transfer_Picking_Workbook.xlsx` via `src/build-transfer-template.mjs`):**
  - Menghapus angka dummy bawaan template (`K4:N5`) yang sebelumnya memicu false error `MELEBIHI STOK TSGD!`.
  - Menerapkan **Waterfall Multi-SKU** lintas baris per `Nama Grup` (tidak lagi kirim dobel untuk grup yang memiliki 2–3 SKU di TSGD).
  - Menambahkan **Saran Kirim Otomatis** (`K..N`) dengan aturan bertingkat: stok cukup (100% auto), parsial 1 cabang, serta konflik rebutan ≥2 cabang (*Fair-Share* min. 1 per cabang bila stok cukup, atau prioritas `UTM > TSSR > TSBS > TSBJ` dengan tanda `CEK ULANG - REBUTAN`).
  - Memisahkan kolom **Revisi Manual (`O..R`, kuning)** dari **Final Kirim (`S..W`, hijau)** agar rumus rekomendasi tidak pernah tertimpa.
  - Menambahkan tab **`3B_Siap_Kirim_Saja`** (rumus klasik `INDEX + MATCH` berbasis kolom indeks tersembunyi `Z:AA`) yang otomatis mengangkat hanya baris `Total Kirim > 0` ke baris paling atas tanpa perlu klik filter manual. Terverifikasi **0 error rumus** di LibreOffice Calc.
- **Generator 1-Klik Opsi B (`src/generate-transfer-picking.mjs`, `npm run transfer:picking`):**
  - Script lintas OS (**Linux, Windows, macOS**) yang langsung membaca 5 file MRT terbaru (`Stok Ready Gudang TSGD` + 4x `PO Khusus Grup` per cabang) dari `~/Downloads` atau folder khusus (`--dir`) tanpa copy-paste.
  - Mendukung strategi `--strategy fast-pick` (default, stok terbesar dulu) dan `--strategy cleanup` (habiskan stok kecil dulu).
  - Menghasilkan `output/Picking_Transfer_TSGD_YYYY-MM-DD.xlsx` berisi **3 sheet bersih & 0 baris kosong**: `1_Picking_Siap_Kirim` (17 kolom ringkas, langsung edit di kolom kuning `Kirim`, baris `CEK ULANG` di paling atas), `2_Picking_Gudang_Urut_Rak` (urut `Rak TSGD` A–Z, tersambung otomatis ke Sheet 1), dan `3_Rekap_Per_Cabang` (beserta log audit 5 file sumber).
- **Dokumentasi Operasional:**
  - Menambahkan **`docs/templates/SOP_Transfer_Picking_TSGD.md`** (panduan lengkap Opsi A & Opsi B, cara menjalankan dari folder mana saja, lintas OS, serta kelemahan & solusinya) dan memperbarui **`README.md`**.

## [0.5.4] — 2026-12-09 (Verifikasi Faktual HPP Ketoko 2.3.1.3 & Tambahan MRT `Radar_New_Item.mrt`)

- **Verifikasi Faktual HPP & `Harga Pokok` (`docs/02-ketoko-ui-map.md` §7):**
  - Disimulasikan langsung pada domain dummy **`aetherlowe`** (Ketoko Web `2.3.1.3`, produksi tidak disentuh).
  - Membuktikan bahwa Ketoko secara bawaan menghitung **`HPP Rata-rata (AVG)`** otomatis untuk seluruh laporan laba (`Laba Jual AVG`), terlepas dari pilihan **`Yes` / `No`** pada pop-up inline Pembelian (`"Apakah Harga Pokok akan di ubah pada master data ?"`).
  - Membuktikan bahwa edit manual `Harga Pokok` di `Daftar Item` **tidak mengubah HPP transaksi lama maupun baru**, sedangkan alarm kasir (*"Harga Jual lebih Kecil dari Harga Pokok"*) membaca **Master `Harga Pokok`** (bukan `HPP AVG`).
  - Mendokumentasikan aturan praktis: **Harga Naik → `Yes` + tombol `Harga Jual`**; **Harga Turun Sementara/Promo → `No`**; **Harga Turun Permanen → `Yes`**.
- **Template MRT & Panduan Operasional (`docs/templates/`):**
  - Menambahkan **`docs/templates/02-paket-tambahan/Radar_New_Item.mrt`** (`masuk > 0 && keluar == 0 && akhir > 0`, non-`STOP ORDER`, status `BARU MASUK` vs `RESTOCK NGENDAP`) untuk menangkap barang/grup baru yang belum tersebar ke cabang.
  - Memperbarui **`docs/templates/Panduan_Operasional_PO_Ketoko_dan_MRT.docx`** dengan panduan `Radar_New_Item.mrt` serta aturan faktual `Yes / No` HPP saat Pembelian.

## [0.5.3] — 2026-12-06 (Batch 4 — Mesin Hitung v0.8, Worklist Gabungan /planning, Detail Non-Group Mandiri, Cart & Excel 2 Sheet)

- **Mesin Hitung `PlanningCalculatorService` 100% `v0.8` (`web/`):**
  - Baseline **Lead Time saja (`LT-03`, Safety Days efektif `0`)** dengan urutan fallback 5 tingkat (`LT-01..03`: Produk–Supplier referensi → Default Supplier → Planning LT Group/SKU → Default Global → `UNKNOWN`).
  - **Movement Multi-Cabang (`MOV-07R`):** Menggunakan `movement_thresholds` ekuivalen 30 hari terpisah Group & SKU, rata-rata per cabang relevan, serta rincian Movement per cabang untuk filter *"minimal 1 cabang cocok"* & perspektif Group/SKU (`NGR-04`).
  - **Prioritas Risiko (`PRI-01`):** Urutan `P1 → P2 → P3 → Perlu Review → Monitor → Cukup`; **Cart tidak menurunkan risiko** (`Stok 0 + Cart penuh` → `Masih Kurang 0`, prioritas tetap `P1`); prioritas multi-cabang = risiko tertinggi antar cabang.
  - **Substitusi Terarah (`PLN-01`):** Memaksimalkan total pemenuhan surplus eligible terlebih dahulu, lalu prioritas risiko sebagai pemecah seri.
  - **Non-Group per Cabang (`NGR-01..04`):** Mendukung mode `Manual` dan `Auto` independen per cabang.
- **Worklist Gabungan `/planning`, Detail Group & Detail Non-Group (`v1.4`):**
  - 1 tabel worklist gabungan **Group + Non-Group** (`8 kolom default UX-01`), default cabang mengingat pilihan terakhir (kunjungan pertama = semua cabang aktif), **4 Quick Filter** (`Risiko Tinggi P1 & P2`, `Stok 0 & Belum Diproses`, `Masih Kurang`, `Perlu Review`), filter Kategori 2 tingkat, perspektif & cakupan Movement.
  - Halaman **Detail SKU Non-Group Mandiri** (`GET /planning/items/{item}`), **Panel Lipat Dasar Hitungan & Info Per Cabang** (hanya baca), tombol `Kembali` mempertahankan seluruh filter/sort/halaman terakhir, serta **Draft Qty manual mengurangi sisa cap normal Group** (`UX-01`) saat klik `Isi Semua Qty Otomatis`.
- **Cart (`/planning/cart`) & Ekspor Excel 2 Sheet (`CartExcelExportService`):**
  - Memperbaiki bug **`Aktifkan Lagi`** pada baris dari sesi tertutup (otomatis dipindahkan ke sesi `active` + cek duplikat agar masuk `Pipeline` & badge Topbar).
  - Menampilkan `Display Name` (+ tooltip `Full Name`), modal duplikat Cart menampilkan rincian cabang existing vs tambahan, filter & pagination `<x-ui.table-footer>` pada riwayat Cart.
  - Ekspor Excel 2 sheet kini memuat **`Full Name`**, label Merek resmi (`brand_label`), serta baris **`TOTAL` rumus `=SUM(...)`** di Sheet 1 & Sheet 2.
- **Verifikasi:** **46/46 PHPUnit tests PASSED (428 assertions)**, `audit:ui` **PASSED (18 views, 18 UI components)**, dan **13/13 Playwright Chromium tests PASSED**.

## [0.5.2] — 2026-12-05 (Batch 3 — Daftar Item & Penamaan Full/Display Name, Compatible, Non-Group Config & Master Group v0.8)

- **Migrasi & Model (`web/`):**
  - Migrasi `2026_12_05_000003_add_v08_item_naming_variants_nongroup_and_supplier_tables.php`: menambahkan `full_name`, `product_code`, `grade_id`, `planning_lead_time_days` pada `item_enrichments`, pivot `item_variant_values` (unique per `item_id + variant_type_id` sesuai `VAR-02`), tabel `item_branch_configs` (`NGR-02` Non-Group Auto/Manual per cabang), dan `item_suppliers` (`LT-01/02` relasi Produk–Supplier & Lead Time spesifik).
- **Daftar Item & Edit Item 3 Tab (`/items`, `/items/{item}/edit`):**
  - Pencarian `q` mencakup `Full Name`, `Display Name`, `SKU/Kode`, `product_code`, alias, Brand, serta **`Device Model` (nama, kode, alias)** (`SRC-01`). Filter Kategori induk otomatis menyertakan subkategori (`CAT-01`), ditambah filter kebersihan data (*Belum Ada Kategori*, *Brand Belum Diketahui*, *Belum Ada Compatible*) dan `<x-ui.table-footer>`.
  - Edit Item ditata menjadi **3 Tab**: `Identitas & Penamaan` (kotak saran otomatis `Full Name` & `Display Name` *real-time* + tombol 1-klik `Pakai Saran` tanpa menimpa manual, pagar *Required Compatible* `Q-PDM-GRP-02`, info Cart aktif `NGR-03`), `Compatible Perangkat` (semua dropdown pakai `Tom Select`/`compact`), dan `Perencanaan & Supplier` (Planning Lead Time SKU, Mode Auto/Manual per cabang, relasi Produk–Supplier).
- **Master Product Group & Substitusi (`/groups`, `/groups/{group}/edit`):**
  - Filter Kategori 2 tingkat, pencarian Group/Model HP, filter `Group Kosong (Perlu Review)`, dan pagination `<x-ui.table-footer>`.
  - Menghilangkan input `Override Safety Days` (`LT-03`), tampilan adaptif kolom Manual/Auto per cabang, badge **`Perlu Review`** tanpa melepas anggota lama saat syarat Group berubah (`v0.8 §4`), pencarian kandidat SKU tanpa mentok 50 item, serta pagar validasi **Substitusi Terarah (`Q-PDM-GRP-08`)** yang menolak arah yang tidak memenuhi *Required Compatible*.
- **Verifikasi:** **42/42 PHPUnit tests PASSED (404 assertions)**, `audit:ui` **PASSED (17 views, 18 UI components)**, dan **12/12 Playwright Chromium tests PASSED**.

## [0.5.1] — 2026-12-05 (Batch 2 — Sidebar 7 Menu, Master Referensi 6 Tab & Pengaturan 3 Tab v0.8)

- **Migrasi & Model Master v0.8 (`web/`):**
  - Migrasi `2026_12_05_000002_create_v08_reference_masters_and_movement_tables.php`: upgrade `categories` ke hierarki maks. 2 tingkat (`CAT-01`), upgrade `device_models` (`aliases`, `is_active`), serta tabel baru `product_grades` (`GRD-01`), `variant_types`/`variant_values` (`VAR-01..03`), `suppliers` (`LT-01/02`), dan `movement_thresholds` (`MOV-03..05`, ekuivalen 30 hari, Group & SKU terpisah, Global + override kategori).
- **Navigasi & UI/UX (`web/`):**
  - Merampingkan Sidebar menjadi **7 menu utama** (`Rencana Pembelian`, `Daftar Rencana (Cart)`, `Daftar Item`, `Product Group`, `Master Referensi`, `Impor Data`, `Pengaturan`) dengan shortcut langsung ke seluruh sub-tab di `Ctrl+K`.
  - Membangun **Master Referensi 6 Tab** (`<x-ui.master-tabs />`: `Brand` | `Kategori` + template awal 2 tingkat | `Model HP` wajib dropdown Master Brand + kode/alias | `Grade` | `Variant` | `Supplier` + Default Lead Time), serta pembaruan `/brands` (wajib min. 1 konteks, pagination, ringkasan dampak `BRD-09`, link SKU resmi `brand_filter`).
  - Merombak **`/settings` menjadi 3 Tab**: `Default Lead Time & Periode` (tanpa UI Safety Days sesuai `LT-03`), `Threshold Movement` (validasi `Cepat > Sedang > 0`, override kategori + pewarisan, serta **Preview Distribusi Data** `MOV-03`), dan `Cabang / Gudang` (kelola nama, urutan, status aktif dengan pagar min. 1 cabang aktif).
- **Verifikasi:** **37/37 PHPUnit tests PASSED (373 assertions)**, `audit:ui` **PASSED (17 views, 18 UI components)**, dan **11/11 Playwright Chromium tests PASSED**.

## [0.5.0] — 2026-12-05 (Batch 1 — Fondasi Impor 2.0: Arsip Privat Terkompresi, Validasi SHA-256, Rollback & UI 3 Tab)

- **Backend & Keamanan Impor (`web/`):**
  - Menambahkan disk privat `import_archives` (`storage/app/private/imports`, siap dipindah ke S3/R2 via env `IMPORT_ARCHIVES_DISK`) serta migrasi `2026_12_05_000001_add_archive_and_sha256_to_ketoko_import_batches.php` (`file_sha256`, `archive_disk`, `archive_path`, ukuran asli/kompresi, `rolled_back_at`, `rollback_reason`).
  - Memperkuat `KetokoCsvImportService` dengan arsip otomatis `.csv.gz` (deduplikasi by SHA-256), validasi duplikat 2 lapis (blokir file identik di cabang sama + peringatan keras bila file penjualan identik di-upload ke cabang berbeda), pengaman lonjakan `missing_review` ($\ge 30\%$ pada katalog $\ge 10$ SKU aktif), unduh file asli (`GET /imports/batches/{batch}/download`), serta **Rollback Batch** (`POST /imports/batches/{batch}/rollback`) yang otomatis memulihkan analisa & status item ke batch `completed` sebelumnya.
  - Memastikan `PlanningCalculatorService` & `ItemController` hanya membaca batch berstatus `completed`.
- **UI/UX Fondasi (`web/`):**
  - Menambahkan komponen **`<x-ui.file-dropzone>`** (`.ui-dropzone` 100% CSS tokens + `initFileDropzones()`).
  - Merombak `/imports` ke **3 Tab** (`Impor Rutin` | `Master & Harga` | `Riwayat & Backup`) dengan indikator cabang tertinggal, filter & pagination `<x-ui.table-footer>`, serta aksi `Unduh` & `Batalkan / Rollback Batch`.
- **Verifikasi:** **31/31 PHPUnit tests PASSED (313 assertions)**, `audit:ui` **PASSED (12 views, 17 UI components, 127 CSS tokens / 718 var() refs)**, dan **10/10 Playwright Chromium tests PASSED**.

## [0.4.6] — 2026-12-05 (Pembaruan Dokumen Referensi Utama ke Handoff Bisnis v0.8 & UX v1.4 — 54 Local Confirmed)

- **Diganti di `docs/references/`:**
  - `01-handoff-aturan-bisnis-produk-group-compatible-v0.4.md` → **`01-handoff-aturan-bisnis-produk-group-compatible-v0.8.md`** (54 `C-L`: `Q-PDM-GRP-01..15`, `BRD-01..10`, `MOV-01..07R`, `LT-01..03` + penundaan Safety Days `SFT-01..03`, `CAT-01` 2 tingkat, `GRD-01`, `VAR-01..03`, `ATR-01R/02`, `NAM-01R/02R/03`, `SKU-01`, `SRC-01`, `NGR-01..04`, `PLN-01`, `PRI-01`, `UX-01`).
  - `02-handoff-rencana-pembelian-tabel-filter-detail-sku-v1.0.md` → **`02-handoff-rencana-pembelian-tabel-filter-detail-sku-v1.4.md`** (worklist gabungan Group + Non-Group 8 kolom default `UX-01`, 9 kolom detail SKU & halaman detail Non-Group mandiri, prioritas `PRI-01`, Movement multi-cabang `MOV-07R`).
- **Diperbarui:** `docs/05-reference-governance.md` & `docs/04-ideas-and-assumptions.md` (menambahkan catatan ide masa depan: monitoring penjualan/HPP/laba harian per cabang & analisa transfer item/HPP bergeser).
- **Catatan Penyelarasan Kode `web/`:** Belum ada perubahan kode di `web/` pada tahap ini; sedang dalam proses evaluasi alur bisnis & arsitektur *end-to-end* bersama pengguna.

## [0.4.5] — 2026-12-04 (Penyelarasan Penuh Token Warna SweetAlert2, Pemisahan Selected vs Hover Dropdown & Spacing Topbar Cart)

- **Audit & Pembersihan Kebocoran Warna Library (`web/`):**
  - Meng-override penuh seluruh ikon semantik SweetAlert2 (`success`, `warning`, `error`, `info`, `question`) pada Modal & Toast ke design tokens resmi (`--ui-success`, `--ui-warning`, `--ui-danger`, `--ui-primary`), menata ukuran ikon Toast (`1.65em`), serta menambah border halus bernuansa tone (`REG-UI-022`).
  - Memisahkan state dropdown **terpilih** (`--ui-selected` + border halus + `gap: 3px`) dari state **hover** (`--ui-subtle`) pada Tom Select & `<x-ui.filter-multi-select>`, serta memperbaiki *optical spacing* tombol `Cart` di Topbar (`gap: 8px`, `padding: 4px 7px 4px 11px`) (`REG-UI-021`).
  - Mengganti sisa warna non-token (`bg-emerald-500` di Topbar status stok dan `#ef4444`/`#f87171` pada `.ui-chip button:hover`) ke CSS design tokens resmi.
- **Pengujian & Dokumentasi:** Menambahkan `REG-UI-021` & `REG-UI-022` di `docs/design/03-ui-testing-and-regressions.md`, memperbarui `docs/design/02-ui-foundation-contract.md`, dan mengunci verifikasi nyata di Playwright `ui-foundation.spec.mjs`.

## [0.4.4] — 2026-12-04 (Presisi Close SVG, Custom Compact Dropdown 180°, Checkbox 18px & Button Micro-Interactions ala Basalt)

- **Presisi Kontrol & Interaksi (`web/`):**
  - Mengganti entitas teks `&times;` pada tombol close (`<x-ui.info-help>`, `<x-ui.action-menu>`, dan `AppDialogs` SweetAlert2) menjadi ikon SVG `close` rata tengah presisi (`REG-UI-018`).
  - Menambahkan mode **`data-tom-select="compact"`** (non-searchable) pada filter dropdown (`/planning`, `/items`, `/brands`) sehingga chevron `v → ^` berputar `180°` saat dibuka dan warna hover 100% selaras tema Dark/Light tanpa highlight biru bawaan OS (`REG-UI-019`).
  - Menambahkan **`.ui-checkbox` (`18×18px`, radius `5px`)** pada seluruh checkbox filter & form, menaikkan ketegasan ikon tombol (`stroke-width: 2`), serta mengadaptasi *best practice* micro-interaction dari Basalt: *tactile `:active` press*, smooth gradient sweep (`420ms`), dan **`window.AppButtons`** loading state morph anti double-click dengan lebar stabil (`REG-UI-020`).
- **Pengujian & Dokumentasi:** Menambahkan `REG-UI-018` s/d `REG-UI-020` di `docs/design/03-ui-testing-and-regressions.md`, memperbarui `docs/design/02-ui-foundation-contract.md`, dan mengunci verifikasi nyata di Playwright `ui-foundation.spec.mjs`.

## [0.4.3] — 2026-12-04 (Sistem Modal, Dialog Penjelas 4-Tier, SweetAlert2 Dark/Light Terpadu & Toast Progress Bar)

- **Fondasi Modal, Dialog & Notifikasi (`web/`):**
  - Memperbaiki bug `<dialog class="ui-help-dialog">` di dalam `<td class="ui-col-num">` yang mewarisi `white-space: nowrap` sehingga memunculkan scrollbar horizontal (`REG-UI-015`).
  - Memperluas **`<x-ui.info-help>`** dengan 4-tier hierarchy: Header ber-ikon semantik `34×34px` + Judul + Subtitle + tombol `×` netral `32×32px`, paragraf inti, daftar bullet terstruktur (`.ui-dialog-list`), catatan kaki miring (`.ui-dialog-note`), dan tombol footer **`Mengerti`**.
  - Menyeragamkan **backdrop blur (`backdrop-filter: blur(6px)`)** dan elevasi Light/Dark pada seluruh modal (`<dialog>`, SweetAlert2, `#cmd-palette-modal`, Filter Drawer).
  - Membangun tema terpadu **`window.AppDialogs`** (`dialog`, `confirm`, `info`, `error`, `toast`, `initFlashToasts`) berbasis 100% CSS token `--ui-*` (otomatis Dark Mode & Ocean/Tolerant tanpa hex hardcoded), lengkap dengan **Toast otomatis + timer progress bar menyusut & *pause on hover*** untuk flash `session('success')` (`REG-UI-016`).
  - Menyelaraskan dialog rekonsiliasi duplikat/stale di `planning/group-detail.blade.php` memakai `.ui-dialog-kv`, serta menurunkan tombol baris `+ Cart` di tab `Tanpa Group` dan `Detail Group` ke `soft primary` (`REG-UI-017`).
- **Pengujian & Dokumentasi:** Menambahkan `REG-UI-015` s/d `REG-UI-017` di `docs/design/03-ui-testing-and-regressions.md`, memperbarui `docs/design/02-ui-foundation-contract.md`, dan menambahkan test Playwright Chromium nyata untuk seluruhnya.

## [0.4.2] — 2026-12-04 (Audit UI/UX Menyeluruh: Filter Drawer 1-Kolom, Compact Filter Multi-Select, Tabel Maks. 2 Baris & Sidebar Border)

- **Fondasi UI/UX (`web/`):**
  - Menambahkan komponen **`<x-ui.filter-multi-select>`** (tinggi seragam `38px` + count badge + popover checklist/search opaque) khusus untuk multi-pilih di Filter Bar & Filter Drawer, sementara `<x-ui.chip-select>` tetap dipertahankan untuk Form Master (`/groups/create`, `/brands/create`).
  - Memperbaiki **Filter Drawer (`440px`)** agar seluruh grid form otomatis tersusun 1 kolom rapi tanpa overlap/clipping (`REG-UI-010`).
  - Menambahkan **`border-right: 1px solid var(--palette-raven-700)`** pada `.app-shell-sidebar` (`REG-UI-011`) dan mengubah shortcut `Cart` di Topbar menjadi pill outline netral agar tidak bertumpuk 2 tombol cyan `solid primary` dengan Header halaman (`REG-UI-012`).
  - Memperluas **`<x-ui.info-help>`** agar mendukung `triggerText`/`triggerTone`/`triggerIcon` sebagai micro-pill clickable di dalam sel tabel.
- **Halaman Rencana Pembelian (`/planning`):**
  - Menyetel `<x-ui.filter-panel startClosed>` agar baris tabel utama langsung terlihat *above-the-fold* (`REG-UI-013`).
  - Menyeragamkan isi sel tabel **maksimal 2 baris**: mengganti badge 3-baris `Komposisi Timpang` & badge panjang substitusi yang mepet angka `Masih Kurang` menjadi micro-pill clickable (`Timpang`, `+1 sub`) yang membuka dialog penjelasan lengkap, serta meringkas kolom `Stok` → `Stok Fisik` tanpa pengulangan teks `"Fisik"` di tiap baris (`REG-UI-014`).
- **Pengujian & Dokumentasi:** Menambahkan 5 kasus regresi baru (`REG-UI-010` s/d `REG-UI-014`) di `docs/design/03-ui-testing-and-regressions.md`, memperbarui `docs/design/02-ui-foundation-contract.md`, dan mengunci seluruhnya di Playwright `tests/e2e/ui-foundation.spec.mjs`.

## [0.4.1] — 2026-12-04 (Piramida Pengujian UI/UX 4 Lapis, Playwright Chromium Nyata & Penyelarasan Hover Card Feature)

- **Tata Kelola Pengujian UI/UX & Log Regresi (*Closed-Loop* `Fix → Test → Catat`):**
  - Menambahkan **`docs/design/03-ui-testing-and-regressions.md`** berisi Piramida Pengujian 4 Lapis, Matriks Trigger Tes, Checklist Visual, dan Katalog Regresi `REG-UI-001` s/d `REG-UI-009`.
  - Memperbarui **`AGENTS.md`** (§2 & §6) dan **`docs/design/02-ui-foundation-contract.md`** (§10 & §11) agar setiap AI agent wajib menjalankan `npm run verify:ui` + `php artisan test` serta memperbarui log regresi & tes setiap kali bug UI/UX terpecahkan.
- **Pengujian Otomatis 3 Lapisan:**
  - **Lapis 1 (`web/scripts/audit-ui-patterns.mjs`):** Diperluas dengan validator **undefined CSS tokens** (`120 tokens / 508 var() refs`), **prop `@props` komponen `<x-ui.*>`**, **nama ikon `<x-ui.icon>`**, dan guard spesifisitas Dark Mode card hover.
  - **Lapis 2 (`web/tests/Feature/UiContractAndRoutesTest.php`):** Menambahkan matriks render HTTP 200 seluruh 12+ halaman dalam kondisi DB kosong & terisi (`SimulationDataSeeder`) serta kontrak HTML (`aria-current`, `data-ui-dirty-guard`, `data-ui-table`).
  - **Lapis 3 (`web/playwright.config.mjs` & `web/tests/e2e/ui-foundation.spec.mjs`):** Memasang `@playwright/test` dengan Chromium nyata (`npm run test:ui` / `npm run verify:ui`) untuk memverifikasi 0 console/page error, 0 overflow Desktop (`1440px`) & Mobile (`390px`), computed-style hover Light & Dark Mode seluruh 4 KPI card, serta interaksi nyata (`Ctrl+K`, Filter Panel, Chip-Select opaque, Tom Select, Table Expand, dan Row Action Menu `⋮`).
- **Perbaikan Bug Nyata yang Langsung Tertangkap Pengujian:**
  - Menyelaraskan perilaku default & hover `.ui-metric-card--feature` (card inti sebelah kanan) di Light & Dark Mode agar setara terangkat (`translateY(-2px)`), border menguat, dan shadow/glow meningkat (`REG-UI-006`, `REG-UI-007`).
  - Menambahkan `--palette-aquamarine-900` yang sebelumnya hilang (`REG-UI-001`), mendukung prop `layout="canvas"` di `<x-ui.page-workspace>` (`REG-UI-002`), menambahkan ikon `filter` & `planning` di `<x-ui.icon>` (`REG-UI-003`), serta memperbaiki popover `<x-ui.action-menu>` desktop agar dipindah ke `document.body` sebelum `showPopover()` sehingga tampil normal di Chromium (`REG-UI-009`).

## [0.4.0] — 2026-12-04 (Perombakan Fondasi UI/UX Gelombang 1 & 2 — Selaras HRD, Nol Bootstrap/jQuery)

- **Fondasi UI/UX Bersama (`web/` — Gelombang 1):**
  - Stack frontend modern terpasang: **Tailwind CSS v4 + Alpine.js `3.17.6` + Tom Select `2.7.0` + SweetAlert2 `11.26.26`** (nol Bootstrap, nol jQuery).
  - Paket komponen Blade resmi `<x-ui.*>`: `icon` (SVG terpusat tanpa emoji), `page-workspace` (`workspace` & `canvas` dengan gradient header `120deg` & tombol kembali `←`), `button`, `header-action`, `row-action`, `section-nav`, `metric-card`, `filter-panel` (disclosure + draft `Belum diterapkan`), `table` (Zebra + Dual-Mode Sticky + Pin Identitas), `table-expand` (Mode Fokus Layar Penuh persisten + Filter Drawer kanan / Bottom Sheet HP), dan `table-footer` (`Baris: 10 | 25 | 50 | 100` + pagination).
  - App Shell baru di `layouts/app.blade.php`: **Dark Sidebar (`#0f1629`) + Collapse Rail `4.25rem` + Mobile Off-Canvas Drawer**, **Fixed Topbar `60px` + `Ctrl+K` Command Palette + Appearance Switcher (Light/Dark × Tolerant/Ocean)**, dan tombol *Kembali ke Atas*.
  - Gerbang otomatis **`npm run audit:ui`** (`web/scripts/audit-ui-patterns.mjs`) untuk menjaga kepatuhan terhadap `docs/design/02-ui-foundation-contract.md`.
- **Adopsi 3 Halaman Inti (Gelombang 2):**
  - Merombak **Rencana Pembelian (`/planning`)**, **Detail Group → SKU (`/planning/groups/{group}`)**, dan **Daftar Rencana / Cart (`/planning/cart`)** penuh ke fondasi baru (termasuk `data-ui-confirm` via SweetAlert2 dan pagination `per_page` pada kedua tab `/planning`).
  - Verifikasi: `npm run build` OK, `npm run audit:ui` PASSED, dan **24/24 PHPUnit tests PASSED (136 assertions)**.

## [0.3.5] — 2026-12-04 (Audit Read-Only UI/UX HRD & Pencatatan Kontrak Fondasi UI Bersama)

- **Ditambahkan:**
  - `docs/design/01-hrd-ui-ux-benchmark-audit.md` — Ekstraksi terverifikasi pola UI/UX proyek HRD (`app-shell` dark sidebar + rail + `Ctrl+K`, Workspace/Canvas gradient header, Dual-Mode Sticky Table + Zebra + Expand + Filter Drawer + `per_page`, Draft Filter + Combobox Multi-Chip, Hierarchy by Scope, SVG Icons, `data-ui-confirm`, `data-ui-dirty-guard`) serta daftar legacy HRD yang wajib dihindari (Bootstrap/jQuery/DataTables/Select2 lama).
  - `docs/design/02-ui-foundation-contract.md` — Kontrak mengikat Fondasi UI/UX Bersama untuk seluruh halaman `web/` dan gerbang `npm run audit:ui`.
- **Diperbarui:** `AGENTS.md` dan `README.md` (menambahkan aturan anti *full-scan* ulang proyek HRD dan kewajiban mematuhi kontrak `docs/design/`).

## [0.3.4] — 2026-12-04 (Penyelarasan Aplikasi `web/` ke Referensi v0.4 — Shared Master Brand BRD-01..10)

- **Ditambahkan di `web/`:**
  - Migrasi `2026_12_04_000001_create_shared_master_brand_tables.php` (`brands`, `brand_aliases`, `brand_category`, `device_models.brand_id`, `item_enrichments.brand_id` & `brand_state` [`named`/`unbranded`/`unknown`]).
  - Halaman **Master Brand Bersama (`/brands`, `/brands/create`, `/brands/{brand}/edit`)** — mendukung konteks independen `Device Brand` & `Product Brand`, alias pencarian, deteksi kandidat duplikat tanpa *auto-merge* (`BRD-10`), tampilan terpisah **Kategori Eksplisit** vs **Penggunaan Aktual dari SKU** (`BRD-04`), dan penonaktifan yang menjaga histori relasi (`BRD-09`).
  - Pembaruan **`/items` & `/items/{item}/edit`**: filter Brand Produk berbasis data aktual SKU (`BRD-05`), *soft filter* `Brand ↔ Category` pada form input (tanpa memblokir merek eligible lain), pembedaan tegas **Tanpa Merek (`unbranded`)** vs **Belum Diketahui (`unknown`)** (`BRD-06`), serta filter cepat `Device Brand` di panel Compatible tanpa menghapus model terpilih (`BRD-07`).
  - Feature test `MasterBrandV04Test` — total **24/24 PHPUnit tests PASSED (136 assertions)**.

## [0.3.3] — 2026-12-04 (Pembaruan Dokumen Referensi Utama ke v0.4 — Master Brand BRD-01..10)

- **Diganti:** `docs/references/01-handoff-aturan-bisnis-produk-group-compatible-v0.3.md` → **`docs/references/01-handoff-aturan-bisnis-produk-group-compatible-v0.4.md`** (menambahkan 10 keputusan Confirmed `BRD-01` s/d `BRD-10` dan spesifikasi §4.1 mengenai *Shared Master Brand*, konteks independen `Device Brand`/`Product Brand`, relasi `Brand ↔ Category` Hybrid & *soft filter*, pembedaan *unbranded* vs *unknown*, alias pencarian, dan deteksi duplikat tanpa *auto-merge*).
- **Diperbarui:** `docs/05-reference-governance.md` agar mengacu ke `v0.4` dan merangkum `BRD-01`–`10`.
- **Catatan Penyelarasan Kode `web/`:** Implementasi Tahap 3 saat ini masih memakai `device_brands` terpisah dan teks bebas `product_brand` di `item_enrichments` (berdasarkan v0.3). Menunggu persetujuan pengguna untuk menaikkan skema & UI `web/` agar selaras dengan Master Brand `v0.4`.

## [0.3.2] — 2026-12-04 (Implementasi Tahap 3 / Slice 3 — MVP Lengkap)

- **Ditambahkan di `web/`:**
  - **Ekspor Cart ke Excel (`.xlsx`)** via `phpoffice/phpspreadsheet` (`CartExcelExportService`, `/planning/cart/export`): menghasilkan workbook 2 sheet (*Sheet 1: Rencana Pembelian* dengan kolom kosong siap diisi manual untuk Supplier/Status Konfirmasi/Catatan; *Sheet 2: Rincian Per Cabang* sesuai kontribusi cabang).
  - **Daftar Item & Compatible (`/items`, `/items/{item}/edit`)**: pencarian nama/SKU/alias, filter Kategori + Compatible independen dari Group, edit Lapis 2 (*Local Enrichment*) dengan saran kandidat Group tanpa *auto-assign*, serta manajemen relasi `item_compatibilities` (`verified`/`unverified`/`conditional`/`incompatible`).
  - **Master Product Group & Substitusi Terarah (`/groups`, `/groups/create`, `/groups/{group}/edit`)**: kelola Group, *Required Compatible*, mode `Auto`/`Manual` + target Manual per cabang, override Lead Time/Safety Days, konfirmasi anggota SKU, dan persetujuan relasi substitusi terarah `Source → Target`.
  - **Pengaturan Parameter & Master Referensi (`/settings`)**: konfigurasi default global `Lead Time`, `Safety Days`, preset `Periode Penjualan`, threshold `Movement` (`Cepat`/`Sedang`/`Lambat`), serta tambah cepat Kategori & Device Brand/Model.
  - Feature test `MasterAndExportTest` — total **20/20 PHPUnit tests PASSED (110 assertions)**.

## [0.3.1] — 2026-12-03 (Implementasi Tahap 2 / Slice 2 — Impor 1 Arah CSV Ketoko & Proteksi 2 Lapis)

- **Ditambahkan di `web/`:**
  - `KetokoCsvImportService` — parser & batch-upsert cepat untuk `mutasi_item.csv` (Stimulsoft `Text1..Text35` maupun header standar) dan `penjualan_per_item` per cabang (`Text20..Text35`). Menjaga Lapis 2 (*Group*, *Compatible*, *Substitusi*, *Cart*) tetap utuh saat re-import, menandai SKU yang hilang sebagai `missing_review` (tidak menghapus), serta memperbarui referensi `hpp_avg`.
  - Halaman **Impor Data Ketoko (`/imports`)** — upload manual stok & penjualan per cabang, tombol cepat opsional impor dari folder lokal `data/raw/`, matriks kesegaran data penjualan per cabang, dan riwayat batch impor.
  - Pembaruan `PlanningCalculatorService::loadSalesMap()` agar membaca batch penjualan terbaru **per cabang secara independen** (`LC-PUR-PLN-35`).
  - Pagination (50 baris/halaman) pada tab **`Tanpa Group (Perlu Review)`** agar tetap ringan saat ribuan SKU Ketoko masuk.
  - Feature test `KetokoCsvImportTest` (15/15 PHPUnit tests PASSED).

## [0.3.0] — 2026-12-03 (Implementasi Tahap 1 / Slice 1 — Laravel 13 Companion App)

- **Ditambahkan di `web/` (Laravel 13.45 + PHP 8.3 + MySQL 8.0 + Vite):**
  - Migrasi database 2 lapis: *Layer Mirror Ketoko* (`branches`, `ketoko_import_batches`, `ketoko_items`, `ketoko_stock_snapshots`, `ketoko_sales_records`, `ketoko_price_references`) & *Layer Local Enrichment + Cart* (`categories`, `device_brands`, `device_models`, `product_groups`, `product_group_required_models`, `product_group_branch_configs`, `product_group_substitutions`, `item_enrichments`, `item_compatibilities`, `planning_cart_sessions`, `planning_cart_items`, `app_planning_settings`).
  - `PlanningCalculatorService` — mesin hitung deterministik per cabang independen (`LC-PUR-PLN-35`), *Auto (`CEIL`)* / *Manual (`Largest Remainder`)*, *Group-first* + komposisi timpang, substitusi terarah surplus fisik cabang sama, atribusi Cart lintas Group eksklusif, dan harga `UNKNOWN` ≠ `0`.
  - Seeder simulasi (`SimulationDataSeeder`) dan suite PHPUnit (7 Unit Oracle Tests + 3 Feature Workflow Tests).
  - UI Workspace mengadopsi palette Tolerant + Light/Dark mode dari proyek HRD: halaman **Rencana Pembelian (`/planning`, 8 kolom ringkas + tab `Tanpa Group`)**, **Detail Group → SKU (`/planning/groups/{group}` + revalidasi stale & modal duplikat Cart)**, dan **Daftar Rencana / Cart (`/planning/cart`)**.

## [0.2.4] — 2026-12-03 (Blueprint Ringkas MVP Laravel 13)

- **Ditambahkan:** `docs/06-mvp-blueprint.md` — Blueprint ringkas MVP untuk subfolder `web/` (Laravel 13 + PHP 8.3 + MariaDB/MySQL, mengadopsi fondasi UI/UX proyek HRD), mencakup skema database 2 lapis (*Mirror Ketoko* vs *Local Enrichment*), rumus terpadu *Group-first + Substitusi + Cart Aktif* dengan 4 skenario oracle PHPUnit, adaptasi 8 kolom tabel Group MVP (`R`), peta 6 halaman Workspace, dan rencana implementasi 3 *Vertical Slice*.
- **Diperbarui:** `README.md`.

## [0.2.3] — 2026-12-03 (Keputusan Scope MVP Batch 1–4, Verifikasi A4 & Audit CSV Lokal)

- **Keputusan Eksplisit Pengguna (Batch 1–4):**
  - Scope MVP terkunci pada **Master Produk/Group/Compatible + Rencana Pembelian → Cart** (sinkronisasi 1 arah *Ketoko → Companion App* via upload manual CSV/Excel + opsi folder lokal nanti). Fitur pasca-Cart (*Multi-Supplier Split*, *Transfer Rebalancing*) dan `A1`/`A2`/`A5` diarsipkan/ditangguhkan dari MVP.
  - `Q-PDM-GRP-13`, `14`, dan `15` resmi **Confirmed** untuk proyek ini.
  - Disepakati: seluruh 6 Dept./Gudang fleksibel di Scope Cabang; lifecycle Cart manual (`Aktif` → `Selesai Dieksekusi`/`Dibatalkan`); produk *Non-Group* di tab/filter `"Tanpa Group (Perlu Review)"`; `Lead Time` & `Safety Days` default global + override per Group; periode & threshold *Movement* configurable; detail Group → SKU berupa halaman terpisah dengan breadcrumb.
- **Verifikasi Read-Only:**
  - **Asumsi `A4` (`VERIFIED`):** Proyek HRD (`hrd.tolerant-smartphone`) terverifikasi memakai **Laravel 13 (`^13.0`), PHP `^8.3`, Blade + Vite 8 / Node 24, Spatie Permission, Maatwebsite Excel, DomPDF, SweetAlert2, Select2**, serta fondasi UI/UX modern matang (`docs/design/`).
  - **Audit CSV Lokal (`data/raw/2026-12-01/`):** Terverifikasi `mutasi_item.csv` memuat `Dept.` per gudang, namun `penjualan_per_item_30d.csv` (`-- Semua Gudang --`) **tidak** memuat kolom `Dept./Gudang`, dan `pesanan_pembelian_open.csv` (`37` baris) tidak memuat `Gudang`, `Qty Terima/Sisa`, maupun status konfirmasi supplier.
- **Diperbarui:** `docs/04-ideas-and-assumptions.md` dan `docs/05-reference-governance.md`.

## [0.2.2] — 2026-12-03 (Pencatatan 3 Dokumen Referensi Bisnis/UX & Tata Kelola Scope)

- **Ditambahkan:**
  - `docs/references/01-handoff-aturan-bisnis-produk-group-compatible-v0.3.md` — Acuan utama #1 aturan bisnis Produk Fisik, Group, Compatible, Group-first & Substitusi (`Q-PDM-GRP-01..12` Confirmed; `13..15` Proposed).
  - `docs/references/02-handoff-rencana-pembelian-tabel-filter-detail-sku-v1.0.md` — Acuan utama #2 workflow & UI/UX Rencana Pembelian sampai Cart.
  - `docs/references/03-coreneus-purchasing-planning-living-reconciliation-v0.3.md` — Referensi pendukung #3 untuk konteks, alasan keputusan, dan skenario (`LC-PUR-PLN-01..55`).
  - `docs/05-reference-governance.md` — Aturan mengikat hierarki sumber, pemisahan tegas `Confirmed` vs `Proposed/Rekomendasi` vs `Open`, larangan membawa arsitektur proyek asal, serta batas keras scope berhenti di Cart (tanpa PO, Receiving, Transfer, Accounting).
- **Diperbarui:** `AGENTS.md`, `README.md`, dan `docs/04-ideas-and-assumptions.md` agar tertaut ke tata kelola referensi baru.

## [0.2.1] — 2026-12-03 (Relokasi Proyek & Living Document Ide/Asumsi)

- **Relokasi Proyek:** Dipindahkan dari `~/.gemini/antigravity/scratch/ketoko-purchasing-intelligence` ke `/home/alwi/alwi/Work/ketoko-purchasing-intelligence`.
- **Ditambahkan:**
  - `docs/04-ideas-and-assumptions.md` — *living document* untuk mencatat visi Companion App (Laravel + PHP terbaru dengan fondasi UI/UX seperti proyek HRD), ide *Excel Diff & Safety Validator*, *Multi-Supplier Split Order*, *Multi-Branch Rack Locator*, serta daftar asumsi `UNVERIFIED` yang harus diuji sebelum implementasi.

## [0.2.0] — 2026-12-01 (Playwright 3-Layer Guard & Deterministic Engine)

- **Terverifikasi pada akun `SVC_PURCHASING`:**
  - `-- Semua Gudang --` didukung pada `Laporan Mutasi Item`, `Laporan Penjualan Per Item`, dan `Laporan Pesanan Pembelian`.
  - Ekspor Stimulsoft **`Save → Data → Csv (Data only)`** menghasilkan CSV tabular bersih tanpa *merged cells* (`mutasi_item.csv`, `penjualan_per_item_30d.csv`, `pesanan_pembelian_open.csv`).
  - Catatan keamanan: tombol `Disain`/`Baru`/`Hapus` dan menu sidebar masih dirender di DOM pada akun read-only (Ketoko menegakkan pembatasan di sisi server), sehingga *Layer 2 Network Guard* dan *Layer 3 UI Denylist* tetap wajib aktif.
- **Ditambahkan:**
  - `package.json` & `.env.example` (`playwright-core`, `exceljs`, `dotenv`; memanfaatkan browser Chromium eksisting di `~/.cache/ms-playwright`).
  - `src/security-guard.mjs` & `src/test-security-guard.mjs` — 3 lapis pengaman read-only (Account + Network + Route/UI) beserta unit test.
  - `src/fetch-reports.mjs` — Standalone Playwright script untuk penarikan laporan CSV resmi.
  - `src/analyze-purchasing.mjs` — *Deterministic Purchasing Intelligence Engine* & generator Excel multi-sheet (`--target-days`, `--lead-time`, `--budget`).

## [0.1.0] — 2026-12-01 (Baseline Read-Only Audit)

- **Ketoko Version Terverifikasi:** `Ketoko.co.id 2.3.1.3` (Angular 11.2.1 + DevExtreme + Stimulsoft Reports.JS).
- **Ditambahkan:**
  - `AGENTS.md` — protokol *strict read-only* lintas agent dan aturan anti *full-scan* ulang.
  - `docs/01-audit-report.md` — laporan lengkap audit read-only (Deliverables A–H + Validasi Akhir).
  - `docs/02-ketoko-ui-map.md` — peta cepat 6 Dept./Gudang, 7 halaman daftar, 7 laporan kunci, engine Stimulsoft, dan denylist tombol.
  - `docs/03-data-gaps-and-parameters.md` — skema master parameter lokal (lead time, MOQ, substitusi SKU sparepart).
  - `.gitignore` — proteksi ketat agar data mentah, kredensial, dan session tidak pernah ter-commit ke Git.
