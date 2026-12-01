# Laporan Audit Read-Only Ketoko — Purchasing Intelligence System

- **Target Aplikasi:** Ketoko POS (`https://pos.ketoko.co.id/`, versi teramati: `Ketoko.co.id 2.3.1.3 — Inspirasibiz / Inspirasi Media Kreatif`)
- **Tanggal Audit:** 1 Desember 2026
- **Mode Operasional:** STRICT READ-ONLY AUDIT — NO MUTATION — NO TRANSACTION — NO SIDE EFFECTS
- **Status Pekerjaan:** Selesai pada tahap audit, analisis, dokumentasi, dan rekomendasi (tidak ada implementasi, instalasi dependency, maupun perubahan konfigurasi).

---

## A. Executive Summary

### 1. Kesimpulan Kelayakan
Pengembangan **Purchasing Intelligence System** (monitoring persediaan, analisis *fast/slow/dead/overstock*, rekomendasi transfer antarcabang, dan draf rekomendasi pembelian) berbasis data Ketoko dinilai **LAYAK SECARA TEKNIS** dengan pendekatan **ekspor laporan resmi Stimulsoft via Standalone Playwright Script** — **dengan syarat ketat** terpenuhinya prasyarat keamanan dan tata kelola (pembuatan akun *read-only*, konfirmasi izin otomasi terhadap ketentuan Ketoko, dan penerapan *technical read-only guard*).

### 2. Temuan Utama (Terverifikasi)
1. **Skala & Multi-Cabang:** Perusahaan mengoperasikan **6 entitas Dept./Gudang** (`BO` Backoffice, `UTM` Utama, `TSBJ` Banjaran, `TSBS` Bojongsoang, `TSSR` Soreang, `TSGD` Warehouse) dengan katalog **15.614 SKU** (`Daftar Item`, 313 halaman @ 50 baris).
2. **Halaman Daftar Tidak Cocok untuk Ekstraksi Rutin:** Ketujuh halaman daftar utama (`Daftar Item`, `Dept./Gudang`, `Daftar Supplier`, `Kartu Stok`, `Stock Minimum`, `Pesanan Pembelian`, `History Harga Beli`) **tidak memiliki tombol ekspor Excel/CSV**. Mengambil 15.614 SKU × 6 gudang melalui pagination UI tidak efisien dan rapuh.
3. **Modul Laporan (`/menulaporan`) Adalah Jalur Data Resmi Terbaik:** Tersedia **81 laporan dalam 16 kategori** yang dirender menggunakan **Stimulsoft Reports.JS Viewer** (`psx-svc-001.ketoko.id/repjs/previewrep.php`). Viewer ini menyediakan tombol ekspor resmi **Microsoft Excel (`.xlsx`)** lengkap dengan opsi **`Export Data Only`** serta submenu **`Data`** (CSV/JSON/XML).
4. **Dukungan Role/Hak Akses Tersedia di Ketoko:** Menu `Pengaturan → Data User → Kelompok Akses User` (`/aksesuser`) dan `Daftar User` (`/listuser`) serta `Log Aktivitas` (`/logaktivitas`) terkonfirmasi ada — memungkinkan penerapan prinsip *least privilege*.

### 3. Risiko Kritis Utama
- **Akun Audit Belum Read-Only:** Sesi yang digunakan saat audit masih akun dengan hak akses luas; tombol mutasi (`add`, `edit`, `trash`) dan tombol ubah template laporan (`Disain`, `Baru`, `Hapus`) terlihat aktif di UI.
- **Izin Tertulis Otomasi dari Penyedia Ketoko Belum Diverifikasi:** Pengguna menilai penggunaan internal non-abusive aman, namun ketentuan penggunaan (*Terms of Service*) resmi dari Ketoko terkait *browser automation* belum diverifikasi secara tertulis.
- **Kesenjangan Data Kritis Sparepart:** Tidak ditemukan atribut **lead time supplier**, **MOQ/kelipatan order**, **status aktif/discontinued SKU yang eksplisit di tabel**, serta **relasi kompatibilitas/substitusi antar-SKU sparepart** di daftar master standar.

### 4. Rekomendasi Inti
1. Buat akun khusus **read-only** di `Kelompok Akses User` (blokir seluruh hak transaksi, edit master, serta `Disain/Baru/Hapus` laporan) dan konfirmasi ketentuan penggunaan otomasi dengan penyedia Ketoko sebelum membangun script apa pun.
2. Gunakan **Standalone Playwright Script** (bukan MCP dan bukan `@playwright/test`) untuk menarik 4–5 laporan resmi inti secara terjadwal melalui ekspor Stimulsoft (`Export Data Only` / `Data → CSV`), dilindungi *network-level read-only guard* dan *DOM allowlist*.
3. Gunakan **calculation engine deterministik** (Python/DuckDB atau SQLite) untuk seluruh metrik persediaan, ROP, *safety stock*, *transfer suggestion*, dan estimasi biaya; gunakan **AI hanya opsional** di lapisan ringkasan naratif/eksekutif — bukan untuk perhitungan angka.
4. Tetapkan **Human-in-the-Loop Approval**: sistem hanya menghasilkan laporan Excel rekomendasi pembelian & transfer, **tidak pernah** membuat PO atau transaksi di Ketoko.

---

## B. Source Data Inventory

### 1. Identifikasi Lingkungan Lokal (Tahap 8.1 — Terverifikasi)

| Komponen | Temuan Terverifikasi |
|---|---|
| Runtime Lokal | Node.js `v26.13.1`, npm `11.20.0`, `npx`, `bun`, Python `3.15.2` |
| Browser Sistem | `Google Chrome 158.0.8127.88` (`/usr/bin/google-chrome`) |
| Playwright Global / MCP | **Tidak terpasang** secara global (`PATH`, `npm -g`, Python) dan **tidak ada Playwright MCP** aktif di sesi ini. |
| Playwright Lokal Eksisting | Terdeteksi di 2 proyek lain (tidak disentuh): `playwright-core 1.65.1` & `1.64.1`; browser cache lengkap tersedia di `~/.cache/ms-playwright` (`chromium-1248/1255`, `firefox-1555`, `webkit-2370`). |
| Arsitektur Frontend Ketoko | SPA **Angular 11.2.1** + **DevExtreme** (`dx-treeview`, `dx-toolbar`, `dx-data-grid`, `dx-tabpanel`), versi `Ketoko.co.id 2.3.1.3`. |
| Mekanisme Sesi | Tidak ada token autentikasi di `localStorage`/`sessionStorage` (hanya key preferensi UI); indikasi kuat sesi berbasis *HTTP cookie* / *in-memory*. |

### 2. Daftar Entitas Cabang / Gudang (Terverifikasi dari `/listdept`)

| Kode | Fungsi | Keterangan |
|---|---|---|
| `BO` | Utama | BACKOFFICE |
| `UTM` | Utama | TOLERANT SMARTPHONE |
| `TSBJ` | Cabang | TOLERANT BANJARAN |
| `TSBS` | Cabang | TOLERANT BOJONGSOANG |
| `TSSR` | Cabang | TOLERANT SOREANG |
| `TSGD` | Gudang | TOLERANT WAREHOUSE |

### 3. Inventaris Halaman Daftar (List Pages — Read-Only Audited)

| Menu & URL Bersih | Tujuan | Filter Utama | Kolom Utama Terverifikasi | Cakupan Cabang | Granularitas & Skala | Format Ekspor | Risiko Efek Samping | Kelayakan Otomasi |
|---|---|---|---|---|---|---|---|---|
| **Dept./Gudang** (`/listdept`) | Master daftar cabang/gudang | `Kata Kunci` | `Kode`, `Fungsi`, `Keterangan`, `Akun`, `Alamat`, `Telepon`, `Fax`, `Whatsapp`, `Email` | Semua (6 baris) | 1 baris/gudang (`Hal 1/1`) | **Tidak ada** | Sedang (ada tombol `add/edit/trash`) | Rendah (cukup statis/manual) |
| **Daftar Item** (`/listitem`) | Master katalog & stok per gudang terpilih | `Kata Kunci`, `Dept/Gudang`, `Tipe Item`, `Jenis`, `Merek`, `Rak`, `Pilihan Item`, `Urut Berdasar` | `Kode Item`, `Barcode`, `SKU`, `Nama Item`, `Stok Fisik`, `Satuan`, `Jenis`, `Merek`, `Rak`, `Harga Pokok`, `HPP Rata-rata (AVG)`, `Harga Jual`, `Keterangan` | 1 gudang per query (default `BO`) | 1 baris/item; **15.614 item** (`Hal 1/313` @ 50 baris) | **Tidak ada** | Tinggi (ada `add/edit/copy/trash`, `Satuan Salah`, `Tambah Data Marketplace`) | **Tidak layak** via pagination UI; gunakan modul Laporan |
| **Stock Minimum** (`/stokminimum`) | Monitoring stok vs stok minimum | `Item Dari/Sampai`, `Supplier`, `Jenis`, `Merek`, `Dept/Gudang`, `Urut Berdasar` | `Kode Item`, `Nama Item`, `Satuan`, `Merek`, `Stok`, `Stok Min`, `Supplier` | 1 gudang per query | 1 baris/item (`Hal 1/311`, ~15.500+ item) | Hanya `Cetak` (tidak ada Excel/CSV) | Sangat rendah (read-only grid, tanpa tombol edit/save) | Rendah via UI; cek apakah ada laporan ekspor setara |
| **Pesanan Pembelian** (`/pesanbelilist`) | Daftar PO & monitoring penerimaan | `Kata Kunci`, `Dept/Gudang`, `Tanggal Dari/Sampai`, `Status Proses`, `Status Pesanan`, `Urut Berdasar` | `No Transaksi`, `Tanggal`, `Tanggal Kirim`, `Dept/Gudang`, `Kode Supplier`, `Nama`, `Jumlah Pesan`, `Jumlah Terima`, `Pajak`, `Total`, `Keterangan`, `User Buat`, `User Ubah` | 1 gudang per query | 1 baris/PO (header level) | **Tidak ada** | Sedang (ada `add/edit/trash`) | Gunakan `Laporan Pesanan Pembelian` untuk detail item & ekspor |
| **History Harga Beli** (`/historyhb`) | Riwayat harga beli per item & supplier | `Item Dari/Sampai`, `Tanggal Dari/Sampai`, `Supplier`, `Urut-1/2/3` | `Supplier`, `No Transaksi`, `Kode Item`, `Nama Item`, `Jumlah`, `Satuan`, `Harga`, `Potongan`, `Tax` | **Tidak ada filter Gudang** | 1 baris/item transaksi pembelian | **Tidak ada** | Sangat rendah (read-only grid) | Gunakan `Laporan Pembelian Per Item` untuk ekspor |
| **Daftar Supplier** (`/listsupp`) | Master pemasok | `Kata Kunci`, `Urut Berdasar` | `Kode`, `Nama`, `Alamat`, `Kota`, `Provinsi`, `Telepon`, `Kontak`, `Email`, `Keterangan` | Global | 1 baris/supplier (`Hal 1/2`, ~51–100 supplier) | **Tidak ada** | Sedang (ada `add/edit/trash`) | Gunakan `Laporan Daftar Supplier` |
| **Kartu Stok** (`/kartustok`) | Buku besar mutasi per 1 item | `Kode Item`, `Periode` (bulan), `Tahun`, `Gudang` | `No Transaksi`, `Kantor`, `Tanggal`, `Tipe`, `Keterangan`, `Masuk`, `Keluar`, `Saldo`, `Supplier/Pelanggan` | 1 gudang & 1 item per query | Per transaksi untuk 1 SKU | Hanya `Cetak` | Rendah (ada tombol `Buka Transaksi` — jangan diklik) | **Tidak layak** untuk bulk; hanya untuk investigasi manual |

### 4. Inventaris Sumber Laporan Resmi (`/menulaporan` — Stimulsoft Reports.JS)

Seluruh laporan di bawah ini membuka **Stimulsoft Reports.JS Viewer** di tab baru (`psx-svc-001.ketoko.id/repjs/previewrep.php`) yang menyediakan ekspor resmi **`Microsoft Excel` (`.xlsx` + opsi `Export Data Only`)**, **`Data` (CSV/JSON/XML)**, **`Adobe PDF`**, dan **`HTML`**.

| Laporan & URL Bersih | Tujuan Purchasing Intelligence | Filter Utama Terverifikasi | Cakupan Cabang | Struktur / Kolom Terverifikasi | Potensi Keterbatasan / Duplikasi | Risiko Efek Samping | Kelayakan Otomasi |
|---|---|---|---|---|---|---|---|
| **Laporan Daftar Item lengkap** (`/menulapmasteritemfull`) | Master SKU, kategori, merek, supplier, harga pokok/jual, rak | `Dari/Sampai Item`, `Jenis`, `Sub Jenis`, `Merek`, `Tanggal Buat`, `Supplier`, `Rak`, `Gudang`, `Tipe Item`, Mode Harga (`Satu Harga`/`Satuan`/`Level`/`Jumlah`) | Per `Gudang` (perlu cek opsi `-- Semua --`) | *Preview tidak dijalankan* (menghindari beban 15.614 item pada produksi) | Volume besar (15.614 SKU) berisiko timeout jika tanpa segmentasi filter | Sedang pada akun saat ini (ada tombol `Disain`) | **Tinggi** (frekuensi mingguan/harian dengan segmentasi jenis/gudang jika perlu) |
| **Laporan Penjualan Per Item** (`/menulapjualperitem`) | Sales velocity, rata-rata penjualan, *fast moving*, tren per cabang | `Dari/Sampai Item`, `Tanggal Dari/Sampai` (datetime), `Pelanggan`, `Sales`, `Gudang`, `Jenis`, `Sub Jenis`, `Merek`, `Tipe` (6 checkbox), Template (`Laporan Jual Per Item`, `Per Jenis`, `Per Merek`, `Per Pelanggan`, `Per Retur`, dll.) | Per `Gudang` (1 cabang/tarikan atau cek semua) | Preview 1 hari (`BO`, `2026-12-01`) terverifikasi membuka Stimulsoft; sampel ekspor menghasilkan `Invoice.xlsx` (`.xlsx` valid, 4 *merged cells* pada mode default) | Ekspor default Excel mengandung header visual & *merged cells*; wajib uji opsi `Export Data Only` atau `Data → CSV` | Sedang pada akun saat ini (tombol `Disain`, `Baru`, `Hapus`) | **Sangat Tinggi** (tarikan harian/mingguan per cabang untuk jendela 30/60/90 hari) |
| **Laporan Pesanan Pembelian** (`/menulappesananpembelian`) | Monitoring *outstanding PO* (belum diterima / diterima sebagian) | `Dari/Sampai No Transaksi`, `Periode Dari/Sampai`, `Dari/Sampai Supplier`, `Gudang`, **`Diterima`** (default `Semua Data`), `User` | Per `Gudang` | *Filter terverifikasi; kolom detail preview belum diverifikasi* (0 PO di default `BO`) | Perlu verifikasi apakah template memuat kuantitas `Pesan` vs `Terima` per SKU (bukan hanya total header PO) | Sedang (tombol `Disain`, `Baru`, `Hapus`) | **Tinggi** |
| **Laporan Pembelian Per Item** (`/menulappembelianperitem`) | Histori pembelian aktual, evaluasi harga beli & supplier, pendekatan *lead time* | `Dari/Sampai Item`, `Periode Dari/Sampai`, `Dari/Sampai Supplier`, `Gudang`, `Jenis`, `Sub Jenis`, `Tipe` | Per `Gudang` | *Filter terverifikasi; kolom detail preview belum diverifikasi* | Perlu verifikasi kolom diskon/PPN dan apakah nomor PO sumber ikut tercetak untuk hitung *lead time* aktual | Sedang (tombol `Disain`, `Baru`, `Hapus`) | **Tinggi** |
| **Laporan Mutasi Item** (`/menulapmutasiitem`) | **Snapshot stok aktual & nilai persediaan multi-cabang sekaligus**, mutasi masuk/keluar | `Periode s/d` (datetime), **`Gudang s/d`** (**range multi-gudang!**), `Jenis`, `Sub Jenis`, `Merek`, `Supplier`, checkbox `Tampil stok Nol`, `Hanya tampil item tidak dijual` | **Multi-cabang sekaligus** via range `Gudang s/d` | **Terverifikasi (1-day preview):** `Kode Item`, `Nama Item`, `Dept.`, `Satuan`, `Awal`, `Nilai`, `Masuk`, `Nilai`, `Keluar`, `Nilai`, `Akhir`, `Nilai` | Sangat kuat untuk snapshot stok semua cabang sekaligus; jika `Tampil stok Nol` dicentang, output bisa sangat besar | Sedang (tombol `Disain`, `Baru`, `Hapus`) | **Sangat Tinggi** (kandidat utama snapshot stok harian semua cabang) |
| **Laporan Item Tidak Laku** (`/menulapitemtidaklaku`) | Identifikasi *dead stock* dan *slow moving* | `Periode` (bulan), `Tahun`, `Jenis`, `Merek`, `Sub Jenis`, `Gudang`, Kriteria (`Tidak Terjual Sama Sekali` vs `Jumlah lebih kecil dari : N`) | Per `Gudang` | *Filter terverifikasi; kolom preview belum diverifikasi* | Granularitas berbasis bulan kalender; untuk fleksibilitas penuh, lebih akurat dihitung dari gabungan `Mutasi Item` + `Penjualan Per Item` | Sedang (tombol `Disain`, `Baru`, `Hapus`) | **Sedang** (cukup sebagai *cross-check* validasi) |
| **Laporan Item Transfer** (`/menulapitemtransfer`) | Histori transfer antarcabang & validasi barang dalam perjalanan | `No. Transaksi s/d`, `Per Tgl Trs s/d`, `Gudang` (asal), `Gudang Tujuan` | Pasangan gudang asal → tujuan | *Filter terverifikasi; kolom preview belum diverifikasi* | Perlu cek pula `Laporan Pesanan Item Transfer` untuk transfer yang masih *in-transit* / belum diterima | Sedang (tombol `Disain`, `Baru`, `Hapus`) | **Tinggi** |

**Identitas Unik Produk:** Teridentifikasi tiga pengenal di `Daftar Item`: `Kode Item` (kunci primer lintas semua laporan), `Barcode`, dan `SKU`. **Rekomendasi kunci join utama:** `Kode Item` + `Dept.` (kode cabang/gudang) + `Satuan`.

**Sumber Tambahan yang Teridentifikasi di Katalog (Belum Diaudit Mendalam):**
- `Laporan Retur Penjualan per Item` & `Laporan Retur Pembelian` (penting untuk menghitung *net sales* agar rekomendasi order tidak bias oleh retur).
- `Analisa Laba Jual Detail AVG` (margin & HPP rata-rata untuk prioritas pembelian berbasis profitabilitas).
- `Laporan Pesanan Item Transfer` (stok *in-transit* antarcabang).

---

## C. Data Gap Analysis (Kebutuhan Purchasing Intelligence)

| Metrik / Kebutuhan | Data Diperlukan | Ketersediaan di Ketoko | Status Gap | Dampak & Mitigasi |
|---|---|---|---|---|
| **Penjualan Rata-rata & Sales Velocity** | Qty terjual per SKU per cabang per hari/periode + Retur Penjualan | `Laporan Penjualan Per Item` + `Laporan Retur Penjualan per Item` | **Tersedia** (perlu konfirmasi detail kolom retur & timestamp/tanggal per baris) | Dapat dihitung deterministik untuk jendela 7/30/60/90 hari. |
| **Stok Aktual per Cabang** | Qty akhir per `Kode Item` × `Dept.` | `Laporan Mutasi Item` (`Dept.`, `Akhir`, `Nilai`) | **Tersedia (Multi-Cabang)** | Sangat baik — 1 tarikan range gudang mencakup `BO`, `UTM`, `TSBJ`, `TSBS`, `TSSR`, `TSGD`. |
| **Stock Coverage (Days of Supply)** | Stok aktual ÷ Sales velocity harian | Turunan dari `Mutasi Item` + `Penjualan Per Item` | **Tersedia (Terhitung)** | Perlu deteksi *stockout days* (hari saat stok = 0) agar velocity tidak terdistorsi (*censored demand*). |
| **Inventory Turnover** | COGS / Qty terjual ÷ Rata-rata stok | `Mutasi Item` (`Awal`, `Akhir`, `Nilai`) + `Laba Jual AVG` / `Penjualan Per Item` | **Tersedia (Terhitung)** | Akurat jika snapshot stok harian mulai disimpan di penyimpanan histori lokal. |
| **Stok Minimum Eksisting** | Nilai `Stok Min` per SKU per gudang | Terlihat di `/stokminimum` (namun tanpa tombol ekspor Excel/CSV) | **Tersedia Parsial** | Perlu cek apakah `Stok Min` muncul di `Laporan Daftar Item lengkap`; jika tidak, sistem dapat menghitung *dynamic ROP* secara independen. |
| **Lead Time Supplier** | Rata-rata & deviasi hari dari tanggal PO hingga barang diterima | **Tidak ada kolom Lead Time** di `Daftar Supplier`. Di `/pesanbelilist` ada `Tanggal` & `Tanggal Kirim` (estimasi), namun realisasi tanggal penerimaan per PO belum terverifikasi di satu tabel | **GAP KRITIS** | **Dampak:** Reorder Point & Safety Stock tidak bisa akurat tanpa lead time. **Mitigasi:** Buat tabel referensi lokal `supplier_parameters` (default lead time per supplier/kategori, disempurnakan secara bertahap dari selisih tanggal PO vs Pembelian). |
| **Safety Stock, Reorder Point (ROP), Target Stock** | Sales velocity, variabilitas penjualan, lead time, *service level* | Tidak dihitung otomatis oleh Ketoko | **Dihitung di Engine Lokal** | Dapat dihitung deterministik begitu histori penjualan harian & tabel parameter lead time/service level tersedia. |
| **Outstanding Purchase Order** | Qty `Pesan − Terima` per SKU per gudang untuk PO berstatus belum selesai | `Laporan Pesanan Pembelian` (filter `Diterima`) & `/pesanbelilist` (`Jumlah Pesan`, `Jumlah Terima`) | **Perlu Verifikasi Level Item** | Di `/pesanbelilist` hanya terlihat total header PO; wajib verifikasi bahwa `Laporan Pesanan Pembelian` menampilkan rincian **per SKU** agar tidak terjadi *double ordering*. |
| **Rekomendasi Transfer Antarcabang** | Stok aktual & velocity semua cabang (`TSGD`, `UTM`, `TSBJ`, `TSBS`, `TSSR`) + transfer *in-transit* | `Laporan Mutasi Item` + `Laporan Penjualan Per Item` + `Laporan Pesanan Item Transfer` | **Tersedia (Perlu Cek In-Transit)** | Sangat layak: cabang defisit dipasangkan dengan `TSGD` (Warehouse) atau cabang *overstock* sebelum menyarankan PO baru ke supplier. |
| **Estimasi Biaya Pembelian & Evaluasi Supplier** | Harga beli terakhir, HPP AVG, potongan, pajak, perbandingan antar-supplier | `Laporan Pembelian Per Item`, `Daftar Item` (`Harga Pokok`, `HPP AVG`), `/historyhb` | **Tersedia** | Perlu verifikasi kolom `Diskon/Potongan` dan `PPN` pada ekspor `Laporan Pembelian Per Item`. |
| **Karakteristik Sparepart: Substitusi & Kompatibilitas SKU** | Relasi SKU ekuivalen / lintas tipe HP / OEM vs Original / *pack size* / MOQ | **Tidak ditemukan** struktur relasi substitusi/kompatibilitas di master Ketoko | **GAP DOMAIN KRITIS** | **Jangan pernah menggabungkan SKU hanya berdasarkan kemiripan nama.** Wajib buat tabel master lokal `sku_equivalence_group` (kurasi manual tim purchasing) jika ingin menggabungkan demand/stok antar-SKU kompatibel, serta tabel `sku_purchasing_rules` (MOQ, kelipatan order, status *discontinued*). |

---

## D. Automation Feasibility Assessment

### 1. Evaluasi Teknis Ketoko

| Faktor | Evaluasi Berdasarkan Temuan Aktual | Tingkat Risiko |
|---|---|---|
| **Stabilitas Navigasi** | SPA Angular 11 + DevExtreme dengan URL route bersih (`/menulapmutasiitem`, `/menulapjualperitem`). Navigasi langsung ke route lebih stabil daripada klik bertingkat di `dx-treeview`. | Rendah–Sedang |
| **Persistensi & Kedaluwarsa Sesi** | Sesi kemungkinan berbasis cookie server (tidak ada token di `localStorage`). Waktu kedaluwarsa (*session timeout*) **belum terverifikasi**; otomasi harus mendeteksi redirect ke halaman login dan berhenti aman (*fail-closed*). | Sedang |
| **Perubahan Antarmuka** | Ketoko adalah SaaS (`2.3.1.3`); update UI DevExtreme atau Stimulsoft dapat mengubah selector DOM. Gunakan selector berbasis teks/ARIA/label, bukan CSS class dinamis. | Sedang |
| **Pagination vs Export** | Halaman daftar memakai pagination 50 baris/halaman (313 halaman untuk 15.614 SKU) — **hindari**. Modul Laporan Stimulsoft mengekspor langsung ke `.xlsx`/`CSV` dalam 1 aksi. | Rendah (jika via Laporan) |
| **Loading, Timeout & Beban Server** | Laporan besar (`Daftar Item lengkap` 15.614 SKU atau `Mutasi Item` dengan stok nol dicentang) dapat memakan waktu render lama di `psx-svc-001.ketoko.id`. Wajib pakai timeout konservatif, *rate limiting*, dan jalankan di luar jam operasional kasir (mis. 06:00 atau 22:30 WIB). | Sedang–Tinggi |
| **Validasi Kelengkapan Laporan** | Risiko ekspor kosong/terpotong karena *session timeout*, filter salah cabang, atau popup Stimulsoft belum selesai render. Wajib ada validasi pasca-unduh (ukuran file > 0, header kolom cocok, jumlah baris dalam rentang wajar, periode & kode gudang sesuai). | Sedang |
| **Keamanan Kredensial** | Jangan hardcode password. Gunakan akun khusus *read-only* dengan kredensial di *OS keyring / environment secret* lokal, atau *manual login* berkala jika sesi panjang. | Tinggi (jika akun belum read-only) |
| **Maintainability & Biaya Operasional** | Biaya infrastruktur sangat rendah (dapat berjalan di PC/mini-server lokal kantor dengan Node.js + Python). Pemeliharaan utama hanya penyesuaian selector bila Ketoko melakukan update minor. | Rendah |

### 2. Perbandingan Pendekatan Otomasi

| Pendekatan | Kelebihan | Kekurangan | Kesesuaian untuk Monitoring Rutin |
|---|---|---|---|
| **Playwright MCP** | Cocok untuk eksplorasi ad-hoc interaktif oleh AI agent. | Bergantung pada LLM setiap kali jalan (mahal, lambat, non-deterministik, risiko halusinasi klik di aplikasi produksi). | **Tidak direkomendasikan** untuk job harian. |
| **Playwright CLI / `@playwright/test`** | Bagus untuk E2E testing & codegen selector. | Membawa overhead test-runner/assertion yang tidak relevan untuk pipeline data terjadwal. | **Kurang tepat** (hanya berguna saat *debugging* selector). |
| **Standalone Playwright Script (`playwright-core` / Node.js)** | **Deterministik**, cepat, biaya nol token LLM, mudah dipasangi **network-level read-only guard** (memblokir mutasi), logging terstruktur, dan retry terkontrol. Browser Chromium sudah ada di cache lokal. | Membutuhkan pemeliharaan script jika UI Ketoko berubah. | **PALING DIREKOMENDASIKAN** (paling sederhana, aman, andal, dan efisien). |
| **Alternatif: Official API / Ekspor Manual Terjadwal** | Jika Ketoko menyediakan API resmi atau fitur *scheduled email report*, jauh lebih stabil daripada UI automation. | Belum terverifikasi apakah Ketoko menyediakan API resmi untuk tenant (tidak boleh mengakses API internal tanpa izin). | **Layak ditanyakan ke support Ketoko** secara paralel sebelum coding dimulai. |

---

## E. Security and Risk Assessment

### 1. Identifikasi Risiko & Kesenjangan Kontrol

| Risiko | Kondisi Saat Ini (Terverifikasi) | Tingkat Risiko | Mitigasi Wajib |
|---|---|---|---|
| **Hak Akses Berlebih (Non-Read-Only Account)** | Akun aktif saat audit memiliki tombol `add/edit/trash` di master/transaksi serta `Disain/Baru/Hapus` di halaman laporan. | **KRITIS** | **Wajib** buat grup baru di `Pengaturan → Data User → Kelompok Akses User` (`/aksesuser`) khusus `AUDITOR_READONLY` yang hanya memiliki izin **Lihat/Cetak Laporan** dan mencabut seluruh izin Tambah, Ubah, Hapus, Transaksi, Pengaturan, serta `Disain/Baru/Hapus` laporan. |
| **Ketidakpastian ToS / Izin Automation Ketoko** | Belum ada konfirmasi tertulis dari penyedia Ketoko bahwa *browser automation* untuk ekspor laporan rutin diizinkan. | **TINGGI** | Konfirmasi resmi ke pihak Ketoko (sekaligus tanyakan ketersediaan fitur API resmi / *scheduled export*). Jika tidak diizinkan, gunakan ekspor manual 5 menit/hari oleh staf lalu proses otomatis di lokal. |
| **Efek Samping Klik Tidak Sengaja (Mis. `Disain`/`Hapus` Laporan)** | Tombol `Print` berdampingan langsung dengan `Disain`, `Baru`, dan `Hapus` di halaman filter laporan. | **TINGGI** | Selain mencabut izin di role Ketoko, terapkan **DOM Allowlist** di script (hanya boleh klik elemen dengan label terverifikasi `Print`, `Save`, `Microsoft Excel`, `OK`) dan **Explicit Denylist** pada teks `Simpan`, `Hapus`, `Baru`, `Disain`, `Tambah`, `Proses Transaksi`. |
| **Mutasi via HTTP Request di Balik Layar** | Aplikasi SPA dapat mengirim request `POST` saat memicu preview laporan (mis. ke `previewrep.php`), namun endpoint mutasi data juga menggunakan `POST`/`PUT`/`DELETE`. | **SEDANG–TINGGI** | Terapkan **Network-Level Security Guard** di Playwright (`page.route`): blokir seluruh `PUT`/`PATCH`/`DELETE`, dan untuk `POST` terapkan *strict URL allowlist* (hanya endpoint login & preview laporan yang terverifikasi, *default deny* untuk endpoint lain). |
| **Kebocoran Data Sensitif (PII & Finansial)** | Laporan penjualan/supplier dapat memuat data pelanggan, harga pokok, dan omzet. | **SEDANG** | Simpan seluruh file hasil ekspor & database analitik **100% lokal** di jaringan internal perusahaan; jangan mengirim data mentah (nama pelanggan, harga beli, omzet) ke layanan AI eksternal tanpa anonimisasi/persetujuan. |
| **Beban pada Server Produksi Ketoko** | Penarikan laporan besar di jam sibuk dapat memperlambat kasir toko. | **SEDANG** | Jadwalkan penarikan hanya **1× sehari di luar jam operasional** (mis. 06:00 WIB) dengan jeda antar-laporan (5–10 detik) dan batasan jendela tanggal inkremental (bukan menarik seluruh histori setiap hari). |

---

## F. Proposed Architecture (Minimum Viable & Aman — Tanpa Implementasi)

Prinsip desain: **sederhana, lokal-first, deterministik untuk angka, *fail-closed*, dan *human-in-the-loop***.

```mermaid
flowchart LR
    A["Scheduler Lokal (Cron / Systemd Timer, 06:00 WIB)"] --> B["Data Acquisition: Standalone Playwright (Akun Read-Only + Network/DOM Guard)"]
    B -->|"Ekspor Resmi Stimulsoft (XLSX Data-Only / CSV)"| C["Raw Landing Zone (Folder Lokal Bertanggal)"]
    C --> D["Data Validation (Schema, Row Count, Period, Branch Check)"]
    D -->|"Gagal -> Stop & Alert"| H["Notifikasi Ringkas (Telegram/Email/WA Internal)"]
    D -->|"Lolos"| E["Local Analytical Store (SQLite / DuckDB) + Master Parameter Lokal (Lead Time, MOQ, Substitusi SKU)"]
    E --> F["Deterministic Purchasing Engine (Python: Velocity, Coverage, ROP, Safety Stock, Transfer, PO Draft)"]
    F --> G["Excel Report Generator (openpyxl / xlsxwriter: Actionable Sheets)"]
    F -.->|"Opsional: Ringkasan Anonim"| I["AI Narrative Layer (Ringkasan Prioritas & Anomali)"]
    G --> J["Human Review & Approval (Tim Purchasing)"]
    J -->|"Input Manual PO di Ketoko"| K["Ketoko POS (Tidak Ada Write Otomatis)"]
```

### Rincian Komponen Rekomendasi
1. **Technology Stack Minimum:**
   - **Acquisition:** Node.js + `playwright-core` (menggunakan Chromium lokal) — hanya bertugas membuka route laporan yang diizinkan, mengisi filter, mengunduh file ekspor resmi, dan menutup browser.
   - **Validation, Storage & Engine:** Python 3 + `DuckDB` (atau `SQLite`) + `pandas`/`polars` + `openpyxl`. Tidak perlu server database berat, Docker kompleks, atau *message broker*.
2. **Data Acquisition & Security Guard:**
   - Wajib menggunakan akun **Read-Only** Ketoko.
   - **3 lapis pengaman:** (1) Role Read-Only di Ketoko, (2) Playwright `page.route()` *default-deny* untuk metode/endpoint mutasi, (3) *Strict UI selector allowlist* + deteksi halaman tak terduga (*fail-closed* jika diarahkan ke form transaksi).
3. **Data Validation (Gerbang Kualitas):**
   - Verifikasi file non-kosong, struktur kolom sesuai skema, kode cabang lengkap (`BO`, `UTM`, `TSBJ`, `TSBS`, `TSSR`, `TSGD`), tidak ada duplikasi baris kunci (`Kode Item + Dept + Tanggal`), dan *sanity check* jumlah baris vs rata-rata 7 hari terakhir.
4. **Penyimpanan Histori:**
   - Simpan snapshot stok harian (`Mutasi Item`) dan histori penjualan/pembelian di SQLite/DuckDB lokal. Ini memecahkan dua keterbatasan Ketoko sekaligus: membangun **riwayat *stockout days*** (agar velocity akurat) dan **riwayat *lead time* aktual** dari waktu ke waktu.
5. **Calculation Engine (100% Deterministik):**
   - Hitung: *Net Sales Velocity* (7/30/60/90 hari, dikoreksi *stockout days*), *Stock Coverage*, *Inventory Turnover*, klasifikasi **ABC-XYZ** + **Fast / Slow / Dead / Overstock**, **Transfer Suggestion** (prioritas ambil dari `TSGD` atau cabang *overstock* sebelum order baru), **Safety Stock**, **ROP**, **Suggested Order Qty** (dikurangi *Outstanding PO* & *In-Transit Transfer*, dibulatkan ke MOQ), serta **Estimasi Anggaran Pembelian**.
6. **Penggunaan AI (Dipisahkan Secara Tegas):**
   - **Jangan** gunakan AI untuk menghitung kuantitas order atau menggabungkan SKU.
   - AI bersifat **opsional** di lapisan akhir hanya untuk membuat ringkasan eksekutif naratif (mis. 5 prioritas utama hari ini, anomali lonjakan penjualan/harga beli) menggunakan data agregat yang telah dianonimkan.
7. **Output Laporan Excel (Siap Eksekusi Tim Purchasing):**
   - Sheet 1: `Executive_Summary` (KPI stok, total estimasi anggaran, jumlah SKU kritis).
   - Sheet 2: `Order_Recommendation` (urut prioritas risiko habis stok, dikelompokkan per Supplier, siap di-review).
   - Sheet 3: `Interbranch_Transfer` (rekomendasi distribusi dari `TSGD`/cabang surplus ke cabang defisit).
   - Sheet 4: `Dead_Slow_Overstock` (daftar stok mengendap untuk promo/clearance).
   - Sheet 5: `Price_Supplier_Watch` (kenaikan harga beli signifikan & perbandingan supplier).
   - Sheet 6: `Data_Quality_Log` (timestamp tarikan, status validasi, warning jika ada cabang/laporan gagal).
8. **Penjadwalan, Logging, Error Handling & Testing:**
   - Penjadwalan lokal via `cron` / `systemd timer` di luar jam ramai (06:00 WIB).
   - *Structured JSON logging* (tanpa kredensial/PII), *screenshot-on-failure* terbatas pada pesan error, notifikasi ringkas ke tim jika job gagal (*no silent failure*).
   - Pengujian calculation engine menggunakan **unit test** pada dataset sintetis/ekspor sampel lokal (tidak pernah melakukan pengujian terhadap Ketoko produksi).
9. **Jalur Integrasi ERP/POS Masa Depan:**
   - Karena arsitektur memisahkan lapisan **Acquisition Adapter** (Ketoko Playwright) dari **Canonical Local Data Model** (`items`, `stock_snapshots`, `sales_daily`, `purchases`, `open_pos`, `transfers`), jika perusahaan suatu saat beralih ke ERP/POS sendiri atau Ketoko menyediakan API resmi, cukup mengganti *Adapter* tanpa menulis ulang *Calculation Engine* maupun *Excel Generator*.

---

## G. Implementation Roadmap

*(Hanya rekomendasi tahapan — tidak ada implementasi pada tahap audit ini.)*

| Fase | Ruang Lingkup | Dependensi | Risiko Utama | Kriteria Keberhasilan |
|---|---|---|---|---|
| **Fase 0: Prasyarat Tata Kelola & Keamanan** (1 minggu) | 1) Buat role & akun `READ-ONLY` di Ketoko (`/aksesuser`, `/listuser`). 2) Konfirmasi kebijakan *automation* / ketersediaan API resmi ke support Ketoko. 3) Verifikasi sampel file `Export Data Only` / `Data → CSV` secara manual oleh pengguna pada 4 laporan inti (`Mutasi Item`, `Penjualan Per Item`, `Pesanan Pembelian`, `Pembelian Per Item`). | Persetujuan manajemen & admin Ketoko | Akun read-only terlalu ketat (tidak bisa buka laporan) atau masih menyisakan tombol `Disain`/`Hapus` | Akun read-only teruji hanya bisa melihat & mengekspor 4 laporan inti tanpa tombol mutasi; izin jalur pengambilan data jelas. |
| **Fase 1: PoC Engine Lokal (Manual Export First)** (1–2 minggu) | Bangun parser + SQLite/DuckDB + *Deterministic Calculation Engine* + generator Excel menggunakan file ekspor manual dari Fase 0. Susun tabel referensi lokal `supplier_parameters` (lead time) & `sku_purchasing_rules` (MOQ/substitusi). | Sampel laporan resmi dari Fase 0 | Struktur kolom ekspor berbeda antar-template atau ada *merged cells* | Laporan Excel rekomendasi pembelian & transfer diverifikasi akurat oleh tim purchasing secara *side-by-side* dengan hitungan manual. |
| **Fase 2: Automated Read-Only Acquisition** (1–2 minggu) | Bangun Standalone Playwright Script (hanya jika Fase 0 mengizinkan otomasi) dengan akun read-only, *network/DOM read-only guard*, validasi kualitas data, dan logging. | Izin Fase 0 + skema parser stabil dari Fase 1 | *Session timeout*, timeout render laporan besar, perubahan minor UI | 7 hari berturut-turut penarikan otomatis berjalan sukses di luar jam operasional dengan 0 error & 0 insiden keamanan. |
| **Fase 3: Stabilisasi, Histori & Optimasi** (Berkelanjutan) | Akumulasi snapshot stok harian (30–90 hari) untuk koreksi *stockout days*, kalibrasi *lead time* aktual, pemantauan kenaikan harga supplier, dan opsional ringkasan eksekutif. | Data historis dari Fase 2 | *Drift* akurasi rekomendasi jika master substitusi/MOQ tidak dirawat | Penurunan *stockout* item *fast-moving*, pengurangan *overstock* via transfer antarcabang, dan penghematan waktu rekap harian. |

---

## H. Audit Activity Log

### 1. Daftar Halaman yang Dikunjungi & Tindakan Browser (100% Read-Only)

| No | Halaman / URL Bersih | Jenis Tindakan Browser | Keterangan & Hasil |
|---|---|---|---|
| 1 | `https://pos.ketoko.co.id/` → redirect `/home` | Navigasi URL (`navigate_page`), baca DOM (`evaluate_script`) | Sesi sudah login (`Ketoko.co.id 2.3.1.3`); observasi header, 4 judul widget dashboard, dan struktur penuh `dx-treeview` sidebar (termasuk label submenu `Pengaturan` tanpa membuka halaman pengaturan). |
| 2 | `/menulaporan` | Klik menu `Laporan`, snapshot & baca DOM | Katalogisasi 16 kategori tab dan 81 nama laporan. |
| 3 | `/listdept` | Navigasi & baca DOM/snapshot | Identifikasi 6 kode Dept./Gudang dan struktur kolom (tanpa mencatat PII). |
| 4 | `/listitem` | Klik submenu `Daftar Item`, baca DOM | Identifikasi 13 kolom, filter, skala 15.614 SKU (313 halaman), ketiadaan tombol ekspor. |
| 5 | `/listsupp` | Klik submenu `Daftar Supplier`, baca DOM/snapshot | Identifikasi 9 kolom, skala ~51–100 supplier, ketiadaan kolom lead time & tombol ekspor. |
| 6 | `/kartustok` | Klik submenu `Kartu Stok`, baca DOM/snapshot | Identifikasi filter per 1 SKU & 9 kolom, hanya tombol `Cetak`. |
| 7 | `/stokminimum` | Klik submenu `Stock Minimum`, baca DOM/snapshot | Verifikasi sifat read-only grid, 7 kolom, filter per gudang, hanya tombol `Cetak`. |
| 8 | `/pesanbelilist` | Klik submenu `Pesanan Pembelian`, baca DOM | Identifikasi 13 kolom (`Jumlah Pesan`, `Jumlah Terima`, `Tanggal Kirim`), filter status PO, tanpa tombol ekspor. |
| 9 | `/historyhb` | Klik submenu `History Harga Beli`, baca DOM | Identifikasi 9 kolom, tanpa filter gudang, tanpa tombol ekspor. |
| 10 | `/menulapmasteritemfull`, `/menulapjualperitem`, `/menulappesananpembelian`, `/menulappembelianperitem`, `/menulapmutasiitem`, `/menulapitemtidaklaku`, `/menulapitemtransfer` | Buka layar filter laporan & snapshot | Pemetaan filter cabang, periode, status, dan tombol kontrol pada 7 laporan kunci. |
| 11 | `https://psx-svc-001.ketoko.id/repjs/previewrep.php` (Tab baru × 2) | Klik `Print` (preview) dengan cakupan **1 hari** (`2026-12-01` s/d `2026-12-01`, `BO`) pada `Laporan Penjualan Per Item` dan `Laporan Mutasi Item` | Verifikasi engine **Stimulsoft Reports.JS Viewer**, opsi ekspor (`Microsoft Excel` + `Export Data Only`, `Data`, `PDF`), kolom aktual `Mutasi Item`, lalu kedua tab ditutup. |

### 2. File yang Diunduh (Sampel Terbatas)
- **1 file sampel 1 hari:** `/home/alwi/Downloads/Invoice.xlsx` (16.740 byte) — hasil ekspor `Save → Microsoft Excel → OK` dari `Laporan Jual Per Item Per Pelanggan` (tanggal `2026-12-01` s/d `2026-12-01`, `BO`, 0 transaksi). Diperiksa secara lokal hanya struktur XML-nya (1 sheet `Page 1`, 7 baris, 4 *merged cell ranges*) tanpa membaca/mencatat data sensitif.

### 3. Tindakan yang Dilewati Karena Alasan Keamanan / Kehati-hatian
- **Tidak membuka** halaman `Pengaturan` mana pun (`/aksesuser`, `/listuser`, `/pengaturanumum`, `/dataperusahaan`, dll.) — hanya membaca nama & route dari sidebar DOM.
- **Tidak mengklik** tombol mutasi/aksi pada seluruh halaman daftar (`add`, `edit`, `copy`, `trash`, `Proses`, `Cetak`, `Buka Transaksi`, `Satuan Salah`, `Tambah Data Marketplace`).
- **Tidak mengklik** tombol `Disain`, `Baru`, `Hapus`, maupun tombol `Print` (cetak ke printer) di dalam Stimulsoft Viewer.
- **Tidak mem-preview** `Laporan Daftar Item lengkap` (15.614 item) untuk menghindari beban berat pada server produksi.
- **Tidak mengklik** `Mode Layout` toggle, tombol notifikasi, maupun tombol profil akun di header.
- **Tidak menyentuh** API internal, database, cookie/token, maupun instalasi paket/konfigurasi lokal.

### 4. Keterbatasan Akses, Anomali & Hal yang Belum Dapat Diverifikasi
- **Anomali minor:** Satu pemanggilan `evaluate_script` di fase 3B mengalami timeout pada prompt izin; segera dilanjutkan dengan `take_snapshot`/`take_screenshot` tanpa bypass. Tidak ada perubahan state aplikasi yang tak terduga selama audit.
- **Belum dapat diverifikasi secara langsung:**
  1. Detail kolom aktual di dalam preview `Laporan Pesanan Pembelian` (apakah menampilkan rincian `Jumlah Pesan` vs `Jumlah Terima` per SKU), `Laporan Pembelian Per Item`, `Laporan Daftar Item lengkap`, `Laporan Item Tidak Laku`, `Laporan Item Transfer`, dan `Laporan Retur Penjualan per Item`.
  2. Kebersihan struktur file hasil opsi **`Export Data Only`** dan **`Data → CSV`** pada Stimulsoft Viewer (baru menguji ekspor default `.xlsx`).
  3. Durasi *session timeout* login Ketoko dan ketersediaan opsi `-- Semua Gudang --` pada laporan selain `Mutasi Item`.
  4. Granularitas hak akses pada `Kelompok Akses User` (apakah izin `Disain/Baru/Hapus` laporan dapat dipisahkan dari izin `Lihat/Cetak` laporan).
  5. Ketentuan resmi tertulis (ToS) penyedia Ketoko mengenai *browser automation* dan ketersediaan API resmi.

---

## Validasi Akhir (Self-Check Bagian 12)

### Kepatuhan Protokol Read-Only
Berdasarkan seluruh tindakan yang dieksekusi dan dicatat dalam *Audit Activity Log* di atas:
- Seluruh navigasi dilakukan pada halaman daftar, filter laporan, dan preview laporan read-only.
- Tidak ada tindakan pembuatan transaksi, pengisian form bisnis, klik tombol tambah/ubah/hapus/simpan/submit/disain, perubahan konfigurasi sistem, akses langsung ke API internal, maupun pengiriman data bisnis ke pihak eksternal.
- Tidak ada paket/dependency baru yang dipasang maupun file proyek lokal yang diubah atau ditimpa.
- *(Catatan kejujuran audit: verifikasi dilakukan berdasarkan bukti observasi tindakan dan state UI selama sesi; kami tidak mengklaim secara absolut terhadap log internal backend Ketoko yang berada di luar akses audit.)*

### Pemisahan Status Informasi
- **Temuan Terverifikasi:** Lingkungan lokal (Node/Chrome/Playwright cache), versi & stack Ketoko (`2.3.1.3`, Angular 11.2.1 + DevExtreme + Stimulsoft Reports.JS), 6 kode Dept./Gudang, skala 15.614 SKU, struktur filter/kolom 7 halaman daftar & 7 halaman filter laporan, kolom aktual `Laporan Mutasi Item`, keberadaan menu `Kelompok Akses User`, dan format `.xlsx` hasil ekspor sampel.
- **Asumsi:** Pengguna menilai penggunaan otomasi read-only internal non-abusive dapat diterima; jadwal tarikan pukul 06:00 WIB dianggap di luar jam puncak kasir; *lead time* awal dapat diisi manual oleh tim purchasing.
- **Interpretasi:** Tidak adanya token di `localStorage`/`sessionStorage` mengindikasikan autentikasi berbasis cookie/in-memory; `Laporan Mutasi Item` dengan range gudang merupakan kandidat terkuat untuk snapshot stok multi-cabang.
- **Keterbatasan & Belum Terverifikasi:** Tercantum rinci pada Bagian H.4 di atas (kolom detail beberapa laporan yang belum di-preview, output `Export Data Only`/`CSV`, *session timeout*, granularitas role Ketoko, dan ToS tertulis Ketoko).
- **Risiko:** Akun belum read-only (kritis), izin ToS belum tertulis (tinggi), tombol `Disain/Baru/Hapus` berdampingan dengan `Print` (tinggi), beban server jika menarik full-catalog tanpa filter (sedang–tinggi), dan ketiadaan data lead time/substitusi sparepart (tinggi secara bisnis).
- **Rekomendasi:** Tercantum pada Bagian A.4, E, F, dan G. Seluruh implementasi ditahan dan memerlukan persetujuan eksplisit terpisah dari pengguna.
