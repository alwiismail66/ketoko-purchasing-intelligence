# Kontrak Impor & Edit Massal Ketoko (Hasil Uji Empiris Sandbox)

> **Tanggal Verifikasi:** 2026-12-06
> **Baseline Ketoko:** `Ketoko.co.id 2.3.1.3 — Inspirasibiz / Inspirasi Media Kreatif`
> **Lingkungan Uji:** Tenant Sandbox/Dummy `aetherlowe [UTM]` (user `ADMIN`, paket 1 gudang `UTM`; tab produksi `TOLERANT SMARTPHONE` ditutup sebelum seluruh aksi write).
> **Tujuan:** Referensi permanen bagi AI Agent & pengguna agar **tidak perlu menguji ulang** perilaku `/datasheet` vs `/importdataitemone` di masa depan.

---

## 1. Perbandingan Utama: `/datasheet` vs `/importdataitemone`

| Aspek | `/datasheet` → `Import Excel` (`/imdatasheet`) | `Pengaturan → Import Data` (`/importdataitemone`) |
|---|---|---|
| **Mode Operasi (Teruji)** | **FULL UPSERT** (bisa **UPDATE** item eksisting sekaligus **INSERT** item baru dalam 1 file). | **STRICTLY INSERT-ONLY** (menolak `Kode Item` yang sudah ada dengan PostgreSQL error `23505: duplicate key value violates unique constraint "kodeitem"`). |
| **Efek ke Stok & HPP AVG** | **AMAN — TIDAK MENYENTUH** `Stok Fisik` maupun `HPP Rata-rata (AVG)` item eksisting (teruji: `TST-001` stok tetap `99.00`, HPP AVG tetap `10,000.00`). Item baru masuk dengan stok `0.00`. | Mengisi **`STOK AWAL`** & **`STOK MINIMUM`** pada `KODE GUDANG -KANTOR` saat item baru dibuat (HPP AVG otomatis mengikuti `HARGA POKOK` saat stok awal > 0). |
| **Jumlah Kolom (Mode 1 Harga)** | **14 kolom** (`A–N`, sheet `Sheet1`). | **24 kolom** (`A–X`, sheet `DATA ITEM 1 HARGA` + sheet `KETERANGAN`). |
| **Cakupan Lokasi / Gudang** | **Global (Master Item)** — tidak ada filter/kolom gudang di `/datasheet`. | Punya kolom **`KODE GUDANG -KANTOR`** (untuk penempatan stok awal; jika kode gudang belum ada, Ketoko mencoba **auto-create** gudang baru dan memvalidasi batas paket). |
| **Transaksi / Atomicity** | Import via `Import Excel` → `Import Data` → redirect otomatis ke `/datasheet`. | **Atomik (All-or-Nothing)**: jika 1 baris gagal, seluruh batch di-rollback 100%. |
| **Jebakan UI / Aturan Khusus** | 1. Halaman `/imdatasheet?tipe=O&isVisibleHP=true` **harus dibuka lewat tombol `Import Excel` di `/datasheet`** (buka langsung via URL menghasilkan error `"Anda tidak memiliki akses untuk membuat data baru. [801]"`).<br>2. Tidak ada checkbox `Import Header` (baris 1 otomatis dianggap header). | 1. **Checkbox `Import Header` HARUS TIDAK DICENTANG (UNCHECKED)** jika baris 1 adalah header! Jika dicentang, Ketoko menganggap baris 1 sebagai data.<br>2. **Batas maksimum 1.000 baris** per sekali proses import (lebih dari 1.000 harus dipecah per sheet / beberapa kali upload). |
| **Kapan Dipakai di Companion App?** | **Jalur UTAMA untuk Round-Trip Perbaikan Master Data** (edit massal Nama, SKU, Rak/Grup, Jenis, Merek, Keterangan, Harga secara aman tanpa merusak stok/HPP). | **Hanya untuk Bulk Insert Item Baru** yang sekalian membutuhkan `Stok Awal`, `Stok Minimum`, `Kode Gudang`, `Kode Supplier`, atau atribut pajak DJP. |

---

## 2. Daftar Submenu `Pengaturan → Import Data` (Terverifikasi)

1. `Import Data Supplier`
2. `Import Data Pelanggan`
3. `Import Data Sales`
4. `Import Data Item Satu Harga` (`/importdataitemone`)
5. `Import Data Item Satuan`
6. `Import Data Item Jumlah`
7. `Import Data Item Level`
8. `Import Data Item Varian`

---

## 3. Klasifikasi Kolom (14 Kolom `/datasheet` vs 24 Kolom `/importdataitemone`)

### A. 14 Kolom `/datasheet` (`Tipe Harga = Satu Harga`, Sheet `Sheet1`)
Header eksak hasil `Export Excel`:
`KodeItem` | `Barcode` | `SKU` | `NamaItem` | `Jenis` | `Merek` | `Rak` | `TipeItem` | `Satuan` | `HargaPokok` | `HargaJual` | `Keterangan` | `Poin` | `KomisiSales`

| Kategori | Kolom | Perilaku Teruji | Catatan Keamanan / Praktik Terbaik |
|---|---|---|---|
| **Primary Key** | `KodeItem` | Kunci pencocokan Upsert (`TST-001` → update, `TST-NEW-DS` → insert). | **Jangan diubah** saat perbaikan data lama; ubah kode = membuat item baru (duplikat). |
| **Teks Bebas (Free-Text)** | `NamaItem`, `Rak`, `Keterangan`, `SKU`, `Barcode` | Teruji menerima teks bebas, spasi, angka, dan karakter pemisah seperti `/` dan `\|` (contoh: `GRP-DS-01 \| LCD-A`, `Edited via Datasheet Excel - bebas teks panjang`). | **Paling aman** untuk menyimpan metadata tambahan (misal nama standar di `NamaItem`, kode grup/lokasi di `Rak`, catatan kompatibilitas di `Keterangan`). Untuk `Barcode`/`KodeItem` berupa angka panjang/diawali `0`, format sebagai teks (`'`). |
| **Master Auto-Create** | `Jenis`, `Merek` | Jika nilai belum ada di master Ketoko (`JENISBARU`, `MEREKBARU`), Ketoko **otomatis membuatnya** tanpa error. | Aman diisi bebas, tapi jaga konsistensi ejaan/kapitalisasi agar master Jenis & Merek tidak berantakan. |
| **Atribut Sistem (Sensitif)** | `TipeItem` (`INV`), `Satuan` (`PCS`) | Di `/datasheet` memakai kode teks (`INV`), sedangkan di `/importdataitemone` memakai angka (`1`). | **Kunci / jangan diubah sembarangan** pada item yang sudah pernah bertransaksi. |
| **Harga & Insentif** | `HargaPokok`, `HargaJual`, `Poin`, `KomisiSales` | Teruji bisa di-update via `/datasheet` (`HargaPokok` & `HargaJual` berubah; `HPP Rata-rata (AVG)` tetap aman tidak berubah). | Wajib ada **Hard Guard / Konfirmasi** di Companion App jika kolom harga berubah agar tidak salah ketik massal. |

### B. 10 Kolom Tambahan yang Hanya Ada di `/importdataitemone` (`DATA ITEM 1 HARGA`)
`STOK AWAL`, `STOK MINIMUM`, `MENGGUNAKAN SERIAL` (`Y`/`N`), `KODE GUDANG -KANTOR` (mis. `UTM`), `KODE SUPPLIER`, `KONSINYASI` (`Y`/`N`), `JENIS PAJAK` (`0`/`11`/`12`/`1112`), `SISTEM PAJAK` (persentase), `KODE REF BRG JASA` (ref DJP), `OPSI BRG JASA` (`A` Barang / `B` Jasa).

---

## 4. Ringkasan Bukti Uji (Log Eksperimen 2026-12-06)

1. **Uji A (`/importdataitemone`, 2 baris: `UTM` & `GD2`):**
   - Gagal atomik karena `GD2` melebihi batas paket 1 gudang → membuktikan validasi & auto-create gudang + rollback penuh.
   - Terungkap jebakan `Import Header`: jika dicentang, baris 1 ikut diproses sebagai data.
2. **Uji B (`/importdataitemone`, `TST-001` di `UTM`):**
   - Run 1 (`Import Header` unchecked): `"Import data berhasil"`. `JENISBARU` & `MEREKBARU` auto-created; `Rak` & `Keterangan` free-text diterima; stok `99.00` masuk.
   - Run 2 (file sama): ditolak PostgreSQL `23505` (`kodeitem` duplicate) → terbukti **INSERT-ONLY**.
3. **Uji C (`/datasheet` → `Import Excel` → `/imdatasheet`, 1 item lama `TST-001` + 1 item baru `TST-NEW-DS`):**
   - `"Import data berhasil"` → `TST-001` ter-update penuh (`NamaItem`, `SKU`, `Rak`, `HargaPokok`, `HargaJual`, `Keterangan`) dengan `Stok Fisik` (`99.00`) & `HPP AVG` (`10,000.00`) tetap utuh; `TST-NEW-DS` berhasil dibuat dengan stok `0.00` → terbukti **FULL UPSERT**.

---

## 5. Implikasi Best Practice untuk Companion App Kita

1. **Untuk Round-Trip Perbaikan Master Data Ketoko (Fase 2):**
   - Gunakan format **14 kolom `/datasheet` (`Sheet1`)** sebagai target ekspor utama, karena **FULL UPSERT**, **aman terhadap Stok & HPP AVG**, dan tidak dibatasi 1.000 baris seperti `/importdataitemone` (tetap disarankan pecah batch bila ribuan baris demi performa).
   - Kunci kolom `KodeItem`, `TipeItem`, `Satuan` secara default di UI perbaikan, dan beri peringatan khusus jika `HargaPokok`/`HargaJual` berubah.
   - Manfaatkan kolom **free-text teruji** (`Rak`, `Keterangan`, `SKU`, `NamaItem`) untuk sinkronisasi atribut lokal (misal kode grup di `Rak` atau daftar compatible di `Keterangan`).
2. **Yang Masih Belum Diuji (Opsional di Masa Depan bila Diperlukan):**
   - Efek `/datasheet` pada tenant multi-gudang (apakah `Rak` & `HargaJual` 100% global di semua cabang — indikasi kuat global karena tidak ada filter gudang di `/datasheet`, belum bisa dibuktikan di `aetherlowe` karena batas paket 1 gudang).
   - Efek edit `Satuan` / `HargaPokok` pada item yang sudah memiliki riwayat transaksi pembelian/penjualan.

---

## 6. Peta Filter, Search, Sorting & Form Item Baru (Teruji 2026-12-06)

### A. `/listitem` (Daftar Item)
- **Filter:** `Kata Kunci`, `Dept/Gudang`, `Tipe Item`, `Jenis`, `Merek`, **`Rak` (kotak khusus)**, `Pilihan Item`, `Urut Berdasar`, toggle `Tidak Dijual / Discontinued`.
- **Opsi `Urut Berdasar` (6 opsi):** `Kode Item`, `Nama Item`, `Jenis`, `Merek`, `Keterangan`, `Stok` *(tidak ada `Rak` / `SKU`)*.
- **Cakupan Search Teruji:**
  - `Kata Kunci`: menemukan `Kode Item`, `Nama Item`, `Barcode`, **`SKU`**, dan **`Keterangan`** (substring match). **TIDAK menemukan `Rak`.**
  - Kotak `Rak :`: menemukan **`Rak`** (substring match, mis. ketik `LCD-A` ketemu pada `GRP-DS-01 | LCD-A`).

### B. `/datasheet`
- **Filter:** `Kata Kunci`, `Kata Kunci 2 (Jenis, Satuan, Rak)`, `Merek`, `Tipe Harga`, `Urut Berdasar`.
- **Opsi `Urut Berdasar` (4 opsi):** `Kode Item`, `Nama Item`, `Jenis`, `Merek`.
- **Cakupan Search Teruji:**
  - `Kata Kunci`: menemukan **`SKU`** (serta Kode/Nama/Barcode). **TIDAK menemukan `Keterangan`.**
  - `Kata Kunci 2 (Jenis, Satuan, Rak)`: menemukan **`Rak`** (substring match).

### C. Form Tambah Item Baru (`/itemad`)
- **9 Tab:** `Data Umum`, `Satuan dan Harga`, `Dimensi Barang`, `Potongan Harga Jual`, `Akuntansi`, `Gambar`, `Share Item`, `Synchronize Marketplace`, `Data Pendukung Pajak`.
- **Catatan Kolom Penting:** `Keterangan` adalah *multiline textbox* (cocok untuk teks panjang seperti daftar kompatibilitas); `Sub Jenis` ada di UI form tetapi tidak muncul di tabel/export `/datasheet`.
