# SOP & Template Format Excel — Analisa Lost Sales

Dokumen ini adalah standar format laporan **Analisa Lost Sales** untuk proyek **Ketoko Purchasing Intelligence**. Digunakan sebagai acuan tetap setiap kali pengguna meminta rekap laporan lost sales baru.

---

## 1. Struktur Folder Snapshot, Script & Output

- **Script Generator Portabel (masuk Git, lintas PC, tanpa dependency eksternal):**
  - `scripts/generate_lost_sales_excel.py`
  - Cukup `git pull` di PC mana pun (Linux/Windows/macOS) — format 7 sheet otomatis 100% konsisten.
- **Struktur Folder Harian Bersama di `Downloads` (di luar Git, tidak pernah menimpa history):**
  ```text
  ~/Downloads/Ketoko_Ops/
  ├── _master/
  │   └── Datasheet_Master.xlsx          ← opsional jika ada update master lebih baru
  └── 2026-12-10/
      ├── input/                         ← 1 folder input bersama untuk semua tugas hari itu
      │   ├── WhatsApp-Lost-Sales.pdf    ← PDF / screenshot WA Lost Sales hari itu
      │   ├── Stok Ready Gudang TSGD*.xlsx ← opsional (dipakai juga oleh Transfer & PO)
      │   └── Outstanding PO*.xlsx       ← opsional (dipakai juga oleh PO)
      └── output/
          └── 03_Lost_Sales_2026-12-10.xlsx
  ```
  - **Tanpa rename manual:** Script otomatis mendeteksi file di dalam folder `~/Downloads/Ketoko_Ops/<tanggal>/input/` berdasarkan kata kunci nama file (`Datasheet`, `Stok`/`TSGD`, `Outstanding`/`PO`).
  - **Fallback cerdas Datasheet:** Script otomatis memilih versi terbaru dari `<tanggal>/input/`, `~/Downloads/Ketoko_Ops/_master/`, `~/Downloads/Datasheet*.xlsx`, dan `data/master/Datasheet_Master.xlsx`.
- **Output Excel Hasil Generate (2 File Otomatis per Periode):**
  1. **`~/Downloads/Ketoko_Ops/<tanggal>/output/03_Lost_Sales_<periode>.xlsx`** — File kerja internal purchasing (7 sheet: `Ringkasan` dengan audit file sumber & status pemenuhan, `Rekomendasi_Order`, `Item_Baru_B`, dan 4 sheet cabang; otomatis terbaca oleh `ketoko po`).
  2. **`~/Downloads/Ketoko_Ops/<tanggal>/output/03B_On_Proses_Lost_Sales_<periode>.xlsx`** — File bersih khusus kirim ke tim PIC (6 sheet, semua urut **A–Z berdasarkan nama**: `Sedang_Diproses` berisi `Kode Item`, `Nama Request`, `Nama Grup`, `Frekuensi`, dan status ringkas **`Siap Transfer`** / **`On Proses Order`**; ditambah `Gabungan_Semua` & 4 sheet cabang).
  - Keduanya **tidak pernah menimpa** file yang sudah ada (otomatis menambah `_v2`, `_v3` kecuali `--overwrite`).

---

## 2. Aturan Ekstraksi Data (Tanpa Asumsi)

1. **Hanya ambil pesan `LOST SALES`** — abaikan `LIST SO HARIAN`, `FM KOSONG`, chat diskusi, dan foto bukti transfer/barang.
2. **Jangan hitung ganda update kumulatif:** Jika PIC mengirim ulang daftar lost sales yang sama di hari & cabang yang sama sambil menambahkan baris baru di bawahnya, ambil **versi final** hari tersebut saja.
3. **Deduplikasi per cabang:** Jika item yang sama muncul lebih dari 1 kali di cabang yang sama (beda tanggal/batch/channel), gabungkan menjadi 1 baris dan jumlahkan pada kolom `Frekuensi` (angka bulat: `1`, `2`, `3`, dst.).
4. **Catat transparansi data:** Jika ada pesan di PDF yang belum termuat (*"Waiting for this message"*) atau item tanpa tanda `(K)`/`(B)`, catat apa adanya di sheet `Ringkasan` / kolom `Keterangan`.

---

## 3. Standar Struktur 7 Sheet Excel (Ramping & Tanpa Redundansi)

Gunakan format rapi: *freeze header* baris pertama, *auto-filter*, lebar kolom proporsional, dan sorotan kuning lembut pada baris `Baru` / `STOP ORDER`.

| Urutan | Nama Sheet | Kolom Wajib | Aturan Isi & Urutan |
|---:|---|---|---|
| 1 | `Ringkasan` | `Cabang \| Total Lost Sales \| Kosong (K) \| Baru (B) \| Tanpa Tanda` | Rekap per cabang + baris `TOTAL GABUNGAN` + catatan singkat di bawah tabel. |
| 2 | `Rekomendasi_Order` | `No \| Nama Grup (Rak) / Item \| Frekuensi \| Rekomendasi Beli \| Keterangan` | **Satu-satunya tabel gabungan lintas cabang** (tanpa sheet `Gabungan` terpisah). Gabungkan item yang kompatibel ke 1 grup `Rak` dari Datasheet. **Sertakan juga semua item baru `(B)` & item yang tidak ada di Datasheet** agar total `Frekuensi` = 100% total lost sales. Urutkan dari `Frekuensi` tertinggi. |
| 3 | `Item_Baru_B` | `No \| Nama Item \| Frekuensi \| Keterangan` | Daftar terpisah khusus item bertanda `(B)` untuk riset produk & pembuatan grup baru, urut `Frekuensi` tertinggi. |
| 4 | `Kopo_Sayati` | `No \| Nama Item \| Frekuensi \| Keterangan` | Rekap unik cabang TS Kopo Sayati, urut `Frekuensi` tertinggi. |
| 5 | `Soreang` | `No \| Nama Item \| Frekuensi \| Keterangan` | Rekap unik cabang TS Soreang, urut `Frekuensi` tertinggi. |
| 6 | `Banjaran` | `No \| Nama Item \| Frekuensi \| Keterangan` | Rekap unik cabang TS Banjaran, urut `Frekuensi` tertinggi. |
| 7 | `Bojongsoang` | `No \| Nama Item \| Frekuensi \| Keterangan` | Rekap unik cabang TS Bojongsoang, urut `Frekuensi` tertinggi. |

---

## 4. Aturan Bahasa Kolom (Ringkas & Non-Teknis)

- **Hindari kolom redundan:** Cukup 1 kolom angka `Frekuensi` (jangan buat kolom tambahan seperti `Label Frekuensi` atau `Channel & Tanggal` / `Detail Cabang`).
- **Nilai kolom `Rekomendasi Beli`:**
  - `Order` → item kosong di Datasheet, stok TSGD = 0, dan tidak ada PO berjalan.
  - `Transfer Gudang` → stok ready di TSGD > 0 (bila `Stok_Ready_TSGD.xlsx` tersedia).
  - `Tunggu PO` → stok TSGD = 0, namun sudah ada Outstanding PO > 0 (bila `Outstanding_PO.xlsx` tersedia).
  - `Order (Item Baru)` → item baru `(B)` atau belum ada di Datasheet.
  - `Cek Dulu` → item yang berstatus `STOP ORDER` di Datasheet.
- **Nilai kolom `Keterangan`:**
  - Hindari istilah teknis seperti *"Ada di DB (Kosong)"* — cukup tulis **`Kosong`**, **`Baru`**, atau **`STOP ORDER`**.
  - **Pertahankan catatan kontekstual penting** bila ditemukan saat pencocokan, misalnya:
    - `Baru (Ada 2 SKU di DB namun status STOP ORDER (Rak kosong))`
    - `Baru (Di DB ada FLX FP OPPO A18 warna Light Blue & Black (warna Hijau belum ada))`

---

## 5. Cara Menjalankan

1. **Siapkan folder harian** di `~/Downloads/Ketoko_Ops/<YYYY-MM-DD>/input/`, lalu masukkan:
   - PDF / screenshot WA Lost Sales (**wajib**),
   - `Stok Ready Gudang TSGD*.xlsx` & `Outstanding PO*.xlsx` (**opsional**, cukup taruh sekali untuk dipakai bersama Transfer, PO, dan Lost Sales),
   - `Datasheet*.xlsx` (**opsional**, cukup taruh di `_master/` jika ada update master; otomatis *fallback* ke `data/master/Datasheet_Master.xlsx`).
2. **Jalankan via AI** (paling cepat): arahkan AI memproses folder tanggal tersebut sesuai SOP ini.
3. **Atau jalankan script langsung** (bila sudah ada `lost_sales.json`):
   ```bash
   npm run lost-sales -- --input lost_sales.json --date 2026-12-10
   ```
   Output otomatis tercipta di `~/Downloads/Ketoko_Ops/2026-12-10/output/03_Lost_Sales_2026-12-10.xlsx` (otomatis menambah `_v2`, `_v3` bila nama yang sama sudah ada).

---

## 6. Kelemahan Saat Ini & Solusi Mitigasinya

| No | Kelemahan / Risiko | Dampak | Solusi & Mitigasi |
|---:|---|---|---|
| 1 | **Sumber data masih berupa screenshot/PDF chat WA** | Pesan bisa terpotong atau belum termuat (*"Waiting for this message"*), serta butuh tahap pembacaan visual oleh AI (tidak bisa 100% tanpa AI). | Pastikan semua chat WA Web sudah termuat penuh sebelum *export/screenshot* PDF; catat secara transparan di sheet `Ringkasan` bila ada cabang/tanggal yang belum termuat. Jangka panjang: pindahkan pencatatan PIC ke form/sheet terstruktur atau modul Lost Sales di Companion App. |
| 2 | **Penulisan PIC di WA tidak baku & rawan typo** (contoh: `IPH 11 FS` vs `IPHONE 11 LFULLSET`, `OPPPO`, `SMAT 10`, `9B)`) | Pencocokan otomatis berbasis rumus Excel biasa (`VLOOKUP`/`XLOOKUP`) gagal dan berisiko membuat item sama terpecah jadi beberapa baris. | Gunakan alur **AI + pencocokan ke `NamaItem`, `Rak`, dan `Keterangan`** (bukan rumus Excel statis) serta lakukan normalisasi nama hanya untuk variasi ejaan yang jelas tanpa berasumsi. |
| 3 | **Update kumulatif di hari & cabang yang sama** | PIC sering mengirim ulang daftar pagi sambil menambah 1–2 item di siang/sore hari; jika dihitung mentah, angka frekuensi membengkak palsu. | Terapkan aturan wajib **collapse update kumulatif** (ambil hanya versi final di hari & cabang yang sama). |
| 4 | **Item tanpa tanda `(K)` / `(B)` atau salah tanda dari PIC** | Item yang sebenarnya ada di DB bisa keliru dikira baru, atau sebaliknya (misal item ditandai `(K)` tapi belum ada di Datasheet, atau `(B)` tapi sebenarnya hanya kurang 1 varian warna). | Wajib lakukan cek silang faktual ke `Datasheet_Master.xlsx` untuk seluruh item (termasuk yang tanpa tanda & `(B)`), dan tampilkan catatan kontekstualnya di kolom `Keterangan`. |
| 5 | **`Datasheet` tidak memuat stok gudang maupun PO berjalan** | Risiko **order dobel** jika barang sebenarnya kemarin sudah di-PO atau stok fisiknya sudah masuk di gudang pusat (`TSGD`). | Sertakan export `Stok_Ready_TSGD*.xlsx` dan `Outstanding_PO*.xlsx` di folder `~/Downloads/Lost_Sales/<tanggal>/` agar script otomatis memisahkan **`Order`**, **`Transfer Gudang`**, dan **`Tunggu PO`**. |
| 6 | **Frekuensi Lost Sales ≠ Qty Order otomatis** | Angka frekuensi menunjukkan **prioritas permintaan**, belum mempertimbangkan *lead time*, *minimum order*, atau status *fast/slow moving*. | Gunakan `Frekuensi` sebagai **urutan prioritas**, lalu tentukan Qty beli akhir bersama analisa mutasi/stok & budget (atau integrasikan ke Companion App). |
| 7 | **File snapshot di `Downloads` tidak ikut `git pull` saat pindah PC** | Di PC baru, folder `~/Downloads/Lost_Sales/` masih kosong demi keamanan data (`AGENTS.md`). | Script & SOP otomatis ikut lewat `git pull`; di PC baru cukup export ulang `Datasheet-O` terbaru dari Ketoko (~10 detik) ke `~/Downloads/` atau sinkronkan folder `Lost_Sales` via cloud storage pribadi. |

