# Panduan Lengkap Operasional Harian (`Ketoko_Ops`) & Seluruh Perintah `ketoko`

Panduan ringkas & lengkap seluruh perintah CLI **Ketoko Purchasing Intelligence** dengan pola **1 folder input harian bersama** di `~/Downloads/Ketoko_Ops/` (tanpa copas ulang, bisa dijalankan dari folder mana saja, dan **anti-nimpa** secara default).

---

## 1. Struktur Folder Standar (`~/Downloads/Ketoko_Ops/`)

```text
~/Downloads/Ketoko_Ops/
├── _master/                                ← File jarang berubah (update bila ada SKU baru / rapikan Rak)
│   └── Datasheet_Master.xlsx               ← Opsional; otomatis dibandingkan dengan data/master/Datasheet_Master.xlsx
└── <YYYY-MM-DD>/                           ← 1 Tanggal = 1 Folder Lengkap
    ├── input/                              ← Taruh SEMUA file download Ketoko / WA hari ini SEKALI SAJA di sini
    └── output/                             ← Semua hasil kerja hari itu, rapi terpisah per prefix:
        ├── 01_Transfer_<tgl>.xlsx          (ketoko transfer)
        ├── 02_PO_<tgl>.xlsx                (ketoko po)
        ├── 02B_RFQ_<Sup>_<tgl>.xlsx/.txt   (ketoko rfq)
        ├── 03_Lost_Sales_<tgl>.xlsx        (ketoko lost-sales)
        ├── 04_Supplier_<Sup>_<tgl>.xlsx    (ketoko supplier)
        └── 05_Top_Sales_<tgl>.xlsx         (ketoko top-sales)
```

---

## 2. Daftar File yang Dimasukkan ke `input/` (Menu & Nama Template Persis di Ketoko POS)

> **Catatan:** File hasil export dari Ketoko POS **tidak perlu di-rename**. Input dulu **Pembelian** (barang datang) dan **Pesanan Pembelian / PO** (barang masih di jalan), baru export file ke `input/`.

| No | Menu Laporan di Ketoko POS | Pilihan di Kotak `Pilih Laporan` (Nama Template Persis) | Filter Wajib di Ketoko | Dipakai Oleh | Status |
| :---: | :--- | :--- | :--- | :--- | :---: |
| 1 | **`Laporan Mutasi Item`** (`/menulapmutasiitem`) | **`PO Khusus Grup (90 Hari -> SM 9 Hari)`** *(4 file)* | Periode **Rolling 90H**, Gudang **1 per 1** (`TSBJ`, `TSBS`, `TSSR`, `UTM`), centang `Tampil stok Nol` | `transfer`, `po` | **Wajib** |
| 2 | **`Laporan Mutasi Item`** (`/menulapmutasiitem`) | **`Stok Ready Gudang TSGD (Flat Picking Transfer)`** *(1 file)* | Periode **1 hari (hari ini)**, Gudang **`TSGD`**, **jangan** centang `Tampil stok Nol` | `transfer`, `po`, `lost-sales` | **Wajib** |
| 3 | **`Laporan Pesanan Pembelian`** (`/menulappesananpembelian`) | **`Outstanding PO Flat Excel (Pesanan Pembelian)`** *(1 file)* | Status PO belum diterima penuh (`Diterima: Belum / Sebagian`) | `po`, `lost-sales` | **Sangat Disarankan** |
| 4 | **`Laporan Penjualan Per Item`** (`/menulapjualperitem`) | **`Laporan Jual Per Item Per Gudang`** *(scroll ke bawah — bukan yang biasa! Keluar sbg `Invoice*.xlsx`)* | Tanggal **Rolling 90H**, Gudang **`-- Semua Gudang --`**, lainnya default | `transfer`, `po`, `top-sales` | **Sangat Disarankan** *(Mode Net Sales)* |
| 5 | **`Laporan Retur Penjualan per Item`** (`/menulapreturjualperitem`) | **`Laporan Retur Jual Per Item`** *(urutan paling atas! Keluar sbg `Invoice*.xlsx`)* | Tanggal **Rolling 90H**, Gudang **`-- Semua Gudang --`**, lainnya default | `po`, `top-sales` | **Sangat Disarankan** *(Pengurang Retur)* |
| 6 | **`Laporan Mutasi Item`** (`/menulapmutasiitem`) | **`PO Khusus NonGrup (90 Hari -> SM 9 Hari)`** *(maks 4 file)* | Periode **Rolling 90H**, Gudang 1 per 1 (`TSBJ`..`UTM`) | `po` | Opsional |
| 7 | **`Daftar Item`** (`/listitem`) | Export Excel **`Datasheet-O-*.xlsx`** *(saat ada SKU baru / edit Rak)* | Taruh di `_master/` atau `input/` *(otomatis fallback `data/master/`)* | Semua perintah | Opsional |
| 8 | Chat WhatsApp Cabang | File **`Lost_Sales.txt`** atau **`Lost_Sales.pdf`** | Taruh di `input/` | `lost-sales` | Opsional |
| 9 | Broadcast WA Supplier | File **`Supplier_<Nama>.txt`** *(mis. `Supplier_GMT.txt`)* | Taruh di `input/` | `supplier` | Opsional |
| 10 | Balasan RFQ Supplier | File **`02B_RFQ_*.xlsx`** / **`Balasan_*.xlsx`** *(kolom `Qty Tersedia` sudah diisi)* | Taruh di `input/` | `rfq --sisa` | Opsional |

---

## 3. Daftar Lengkap Seluruh Perintah `ketoko` (Jalan dari Folder Mana Saja, Tanpa `cd`)

### Aturan Umum (Berlaku di Semua Perintah)
- **Default tanggal hari ini:** tidak perlu ketik tanggal/path. Untuk tanggal lain, tambah **`--date YYYY-MM-DD`**.
- **Anti-nimpa (*Safe by Default*):** jika dijalankan ulang di tanggal yang sama, otomatis membuat `_v2.xlsx`, `_v3.xlsx`, dst. Tambah **`--overwrite`** hanya jika memang sengaja ingin menimpa.
- **Bantuan cepat di terminal:** ketik **`ketoko help`**.

### Ringkasan 7 Perintah Utama

| Perintah | Fungsi & Fitur Utama | Contoh Pemakaian & Opsi Populer |
| :--- | :--- | :--- |
| **`ketoko init`** | Membuat folder `input/`, `output/`, dan `_master/` untuk hari ini (atau tanggal tertentu). | `ketoko init`<br>`ketoko init 2026-12-12` |
| **`ketoko transfer`** | Picking Transfer TSGD → 4 cabang (`01_Transfer_<tgl>.xlsx`). Otomatis pakai **Mode Net Sales** per cabang bila `Invoice*.xlsx` ada. | `ketoko transfer`<br>`ketoko transfer --strategy cleanup` *(habiskan stok kecil dulu; default `fast-pick`)* |
| **`ketoko po`** | Rencana PO (`02_PO_<tgl>.xlsx`): **Mode Net Sales (`Jual − Retur`)**, **Period Guard** (cek rentang ~90H), **Rolling 14-Hari Lost Sales**, kolom *sticky*, `Qty Beli` override + `Cover (Hari)`, slot Sheet 3 penuh 100% item. | `ketoko po`<br>`ketoko po --budget 10000000`<br>`ketoko po --sm 14 --batas-laris 15`<br>`ketoko po --lost-sales-days 7` |
| **`ketoko rfq`** | Export file RFQ bersih siap kirim supplier (`02B_RFQ_*.xlsx`, bebas data rahasia, urut **Kategori → Nama A–Z**, otomatis tambah **`+ IC`** untuk PCB/Board/Flex Charger). Otomatis pecah per `Sup 1` di Sheet 3. | `ketoko rfq` *(auto-pecah per Sup 1)*<br>`ketoko rfq --supplier GMT` *(gabung 100% Y ke 1 file)*<br>`ketoko rfq --wa` *(+ teks WA ramah AI `- item` + `cek`, pecah 30 baris)*<br>`ketoko rfq --wa --wa-batch 0` *(1 blok utuh)*<br>`ketoko rfq --wa-qty` *(tampilkan qty `x4`)*<br>`ketoko rfq --sisa` *(potong balasan supplier di `input/` + Deal Sheet 3)* |
| **`ketoko lost-sales`** | Analisa Lost Sales 7 sheet (`03_Lost_Sales_<tgl>.xlsx`), otomatis cek silang ke `Datasheet`, `Stok Ready TSGD`, dan `Outstanding PO`. | `ketoko lost-sales --input lost_sales.json` |
| **`ketoko supplier`** | Bandingkan broadcast WA supplier vs `Datasheet_Master` (`04_Supplier_<Nama>_<tgl>.xlsx`, 2 sheet × 3 kolom, otomatis abaikan `Lost_Sales.txt`). | `ketoko supplier --name GMT`<br>`ketoko supplier --name GMT --input file.txt` |
| **`ketoko top-sales`** | Analisa penjualan terbanyak per kategori (`05_Top_Sales_<tgl>.xlsx`): `1_Ringkasan_Kategori`, `2_Top_Per_Kategori`, `3_Top_Detail_SKU`, + **5 tab Top Kategori terbesar**. | `ketoko top-sales`<br>`ketoko top-sales --top-tabs 5` |

---

## 4. Alur Kerja Harian Singkat (5 Menit)

1. `ketoko init` → taruh file export Ketoko hari ini 1× saja di `~/Downloads/Ketoko_Ops/<hari-ini>/input/`.
2. `ketoko transfer` → cetak Sheet `2_Picking_Gudang_Urut_Rak` untuk tim gudang.
3. *(Bila ada chat WA Lost Sales)* proses ke `03_Lost_Sales_<tgl>.xlsx` (otomatis terbaca rolling 14 hari oleh `ketoko po`).
4. `ketoko po --budget 10000000` → buka `02_PO_<tgl>.xlsx` → pilih `Y` & pangkas `Qty Beli` di Sheet 1 → isi `Sup 1` di Sheet 3 → **Save (`Ctrl+S`)**.
5. `ketoko rfq --wa` → kirim Excel/teks WA ke supplier → saat balasan masuk, taruh di `input/` → jalankan `ketoko rfq --sisa` untuk estafet ke supplier berikutnya.
6. `ketoko top-sales` *(kapan saja untuk evaluasi produk terlaris per kategori)*.

---

## 5. Pemeliharaan & Pemasangan di PC Baru
- **Hemat storage tiap akhir bulan:** cukup ZIP atau hapus subfolder `input/` bulan lalu; folder `output/` tetap ringan sebagai arsip.
- **Pasang perintah global `ketoko` di PC Linux/macOS baru:**
  ```bash
  git pull
  npm install
  mkdir -p ~/.local/bin && ln -sf /path/ke/ketoko-purchasing-intelligence/scripts/ketoko ~/.local/bin/ketoko
  ```
