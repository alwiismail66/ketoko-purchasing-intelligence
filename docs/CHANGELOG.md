# Changelog — Dokumentasi & Peta UI Ketoko

Semua perubahan versi aplikasi Ketoko, perubahan UI/UX, penambahan verifikasi laporan, atau pembaruan arsitektur dicatat di sini agar AI agent (Antigravity, Codex, dll.) mengetahui apakah dokumentasi masih mutakhir.

## [0.1.0] — 2026-12-01 (Baseline Read-Only Audit)

- **Ketoko Version Terverifikasi:** `Ketoko.co.id 2.3.1.3` (Angular 11.2.1 + DevExtreme + Stimulsoft Reports.JS).
- **Ditambahkan:**
  - `AGENTS.md` — protokol *strict read-only* lintas agent dan aturan anti *full-scan* ulang.
  - `docs/01-audit-report.md` — laporan lengkap audit read-only (Deliverables A–H + Validasi Akhir).
  - `docs/02-ketoko-ui-map.md` — peta cepat 6 Dept./Gudang, 7 halaman daftar, 7 laporan kunci, engine Stimulsoft, dan denylist tombol.
  - `docs/03-data-gaps-and-parameters.md` — skema master parameter lokal (lead time, MOQ, substitusi SKU sparepart).
  - `.gitignore` — proteksi ketat agar data mentah, kredensial, dan session tidak pernah ter-commit ke Git.
