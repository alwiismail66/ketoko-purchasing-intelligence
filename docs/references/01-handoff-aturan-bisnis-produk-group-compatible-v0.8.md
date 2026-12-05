# Handoff Aturan Bisnis — Produk Fisik, Group, Compatible & Rencana Pembelian

**v0.8 — 2026-12-05 | Referensi bisnis mandiri | Desain, bukan spesifikasi teknis final**

## 1. Tujuan dan batas scope

Dokumen ini membawa aturan bisnis dan rancangan yang dibahas tentang Produk Fisik (Barang), field master, relasi, penamaan, Master Brand, Group Produk, Compatible, serta Rencana Pembelian sampai penyusunan daftar SKU dan Qty yang direncanakan. Tidak mengasumsikan aplikasi, sumber data, metode pertukaran data, atau teknologi tertentu. Eksekusi pesanan, penerimaan, transfer, penjualan, perbaikan perangkat, costing dan pembukuan tidak dirancang di sini. Fakta stok, penjualan dan outstanding yang sah hanya menjadi masukan analisis.

**Status:** C-S = semantik keputusan sumber yang relevan; C-L = keputusan eksplisit pada diskusi ini; P = usulan belum disahkan; U = belum ditetapkan. Persetujuan lokal atas prinsip bisnis tidak berarti seluruh rumus, UI, model penyimpanan atau implementasi final. Semua contoh nama, fitment, kode dan angka bersifat simulasi, bukan data aktual atau bukti kompatibilitas.

## 2. Register keputusan Group & Compatibility

| ID | Pilihan/status | Keputusan yang dipertahankan dalam scope analisis |
|---|---|---|
| Q-PDM-GRP-01 | A / C-L | SKU maksimal satu Group operasional aktif, boleh tanpa Group. |
| Q-PDM-GRP-02 | A / C-L | Anggota memenuhi seluruh Compatible yang dipersyaratkan Group; kompatibilitas tambahan boleh ada. |
| Q-PDM-GRP-03 | A / C-L | Sistem menyarankan Group sesuai kriteria; user mengonfirmasi, bukan auto-assign. |
| Q-PDM-GRP-04 | A / C-L | Group-first pada Manual dan Automatic; target komposisi SKU tetap dihitung, rekomendasi normal dibatasi kebutuhan Group. |
| Q-PDM-GRP-05 | A / C-L | Histori penjualan menentukan target komposisi; rekomendasi memprioritaskan kekurangan SKU setelah stok dan Pipeline yang sah. |
| Q-PDM-GRP-06 | A / C-L | Jika Group cukup tetapi komposisi timpang, tampilkan informasi dan izinkan Qty manual; review Group jika SKU punya kebutuhan independen. |
| Q-PDM-GRP-07 | A / C-L | Target Min Stock antar-Group independen, Manual dan Automatic. Cakupan perangkat bukan target tambahan. |
| Q-PDM-GRP-08 | A / C-L | Substitusi terarah, disarankan sistem dan disetujui user; validasi SKU serta kesesuaian bisnis, tidak hanya Compatible. |
| Q-PDM-GRP-09 | A / C-L | Substitusi otomatis hanya surplus stok aktual layak pada cabang sama, setelah kebutuhan sendiri dan komitmen lain; satu kuantitas sekali. |
| Q-PDM-GRP-10 | A / C-L | Alokasi surplus melihat kebutuhan yang terhubung, prioritas risiko dan maksimalisasi pemenuhan; bukan urutan baris semata. |
| Q-PDM-GRP-11 | A / C-L | SKU anggota Group sendiri rekomendasi awal; user dapat memilih SKU lintas Group yang eligible secara eksplisit. |
| Q-PDM-GRP-12 | A / C-L | Pertahankan asal kebutuhan, SKU pemenuh, Qty dan kontinuitas proses; pisahkan pemenuhan terencana dari substitusi stok aktual. Dalam scope ini, kontinuitas dibatasi pada daftar rencana dan fakta pemenuhan yang sah; bukan perancangan proses transaksi lanjutan. |
| Q-PDM-GRP-13 | A / C-L | Auto 0 untuk no-history yang diketahui; Manual tetap berlaku, alokasi SKU manual bila dasar histori tidak memadai; data hilang bukan nol. |
| Q-PDM-GRP-14 | A / C-L | Auto Min per SKU/cabang dibulatkan ke atas; Manual memakai largest remainder; alokasi Auto Qty proporsional kekurangan komposisi, dibatasi gap Group. |
| Q-PDM-GRP-15 | A / C-L | Hari kalender tetap digunakan; konteks stockout jika fakta tersedia, tanpa koreksi demand otomatis. |

**Hitungan efektif v0.8:** 15 Local Confirmed (01–15); 13–15 dikonfirmasi pada batch final 2026-12-05. Hitungan checkpoint lama di bawah adalah historis. Keputusan sumber Q-PDM yang relevan tetap berlaku sebagai referensi; tidak dihitung sebagai keputusan baru.

### 2.1 Register keputusan Master Brand

Persetujuan eksplisit terhadap rekomendasi Master Brand pada 2026-12-04. ID `BRD-01–10` adalah identitas lokal handoff untuk keterlacakan, bukan ID keputusan baru pada dokumen sumber. C-L berlaku pada prinsip bisnis berikut; detail implementasi dan layout tetap P.

| ID | Status | Keputusan efektif |
|---|---|---|
| BRD-01 | C-L | Satu Master Brand bersama bagi Device dan Produk Fisik, satu identitas untuk merek yang benar-benar sama. |
| BRD-02 | C-L | Konteks Device Brand dan Product Brand independen; satu Brand boleh digunakan untuk keduanya. Brand boleh dibuat sebelum ada model/SKU. |
| BRD-03 | C-L | Brand–Category many-to-many, terpisah dari hierarki kategori; tidak mengubah kategori utama produk. |
| BRD-04 | C-L | Hubungan kategori Hybrid: konfigurasi eksplisit dan penggunaan aktual produk yang valid. Penggunaan aktual bukan persetujuan menyeluruh atas merek atau kategori. |
| BRD-05 | C-L | Brand–Category menjadi soft filter pada input; Brand lain yang eligible dapat dicari dan dipilih dengan review kesesuaian. Filter daftar produk memakai data aktual, tidak menyembunyikan produk karena konfigurasi belum lengkap. |
| BRD-06 | C-L | Produk memiliki 0..1 Brand Produk utama sebagai baseline; bedakan tanpa merek dari merek belum diketahui. Multi-brand/co-branding ditunda. |
| BRD-07 | C-L | Compatible dapat mencakup Device Model dari beberapa Device Brand; filter merek tidak menghapus model yang sudah dipilih. Bukti fitment tetap diperlukan. |
| BRD-08 | C-L | Product Brand, Device Brand, Manufacturer dan Supplier adalah peran/makna berbeda; jangan otomatis mengisi Brand Produk dari Compatible atau menganggap merek sebagai bukti asli/fitment. |
| BRD-09 | C-L | Perubahan kategori, relasi kategori Brand, konteks atau status Brand tidak boleh diam-diam memutus atau mengubah relasi produk/model yang sudah ada; review dampak. Tidak otomatis mewariskan hubungan kategori induk ke anak. |
| BRD-10 | C-L | Identitas Brand stabil, alias untuk pencarian, deteksi kandidat duplikat, penonaktifan menjaga histori. Jangan auto-merge berdasarkan nama. |

**Hitungan historis v0.4:** 12 C-L Group & Compatibility + 10 C-L Master Brand = 22 keputusan lokal yang dikelompokkan untuk handoff; 3 P Q-PDM-GRP-13–15 tetap belum disetujui. Tidak ada perubahan keputusan sumber atau persetujuan implementasi.

### 2.2 Register keputusan Movement, Lead Time dan Category

Checkpoint 2026-12-04: persetujuan umum atas rekomendasi sebelumnya, penyederhanaan hierarki oleh user, dan persetujuan terakhir atas Fixed Threshold + data-assisted calibration. ID lokal berikut mengelompokkan prinsip yang disepakati, bukan keputusan sumber baru. Detail angka, layout, algoritma dan pengecualian yang belum dikunci tetap P/U.

| ID | Status | Keputusan efektif |
|---|---|---|
| MOV-01 | C-L | Movement dihitung otomatis dari rata-rata penjualan harian sesuai periode dan cabang; bukan kategori, field klasifikasi manual SKU atau status lifecycle. |
| MOV-02 | C-L | Group dan SKU mempunyai hasil Movement independen; Group dari penjualan unik anggota, SKU dari penjualan individual. Category merupakan cakupan/filter, bukan mode ketiga. |
| MOV-03 | C-L | Fixed Threshold sebagai default; user mengatur kebijakan, sistem menghitung label. Data-assisted calibration/preview membantu review; tidak auto-apply. Automatic Percentile sebagai default ditolak/digantikan; kandidat statistik opsional, bukan kewajiban. |
| MOV-04 | C-L | Threshold Group dan SKU terpisah, default global dan override kategori opsional; fallback subkategori → parent → global. Tidak perlu konfigurasi individual per Group/SKU pada baseline. |
| MOV-05 | C-L | Input ekuivalen penjualan 30 hari, formula internal rata-rata per hari; batas Cepat > Sedang > 0; penjualan nol valid dipisahkan; data kurang dan produk baru tidak dianggap nol. |
| MOV-06 | C-L | Planning tetap Group → SKU. Mode filter Group memakai label Group; mode SKU menemukan Group dengan minimal satu anggota yang cocok, detail mempertahankan konteks anggota lainnya. Movement independen dari formula Min Stock; mendukung filter dan sorting, bukan perintah beli. |
| LT-01 | C-L | Default Lead Time Supplier dan nilai lebih spesifik pada relasi Produk–Supplier; Planning Lead Time efektif terpisah, Supplier tidak wajib dipilih untuk rencana. |
| LT-02 | C-L | Prioritas estimasi: Produk–Supplier referensi yang dipilih → default Supplier tersebut → Planning Lead Time Group → default global → belum ditentukan. Tampilkan sumber; jangan memilih Supplier tercepat/rata-rata tanpa dasar atau menganggap unknown nol. |
| CAT-01 | C-L | Category Produk Fisik maksimal dua tingkat, tanpa root Barang/Fisik; parent 0..1, child 0..N, produk satu kategori utama paling spesifik yang valid. Filter parent mencakup keturunan; Category bukan Brand/Grade/Movement/lifecycle/Compatible. |

Pengelolaan master masing-masing dan quick-create kontekstual dicatat sebagai rancangan P (§8.4), karena detail pengelompokan menu, kebutuhan workspace dan hak perubahan belum dikunci. Pada checkpoint v0.5, Q-PDM-GRP-13–15 belum ditutup.

### 2.3 Register Grade, Variant, Penamaan, SKU dan Pencarian

Checkpoint 2026-12-04: persetujuan eksplisit atas penyederhanaan Grade/Variant, SKU-01:A, SRC-01:A, NAM-01R:A, NAM-02R:A dan NAM-03:A. ID lokal, bukan perubahan keputusan sumber. NAM-01:D dan NAM-02:D telah diselesaikan melalui revisi R. Rincian rekomendasi baru pada pertanyaan terakhir tentang peringkasan Device Brand serta barang tanpa Compatible dicatat P sejauh belum disepakati eksplisit.

| ID | Status | Keputusan efektif |
|---|---|---|
| GRD-01 | C-L | Master Grade sederhana, opsional, klasifikasi internal dengan definisi konsisten; bukan bukti keaslian. |
| VAR-01 | C-L | Master Variant sederhana terdiri dari tipe dan nilai referensi. |
| VAR-02 | C-L | SKU dapat memiliki 0..N nilai Variant, maksimal satu nilai per tipe sebagai baseline. |
| VAR-03 | C-L | SKU independen untuk barang nyata; tidak ada generator kombinasi otomatis. |
| ATR-01R | C-L | Master Atribut dinamis, template atribut wajib per kategori, tipe data teknis dan generator tidak diperlukan sebagai baseline. Deskripsi tambahan opsional. Usulan ATR-01 lama superseded. |
| ATR-02 | C-L | Grade/Variant material dipertimbangkan dalam kesesuaian bisnis Group; tidak otomatis menentukan keanggotaan, fitment atau substitusi. |
| NAM-01R | A / C-L | Satu pola dasar: Category → kode bawaan → Compatible → Variant 1–N → Brand Produk → Grade. Lewati komponen kosong/tidak relevan. NAM-01 lama digantikan. |
| NAM-02R | A / C-L | Isi karakteristik dulu, sistem memberi saran nama yang dapat diedit. Tidak menimpa edit manual; satu form biasa cukup. NAM-02 lama digantikan. |
| SKU-01 | A / C-L | SKU unik dan stabil, independen dari kategori/merek/Group/spesifikasi. Pertahankan kode lama yang valid; format/prefix/generator teknis belum final. |
| SRC-01 | A / C-L | Cari produk melalui nama, SKU, kode referensi, alias dan Device Model terkait; pencarian bukan bukti fitment. |
| NAM-03 | A / C-L | Full Name lengkap dan Display Name ringkas, keduanya mendapat saran otomatis, dapat diedit independen. Full Name mencakup seluruh Compatible terverifikasi yang relevan; Display Name untuk tabel operasional, kedua nama searchable, nama lengkap tetap tersedia. |

**Kumulatif historis v0.6:** 42 kelompok C-L (31 sebelumnya + 11 di atas); Q-PDM-GRP-13–15 tetap 3 P. Tidak menutup detail terbuka lainnya. Aturan peringkasan Device Brand (§5.3) adalah rekomendasi P, bukan keputusan baru yang dihitung.

### 2.4 Register Produk Non-Group dan penundaan Safety Days

Checkpoint 2026-12-05: user menjawab NGR-01:A, NGR-02:A, NGR-03:A, NGR-04:A. Empat keputusan lokal baru berikut memperluas worklist tanpa mengubah Group-first untuk anggota Group.

| ID | Status | Keputusan efektif |
|---|---|---|
| NGR-01 | A / C-L | Group dan SKU tanpa Group tampil dalam satu halaman Rencana Pembelian, dengan filter jenis kebutuhan Semua/Group/Non-Group. Tidak membuat Group fiktif. |
| NGR-02 | A / C-L | SKU Non-Group mendukung Manual dan Automatic Min Stock per SKU per cabang. Mode dan target dapat berbeda antar cabang. |
| NGR-03 | A / C-L | Satu SKU hanya mempunyai satu jalur kebutuhan aktif (Group atau mandiri) pada cabang yang sama. Perubahan keanggotaan memicu review target dan rekonsiliasi rencana; jangan menghapus atau menggandakan Cart, target, stok atau histori secara otomatis. |
| NGR-04 | A / C-L | Movement default mengikuti jenis baris: Group memakai Movement Group, Non-Group memakai Movement SKU. Filter perspektif SKU juga mencari Group dengan minimal satu anggota cocok, tanpa memangkas agregasi. |

**Precedence:** NGR-01/04 menyempurnakan MOV-06 dan worklist Group-only lama: Group → SKU tetap untuk anggota Group, tetapi SKU mandiri tampil berdampingan. Register lama dipertahankan untuk jejak keputusan.

**Kumulatif historis v0.7:** 46 C-L (42 sebelumnya + 4 NGR). Tiga P Q-PDM-GRP-13–15 tetap terbuka.

**Penundaan Safety Days:** pada v0.7, SFT-01–03 dan LT-03 belum disahkan. Batch final mengesahkan LT-03:A, termasuk Lead Time saja untuk baseline awal. SFT-01–03 tetap ditunda dan tidak masuk scope implementasi awal; formula historis sumber tetap ada.

### 2.5 Register final perhitungan dan UX (v0.8)

Persetujuan eksplisit 2026-12-05: `Q-PDM-GRP-14:A`, `Q-PDM-GRP-13:A`, `Q-PDM-GRP-15:A`, `LT-03:A`, `PLN-01:A`, `PRI-01:A`, `UX-01:A`, kemudian `MOV-07R:A` setelah simulasi. MOV-07:D diselesaikan oleh MOV-07R, bukan keputusan tambahan. Tiga Q-PDM-GRP dipromosikan di §2; lima ID lain di bawah. Tidak ada persetujuan atas SFT-01–03.

| ID | Status | Keputusan efektif |
|---|---|---|
| LT-03 | A / C-L | Planning Lead Time SKU untuk Non-Group sebagai fallback tingkat 3; hari kalender; baseline Lead Time saja, Safety Days ditunda. |
| PLN-01 | A / C-L | Cakupan aktif sah eksklusif per kebutuhan; provenance; lindungi kebutuhan asal; maksimalkan pemenuhan surplus eligible, lalu prioritas risiko di antara alokasi setara; revalidasi sebelum Add to Cart. |
| MOV-07R | A / C-L | Kebutuhan dihitung per cabang sebelum agregasi; Movement gabungan rata-rata ekuivalen 30 hari per cabang relevan, rincian lokal dan filter minimal satu cabang. Penjualan tetap total; data tidak lengkap bukan nol. |
| PRI-01 | A / C-L | Risiko terpisah dari Masih Kurang; tier yang dapat dijelaskan, risiko tertinggi lintas cabang, sorting default prioritas lalu penjualan. |
| UX-01 | A / C-L | Worklist Planning mandiri 8 kolom default, filter independen, halaman detail Group/SKU tersendiri, urutan detail yang disepakati; pertahankan Qty/Cart. |

**Kumulatif efektif: 54 C-L = 46 + 8.** Handoff UX v1.4 merupakan pasangan efektif. Prinsip baru mengungguli usulan/status lama hanya dalam scope lokal; kontrak sumber Coreneus tidak diubah. Detail teknis, konfigurasi aktual dan kasus yang tidak dicakup persetujuan tetap P/U.

## 3. Data master Produk Fisik dan form

Satu produk/SKU adalah satu identitas barang konkret. Barang yang terbukti sama dan interchangeable dari beberapa Supplier tetap satu SKU; perbedaan material seperti fungsi, revisi, kapasitas atau kualitas yang membedakan barang dapat memerlukan SKU berbeda. Nama/kode mirip tidak cukup sebagai bukti identitas (Q-PDM-01–04, 09R–12, 26–27). Kompatibilitas banyak perangkat tidak menduplikasi SKU. Kategori adalah jenis/fungsi, Group adalah kebutuhan persediaan, Compatible adalah cakupan perangkat, brand adalah merek barang/perangkat sesuai konteks.

### 3.1 Field identitas dan klasifikasi

Struktur input berikut adalah rancangan P; ketentuan semantik yang disepakati diberi C-S/C-L. Requiredness teknis, enum, format ID/SKU, dan layout final belum disahkan.

| Field | Input/representasi | Ketentuan |
|---|---|---|
| ID internal | Dibuat sistem, stabil | Identitas tidak bergantung nama; mekanisme P |
| Tipe Produk | Barang | Scope ini hanya fisik; Barang tidak otomatis tracked |
| SKU | Kode internal teks | Unik dan stabil (SKU-01 C-L); format/generator dan cakupan uniqueness teknis P |
| Full Name (Nama Produk Lengkap) | Teks wajib, saran otomatis/editable | Pola NAM-01R/02R/03 C-L; simpan lengkap, lihat §5 |
| Display Name (Nama Tampilan) | Teks, saran otomatis/editable independen | Ringkas untuk tabel; fallback Full Name jika belum tersedia (P detail UX); §5 |
| Kategori | Single select master | Satu kategori utama, paling spesifik yang terbukti (C-S) |
| Group Produk | Single select, kandidat disarankan | 0..1 Group aktif; user konfirmasi (C-L) |
| Compatible | Multi-select Device Model + detail relasi | 0..N; kondisional, bukan semua barang wajib (C-S) |
| Merek produk/sparepart | Single select Master Brand, soft filter kategori | 0..1 Brand utama (C-L); konteks Product Brand; berbeda dari Device Brand, Manufacturer dan Supplier. Tanpa merek ≠ belum diketahui; representasi UI/penyimpanan P. Lihat §4.1. |
| Pabrikan | Referensi jika diketahui | Opsional; bukan bukti otomatis keaslian |
| Grade/kualitas | Single select Master Grade | Opsional 0..1 (GRD-01); definisi internal, bukan bukti asli; kamus aktual P |
| Variant | Pilih tipe dan nilai referensi sederhana | 0..N, maksimal satu nilai per tipe (VAR-01/02); opsional; kamus P |
| Alias | Daftar nama alternatif | Opsional 0..N; terpisah dari Display Name; pencarian tidak mengubah identitas |
| Kelola Stok | Ya/tidak | Barang tracked/non-stock (C-S); default P |
| Satuan dasar | Pilih unit | Satu base UoM per SKU tracked (C-S) |
| Satuan alternatif/kemasan | Daftar dan konversi | Item-specific, jika diperlukan (C-S) |
| Status produk | Lifecycle | Terpisah dari kelayakan pembelian (C-S); enum P |
| Dapat Dibeli | Eligibility terpisah | Dipertimbangkan ketika rekomendasi SKU; detail P |
| Referensi kode | Daftar bertipe, lihat §3.2 | 0..N, bersumber (C-S) |
| Supplier | Daftar relasi, lihat §3.4 | Opsional, dapat banyak (C-S) |
| Foto, deskripsi, dimensi, dokumen | Kondisional | Opsional P; item berbeda dari paket; unknown bukan nol |

Pemisahan field tambahan (mis. serial/IMEI, garansi, pajak, harga jual, HPP, diskon) dari identitas SKU dipertahankan sebagai prinsip; tidak menjadi kewajiban form atau fitur perencanaan ini. Harga beli referensi bertanggal boleh mendukung estimasi belanja, bukan HPP. Stok, penjualan, Pipeline, Min Stock hasil hitung, dan rekomendasi Qty bukan input bebas identitas produk. Target Manual Min Stock berada di Master Group per cabang untuk anggota Group; untuk SKU Non-Group ada konfigurasi per SKU per cabang yang terpisah dari identitas barang (NGR-02). Kategori/brand yang tidak diketahui ditandai review, bukan diisi dengan asumsi.

### 3.2 Kode dan referensi eksternal

Satu SKU dapat memiliki banyak kode; satu nilai kode eksternal dapat terkait beberapa kandidat. Referensi memuat tipe (mis. MPN/OEM-style, barcode, kode Supplier, legacy), nilai asli termasuk nol awal, sumber/konteks, item atau paket yang dirujuk, bukti dan status review. Tipe/enum persis belum final. Jangan auto-merge atau auto-pick saat kode ambigu. Kode OEM tidak membuktikan keaslian maupun fitment. Kode Supplier yang dikelola dalam relasi Supplier tidak perlu dibuat sumber kebenaran kedua. SKU berbeda dari serial unit fisik.

### 3.3 Compatible

Device Brand dan Device Model bukan merek sparepart. Device Brand berasal dari relasi Device Model ke Master Brand; pada form Compatible, Brand hanya filter model, bukan pembatasan satu merek untuk satu SKU. Model yang sudah dipilih harus tetap tersimpan ketika filter Brand berubah. Satu SKU dapat memiliki Compatible lintas Brand jika bukti mendukung (BRD-07). Setiap relasi produk-model dapat memuat model number, region/revisi yang material, makna klaim (terverifikasi, belum terverifikasi, bersyarat, diketahui tidak kompatibel), bukti/sumber, batasan, catatan dan histori review. Makna status C-S; enum dan bentuk input P. Produk universal yang tidak perlu fitment boleh tanpa model. Nama barang/Group atau klaim Supplier tidak otomatis menjadi bukti fitment. Filter kategori + Compatible dapat menemukan SKU dengan nama atau Group berbeda. Untuk kelayakan otomatis substitusi, gunakan fitment yang sah dan kondisi yang terpenuhi, bukan sekadar kecocokan teks.

### 3.4 Supplier, satuan dan kemasan

Supplier opsional saat membuat produk; relasi dapat banyak arah. Referensi per Supplier dapat memuat nama/kode produk Supplier, satuan/isi kemasan, sumber bukti; MOQ, kelipatan pesan, lead time dan harga penawaran merupakan informasi komersial terpisah. Tidak otomatis memilih default Supplier. Barang 1 box = 10 pcs, kebutuhan 7 pcs tetap 7 pcs; keputusan membeli kelipatan kemasan tidak mengubah kebutuhan awal. Jangan memaksa pecahan pada unit indivisible. Satuan alternatif tidak mengubah base UoM tanpa konversi valid. Perubahan material harus menjaga histori; mekanisme rinci belum diputuskan.

## 4. Relasi dan master data

| Relasi | Cardinality semantik | Aturan |
|---|---|---|
| Kategori → Produk | 1:N | Produk memiliki 1 kategori utama; jenis/fungsi, bukan model/merek/grade/movement. Hierarki maksimal dua tingkat (C-L), lihat §4.2. |
| Group → Produk | 1:N | Produk 0..1 Group aktif; Group dapat mempunyai banyak SKU; Group kosong perlu review operasional. |
| Produk ↔ Device Model | N:M | Produk universal boleh tanpa Compatible; setiap relasi menyimpan bukti, batasan/revisi jika relevan, status klaim. |
| Master Brand → Device Model | 1:N (rancangan) | Model merujuk merek dengan konteks Device Brand; peran berbeda dari merek sparepart. Model/revisi/region dibedakan jika material. |
| Master Brand → Produk Fisik | 1:N; produk 0..1 Brand utama (C-L) | Konteks Product Brand; bukan diturunkan dari Compatible, Supplier atau kategori. |
| Master Brand ↔ Category | N:M (C-L) | Hybrid, soft filter; bukan bagian hierarki kategori, bukan bukti fitment. |
| Master Brand → Alias | 1:N (rancangan) | Nama alternatif pencarian, tidak mengubah identitas. |
| Group ↔ Required Device Model | N:M konseptual | Group 0..N perangkat yang harus didukung semua anggota; 0 jika fitment tidak relevan. |
| Group sumber → Group tujuan | N:M terarah | Substitusi bukan keanggotaan; wajib disetujui dan divalidasi pada SKU; tidak otomatis transitif. |
| Group ↔ Cabang | N:M konseptual | Konfigurasi Manual Min Stock per cabang; mode Auto/Manual di Master Group; scope parameter Auto belum final. |
| Produk → Grade | 0..1 (C-L) | Klasifikasi internal opsional; definisi/validasi kamus P. |
| Produk ↔ nilai Variant | N:M (C-L) | 0..N per SKU, maksimal satu per tipe; tidak menghasilkan SKU otomatis. |
| Tipe Variant → nilai Variant | 1:N (C-L) | Setiap nilai punya satu tipe; nilai yang sama secara teks pada tipe berbeda tidak otomatis sama. |
| Produk → Referensi kode | 1:N | Kode eksternal dapat ambigu, tidak otomatis merge/pick. |
| Produk ↔ Supplier | N:M opsional | Sumber/kode supplier, bila memang dibutuhkan untuk rencana. |
| Produk → UoM dasar | N:1 | Satu satuan dasar per SKU tracked; konversi item-specific bila diperlukan. |
| Produk Non-Group ↔ Cabang | N:M konseptual | Mode dan target Manual/Auto per SKU/cabang; tidak aktif sebagai kebutuhan mandiri ketika SKU menjadi anggota Group (NGR-02/03). |
| Produk ↔ Cabang/Stock Place | N:M melalui fakta stok | Fakta stok per lokasi, bukan saldo per Group; jangan hard-code satu cabang satu gudang. |
| Produk → fakta penjualan | 1:N | Per periode/cabang; agregasi berdasarkan SKU, bukan nama atau Compatible. |
| Rencana → baris rencana | 1:N usulan | SKU yang dipilih, Qty, asal kebutuhan Group atau SKU mandiri, cabang, periode, basis analisis; provenance lintas Group. |

Usulan form Master Group: nama, kategori, Required Compatible (multi), daftar anggota (kandidat terfilter, konfirmasi eksplisit), kriteria bisnis yang membedakan Group, mode Min Stock, target manual per cabang, relasi substitusi terarah yang disetujui. Lead Time diperlukan untuk Auto; sumber efektif mengikuti §7.6. Safety Days ditunda; nilai efektif nol berlaku pada baseline awal (LT-03, §7.8). Scope cabang/tujuan masih P. Group tidak otomatis mewariskan Compatible pada SKU, tidak otomatis mengubah nama atau stok. Perubahan kategori/Compatible yang membuat anggota tidak lagi eligible harus ditandai review (P). Gunakan histori perubahan ringan agar hasil analisis lama dapat dijelaskan; mekanisme audit dan otorisasi belum final.

Relasi Compatible mengikuti Q-PDM-13–16: bukti terverifikasi, klaim belum terverifikasi, bersyarat, diketahui tidak kompatibel harus dibedakan. Enum final belum dipilih. Klaim supplier atau kesamaan nama bukan bukti otomatis. Pencarian Daftar Item: filter kategori + Device Model, keyword Full Name/Display Name/SKU/kode/alias/Device Model; tidak dibatasi Group. Untuk kebutuhan substitusi otomatis gunakan hanya kelayakan yang telah disetujui dan kondisi fitment terpenuhi.

### 4.1 Master Brand — identitas, peran dan relasi kategori

#### 4.1.1 Semantik

Satu identitas Brand dapat digunakan pada Device Model dan/atau Produk Fisik. Konteks penggunaan adalah kelayakan referensi untuk pemilihan baru, bukan bukti adanya model atau produk aktual. Tidak perlu membuat dua master Samsung untuk peran perangkat dan barang apabila merujuk identitas merek yang sama. Merek produk tidak diturunkan dari merek perangkat yang kompatibel. Merek bukan Manufacturer, Brand Owner atau Supplier; data tersebut dapat berbeda dan tidak wajib dikembangkan menjadi master tambahan untuk scope ini.

```
Master Brand
  ├── konteks Device Brand → Device Model (1:N)
  │                          ↕ Compatible (N:M)
  ├── konteks Product Brand → Produk Fisik (1:N; SKU 0..1 Brand utama)
  └── relasi Category (N:M; bantuan pemilihan)
Produk Fisik → Category utama (1), Group aktif (0..1)
```

Relasi di atas konseptual, bukan penetapan tabel database. Device Model memiliki satu Brand sebagai baseline rancangan; rincian identitas model/alias/revisi tetap mengikuti fitment yang sah. Brand Produk tanpa model Compatible diperbolehkan. Tidak ada kewajiban membuat model untuk setiap produk bermerek.

#### 4.1.2 Field dan form Master Brand (rancangan P)

| Field | Input | Ketentuan |
|---|---|---|
| Brand ID | Otomatis, stabil | Tidak bergantung pada ejaan nama; format teknis belum diputuskan. |
| Nama Brand | Teks wajib | Nama utama; deteksi kandidat duplikat. |
| Alias | Multi-value opsional | Nama lama/alternatif untuk pencarian. |
| Device Brand | Pilihan independen | Kelayakan konteks perangkat. |
| Product Brand | Pilihan independen | Kelayakan konteks barang fisik; boleh bersamaan dengan Device Brand. |
| Category terkait | Multi-select opsional | Konfigurasi eksplisit untuk bantuan pemilihan Product Brand. Penggunaan aktual ditampilkan terpisah atau dengan asal hubungan. |
| Status aktif | Default aktif (P) | Kelayakan pemilihan baru, bukan penghapusan histori. |
| Catatan | Opsional | Konteks atau penjelasan bila diperlukan. |

Logo, website, negara asal, struktur perusahaan induk dan Brand Owner tidak wajib; tidak menjadi scope fitur tambahan. Field dan jenis kontrol di atas adalah rancangan, bukan schema final. Apakah Brand draft tanpa konteks boleh disimpan, aturan keunikan persis dan otorisasi perubahan belum ditetapkan. Jumlah Category, Device Model dan SKU adalah data turunan, bukan input manual.

Rancangan Daftar Brand: pencarian nama/alias; kolom Brand, Device Brand, Product Brand, jumlah kategori, jumlah Device Model/SKU jika diperlukan, status dan akses detail. Detail menampilkan konteks, hubungan kategori eksplisit, penggunaan aktual dan catatan. Susunan kolom, layout dan pola navigasi belum dikunci.

#### 4.1.3 Hubungan Brand–Category Hybrid (C-L)

Dua sumber informasi tetap dapat dibedakan: (a) hubungan kategori yang ditambahkan secara eksplisit; (b) penggunaan aktual yang diturunkan dari produk yang valid. Sebuah pasangan Brand–Category dapat memiliki keduanya. Jangan menganggap penggunaan aktual sebagai persetujuan seluruh lini produk merek; data yang ambigu atau belum valid perlu review. Jangan membuat Brand baru atau duplikat hubungan hanya karena kategori baru muncul. Penghapusan hubungan eksplisit tidak menghapus penggunaan aktual atau SKU yang sudah terkait. Jika produk dipindahkan kategori, informasi penggunaan aktual mengikuti data produk yang sah; hubungan eksplisit tidak otomatis dihapus. Kategori induk tidak otomatis mewariskan relasi Brand kepada semua kategori anak. Mekanisme penyimpanan, status review, dan aturan hitungan kategori pada tabel masih P.

Contoh konfigurasi hipotetis (bukan fakta lini produk aktual):

| Brand | Device Brand | Product Brand | Category terkait / penggunaan aktual |
|---|---|---|---|
| Samsung | Ya | Ya | HP, LCD, Baterai, Charger |
| Vivo | Ya | Ya | HP, LCD, Charger |
| Meeto | Tidak | Ya | LCD |
| Mechanic | Tidak | Ya | Flux, Alat Kerja |
| Relife | Tidak | Ya | LCD, Flux, Alat Kerja |

#### 4.1.4 Perilaku form Produk Fisik dan filter

1. Pilih Category utama. Brand Produk menawarkan Brand berkonteks Product Brand yang relevan berdasarkan hubungan kategori eksplisit atau penggunaan aktual yang valid; utamakan kandidat relevan, jangan memblokir merek eligible lainnya.
2. Sediakan pencarian nama/alias dan akses Brand lainnya (soft filter). Jika Brand belum terkait kategori, minta review kesesuaian sebelum menyimpan. Jangan otomatis membuat merek baru atau menyatakan hubungan eksplisit disetujui. Setelah penggunaan produk valid, hubungan penggunaan aktual dapat terlihat.
3. Produk yang benar-benar tanpa merek boleh tidak memiliki Brand; kondisi merek belum diketahui harus dibedakan dari tanpa merek. Jangan menggunakan nama Brand fiktif sebagai pengganti identitas yang belum diketahui. Cara representasi unknown/unbranded masih P.
4. Compatible adalah multi-select Device Model. Filter Device Brand memudahkan pencarian, tidak membatasi seluruh pilihan pada satu Brand dan tidak menghapus pilihan terdahulu. Device Brand ditampilkan dari model yang dipilih, tidak diisi ulang sebagai merek produk. Model lintas Brand/revisi hanya sah bila bukti fitment mendukung. Jangan menyamakan merek dengan keaslian, kompatibilitas atau interchangeability.
5. Perubahan kategori tidak otomatis menghapus Product Brand yang telah dipilih; tampilkan ketidaksesuaian atau hubungan baru untuk review. Penonaktifan Brand/konteks tidak memutus relasi lama; review model/produk yang terdampak sebelum perubahan material. Penyelesaian detail aksi dan izin tetap P.
6. Daftar Item dan Rencana Pembelian memakai Brand Produk dari data SKU aktual. Filter Compatible independen dari Brand Produk, kategori tetap terpisah. Konfigurasi Brand–Category tidak boleh menyembunyikan SKU yang sudah ada. Brand–Category, peran Brand dan perubahan nama Brand tidak otomatis mengubah SKU, Group, Min Stock atau rekomendasi pembelian.

| Nama barang ilustratif | Brand Produk | Compatible / Device Brand |
|---|---|---|
| LCD Vivo Y22 Meeto | Meeto | Vivo Y22 |
| LCD Samsung A12 Relife | Relife | Samsung Galaxy A12 |
| Kabel USB-C Merek Alfa | Merek Alfa | Tidak perlu model jika universal |
| Baterai Kode ABC Merek Alfa | Merek Alfa | Vivo Model A, Oppo Model B, Realme Model C (hipotetis) |
| HP Samsung Galaxy A55 | Samsung | Model perangkat utuh bukan relasi fitment sparepart; jangan otomatis membuat Compatible. |

Contoh di atas bukan bukti kompatibilitas, keaslian, merek aktual produk atau spesifikasi. OGS/LF/Meeto pada contoh Group sebelumnya tetap pembeda ilustratif; kamus Brand/Grade/Variant belum final.

#### 4.1.5 Validasi, edge case dan kriteria penerimaan konseptual

| Kasus | Hasil yang diharapkan |
|---|---|
| Samsung, SAMSUNG, samsung | Deteksi kandidat duplikat; gunakan satu identitas jika memang merek yang sama. |
| Dua merek berbeda bernama sama | Review bukti identitas, jangan auto-merge. |
| Nama Brand berubah | Brand ID dan relasi tetap; nama lama dapat menjadi alias. |
| Brand baru belum punya model/SKU | Dapat dibuat untuk konteks yang diperlukan sebelum penggunaan aktual. |
| Brand memiliki dua konteks | Dapat dipilih untuk model dan produk sesuai perannya tanpa duplikasi master. |
| Brand belum terkait kategori Baterai | Brand Product yang eligible tetap dapat dipilih setelah review; tidak membuat Brand duplikat. |
| Kategori produk berubah / relasi kategori dihapus | Relasi Brand pada produk tidak hilang; review relevansi dan penggunaan aktual. |
| Brand atau konteks dinonaktifkan | Tidak digunakan untuk pemilihan baru pada konteks terdampak; histori dan referensi lama dipertahankan, review dependensi. |
| Pengguna mengganti filter Device Brand | Model yang telah dipilih tetap ada; penambahan model baru tidak mengubah Brand Produk. |
| Produk tanpa merek / merek tidak diketahui | Dua kondisi berbeda; tidak menebak merek dari nama perangkat. |
| Brand sama, beberapa Supplier | Identitas Brand tetap satu; Supplier dan referensi komersial terpisah. |
| Klaim ORI / Brand sama dengan perangkat | Bukan bukti keaslian atau kompatibilitas. |
| Co-branding | Baseline satu Brand utama; relasi multi-brand belum menjadi kebutuhan yang disetujui. |

Tidak diperlukan hierarchy Brand/Sub-brand kompleks untuk baseline. Aturan merge, otorisasi, enum status, validasi teknis dan desain visual belum final. Skenario di atas adalah kriteria desain, bukan bukti pengujian sistem.

### 4.2 Master Category — hierarki dua tingkat

Scope fisik sudah tersirat pada katalog; tidak membuat node Barang/Fisik. Root adalah kategori bisnis, anak kategori jenis/fungsi. Maksimal dua tingkat, bukan tepat dua tingkat. Satu produk memiliki satu kategori langsung; path diperoleh dari parent, bukan banyak assignment. Category ID stabil, parent opsional, nama wajib; status aktif, deskripsi dan alias opsional merupakan rancangan field P. Tipe fisik implisit, tidak menambah pengaturan Jasa.

| Parent (contoh P) | Child (contoh P) |
|---|---|
| Sparepart | LCD, Baterai, Konektor, Flex Cable, Board, IC, Kamera, Speaker, Housing |
| Alat Service | Solder, Blower, Power Supply, Mikroskop, Multimeter, Obeng |
| Bahan Habis Pakai | Flux, Lem, Timah Solder, Cairan Pembersih, Tape |
| Aksesori | Charger, Kabel Data, Holder, Case, Tempered Glass, Power Bank |
| Perangkat | Smartphone, Tablet, Laptop |

Taxonomy di atas bukan daftar wajib atau mapping final. Contoh legacy Sparepart/Alat Service berasal dari catatan screenshot di Product & Catalog v0.9, bukan inspeksi gambar asli pada checkpoint ini. Power Supply dan Bahan Habis Pakai adalah contoh desain baru. OLED/INCELL dan Fullset/Only dapat menjadi kandidat nilai Variant sederhana; Original/Aftermarket dapat menjadi klasifikasi Grade internal bila relevan dan valid, bukan kategori tambahan. Kamus Grade/Variant dan penetapan OGS/LF belum final. Brand/Compatible/Group tetap independen. Produk LCD cukup merujuk LCD; path Sparepart → LCD diturunkan. Filter induk mencakup anak, tanpa menggandakan produk. Parent langsung dapat dipakai sementara jika klasifikasi lebih spesifik belum terbukti (P; tandai review).

Validasi konseptual: cegah self-parent, cycle, tingkat ketiga, dan parent ganda. Perpindahan kategori mempertahankan ID dan relasi produk; review dampak terhadap Group, Brand–Category dan Movement. Nonaktifkan tanpa menghilangkan histori. Battery/Baterai adalah kandidat alias, bukan auto-merge. Pewarisan threshold Movement tidak berarti pewarisan Brand–Category atau Compatible. Field dan UX detail belum final.

### 4.3 Master Grade dan Variant sederhana (C-L prinsip, P kamus dan layout)

Grade adalah label klasifikasi internal opsional (0..1 per SKU). Contoh kandidat: Original, OEM, Aftermarket, KW, Premium, Standard. Asal/klaim keaslian dan kualitas bukan satu dimensi ilmiah; untuk baseline ini tidak perlu memecahnya menjadi banyak field, tetapi definisikan arti internal dan jangan menyamakan label dengan bukti asli, kualitas atau provenance. Tidak diketahui boleh kosong, tidak ditebak. Field master yang disarankan P: nama, kode bila perlu, definisi/deskripsi, kategori relevan opsional, urutan jika bermakna, status. Tidak perlu Grade untuk semua barang. Kamus contoh bukan persetujuan label aktual.

Variant menyatakan pembeda barang yang nyata dengan tipe dan nilai sederhana. Satu SKU dapat memiliki beberapa nilai dari tipe berbeda, bukan beberapa SKU otomatis. Tipe memiliki banyak nilai; nilai merujuk satu tipe. Contoh P:

| Tipe Variant | Contoh nilai | Contoh kategori |
|---|---|---|
| Warna | Black, White | Housing, LCD |
| Konfigurasi | Fullset, Only, With Frame | LCD; definisikan makna agar tidak tercampur |
| Teknologi | OLED, INCELL | LCD/Display; hanya jika diketahui |
| Panjang | 1 Meter, 2 Meter | Kabel Data |
| Kapasitas | 3000 mAh, High Capacity | Baterai; bukan hasil pengukuran otomatis |
| Daya/Spesifikasi | 60 W, 30 V 5 A | Solder, Power Supply |
| Ukuran | 10 ml, 20 ml | Flux |

Kamus/tipe aktual, urutan tipe, hubungan kategori untuk soft filter dan layout pengelolaan P; jangan memaksa konfigurasi kategori atau spesifikasi teknis lengkap sebelum membuat barang. Jangan mengisi nilai pertama secara otomatis sebagai fakta. Deskripsi opsional cukup untuk informasi tambahan. Tidak ada Master Atribut dinamis, typed numeric/unit/boolean, attribute template/requiredness per kategori atau generator kombinasi SKU pada baseline. Usulan sebelumnya superseded (ATR-01R). OGS sebagai istilah teknis dapat berarti konstruksi touch; OGS/LF dalam contoh historis hanya pembeda ilustratif, jangan otomatis dianggap Brand/Grade/Variant tanpa bukti.

Barang yang benar-benar berbeda secara material (warna, kapasitas, konfigurasi, kualitas, fungsi atau stok yang perlu dipisah) memiliki SKU berbeda. Koreksi typo, tambahan Compatible atau supplier barang identik bukan alasan otomatis membuat SKU. Grade/Variant berbeda dapat satu Group jika memenuhi seluruh Required Compatible dan kriteria bisnis; jangan otomatis menyamakan interchangeability atau menganggap Grade lebih tinggi dapat selalu menggantikan yang rendah. Kelayakan Group tetap dikonfirmasi pengguna dan tidak mengubah Q-PDM-GRP-01–12.

## 5. Penamaan dan simulasi produk

### 5.1 Contoh relasi produk dan Group

| SKU simulasi | Nama produk | Kategori | Compatible | Group aktif |
|---|---|---|---|---|
| LCD-001 | LCD Vivo Y21/Y22 OGS | LCD | Y21, Y22 | A — LCD Vivo Y21/Y22 |
| LCD-002 | LCD Vivo Y21/Y22 LF | LCD | Y21, Y22 | A — LCD Vivo Y21/Y22 |
| LCD-003 | LCD Vivo Y22 Meeto | LCD | Y22 | B — LCD Vivo Y22 |

Filter LCD + Y22 menemukan ketiganya; filter LCD + Y21 hanya OGS dan LF. Group A mensyaratkan Y21 dan Y22, maka Meeto tidak layak. OGS dan LF secara teknis layak memenuhi persyaratan Group B, tetapi tidak menjadi anggota kedua Group. Substitusi A → B hanya jika diterima secara bisnis; arah balik tidak memenuhi Y21. OGS/LF/Meeto digunakan sebagai pembeda ilustratif, bukan keputusan klasifikasi Brand/Grade/Variant.

### 5.2 Prinsip penamaan (NAM-01R/02R/03 C-L)

Satu pola dasar yang konsisten, bukan template per kategori atau generator yang dapat diprogram pengguna:

**Full Name = Category paling spesifik + kode bawaan utama + seluruh Compatible Device Model terverifikasi yang relevan + Variant 1–N + Brand Produk + Grade.**

Komponen kosong/tidak relevan dilewati. Kategori induk tidak diperlukan. Kode bawaan merujuk kode/model barang yang berguna dan telah diperiksa, bukan SKU internal atau semua kode Supplier. Jika banyak kode relevan, pemilihan kode utama adalah rancangan P; simpan semua referensi sah pada relasinya. Full Name boleh panjang; tidak boleh kehilangan data karena batas tampilan. Kompresi model dengan garis miring boleh sebagai penulisan, jika tidak ambigu dan tetap mewakili semua model terverifikasi; data model individual tetap tersimpan. Jangan memasukkan klaim belum terverifikasi, incompatible atau fitment bersyarat tanpa kualifikasi yang sah; informasi bersyarat tetap tersedia di relasi, bukan klaim umum pada nama.

Field umum diisi dulu (Category, kode jika tersedia, Compatible jika relevan, Variant, Brand, Grade), kemudian sistem memberi saran dua nama. Bukan wizard wajib. Saat membuat produk, saran dapat mengikuti data sampai user mengedit; tiap nama diedit independen. Perubahan input memperbarui saran, bukan menimpa edit manual; tampilkan aksi kembali ke saran. Pada edit produk tersimpan/perubahan master/fitment, rekomendasi P: tampilkan perbedaan dan kebutuhan review, jangan rename massal atau otomatis mengubah nama tersimpan. User tetap mengontrol nama yang disimpan. Layout dan mekanisme status edit P.

Jangan memasukkan Supplier, lokasi, harga, HPP, stok, Movement atau tahun pembelian ke nama hanya karena datanya tersedia. Grade/Brand tidak membuktikan keaslian. Jangan mengklaim Original/ORI/genuine tanpa bukti. Nama bukan sumber kebenaran fitment atau identitas SKU; relasi terstruktur tetap otoritatif. Nama Group mendeskripsikan kebutuhan bersama dan tidak mengikuti rename SKU otomatis.

### 5.3 Display Name dan barang tanpa Compatible (C-L dua nama; P rincian saran)

Display Name bertujuan keterbacaan operasional, bukan potongan karakter dari Full Name. Gunakan urutan dasar yang sama, prioritaskan Category, kode bawaan bila berguna, model/keluarga perangkat yang membantu identifikasi, Variant material, Brand Produk dan Grade relevan. Nama lengkap dan display boleh identik. Jangan membuang pembeda yang membuat dua SKU sulit dibedakan. Bila nama bertabrakan, tampilkan SKU dan kandidat ambigu untuk review, bukan merge otomatis.

**Rekomendasi P untuk Device Brand (pertanyaan terakhir user, bukan persetujuan tambahan):** tidak wajib mencantumkan seluruh merek perangkat. Bila kode bawaan telah cukup mengenali barang, Compatible dapat dilewati. Bila tidak ada kode, prioritaskan model/keluarga yang benar-benar terkait dan, bila masih ringkas, keterwakilan lintas Device Brand; jangan hanya menuliskan merek seolah mendukung seluruh perangkat. Bila terlalu panjang, ringkas dengan model representatif (atau penanda dkk./akses detail), jangan memilih model yang tidak ada di relasi. Pemilihan model representatif, urutan, separator dan batas panjang visual belum final; user dapat mengedit. Tidak perlu selector mode nama yang kompleks. Jika ringkasan menghilangkan pembeda material, pertahankan pembeda atau tunjukkan SKU/metadata tambahan. Full Name dan seluruh relasi tetap tersedia dan searchable. Tidak ada jumlah Brand/model minimum yang wajib.

**Barang tanpa Compatible:** lewati komponen Compatible, jangan menambah Device Model palsu atau teks N/A/Tanpa Compatible/Universal sebagai fallback. Tanpa fitment tidak otomatis berarti universal. Alat service, bahan habis pakai dan barang universal yang memang tidak memerlukan model tetap menggunakan pola dasar. Kode/model produk sendiri (mis. solder 936) berbeda dari model perangkat yang didukung; perangkat utuh tidak dibuat kompatibel dengan dirinya. Gunakan model barang sendiri sebagai kode/model pembeda bila sah (rincian representasi P), bukan relasi fitment. Bila informasi belum lengkap, jangan mengarang kode, kapasitas, grade atau merek.

| Category | Full Name (contoh) | Display Name (contoh P) |
|---|---|---|
| Baterai | Baterai BM47 Xiaomi Redmi 3/4/5 Poco X3/X4/X5 3000 mAh LF OEM | Baterai BM47 3000 mAh LF OEM |
| LCD | LCD Oppo A1/A2/A3 Realme 1/2/3 Fullset Black Meeto | LCD Oppo A1/A2/A3 Realme 1/2/3 Fullset Black Meeto |
| LCD | LCD Vivo Y21/Y22/Y15 Oppo A1/A2/A3 Realme 1/2/3 Fullset Black Meeto | LCD Vivo Y21/Y22 dkk. Fullset Black Meeto |
| Housing | Housing Vivo Y22 Black | Housing Vivo Y22 Black |
| Pinset | Pinset ESD-11 Lurus Merek Alfa | Pinset ESD-11 Lurus Merek Alfa |
| Solder | Solder 936 60 W Mechanic | Solder 936 60 W Mechanic |
| Power Supply | Power Supply PS-305 30 V 5 A Merek Beta | Power Supply PS-305 30 V 5 A Merek Beta |
| Obeng | Obeng T5 | Obeng T5 |
| Flux | Flux 10 ml Relife | Flux 10 ml Relife |
| Mikroskop | Mikroskop | Mikroskop (jika tidak ambigu; review bila ada beberapa SKU) |

Contoh hipotetis, bukan verifikasi fitment, kode, merk, kapasitas atau Grade; contoh BM47/OEM dan OGS/LF tidak menjadi fakta produk. LCD adalah istilah operasional ilustratif, hindari klaim teknis yang keliru jika taxonomy memakai Display.

### 5.4 Full Name, Display Name, Group Name, kode dan pencarian

| Data | Contoh | Fungsi |
|---|---|---|
| Full Name | LCD Vivo Y21/Y22 Fullset Black Meeto | Nama lengkap SKU, dapat diedit |
| Display Name | LCD Vivo Y21/Y22 Fullset Black Meeto | Nama operasional ringkas, dapat diedit independen |
| Nama Group | LCD Vivo Y21/Y22 | Kebutuhan agregat, bukan identitas SKU |
| SKU | PRD-000101 | Kode internal unik dan stabil |
| Kode Supplier A | A-Y22-FS-01 | Referensi kontekstual Supplier A |
| Kode Supplier B | B-7851 | Referensi kontekstual Supplier B |
| Alias | LCD V Y22 FS | Pencarian, bukan bukti identitas |

SKU-01:A: jangan membuat kode bergantung pada kategori, brand, lokasi, Group atau atribut yang dapat berubah. PRD-000101 hanya ilustrasi, bukan format wajib. Kode lama valid dipertahankan. Stable ID dan SKU dipisahkan secara semantik; koreksi nama tidak mengubah ID/SKU. Perubahan kode yang diperlukan terkontrol dengan lineage; cakupan uniqueness teknis, format dan penomoran P. Barang identik dari dua Supplier tidak dibuat dua SKU; kode sama bukan bukti identitas.

SRC-01:A: pencarian produk mencakup Full Name, Display Name, SKU, kode referensi, alias dan Device Model terkait. Contoh mencari LCD Vivo Y22 menemukan SKU yang hanya menyebut Y21 di Display Name jika relasi Y22 ada; status/batasan fitment tetap dibedakan, bukan bukti otomatis. Filter Category + Compatible independen dari Group. Teknik normalisasi, ranking, fuzzy matching dan scope search tabel Group masih P. Jangan menghitung penjualan/stock per hasil nama atau model, tetap SKU.

Daftar Produk, Detail Group per SKU dan daftar rencana memakai Display Name, Full Name tersedia di detail; bila Display Name kosong gunakan Full Name sebagai fallback (P mekanisme penyajian). Nama lengkap dan tampilan tersedia untuk keluaran yang membutuhkan nama (mis. ekspor bila ada), tanpa membuat fitur ekspor baru sebagai kewajiban. Jangan menambah kedua kolom nama default secara otomatis. Detail produk dapat memperlihatkan keduanya dan daftar Compatible. Nama yang tidak konsisten dengan data terstruktur, perubahan model atau nama ambigu perlu review (P visual). Tidak ada batas karakter tersimpan yang ditetapkan; batas tampilan tidak boleh memotong data permanen. Tidak ada template nama per halaman.

## 6. Fakta yang diperlukan untuk analisis

Produk/SKU, kategori, Group dan Compatible; Brand Produk bila tersedia sebagai pembeda dan filter SKU, bukan parameter formula Min Stock; cabang dan pemetaan Stock Place yang sah; stok per SKU/lokasi dengan waktu dan satuan; penjualan per SKU/cabang/periode dengan cakupan yang jelas; parameter Min Stock. Cart aktif, outstanding confirmed incoming, komitmen stok, harga referensi, histori ketersediaan dan fakta cakupan pemenuhan hanya digunakan jika tersedia dan sah. Unknown bukan nol; jangan mengarang permintaan per perangkat berdasarkan Compatible atau membuat stok Group baru. Tidak menetapkan metode perolehan data.

## 7. Perhitungan Rencana Pembelian

### 7.1 Baseline sumber Planning v0.3

LC-PUR-PLN-08/09/18/19/20/23/24/31/34/35: mode Manual dan Auto; hari kalender; Lead Time + Safety Days; Auto dibulatkan ke atas per SKU/cabang sebelum agregasi; Manual per Group/cabang dan proporsi penjualan SKU; Auto 0 bila benar-benar tanpa histori pada periode yang tercakup; kebutuhan dalam base unit bukan MOQ/pack.

```
AverageDailySalesSKU = TotalSalesSKU / CalendarDays
AutomaticMinSKU = CEIL(AverageDailySalesSKU * (LeadTimeDays + SafetyDays))
AutomaticMinGroup = SUM(AutomaticMinSKU anggota)
ManualTargetSKU = ManualMinGroup * SalesSKU / TotalSalesGroup
Pipeline = Cart + OutstandingConfirmedIncoming
EstimasiStok = StokSaatIni + Pipeline
AutoQty sumber = MAX(0, MinStock - EstimasiStok)
```

Sumber asli menghitung kebutuhan per SKU per cabang. Rumus di atas adalah referensi sumber, bukan Auto Qty efektif Group. Baseline lokal LT-03 menggunakan Safety Days 0; aturan efektif §7.2, §7.4 dan §7.9 mengungguli AutoQty sumber untuk rekomendasi Group-first. Cart berarti daftar rencana aktif. Rencana bukan pesanan supplier, bukan stok dan bukan jaminan penerimaan. Hindari memasukkan seluruh daftar rencana historis ke Pipeline. Jika fakta confirmed incoming tidak tersedia, jangan menampilkan 0 sebagai fakta. Mekanisme transaksi lanjutan di luar scope.

### 7.2 Group-first dan substitusi (kebijakan C-L; formula konseptual)

1. Hitung target komposisi setiap SKU dari histori penjualan; hitung Min Group dari Auto atau input Manual per cabang.
2. Tentukan stok layak dan proyeksi supply yang sah dengan satuan sama; hitung gap total Group, bukan jumlah semua gap positif SKU. Ketidakseimbangan SKU tetap terlihat.
3. Surplus stok aktual Group sumber = MAX(0, stok aktual layak - target Group sumber), dengan komitmen lain diperhitungkan sekali, bukan dikurangi dua kali. Pipeline tidak menjadi surplus otomatis.
4. Alokasikan hanya surplus eligible ke Group tujuan melalui relasi substitusi yang disetujui; kebutuhan sumber dilindungi; kapasitas SKU terbatas; kebutuhan tujuan dibatasi gap; satu unit tidak boleh dipakai dua kali. Evaluasi semua kebutuhan terkait dan prioritas yang disetujui. Tidak otomatis mengikuti relasi transitif. Alokasi ini analitis, bukan reserve/posting.
5. Kebutuhan tersisa Group menjadi batas rekomendasi normal; prioritaskan SKU sendiri yang kekurangan komposisi. SKU lintas Group boleh dipilih user secara eksplisit. Qty manual boleh melebihi rekomendasi jika disengaja dan terlihat alasannya.
6. Simpan asal kebutuhan (Group/cabang) dan SKU pemenuh, kuantitas serta basis analisis. Jika rencana aktif memang mengurangi kebutuhan tindakan baru, atribusikan eksklusif ke kebutuhan tujuan, bukan juga kebutuhan Group asal SKU. Jangan menyamakan rencana dengan confirmed incoming. Re-evaluasi berdasarkan snapshot baru; rencana lama jangan dianggap masih aktif tanpa status yang jelas.
7. Tampilan membedakan stok aktual, estimasi, cakupan substitusi, gap stok, dan kebutuhan tindakan baru. Istilah Cakupan Substitusi tidak identik dengan Fulfillment Coverage pada baseline Planning (LC-PUR-PLN-43–46/48R). PLN-01 mengesahkan semantik cakupan eksklusif (§7.9); mekanisme lifecycle rinci dan integrasi data eksternal masih P/U, bukan rumus universal yang mengabaikan provenance.

### 7.3 Simulasi dasar

Periode 30 hari, Lead Time 7, Safety Days 3. Penjualan OGS 9 → target 3; LF 6 → 2; Meeto 3 → 1. Group A target 5; B target 1; total unik 6.

| Stok A | Stok B | Gap A | Gap B | Surplus A yang dialokasikan ke B | Rekomendasi total |
|---:|---:|---:|---:|---:|---:|
| 7 | 0 | 0 | 1 | 1 | 0 |
| 6 | 0 | 0 | 1 | 1 | 0 |
| 5 | 0 | 0 | 1 | 0 | 1 |
| 4 | 0 | 1 | 1 | 0 | 2 |
| 3 | 3 | 2 | 0 | 0 | 2 |
| 2 | 8 | 3 | 0 | 0 | 3 |
| 5 | 1 | 0 | 0 | 0 | 0 |
| 0 | 10 | 5 | 0 | 0 | 5 |

Asumsi stok layak, sama cabang, tanpa Pipeline/komitmen, A → B disetujui; B → A tidak boleh. Jika target Manual A=3 dan B=3 dan stok A=3, masih kurang 3 karena target independen. Tidak perlu menetapkan target B tambahan jika tujuan bisnis sebenarnya hanya cakupan tiga unit universal. Stok compatible Y22 = stok A+B tetapi angka ini bukan saldo B atau tambahan stok fisik.

Group-first: A target OGS 3, LF 2; stok OGS 0 LF 5 → Auto Qty Group 0, tampilkan komposisi timpang. Stok OGS 0 LF 4 → gap 1, rekomendasi OGS 1. Bila merek benar-benar wajib tersedia independen, review Group. Histori penjualan tidak membuktikan preferensi pelanggan atau permintaan per model.

Multi-Group allocation: A surplus 3 dapat ke C atau D, B surplus 2 hanya ke C; C dan D masing-masing gap 3. A→D 3 dan B→C 2 menyisakan 1. A→C 3 saja menyisakan 3 walau B masih surplus. Algoritma final (mis. maximum flow dengan prioritas) belum ditetapkan; tidak perlu solver bila kasus operasional tidak membutuhkannya. Prioritas risiko dan kebutuhan kuantitas berbeda; P1/P2/P3/Monitor dari Planning merupakan referensi, aturan efektif PRI-01 ada di §8.3.

Lintas Group planned purchase: A target 5 stok 4, B target 3 stok 0, rencana OGS 3 untuk B → gap fisik A 1 B 3; jika rencana aktif diperhitungkan sebagai tindakan yang sudah direncanakan, kebutuhan tindakan baru A 1 B 0. Tidak boleh mengklaim A cukup dari tiga unit yang sama. Bila daftar dibatalkan, kebutuhan B kembali terbuka sesuai analisis terbaru. Kondisi stok aktual dihitung ulang dari fakta stok terbaru.

### 7.4 Pembulatan, alokasi komposisi, no-history dan stockout (C-L)

- Auto Min baseline awal per SKU/cabang = CEIL(penjualan / hari kalender × Lead Time). Jumlahkan hasil setelah pembulatan. Contoh 15/9/6 pcs dalam 30 hari, Lead Time 5: 3/2/1, Group 6 (bukan pembulatan agregat 5). Konsekuensi banyak SKU lambat: bias pembulatan naik; jangan diam-diam mengganti kebijakan.
- Manual Min Group per cabang adalah target tetap. Untuk unit bulat dan histori valid, hitung target mentah proporsional penjualan, floor, bagikan sisa unit ke pecahan terbesar (largest remainder), tie-break penjualan lebih besar lalu key stabil. Manual 5, proporsi 50/30/20% → 2.5/1.5/1 → 3/1/1, bukan 6 total. Untuk satuan divisible, precision/quantum yang sah masih U; jangan menerapkan unit pcs pada barang pecahan atau menggunakan MOQ sebagai quantum kebutuhan.
- Auto Qty Group: setelah cakupan eksklusif §7.9, gap Group merupakan cap normal. Prioritaskan SKU anggota yang eligible dan memiliki kekurangan komposisi setelah stok dan pipeline sah yang diatribusikan. Distribusikan proporsional kekurangan tersebut dengan pembulatan terkontrol yang sama; jangan melebihi cap maupun defisit/eligibility yang sah. Target 3/1/1, stok 0/0/3 → defisit 3/1/0; gap Group 2, hasil 2/0/0 dengan tie-break penjualan lebih tinggi. Jika gap 0, komposisi timpang tetap terlihat, Qty manual masih boleh. Jika kandidat eligible atau basis komposisi tidak mencukupi, tampilkan sisa belum teralokasi untuk review; jangan mengarang SKU/Qty. Detail penanganan pecahan, batas kapasitas dan defisit campuran belum menjadi algoritma teknis final (audit guardrail, bukan tambahan C-L).
- Histori lengkap positif: hitung normal. Histori lengkap nol: Auto Min 0. Produk baru/no-history yang diketahui: Auto rekomendasi 0 + penanda no-history, bukan klaim permintaan nol. Data hilang/tidak lengkap: hasil tidak andal, perlu review, bukan nol. Manual Min tetap berlaku; untuk Group tanpa dasar pembagian yang valid tampilkan gap Group, user memilih SKU dan Qty manual, tidak auto-rata. SKU mandiri Manual tidak memerlukan distribusi SKU. Bila sebagian histori anggota tidak valid, jangan menganggap total target Auto Group lengkap; tampilkan cakupan dan review (guardrail audit). Lead Time unknown tidak menjadi 0; Manual target tetap tersedia bila data stok sah.
- Hari kalender tetap pembagi. Terjual 6 selama 30 hari, Lead Time 10 → Min 2. Jika hanya tersedia selama 5 hari, 6/5 × 10 = 12 adalah eksperimen ditolak sebagai formula otomatis. Tampilkan stockout jika fakta valid tersedia; jangan menebak lost sales atau menggandakan demand substitusi.

### 7.5 Movement — Fixed Threshold + data-assisted calibration

Movement adalah label dinamis kecepatan penjualan, bukan inventory turnover atau ABC kontribusi nilai. Basis penjualan mengikuti fakta valid dan satuan dasar sebanding. Periode analisis dan cabang memengaruhi hasil, bukan mengubah nilai kebijakan. Tidak memasukkan permintaan yang sama dua kali karena Compatible atau substitusi.

```text
rateSKU = SalesSKU / CalendarDays
rateGroup = SUM(SalesSKU anggota unik) / CalendarDays
Equivalent30 = rate * 30
FastThresholdDaily = FastThreshold30 / 30
MediumThresholdDaily = MediumThreshold30 / 30
```

Jika histori positif dan valid, Cepat bila Equivalent30 >= batas Cepat; Sedang bila batas Sedang <= Equivalent30 < batas Cepat; Lambat bila 0 < Equivalent30 < batas Sedang. Validasi Fast > Medium > 0. Jangan bulatkan rate sebelum klasifikasi. Nol valid berarti Tidak ada penjualan, produk baru/belum ada histori dan data tidak lengkap ditandai terpisah; jangan menyimpulkan nol dari data hilang atau negatif. Perlakuan penjualan net negatif/return, minimum histori dan representasi label status teknis masih U. Stockout memberi konteks jika fakta tersedia, tidak memicu koreksi forecast otomatis (Q-PDM-GRP-15 C-L). Group dan SKU menggunakan set threshold independen. MOV-07R:A menetapkan rata-rata per cabang relevan (§7.5.1), bukan total banyak cabang dibanding threshold satu cabang.

Konfigurasi: default global untuk tiap level; override kategori induk/anak opsional; resolusi per level subkategori → parent → global. Simpan pasangan batas konsisten, tunjukkan nilai efektif dan sumber kebijakan (rancangan P). Tidak ada threshold per SKU/Group individual sebagai baseline. Jangan mengubah threshold karena search/filter stok/Brand/Belum Diproses. Jika belum ada threshold valid, tampilkan belum terkonfigurasi, bukan label rekaan.

| Category | Group Cepat ≥ | Group Sedang ≥ | SKU Cepat ≥ | SKU Sedang ≥ |
|---|---:|---:|---:|---:|
| Default Global | 30 | 10 | 15 | 3 |
| LCD | 36 | 12 | 18 | 5 |
| Baterai | 24 | 8 | 12 | 3 |
| Solder | 6 | 2 | 5 | 1 |

Angka di atas hanya contoh ekuivalen 30 hari, bukan konfigurasi awal yang disetujui. Contoh batas SKU Cepat 15, Sedang 3: penjualan 31 selama 60 hari → 15,5 ekuivalen 30 hari → Cepat; 24 selama 60 hari → 12 → Sedang; 2 selama 30 hari → Lambat; 0 dengan histori lengkap → Tidak ada penjualan. Dengan threshold contoh LCD, Group penjualan 36/30 hari → Cepat, anggota 24/10/2 → Cepat/Sedang/Lambat. Seluruh anggota harus dihitung dengan cakupan sama; bukan label SKU tercepat. Filter kategori tidak mengubah basis Group secara parsial. Kesetaraan unit perlu dipastikan; agregasi unit tak sebanding tidak sah.

Pengaturan Threshold Movement (rancangan UI P): tabel Category dengan dua pasangan batas Group dan SKU, nilai inherit/override efektif, validasi, preview distribusi jumlah/persentase per kelas berdasarkan histori valid. User meninjau sebelum menerapkan; perubahan tidak otomatis. Kandidat threshold dari percentile dapat ditawarkan sebagai informasi opsional; tidak dipaksakan kuota kelas. Percentile murni dapat melabeli produk sangat lambat sebagai Cepat relatif; sampel kecil/ties perlu perhatian. Usulan lama Automatic default, P80/P30, rolling 90 hari, kalibrasi bulanan tidak menjadi kebijakan efektif; jika dipakai sebagai alat bantu kelak, parameter tersebut masih P. Tidak perlu machine learning. Review kebijakan sesuai kebutuhan; frekuensi, versi/histori perubahan dan hak akses rinci belum final.

### 7.5.1 Movement multi-cabang (MOV-07R C-L)

Dengan periode sama D hari kalender dan B cabang relevan yang memiliki data lengkap, `Equivalent30Gabungan = SUM(Sales relevan) × 30 / (D × B)`. Group memakai anggota unik dan unit sebanding, SKU memakai penjualan sendiri. Total aktual tetap nilai utama kolom Penjualan; label gabungan dibanding threshold Group/SKU kategori yang sama seperti satu cabang. Jangan bulatkan sebelum klasifikasi. Rincian lokal tetap tersedia; filter tambahan minimal satu cabang sesuai label lokal, tanpa mengubah perhitungan. Perspektif Group/SKU tetap berlaku; untuk Group dalam perspektif SKU, satu anggota pada satu cabang relevan yang cocok cukup menemukan Group, detail tidak memangkas anggota.

Cabang dikelola dan histori nol valid tetap dalam pembagi; cabang yang terbukti tidak mengelola produk/kebutuhan dikeluarkan. Produk baru, data hilang atau relevansi tidak diketahui bukan nol. Jika sebagian data relevan tidak valid, rata-rata atas subset hanya sementara dengan cakupan terlihat; jangan menyajikan kelas gabungan lengkap. Tidak ada cabang relevan valid → belum dapat dihitung. Data relevansi harus dapat dibuktikan, bukan diturunkan hanya dari penjualan positif. Sumber penentuan relevansi Group/cabang dan minimum histori masih U, bukan permintaan membangun master baru.

Contoh SKU (Cepat ≥15, Sedang ≥5): 24/6/3 selama 30 hari → total 33, rata-rata 11 Sedang, satu cabang Cepat. 6/6/6 → total 18, rata-rata 6 Sedang. 16/6/6 → 28/3 ≈9.33 Sedang, satu Cepat. Hanya Kopo relevan, 30/0/0 dengan dua cabang lain tidak mengelola → 30 Cepat; jika ketiganya relevan dengan nol valid → 10 Sedang. 48/12/6 selama 60 hari → 11 Sedang. Threshold hanya ilustratif.

Min Stock, gap dan prioritas tetap dihitung per cabang; tidak dipengaruhi label gabungan. Min 5/5/5, stok 8/1/4 → kebutuhan lokal 0/4/1, total 5 (bukan 2). Surplus lintas cabang tidak otomatis dipakai. Prioritas gabungan mengikuti risiko tertinggi yang valid, dengan status review bila fakta material kurang.

### 7.6 Lead Time efektif untuk Planning

Lead Time ialah estimasi durasi pemenuhan, bukan janji Supplier. Dapat berbeda menurut Supplier, SKU, tujuan dan kondisi; tidak memaksa satu nilai universal. Master Supplier menyimpan default opsional; relasi Produk–Supplier menyimpan estimasi spesifik opsional. Data relasi yang sama dapat dikelola dari detail Produk maupun Supplier, bukan dua sumber nilai. Supplier referensi untuk analisis tidak mengikat pembelian. Urutan fallback efektif:

1. Lead Time Produk–Supplier referensi yang dipilih dan valid.
2. Default Supplier tersebut jika tidak ada nilai spesifik.
3. Planning Lead Time Group bagi anggota Group, atau Planning Lead Time SKU bagi Non-Group, jika belum ada estimasi Supplier valid (LT-03).
4. Default Lead Time global yang dikonfigurasi.
5. Unknown jika seluruhnya tidak tersedia; untuk Auto Min yang membutuhkan nilai ini, beri informasi belum dapat dihitung memadai. Jangan isi nol otomatis.

Tampilkan Lead Time efektif dan sumber, periode, rata-rata penjualan serta basis target di detail analisis. Informasi Safety Days hanya bila relevan; konfigurasi ditunda sesuai §7.8. Formula §7.1 tetap berlaku dengan nilai Lead Time efektif; per SKU per cabang, pembulatan sebelum agregasi; Manual Min tidak berubah hanya karena Lead Time berubah. Estimasi yang direvisi menandai kebutuhan review rekomendasi, Qty manual tidak ditimpa. Estimasi bukan jadwal konfirmasi Supplier. Hari kalender efektif (LT-03); granularitas tujuan/cabang dan umur estimasi masih P/U. Safety Days tidak masuk baseline awal. Tidak merancang penerimaan atau statistik performa Supplier.

| Simulasi: penjualan 30/30 hari, Safety Days 3, stok 4, tanpa pipeline | Lead Time | Auto Min | Gap SKU sebelum Group-first |
|---|---:|---:|---:|
| Supplier A | 2 hari | 5 | 1 |
| Supplier B | 5 hari | 8 | 4 |
| Planning Group | 7 hari | 10 | 6 |
| Supplier C | 14 hari | 17 | 13 |

Contoh numerik bukan nilai default atau keputusan Supplier. Group-first dan substitusi §7.2 tetap mengendalikan rekomendasi akhir; Movement tidak menjadi pengali Min Stock.

### 7.7 Perencanaan SKU Non-Group (NGR-01–04 C-L)

- Unit analisis per cabang adalah Group aktif atau SKU tracked mandiri yang eligible untuk direncanakan. SKU anggota Group tidak tampil juga sebagai kebutuhan mandiri. Group dengan satu anggota boleh ada; tidak wajib membuat Group untuk SKU mandiri. Group kosong perlu review, tidak menghasilkan SKU fiktif (R/P detail).
- Group-first §7.2 tetap berlaku untuk Group. Non-Group dihitung langsung per SKU/cabang: Manual Min dari target individual; Automatic Min mengikuti rumus SKU §7.1. Tidak ada target komposisi atau substitusi otomatis antar SKU mandiri/Group tanpa keputusan baru. Untuk penghitungan multi-cabang, hitung per cabang dahulu, jangan netting surplus cabang lain.
- Dengan asumsi stok layak diketahui, Cart aktif yang diatribusikan eksklusif ke kebutuhan ini dan tidak ada proses/cakupan lain, rekomendasi tambahan SKU mandiri = MAX(0, MinSKU − stok − Cart aktif). Jika incoming/coverage diketahui, gunakan semantik sah §7.1–7.2/48R; unknown bukan nol dan contoh sederhana ini bukan rumus universal Masih Kurang. Qty manual tetap editable, Supplier tidak wajib, Add to Cart per SKU dengan review existing dan perubahan fakta.
- Target individual tidak otomatis ditambahkan ke target Manual Group ketika SKU bergabung. Target Auto Group dihitung ulang dari anggota sesuai aturan sumber. Ketika SKU keluar/pindah Group, tinjau kembali target individual atau Group asal/tujuan. Pertahankan rencana aktif, asal kebutuhan, Qty, periode dan cabang; tandai review dan rekonsiliasi atribusi secara eksklusif agar tidak membuat tindakan duplikat. Tidak menetapkan algoritma/migrasi otomatis atau lifecycle baru.
- Planning Lead Time SKU untuk Non-Group (LT-03 C-L) memperluas tingkat ketiga fallback §7.6: estimasi relasi Produk–Supplier referensi → default Supplier tersebut → Planning Lead Time SKU → global → unknown. Jangan menggunakan Group palsu untuk fallback. Jika belum ada nilai valid, tampilkan Auto belum dapat dihitung; Manual Min tidak memerlukan Lead Time untuk menetapkan target. Granularitas tujuan/cabang tetap P; satuan hari kalender berlaku.

Contoh perhitungan independen, satu cabang, tanpa incoming/coverage/komitmen lain:

| SKU mandiri | Mode | Penjualan/30 hari | Lead Time | Safety Days (contoh) | Min | Stok | Cart | Rekomendasi tambahan |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| Pinset ESD-11 | Auto | 12 | 7 | 0 | 3 | 1 | 1 | 1 |
| Pinset ESD-11 (skenario alternatif) | Manual | 12 | — | — | 5 | 1 | 1 | 3 |
| Solder 936 | Auto | 6 | 7 | 0 | 2 | 0 | 0 | 2 |

Contoh perpindahan: Group LCD (OGS target 3, stok 2; LF target 2, stok 2) memiliki gap 1; Meeto mandiri target 2, stok 1, gap 1. Setelah Meeto masuk Group dan target Auto anggota tetap 3/2/2, Group target 7, stok 5, gap 2. Meeto tidak lagi dihitung sebagai kebutuhan mandiri. Ini ilustrasi Auto tanpa Cart/substitusi, bukan aturan menambah target Manual secara otomatis.

### 7.8 Safety Days — ditunda pada scope awal

LC-PUR-PLN-18 dan formula §7.1 dipertahankan sebagai baseline sumber. Adaptasi baseline awal (LT-03 C-L) memakai Safety Days efektif 0 hari, sehingga Auto Min = CEIL(rata-rata penjualan harian × Lead Time). Tidak perlu membangun UI konfigurasi Safety Days atau override Global/Category/Group/SKU/cabang pada tahap awal. Angka 0 berarti tidak ada cadangan, bukan Lead Time unknown = 0. Contoh historis §7.3/§7.6 dengan Safety Days 3 tetap valid sebagai simulasi formula sumber, bukan default tahap awal.

| Penjualan 60 pcs / 30 hari | Lead Time | Safety Days | Auto Min |
|---|---:|---:|---:|
| Baseline awal C-L | 3 | 0 | 6 |
| Baseline awal C-L | 5 | 0 | 10 |
| Skenario cadangan sumber | 5 | 3 | 16 |
| Skenario cadangan sumber | 7 | 3 | 20 |

Trade-off: tanpa buffer khusus, risiko stockout meningkat jika pasokan terlambat atau permintaan melebihi rata-rata. Jika pembelian diperiksa secara berkala, interval review juga dapat memengaruhi kebutuhan. Jangan menganggap target ini menjamin service level atau menambahkan Review Period secara implisit. Manual Min tetap tidak ditambah Safety Days secara otomatis. Evaluasi kebutuhan buffer berdasarkan kondisi aktual nanti. SFT-01–03 ditunda, LT-03 disahkan; tidak membuat konfigurasi Safety Days dari usulan tersebut.

### 7.9 Cakupan aktif, Cart, dan Masih Kurang (PLN-01 C-L)

Per kebutuhan per cabang: target → stok aktual layak (komitmen dilindungi sekali) → cakupan aktif yang sah dan eksklusif → alokasi surplus aktual eligible → sisa tindakan baru. Untuk data lengkap, satuan sama dan cakupan tidak tumpang tindih, `gap = MAX(0, target − stok layak)`; kurangi bagian gap yang sudah tercakup Cart aktif, incoming terkonfirmasi atau fakta proses aktif lain yang sah menurut 48R; alokasikan substitusi hanya ke sisa gap. Masih Kurang = sisa yang belum tercakup, tidak negatif. Contoh Min 10, stok layak 2, Cart 3, incoming 2, substitusi 1 → 2. Pipeline tetap hanya Cart + OutstandingConfirmedIncoming; proses menunggu konfirmasi atau cakupan lain tidak masuk Pipeline/Estimasi Stok, tetapi dapat mencegah kerja duplikat jika aktif dan berotoritas. Jika fakta eksternal tidak tersedia, hasil hanya berdasarkan cakupan diketahui, dengan keterbatasan terlihat; stok unknown bukan stok nol.

PLN-01 memperjelas Q-PDM-GRP-10: maksimalkan total pemenuhan surplus eligible terlebih dahulu, lalu prioritas risiko di antara alokasi dengan total pemenuhan sama. A→D 3, B→C 2 menutup 5 dari 6, lebih baik dari A→C 3 saja. Satu unit satu alokasi, tidak transitif otomatis, cabang sama, stok sumber/komitmen terlindungi, pipeline bukan surplus. Jangan mengubah alokasi karena sorting/filter. Algoritma final dan tie-break antar solusi yang masih setara U.

Cart menyimpan asal kebutuhan dan SKU pemenuh/Qty/cabang, tidak dihitung ganda antar asal, atau ketika kuantitas berpindah tahap; draft Qty belum cakupan aktif. Tambah/Ganti/Batal eksplisit untuk existing, revalidasi fakta dan atribusi sebelum Add to Cart, tandai stale tanpa menimpa Qty manual. Batal/closed mengembalikan kebutuhan berdasarkan fakta terbaru; jangan membuat mekanisme PO/Receiving/Transfer. Rencana lintas Group hanya mengurangi tindakan baru tujuan; jangan juga mengurangi gap asal SKU. Estimasi Stok fisik per SKU (proyeksi) tidak sama dengan atribusi cakupan kebutuhan. Bila data tidak dapat dipisahkan/diatribusikan, jangan mengklaim hasil lengkap; review. Rumus ini contoh operasional bersyarat, bukan kontrak penyimpanan, transaksi atau rumus universal 48R.

## 8. Flow bisnis Rencana Pembelian dan rancangan halaman

### 8.1 Alur kerja

1. Siapkan Master Produk: kategori, SKU, satuan, eligibility, Group opsional dan Compatible sesuai fakta.
2. Siapkan Master Group: kriteria kategori/required compatible, anggota terkonfirmasi, mode Min Stock dan target Manual per cabang, parameter Auto sesuai kebijakan, relasi substitusi terarah yang disetujui. Untuk SKU Non-Group, siapkan mode dan target individual per cabang; tidak perlu membuat Group.
3. Buka Rencana Pembelian; pilih satu atau beberapa cabang, periode penjualan, dan filter kondisi stok/movement/Group sesuai kebutuhan.
4. Hitung target per SKU per cabang, pembulatan Auto per SKU, agregasikan anggota ke Group; hitung gap Group, komposisi, dan substitusi eligible sesuai §7. Hitung SKU Non-Group langsung per SKU (§7.7). Analisis per cabang dahulu, bukan menutupi kekurangan cabang dengan surplus cabang lain.
5. Tinjau daftar Group dan SKU Non-Group berdasarkan prioritas dan kebutuhan. Buka detail anggota SKU/brand pada Group atau detail kebutuhan SKU mandiri; lihat penjualan, stok, target dan rekomendasi. Urutkan SKU anggota berdasarkan penjualan lebih tinggi sebagai baseline tampilan.
6. Isi Qty manual (+/−/input) atau panggil Auto Qty. Aksi Isi Semua Qty Otomatis hanya mengisi input kosong/0, tidak menimpa pilihan manual dan tidak otomatis menambahkan ke Cart. Draft Qty yang sudah dipilih diperhitungkan untuk sisa cap normal Group (UX-01); jika sudah melampaui cap, jangan menambah rekomendasi otomatis, tampilkan review. Draft bukan cakupan aktif. Pilihan SKU lintas Group harus eksplisit dan eligible.
7. Add to Cart per SKU/baris. Validasi ulang fakta material; jika rekomendasi berubah beri tahu, jangan menimpa Qty user diam-diam. Jika SKU sudah berada di Cart, tampilkan Qty lama, tambahan dan hasil, minta tindakan eksplisit. Perubahan periode/cabang menandai pilihan yang sudah disiapkan untuk review, bukan menghapusnya diam-diam.
8. Daftar rencana menyimpan SKU, Qty final, asal kebutuhan (Group atau SKU mandiri), cabang dan kontribusi cabang, periode, Auto Qty saat ditambahkan dan dasar/waktu analisis. Cart adalah rencana, bukan transaksi atau jaminan stok. Perubahan/pembatalan rencana memicu evaluasi ulang kebutuhan. Flow berakhir pada daftar rencana.

Langkah 3, 5–8 mengikuti LC-PUR-PLN-01–04, 10–15, 17, 21/22/25/29/30/36/37; penyempurnaan Group-first/substitusi mengikuti C-L 04–12. Semantik integrasi efektif §7.4/7.9; formula teknis universal dan mekanisme penyimpanan belum final.

### 8.2 Halaman dan informasi

| Halaman | Isi/aksi utama |
|---|---|
| Daftar Item | Display Name (Full Name tersedia), SKU, kategori, Group, Brand Produk, Compatible, stok sesuai scope; cari kedua nama/SKU/kode/alias/Device Model, filter kategori + Compatible independen dari Group; filter Brand memakai data aktual |
| Tambah/Edit Produk | Field §3; isi karakteristik, Grade/Variant opsional, saran Full Name/Display Name, review/edit nama independen, validasi relasi |
| Master Group | Nama, kategori, required Compatible, anggota, kriteria bisnis, Min Stock dan relasi substitusi; §4 |
| Master referensi | Kategori, Master Brand bersama (Device/Product), Device Model, satuan, Grade dan Variant sederhana; lihat §4.1–4.3 |
| Rencana Pembelian | Group → detail SKU dan SKU Non-Group dalam worklist yang sama; Display Name/SKU (Full Name tersedia), prioritas, penjualan + Movement, stok, Min Stock, Cart, kekurangan, informasi substitusi, Qty dan aksi |
| Daftar Rencana | Display Name/SKU/Qty (Full Name tersedia), asal kebutuhan, scope cabang, basis analisis, edit Qty |

Rancangan halaman adaptasi dalam tabel ini bukan layout UI final. Estimasi Stok dan Estimasi Belanja dapat tersedia sebagai informasi opsional (LC-PUR-PLN-50–52). Harga estimasi bila tersedia: harga Supplier sah terkini, lalu referensi pembelian terakhir, lalu unknown. Estimasi belanja dan anggaran bersifat advisory; tidak otomatis memotong Qty (LC-PUR-PLN-42). Supplier tidak wajib sebelum Add to Cart (33).

### 8.3 Filter, status dan prioritas (PRI-01/UX-01 C-L)

Filter independen Category, cabang, periode, jenis kebutuhan, kondisi stok, perspektif Movement/label, Belum Diproses, Masih Kurang dan pencarian. Quick Filter adalah preset filter biasa yang terlihat/editable. Default Semua; sorting prioritas lalu penjualan turun, Movement bila penjualan sama, nama dan ID stabil. Preset contoh Masih Kurang, Stok 0 & Belum Diproses, Risiko Tinggi; detail visual bukan final. Filter tidak mengubah basis alokasi. Belum Diproses mengikuti 07R, bukan Pipeline=0; Masih Kurang mengikuti 48R/PLN-01.

Prioritas adalah risiko, bukan jumlah pekerjaan baru: P1 stok aktual layak kosong, target positif dan risiko belum teratasi (Cart saja bukan kepastian); P2 stok positif tetapi tidak mencukupi kebutuhan; P3 stok masih di bawah target tetapi cukup untuk estimasi kebutuhan selama Lead Time jika basis valid; Monitor jika kekurangan memiliki cakupan yang memadai dan dapat dipercaya namun masih perlu dipantau; Cukup jika target persediaan terpenuhi; Perlu Review jika fakta penting kurang/tidak valid. P3 merupakan kasus urgensi lebih rendah dari P2, bukan tier ganda; jangan menurunkan risiko hanya karena ada Cart atau data tak lengkap. P1 stok 0 Min 8 Cart 8 → Masih Kurang 0, tetap P1. Prioritas gabungan = risiko tertinggi per cabang relevan; status review tetap terlihat dan dapat difilter, tanpa skor rekaan. Urutan P1/P2/P3/Monitor/Cukup; penempatan Perlu Review yang tepat dan uji kecukupan cakupan/timing yang membuat Monitor dapat dipercaya masih U, jangan mengarang kepastian. Tidak ada skor AI.

Worklist default lokal 8 kolom: Prioritas, Group / Produk, Penjualan + Movement, Stok, Min, Cart, Masih Kurang, Aksi. Kontrak 10 kolom sumber tetap historis/referensi, proses eksternal opsional jika fakta sah tersedia. Estimasi Stok/Belanja, Category dan Cakupan Substitusi opsional. Detail halaman tersendiri untuk Group dan SKU mandiri, bukan Group fiktif. Urutan detail dan interaksi ada di UX v1.4. Ini keputusan desain lokal, bukan spesifikasi visual final.

### 8.4 Pengelolaan master dan pengaturan (P — rancangan halaman)

Master data yang memiliki identitas/relasi berulang dikelola pada halaman atau workspace yang jelas; tidak harus setiap master menjadi menu utama. Usulan pengelompokan navigasi: Produk (Daftar Produk, Group Produk, Kategori, Brand, Device Model, Grade, Variant, Supplier); Rencana Pembelian (Analisis Kebutuhan, Daftar Rencana/Cart); Pengaturan (Threshold Movement, Default Perencanaan). Dashboard bukan kewajiban. Satuan dapat dikelola sederhana; Grade dan Variant menggunakan master sederhana (C-L prinsip, layout dan kamus P). Compatible adalah relasi Produk–Device Model, bukan master identitas baru. Detail produk menunjukkan model terkait, detail model menunjukkan produk terkait; workspace koreksi massal dapat dipertimbangkan jika diperlukan. Master Group mengelola Required Compatible terpisah.

| Workspace | Isi/aksi rancangan |
|---|---|
| Kategori | Daftar/tree dua tingkat, parent, nama, status, alias; review perubahan |
| Brand | Shared master, peran, alias, Category terkait, jumlah model/SKU aktual |
| Device Model | Brand, nama model, alias, revisi/region jika material; produk terkait |
| Supplier | Identitas, default Lead Time opsional, daftar SKU terkait dengan estimasi spesifik |
| Grade | Nama/definisi, kategori relevan bila perlu, status (P field) |
| Variant | Tipe dan daftar nilai; tambah seperlunya, bukan generator SKU (P layout) |
| Group | Anggota, kategori, Required Compatible, mode/target, Planning Lead Time, substitusi |
| Threshold Movement | Nilai global/override Group dan SKU, sumber nilai efektif, preview distribusi |
| Default Perencanaan | Lead Time global; Safety Days ditunda, efektif awal 0 tanpa konfigurasi bertingkat (§7.8 C-L) |

Quick-create dari form Produk untuk master relevan merupakan usulan: pilih data yang sudah ada, cek duplikat, tambah jika perlu, pertahankan input belum tersimpan, gunakan master yang sama; perubahan luas seperti merge atau reparent dilakukan di workspace master dengan review. Tidak menjadikan seluruh master mandatory pada form produk. Perilaku akses, form, menu, hak edit, bulk action dan dialog final belum dikunci. Tidak menambah workflow supplier/receiving.

### 8.5 Filter Movement dan Category (C-L prinsip, UI P)

Category menentukan cakupan, termasuk subkategori jika parent dipilih. Perspektif Movement Group/SKU terpisah dari Category dan filter Cepat/Sedang/Lambat/dll. Tabel Planning memuat Group dan SKU Non-Group, bukan mode datar seluruh SKU. Default (NGR-04) memakai Movement sesuai jenis baris. Perspektif Group memakai label Group untuk baris Group; Non-Group tetap memakai label SKU ketika ikut ditampilkan. Perspektif SKU menampilkan SKU mandiri yang cocok dan Group dengan minimal satu SKU anggota yang sesuai. Filter jenis kebutuhan Semua/Group/Non-Group independen; detail label/posisi kontrol masih P. Detail Group menampilkan seluruh anggota dengan penanda kecocokan filter (visual P), agar komposisi/stok dan rekomendasi tidak kehilangan konteks. Filter tidak memangkas anggota dalam agregasi, gap, Min Stock, atau alokasi substitusi. Daftar Produk memakai Movement SKU; ringkasan Group memakai Movement Group. Default mengikuti jenis baris (NGR-04 menggantikan rekomendasi Group-only sebelumnya); posisi kontrol, pilihan kategori dan mode, serta indikator match final P. Filter pencarian dan kategori bukan kalibrasi threshold baru.

MOV-07R menambahkan perspektif scope cabang gabungan/minimal satu cabang (§7.5.1); rincian lokal dapat diakses, penempatan kontrol visual masih P.

## 9. Pemeriksaan skenario dan batas keputusan

Skenario penerimaan konseptual: filter Y22 menemukan ketiga SKU, Y21 hanya OGS dan LF; satu SKU tidak dapat menjadi anggota dua Group aktif; Meeto tidak masuk Group yang mewajibkan Y21; kandidat Group tidak auto-assign; kelebihan komposisi dalam Group tidak memaksa pembelian; hanya surplus aktual eligible pada cabang sama yang boleh dialokasikan ke Group lain; satu kuantitas dipakai sekali; stok aktual, rencana dan outstanding dipisahkan; Qty manual tidak ditimpa tanpa persetujuan. Skenario numerik di §7 adalah contoh perhitungan, bukan pengujian sistem.

Pemeriksaan tambahan v0.5: threshold sama pada 15/30 hari dan 30/60 hari; batas tepat Cepat/Sedang inklusif; penjualan nol valid terpisah; filter SKU Lambat tetap menemukan Group Cepat dan tidak mengurangi anggota; kategori tanpa override mengikuti parent/global untuk level terkait; perubahan threshold tidak mengubah Min Stock; fallback Lead Time tidak menganggap unknown nol; kategori tanpa root dengan maksimal dua tingkat; Brand–Category tetap soft filter tanpa pewarisan otomatis. Angka dan skenario hanya validasi konseptual.

Pemeriksaan tambahan v0.6: Grade kosong diperbolehkan; Variant 0..N dengan maksimal satu nilai per tipe; SKU identik lintas Supplier tetap satu; saran Full Name mencakup seluruh model terverifikasi yang relevan, Display Name tidak wajib semua Device Brand (P); barang tanpa Compatible tidak membuat model palsu; kedua nama editable independen, perubahan field tidak menimpa edit manual; pencarian model menemukan SKU walau nama ringkas tidak memuat model tersebut; nama ambigu tidak auto-merge, SKU tetap stabil; Grade/Variant tidak otomatis mengubah kelayakan Group. Skenario konseptual dan contoh nama, bukan pengujian aplikasi.

Pemeriksaan tambahan v0.7: Group dan Non-Group satu worklist; SKU anggota tidak dihitung mandiri; target Manual/Auto mandiri per cabang; filter Movement default sesuai jenis baris dan filter SKU menemukan anggota Group; perubahan keanggotaan mempertahankan Cart dan memerlukan rekonsiliasi. Contoh numerik §7.7–7.8 merupakan validasi aritmetika, bukan pengujian aplikasi.

Pemeriksaan tambahan v0.8: contoh pembulatan Auto 6 vs raw 5; Manual 3/1/1 = 5; komposisi 2/0/0 tidak melebihi gap 2; no-history berbeda dari data hilang; stockout memakai kalender; kebutuhan 5 lintas cabang vs net 2; Movement 33/3 = 11; eksklusivitas Cart dan substitusi; stok 0 + Cart penuh tetap P1; detail 8 kolom worklist/9 kolom SKU; lihat audit akhir §11. Tidak ada pengujian aplikasi.

Hal terbuka yang tidak menghalangi handoff desain tetapi harus diperhatikan sebelum implementasi terkait:
- Threshold aktual, data relevansi cabang, representasi histori/return/net negatif, unit tidak sebanding, minimum histori, versi kebijakan dan UX preview. MOV-07R sudah C-L, bukan open lagi.
- Lead Time fallback dan kalender C-L; validitas/umur estimasi serta granularitas tujuan/cabang belum final. Safety Days SFT-01–03 ditunda, bukan requirement awal.
- Taxonomy, kamus Grade/Variant, field master rinci, navigasi, quick-create, bulk correction, hak akses, kode/format SKU, pemilihan model representatif Display Name, alias, unknown/unbranded, status fitment dan UI master tetap P/U sesuai §3–5.
- Q-PDM-GRP-13–15 sudah C-L; quantum unit divisible, kelayakan/ketersediaan kandidat, histori campuran, tie-break teknis alokasi, definisi stok layak/komitmen dan pembuktian provenance masih perlu spesifikasi/test. Group kosong/rekonsiliasi perubahan anggota tetap perlu review. Jangan otomatis membuat aturan untuk gap ini.
- PLN-01/PRI-01/UX-01 sudah C-L pada semantik; detail lifecycle Cart, data kontrak eksternal, kriteria timing Monitor, posisi Perlu Review, layout/breakpoint, akses detail, matching pencarian Group, konfigurasi filter/preset rinci, representasi kontribusi cabang dan error handling belum final. Tidak menambah scope transaksi. Handoff bukan implementation-ready tanpa validasi tersebut.

## 10. Jejak keputusan dan status handoff

Referensi semantik: Master Product & Catalog v0.9 (2026-11-01; Q-PDM-01–27 dan refinements 05R/09R/17R; Annex C §12 untuk penamaan), Rencana Pembelian Produk v0.3 (2026-11-05; effective head termasuk 07R, 48R, 53–55 dan register §4.1–4.8 pada historical annex), catatan Produk Fisik v0.1 (2026-12-03), keputusan eksplisit Group & Compatibility Batch 1–2C serta usulan Batch 2D. ID dipertahankan untuk keterlacakan, bukan dependensi terhadap proyek atau dokumen lain saat membaca handoff.

Tambahan v0.4 (2026-12-04): persetujuan rekomendasi Master Brand pada diskusi terbaru; sumber Product & Catalog Q-PDM-08/13/15 dan Annex C tentang pemisahan peran merek hanya mendukung semantik dasarnya, bukan bukti keputusan historis shared Brand Master atau Brand–Category. Rujukan benchmark pembahasan: GS1 Global Data Model (Brand Name/Brand Owner Name), Akeneo Reference Entities dan Catalog Structure; rekomendasi Hybrid/soft filter dan konteks Device/Product merupakan pilihan desain lokal, bukan kewajiban standar. Tidak dilakukan benchmark eksternal baru dalam pembaruan ini.

**Riwayat perubahan v0.4:** register §2.1 dan spesifikasi §4.1 ditambahkan; field Brand/Compatible §3, cardinality §4, kebutuhan fakta §6, halaman §8 dan status §9–10 diselaraskan. Seluruh Q-PDM-GRP-01–15 dan perhitungan §7 dipertahankan. Pada v0.4, Handoff Rencana Pembelian Tabel, Filter & Detail SKU v1.0 masih menjadi acuan UX pendamping (historis; kini digantikan v1.1).

**Riwayat perubahan v0.5:** §2.2, §4.2, §7.5–7.6, §8.4–8.5 dan skenario §9 ditambahkan; pernyataan hierarki dan Lead Time lama diselaraskan. Seluruh register Group dan Brand lama serta formula §7.1–7.4 dipertahankan. Pada v0.5 referensi UX adalah Handoff Rencana Pembelian Tabel, Filter & Detail SKU v1.1 (historis, kini v1.2), yang membawa refinement ini. Rujukan sumber untuk baseline: Q-PDM-05R–08; LC-PUR-PLN-04/10/18/23/27/39/51; Q-PUR-05/10 tentang supplier/estimasi. Benchmark sebelumnya membahas segmentasi SAP IBP dan Oracle Replenishment Planning; Fixed Threshold dipilih sebagai best fit lokal, bukan kewajiban standar. Tidak ada benchmark baru pada checkpoint.

**Riwayat perubahan v0.6:** §2.3, §4.3 dan §5 diselaraskan berdasarkan persetujuan Grade/Variant sederhana, SKU-01:A, SRC-01:A, NAM-01R:A, NAM-02R:A, NAM-03:A. Field, relasi, workspace dan acceptance scenario diperbarui; rumus §7 dan semua register terdahulu dipertahankan. Usulan Master Atribut dinamis superseded; rekomendasi ringkasan Device Brand dan barang tanpa Compatible dijelaskan §5.3, detail baru P. Referensi UX efektif Handoff Rencana Pembelian Tabel, Filter & Detail SKU v1.2. Benchmark tambahan (diakses 2026-12-04): GS1 Global Data Model Attribute Implementation Guideline, Short Product Name (3506) dan Product Description (3517), https://ref.gs1.org/guidelines/gdm-implementation/ ; GS1 Web Vocabulary, https://ref.gs1.org/voc/Product ; Microsoft Dynamics 365 Product Identifiers, https://learn.microsoft.com/en-us/dynamics365/supply-chain/pim/product-identifiers . Mendukung pemisahan nama ringkas/deskripsi/identitas, bukan mewajibkan formula atau seluruh Device Brand dalam Display Name. Tidak menetapkan kepatuhan GS1 atau schema teknis.

**Riwayat perubahan v0.7:** register §2.4 dan §7.7–7.8 ditambahkan; field konfigurasi, relasi, flow, filter dan batas keputusan diselaraskan. NGR-01–04:A dicatat; Safety Days ditunda, nilai nol sebagai rekomendasi awal P. Seluruh register lama dan rumus sumber dipertahankan. Referensi UX efektif v1.3, menggantikan v1.2. Tidak ada perubahan sumber atau benchmark baru.

**Riwayat perubahan v0.8:** 3 usulan dipromosikan + 5 ID baru, MOV-07R menggantikan D; 54 C-L. LT-03 mengesahkan baseline Lead Time saja; SFT-01–03 ditunda. Pembulatan, komposisi, cakupan Cart, Movement, prioritas dan UX direkonsiliasi. Handoff pendamping v1.4. Dokumen v0.7 dan sumber asli tidak diubah.

## 11. Audit akhir dan batas kesiapan

Audit dokumen terhadap v0.7, UX v1.3 dan Active Head Planning v0.3 (07R/48R/53–55/50–52) serta register historis 19/24/35/39. Register lama dipertahankan; 13–15 yang P dipromosikan; lima keputusan baru. Kontrak sumber 10 kolom dan rumus historis dipertahankan sebagai referensi, bukan aturan default lokal. Tidak ada konflik yang mengharuskan membuka lagi keputusan bisnis yang telah disepakati untuk tujuan handoff. Guardrail audit mengenai data parsial, satuan pecahan, kelayakan alokasi, pembuktian cakupan dan status Perlu Review adalah batas konservatif, bukan C-L tambahan. Pemeriksaan aritmetika mandiri lulus 12/12: Auto rounding, Manual rounding, cap Group, cakupan aktif, atribusi lintas Group, gap multi-cabang, tiga contoh Movement, stockout, Lead Time saja, dan maksimum substitusi. Pemeriksaan register: 54 ID unik, seluruh 49 ID terdahulu (46 C-L + 3 P) dipertahankan; §3 dan §4.1–6 identik dengan v0.7. Tidak dilakukan benchmark eksternal baru atau uji aplikasi.

Status: **54 Local Confirmed; batch review terakhir selesai, siap handoff desain dengan batasan §9.** Tidak mengklaim seluruh open technical detail telah ditutup, production-ready atau kesiapan ERP lintas domain. Safety Days dan forecasting lanjutan tidak masuk baseline. Keputusan sumber tidak diubah.
