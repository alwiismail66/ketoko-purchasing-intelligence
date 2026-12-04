# Kontrak Fondasi UI/UX Bersama — Ketoko Companion App

- **Status:** **ATURAN WAJIB LINTAS-AGENT** (berlaku untuk seluruh halaman baru maupun perombakan UI di `web/`).
- **Stack Frontend Resmi (Disetujui 2026-12-04):** **Laravel 13 Blade Components (`<x-ui.*>`) + Tailwind CSS v4 + CSS Design Tokens HRD + Alpine.js + Tom Select + SweetAlert2** *(nol Bootstrap, nol jQuery, nol DataTables, nol Select2)*.
- **Acuan Pembanding:** [`01-hrd-ui-ux-benchmark-audit.md`](./01-hrd-ui-ux-benchmark-audit.md) *(hasil ekstraksi read-only dari `hrd.tolerant-smartphone`, tanpa perlu full scan ulang HRD)*.

---

## 1. Wajib Dibaca & Dipatuhi Sebelum Membuat atau Mengubah UI

1. **Gunakan Komponen Blade Fondasi (`<x-ui.*>`) — Dilarang Markup Mentah:**
   - Wadah halaman: `<x-ui.page-workspace>` (mode default `workspace` atau `canvas` untuk halaman analitik/multi-kartu).
   - Tabel data: `<x-ui.table variant="standard|wide|compact">` + toolbar `<x-ui.table-expand>` + footer `<x-ui.table-footer>` (pilihan `Baris: 10 | 25 | 50 | 100`).
   - Filter: `<x-ui.filter-panel>` (disclosure + draft badge `Belum diterapkan` + tombol `Terapkan`/`Batalkan`/`Reset` + dukungan Filter Drawer/Bottom Sheet).
   - Multi-select (Scope Cabang, Required Compatible): `<x-ui.chip-combobox>` (1 kotak combobox + chip soft-primary + `Pilih Semua`/`Kosongkan`).
   - Tombol & Navigasi: `<x-ui.button>`, `<x-ui.header-action>`, `<x-ui.row-action>`, `<x-ui.section-nav>`.
   - Kartu KPI: `<x-ui.metric-card>` (varian `default` dan `feature` gradient).
   - Ikon: `<x-ui.icon name="...">` dari katalog SVG terpusat — **dilarang memakai emoji** pada sidebar, header, tombol, atau badge operasional.
2. **Standar Visual & Token Warna (Tolerant + Ocean, Light & Dark):**
   - Font utama: `'Plus Jakarta Sans', system-ui, sans-serif`.
   - Palette default **Tolerant** (`turquoise-blue`, `golden-tainoi`, `lavender`) + opsi **Ocean** (`persian-blue`, `aquamarine`, `supernova`), keduanya mendukung **Light / Dark / System** via `html[data-app-mode]` dan `html[data-app-palette]`.
   - Sidebar gelap (`--palette-raven-900`) dengan collapse rail `4rem`, flyout/tooltip, dan mobile off-canvas drawer; Topbar fixed `60px` dengan `Ctrl+K` Command Palette dan Appearance Switcher.
   - Header halaman selalu memakai gradient diagonal `120deg` bersama (`--ui-page-gradient`) dengan kotak ikon `36×36px` (root) atau tombol kembali `.ui-workspace-back` (detail/form).
3. **Standar Tabel Wajib (`data-ui-table`):**
   - Zebra stripe (`nth-child(even)`) + hover (`--ui-page-selected`).
   - Dual-Mode Sticky Header (`pt-page-sticky` / `pt-overflow-sticky`) + pin kolom identitas (`data-table-column="identity"`).
   - Mode **Expand (Fokus Layar Penuh)** dengan persistensi lintas pagination/per-page via `sessionStorage` + tombol **Filter Drawer / Bottom Sheet** di toolbar tabel.
   - Alignment semantik: teks kiri, angka kanan (`.ui-col-num` + `tabular-nums`), status/indikator pendek tengah (`.ui-col-center`), aksi rata tengah desktop (`.ui-col-actions`).
4. **Standar Interaksi & Keamanan Aksi:**
   - **Hierarchy by Scope:** Maksimal 1× `solid primary` per halaman; aksi baris tabel `soft primary` compact `32px`; risiko `soft danger` (naik ke `solid danger` hanya di dialog konfirmasi akhir).
   - **Dilarang `onsubmit="return confirm(...)"` atau `window.alert()`:** Wajib memakai dialog konfirmasi fondasi `data-ui-confirm` / `window.AppDialogs`.
   - **Dirty-Leave Guard:** Form edit/create wajib memasang `data-ui-dirty-guard` agar perubahan yang belum disimpan terlindungi saat user menekan tombol Kembali atau berpindah halaman.
   - **Bantuan Kontekstual:** Dilarang tooltip khusus hover yang rusak di perangkat sentuh; gunakan popover klik `<x-ui.info-help>` atau teks bantu terlihat.
5. **Gerbang Kualitas Otomatis (`npm run audit:ui`):**
   - Setelah fondasi dibangun, setiap perubahan UI di `web/` wajib lulus `npm run audit:ui` (pemeriksa otomatis: tidak ada `confirm()`, tidak ada `<table>` tanpa `data-ui-table`, tidak ada emoji di komponen navigasi/tombol, tidak ada inline style warna hardcoded yang melanggar token, dan seluruh halaman memakai `<x-ui.page-workspace>`).
   - Perbaikan bug pada komponen fondasi bersama wajib diterapkan di level komponen fondasi agar seluruh halaman konsumen konsisten sekaligus.

6. **Standar Presisi Visual & Kontrol Interaktif (Hasil Penyelarasan HRD):**
   - **Dark Mode Raven Scale:** `body` canvas `--palette-raven-950`, `--ui-surface: --palette-raven-900`, `--ui-subtle: --palette-raven-800`, `--ui-border: --palette-raven-700`, `--ui-border-strong: --palette-raven-600`, `--ui-text: --palette-raven-100`, `--ui-muted: --palette-raven-300`.
   - **Status Badge:** Rounded `6px` + titik warna `5px–6px` (`::before`) + palet `supernova` (warning), `aquamarine` (success), `crimson` (danger), `persian-blue`/`turquoise-blue` (info/sub).
   - **Table Header & Per-Page:** `thead th` Title Case (`12px`, `font-weight: 600`, `color: var(--ui-text)` — bukan uppercase muted); `per_page` aktif memakai soft tinted (`--ui-selected` + border `--ui-primary`).
   - **Dropdown `<select>`:** Wajib `appearance: none; padding-inline-end: 40px;` + custom SVG chevron `right 12px center` (light & dark stroke).
   - **Single Searchable Dropdown (Tom Select):** Mengikuti pola `Cabang / Lokasi Penempatan` HRD (`dropdown_input` search di dalam popup + ikon kaca pembesar + chevron rotasi `180°` + tanda `✓` pada opsi terpilih).
   - **Multi-Chip Combobox (`<x-ui.chip-select>`):** Mengikuti pola `Hak Akses (Role)` HRD (label + `<x-ui.info-help>` + tombol `Kosongkan`, chip primary lembut + tombol hapus bulat merah crimson `18×18px`, input search inline + dropdown opaque).
   - **Row Action Menu (`<x-ui.action-menu>` — tombol `⋮`):** Desktop memakai Native Popover API (*collision-aware*, tidak terpotong `overflow`, header + tombol `×`, item `44px`, separator sebelum danger); Mobile (`< 768px`) otomatis memakai Native `<dialog>` Action Sheet.
