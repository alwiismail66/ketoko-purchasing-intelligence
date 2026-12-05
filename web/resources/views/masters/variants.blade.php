@extends('layouts.app')

@section('title', 'Master Variant Sederhana')

@section('content')
<x-ui.page-workspace
    layout="workspace"
    icon="tag"
    title="Master Referensi — Variant Sederhana"
    description="Tipe & nilai pembeda produk (VAR-01..03). Contoh: Warna (Black/White), Konfigurasi (Fullset/Only), Kapasitas (3000 mAh). Bukan generator SKU otomatis.">

    <x-ui.master-tabs />

    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div class="ui-card p-5 space-y-3">
            <div>
                <h2 class="text-sm font-bold text-[var(--ui-text)] m-0">1. Tambah Tipe Variant</h2>
                <p class="ui-sub-meta">Misalnya: Warna, Konfigurasi, Teknologi, Panjang, Kapasitas, Ukuran.</p>
            </div>
            <form method="POST" action="{{ route('masters.variant-types.store') }}" class="flex flex-wrap items-end gap-2.5">
                @csrf
                <div class="flex-1 min-w-[200px]">
                    <label for="vt-name" class="ui-field-label">Nama Tipe Variant *</label>
                    <input id="vt-name" type="text" name="name" required class="ui-control" placeholder="Mis. Warna / Konfigurasi">
                </div>
                <x-ui.button type="submit" variant="solid" tone="primary" size="field" icon="plus">Tambah Tipe</x-ui.button>
            </form>
        </div>

        <div class="ui-card p-5 space-y-3">
            <div>
                <h2 class="text-sm font-bold text-[var(--ui-text)] m-0">2. Tambah Nilai ke Tipe Variant</h2>
                <p class="ui-sub-meta">Satu SKU boleh memilih 0..N nilai, maksimal 1 nilai per Tipe Variant.</p>
            </div>
            <form method="POST" action="{{ route('masters.variant-values.store') }}" class="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2.5 items-end">
                @csrf
                <div>
                    <label for="vv-type" class="ui-field-label">Tipe Variant *</label>
                    <select id="vv-type" name="variant_type_id" required data-tom-select="compact">
                        <option value="">Pilih tipe...</option>
                        @foreach($types as $t)
                            <option value="{{ $t->id }}">{{ $t->name }}</option>
                        @endforeach
                    </select>
                </div>
                <div>
                    <label for="vv-val" class="ui-field-label">Nilai Referensi *</label>
                    <input id="vv-val" type="text" name="value" required class="ui-control" placeholder="Mis. Black, Fullset, 1 Meter">
                </div>
                <x-ui.button type="submit" variant="soft" tone="primary" size="field" icon="plus">Tambah Nilai</x-ui.button>
            </form>
        </div>
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        @forelse($types as $t)
            <div class="ui-table-panel">
                <div class="ui-table-toolbar">
                    <h2 class="ui-table-heading">{{ $t->name }} ({{ $t->values->count() }} nilai)</h2>
                </div>
                <x-ui.table variant="compact" frame="bleed" :label="'Nilai Variant ' . $t->name">
                    <thead>
                    <tr>
                        <th>Nilai</th>
                        <th class="ui-col-center">Status</th>
                        <th class="ui-col-actions">Simpan</th>
                    </tr>
                    </thead>
                    <tbody>
                    @forelse($t->values as $val)
                        @php $formId = 'vv-edit-' . $val->id; @endphp
                        <tr>
                            <td>
                                <form id="{{ $formId }}" method="POST" action="{{ route('masters.variant-values.update', $val) }}">
                                    @csrf
                                    @method('PUT')
                                </form>
                                <input type="text" form="{{ $formId }}" name="value" value="{{ $val->value }}" required class="ui-control !min-h-[30px] !py-1">
                            </td>
                            <td class="ui-col-center">
                                <label class="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                                    <input type="checkbox" form="{{ $formId }}" name="is_active" value="1" class="ui-checkbox" @checked($val->is_active)>
                                    <span>{{ $val->is_active ? 'Aktif' : 'Nonaktif' }}</span>
                                </label>
                            </td>
                            <td class="ui-col-actions">
                                <x-ui.row-action type="submit" form="{{ $formId }}" icon="check">Simpan</x-ui.row-action>
                            </td>
                        </tr>
                    @empty
                        <tr>
                            <td colspan="3" class="text-center py-4 text-[var(--ui-muted)]">Belum ada nilai untuk tipe ini.</td>
                        </tr>
                    @endforelse
                    </tbody>
                </x-ui.table>
            </div>
        @empty
            <div class="ui-card p-6 text-center text-sm text-[var(--ui-muted)] lg:col-span-2">
                Belum ada Tipe Variant. Tambahkan tipe pertama (mis. <strong>Warna</strong> atau <strong>Konfigurasi</strong>) di atas.
            </div>
        @endforelse
    </div>
</x-ui.page-workspace>
@endsection
