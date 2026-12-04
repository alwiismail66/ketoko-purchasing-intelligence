# Handoff Rencana Pembelian — Tabel, Filter & Detail SKU

**Versi:** 1.0 · 2026-12-03

**Tujuan:** ekstraksi mandiri aturan bisnis dan UX Rencana Pembelian sampai daftar rencana/Cart. Dokumen ini melengkapi `Handoff_Aturan_Bisnis_Produk_Fisik_Group_Compatible_Rencana_Pembelian_v0.3.md`, bukan menggantikannya. Tidak menetapkan arsitektur, database, proses import, PO, Receiving, Transfer atau proses transaksi lanjutan.

**Status:** C = keputusan lokal sumber yang sudah disepakati; R = rekomendasi adaptasi/presentasi, belum disepakati; O = belum ditemukan keputusan rinci pada sumber yang diperiksa. Keputusan `Q-PDM-GRP-01–12:A` pada handoff utama berlaku sebagai kebutuhan bisnis lokal baru; integrasi perhitungannya dengan baseline Planning masih memerlukan refinement. `Q-PDM-GRP-13–15` tetap Proposed. Tidak ada keputusan baru yang dikonfirmasi oleh ekstraksi ini.

## 1. Tujuan dan alur operasional

1. Buka Rencana Pembelian (bukan transaksi pembelian).
2. Pilih scope satu atau beberapa cabang, periode penjualan, dan filter sesuai kebutuhan.
3. Tinjau daftar Product Group, prioritas, penjualan, stok, target Min Stock, proses aktif yang diketahui, dan jumlah yang masih memerlukan tindakan baru.
4. Buka detail Group → bandingkan SKU/brand anggota, urutkan SKU dengan penjualan lebih tinggi di depan.
5. Tinjau Auto Qty, pilih SKU dan isi Qty manual atau gunakan aksi Auto. SKU substitusi lintas Group dipilih secara eksplisit apabila eligible.
6. Add to Cart per SKU/baris setelah validasi ulang; tangani duplikasi secara eksplisit.
7. Tinjau daftar rencana/Cart. Flow berhenti di sini; rekomendasi atau Cart bukan komitmen pembelian atau stok aktual.

Sumber C: LC-PUR-PLN-01–04, 10–15, 21–22, 29–30, 36–37; Q-PDM-GRP-04–12 pada handoff utama.

## 2. Halaman utama: area kontrol dan tabel Group

### 2.1 Area kontrol (C, isi; bukan posisi piksel)

- Judul/konteks Rencana Pembelian.
- Ringkasan Cart dan akses ke Cart.
- Scope Cabang multi-select chips (mendukung satu atau banyak cabang).
- Quick Filters, filter rinci, pencarian, dan ringkasan filter aktif.
- Informasi kesegaran data atau stale bila material terhadap keputusan.
- Ringkasan estimasi belanja di atas tabel boleh tetap ada sebagai informasi advisory.
- Tabel Product Group dengan drill-down ke SKU, pengurutan penjualan, prioritas/status.

Posisi pasti filter bar, toolbar, tombol, ukuran kolom, bentuk pagination, dan nilai default filter tidak dikunci oleh sumber (O). Layout tidak perlu menjadi card-everywhere.

### 2.2 Susunan kolom default yang telah disepakati (C)

Ini adalah urutan persis kontrak tabel Group pada Active Head §4, `LC-PUR-PLN-50:A`.

| Urutan | Kolom | Isi / perilaku |
|---:|---|---|
| 1 | Prioritas | P1/P2/P3/Monitor sebagai sinyal risiko; bukan jumlah pembelian |
| 2 | Product Group | Identitas Group; akses detail SKU |
| 3 | Penjualan | Qty terjual pada periode/scope terpilih; Movement sebagai metadata pendukung |
| 4 | Stok | Stok fisik saat ini sesuai scope |
| 5 | Min | Min Stock Group, Manual/Automatic sesuai kebijakan |
| 6 | Cart | Kuantitas rencana aktif; tetap kolom terpisah dan ringkas |
| 7 | Proses Supplier | Kuantitas/status proses supplier yang diketahui secara sah; konteks supplier jika berguna |
| 8 | Pemenuhan Internal | Informasi cakupan pemenuhan yang sah; tidak menyamakan tiap tahap dengan stok aktual |
| 9 | Masih Kurang | Kuantitas yang masih membutuhkan tindakan baru, bukan sekadar gap proyeksi |
| 10 | Aksi | Aksi yang relevan, termasuk akses detail/proses sesuai konteks; daftar aksi final belum dikunci |

`Estimasi Stok` dan `Estimasi Belanja` tetap tersedia sebagai kolom opsional/detail/column chooser, tidak default-visible (LC-PUR-PLN-52). `Penjualan` memiliki satu nilai utama + maksimal satu metadata pendukung (LC-PUR-PLN-51); jangan membuat mini-dashboard di setiap cell. Cart tidak digabung ke Proses Supplier.

**Batas scope:** Proses Supplier dan Pemenuhan Internal adalah kolom desain sumber yang sudah disepakati, bukan kewajiban membangun proses tersebut. Bila fakta sah tidak tersedia, jangan tampilkan seolah pasti nol atau terpenuhi. Untuk penggunaan yang hanya mencakup Planning, penyembunyian kedua kolom adalah rekomendasi adaptasi R, bukan perubahan keputusan sumber. Kolom Cakupan Substitusi juga belum menjadi kolom default C; dapat ditampilkan sebagai metadata/detail (R).

### 2.3 Contoh tabel adaptasi ringkas (R, data hipotetis)

Asumsi satu cabang, tidak ada proses aktif lain, seluruh angka stok diketahui dan layak; target Group independen. Relasi substitusi A → B disetujui. Cart belum berisi barang. Group A memiliki target 5 dan stok 7; Group B memiliki target 3 dan stok 0. Surplus A yang eligible 2 pcs dialokasikan untuk kebutuhan B. Contoh ini mengikuti prinsip Q-PDM-GRP-01–12, bukan angka dari mockup lama.

| Prioritas | Product Group | Penjualan | Stok | Min | Cart | Masih Kurang | Aksi |
|---|---|---:|---:|---:|---:|---:|---|
| Risiko perlu evaluasi | LCD Vivo Y21/Y22 | 15 | 7 | 5 | 0 | 0 | Detail |
| Risiko perlu evaluasi | LCD Vivo Y22 | 9 | 0 | 3 | 0 | 1 | Detail |

Keterangan pada Group B: `2 pcs tercakup substitusi dari LCD Vivo Y21/Y22`. Stok B tetap 0, bukan 2. Prioritas akhir setelah substitusi belum dikunci; contoh tidak mengarang P1/P2. Kolom proses eksternal tidak ditampilkan pada adaptasi ini karena di luar scope, bukan karena diasumsikan nol. Penjualan hanya ilustrasi, bukan klasifikasi Movement otomatis.

## 3. Filter dan sorting

### 3.1 Filter yang tercatat

| Filter/kontrol | Aturan efektif |
|---|---|
| Scope Cabang | Satu atau lebih cabang; kebutuhan dihitung masing-masing cabang/SKU sebelum agregasi |
| Periode Penjualan | Menentukan data histori dan memengaruhi analisis otomatis |
| Kondisi Stok | Filter kondisi persediaan; Stok 0 berarti stok fisik 0, terlepas dari Min Stock |
| Movement | Gunakan klasifikasi yang telah ditetapkan, mis. Cepat/Sedang/Lambat; threshold tidak ditentukan di halaman ini |
| Belum Diproses | Kebutuhan relevan belum memiliki proses pengadaan aktif atau firm fulfillment coverage sah; bukan sekadar Pipeline=0 (07R) |
| Masih Kurang | Filter/status distinct untuk kebutuhan baru; primary value mengikuti 48R |
| Pencarian | Tersedia di halaman Group; field pencarian Group dan matching exact/fuzzy belum dikunci |
| Quick Filter | Shortcut yang menerapkan filter normal; seluruh filter hasil preset tetap terlihat dan dapat diedit |

Sumber: LC-PUR-PLN-03/04/07R/09/15/27/28/32/35/37/48R; Annex §6.1 dan §6.3.

Contoh Quick Filter C:

```text
Stok 0 & Belum Diproses
→ Kondisi Stok = Stok 0
→ Belum Diproses = ON
```

Contoh adaptasi R untuk memudahkan pekerjaan: Quick Filter `Masih Kurang`, lalu urutkan prioritas. `Masih Kurang` sudah tercatat sebagai filter C; daftar preset lengkap, urutan preset, default yang aktif saat halaman pertama dibuka, rentang periode (misalnya 30/60/90 hari), opsi lengkap Kondisi Stok, dan filter Kategori/Compatible khusus halaman Planning belum ditemukan sebagai keputusan rinci (O). Filter Kategori + Compatible pada Daftar Item berbeda konteks dan sudah dibahas di handoff utama; jangan otomatis memindahkan seluruh filter tersebut ke Planning.

### 3.2 Sorting

- C: ranking berdasarkan prioritas yang dapat dijelaskan (P1/P2/P3/Monitor); penjualan/Movement dipakai untuk ranking di dalam tier (LC-PUR-PLN-39).
- C: halaman Group mendukung sales sorting (Annex §6.1).
- C: detail Group memprioritaskan SKU yang penjualannya lebih tinggi (LC-PUR-PLN-10).
- C: status sort harus jelas bagi pengguna (Annex §14.6).
- R: default worklist P1 → P2 → P3 → Monitor, lalu penjualan menurun di dalam tier; tie-break stabil. Ini rekomendasi urutan awal, bukan default/sort key/tie-break yang telah dikunci. Urutan baris tampilan tidak boleh menentukan alokasi surplus lintas Group.
- O: urutan lengkap jika kebutuhan sudah tercukupi, tie-break, multi-sort, dan skor/threshold prioritas akhir setelah Group-first/substitusi.

### 3.3 Risiko vs status pekerjaan

Baseline prioritas sumber: P1 stok fisik kosong dan kebutuhan belum tercakup setelah pipeline; P2 stok positif di bawah Min dan masih kurang; P3 kekurangan urgensi lebih rendah; Monitor stok fisik kurang/kosong tetapi pipeline menutup kebutuhan. Stok fisik cukup → tidak ada rekomendasi beli baru pada baseline.

Refinement 55: risiko tidak otomatis turun karena ada permintaan supplier belum dikonfirmasi. `Masih Kurang = 0` dapat tetap berisiko tinggi. Status lama merah/kuning/hijau/netral (26) mengikuti kecukupan terhadap Min dan tahap pipeline, bukan sekadar ada Cart; warna bukan satu-satunya pembawa makna. Jangan memakai mapping proyeksi lama untuk menggantikan primary new-work quantity 48R. Exact priority formula setelah substitusi belum final.

## 4. Detail Group / per SKU

### 4.1 Isi yang sudah diputuskan (C)

- Breadcrumb/konteks halaman dan identitas Group.
- Scope Cabang terpilih diwarisi dari halaman utama.
- SKU/brand sebagai baris pembanding; SKU penjualan lebih tinggi diprioritaskan.
- Penjualan / Movement, stok fisik, Min Stock, pipeline, Estimasi Stok.
- Input Qty manual (+/− atau input angka), Auto Qty per baris.
- Aksi `Isi Semua Qty Otomatis` dan Add to Cart per SKU.
- Kondisi stale/recalculate ketika basis berubah dan dialog rekonsiliasi jika SKU sudah ada di Cart.
- Tidak ada panel distribusi/alokasi cabang pada detail SKU (LC-PUR-PLN-14).

Sumber Annex §6.2, LC-PUR-PLN-10–14/21–22/29–30. Sumber menyebut Group → SKU drill-down, tetapi tidak mengunci apakah bentuk detail berupa halaman terpisah, row expansion atau drawer; breadcrumb mendukung arah halaman detail. Trigger klik seluruh row vs link nama/aksi Detail, posisi tombol dan urutan persis kolom SKU belum dikunci (O).

### 4.2 Urutan kolom yang disarankan (R)

| Urutan usulan | Kolom | Isi |
|---:|---|---|
| 1 | Produk / SKU | Nama produk, SKU, brand jika relevan |
| 2 | Penjualan | Qty terjual + metadata Movement |
| 3 | Stok | Stok fisik |
| 4 | Min | Target SKU / komposisi sesuai mode |
| 5 | Cart | Qty aktif di daftar rencana |
| 6 | Sedang Dipesan | Outstanding confirmed incoming jika data sah tersedia |
| 7 | Estimasi Stok | Stok + Pipeline |
| 8 | Auto Qty | Rekomendasi SKU menurut kebutuhan Group, bukan perintah beli |
| 9 | Qty | Nilai pilihan user, editable |
| 10 | Aksi | Auto per SKU / Add to Cart sesuai desain |

Pemisahan Cart dan Sedang Dipesan di detail ini serta letak setiap kolom adalah rekomendasi visual, bukan urutan C. Pipeline dapat ditampilkan langsung atau melalui komponennya. Keterangan substitusi, harga estimasi, status proses dan alasan rekomendasi dapat tersedia di detail bila relevan. Tidak menetapkan Qty awal, panjang input, tombol global tambahan atau format dialog final.

### 4.3 Simulasi tampilan detail (R, angka ilustratif)

Group LCD Vivo Y21/Y22 · Cabang Kopo · periode 30 hari · Auto · Lead Time 7 hari + Safety Days 3 hari. Asumsi tidak ada pipeline/cakupan lain dan keduanya eligible dibeli. Target OGS 3, LF 2, target Group 5.

| Produk / SKU | Penjualan | Stok | Min | Cart | Sedang Dipesan | Estimasi Stok | Auto Qty | Qty contoh | Aksi |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| LCD OGS / LCD-001 | 9 | 0 | 3 | 0 | 0 | 0 | 1 | 1 | Add to Cart |
| LCD LF / LCD-002 | 6 | 4 | 2 | 0 | 0 | 4 | 0 | 0 | Add to Cart |

Hasil Group-first: Min 5, stok 4, kebutuhan normal 1. Kekurangan komposisi OGS 3, tetapi rekomendasi beli OGS hanya 1. Qty contoh menggambarkan hasil setelah user menggunakan Auto Qty, bukan nilai default yang dikunci. Jika ada kandidat lintas Group, tampilkan melalui pemilihan eksplisit dan pertahankan asal kebutuhan; UI pemilih final belum ditetapkan.

## 5. Interaksi Qty, Cart dan validasi

| Aksi | Perilaku C | ID |
|---|---|---|
| Auto Qty per SKU | User memanggil rekomendasi; Qty tetap editable | 11 |
| Isi Semua Qty Otomatis | Mengisi input kosong/0 saja, tidak menimpa pilihan manual, tidak memasukkan barang otomatis ke Cart | 13/22 |
| Add to Cart | Per SKU/baris, bukan bulk Save/Add sebagai flow utama | 12 |
| Ubah cabang/periode | Qty yang sudah disiapkan ditandai perlu review/recalculate, tidak di-reset diam-diam | 21 |
| SKU sudah di Cart | Tampilkan Qty existing, tambahan yang diusulkan, hasil akhir; minta tindakan eksplisit | 29 |
| Sebelum Add to Cart | Validasi ulang fakta material; jika rekomendasi berubah, tampilkan perubahan tanpa menimpa Qty user | 30 |
| Supplier | Tidak wajib dipilih sebelum Add to Cart | 33 |
| Provenance | Simpan cabang/kontribusi, periode, Auto Qty saat Add to Cart, Qty final dan waktu/basis analisis | 17/25/36 |

ID pada tabel menggunakan prefix LC-PUR-PLN-. Tambahan handoff utama (Q-PDM-GRP-11/12): jika membeli SKU lintas Group, catat Group kebutuhan, SKU pemenuh, Qty dan dasar kelayakan. Jangan menggunakan kuantitas Cart yang sama untuk memenuhi dua kebutuhan. Flow berhenti pada daftar rencana/Cart; aturan transaksi berikutnya tidak termasuk scope.

Contoh stale C (BR-PUR-PLN-09): Min 10, stok awal 2, Auto Qty 8, user Qty 8. Setelah stok berubah menjadi 7 (tanpa pipeline), Auto Qty baru 3. User Qty 8 tetap terlihat sampai keputusan eksplisit. UI harus menandai perubahan dan meminta review yang relevan, bukan mengganti otomatis menjadi 3.

Contoh duplikasi Cart R: existing 2 + usulan tambahan 3 = 5; tampilkan ketiga nilai dan minta keputusan. Jenis tombol tepat (mis. Tambah/Ganti/Batal) belum dikunci oleh sumber. Satu Qty yang sama tidak boleh aktif di beberapa tahap atau memenuhi beberapa kebutuhan sekaligus.

## 6. Definisi angka dan ringkasan belanja

Baseline Planning C:

```text
Rata-rata penjualan harian SKU = penjualan periode / jumlah hari kalender
Automatic Min Stock SKU = CEIL(rata-rata harian × (Lead Time + Safety Days))
Min Stock Auto Group = agregasi target SKU setelah pembulatan per SKU per cabang
Pipeline = Cart + OutstandingConfirmedIncoming
Estimasi Stok = Stok Saat Ini + Pipeline
Auto Qty baseline = MAX(0, Min Stock − Estimasi Stok)
```

Manual Min Stock diatur di Master Group per cabang, target SKU berdasarkan proporsi penjualan. SKU tanpa histori mendapat rekomendasi Auto 0 + keterangan. Fallback Manual dan metode rounding tambahan masih Proposed (Q-PDM-GRP-13–15).

`Masih Kurang` (48R) adalah kebutuhan yang masih memerlukan tindakan baru, dengan proses aktif yang sah tidak dihitung dua kali. Proses supplier menunggu konfirmasi atau cakupan internal tidak dimasukkan diam-diam ke Pipeline; stok aktual berbeda dari proyeksi. Risiko dapat tetap tinggi meski tidak perlu membuat pekerjaan baru. Tidak ada formula universal 48R final.

Refinement kebutuhan lokal (Q-PDM-GRP-04–12): Group-first membatasi rekomendasi normal berdasarkan gap Group, histori penjualan membantu komposisi, substitusi terarah menggunakan surplus stok aktual eligible dalam cabang sama, alokasi eksklusif dan provenance kebutuhan. Rumus integrasi final dengan pipeline/aktif lintas Group belum disepakati. Jangan memakai baseline per-SKU secara membabi buta setelah aturan Group-first, dan jangan menggantinya dengan rumus baru tanpa review.

Estimasi belanja: Qty rencana × referensi harga yang sah (konseptual), dengan basis harga terlihat. Prioritas referensi: harga supplier berlaku → pembelian terakhir/direct-cost relevan → UNKNOWN. Unknown bukan nol; nilai fallback bukan harga terjamin. Ringkasan estimasi belanja dan anggaran advisory, tidak memotong Qty secara diam-diam. Sumber LC-PUR-PLN-42, BR-PUR-PLN-07. MOQ/kemasan tidak mengubah kebutuhan dasar (34).

## 7. Aturan UX yang dipertahankan dan larangan

- Applied filter terlihat/editable, termasuk yang berasal dari Quick Filter.
- Tabel dapat diurutkan dengan status sort jelas. Horizontal overflow dimiliki area data; vertical flow normal halaman. Tidak otomatis mengubah seluruh tabel mobile menjadi card; tidak spreadsheet-everywhere editing (Annex §14.6).
- Status bermakna tidak mengandalkan warna saja; sertakan teks atau indikator yang dapat dipahami.
- Tidak ada kolom `Harus Dibeli` sebagai mekanik utama pengganti Auto Qty + prioritas/status.
- Tidak ada panel distribusi cabang dalam detail SKU, bulk Add-to-Cart sebagai flow utama, auto-fill tanpa tindakan user, atau filter tersembunyi.
- Tidak menampilkan Estimasi Stok sebagai stok fisik/available, tidak memaksa Supplier sebelum Cart, tidak mengubah kebutuhan dengan MOQ, tidak menampilkan harga fallback sebagai harga terjamin, tidak menggunakan skor prioritas AI opaque.

## 8. Batas bukti dan hal yang masih terbuka

- Urutan 10 kolom Group C; visual QA mockup belum final. Sumber menyebut mockup hasil regenerasi dengan angka contoh yang ambigu; gambar asli tidak tersedia di file sumber ini. Dokumen ini tidak merekonstruksi gambar tersebut sebagai bukti final.
- Detail SKU C pada isi dan interaksi, bukan urutan kolom/jenis container final. Contoh tabel §4.2–4.3 adalah R.
- Default filter/sort, daftar preset lengkap, field search, ukuran kolom, breakpoint, posisi tombol, dan rancangan Cart detail belum dikunci.
- Adaptasi kolom proses eksternal dan penempatan Cakupan Substitusi adalah R; tidak menghapus keputusan desain sumber. Ketersediaan data harus diperiksa dalam implementasi, tanpa membuat proses baru.
- Produk tanpa Group memang diperbolehkan, tetapi penampilannya dalam worklist Rencana Pembelian belum diputuskan. Jangan mengarang Group otomatis.
- Tidak ada keputusan tambahan tentang lifecycle, kewenangan, arsitektur, atau formula baru.

## 9. Referensi dan keterlacakan

Sumber utama: `Coreneus_Purchasing_Planning_Living_Reconciliation_Rencana_Pembelian_Produk_v0.3_2026-11-05.md`. Active Head §2–4 (baris 46–343), §6–8 (454–520), Annex A historis v0.1.1 §4.1–4.8 (1157–1364), §5 (1365–1469), §6–7 (1470–1549), §14.6 (1789–1803). Active Head mengungguli aturan historis yang bertentangan, terutama 07R, 48R, 53–55 dan komposisi kolom 50–52. Handoff utama v0.3 §2/7/8/9 menjadi referensi refinement Group & Compatibility yang dibahas sesudah sumber tersebut. ID hanya jejak keputusan, bukan dependensi aplikasi.

Pemeriksaan silang: `Coreneus_Purchasing_Receiving_Living_Master_And_Consumer_Contract_v0.12_2026-11-06.md` mempertahankan kolom/density Planning sebagai keputusan Planning dan tidak mewajibkan panel alokasi cabang pada detail SKU (baris 97 dan 198). Tidak ada perubahan keputusan UI tambahan yang diambil dari dokumen tersebut.

**Status handoff:** cukup untuk membawa flow bisnis dan UX yang terdokumentasi ke pembahasan lain; bukan UI final pixel-perfect atau spesifikasi implementasi. Tidak perlu membawa dokumen sumber lain untuk memahami ekstraksi ini. Keputusan asli tidak diubah.
