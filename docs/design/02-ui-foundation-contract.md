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

7. **Tangga Kedalaman Visual 4 Lapis (*Visual Depth Ladder* — Anti-Flat & Anti-Norak):**
   - **Lapis 0 (Canvas):** `--ui-subtle` (Light) / `--palette-raven-950` (Dark).
   - **Lapis 1 (Surface & Tabel):** `--ui-surface` + border halus + zebra `--ui-subtle` + aksen garis kiri `3px` pada heading section/panel. Di dalam tabel, warna *soft* hanya masuk melalui **status badge** & **tombol aksi baris** (`soft primary`), bukan mengecat seluruh baris.
   - **Lapis 2 (Tinted Metric Cards — `<x-ui.metric-card>`):** Default memakai *soft diagonal tinted gradient* (`--ui-surface` → `--metric-soft`) + *top glass highlight* + kotak ikon `34×34px` pojok kanan atas + *hover lift* (`-2px`, *glow* di Dark Mode), mendukung mode klik `href` + `active` (`aria-current="true"`). Tersedia varian `plain` untuk angka pelengkap sekunder.
   - **Lapis 3 (Focal Point — Maks. 1 per area):** Header `--ui-page-gradient`, maksimal 1× kartu `.ui-metric-card--feature` (gradient pekat), 1× CTA utama `solid primary`, dan opsional maksimal 1× `variant="gradient"` (*Hero CTA* terbatas untuk aksi unggulan di dashboard/monitoring/ekspor, dilarang di tabel atau form berulang).
8. **Matriks Keputusan Cepat (*Decision Matrix*):**
   - **Tombol:** Aksi utama / Submit form / **Terapkan Filter** → `solid primary`; Aksi kerja sekunder / Aksi baris tabel → `soft primary`; Batal / Kembali / Tutup → `outline neutral`; Reset / Tombol `⋮` → `ghost neutral`; Aksi destruktif → `soft danger` di daftar, `solid danger` hanya di dialog konfirmasi akhir.
   - **Layout:** `layout="workspace"` (1 kartu menyatu) untuk halaman form/detail tunggal sederhana; `layout="canvas"` untuk halaman multi-blok (KPI + Filter + Tabel, atau form 2 panel). Dilarang *nested card* (`.ui-card` di dalam `.ui-card`).
   - **Dropdown:** ≤ 6 opsi pendek di filter/form statis → `data-tom-select="compact"` (custom dropdown tanpa kotak search, chevron `v → ^` berputar `180°`, warna hover selaras Dark/Light); > 6 opsi / butuh cari 1 nilai → `data-tom-select` (single searchable dengan kotak search di popup); Multi-pilih di **Filter Bar / Filter Drawer** → `<x-ui.filter-multi-select>` (tinggi seragam `38px` + count badge + popover checklist); Multi-pilih di **Form Master (Create/Edit)** → `<x-ui.chip-select>` (chip inline ala HRD *Hak Akses Role*).
   - **Checkbox & Tombol Interaktif:** Checkbox wajib memakai class `.ui-checkbox` (`18×18px`, `border-radius: 5px`, centang `--ui-on-primary`). Semua tombol `.ui-btn` memakai ikon `stroke-width: 2`, *tactile active press* (`translateY(1px) scale(0.985)`), serta *loading state morph* (`AppButtons.setLoading` / anti double-submit dengan lebar stabil). Semua tombol close `×` wajib memakai SVG `<x-ui.icon name="close" />` (bukan entitas teks `&times;`) agar rata tengah presisi.
   - **Kerapatan Sel Tabel (Maks. 2 Baris/Sel):** Setiap sel tabel maksimal **2 baris** (Baris 1: nilai/nama utama; Baris 2: metadata singkat atau micro-pill clickable `<x-ui.info-help triggerText="...">`). Dilarang menempelkan badge teks panjang sebaris dengan angka kanan (`tabular-nums`); pisahkan secara vertikal dengan `.ui-cell-stack--end` dan pindahkan penjelasan lengkap ke dialog klik `<x-ui.info-help>`.
   - **App Shell & Filter Drawer:** `.app-shell-sidebar` wajib memiliki `border-right: 1px solid var(--palette-raven-700)`; Topbar dilarang menduplikasi tombol `solid primary` yang sudah ada di header halaman; form di dalam `.ui-filter-drawer-body` wajib otomatis 1 kolom vertikal agar bebas overlap/clipping; halaman analitik dengan KPI Card memakai `<x-ui.filter-panel startClosed>` agar tabel utama tampil *above-the-fold*.
   - **Modal, Dialog Penjelas, SweetAlert2 & Toast Otomatis:**
     - Seluruh modal (`<dialog.ui-help-dialog>`, SweetAlert2, `#cmd-palette-modal`, Filter Drawer backdrop) wajib memakai **backdrop blur** (`rgb(2 6 19 / 56%)` + `backdrop-filter: blur(6px)`) dan mematuhi **Light & Dark Mode** secara otomatis via token `--ui-*` — termasuk **override penuh warna ikon semantik SweetAlert2** (`--ui-success`, `--ui-warning`, `--ui-danger`, `--ui-primary`) agar warna bawaan library (`#a5dc86`, dll.) tidak pernah bocor.
     - Opsi dropdown (`Tom Select` & `<x-ui.filter-multi-select>`) wajib memisahkan state **terpilih** (`--ui-selected` + border halus + `✓`) dari state **hover** (`--ui-subtle`) dengan jarak `gap: 3px` agar tidak menyatu saat menghover opsi bersebelahan.
     - Dialog penjelas (`<x-ui.info-help>`) wajib memakai **4-tier content hierarchy**: Header (kotak ikon semantik `34×34px` + Judul + Subtitle + tombol `×` netral `32×32px`), paragraf inti ringkas (`white-space: normal; text-align: left`), daftar terstruktur (`.ui-dialog-list` / `.ui-dialog-kv`), catatan kaki miring (`.ui-dialog-note`), dan footer tombol **`Mengerti`**.
     - Feedback sukses ringan & flash `session('success')` memakai **`AppDialogs.toast()`** (pojok kanan atas, `3.8 detik`, **timer progress bar menyusut** + *pause on hover*).
9. **Menghadapi *Case* Baru — Pemisahan 3 Lapisan & *Rule of Three* (Anti-Overengineering & Anti-Hardcode):**
   - **Fondasi** (token warna, tombol, input/select, tabel, badge, dialog, dirty guard) wajib 100% seragam dan tidak boleh di-hardcode per halaman.
   - **Komposisi / Pola Baru (*Rule of Three*):**
     - *Kasus ke-1 (Uji Rasa):* Rakit secara **lokal** di halaman terkait **menggunakan batu bata Fondasi** (token `--ui-*` & `<x-ui.*>`, dilarang hex warna / CSS liar). Uji dulu kenyamanannya di pemakaian nyata.
     - *Kasus ke-2 (Validasi):* Tiru susunan Kasus ke-1 agar konsisten; jangan buru-buru membuat abstraksi generik rumit.
     - *Kasus ke-3 (Promosi):* Jika pola sudah terbukti dipakai di 3 tempat, ekstrak menjadi komponen `<x-ui.*>` resmi dan catat di kontrak ini.
   - **Domain** (nama kolom, urutan filter, aturan bisnis) bebas mengikuti kebutuhan proses kerja masing-masing modul.
10. **Checklist Wajib Saat Fitur Berubah & Siklus Regresi:**
    - Perubahan pada komponen fondasi wajib dicek pada konsumen (Light/Dark & Desktop/Mobile) dan mengikuti playbook pengujian 4 lapis di [`03-ui-testing-and-regressions.md`](./03-ui-testing-and-regressions.md).
    - Setiap bug UI/UX yang berhasil dipecahkan **wajib** melalui siklus `Fix → Test → Catat` (`REG-UI-XXX` di `03-ui-testing-and-regressions.md` + penjaga otomatis di `audit-ui-patterns.mjs` / `UiContractAndRoutesTest.php` / Playwright `ui-foundation.spec.mjs`).
    - Perubahan bisnis/alur material dicatat ringkas di `docs/CHANGELOG.md`.
    - Gerbang wajib sebelum selesai: `npm run verify:ui` (`vite build` + `audit:ui` + Playwright real Chromium) + `php artisan test` lulus hijau.

11. **Katalog 4 Style Card Resmi (`<x-ui.metric-card variant="...">`):**
    - **Style A (`feature`):** Gradient pekat 3-stop (maks. 1 kartu spotlight per halaman, mis. *Estimasi Belanja*). Jika bersifat interaktif (`href`), wajib mengikuti **Kontrak Affordance setara** dengan kartu KPI lain di Light & Dark Mode: border tegas harmonis, terangkat `translateY(-2px)` saat hover, border menguat/lebih terang saat hover, serta shadow (Light) / ambient glow (Dark) yang meningkat.
    - **Style B (`soft-glow` — DEFAULT):** Gaya `/menu/attendance-v2/dashboard` (`12% → surface 60% → 7%`, border tinted `24%`, *hover glow* berwarna). Dipakai sebagai standar utama kartu KPI non-feature.
    - **Style C (`corner-tint`):** Gaya Monitoring/Leaderboard (blok warna sudut kanan-bawah lebih tegas untuk grid status operasional padat).
    - **Style D (`plain`):** Permukaan `--ui-surface` polos khusus angka sekunder/pelengkap.
    - **Elevasi Light vs Dark Mode:** Di Light Mode, kartu memakai border halus (`24%` tint + `--ui-border`) + drop shadow lembut; di Dark Mode, kartu memakai border lebih terang seragam (skala `*-300` `28–34%` + `--ui-border-strong`), *top-edge highlight* (`rgb(255 255 255 / 14–18%)`), dan *ambient colored glow* yang **wajib menguat** (`62–68%` border + `20–22px` glow, dilarang redup) saat hover pada kartu interaktif.

---

## 10. Pola Fondasi Tabel Lebar Multi-Mode & Pilih Kolom (*Updated 2026-12-06*)

Diadopsi dari benchmark HRD (`attendance-v2/dashboard-non-attendance/leaderboard`) dan disahkan sebagai standar bersama untuk seluruh halaman katalog/data grid lebar (≥ 10 kolom, seperti `Katalog Ketoko`):

1. **Tabel Lebar Wajib `variant="wide" frame="bleed"`:**
   - Dilarang memakai `variant="compact"` untuk tabel lebar karena `compact` menonaktifkan fitur sticky (`sticky="none"`).
   - Wajib memberi `data-table-column="identity"` pada kolom identitas kiri (mis. `Nama Item & Kode`) agar **sticky kiri** dengan latar solid (`var(--ui-surface)` / `var(--ui-subtle)` / `var(--ui-selected)`) dan **bayangan batas scroll horizontal** (`.pt-is-scrolled`).
   - Wajib memberi `class="ui-col-actions"` pada kolom aksi kanan.
   - Judul kolom (`thead th`) otomatis **sticky vertikal** (`.pt-page-sticky` + `.pt-is-head-stuck`).
2. **Toolbar Tabel Seragam (`<section class="ui-table-panel" id="..." data-ui-table-panel>`):**
   - Kiri: Judul + `<x-ui.info-help>` panduan kolom + sub-meta kesegaran data.
   - Kanan (`.ui-table-toolbar-actions`):
     - **View Presets (`.ui-segmented` + `.ui-segmented-btn`)** untuk mengganti preset kolom (disimpan di `localStorage`).
     - **Column Visibility Picker (`.ui-column-picker-panel` + `.ui-column-picker-item`)** berupa popover opaque berisi checkbox per kolom.
     - **`<x-ui.table-expand target="..." filterForm="..." :activeFilterCount="..." />`** (tombol Filter Drawer + Perluas Mode Fokus Layar Penuh).
3. **Filter Panel Default Collapsed (`startClosed`):**
   - Halaman katalog/worklist wajib menyetel `startClosed` pada `<x-ui.filter-panel>` serta menyertakan `<input type="hidden" name="per_page" value="{{ $perPage }}">` agar pilihan `Baris: 10 | 25 | 50 | 100` tidak ter-reset saat submit filter.
4. **Halaman Katalog Master Tanpa Kartu KPI Besar:**
   - Untuk halaman katalog/master data (seperti `Item & Compatible` dan `Katalog Ketoko`), hindari menaruh 4 kartu KPI besar di atas tabel agar data langsung tampil *above-the-fold*; gunakan Quick Filter di dalam filter panel dan ringkasan di `summary`. (Jika suatu halaman memang membutuhkan kartu KPI, wajib memakai `.ui-metrics-grid` + `<x-ui.metric-card>` — dilarang memakai class non-fondasi seperti `.ui-kpi`.)


---

## 11. Pola Feedback 3 Lapis (Toast, Inline Error Banner, Modal, & Loading State)

Agar pengguna tidak pernah menghadapi kegagalan diam-diam (*silent failure*) atau pesan teknis yang membingungkan, seluruh aksi mutasi/upload wajib mengikuti pola **Feedback 3 Lapis**:

1. **Toast (`AppDialogs.toast` / `[data-ui-flash-toast]`):**
   - **Sukses (`session('success')`)**: Toast hijau di pojok kanan atas (`icon="success"`).
   - **Gagal (`$errors->any()`)**: Layout `layouts/app.blade.php` otomatis memicu Toast merah singkat (`icon="error"`) agar perhatian mata langsung tertuju pada kegagalan.
2. **Inline Error Banner Persisten (`.ui-notice.ui-notice--danger`):**
   - Karena Toast hilang otomatis dalam beberapa detik, seluruh error validasi/proses (`$errors->any()`) juga **wajib** tampil persisten sebagai banner merah (`role="alert"`) dengan bahasa Indonesia yang menjelaskan **penyebab spesifik + solusi** (misalnya: ukuran file melebihi batas PHP server `upload_max_filesize`).
3. **Modal (`AppDialogs.confirm` / `AppDialogs.error`):**
   - Hanya dipakai untuk keputusan berisiko/destruktif (Rollback batch, Timpa file duplikat, Hapus). Dilarang memakai modal untuk error validasi ringan.
4. **Pre-Flight Check & Loading State:**
   - Dropzone (`[data-ui-dropzone]`) menampilkan nama + ukuran file saat dipilih, dan memberi peringatan Toast bila melewati `data-max-bytes`.
   - Form upload wajib memasang `data-ui-loading-form` agar tombol submit berubah ke state *loading* selama pemrosesan file besar.

---

## 12. Pola Halaman Fokus Impor & Aside Panel Skalabel

1. **1 Tujuan = 1 Halaman Fokus + Sub-Tab:**
   - Impor dipisah per tujuan (`Stok Mutasi`, `Penjualan Cabang`, `Datasheet Item`, `Riwayat & Backup`). Setiap halaman impor memakai `<x-ui.section-nav>` dengan 2 sub-tab (`Upload File` | `Hasil & Riwayat`).
2. **Header 1 Baris & Progressive Disclosure:**
   - Deskripsi hero header cukup 1 baris ringkas; penjelasan panjang/proteksi ditaruh di `<x-ui.info-help>` (ikon `?` yang bisa diklik), bukan paragraf panjang di atas form/toolbar.
3. **Aside Panel Skalabel (`.ui-branch-status-list`):**
   - Panel kanan (*Status Cabang / Status Datasheet*) wajib memiliki `max-height` scrollable dan baris yang dapat diklik untuk langsung membuka riwayat terkait, sehingga tetap rapi walau jumlah cabang bertambah.
