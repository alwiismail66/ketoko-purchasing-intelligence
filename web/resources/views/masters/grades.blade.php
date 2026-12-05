@extends('layouts.app')

@section('title', 'Master Grade Produk')

@section('content')
<x-ui.page-workspace
    layout="workspace"
    icon="tag"
    title="Master Referensi — Grade Produk"
    description="Klasifikasi Grade internal opsional (0..1 per SKU, GRD-01). Contoh: Original, OEM, Aftermarket, Premium.">

    <x-ui.master-tabs />

    <div class="ui-card p-5 space-y-3">
        <div>
            <h2 class="text-sm font-bold text-[var(--ui-text)] m-0">Tambah Grade Baru</h2>
            <p class="ui-sub-meta">Grade adalah klasifikasi internal konsisten, bukan bukti keaslian otomatis.</p>
        </div>
        <form method="POST" action="{{ route('masters.grades.store') }}" class="grid grid-cols-1 sm:grid-cols-[1fr_0.7fr_1.5fr_auto] gap-3 items-end">
            @csrf
            <div>
                <label for="gr-name" class="ui-field-label">Nama Grade *</label>
                <input id="gr-name" type="text" name="name" value="{{ old('name') }}" required class="ui-control" placeholder="Mis. Original, OEM, Aftermarket">
            </div>
            <div>
                <label for="gr-code" class="ui-field-label">Kode Singkat</label>
                <input id="gr-code" type="text" name="code" value="{{ old('code') }}" class="ui-control" placeholder="Mis. ORI, OEM">
            </div>
            <div>
                <label for="gr-desc" class="ui-field-label">Definisi Internal (Opsional)</label>
                <input id="gr-desc" type="text" name="description" value="{{ old('description') }}" class="ui-control" placeholder="Keterangan standar internal untuk tim...">
            </div>
            <div>
                <x-ui.button type="submit" variant="solid" tone="primary" size="field" icon="plus">Tambah</x-ui.button>
            </div>
        </form>
    </div>

    <div class="ui-table-panel">
        <div class="ui-table-toolbar">
            <h2 class="ui-table-heading">Daftar Master Grade ({{ $grades->count() }})</h2>
        </div>
        <x-ui.table variant="standard" frame="bleed" label="Daftar Master Grade">
            <thead>
            <tr>
                <th data-table-column="identity">Nama Grade</th>
                <th>Kode</th>
                <th>Definisi Internal</th>
                <th class="ui-col-center">Status</th>
                <th class="ui-col-actions">Simpan</th>
            </tr>
            </thead>
            <tbody>
            @forelse($grades as $g)
                @php $formId = 'gr-edit-' . $g->id; @endphp
                <tr>
                    <td data-table-column="identity">
                        <form id="{{ $formId }}" method="POST" action="{{ route('masters.grades.update', $g) }}">
                            @csrf
                            @method('PUT')
                        </form>
                        <input type="text" form="{{ $formId }}" name="name" value="{{ $g->name }}" required class="ui-control !min-h-[32px] !py-1">
                    </td>
                    <td><input type="text" form="{{ $formId }}" name="code" value="{{ $g->code }}" class="ui-control !min-h-[32px] !py-1 w-28" placeholder="—"></td>
                    <td><input type="text" form="{{ $formId }}" name="description" value="{{ $g->description }}" class="ui-control !min-h-[32px] !py-1" placeholder="—"></td>
                    <td class="ui-col-center">
                        <label class="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                            <input type="checkbox" form="{{ $formId }}" name="is_active" value="1" class="ui-checkbox" @checked($g->is_active)>
                            <span>{{ $g->is_active ? 'Aktif' : 'Nonaktif' }}</span>
                        </label>
                    </td>
                    <td class="ui-col-actions">
                        <x-ui.row-action type="submit" form="{{ $formId }}" icon="check">Simpan</x-ui.row-action>
                    </td>
                </tr>
            @empty
                <tr>
                    <td colspan="5" class="text-center py-8 text-[var(--ui-muted)]">Belum ada Master Grade. Tambahkan sesuai kebutuhan klasifikasi internal toko Anda.</td>
                </tr>
            @endforelse
            </tbody>
        </x-ui.table>
    </div>
</x-ui.page-workspace>
@endsection
