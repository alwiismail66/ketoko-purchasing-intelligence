# Data Gaps & Master Parameter Lokal (Persiapan Fase 1)

Dokumen ini merangkum data penting untuk **Purchasing Intelligence** bisnis retail sparepart multi-cabang yang **tidak tersedia secara native** pada halaman/laporan standar Ketoko, beserta rancangan tabel referensi lokal yang perlu disiapkan secara manual oleh tim purchasing pada Fase 1.

> **Catatan:** Jangan menyimpan data rahasia supplier/harga aktual di file markdown ini. Tabel di bawah ini hanya skema/template referensi.

---

## 1. `supplier_parameters` (Menutup Gap Lead Time & Jadwal Order)

`Daftar Supplier` (`/listsupp`) tidak memiliki kolom *lead time* maupun *payment terms*.

| Kolom | Tipe | Penjelasan |
|---|---|---|
| `kode_supplier` | string (PK) | Sesuai `Kode` supplier di Ketoko |
| `default_lead_time_days` | integer | Estimasi rata-rata hari dari PO dikirim hingga barang tiba di `TSGD`/cabang |
| `lead_time_std_days` | float | Deviasi keterlambatan supplier (untuk perhitungan *Safety Stock*) |
| `min_order_value` | numeric | Minimum nilai order per PO (opsional) |
| `order_cycle_days` | integer | Frekuensi rutinitas order ke supplier ini (mis. 7, 14, atau 30 hari) |
| `is_active` | boolean | Status aktif supplier |

---

## 2. `sku_purchasing_rules` (Menutup Gap MOQ, Kelipatan Order & Status Produk)

Untuk mencegah rekomendasi order pada sparepart *end-of-life* atau kuantitas yang tidak sesuai pak/karton supplier.

| Kolom | Tipe | Penjelasan |
|---|---|---|
| `kode_item` | string (PK) | Sesuai `Kode Item` di Ketoko |
| `purchasing_status` | enum | `ACTIVE`, `PHASE_OUT`, `DISCONTINUED`, `DO_NOT_REORDER` |
| `moq_qty` | integer | Minimum Order Quantity |
| `order_multiple` | integer | Kelipatan order (mis. 1, 5, 10 pcs/pack) |
| `service_level_target` | float | Target ketersediaan (mis. `0.98` untuk kelas A, `0.95` kelas B, `0.90` kelas C) |
| `preferred_supplier_code` | string | Supplier utama jika satu SKU dibeli dari beberapa supplier |

---

## 3. `sku_equivalence_group` (Karakteristik Khusus Sparepart: Kompatibilitas & Substitusi)

> **Aturan Keras:** Jangan pernah mengasumsikan dua SKU sparepart dapat saling menggantikan hanya berdasarkan kemiripan nama (mis. perbedaan kualitas OEM/ORI, versi konektor, atau seri HP). Pengelompokan harus **dikurasi manual** oleh teknisi/purchasing.

| Kolom | Tipe | Penjelasan |
|---|---|---|
| `group_id` | string | ID grup kompatibilitas (mis. `LCD-A12-COMPAT`) |
| `kode_item` | string | `Kode Item` di Ketoko |
| `equivalence_type` | enum | `EXACT_SUBSTITUTE` (bisa saling menggantikan penuh) atau `UPGRADE_ONLY` (satu arah) |
| `priority_rank` | integer | Prioritas SKU yang diutamakan saat membuat rekomendasi pembelian |
| `verified_by` | string | Nama/inisial penanggung jawab yang memverifikasi kompatibilitas |
| `verified_date` | date | Tanggal verifikasi terakhir |
