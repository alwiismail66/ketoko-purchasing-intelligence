@extends('layouts.app')

@section('title', 'Katalog Ketoko (Daftar Item & Datasheet)')

@php
    $sortUrl = function (string $col) use ($filters): string {
        $nextDir = ($filters['sort'] === $col && $filters['dir'] === 'asc') ? 'desc' : 'asc';
        return route('items.ketoko', array_merge(request()->query(), ['sort' => $col, 'dir' => $nextDir, 'page' => 1]));
    };
    $sortIndicator = function (string $col) use ($filters): string {
        if ($filters['sort'] !== $col) {
            return '';
        }
        return $filters['dir'] === 'asc' ? ' ↑' : ' ↓';
    };

    $activeFilterCount = collect([
        $filters['q'] !== '',
        $filters['branch_id'] !== '',
        $filters['jenis'] !== '',
        $filters['merek'] !== '',
        $filters['rak'] !== '',
        $filters['quality'] !== 'all',
    ])->filter()->count();

    $selectedBranchLabel = 'Semua Gudang';
    if ($filters['branch_id'] !== '') {
        $foundBranch = $branches->firstWhere('id', (int) $filters['branch_id']);
        if ($foundBranch) {
            $selectedBranchLabel = $foundBranch->code . ' — ' . $foundBranch->name;
        }
    }

    $filterSummary = sprintf(
        'Gudang: %s · Total %s SKU (Tersinkron Datasheet: %s · Rak kosong: %s · Keterangan kosong: %s)',
        $selectedBranchLabel,
        number_format($summary['total'], 0, ',', '.'),
        number_format($summary['synced'], 0, ',', '.'),
        number_format($summary['no_rack'], 0, ',', '.'),
        number_format($summary['no_desc'], 0, ',', '.')
    );
@endphp

@section('content')
<x-ui.page-workspace
    layout="canvas"
    icon="box"
    title="Katalog Ketoko"
    description="Mirror 13 kolom /listitem Ketoko dengan mode Semua Kolom & Gabungan Lokal.">
    <x-slot:actions>
        <x-ui.header-action :href="route('items.ketoko.drafts')" :primary="true" icon="download">
            Draf Perbaikan
        </x-ui.header-action>
        <x-ui.header-action :href="route('items.ketoko.export-subset', request()->query())" :primary="false" icon="download">
            Ekspor Subset (.xlsx)
        </x-ui.header-action>
        <x-ui.header-action :href="route('imports.index', ['tab' => 'datasheet'])" :primary="false" icon="upload">
            Impor Datasheet
        </x-ui.header-action>
    </x-slot:actions>

    {{-- Collapsible Filter Panel (Default Collapsed agar tabel langsung tampil above-the-fold) --}}
    <x-ui.filter-panel :summary="$filterSummary" startClosed>
        <form method="GET" action="{{ route('items.ketoko') }}" id="ketoko-catalog-filter-form" class="space-y-4">
            <input type="hidden" name="per_page" value="{{ $perPage }}">

            {{-- Quick Filter Kualitas Data --}}
            <div class="flex flex-wrap items-center gap-2">
                <span class="text-xs font-bold uppercase tracking-wide text-[var(--ui-muted)]">Cek Kualitas:</span>
                <x-ui.button :href="route('items.ketoko', array_merge(request()->query(), ['quality' => 'all', 'page' => 1]))"
                    :variant="$filters['quality'] === 'all' ? 'soft' : 'outline'" :tone="$filters['quality'] === 'all' ? 'primary' : 'neutral'" size="compact">
                    Semua ({{ number_format($summary['total'], 0, ',', '.') }})
                </x-ui.button>
                <x-ui.button :href="route('items.ketoko', array_merge(request()->query(), ['quality' => 'synced', 'page' => 1]))"
                    :variant="$filters['quality'] === 'synced' ? 'soft' : 'outline'" :tone="$filters['quality'] === 'synced' ? 'primary' : 'neutral'" size="compact">
                    Tersinkron Datasheet ({{ number_format($summary['synced'], 0, ',', '.') }})
                </x-ui.button>
                <x-ui.button :href="route('items.ketoko', array_merge(request()->query(), ['quality' => 'no_rack', 'page' => 1]))"
                    :variant="$filters['quality'] === 'no_rack' ? 'soft' : 'outline'" :tone="$filters['quality'] === 'no_rack' ? 'warning' : 'neutral'" size="compact">
                    Rak Kosong ({{ number_format($summary['no_rack'], 0, ',', '.') }})
                </x-ui.button>
                <x-ui.button :href="route('items.ketoko', array_merge(request()->query(), ['quality' => 'no_description', 'page' => 1]))"
                    :variant="$filters['quality'] === 'no_description' ? 'soft' : 'outline'" :tone="$filters['quality'] === 'no_description' ? 'warning' : 'neutral'" size="compact">
                    Keterangan Kosong ({{ number_format($summary['no_desc'], 0, ',', '.') }})
                </x-ui.button>
                <x-ui.button :href="route('items.ketoko', array_merge(request()->query(), ['quality' => 'no_sell_price', 'page' => 1]))"
                    :variant="$filters['quality'] === 'no_sell_price' ? 'soft' : 'outline'" :tone="$filters['quality'] === 'no_sell_price' ? 'danger' : 'neutral'" size="compact">
                    Harga Jual 0
                </x-ui.button>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
                <div class="sm:col-span-2">
                    <label for="kc-q" class="ui-field-label">Kata Kunci (Kode / Barcode / SKU / Nama / Rak / Keterangan / Compatible)</label>
                    <input id="kc-q" type="search" name="q" value="{{ $filters['q'] }}" class="ui-control" placeholder="Cari lintas kolom Ketoko & rancangan lokal...">
                </div>
                <div>
                    <label for="kc-branch" class="ui-field-label">Dept / Gudang (Stok Fisik)</label>
                    <select id="kc-branch" name="branch_id" data-tom-select="compact">
                        <option value="">-- Semua Gudang --</option>
                        @foreach($branches as $b)
                            <option value="{{ $b->id }}" @selected((string) $filters['branch_id'] === (string) $b->id)>{{ $b->code }} — {{ $b->name }}</option>
                        @endforeach
                    </select>
                </div>
                <div>
                    <label for="kc-rak" class="ui-field-label">Rak / Grup</label>
                    <input id="kc-rak" type="text" name="rak" value="{{ $filters['rak'] }}" class="ui-control" placeholder="Substring Rak, mis. LCD-A">
                </div>
                <div>
                    <label for="kc-quality" class="ui-field-label">Filter Kualitas</label>
                    <select id="kc-quality" name="quality" data-tom-select="compact">
                        <option value="all" @selected($filters['quality'] === 'all')>Semua Item</option>
                        <option value="synced" @selected($filters['quality'] === 'synced')>Sudah Sinkron Datasheet</option>
                        <option value="no_rack" @selected($filters['quality'] === 'no_rack')>Rak Kosong</option>
                        <option value="no_description" @selected($filters['quality'] === 'no_description')>Keterangan Kosong</option>
                        <option value="no_sell_price" @selected($filters['quality'] === 'no_sell_price')>Harga Jual 0 / Kosong</option>
                        <option value="no_sku" @selected($filters['quality'] === 'no_sku')>SKU Kosong</option>
                    </select>
                </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
                <div>
                    <label for="kc-jenis" class="ui-field-label">Jenis (Ketoko)</label>
                    <select id="kc-jenis" name="jenis" data-tom-select="compact">
                        <option value="">Semua Jenis</option>
                        @foreach($jenisOptions as $opt)
                            <option value="{{ $opt }}" @selected($filters['jenis'] === $opt)>{{ $opt }}</option>
                        @endforeach
                    </select>
                </div>
                <div>
                    <label for="kc-merek" class="ui-field-label">Merek (Ketoko)</label>
                    <select id="kc-merek" name="merek" data-tom-select="compact">
                        <option value="">Semua Merek</option>
                        @foreach($merekOptions as $opt)
                            <option value="{{ $opt }}" @selected($filters['merek'] === $opt)>{{ $opt }}</option>
                        @endforeach
                    </select>
                </div>
                <div>
                    <label for="kc-sort" class="ui-field-label">Urut Berdasar</label>
                    <select id="kc-sort" name="sort" data-tom-select="compact">
                        <option value="ketoko_code" @selected($filters['sort'] === 'ketoko_code')>Kode Item</option>
                        <option value="name" @selected($filters['sort'] === 'name')>Nama Item</option>
                        <option value="ketoko_category" @selected($filters['sort'] === 'ketoko_category')>Jenis</option>
                        <option value="ketoko_brand" @selected($filters['sort'] === 'ketoko_brand')>Merek</option>
                        <option value="rack" @selected($filters['sort'] === 'rack')>Rak</option>
                        <option value="description" @selected($filters['sort'] === 'description')>Keterangan</option>
                        <option value="stock_total" @selected($filters['sort'] === 'stock_total')>Stok Fisik</option>
                        <option value="cost_price" @selected($filters['sort'] === 'cost_price')>Harga Pokok</option>
                        <option value="sell_price" @selected($filters['sort'] === 'sell_price')>Harga Jual</option>
                    </select>
                </div>
                <div>
                    <label for="kc-dir" class="ui-field-label">Arah Urutan</label>
                    <select id="kc-dir" name="dir" data-tom-select="compact">
                        <option value="asc" @selected($filters['dir'] === 'asc')>A → Z / Terkecil</option>
                        <option value="desc" @selected($filters['dir'] === 'desc')>Z → A / Terbesar</option>
                    </select>
                </div>
                <div class="flex items-center gap-2">
                    <x-ui.button type="submit" variant="primary" size="compact" icon="search">Terapkan</x-ui.button>
                    <x-ui.button :href="route('items.ketoko')" variant="outline" tone="neutral" size="compact">Reset</x-ui.button>
                </div>
            </div>
        </form>
    </x-ui.filter-panel>

    {{-- Wide Sticky Table Panel + Expand Mode + View Presets + Column Visibility Picker --}}
    <section class="ui-table-panel"
         id="ketoko-table-panel"
         data-ui-table-panel
         x-data="{
            mode: localStorage.getItem('ketoko_catalog_mode') || 'daftar_item',
            colOpen: false,
            cols: {
                barcode: true, sku: true, stock: true, unit: true, jenis: true, merek: true,
                rack: true, cost_price: true, hpp_avg: true, sell_price: true, description: true,
                datasheet_extra: false, superset_extra: false, local_design: false
            },
            init() {
                this.applyPreset(this.mode, false);
            },
            applyPreset(preset, save = true) {
                this.mode = preset;
                if (save) localStorage.setItem('ketoko_catalog_mode', preset);
                if (preset === 'daftar_item') {
                    this.cols = { barcode: true, sku: true, stock: true, unit: true, jenis: true, merek: true, rack: true, cost_price: true, hpp_avg: true, sell_price: true, description: true, datasheet_extra: false, superset_extra: false, local_design: false };
                } else if (preset === 'semua_ketoko') {
                    this.cols = { barcode: true, sku: true, stock: true, unit: true, jenis: true, merek: true, rack: true, cost_price: true, hpp_avg: true, sell_price: true, description: true, datasheet_extra: true, superset_extra: true, local_design: false };
                } else if (preset === 'gabungan') {
                    this.cols = { barcode: false, sku: true, stock: true, unit: false, jenis: true, merek: true, rack: true, cost_price: false, hpp_avg: false, sell_price: true, description: true, datasheet_extra: false, superset_extra: false, local_design: true };
                }
            }
         }">
        <div class="ui-table-toolbar">
            <div>
                <div class="flex items-center gap-2">
                    <h2 class="ui-table-heading">Daftar Item Ketoko</h2>
                    <x-ui.info-help
                        id="help-ketoko-catalog"
                        title="Panduan Katalog Ketoko"
                        description="Kolom kiri (Nama & Kode Item) tetap menempel (sticky) saat tabel digeser horizontal, dan judul kolom menempel saat digulung vertikal."
                        :items="[
                            ['term' => 'Standar Ketoko (13)', 'desc' => 'Menampilkan 13 kolom eksak halaman /listitem Ketoko (Nama, Kode, Barcode, SKU, Stok Fisik, Satuan, Jenis, Merek, Rak, Harga Pokok, HPP AVG, Harga Jual, Keterangan).'],
                            ['term' => 'Semua Kolom', 'desc' => 'Menambahkan kolom ekstra /datasheet (Tipe, Poin, Komisi) & superset Ketoko (Sub Jenis, Stok Min, Supplier, Serial/Konsinyasi, Pajak/DJP).'],
                            ['term' => 'Gabungan + Lokal', 'desc' => 'Membandingkan kolom Ketoko berdampingan dengan rancangan lokal (Display/Full Name, Kategori, Brand, Grade, Group, Compatible HP).'],
                        ]" />
                </div>
                <span class="ui-sub-meta">
                    Gudang: <strong>{{ $selectedBranchLabel }}</strong>
                    @if($latestDatasheetBatch)
                        · Datasheet: {{ $latestDatasheetBatch->imported_at?->format('d M Y H:i') }}
                    @else
                        · Belum ada impor Datasheet (.xlsx)
                    @endif
                    @if($latestStockBatch)
                        · Mutasi: {{ $latestStockBatch->imported_at?->format('d M Y H:i') }}
                    @endif
                </span>
            </div>

            <div class="ui-table-toolbar-actions">
                <div class="ui-segmented" role="group" aria-label="Mode Tampilan Kolom">
                    <button type="button" @click="applyPreset('daftar_item')" :class="{ 'is-active': mode === 'daftar_item' }" class="ui-segmented-btn">
                        Standar Ketoko (13)
                    </button>
                    <button type="button" @click="applyPreset('semua_ketoko')" :class="{ 'is-active': mode === 'semua_ketoko' }" class="ui-segmented-btn">
                        Semua Kolom
                    </button>
                    <button type="button" @click="applyPreset('gabungan')" :class="{ 'is-active': mode === 'gabungan' }" class="ui-segmented-btn">
                        Gabungan + Lokal
                    </button>
                </div>

                <div class="relative" @click.outside="colOpen = false">
                    <button type="button" @click="colOpen = !colOpen" class="ui-btn" data-ui-action="outline" data-ui-tone="neutral" data-ui-size="compact" :aria-expanded="colOpen.toString()">
                        <x-ui.icon name="layers" />
                        <span>Kolom</span>
                    </button>
                    <div x-show="colOpen" style="display:none;" class="ui-column-picker-panel">
                        <div class="ui-column-picker-title">Pilih Kolom Tampil</div>
                        <label class="ui-column-picker-item"><input type="checkbox" x-model="cols.barcode" class="ui-checkbox"> <span>Barcode</span></label>
                        <label class="ui-column-picker-item"><input type="checkbox" x-model="cols.sku" class="ui-checkbox"> <span>SKU</span></label>
                        <label class="ui-column-picker-item"><input type="checkbox" x-model="cols.stock" class="ui-checkbox"> <span>Stok Fisik</span></label>
                        <label class="ui-column-picker-item"><input type="checkbox" x-model="cols.unit" class="ui-checkbox"> <span>Satuan</span></label>
                        <label class="ui-column-picker-item"><input type="checkbox" x-model="cols.jenis" class="ui-checkbox"> <span>Jenis</span></label>
                        <label class="ui-column-picker-item"><input type="checkbox" x-model="cols.merek" class="ui-checkbox"> <span>Merek</span></label>
                        <label class="ui-column-picker-item"><input type="checkbox" x-model="cols.rack" class="ui-checkbox"> <span>Rak</span></label>
                        <label class="ui-column-picker-item"><input type="checkbox" x-model="cols.cost_price" class="ui-checkbox"> <span>Harga Pokok</span></label>
                        <label class="ui-column-picker-item"><input type="checkbox" x-model="cols.hpp_avg" class="ui-checkbox"> <span>HPP Rata-rata (AVG)</span></label>
                        <label class="ui-column-picker-item"><input type="checkbox" x-model="cols.sell_price" class="ui-checkbox"> <span>Harga Jual</span></label>
                        <label class="ui-column-picker-item"><input type="checkbox" x-model="cols.description" class="ui-checkbox"> <span>Keterangan</span></label>
                        <hr class="border-[var(--ui-border)] my-1">
                        <label class="ui-column-picker-item"><input type="checkbox" x-model="cols.datasheet_extra" class="ui-checkbox"> <span>Ekstra Datasheet (Tipe, Poin, Komisi)</span></label>
                        <label class="ui-column-picker-item"><input type="checkbox" x-model="cols.superset_extra" class="ui-checkbox"> <span>Ekstra Ketoko (Sub Jenis, Supplier, Pajak)</span></label>
                        <label class="ui-column-picker-item font-semibold text-[var(--ui-primary)]"><input type="checkbox" x-model="cols.local_design" class="ui-checkbox"> <span>Kolom Rancangan Lokal</span></label>
                    </div>
                </div>

                <x-ui.table-expand
                    target="ketoko-table-panel"
                    label="Katalog Ketoko"
                    filterForm="#ketoko-catalog-filter-form"
                    :activeFilterCount="$activeFilterCount" />
            </div>
        </div>

        <x-ui.table variant="wide" frame="bleed" label="Katalog Daftar Item Ketoko">
            <thead>
            <tr>
                <th data-table-column="identity">
                    <a href="{{ $sortUrl('name') }}" class="no-underline text-inherit">Nama Item &amp; Kode{{ $sortIndicator('name') }}</a>
                    <span class="ui-sub-meta">
                        <a href="{{ $sortUrl('ketoko_code') }}" class="no-underline text-inherit">Urut Kode{{ $sortIndicator('ketoko_code') }}</a>
                    </span>
                </th>
                <th x-show="cols.barcode">Barcode</th>
                <th x-show="cols.sku">SKU</th>
                <th x-show="cols.stock" class="ui-col-num"><a href="{{ $sortUrl('stock_total') }}" class="no-underline text-inherit">Stok Fisik{{ $sortIndicator('stock_total') }}</a></th>
                <th x-show="cols.unit">Satuan</th>
                <th x-show="cols.jenis"><a href="{{ $sortUrl('ketoko_category') }}" class="no-underline text-inherit">Jenis{{ $sortIndicator('ketoko_category') }}</a></th>
                <th x-show="cols.merek"><a href="{{ $sortUrl('ketoko_brand') }}" class="no-underline text-inherit">Merek{{ $sortIndicator('ketoko_brand') }}</a></th>
                <th x-show="cols.rack"><a href="{{ $sortUrl('rack') }}" class="no-underline text-inherit">Rak{{ $sortIndicator('rack') }}</a></th>
                <th x-show="cols.cost_price" class="ui-col-num"><a href="{{ $sortUrl('cost_price') }}" class="no-underline text-inherit">Harga Pokok{{ $sortIndicator('cost_price') }}</a></th>
                <th x-show="cols.hpp_avg" class="ui-col-num">HPP AVG</th>
                <th x-show="cols.sell_price" class="ui-col-num"><a href="{{ $sortUrl('sell_price') }}" class="no-underline text-inherit">Harga Jual{{ $sortIndicator('sell_price') }}</a></th>
                <th x-show="cols.description"><a href="{{ $sortUrl('description') }}" class="no-underline text-inherit">Keterangan{{ $sortIndicator('description') }}</a></th>

                {{-- Ekstra Datasheet --}}
                <th x-show="cols.datasheet_extra" style="display:none;">Tipe Item</th>
                <th x-show="cols.datasheet_extra" style="display:none;" class="ui-col-num">Poin</th>
                <th x-show="cols.datasheet_extra" style="display:none;" class="ui-col-num">Komisi Sales</th>

                {{-- Ekstra Superset Ketoko --}}
                <th x-show="cols.superset_extra" style="display:none;">Sub Jenis</th>
                <th x-show="cols.superset_extra" style="display:none;" class="ui-col-num">Stok Min</th>
                <th x-show="cols.superset_extra" style="display:none;">Supplier Ketoko</th>
                <th x-show="cols.superset_extra" style="display:none;">Serial / Konsinyasi</th>
                <th x-show="cols.superset_extra" style="display:none;">Pajak / DJP</th>

                {{-- Kolom Rancangan Lokal --}}
                <th x-show="cols.local_design" style="display:none;">Display / Full Name (Lokal)</th>
                <th x-show="cols.local_design" style="display:none;">Kategori / Brand / Grade (Lokal)</th>
                <th x-show="cols.local_design" style="display:none;">Group &amp; Compatible HP</th>

                <th class="ui-col-actions">Aksi</th>
            </tr>
            </thead>
            <tbody>
            @forelse($items as $item)
                @php
                    $stockQty = (float) ($item->stock_total ?? 0);
                    $stockVal = (float) ($item->stock_value_total ?? 0);
                    $hppAvg = $stockQty > 0 ? ($stockVal / $stockQty) : null;
                    $compatNames = $item->compatibilities
                        ->where('claim_status', '!=', 'incompatible')
                        ->map(fn ($c) => $c->deviceModel?->name)
                        ->filter()
                        ->unique()
                        ->take(4)
                        ->implode(', ');
                @endphp
                <tr>
                    <td data-table-column="identity">
                        <strong class="block text-[var(--ui-text)]">{{ $item->name }}</strong>
                        <span class="ui-sub-meta">
                            {{ $item->ketoko_code }}
                            @if($item->last_datasheet_synced_at)
                                · Synced
                            @endif
                        </span>
                    </td>
                    <td x-show="cols.barcode" class="text-xs">{{ $item->barcode ?: '—' }}</td>
                    <td x-show="cols.sku" class="text-xs">{{ $item->sku ?: '—' }}</td>
                    <td x-show="cols.stock" class="ui-col-num font-semibold">{{ number_format($stockQty, 0, ',', '.') }}</td>
                    <td x-show="cols.unit" class="text-xs">{{ $item->unit ?: 'PCS' }}</td>
                    <td x-show="cols.jenis" class="text-xs">{{ $item->ketoko_category ?: '—' }}</td>
                    <td x-show="cols.merek" class="text-xs">{{ $item->ketoko_brand ?: '—' }}</td>
                    <td x-show="cols.rack">
                        @if($item->rack)
                            <span class="ui-badge ui-badge--neutral">{{ $item->rack }}</span>
                        @else
                            <span class="ui-sub-meta mt-0">—</span>
                        @endif
                    </td>
                    <td x-show="cols.cost_price" class="ui-col-num">{{ $item->cost_price !== null ? number_format((float) $item->cost_price, 0, ',', '.') : '—' }}</td>
                    <td x-show="cols.hpp_avg" class="ui-col-num">{{ $hppAvg !== null ? number_format($hppAvg, 0, ',', '.') : '—' }}</td>
                    <td x-show="cols.sell_price" class="ui-col-num">{{ $item->sell_price !== null ? number_format((float) $item->sell_price, 0, ',', '.') : '—' }}</td>
                    <td x-show="cols.description">
                        <div class="text-xs text-[var(--ui-muted)] max-w-xs truncate" title="{{ $item->description }}">
                            {{ $item->description ?: '—' }}
                        </div>
                    </td>

                    {{-- Ekstra Datasheet --}}
                    <td x-show="cols.datasheet_extra" style="display:none;" class="text-xs">{{ $item->item_type ?: '—' }}</td>
                    <td x-show="cols.datasheet_extra" style="display:none;" class="ui-col-num">{{ $item->point !== null ? number_format((float) $item->point, 0, ',', '.') : '—' }}</td>
                    <td x-show="cols.datasheet_extra" style="display:none;" class="ui-col-num">{{ $item->sales_commission !== null ? number_format((float) $item->sales_commission, 0, ',', '.') : '—' }}</td>

                    {{-- Ekstra Superset Ketoko --}}
                    <td x-show="cols.superset_extra" style="display:none;" class="text-xs">{{ $item->ketoko_sub_category ?: '—' }}</td>
                    <td x-show="cols.superset_extra" style="display:none;" class="ui-col-num">{{ $item->ketoko_min_stock !== null ? number_format((float) $item->ketoko_min_stock, 0, ',', '.') : '—' }}</td>
                    <td x-show="cols.superset_extra" style="display:none;" class="text-xs">{{ $item->ketoko_supplier_code ?: '—' }}</td>
                    <td x-show="cols.superset_extra" style="display:none;" class="text-xs">
                        {{ $item->uses_serial === null ? '—' : ($item->uses_serial ? 'Serial' : 'Non-Serial') }}
                        / {{ $item->is_consignment === null ? '—' : ($item->is_consignment ? 'Konsinyasi' : 'Reguler') }}
                    </td>
                    <td x-show="cols.superset_extra" style="display:none;" class="text-xs">
                        {{ $item->tax_type ?: '—' }}{{ $item->tax_system ? ' ('.$item->tax_system.'%)' : '' }}
                    </td>

                    {{-- Kolom Rancangan Lokal --}}
                    <td x-show="cols.local_design" style="display:none;">
                        <div class="text-xs font-medium text-[var(--ui-text)]">{{ $item->enrichment?->display_name ?: '—' }}</div>
                        @if($item->enrichment?->full_name)
                            <div class="ui-sub-meta">{{ $item->enrichment->full_name }}</div>
                        @endif
                    </td>
                    <td x-show="cols.local_design" style="display:none;" class="text-xs">
                        <div>{{ $item->enrichment?->category?->full_path ?: '—' }}</div>
                        <div class="ui-sub-meta">
                            {{ $item->enrichment?->brand?->name ?: ($item->enrichment?->brand_state === 'unbranded' ? 'Tanpa Merek' : 'Belum Diketahui') }}
                            @if($item->enrichment?->gradeRef)
                                · {{ $item->enrichment->gradeRef->name }}
                            @endif
                        </div>
                    </td>
                    <td x-show="cols.local_design" style="display:none;" class="text-xs">
                        @if($item->enrichment?->group)
                            <span class="ui-badge ui-badge--sub">{{ $item->enrichment->group->name }}</span>
                        @else
                            <span class="ui-sub-meta mt-0">Non-Group</span>
                        @endif
                        @if($compatNames !== '')
                            <div class="ui-sub-meta mt-0.5">{{ $compatNames }}</div>
                        @endif
                    </td>

                    <td class="ui-col-actions">
                        <x-ui.button :href="route('items.edit', $item)" variant="outline" tone="neutral" size="compact">
                            Edit Lokal
                        </x-ui.button>
                    </td>
                </tr>
            @empty
                <tr>
                    <td colspan="24" class="text-center py-8 text-sm text-[var(--ui-muted)]">
                        Belum ada item yang cocok dengan filter saat ini.
                    </td>
                </tr>
            @endforelse
            </tbody>
        </x-ui.table>

        <x-ui.table-footer
            :total="$items->total()"
            :page="$items->currentPage()"
            :per-page="$perPage"
            :last-page="$items->lastPage()"
            label="SKU Ketoko" />
    </section>
</x-ui.page-workspace>
@endsection
