# Log Keputusan Audit Alur Bisnis & Penyelarasan v0.8 / v1.4

- **Tanggal Mulai:** 5 Desember 2026
- **Status:** **ACTIVE LIVING DECISION LOG** — Seluruh keputusan yang disetujui pengguna selama audit alur operasional *end-to-end* dicatat langsung di sini agar tidak hilang saat percakapan panjang atau berpindah sesi.
- **Acuan Mengikat:**
  - [`docs/references/01-handoff-aturan-bisnis-produk-group-compatible-v0.8.md`](./references/01-handoff-aturan-bisnis-produk-group-compatible-v0.8.md) (54 `C-L`)
  - [`docs/references/02-handoff-rencana-pembelian-tabel-filter-detail-sku-v1.4.md`](./references/02-handoff-rencana-pembelian-tabel-filter-detail-sku-v1.4.md)
  - [`docs/05-reference-governance.md`](./05-reference-governance.md) — **Batas keras scope berhenti di Cart + Ekspor Excel** (tanpa PO, Receiving, Transfer, Accounting).
  - [`docs/design/02-ui-foundation-contract.md`](./design/02-ui-foundation-contract.md) — Seluruh pembaruan halaman wajib 100% mengikuti fondasi UI/UX (`<x-ui.*>`, `npm run verify:ui`).

---

## Putaran 1 — Data Masuk, Pengaturan, Master Referensi & Daftar Item (**SELESAI & TERKUNCI**)

### Tahap 1A — Impor Data Ketoko (`/imports`)
1. **Backup File Asli (Skalabel untuk Hostinger):** Memakai pola **Hybrid Storage Privat + Metadata DB** — file mentah disimpan terkompresi (`.csv.gz`) melalui abstraksi disk Laravel privat (`storage/app/private/imports/YYYY/MM/<sha256>.csv.gz`, siap dipindah ke Object Storage S3/R2 nanti tanpa ubah kode), sementara database tetap ringan menyimpan `sha256`, metadata batch, ukuran, cabang, periode, dan status batch (`active` / `superseded` / `rolled_back`).
2. **Deteksi Duplikat & Pengaman Impor:**
   - Validasi sidik jari isi file (**SHA-256**): tolak/tahan jika 100% identik di jenis & cabang yang sama; berikan **peringatan keras** jika isi file 100% identik dengan cabang lain (mencegah salah pilih file saat upload penjualan per cabang).
   - Validasi kecocokan struktur kolom sebelum proses (*pre-import check*).
   - Peringatan keras jika impor stok akan menandai terlalu banyak item sebagai `missing_review` (mencegah risiko impor stok parsial tak sengaja).
   - Tombol **Unduh File Asli** dan **Batalkan / Rollback Batch** di riwayat impor tanpa menghapus jejak audit.
3. **Sumber Impor Tambahan (Tetap 1 Arah Ketoko → Companion App):**
   - Menambahkan impor **`Laporan Daftar Item Lengkap`** (`/menulapmasteritemfull`), **`Laporan Pembelian Per Item`** (`/menulappembelianperitem`), dan **`Laporan Daftar Supplier`** ke dalam Tab `Master & Harga`.
   - Proteksi 2 lapis tetap mutlak: impor hanya mengisi Lapis 1 (mirror Ketoko), **tidak pernah menimpa** Lapis 2 (Brand, Group, Compatible, Lead Time Supplier lokal, Substitusi, Target Min Stock, Cart).
   - *(Prasyarat sebelum coding parser baru: sampel CSV kecil lokal untuk verifikasi kolom.)*
4. **Struktur UI/UX Halaman `/imports`:**
   - 1 menu di Sidebar (`Impor Data`) dengan **3 Tab** (`Impor Rutin` | `Master & Harga` | `Riwayat & Backup`), disiapkan ruang untuk Tab ke-4 (*Validator Edit Massal / Diff*) pada fase berikutnya.
   - Merapikan seluruh komponen UI ke fondasi penuh (kotak unggah *dropzone*, dropdown `compact`, filter/pencarian & pagination riwayat, konfirmasi dialog).

### Tahap 1B — Pengaturan (`/settings`) & Master Referensi (`/brands`, Kategori, Model HP, Grade, Variant, Supplier)
1. **Struktur Navigasi Sidebar (7 Menu Utama yang Ramping):**
   - **Rencana Pembelian:** `Analisa Kebutuhan` (`/planning`), `Daftar Rencana / Cart` (`/planning/cart`).
   - **Katalog & Master:** `Daftar Item` (`/items`), `Product Group` (`/groups`), **`Master Referensi`** *(1 menu dengan **6 Tab**: `Brand | Kategori | Model HP | Grade | Variant | Supplier` — masing-masing punya URL sendiri & akses cepat `Ctrl+K`)*.
   - **Data & Sistem:** `Impor Data` *(3 Tab)*, `Pengaturan` *(**3 Tab**: `Default Lead Time & Periode | Threshold Movement | Cabang / Gudang`)*.
2. **Penyelarasan Parameter Perencanaan & Movement (`v0.8`):**
   - **Safety Days ditunda** (`LT-03`): efektif `0` di baseline awal, tidak menampilkan kontrol konfigurasi Safety Days bertingkat.
   - **Threshold Movement (`MOV-01..07R`):** Input dalam **ekuivalen penjualan 30 hari**, validasi ketat **`Cepat > Sedang > 0`**, terpisah antara **Group** dan **SKU**, mendukung override per Kategori (*Subkategori → Parent → Global*), dilengkapi **Preview Distribusi Data** (*data-assisted calibration*, tidak *auto-apply*).
   - **Cabang / Gudang:** Dapat dikelola di Tab Pengaturan (ubah nama tampilan, urutan, status aktif/nonaktif).
3. **Aturan Master Referensi:**
   - **Master Brand (`BRD-01..10`):** Wajib minimal 1 konteks aktif (*Device Brand* / *Product Brand*) saat simpan; tombol `"Lihat SKU Terkait"` mengarah ke filter resmi `brand_id`; peringatan ringkasan dampak sebelum menonaktifkan Brand; tabel dilengkapi pagination.
   - **Master Model HP (Compatible):** Form tambah/edit wajib memilih Brand HP dari **dropdown Master Brand** (bukan ketik teks bebas agar tidak memicu typo/duplikat); dilengkapi kolom opsional **Kode Model / Alias** (mis. `V2111`, `SM-A125`) yang ikut terbaca pencarian; tabel dilengkapi pencarian, filter Device Brand, pagination, dan edit/hapus aman.
   - **Master Kategori 2 Tingkat (`CAT-01`):** Disediakan template awal ringan 5 kategori induk bisnis sparepart (`Sparepart`, `Alat Service`, `Bahan Habis Pakai`, `Aksesori`, `Perangkat`) beserta subkategori umum yang bebas diedit/ditambah/dinonaktifkan; validasi cegah *self-parent*, *cycle*, dan tingkat ke-3.
   - **Master Grade (`GRD-01`) & Variant (`VAR-01..03`):** Master sederhana opsional (Grade `0..1`, Variant Tipe & Nilai `0..N` maks. 1 per tipe, bukan generator SKU).
   - **Master Supplier (`LT-01/02`):** Identitas supplier (mendukung impor dari Ketoko) + Default Lead Time opsional + relasi Produk–Supplier (Lead Time spesifik).

### Tahap 1C — Daftar Item, Penamaan & Compatible (`/items` & `/items/{item}/edit`)
1. **Tata Letak Halaman Edit Item (`/items/{item}/edit`):** Menggunakan **3 Tab rapi**:
   - **Tab 1: `Identitas & Penamaan`** (Kategori, Brand, Grade, Variant, Group, saran & input `Full Name` + `Display Name`, Status/Lifecycle).
   - **Tab 2: `Compatible Perangkat`** (multi-model lintas Device Brand, status klaim fitment `verified/unverified/conditional/incompatible`, sumber bukti).
   - **Tab 3: `Perencanaan & Supplier`** (khusus Non-Group: mode Auto/Manual per cabang & Planning Lead Time SKU; plus relasi Produk–Supplier & Lead Time spesifik).
2. **Pagar Validasi Keanggotaan Group (`Q-PDM-GRP-02`):**
   - Dropdown Group menandai mana yang *Eligible*. Jika Group memiliki *Required Compatible* yang belum dipenuhi SKU secara `verified`, sistem **menahan simpan** dan menampilkan daftar model apa saja yang kurang (plus akses cepat ke Tab Compatible).
   - Jika SKU berpindah/keluar/masuk Group saat masih ada di Cart aktif, tampilkan info review atribusi (`NGR-03`).
3. **Penamaan Otomatis `Full Name` & `Display Name` (`NAM-01R/02R/03`):**
   - Karakteristik diisi dulu → pratinjau saran otomatis `Full Name` & `Display Name` tampil *real-time*.
   - **Tidak menimpa** nama yang sudah pernah diedit manual; disediakan tombol 1-klik **`Pakai Saran`** terpisah untuk masing-masing (`Full Name` & `Display Name` independen). Nama asli Ketoko tetap tersimpan di Lapis 1 sebagai pembanding.
4. **Pencarian, Filter & UI `/items`:**
   - Pencarian `q` mencakup `Full Name`, `Display Name`, `SKU/Kode Ketoko`, kode referensi, alias, Brand, **dan `Device Model` + kode model terkait** (`SRC-01`).
   - Filter Kategori induk otomatis mencakup seluruh subkategorinya (`CAT-01`).
   - Penambahan filter cepat kebersihan data (*Belum Ada Kategori*, *Brand Belum Diketahui*, *Belum Ada Compatible*) dan penyeragaman seluruh dropdown ke fondasi `Tom Select` + `<x-ui.table-footer>`.

---

## Putaran 2 — Master Group, Substitusi, Rencana Pembelian & Detail Group/SKU (**SELESAI & TERKUNCI**)

### Tahap 2A — Master Product Group & Substitusi Terarah (`/groups`) (**SELESAI & TERKUNCI**)
1. **Pagar Validasi Substitusi Terarah (`Q-PDM-GRP-08`):** Sistem otomatis menandai Group tujuan yang *Eligible* (Required Compatible *Sumber* mencakup seluruh Required Compatible *Tujuan* & kategorinya sejalan). Jika syarat Compatible dasar tidak terpenuhi, sistem **menahan simpan** dengan alasan jelas. (Untuk Group yang sama-sama universal/tanpa syarat Compatible, tetap diperbolehkan dengan catatan alasan bisnis wajib diisi.)
2. **Perubahan `Required Compatible` pada Group yang Sudah Punya Anggota (`v0.8 §4`, `NGR-03`):** Anggota lama **tidak dilepas diam-diam**, melainkan langsung diberi peringatan & badge **`Perlu Review`** disertai aksi cepat (*Lengkapi Compatible SKU* atau *Lepas dari Group*).
3. **Tampilan Adaptif Mode Min Stock (`Auto` vs `Manual`):** Kolom `Target Min Manual` di tabel cabang dinonaktifkan (*dimmed*) saat mode `Auto` dan aktif/disorot saat mode `Manual` (nilai lama tetap aman tersimpan di DB bila ganti mode bolak-balik).
4. **Penyelarasan `v0.8` & Perapihan UI `/groups`:**
   - Menghilangkan input `Override Safety Days` dari UI Group & cabang (`LT-03`).
   - Menambahkan filter Kategori, pencarian nama/model HP, pagination, dan badge penanda **`Group Kosong (Perlu Review)`** di daftar `/groups`.
   - Mengganti kandidat anggota `limit(50)` menjadi pencarian kandidat langsung tanpa mentok 50 item, serta menyeragamkan dropdown `Mode Min Stock` ke `compact`.

### Tahap 2B & 2C — Rencana Pembelian (`/planning`) & Detail Group / SKU Non-Group (**SELESAI & TERKUNCI**)
1. **Penyelarasan Penuh Aturan Inti `v0.8 / v1.4`:**
   - 1 worklist gabungan **Group + Non-Group** (`8 kolom default` `UX-01`, kolom ke-2 `Group / Produk` + filter `Semua / Group / Non-Group`).
   - Halaman detail terpisah untuk **Group → SKU** (`9 kolom`) dan **SKU Non-Group mandiri** (mendukung Manual/Auto per cabang & Planning Lead Time SKU).
   - **Auto Min = Lead Time saja** (Safety Days efektif `0`, ditunda).
   - **Prioritas `PRI-01`:** Cart tidak menurunkan risiko (`Stok 0 + Cart penuh` → `Masih Kurang = 0`, prioritas tetap `P1`); tambah tier `P3` & `Perlu Review`; prioritas multi-cabang = risiko tertinggi antar cabang.
   - **Movement Multi-Cabang (`MOV-07R`):** Rata-rata ekuivalen 30 hari per cabang relevan + filter *"minimal 1 cabang cocok"* + perspektif Group/SKU (`NGR-04`).
   - **Substitusi (`PLN-01`) & Draft Qty (`UX-01`):** Alokasi surplus memaksimalkan total pemenuhan dulu baru prioritas risiko; draft Qty manual di Detail Group mengurangi sisa cap normal untuk auto-fill baris lain.
2. **Default Scope Cabang:** Mengingat pilihan terakhir user; kunjungan pertama otomatis memilih **semua cabang aktif**.
3. **4 Quick Filter Operasional (Terlihat & Editable):** `Risiko Tinggi (P1 & P2)` | `Stok 0 & Belum Diproses` | `Masih Kurang` | `Perlu Review`.
4. **Urutan Default Tabel:** `P1 → P2 → P3 → Perlu Review → Monitor → Cukup` (lalu penjualan menurun, Movement, nama, ID stabil).
5. **Kembali dari Detail & Panel Dasar Hitungan:** Tombol `Kembali` mempertahankan seluruh filter, urutan sort, dan halaman terakhir di `/planning`; halaman Detail menyediakan panel lipat (*collapsed*) **Dasar Hitungan & Info Per Cabang** (sumber Lead Time efektif, batas Movement, rincian stok/penjualan per cabang — hanya baca, tetap **tanpa** input distribusi cabang).

---

## Putaran 3 — Cart (Daftar Rencana) & Ekspor Excel 2 Sheet (**SELESAI & TERKUNCI**)

### Tahap 3A — Cart / Daftar Rencana (`/planning/cart`)
1. **Perbaikan Bug `Aktifkan Lagi`:** Mengaktifkan kembali baris dari sesi lama yang sudah ditutup (`completed`/`cancelled`) wajib memindahkannya ke sesi `active` saat ini (disertai pengecekan duplikat) agar pasti ikut terhitung di `Pipeline` & badge Topbar.
2. **Penyelarasan Identitas Nama (`NAM-03`):** Tabel Cart menampilkan **`Display Name`** + kode SKU dengan akses ke **`Full Name`**.
3. **Modal Duplikat Cart Lintas Cabang:** Menampilkan rincian cabang existing (`Existing: 3 pcs [BO: 3]`) vs tambahan (`2 pcs [UTM: 2]`) → hasil gabung (`5 pcs [BO: 3, UTM: 2]`), menegaskan bahwa tombol `Ganti` akan mengganti seluruh rincian existing, dan menyorot `Tambah` sebagai aksi utama yang aman.
4. **Filter & Pagination Riwayat:** Menambahkan filter (cari SKU/Group, cabang, tanggal sesi — *collapsed* by default) serta `<x-ui.table-footer>` (`Baris: 10 | 25 | 50 | 100`) untuk kesiapan data jangka panjang.

### Tahap 3B — Ekspor Excel 2 Sheet (`CartExcelExportService`)
1. **Kolom & Identitas Lengkap:** Sheet 1 (`Rencana Pembelian`) memuat **`Display Name`** dan **`Full Name`**, label Merek resmi (`Nama Brand` / `Tanpa Merek` / `Belum Diketahui`), status harga `UNKNOWN` tegas, serta 3 kolom kosong siap isi manual (`Supplier`, `Status Konfirmasi`, `Catatan`).
2. **Baris `TOTAL` Rumus Excel (`=SUM(...)`):** Ditambahkan di bagian bawah Sheet 1 & Sheet 2 sehingga bila tim mengubah Qty di Excel, total otomatis ikut terhitung.

---

## Rencana Eksekusi Bertahap (**SELURUH BATCH 1–4 SELESAI & TERVERIFIKASI**)

Setiap tahap dikerjakan *end-to-end* (migrasi DB + logika backend + UI 100% fondasi `<x-ui.*>` + PHPUnit test + Playwright Chromium `npm run verify:ui` hijau) sebelum lanjut ke tahap berikutnya:

1. **Batch 1 — Fondasi Impor 2.0 (`/imports`) & Backup Skalabel Hostinger:**
   - Disk privat terkompresi (`.csv.gz`), validasi **SHA-256** (anti-duplikat & anti-salah cabang), peringatan `missing_review` lonjakan tinggi, tombol Unduh File Asli & Rollback Batch, UI 3 Tab (`Impor Rutin` | `Master & Harga` | `Riwayat & Backup`) + dropzone & pagination.
   - *(Parser 3 laporan tambahan `Daftar Item Lengkap`, `Pembelian Per Item`, `Daftar Supplier` langsung diaktifkan begitu sampel CSV kecil tersedia di `data/raw/`.)*
2. **Batch 2 — Navigasi Baru (7 Menu), Pengaturan 3 Tab (`/settings`) & Master Referensi 6 Tab:**
   - Penataan Sidebar 7 menu inti + shortcut `Ctrl+K`.
   - `/settings` 3 Tab (`Default Lead Time & Periode` tanpa Safety Days | `Threshold Movement 30-hari Group & SKU + Preview Distribusi` | `Cabang / Gudang`).
   - `Master Referensi` 6 Tab (`Brand` wajib min. 1 konteks + dampak nonaktif | `Kategori 2 Tingkat` + template awal | `Model HP` dropdown Brand + kode/alias | `Grade` | `Variant` | `Supplier` + Default Lead Time).
3. **Batch 3 — Daftar Item & Penamaan (`Full/Display Name`), Compatible & Master Group (`/items` & `/groups`):**
   - `/items`: pencarian sampai Device Model (`SRC-01`), filter Kategori 2 tingkat (`CAT-01`), filter kebersihan data, `<x-ui.table-footer>`.
   - `/items/{item}/edit`: 3 Tab (`Identitas & Penamaan` dengan saran otomatis `Full/Display Name` + tombol `Pakai Saran` | `Compatible` | `Perencanaan Non-Group & Supplier`), pagar validasi *Required Compatible* saat pilih Group.
   - `/groups`: hapus UI Safety Days, tampilan adaptif mode `Auto/Manual`, pagar validasi Substitusi Terarah (`Q-PDM-GRP-08`), badge `Perlu Review` saat syarat Group berubah & `Group Kosong`, pencarian kandidat tanpa mentok 50 item.
4. **Batch 4 — Mesin Hitung `v0.8`, Worklist Gabungan `/planning`, Detail Group/Non-Group, Cart & Excel 2 Sheet:**
   - Pembaruan `PlanningCalculatorService` ke 100% aturan `v0.8`: Lead Time saja + fallback 5 tingkat (`LT-01..03`), Movement multi-cabang (`MOV-07R`), Prioritas `PRI-01` (termasuk `P3`, `Perlu Review`, risiko tertinggi antar cabang, Cart tidak menurunkan `P1`), substitusi maksimalkan pemenuhan dulu (`PLN-01`), serta Non-Group Manual/Auto per cabang (`NGR-01..04`).
   - `/planning`: 1 worklist gabungan 8 kolom + filter `Semua/Group/Non-Group`, default cabang ingat pilihan terakhir, 4 Quick Filter, urutan `P1 → P2 → P3 → Perlu Review → Monitor → Cukup`.
   - Halaman Detail Group & Detail Non-Group mandiri + pertahankan filter saat `Kembali` + panel lipat *Dasar Hitungan* + draft Qty mengurangi sisa cap Group.
   - `/planning/cart` & Excel 2 Sheet: perbaikan bug `Aktifkan Lagi`, modal duplikat rincian cabang, filter/pagination riwayat, `Full Name` + baris `=SUM(...)` di Excel.
