# Changelog — Dokumentasi & Peta UI Ketoko

Semua perubahan versi aplikasi Ketoko, perubahan UI/UX, penambahan verifikasi laporan, atau pembaruan arsitektur dicatat di sini agar AI agent (Antigravity, Codex, dll.) mengetahui apakah dokumentasi masih mutakhir.

## [0.2.1] — 2026-12-03 (Relokasi Proyek & Living Document Ide/Asumsi)

- **Relokasi Proyek:** Dipindahkan dari `~/.gemini/antigravity/scratch/ketoko-purchasing-intelligence` ke `/home/alwi/alwi/Work/ketoko-purchasing-intelligence`.
- **Ditambahkan:**
  - `docs/04-ideas-and-assumptions.md` — *living document* untuk mencatat visi Companion App (Laravel + PHP terbaru dengan fondasi UI/UX seperti proyek HRD), ide *Excel Diff & Safety Validator*, *Multi-Supplier Split Order*, *Multi-Branch Rack Locator*, serta daftar asumsi `UNVERIFIED` yang harus diuji sebelum implementasi.

## [0.2.0] — 2026-12-01 (Playwright 3-Layer Guard & Deterministic Engine)

- **Terverifikasi pada akun `SVC_PURCHASING`:**
  - `-- Semua Gudang --` didukung pada `Laporan Mutasi Item`, `Laporan Penjualan Per Item`, dan `Laporan Pesanan Pembelian`.
  - Ekspor Stimulsoft **`Save → Data → Csv (Data only)`** menghasilkan CSV tabular bersih tanpa *merged cells* (`mutasi_item.csv`, `penjualan_per_item_30d.csv`, `pesanan_pembelian_open.csv`).
  - Catatan keamanan: tombol `Disain`/`Baru`/`Hapus` dan menu sidebar masih dirender di DOM pada akun read-only (Ketoko menegakkan pembatasan di sisi server), sehingga *Layer 2 Network Guard* dan *Layer 3 UI Denylist* tetap wajib aktif.
- **Ditambahkan:**
  - `package.json` & `.env.example` (`playwright-core`, `exceljs`, `dotenv`; memanfaatkan browser Chromium eksisting di `~/.cache/ms-playwright`).
  - `src/security-guard.mjs` & `src/test-security-guard.mjs` — 3 lapis pengaman read-only (Account + Network + Route/UI) beserta unit test.
  - `src/fetch-reports.mjs` — Standalone Playwright script untuk penarikan laporan CSV resmi.
  - `src/analyze-purchasing.mjs` — *Deterministic Purchasing Intelligence Engine* & generator Excel multi-sheet (`--target-days`, `--lead-time`, `--budget`).

## [0.1.0] — 2026-12-01 (Baseline Read-Only Audit)

- **Ketoko Version Terverifikasi:** `Ketoko.co.id 2.3.1.3` (Angular 11.2.1 + DevExtreme + Stimulsoft Reports.JS).
- **Ditambahkan:**
  - `AGENTS.md` — protokol *strict read-only* lintas agent dan aturan anti *full-scan* ulang.
  - `docs/01-audit-report.md` — laporan lengkap audit read-only (Deliverables A–H + Validasi Akhir).
  - `docs/02-ketoko-ui-map.md` — peta cepat 6 Dept./Gudang, 7 halaman daftar, 7 laporan kunci, engine Stimulsoft, dan denylist tombol.
  - `docs/03-data-gaps-and-parameters.md` — skema master parameter lokal (lead time, MOQ, substitusi SKU sparepart).
  - `.gitignore` — proteksi ketat agar data mentah, kredensial, dan session tidak pernah ter-commit ke Git.
