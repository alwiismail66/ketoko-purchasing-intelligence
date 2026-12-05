@extends('layouts.app')

@section('title', 'Master Kategori (2 Tingkat)')

@section('content')
<x-ui.page-workspace
    layout="workspace"
    icon="tag"
    title="Master Referensi — Kategori Produk"
    description="Hierarki maksimal 2 tingkat (Induk → Anak, CAT-01). Filter induk otomatis mencakup seluruh subkategorinya.">
    <x-slot:actions>
        <form method="POST" action="{{ route('masters.categories.seed-template') }}"
              data-ui-confirm="Tambahkan template awal 5 kategori induk sparepart (Sparepart, Alat Service, Bahan Habis Pakai, Aksesori, Perangkat) beserta subkategori umumnya? Kategori yang sudah ada tidak akan dihapus."
              data-ui-confirm-title="Isi Template Awal Kategori?">
            @csrf
            <x-ui.header-action type="submit" :primary="false" icon="sparkles">
                Isi Template Awal
            </x-ui.header-action>
        </form>
    </x-slot:actions>

    <x-ui.master-tabs />

    {{-- Form Tambah Kategori --}}
    <div class="ui-card p-5 space-y-3">
        <div>
            <h2 class="text-sm font-bold text-[var(--ui-text)] m-0">Tambah Kategori Baru</h2>
            <p class="ui-sub-meta">Kosongkan Induk untuk membuat Kategori Tingkat 1 (Induk), atau pilih Induk untuk membuat Subkategori (Tingkat 2).</p>
        </div>
        <form method="POST" action="{{ route('masters.categories.store') }}" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1.2fr_1fr_1fr_auto] gap-3 items-end">
            @csrf
            <div>
                <label for="cat-name" class="ui-field-label">Nama Kategori *</label>
                <input id="cat-name" type="text" name="name" value="{{ old('name') }}" required class="ui-control" placeholder="Mis. LCD, Baterai, Flux">
            </div>
            <div>
                <label for="cat-parent" class="ui-field-label">Kategori Induk (Opsional)</label>
                <select id="cat-parent" name="parent_id" data-tom-select="compact">
                    <option value="">— Tanpa Induk (Tingkat 1) —</option>
                    @foreach($parentOptions as $po)
                        <option value="{{ $po->id }}" @selected((string) old('parent_id') === (string) $po->id)>{{ $po->name }}</option>
                    @endforeach
                </select>
            </div>
            <div>
                <label for="cat-aliases" class="ui-field-label">Alias Pencarian (Opsional)</label>
                <input id="cat-aliases" type="text" name="aliases" value="{{ old('aliases') }}" class="ui-control" placeholder="Mis. Battery, Batere">
            </div>
            <div>
                <x-ui.button type="submit" variant="solid" tone="primary" size="field" icon="plus">Tambah</x-ui.button>
            </div>
        </form>
    </div>

    <x-ui.filter-panel summary="Filter pencarian dan status kategori">
        <form method="GET" action="{{ route('masters.categories.index') }}" id="cat-filter-form" class="space-y-3">
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-end">
                <div>
                    <label for="cf-q" class="ui-field-label">Cari Kategori / Alias</label>
                    <input id="cf-q" type="search" name="q" value="{{ $filters['q'] }}" class="ui-control" placeholder="Cari nama atau alias kategori...">
                </div>
                <div>
                    <label for="cf-status" class="ui-field-label">Status</label>
                    <select id="cf-status" name="status" data-tom-select="compact">
                        <option value="active" @selected($filters['status'] === 'active')>Status: Aktif</option>
                        <option value="inactive" @selected($filters['status'] === 'inactive')>Status: Nonaktif</option>
                        <option value="all" @selected($filters['status'] === 'all')>Semua Status</option>
                    </select>
                </div>
            </div>
            <div class="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--ui-border)]">
                <x-ui.button type="submit" variant="solid" tone="primary" size="field" icon="filter">Terapkan</x-ui.button>
                <x-ui.button :href="route('masters.categories.index')" variant="ghost" tone="neutral" icon="refresh">Reset</x-ui.button>
            </div>
        </form>
    </x-ui.filter-panel>

    <div class="ui-table-panel" id="categories-table-panel" data-ui-table-panel>
        <div class="ui-table-toolbar">
            <div>
                <h2 class="ui-table-heading">Daftar Kategori ({{ $categories->count() }} Kategori)</h2>
                <span class="ui-sub-meta">Edit nama, induk (maks. 2 tingkat), atau nonaktifkan tanpa memutus histori produk lama.</span>
            </div>
            <div class="ui-table-toolbar-actions">
                <x-ui.table-expand target="categories-table-panel" filterForm="#cat-filter-form" />
            </div>
        </div>

        <x-ui.table variant="standard" frame="bleed" label="Daftar Kategori 2 Tingkat">
            <thead>
            <tr>
                <th data-table-column="identity">Nama &amp; Hierarki</th>
                <th>Induk (Parent)</th>
                <th>Alias</th>
                <th class="ui-col-num">Group / SKU</th>
                <th class="ui-col-center">Status</th>
                <th class="ui-col-actions">Simpan</th>
            </tr>
            </thead>
            <tbody>
            @forelse($categories as $cat)
                @php $formId = 'cat-edit-' . $cat->id; @endphp
                <tr>
                    <td data-table-column="identity">
                        <form id="{{ $formId }}" method="POST" action="{{ route('masters.categories.update', $cat) }}">
                            @csrf
                            @method('PUT')
                        </form>
                        <div class="flex items-center gap-2">
                            @if($cat->parent_id)
                                <span class="text-xs text-[var(--ui-muted)]">↳</span>
                            @endif
                            <input type="text" form="{{ $formId }}" name="name" value="{{ $cat->name }}" required class="ui-control !min-h-[32px] !py-1">
                        </div>
                    </td>
                    <td>
                        <select form="{{ $formId }}" name="parent_id" class="ui-control !min-h-[32px] !py-1" @disabled($cat->children_count > 0)>
                            <option value="">— Induk (Tingkat 1) —</option>
                            @foreach($parentOptions as $po)
                                @if($po->id !== $cat->id)
                                    <option value="{{ $po->id }}" @selected((int) $cat->parent_id === (int) $po->id)>{{ $po->name }}</option>
                                @endif
                            @endforeach
                        </select>
                    </td>
                    <td>
                        <input type="text" form="{{ $formId }}" name="aliases" value="{{ $cat->aliases }}" class="ui-control !min-h-[32px] !py-1" placeholder="—">
                    </td>
                    <td class="ui-col-num">
                        <strong>{{ $cat->product_groups_count }}</strong> group · <strong>{{ $cat->item_enrichments_count }}</strong> SKU
                    </td>
                    <td class="ui-col-center">
                        <label class="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                            <input type="checkbox" form="{{ $formId }}" name="is_active" value="1" class="ui-checkbox" @checked($cat->is_active)>
                            <span>{{ $cat->is_active ? 'Aktif' : 'Nonaktif' }}</span>
                        </label>
                    </td>
                    <td class="ui-col-actions">
                        <x-ui.row-action type="submit" form="{{ $formId }}" icon="check">Simpan</x-ui.row-action>
                    </td>
                </tr>
            @empty
                <tr>
                    <td colspan="6" class="text-center py-8 text-[var(--ui-muted)]">Belum ada kategori. Klik <strong>Isi Template Awal</strong> di kanan atas untuk memulai cepat.</td>
                </tr>
            @endforelse
            </tbody>
        </x-ui.table>
    </div>
</x-ui.page-workspace>
@endsection
