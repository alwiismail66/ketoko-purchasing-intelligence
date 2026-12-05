@extends('layouts.app')

@section('title', 'Master Brand Bersama')

@section('content')
<x-ui.page-workspace
    layout="canvas"
    icon="tag"
    title="Master Brand Bersama (Device & Product)"
    description="Satu identitas Brand untuk Device & Produk (v0.4 BRD-01 s/d BRD-10) dengan relasi kategori hybrid.">
    <x-slot:actions>
        <x-ui.header-action :href="route('brands.create')" :primary="true" icon="plus">
            Tambah Brand
        </x-ui.header-action>
    </x-slot:actions>

    <x-ui.master-tabs />

    <x-ui.filter-panel summary="Filter pencarian, konteks peran, dan status Master Brand">
        <form method="GET" action="{{ route('brands.index') }}" id="brands-filter-form" class="space-y-3">
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3.5 items-end">
                <div>
                    <label for="b-q" class="ui-field-label">Pencarian Brand / Alias</label>
                    <input id="b-q" type="search" name="q" value="{{ $filters['q'] }}" class="ui-control" placeholder="Cari nama Brand atau alias...">
                </div>
                <div>
                    <label for="b-context" class="ui-field-label">Konteks Peran</label>
                    <select id="b-context" name="context" data-tom-select="compact">
                        <option value="all" @selected($filters['context'] === 'all')>Semua Konteks</option>
                        <option value="device" @selected($filters['context'] === 'device')>Device Brand</option>
                        <option value="product" @selected($filters['context'] === 'product')>Product Brand</option>
                        <option value="both" @selected($filters['context'] === 'both')>Device + Product (Keduanya)</option>
                    </select>
                </div>
                <div>
                    <label for="b-status" class="ui-field-label">Status</label>
                    <select id="b-status" name="status" data-tom-select="compact">
                        <option value="active" @selected($filters['status'] === 'active')>Status: Aktif</option>
                        <option value="inactive" @selected($filters['status'] === 'inactive')>Status: Nonaktif</option>
                        <option value="all" @selected($filters['status'] === 'all')>Semua Status</option>
                    </select>
                </div>
            </div>
            <div class="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--ui-border)]">
                <x-ui.button type="submit" variant="solid" tone="primary" size="field" icon="filter">Terapkan Filter</x-ui.button>
                <x-ui.button :href="route('brands.index')" variant="ghost" tone="neutral" icon="refresh">Reset</x-ui.button>
            </div>
        </form>
    </x-ui.filter-panel>

    <div class="ui-table-panel" id="brands-table-panel" data-ui-table-panel>
        <div class="ui-table-toolbar">
            <div>
                <h2 class="ui-table-heading">Daftar Master Brand ({{ number_format($brands->total(), 0, ',', '.') }} Brand)</h2>
                <span class="ui-sub-meta">Relasi Kategori Hybrid: Eksplisit (Konfigurasi) vs Penggunaan Aktual (Dari SKU)</span>
            </div>
            <div class="ui-table-toolbar-actions">
                <x-ui.table-expand target="brands-table-panel" filterForm="#brands-filter-form" />
            </div>
        </div>

        <x-ui.table variant="standard" frame="bleed">
            <thead>
            <tr>
                <th data-table-column="identity">Brand &amp; Alias</th>
                <th>Konteks Peran</th>
                <th>Kategori Eksplisit</th>
                <th>Kategori Aktual (SKU)</th>
                <th class="ui-col-num">Model / SKU</th>
                <th class="ui-col-center">Status</th>
                <th class="ui-col-actions">Aksi</th>
            </tr>
            </thead>
            <tbody>
            @forelse($brands as $b)
                @php $actualCats = $actualCategoriesByBrand[$b->id] ?? []; @endphp
                <tr>
                    <td data-table-column="identity">
                        <strong>{{ $b->name }}</strong>
                        @if($b->aliases->isNotEmpty())
                            <span class="ui-sub-meta">Alias: {{ $b->aliases->pluck('alias_name')->implode(', ') }}</span>
                        @endif
                    </td>
                    <td>
                        <div class="flex flex-wrap gap-1">
                            @if($b->is_device_brand)
                                <span class="ui-badge ui-badge--sub">Device Brand</span>
                            @endif
                            @if($b->is_product_brand)
                                <span class="ui-badge ui-badge--monitor">Product Brand</span>
                            @endif
                            @if(!$b->is_device_brand && !$b->is_product_brand)
                                <span class="ui-badge ui-badge--neutral">Tanpa Konteks</span>
                            @endif
                        </div>
                    </td>
                    <td>
                        <div class="flex flex-wrap gap-1">
                            @forelse($b->explicitCategories as $cat)
                                <span class="ui-badge ui-badge--neutral">{{ $cat->name }}</span>
                            @empty
                                <span class="ui-sub-meta mt-0">—</span>
                            @endforelse
                        </div>
                    </td>
                    <td>
                        <div class="flex flex-wrap gap-1">
                            @forelse($actualCats as $catName)
                                <span class="ui-badge ui-badge--cukup">{{ $catName }}</span>
                            @empty
                                <span class="ui-sub-meta mt-0">—</span>
                            @endforelse
                        </div>
                    </td>
                    <td class="ui-col-num">
                        <strong>{{ $b->device_models_count }}</strong> model · <strong>{{ $b->item_enrichments_count }}</strong> SKU
                    </td>
                    <td class="ui-col-center">
                        <span class="ui-badge {{ $b->is_active ? 'ui-badge--cukup' : 'ui-badge--warn' }}">
                            {{ $b->is_active ? 'Aktif' : 'Nonaktif' }}
                        </span>
                    </td>
                    <td class="ui-col-actions">
                        <div class="ui-row-actions-group">
                            <x-ui.row-action :href="route('brands.edit', $b)" icon="edit">Kelola</x-ui.row-action>
                            <x-ui.action-menu :heading="$b->name" label="Aksi lainnya">
                                <x-ui.action-menu-item :href="route('brands.edit', $b)" icon="edit">Ubah Identitas &amp; Kategori</x-ui.action-menu-item>
                                <x-ui.action-menu-item :href="route('items.index', ['brand_filter' => $b->id])" icon="box">Lihat SKU Terkait</x-ui.action-menu-item>
                            </x-ui.action-menu>
                        </div>
                    </td>
                </tr>
            @empty
                <tr>
                    <td colspan="7" class="text-center py-8 text-[var(--ui-muted)]">Belum ada Master Brand yang cocok.</td>
                </tr>
            @endforelse
            </tbody>
        </x-ui.table>

        <x-ui.table-footer
            :total="$brands->total()"
            :page="$brands->currentPage()"
            :perPage="$perPage"
            :lastPage="$brands->lastPage()"
            label="brand" />
    </div>
</x-ui.page-workspace>
@endsection
