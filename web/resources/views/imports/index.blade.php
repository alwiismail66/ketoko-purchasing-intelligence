@extends('layouts.app')

@section('title', 'Impor Data Ketoko')

@section('content')
@php
    $importGuard = session('import_guard');
    $sectionNav = [
        [
            'label' => 'Impor Rutin',
            'href' => route('imports.index', ['tab' => 'routine']),
            'active' => $tab === 'routine',
        ],
        [
            'label' => 'Master & Harga',
            'href' => route('imports.index', ['tab' => 'master']),
            'active' => $tab === 'master',
        ],
        [
            'label' => 'Riwayat & Backup',
            'href' => route('imports.index', ['tab' => 'history']),
            'active' => $tab === 'history',
            'count' => $totalBatchesCount,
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

<x-ui.page-workspace
    layout="workspace"
    icon="upload"
    title="Impor Data Ketoko (1 Arah)"
    description="Sinkronkan Lapis 1 (Mirror Ketoko) dengan validasi sidik jari SHA-256 & arsip terkompresi tanpa menyentuh konfigurasi Lapis 2.">
    <x-slot:actions>
        <x-ui.header-action :href="route('planning.index')" :primary="false" icon="planning">
            Rencana Pembelian
        </x-ui.header-action>
    </x-slot:actions>

    <div class="ui-metrics-grid">
        <x-ui.metric-card label="Total SKU Aktif (Mirror)" :value="number_format($totalActiveItems, 0, ',', '.')" sub="Sinkron dari Ketoko" tone="primary" icon="box" />
        <x-ui.metric-card label="Perlu Dicek (Missing Review)" :value="number_format($missingReviewCount, 0, ',', '.')" sub="Tidak muncul di impor stok terakhir" :tone="$missingReviewCount > 0 ? 'warning' : 'success'" icon="alert" />
        <x-ui.metric-card label="Snapshot Stok Terakhir" :value="$latestStockBatch?->imported_at?->format('d M Y H:i') ?? 'Belum ada'" :sub="$latestStockBatch?->original_filename ?? 'Belum pernah impor stok'" tone="monitor" icon="upload" />
        <x-ui.metric-card label="Arsip File Backup" :value="number_format($totalArchivedBatches, 0, ',', '.')" sub="Terkompresi aman di storage privat" tone="success" icon="download" />
    </div>

    <div class="ui-notice ui-notice--info">
        <x-ui.icon name="check" class="w-4 h-4 shrink-0 mt-0.5 text-[var(--ui-primary)]" />
        <div>
            <strong>Proteksi 2 Lapis &amp; Validasi SHA-256 Aktif:</strong> Upload CSV hanya memperbarui <strong>Lapis 1 (Data Mirror Ketoko)</strong> dan menyimpan salinan asli terkompresi di storage privat.
            Pengelompokan <em>Product Group</em>, <em>Compatible</em>, <em>Substitusi</em>, target <em>Min Stock</em>, dan <em>Cart</em> Anda di Lapis 2 <strong>tidak akan pernah terhapus</strong>.
        </div>
    </div>

    <div class="ui-card overflow-hidden">
        <x-ui.section-nav :items="$sectionNav" label="Navigasi Modul Impor Data" />
    </div>

    {{-- TAB 1: IMPOR RUTIN (STOK MUTASI & PENJUALAN PER CABANG) --}}
    @if($tab === 'routine')
        @if(count($staleBranchCodes) > 0)
            <div class="ui-notice ui-notice--warn">
                <x-ui.icon name="alert" class="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                    <strong>Perhatian Kesegaran Data Penjualan:</strong> Cabang berikut belum memiliki data penjualan atau tertinggal &ge; 3 hari dibanding cabang terbaru:
                    <strong>{{ implode(', ', $staleBranchCodes) }}</strong>. Pastikan semua cabang yang akan dianalisa sudah diperbarui.
                </div>
            </div>
        @endif

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {{-- Form 1: Mutasi Item --}}
            <div class="ui-card p-5 space-y-4">
                <div>
                    <h2 class="text-sm font-bold text-[var(--ui-text)] m-0">1. Upload Stok — Laporan Mutasi Item</h2>
                    <p class="ui-sub-meta">Ekspor Stimulsoft <code>Save → Data → Csv (Data only)</code> untuk <strong>-- Semua Gudang --</strong> sekaligus.</p>
                </div>

                @if(is_array($importGuard) && ($importGuard['form'] ?? null) === 'mutasi')
                    <div class="ui-notice ui-notice--warn">
                        <x-ui.icon name="alert" class="w-4 h-4 shrink-0 mt-0.5" />
                        <div>{{ $importGuard['message'] }}</div>
                    </div>
                @endif

                <form method="POST" action="{{ route('imports.mutasi') }}" enctype="multipart/form-data" class="space-y-3.5">
                    @csrf
                    <x-ui.file-dropzone
                        id="mutasi-csv"
                        name="csv_file"
                        label="File CSV Mutasi Item (mutasi_item.csv)"
                        hint="CSV Stimulsoft Data-Only · Otomatis cek SHA-256 & arsip .csv.gz" />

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
                                      data-ui-confirm="Impor file lokal {{ $cand['date_folder'] }}/mutasi_item.csv ({{ number_format($cand['size_kb'], 0, ',', '.') }} KB)? Lapis 2 tetap aman."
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

            {{-- Form 2: Penjualan Per Item --}}
            <div class="ui-card p-5 space-y-4">
                <div>
                    <h2 class="text-sm font-bold text-[var(--ui-text)] m-0">2. Upload Penjualan — Per Cabang</h2>
                    <p class="ui-sub-meta">Pilih cabang asal laporan. Sistem otomatis mendeteksi jika file identik tak sengaja di-upload ke cabang lain.</p>
                </div>

                @if(is_array($importGuard) && ($importGuard['form'] ?? null) === 'sales')
                    <div class="ui-notice ui-notice--warn">
                        <x-ui.icon name="alert" class="w-4 h-4 shrink-0 mt-0.5" />
                        <div>{{ $importGuard['message'] }}</div>
                    </div>
                @endif

                <form method="POST" action="{{ route('imports.sales') }}" enctype="multipart/form-data" class="space-y-3.5">
                    @csrf
                    <div>
                        <div class="ui-field-label-row">
                            <label for="sales-branch" class="ui-field-label">Cabang / Gudang</label>
                            <x-ui.info-help id="help-import-branch" title="Cabang / Gudang" description="Pilih cabang asal laporan penjualan Ketoko. Setiap cabang dihitung terpisah agar tidak terjadi pencampuran omzet/kebutuhan." />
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
                        label="File CSV Penjualan Per Item"
                        hint="CSV Stimulsoft Data-Only · Cek SHA-256 anti-duplikat & anti-salah cabang" />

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

                    <x-ui.button type="submit" variant="soft" tone="primary" icon="upload" data-ui-loading-text="Memvalidasi & Mengimpor...">
                        Upload Penjualan Cabang
                    </x-ui.button>
                </form>
            </div>
        </div>

        {{-- Per-Branch Sales Freshness Matrix --}}
        <div class="ui-table-panel">
            <div class="ui-table-toolbar">
                <div>
                    <h2 class="ui-table-heading">Kesegaran Data Penjualan Per Cabang</h2>
                    <span class="ui-sub-meta">Hanya menampilkan batch aktif yang belum dibatalkan (rolled back).</span>
                </div>
            </div>
            <x-ui.table variant="compact" frame="bleed" label="Kesegaran Data Penjualan Per Cabang">
                <thead>
                <tr>
                    <th>Kode</th>
                    <th>Nama Cabang / Gudang</th>
                    <th>Batch Penjualan Terakhir</th>
                    <th>Periode Data</th>
                    <th class="ui-col-num">Baris SKU</th>
                </tr>
                </thead>
                <tbody>
                @foreach($branches as $b)
                    @php
                        $sb = $salesFreshnessByBranch[$b->code] ?? null;
                        $isStale = in_array($b->code, $staleBranchCodes, true);
                    @endphp
                    <tr>
                        <td><strong>{{ $b->code }}</strong></td>
                        <td>{{ $b->name }}</td>
                        <td>
                            @if($sb)
                                <span class="ui-badge {{ $isStale ? 'ui-badge--warn' : 'ui-badge--cukup' }}">
                                    {{ $sb->imported_at?->format('d M Y H:i') }}
                                </span>
                                @if($sb->branch_id === null)
                                    <span class="ui-badge ui-badge--neutral">Simulasi Multi-Cabang</span>
                                @elseif($isStale)
                                    <span class="ui-badge ui-badge--warn">Tertinggal</span>
                                @endif
                            @else
                                <span class="ui-badge ui-badge--warn">Belum ada data penjualan</span>
                            @endif
                        </td>
                        <td>
                            @if($sb && $sb->period_start && $sb->period_end)
                                {{ $sb->period_start->format('d M Y') }} – {{ $sb->period_end->format('d M Y') }} ({{ $sb->calendar_days }} hari)
                            @else
                                —
                            @endif
                        </td>
                        <td class="ui-col-num">{{ $sb ? number_format($sb->row_count, 0, ',', '.') : '—' }}</td>
                    </tr>
                @endforeach
                </tbody>
            </x-ui.table>
        </div>

    {{-- TAB 2: MASTER & HARGA (BERKALA) --}}
    @elseif($tab === 'master')
        <div class="ui-notice ui-notice--info">
            <x-ui.icon name="info" class="w-4 h-4 shrink-0 mt-0.5 text-[var(--ui-primary)]" />
            <div>
                <strong>Impor Berkala Master &amp; Harga (1 Arah Ketoko → Companion App):</strong>
                Ketiga sumber di bawah ini sudah disepakati masuk ruang lingkup impor berkala. Parser kolomnya akan diaktifkan segera setelah 1 sampel kecil ekspor CSV dari Ketoko tersedia di folder lokal <code>data/raw/</code> untuk verifikasi struktur kolom.
            </div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div class="ui-card p-5 flex flex-col justify-between gap-4">
                <div class="space-y-2">
                    <div class="flex items-center justify-between gap-2">
                        <span class="ui-badge ui-badge--sub">Master Katalog</span>
                        <span class="ui-badge ui-badge--neutral">Menunggu Sampel CSV</span>
                    </div>
                    <h2 class="text-sm font-bold text-[var(--ui-text)] m-0">Laporan Daftar Item Lengkap</h2>
                    <p class="ui-sub-meta">Sumber: <code>/menulapmasteritemfull</code></p>
                    <p class="text-xs text-[var(--ui-muted)] leading-relaxed">
                        Mengisi Barcode, SKU, Jenis, Merek bawaan Ketoko, Rak, Harga Pokok, Harga Jual, dan referensi Supplier — mengurangi harga <code>UNKNOWN</code> saat stok 0.
                    </p>
                </div>
                <div class="pt-3 border-t border-[var(--ui-border)] text-xs text-[var(--ui-muted)]">
                    Lapis 2 (Brand, Group, Compatible, Nama Tampilan) tetap 100% aman.
                </div>
            </div>

            <div class="ui-card p-5 flex flex-col justify-between gap-4">
                <div class="space-y-2">
                    <div class="flex items-center justify-between gap-2">
                        <span class="ui-badge ui-badge--monitor">Referensi Harga</span>
                        <span class="ui-badge ui-badge--neutral">Menunggu Sampel CSV</span>
                    </div>
                    <h2 class="text-sm font-bold text-[var(--ui-text)] m-0">Laporan Pembelian Per Item</h2>
                    <p class="ui-sub-meta">Sumber: <code>/menulappembelianperitem</code></p>
                    <p class="text-xs text-[var(--ui-muted)] leading-relaxed">
                        Memperbarui <strong>harga beli terakhir (<code>last_purchase</code>)</strong> dan relasi historis Produk–Supplier agar estimasi belanja Rencana Pembelian &amp; Cart makin akurat.
                    </p>
                </div>
                <div class="pt-3 border-t border-[var(--ui-border)] text-xs text-[var(--ui-muted)]">
                    Tidak membuat transaksi PO/Receiving; hanya referensi harga &amp; supplier.
                </div>
            </div>

            <div class="ui-card p-5 flex flex-col justify-between gap-4">
                <div class="space-y-2">
                    <div class="flex items-center justify-between gap-2">
                        <span class="ui-badge ui-badge--cukup">Master Supplier</span>
                        <span class="ui-badge ui-badge--neutral">Menunggu Sampel CSV</span>
                    </div>
                    <h2 class="text-sm font-bold text-[var(--ui-text)] m-0">Laporan Daftar Supplier</h2>
                    <p class="ui-sub-meta">Sumber: <code>/menulaporan → Daftar Supplier</code></p>
                    <p class="text-xs text-[var(--ui-muted)] leading-relaxed">
                        Menyinkronkan Kode, Nama, dan Kontak Supplier secara otomatis agar 100% cocok dengan data pembelian, tanpa menimpa pengaturan <strong>Default Lead Time</strong> lokal Anda.
                    </p>
                </div>
                <div class="pt-3 border-t border-[var(--ui-border)] text-xs text-[var(--ui-muted)]">
                    Terhubung ke Master Referensi → Tab Supplier pada Batch 2.
                </div>
            </div>
        </div>

    {{-- TAB 3: RIWAYAT & BACKUP FILE --}}
    @else
        <x-ui.filter-panel summary="Filter riwayat batch berdasarkan kata kunci / SHA-256, jenis impor, cabang, dan status">
            <form method="GET" action="{{ route('imports.index') }}" id="imports-history-filter-form" class="space-y-3">
                <input type="hidden" name="tab" value="history">
                <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 items-end">
                    <div>
                        <label for="ih-q" class="ui-field-label">Cari File / SHA-256 / Catatan</label>
                        <input id="ih-q" type="search" name="q" value="{{ $historyFilters['q'] }}" class="ui-control" placeholder="Nama file, hash SHA-256, atau catatan...">
                    </div>
                    <div>
                        <label for="ih-type" class="ui-field-label">Jenis Impor</label>
                        <select id="ih-type" name="import_type" data-tom-select="compact">
                            <option value="all" @selected($historyFilters['import_type'] === 'all')>Semua Jenis</option>
                            <option value="mutasi_stock" @selected($historyFilters['import_type'] === 'mutasi_stock')>Stok Mutasi</option>
                            <option value="sales_branch" @selected($historyFilters['import_type'] === 'sales_branch')>Penjualan Cabang</option>
                        </select>
                    </div>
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
                    <x-ui.button :href="route('imports.index', ['tab' => 'history'])" variant="ghost" tone="neutral" icon="refresh">Reset</x-ui.button>
                </div>
            </form>
        </x-ui.filter-panel>

        <div class="ui-table-panel" id="imports-history-panel" data-ui-table-panel>
            <div class="ui-table-toolbar">
                <div>
                    <h2 class="ui-table-heading">Riwayat Batch &amp; Arsip File ({{ number_format($batches->total(), 0, ',', '.') }} Batch)</h2>
                    <span class="ui-sub-meta">File asli terkompresi (.csv.gz) tersimpan di disk privat dan dapat diunduh kapan saja.</span>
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
                                                Unduh File Asli (.csv)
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
        </div>
    @endif
</x-ui.page-workspace>
@endsection
