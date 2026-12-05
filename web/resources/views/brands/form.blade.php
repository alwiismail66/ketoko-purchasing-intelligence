@extends('layouts.app')

@section('title', $isEdit ? 'Kelola Brand: ' . $brand->name : 'Tambah Master Brand')

@section('content')
@php
    $selectedCategoryIds = old('category_ids', $isEdit ? $brand->explicitCategories->pluck('id')->all() : []);
    $categoryOptions = $categories->pluck('name', 'id')->all();
@endphp

<x-ui.page-workspace
    layout="workspace"
    :backUrl="route('brands.index')"
    :title="$isEdit ? $brand->name : 'Tambah Master Brand Baru'"
    description="Identitas stabil · Penonaktifan tidak memutus relasi SKU atau Device Model lama (BRD-09/10).">

    <form method="POST" action="{{ $isEdit ? route('brands.update', $brand) : route('brands.store') }}" data-ui-dirty-guard class="space-y-5">
        @csrf
        @if($isEdit)
            @method('PUT')
        @endif

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
                <label for="brand-name" class="ui-field-label">Nama Brand Utama *</label>
                <input id="brand-name" type="text" name="name" value="{{ old('name', $brand->name) }}" required class="ui-control" placeholder="Mis. Samsung, Vivo, Meeto, Relife">
            </div>
            <div>
                <label for="brand-aliases" class="ui-field-label">Alias Pencarian (pisahkan koma, opsional)</label>
                <input id="brand-aliases" type="text" name="aliases" value="{{ old('aliases', $aliasesText) }}" class="ui-control" placeholder="Mis. SMG, Meetoo, iPhone">
            </div>
        </div>

        @if(session('duplicate_candidates'))
            <div class="ui-notice ui-notice--warn">
                <x-ui.icon name="alert" class="w-4 h-4 shrink-0 mt-0.5" />
                <div class="space-y-2">
                    <div>
                        <strong>Kandidat Duplikat Terdeteksi:</strong> {{ implode(', ', session('duplicate_candidates')) }}.
                        Sistem tidak melakukan <em>auto-merge</em> (BRD-10). Jika ini benar-benar merek berbeda, centang konfirmasi di bawah:
                    </div>
                    <label class="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                        <input type="checkbox" name="confirm_duplicate_distinct" value="1" class="ui-checkbox">
                        <span>Saya konfirmasi ini merek berbeda dan tetap ingin menyimpan</span>
                    </label>
                </div>
            </div>
        @endif

        <div>
            <div class="ui-field-label-row">
                <span class="ui-field-label">Konteks Penggunaan (Independen)</span>
                <x-ui.info-help id="help-brand-context" title="Konteks Penggunaan Brand" description="Satu Brand boleh berperan sebagai Device Brand (merek HP), Product Brand (merek sparepart), atau keduanya sekaligus." />
            </div>
            <div class="flex flex-wrap gap-3 mt-1">
                <label class="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-subtle)] text-xs font-semibold cursor-pointer">
                    <input type="checkbox" name="is_device_brand" value="1" class="ui-checkbox" @checked(old('is_device_brand', $brand->is_device_brand))>
                    <span>Device Brand (Merek Perangkat / HP)</span>
                </label>
                <label class="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-subtle)] text-xs font-semibold cursor-pointer">
                    <input type="checkbox" name="is_product_brand" value="1" class="ui-checkbox" @checked(old('is_product_brand', $brand->is_product_brand))>
                    <span>Product Brand (Merek Sparepart / Barang Fisik)</span>
                </label>
                <label class="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-subtle)] text-xs font-semibold cursor-pointer">
                    <input type="checkbox" name="is_active" value="1" class="ui-checkbox" @checked(old('is_active', $brand->is_active ?? true))>
                    <span>Status Aktif (Tersedia untuk pemilihan baru)</span>
                </label>
            </div>
            @if($isEdit && ($brand->device_models_count > 0 || $brand->item_enrichments_count > 0))
                <div class="ui-notice ui-notice--info mt-2">
                    <x-ui.icon name="info" class="w-4 h-4 shrink-0 mt-0.5 text-[var(--ui-primary)]" />
                    <div>
                        <strong>Ringkasan Dampak (BRD-09):</strong> Brand ini sedang digunakan oleh
                        <strong>{{ $brand->device_models_count }} Model HP</strong> dan <strong>{{ $brand->item_enrichments_count }} SKU</strong>.
                        Menonaktifkan Brand atau mengubah kategori eksplisit <strong>tidak akan memutus</strong> relasi lama — hanya membatasi pilihan baru.
                    </div>
                </div>
            @endif
        </div>

        <x-ui.chip-select
            id="brand-explicit-categories"
            name="category_ids[]"
            label="Kategori Terkait Eksplisit (Soft Filter Product Brand)"
            :options="$categoryOptions"
            :selected="$selectedCategoryIds"
            placeholder="Cari & pilih kategori terkait..."
            helpTitle="Kategori Terkait Eksplisit (BRD-03/05)"
            helpDescription="Digunakan sebagai soft filter saat memilih Product Brand pada Master Produk sesuai kategori barang." />

        @if($isEdit)
            <div class="p-3.5 rounded-xl bg-[var(--ui-subtle)] border border-[var(--ui-border)] space-y-1.5">
                <div class="text-xs font-semibold text-[var(--ui-muted)]">
                    Penggunaan Aktual Kategori (Turunan dari {{ $brand->item_enrichments_count }} SKU &amp; {{ $brand->device_models_count }} Device Model — Read-Only):
                </div>
                <div class="flex flex-wrap gap-1.5">
                    @forelse($actualCategories as $ac)
                        <span class="ui-badge ui-badge--cukup">{{ $ac->name }}</span>
                    @empty
                        <span class="ui-sub-meta mt-0">Belum digunakan oleh SKU mana pun.</span>
                    @endforelse
                </div>
            </div>
        @endif

        <div>
            <label for="brand-notes" class="ui-field-label">Catatan</label>
            <textarea id="brand-notes" name="notes" rows="2" class="ui-control">{{ old('notes', $brand->notes) }}</textarea>
        </div>

        <div class="flex flex-wrap items-center gap-2 pt-3 border-t border-[var(--ui-border)]">
            <x-ui.button type="submit" variant="solid" tone="primary" icon="check">
                {{ $isEdit ? 'Simpan Perubahan Brand' : 'Simpan Master Brand' }}
            </x-ui.button>
            <x-ui.button :href="route('brands.index')" variant="outline" tone="neutral" data-ui-form-leave>
                Kembali
            </x-ui.button>
        </div>
    </form>
</x-ui.page-workspace>
@endsection
