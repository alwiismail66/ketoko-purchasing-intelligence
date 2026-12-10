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

## 2. Struktur Output Excel (Wajib 2 Sheet, 3 Kolom)

**Dilarang menambah kolom tambahan** (seperti skor kemiripan, status terpisah, ID internal, dll.) agar file tetap ringkas dan langsung siap pakai oleh tim operasional.

### Sheet 1: `Barang Baru` (Bersih — Khusus Item Belum Ada)
Hanya berisi item yang berstatus **`Baru`** (belum ada padanannya di `Datasheet_Master.xlsx`):

| Kolom | Isi |
| :--- | :--- |
| `Kategori` | Grup/kategori dari broadcast supplier (mis. `LCD OG SUPER`, `FLEX HOME FINGER`, `BATERAI 100A`). |
| `Item Supplier` | Nama item asli dari supplier (bersih dari emoji, tanda `*`/`_`, bullet `-`, dan duplikat). |
| `Saran Nama Database` | Saran penamaan rapi mengikuti konvensi `Datasheet_Master.xlsx` (ALL CAPS, istilah standar seperti `LCD TS`, `TOMBOL LUAR`, `PCB CHG`, `FLX`, `BACK COVER`, `OGS`, `SHINESTAR`, `BLACK`). |

### Sheet 2: `Full List <Supplier>` (Perbandingan Lengkap)
Berisi seluruh item unik dari broadcast supplier secara berurutan:

| Kolom | Isi |
| :--- | :--- |
| `Kategori` | Grup/kategori dari broadcast supplier. |
| `Item Supplier` | Nama item asli dari supplier (bersih & sudah deduplikasi). |
| `Database Kita` | Hasil perbandingan dengan 3 kondisi (dalam 1 kolom saja): |

**3 Kondisi Kolom `Database Kita`:**
1. **Sudah Ada (sel putih):** Diisi nama item persis dari `Datasheet_Master.xlsx` (tipe part, merek, model, kualitas, dan warna cocok).
2. **Mirip / Varian Berbeda (sel kuning tipis):** Diisi `Perlu Cek: <Nama Item Terdekat di DB>` (plus `[STOP ORDER]` bila cocoknya hanya dengan item berstatus `STOP ORDER`). Digunakan saat model cocok tetapi kualitas/warna berbeda atau nama ambigu, untuk mencegah input SKU dobel di Ketoko.
3. **Belum Ada (sel hijau tipis, tebal):** Diisi **`Baru`**.

---

## 3. Aturan Kebersihan & Pemeliharaan

- Baris salam pembuka, garis pemisah, emoji, dan sub-header merek tunggal otomatis diabaikan.
- Baris item yang dikirim dobel oleh supplier dalam satu pesan otomatis dideduplikasi.
- File mentah teks supplier maupun file output `.xlsx` **tidak boleh di-commit ke Git** (sesuai aturan Git Hygiene di `AGENTS.md`).
- Jika pengguna memperbarui `data/master/Datasheet_Master.xlsx`, script otomatis membaca versi terbaru tanpa perlu ubah kode.
