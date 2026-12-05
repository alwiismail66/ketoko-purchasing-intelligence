@extends('layouts.app')

@section('title', 'Master Supplier & Default Lead Time')

@section('content')
<x-ui.page-workspace
    layout="workspace"
    icon="tag"
    title="Master Referensi — Supplier"
    description="Identitas Supplier & Default Lead Time opsional (LT-01/02) sebagai bahan analisa Rencana Pembelian (tanpa modul PO).">

    <x-ui.master-tabs />

    <div class="ui-card p-5 space-y-3">
        <div>
            <h2 class="text-sm font-bold text-[var(--ui-text)] m-0">Tambah Supplier Baru</h2>
            <p class="ui-sub-meta">Default Lead Time bersifat opsional (dalam hari kalender) dan tidak mengikat pilihan supplier saat Cart.</p>
        </div>
        <form method="POST" action="{{ route('masters.suppliers.store') }}" class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[0.8fr_1.2fr_1fr_0.8fr_auto] gap-3 items-end">
            @csrf
            <div>
                <label for="sp-code" class="ui-field-label">Kode Supplier (Ketoko)</label>
                <input id="sp-code" type="text" name="ketoko_code" value="{{ old('ketoko_code') }}" class="ui-control" placeholder="Mis. SUP-001">
            </div>
            <div>
                <label for="sp-name" class="ui-field-label">Nama Supplier *</label>
                <input id="sp-name" type="text" name="name" value="{{ old('name') }}" required class="ui-control" placeholder="Nama pemasok...">
            </div>
            <div>
                <label for="sp-contact" class="ui-field-label">Kontak / Kota (Opsional)</label>
                <input id="sp-contact" type="text" name="contact_info" value="{{ old('contact_info') }}" class="ui-control" placeholder="WA / Telepon / Kota">
            </div>
            <div>
                <label for="sp-lt" class="ui-field-label">Default Lead Time (Hari)</label>
                <input id="sp-lt" type="number" name="default_lead_time_days" min="1" max="365" value="{{ old('default_lead_time_days') }}" class="ui-control" placeholder="Opsional">
            </div>
            <div>
                <x-ui.button type="submit" variant="solid" tone="primary" size="field" icon="plus">Tambah</x-ui.button>
            </div>
        </form>
    </div>

    <x-ui.filter-panel summary="Filter pencarian dan status Supplier">
        <form method="GET" action="{{ route('masters.suppliers.index') }}" id="sp-filter-form" class="space-y-3">
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-end">
                <div>
                    <label for="spf-q" class="ui-field-label">Cari Kode / Nama / Kontak</label>
                    <input id="spf-q" type="search" name="q" value="{{ $filters['q'] }}" class="ui-control" placeholder="Cari supplier...">
                </div>
                <div>
                    <label for="spf-status" class="ui-field-label">Status</label>
                    <select id="spf-status" name="status" data-tom-select="compact">
                        <option value="active" @selected($filters['status'] === 'active')>Status: Aktif</option>
                        <option value="inactive" @selected($filters['status'] === 'inactive')>Status: Nonaktif</option>
                        <option value="all" @selected($filters['status'] === 'all')>Semua Status</option>
                    </select>
                </div>
            </div>
            <div class="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--ui-border)]">
                <x-ui.button type="submit" variant="solid" tone="primary" size="field" icon="filter">Terapkan</x-ui.button>
                <x-ui.button :href="route('masters.suppliers.index')" variant="ghost" tone="neutral" icon="refresh">Reset</x-ui.button>
            </div>
        </form>
    </x-ui.filter-panel>

    <div class="ui-table-panel" id="suppliers-table-panel" data-ui-table-panel>
        <div class="ui-table-toolbar">
            <div>
                <h2 class="ui-table-heading">Daftar Master Supplier ({{ number_format($suppliers->total(), 0, ',', '.') }})</h2>
                <span class="ui-sub-meta">Referensi Lead Time Supplier tingkat 2 pada hierarki LT-02.</span>
            </div>
            <div class="ui-table-toolbar-actions">
                <x-ui.table-expand target="suppliers-table-panel" filterForm="#sp-filter-form" />
            </div>
        </div>

        <x-ui.table variant="standard" frame="bleed" label="Daftar Master Supplier">
            <thead>
            <tr>
                <th>Kode Ketoko</th>
                <th data-table-column="identity">Nama Supplier</th>
                <th>Kontak</th>
                <th class="ui-col-num">Default Lead Time (Hari)</th>
                <th class="ui-col-center">Status</th>
                <th class="ui-col-actions">Simpan</th>
            </tr>
            </thead>
            <tbody>
            @forelse($suppliers as $sp)
                @php $formId = 'sp-edit-' . $sp->id; @endphp
                <tr>
                    <td>
                        <form id="{{ $formId }}" method="POST" action="{{ route('masters.suppliers.update', $sp) }}">
                            @csrf
                            @method('PUT')
                        </form>
                        <input type="text" form="{{ $formId }}" name="ketoko_code" value="{{ $sp->ketoko_code }}" class="ui-control !min-h-[32px] !py-1 w-28" placeholder="—">
                    </td>
                    <td data-table-column="identity">
                        <input type="text" form="{{ $formId }}" name="name" value="{{ $sp->name }}" required class="ui-control !min-h-[32px] !py-1">
                    </td>
                    <td>
                        <input type="text" form="{{ $formId }}" name="contact_info" value="{{ $sp->contact_info }}" class="ui-control !min-h-[32px] !py-1" placeholder="—">
                    </td>
                    <td class="ui-col-num">
                        <input type="number" form="{{ $formId }}" name="default_lead_time_days" min="1" max="365" value="{{ $sp->default_lead_time_days }}" class="ui-control !min-h-[32px] !py-1 w-24 text-right" placeholder="—">
                    </td>
                    <td class="ui-col-center">
                        <label class="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                            <input type="checkbox" form="{{ $formId }}" name="is_active" value="1" class="ui-checkbox" @checked($sp->is_active)>
                            <span>{{ $sp->is_active ? 'Aktif' : 'Nonaktif' }}</span>
                        </label>
                    </td>
                    <td class="ui-col-actions">
                        <x-ui.row-action type="submit" form="{{ $formId }}" icon="check">Simpan</x-ui.row-action>
                    </td>
                </tr>
            @empty
                <tr>
                    <td colspan="6" class="text-center py-8 text-[var(--ui-muted)]">Belum ada data Supplier. Tambahkan manual atau tunggu aktivasi impor Daftar Supplier.</td>
                </tr>
            @endforelse
            </tbody>
        </x-ui.table>

        <x-ui.table-footer
            :total="$suppliers->total()"
            :page="$suppliers->currentPage()"
            :perPage="$perPage"
            :lastPage="$suppliers->lastPage()"
            label="supplier" />
    </div>
</x-ui.page-workspace>
@endsection
