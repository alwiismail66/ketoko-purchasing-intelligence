# Panduan Lengkap Operasional Harian (`Ketoko_Ops`) & Seluruh Perintah `ketoko`

Panduan ringkas & lengkap operasional harian **Ketoko Purchasing Intelligence** dengan pola **1 folder input harian bersama**, **output terkelompok per tujuan**, **arsip otomatis `_history/`**, serta **Guardrail Keamanan Data (fail-closed)**.

---

## 1. Struktur Folder Standar (`~/Downloads/Ketoko_Ops/`)

```text
~/Downloads/Ketoko_Ops/
├── _master/                                ← File jarang berubah (update bila ada SKU baru / rapikan Rak)
│   ├── Datasheet_Master.xlsx               ← Opsional; otomatis dibandingkan dengan data/master/Datasheet_Master.xlsx
│   ├── Device_Master.xlsx                  ← Master Brand/Model/Code/Tahun Rilis (editable, dibaca semua perintah `ketoko`)
│   ├── Barang_Langka.xlsx                  ← Buku catatan pusat barang langka supplier lintas-hari (dibaca `po` & `supplier`)
│   ├── Lost_Sales_Backlog.xlsx             ← Buku induk backlog Lost Sales lintas-hari (Auto-Close per cabang ready)
│   └── Katalog_Item_Baru.xlsx              ← Buku induk riset barang baru lintas-hari (Auto-Close & Re-Evaluasi FSN/Lost Sales)
├── SOP_Harian_Ketoko_Ops.md                ← Panduan SOP harian & cara kerja anti-kerja 2x (versi teks)
├── Panduan_Lengkap_Perintah_Ketoko_Ops.docx← Panduan lengkap siap buka di LibreOffice / Word
└── <YYYY-MM-DD>/                           ← 1 Tanggal = 1 Folder Lengkap
    ├── input/                              ← Taruh SEMUA file download Ketoko / WA hari ini SEKALI SAJA di sini
    └── output/                             ← Dikelompokkan per tujuan; versi lama otomatis pindah ke _history/
        ├── 01_transfer/                    ← 01_Transfer_<tgl>.xlsx              (ketoko transfer)
        ├── 02_po_rfq/                      ← 02_PO_<tgl>.xlsx, 02B_RFQ_*.xlsx/.txt (ketoko po & rfq)
        ├── 03_lost_sales/                  ← 03_Lost_Sales_<tgl>.xlsx, 03B_On_Proses_*.xlsx (ketoko lost-sales)
        ├── 04_supplier/                    ← 04_Supplier_<Sup>_<tgl>.xlsx, 04B_Import_Ketoko_*.xlsx (ketoko supplier)
        ├── 05_analisa/                     ← 05_Top_Sales_<tgl>.xlsx, 06_Audit_Katalog_<tgl>.xlsx (mingguan/bulanan)
        └── _history/                       ← Arsip otomatis versi sebelumnya saat re-generate (tanpa --overwrite)
```

> **Kenapa rapi?** Di setiap folder tujuan (`01_transfer/`, `02_po_rfq/`, dst.), file yang terlihat **selalu versi terbaru yang siap pakai**. Jika Anda re-generate di hari yang sama, file lama tidak hilang — otomatis dipindahkan ke `output/_history/` dengan akhiran `_v1`, `_v2`, dst.

---

## 2. Daftar File yang Dimasukkan ke `input/` (Menu & Nama Template Persis di Ketoko POS)

> **Catatan Wajib:** File hasil export dari Ketoko POS **tidak perlu di-rename**. Input dulu **Pembelian** (barang datang) dan **Pesanan Pembelian / PO** (barang masih di jalan) di Ketoko, baru export file ke `input/`.

| No | Menu Laporan di Ketoko POS | Pilihan di Kotak `Pilih Laporan` (Nama Template Persis) | Filter Wajib di Ketoko | Dipakai Oleh | Status |
| :---: | :--- | :--- | :--- | :--- | :---: |
| 1 | **`Laporan Mutasi Item`** (`/menulapmutasiitem`) | **`Stok_Dan_Mutasi_Grup_90H.mrt`** *(prioritas baru, 4 file)* **atau** **`PO Khusus Grup (90 Hari -> SM 9 Hari)`** *(legacy)* | Periode **Rolling 90H**, Gudang **1 per 1** (`TSBJ`, `TSBS`, `TSSR`, `UTM`), **WAJIB centang `Tampil stok Nol`**. Template baru memuat **seluruh grup aktif (`akhir > 0 \|\| keluar > 0`)** tanpa klik tambahan sehingga stok 4 cabang akurat 100% untuk *Sweep Sisa GD* & *Rebalance PO* | `transfer`, `po` | **Wajib** |
| 2 | **`Laporan Mutasi Item`** (`/menulapmutasiitem`) | **`Stok Ready Gudang TSGD (Flat Picking Transfer)`** *(1 file)* | Periode **1 hari (hari ini)**, Gudang **`TSGD`**, **jangan** centang `Tampil stok Nol` | `transfer`, `po`, `lost-sales` | **Wajib** |
| 3 | **`Laporan Pesanan Pembelian`** (`/menulappesananpembelian`) | **`Outstanding PO Flat Excel (Pesanan Pembelian)`** *(1 file)* | Status PO belum diterima penuh (`Diterima: Belum / Sebagian`) | `po`, `lost-sales` | **Sangat Disarankan** |
| 4 | **`Laporan Penjualan Per Item`** (`/menulapjualperitem`) | **`Laporan Jual Per Item Per Gudang`** *(scroll ke bawah — bukan yang biasa! Keluar sbg `Invoice*.xlsx`)* | Tanggal **Rolling 90H**, Gudang **`-- Semua Gudang --`**, lainnya default | `transfer`, `po`, `top-sales` | **Sangat Disarankan** *(Mode Net Sales)* |
| 5 | **`Laporan Retur Penjualan per Item`** (`/menulapreturjualperitem`) | **`Laporan Retur Jual Per Item`** *(urutan paling atas! Keluar sbg `Invoice*.xlsx`)* | Tanggal **Rolling 90H**, Gudang **`-- Semua Gudang --`**, lainnya default | `po`, `top-sales` | **Sangat Disarankan** *(Pengurang Retur)* |
| 6 | **`Laporan Mutasi Item`** (`/menulapmutasiitem`) | **`PO Khusus NonGrup (90 Hari -> SM 9 Hari)`** *(maks 4 file)* | Periode **Rolling 90H**, Gudang 1 per 1 (`TSBJ`..`UTM`) | `po` | Opsional |
| 7 | **`Daftar Item`** (`/listitem`) | Export Excel **`Datasheet-O-*.xlsx`** *(saat ada SKU baru / edit Rak)* | Taruh di `_master/` atau `input/` *(otomatis fallback `data/master/`)* | Semua perintah | Opsional |
| 8 | Chat WhatsApp Cabang | File **`Lost_Sales.txt`** atau **`Lost_Sales.pdf`** | Kumpulkan dalam 1 file harian di `input/` | `lost-sales` | Opsional |
| 9 | Broadcast WA Supplier | File **`Supplier_<Nama>.txt`** *(mis. `Supplier_GMT.txt`)* | Taruh di `input/` | `supplier` | Opsional |
| 10 | Balasan RFQ Supplier | File **`02B_RFQ_*.xlsx`** / **`Balasan_*.xlsx`** *(kolom `Qty Tersedia` sudah diisi)* | Taruh di `input/` | `rfq --sisa` | Opsional |

---

## 3. Urutan Alur Harian yang Benar (Anti Kerja 2×)

Kunci agar tidak bolak-balik generate ulang dokumen adalah memisahkan **Snapshot Pagi (Ketoko)** vs **Aliran Bertahap (WA Cabang & Supplier)**:

| Urutan | Langkah | Perintah | Kenapa Harus di Urutan Ini? |
| :---: | :--- | :--- | :--- |
| **0** | **Rapikan Ketoko dulu** | *(Manual di Ketoko POS)* | Input **Pembelian** (barang datang) + **Pesanan Pembelian / PO** (yang sudah deal) agar stok TSGD & `Outstanding PO` akurat — cegah beli dobel dan bikin status Lost Sales tepat. |
| **1** | **Buat folder & 1× Export Pagi** | `ketoko init` | Taruh seluruh export Ketoko pagi ke `input/` sekali saja agar semua perintah membaca snapshot yang sinkron. |
| **2** | **Transfer Gudang** | `ketoko transfer` | Independen dari Lost Sales/Supplier; cetak Sheet `2_Picking_Gudang_Urut_Rak` dari `output/01_transfer/` untuk tim gudang. |
| **3** | **Analisa Lost Sales** *(bila ada)* | `ketoko lost-sales --input <json>` | **Wajib sebelum `ketoko po`** supaya `ketoko po` otomatis membaca file `03_Lost_Sales_*.xlsx` terbaru (rolling 14 hari). |
| **4** | **Rencana PO Induk** | `ketoko po --budget 10000000` | Buka `output/02_po_rfq/02_PO_<tgl>.xlsx` → tandai `Y` & atur `Qty Beli` di Sheet 1 → isi `Sup 1` di Sheet 3 → **Save (`Ctrl+S`)**. |
| **5** | **RFQ & Estafet Supplier** | `ketoko rfq --wa` lalu `ketoko rfq --sisa --wa` | Kirim Excel/teks WA ke Supplier 1. Saat balasan masuk, taruh di `input/` dan jalankan `ketoko rfq --sisa` untuk sisa ke Supplier 2. |
| **Kapan saja** | **Cek List Supplier** | `ketoko supplier --name <Sup>` | **Independen** (hanya bandingkan ke `Datasheet_Master`). Tidak memengaruhi `transfer`/`po` hari itu. |
| **Mingguan / Bulanan** | **Analisa Strategis** | `ketoko top-sales` & `ketoko audit` | Tidak perlu dijalankan setiap hari; hasilnya masuk rapi ke `output/05_analisa/`. |

---

## 4. Cara Handle Data Bertahap (Supaya Tidak Bolak-Balik Update)

1. **Barang datang / PO baru diinput di siang hari:**
   - Terapkan **Cut-off 1× Pagi**. Jangan re-export & re-generate semua dokumen untuk 1–2 nota kecil.
   - Jika ada penerimaan barang besar di siang hari dan memang perlu PO gelombang 2, cukup export ulang `Stok Ready TSGD` + `Outstanding PO` di sore hari (maksimal 2 batch/hari).
2. **Lost Sales masuk bertahap tiap hari (pagi, siang, sore):**
   - **Jangan re-generate `02_PO` setiap ada 1 chat Lost Sales masuk.**
   - Kumpulkan/tambah (*append*) chat hari ini ke 1 file `Lost_Sales.txt`, lalu jalankan `ketoko lost-sales` 1× (sore hari atau besok pagi sebelum `ketoko po`).
   - Karena `ketoko po` otomatis membaca **Rolling 14 Hari**, Lost Sales yang masuk sore ini pasti ikut masuk hitungan PO besok pagi tanpa hilang.
3. **List Supplier masuk bertahap:**
   - Proses per supplier kapan saja saat broadcast masuk (`ketoko supplier --name <Nama>`).
   - Jika supplier yang sama kirim revisi di hari yang sama, tambahkan `--overwrite` agar tidak menumpuk arsip.
4. **PO & Balasan Supplier bertahap (Supplier 1 cuma punya sebagian → lanjut Supplier 2):**
   - Pertahankan `02_PO_<tgl>.xlsx` sebagai **1 dokumen induk** hari itu (tidak perlu generate ulang `ketoko po`).
   - Taruh balasan Supplier 1 di `input/`, lalu jalankan **`ketoko rfq --sisa`** untuk mengirim sisa ke Supplier 2.
   - Begitu barang dari Supplier 1 sudah **deal/fix**, segera input ke **Pesanan Pembelian (PO)** di Ketoko → besok pagi saat export `Outstanding PO`, item tersebut otomatis tidak disarankan beli lagi.

---

## 5. Pengaman Otomatis (*Guardrails Keamanan Data*)

Seluruh perintah utama (`ketoko po`, `ketoko transfer`, `ketoko top-sales`) dilengkapi **Guardrail Fail-Closed** untuk mencegah salah export Ketoko yang merusak hitungan:

| Pengaman | Yang Dicek | Tindakan Sistem |
| :--- | :--- | :--- |
| **Kelengkapan 4 Cabang** | Memastikan `TSBJ`, `TSBS`, `TSSR`, `UTM` lengkap di `PO Khusus Grup` | **DIBLOKIR (berhenti)** bila ada cabang hilang *(bisa override dengan `--force`)* |
| **Deteksi Lupa `Tampil stok Nol`** | Memeriksa apakah ada baris stok 0 di `PO Khusus Grup` | **DIBLOKIR (berhenti)** bila 0 baris stok nol *(indikasi lupa centang filter di Ketoko)* |
| **Period Guard (`Invoice*.xlsx`)** | Membaca rentang tanggal di `Laporan Jual` & `Retur` (target ~90 hari) | **DIBLOKIR** bila meleset >15 hari; **Peringatan** bila meleset 8–15 hari |
| **Sanity Check Mutasi vs Sales** | Membandingkan total keluar `PO Khusus Grup` vs `Laporan Jual 90H` pada grup yang sama | **Peringatan keras** bila rasio jomplang ekstrem (<55% atau >300%) |
| **Duplikat File di `input/`** | Jika ada 2 file template sama (mis. export pagi & sore) | **Otomatis pilih yang paling baru (`mtime`)** + tampilkan peringatan |
| **Freshness Check** | Memeriksa apakah file di `input/` lebih tua >1 hari dari tanggal proses | **Peringatan** agar tidak sengaja memakai file lama |

> Jika dalam kondisi khusus Anda memang **sengaja** ingin memproses data parsial (mis. cuma 3 cabang atau periode 30 hari), tambahkan flag **`--force`**.

---

## 6. Daftar Lengkap Perintah `ketoko` (Jalan dari Folder Mana Saja, Tanpa `cd`)

### Opsi Umum (Berlaku di Semua Perintah)
- **Default tanggal hari ini:** tidak perlu ketik tanggal/path. Untuk tanggal lain, tambah **`--date YYYY-MM-DD`**.
- **Anti-nimpa (*Safe by Default*):** re-generate di hari yang sama otomatis memindahkan versi lama ke `output/_history/` dan menjaga nama file terbaru tetap bersih. Tambah **`--overwrite`** jika ingin menimpa langsung tanpa arsip.
- **Override guardrail:** tambah **`--force`** bila memang sengaja melanggar guardrail (mis. cabang parsial / periode custom).
- **Bantuan cepat di terminal:** ketik **`ketoko help <perintah>`** (termasuk daftar file & laporan Ketoko), **`ketoko alur`** (urutan kerja harian), atau **`ketoko input`** (checklist lengkap export laporan Ketoko).

### Ringkasan Perintah Utama

| Perintah | Output Subfolder | Contoh Pemakaian & Opsi Populer |
| :--- | :--- | :--- |
| **`ketoko init`** | Membuat `input/` + 5 subfolder `output/` | `ketoko init`<br>`ketoko init 2026-12-12` |
| **`ketoko transfer`** | `output/01_transfer/` | `ketoko transfer` *(default `--sweep-all` / kosongkan GD)*<br>`ketoko transfer --push-max-days 30` *(batas stok maks)*<br>`ketoko transfer --no-sweep` *(wajib saja)*<br>`ketoko transfer --strategy cleanup` |
| **`ketoko po`** | `output/02_po_rfq/` | `ketoko po --budget 10000000`<br>`ketoko po --sm-fast 21 --sm-med 9 --sm-slow 5` *(FSN per-kategori: FAST/MEDIUM/SLOW)* |
| **`ketoko rfq`** | `output/02_po_rfq/` | `ketoko rfq --wa`<br>`ketoko rfq --sisa --wa` |
| **`ketoko lost-sales`** | `output/03_lost_sales/` | `ketoko lost-sales --input lost_sales.json` |
| **`ketoko supplier`** | `output/04_supplier/` | `ketoko supplier --name GMT`<br>`ketoko supplier --name GMT --export` |
| **`ketoko langka`** | `_master/Barang_Langka.xlsx` | `ketoko langka`<br>`ketoko langka --from-rfq`<br>`ketoko langka --sync` |
| **`ketoko top-sales`** | `output/05_analisa/` | `ketoko top-sales`<br>`ketoko top-sales --top-tabs 5` |
| **`ketoko audit`** | `output/05_analisa/` | `ketoko audit`<br>`ketoko audit --cutoff-year 2019` |
| **`ketoko devices`** | `_master/Device_Master.xlsx` | `ketoko devices`<br>`ketoko devices --overwrite` |

---

## 7. Pemeliharaan & Pemasangan di PC Baru
- **Hemat storage tiap akhir bulan:** cukup ZIP atau hapus subfolder `input/` bulan lalu; folder `output/` tetap ringan sebagai arsip.
- **Pasang perintah global `ketoko` di PC Linux/macOS baru:**
  ```bash
  git pull
  npm install
  mkdir -p ~/.local/bin && ln -sf /path/ke/ketoko-purchasing-intelligence/scripts/ketoko ~/.local/bin/ketoko
  ```
