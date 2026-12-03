# Ide, Visi Produk & Daftar Asumsi (Living Document)

- **Tanggal Dicatat:** 3 Desember 2026
- **Status Dokumen:** **DRAFT — LIVING DOCUMENT** *(Seluruh isi di sini merupakan kumpulan ide awal dan asumsi pengguna yang akan terus diuji, diverifikasi, dan diperbarui seiring waktu sebelum masuk ke desain final / implementasi).*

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

## 4. Daftar Asumsi yang HARUS Diverifikasi (Belum Dianggap Fakta)

| No | Asumsi Pengguna | Status Verifikasi | Apa yang Harus Dicek / Dibuktikan |
|---|---|---|---|
| **A1** | Kolom `Rak` di Ketoko bersifat global (sama untuk semua cabang, tidak bisa per cabang) sehingga tidak relevan untuk lokasi rak fisik multi-cabang. | **`UNVERIFIED`** | Cek secara read-only pada 1 item yang ada di 2 gudang berbeda di Ketoko (`/listitem` filter `TSGD` vs `UTM`): apakah kolom `Rak` menampilkan nilai yang selalu identik atau bisa berbeda per gudang. |
| **A2** | File Excel hasil ekspor dari aplikasi kita dapat diimpor balik ke Ketoko melalui menu `Pengaturan → Import Data` untuk memperbarui master item secara aman. | **`UNVERIFIED`** | Periksa struktur resmi template `Import Data Item` di Ketoko (kolom wajib, perilaku *update vs overwrite* — apakah kolom kosong akan menimpa data lama, apakah stok/harga terpengaruh). **Jangan diuji di produksi tanpa verifikasi ketat.** |
| **A3** | Metode *overwrite* data lewat impor berkala dari Ketoko cukup untuk menjaga kesamaan data dengan Ketoko tanpa mengganggu kolom tambahan lokal. | **`NEEDS DESIGN`** | Benar **hanya jika** skema database memisahkan tabel `ketoko_mirror` (ditimpa tiap impor) dengan tabel `local_enrichment` (terikat ke `kode_item` permanen, tidak pernah ditimpa saat re-import) + ada mekanisme deteksi jika `kode_item` berubah/dihapus di Ketoko. |
| **A4** | Arsitektur & fondasi UI/UX proyek HRD (`hrd.tolerant-smartphone`) dapat dijadikan acuan untuk aplikasi Laravel ini. | **`PENDING REVIEW`** | Perlu inspeksi read-only `hrd.tolerant-smartphone/docs/project-context.md` dan struktur UI-nya saat mulai masuk tahap desain arsitektur Laravel. |
| **A5** | Proses pembenahan data Ketoko secara bertahap (menggunakan `Rak` sementara sebagai grup di Ketoko, lalu dipisah menjadi `Grup` + `Rak Per Cabang` di app kita) tidak bentrok di operasional. | **`NEEDS WORKFLOW`** | Perlu aturan transisi yang jelas mana *Source of Truth* untuk `Grup Kompatibilitas` (Ketoko `Rak` vs tabel lokal app) agar tidak terjadi konflik edit dua arah. |

---

## 5. Catatan & Diskusi Lanjutan

- *(Ruang ini disiapkan untuk menambahkan catatan lanjutan dari pengguna pada sesi diskusi berikutnya di workspace `/home/alwi/alwi/Work/ketoko-purchasing-intelligence`.)*
