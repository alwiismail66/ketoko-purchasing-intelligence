# Audit & Benchmark UI/UX Proyek HRD (`hrd.tolerant-smartphone`)

- **Tanggal Audit (Read-Only):** 4 Desember 2026
- **Proyek Pembanding:** `/home/alwi/alwi/Work/hrd.tolerant-smartphone` (Laravel 13 + Vite 8 + Blade)
- **Domain Pembanding Terpilih:** Sidebar & Topbar (`app-shell`), User Management / Daftar Pegawai (`PF-05/06/07`), Absensi (Monitoring / Leaderboard / Riwayat), Keuangan, dan Jadwal Kerja.
- **Aturan Anti Full-Scan UI HRD:** Gunakan dokumen ini dan [`02-ui-foundation-contract.md`](./02-ui-foundation-contract.md) sebagai acuan utama. **Jangan melakukan *full scan* ulang** ke `hrd.tolerant-smartphone` di setiap sesi kecuali ada komponen baru/perubahan visual yang secara eksplisit perlu dibandingkan secara *targeted*.

---

## 1. Apa yang Terbukti Bagus di Proyek HRD (Wajib Diadopsi sebagai Fondasi Bersama)

### A. App Shell: Dark Sidebar + Fixed Topbar (`app-shell.css/js`)
- **Sidebar Gelap (`--palette-raven-900` `#0f1629`):** Lebar `15.5rem` (`248px`), teks terang (`--palette-raven-100`), garis pemisah halus (`--palette-raven-700`), item aktif beraksen garis kiri (`inset 3px 0 var(--brand-bright)` + background `--brand-dark`).
- **Mode Collapse Rail (`4rem` / `64px`):** Tombol toggle hamburger animasi di topbar menciutkan sidebar menjadi rel ikon dengan **tooltip mengambang** dan **rail flyout submenu gelap** (`z-index: 1026`).
- **Mobile Off-Canvas Drawer (`≤991.98px`):** Sidebar berubah menjadi slide-in drawer (`280px`) dengan backdrop gelap (`rgb(15 22 41 / 55%)`) — bukan menumpuk di atas konten.
- **Topbar Fixed (`60px` desktop / `56px` mobile):** Sejajar kanan sidebar (`inset: 0 0 auto var(--shell-sidebar-width)`), berisi:
  - Toggle sidebar/rail,
  - **Command Palette / Quick Search trigger (`Ctrl+K`)**,
  - **Appearance Switcher** (**Light / Dark / System** × **2 Palette: Tolerant [Turquoise + Golden + Lavender] & Ocean [Persian Blue + Aquamarine + Supernova]**),
  - Aksi global (mis. badge Cart & indikator kesegaran data).
- **Utilitas Shell:** Progress bar navigasi atas (`3px`), skip-to-content link, dan tombol mengambang **Kembali ke Atas** (`data-shell-back-top` saat `scrollY > 450px`, otomatis sembunyi saat tabel di-expand atau modal terbuka).

### B. Komposisi Halaman: Workspace vs Canvas (`<x-ui.page-workspace>`)
- **Judul halaman berada di dalam Workspace/Canvas Header (BUKAN di Topbar).**
- **Header Gradient Bersama:** `linear-gradient(120deg, var(--palette-turquoise-blue-50), var(--ui-surface) 58%, var(--palette-lavender-50))` (neutral stop `58%` terang / `62%` gelap — seragam di seluruh halaman, tidak mengarang warna per route).
- **Identitas & Navigasi Kembali (Pola A+):**
  - Halaman root: kotak ikon `.ui-workspace-icon` (`36×36px`, `border-radius: 10px`) di kiri `<h1>` (`20px`, bold `700`, `letter-spacing: -.025em`) + deskripsi (`13.5px`).
  - Halaman anak/detail/form (`backUrl` terisi): **tombol kembali `.ui-workspace-back` (`←`, `36×36px` desktop / `44×44px` mobile)** menggantikan kotak ikon (menghilangkan baris breadcrumb luar yang boros ruang vertikal; mendukung `data-ui-form-leave` untuk dirty guard).
  - Aksi tingkat halaman di kanan (`<x-slot:actions>`), turun ke bawah identitas di mobile.
- **Dua Varian Wadah Menurut Tugas:**
  - **`workspace` (default):** Satu kartu berbingkai penuh (`border-radius: 14px`, shadow halus) untuk satu pekerjaan terfokus (Daftar Item, Master Group, Master Brand, Form Edit, Detail Group → SKU).
  - **`canvas` (`canvas="true"`):** Header berbingkai sendiri + `.ui-canvas-body` ber-gap `16px` untuk kelompok kartu metrik + filter + tabel terpisah (Rencana Pembelian, Daftar Rencana/Cart, Impor Ketoko).
- **Navigasi Bagian (`<x-ui.section-nav>` & `<x-ui.local-tabs>`):**
  - Underline nav (`aria-current="page"`) untuk perpindahan halaman/tab URL utama.
  - Segmented pill (`variant="segmented"`) untuk 2–5 pilihan tampilan lokal di dekat konten.

### C. Sistem Tabel Data (`<x-ui.table>`, `<x-ui.table-expand>`, `<x-ui.table-footer>`)
- **3 Varian Resmi:** `standard` (4–7 kolom, `boxed`), `wide` (8+ kolom, `bleed`/`boxed`), `compact` (2–3 kolom fakta mini tanpa sticky/expand).
- **Zebra Stripe & Hover:** Baris genap (`nth-child(even)`) memakai `--ui-subtle`; hover memakai `--ui-page-selected` (`turquoise-50`); teks dan badge tetap kontras di Light & Dark mode.
- **Dual-Mode Sticky Header & Pin Kolom Identitas (`app-data-tables.js/css`):**
  - **1 scroll vertikal halaman murni** (tanpa nested vertical scroll yang menjebak roda mouse).
  - Jika seluruh kolom muat (`table.offsetWidth <= clientWidth`): otomatis aktif `pt-page-sticky` sehingga `thead th` menempel native tepat di bawah topbar (`top: 60px`) dengan elevasi gradasi vertikal `::after`.
  - Jika kolom lebih lebar (overflow horizontal): otomatis aktif `pt-overflow-sticky` + pin kolom kiri (`data-table-column="identity"`) dengan bayangan samping hanya saat di-scroll, dan **auto-release pin** jika kolom pin > 45% lebar viewport.
- **Toolbar Tabel & Mode Expand (Fokus Layar Penuh):**
  - Heading bagian (`h2` dengan garis aksen kiri lavender `2px`) + jumlah data + ujung kanan tombol **`Filter`** (buka **Filter Drawer** kanan di desktop / **Bottom Sheet** di mobile) + tombol **`Expand`** (`<x-ui.table-expand>`, membuka tampilan 1 layar penuh `z-index: 1035` dengan sticky header + pin kiri aktif penuh, tutup via `Esc`, dan **tetap bertahan** saat pindah halaman atau ubah `per_page` lewat `sessionStorage`!).
- **Footer Tabel & Pilihan Baris (`<x-ui.table-footer>`):**
  - Ringkasan *"Menampilkan 1–25 dari N data"* + pill pemilih **`Baris: 10 | 25 | 50 | 100`** + pagination desktop & `<select>` mobile.
- **Alignment Semantik:** Teks kiri; angka/nominal kanan (`.ui-col-num`, `tabular-nums`, `nowrap`); ikon/status pendek tengah (`.ui-col-center`); kolom `Aksi` rata tengah desktop (`.ui-col-actions`).

### D. Filter Panel, Draft Lifecycle & Combobox Multi-Chip Picker (`<x-ui.filter-panel>`)
- **Disclosure Collapsible:** Panel filter (`--ui-subtle`, kontrol `--ui-surface`) menampilkan judul `Filter` + **ringkasan kondisi terapan** pada baris summary, dengan tombol `Ubah filter / Sembunyikan`. Default terbuka di desktop, tertutup di mobile (dengan *floating pill* `Filter` saat terscroll).
- **Lifecycle Draft:** Mengubah field filter **tidak langsung reload paksa**, melainkan memunculkan badge **`Belum diterapkan`** (draft). Menutup panel menjaga draft; tombol **`Terapkan`** (solid primary setinggi field) menjalankan GET, **`Batalkan`** (outline neutral) mengembalikan draft ke kondisi terapan, **`Reset`** (ghost neutral) mengembalikan ke default.
- **Combobox Multi-Chip Picker:** Untuk multi-pilihan (seperti **Scope Cabang** atau **Required Compatible**), gunakan 1 kotak combobox modern (chip terpilih soft-primary + tombol `×` kontras + input cari inline bebas border + dropdown saat aktif + tombol cepat `Pilih Semua` & `Kosongkan`) — jauh lebih bersih daripada deretan checkbox terbuka.
- **Applied Filter Chips:** Filter aktif yang sedang diterapkan tetap terlihat sebagai chip yang dapat dihapus per item.

### E. Hierarki Tombol, Ikon SVG, Dialog & Form Guard (`UI-ACTIONS-102`)
- **Hierarchy by Scope:** Maksimal 1× `solid primary` per halaman (`<x-ui.header-action>` / tombol `Terapkan` / `Simpan`), aksi pendamping memakai `outline neutral` atau `soft primary`, tombol baris tabel memakai `soft primary` compact `32px` (`<x-ui.row-action>`), aksi berisiko memakai `soft danger` (naik ke `solid danger` hanya di konfirmasi akhir).
- **Katalog Ikon SVG Terpusat (`<x-ui.icon>`):** Stroke `1.7–1.8px`, ukuran `16–20px` — **dilarang memakai emoji** untuk ikon navigasi/tombol operasional.
- **Dialog & Proteksi Form:** Konfirmasi memakai modal/dialog deklaratif (`data-ui-confirm`, **dilarang** `onsubmit="return confirm(...)"`), form edit memiliki **`data-ui-dirty-guard`** (peringatan bila keluar saat ada perubahan belum disimpan).
- **Tipografi & Kepadatan:** Font `Plus Jakarta Sans`, tinggi kontrol standar `38px` desktop (`44–48px` mobile/touch), cell tabel padding `8px 12px`, font tabel `13px`, gap antar-section `16px`.

---

## 2. Apa yang Jelek / Legacy di HRD (WAJIB DIHINDARI di Proyek Ini)

1. **Dilarang membawa Bootstrap 4/5, jQuery, DataTables, atau Select2 legacy** yang masih melekat di HRD karena warisan Laravel 8. Di proyek `web/` kita yang *clean-slate* Laravel 13, seluruh fondasi UI modern HRD (Shell, Workspace/Canvas, Dual-Mode Sticky Table, Expand Mode, Filter Drawer, Combobox Multi-Chip, Modal Konfirmasi, Dirty Guard) **dibangun 100% murni Vanilla CSS + Vanilla JS ringan di Vite** — jauh lebih cepat, nol bentrok CSS, dan mudah dirawat.
2. **Dilarang menyalin class/wrapper tambalan kompatibilitas legacy HRD** (`.tf-dashboard`, `.container-fluid.default-dash`, adapter modal Bootstrap lama, atau dual-shell khusus absensi mobile karyawan).
3. **Dilarang menyalin modul atau kebijakan domain HRD** (absensi, kamera/GPS, approval shift, KPI, payroll, ACL kompleks).

---

## 3. Catatan Khusus Penyelarasan dengan Aturan Bisnis Ketoko (Tanpa Konflik)

- **Mobile Table pada Rencana Pembelian:** Handoff UX Ketoko (`02-handoff-rencana-pembelian-tabel-filter-detail-sku-v1.0.md` §7) melarang *"otomatis mengubah seluruh tabel mobile menjadi card"* untuk tabel perbandingan Rencana Pembelian (`wide`). Oleh karena itu, varian `wide` tetap mempertahankan tabel scroll horizontal terkendali + pin kolom kiri + Mode Expand; sedangkan daftar master sederhana (`standard`) boleh mendukung tampilan ringkas responsif.
- **Quick Filter Rencana Pembelian:** Tetap menerapkan filter normal terlihat & editable (`LC-PUR-PLN-37`), berpadu mulus dengan `<x-ui.filter-panel>` + Filter Drawer.


---

## 4. Audit Presisi Visual & Interaksi (Targeted Check Tambahan)

Hasil pemeriksaan lanjutan terhadap file sumber HRD (`app-appearance.css`, `app-ui.css`, `app-forms.css`, `app-page-layout.css`, `app-filter-controls.css`, `app-data-tables.css`, `app-row-actions.js`, `karyawan/create/employment.blade.php`, `karyawan/partials/role-chip-picker.blade.php`, `components/ui/action-menu.blade.php`):

1. **Token Permukaan & Canvas Dark Mode (`app-appearance.css:10-20`):**
   - HRD Dark Mode memakai skala `--palette-raven-*` persis: `body` background `--palette-raven-950` (`#020613`), `--ui-surface: var(--palette-raven-900)` (`#0f1629`), `--ui-subtle: var(--palette-raven-800)` (`#1d2839` — lebih terang dari card agar zebra & header tabel terbaca tegas), `--ui-border: var(--palette-raven-700)` (`#353f53`), `--ui-border-strong: var(--palette-raven-600)` (`#495465`), `--ui-text: var(--palette-raven-100)`, `--ui-muted: var(--palette-raven-300)`.
   - Gradient header Ocean Palette memakai `--ui-tertiary-soft: var(--palette-supernova-50)` (Light) / `var(--palette-supernova-950)` (Dark), bukan `aquamarine-50`.
2. **Status Badge (`app-page-layout.css:143-147`, `app-ui.css:119-132`):**
   - Bentuk rounded kotak halus `border-radius: 6px` (bukan `999px` pill bulat penuh) dengan titik warna `5px–6px` (`::before`) di kiri teks.
   - Warna Warning memakai `--palette-supernova-100` / `--palette-supernova-900`, Success `--palette-aquamarine-50` / `--palette-aquamarine-900`, Danger `--palette-crimson-50` / `--palette-crimson-800`, dengan border `color-mix(in srgb, currentColor 22%, transparent)`. Dark Mode memakai `*-950` bg + `*-200` fg.
3. **Header Tabel, Zebra & Per-Page (`app-page-layout.css:95-99, 205`, `app-data-tables.css:2-20`):**
   - `thead th` memakai Title Case (`font-size: 12px; font-weight: 600; color: var(--ui-text)` — **tidak** `uppercase` dan tidak `muted`), latar `--pt-head-bg: color-mix(in srgb, var(--ui-subtle) 82%, var(--ui-border))` (light) / `78%` + `--ui-border-strong` (dark).
   - Zebra baris genap `var(--ui-subtle)`, hover `var(--ui-selected)`.
   - Tombol `per_page` aktif memakai soft tinted (`background: var(--ui-selected); border-color: var(--ui-primary); color: var(--ui-primary)`), bukan solid fill.
4. **Dropdown `<select>` Native & Custom Chevron (`app-forms.css:67-71, 183-187`):**
   - Setiap `select` wajib `appearance: none; padding-inline-end: 40px;` dengan SVG chevron di `background-position: right 12px center; background-size: 16px;` (stroke terang `#d0d4dc` di Dark Mode) agar panah `"v"` tidak menempel ke tepi kanan border.
5. **Single Searchable Dropdown — pola `Cabang / Lokasi Penempatan` (`employment.blade.php:5-11`, `app-page-layout.css:209-225`):**
   - Label dilengkapi ikon bantuan klik `<x-ui.info-help>` (`?`).
   - Kotak `38px` (`44px` mobile), chevron kanan berputar `180°` saat terbuka, popup `border-radius: 10px` berisi **kotak search di dalam popup** (ikon kaca pembesar di kiri, `padding-left: 36px`, latar `--ui-subtle`), item `min-height: 40px`, highlight `--palette-turquoise-blue-100`, dan tanda centang **`✓`** di kanan item terpilih. Di `web/` diwujudkan dengan **Tom Select** (`dropdown_input` plugin) tanpa Select2/jQuery.
6. **Multi-Chip Combobox — pola `Hak Akses (Role)` (`role-chip-picker.blade.php`, `app-forms.css:234-269`):**
   - Header: Label + `<x-ui.info-help>` di kiri, tombol compact **`Kosongkan`** (`outline neutral`) di kanan.
   - Kotak input `.ui-chip-box` menampung chip pill primary lembut (`color-mix(in srgb, var(--ui-primary) 14%, var(--ui-surface))`) dengan tombol silang bulat merah crimson (`18×18px`, `#991b1b`, hover `#ef4444`), input search inline `Cari & pilih...`, chevron kanan, dan dropdown opaque (`border-radius: 10px`, `max-height: 220px`, pesan kosong jika tidak ditemukan).
7. **Menu Titik Tiga (`⋮`) Baris Tabel (`action-menu.blade.php`, `app-row-actions.js`, `app-page-layout.css:171-191`):**
   - Desktop (`≥ 768px`): Native **Popover API (`popover="manual"` + `showPopover()`)** agar tidak pernah terpotong `overflow` tabel, posisi *collision-aware* (auto-flip atas/bawah, rata kanan tombol), lebar `240–320px`, memiliki header judul + tombol tutup `×`, item `min-height: 44px` dengan ikon SVG `18px`, separator `.ui-action-separated` sebelum aksi destruktif merah, dan auto-close saat klik luar / `Esc` / scroll.
   - Mobile (`< 768px`): otomatis berubah menjadi **Native `<dialog>` Modal Action Sheet** dengan backdrop & tombol tutup besar.
8. **Filter Panel (`app-filter-controls.css:3-24`):**
   - Wrapper `<details>` berlatar `--ui-subtle`, tombol toggle `Buka Filter / Tutup Filter` ber-border (`border: 1px solid var(--ui-border-strong); border-radius: 8px; background: var(--ui-surface); padding: 4px 10px;`), dan teks ringkasan otomatis disembunyikan saat `[open]`.

---

## 5. Katalog 4 Style Card Resmi (Referensi 4 Halaman HRD)

Dicatat permanen agar dapat dirujuk ulang oleh pengguna maupun AI agent berdasarkan kode nama:

1. **Style A — `feature` (`variant="feature"`):** Asal `/finance` Ringkasan Owner. Gradient pekat 3-stop (`--ui-metric-feature`), teks putih, ikon kaca transparan, tanpa border. Maksimal 1 kartu spotlight per halaman.
2. **Style B — `soft-glow` (`variant="soft-glow"`, DEFAULT `<x-ui.metric-card>`):** Asal `/menu/attendance-v2/dashboard` (`.pd-metric`). Gradient super halus (`12%` accent kiri-atas → `--ui-surface` `60%` → `7%` accent kanan-bawah), border ber-tint `24%`, *top highlight* `24%`, shadow lembut + *hover glow* berwarna (`0 0 18px`).
3. **Style C — `corner-tint` (`variant="corner-tint"`):** Asal Monitoring & Leaderboard Absensi (`.monitor-status-card`). Gradient sudut kanan-bawah lebih kuat (`--ui-surface` → `45%` soft → `90%` soft+ink), border netral, kotak ikon penuh warna soft.
4. **Style D — `plain` (`variant="plain"`):** Asal `/finance?tab=overview` kartu sekunder. Permukaan `--ui-surface` polos + border `--ui-border`, tanpa gradient.
