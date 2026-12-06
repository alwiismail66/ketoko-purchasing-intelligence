<!DOCTYPE html>
<html lang="id" data-app-mode="light" data-app-palette="tolerant">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="csrf-token" content="{{ csrf_token() }}">
    <title>@yield('title', 'Rencana Pembelian') — Ketoko Companion</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
    @vite(['resources/css/app.css', 'resources/js/app.js'])
    <script>
        (function () {
            const mode = localStorage.getItem('ketoko_app_mode');
            if (mode === 'dark' || mode === 'light') document.documentElement.setAttribute('data-app-mode', mode);
            const palette = localStorage.getItem('ketoko_app_palette');
            if (palette === 'ocean' || palette === 'tolerant') document.documentElement.setAttribute('data-app-palette', palette);
        })();
    </script>
</head>
<body class="app-shell">
    {{-- Dark Sidebar (HRD Style: #0f1629 + Collapse Rail + Mobile Off-Canvas) --}}
    <aside class="app-shell-sidebar" aria-label="Navigasi utama">
        <div class="app-shell-sidebar-brand-row">
            <div class="app-brand-mark">KC</div>
            <div class="app-brand-text">
                <div class="app-brand-name">Ketoko Companion</div>
                <div class="app-brand-sub">Purchasing Intelligence</div>
            </div>
        </div>

        <nav>
            <div class="app-nav-section">Navigasi Utama</div>
            <ul class="app-shell-navigation">
                {{-- 1. Pembelian (2-Level Collapsible) --}}
                <li x-data="{ open: {{ request()->routeIs('planning.*') ? 'true' : 'false' }} }">
                    <button type="button"
                            class="app-nav-group-toggle {{ request()->routeIs('planning.*') ? 'is-active-group' : '' }}"
                            @click="open = !open"
                            :aria-expanded="open.toString()"
                            title="Pembelian">
                        <x-ui.icon name="chart" />
                        <span class="app-nav-label">Pembelian</span>
                        <svg class="app-nav-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>
                    </button>
                    <ul x-show="open" class="app-nav-submenu" @if(!request()->routeIs('planning.*')) style="display:none;" @endif>
                        <li>
                            <a href="{{ route('planning.index') }}"
                               @if(request()->routeIs('planning.index', 'planning.groups.show', 'planning.items.show')) aria-current="page" @endif
                               title="Rencana Pembelian">
                                <span class="app-nav-label">Rencana Pembelian</span>
                            </a>
                        </li>
                        <li>
                            <a href="{{ route('planning.cart.index') }}"
                               @if(request()->routeIs('planning.cart.*')) aria-current="page" @endif
                               title="Keranjang Belanja (Cart)">
                                <span class="app-nav-label">Keranjang Belanja</span>
                                @if(($activeCartCount ?? 0) > 0)
                                    <span class="app-nav-badge">{{ $activeCartCount }}</span>
                                @endif
                            </a>
                        </li>
                    </ul>
                </li>

                {{-- 2. Katalog & Produk (2-Level Collapsible) --}}
                <li x-data="{ open: {{ request()->routeIs('items.*', 'groups.*') ? 'true' : 'false' }} }">
                    <button type="button"
                            class="app-nav-group-toggle {{ request()->routeIs('items.*', 'groups.*') ? 'is-active-group' : '' }}"
                            @click="open = !open"
                            :aria-expanded="open.toString()"
                            title="Katalog &amp; Produk">
                        <x-ui.icon name="box" />
                        <span class="app-nav-label">Katalog &amp; Produk</span>
                        <svg class="app-nav-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>
                    </button>
                    <ul x-show="open" class="app-nav-submenu" @if(!request()->routeIs('items.*', 'groups.*')) style="display:none;" @endif>
                        <li>
                            <a href="{{ route('items.index') }}"
                               @if(request()->routeIs('items.index', 'items.edit')) aria-current="page" @endif
                               title="Item &amp; Compatible">
                                <span class="app-nav-label">Item &amp; Compatible</span>
                            </a>
                        </li>
                        <li>
                            <a href="{{ route('items.ketoko') }}"
                               @if(request()->routeIs('items.ketoko')) aria-current="page" @endif
                               title="Katalog Ketoko (Mirror Datasheet)">
                                <span class="app-nav-label">Katalog Ketoko</span>
                            </a>
                        </li>
                        <li>
                            <a href="{{ route('items.ketoko.drafts') }}"
                               @if(request()->routeIs('items.ketoko.drafts')) aria-current="page" @endif
                               title="Draf Perbaikan &amp; Ekspor /datasheet Ketoko">
                                <span class="app-nav-label">Draf Perbaikan Ketoko</span>
                            </a>
                        </li>
                        <li>
                            <a href="{{ route('groups.index') }}"
                               @if(request()->routeIs('groups.*')) aria-current="page" @endif
                               title="Master Group">
                                <span class="app-nav-label">Master Group</span>
                            </a>
                        </li>
                    </ul>
                </li>

                {{-- 3. Master Referensi --}}
                <li>
                    <a href="{{ route('brands.index') }}"
                       @if(request()->routeIs('brands.*', 'masters.*')) aria-current="page" @endif
                       title="Master Referensi (Brand, Kategori, Model HP, Grade, Variant, Supplier)">
                        <x-ui.icon name="tag" />
                        <span class="app-nav-label">Master Referensi</span>
                    </a>
                </li>

                {{-- 4. Impor Data (2-Level Collapsible per Tujuan) --}}
                @php
                    $currentImportTab = match ((string) request()->query('tab', 'mutasi')) {
                        'routine', 'mutasi' => 'mutasi',
                        'sales' => 'sales',
                        'master', 'datasheet' => 'datasheet',
                        'history' => 'history',
                        default => 'mutasi',
                    };
                @endphp
                <li x-data="{ open: {{ request()->routeIs('imports.*') ? 'true' : 'false' }} }">
                    <button type="button"
                            class="app-nav-group-toggle {{ request()->routeIs('imports.*') ? 'is-active-group' : '' }}"
                            @click="open = !open"
                            :aria-expanded="open.toString()"
                            title="Impor Data Ketoko">
                        <x-ui.icon name="upload" />
                        <span class="app-nav-label">Impor Data</span>
                        <svg class="app-nav-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>
                    </button>
                    <ul x-show="open" class="app-nav-submenu" @if(!request()->routeIs('imports.*')) style="display:none;" @endif>
                        <li>
                            <a href="{{ route('imports.index', ['tab' => 'mutasi']) }}"
                               @if(request()->routeIs('imports.*') && $currentImportTab === 'mutasi') aria-current="page" @endif
                               title="Impor Stok Mutasi (.csv)">
                                <span class="app-nav-label">Stok Mutasi</span>
                            </a>
                        </li>
                        <li>
                            <a href="{{ route('imports.index', ['tab' => 'sales']) }}"
                               @if(request()->routeIs('imports.*') && $currentImportTab === 'sales') aria-current="page" @endif
                               title="Impor Penjualan Cabang (.csv)">
                                <span class="app-nav-label">Penjualan Cabang</span>
                            </a>
                        </li>
                        <li>
                            <a href="{{ route('imports.index', ['tab' => 'datasheet']) }}"
                               @if(request()->routeIs('imports.*') && $currentImportTab === 'datasheet') aria-current="page" @endif
                               title="Impor Datasheet Item (.xlsx)">
                                <span class="app-nav-label">Datasheet Item</span>
                            </a>
                        </li>
                        <li>
                            <a href="{{ route('imports.index', ['tab' => 'history']) }}"
                               @if(request()->routeIs('imports.*') && $currentImportTab === 'history') aria-current="page" @endif
                               title="Semua Riwayat &amp; Backup File">
                                <span class="app-nav-label">Riwayat &amp; Backup</span>
                            </a>
                        </li>
                    </ul>
                </li>

                {{-- 5. Pengaturan --}}
                <li>
                    <a href="{{ route('settings.index') }}"
                       @if(request()->routeIs('settings.*')) aria-current="page" @endif
                       title="Pengaturan">
                        <x-ui.icon name="settings" />
                        <span class="app-nav-label">Pengaturan</span>
                    </a>
                </li>
            </ul>
        </nav>

        <div class="app-shell-sidebar-footer">
            Scope berhenti di <strong>Cart</strong>.<br>
            Ketoko tetap System of Record.
        </div>
    </aside>

    <div class="app-shell-backdrop" data-shell-backdrop></div>

    {{-- Fixed Topbar (Toggle Rail, Ctrl+K Search, Appearance Switcher, Cart Badge) --}}
    <header class="app-shell-header">
        <div class="app-shell-header-start">
            <button type="button" class="app-shell-icon-btn" data-shell-toggle aria-label="Buka/ciutkan menu samping" title="Toggle Sidebar / Rail">
                <x-ui.icon name="menu" />
            </button>

            <button type="button" class="app-shell-search-trigger" data-open-cmd title="Pencarian cepat navigasi (Ctrl+K)">
                <x-ui.icon name="search" class="w-4 h-4 shrink-0" />
                <span class="app-shell-search-text">Cari menu cepat...</span>
                <kbd class="app-shell-search-kbd">Ctrl+K</kbd>
            </button>
        </div>

        <div class="app-shell-header-actions">
            @if(isset($analysis['freshness']['stock_imported_at']) && $analysis['freshness']['stock_imported_at'])
                <span class="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs border border-[var(--ui-border)] bg-[var(--ui-subtle)] text-[var(--ui-muted)]"
                      title="Waktu snapshot stok terakhir dari Ketoko">
                    <span class="w-2 h-2 rounded-full bg-[var(--ui-success)]"></span>
                    <span>Stok: {{ $analysis['freshness']['stock_imported_at']->format('d M H:i') }}</span>
                </span>
            @endif

            {{-- Appearance Switcher (Light/Dark + Tolerant/Ocean) --}}
            <div class="relative" x-data="{ open: false }" @click.outside="open = false">
                <button type="button" class="app-shell-icon-btn" @click="open = !open" title="Tampilan &amp; Palette Warna">
                    <x-ui.icon name="palette" />
                    <span class="hidden lg:inline text-xs">Tampilan</span>
                </button>
                <div x-show="open" x-transition
                     class="absolute right-0 mt-2 w-56 rounded-xl border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] p-3 shadow-xl z-50"
                     style="display:none;">
                    <div class="text-[11px] font-bold uppercase tracking-wider text-[var(--ui-muted)] mb-2">Mode Warna</div>
                    <div class="grid grid-cols-2 gap-1.5 mb-3">
                        <button type="button" data-set-mode="light" @click="open = false" class="ui-btn" data-ui-action="outline" data-ui-tone="neutral" data-ui-size="compact">
                            <x-ui.icon name="sun" /> Terang
                        </button>
                        <button type="button" data-set-mode="dark" @click="open = false" class="ui-btn" data-ui-action="outline" data-ui-tone="neutral" data-ui-size="compact">
                            <x-ui.icon name="moon" /> Gelap
                        </button>
                    </div>
                    <div class="text-[11px] font-bold uppercase tracking-wider text-[var(--ui-muted)] mb-2">Palette Merek</div>
                    <div class="grid grid-cols-2 gap-1.5">
                        <button type="button" data-set-palette="tolerant" @click="open = false" class="ui-btn" data-ui-action="soft" data-ui-tone="primary" data-ui-size="compact">
                            Tolerant
                        </button>
                        <button type="button" data-set-palette="ocean" @click="open = false" class="ui-btn" data-ui-action="outline" data-ui-tone="neutral" data-ui-size="compact">
                            Ocean
                        </button>
                    </div>
                </div>
            </div>

            <x-ui.button :href="route('planning.cart.index')" variant="outline" tone="neutral" size="compact" icon="cart"
                         class="app-topbar-cart-btn"
                         title="Buka Daftar Rencana / Cart">
                <span class="app-topbar-cart-inner">
                    <span>Cart</span>
                    <span class="app-topbar-cart-badge">{{ $activeCartCount ?? 0 }} · {{ $activeCartQty ?? 0 }} pcs</span>
                </span>
            </x-ui.button>
        </div>
    </header>

    {{-- Main Workspace Body --}}
    <div class="app-shell-body">
        <main class="app-shell-content">
            @if(session('success'))
                <div data-ui-flash-toast data-toast-icon="success" data-toast-title="Berhasil" data-toast-text="{{ session('success') }}" class="sr-only">
                    {{ session('success') }}
                </div>
            @endif
            @if($errors->any())
                <div data-ui-flash-toast data-toast-icon="error" data-toast-title="Gagal Memproses" data-toast-text="{{ $errors->first() }}" class="sr-only">
                    {{ $errors->first() }}
                </div>
                <div class="ui-notice ui-notice--danger mb-4" role="alert">
                    <x-ui.icon name="alert" class="w-4 h-4 mt-0.5 shrink-0" />
                    <div class="space-y-1">
                        <div class="font-semibold">Proses gagal — periksa detail berikut:</div>
                        @if($errors->count() === 1)
                            <div>{{ $errors->first() }}</div>
                        @else
                            <ul class="list-disc pl-4 space-y-0.5">
                                @foreach($errors->all() as $err)
                                    <li>{{ $err }}</li>
                                @endforeach
                            </ul>
                        @endif
                    </div>
                </div>
            @endif

            @hasSection('page_title')
                <h1 class="text-xl font-bold mb-4 text-[var(--ui-text)]">@yield('page_title')</h1>
            @endif

            @yield('content')
        </main>
    </div>

    {{-- Floating Back-to-Top Button --}}
    <button type="button" class="app-shell-back-top" data-shell-back-top hidden aria-label="Kembali ke atas" title="Kembali ke atas">
        <x-ui.icon name="arrow-up" class="w-4 h-4" />
    </button>

    {{-- Global Filter Drawer (Desktop Right / Mobile Bottom Sheet) --}}
    <div id="ui-filter-drawer-backdrop" class="ui-drawer-backdrop"></div>
    <aside id="ui-filter-drawer" class="ui-filter-drawer" aria-label="Panel Filter">
        <div class="ui-filter-drawer-head">
            <span class="inline-flex items-center gap-2"><x-ui.icon name="sliders" class="w-4 h-4" /> Filter Data</span>
            <button type="button" class="app-shell-icon-btn" data-ui-close-filter-drawer aria-label="Tutup Filter">
                <x-ui.icon name="close" />
            </button>
        </div>
        <div id="ui-filter-drawer-body" class="ui-filter-drawer-body"></div>
    </aside>

    {{-- Global Command Palette (Ctrl+K) --}}
    <div id="cmd-palette-modal" class="fixed inset-0 z-[1060] hidden items-start justify-center bg-slate-950/55 backdrop-blur-[6px] pt-20 p-4" data-close-cmd>
        <div class="w-full max-w-lg rounded-2xl border border-[var(--ui-border-strong)] bg-[var(--ui-surface)] shadow-2xl overflow-hidden" @click.stop>
            <div class="flex items-center gap-2.5 px-4 py-3 border-b border-[var(--ui-border)]">
                <x-ui.icon name="search" class="w-4 h-4 text-[var(--ui-muted)]" />
                <input type="text" id="cmd-palette-input" class="w-full bg-transparent text-sm text-[var(--ui-text)] focus:outline-none"
                       placeholder="Ketik nama menu (mis. Rencana, Cart, Impor, Brand, Group)...">
                <kbd class="app-shell-search-kbd">Esc</kbd>
            </div>
            <div class="p-2 max-h-80 overflow-y-auto grid gap-1">
                <a href="{{ route('planning.index') }}" data-cmd-item="rencana pembelian planning group" class="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-[var(--ui-selected)] text-sm text-[var(--ui-text)] no-underline">
                    <x-ui.icon name="chart" class="w-4 h-4 text-[var(--ui-primary)]" /> <span>Rencana Pembelian</span>
                </a>
                <a href="{{ route('planning.cart.index') }}" data-cmd-item="daftar rencana cart keranjang excel" class="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-[var(--ui-selected)] text-sm text-[var(--ui-text)] no-underline">
                    <x-ui.icon name="cart" class="w-4 h-4 text-[var(--ui-primary)]" /> <span>Daftar Rencana (Cart)</span>
                </a>
                <a href="{{ route('imports.index') }}" data-cmd-item="impor ketoko upload csv mutasi stok penjualan" class="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-[var(--ui-selected)] text-sm text-[var(--ui-text)] no-underline">
                    <x-ui.icon name="upload" class="w-4 h-4 text-[var(--ui-primary)]" /> <span>Impor Data Ketoko</span>
                </a>
                <a href="{{ route('imports.index', ['tab' => 'history']) }}" data-cmd-item="riwayat backup arsip sha256 rollback impor" class="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-[var(--ui-selected)] text-sm text-[var(--ui-text)] no-underline">
                    <x-ui.icon name="download" class="w-4 h-4 text-[var(--ui-primary)]" /> <span>Impor Data — Riwayat &amp; Backup</span>
                </a>
                <a href="{{ route('items.index') }}" data-cmd-item="daftar item sku produk compatible" class="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-[var(--ui-selected)] text-sm text-[var(--ui-text)] no-underline">
                    <x-ui.icon name="box" class="w-4 h-4 text-[var(--ui-primary)]" /> <span>Daftar Item &amp; Compatible</span>
                </a>
                <a href="{{ route('groups.index') }}" data-cmd-item="master group product group substitusi min stock" class="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-[var(--ui-selected)] text-sm text-[var(--ui-text)] no-underline">
                    <x-ui.icon name="layers" class="w-4 h-4 text-[var(--ui-primary)]" /> <span>Product Group &amp; Substitusi</span>
                </a>
                <a href="{{ route('brands.index') }}" data-cmd-item="master referensi brand merek device product" class="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-[var(--ui-selected)] text-sm text-[var(--ui-text)] no-underline">
                    <x-ui.icon name="tag" class="w-4 h-4 text-[var(--ui-primary)]" /> <span>Master Referensi — Brand</span>
                </a>
                <a href="{{ route('masters.categories.index') }}" data-cmd-item="master referensi kategori category 2 tingkat" class="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-[var(--ui-selected)] text-sm text-[var(--ui-text)] no-underline">
                    <x-ui.icon name="tag" class="w-4 h-4 text-[var(--ui-primary)]" /> <span>Master Referensi — Kategori (2 Tingkat)</span>
                </a>
                <a href="{{ route('masters.device-models.index') }}" data-cmd-item="master referensi model hp device model compatible" class="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-[var(--ui-selected)] text-sm text-[var(--ui-text)] no-underline">
                    <x-ui.icon name="tag" class="w-4 h-4 text-[var(--ui-primary)]" /> <span>Master Referensi — Model HP</span>
                </a>
                <a href="{{ route('masters.grades.index') }}" data-cmd-item="master referensi grade kualitas original oem" class="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-[var(--ui-selected)] text-sm text-[var(--ui-text)] no-underline">
                    <x-ui.icon name="tag" class="w-4 h-4 text-[var(--ui-primary)]" /> <span>Master Referensi — Grade</span>
                </a>
                <a href="{{ route('masters.variants.index') }}" data-cmd-item="master referensi variant warna konfigurasi kapasitas" class="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-[var(--ui-selected)] text-sm text-[var(--ui-text)] no-underline">
                    <x-ui.icon name="tag" class="w-4 h-4 text-[var(--ui-primary)]" /> <span>Master Referensi — Variant</span>
                </a>
                <a href="{{ route('masters.suppliers.index') }}" data-cmd-item="master referensi supplier pemasok lead time" class="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-[var(--ui-selected)] text-sm text-[var(--ui-text)] no-underline">
                    <x-ui.icon name="tag" class="w-4 h-4 text-[var(--ui-primary)]" /> <span>Master Referensi — Supplier</span>
                </a>
                <a href="{{ route('settings.index', ['tab' => 'planning']) }}" data-cmd-item="pengaturan settings default lead time periode" class="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-[var(--ui-selected)] text-sm text-[var(--ui-text)] no-underline">
                    <x-ui.icon name="settings" class="w-4 h-4 text-[var(--ui-primary)]" /> <span>Pengaturan — Default Lead Time</span>
                </a>
                <a href="{{ route('settings.index', ['tab' => 'movement']) }}" data-cmd-item="pengaturan threshold movement cepat sedang lambat 30 hari" class="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-[var(--ui-selected)] text-sm text-[var(--ui-text)] no-underline">
                    <x-ui.icon name="settings" class="w-4 h-4 text-[var(--ui-primary)]" /> <span>Pengaturan — Threshold Movement</span>
                </a>
                <a href="{{ route('settings.index', ['tab' => 'branches']) }}" data-cmd-item="pengaturan cabang gudang branch dept" class="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-[var(--ui-selected)] text-sm text-[var(--ui-text)] no-underline">
                    <x-ui.icon name="settings" class="w-4 h-4 text-[var(--ui-primary)]" /> <span>Pengaturan — Cabang / Gudang</span>
                </a>
            </div>
        </div>
    </div>

    @stack('scripts')
</body>
</html>
