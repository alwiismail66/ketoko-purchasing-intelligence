# SOP Perbandingan List Barang Supplier vs Datasheet Master

Dokumen ini adalah standar wajib agar setiap analisa daftar barang masuk dari supplier (broadcast WhatsApp / file `.txt`) terhadap database lokal menghasilkan output Excel yang **100% konsisten, bersih, dan anti *over-engineering***.

---

## 1. Sumber Data & Lokasi Output Wajib

- **Database Acuan (Master):** Otomatis memilih file terbaru di antara `~/Downloads/Ketoko_Ops/<YYYY-MM-DD>/input/Datasheet*.xlsx`, `~/Downloads/Ketoko_Ops/_master/Datasheet*.xlsx`, dan `data/master/Datasheet_Master.xlsx` (kolom `NamaItem` & `Jenis`).
- **Folder Input Harian Bersama:** `~/Downloads/Ketoko_Ops/<YYYY-MM-DD>/input/` (taruh file `.txt` broadcast WA supplier di sini, atau kirim lewat `--input` / stdin).
- **Folder Output Wajib:** `~/Downloads/Ketoko_Ops/<YYYY-MM-DD>/output/`
- **Format Nama File:** `04_Supplier_<NamaSupplier>_<YYYY-MM-DD>.xlsx`
  - Contoh: `04_Supplier_GMT_2026-12-10.xlsx`
- **Script Standar:** `scripts/compare-supplier-list.mjs`

```bash
# Paling cepat (baca file .txt dari ~/Downloads/Ketoko_Ops/<hari-ini>/input/):
npm run supplier -- --name GMT

# Atau tentukan tanggal / file input secara eksplisit:
npm run supplier -- --date 2026-12-10 --name GMT --input /path/to/supplier_list.txt
```

---

## 2. Struktur Output Excel (Wajib 3 Sheet: Kerja `Pilih (Y)` + Full List + Siap Import Ketoko)

### Sheet 1: `Barang Baru` (Tempat Memilih & Mengedit Sebelum Import)
Hanya berisi item yang berstatus **`Baru`** (belum ada padanannya di `Datasheet_Master.xlsx`). Item yang cocok dengan `03_Lost_Sales_<Tanggal>.xlsx` otomatis dinaikkan ke baris paling atas dengan label `[LOST SALES]`:

| Kolom | Isi |
| :--- | :--- |
| `Pilih (Y)` | Kolom kuning — ketik `Y` pada item yang ingin diinput ke Ketoko (otomatis ditarik ke Sheet 3). |
| `Kategori` | Grup/kategori dari broadcast supplier (dengan prefix `[LOST SALES]` bila dicari pembeli hari itu). |
| `Item Supplier` | Nama item asli dari supplier (bersih dari emoji, tanda `*`/`_`, bullet `-`, dan duplikat). |
| `Saran NamaItem` | Saran penamaan rapi mengikuti konvensi `Datasheet_Master.xlsx` (ALL CAPS, editable). |
| `Saran Grup (Rak)` | Saran `Rak`/Grup mengikuti aturan tier harga & varian warna DB (tier standar LCD menyatu, `OLED`/`ORG`/`+ FRAME` dipisah; item bervarian warna seperti Backdoor/Simtray/Tombol Luar/Flex FP/Housing/Middle dipisah per warna; Baterai disatukan per model+kode tanpa merek). |
| `Kompatibel (Keterangan)` | Daftar tipe kompatibel bersih, siap masuk kolom `Keterangan` Ketoko (editable). |
| `Tahun Rilis` & `Fase Device` | Otomatis dari `_master/Device_Master.xlsx` (`NEW`, `PRIME`, `MATURE`, `LEGACY`). |
| `Saran Riset` | 4 label lugas berbasis bukti: **`WAJIB BELI`** (Lost Sales / Barang Langka), **`TES STOK`** (HP punya komponen `FAST`/`MEDIUM` di kategori lain via `sales-reader.mjs` atau HP `NEW`/`PRIME` part inti), **`KATALOG SAJA`** (flagship/mahal/niche — beli jika ada order), **`TUNDA`** (HP lama tanpa demand). |
| `Bukti Internal` | Alasan fakta internal toko (0% asumsi), mis. `Lost Sales`, `HP FAST di toko (BATTERY)`, `HP NEW + Part Inti`. |
| `Qty Coba Beli` | Kolom kuning opsional: biarkan kosong bila hanya mau tambah katalog Ketoko; isi angka (`1`–`2`) bila ingin langsung ikut masuk **`7_Tes_Stok_Barang_Baru`** di `02_PO`, `02C_INTERNAL_Pengajuan_PO`, dan `ketoko rfq`! |

### Sheet 2: `Full List <Supplier>` (Perbandingan Lengkap — 3 Kolom Bersih)
Berisi seluruh item unik dari broadcast supplier secara berurutan:

| Kolom | Isi |
| :--- | :--- |
| `Kategori` | Grup/kategori dari broadcast supplier (`[LOST SALES]` bila cocok dengan Lost Sales hari itu). |
| `Item Supplier` | Nama item asli dari supplier (bersih & sudah deduplikasi). |
| `Database Kita` | Hasil perbandingan dengan 3 kondisi (`<Nama DB>` / `Perlu Cek: <Nama DB>` / `Baru`). |

### Sheet 3: `Siap_Import_Ketoko` (14 Kolom Persis Template Datasheet Ketoko)
Otomatis menarik **hanya baris yang ditandai `Y`** di Sheet 1 (menggunakan `INDEX/MATCH` kompatibel LibreOffice Calc & Excel) ke 14 kolom persis format Ketoko (`KodeItem, Barcode, SKU, NamaItem, Jenis, Merek, Rak, TipeItem, Satuan, HargaPokok, HargaJual, Keterangan, Poin, KomisiSales`).

- **Export file murni tanpa rumus siap upload ke Ketoko:**
  ```bash
  ketoko supplier --name GMT --export
  ```
  Menghasilkan `04B_Import_Ketoko_GMT_<YYYY-MM-DD>.xlsx` (1 sheet `Sheet1`, 14 kolom murni tanpa rumus, mengikuti semua editan manual Anda di Sheet 1).

---

## 3. Aturan Auto-Merge & Kebersihan Input

- **Auto-Merge per Supplier di `input/`:** Jika di `~/Downloads/Ketoko_Ops/<YYYY-MM-DD>/input/` terdapat lebih dari 1 file `.txt` milik supplier yang sama (mis. rapel dari hari sebelumnya yang belum diinput ke Ketoko, atau kiriman pagi + sore), script **otomatis menggabungkan semuanya** (urutan terlama → terbaru), membuang duplikat dalam-file & antar-file, lalu membandingkan hasil gabungannya terhadap `Datasheet` terbaru hari itu.
- **Pewarisan Konteks Header (*Context Inheritance*) & Guardrail `[CEK JENIS!]`:** Untuk supplier yang hanya menulis jenis/kualitas di header grup (mis. SURYA: `*Lcd Meetoo*` → `Opp F17 Pro B`, `*Cam*` → `Ip 11 Small Ori New`), script otomatis melengkapi jenis part & kualitas sebelum deduplikasi, matching, dan saran nama. Jika jenis part tetap tidak terdeteksi (`SPAREPART`), kolom `Bukti Internal` otomatis diberi tanda **`[CEK JENIS!]`** agar tidak salah import.
- **Jalur `[AI -> CLI]` (`--input-json <file.json>` — *Fail-Closed*):** Untuk input berupa gambar/screenshot/PDF atau teks acak, gunakan `ketoko prompt supplier` agar AI mengekstrak ke JSON `{ "supplier": "...", "records": [{ "category": "...", "item": "..." }] }` lalu jalankan `ketoko supplier --name <Sup> --input-json <file.json>`.
- Begitu barang baru sudah diinput ke Ketoko dan `Datasheet` baru sudah diunduh, cukup taruh file `.txt` terbaru saja di `input/` hari berikutnya.
- Baris salam pembuka, garis pemisah, emoji, dan sub-header merek tunggal otomatis diabaikan.
- File mentah teks supplier maupun file output `.xlsx` **tidak boleh di-commit ke Git** (sesuai aturan Git Hygiene di `AGENTS.md`).

---

## 4. Standar Format Laporan di Chat (5 Blok Eksekutif)

Setiap kali agent melaporkan hasil perbandingan list supplier kepada pengguna, wajib menggunakan **5 blok ringkas** berikut (tanpa menambah kolom pada Excel):
1. **Audit File Sumber:** Daftar file `.txt` yang digabung, file `Datasheet` yang dipakai (+ jumlah item DB), dan link klik-able ke file Excel output.
2. **Ringkasan Angka:** Total item unik (+ jumlah duplikat yang dibuang), serta jumlah & persentase **Sudah Ada / Perlu Cek / Barang Baru**.
3. **Pecahan Barang Baru per Kategori:** Top kategori terbanyak + *(jika gabungan >1 file)* sebaran asal file (baru di file terbaru vs file sebelumnya vs muncul di keduanya).
4. **Sorotan Utama + Cross-Check `03_Lost_Sales`:** Highlight item dari grup `NEW TYPE & QUALITY` dan kecocokan otomatis dengan `03_Lost_Sales_<Tanggal>.xlsx` hari itu (bila ada).
5. **Ringkasan `Perlu Cek`:** Pecahan penyebab (`Beda Kualitas`, `Beda Warna`, `STOP ORDER`, `Lainnya`).

---

## 5. Mode AI Review Berbasis Bukti (Opsional — 0% Asumsi)

Ketika pengguna meminta AI mereview kandidat barang baru dari hasil `ketoko supplier` (mis. *"review kandidat item baru GMT hari ini"*):
1. **Fokus pada `topAiReviewCandidates`** (`WAJIB BELI` & `TES STOK`, maks. 20 kandidat) — jangan menilai ratusan baris `TUNDA` secara spekulatif.
2. **Wajib Verifikasi Fakta Pasar Indonesia (Web Search):** Cek apakah tipe HP rilis resmi di Indonesia (hindari tipe China/India-only), segmen harga (entry/mid-range volume servis tinggi vs flagship/lipat mahal), dan luas kompatibilitas.
3. **Wajib Sertakan Bukti di Setiap Rekomendasi:** Setiap item wajib mencantumkan bukti (`[Internal: FSN/Lost Sales]` + `[Pasar ID: Resmi/Segmen/Kompatibilitas]`) dalam 4 label lugas: **`WAJIB BELI`**, **`TES STOK (1–2 PCS)`**, **`KATALOG SAJA (PESAN KALAU ADA ORDER)`**, atau **`TUNDA / SKIP`**. Bila data pasar tidak ditemukan, wajib nyatakan *"Data pasar belum terverifikasi — keputusan manual"*.
4. **Koneksi ke `02_PO` & `ketoko rfq`:** Baris yang ditandai `Y` + `Qty Coba Beli > 0` oleh pengguna di Sheet 1 otomatis masuk ke `7_Tes_Stok_Barang_Baru` di `02_PO`, tampil transparan di `02C_INTERNAL_Pengajuan_PO`, dan ikut tercetak di `ketoko rfq` untuk supplier terkait — tanpa mencampuri persentil FSN (`FAST/MEDIUM/SLOW`) pada `1_Hasil_PO_Grup`. Item eksisting yang *ready* di broadcast supplier hari itu otomatis memberi sinyal **`Ready: <Supplier>`** pada `02_PO`.

---

## 6. Buku Induk Lintas-Hari (`_master/Katalog_Item_Baru.xlsx`)

Setiap kali `ketoko supplier --name <Supplier>` dijalankan, item status **`Baru`** otomatis disinkronkan ke **`~/Downloads/Ketoko_Ops/_master/Katalog_Item_Baru.xlsx`** (`src/new-item-catalog.mjs`) dengan 4 mekanisme otomatis:
- **Auto-Sync:** Menggabungkan item baru lintas tanggal & lintas supplier (`Supplier`, `Muncul (x)`, `Pertama/Terakhir Muncul`) sambil mempertahankan tanda `Pilih (Y)`, `Qty Coba Beli`, dan editan nama/grup Anda.
- **Auto-Close:** Item yang akhirnya masuk `Datasheet` terbaru otomatis dipindahkan ke sheet `Arsip_Selesai` (`SUDAH MASUK DB`).
- **Re-Evaluasi Otomatis (*Naik Kelas*):** Item lama yang masih `BELUM MASUK DB` dievaluasi ulang terhadap `Lost_Sales_Backlog.xlsx`, FSN 90H (`sales-reader.mjs`), dan `Device_Master.xlsx` terbaru — bila dulu `TUNDA` lalu sekarang ramai, otomatis naik kelas ke **`WAJIB BELI`** / **`TES STOK`** dan muncul alert di terminal.
- **Auto-Archive:** Item `TUNDA` yang `>90 hari` tidak pernah muncul lagi dan tidak ditandai `Y` otomatis dipindah ke `Arsip_Selesai` (`ARSIP (>90H)`).
- **Export Langsung dari Buku Induk:** Bila lupa input barang baru dari hari sebelumnya, tandai `Y` di `_master/Katalog_Item_Baru.xlsx` lalu jalankan:
  ```bash
  ketoko supplier --export --from-master
  ```
  *(Bila `Qty Coba Beli > 0` juga diisi pada baris `Y` di buku induk, otomatis ikut terbawa ke `7_Tes_Stok_Barang_Baru` di `02_PO` & `ketoko rfq`.)*
