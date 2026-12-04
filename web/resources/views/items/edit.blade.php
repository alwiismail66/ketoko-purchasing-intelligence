@extends('layouts.app')

@section('title', 'Edit Item: ' . $item->ketoko_code)

@section('content')
@php
    $e = $item->enrichment;
    $currentBrandState = old('brand_state', $e?->brand_state ?? ($e?->brand_id ? 'named' : 'unknown'));
    $currentBrandId = old('brand_id', $e?->brand_id);
@endphp

<x-ui.page-workspace
    layout="canvas"
    :backUrl="route('items.index')"
    :title="$item->enrichment?->display_name ?: $item->name"
    :description="'Ketoko Code: ' . $item->ketoko_code . ' · Nama asli Ketoko: ' . $item->name">

    <div class="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
        {{-- Panel 1: Local Enrichment Form --}}
        <div class="ui-card p-5 space-y-4">
            <div>
                <h2 class="text-sm font-bold text-[var(--ui-text)] m-0">Data Pengayaan SKU (Lapis 2 — Aman dari Re-Import)</h2>
                <p class="ui-sub-meta">Perubahan di sini tersimpan lokal dan tidak akan tertimpa saat impor ulang CSV Ketoko.</p>
            </div>

            @if($suggestedGroups->isNotEmpty() && !$e?->product_group_id)
                <div class="ui-notice ui-notice--info">
                    <x-ui.icon name="sparkles" class="w-4 h-4 shrink-0 mt-0.5 text-[var(--ui-primary)]" />
                    <div>
                        <strong>Saran Kandidat Group (berdasarkan Compatible terverifikasi — tidak auto-assign):</strong>
                        {{ $suggestedGroups->pluck('name')->implode(', ') }}
                    </div>
                </div>
            @endif

            @if($brandCategoryNeedsReview)
                <div class="ui-notice ui-notice--warn">
                    <x-ui.icon name="alert" class="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                        <strong>Perlu Review Kesesuaian Brand–Kategori (BRD-05/09):</strong> Brand Produk saat ini belum terdaftar pada konfigurasi eksplisit kategori terpilih. Relasi tetap dipertahankan.
                    </div>
                </div>
            @endif

            <form method="POST" action="{{ route('items.update', $item) }}" data-ui-dirty-guard class="space-y-4">
                @csrf
                @method('PUT')

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div class="sm:col-span-2">
                        <label for="e-display-name" class="ui-field-label">Nama Tampilan (Opsional)</label>
                        <input id="e-display-name" type="text" name="display_name" value="{{ old('display_name', $e?->display_name ?: $item->name) }}" class="ui-control">
                    </div>

                    <div>
                        <label for="e-category" class="ui-field-label">Kategori Utama</label>
                        <select id="e-category" name="category_id" data-tom-select data-placeholder="— Belum Dipilih —">
                            <option value="">— Belum Dipilih —</option>
                            @foreach($categories as $cat)
                                <option value="{{ $cat->id }}" @selected((string) old('category_id', $e?->category_id) === (string) $cat->id)>{{ $cat->name }}</option>
                            @endforeach
                        </select>
                    </div>

                    <div>
                        <div class="ui-field-label-row">
                            <label for="e-group" class="ui-field-label">Product Group (Maks. 1)</label>
                            <x-ui.info-help id="help-item-group" title="Product Group" description="Satu SKU maksimal masuk satu Product Group aktif. Kosongkan jika SKU belum dikelompokkan." />
                        </div>
                        <select id="e-group" name="product_group_id" data-tom-select data-placeholder="— Tanpa Group —">
                            <option value="">— Tanpa Group —</option>
                            @foreach($groups as $g)
                                <option value="{{ $g->id }}" @selected((string) old('product_group_id', $e?->product_group_id) === (string) $g->id)>{{ $g->name }}</option>
                            @endforeach
                        </select>
                    </div>

                    <div>
                        <label for="brand-state-select" class="ui-field-label">Status Brand Produk (BRD-06)</label>
                        <select name="brand_state" id="brand-state-select" class="ui-control" onchange="toggleBrandSelect()">
                            <option value="named" @selected($currentBrandState === 'named')>Punya Brand (Pilih Master Brand)</option>
                            <option value="unbranded" @selected($currentBrandState === 'unbranded')>Tanpa Merek (Unbranded)</option>
                            <option value="unknown" @selected($currentBrandState === 'unknown')>Merek Belum Diketahui (Unknown)</option>
                        </select>
                    </div>

                    <div id="brand-select-wrapper">
                        <label for="brand-id-select" class="ui-field-label">Master Brand Produk (Soft Filter)</label>
                        <select name="brand_id" id="brand-id-select" data-tom-select data-placeholder="— Pilih Brand —">
                            <option value="">— Pilih Brand —</option>
                            @if($recommendedBrands->isNotEmpty())
                                <optgroup label="Direkomendasikan untuk Kategori Ini">
                                    @foreach($recommendedBrands as $b)
                                        <option value="{{ $b->id }}" @selected((string) $currentBrandId === (string) $b->id)>
                                            {{ $b->name }}{{ !$b->is_active ? ' (Nonaktif — Histori)' : '' }}
                                        </option>
                                    @endforeach
                                </optgroup>
                            @endif
                            @if($otherProductBrands->isNotEmpty())
                                <optgroup label="Brand Produk Lainnya (Perlu Review)">
                                    @foreach($otherProductBrands as $b)
                                        <option value="{{ $b->id }}" @selected((string) $currentBrandId === (string) $b->id)>
                                            {{ $b->name }}{{ !$b->is_active ? ' (Nonaktif — Histori)' : '' }}
                                        </option>
                                    @endforeach
                                </optgroup>
                            @endif
                        </select>
                    </div>

                    <div>
                        <label for="e-grade" class="ui-field-label">Grade / Kualitas</label>
                        <input id="e-grade" type="text" name="grade" value="{{ old('grade', $e?->grade) }}" class="ui-control" placeholder="Mis. OGS, LF, INCELL">
                    </div>

                    <div>
                        <label for="e-variant" class="ui-field-label">Varian / Spesifikasi</label>
                        <input id="e-variant" type="text" name="variant" value="{{ old('variant', $e?->variant) }}" class="ui-control">
                    </div>

                    <div>
                        <label for="e-lifecycle" class="ui-field-label">Status Lifecycle</label>
                        <select id="e-lifecycle" name="lifecycle_status" class="ui-control">
                            <option value="active" @selected(old('lifecycle_status', $e?->lifecycle_status ?? 'active') === 'active')>Aktif</option>
                            <option value="phase_out" @selected(old('lifecycle_status', $e?->lifecycle_status) === 'phase_out')>Phase Out</option>
                            <option value="discontinued" @selected(old('lifecycle_status', $e?->lifecycle_status) === 'discontinued')>Discontinued</option>
                        </select>
                    </div>

                    <div>
                        <label for="e-aliases" class="ui-field-label">Alias Pencarian (pisahkan koma)</label>
                        <input id="e-aliases" type="text" name="search_aliases" value="{{ old('search_aliases', $e?->search_aliases) }}" class="ui-control" placeholder="Mis. LCD IP X, Y21S">
                    </div>

                    <div class="sm:col-span-2">
                        <label class="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-subtle)] text-xs font-semibold cursor-pointer">
                            <input type="checkbox" name="is_purchasable" value="1" class="ui-checkbox" @checked(old('is_purchasable', $e?->is_purchasable ?? true))>
                            <span>Dapat Dibeli (Eligible masuk rekomendasi pembelian)</span>
                        </label>
                    </div>

                    <div class="sm:col-span-2">
                        <label for="e-notes" class="ui-field-label">Catatan</label>
                        <textarea id="e-notes" name="notes" rows="2" class="ui-control">{{ old('notes', $e?->notes) }}</textarea>
                    </div>
                </div>

                <div class="flex flex-wrap items-center gap-2 pt-3 border-t border-[var(--ui-border)]">
                    <x-ui.button type="submit" variant="solid" tone="primary" icon="check">Simpan Pengayaan</x-ui.button>
                    <x-ui.button :href="route('items.index')" variant="outline" tone="neutral" data-ui-form-leave>Kembali</x-ui.button>
                </div>
            </form>
        </div>

        {{-- Panel 2: Compatible Device Models --}}
        <div class="ui-card p-5 space-y-4">
            <div>
                <h2 class="text-sm font-bold text-[var(--ui-text)] m-0">Relasi Compatible Perangkat (Lintas Device Brand)</h2>
                <p class="ui-sub-meta">Filter Device Brand hanya membantu pencarian model — tidak menghapus model terpilih &amp; tidak mengubah Brand Produk (BRD-07/08).</p>
            </div>

            <form method="POST" action="{{ route('items.compatibilities.store', $item) }}" class="pb-4 border-b border-dashed border-[var(--ui-border)] space-y-3">
                @csrf
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                        <label for="compat-device-brand-filter" class="ui-field-label">Filter Device Brand (Bantuan Cari)</label>
                        <select id="compat-device-brand-filter" class="ui-control" onchange="filterCompatModels()">
                            <option value="">Semua Device Brand</option>
                            @foreach($deviceBrands as $db)
                                <option value="{{ $db->id }}">{{ $db->name }}</option>
                            @endforeach
                        </select>
                    </div>
                    <div>
                        <label for="compat-device-model-select" class="ui-field-label">Device Model</label>
                        <select name="device_model_id" id="compat-device-model-select" required class="ui-control">
                            @foreach($deviceModels as $dm)
                                <option value="{{ $dm->id }}" data-brand-id="{{ $dm->brand_id ?? '' }}">
                                    {{ $dm->brand_display_name }} — {{ $dm->name }}
                                </option>
                            @endforeach
                        </select>
                    </div>
                    <div>
                        <label for="compat-status" class="ui-field-label">Status Klaim Fitment</label>
                        <select id="compat-status" name="claim_status" required class="ui-control">
                            <option value="verified">Terverifikasi (Verified)</option>
                            <option value="unverified">Belum Terverifikasi (Unverified)</option>
                            <option value="conditional">Bersyarat (Conditional)</option>
                            <option value="incompatible">Diketahui Tidak Kompatibel</option>
                        </select>
                    </div>
                    <div>
                        <label for="compat-evidence" class="ui-field-label">Sumber Bukti (Opsional)</label>
                        <input id="compat-evidence" type="text" name="evidence_source" class="ui-control" placeholder="Mis. Uji pasang teknisi">
                    </div>
                </div>
                <x-ui.button type="submit" variant="soft" tone="primary" size="compact" icon="plus">Tambah / Perbarui Compatible</x-ui.button>
            </form>

            <x-ui.table variant="compact" frame="boxed">
                <thead>
                <tr>
                    <th>Device Brand &amp; Model</th>
                    <th class="ui-col-center">Status Klaim</th>
                    <th>Bukti</th>
                    <th class="ui-col-actions">Aksi</th>
                </tr>
                </thead>
                <tbody>
                @forelse($item->compatibilities as $comp)
                    <tr>
                        <td><strong>{{ $comp->deviceModel?->brand_display_name }} {{ $comp->deviceModel?->name }}</strong></td>
                        <td class="ui-col-center">
                            @php
                                $cClass = match ($comp->claim_status) {
                                    'verified' => 'ui-badge--cukup',
                                    'incompatible' => 'ui-badge--p1',
                                    'conditional' => 'ui-badge--warn',
                                    default => 'ui-badge--neutral',
                                };
                            @endphp
                            <span class="ui-badge {{ $cClass }}">{{ $comp->claim_status }}</span>
                        </td>
                        <td><span class="ui-sub-meta mt-0">{{ $comp->evidence_source ?: '—' }}</span></td>
                        <td class="ui-col-actions">
                            <form method="POST" action="{{ route('items.compatibilities.destroy', [$item, $comp]) }}"
                                  data-ui-confirm="Hapus relasi compatible ini?"
                                  data-ui-confirm-title="Hapus Compatible"
                                  data-ui-confirm-tone="danger">
                                @csrf
                                @method('DELETE')
                                <x-ui.button type="submit" variant="soft" tone="danger" size="compact" icon="trash">Hapus</x-ui.button>
                            </form>
                        </td>
                    </tr>
                @empty
                    <tr>
                        <td colspan="4" class="text-center py-6 text-[var(--ui-muted)]">Belum ada relasi Compatible (boleh kosong untuk barang universal).</td>
                    </tr>
                @endforelse
                </tbody>
            </x-ui.table>
        </div>
    </div>
</x-ui.page-workspace>
@endsection

@push('scripts')
<script>
    function toggleBrandSelect() {
        const state = document.getElementById('brand-state-select')?.value;
        const wrap = document.getElementById('brand-select-wrapper');
        if (wrap) {
            wrap.style.opacity = state === 'named' ? '1' : '0.45';
            wrap.style.pointerEvents = state === 'named' ? 'auto' : 'none';
        }
    }

    function filterCompatModels() {
        const brandId = document.getElementById('compat-device-brand-filter')?.value || '';
        const select = document.getElementById('compat-device-model-select');
        if (!select) return;
        let firstVisible = null;
        Array.from(select.options).forEach(function (opt) {
            const matches = !brandId || opt.dataset.brandId === brandId;
            opt.hidden = !matches;
            if (matches && !firstVisible) firstVisible = opt;
        });
        if (firstVisible) select.value = firstVisible.value;
    }

    toggleBrandSelect();
</script>
@endpush
