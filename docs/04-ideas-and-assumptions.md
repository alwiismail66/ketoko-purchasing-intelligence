# Ide, Visi Produk & Daftar Asumsi (Living Document)

- **Tanggal Dicatat:** 3 Desember 2026
- **Status Dokumen:** **DRAFT — LIVING DOCUMENT** *(Seluruh isi di sini merupakan kumpulan ide awal dan asumsi pengguna yang akan terus diuji, diverifikasi, dan diperbarui seiring waktu sebelum masuk ke desain final / implementasi).*
- **PENTING — Acuan Aturan Bisnis & Batas Scope:** Sejak penambahan dokumen referensi pada `docs/05-reference-governance.md`, seluruh aturan bisnis Produk Fisik, Group, Compatible, dan UI/UX Rencana Pembelian tunduk pada hierarki di **`docs/05-reference-governance.md`**. Scope Rencana Pembelian **berhenti pada analisis kebutuhan, pemilihan SKU, penentuan Qty, dan Cart / Daftar Rencana** (tanpa PO, Receiving, Transfer, atau Accounting kecuali diminta eksplisit). Ide awal di bawah ini yang melampaui Cart (seperti *Multi-Supplier Split PO* atau *Transfer Rebalancing*) berstatus ditangguhkan/menunggu rekonsiliasi dengan pengguna.

---

## 1. Visi Konsep: Companion App untuk Ketoko (Laravel + PHP Terbaru)

Membangun aplikasi web internal berbasis **Laravel + PHP terbaru** dengan **fondasi UI/UX konsisten** mengikuti pola proyek HRD internal perusahaan (`hrd.tolerant-smartphone`).

### Prinsip Dasar Arsitektur yang Diusulkan
- **Ketoko tetap menjadi *System of Record* transaksi & kasir:** Aplikasi kita **tidak** menggantikan kasir/transaksi Ketoko.
- **Sync Satu Arah (Import/Overwrite dari Ketoko):** Data stok, penjualan, pembelian, dan master dasar selalu disinkronkan melalui file ekspor dari Ketoko lalu diimpor ke aplikasi kita (*always fresh / selalu sesuai kondisi Ketoko*).
- **Local Enrichment (Kolom Tambahan di App Kita):** Aplikasi kita menyimpan data tambahan yang tidak dimiliki/terbatas di Ketoko (`Grup Kompatibilitas`, `Rak Fisik Per Cabang`, `Lead Time`, `MOQ`, `Preferred Supplier`), terpisah dari tabel *mirror* Ketoko agar **tidak ikut terhapus** saat data Ketoko ditimpa ulang (*re-import*).
- **Round-Trip Export ke Ketoko:** Bila suatu saat data master yang sudah dirapikan di aplikasi kita perlu diimpor balik ke Ketoko, aplikasi harus mampu mengekspor file dengan struktur kolom yang **100% kompatibel dengan template Impor Ketoko**.

---

## 2. Pengguna & Peran Target (*Multi-Role*)

1. **Tim Purchasing / Gudang (`TSGD`):** Analisa kebutuhan order, manajemen *compatibility group*, split PO antar-supplier, monitoring *open PO*, dan validasi editan massal Excel.
2. **Pegawai Cabang / Toko (`UTM`, `TSBJ`, `TSBS`, `TSSR`):** Pencarian cepat barang, cek ketersediaan stok lintas cabang, dan **mencari lokasi fisik barang di rak cabang masing-masing**.
3. **Owner / Manajemen:** Laporan eksekutif (nilai persediaan, perputaran modal, *dead stock / overstock*, estimasi anggaran belanja, margin/harga jual, performa antar-cabang).

---

## 3. Ide Fitur & Referensi Pola Enterprise Inventory / MDM

### A. Inventory & Purchasing Intelligence *(Fokus Utama Gelombang 1)*
- **Dynamic Min Stock, Safety Stock & ROP:** Dihitung otomatis dari rata-rata penjualan periode fleksibel (30 / 60 / 90 hari atau *weighted moving average*), bukan angka statis Ketoko.
- **Pricing & Margin Analysis:** Analisa harga beli vs HPP AVG vs harga jual (deteksi margin tipis, perubahan harga beli supplier, rekomendasi evaluasi harga jual).
- **Compatibility Group / FFF Class Planning:** Menghitung stok & kebutuhan order secara gabungan untuk SKU lintas merek yang kompatibel (contoh: LCD Vivo Y91 merek `OGS` / `MEETOO` / `SHINESTAR`), dengan fallback aman per SKU bagi yang belum di-grupkan.
- **Budget-Constrained Order Planning:** Prioritas order berdasarkan urgensi (*Out-of-Stock Selling* → *Critical* → *Warning*) saat budget terbatas.
- **Multi-Supplier Split & Fallback Allocation:** Jika saat order supplier utama kosong atau hanya bisa memenuhi sebagian kuantitas (mis. butuh 20 pcs, supplier A hanya punya 8 pcs), sistem memudahkan memindahkan sisa kuantitas (`12 pcs`) ke supplier alternatif secara rapi (*backorder / split PO allocation*).
- **Referensi Analisa Enterprise Tambahan (Untuk Dievaluasi):**
  - *ABC-XYZ Classification* (kombinasi nilai omzet + stabilitas permintaan).
  - *Inventory Aging & Dead Stock Capital Report* (modal tertahan > 30/60/90 hari).
  - *Stockout / Lost Sales Estimation* (estimasi omzet hilang akibat barang *fast-moving* kosong).
  - *Supplier Scorecard* (*fill rate*, ketepatan *lead time*, tren kenaikan harga beli).
  - *Inter-Branch Transfer Rebalancing* (gelombang berikutnya: distribusi dari `TSGD` atau cabang *overstock* ke cabang defisit).

### D. Monitoring Penjualan & Laba Harian + Analisa Transfer Item *(Ide Tambahan — Dicatat 2026-12-04, Ditangguhkan untuk Pembahasan Nanti)*
- **Monitoring Penjualan, HPP & Laba Harian Per Cabang:** Ke depannya aplikasi diharapkan bisa melihat rincian harian: barang apa saja yang terjual setiap hari, berapa jumlah barang (Qty), berapa total HPP, dan berapa nilai labanya — dapat dilihat per cabang maupun gabungan.
- **Monitoring & Analisa Transfer Item Antar-Cabang:** Ke depannya mendukung data *Transfer Item* antar-cabang beserta visibilitas berapa jumlah item yang bergeser dan berapa total nilai HPP yang berpindah antar-cabang. *(Catatan: tetap di luar scope MVP Cart saat ini; akan dibahas setelah fondasi MVP selesai dievaluasi).*

### B. Excel Diff & Safety Validator *(Master Data Hygiene / Staging Guard)*
Karena data master Ketoko saat ini belum rapi dan sering perlu diedit massal lewat Excel:
1. Pengguna mengekspor file master asli dari Ketoko → unggah ke aplikasi kita sebagai **Baseline Snapshot**.
2. Pengguna mengunduh salinan / mengedit manual di Excel (misalnya merapikan nama grup atau kolom `Rak`).
3. Pengguna mengunggah kembali file hasil edit ke aplikasi kita untuk **dibandingkan (*diff*) otomatis** melawan Baseline Snapshot:
   - Menyorot **baris & kolom spesifik** yang berubah (*Added / Modified / Deleted*).
   - **Peringatan Risiko Tinggi (*Hard Guard*):** Tandai merah jika kolom kunci tidak sengaja berubah (mis. `Kode Item`, `SKU`, `Barcode`, `Satuan`, `Harga Pokok`, `Harga Jual`, atau jumlah baris berkurang/duplikat).
   - Pengguna dapat me-review setiap anomali sebelum menyetujui file bersih yang siap diimpor balik ke Ketoko.

### C. Multi-Branch Bin / Rack Locator
- Memisahkan fungsi **`Grup Kompatibilitas`** (global produk) dari **`Lokasi Rak Fisik`** (spesifik per cabang/gudang, karena layout rak `TSGD`, `UTM`, `TSBJ`, `TSBS`, dan `TSSR` berbeda-beda).
- Pegawai tiap cabang dapat mencari produk (berdasarkan nama, tipe HP, SKU, atau grup kompatibel) dan langsung melihat nomor/posisi rak di cabangnya sendiri.

---

## 4. Daftar Asumsi & Status Verifikasi (Diperbarui Setelah Diskusi Batch 1–4)

| No | Asumsi Pengguna | Status Verifikasi | Hasil Verifikasi / Keputusan Eksplisit (2026-12-03) |
|---|---|---|---|
| **A1** | Kolom `Rak` di Ketoko bersifat global (sama untuk semua cabang, tidak bisa per cabang). | **`DEFERRED (MVP 1 Arah)`** | Ditangguhkan sementara karena MVP fokus **1 arah** (*Ketoko → Companion App*) dan fokus inti **Rencana Pembelian → Cart + Master Produk/Group/Compatible**. Akan diverifikasi jika nanti masuk fase *Rack Locator* / impor balik. |
| **A2** | File Excel hasil ekspor dari aplikasi kita dapat diimpor balik ke Ketoko melalui menu `Pengaturan → Import Data`. | **`DEFERRED (MVP 1 Arah)`** | Ditangguhkan sementara sesuai keputusan **Batch 1D** (MVP fokus 1 arah dulu). |
| **A3** | Metode *overwrite* data lewat impor berkala dari Ketoko cukup untuk menjaga kesamaan data dengan Ketoko tanpa mengganggu kolom tambahan lokal. | **`CONFIRMED DESIGN`** | Disepakati (**Batch 2A**): MVP memakai **upload manual CSV/Excel hasil ekspor Ketoko lewat UI web** (plus opsi baca folder lokal nanti), dengan pemisahan skema **Layer Mirror Ketoko** (di-refresh tiap impor) vs **Layer Local Enrichment** (Group, Compatible, Min Stock, Substitusi, Cart — tidak pernah ditimpa saat re-import). |
| **A4** | Arsitektur & fondasi UI/UX proyek HRD (`hrd.tolerant-smartphone`) dapat dijadikan acuan untuk aplikasi Laravel ini. | **`VERIFIED`** | Diverifikasi secara *read-only* (**Batch 4A**): proyek HRD menggunakan **Laravel 13 (`^13.0`), PHP `^8.3`, Blade + Vite 8 / Node 24, `spatie/laravel-permission`, `maatwebsite/excel`, `dompdf`, SweetAlert2, Select2**, dengan sistem desain modern matang (`docs/design/`: shell Topbar/Sidebar, light/dark, palette Tolerant, pola *Workspace* + breadcrumb, `data-ui-confirm`, `data-ui-dirty-guard`, kontrak tabel/filter/badge). Sangat layak dijadikan acuan fondasi UI/UX & stack Laravel (tanpa menyalin modul domain HRD). |
| **A5** | Proses pembenahan data Ketoko secara bertahap (menggunakan `Rak` sementara sebagai grup di Ketoko, lalu dipisah di app kita) tidak bentrok di operasional. | **`DEFERRED (MVP 1 Arah)`** | Tidak lagi relevan untuk MVP 1 arah karena *Source of Truth* untuk **Group Produk** & **Compatible** berada 100% di **Layer Local Enrichment** Companion App. |

---

## 5. Ringkasan Keputusan Scope MVP & Temuan Data Lokal (Batch 1–4 — 2026-12-03)

- **Scope MVP Terkunci (Batch 1A–1B):** Fokus penuh pada **Master Produk/Group/Compatible + Rencana Pembelian sampai Daftar Rencana / Cart**. Fitur di luar Cart (*Multi-Supplier Split PO*, *Transfer Rebalancing*) serta fitur sekunder (*Multi-Branch Rack Locator*, *Excel Diff Validator*, *Dashboard Eksekutif*) diarsipkan/ditangguhkan dari MVP.
- **Temuan Fakta CSV Lokal (`data/raw/2026-12-01/` — Batch 4B):**
  - `mutasi_item.csv` (`11.505` baris data): sudah memuat kolom `Dept.` per gudang + stok akhir + nilai akhir.
  - `penjualan_per_item_30d.csv` (`2.296` baris data): bila ditarik dengan `-- Semua Gudang --`, **tidak memiliki kolom `Dept./Gudang`**. Agar patuh `LC-PUR-PLN-35` (hitung per cabang independen), penarikan laporan penjualan untuk Companion App perlu dilakukan **per Gudang/Cabang** (atau memakai template yang memuat kolom Gudang).
  - `pesanan_pembelian_open.csv` (`37` baris data): membuktikan menu PO di Ketoko terisi data detail per-SKU, **namun** ekspor CSV ini tidak memuat kolom `Gudang`, tidak memuat `Jumlah Terima / Sisa` (`LC-PUR-PLN-38`), dan tidak membedakan status konfirmasi supplier (`LC-PUR-PLN-47:A`). Data `Item Transfer` belum ada di `data/raw/`. Perlu konfirmasi operasional pengguna apakah 37 baris PO tersebut aktif/akurat atau masih ada PO lama yang belum ditutup.
