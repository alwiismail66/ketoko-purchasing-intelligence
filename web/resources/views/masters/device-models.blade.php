@extends('layouts.app')

@section('title', 'Master Model HP (Compatible)')

@section('content')
<x-ui.page-workspace
    layout="workspace"
    icon="tag"
    title="Master Referensi — Model HP (Compatible)"
    description="Daftar model perangkat terhubung ke Master Brand (Device Brand). Dilengkapi kode model & alias pencarian.">

    <x-ui.master-tabs />

    {{-- Form Tambah Model HP (Wajib Dropdown Master Brand, bukan teks bebas) --}}
    <div class="ui-card p-5 space-y-3">
        <div>
            <h2 class="text-sm font-bold text-[var(--ui-text)] m-0">Tambah Model HP Baru</h2>
            <p class="ui-sub-meta">Pilih Brand HP dari Master Brand agar tidak terjadi salah ketik/duplikat merek.</p>
        </div>
        <form method="POST" action="{{ route('masters.device-models.store') }}" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1fr_1.1fr_0.9fr_1fr_auto] gap-3 items-end">
            @csrf
            <div>
                <label for="dm-brand" class="ui-field-label">Brand HP (Device Brand) *</label>
                <select id="dm-brand" name="brand_id" required data-tom-select data-placeholder="Pilih Brand HP...">
                    <option value="">Pilih Brand HP...</option>
                    @foreach($deviceBrands as $db)
                        <option value="{{ $db->id }}" @selected((string) old('brand_id') === (string) $db->id)>{{ $db->name }}</option>
                    @endforeach
                </select>
            </div>
            <div>
                <label for="dm-name" class="ui-field-label">Nama Model HP *</label>
                <input id="dm-name" type="text" name="name" value="{{ old('name') }}" required class="ui-control" placeholder="Mis. Galaxy A55, Vivo Y21">
            </div>
            <div>
                <label for="dm-code" class="ui-field-label">Kode Model (Opsional)</label>
                <input id="dm-code" type="text" name="model_code" value="{{ old('model_code') }}" class="ui-control" placeholder="Mis. SM-A556, V2111">
            </div>
            <div>
                <label for="dm-aliases" class="ui-field-label">Alias Pencarian (Opsional)</label>
                <input id="dm-aliases" type="text" name="aliases" value="{{ old('aliases') }}" class="ui-control" placeholder="Mis. Y21 2021, A55 5G">
            </div>
            <div>
                <x-ui.button type="submit" variant="solid" tone="primary" size="field" icon="plus">Tambah</x-ui.button>
            </div>
        </form>

        <div x-data="{ openBulk: false }" class="pt-3 border-t border-dashed border-[var(--ui-border)]">
            <button type="button" @click="openBulk = !openBulk" class="text-xs font-semibold text-[var(--brand-primary)] hover:underline cursor-pointer">
                <span x-text="openBulk ? '− Tutup Tambah Massal (Bulk Paste)' : '+ Tambah Banyak Model HP Sekaligus (Bulk Paste)'"></span>
            </button>
            <form x-show="openBulk" x-transition method="POST" action="{{ route('masters.device-models.bulk') }}" class="mt-3 space-y-3" style="display:none;">
                @csrf
                <div class="grid grid-cols-1 lg:grid-cols-3 gap-3 items-start">
                    <div>
                        <label for="dm-bulk-brand" class="ui-field-label">Brand HP (Device Brand) *</label>
                        <select id="dm-bulk-brand" name="brand_id" required data-tom-select data-placeholder="Pilih Brand HP...">
                            <option value="">Pilih Brand HP...</option>
                            @foreach($deviceBrands as $db)
                                <option value="{{ $db->id }}">{{ $db->name }}</option>
                            @endforeach
                        </select>
                        <p class="ui-sub-meta mt-1.5">Format 1 baris = 1 model:<br><code>Nama Model | Kode Model | Alias</code><br>(Kode &amp; Alias opsional)</p>
                    </div>
                    <div class="lg:col-span-2">
                        <label for="dm-bulk-lines" class="ui-field-label">Daftar Model HP (Tempel Banyak Baris) *</label>
                        <textarea id="dm-bulk-lines" name="bulk_lines" rows="4" required class="ui-control font-mono text-xs" placeholder="Galaxy A25 | SM-A256 | A25 5G&#10;Galaxy A15 | SM-A155&#10;Galaxy A05s | SM-A057"></textarea>
                    </div>
                </div>
                <x-ui.button type="submit" variant="solid" tone="primary" size="compact" icon="plus">Simpan Semua Model Sekaligus</x-ui.button>
            </form>
        </div>
    </div>

    <x-ui.filter-panel summary="Filter pencarian, Device Brand, dan status Model HP">
        <form method="GET" action="{{ route('masters.device-models.index') }}" id="dm-filter-form" class="space-y-3">
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3.5 items-end">
                <div>
                    <label for="dmf-q" class="ui-field-label">Cari Model / Kode / Alias</label>
                    <input id="dmf-q" type="search" name="q" value="{{ $filters['q'] }}" class="ui-control" placeholder="Cari nama model, kode V2111, atau alias...">
                </div>
                <div>
                    <label for="dmf-brand" class="ui-field-label">Device Brand</label>
                    <select id="dmf-brand" name="brand_id" data-tom-select data-placeholder="Semua Device Brand">
                        <option value="">Semua Device Brand</option>
                        @foreach($deviceBrands as $db)
                            <option value="{{ $db->id }}" @selected($filters['brand_id'] === (string) $db->id)>{{ $db->name }}</option>
                        @endforeach
                    </select>
                </div>
                <div>
                    <label for="dmf-status" class="ui-field-label">Status</label>
                    <select id="dmf-status" name="status" data-tom-select="compact">
                        <option value="active" @selected($filters['status'] === 'active')>Status: Aktif</option>
                        <option value="inactive" @selected($filters['status'] === 'inactive')>Status: Nonaktif</option>
                        <option value="all" @selected($filters['status'] === 'all')>Semua Status</option>
                    </select>
                </div>
            </div>
            <div class="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--ui-border)]">
                <x-ui.button type="submit" variant="solid" tone="primary" size="field" icon="filter">Terapkan</x-ui.button>
                <x-ui.button :href="route('masters.device-models.index')" variant="ghost" tone="neutral" icon="refresh">Reset</x-ui.button>
            </div>
        </form>
    </x-ui.filter-panel>

    <div class="ui-table-panel" id="dm-table-panel" data-ui-table-panel>
        <div class="ui-table-toolbar">
            <div>
                <h2 class="ui-table-heading">Daftar Model HP ({{ number_format($models->total(), 0, ',', '.') }} Model)</h2>
                <span class="ui-sub-meta">Kode model &amp; alias ikut terbaca oleh pencarian produk (SRC-01).</span>
            </div>
            <div class="ui-table-toolbar-actions">
                <x-ui.table-expand target="dm-table-panel" filterForm="#dm-filter-form" />
            </div>
        </div>

        <x-ui.table variant="standard" frame="bleed" label="Daftar Master Model HP">
            <thead>
            <tr>
                <th>Device Brand</th>
                <th data-table-column="identity">Nama Model</th>
                <th>Kode Model</th>
                <th>Alias Pencarian</th>
                <th class="ui-col-num">SKU Terkait</th>
                <th class="ui-col-center">Status</th>
                <th class="ui-col-actions">Simpan</th>
            </tr>
            </thead>
            <tbody>
            @forelse($models as $dm)
                @php $formId = 'dm-edit-' . $dm->id; @endphp
                <tr>
                    <td>
                        <form id="{{ $formId }}" method="POST" action="{{ route('masters.device-models.update', $dm) }}">
                            @csrf
                            @method('PUT')
                        </form>
                        <select form="{{ $formId }}" name="brand_id" class="ui-control !min-h-[32px] !py-1">
                            @foreach($deviceBrands as $db)
                                <option value="{{ $db->id }}" @selected((int) $dm->brand_id === (int) $db->id)>{{ $db->name }}</option>
                            @endforeach
                        </select>
                    </td>
                    <td data-table-column="identity">
                        <input type="text" form="{{ $formId }}" name="name" value="{{ $dm->name }}" required class="ui-control !min-h-[32px] !py-1">
                    </td>
                    <td>
                        <input type="text" form="{{ $formId }}" name="model_code" value="{{ $dm->model_code }}" class="ui-control !min-h-[32px] !py-1" placeholder="—">
                    </td>
                    <td>
                        <input type="text" form="{{ $formId }}" name="aliases" value="{{ $dm->aliases }}" class="ui-control !min-h-[32px] !py-1" placeholder="—">
                    </td>
                    <td class="ui-col-num"><strong>{{ $dm->compatibilities_count }}</strong> SKU</td>
                    <td class="ui-col-center">
                        <label class="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                            <input type="checkbox" form="{{ $formId }}" name="is_active" value="1" class="ui-checkbox" @checked($dm->is_active)>
                            <span>{{ $dm->is_active ? 'Aktif' : 'Nonaktif' }}</span>
                        </label>
                    </td>
                    <td class="ui-col-actions">
                        <x-ui.row-action type="submit" form="{{ $formId }}" icon="check">Simpan</x-ui.row-action>
                    </td>
                </tr>
            @empty
                <tr>
                    <td colspan="7" class="text-center py-8 text-[var(--ui-muted)]">Belum ada Model HP yang cocok dengan filter.</td>
                </tr>
            @endforelse
            </tbody>
        </x-ui.table>

        <x-ui.table-footer
            :total="$models->total()"
            :page="$models->currentPage()"
            :perPage="$perPage"
            :lastPage="$models->lastPage()"
            label="model HP" />
    </div>
</x-ui.page-workspace>
@endsection
