@extends('layouts.app')

@php
    $importGuard = session('import_guard');

    $pageMeta = match ($tab) {
        'sales' => [
            'title' => 'Impor Penjualan Cabang',
            'description' => 'Unggah laporan penjualan (.csv) per cabang untuk hitung velocity.',
            'historyLabel' => 'Hasil & Riwayat Penjualan',
        ],
        'datasheet' => [
            'title' => 'Impor Datasheet Item Ketoko',
            'description' => 'Sinkronkan 14 kolom /datasheet Ketoko (.xlsx) ke Katalog Ketoko.',
            'historyLabel' => 'Hasil & Riwayat Datasheet',
        ],
        'history' => [
            'title' => 'Riwayat & Backup Impor',
            'description' => 'Arsip file asli terkompresi dan rollback seluruh batch impor.',
            'historyLabel' => 'Semua Riwayat',
        ],
        default => [
            'title' => 'Impor Stok Mutasi',
            'description' => 'Unggah Laporan Mutasi Item (.csv) untuk seluruh gudang sekaligus.',
            'historyLabel' => 'Hasil & Riwayat Mutasi',
        ],
    };

    $subNav = $tab === 'history' ? [] : [
        [
            'label' => 'Upload File',
            'href' => route('imports.index', ['tab' => $tab, 'view' => 'upload']),
            'active' => $subView === 'upload',
        ],
        [
            'label' => $pageMeta['historyLabel'],
            'href' => route('imports.index', ['tab' => $tab, 'view' => 'history']),
            'active' => $subView === 'history',
            'count' => $batches->total(),
        ],
    ];

    $formatBytes = static function (?int $bytes): string {
        if ($bytes === null) {
            return '—';
        }
        if ($bytes < 1024) {
            return $bytes.' B';
        }
        if ($bytes < 1024 * 1024) {
            return number_format($bytes / 1024, 1, ',', '.').' KB';
        }

        return number_format($bytes / (1024 * 1024), 2, ',', '.').' MB';
    };
@endphp

@section('title', $pageMeta['title'])

@section('content')
<x-ui.page-workspace
    layout="canvas"
    icon="upload"
    :title="$pageMeta['title']"
    :description="$pageMeta['description']">
    <x-slot:actions>
        @if($tab === 'datasheet')
            <x-ui.header-action :href="route('items.ketoko')" :primary="false" icon="box">
                Buka Katalog Ketoko
            </x-ui.header-action>
        @else
            <x-ui.header-action :href="route('planning.index')" :primary="false" icon="planning">
                Rencana Pembelian
            </x-ui.header-action>
        @endif
        @if($tab !== 'history')
            <x-ui.header-action :href="route('imports.index', ['tab' => 'history'])" :primary="false" icon="download">
                Semua Riwayat ({{ $totalBatchesCount }})
            </x-ui.header-action>
        @endif
    </x-slot:actions>

    @if(count($subNav) > 0)
        <div class="ui-card overflow-hidden">
            <x-ui.section-nav :items="$subNav" label="Sub-navigasi Upload dan Hasil" />
        </div>
    @endif

    {{-- ===================================================================== --}}
    {{-- VIEW 1: UPLOAD FOKUS (1 TUJUAN = 1 LAYOUT KIRI-KANAN SERAGAM)         --}}
    {{-- ===================================================================== --}}
    @if($subView === 'upload' && $tab === 'mutasi')
        <div class="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
            <div class="ui-card p-5 space-y-4 lg:col-span-2">
                <div class="flex items-center justify-between gap-2">
                    <div>
                        <h2 class="text-sm font-bold text-[var(--ui-text)] m-0">Upload Laporan Mutasi Item (.csv)</h2>
                        <p class="ui-sub-meta">Format Stimulsoft CSV Data-Only untuk semua gudang.</p>
                    </div>
                    <x-ui.info-help
                        id="help-mutasi-upload"
                        title="Proteksi Impor Stok Mutasi"
                        description="Sistem otomatis mengecek sidik jari SHA-256, mengarsipkan file asli terkompresi, dan menjaga agar Layer 2 lokal (Group, Compatible, Brand, Cart) tidak pernah tertimpa." />
                </div>

                @if(is_array($importGuard) && ($importGuard['form'] ?? null) === 'mutasi')
                    <div class="ui-notice ui-notice--warn">
                        <x-ui.icon name="alert" class="w-4 h-4 shrink-0 mt-0.5" />
                        <div>{{ $importGuard['message'] }}</div>
                    </div>
                @endif

                <form method="POST" action="{{ route('imports.mutasi') }}" enctype="multipart/form-data" class="space-y-3.5" data-ui-loading-form>
                    @csrf
                    <x-ui.file-dropzone
                        id="mutasi-csv"
                        name="csv_file"
                        accept=".csv,.txt"
                        label="File CSV Mutasi Item (mutasi_item.csv)"
                        hint="Ekspor Stimulsoft Save → Data → Csv (Data only) untuk -- Semua Gudang --" />

                    <div>
                        <label for="mutasi-notes" class="ui-field-label">Catatan Batch (Opsional)</label>
                        <input id="mutasi-notes" type="text" name="notes" value="{{ old('notes') }}" class="ui-control" placeholder="Contoh: Tarikan stok sore semua cabang">
                    </div>

                    @if(is_array($importGuard) && ($importGuard['form'] ?? null) === 'mutasi')
                        @if(($importGuard['code'] ?? '') === 'duplicate_same')
                            <label class="inline-flex items-center gap-2 text-xs font-medium text-[var(--ui-text)] cursor-pointer">
                                <input type="checkbox" name="force_duplicate" value="1" class="ui-checkbox">
                                <span>Saya sadar file ini identik — tetap paksa impor ulang</span>
                            </label>
                        @endif
                        @if(($importGuard['code'] ?? '') === 'high_missing_review')
                            <label class="inline-flex items-center gap-2 text-xs font-medium text-[var(--ui-text)] cursor-pointer">
                                <input type="checkbox" name="confirm_high_missing" value="1" class="ui-checkbox">
                                <span>Saya sudah memastikan file ini benar — lanjutkan impor</span>
                            </label>
                        @endif
                    @endif

                    <x-ui.button type="submit" variant="solid" tone="primary" icon="upload" data-ui-loading-text="Memvalidasi & Mengimpor...">
                        Upload &amp; Perbarui Stok
                    </x-ui.button>
                </form>

                @if(count($localMutasiCandidates) > 0)
                    <div class="pt-3 border-t border-dashed border-[var(--ui-border)] space-y-2">
                        <div class="text-xs font-semibold text-[var(--ui-muted)]">Atau Impor Cepat dari Folder Lokal <code>data/raw/</code>:</div>
                        <div class="flex flex-wrap gap-2">
                            @foreach($localMutasiCandidates as $cand)
                                <form method="POST" action="{{ route('imports.local-mutasi') }}"
                                      data-ui-confirm="Impor file lokal {{ $cand['date_folder'] }}/mutasi_item.csv ({{ number_format($cand['size_kb'], 0, ',', '.') }} KB)? Layer 2 tetap aman."
                                      data-ui-confirm-title="Konfirmasi Impor Lokal">
                                    @csrf
                                    <input type="hidden" name="date_folder" value="{{ $cand['date_folder'] }}">
                                    <x-ui.button type="submit" variant="soft" tone="primary" size="compact" icon="upload">
                                        Impor {{ $cand['date_folder'] }}/mutasi_item.csv ({{ number_format($cand['size_kb'], 0, ',', '.') }} KB)
                                    </x-ui.button>
                                </form>
                            @endforeach
                        </div>
                    </div>
                @endif
            </div>

            <aside class="ui-card p-5 space-y-3 text-xs text-[var(--ui-muted)]">
                <h3 class="text-sm font-bold text-[var(--ui-text)] m-0">Ringkasan &amp; Panduan</h3>
                <div class="space-y-1.5">
                    <div><strong class="text-[var(--ui-text)]">SKU Aktif Mirror:</strong> {{ number_format($totalActiveItems, 0, ',', '.') }} SKU</div>
                    <div><strong class="text-[var(--ui-text)]">Missing Review:</strong> {{ number_format($missingReviewCount, 0, ',', '.') }} SKU</div>
                    <div><strong class="text-[var(--ui-text)]">Snapshot Terakhir:</strong> {{ $latestStockBatch?->imported_at?->format('d M Y H:i') ?? 'Belum ada' }}</div>
                </div>
                <hr class="border-[var(--ui-border)]">
                <ol class="list-decimal pl-4 space-y-1.5 m-0">
                    <li>Di Ketoko buka <code>/menulapmutasiitem</code>.</li>
                    <li>Pilih range <strong>-- Semua Gudang --</strong> agar stok semua cabang masuk sekaligus.</li>
                    <li>Klik <code>Print</code> → <code>Save</code> → <code>Data</code> → <code>Csv (Data only)</code>.</li>
                </ol>
                <div class="pt-2 border-t border-[var(--ui-border)] text-[var(--ui-text)]">
                    <strong>Aman:</strong> Pengelompokan Group, Compatible, Brand, dan Cart (Layer 2) tidak pernah tertimpa.
                </div>
            </aside>
        </div>

    @elseif($subView === 'upload' && $tab === 'sales')
        @if(count($staleBranchCodes) > 0)
            <div class="ui-notice ui-notice--warn">
                <x-ui.icon name="alert" class="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                    <strong>Perhatian Kesegaran Data Penjualan:</strong> Cabang berikut belum memiliki data atau tertinggal &ge; 3 hari:
                    <strong>{{ implode(', ', $staleBranchCodes) }}</strong>.
                </div>
            </div>
        @endif

        <div class="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
            <div class="ui-card p-5 space-y-4 lg:col-span-2">
                <div class="flex items-center justify-between gap-2">
                    <div>
                        <h2 class="text-sm font-bold text-[var(--ui-text)] m-0">Upload Penjualan Per Item (.csv)</h2>
                        <p class="ui-sub-meta">Pilih cabang asal laporan, periode, lalu unggah file CSV.</p>
                    </div>
                    <x-ui.info-help
                        id="help-sales-upload"
                        title="Proteksi Penjualan Cabang"
                        description="Sistem otomatis memblokir jika file yang identik (SHA-256 sama) tidak sengaja diunggah ke cabang berbeda, dan menyimpan arsip terkompresi untuk rollback." />
                </div>

                @if(is_array($importGuard) && ($importGuard['form'] ?? null) === 'sales')
                    <div class="ui-notice ui-notice--warn">
                        <x-ui.icon name="alert" class="w-4 h-4 shrink-0 mt-0.5" />
                        <div>{{ $importGuard['message'] }}</div>
                    </div>
                @endif

                <form method="POST" action="{{ route('imports.sales') }}" enctype="multipart/form-data" class="space-y-3.5" data-ui-loading-form>
                    @csrf
                    <div>
                        <div class="ui-field-label-row">
                            <label for="sales-branch" class="ui-field-label">Cabang / Gudang</label>
                            <x-ui.info-help id="help-import-branch" title="Cabang / Gudang" description="Pilih cabang asal laporan penjualan Ketoko agar perhitungan kebutuhan per cabang akurat." />
                        </div>
                        <select id="sales-branch" name="branch_id" required data-tom-select="compact" data-placeholder="Pilih cabang...">
                            @foreach($branches as $b)
                                <option value="{{ $b->id }}" @selected((string) old('branch_id') === (string) $b->id)>{{ $b->code }} — {{ $b->name }}</option>
                            @endforeach
                        </select>
                    </div>
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label for="sales-start" class="ui-field-label">Tanggal Mulai</label>
                            <input id="sales-start" type="date" name="period_start" value="{{ old('period_start', $defaultPeriodStart) }}" required class="ui-control">
                        </div>
                        <div>
                            <label for="sales-end" class="ui-field-label">Tanggal Akhir</label>
                            <input id="sales-end" type="date" name="period_end" value="{{ old('period_end', $defaultPeriodEnd) }}" required class="ui-control">
                        </div>
                    </div>

                    <x-ui.file-dropzone
                        id="sales-csv"
                        name="csv_file"
                        accept=".csv,.txt"
                        label="File CSV Penjualan Per Item"
                        hint="CSV Stimulsoft Data-Only · Otomatis cek SHA-256 anti-duplikat & anti-salah cabang" />

                    <div>
                        <label for="sales-notes" class="ui-field-label">Catatan Batch (Opsional)</label>
                        <input id="sales-notes" type="text" name="notes" value="{{ old('notes') }}" class="ui-control" placeholder="Contoh: Penjualan 30 hari cabang UTM">
                    </div>

                    @if(is_array($importGuard) && ($importGuard['form'] ?? null) === 'sales')
                        <label class="inline-flex items-center gap-2 text-xs font-medium text-[var(--ui-text)] cursor-pointer">
                            <input type="checkbox" name="force_duplicate" value="1" class="ui-checkbox">
                            <span>Saya sudah mengecek file ini — tetap paksa impor</span>
                        </label>
                    @endif

                    <x-ui.button type="submit" variant="solid" tone="primary" icon="upload" data-ui-loading-text="Memvalidasi & Mengimpor...">
                        Upload Penjualan Cabang
                    </x-ui.button>
                </form>
            </div>

            <aside class="ui-card p-5 space-y-3 text-xs text-[var(--ui-muted)]">
                <div class="flex items-center justify-between gap-2">
                    <h3 class="text-sm font-bold text-[var(--ui-text)] m-0">Status Cabang</h3>
                    <x-ui.info-help
                        id="help-branch-freshness"
                        title="Urutan Prioritas Cabang"
                        description="Cabang yang kosong atau tertinggal ≥ 3 hari diletakkan di paling atas. Klik salah satu cabang untuk langsung memilihnya di form upload." />
                </div>
                <p class="ui-sub-meta !mt-0">Klik cabang untuk langsung memilih di form kiri.</p>
                @php
                    $sortedBranches = $branches->sortBy(function ($b) use ($salesFreshnessByBranch, $staleBranchCodes) {
                        $sb = $salesFreshnessByBranch[$b->code] ?? null;
                        if (! $sb) {
                            return 0;
                        }
                        return in_array($b->code, $staleBranchCodes, true) ? 1 : 2;
                    });
                @endphp
                <div class="ui-branch-status-list">
                    @foreach($sortedBranches as $b)
                        @php
                            $sb = $salesFreshnessByBranch[$b->code] ?? null;
                            $isStale = in_array($b->code, $staleBranchCodes, true);
                        @endphp
                        <button type="button"
                                class="ui-branch-status-item"
                                onclick="const sel = document.getElementById('sales-branch'); if (sel) { if (sel.tomselect) { sel.tomselect.setValue('{{ $b->id }}'); } else { sel.value = '{{ $b->id }}'; } sel.scrollIntoView({ behavior: 'smooth', block: 'center' }); }">
                            <div class="min-w-0">
                                <strong class="block text-xs text-[var(--ui-text)]">{{ $b->code }}</strong>
                                <span class="block text-[11px] text-[var(--ui-muted)] truncate">{{ $b->name }}</span>
                            </div>
                            @if($sb)
                                <span class="ui-badge {{ $isStale ? 'ui-badge--warn' : 'ui-badge--cukup' }} shrink-0">
                                    {{ $sb->imported_at?->format('d M H:i') }}
                                </span>
                            @else
                                <span class="ui-badge ui-badge--warn shrink-0">Kosong</span>
                            @endif
                        </button>
                    @endforeach
                </div>
            </aside>
        </div>

    @elseif($subView === 'upload' && $tab === 'datasheet')
        <div class="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
            <div class="ui-card p-5 space-y-4 lg:col-span-2">
                <div class="flex items-center justify-between gap-2">
                    <div>
                        <h2 class="text-sm font-bold text-[var(--ui-text)] m-0">Upload Datasheet Item Ketoko (.xlsx)</h2>
                        <p class="ui-sub-meta">Format Export Excel dari halaman <code>/datasheet</code> Ketoko.</p>
                    </div>
                    <x-ui.info-help
                        id="help-datasheet-upload"
                        title="Kolom yang Disinkronkan"
                        description="Memperbarui 14 kolom mirror (Barcode, SKU, Nama, Jenis, Merek, Rak, Tipe, Satuan, Harga Pokok, Harga Jual, Keterangan, Poin, Komisi) tanpa mengubah Stok Mutasi maupun Layer 2 lokal." />
                </div>

                @if(is_array($importGuard) && ($importGuard['form'] ?? null) === 'datasheet')
                    <div class="ui-notice ui-notice--warn">
                        <x-ui.icon name="alert" class="w-4 h-4 shrink-0 mt-0.5" />
                        <div>{{ $importGuard['message'] }}</div>
                    </div>
                @endif

                <form method="POST" action="{{ route('imports.datasheet') }}" enctype="multipart/form-data" class="space-y-3.5" data-ui-loading-form>
                    @csrf
                    <x-ui.file-dropzone
                        id="datasheet-xlsx"
                        name="datasheet_file"
                        accept=".xlsx,.xls,.csv"
                        label="File Excel Datasheet Ketoko (.xlsx)"
                        hint="File Export Excel dari halaman /datasheet Ketoko (Sheet1, 14 kolom)" />

                    <div>
                        <label for="datasheet-notes" class="ui-field-label">Catatan Batch (Opsional)</label>
                        <input id="datasheet-notes" type="text" name="notes" value="{{ old('notes') }}" class="ui-control" placeholder="Contoh: Export Datasheet mingguan Ketoko">
                    </div>

                    @if(is_array($importGuard) && ($importGuard['form'] ?? null) === 'datasheet')
                        <label class="inline-flex items-center gap-2 text-xs font-medium text-[var(--ui-text)] cursor-pointer">
                            <input type="checkbox" name="force_duplicate" value="1" class="ui-checkbox">
                            <span>File identik — tetap paksa impor ulang</span>
                        </label>
                    @endif

                    <div class="flex flex-wrap items-center gap-2">
                        <x-ui.button type="submit" variant="solid" tone="primary" icon="upload" data-ui-loading-text="Memvalidasi & Mengimpor Datasheet...">
                            Upload &amp; Sinkron Datasheet
                        </x-ui.button>
                        <x-ui.button :href="route('items.ketoko')" variant="outline" tone="neutral" icon="box">
                            Lihat Katalog Ketoko
                        </x-ui.button>
                    </div>
                </form>
            </div>

            <aside class="ui-card p-5 space-y-3 text-xs text-[var(--ui-muted)]">
                <h3 class="text-sm font-bold text-[var(--ui-text)] m-0">Ringkasan &amp; Panduan</h3>
                <div class="space-y-1.5">
                    <div><strong class="text-[var(--ui-text)]">SKU Tersinkron Datasheet:</strong> {{ number_format($syncedDatasheetCount, 0, ',', '.') }} / {{ number_format($totalActiveItems, 0, ',', '.') }} SKU</div>
                    <div><strong class="text-[var(--ui-text)]">Sinkron Terakhir:</strong> {{ $latestDatasheetBatch?->imported_at?->format('d M Y H:i') ?? 'Belum ada' }}</div>
                </div>
                <hr class="border-[var(--ui-border)]">
                <ol class="list-decimal pl-4 space-y-1.5 m-0">
                    <li>Di Ketoko buka menu <strong>Datasheet</strong> (<code>/datasheet</code>).</li>
                    <li>Pilih Tipe Harga <strong>Satu Harga</strong>, lalu klik <strong>Export Excel</strong>.</li>
                    <li>Upload file <code>.xlsx</code> tersebut di form sebelah kiri.</li>
                </ol>
                <div class="pt-2 border-t border-[var(--ui-border)] text-[var(--ui-text)]">
                    <strong>Aman:</strong> Stok Mutasi &amp; data Layer 2 lokal (Nama Standar, Grade, Compatible, Group) tetap 100% utuh.
                </div>
            </aside>
        </div>

    {{-- ===================================================================== --}}
    {{-- VIEW 2: HASIL & RIWAYAT BATCH (TERFILTER PER TUJUAN ATAU SEMUA)       --}}
    {{-- ===================================================================== --}}
    @else
        <x-ui.filter-panel summary="Filter riwayat batch berdasarkan kata kunci / SHA-256, cabang, dan status" startClosed>
            <form method="GET" action="{{ route('imports.index') }}" id="imports-history-filter-form" class="space-y-3">
                <input type="hidden" name="tab" value="{{ $tab }}">
                <input type="hidden" name="view" value="history">
                <input type="hidden" name="per_page" value="{{ $perPage }}">
                <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 items-end">
                    <div>
                        <label for="ih-q" class="ui-field-label">Cari File / SHA-256 / Catatan</label>
                        <input id="ih-q" type="search" name="q" value="{{ $historyFilters['q'] }}" class="ui-control" placeholder="Nama file, hash SHA-256, atau catatan...">
                    </div>
                    @if($tab === 'history')
                        <div>
                            <label for="ih-type" class="ui-field-label">Jenis Impor</label>
                            <select id="ih-type" name="import_type" data-tom-select="compact">
                                <option value="all" @selected($historyFilters['import_type'] === 'all')>Semua Jenis</option>
                                <option value="mutasi_stock" @selected($historyFilters['import_type'] === 'mutasi_stock')>Stok Mutasi</option>
                                <option value="sales_branch" @selected($historyFilters['import_type'] === 'sales_branch')>Penjualan Cabang</option>
                                <option value="datasheet_master" @selected($historyFilters['import_type'] === 'datasheet_master')>Datasheet Ketoko</option>
                            </select>
                        </div>
                    @endif
                    <div>
                        <label for="ih-branch" class="ui-field-label">Cabang</label>
                        <select id="ih-branch" name="branch_id" data-tom-select="compact">
                            <option value="" @selected($historyFilters['branch_id'] === '')>Semua Cabang</option>
                            <option value="all_branches" @selected($historyFilters['branch_id'] === 'all_branches')>Lintas / Semua Cabang</option>
                            @foreach($branches as $b)
                                <option value="{{ $b->id }}" @selected($historyFilters['branch_id'] === (string) $b->id)>{{ $b->code }} — {{ $b->name }}</option>
                            @endforeach
                        </select>
                    </div>
                    <div>
                        <label for="ih-status" class="ui-field-label">Status Batch</label>
                        <select id="ih-status" name="status" data-tom-select="compact">
                            <option value="all" @selected($historyFilters['status'] === 'all')>Semua Status</option>
                            <option value="completed" @selected($historyFilters['status'] === 'completed')>Aktif (Completed)</option>
                            <option value="rolled_back" @selected($historyFilters['status'] === 'rolled_back')>Dibatalkan (Rolled Back)</option>
                        </select>
                    </div>
                </div>
                <div class="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--ui-border)]">
                    <x-ui.button type="submit" variant="solid" tone="primary" size="field" icon="filter">Terapkan Filter</x-ui.button>
                    <x-ui.button :href="route('imports.index', ['tab' => $tab, 'view' => 'history'])" variant="ghost" tone="neutral" icon="refresh">Reset</x-ui.button>
                </div>
            </form>
        </x-ui.filter-panel>

        <section class="ui-table-panel" id="imports-history-panel" data-ui-table-panel>
            <div class="ui-table-toolbar">
                <div>
                    <div class="flex items-center gap-2">
                        <h2 class="ui-table-heading">{{ $pageMeta['historyLabel'] }}</h2>
                        <span class="ui-badge ui-badge--neutral">{{ number_format($batches->total(), 0, ',', '.') }} Batch</span>
                        <x-ui.info-help
                            id="help-import-history"
                            title="Arsip & Rollback Batch"
                            description="Setiap file yang diunggah disimpan terkompresi di disk privat. Anda dapat mengunduh file asli atau membatalkan (rollback) batch aktif kapan saja tanpa menghapus jejak riwayat." />
                    </div>
                </div>
                <div class="ui-table-toolbar-actions">
                    <x-ui.table-expand target="imports-history-panel" filterForm="#imports-history-filter-form" />
                </div>
            </div>

            <x-ui.table variant="wide" frame="bleed" label="Riwayat Batch Impor Ketoko">
                <thead>
                <tr>
                    <th data-table-column="identity">Batch &amp; File Asli</th>
                    <th>Jenis &amp; Cabang</th>
                    <th>Sidik Jari (SHA-256)</th>
                    <th class="ui-col-num">Ukuran Arsip</th>
                    <th class="ui-col-num">Baris</th>
                    <th class="ui-col-center">Status</th>
                    <th class="ui-col-actions">Aksi</th>
                </tr>
                </thead>
                <tbody>
                @forelse($batches as $batch)
                    <tr>
                        <td data-table-column="identity">
                            <strong>#{{ $batch->id }} · {{ $batch->original_filename ?? '-' }}</strong>
                            <span class="ui-sub-meta">
                                {{ $batch->imported_at?->format('d M Y H:i') }}
                                @if($batch->notes)
                                    · {{ $batch->notes }}
                                @endif
                            </span>
                        </td>
                        <td>
                            <div class="flex flex-wrap items-center gap-1">
                                @if($batch->import_type === 'mutasi_stock')
                                    <span class="ui-badge ui-badge--sub">Stok Mutasi</span>
                                @elseif($batch->import_type === 'datasheet_master')
                                    <span class="ui-badge ui-badge--cukup">Datasheet Ketoko</span>
                                @else
                                    <span class="ui-badge ui-badge--monitor">Penjualan</span>
                                @endif
                                <span class="ui-badge ui-badge--neutral">{{ $batch->branch?->code ?? 'Semua Cabang' }}</span>
                            </div>
                        </td>
                        <td>
                            @if($batch->file_sha256)
                                <code class="text-xs" title="{{ $batch->file_sha256 }}">{{ $batch->shortHash() }}…</code>
                            @else
                                <span class="ui-sub-meta mt-0">—</span>
                            @endif
                        </td>
                        <td class="ui-col-num">
                            @if($batch->original_size_bytes)
                                <strong>{{ $formatBytes($batch->compressed_size_bytes) }}</strong>
                                <span class="ui-sub-meta">Asli {{ $formatBytes($batch->original_size_bytes) }}</span>
                            @else
                                <span class="ui-sub-meta mt-0">—</span>
                            @endif
                        </td>
                        <td class="ui-col-num"><strong>{{ number_format($batch->row_count, 0, ',', '.') }}</strong></td>
                        <td class="ui-col-center">
                            @if($batch->status === 'rolled_back')
                                <span class="ui-badge ui-badge--warn">Dibatalkan</span>
                            @elseif($batch->status === 'completed')
                                <span class="ui-badge ui-badge--cukup">Aktif</span>
                            @else
                                <span class="ui-badge ui-badge--neutral">{{ ucfirst($batch->status) }}</span>
                            @endif
                        </td>
                        <td class="ui-col-actions">
                            <div class="ui-row-actions-group">
                                @if($batch->hasArchive())
                                    <x-ui.row-action :href="route('imports.batches.download', $batch)" icon="download">Unduh</x-ui.row-action>
                                @endif
                                @if($batch->status === 'completed')
                                    <x-ui.action-menu :heading="'Batch #' . $batch->id" label="Aksi batch lainnya">
                                        @if($batch->hasArchive())
                                            <x-ui.action-menu-item :href="route('imports.batches.download', $batch)" icon="download">
                                                Unduh File Asli
                                            </x-ui.action-menu-item>
                                        @endif
                                        <form method="POST" action="{{ route('imports.batches.rollback', $batch) }}"
                                              data-ui-confirm="Batalkan Batch #{{ $batch->id }}? Analisa stok/penjualan akan otomatis kembali memakai batch sah sebelumnya tanpa menghapus jejak riwayat."
                                              data-ui-confirm-title="Batalkan / Rollback Batch?"
                                              data-ui-confirm-tone="danger"
                                              data-ui-confirm-ok="Ya, Batalkan Batch">
                                            @csrf
                                            <x-ui.action-menu-item type="submit" danger icon="refresh">
                                                Batalkan / Rollback Batch
                                            </x-ui.action-menu-item>
                                        </form>
                                    </x-ui.action-menu>
                                @elseif(!$batch->hasArchive())
                                    <span class="ui-sub-meta mt-0">—</span>
                                @endif
                            </div>
                        </td>
                    </tr>
                @empty
                    <tr>
                        <td colspan="7" class="text-center py-8 text-[var(--ui-muted)]">Belum ada riwayat batch impor yang cocok.</td>
                    </tr>
                @endforelse
                </tbody>
            </x-ui.table>

            <x-ui.table-footer
                :total="$batches->total()"
                :page="$batches->currentPage()"
                :perPage="$perPage"
                :lastPage="$batches->lastPage()"
                label="batch impor" />
        </section>
    @endif
</x-ui.page-workspace>
@endsection
