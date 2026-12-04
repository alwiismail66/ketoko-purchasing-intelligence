@extends('layouts.app')

@section('title', 'Impor Data Ketoko')

@section('content')
<x-ui.page-workspace
    layout="canvas"
    icon="upload"
    title="Impor Data Ketoko (1 Arah)"
    description="Perbarui Lapis 1 (Mirror Ketoko) dari ekspor CSV Stimulsoft tanpa menyentuh konfigurasi lokal Lapis 2.">
    <x-slot:actions>
        <x-ui.header-action :href="route('planning.index')" :primary="false" icon="planning">
            Rencana Pembelian
        </x-ui.header-action>
    </x-slot:actions>

    <div class="ui-notice ui-notice--info">
        <x-ui.icon name="check" class="w-4 h-4 shrink-0 mt-0.5 text-[var(--ui-primary)]" />
        <div>
            <strong>Proteksi 2 Lapis Aktif:</strong> Upload CSV di halaman ini hanya memperbarui <strong>Lapis 1 (Data Mirror Ketoko)</strong>.
            Pengelompokan <em>Product Group</em>, <em>Compatible</em>, <em>Substitusi</em>, target <em>Min Stock</em>, dan <em>Cart</em> Anda di Lapis 2
            <strong>tidak akan pernah terhapus</strong>. Item yang tidak muncul lagi di laporan stok Ketoko hanya ditandai <code>missing_review</code>.
        </div>
    </div>

    <div class="ui-metrics-grid">
        <x-ui.metric-card label="Total SKU Aktif (Mirror)" :value="number_format($totalActiveItems, 0, ',', '.')" sub="Sinkron dari Ketoko" tone="primary" icon="box" />
        <x-ui.metric-card label="Perlu Dicek (Missing Review)" :value="number_format($missingReviewCount, 0, ',', '.')" sub="Tidak muncul di impor stok terakhir" :tone="$missingReviewCount > 0 ? 'warning' : 'success'" icon="alert" />
        <x-ui.metric-card label="Snapshot Stok Terakhir" :value="$latestStockBatch?->imported_at?->format('d M Y H:i') ?? 'Belum ada'" :sub="$latestStockBatch?->original_filename ?? '-'" tone="monitor" icon="upload" />
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {{-- Form 1: Mutasi Item --}}
        <div class="ui-card p-5 space-y-4">
            <div>
                <h2 class="text-sm font-bold text-[var(--ui-text)] m-0">1. Upload Stok — Laporan Mutasi Item</h2>
                <p class="ui-sub-meta">Ekspor Stimulsoft <code>Save → Data → Csv (Data only)</code> untuk semua gudang sekaligus.</p>
            </div>

            <form method="POST" action="{{ route('imports.mutasi') }}" enctype="multipart/form-data" class="space-y-3">
                @csrf
                <div>
                    <label for="mutasi-csv" class="ui-field-label">File CSV Mutasi Item (`mutasi_item.csv`)</label>
                    <input id="mutasi-csv" type="file" name="csv_file" accept=".csv,.txt" required class="ui-control">
                </div>
                <div>
                    <label for="mutasi-notes" class="ui-field-label">Catatan Batch (Opsional)</label>
                    <input id="mutasi-notes" type="text" name="notes" class="ui-control" placeholder="Contoh: Tarikan stok sore semua cabang">
                </div>
                <x-ui.button type="submit" variant="solid" tone="primary" icon="upload">Upload &amp; Perbarui Stok</x-ui.button>
            </form>

            @if(count($localMutasiCandidates) > 0)
                <div class="pt-3 border-t border-dashed border-[var(--ui-border)] space-y-2">
                    <div class="text-xs font-semibold text-[var(--ui-muted)]">Atau Impor Cepat dari Folder Lokal <code>data/raw/</code>:</div>
                    <div class="flex flex-wrap gap-2">
                        @foreach($localMutasiCandidates as $cand)
                            <form method="POST" action="{{ route('imports.local-mutasi') }}">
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
                <p class="ui-sub-meta">Wajib pilih cabang karena CSV Ketoko tidak memuat kolom Gudang (perhitungan tetap per cabang independen).</p>
            </div>

            <form method="POST" action="{{ route('imports.sales') }}" enctype="multipart/form-data" class="space-y-3">
                @csrf
                <div>
                    <div class="ui-field-label-row">
                        <label for="sales-branch" class="ui-field-label">Cabang / Gudang</label>
                        <x-ui.info-help id="help-import-branch" title="Cabang / Gudang" description="Pilih cabang asal laporan penjualan Ketoko. Setiap cabang dihitung terpisah agar tidak terjadi pencampuran omzet/kebutuhan." />
                    </div>
                    <select id="sales-branch" name="branch_id" required data-tom-select data-placeholder="Pilih cabang...">
                        @foreach($branches as $b)
                            <option value="{{ $b->id }}">{{ $b->code }} — {{ $b->name }}</option>
                        @endforeach
                    </select>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                        <label for="sales-start" class="ui-field-label">Tanggal Mulai</label>
                        <input id="sales-start" type="date" name="period_start" value="{{ $defaultPeriodStart }}" required class="ui-control">
                    </div>
                    <div>
                        <label for="sales-end" class="ui-field-label">Tanggal Akhir</label>
                        <input id="sales-end" type="date" name="period_end" value="{{ $defaultPeriodEnd }}" required class="ui-control">
                    </div>
                </div>
                <div>
                    <label for="sales-csv" class="ui-field-label">File CSV Penjualan Per Item</label>
                    <input id="sales-csv" type="file" name="csv_file" accept=".csv,.txt" required class="ui-control">
                </div>
                <div>
                    <label for="sales-notes" class="ui-field-label">Catatan Batch (Opsional)</label>
                    <input id="sales-notes" type="text" name="notes" class="ui-control" placeholder="Contoh: Penjualan 30 hari cabang UTM">
                </div>
                <x-ui.button type="submit" variant="soft" tone="primary" icon="upload">Upload Penjualan Cabang</x-ui.button>
            </form>
        </div>
    </div>

    {{-- Per-Branch Sales Freshness Matrix --}}
    <div class="ui-table-panel">
        <div class="ui-table-toolbar">
            <h2 class="ui-table-heading">Kesegaran Data Penjualan Per Cabang</h2>
        </div>
        <x-ui.table variant="compact" frame="bleed">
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
                @php $sb = $salesFreshnessByBranch[$b->code] ?? null; @endphp
                <tr>
                    <td><strong>{{ $b->code }}</strong></td>
                    <td>{{ $b->name }}</td>
                    <td>
                        @if($sb)
                            <span class="ui-badge ui-badge--cukup">{{ $sb->imported_at?->format('d M Y H:i') }}</span>
                            @if($sb->branch_id === null)
                                <span class="ui-badge ui-badge--neutral">Simulasi Multi-Cabang</span>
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

    {{-- Import History Log --}}
    <div class="ui-table-panel">
        <div class="ui-table-toolbar">
            <h2 class="ui-table-heading">Riwayat Batch Impor Terakhir</h2>
        </div>
        <x-ui.table variant="compact" frame="bleed">
            <thead>
            <tr>
                <th>Waktu Impor</th>
                <th>Jenis</th>
                <th>Cabang</th>
                <th>File</th>
                <th class="ui-col-num">Jumlah Baris</th>
                <th>Catatan</th>
            </tr>
            </thead>
            <tbody>
            @forelse($batches as $batch)
                <tr>
                    <td>{{ $batch->imported_at?->format('d M Y H:i') }}</td>
                    <td>
                        @if($batch->import_type === 'mutasi_stock')
                            <span class="ui-badge ui-badge--sub">Stok Mutasi</span>
                        @else
                            <span class="ui-badge ui-badge--monitor">Penjualan</span>
                        @endif
                    </td>
                    <td>{{ $batch->branch?->code ?? 'Semua Cabang' }}</td>
                    <td><code>{{ $batch->original_filename ?? '-' }}</code></td>
                    <td class="ui-col-num"><strong>{{ number_format($batch->row_count, 0, ',', '.') }}</strong></td>
                    <td><span class="ui-sub-meta mt-0">{{ $batch->notes ?? '—' }}</span></td>
                </tr>
            @empty
                <tr>
                    <td colspan="6" class="text-center py-6 text-[var(--ui-muted)]">Belum ada riwayat impor.</td>
                </tr>
            @endforelse
            </tbody>
        </x-ui.table>
    </div>
</x-ui.page-workspace>
@endsection
