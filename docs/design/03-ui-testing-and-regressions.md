# Playbook Pengujian UI/UX & Katalog Regresi — Ketoko Companion App

- **Status:** **ATURAN WAJIB LINTAS-AGENT** (Antigravity, Codex, & sesi lanjutan).
- **Tujuan:** Menjaga konsistensi UI/UX secara objektif lewat pengujian berlapis (*Static + Laravel + Playwright Real Chromium*) dan memastikan setiap bug yang pernah dipecahkan **tidak pernah terulang diam-diam**.
- **Pasangan Dokumen:** [`02-ui-foundation-contract.md`](./02-ui-foundation-contract.md) *(aturan desain aktif)* & [`01-hrd-ui-ux-benchmark-audit.md`](./01-hrd-ui-ux-benchmark-audit.md) *(referensi HRD)*.

---

## 1. Piramida Pengujian UI/UX 4 Lapis & Perintah Gerbang

Jalankan seluruh perintah dari folder `web/` (dengan `PATH="/home/linuxbrew/.linuxbrew/bin:$PATH"`):

| Lapis | Perintah | Waktu | Apa yang Diverifikasi? |
| :--- | :--- | :--- | :--- |
| **Lapis 1 — Static Contract & Token Audit** | `npm run audit:ui` | `< 1 dtk` | Auto-scan semua Blade view & `<x-ui.*>`: larangan `confirm()`/`alert()`/raw `<table>`/emoji/inline hex, validasi **prop `@props` komponen `<x-ui.*>`**, validasi **nama ikon `<x-ui.icon>`**, validasi **seluruh token CSS `var(--*)`** di `app.css`, serta guard urutan selector Dark Mode & hover. |
| **Lapis 2 — Laravel Render & HTML Contract** | `php artisan test` | `5–10 dtk` | Seluruh 12+ route render HTTP 200 saat **DB kosong & DB terisi (`SimulationDataSeeder`)**, nol undefined key, kontrak `data-ui-page`, `data-ui-table`, `data-ui-dirty-guard`, `aria-current`, dan jumlah focal point per halaman. |
| **Lapis 3 — Browser Nyata (Playwright Chromium)** | `npm run test:ui` | `~20 dtk` | Render browser nyata Desktop (`1440×900`) & Mobile (`390×844`): **0 console error**, **0 page error**, **0 asset gagal**, **0 overflow horizontal**, verifikasi **`getComputedStyle()` Light & Dark Mode** (termasuk lift `translateY`, brightness border saat hover, shadow/glow pada seluruh 4 KPI card), serta interaksi `Ctrl+K`, Filter Panel, `<x-ui.chip-select>` opaque, Tom Select, Table Expand, dan `<x-ui.action-menu>` (`⋮`). |
| **Lapis 4 — Spot-Check Visual Manusia** | Cek manual singkat | `~1 mnt` | Harmoni estetika, keterbacaan kontras, dan proporsi di Light/Dark & Desktop/Mobile untuk perubahan desain signifikan. |

**Perintah Gerbang Tunggal (Wajib Lulus Sebelum Lapor Selesai):**
```bash
export PATH="/home/linuxbrew/.linuxbrew/bin:$PATH"
cd web && npm run verify:ui && php artisan test
```
*(Catatan: `npm run verify:ui` menjalankan `npm run build && npm run audit:ui && npm run test:ui`. Playwright memakai `webServer.reuseExistingServer: true` pada `http://127.0.0.1:8010`, sehingga otomatis memakai server yang sedang berjalan atau menyalakan `php artisan serve` sementara bila belum aktif. **Dilarang berasumsi Playwright lulus tanpa benar-benar menjalankannya**; jika ada kendala di Playwright, wajib diperbaiki sampai hijau.)*

---

## 2. Siklus Wajib *Closed-Loop* (`Fix → Test → Catat`)

Setiap kali AI agent memecahkan bug UI/UX atau menambah pola interaksi baru, tugas **belum selesai** sebelum 3 langkah ini tuntas:
1. **Perbaiki di Sumber Fondasi:** Utamakan perbaikan di `web/resources/css/app.css`, `web/resources/js/app.js`, atau `web/resources/views/components/ui/*` agar seluruh halaman konsumen ikut terlindungi.
2. **Tambahkan Penjaga Otomatis:** Tambah/perluas assertion di lapis yang tepat:
   - Bug markup / prop / ikon / token CSS → `web/scripts/audit-ui-patterns.mjs` (Lapis 1).
   - Bug render PHP/Blade / atribut HTML / data kosong → `web/tests/Feature/UiContractAndRoutesTest.php` (Lapis 2).
   - Bug CSS computed-style / Dark Mode / hover / popover / JS / mobile overflow → `web/tests/e2e/ui-foundation.spec.mjs` (Lapis 3).
3. **Catat di Katalog Regresi (§5 di bawah):** Tambahkan 1 baris ringkas ber-ID `REG-UI-XXX`.

**Aturan Anti-Bengkak (*Anti-Bloat*):**
- Setiap entri `REG-UI-XXX` wajib ringkas (1 baris tabel, tanpa narasi panjang).
- Jika ditemukan **≥ 3 kasus** dengan akar masalah yang sama, rangkum menjadi 1 aturan permanen di [`02-ui-foundation-contract.md`](./02-ui-foundation-contract.md) dan jadikan rule permanen di `audit-ui-patterns.mjs` / Playwright.

---

## 3. Matriks Trigger Pengujian (Kapan Harus Menjalankan Apa)

| Jenis Perubahan | Lapis 1 (`audit:ui`) | Lapis 2 (`php artisan test`) | Lapis 3 (`test:ui` Playwright) | Lapis 4 (Visual Manual) |
| :--- | :---: | :---: | :---: | :---: |
| Ubah CSS (`app.css`), token, Light/Dark, hover, layout | Wajib | Wajib | **Wajib** | Disarankan |
| Ubah JS (`app.js`), popover, dropdown, filter, dialog | Wajib | Wajib | **Wajib** | Jika ada pola baru |
| Ubah komponen fondasi `<x-ui.*>` | Wajib | **Wajib** | **Wajib** | Disarankan |
| Tambah / ubah halaman Blade atau route baru | Wajib | **Wajib** (+ daftarkan route di test) | **Wajib** (+ daftarkan route di spec) | Disarankan |
| Hanya ubah logika bisnis backend (tanpa ubah UI/route) | Opsional | **Wajib** | Opsional | Tidak perlu |

---

## 4. Checklist Spot-Check Visual Manual (Lapis 4 — 1 Menit)

Saat ada perubahan tampilan besar, periksa cepat di browser:
- [ ] **Light Mode & Dark Mode:** kontras teks, border card seragam, tidak ada dropdown tembus/transparan.
- [ ] **Hover / Focus / Active:** seluruh elemen interaktif punya respons setara (terangkat, border menguat, shadow/glow rapi); elemen non-interaktif tidak berpura-pura bisa diklik.
- [ ] **Desktop & Mobile (`390px`):** tabel tetap bisa di-scroll di dalam panelnya tanpa memecah lebar halaman, tombol aksi tidak bertumpuk.

---

## 5. Katalog Regresi UI/UX Terpecahkan (`REG-UI-001` s/d `REG-UI-023`)

| ID & Tanggal | Gejala & Akar Masalah | Aturan Pencegahan | Penjaga Otomatis |
| :--- | :--- | :--- | :--- |
| **`REG-UI-001`** *(2026-12-04)* | Border card / warna status hilang transparan diam-diam karena `var(--palette-crimson-300)` & `var(--palette-aquamarine-900)` dipakai di CSS padahal belum didefinisikan di `:root`. | Setiap custom property `--palette-*`/`--ui-*`/`--brand-*`/`--metric-*` wajib terdefinisi di `:root` sebelum dipakai di `var()`/`color-mix()`. | `audit-ui-patterns.mjs` (`[UNDEFINED_CSS_TOKEN]`) & Playwright (`border alpha > 0.15`) |
| **`REG-UI-002`** *(2026-12-04)* | Salah nama prop pada komponen Blade (`panelId`/`filterFormSelector` di `<x-ui.table-expand>`, serta `layout="canvas"` yang jatuh ke atribut HTML mentah di `<x-ui.page-workspace>`). | Semua prop `<x-ui.*>` harus cocok dengan `@props([...])` komponen; alias resmi seperti `layout="canvas"` wajib dideklarasikan di `@props`. | `audit-ui-patterns.mjs` (`[UNKNOWN_UI_PROP]`, `[MISSING_REQUIRED_PROP]`) & `UiContractAndRoutesTest` |
| **`REG-UI-003`** *(2026-12-04)* | Nama ikon `"filter"` & `"planning"` tidak ada di `<x-ui.icon>` sehingga merender lingkaran fallback default. | Seluruh ikon statis wajib terdaftar di `@switch` `components/ui/icon.blade.php`. | `audit-ui-patterns.mjs` (`[UNKNOWN_ICON_NAME]`) |
| **`REG-UI-004`** *(2026-12-04)* | Rule Dark Mode `.ui-metric-card` menimpa background gradient `.ui-metric-card--feature` sehingga card spotlight menjadi gelap polos. | Rule dasar Dark Mode `.ui-metric-card` wajib memakai `:not(.ui-metric-card--feature):not(.ui-metric-card--plain)`. | `audit-ui-patterns.mjs` (`[CSS_CARD_GUARD]`) |
| **`REG-UI-005`** *(2026-12-04)* | Card KPI `Monitor` langsung memiliki border tebal aktif (`aria-current="true"`) saat `/planning` dibuka tanpa filter. | `aria-current="true"` pada KPI card hanya boleh aktif ketika filter status terkait benar-benar sedang dipilih. | `UiContractAndRoutesTest` & Playwright (`aria-current` count === 0 on default load) |
| **`REG-UI-006`** *(2026-12-04)* | Di Dark Mode, saat card KPI di-hover border justru redup karena selector base `html[data-app-mode="dark"] .ui-metric-card` kalahkan spesifisitas `:hover`. | Rule `:hover` Dark Mode wajib memiliki spesifisitas ≥ base Dark Mode, ditempatkan setelahnya, dan menaikkan luminance border + ambient glow. | `audit-ui-patterns.mjs` (`[CSS_CARD_GUARD]`) & Playwright (`hoverLum > restLum + 8`) |
| **`REG-UI-007`** *(2026-12-04)* | Card inti sebelah kanan (`.ui-metric-card--feature`) perilaku border, shadow, dan lift saat hover tidak konsisten dengan 3 card lainnya di Light & Dark Mode. | `.ui-metric-card--feature.ui-metric-card--interactive:hover` wajib punya rule eksplisit di Light & Dark Mode dengan lift `translateY(-2px)`, border lebih terang, dan shadow/glow seimbang. | `audit-ui-patterns.mjs` (`[CSS_CARD_GUARD]`) & Playwright (loop verifikasi seluruh 4 KPI cards Light & Dark) |
| **`REG-UI-008`** *(2026-12-04)* | Undefined array key Blade (`$row['group_name']` vs `$row['name']`) baru muncul saat halaman dirender dengan data terisi. | Setiap route wajib diuji render HTTP 200 dalam 2 kondisi: database kosong dan database terisi (`SimulationDataSeeder`). | `UiContractAndRoutesTest` (empty + seeded 12-view matrix) |
| **`REG-UI-009`** *(2026-12-04)* | Popover `<x-ui.action-menu>` (`⋮`) tidak muncul di Chromium desktop karena `showPopover()` dipanggil saat elemen panel masih berada di dalam `<details>` yang tertutup (`e.preventDefault()`). | Saat membuka popover desktop di `initRowActions()`, pindahkan `panel` ke `document.body` sebelum `showPopover()` dan kembalikan ke parent aslinya di `finish()`. | Playwright (`Row Action Menu 3-titik` test — `:popover-open` visible + boundingBox check) |
| **`REG-UI-010`** *(2026-12-04)* | Form filter dengan `lg:grid-cols-4` terjepit & saling menabrak di dalam Filter Drawer `440px` karena breakpoint Tailwind membaca lebar viewport, bukan lebar drawer. | Paksa `.ui-filter-drawer-body .grid` menjadi 1 kolom (`minmax(0, 1fr)`) & pakai `<x-ui.filter-multi-select>` (`38px`) untuk multi-pilih di filter. | Playwright (`Filter Drawer 440px` test — cek tidak keluar batas drawer & tidak overlap vertikal) |
| **`REG-UI-011`** *(2026-12-04)* | Sidebar `.app-shell-sidebar` tidak punya border kanan sehingga di Dark Mode menyatu/mengambang terhadap kanvas `#020613`. | `.app-shell-sidebar` wajib memiliki `border-right: 1px solid var(--palette-raven-700)`. | Playwright (`Sidebar right border` computed-style check) |
| **`REG-UI-012`** *(2026-12-04)* | Tombol `Cart` di Topbar dan `Buka Cart` di Page Header sama-sama `solid primary` cyan bertumpuk di pojok kanan atas. | Topbar hanya boleh memakai gaya netral/outline + count badge; `solid primary` eksklusif untuk 1 CTA utama di area konten/header. | Playwright (`.app-shell-header [data-ui-action="solid"]` count === 0) |
| **`REG-UI-013`** *(2026-12-04)* | Panel filter `/planning` default terbuka penuh sehingga mendorong tabel utama hampir keluar layar (*below the fold*). | Halaman analitik ber-KPI Card wajib memakai `<x-ui.filter-panel startClosed>` dengan summary bar jelas agar tabel langsung terlihat. | Playwright (`Filter Panel default collapsed` + `tbody tr` y < 860px) |
| **`REG-UI-014`** *(2026-12-04)* | Sel tabel memanjang 3 baris (badge `Komposisi Timpang`) dan badge panjang substitusi menempel horizontal ke angka `Masih Kurang`. | Sel tabel maksimal 2 baris; gunakan `.ui-cell-stack--end` + micro-pill clickable `<x-ui.info-help triggerText="...">` agar angka lurus vertikal dan detail lengkap muncul saat diklik. | Playwright (`Micro-Pill Info Dialog` + posisi Y pill di bawah angka) |
| **`REG-UI-015`** *(2026-12-04)* | `<dialog class="ui-help-dialog">` yang dirender di dalam `<td class="ui-col-num">` mewarisi `white-space: nowrap; text-align: right;` sehingga muncul scrollbar horizontal di dalam modal. | `.ui-help-dialog` wajib mereset `white-space: normal; text-align: left; overflow-wrap: anywhere;` dan memakai 4-tier content hierarchy (icon badge + subtitle + list + italic note + footer). | Playwright (`REG-UI-015` — `whiteSpace === 'normal'`, `textAlign === 'left'`, `scrollWidth <= clientWidth`) |
| **`REG-UI-016`** *(2026-12-04)* | `Swal.fire()` mentah menampilkan popup putih menyilaukan di Dark Mode, memakai hex tombol hardcoded, dan belum memiliki toast auto-dismiss dengan timer progress bar. | Seluruh alert/konfirmasi/toast wajib lewat `window.AppDialogs` (`dialog`/`confirm`/`info`/`error`/`toast`) yang memakai CSS token Light/Dark + backdrop blur + `timerProgressBar: true` (*pause on hover*). | Playwright (`REG-UI-016` — luminance popup/toast Dark Mode < 45 & `.swal2-timer-progress-bar` visible) |
| **`REG-UI-017`** *(2026-12-04)* | Tombol `+ Cart` di tab `Tanpa Group` & `Detail Group` memakai `variant="solid"` cyan menyala di setiap baris tabel (melanggar *Hierarchy by Scope*). | Seluruh tombol aksi baris tabel `<x-ui.row-action>` wajib `variant="soft"` / `outline` (dilarang `solid` berulang per baris). | Playwright (`REG-UI-017` — `.ui-data-table tbody [data-ui-action="solid"]` count === 0) |
| **`REG-UI-018`** *(2026-12-04)* | Tombol close `×` di modal tampak agak turun dari titik tengah kotak `32×32px` karena memakai karakter teks `&times;`. | Semua tombol close `×` (modal info, popover aksi, SweetAlert2) wajib memakai SVG `<x-ui.icon name="close" />` di dalam `inline-flex` rata tengah. | Playwright (`REG-UI-018` — delta tengah horizontal & vertikal SVG ≤ `1.5px`) |
| **`REG-UI-019`** *(2026-12-04)* | Dropdown filter native `<select>` menampilkan warna hover biru bawaan OS di Dark Mode dan tanda chevron `v` tidak berbalik saat dibuka. | Gunakan `data-tom-select="compact"` (non-searchable) pada filter dropdown agar chevron berputar `180°` (`.dropdown-active`) dan warna hover 100% mengikuti tema Dark/Light. | Playwright (`REG-UI-019` — `.dropdown-active` + luminance dropdown Dark Mode < 45) |
| **`REG-UI-020`** *(2026-12-04)* | Checkbox bawaan browser terlalu kecil (`13px`), stroke ikon button sedikit tipis (`1.75`), dan tombol submit/async belum punya *tactile press* & *loading state*. | Gunakan `.ui-checkbox` (`18×18px`), `.ui-btn svg { stroke-width: 2 }`, tactile `:active` press, dan `window.AppButtons` loading spinner tanpa menggeser lebar tombol. | Playwright (`REG-UI-020` — checkbox ≥ `17px`, icon stroke ≥ `2`, lebar loading stabil ≤ `1px`) |
| **`REG-UI-021`** *(2026-12-04)* | Opsi dropdown terpilih dan opsi yang di-hover memakai background sama (`--ui-selected`) tanpa jarak sehingga menyatu; badge pill `Cart` di Topbar menempel mepet ke teks `Cart`. | Pisahkan dropdown `selected` (`--ui-selected` + border halus + `gap: 3px`) vs `hover` (`--ui-subtle`), dan pakai `.app-topbar-cart-inner` (`gap: 8px`) + *optical padding* tombol. | Playwright (`REG-UI-021` — `hovBg !== selBg`, border alpha > `0.1`, gap badge Cart ≥ `6px`) |
| **`REG-UI-022`** *(2026-12-04)* | Ikon sukses/warning/error/info bawaan SweetAlert2 (`#a5dc86`, dll.), titik `bg-emerald-500` Topbar, dan hover `#ef4444` chip masih memakai warna default non-token. | Override penuh seluruh `.swal2-icon` (modal & toast) serta ganti warna non-token dengan `--ui-success`, `--ui-warning`, `--ui-danger`, `--ui-primary`, `--palette-crimson-*`. | Playwright (`REG-UI-022` — warna ikon Toast === `swal2-timer-progress-bar`) |
| **`REG-UI-023`** *(2026-12-04)* | Mengubah ukuran CSS ikon bawaan SweetAlert2 (`1.65em`) membuat garis centang melenceng/pecah; `.app-nav-badge` angka `1` tidak center; hover dropdown `--ui-subtle` terlalu samar. | Toast wajib memakai `iconHtml` SVG custom (`30×30px` rounded badge); `.app-nav-badge` wajib `inline-flex` center `20×20px`; dropdown hover memakai tint brand ringan (`13%`) terpisah `gap: 3px` dari `selected`. | Playwright (`REG-UI-023` — Toast `svg` + warna token + dropdown `hovBg !== selBg`) |

| **`REG-UI-024`** *(2026-12-06)* | Tombol grup Sidebar 2-level (`<button>`) memakai utility ad-hoc sehingga `<x-ui.icon>` tidak terkena aturan `18×18px` (ikon SVG membesar & mendorong label teks menghilang). | Seluruh tombol grup sidebar wajib memakai class fondasi `.app-nav-group-toggle` & `.app-nav-submenu` di `app.css` dengan ikon SVG terkunci `18×18px` (`flex-shrink: 0`), chevron `14×14px`, dan sembunyi otomatis saat rail collapsed. | Playwright (`sidebarAudit` — semua SVG sidebar ≤ 24px & label grup width > 20px) |
| **`REG-UI-025`** *(2026-12-06)* | Halaman `Katalog Ketoko` sempat memakai class `.ui-kpi` non-fondasi, `variant="compact"` (mematikan sticky header/kolom), tanpa `<x-ui.table-expand>`, dan tanpa hidden `per_page` pada form filter. | Halaman katalog lebar wajib memakai `<x-ui.table variant="wide" frame="bleed">` + `data-table-column="identity"` (background solid + shadow scroll horizontal) + `<x-ui.table-expand>` + `.ui-segmented` + `.ui-column-picker-panel` + `startClosed` + hidden `per_page`. | Playwright (`Katalog Ketoko` — verifikasi `wide`, sticky identity, expand, dan column picker) |

| **`REG-UI-026`** *(2026-12-06)* | Upload Datasheet produksi `.xlsx` (7,8 MB / 15.643 SKU) gagal dengan pesan generik `"The datasheet file failed to upload."` karena batas default PHP (`upload_max_filesize=2M`, `memory_limit=128M`) dan error hanya tampil sebagai banner kuning tipis tanpa Toast. | Terapkan Feedback 3 Lapis di `layouts/app.blade.php` (Toast merah + `.ui-notice--danger` persisten), pesan validasi Bahasa Indonesia yang menyebut batas server di `ImportController`, pre-flight size check di `initFileDropzones()`, dan jalankan server lokal dengan `upload_max_filesize=64M`, `post_max_size=64M`, `memory_limit=512M`. | `ImportController` validation + `layouts/app.blade.php` + `npm run verify:ui` & `php artisan test` |
| **`REG-UI-027`** *(2026-12-06)* | (1) Di Mode Expand (`is-table-expanded`), `thead th` lain punya `z-index: 4` yang sama dengan `thead [data-table-column="identity"]`, sehingga saat digeser horizontal header lain menimpa header kolom sticky kiri; (2) Saat sidebar collapsed (`.is-shell-collapsed`), `.app-nav-submenu` dan `.app-nav-chevron` tidak tersembunyi karena salah selector class, dan parent aktif tidak diberi highlight. | Naikkan `thead [data-table-column="identity"]` menjadi `position: sticky; left: 0; z-index: 6;` untuk semua tabel, dan perbaiki `.is-shell-collapsed` di `app.css` agar menyembunyikan submenu/chevron, memusatkan `.app-nav-group-toggle`, serta memberi highlight aktif pada `.app-nav-group-toggle.is-active-group`. | `app.css` + `npm run verify:ui` (Playwright Chromium 13/13) & `php artisan test` |
