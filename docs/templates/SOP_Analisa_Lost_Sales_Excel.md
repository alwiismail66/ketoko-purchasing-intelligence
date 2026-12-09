# SOP & Template Format Excel — Analisa Lost Sales

Dokumen ini adalah standar format laporan **Analisa Lost Sales** untuk proyek **Ketoko Purchasing Intelligence**. Digunakan sebagai acuan tetap setiap kali pengguna meminta rekap laporan lost sales baru.

---

## 1. Lokasi File Acuan & Output

- **Datasheet Master (Acuan Pencocokan Grup `Rak`):**
  - Path lokal (diabaikan oleh `.gitignore`): `data/master/Datasheet_Master.xlsx`
  - Pengguna cukup menimpa/memperbarui file ini jika ada update master item dari Ketoko.
  - Kolom yang dipakai untuk pencocokan: `NamaItem`, `Rak` (nama grup), `Keterangan` (daftar kompatibilitas), dan `Jenis` (termasuk deteksi `STOP ORDER`).
- **Output Excel Hasil Generate:**
  - Selalu disimpan di folder **`/home/alwi/Downloads/`**.
  - **Wajib menyertakan tanggal/periode pada nama file** agar **tidak pernah menimpa** laporan tanggal sebelumnya, misalnya:
    - `/home/alwi/Downloads/Analisa_Lost_Sales_YYYY-MM-DD.xlsx` (untuk laporan 1 hari), atau
    - `/home/alwi/Downloads/Analisa_Lost_Sales_DD-DD_Bulan_YYYY.xlsx` (untuk rentang beberapa hari).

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
  - `Order` → item kosong yang aktif di Datasheet.
  - `Order (Item Baru)` → item baru `(B)` atau belum ada di Datasheet.
  - `Cek Dulu` → item yang berstatus `STOP ORDER` di Datasheet.
- **Nilai kolom `Keterangan`:**
  - Hindari istilah teknis seperti *"Ada di DB (Kosong)"* — cukup tulis **`Kosong`**, **`Baru`**, atau **`STOP ORDER`**.
  - **Pertahankan catatan kontekstual penting** bila ditemukan saat pencocokan, misalnya:
    - `Baru (Ada 2 SKU di DB namun status STOP ORDER (Rak kosong))`
    - `Baru (Di DB ada FLX FP OPPO A18 warna Light Blue & Black (warna Hijau belum ada))`
