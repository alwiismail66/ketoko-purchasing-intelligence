# Blueprint Ringkas MVP — Ketoko Companion App (Laravel 13)

- **Versi:** 1.0 (Draft untuk Persetujuan Sebelum *Scaffold* Kode)
- **Tanggal:** 3 Desember 2026
- **Acuan Mengikat:** [`docs/05-reference-governance.md`](./05-reference-governance.md) & [`docs/04-ideas-and-assumptions.md`](./04-ideas-and-assumptions.md)

---

## 1. Ringkasan Stack, Lokasi & Batas Keras Scope

| Aspek | Keputusan Terkunci |
|---|---|
| **Lokasi Proyek** | Subfolder `web/` di dalam repository ini (terpisah dari `package.json` Playwright di root) |
| **Stack Backend** | **Laravel 13 (`^13.0`) + PHP `^8.3` + MariaDB/MySQL** (selaras proyek HRD internal) |
| **Stack Frontend & UI** | **Blade + Vite 8 / Node 24**, mengadopsi fondasi UI/UX proyek HRD (*Workspace layout*, Topbar/Sidebar, Light/Dark mode, palette Tolerant/Basalt, breadcrumb, kontrak tabel/filter/badge, `data-ui-confirm`, `data-ui-dirty-guard`) |
| **Scope MVP** | **Impor 1 Arah Ketoko + Master Produk/Group/Compatible + Rencana Pembelian → Daftar Rencana / Cart (+ Ekspor Cart ke `.xlsx`)** |
| **Di Luar Scope (Dilarang Dibangun)** | PO (*Purchase Order*), *Receiving*, *Transfer* mutasi barang, *Accounting*, *Multi-Supplier Split PO*, *Rack Locator*, *Excel Diff Validator*, impor balik ke Ketoko |
| **Adaptasi Tabel Group MVP (`R`)** | Kolom `Proses Supplier` dan `Pemenuhan Internal` **disembunyikan** di MVP (tidak menampilkan angka `0` palsu karena ekspor Ketoko belum menyediakan fakta sah per-gudang/sisa-terima/status-konfirmasi). Kolom `Estimasi Stok` & `Estimasi Belanja` tersedia opsional via *column chooser* / detail (`LC-PUR-PLN-52:A`). |

---

## 2. Arsitektur Database 2 Lapis (MariaDB/MySQL — Menjawab Asumsi `A3`)

Prinsip inti: **re-import data dari Ketoko hanya memperbarui Lapis 1 (`ketoko_*`) dan TIDAK PERNAH menghapus atau menimpa Lapis 2 (*Local Enrichment*).**

### Lapis 1 — Mirror Ketoko (`ketoko_*`, Di-refresh Tiap Impor)

| Tabel | Kolom Kunci | Fungsi & Guardrail |
|---|---|---|
| `branches` | `id`, `code` (`BO`, `UTM`, `TSBJ`, `TSBS`, `TSSR`, `TSGD`), `name`, `is_active` | Seluruh 6 Dept./Gudang fleksibel dipilih sebagai Scope Cabang (tidak hard-code, `LC-PUR-PLN-40`). |
| `ketoko_import_batches` | `id`, `import_type` (`mutasi_stock` / `sales_branch`), `branch_id` (nullable), `period_start`, `period_end`, `calendar_days`, `original_filename`, `row_count`, `status`, `imported_by`, `imported_at` | Menjadi sumber **kesegaran data / stale detection** (`BR-PUR-PLN-09`). |
| `ketoko_items` | `id` (stable internal PK), `ketoko_code` (unique `Kode Item`), `name`, `unit`, `ketoko_category`, `ketoko_brand`, `last_seen_batch_id`, `sync_status` (`active` / `missing_review`) | Stable ID terpisah dari nama/kode. Jika `ketoko_code` hilang saat re-import, ditandai `missing_review`, **bukan dihapus diam-diam**. |
| `ketoko_stock_snapshots` | `id`, `item_id`, `branch_id`, `stock_qty`, `stock_value`, `avg_cost`, `batch_id`, `snapshot_at` | Diisi dari `mutasi_item.csv` (`Text1`, `Text10`, `Text32`, `Text35`). Menyimpan stok fisik per SKU per cabang. |
| `ketoko_sales_records` | `id`, `item_id`, `branch_id`, `period_start`, `period_end`, `calendar_days`, `sold_qty`, `sold_revenue`, `batch_id` | Diisi dari ekspor `Laporan Penjualan Per Item` **per cabang** (user memilih cabang saat upload agar patuh `LC-PUR-PLN-35`). |
| `ketoko_price_references` | `id`, `item_id`, `source_type` (`supplier_price` / `last_purchase` / `hpp_avg`), `unit_price`, `effective_date`, `batch_id` | Dasar estimasi belanja dengan *provenance* (`LC-PUR-PLN-42`). Jika tidak ada data valid → `UNKNOWN` (bukan `0`). |

### Lapis 2 — Local Enrichment (100% Milik Companion App, Aman dari Re-Import)

| Tabel | Kolom Kunci | Fungsi & Guardrail |
|---|---|---|
| `categories`, `device_brands`, `device_models` | `id`, `name`, `brand_id`, `model_code` | Master referensi klasifikasi. *Device Brand/Model* terpisah tegas dari *Merek Sparepart* (`C-S`). |
| `product_groups` | `id`, `name`, `category_id`, `min_stock_mode` (`auto` / `manual`), `lead_time_days_override`, `safety_days_override`, `business_criteria`, `is_active` | Master Group kebutuhan persediaan (`Q-PDM-GRP-01..07`). |
| `product_group_required_models` | `product_group_id`, `device_model_id` | Syarat *Required Compatible* seluruh anggota Group (`Q-PDM-GRP-02`). |
| `product_group_branch_configs` | `product_group_id`, `branch_id`, `manual_min_stock`, `lead_time_days_override`, `safety_days_override` | Target Manual Min Stock per cabang (`LC-PUR-PLN-31`) & opsional override parameter Auto per cabang. |
| `product_group_substitutions` | `id`, `source_group_id`, `target_group_id`, `is_approved`, `approved_by`, `approved_at`, `notes` | Relasi substitusi terarah `Sumber → Tujuan` yang disetujui user (`Q-PDM-GRP-08`, tidak otomatis transitif). |
| `item_enrichments` | `item_id` (unique FK), `category_id`, `product_group_id` (nullable `0..1`), `product_brand`, `grade`, `variant`, `display_name`, `search_aliases`, `is_purchasable`, `lifecycle_status` | Data pengayaan SKU. Maksimal 1 Group aktif, boleh tanpa Group (`Q-PDM-GRP-01`), tidak auto-assign (`Q-PDM-GRP-03`). |
| `item_compatibilities` | `id`, `item_id`, `device_model_id`, `claim_status` (`verified` / `unverified` / `conditional` / `incompatible`), `evidence_source`, `notes` | Relasi fitment SKU ↔ Device Model (`Q-PDM-13..16`). Hanya `verified` yang layak untuk substitusi otomatis. |
| `planning_cart_sessions` & `planning_cart_items` | Session: `id`, `title`, `status` (`active`/`completed`/`cancelled`), `closed_at`. Item: `id`, `session_id`, `need_group_id` (nullable untuk Non-Group), `fulfilling_item_id`, `is_cross_group`, `qty_final`, `auto_qty_at_add`, `analysis_period_days`, `analysis_basis_json` (kontribusi per cabang, stok/min saat add, batch timestamp), `status` (`active`/`completed`/`cancelled`) | Menyimpan daftar rencana & *provenance* lengkap (`LC-PUR-PLN-17/25/36`, `Q-PDM-GRP-11/12`). **Hanya baris berstatus `active` yang dihitung ke `Pipeline`.** |
| `app_planning_settings` | `key`, `value` | Menyimpan default global `Lead Time`, `Safety Days`, preset `Periode Penjualan` (`7/14/30/60/90`), dan threshold `Movement` (`Cepat`/`Sedang`/`Lambat`). |

---

## 3. Rumus Terpadu MVP (*Group-First + Substitusi + Cart Aktif*)

Seluruh perhitungan diletakkan di *Pure Domain Service* (`App\Services\Purchasing\PlanningCalculatorService`) dan **wajib dihitung per cabang (`b`) secara independen terlebih dahulu**, baru diagregasikan bila user memilih lebih dari 1 cabang (`LC-PUR-PLN-35`).

### Alur Perhitungan Per Cabang `b`

1. **Target Komposisi SKU & Min Stock Group:**
   - **Mode `auto`:**
     - `avgDaily_sku = soldQty_sku / calendarDays` *(hari kalender — `Q-PDM-GRP-15`)*
     - `minSku = soldQty_sku > 0 ? CEIL(avgDaily_sku * (LT + SD)) : 0` *(tanpa histori = `0` + flag `no_history` — `Q-PDM-GRP-13`)*
     - `minGroup = SUM(minSku anggota Group)`
   - **Mode `manual`:**
     - `minGroup = manual_min_stock` di `product_group_branch_configs` cabang `b`.
     - Jika `SUM(soldQty anggota) > 0`: distribusikan `minGroup` ke tiap SKU secara proporsional dengan metode **Largest Remainder** (*tie-break*: `soldQty` tertinggi → `ketoko_code` ASC — `Q-PDM-GRP-14`).
     - Jika `SUM(soldQty anggota) == 0`: `targetSku = null` (gap Group tetap tampil, alokasi SKU manual oleh user — `Q-PDM-GRP-13`).
2. **Stok Fisik, Cart Aktif & Surplus Fisik Group:**
   - `stockGroup = SUM(stockSku anggota Group di cabang b)`
   - `activeCartGroup = SUM(kontribusi qty_final cabang b pada planning_cart_items aktif dengan need_group_id = Group ini)` *(atribusi eksklusif ke Group kebutuhan; 1 unit Cart tidak dihitung dua kali — `Q-PDM-GRP-12`)*.
   - `surplusActual = MAX(0, stockGroup - minGroup)` *(hanya dari stok fisik aktual, BUKAN dari Cart — `Q-PDM-GRP-09`)*.
3. **Alokasi Substitusi Terarah (Dalam Cabang `b` yang Sama):**
   - Untuk relasi disetujui `Source → Target`, surplus aktual `Source` dialokasikan ke kebutuhan sisa `Target` (`MAX(0, minGroup - stockGroup - activeCartGroup)`), memprioritaskan `Target` berisiko tertinggi (`stockGroup == 0` dulu) dan memaksimalkan total pemenuhan tanpa melampaui kapasitas surplus `Source` (1 unit dipakai sekali; tidak transitif — `Q-PDM-GRP-08..10`).
   - Hasil alokasi dicatat sebagai `substitutionCoverage` *(terpisah dari `Stok` fisik Target)*.
4. **`Masih Kurang` Group & `Auto Qty` Per SKU (*Group-First*):**
   - `masihKurangGroup = MAX(0, minGroup - stockGroup - activeCartGroup - substitutionCoverage)`
   - Untuk setiap SKU anggota yang `is_purchasable = true`, hitung kekurangan komposisi: `skuShortage = MAX(0, targetSku - (stockSku + activeCartSkuForGroup))`.
   - Bagikan `masihKurangGroup` ke SKU anggota berurut dari penjualan tertinggi (dibatasi `skuShortage` masing-masing) sehingga `SUM(autoQty SKU) <= masihKurangGroup` (`Q-PDM-GRP-04..06`).
   - Jika `masihKurangGroup == 0` tetapi masih ada SKU anggota dengan `skuShortage > 0`, munculkan indikator **"Komposisi Timpang"** di Detail Group dan tetap izinkan Qty manual.
5. **Prioritas Risiko (Terpisah dari Jumlah Beli — `LC-PUR-PLN-39`, `55:A`):**
   - **`P1`:** `stockGroup == 0` dan `masihKurangGroup > 0`.
   - **`P2`:** `stockGroup > 0` dan `stockGroup < minGroup` dan `masihKurangGroup > 0`.
   - **`Monitor`:** `stockGroup < minGroup` tetapi `masihKurangGroup == 0` *(tertutup Cart aktif atau Cakupan Substitusi — risiko fisik tetap terlihat)*.
   - **`Cukup`:** `stockGroup >= minGroup`.

### Tabel Simulasi Oracle (Akan Menjadi Test Case PHPUnit Utama)

*Asumsi: 1 cabang, periode 30 hari, LT=7 + SD=3 (horizon 10 hari), substitusi `A → B` disetujui (bukan sebaliknya). Group A (`LCD Vivo Y21/Y22`: OGS jual 9 → target 3, LF jual 6 → target 2; `Min A = 5`). Group B (`LCD Vivo Y22`: Meeto jual 3 → target 1; `Min B = 1`).*

| # | Skenario | Stok A | Stok B | Cart Aktif | Substitusi `A→B` | Masih Kurang A | Masih Kurang B | Prioritas B | Catatan Verifikasi |
|---:|---|---:|---:|---:|---:|---:|---:|---|---|
| 1 | Surplus A menutup B | 7 (OGS 4, LF 3) | 0 | 0 | 1 | 0 | 0 | `Monitor` | Stok B tetap `0`; tampil info *"1 pcs tercakup substitusi dari A"* |
| 2 | A pas di Min, B kosong | 5 (OGS 0, LF 5) | 0 | 0 | 0 | 0 *(Komposisi Timpang)* | 1 | `P1` | Group-first: A tidak memaksa beli OGS; user tetap boleh isi manual |
| 3 | A kurang 1, B kosong | 4 (OGS 0, LF 4) | 0 | 0 | 0 | 1 *(Auto OGS=1)* | 1 *(Auto Meeto=1)* | `P1` | Kekurangan komposisi OGS = 3, tapi Auto Qty dibatasi gap Group = `1` |
| 4 | Lintas Group di Cart | 4 (OGS 2, LF 2) | 0 (`Min B=3`) | OGS 3 utk **B** | 0 | 1 | 0 | `Monitor` | Cart OGS 3 mengurangi kebutuhan **B** saja, TIDAK mengurangi gap **A** |

---

## 4. Peta 6 Halaman Workspace MVP

1. **Impor Data Ketoko (`/imports`):** Upload `mutasi_item.csv` (stok seluruh cabang) dan `penjualan_per_item` (pilih cabang + periode), tampilkan ringkasan baris baru / berubah / `missing_review` + timestamp batch aktif (*freshness indicator*).
2. **Daftar Item (`/items`):** Tabel item hasil mirror + status enrichment (`Group`, `Compatible`, `Stok per Scope`), pencarian nama/SKU/alias, filter `Kategori + Compatible` independen dari Group, dan form edit enrichment (`item_enrichments` & `item_compatibilities`).
3. **Master Group & Substitusi (`/groups`):** Kelola Group, `Required Compatible`, konfirmasi kandidat anggota (tanpa *auto-assign*), mode `Auto`/`Manual` + target Manual per cabang, override LT/SD, dan persetujuan relasi substitusi terarah `A → B`.
4. **Rencana Pembelian (`/planning`):**
   - Kontrol: Multi-select **Scope Cabang** (6 gudang), **Periode Penjualan**, **Quick Filters** (`Stok 0 & Belum Diproses`, `Masih Kurang`, dll. yang selalu menerapkan filter terlihat/editable), filter rinci (`Kondisi Stok`, `Movement`, pencarian), **Ringkasan Estimasi Belanja (advisory)**, dan badge akses **Cart**.
   - **Tab Utama (Product Group):** 8 kolom ringkas adaptasi `R` (`Prioritas`, `Product Group`, `Penjualan [Movement]`, `Stok`, `Min`, `Cart`, `Masih Kurang [+ info substitusi]`, `Aksi`) + *column chooser* opsional (`Estimasi Stok`, `Estimasi Belanja`).
   - **Tab Kedua (`Tanpa Group — Perlu Review`):** Menampilkan SKU tanpa Group agar tetap bisa direncanakan per SKU tanpa mengarang Group otomatis.
5. **Detail Group → SKU (`/planning/groups/{group}`):** Halaman terpisah dengan **breadcrumb**, mewarisi *Scope Cabang* & *Periode*, daftar SKU anggota diurutkan penjualan tertinggi di depan (**tanpa** panel distribusi cabang), `Auto Qty` per baris, input `Qty` manual (+/−), tombol `Isi Semua Qty Otomatis` (hanya mengisi kosong/`0`, tidak menimpa manual, tidak auto-Cart), opsi eksplisit tambah SKU substitusi lintas-Group yang eligible, dan tombol `Add to Cart` per baris dengan **revalidasi stale (`BR-PUR-PLN-09`)** serta **modal rekonsiliasi jika SKU sudah ada di Cart (`LC-PUR-PLN-29`)**.
6. **Daftar Rencana / Cart (`/planning/cart`) & Pengaturan (`/settings`):**
   - Daftar baris rencana aktif lengkap dengan *provenance* (Group asal kebutuhan, SKU pemenuh, kontribusi per cabang, periode, Auto Qty saat add, Qty final, estimasi belanja + sumber harga/`UNKNOWN`), aksi ubah Qty, tandai `Selesai Dieksekusi` / `Dibatalkan`, serta tombol **Ekspor ke Excel (`.xlsx`)**.
   - Halaman Pengaturan untuk default global `Lead Time`, `Safety Days`, preset `Periode Penjualan`, dan threshold `Movement`.

---

## 5. Rencana Implementasi *Vertical Slice* di `web/` (Setelah Blueprint Disetujui)

- **Slice 1 (Fondasi + Mesin Hitung + UI Inti dengan Data Simulasi):** *Scaffold* Laravel 13 di `web/`, koneksi MariaDB/MySQL, *shell* UI pola HRD, migrasi 2 lapis, `PlanningCalculatorService` + PHPUnit test untuk seluruh skenario oracle, Seeder simulasi, serta halaman **Rencana Pembelian → Detail Group/SKU → Cart** agar bisa langsung Anda buka dan uji di browser.
- **Slice 2 (Data Riil Ketoko):** Modul **Impor CSV Ketoko** (`mutasi_item.csv` + penjualan per cabang), deteksi `stale` & `missing_review`, dan tab **`Tanpa Group (Perlu Review)`**.
- **Slice 3 (Master & Output Final):** **Daftar Item & Compatible**, **Master Group & Substitusi**, **Pengaturan Parameter**, dan **Ekspor Cart ke Excel (`.xlsx`)**.
