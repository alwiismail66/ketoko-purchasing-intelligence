# Ketoko Purchasing Intelligence

Repository dokumentasi, peta UI, dan basis pengetahuan untuk evaluasi serta pengembangan sistem monitoring persediaan dan rekomendasi pembelian (Purchasing Intelligence) berbasis data **Ketoko POS** (`https://pos.ketoko.co.id/`).

## Status Proyek Saat Ini

- **Fase Aktif:** **Fase 0 — Audit Selesai & Prasyarat Tata Kelola** (Docs-only; belum ada kode, dependency, maupun script otomatisasi).
- **Baseline Versi Ketoko Terverifikasi:** `Ketoko.co.id 2.3.1.3` (Angular 11.2.1 + DevExtreme + Stimulsoft Reports.JS).
- **Tanggal Audit Baseline:** 1 Desember 2026.

### Prasyarat Sebelum Lanjut ke Implementasi
1. Membuat role & akun khusus **Read-Only** di Ketoko (`Pengaturan → Data User → Kelompok Akses User` & `Daftar User`).
2. Konfirmasi resmi ke pihak Ketoko mengenai kebijakan *browser automation* / ketersediaan API resmi.
3. Validasi sampel manual opsi **`Export Data Only`** / **`Data → CSV`** pada 4 laporan inti (`Mutasi Item`, `Penjualan Per Item`, `Pesanan Pembelian`, `Pembelian Per Item`).

## Struktur Dokumen

- [`AGENTS.md`](./AGENTS.md) — Aturan wajib lintas AI agent (**Antigravity**, **Codex**, dll.): protokol *strict read-only* & larangan *full scan* ulang kecuali ada update/anomali UI.
- [`docs/01-audit-report.md`](./docs/01-audit-report.md) — Laporan lengkap Audit Read-Only (Deliverables A–H + Validasi Akhir).
- [`docs/02-ketoko-ui-map.md`](./docs/02-ketoko-ui-map.md) — Peta cepat UI Ketoko `2.3.1.3` (kode cabang, route, filter, kolom, engine ekspor, daftar tombol berbahaya, dan daftar item yang belum diverifikasi).
- [`docs/03-data-gaps-and-parameters.md`](./docs/03-data-gaps-and-parameters.md) — Rancangan parameter lokal untuk menutup *data gap* sparepart (Lead Time, MOQ, substitusi/kompatibilitas SKU).
- [`docs/CHANGELOG.md`](./docs/CHANGELOG.md) — Catatan versi Ketoko dan pembaruan dokumen saat terjadi perubahan UI/UX.

## Panduan Pindah PC / Multi-Agent (Antigravity & Codex)

1. Push repository ini ke **private Git repository** (GitHub/GitLab/Gitea internal). **Pastikan repo bersifat Private.**
2. Di PC baru, lakukan `git clone <url-private-repo>`.
3. Buka folder ini sebagai workspace di **Antigravity** atau **Codex**:
   - **Codex** otomatis membaca `AGENTS.md` di root proyek.
   - **Antigravity** dapat diarahkan membaca `AGENTS.md` dan `docs/02-ketoko-ui-map.md` di awal sesi agar tidak mengulang *full scan* ke Ketoko produksi.
4. Jangan pernah menyimpan atau men-commit file ekspor bisnis mentah (`.xlsx`/`.csv`), `.env`, atau session browser ke Git (sudah diblokir di `.gitignore`).
