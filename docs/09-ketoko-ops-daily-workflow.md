# SOP Ruang Kerja Harian Terpadu (`Ketoko_Ops`) — 1 Folder Input, 4 Output Bersih

Panduan operasional harian untuk menjalankan **Transfer Picking**, **Rencana PO**, **Analisa Lost Sales**, dan **Cek List Supplier** dari **1 folder input harian bersama** (tanpa copas file yang sama berkali-kali).

---

## 1. Struktur Folder Standar (`~/Downloads/Ketoko_Ops/`)

```text
~/Downloads/Ketoko_Ops/
├── _master/                                ← File jarang berubah (update mingguan/saat ada item baru)
│   └── Datasheet_Master.xlsx               ← Opsional; script otomatis pilih versi terbaru antara ini & data/master/Datasheet_Master.xlsx
└── 2026-12-10/                             ← 1 Tanggal = 1 Folder Lengkap
    ├── input/                              ← Taruh SEMUA file download Ketoko / WA hari ini SEKALI SAJA di sini
    │   ├── PO Khusus Grup (90 Hari -_ SM 9 Hari)*.xlsx  (4 cabang: TSBJ, TSBS, TSSR, UTM)
    │   ├── Stok Ready Gudang TSGD*.xlsx                 (1 file)
    │   ├── Outstanding PO Flat*.xlsx                    (1 file)
    │   ├── Invoice*.xlsx                                (opsional: Laporan Jual Per Item Per Gudang & Retur Jual 90H -> otomatis aktifkan Mode Net Sales, tanpa perlu rename!)
    │   ├── PO Khusus NonGrup*.xlsx                      (opsional, dilewati otomatis bila tidak ada)
    │   ├── WhatsApp-Lost-Sales.pdf                      (opsional, untuk Lost Sales)
    │   └── Supplier_GMT.txt                             (opsional, untuk Cek List Supplier)
    └── output/                             ← Semua hasil kerja hari itu, rapi terpisah per prefix
        ├── 01_Transfer_2026-12-10.xlsx
        ├── 02_PO_2026-12-10.xlsx
        ├── 03_Lost_Sales_2026-12-10.xlsx
        ├── 04_Supplier_GMT_2026-12-10.xlsx
        └── 05_Top_Sales_2026-12-10.xlsx
```

> **Catatan:** Tidak perlu rename file hasil export Ketoko. Semua script mendeteksi jenis file dan kode cabang secara otomatis.

---

## 2. Perintah Harian (Bisa Dijalankan dari Folder Mana Saja!)

Setelah terpasang via symlink `~/.local/bin/ketoko`, Anda **tidak perlu `cd` ke folder proyek maupun folder tanggal** — cukup ketik dari terminal mana saja:

```bash
# (Pagi hari) Buat folder hari ini sebelum mulai download dari Ketoko:
ketoko init

# 1. Transfer Picking TSGD -> 4 Cabang
ketoko transfer

# 2. Rencana PO (90H, SM 9H, merge 4 cabang - Stok TSGD - PO Berjalan; NonGrup opsional)
ketoko po
ketoko po --budget 10000000

# 2B. Export File RFQ Bersih Siap Kirim Supplier (baca baris "Y" + pecah otomatis per Sup 1)
ketoko rfq
ketoko rfq --wa                  # sekalian buat teks siap copas ke WA
ketoko rfq --sisa                # setelah balasan supplier ditaruh di input/ -> export sisa saja

# 3. Analisa Lost Sales (setelah ekstraksi JSON oleh AI)
ketoko lost-sales --input lost_sales.json

# 4. Perbandingan List Supplier vs Datasheet Master (auto-merge semua .txt supplier di input/)
ketoko supplier --name GMT
ketoko supplier --name GMT --export  # setelah tandai "Y" di Sheet 1 -> cetak 04B_Import_Ketoko_*.xlsx siap upload Ketoko

# 5. Analisa Penjualan Terbanyak per Kategori (+ Top 5 tab kategori terbesar)
ketoko top-sales
```

*(Alternatif dari dalam folder proyek: `npm run ops:init`, `npm run transfer`, `npm run po`, `npm run lost-sales`, `npm run supplier`.)*

### Proteksi Anti-Nimpa (*Safe by Default*) & Opsi Tambahan
- **Tidak pernah menimpa file kerja Anda:** Jika dijalankan lebih dari sekali di tanggal yang sama, semua 4 generator otomatis membuat versi baru (`_v2.xlsx`, `_v3.xlsx`, dst.). Gunakan `--overwrite` hanya jika memang sengaja ingin menimpa.
- **Proses tanggal tertentu:** tambahkan `--date 2026-12-09` pada perintah mana saja (mis. `ketoko po --date 2026-12-09`).
- **Ubah budget / parameter PO:** `ketoko po --budget 10000000 --sm 14 --batas-laris 15`.
- **Strategi Transfer Picking:** `ketoko transfer --strategy cleanup` (default: `fast-pick`).
- **Folder input custom:** tambahkan `--dir /path/ke/folder` (untuk `transfer`, `po`, `supplier`) atau `--snapshot-dir /path/ke/folder` (untuk `lost-sales`).
- **Pasang ulang perintah `ketoko` di PC Linux/macOS baru:**
  ```bash
  mkdir -p ~/.local/bin && ln -sf /path/ke/ketoko-purchasing-intelligence/scripts/ketoko ~/.local/bin/ketoko
  ```

---

## 3. Isi Output `02_PO_<YYYY-MM-DD>.xlsx` (Generator PO 1-Klik)

1. **`1_Hasil_PO_Grup`** — Gabungan 4 cabang per `Nama Grup`, pre-sorted **`P1 → P6`**, 0 baris kosong.
   - Kolom kuning **`Pilih (Y)`** (`A`) dan **`Qty Beli`** (`M`, kosong = ikut `Saran Beli`, isi angka untuk pangkas/override agar budget merata).
   - Kolom **`Cover (Hari)`** (`N`) otomatis menunjukkan berapa hari stok cukup berdasarkan `Qty Beli / Keluar per Hari`.
   - Kolom **`Lost Sales`** (`O`) otomatis membaca frekuensi WA dari `03_Lost_Sales_*.xlsx` di folder tanggal yang sama (bila ada) dan menaikkan item yang dicari pembeli ke urutan atas tiap prioritas.
   - `Terpilih (Y) Rp` dan `Sisa Budget` di baris 2 langsung update *real-time*.
2. **`2_Hasil_PO_NonGrup`** *(muncul otomatis hanya jika file `PO Khusus NonGrup*.xlsx` ada di `input/`)*.
3. **`3_Kerja_PO_Estafet`** — **Otomatis hanya menampilkan baris yang Anda beri tanda `Y`** di Sheet 1 (dan Sheet 2 bila ada), langsung membawa angka override **`Qty Beli`** ke `Qty Final Order` (hingga 250 slot aktif, 100% kompatibel LibreOffice Calc & Excel tanpa `_xlfn`). Tinggal isi `Sup 1..3` & `Deal Sup 1..3`.
4. **`4_Rekap_Supplier_Audit`** — Rekap otomatis jumlah baris, qty deal, dan estimasi budget per supplier + **Tabel Audit File Sumber** (memastikan semua file yang dipakai memang file terbaru).

---

## 4. Tips Perawatan Bulanan (Agar Folder Tidak Membengkak)

- Tiap akhir bulan, Anda cukup **ZIP atau hapus subfolder `input/`** pada tanggal-tanggal bulan lalu (file mentah Ketoko sudah tidak dibutuhkan lagi), sementara **`output/`** tetap ringan dan utuh sebagai arsip kerja.
