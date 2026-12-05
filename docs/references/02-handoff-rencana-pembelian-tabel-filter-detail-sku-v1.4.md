# Handoff Rencana Pembelian — Tabel, Filter & Detail SKU

**Versi:** 1.4 · 2026-12-05

**Tujuan:** ekstraksi mandiri aturan bisnis dan UX Rencana Pembelian sampai daftar rencana/Cart. Dokumen ini melengkapi `Handoff_Aturan_Bisnis_Produk_Fisik_Group_Compatible_Rencana_Pembelian_v0.8.md`, bukan menggantikannya. Tidak menetapkan arsitektur, database, proses import, PO, Receiving, Transfer atau proses transaksi lanjutan.

**Status:** C = keputusan sumber yang disepakati; C-L = keputusan lokal handoff; R = rekomendasi; O = detail terbuka. Handoff bisnis v0.8 memuat 54 C-L, termasuk Q-PDM-GRP-13–15:A, LT-03:A, PLN-01:A, MOV-07R:A, PRI-01:A, UX-01:A. v1.4 menyelaraskan perhitungan, filter, detail dan default kolom dengan keputusan tersebut. SFT-01–03 ditunda; Lead Time saja efektif awal. Kontrak sumber historis tetap tersedia, tetapi aturan lokal v1.4 efektif untuk scope mandiri. Tidak mengubah keputusan asli.

## 1. Tujuan dan alur operasional

1. Buka Rencana Pembelian (bukan transaksi pembelian).
2. Pilih scope satu atau beberapa cabang, periode penjualan, dan filter sesuai kebutuhan.
3. Tinjau daftar Product Group dan SKU Non-Group dalam satu worklist, prioritas, penjualan, stok, target Min Stock, proses aktif yang diketahui, dan jumlah yang masih memerlukan tindakan baru.
4. Buka detail Group → bandingkan SKU/brand anggota, urutkan SKU dengan penjualan lebih tinggi di depan; untuk Non-Group buka detail kebutuhan SKU mandiri.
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
- Tabel Group dan SKU Non-Group dengan akses detail sesuai tipe baris, filter jenis kebutuhan Semua/Group/Non-Group, pengurutan penjualan, prioritas/status.

Posisi pasti filter bar, toolbar, tombol, ukuran kolom dan pagination masih O. Default Semua dan sorting prioritas efektif lokal (PRI-01/UX-01). Layout tidak perlu menjadi card-everywhere.

### 2.2 Kontrak 10 kolom sumber (C; referensi, bukan default lokal v1.4)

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

**Batas scope:** Proses Supplier dan Pemenuhan Internal adalah kolom desain sumber yang sudah disepakati, bukan kewajiban membangun proses tersebut. Bila fakta sah tidak tersedia, jangan tampilkan seolah pasti nol atau terpenuhi. Untuk scope Planning mandiri, UX-01 mengesahkan 8 kolom default (lihat §2.5). Kedua kolom proses eksternal tetap referensi sumber dan hanya relevan jika fakta sah tersedia. Cakupan Substitusi opsional, bukan stok.

### 2.3 Contoh tabel adaptasi ringkas (R, data hipotetis)

Asumsi satu cabang, tidak ada proses aktif lain, seluruh angka stok diketahui dan layak; target Group independen. Relasi substitusi A → B disetujui. Cart belum berisi barang. Group A memiliki target 5 dan stok 7; Group B memiliki target 3 dan stok 0. Surplus A yang eligible 2 pcs dialokasikan untuk kebutuhan B. Contoh ini mengikuti prinsip Q-PDM-GRP-01–12, bukan angka dari mockup lama.

| Prioritas | Product Group | Penjualan | Stok | Min | Cart | Masih Kurang | Aksi |
|---|---|---:|---:|---:|---:|---:|---|
| Risiko perlu evaluasi | LCD Vivo Y21/Y22 | 15 | 7 | 5 | 0 | 0 | Detail |
| Risiko perlu evaluasi | LCD Vivo Y22 | 9 | 0 | 3 | 0 | 1 | Detail |

Keterangan pada Group B: `2 pcs tercakup substitusi dari LCD Vivo Y21/Y22`. Stok B tetap 0, bukan 2. Contoh historis tidak menetapkan tier; gunakan aturan efektif §3.3 sesuai fakta risiko yang valid. Kolom proses eksternal tidak ditampilkan pada adaptasi ini karena di luar scope, bukan karena diasumsikan nol. Penjualan hanya ilustrasi, bukan klasifikasi Movement otomatis.

### 2.4 Worklist Group dan Non-Group (v1.3)

NGR-01/02 C-L: satu halaman untuk Group dan SKU mandiri; jangan membuat Group fiktif. Kontrak 10 kolom sumber §2.2 tidak berubah urutannya. Adaptasi label kolom kedua `Group / Produk` adalah C-L (UX-01), dengan nama Group atau Display Name SKU (Full Name dan SKU tersedia), penanda tipe Group/Non-Group, akses detail sesuai tipe. Kolom Min menunjukkan target Group atau SKU individual; Penjualan + Movement mengikuti jenis baris. Tidak menambah kolom permanen wajib. Filter jenis kebutuhan Semua/Group/Non-Group C-L; posisi dan bentuk kontrol R.

Contoh tabel adaptasi ringkas (R; satu cabang, data hipotetis, tanpa proses/cakupan lain, stok diketahui):

| Group / Produk | Tipe (metadata) | Penjualan | Stok | Min | Cart | Masih Kurang | Aksi |
|---|---|---:|---:|---:|---:|---:|---|
| LCD Vivo Y21/Y22 | Group | 15 | 4 | 5 | 0 | 1 | Detail anggota |
| Pinset ESD-11 | Non-Group | 12 | 1 | 5 (Manual) | 1 | 3 | Detail SKU |
| Solder 936 | Non-Group | 6 | 0 | 2 (Auto) | 0 | 2 | Detail SKU |

Tabel ilustrasi menyederhanakan kolom; tipe adalah metadata identitas, bukan kolom default baru. Nilai Min Auto Solder memakai Lead Time 7 hari, Safety Days 0, periode 30 hari sebagai contoh. Prioritas dan tipe halaman efektif di §3.3/4; lokasi tombol tetap O. Non-Group tetap satu baris, bukan Group dengan anggota palsu.

### 2.5 Default efektif worklist mandiri (UX-01 C-L)

| No. | Kolom | Isi |
|---:|---|---|
| 1 | Prioritas | Tier risiko sesuai §3.3, termasuk Cukup/Perlu Review jika relevan |
| 2 | Group / Produk | Nama Group atau Display Name SKU mandiri; metadata tipe, SKU/Full Name tersedia |
| 3 | Penjualan | Total aktual, Movement sebagai satu metadata pendukung |
| 4 | Stok | Stok fisik (bukan cakupan/proyeksi) |
| 5 | Min | Target Group/SKU sesuai mode |
| 6 | Cart | Rencana aktif, atribusi kebutuhan eksklusif |
| 7 | Masih Kurang | Tindakan baru (48R/PLN-01), bukan gap fisik |
| 8 | Aksi | Akses detail Group/SKU |

Estimasi Stok, Estimasi Belanja, Category, Cakupan Substitusi dan incoming/proses lain opsional jika data sah tersedia. Jangan mengasumsikan nol untuk unknown. Kontrak sumber 10 kolom §2.2 tidak dihapus. Tidak ada kewajiban membangun proses eksternal.

## 3. Filter dan sorting

### 3.1 Filter yang tercatat

| Filter/kontrol | Aturan efektif |
|---|---|
| Scope Cabang | Satu atau lebih cabang; kebutuhan dihitung masing-masing cabang/SKU sebelum agregasi |
| Periode Penjualan | Menentukan data histori dan memengaruhi analisis otomatis |
| Kondisi Stok | Filter kondisi persediaan; Stok 0 berarti stok fisik 0, terlepas dari Min Stock |
| Category | C-L CAT-01: filter parent mencakup subkategori; maksimal dua tingkat tanpa root Barang/Fisik. Kontrol visual R. |
| Jenis kebutuhan | C-L NGR-01: Semua/Group/Non-Group; tidak mengubah basis analisis. |
| Perspektif Movement | C-L MOV-02/06 + NGR-04: default sesuai jenis baris; perspektif SKU juga mencari anggota Group. Worklist tidak berubah menjadi daftar semua SKU datar. |
| Movement | C-L MOV-01–06: hasil Fixed Threshold sesuai scope/periode dan level Group/SKU; threshold di Pengaturan, bukan halaman ini. |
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

Contoh adaptasi R untuk memudahkan pekerjaan: Quick Filter `Masih Kurang`, lalu urutkan prioritas. `Masih Kurang` sudah tercatat sebagai filter C; daftar preset lengkap, urutan preset, rentang periode (misalnya 30/60/90 hari), opsi lengkap Kondisi Stok, dan filter Compatible khusus halaman Planning belum ditemukan sebagai keputusan rinci (O). Filter Category dan perspektif Movement ditambahkan pada v1.1 sebagai prinsip C-L; posisi kontrol dan default rinci tetap R/O. Filter Kategori + Compatible pada Daftar Item berbeda konteks dan sudah dibahas di handoff utama; jangan otomatis memindahkan seluruh filter tersebut ke Planning.

### 3.1.1 Refinement Movement dan Category (v1.1)

Category adalah cakupan dan kebijakan threshold, bukan mode Movement ketiga. Default mengikuti tipe baris (NGR-04): Group memakai penjualan agregat anggota unik, Non-Group memakai penjualan SKU. Perspektif Group tetap memakai label SKU untuk Non-Group yang ditampilkan; perspektif SKU menemukan SKU mandiri yang cocok dan Group dengan minimal satu anggota yang labelnya cocok. Detail Group mempertahankan seluruh anggota, menandai SKU yang cocok (R). Jangan menghitung ulang Group dari anggota yang lolos filter atau mengubah target/stock/substitusi akibat filter. Category parent mencakup child; filter tidak mengubah identitas Group. Status penjualan nol valid berbeda dari histori belum memadai/data tidak lengkap. Filter/sorting memakai hasil kebijakan valid; threshold belum dikonfigurasi tidak boleh menghasilkan label rekaan. Scope Movement multi-cabang mengikuti MOV-07R (§3.1.2).

| Contoh filter | Hasil |
|---|---|
| LCD, Group, Cepat | Group LCD dengan label Cepat |
| LCD, SKU, Lambat | Group LCD dengan minimal satu SKU Lambat; detail tetap seluruh anggota |
| Sparepart, SKU, Cepat | Group pada cakupan Sparepart/turunan dengan anggota Cepat |

Pengaturan Threshold Movement merupakan workspace terpisah: Fixed Threshold manual dengan preview distribusi data, pasangan batas Group/SKU dalam ekuivalen 30 hari, inheritance subcategory → parent → global. Perubahan periode analisis menghitung Movement ulang, bukan mengubah threshold. Kandidat percentile opsional, tidak auto-apply. Perubahan label tidak mengubah formula Min Stock. Detail konfigurasi dan contoh ada pada handoff bisnis v0.8 §7.5; angka contoh bukan default. Tidak menambah kolom default Group atau mengunci layout baru.

### 3.1.2 Movement beberapa cabang (MOV-07R C-L)

Penjualan total aktual tetap nilai utama. Movement gabungan memakai SUM penjualan relevan × 30 / (hari kalender periode × jumlah cabang relevan), dengan periode sama dan data valid. Threshold Group/SKU kategori tetap sama. Cabang yang mengelola tetapi nol valid ikut pembagi; tidak mengelola terbukti dikeluarkan; produk baru/data hilang/relevansi unknown tidak dianggap nol. Hasil subset hanya sementara dengan cakupan terlihat. Tidak ada data valid → belum dapat dihitung. Rincian Movement lokal tersedia tanpa kolom permanen tambahan; kontrol filter gabungan atau minimal satu cabang berlaku bersamaan perspektif Group/SKU. Jangan memangkas anggota Group dari hitungan ketika filter SKU/cabang lokal cocok. Contoh 24/6/3 selama 30 hari → total 33, rata-rata 11 Sedang dengan threshold 15/5; Kopo tetap ditemukan pada filter minimal satu cabang Cepat. Detail UI akses belum pixel-final.

### 3.2 Sorting (PRI-01/UX-01 C-L)

Default Semua, urutan P1 → P2 → P3 → Monitor → Cukup, penjualan menurun dalam tier, Movement Cepat/Sedang/Lambat jika penjualan sama, nama Group/Display Name, ID stabil. Perlu Review terlihat dan dapat difilter tanpa skor rekaan; posisi persis masih O. Pengguna dapat mengubah sorting, status sort jelas. Detail Group tetap urut penjualan lebih tinggi. Quick Filter contoh Masih Kurang, Stok 0 & Belum Diproses, Risiko Tinggi; preset bukan state tersembunyi. Jangan samakan Stok 0 saja dengan Belum Diproses; 07R tetap berlaku. Filter/sorting tidak menentukan hasil alokasi.

### 3.3 Risiko vs status pekerjaan (PRI-01 C-L)

P1: stok aktual layak kosong, target positif, risiko belum teratasi. P2: stok positif tidak mencukupi kebutuhan. P3: kasus urgensi lebih rendah, stok di bawah Min tetapi cukup untuk estimasi selama Lead Time jika basis valid. Monitor: kekurangan memiliki cakupan memadai dan dapat dipercaya, perlu dipantau. Cukup: target terpenuhi. Perlu Review: fakta material belum valid. Jangan menurunkan risiko dari Cart atau permintaan supplier belum pasti. Contoh Min 8, stok 0, Cart 8 → Masih Kurang 0, P1. Prioritas gabungan tertinggi per cabang, flag review tetap terlihat; kriteria timing/ketepatan cakupan untuk Monitor dan detail penempatan review masih O. Lihat bisnis §8.3. Warna bukan satu-satunya indikator. 48R/55 tetap membedakan risiko dan tindakan baru.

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

Sumber Annex §6.2, LC-PUR-PLN-10–14/21–22/29–30. Sumber menyebut Group → SKU drill-down, tetapi tidak mengunci apakah bentuk detail berupa halaman terpisah, row expansion atau drawer; breadcrumb mendukung arah halaman detail. UX-01 memilih halaman detail tersendiri untuk Group dan SKU mandiri; trigger klik seluruh row vs link nama/aksi dan posisi tombol masih O.

### 4.2 Urutan kolom efektif detail SKU (UX-01 C-L)

| Urutan | Kolom | Isi |
|---:|---|---|
| 1 | Produk / SKU | Display Name, SKU; Full Name dapat diakses |
| 2 | Penjualan | Qty + Movement SKU |
| 3 | Stok | Fisik |
| 4 | Min Stock / Target Komposisi | Target SKU, Manual/Auto sesuai mode |
| 5 | Cart | Qty rencana aktif |
| 6 | Estimasi Stok | Jika basis data memadai; proyeksi, bukan stok |
| 7 | Auto Qty | Rekomendasi, bukan perintah beli |
| 8 | Qty | Editable |
| 9 | Aksi | Auto per SKU / Add to Cart |

Sedang Dipesan/incoming dapat tersedia sebagai informasi tambahan jika fakta sah; bukan kolom default wajib scope ini. Detail memuat Compatible, Brand, Grade, Variant, Lead Time efektif/sumber, alasan rekomendasi sesuai kebutuhan. Non-Group memakai halaman detail kebutuhan individual tanpa daftar anggota palsu. Kembali ke worklist mempertahankan filter, sorting, posisi navigasi sejauh memungkinkan. Tidak menambah panel distribusi cabang, tetapi kontribusi cabang tetap tercatat/dapat ditinjau. Bentuk dialog, Qty awal, detail interaksi tombol dan responsive layout masih O.

### 4.3 Simulasi tampilan detail historis (R, angka ilustratif; 10 kolom bukan default lokal)

Contoh historis formula sumber (bukan baseline awal): Group LCD Vivo Y21/Y22 · Cabang Kopo · periode 30 hari · Auto · Lead Time 7 hari + Safety Days 3 hari. Asumsi tidak ada pipeline/cakupan lain dan keduanya eligible dibeli. Target OGS 3, LF 2, target Group 5.

| Produk / SKU | Penjualan | Stok | Min | Cart | Sedang Dipesan | Estimasi Stok | Auto Qty | Qty contoh | Aksi |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| LCD OGS / LCD-001 | 9 | 0 | 3 | 0 | 0 | 0 | 1 | 1 | Add to Cart |
| LCD LF / LCD-002 | 6 | 4 | 2 | 0 | 0 | 4 | 0 | 0 | Add to Cart |

Hasil Group-first: Min 5, stok 4, kebutuhan normal 1. Kekurangan komposisi OGS 3, tetapi rekomendasi beli OGS hanya 1. Qty contoh menggambarkan hasil setelah user menggunakan Auto Qty, bukan nilai default yang dikunci. Jika ada kandidat lintas Group, tampilkan melalui pemilihan eksplisit dan pertahankan asal kebutuhan; UI pemilih final belum ditetapkan.

### 4.4 Informasi Movement dan Lead Time efektif (v1.1)

C-L: kolom Penjualan pada tabel Group menampilkan Movement Group; pada detail SKU menampilkan Movement SKU. Jika filter perspektif SKU aktif, tampilkan konteks filter dan indikasi anggota yang cocok (R). Tetap tampilkan seluruh anggota. Informasi rincian analisis yang disarankan: periode, scope cabang, penjualan, rate, threshold efektif dan sumbernya, Lead Time efektif, sumber Lead Time dan Min Stock; Safety Days jika relevan (ditunda pada baseline awal, §4.6). Tidak wajib menambah kolom permanen; dapat berupa detail analisis/progressive disclosure (R).

LT-01/02: Supplier tidak wajib dipilih sebelum Cart. Lead Time efektif menggunakan estimasi Produk–Supplier referensi → default Supplier referensi → Planning Group atau Planning Lead Time SKU bagi Non-Group (LT-03) → global → unknown. Hari kalender. Unknown bukan nol; jika Auto Min tidak dapat dihitung dengan basis valid, beri konteks tanpa mengarang rekomendasi. Jika nilai berubah, lakukan review/recalculate dengan menjaga Qty manual. Perhitungan Min Stock tetap per SKU per cabang dan Group-first; label Movement bukan pengali. Lihat handoff bisnis v0.8 §7.6 untuk contoh. Detail scope tujuan/cabang dan tampilan sumber masih O/R; Safety Days ditunda.

### 4.5 Full Name, Display Name dan pencarian SKU (v1.2)

NAM-01R/02R/03 dan SKU-01/SRC-01 (C-L, handoff bisnis v0.8 §5): Full Name lengkap, Display Name ringkas, saran otomatis dapat diedit independen; identitas SKU unik/stabil. Tabel detail Group dan daftar rencana memakai Display Name dengan SKU sebagai pembeda; Full Name tetap tersedia. Nama tidak mengubah Group, stok, Min, Auto Qty, histori, provenance atau Qty. Grade/Variant sederhana opsional, bukan generator atau Master Atribut dinamis. Kelayakan substitusi/Group tetap menggunakan data terstruktur dan keputusan bisnis.

Rancangan penyajian R: jika Display Name kosong gunakan Full Name; jika teks panjang, tampilkan akses full text/detail yang juga dapat diakses keyboard/touch, jangan hanya hover; jangan memotong data tersimpan. Jika nama ringkas sama, tampilkan SKU/pembeda relevan dan review, bukan merge atau menyamakan barang. Nama lengkap dan ringkas boleh sama, khususnya alat service/barang tanpa Compatible. Nama ringkas tidak wajib memuat semua Device Brand (rekomendasi P di bisnis §5.3); jangan membuat klaim fitment universal. Seluruh model sah tetap dapat dilihat dari detail produk. Tidak menambah kolom default baru; Group Name di tabel utama tidak diganti Display Name SKU.

| Display Name (ilustrasi R) | SKU | Full Name yang tersedia |
|---|---|---|
| Baterai BM47 3000 mAh LF OEM | PRD-000125 | Baterai BM47 Xiaomi Redmi 3/4/5 Poco X3/X4/X5 3000 mAh LF OEM |
| Solder 936 60 W Mechanic | PRD-000126 | Solder 936 60 W Mechanic |

Nama/kode/merek/fitment di atas hipotetis. Pencarian produk C-L mencakup kedua nama, SKU, kode referensi, alias, Device Model terkait; daftar lengkap fitment dan status tetap terpisah. Rekomendasi R: terapkan cakupan itu ketika mencari SKU di detail Group/pemilih SKU bila tersedia. SKU yang tidak cocok pencarian tidak boleh hilang dari basis agregasi, komposisi, gap atau substitusi; pengguna tetap dapat melihat konteks Group. Apakah search utama Group juga mencari seluruh anggota, matching/ranking, posisi kontrol dan akses Full Name persis masih O/R; jangan mengunci mode datar SKU atau mengubah susunan 8 kolom default lokal (10 kolom sumber tetap referensi). Tidak menambahkan fitur pencarian baru tanpa kebutuhan.

### 4.6 Detail kebutuhan SKU Non-Group (v1.3)

C-L NGR-02/03/04: detail SKU mandiri menunjukkan identitas (Display Name/SKU, Full Name tersedia), periode/cabang, penjualan + Movement SKU, stok, mode Min Manual/Auto, target efektif, Cart, kebutuhan tambahan dan aksi Qty. Gunakan semantik angka dan validasi yang sama dengan detail anggota Group; tidak ada komposisi atau daftar anggota palsu. Informasi Lead Time dan sumber relevan untuk Auto; konfigurasi target individu per cabang terpisah dari identitas produk. Halaman detail dan urutan efektif §4.2 C-L; layout visual tetap O. Contoh Pinset Manual Min 5, stok 1, Cart 1, tambahan 3 jika tidak ada cakupan lain. Qty manual/Auto Qty dan Add to Cart per SKU mengikuti §5.

Sumber Lead Time SKU sebelum global disahkan LT-03. Safety Days ditunda: baseline C-L menggunakan nilai efektif 0 dan tidak menampilkan kontrol konfigurasi bertingkat pada tahap awal. Jika informasi formula diperlukan, jelaskan bahwa tidak ada buffer tambahan; jangan menganggap Lead Time unknown sebagai nol. Simulasi lama §4.3 tetap contoh formula sumber, bukan default terbaru.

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

ID pada tabel menggunakan prefix LC-PUR-PLN-. Tambahan handoff utama (Q-PDM-GRP-11/12): jika membeli SKU lintas Group, catat Group kebutuhan, SKU pemenuh, Qty dan dasar kelayakan. Untuk Non-Group catat asal kebutuhan SKU mandiri. NGR-03: perubahan keanggotaan memicu review/recalculate dan rekonsiliasi atribusi; pertahankan Qty manual dan Cart aktif, jangan hitung target mandiri sekaligus target Group. Detail penyelesaian konflik atribusi masih O/R. Jangan menggunakan kuantitas Cart yang sama untuk memenuhi dua kebutuhan. Flow berhenti pada daftar rencana/Cart; aturan transaksi berikutnya tidak termasuk scope.

Contoh stale C (BR-PUR-PLN-09): Min 10, stok awal 2, Auto Qty 8, user Qty 8. Setelah stok berubah menjadi 7 (tanpa pipeline), Auto Qty baru 3. User Qty 8 tetap terlihat sampai keputusan eksplisit. UI harus menandai perubahan dan meminta review yang relevan, bukan mengganti otomatis menjadi 3.

Contoh duplikasi Cart (PLN-01 C-L pada perilaku): existing 2 + usulan tambahan 3 = 5; tampilkan ketiga nilai dan minta keputusan. Tambah/Ganti/Batal merupakan pilihan tindakan eksplisit pada refinement lokal; bentuk visual belum dikunci. Satu Qty yang sama tidak boleh aktif di beberapa tahap atau memenuhi beberapa kebutuhan sekaligus.

UX-01: draft Qty manual yang sudah terisi mengurangi sisa cap normal Group untuk auto-fill lainnya; jangan menambah Auto jika draft sudah mencapai/melewati cap. Draft bukan Cart aktif. Add to Cart tetap per SKU setelah validasi; Qty manual yang melebihi rekomendasi tetap pilihan eksplisit dengan informasi risiko.

## 6. Definisi angka dan ringkasan belanja

Formula sumber Planning C (historis; baseline lokal memakai Lead Time saja):

```text
Rata-rata penjualan harian SKU = penjualan periode / jumlah hari kalender
Automatic Min Stock SKU = CEIL(rata-rata harian × (Lead Time + Safety Days))
Min Stock Auto Group = agregasi target SKU setelah pembulatan per SKU per cabang
Pipeline = Cart + OutstandingConfirmedIncoming
Estimasi Stok = Stok Saat Ini + Pipeline
Auto Qty baseline = MAX(0, Min Stock − Estimasi Stok)
```

Manual Min Stock Group per cabang memakai largest remainder atas proporsi penjualan untuk unit bulat, tie-break penjualan lebih tinggi lalu ID stabil; Auto Min lokal = CEIL(rata-rata harian × Lead Time), per SKU/cabang sebelum agregasi. SKU Non-Group memakai Manual target individual atau Auto. No-history yang diketahui: Auto 0 + penanda; data hilang/tidak lengkap bukan nol; Manual tetap berlaku, pembagian Group manual bila dasar histori tidak memadai. Stockout hanya konteks jika valid; pembagi kalender. Contoh Manual 5, proporsi 50/30/20% → 3/1/1. Target 3/1/1 stok 0/0/3 → gap Group 2, Auto Qty 2/0/0; bukan defisit SKU total 4. Qty normal dibatasi gap Group; kandidat tidak eligible atau dasar kurang memerlukan review. Unit divisible dan kasus campuran belum spesifikasi teknis final.

Masih Kurang (48R/PLN-01): stok aktual layak, cakupan aktif sah eksklusif (Cart, confirmed incoming, fakta proses lain yang sah jika tersedia), kemudian surplus substitusi eligible pada sisa gap. Min 10, stok 2, Cart 3, incoming 2, substitusi 1 → 2 bila seluruhnya valid dan tidak tumpang tindih. Pipeline hanya Cart + OutstandingConfirmedIncoming; proses lain tidak disisipkan ke Estimasi Stok. Jangan memakai rumus baseline per SKU untuk Group-first tanpa cap dan atribusi. Hasil jika data eksternal unknown hanya berdasarkan data tersedia, tandai keterbatasan. Stok unknown bukan nol. Alokasi surplus maksimalkan pemenuhan dahulu, risiko di antara solusi setara; tidak lintas cabang otomatis. Masih Kurang dihitung per cabang lalu agregasi; contoh Min 5/5/5 stok 8/1/4 → 5, bukan 2. Risiko tetap terpisah. Detail aturan bisnis v0.8 §7.4/7.5.1/7.9, termasuk atribusi lintas Group dan review Cart. Tidak ada rumus universal atau workflow eksternal baru.

Estimasi belanja: Qty rencana × referensi harga yang sah (konseptual), dengan basis harga terlihat. Prioritas referensi: harga supplier berlaku → pembelian terakhir/direct-cost relevan → UNKNOWN. Unknown bukan nol; nilai fallback bukan harga terjamin. Ringkasan estimasi belanja dan anggaran advisory, tidak memotong Qty secara diam-diam. Sumber LC-PUR-PLN-42, BR-PUR-PLN-07. MOQ/kemasan tidak mengubah kebutuhan dasar (34).

## 7. Aturan UX yang dipertahankan dan larangan

- Applied filter terlihat/editable, termasuk yang berasal dari Quick Filter.
- Tabel dapat diurutkan dengan status sort jelas. Horizontal overflow dimiliki area data; vertical flow normal halaman. Tidak otomatis mengubah seluruh tabel mobile menjadi card; tidak spreadsheet-everywhere editing (Annex §14.6).
- Status bermakna tidak mengandalkan warna saja; sertakan teks atau indikator yang dapat dipahami.
- Tidak ada kolom `Harus Dibeli` sebagai mekanik utama pengganti Auto Qty + prioritas/status.
- Tidak ada panel distribusi cabang dalam detail SKU, bulk Add-to-Cart sebagai flow utama, auto-fill tanpa tindakan user, atau filter tersembunyi.
- Tidak menampilkan Estimasi Stok sebagai stok fisik/available, tidak memaksa Supplier sebelum Cart, tidak mengubah kebutuhan dengan MOQ, tidak menampilkan harga fallback sebagai harga terjamin, tidak menggunakan skor prioritas AI opaque.

## 8. Batas bukti dan hal yang masih terbuka

- UX-01 mengesahkan 8 kolom default lokal, 9 kolom detail dan halaman detail tersendiri; 10 kolom sumber tetap sebagai referensi. Tidak ada mockup asli/visual QA final, jangan mengklaim pixel-perfect.
- PRI-01/MOV-07R mengesahkan default sorting dan Movement gabungan/lokal; opsi filter/preset rinci, matching Group, periode default, ukuran kolom, breakpoint, posisi tombol, akses Full Name, indikator data parsial dan rancangan detail Cart masih O/R.
- Q-PDM-GRP-13–15, PLN-01 dan LT-03 sudah C-L; data valid, eligibility, unit pecahan, relevansi cabang, provenance, kriteria Monitor dan penempatan Perlu Review perlu spesifikasi/test sebelum implementasi terkait. SFT-01–03 tetap ditunda. Tidak ada proses PO/Receiving/Transfer baru.
- Perubahan Group tetap perlu rekonsiliasi tanpa double counting; model penyimpanan, hak akses, lifecycle detail Cart dan integrasi data eksternal tidak ditetapkan. Tidak ada pengujian aplikasi. Audit bisnis v0.8 §9/11.

## 9. Referensi dan keterlacakan

Sumber utama: `Coreneus_Purchasing_Planning_Living_Reconciliation_Rencana_Pembelian_Produk_v0.3_2026-11-05.md`. Active Head §2–4 (baris 46–343), §6–8 (454–520), Annex A historis v0.1.1 §4.1–4.8 (1157–1364), §5 (1365–1469), §6–7 (1470–1549), §14.6 (1789–1803). Active Head mengungguli aturan historis yang bertentangan, terutama 07R, 48R, 53–55 dan komposisi kolom 50–52. Handoff utama v0.8 §2/5/7/8/9/11 menjadi referensi refinement Group & Compatibility yang dibahas sesudah sumber tersebut. ID hanya jejak keputusan, bukan dependensi aplikasi.

Pemeriksaan silang: `Coreneus_Purchasing_Receiving_Living_Master_And_Consumer_Contract_v0.12_2026-11-06.md` mempertahankan kolom/density Planning sebagai keputusan Planning dan tidak mewajibkan panel alokasi cabang pada detail SKU (baris 97 dan 198). Tidak ada perubahan keputusan UI tambahan yang diambil dari dokumen tersebut.

**Riwayat v1.1:** referensi utama v0.5, filter Category dan perspektif Movement, Fixed Threshold dan informasi Lead Time efektif diselaraskan. Urutan 10 kolom Group, aturan Qty/Cart, prioritas dasar, formula sumber dan batas scope dipertahankan. Tidak mengunci urutan kolom SKU atau layout baru.

**Riwayat v1.2:** referensi utama v0.6, penggunaan Display Name/Full Name dan SKU, pencarian produk, konteks Grade/Variant sederhana diselaraskan (§4.5). Urutan kolom Group dan SKU usulan, formula, aturan Qty/Cart, filter Movement, Lead Time dan batas scope sebelumnya tetap. Detail akses/navigasi/search Group masih R/O. Tidak membuat keputusan tambahan tentang formula atau layout.

**Riwayat v1.3:** NGR-01–04 dan penundaan Safety Days ditambahkan; worklist, filter, detail SKU, Qty/Cart dan definisi angka diselaraskan dengan handoff bisnis v0.7. Urutan 10 kolom sumber, formula dasar, Full Name/Display Name, filter sebelumnya dan interaksi per SKU dipertahankan. Detail layout, fallback LT-03, dan nilai efektif awal Safety Days 0 tetap R/O. Tidak mengubah sumber.

**Riwayat v1.4:** UX-01, PRI-01, MOV-07R, PLN-01, LT-03 dan Q-PDM-GRP-13–15 diselaraskan; 8 kolom default lokal, 9 detail, halaman terpisah, Movement gabungan dan lokal, Qty/Cart eksklusif. Kontrak sumber 10 kolom dan rumus sumber tetap referensi. Semua aturan identitas, filter, Qty/Cart terdahulu yang tidak disupersede dipertahankan. Tidak mengubah sumber.

**Status handoff:** desain lokal cukup untuk handoff, bukan visual final atau implementation-ready. Sisa detail O/R ada di §8 dan bisnis v0.8 §9/11. Tidak ada persetujuan implementasi aplikasi atau klaim pengujian produksi.
