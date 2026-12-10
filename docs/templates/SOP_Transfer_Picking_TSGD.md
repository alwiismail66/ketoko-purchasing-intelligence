# SOP Transfer Picking Gudang TSGD → 4 Cabang (`TSBJ`, `TSBS`, `TSSR`, `UTM`)

Panduan operasional untuk menyusun **Picking List Transfer** dari Gudang Pusat **TSGD** ke 4 cabang tujuan berdasarkan 5 file ekspor MRT Ketoko POS.

---

## 1. File Sumber yang Dibutuhkan (5 File dari Ketoko POS)

Ekspor ke Excel (`.xlsx`) dari menu **Mutasi Item** menggunakan MRT di `docs/templates/01-paket-inti/`:
1. **1 file Stok Ready TSGD:** `Stok_Ready_TSGD_Flat.mrt` (Filter: Gudang `TSGD`, rentang **1 hari**, tanpa stok nol).
2. **4 file Kebutuhan Cabang (Grup):** `PO_Khusus_Grup_90H_SM9H.mrt` (rentang **90 hari**), diekspor 1 kali per cabang:
   - `TSBJ`
   - `TSBS`
   - `TSSR`
   - `UTM`

*(Catatan: Produk Non-Grup saat ini sengaja tidak dimasukkan karena mayoritas item aktif sudah dikelompokkan dalam `Nama Grup`).*

---

## 2. Aturan Alokasi Otomatis (Berlaku di Opsi A & Opsi B)

1. **Multi-SKU dalam 1 Grup (*Waterfall Allocation*):**
   - Kebutuhan cabang dihitung per `Nama Grup` (SKU mana saja dalam grup yang sama boleh dikirim).
   - Alokasi mengalir dari baris SKU pertama ke berikutnya tanpa pernah mengirim dobel.
2. **4 Kondisi Alokasi:**
   - **Stok Cukup (`Ready >= Total Butuh`):** rekomendasi 100% sesuai kebutuhan cabang (`SIAP KIRIM (AUTO)` / `SIAP KIRIM (MULTI-SKU)`).
   - **Stok Kurang, 1 Cabang Saja:** kirim seluruh stok ready TSGD (`SIAP KIRIM (PARSIAL)`).
   - **Konflik Rebutan (`Ready < Total Butuh`, ≥2 cabang) & `Ready >= Jumlah Cabang`:** bagi rata minimal **1 pcs** dulu ke setiap cabang yang butuh (*anti-stockout*), sisa stok diberikan ke cabang prioritas → ditandai **`CEK ULANG - REBUTAN`**.
   - **Konflik Rebutan Ketat (`Ready < Jumlah Cabang`):** rekomendasikan **1 pcs** ke cabang dengan kebutuhan terbesar (jika seri, urutan prioritas volume 90H: `UTM > TSSR > TSBS > TSBJ`) → ditandai **`CEK ULANG - REBUTAN`**.

---

## 3. Opsi B — Generator 1-Klik (Disarankan untuk Penggunaan Harian)

Cocok dijalankan oleh Anda sendiri di PC yang memiliki **Node.js** (**jalan di Linux, Windows, maupun macOS** — bukan khusus Linux).

### Persiapan Sekali Saja (di PC Baru: Linux / Windows / macOS)
Pastikan Node.js terpasang, lalu di folder proyek jalankan:
```bash
npm install
```

### Cara Menjalankan Harian
**Pola Standar (Folder Harian Bersama `Ketoko_Ops`):**
Taruh semua file ekspor Ketoko hari ini **1 kali saja** di `~/Downloads/Ketoko_Ops/<YYYY-MM-DD>/input/` (Linux/macOS) atau `C:\Users\<Nama>\Downloads\Ketoko_Ops\<YYYY-MM-DD>\input\` (Windows). Folder input ini dipakai bersama oleh **Transfer Picking**, **Bikin PO**, dan **Lost Sales**.

1. **Jika sedang berada di dalam folder proyek:**
   ```bash
   cd /home/alwi/alwi/Work/ketoko-purchasing-intelligence

   # Otomatis baca ~/Downloads/Ketoko_Ops/<hari-ini>/input/ -> tulis output hari ini:
   npm run transfer

   # Atau untuk tanggal tertentu:
   npm run transfer -- --date 2026-12-10

   # Atau dari folder custom:
   npm run transfer -- --dir ~/Downloads/folder_custom
   ```
2. **Jika ingin menjalankan dari folder MANA SAJA (tanpa `cd` ke folder proyek):**
   ```bash
   # Linux / macOS:
   node /home/alwi/alwi/Work/ketoko-purchasing-intelligence/src/generate-transfer-picking.mjs --dir ~/Downloads/transfer

   # Windows (PowerShell / CMD):
   node C:\path\ke\ketoko-purchasing-intelligence\src\generate-transfer-picking.mjs --dir C:\Users\<Nama>\Downloads\transfer
   ```
3. **Opsi Tambahan:**
   - `--strategy fast-pick` *(default)*: untuk grup multi-SKU, ambil dari SKU stok terbanyak dulu agar picker cukup ke 1 titik rak.
   - `--strategy cleanup`: untuk grup multi-SKU, habiskan SKU stok terkecil dulu agar rak bersih dari stok tanggung.
   - `--out output/nama_file.xlsx`: menentukan nama/lokasi file output sendiri.

### Cara Pakai File Hasil (`~/Downloads/Ketoko_Ops/<YYYY-MM-DD>/output/01_Transfer_<YYYY-MM-DD>.xlsx`)
File hasil berisi **3 sheet bersih & 0 baris kosong**:
1. **`1_Picking_Siap_Kirim` (17 kolom ringkas):**
   - Baris **`CEK ULANG - REBUTAN`** otomatis di paling atas, diikuti `Total Kirim` & `Ready TSGD` terbesar.
   - Kolom kuning **`Kirim TSBJ..UTM`** sudah terisi angka rekomendasi — **tinggal ketik langsung menimpa angkanya** jika ingin mengubah jatah kirim.
   - Jika salah ketik melebihi stok TSGD, kolom `Status` otomatis berubah merah: **`MELEBIHI STOK TSGD!`**.
2. **`2_Picking_Gudang_Urut_Rak`:**
   - Siap cetak untuk tim gudang, sudah urut **`Rak TSGD` A–Z**, dan otomatis mengikuti setiap editan di Sheet 1.
3. **`3_Rekap_Per_Cabang`:**
   - Ringkasan otomatis jumlah SKU & total qty per cabang + **tabel audit 5 file sumber** (cek bagian ini untuk memastikan semua file bertanggal hari ini).

---

## 4. Opsi A — Template Excel/Calc Manual (untuk Admin di PC Tanpa Node.js)

Gunakan file [`docs/templates/Transfer_Picking_Workbook.xlsx`](./Transfer_Picking_Workbook.xlsx) *(disarankan selalu copy/Save As per tanggal agar template master tetap bersih)*.

1. **Paste di `1A_Paste_Kurang_Grup`:** copy isi dari 4 file `PO Khusus Grup` (tanpa baris Header & tanpa baris `TOTAL`), paste berurutan mulai sel `A4`.
2. **Paste di `2_Paste_Stok_Ready_TSGD`:** copy 7 kolom isi dari `Stok Ready Gudang TSGD` (tanpa baris Header), paste mulai sel `A4`.
   - *Tips:* Sort kolom `G` (`Stok Ready`) Z→A di sheet ini jika ingin strategi *Fast Pick*.
3. **Cek `3B_Siap_Kirim_Saja`:** otomatis menampilkan **hanya baris `Total Kirim > 0`** dari paling atas tanpa perlu klik filter manual.
4. **Revisi (jika ada `CEK ULANG - REBUTAN`):** lakukan revisi di kolom **Kuning (`Rev TSBJ..UTM`, kolom `O..R`)** pada sheet `3_Picking_List_MultiCabang`. Jangan menimpa kolom biru (`Saran`) agar rumus tidak rusak.
5. **Cek `4_Rekap_Transfer_Per_Cabang`:** pastikan `MELEBIHI STOK TSGD! = 0`.

*(Untuk membangun ulang template master bersih dari kode: `npm run template:transfer`)*

---

## 5. Kelemahan & Solusinya

| No | Area | Kelemahan / Risiko | Solusi Praktis |
|---|---|---|---|
| 1 | **Opsi B baca dari `~/Downloads`** | Jika lupa download 1 cabang hari ini, script akan diam-diam mengambil file cabang tersebut dari **kemarin/minggu lalu** (*silent stale data*). | **Gunakan 1 folder khusus per sesi** (`--dir ~/Downloads/transfer`) yang hanya berisi 5 file hari ini, lalu selalu cek tabel **Audit File Sumber** di Sheet `3_Rekap_Per_Cabang`. |
| 2 | **Opsi B butuh Node.js** | Tidak bisa dijalankan di PC admin yang belum terpasang Node.js. | Pakai **Opsi A** (`Transfer_Picking_Workbook.xlsx`) di PC admin, atau install Node.js + `npm install` 1x di PC tersebut (jalan di Windows/Mac/Linux). |
| 3 | **Opsi B: edit manual tidak auto-sort ulang Sheet 2** | Jika Anda mengubah angka `Kirim` menjadi `0` di Sheet 1, barisnya tetap tampil (bernilai `0`) di Sheet `2_Picking_Gudang_Urut_Rak`. | Wajar karena Excel/Calc memakai rumus `INDEX/MATCH`; cukup abaikan baris `Total Ambil = 0` saat cetak atau filter `Total Ambil > 0`. |
| 4 | **Opsi A: Sheet 3 masih menampilkan baris `0` di atas** | AutoFilter di LibreOffice Calc / Excel tidak otomatis menyembunyikan baris baru setelah paste. | Buka tab **`3B_Siap_Kirim_Saja`** untuk tampilan bersih tanpa baris `0`, atau di Sheet 3 klik panah filter kolom `W` (`Total Kirim`) → hilangkan centang `0` & `(Kosong)`. |
| 5 | **Opsi A: jangan sort Sheet 3 saat sedang hitung** | Rumus *waterfall* multi-SKU memakai `SUMIFS` baris di atasnya; men-sort Sheet 3 langsung bisa menggeser kecocokan kolom input manual `Rev`. | Jika ingin mengatur urutan SKU (*Fast Pick* / *Clean-up*), lakukan **sort di Sheet `2_Paste_Stok_Ready_TSGD`** sebelum mulai merevisi. |
| 6 | **Produk Non-Grup dilewati** | SKU di TSGD yang kolom `Nama Grup`-nya kosong tidak akan mendapat alokasi pada mode khusus grup. | Jika ada item Non-Grup yang ternyata masih aktif/laku, rapikan `Nama Grup`-nya di Ketoko POS agar otomatis masuk alur grup (atau di Opsi A, paste laporan `PO Khusus NonGrup` ke sheet `1B`). |
| 7 | **Prioritas konflik belum melihat stok tersisa cabang** | Saat rebutan ketat (stok 1 diperebutkan 2–3 cabang), tie-breaker memakai besar `Qty Order` lalu urutan volume 90H (`UTM > TSSR > TSBS > TSBJ`). | Semua baris konflik selalu diberi tanda kuning **`CEK ULANG - REBUTAN`** di paling atas agar keputusan akhir tetap di tangan Anda sebelum barang diambil gudang. |
