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
| **Laporan Penjualan Per Item** *(Prioritas #2 untuk velocity)* | `/menulapjualperitem` | `Dari/Sampai Item`, `Tanggal Dari/Sampai`, `Pelanggan Dari/Sampai`, `Sales`, `Gudang`, `Jenis`, `Sub Jenis`, `Merek`, `Tipe` (6 checkbox), `Urut Berdasar`, `Pilih Laporan` (8+ template) | Per `Gudang` | Filter & viewer terverifikasi (1-day preview `BO`, 0 transaksi). Kolom baris berisi transaksi belum diverifikasi. |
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
2. Kolom detail baris aktual pada `Laporan Pesanan Pembelian` (apakah memuat Qty `Pesan` & `Terima` per SKU), `Laporan Pembelian Per Item`, `Laporan Penjualan Per Item` (dengan data transaksi), `Laporan Retur Penjualan per Item`, dan `Laporan Pesanan Item Transfer`.
3. Ketersediaan opsi `-- Semua Gudang --` pada dropdown `Gudang` di laporan selain `Mutasi Item`.
4. Durasi *session timeout* login Ketoko.
5. Granularitas permission pada `/aksesuser` (pemisahan hak Lihat/Cetak vs `Disain/Baru/Hapus` laporan).
