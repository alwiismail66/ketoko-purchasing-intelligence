# Ketoko Purchasing Intelligence

Repository dokumentasi, peta UI, dan basis pengetahuan untuk evaluasi serta pengembangan sistem monitoring persediaan dan rekomendasi pembelian (Purchasing Intelligence) berbasis data **Ketoko POS** (`https://pos.ketoko.co.id/`).

## Status Proyek Saat Ini

- **Fase Aktif:** **Fase 1–2 Siap Pakai** — Environment Playwright (`playwright-core`), 3-Layer Read-Only Security Guard, dan *Deterministic Purchasing Intelligence Engine* (Excel Generator) sudah terpasang dan teruji.
- **Baseline Versi Ketoko Terverifikasi:** `Ketoko.co.id 2.3.1.3` (Angular 11.2.1 + DevExtreme + Stimulsoft Reports.JS).
- **Akun Read-Only Terverifikasi:** `SVC_PURCHASING`.

## Cara Pakai Cepat

```bash
# 1. Uji 3 lapis pengaman read-only (Account + Network + Route/UI)
npm run test:guard

# 2. Tarik laporan CSV resmi dari Ketoko (aman, 3-layer guard)
#    Opsi --manual-login agar tidak perlu menyimpan password di .env
node src/fetch-reports.mjs --manual-login --days=30

# 3. Jalankan analisa & buat Excel rencana pembelian di output/
npm run analyze

# Contoh simulasi dengan plafon budget Rp 25 juta & target stok 14 hari:
node src/analyze-purchasing.mjs --target-days=14 --budget=25000000 --lead-time=5
```

## Struktur Dokumen

- [`AGENTS.md`](./AGENTS.md) — Aturan wajib lintas AI agent (**Antigravity**, **Codex**, dll.): protokol *strict read-only* & larangan *full scan* ulang kecuali ada update/anomali UI.
- [`docs/01-audit-report.md`](./docs/01-audit-report.md) — Laporan lengkap Audit Read-Only (Deliverables A–H + Validasi Akhir).
- [`docs/02-ketoko-ui-map.md`](./docs/02-ketoko-ui-map.md) — Peta cepat UI Ketoko `2.3.1.3` (kode cabang, route, filter, kolom, engine ekspor, daftar tombol berbahaya, dan daftar item yang belum diverifikasi).
- [`docs/03-data-gaps-and-parameters.md`](./docs/03-data-gaps-and-parameters.md) — Rancangan parameter lokal untuk menutup *data gap* sparepart (Lead Time, MOQ, substitusi/kompatibilitas SKU).
- [`docs/04-ideas-and-assumptions.md`](./docs/04-ideas-and-assumptions.md) — *Living document* berisi ide visi aplikasi Laravel Companion App, *Excel Diff Validator*, *Multi-Branch Rack Locator*, dan daftar asumsi yang belum diverifikasi.
- [`docs/CHANGELOG.md`](./docs/CHANGELOG.md) — Catatan versi Ketoko dan pembaruan dokumen saat terjadi perubahan UI/UX.

## Panduan Pindah PC / Multi-Agent (Antigravity & Codex)

1. Push repository ini ke **private Git repository** (GitHub/GitLab/Gitea internal). **Pastikan repo bersifat Private.**
2. Di PC baru, lakukan `git clone <url-private-repo>`.
3. Buka folder ini sebagai workspace di **Antigravity** atau **Codex**:
   - **Codex** otomatis membaca `AGENTS.md` di root proyek.
   - **Antigravity** dapat diarahkan membaca `AGENTS.md` dan `docs/02-ketoko-ui-map.md` di awal sesi agar tidak mengulang *full scan* ke Ketoko produksi.
4. Jangan pernah menyimpan atau men-commit file ekspor bisnis mentah (`.xlsx`/`.csv`), `.env`, atau session browser ke Git (sudah diblokir di `.gitignore`).
