# Ketoko UI & Route Map (Fast Reference untuk AI Agent)

> **Baseline Terverifikasi:** `Ketoko.co.id 2.3.1.3 — Inspirasibiz / Inspirasi Media Kreatif`
> **Tanggal Verifikasi:** 2026-12-01
> **Aturan:** Gunakan peta ini sebagai referensi utama. **Jangan melakukan full scan ulang** ke `https://pos.ketoko.co.id/` kecuali versi di footer berubah dari `2.3.1.3`, terjadi anomali UI/UX, atau pengguna meminta audit targeted pada bagian yang belum diverifikasi.

---

## 1. Karakteristik Teknis Frontend (Terverifikasi)

- **URL Produksi:** `https://pos.ketoko.co.id/` (redirect ke `/home` saat sudah login).
- **Framework:** SPA **Angular 11.2.1** + **DevExtreme** (`dx-treeview`, `dx-toolbar`, `dx-data-grid`, `dx-tabpanel`).
- **Indikator Header:** Nama perusahaan/cabang di header (`TOLERANT SMARTPHONE [BO]`) bersifat **label statis**, bukan dropdown switcher.
- **Session Storage:** Tidak ada token auth di `localStorage`/`sessionStorage` (hanya key preferensi UI); indikasi kuat sesi berbasis HTTP cookie / in-memory.
- **Report Viewer Engine:** **Stimulsoft Reports.JS Viewer** di tab baru (`https://psx-svc-001.ketoko.id/repjs/previewrep.php`).
  - Toolbar viewer: `Print`, `Open`, `Save`, `Page X of Y`, `100%`, `Single Page`.
  - Opsi ekspor di bawah `Save`: `Microsoft Excel` (menghasilkan `.xlsx`; di `Export Settings → Settings` terdapat checkbox **`Export Data Only`**), `Data` (CSV/JSON/XML/DBF), `Adobe PDF`, `HTML`, `Text`, `Microsoft Word`, `OpenDocument Calc`, dll.
  - Catatan sampel `.xlsx` default (`Export Data Only` OFF): menghasilkan 1 sheet `Page 1` dengan *merged cell* pada header visual.

---

## 2. Daftar Dept./Gudang (Terverifikasi di `/listdept`)

| Kode | Fungsi | Keterangan |
|---|---|---|
| `BO` | Utama | BACKOFFICE |
| `UTM` | Utama | TOLERANT SMARTPHONE |
| `TSBJ` | Cabang | TOLERANT BANJARAN |
| `TSBS` | Cabang | TOLERANT BOJONGSOANG |
| `TSSR` | Cabang | TOLERANT SOREANG |
| `TSGD` | Gudang | TOLERANT WAREHOUSE |

---

## 3. Peta Route Laporan Kunci (`/menulaporan` — Jalur Ekstraksi Resmi)

| Laporan | Clean Route | Filter Utama | Cakupan Cabang | Status Verifikasi Detail |
|---|---|---|---|---|
| **Laporan Mutasi Item** *(Prioritas #1 untuk stok multi-cabang)* | `/menulapmutasiitem` | `Periode s/d`, **`Gudang s/d`** (range), `Jenis s/d`, `Sub Jenis s/d`, `Merek s/d`, `Supplier Dari s/d`, checkbox `Tampil stok Nol`, `Hanya tampil item tidak dijual`, `Tampil item dijual` | **Multi-cabang sekaligus** via range `Gudang s/d` | **Kolom terverifikasi (1-day preview):** `Kode Item`, `Nama Item`, `Dept.`, `Satuan`, `Awal`, `Nilai`, `Masuk`, `Nilai`, `Keluar`, `Nilai`, `Akhir`, `Nilai`. |
| **Laporan Penjualan Per Item** *(Prioritas #2 untuk velocity bersih)* | `/menulapjualperitem` | `Dari/Sampai Item`, `Tanggal Dari/Sampai`, `Pelanggan Dari/Sampai`, `Sales`, `Gudang` (**ada `-- Semua Gudang --`**), `Jenis`, `Sub Jenis`, `Merek`, `Tipe` (6 checkbox), `Urut Berdasar`, `Pilih Laporan` (18 template termasuk `Laporan Jual Per Item`, `Laporan Jual Per Item Per Gudang`, `Laporan Jual Per Item Per Retur`) | **Semua Gudang sekaligus** (`-- Semua Gudang --`) atau per `Gudang` | **Terverifikasi (2026-12-11, preview 3H `-- Semua Gudang --`):** Template `Laporan Jual Per Item` memuat `Kode Item`, `Nama Item`, `Jenis`, `Merek`, `Jumlah`, `Satuan`, `Total Harga`; template `Laporan Jual Per Item Per Gudang` mengelompokkan per `Gudang : <KODE>` dengan `Kode Item`, `Nama Item`, `Jenis`, `Jumlah`, `Satuan`, `Total Harga`. *(Tanpa kolom `HPP`/`Rak` — lookup dari `Datasheet_Master.xlsx`.)* |
| **Laporan Retur Penjualan per Item** *(Pengurang Net Sales)* | `/menulapreturjualperitem` | Identik dengan `/menulapjualperitem`, `Gudang` (**ada `-- Semua Gudang --`**), `Pilih Laporan` (4 template: `Laporan Retur Jual Per Item`, `Per Jenis`, `Per Pelanggan`, `Per Sales` — tanpa `Per Gudang`) | **Semua Gudang sekaligus** (`-- Semua Gudang --`) atau per `Gudang` | **Terverifikasi (2026-12-11, preview 7H `-- Semua Gudang --`):** Kolom `Kode Item`, `Nama Item`, `Jenis`, `Jumlah`, `Satuan`, `Total Harga`. **Catatan bug template bawaan Ketoko:** kolom `Nama Item` menampilkan isi `Jenis`, sehingga parser wajib memakai `Kode Item` untuk lookup ke `Datasheet_Master.xlsx`. |
| **Laporan Pesanan Pembelian** *(Prioritas #3 untuk Outstanding PO)* | `/menulappesananpembelian` | `Dari/Sampai No Transaksi`, `Periode Dari/Sampai`, `Dari/Sampai Supplier`, `Gudang`, **`Diterima`** (default `Semua Data`), `User` | Per `Gudang` | Filter terverifikasi. Kolom detail preview (per SKU vs header PO) **belum diverifikasi**. |
| **Laporan Pembelian Per Item** *(Prioritas #4 untuk harga beli & supplier)* | `/menulappembelianperitem` | `Dari/Sampai Item`, `Periode Dari/Sampai`, `Dari/Sampai Supplier`, `Gudang`, `Jenis`, `Sub Jenis`, `Tipe`, `Urut Berdasar` | Per `Gudang` | Filter terverifikasi. Kolom detail preview **belum diverifikasi**. |
| **Laporan Daftar Item lengkap** | `/menulapmasteritemfull` | `Dari/Sampai Item`, `Jenis`, `Sub Jenis`, `Merek`, `Tanggal Buat`, `Supplier`, `Rak`, `Gudang`, `Tipe Item`, `Urut Berdasar`, Mode Harga (`Satu Harga`/`Satuan`/`Level`/`Jumlah`) | Per `Gudang` | Filter terverifikasi. Preview dilewati untuk menghindari beban 15.614 SKU. |
| **Laporan Item Tidak Laku** | `/menulapitemtidaklaku` | `Periode` (bulan), `Tahun`, `Jenis`, `Merek`, `Sub Jenis`, `Gudang`, Kriteria (`Tidak Terjual Sama Sekali` vs `Jumlah lebih kecil dari : N`) | Per `Gudang` | Filter terverifikasi. Kolom detail preview **belum diverifikasi**. |
| **Laporan Item Transfer** | `/menulapitemtransfer` | `No. Transaksi s/d`, `Per Tgl Trs s/d`, `Gudang` (asal), `Gudang Tujuan` | Asal → Tujuan | Filter terverifikasi. Kolom detail preview **belum diverifikasi**. |

*(Laporan lain di `/menulaporan` yang relevan untuk cek lanjutan: `Laporan Retur Penjualan per Item`, `Laporan Retur Pembelian`, `Laporan Pesanan Item Transfer`, `Analisa Laba Jual Detail AVG`, `Laporan Daftar Supplier`.)*

---

## 4. Peta Route Halaman Daftar (Tidak Ada Ekspor Excel/CSV)

Gunakan hanya untuk referensi struktur; **jangan** scrape bulk via pagination UI (50 baris/halaman):

- `/listdept` — Dept./Gudang (6 baris, `Hal 1/1`).
- `/listitem` — Daftar Item (**15.614 item**, `Hal 1/313`, 13 kolom: `Kode Item`, `Barcode`, `SKU`, `Nama Item`, `Stok Fisik`, `Satuan`, `Jenis`, `Merek`, `Rak`, `Harga Pokok`, `HPP Rata-rata (AVG)`, `Harga Jual`, `Keterangan`).
- `/stokminimum` — Stock Minimum (read-only grid, `Hal 1/311`, 7 kolom: `Kode Item`, `Nama Item`, `Satuan`, `Merek`, `Stok`, `Stok Min`, `Supplier`, hanya tombol `Cetak`).
- `/pesanbelilist` — Pesanan Pembelian (13 kolom termasuk `Tanggal Kirim`, `Jumlah Pesan`, `Jumlah Terima`, `Status Proses`, `Status Pesanan`).
- `/historyhb` — History Harga Beli (read-only grid, 9 kolom: `Supplier`, `No Transaksi`, `Kode Item`, `Nama Item`, `Jumlah`, `Satuan`, `Harga`, `Potongan`, `Tax`, tanpa filter gudang).
- `/listsupp` — Daftar Supplier (`Hal 1/2`, 9 kolom, tanpa kolom lead time/tempo/status aktif).
- `/kartustok` — Kartu Stok (per 1 SKU, hanya tombol `Cetak`).

### Route Pengaturan Hak Akses (Untuk Admin Membuat Akun Read-Only)
- `/aksesuser` — `Pengaturan → Data User → Kelompok Akses User` *(hanya terverifikasi dari sidebar DOM; tidak dibuka saat audit)*
- `/listuser` — `Pengaturan → Data User → Daftar User` *(tidak dibuka saat audit)*
- `/logaktivitas` — `Pengaturan → Log Aktivitas` *(tidak dibuka saat audit)*

---

## 5. Explicit UI Button Denylist (Dilarang Diklik Agent)

- **Pada seluruh halaman daftar:** `add`, `edit`, `copy`, `trash`, `Satuan Salah`, `Tambah Data Marketplace`, `Buka Transaksi`, `Proses` (kecuali dipastikan read-only query).
- **Pada seluruh halaman filter laporan:** **`Disain`**, **`Baru`**, **`Hapus`** (berdampingan langsung dengan `Print`!).
- **Di dalam Stimulsoft Viewer:** Tombol `Print` (cetak ke printer fisik) dan `Open`.

---

## 6. Daftar Hal yang Belum Diverifikasi (Target Cek Berikutnya Bila Diperlukan)

1. Kebersihan struktur file hasil ekspor **`Export Data Only`** dan **`Data → CSV`** di Stimulsoft Viewer.
2. Kolom detail baris aktual pada `Laporan Pesanan Pembelian` (apakah memuat Qty `Pesan` & `Terima` per SKU), `Laporan Pembelian Per Item`, dan `Laporan Pesanan Item Transfer`. *(Kolom `Laporan Penjualan Per Item` & `Laporan Retur Penjualan per Item` sudah terverifikasi 2026-12-11.)*
3. Ketersediaan opsi `-- Semua Gudang --` pada dropdown `Gudang` di laporan selain `Mutasi Item`, `Penjualan Per Item`, dan `Retur Penjualan per Item`.
4. Durasi *session timeout* login Ketoko.
5. Granularitas permission pada `/aksesuser` (pemisahan hak Lihat/Cetak vs `Disain/Baru/Hapus` laporan).

---

## 7. Perilaku HPP & Harga Pokok Terverifikasi (Simulasi Dummy `aetherlowe`, 2026-12-09)

Hasil uji langsung pada Ketoko Web `2.3.1.3` di domain dummy **`aetherlowe`** (bukan produksi) — **tidak perlu disimulasikan ulang** selama versi Ketoko masih `2.3.1.3`:

### A. Fakta Sistem Ketoko `2.3.1.3`
1. **Metode HPP Bawaan adalah `HPP Rata-rata (AVG)` Otomatis:**
   - Tidak ada opsi ganti FIFO/LIFO/AVG di `Pengaturan Umum` maupun Master Item.
   - `Daftar Item` memisahkan 2 kolom berbeda: **`Harga Pokok` (Master)** dan **`HPP Rata-rata (AVG)`**.
   - Setiap transaksi Pembelian disimpan, Ketoko **otomatis** menghitung `HPP Rata-rata (AVG)` dengan rumus `(Stok Lama × HPP Lama + Qty Beli × Harga Baru) ÷ Total Stok` dan memakainya pada seluruh laporan laba (`Laba Jual AVG`, `Analisa Laba Jual Detail AVG`).
2. **Pop-up Konfirmasi `Yes / No` Saat Pembelian:**
   - Muncul saat mengedit kolom `Harga` **inline di grid Pembelian** (tidak muncul jika edit lewat modal `Detail Item` / `md-create`).
   - Teks persis pop-up: **`Apakah Harga Pokok akan di ubah pada master data ? Harga Pokok akan disimpan setelah klik tombol Simpan.`** (`Yes` / `No`).
3. **Hasil Uji Side-by-Side (`TESTHPP-NO` vs `TESTHPP-YES`):**
   - Skenario: Modal awal `10.000`, jual `15.000` → Beli 10 @ `10.000` → Jual 2 (sisa 8) → Beli lagi 10 @ `20.000` (rata-rata tertimbang = `15.555,56`).
   - **Pilih `No`:** Master `Harga Pokok` tetap `10.000`, `HPP Rata-rata (AVG)` otomatis **`15.555,56`**, HPP di `Laporan Analisa Laba Jual Detail AVG` = **`15.555,56`** (`Laba = 9.444,44` untuk jual `25.000`).
   - **Pilih `Yes`:** Master `Harga Pokok` berubah jadi `20.000`, `HPP Rata-rata (AVG)` tetap otomatis **`15.555,56`**, HPP di `Laporan Analisa Laba Jual Detail AVG` = **`15.555,56`** (`Laba = 9.444,44` — **identik 100%, tidak merusak HPP/Laba**).
4. **Efek Edit Manual `Harga Pokok` di `Daftar Item` (`10.000` → `15.556`):**
   - **Tidak mengubah transaksi penjualan lama** (non-retroaktif; HPP & Laba histori tetap utuh).
   - **Tidak dipakai sebagai HPP penjualan berikutnya** (penjualan setelah edit tetap memakai `HPP Rata-rata (AVG)` otomatis `15.555,56`, bukan angka manual `15.556`).
   - Efek samping UI: mengubah `Harga Pokok` di `Daftar Item` otomatis menghitung ulang `Harga Jual` jika `Proc %` terisi.
5. **Alarm Pengaman Kasir Membaca Master `Harga Pokok` (Bukan `HPP AVG`):**
   - Opsi `Pengaturan Umum → Transaksi → Tampil Konfirmasi Harga Jual lebih Kecil dari Harga Pokok` mengecek **Master `Harga Pokok`**.
   - Terbukti: saat jual `15.000` (HPP AVG `15.555,56`), item **`Yes`** (`Harga Pokok = 20.000`) langsung diblokir & keluar peringatan jual rugi, sedangkan item **`No`** (`Harga Pokok = 10.000`) **lolos tanpa peringatan** meski aslinya jual di bawah HPP AVG.

### B. Aturan Operasional Best Practice (Pop-up `Yes / No` Pembelian)
- **Harga beli NAIK:** Pilih **`Yes`**, lalu langsung sesuaikan harga jual via tombol **`Harga Jual`** di toolbar grid Pembelian (hemat waktu tanpa hitung rumus rata-rata manual di `Daftar Item`, HPP AVG tetap akurat, dan alarm anti-jual-rugi kasir langsung aktif).
- **Harga beli TURUN sementara / promo (stok lama masih banyak):** Pilih **`No`** agar Master `Harga Pokok` (alarm kasir) tidak turun terlalu rendah sementara stok lama yang lebih mahal masih ada; `HPP Rata-rata (AVG)` di laporan laba tetap otomatis turun.
- **Harga beli TURUN permanen (stok lama tipis/habis):** Pilih **`Yes`**, lalu sesuaikan harga jual via tombol **`Harga Jual`** bila ingin menurunkan harga pasar.
- Untuk melihat modal rata-rata tertimbang kapan saja, cukup baca kolom **`HPP Rata-rata (AVG)`** di `Daftar Item` (tidak perlu hitung kalkulator manual).
