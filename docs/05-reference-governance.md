# Tata Kelola & Aturan Penggunaan Dokumen Referensi Bisnis / UX

- **Tanggal Dicatat:** 3 Desember 2026 *(Diperbarui: 5 Desember 2026 — Penyelarasan ke Handoff Bisnis v0.8 & UX v1.4, 54 Local Confirmed)*
- **Status:** **ATURAN AKTIF & MENGIKAT** untuk seluruh pembahasan spesifikasi, desain, dan implementasi masa depan di proyek ini.

---

## 1. Hierarki Sumber Referensi

Ketiga dokumen di `docs/references/` merupakan referensi aturan bisnis dan rancangan UI/UX dari perencanaan sebelumnya. Gunakan **hierarki urutan prioritas** berikut:

1. **[`docs/references/01-handoff-aturan-bisnis-produk-group-compatible-v0.8.md`](./references/01-handoff-aturan-bisnis-produk-group-compatible-v0.8.md)**  
   *(Handoff Aturan Bisnis Produk Fisik, Group, Compatible & Rencana Pembelian **v0.8 — 2026-12-05**, menggantikan v0.4)*  
   → **Acuan utama aturan bisnis dan keputusan terbaru (54 `C-L`):** `Q-PDM-GRP-01..15`, Master Brand `BRD-01..10`, Movement/Lead Time/Category `MOV-01..07R`, `LT-01..03`, `CAT-01`, Grade/Variant/Penamaan/SKU `GRD-01`, `VAR-01..03`, `ATR-01R`, `ATR-02`, `NAM-01R/02R/03`, `SKU-01`, `SRC-01`, Non-Group `NGR-01..04`, serta `PLN-01`, `PRI-01`, `UX-01`. **Safety Days (`SFT-01..03`) ditunda** (efektif `0` di baseline awal; Auto Min memakai Lead Time saja).
2. **[`docs/references/02-handoff-rencana-pembelian-tabel-filter-detail-sku-v1.4.md`](./references/02-handoff-rencana-pembelian-tabel-filter-detail-sku-v1.4.md)**  
   *(Handoff Rencana Pembelian — Tabel, Filter & Detail SKU **v1.4 — 2026-12-05**, menggantikan v1.0)*  
   → **Acuan utama workflow dan UI/UX Rencana Pembelian** sampai daftar rencana / Cart (8 kolom default lokal `UX-01`, worklist gabungan Group + Non-Group, 9 kolom detail SKU & halaman detail Non-Group mandiri, sorting & prioritas `PRI-01`, Movement multi-cabang `MOV-07R`).
3. **[`docs/references/03-coreneus-purchasing-planning-living-reconciliation-v0.3.md`](./references/03-coreneus-purchasing-planning-living-reconciliation-v0.3.md)**  
   *(Coreneus Purchasing Planning Living Reconciliation v0.3 — 2026-11-05)*  
   → **Hanya sebagai referensi pendukung** untuk mencari detail, konteks, alasan keputusan, dan skenario (`LC-PUR-PLN-01..55`, *Active Head* mengungguli *Annex A*) yang belum tercakup dalam kedua dokumen handoff di atas.

---

## 2. Ketentuan Wajib Penggunaan Referensi

1. **Pertahankan keputusan `Confirmed`** (`C`, `C-L`, `C-S`, `LOCAL CONFIRMED`) yang masih relevan.
2. **Jangan menganggap usulan (`P` / `R`) atau *Open Question* (`O` / `U`) sebagai keputusan final.**
3. **Prioritas Keputusan Terbaru:** Jika terdapat perbedaan antar-dokumen, prioritaskan keputusan terbaru yang telah disetujui secara eksplisit sesuai hierarki sumber di atas (dan di dalam dokumen #3, *Active Head v0.3* mengungguli *Annex A v0.2 / v0.1.1*, mis. `07R` menggantikan `07` lama, `48R` menggantikan `48` lama).
4. **Dilarang Memutuskan Sepihak:** Jangan menyelesaikan konflik aturan atau kekurangan spesifikasi secara sepihak — angkat ke diskusi bersama pengguna.
5. **Selektif Sesuai Kebutuhan Aplikasi Ini:** Ambil **hanya** aturan bisnis dan rancangan yang relevan dengan kebutuhan aplikasi pendamping Ketoko yang sedang dibahas.
6. **Jangan Membawa Arsitektur Proyek Asal:** Jangan membawa keseluruhan arsitektur, fondasi teknis, teknologi, atau modul lain dari proyek asal (*Coreneus / TSM ERP*). Untuk fondasi UI/UX aplikasi web internal nanti, referensi teknis yang akan ditinjau adalah proyek internal `/home/alwi/alwi/Work/hrd.tolerant-smartphone` (saat waktunya tiba).
7. **Batas Keras Scope Rencana Pembelian:** Scope Rencana Pembelian **berhenti pada**:
   - Analisis kebutuhan,
   - Pemilihan SKU,
   - Penentuan Qty, dan
   - Daftar rencana pembelian / **Cart**.
8. **Larangan Ekspansi Transaksi Lanjutan:** **JANGAN** mengembangkan PO (*Purchase Order*), *Receiving* (Penerimaan), *Transfer* mutasi barang, *Accounting* / Keuangan, atau proses transaksi lanjutan lainnya tanpa permintaan eksplisit pengguna.

---

## 3. Ringkasan Pemisahan Status: `Confirmed` vs `Proposed/Rekomendasi` vs `Open`

Tabel ini menjaga agar diskusi berikutnya tidak mencampuradukkan fakta yang sudah dikunci dengan hal yang masih usulan/terbuka:

### A. Keputusan `Confirmed` yang Dipertahankan (`C` / `C-L` / `C-S`)
- **Batas Workflow (`LC-PUR-PLN-01`, `33`, `34`, `42`):** Berakhir di Cart; Cart bukan PO dan bukan reservasi stok; Supplier tidak wajib sebelum Add to Cart; MOQ/kemasan supplier tidak mengubah angka kebutuhan dasar stok; estimasi belanja & anggaran bersifat *advisory* (dilarang memotong Qty diam-diam); harga referensi yang tidak diketahui berstatus `UNKNOWN` (bukan `0`).
- **Master Brand Bersama (`BRD-01` s/d `10` — Baru di v0.4, 2026-12-04):**
  - Satu **Master Brand bersama** bagi `Device Brand` dan `Product Brand` dengan konteks independen (boleh salah satu atau keduanya; boleh dibuat sebelum ada model/SKU) (`BRD-01`, `02`).
  - Relasi **`Brand ↔ Category` many-to-many Hybrid** (konfigurasi eksplisit + penggunaan aktual dari produk valid, dibedakan asalnya); menjadi **soft filter** pada form input, sementara filter Daftar Item memakai **data aktual** agar tidak menyembunyikan produk (`BRD-03`–`05`).
  - Produk memiliki `0..1` Brand Produk utama; bedakan **`tanpa merek` (unbranded)** dari **`merek belum diketahui` (unknown)** (`BRD-06`).
  - Compatible dapat mencakup Device Model lintas Device Brand; mengganti filter Device Brand tidak menghapus model yang sudah dipilih (`BRD-07`).
  - Peran `Product Brand`, `Device Brand`, `Manufacturer`, dan `Supplier` terpisah; jangan otomatis mengisi Brand Produk dari Compatible (`BRD-08`).
  - Perubahan kategori/relasi/status Brand tidak boleh diam-diam memutus relasi lama (review dampak); identitas Brand stabil dengan alias pencarian, deteksi kandidat duplikat, dan **dilarang auto-merge** (`BRD-09`, `10`).
- **Struktur Group, Compatible & Substitusi (`Q-PDM-GRP-01` s/d `12`):**
  - 1 SKU maksimal **1 Group operasional aktif** (`0..1`), boleh tanpa Group (`01`).
  - Anggota wajib memenuhi seluruh *Required Compatible* milik Group; *Device Brand/Model* berbeda dari *Merek Sparepart* (`02`, `C-S`).
  - Sistem hanya menyarankan kandidat Group; penempatan harus dikonfirmasi user, bukan *auto-assign* (`03`).
  - **Group-first** pada mode Manual maupun Automatic: komposisi target SKU dihitung dari histori penjualan, namun rekomendasi beli normal dibatasi oleh **gap total Group**; bila Group cukup tetapi komposisi timpang, Auto Qty Group = `0` dengan indikator ketimpangan dan user tetap diizinkan mengisi Qty manual (`04`–`06`).
  - Target Min Stock antar-Group bersifat independen (`07`).
  - **Substitusi terarah antar-Group** (`Group sumber → Group tujuan`) wajib disetujui user & tervalidasi kelayakan bisnis/SKU (tidak otomatis transitif); substitusi otomatis hanya memakai **surplus stok fisik aktual layak di cabang yang sama** setelah kebutuhan sendiri & komitmen lain terpenuhi, alokasi 1x pakai, mempertimbangkan jaringan kebutuhan & risiko (bukan urutan baris tampilan) (`08`–`10`).
  - Rekomendasi awal berasal dari anggota Group sendiri; user dapat memilih **SKU lintas Group yang eligible secara eksplisit**, dengan pencatatan *provenance* eksklusif (`Group asal kebutuhan`, cabang, SKU pemenuh, Qty) (`11`–`12`).
- **Perhitungan Dasar Multi-Cabang (`LC-PUR-PLN-18`, `19`, `23`, `24`, `35`, `05`, `06`, `38`):**
  - Perhitungan kebutuhan dilakukan **per cabang per SKU secara independen** (pembulatan `CEIL` per SKU per cabang pada mode Auto: `CEIL((Sales / CalendarDays) * (LeadTime + SafetyDays))`), baru diagregasikan sesuai *Scope Cabang* terpilih (surplus cabang A tidak otomatis menutupi cabang B).
  - SKU tanpa histori penjualan pada periode terpilih mendapat Auto rekomendasi `0` + keterangan eksplisit.
  - `Pipeline = Cart + OutstandingConfirmedIncoming`; `Estimasi Stok = Stok Saat Ini + Pipeline`. Proses belum dikonfirmasi / cakupan internal tidak dimasukkan diam-diam ke `Pipeline`.
- **Kontrak UI & Interaksi Rencana Pembelian (Handoff v1.0 & `LC-PUR-PLN-10..15`, `21..22`, `29..30`, `36..37`, `48R`, `50..55`):**
  - 10 kolom default tabel Group (`LC-PUR-PLN-50:A`): `Prioritas`, `Product Group`, `Penjualan` (Qty + maks 1 metadata Movement `51:A`), `Stok`, `Min`, `Cart`, `Proses Supplier`, `Pemenuhan Internal`, `Masih Kurang` (`48R:A` — kebutuhan yang masih memerlukan tindakan baru), `Aksi`. Kolom `Estimasi Stok` & `Estimasi Belanja` opsional (`52:A`).
  - Drill-down Group → SKU mengurutkan penjualan tertinggi di depan (`10`), **tanpa** panel distribusi cabang (`14`), tidak memakai kolom `Harus Dibeli`, tidak spreadsheet-everywhere, tidak mengandalkan warna saja untuk status.
  - `Isi Semua Qty Otomatis` hanya mengisi input kosong/`0`, tidak menimpa editan manual, dan tidak otomatis Add to Cart (`13`, `22`).
  - Add to Cart dilakukan per SKU/baris (`12`) dengan revalidasi perubahan fakta/*stale* tanpa menimpa Qty user diam-diam (`21`, `30`) dan dialog rekonsiliasi eksplisit jika SKU sudah ada di Cart (`29`), serta menyimpan *provenance* lengkap (`17`, `25`, `36`).
  - `Prioritas` (`P1`/`P2`/`P3`/`Monitor`) terpisah maknanya dari `Masih Kurang` (`55:A`).

### B. Keputusan Tambahan yang Baru Disahkan Pengguna untuk Proyek Ini (Batch 1–4 — 2026-12-03)
- **`Q-PDM-GRP-13` (`CONFIRMED`):** Mode Auto memberi `0` + keterangan tanpa histori; mode Manual tetap menampilkan gap Group dan alokasi SKU dilakukan manual oleh user bila tidak ada histori penjualan.
- **`Q-PDM-GRP-14` (`CONFIRMED`):** Mode Auto tetap `CEIL` per SKU per cabang; mode Manual menjaga total target (*largest remainder*, tie-break penjualan terbesar lalu key SKU stabil); pembagian gap *Group-first* dibatasi kebutuhan normal Group.
- **`Q-PDM-GRP-15` (`CONFIRMED`):** Pembagi rata-rata harian tetap hari kalender; informasi *stockout* hanya ditampilkan sebagai indikator bila data valid tersedia, tanpa koreksi forecast otomatis.
- **Scope MVP & Arah Integrasi (`CONFIRMED`):** Fokus pada **Master Produk/Group/Compatible + Rencana Pembelian → Cart** dengan sinkronisasi **1 arah** (*Ketoko → Companion App*, upload manual CSV/Excel via UI web + opsi baca folder lokal nanti). Fitur pasca-Cart (*Multi-Supplier Split PO*, *Transfer Rebalancing*) diarsipkan di luar scope MVP.
- **Scope Cabang / Gudang (`CONFIRMED`):** Seluruh 6 Dept./Gudang Ketoko (`BO`, `UTM`, `TSBJ`, `TSBS`, `TSSR`, `TSGD`) dapat dipilih secara fleksibel sebagai *Scope Cabang* (tidak hard-code).
- **Lifecycle Cart (`CONFIRMED`):** User menandai manual per sesi/baris Cart: `Aktif` → `Selesai Dieksekusi` / `Dibatalkan`; hanya status `Aktif` yang masuk `Pipeline`, riwayat provenance tetap tersimpan.
- **Produk Tanpa Group (`CONFIRMED`):** Tampil di tab/filter terpisah `"Tanpa Group (Perlu Review)"` agar worklist utama tetap rapi *Group-first*, namun SKU tanpa Group tetap dapat direncanakan per SKU tanpa mengarang Group otomatis.
- **Parameter Auto, Periode, Movement & Detail SKU (`CONFIRMED`):**
  - `Lead Time` & `Safety Days` memakai **default global aplikasi** dengan opsi *override* per Group (dan opsional per cabang).
  - Opsi **Periode Penjualan** (`7`/`14`/`30`/`60`/`90` hari + *custom*) dan threshold **Movement** (`Cepat`/`Sedang`/`Lambat`) dibuat *configurable* di pengaturan lokal app (patuh `LC-PUR-PLN-27`).
  - **Detail Group → SKU** menggunakan **halaman detail terpisah dengan breadcrumb**.

### C. Status `Proposed` / `Rekomendasi` (`P` / `R` — Masih Belum Disahkan)
- **Adaptasi Kolom Proses Eksternal (`R` di Handoff v1.0 §2.2–2.3):** Penyembunyian/adaptasi kolom `Proses Supplier` dan `Pemenuhan Internal` — menunggu kepastian operasional apakah 37 baris PO terbuka di `pesanan_pembelian_open.csv` Ketoko valid/aktif dipakai harian (dan ada/tidaknya data `Item Transfer`).
- **Urutan Kolom Detail SKU & Tombol Rekonsiliasi Duplikat Cart (`R` di Handoff v1.0 §4–5):** Urutan 10 kolom tabel detail SKU, tombol exact (`Tambah`/`Ganti`/`Batal`), dan default urutan sort awal.
- **Struktur Form Master Produk & Pola Penamaan (`P` di Handoff v0.3 §3 & §5):** Daftar field rinci, kamus *Grade/Variant*, dan pola penamaan per tipe barang.

### D. Status `Open` / Belum Diputuskan (`O` / `U` — Dilarang Diisi Sepihak)
- Rumus teknis terpadu yang menyatukan perhitungan *Group-first + substitusi lintas Group* dengan `Pipeline`, `Masih Kurang (48R)`, dan formula `Prioritas` akhir pasca-substitusi.
- Algoritma pasti alokasi surplus multi-Group jika terjadi percabangan kompleks.
- Preset lengkap *Quick Filter*, nilai default filter saat halaman dibuka, dan desain rinci halaman Daftar Rencana / Cart.

---

## 4. Titik Rekonsiliasi Tersisa dengan Konteks Ketoko (Untuk Dibahas Sebelum Desain Teknis)

1. **Validitas Operasional `Pesanan Pembelian` (`37` baris di `pesanan_pembelian_open.csv`) & `Item Transfer`:**  
   File lokal `data/raw/2026-12-01/pesanan_pembelian_open.csv` memang berisi 37 baris detail per-SKU, tetapi **tidak memuat kolom Gudang, Jumlah Terima/Sisa, maupun status konfirmasi supplier**. Perlu keputusan pengguna apakah di MVP kita **tidak memakai** data PO/Transfer Ketoko dulu (menerapkan adaptasi `R` pada tabel Group agar tidak menampilkan angka `0` palsu) atau perlu verifikasi laporan lain di Ketoko.
2. **Penarikan Data Penjualan Per Cabang:**  
   Karena `penjualan_per_item_30d.csv` dengan filter `-- Semua Gudang --` tidak memuat kolom `Dept./Gudang`, untuk patuh `LC-PUR-PLN-35` (perhitungan independen per cabang), impor penjualan ke Companion App perlu dilakukan **per Gudang/Cabang** (mis. 1 file per cabang atau template Ketoko yang menyertakan kolom Gudang).
3. **Perbedaan Prototipe CLI Lama (`src/analyze-purchasing.mjs`) vs Aturan Referensi:**  
   Script CLI eksisting Fase 1–2 tetap dipertahankan sebagai utilitas lama; pengembangan Laravel Companion App ke depan wajib mengikuti aturan referensi yang telah disahkan di atas.
