@extends('layouts.app')

@section('title', 'Daftar Item & Compatible')

@section('content')
<x-ui.page-workspace
    layout="canvas"
    icon="box"
    title="Daftar Item & Relasi Compatible"
    description="Master Item (Lapis 1 Mirror + Lapis 2 Enrichment) · Pencarian mencakup Full/Display Name, SKU, Alias & Model HP (SRC-01).">
    <x-slot:actions>
        <x-ui.header-action :href="route('imports.index')" :primary="false" icon="upload">
            Impor Ketoko
        </x-ui.header-action>
        <x-ui.header-action :href="route('groups.index')" :primary="false" icon="layers">
            Product Group
        </x-ui.header-action>
    </x-slot:actions>

    <x-ui.filter-panel summary="Filter pencarian, kategori 2 tingkat, brand produk, compatible, status group, kebersihan data, dan sync">
        <form method="GET" action="{{ route('items.index') }}" id="items-filter-form" class="space-y-3">
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 items-end">
                <div class="sm:col-span-2">
                    <label for="i-q" class="ui-field-label">Pencarian Nama / SKU / Kode / Alias / Model HP</label>
                    <input id="i-q" type="search" name="q" value="{{ $filters['q'] }}" class="ui-control" placeholder="Cari Full/Display Name, SKU, BM47, Vivo Y22, alias...">
                </div>

                <div>
                    <label for="i-cat" class="ui-field-label">Kategori (Induk ikut Anak)</label>
                    <select id="i-cat" name="category_id" data-tom-select data-placeholder="Semua Kategori">
                        <option value="">Semua Kategori</option>
                        @foreach($categories as $cat)
                            <option value="{{ $cat->id }}" @selected((string) $filters['category_id'] === (string) $cat->id)>{{ $cat->full_path }}</option>
                        @endforeach
                    </select>
                </div>

                <div>
                    <div class="ui-field-label-row">
                        <label for="i-brand" class="ui-field-label">Brand Produk</label>
                        <x-ui.info-help id="help-item-brand-filter" title="Filter Brand Produk (BRD-05)" description="Daftar Brand pada filter ini berasal dari penggunaan aktual SKU, termasuk opsi Tanpa Merek (Unbranded) dan Belum Diketahui (Unknown)." />
                    </div>
                    <select id="i-brand" name="brand_filter" data-tom-select data-placeholder="Semua Brand Produk">
                        <option value="">Semua Brand Produk</option>
                        <option value="unbranded" @selected($filters['brand_filter'] === 'unbranded')>— Tanpa Merek (Unbranded)</option>
                        <option value="unknown" @selected($filters['brand_filter'] === 'unknown')>— Belum Diketahui (Unknown)</option>
                        @foreach($filterBrands as $b)
                            <option value="{{ $b->id }}" @selected((string) $filters['brand_filter'] === (string) $b->id)>{{ $b->name }}</option>
                        @endforeach
                    </select>
                </div>

                <div>
                    <label for="i-compat" class="ui-field-label">Compatible Perangkat</label>
                    <select id="i-compat" name="device_model_id" data-tom-select data-placeholder="Semua Compatible Perangkat">
                        <option value="">Semua Compatible Perangkat</option>
                        @foreach($deviceModels as $dm)
                            <option value="{{ $dm->id }}" @selected((string) $filters['device_model_id'] === (string) $dm->id)>
                                {{ $dm->brand_display_name }} — {{ $dm->name }}
                            </option>
                        @endforeach
                    </select>
                </div>

                <div>
                    <label for="i-group" class="ui-field-label">Status Group</label>
                    <select id="i-group" name="group_filter" data-tom-select="compact">
                        <option value="all" @selected($filters['group_filter'] === 'all')>Semua Status Group</option>
                        <option value="grouped" @selected($filters['group_filter'] === 'grouped')>Sudah Punya Group</option>
                        <option value="ungrouped" @selected($filters['group_filter'] === 'ungrouped')>Tanpa Group</option>
                    </select>
                </div>

                <div>
                    <label for="i-hygiene" class="ui-field-label">Kebersihan Data</label>
                    <select id="i-hygiene" name="hygiene" data-tom-select="compact">
                        <option value="all" @selected($filters['hygiene'] === 'all')>Semua Data</option>
                        <option value="missing_category" @selected($filters['hygiene'] === 'missing_category')>Belum Ada Kategori</option>
                        <option value="unknown_brand" @selected($filters['hygiene'] === 'unknown_brand')>Brand Belum Diketahui</option>
                        <option value="missing_compatible" @selected($filters['hygiene'] === 'missing_compatible')>Belum Ada Compatible</option>
                    </select>
                </div>

                <div>
                    <label for="i-sync" class="ui-field-label">Status Sync</label>
                    <select id="i-sync" name="sync_status" data-tom-select="compact">
                        <option value="active" @selected($filters['sync_status'] === 'active')>Sync: Aktif</option>
                        <option value="missing_review" @selected($filters['sync_status'] === 'missing_review')>Sync: Missing Review</option>
                        <option value="all" @selected($filters['sync_status'] === 'all')>Semua Status Sync</option>
                    </select>
                </div>
            </div>

            <div class="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--ui-border)]">
                <x-ui.button type="submit" variant="solid" tone="primary" size="field" icon="filter">Terapkan Filter</x-ui.button>
                <x-ui.button :href="route('items.index')" variant="ghost" tone="neutral" icon="refresh">Reset</x-ui.button>
            </div>
        </form>
    </x-ui.filter-panel>

    <div class="ui-table-panel" id="items-table-panel" data-ui-table-panel>
        <div class="ui-table-toolbar">
            <div>
                <h2 class="ui-table-heading">Master Item ({{ number_format($items->total(), 0, ',', '.') }} SKU)</h2>
                <span class="ui-sub-meta">Menampilkan Display Name · Full Name tersedia saat hover/edit (NAM-03)</span>
            </div>
            <div class="ui-table-toolbar-actions">
                <x-ui.table-expand target="items-table-panel" filterForm="#items-filter-form" />
            </div>
        </div>

        <x-ui.table variant="standard" frame="bleed" label="Daftar Master Item dan Compatible">
            <thead>
            <tr>
                <th data-table-column="identity">Display Name &amp; SKU</th>
                <th>Kategori &amp; Brand Produk</th>
                <th>Product Group (0..1)</th>
                <th>Compatible Perangkat</th>
                <th class="ui-col-num">Total Stok</th>
                <th class="ui-col-center">Status</th>
                <th class="ui-col-actions">Aksi</th>
            </tr>
            </thead>
            <tbody>
            @forelse($items as $item)
                @php
                    $e = $item->enrichment;
                    $displayName = $item->effective_display_name;
                    $fullName = $item->effective_full_name;
                @endphp
                <tr>
                    <td data-table-column="identity">
                        <strong title="{{ $fullName }}">{{ $displayName }}</strong>
                        <span class="ui-sub-meta">
                            {{ $item->ketoko_code }} · {{ $item->unit }}
                            @if($e?->grade)
                                · {{ $e->grade }}
                            @endif
                        </span>
                    </td>
                    <td>
                        <strong class="block text-xs">{{ $e?->category?->full_path ?? ($item->ketoko_category ?: '—') }}</strong>
                        <div class="mt-1">
                            @if($e && $e->brand_state === 'named' && $e->brand)
                                <span class="ui-badge ui-badge--monitor">{{ $e->brand->name }}</span>
                            @elseif($e && $e->brand_state === 'unbranded')
                                <span class="ui-badge ui-badge--neutral">Tanpa Merek</span>
                            @else
                                <span class="ui-badge ui-badge--warn">Brand Belum Diketahui</span>
                            @endif
                        </div>
                    </td>
                    <td>
                        @if($e?->group)
                            <span class="ui-badge ui-badge--sub">{{ $e->group->name }}</span>
                        @else
                            <span class="ui-badge ui-badge--neutral">Non-Group</span>
                        @endif
                    </td>
                    <td>
                        <div class="flex flex-wrap gap-1">
                            @forelse($item->compatibilities as $comp)
                                @php
                                    $cClass = match ($comp->claim_status) {
                                        'verified' => 'ui-badge--cukup',
                                        'incompatible' => 'ui-badge--p1',
                                        default => 'ui-badge--neutral',
                                    };
                                @endphp
                                <span class="ui-badge {{ $cClass }}" title="Status: {{ $comp->claim_status }}">
                                    {{ $comp->deviceModel?->name }}
                                </span>
                            @empty
                                <span class="ui-sub-meta mt-0">—</span>
                            @endforelse
                        </div>
                    </td>
                    <td class="ui-col-num">
                        <strong>{{ number_format((int) ($stockByItem[$item->id] ?? 0), 0, ',', '.') }}</strong>
                    </td>
                    <td class="ui-col-center">
                        @if($item->sync_status === 'missing_review')
                            <span class="ui-badge ui-badge--warn">Missing Review</span>
                        @elseif($e && !$e->is_purchasable)
                            <span class="ui-badge ui-badge--neutral">Tidak Dibeli</span>
                        @else
                            <span class="ui-badge ui-badge--cukup">Aktif</span>
                        @endif
                    </td>
                    <td class="ui-col-actions">
                        <div class="ui-row-actions-group">
                            <x-ui.row-action :href="route('items.edit', $item)" icon="edit">Edit</x-ui.row-action>
                            <x-ui.action-menu :heading="$item->ketoko_code" label="Aksi lainnya">
                                <x-ui.action-menu-item :href="route('items.edit', ['item' => $item, 'tab' => 'identity'])" icon="edit">Identitas &amp; Penamaan</x-ui.action-menu-item>
                                <x-ui.action-menu-item :href="route('items.edit', ['item' => $item, 'tab' => 'compatible'])" icon="tag">Compatible Perangkat</x-ui.action-menu-item>
                                <x-ui.action-menu-item :href="route('items.edit', ['item' => $item, 'tab' => 'planning'])" icon="settings">Perencanaan &amp; Supplier</x-ui.action-menu-item>
                                @if($e?->group)
                                    <x-ui.action-menu-item :href="route('groups.edit', $e->group)" icon="layers" separated>Kelola Group {{ $e->group->name }}</x-ui.action-menu-item>
                                @endif
                            </x-ui.action-menu>
                        </div>
                    </td>
                </tr>
            @empty
                <tr>
                    <td colspan="7" class="text-center py-8 text-[var(--ui-muted)]">Tidak ada SKU yang cocok dengan filter.</td>
                </tr>
            @endforelse
            </tbody>
        </x-ui.table>

        <x-ui.table-footer
            :total="$items->total()"
            :page="$items->currentPage()"
            :perPage="$perPage"
            :lastPage="$items->lastPage()"
            label="SKU" />
    </div>
</x-ui.page-workspace>
@endsection
