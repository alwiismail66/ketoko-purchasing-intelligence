# Handoff Aturan Bisnis — Produk Fisik, Group, Compatible & Rencana Pembelian

**v0.4 — 2026-12-04 | Referensi bisnis mandiri | Desain, bukan spesifikasi teknis final**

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
| Q-PDM-GRP-13 | A diusulkan / P | Auto 0 bila tanpa histori; Manual Group tetap tampil, alokasi SKU manual jika tidak ada dasar histori. |
| Q-PDM-GRP-14 | A diusulkan / P | Pembulatan Manual menjaga total target; Qty Group-first dibagi berdasarkan kekurangan komposisi tanpa melebihi kebutuhan normal. Largest remainder merupakan kandidat metode, bukan keputusan teknis. |
| Q-PDM-GRP-15 | A diusulkan / P | Pertahankan hari kalender; informasi stockout hanya jika data valid tersedia, tanpa koreksi forecast otomatis. |

**Hitungan:** 12 Local Confirmed eksplisit (01–12), 3 Proposed (13–15). Izin membuat checkpoint bukan persetujuan atas 13–15. Keputusan sumber Q-PDM yang relevan tetap berlaku sebagai referensi; tidak dihitung sebagai keputusan baru.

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

**Hitungan kumulatif:** 12 C-L Group & Compatibility + 10 C-L Master Brand = 22 keputusan lokal yang dikelompokkan untuk handoff; 3 P Q-PDM-GRP-13–15 tetap belum disetujui. Tidak ada perubahan keputusan sumber atau persetujuan implementasi.

## 3. Data master Produk Fisik dan form

Satu produk/SKU adalah satu identitas barang konkret. Barang yang terbukti sama dan interchangeable dari beberapa Supplier tetap satu SKU; perbedaan material seperti fungsi, revisi, kapasitas atau kualitas yang membedakan barang dapat memerlukan SKU berbeda. Nama/kode mirip tidak cukup sebagai bukti identitas (Q-PDM-01–04, 09R–12, 26–27). Kompatibilitas banyak perangkat tidak menduplikasi SKU. Kategori adalah jenis/fungsi, Group adalah kebutuhan persediaan, Compatible adalah cakupan perangkat, brand adalah merek barang/perangkat sesuai konteks.

### 3.1 Field identitas dan klasifikasi

Struktur input berikut adalah rancangan P; ketentuan semantik yang disepakati diberi C-S/C-L. Requiredness teknis, enum, format ID/SKU, dan layout final belum disahkan.

| Field | Input/representasi | Ketentuan |
|---|---|---|
| ID internal | Dibuat sistem, stabil | Identitas tidak bergantung nama; mekanisme P |
| Tipe Produk | Barang | Scope ini hanya fisik; Barang tidak otomatis tracked |
| SKU | Kode internal teks | Untuk identifikasi operasional; format/generator/uniqueness P |
| Nama Produk | Teks | Nama operasional; pola §5 P |
| Kategori | Single select master | Satu kategori utama, paling spesifik yang terbukti (C-S) |
| Group Produk | Single select, kandidat disarankan | 0..1 Group aktif; user konfirmasi (C-L) |
| Compatible | Multi-select Device Model + detail relasi | 0..N; kondisional, bukan semua barang wajib (C-S) |
| Merek produk/sparepart | Single select Master Brand, soft filter kategori | 0..1 Brand utama (C-L); konteks Product Brand; berbeda dari Device Brand, Manufacturer dan Supplier. Tanpa merek ≠ belum diketahui; representasi UI/penyimpanan P. Lihat §4.1. |
| Pabrikan | Referensi jika diketahui | Opsional; bukan bukti otomatis keaslian |
| Grade/kualitas | Atribut bila relevan | Kamus dan requiredness P |
| Varian/spesifikasi | Atribut sesuai kategori | Warna, kapasitas, teknologi, revisi dll; struktur P |
| Nama Display / alias | Teks pendek / daftar | Opsional; pencarian tidak mengubah identitas |
| Kelola Stok | Ya/tidak | Barang tracked/non-stock (C-S); default P |
| Satuan dasar | Pilih unit | Satu base UoM per SKU tracked (C-S) |
| Satuan alternatif/kemasan | Daftar dan konversi | Item-specific, jika diperlukan (C-S) |
| Status produk | Lifecycle | Terpisah dari kelayakan pembelian (C-S); enum P |
| Dapat Dibeli | Eligibility terpisah | Dipertimbangkan ketika rekomendasi SKU; detail P |
| Referensi kode | Daftar bertipe, lihat §3.2 | 0..N, bersumber (C-S) |
| Supplier | Daftar relasi, lihat §3.4 | Opsional, dapat banyak (C-S) |
| Foto, deskripsi, dimensi, dokumen | Kondisional | Opsional P; item berbeda dari paket; unknown bukan nol |

Pemisahan field tambahan (mis. serial/IMEI, garansi, pajak, harga jual, HPP, diskon) dari identitas SKU dipertahankan sebagai prinsip; tidak menjadi kewajiban form atau fitur perencanaan ini. Harga beli referensi bertanggal boleh mendukung estimasi belanja, bukan HPP. Stok, penjualan, Pipeline, Min Stock hasil hitung, dan rekomendasi Qty bukan input bebas identitas produk. Target Manual Min Stock berada di Master Group per cabang. Kategori/brand yang tidak diketahui ditandai review, bukan diisi dengan asumsi.

### 3.2 Kode dan referensi eksternal

Satu SKU dapat memiliki banyak kode; satu nilai kode eksternal dapat terkait beberapa kandidat. Referensi memuat tipe (mis. MPN/OEM-style, barcode, kode Supplier, legacy), nilai asli termasuk nol awal, sumber/konteks, item atau paket yang dirujuk, bukti dan status review. Tipe/enum persis belum final. Jangan auto-merge atau auto-pick saat kode ambigu. Kode OEM tidak membuktikan keaslian maupun fitment. Kode Supplier yang dikelola dalam relasi Supplier tidak perlu dibuat sumber kebenaran kedua. SKU berbeda dari serial unit fisik.

### 3.3 Compatible

Device Brand dan Device Model bukan merek sparepart. Device Brand berasal dari relasi Device Model ke Master Brand; pada form Compatible, Brand hanya filter model, bukan pembatasan satu merek untuk satu SKU. Model yang sudah dipilih harus tetap tersimpan ketika filter Brand berubah. Satu SKU dapat memiliki Compatible lintas Brand jika bukti mendukung (BRD-07). Setiap relasi produk-model dapat memuat model number, region/revisi yang material, makna klaim (terverifikasi, belum terverifikasi, bersyarat, diketahui tidak kompatibel), bukti/sumber, batasan, catatan dan histori review. Makna status C-S; enum dan bentuk input P. Produk universal yang tidak perlu fitment boleh tanpa model. Nama barang/Group atau klaim Supplier tidak otomatis menjadi bukti fitment. Filter kategori + Compatible dapat menemukan SKU dengan nama atau Group berbeda. Untuk kelayakan otomatis substitusi, gunakan fitment yang sah dan kondisi yang terpenuhi, bukan sekadar kecocokan teks.

### 3.4 Supplier, satuan dan kemasan

Supplier opsional saat membuat produk; relasi dapat banyak arah. Referensi per Supplier dapat memuat nama/kode produk Supplier, satuan/isi kemasan, sumber bukti; MOQ, kelipatan pesan, lead time dan harga penawaran merupakan informasi komersial terpisah. Tidak otomatis memilih default Supplier. Barang 1 box = 10 pcs, kebutuhan 7 pcs tetap 7 pcs; keputusan membeli kelipatan kemasan tidak mengubah kebutuhan awal. Jangan memaksa pecahan pada unit indivisible. Satuan alternatif tidak mengubah base UoM tanpa konversi valid. Perubahan material harus menjaga histori; mekanisme rinci belum diputuskan.

## 4. Relasi dan master data

| Relasi | Cardinality semantik | Aturan |
|---|---|---|
| Kategori → Produk | 1:N | Produk memiliki 1 kategori utama; jenis/fungsi, bukan model/merek/grade/movement. Hierarki kategori opsional P. |
| Group → Produk | 1:N | Produk 0..1 Group aktif; Group dapat mempunyai banyak SKU; Group kosong perlu review operasional. |
| Produk ↔ Device Model | N:M | Produk universal boleh tanpa Compatible; setiap relasi menyimpan bukti, batasan/revisi jika relevan, status klaim. |
| Master Brand → Device Model | 1:N (rancangan) | Model merujuk merek dengan konteks Device Brand; peran berbeda dari merek sparepart. Model/revisi/region dibedakan jika material. |
| Master Brand → Produk Fisik | 1:N; produk 0..1 Brand utama (C-L) | Konteks Product Brand; bukan diturunkan dari Compatible, Supplier atau kategori. |
| Master Brand ↔ Category | N:M (C-L) | Hybrid, soft filter; bukan bagian hierarki kategori, bukan bukti fitment. |
| Master Brand → Alias | 1:N (rancangan) | Nama alternatif pencarian, tidak mengubah identitas. |
| Group ↔ Required Device Model | N:M konseptual | Group 0..N perangkat yang harus didukung semua anggota; 0 jika fitment tidak relevan. |
| Group sumber → Group tujuan | N:M terarah | Substitusi bukan keanggotaan; wajib disetujui dan divalidasi pada SKU; tidak otomatis transitif. |
| Group ↔ Cabang | N:M konseptual | Konfigurasi Manual Min Stock per cabang; mode Auto/Manual di Master Group; scope parameter Auto belum final. |
| Produk → Referensi kode | 1:N | Kode eksternal dapat ambigu, tidak otomatis merge/pick. |
| Produk ↔ Supplier | N:M opsional | Sumber/kode supplier, bila memang dibutuhkan untuk rencana. |
| Produk → UoM dasar | N:1 | Satu satuan dasar per SKU tracked; konversi item-specific bila diperlukan. |
| Produk ↔ Cabang/Stock Place | N:M melalui fakta stok | Fakta stok per lokasi, bukan saldo per Group; jangan hard-code satu cabang satu gudang. |
| Produk → fakta penjualan | 1:N | Per periode/cabang; agregasi berdasarkan SKU, bukan nama atau Compatible. |
| Rencana → baris rencana | 1:N usulan | SKU yang dipilih, Qty, Group kebutuhan, cabang, periode, basis analisis; provenance lintas Group. |

Usulan form Master Group: nama, kategori, Required Compatible (multi), daftar anggota (kandidat terfilter, konfirmasi eksplisit), kriteria bisnis yang membedakan Group, mode Min Stock, target manual per cabang, relasi substitusi terarah yang disetujui. Lead Time/Safety Days diperlukan untuk Auto tetapi letak/default/scope persis masih P. Group tidak otomatis mewariskan Compatible pada SKU, tidak otomatis mengubah nama atau stok. Perubahan kategori/Compatible yang membuat anggota tidak lagi eligible harus ditandai review (P). Gunakan histori perubahan ringan agar hasil analisis lama dapat dijelaskan; mekanisme audit dan otorisasi belum final.

Relasi Compatible mengikuti Q-PDM-13–16: bukti terverifikasi, klaim belum terverifikasi, bersyarat, diketahui tidak kompatibel harus dibedakan. Enum final belum dipilih. Klaim supplier atau kesamaan nama bukan bukti otomatis. Pencarian Daftar Item: filter kategori + Device Model, keyword nama/SKU/kode/alias; tidak dibatasi Group. Untuk kebutuhan substitusi otomatis gunakan hanya kelayakan yang telah disetujui dan kondisi fitment terpenuhi.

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

## 5. Penamaan dan simulasi produk

### 5.1 Contoh relasi produk dan Group

| SKU simulasi | Nama produk | Kategori | Compatible | Group aktif |
|---|---|---|---|---|
| LCD-001 | LCD Vivo Y21/Y22 OGS | LCD | Y21, Y22 | A — LCD Vivo Y21/Y22 |
| LCD-002 | LCD Vivo Y21/Y22 LF | LCD | Y21, Y22 | A — LCD Vivo Y21/Y22 |
| LCD-003 | LCD Vivo Y22 Meeto | LCD | Y22 | B — LCD Vivo Y22 |

Filter LCD + Y22 menemukan ketiganya; filter LCD + Y21 hanya OGS dan LF. Group A mensyaratkan Y21 dan Y22, maka Meeto tidak layak. OGS dan LF secara teknis layak memenuhi persyaratan Group B, tetapi tidak menjadi anggota kedua Group. Substitusi A → B hanya jika diterima secara bisnis; arah balik tidak memenuhi Y21. OGS/LF/Meeto digunakan sebagai pembeda ilustratif, bukan keputusan klasifikasi Brand/Grade/Variant.

### 5.2 Prinsip penamaan (P)

- Nama utama harus mudah dicari dan dapat membedakan barang secara operasional. Gunakan istilah kategori/jenis barang yang konsisten, target model bila relevan, lalu pembeda material.
- Jangan memasukkan nama Supplier, lokasi, harga, HPP, stok, status fast moving, atau tahun pembelian ke nama utama hanya karena data tersebut tersedia. Pengecualian perlu makna identitas nyata.
- Device Brand berbeda dari Product Brand. Jika merek barang penting untuk membedakan item, tampilkan merek barang secara eksplisit.
- Jangan mencantumkan Original/ORI/genuine sebagai fakta bila belum terbukti. Merek, grade, spesifikasi, kode dan compatibility tetap disimpan terstruktur; nama bukan satu-satunya sumber data.
- Jangan memaksa semua produk memiliki pola identik. Hanya gunakan komponen yang relevan; satu sparepart banyak model tidak perlu memuat seluruh daftar model di nama. Gunakan relasi dan search aliases.
- Rekomendasi: sistem dapat memberi saran nama, operator meninjau sebelum simpan; jangan melakukan rename massal otomatis jika relasi/atribut berubah. Mekanisme generator, format, separator, casing, singkatan, bahasa dan keunikan belum disetujui.

### 5.3 Pola per tipe barang (P)

| Tipe | Pola nama usulan | Contoh ilustratif |
|---|---|---|
| Sparepart spesifik model | Jenis + model/perangkat + pembeda teknologi/varian + merek produk bila perlu + grade bila valid | LCD iPhone X INCELL Merek Alfa |
| Sparepart multi-model / code-centric | Jenis + kode referensi utama + pembeda + merek produk | Baterai BM47 Merek Alfa |
| Aksesori universal | Jenis + spesifikasi utama + merek/model produk | Kabel USB-C 60 W 1 m Merek Beta |
| Perangkat utuh | Merek + model + kapasitas/warna/revisi pembeda | Samsung Galaxy A55 5G 8/256 GB Awesome Navy (contoh label, bukan data SKU aktual) |
| Bahan habis pakai | Jenis + ukuran/netto + merek jika relevan | Lem B7000 50 ml Merek Beta |
| Alat kerja | Jenis alat + model/spesifikasi + merek | Obeng Presisi T5 Merek Beta |

`LCD` dipakai sebagai istilah operasional ilustratif dari contoh Planning. Jika kategori memilih `Display` untuk mencakup teknologi LCD dan OLED, pertahankan istilah yang tidak membuat klaim teknis keliru; nama pencarian lama bisa menjadi alias. Contoh perangkat/part bukan bukti fitment, kapasitas atau keaslian.

### 5.4 Nama Produk, Display Name, Group Name dan kode

| Data | Contoh simulasi | Tujuan |
|---|---|---|
| Nama Produk | LCD iPhone X INCELL Merek Alfa | Identifikasi operasional SKU |
| Nama Display | LCD iPhone X INCELL | Opsional untuk tampilan ringkas; tidak boleh menyembunyikan pembeda material yang diperlukan |
| Nama Group | LCD iPhone X | Kebutuhan agregat, bukan barang yang diposting |
| SKU | PRD-000101 | Kode internal contoh |
| Kode Supplier A | A-X-INC-01 | Referensi dalam konteks Supplier A |
| Kode Supplier B | B-7851 | Referensi dalam konteks Supplier B |
| Alias | LCD IP X INCELL | Memudahkan pencarian, bukan bukti identitas |

Rekomendasi SKU: kode internal yang tidak terlalu mengikat kategori, nama, cabang atau Supplier agar perubahan atribut tidak memicu perubahan kode. `PRD-000101` hanya ilustrasi, bukan format resmi. Stable ID dan SKU dipisahkan secara semantik, perubahan SKU harus terkontrol dengan lineage. Exact scope uniqueness dan aturan penomoran perlu keputusan.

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

Sumber asli menghitung kebutuhan per SKU per cabang. Group-first merupakan refinement kebijakan lokal baru (01–12), bukan formula yang sudah terintegrasi dengan baseline sumber. Cart berarti daftar rencana aktif. Rencana bukan pesanan supplier, bukan stok dan bukan jaminan penerimaan. Hindari memasukkan seluruh daftar rencana historis ke Pipeline. Jika fakta confirmed incoming tidak tersedia, jangan menampilkan 0 sebagai fakta. Mekanisme transaksi lanjutan di luar scope.

### 7.2 Group-first dan substitusi (kebijakan C-L; formula konseptual)

1. Hitung target komposisi setiap SKU dari histori penjualan; hitung Min Group dari Auto atau input Manual per cabang.
2. Tentukan stok layak dan proyeksi supply yang sah dengan satuan sama; hitung gap total Group, bukan jumlah semua gap positif SKU. Ketidakseimbangan SKU tetap terlihat.
3. Surplus stok aktual Group sumber = MAX(0, stok aktual layak - target Group sumber), dengan komitmen lain diperhitungkan sekali, bukan dikurangi dua kali. Pipeline tidak menjadi surplus otomatis.
4. Alokasikan hanya surplus eligible ke Group tujuan melalui relasi substitusi yang disetujui; kebutuhan sumber dilindungi; kapasitas SKU terbatas; kebutuhan tujuan dibatasi gap; satu unit tidak boleh dipakai dua kali. Evaluasi semua kebutuhan terkait dan prioritas yang disetujui. Tidak otomatis mengikuti relasi transitif. Alokasi ini analitis, bukan reserve/posting.
5. Kebutuhan tersisa Group menjadi batas rekomendasi normal; prioritaskan SKU sendiri yang kekurangan komposisi. SKU lintas Group boleh dipilih user secara eksplisit. Qty manual boleh melebihi rekomendasi jika disengaja dan terlihat alasannya.
6. Simpan asal kebutuhan (Group/cabang) dan SKU pemenuh, kuantitas serta basis analisis. Jika rencana aktif memang mengurangi kebutuhan tindakan baru, atribusikan eksklusif ke kebutuhan tujuan, bukan juga kebutuhan Group asal SKU. Jangan menyamakan rencana dengan confirmed incoming. Re-evaluasi berdasarkan snapshot baru; rencana lama jangan dianggap masih aktif tanpa status yang jelas.
7. Tampilan membedakan stok aktual, estimasi, cakupan substitusi, gap stok, dan kebutuhan tindakan baru. Istilah Cakupan Substitusi tidak identik dengan Fulfillment Coverage pada baseline Planning (LC-PUR-PLN-43–46/48R). Mekanisme lifecycle rencana dan data pesanan eksternal masih P; tidak ada rumus universal Masih Kurang yang disahkan untuk rancangan ini.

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

Multi-Group allocation: A surplus 3 dapat ke C atau D, B surplus 2 hanya ke C; C dan D masing-masing gap 3. A→D 3 dan B→C 2 menyisakan 1. A→C 3 saja menyisakan 3 walau B masih surplus. Algoritma final (mis. maximum flow dengan prioritas) belum ditetapkan; tidak perlu solver bila kasus operasional tidak membutuhkannya. Prioritas risiko dan kebutuhan kuantitas berbeda; P1/P2/P3/Monitor dari Planning merupakan referensi, penerapan tepat untuk rancangan ini masih perlu disesuaikan data yang tersedia.

Lintas Group planned purchase: A target 5 stok 4, B target 3 stok 0, rencana OGS 3 untuk B → gap fisik A 1 B 3; jika rencana aktif diperhitungkan sebagai tindakan yang sudah direncanakan, kebutuhan tindakan baru A 1 B 0. Tidak boleh mengklaim A cukup dari tiga unit yang sama. Bila daftar dibatalkan, kebutuhan B kembali terbuka sesuai analisis terbaru. Kondisi stok aktual dihitung ulang dari fakta stok terbaru.

### 7.4 Batch 2D usulan yang belum disahkan

- 13: Auto 0 untuk no-history valid (aturan sumber sudah C-S); Manual tetap menunjukkan gap Group, distribusi SKU manual bila tidak ada histori. Jangan mengarang pembagian merata.
- 14: kandidat largest remainder untuk unit bulat. Target Manual 5 dengan proporsi 50/30/20% → raw 2.5/1.5/1; floor 2/1/1, sisa 1 → 3/1/1 dengan tie-break penjualan terbesar lalu key stabil. Auto rounding per SKU tetap. Distribusi gap Group-first terkontrol, detail tie-break dan eligibility belum final.
- 15: penjualan 6 selama 30 hari → rata-rata 0.2; horizon 10 → Min 2. Jika tersedia hanya 5 hari, rasio 6/5 × 10 = 12 merupakan eksperimen, bukan formula yang diadopsi. Stockout dapat mengaburkan demand; pertahankan hari kalender dan informasi bila histori valid, jangan menebak lost sales atau menggandakan demand substitusi.

## 8. Flow bisnis Rencana Pembelian dan rancangan halaman

### 8.1 Alur kerja

1. Siapkan Master Produk: kategori, SKU, satuan, eligibility, Group opsional dan Compatible sesuai fakta.
2. Siapkan Master Group: kriteria kategori/required compatible, anggota terkonfirmasi, mode Min Stock dan target Manual per cabang, parameter Auto sesuai kebijakan, relasi substitusi terarah yang disetujui.
3. Buka Rencana Pembelian; pilih satu atau beberapa cabang, periode penjualan, dan filter kondisi stok/movement/Group sesuai kebutuhan.
4. Hitung target per SKU per cabang, pembulatan Auto per SKU, agregasikan ke Group; hitung gap Group, komposisi, dan substitusi eligible sesuai §7. Analisis per cabang dahulu, bukan menutupi kekurangan cabang dengan surplus cabang lain.
5. Tinjau daftar Group berdasarkan prioritas dan kebutuhan. Buka detail SKU/brand; lihat penjualan, stok, target dan rekomendasi. Urutkan SKU berdasarkan penjualan lebih tinggi sebagai baseline tampilan.
6. Isi Qty manual (+/−/input) atau panggil Auto Qty. Aksi Isi Semua Qty Otomatis hanya mengisi input kosong/0, tidak menimpa pilihan manual dan tidak otomatis menambahkan ke Cart. Pilihan SKU lintas Group harus eksplisit dan eligible.
7. Add to Cart per SKU/baris. Validasi ulang fakta material; jika rekomendasi berubah beri tahu, jangan menimpa Qty user diam-diam. Jika SKU sudah berada di Cart, tampilkan Qty lama, tambahan dan hasil, minta tindakan eksplisit. Perubahan periode/cabang menandai pilihan yang sudah disiapkan untuk review, bukan menghapusnya diam-diam.
8. Daftar rencana menyimpan SKU, Qty final, Group asal kebutuhan, cabang dan kontribusi cabang, periode, Auto Qty saat ditambahkan dan dasar/waktu analisis. Cart adalah rencana, bukan transaksi atau jaminan stok. Perubahan/pembatalan rencana memicu evaluasi ulang kebutuhan. Flow berakhir pada daftar rencana.

Langkah 3, 5–8 mengikuti LC-PUR-PLN-01–04, 10–15, 17, 21/22/25/29/30/36/37; penyempurnaan Group-first/substitusi mengikuti C-L 04–12. Exact integrasi aturan baru dengan perhitungan lama belum menjadi formula teknis final.

### 8.2 Halaman dan informasi

| Halaman | Isi/aksi utama |
|---|---|
| Daftar Item | Nama, SKU, kategori, Group, Brand Produk, Compatible, stok sesuai scope; cari nama/SKU/kode/alias, filter kategori + Compatible independen dari Group; filter Brand memakai data aktual |
| Tambah/Edit Produk | Field §3, conditional field sesuai jenis barang, validasi relasi |
| Master Group | Nama, kategori, required Compatible, anggota, kriteria bisnis, Min Stock dan relasi substitusi; §4 |
| Master referensi | Kategori, Master Brand bersama (Device/Product), Device Model, satuan dan atribut sesuai kebutuhan; lihat §4.1 |
| Rencana Pembelian | Group → detail SKU; prioritas, penjualan + Movement, stok, Min Stock, Cart, kekurangan, informasi substitusi, Qty dan aksi |
| Daftar Rencana | SKU/Qty, asal kebutuhan, scope cabang, basis analisis, edit Qty |

Rancangan halaman adaptasi dalam tabel ini bukan layout UI final. Estimasi Stok dan Estimasi Belanja dapat tersedia sebagai informasi opsional (LC-PUR-PLN-50–52). Harga estimasi bila tersedia: harga Supplier sah terkini, lalu referensi pembelian terakhir, lalu unknown. Estimasi belanja dan anggaran bersifat advisory; tidak otomatis memotong Qty (LC-PUR-PLN-42). Supplier tidak wajib sebelum Add to Cart (33).

### 8.3 Filter, status dan prioritas

Kondisi Stok, Periode Penjualan, Movement, Belum Diproses, Masih Kurang, Stok 0 adalah konsep filter Planning. Quick Filter merupakan preset filter biasa yang terlihat dan dapat diubah, bukan state tersembunyi. Stok 0 berarti fisik nol, terlepas dari Min Stock. Movement Cepat/Sedang/Lambat tidak menggunakan threshold yang diada-adakan. Prioritas P1/P2/P3/Monitor adalah sinyal risiko yang dapat dijelaskan; bukan skor AI. Baseline lama: P1 stok kosong masih kurang, P2 stok positif tetapi masih kurang, P3 kekurangan lebih rendah urgensinya, Monitor stok fisik kurang tetapi cakupan memadai. Refinement 55 menjaga risiko tetap terlihat walaupun kebutuhan sudah memiliki proses aktif. Prioritas akhir setelah substitusi belum ditetapkan rinci.

Belum Diproses (07R) berarti kebutuhan belum memiliki proses pengadaan aktif atau firm coverage yang sah, bukan semata Pipeline = 0. Masih Kurang (48R) menunjukkan jumlah yang masih membutuhkan tindakan baru; berbeda dari gap stok aktual/proyeksi. Fakta proses pemenuhan yang sah dapat menghindari tindakan duplikat tanpa dianggap stok aktual atau confirmed incoming. Tidak perlu merancang tahapan eksekusinya dalam dokumen ini. Jika fakta tidak diketahui, jangan menyatakannya nol. Exact formula tindakan baru untuk scope ini belum final.

## 9. Pemeriksaan skenario dan batas keputusan

Skenario penerimaan konseptual: filter Y22 menemukan ketiga SKU, Y21 hanya OGS dan LF; satu SKU tidak dapat menjadi anggota dua Group aktif; Meeto tidak masuk Group yang mewajibkan Y21; kandidat Group tidak auto-assign; kelebihan komposisi dalam Group tidak memaksa pembelian; hanya surplus aktual eligible pada cabang sama yang boleh dialokasikan ke Group lain; satu kuantitas dipakai sekali; stok aktual, rencana dan outstanding dipisahkan; Qty manual tidak ditimpa tanpa persetujuan. Skenario numerik di §7 adalah contoh perhitungan, bukan pengujian sistem.

Hal yang masih terbuka dalam scope:
- Q-PDM-GRP-13–15 belum dijawab secara eksplisit (lihat register dan §7.4). Baseline Auto 0/no-history dan hari kalender sudah berlaku pada keputusan sumber; perluasan fallback Manual, metode pembulatan dan informasi stockout belum disahkan.
- Prinsip Master Brand BRD-01–10 sudah C-L. Kamus klasifikasi Brand/Grade/Variant (termasuk penempatan pembeda OGS/LF), requiredness final field, format SKU/nama/alias, representasi unknown/unbranded, status fitment, detail merge/otorisasi dan validasi UI masih berupa rancangan.
- Cara memasukkan produk Non-Group ke analisis, Group kosong, perubahan anggota/compatible yang membuat Group tidak eligible, parameter Auto yang tepat, prioritas/tie-break alokasi, model perhitungan eksklusif untuk rencana lintas Group, lifecycle daftar rencana dan definisi final Masih Kurang masih belum tuntas. Jangan mengisi gap tersebut dengan keputusan implisit.

## 10. Jejak keputusan dan status handoff

Referensi semantik: Master Product & Catalog v0.9 (2026-11-01; Q-PDM-01–27 dan refinements 05R/09R/17R; Annex C §12 untuk penamaan), Rencana Pembelian Produk v0.3 (2026-11-05; effective head termasuk 07R, 48R, 53–55 dan register §4.1–4.8 pada historical annex), catatan Produk Fisik v0.1 (2026-12-03), keputusan eksplisit Group & Compatibility Batch 1–2C serta usulan Batch 2D. ID dipertahankan untuk keterlacakan, bukan dependensi terhadap proyek atau dokumen lain saat membaca handoff.

Tambahan v0.4 (2026-12-04): persetujuan rekomendasi Master Brand pada diskusi terbaru; sumber Product & Catalog Q-PDM-08/13/15 dan Annex C tentang pemisahan peran merek hanya mendukung semantik dasarnya, bukan bukti keputusan historis shared Brand Master atau Brand–Category. Rujukan benchmark pembahasan: GS1 Global Data Model (Brand Name/Brand Owner Name), Akeneo Reference Entities dan Catalog Structure; rekomendasi Hybrid/soft filter dan konteks Device/Product merupakan pilihan desain lokal, bukan kewajiban standar. Tidak dilakukan benchmark eksternal baru dalam pembaruan ini.

**Riwayat perubahan v0.4:** register §2.1 dan spesifikasi §4.1 ditambahkan; field Brand/Compatible §3, cardinality §4, kebutuhan fakta §6, halaman §8 dan status §9–10 diselaraskan. Seluruh Q-PDM-GRP-01–15 dan perhitungan §7 dipertahankan. Handoff Rencana Pembelian Tabel, Filter & Detail SKU v1.0 tetap merupakan acuan UX pendamping; rujuk v0.4 ini sebagai versi terbaru untuk aturan bisnis walaupun dokumen UX masih menyebut v0.3.

Status: 22 keputusan lokal handoff (12 Group + 10 Brand), 3 Proposed. Dokumen ini merupakan ekstraksi scope yang mandiri dan netral; bukan pengesahan seluruh desain teknis. Tidak mengubah sumber awal, tidak mengklaim implementasi atau pengujian produksi. Cukup sebagai bahan pembahasan/desain lanjutan; topik terbuka hanya perlu diselesaikan bila dibutuhkan oleh scope penerima.
