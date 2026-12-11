# Ketoko Purchasing Intelligence

Repository dokumentasi, peta UI, dan basis pengetahuan untuk evaluasi serta pengembangan sistem monitoring persediaan dan rekomendasi pembelian (Purchasing Intelligence) berbasis data **Ketoko POS** (`https://pos.ketoko.co.id/`).

## Status Proyek Saat Ini

- **Fase Aktif:** **MVP Companion App (Tahap 1–3) Selesai & Teruji** — Aplikasi web **Laravel 13 + PHP 8.3 + MySQL 8.0** berada di subfolder [`web/`](./web) (20/20 PHPUnit tests PASSED). Script Playwright 3-Layer Read-Only Security Guard tetap tersedia di root.
- **Baseline Versi Ketoko Terverifikasi:** `Ketoko.co.id 2.3.1.3` (Angular 11.2.1 + DevExtreme + Stimulsoft Reports.JS).
- **Akun Read-Only Terverifikasi:** `SVC_PURCHASING`.

## Cara Menjalankan Companion App (`web/`)

```bash
# Pastikan container MySQL lokal aktif (jika memakai Podman)
podman start mysql-tolerant

# Jalankan aplikasi web lokal (Laravel 13)
cd web && php artisan serve --host=127.0.0.1 --port=8010
# Buka: http://127.0.0.1:8010

# Jalankan seluruh PHPUnit test (oracle rumus, impor 2 lapis, master & export Excel)
cd web && php artisan test
```

## Cara Pakai Cepat (Script Penarik Laporan Ketoko di Root)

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

## Cara Pakai Cepat: Transfer Picking TSGD → 4 Cabang (`TSBJ`, `TSBS`, `TSSR`, `UTM`)

Tersedia 2 mode kerja (panduan lengkap beserta kelemahan & solusinya ada di [`docs/templates/SOP_Transfer_Picking_TSGD.md`](./docs/templates/SOP_Transfer_Picking_TSGD.md)):

- **Opsi A (Manual Excel/Calc untuk admin di PC mana saja):** pakai template [`docs/templates/Transfer_Picking_Workbook.xlsx`](./docs/templates/Transfer_Picking_Workbook.xlsx). Rebuild template bila perlu:
  ```bash
  npm run template:transfer
  ```
- **Opsi B (1-Klik otomatis — jalan di Linux, Windows, & macOS):** download 5 file MRT dari Ketoko (`Stok Ready Gudang TSGD` + 4x `PO Khusus Grup` per cabang), lalu jalankan:
  ```bash
  # Dari dalam folder proyek (default baca ~/Downloads):
  npm run transfer:picking

  # Disarankan: baca dari 1 folder khusus agar tidak tercampur file kemarin
  npm run transfer:picking -- --dir ~/Downloads/transfer

  # Strategi habiskan stok SKU kecil dulu (default: fast-pick = stok terbanyak dulu)
  npm run transfer:picking -- --dir ~/Downloads/transfer --strategy cleanup

  # Menjalankan dari folder MANA SAJA tanpa cd ke folder proyek:
  node /home/alwi/alwi/Work/ketoko-purchasing-intelligence/src/generate-transfer-picking.mjs --dir ~/Downloads/transfer
  ```
  Output otomatis tersimpan di `~/Downloads/Picking_Transfer_Output/Picking_Transfer_TSGD_YYYY-MM-DD.xlsx` (folder dibuat otomatis; 17 kolom ringkas, 0 baris kosong, 3 sheet).

## Cara Pakai Cepat: Analisa Lost Sales (PDF/SS WA → Excel 7 Sheet)

Panduan lengkap, struktur folder snapshot per tanggal, serta daftar kelemahan & solusinya tersedia di [`docs/templates/SOP_Analisa_Lost_Sales_Excel.md`](./docs/templates/SOP_Analisa_Lost_Sales_Excel.md):

1. Buat folder tanggal di `~/Downloads/Lost_Sales/YYYY-MM-DD/` lalu taruh PDF/screenshot WA Lost Sales hari itu (+ opsional `Stok_Ready_TSGD*.xlsx`, `Outstanding_PO*.xlsx` untuk cegah order dobel, dan `Datasheet-O-*.xlsx` jika ada update master).
2. Minta AI memproses folder snapshot tersebut sesuai SOP, atau jalankan generator lintas OS secara langsung bila sudah ada `lost_sales.json`:
   ```bash
   python3 scripts/generate_lost_sales_excel.py \
     --input lost_sales.json \
     --snapshot-dir ~/Downloads/Lost_Sales/2026-12-10
   ```
   Output otomatis tersimpan di dalam folder snapshot yang sama (`~/Downloads/Lost_Sales/<tanggal>/Analisa_Lost_Sales_<tanggal>.xlsx`, 7 sheet ramping, anti-timpa).

## Struktur Dokumen

- [`AGENTS.md`](./AGENTS.md) — Aturan wajib lintas AI agent (**Antigravity**, **Codex**, dll.): protokol *strict read-only* & larangan *full scan* ulang kecuali ada update/anomali UI.
- [`docs/01-audit-report.md`](./docs/01-audit-report.md) — Laporan lengkap Audit Read-Only (Deliverables A–H + Validasi Akhir).
- [`docs/02-ketoko-ui-map.md`](./docs/02-ketoko-ui-map.md) — Peta cepat UI Ketoko `2.3.1.3` (kode cabang, route, filter, kolom, engine ekspor, daftar tombol berbahaya, dan daftar item yang belum diverifikasi).
- [`docs/03-data-gaps-and-parameters.md`](./docs/03-data-gaps-and-parameters.md) — Rancangan awal parameter lokal pada Fase 1 *(catatan: untuk desain aplikasi lanjutan, mengacu ke `docs/05-reference-governance.md`)*.
- [`docs/04-ideas-and-assumptions.md`](./docs/04-ideas-and-assumptions.md) — *Living document* berisi ide visi aplikasi Laravel Companion App, *Excel Diff Validator*, *Multi-Branch Rack Locator*, dan daftar asumsi (`A1`–`A5`) yang belum diverifikasi.
- [`docs/05-reference-governance.md`](./docs/05-reference-governance.md) — **Aturan wajib penggunaan & hierarki 3 dokumen referensi bisnis/UX** (tersimpan utuh di `docs/references/`), pemetaan `Confirmed` vs `Proposed`/`Open`, serta batas keras scope berhenti di **Cart / Daftar Rencana Pembelian**.
- [`docs/06-mvp-blueprint.md`](./docs/06-mvp-blueprint.md) — **Blueprint Ringkas MVP** Laravel 13 (`web/` + MariaDB/MySQL): arsitektur database 2 lapis (*Mirror Ketoko* vs *Local Enrichment*), rumus terpadu *Group-first + Substitusi + Cart Aktif* beserta skenario oracle, peta 6 halaman, dan rencana *Vertical Slice*.
- [`docs/design/01-hrd-ui-ux-benchmark-audit.md`](./docs/design/01-hrd-ui-ux-benchmark-audit.md) & [`docs/design/02-ui-foundation-contract.md`](./docs/design/02-ui-foundation-contract.md) — **Referensi & Kontrak Fondasi UI/UX Bersama** (hasil audit *read-only* proyek HRD + aturan anti full-scan HRD untuk seluruh AI agent ke depan).
- [`docs/CHANGELOG.md`](./docs/CHANGELOG.md) — Catatan versi Ketoko dan pembaruan dokumen saat terjadi perubahan UI/UX.

## Panduan Pindah PC / Multi-Agent (Antigravity & Codex)

1. Push repository ini ke **private Git repository** (GitHub/GitLab/Gitea internal). **Pastikan repo bersifat Private.**
2. Di PC baru, lakukan `git clone <url-private-repo>`.
3. Buka folder ini sebagai workspace di **Antigravity** atau **Codex**:
   - **Codex** otomatis membaca `AGENTS.md` di root proyek.
   - **Antigravity** dapat diarahkan membaca `AGENTS.md` dan `docs/02-ketoko-ui-map.md` di awal sesi agar tidak mengulang *full scan* ke Ketoko produksi.
4. Jangan pernah menyimpan atau men-commit file ekspor bisnis mentah (`.xlsx`/`.csv`), `.env`, atau session browser ke Git (sudah diblokir di `.gitignore`).
