@extends('layouts.app')

@section('title', 'Edit Item: ' . $item->ketoko_code)

@section('content')
@php
    $e = $item->enrichment;
    $currentBrandState = old('brand_state', $e?->brand_state ?? ($e?->brand_id ? 'named' : 'unknown'));
    $currentBrandId = old('brand_id', $e?->brand_id);
    $itemNav = [
        [
            'label' => 'Identitas & Penamaan',
            'href' => route('items.edit', ['item' => $item, 'tab' => 'identity']),
            'active' => $tab === 'identity',
        ],
        [
            'label' => 'Compatible Perangkat',
            'href' => route('items.edit', ['item' => $item, 'tab' => 'compatible']),
            'active' => $tab === 'compatible',
            'count' => $item->compatibilities->count(),
        ],
        [
            'label' => 'Perencanaan & Supplier',
            'href' => route('items.edit', ['item' => $item, 'tab' => 'planning']),
            'active' => $tab === 'planning',
            'count' => $item->itemSuppliers->count(),
        ],
    ];
@endphp

<x-ui.page-workspace
    layout="workspace"
    :backUrl="route('items.index')"
    backLabel="Kembali ke Daftar Item"
    :title="$item->effective_display_name"
    :description="'Ketoko Code: ' . $item->ketoko_code . ' · Nama asli Ketoko: ' . $item->name">

    <div class="ui-card overflow-hidden">
        <x-ui.section-nav :items="$itemNav" label="Navigasi Edit Item" />
    </div>

    {{-- TAB 1: IDENTITAS & PENAMAAN (NAM-01R/02R/03, BRD-05..09, GRD-01, VAR-01..02) --}}
    @if($tab === 'identity')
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

        @if($hasActiveCart)
            <div class="ui-notice ui-notice--info">
                <x-ui.icon name="cart" class="w-4 h-4 shrink-0 mt-0.5 text-[var(--ui-primary)]" />
                <div>
                    <strong>Info Cart Aktif (NGR-03):</strong> SKU ini sedang ada di Daftar Rencana / Cart aktif. Mengubah keanggotaan Group tidak akan menghapus Cart, tetapi atribusi kebutuhan perlu ditinjau ulang.
                </div>
            </div>
        @endif

        <form method="POST" action="{{ route('items.update', $item) }}" data-ui-dirty-guard class="space-y-4">
            @csrf
            @method('PUT')

            {{-- Langkah 1: Karakteristik Produk --}}
            <div class="ui-card p-5 space-y-4">
                <div>
                    <h2 class="text-sm font-bold text-[var(--ui-text)] m-0">1. Karakteristik &amp; Klasifikasi Produk (Lapis 2)</h2>
                    <p class="ui-sub-meta">Isi karakteristik terlebih dahulu agar sistem otomatis menyiapkan saran Full Name &amp; Display Name (NAM-02R).</p>
                </div>

                <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    <div>
                        <label for="e-category" class="ui-field-label">Kategori Utama (2 Tingkat)</label>
                        <select id="e-category" name="category_id" data-tom-select data-placeholder="— Belum Dipilih —" onchange="updateNameSuggestions()">
                            <option value="">— Belum Dipilih —</option>
                            @foreach($categories as $cat)
                                <option value="{{ $cat->id }}" data-leaf-name="{{ $cat->name }}" @selected((string) old('category_id', $e?->category_id) === (string) $cat->id)>
                                    {{ $cat->full_path }}
                                </option>
                            @endforeach
                        </select>
                    </div>

                    <div>
                        <label for="e-product-code" class="ui-field-label">Kode Bawaan Utama (Opsional)</label>
                        <input id="e-product-code" type="text" name="product_code" value="{{ old('product_code', $e?->product_code) }}" class="ui-control" placeholder="Mis. BM47, ESD-11, 936" oninput="updateNameSuggestions()">
                    </div>

                    <div>
                        <div class="ui-field-label-row">
                            <label for="e-group" class="ui-field-label">Product Group (Maks. 1)</label>
                            <x-ui.info-help id="help-item-group" title="Product Group (Q-PDM-GRP-02)" description="Satu SKU maksimal masuk satu Product Group aktif. Group dengan Required Compatible wajib dipenuhi dulu secara Verified di Tab Compatible." />
                        </div>
                        <select id="e-group" name="product_group_id" data-tom-select data-placeholder="— Tanpa Group (Non-Group) —">
                            <option value="">— Tanpa Group (Non-Group) —</option>
                            @foreach($groups as $g)
                                @php $elig = $groupEligibility[$g->id] ?? ['eligible' => true, 'missing_names' => []]; @endphp
                                <option value="{{ $g->id }}" @selected((string) old('product_group_id', $e?->product_group_id) === (string) $g->id)>
                                    {{ $g->name }}{{ $elig['eligible'] ? ' (Eligible)' : ' (Kurang: ' . implode(', ', $elig['missing_names']) . ')' }}
                                </option>
                            @endforeach
                        </select>
                    </div>

                    <div>
                        <label for="brand-state-select" class="ui-field-label">Status Brand Produk (BRD-06)</label>
                        <select name="brand_state" id="brand-state-select" data-tom-select="compact" onchange="toggleBrandSelect(); updateNameSuggestions();">
                            <option value="named" @selected($currentBrandState === 'named')>Punya Brand (Master Brand)</option>
                            <option value="unbranded" @selected($currentBrandState === 'unbranded')>Tanpa Merek (Unbranded)</option>
                            <option value="unknown" @selected($currentBrandState === 'unknown')>Belum Diketahui (Unknown)</option>
                        </select>
                    </div>

                    <div id="brand-select-wrapper">
                        <label for="brand-id-select" class="ui-field-label">Master Brand Produk (Soft Filter)</label>
                        <select name="brand_id" id="brand-id-select" data-tom-select data-placeholder="— Pilih Brand —" onchange="updateNameSuggestions()">
                            <option value="">— Pilih Brand —</option>
                            @if($recommendedBrands->isNotEmpty())
                                <optgroup label="Direkomendasikan untuk Kategori Ini">
                                    @foreach($recommendedBrands as $b)
                                        <option value="{{ $b->id }}" data-brand-name="{{ $b->name }}" @selected((string) $currentBrandId === (string) $b->id)>
                                            {{ $b->name }}{{ !$b->is_active ? ' (Nonaktif — Histori)' : '' }}
                                        </option>
                                    @endforeach
                                </optgroup>
                            @endif
                            @if($otherProductBrands->isNotEmpty())
                                <optgroup label="Brand Produk Lainnya (Perlu Review)">
                                    @foreach($otherProductBrands as $b)
                                        <option value="{{ $b->id }}" data-brand-name="{{ $b->name }}" @selected((string) $currentBrandId === (string) $b->id)>
                                            {{ $b->name }}{{ !$b->is_active ? ' (Nonaktif — Histori)' : '' }}
                                        </option>
                                    @endforeach
                                </optgroup>
                            @endif
                        </select>
                    </div>

                    <div>
                        <label for="e-grade-id" class="ui-field-label">Master Grade (Opsional, GRD-01)</label>
                        @if($grades->isNotEmpty())
                            <select id="e-grade-id" name="grade_id" data-tom-select data-placeholder="— Tanpa Grade —" onchange="updateNameSuggestions()">
                                <option value="">— Tanpa Grade —</option>
                                @foreach($grades as $gr)
                                    <option value="{{ $gr->id }}" data-grade-name="{{ $gr->name }}" @selected((string) old('grade_id', $e?->grade_id) === (string) $gr->id)>
                                        {{ $gr->name }}{{ $gr->code ? ' (' . $gr->code . ')' : '' }}
                                    </option>
                                @endforeach
                            </select>
                        @else
                            <input id="e-grade" type="text" name="grade" value="{{ old('grade', $e?->grade) }}" class="ui-control" placeholder="Tambahkan Master Grade di Master Referensi" oninput="updateNameSuggestions()">
                        @endif
                    </div>

                    @if($variantTypes->isNotEmpty())
                        @foreach($variantTypes as $vt)
                            @php $selectedValId = old("variant_values.{$vt->id}", $selectedVariantsByType[$vt->id] ?? null); @endphp
                            <div>
                                <label for="e-var-{{ $vt->id }}" class="ui-field-label">Variant: {{ $vt->name }}</label>
                                <select id="e-var-{{ $vt->id }}" name="variant_values[{{ $vt->id }}]" class="item-variant-select" data-tom-select="compact" onchange="updateNameSuggestions()">
                                    <option value="">— Tidak Dipilih —</option>
                                    @foreach($vt->values as $vv)
                                        <option value="{{ $vv->id }}" data-var-label="{{ $vv->value }}" @selected((string) $selectedValId === (string) $vv->id)>
                                            {{ $vv->value }}
                                        </option>
                                    @endforeach
                                </select>
                            </div>
                        @endforeach
                    @else
                        <div>
                            <label for="e-variant" class="ui-field-label">Varian / Spesifikasi (Opsional)</label>
                            <input id="e-variant" type="text" name="variant" value="{{ old('variant', $e?->variant) }}" class="ui-control" placeholder="Atau buat Tipe Variant di Master Referensi" oninput="updateNameSuggestions()">
                        </div>
                    @endif

                    <div>
                        <label for="e-lifecycle" class="ui-field-label">Status Lifecycle</label>
                        <select id="e-lifecycle" name="lifecycle_status" data-tom-select="compact">
                            <option value="active" @selected(old('lifecycle_status', $e?->lifecycle_status ?? 'active') === 'active')>Aktif</option>
                            <option value="phase_out" @selected(old('lifecycle_status', $e?->lifecycle_status) === 'phase_out')>Phase Out</option>
                            <option value="discontinued" @selected(old('lifecycle_status', $e?->lifecycle_status) === 'discontinued')>Discontinued</option>
                        </select>
                    </div>

                    <div>
                        <label for="e-aliases" class="ui-field-label">Alias Pencarian (pisahkan koma)</label>
                        <input id="e-aliases" type="text" name="search_aliases" value="{{ old('search_aliases', $e?->search_aliases) }}" class="ui-control" placeholder="Mis. LCD IP X, Y21S">
                    </div>
                </div>
            </div>

            {{-- Langkah 2: Saran Nama Otomatis & Input Full Name / Display Name (NAM-01R/02R/03) --}}
            <div class="ui-card p-5 space-y-4">
                <div>
                    <h2 class="text-sm font-bold text-[var(--ui-text)] m-0">2. Penamaan Produk — Full Name &amp; Display Name (NAM-01R / NAM-03)</h2>
                    <p class="ui-sub-meta">Pola baku: Category + Kode Bawaan + Compatible Terverifikasi + Variant + Brand Produk + Grade. Saran tidak menimpa editan manual.</p>
                </div>

                <div class="p-3.5 rounded-xl bg-[var(--ui-subtle)] border border-[var(--ui-border)] space-y-2">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                        <div class="text-xs">
                            <span class="font-semibold text-[var(--ui-muted)]">Saran Full Name:</span>
                            <strong id="suggested-full-name" class="text-[var(--ui-text)] ml-1">—</strong>
                        </div>
                        <x-ui.button type="button" variant="soft" tone="primary" size="compact" icon="sparkles" onclick="applySuggestedName('full')">
                            Pakai Saran Full Name
                        </x-ui.button>
                    </div>
                    <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-dashed border-[var(--ui-border)]">
                        <div class="text-xs">
                            <span class="font-semibold text-[var(--ui-muted)]">Saran Display Name:</span>
                            <strong id="suggested-display-name" class="text-[var(--ui-text)] ml-1">—</strong>
                        </div>
                        <x-ui.button type="button" variant="soft" tone="primary" size="compact" icon="sparkles" onclick="applySuggestedName('display')">
                            Pakai Saran Display Name
                        </x-ui.button>
                    </div>
                </div>

                <div class="grid grid-cols-1 gap-3.5">
                    <div>
                        <label for="e-full-name" class="ui-field-label">Full Name (Nama Produk Lengkap)</label>
                        <input id="e-full-name" type="text" name="full_name" value="{{ old('full_name', $e?->full_name ?: $item->name) }}" class="ui-control" placeholder="Nama lengkap memuat seluruh Compatible terverifikasi...">
                    </div>
                    <div>
                        <label for="e-display-name" class="ui-field-label">Display Name (Nama Operasional Ringkas untuk Tabel)</label>
                        <input id="e-display-name" type="text" name="display_name" value="{{ old('display_name', $e?->display_name ?: $item->name) }}" class="ui-control" placeholder="Nama ringkas mudah dibaca di tabel & Cart...">
                    </div>
                </div>

                <div class="space-y-2.5 pt-3 border-t border-[var(--ui-border)]">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <div class="text-xs font-bold text-[var(--ui-text)]">Lokasi Rak Fisik Per Cabang (Layer 2 Terpisah)</div>
                            <p class="ui-sub-meta">Disimpan terpisah per cabang. Saat ekspor `/datasheet` ke Ketoko, otomatis dirakit bersama Group (`Group | KODE:RAK`).</p>
                        </div>
                        @if($item->rack)
                            <span class="ui-chip ui-chip--neutral text-[11px]" title="Nilai kolom Rak mentah di Ketoko saat ini">Ketoko saat ini: {{ $item->rack }}</span>
                        @endif
                    </div>
                    <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                        @foreach($branches as $b)
                            @php
                                $rackVal = old("branch_racks.{$b->id}", $branchRacksByBranch->get($b->id)?->rack_code ?? '');
                            @endphp
                            <div>
                                <label for="e-rack-{{ $b->id }}" class="ui-field-label">{{ $b->code }}</label>
                                <input id="e-rack-{{ $b->id }}" type="text" name="branch_racks[{{ $b->id }}]" value="{{ $rackVal }}" maxlength="60" class="ui-control" placeholder="Mis. A7 / B8">
                            </div>
                        @endforeach
                    </div>
                </div>

                <div class="grid grid-cols-1 gap-3">
                    <label class="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-[var(--ui-border-strong)] bg-[var(--ui-subtle)] text-xs font-semibold cursor-pointer w-fit">
                        <input type="checkbox" name="is_purchasable" value="1" class="ui-checkbox" @checked(old('is_purchasable', $e?->is_purchasable ?? true))>
                        <span>Dapat Dibeli (Eligible masuk rekomendasi pembelian)</span>
                    </label>
                    <div>
                        <label for="e-notes" class="ui-field-label">Catatan</label>
                        <textarea id="e-notes" name="notes" rows="2" class="ui-control">{{ old('notes', $e?->notes) }}</textarea>
                    </div>
                </div>

                @php
                    $hasKetokoDraft = filled(old('draft_ketoko_name', $e?->draft_ketoko_name))
                        || filled(old('draft_ketoko_barcode', $e?->draft_ketoko_barcode))
                        || filled(old('draft_ketoko_category', $e?->draft_ketoko_category))
                        || filled(old('draft_ketoko_brand', $e?->draft_ketoko_brand))
                        || old('draft_ketoko_cost_price', $e?->draft_ketoko_cost_price) !== null
                        || old('draft_ketoko_sell_price', $e?->draft_ketoko_sell_price) !== null;
                @endphp
                <div x-data="{ openKetokoOverride: {{ $hasKetokoDraft ? 'true' : 'false' }} }" class="pt-3 border-t border-dashed border-[var(--ui-border)] space-y-3">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                        <div class="flex items-center gap-1.5">
                            <button type="button" @click="openKetokoOverride = !openKetokoOverride" class="text-xs font-bold text-[var(--brand-primary)] hover:underline cursor-pointer">
                                <span x-text="openKetokoOverride ? '− Tutup Usulan Edit Kolom Default Ketoko' : '+ Usulkan Perubahan Kolom Default Ketoko (Nama, Jenis, Merek, Barcode, Harga)'"></span>
                            </button>
                            <x-ui.info-help
                                id="help-ketoko-override"
                                title="Usulan Perubahan Kolom Default Ketoko"
                                description="Kosongkan field jika tidak ingin mengubah nilai Ketoko saat ini. Nilai yang diisi di sini disimpan di Layer 2 dan masuk ke halaman Draf Perbaikan Ketoko untuk diekspor ke /datasheet (14 kolom). KodeItem, TipeItem, dan Satuan sengaja dikunci demi keamanan transaksi." />
                        </div>
                        <span class="ui-sub-meta">Terkunci: Kode <code>{{ $item->ketoko_code }}</code> · Tipe <code>{{ $item->item_type ?: 'INV' }}</code> · Satuan <code>{{ $item->unit ?: 'PCS' }}</code></span>
                    </div>

                    <div x-show="openKetokoOverride" x-transition class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 p-3.5 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-subtle)]" style="display:none;">
                        <div class="sm:col-span-2 lg:col-span-2">
                            <label for="dk-name" class="ui-field-label">Usulan NamaItem Ketoko</label>
                            <input id="dk-name" type="text" name="draft_ketoko_name" value="{{ old('draft_ketoko_name', $e?->draft_ketoko_name) }}" maxlength="255" class="ui-control" placeholder="Saat ini: {{ $item->name }}">
                        </div>
                        <div>
                            <label for="dk-barcode" class="ui-field-label">Usulan Barcode</label>
                            <input id="dk-barcode" type="text" name="draft_ketoko_barcode" value="{{ old('draft_ketoko_barcode', $e?->draft_ketoko_barcode) }}" maxlength="80" class="ui-control font-mono" placeholder="Saat ini: {{ $item->barcode ?: '—' }}">
                        </div>
                        <div>
                            <label for="dk-category" class="ui-field-label">Usulan Jenis (Kategori Ketoko)</label>
                            <input id="dk-category" type="text" name="draft_ketoko_category" value="{{ old('draft_ketoko_category', $e?->draft_ketoko_category) }}" maxlength="120" class="ui-control" placeholder="Saat ini: {{ $item->ketoko_category ?: '—' }}">
                        </div>
                        <div>
                            <label for="dk-brand" class="ui-field-label">Usulan Merek Ketoko</label>
                            <input id="dk-brand" type="text" name="draft_ketoko_brand" value="{{ old('draft_ketoko_brand', $e?->draft_ketoko_brand) }}" maxlength="120" class="ui-control" placeholder="Saat ini: {{ $item->ketoko_brand ?: '—' }}">
                        </div>
                        <div class="grid grid-cols-2 gap-2">
                            <div>
                                <label for="dk-cost" class="ui-field-label">Usulan Harga Pokok</label>
                                <input id="dk-cost" type="number" step="0.01" min="0" name="draft_ketoko_cost_price" value="{{ old('draft_ketoko_cost_price', $e?->draft_ketoko_cost_price !== null ? (float) $e->draft_ketoko_cost_price : '') }}" class="ui-control tabular-nums" placeholder="{{ $item->cost_price !== null ? number_format((float) $item->cost_price, 0, ',', '.') : '0' }}">
                            </div>
                            <div>
                                <label for="dk-sell" class="ui-field-label">Usulan Harga Jual</label>
                                <input id="dk-sell" type="number" step="0.01" min="0" name="draft_ketoko_sell_price" value="{{ old('draft_ketoko_sell_price', $e?->draft_ketoko_sell_price !== null ? (float) $e->draft_ketoko_sell_price : '') }}" class="ui-control tabular-nums" placeholder="{{ $item->sell_price !== null ? number_format((float) $item->sell_price, 0, ',', '.') : '0' }}">
                            </div>
                        </div>
                    </div>
                </div>

                <div class="flex flex-wrap items-center gap-2 pt-3 border-t border-[var(--ui-border)]">
                    <x-ui.button type="submit" variant="solid" tone="primary" icon="check">Simpan Identitas &amp; Penamaan</x-ui.button>
                    <x-ui.button :href="route('items.index')" variant="outline" tone="neutral" data-ui-form-leave>Kembali</x-ui.button>
                </div>
            </div>
        </form>

    {{-- TAB 2: COMPATIBLE PERANGKAT (BRD-07) --}}
    @elseif($tab === 'compatible')
        <div class="ui-card p-5 space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
                <div>
                    <h2 class="text-sm font-bold text-[var(--ui-text)] m-0">Relasi Compatible Perangkat (Lintas Device Brand)</h2>
                    <p class="ui-sub-meta">Pilih beberapa Model HP sekaligus dalam 1 klik. Filter Device Brand hanya membantu pencarian.</p>
                </div>
                <x-ui.button :href="route('masters.device-models.index')" variant="outline" tone="neutral" size="compact" icon="plus">
                    Tambah / Bulk Model HP
                </x-ui.button>
            </div>

            <form method="POST" action="{{ route('items.compatibilities.store', $item) }}" class="pb-4 border-b border-dashed border-[var(--ui-border)] space-y-3">
                @csrf
                @php
                    $compatChipOptions = $deviceModels->mapWithKeys(fn ($dm) => [
                        $dm->id => trim($dm->brand_display_name . ' — ' . $dm->name . ($dm->model_code ? ' (' . $dm->model_code . ')' : '')),
                    ])->all();
                @endphp
                <x-ui.chip-select
                    id="compat-model-chips"
                    name="device_model_ids[]"
                    label="Pilih Model HP Compatible (Multi-Select Chip) *"
                    :options="$compatChipOptions"
                    placeholder="Ketik merek, nama model, atau kode (mis. SM-A256, Y20)..."
                    help-title="Multi-Select Compatible"
                    help-description="Pilih beberapa Model HP sekaligus lalu simpan dalam satu klik. Model yang dipilih akan tampil sebagai chip di dalam kotak ini."
                    empty-text="Model HP tidak ditemukan. Gunakan tombol + Tambah / Bulk Model HP di kanan atas." />

                <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                    <div>
                        <label for="compat-status" class="ui-field-label">Status Klaim Fitment *</label>
                        <select id="compat-status" name="claim_status" required data-tom-select="compact">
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
                    <div>
                        <x-ui.button type="submit" variant="solid" tone="primary" size="field" icon="plus" class="w-full justify-center">Simpan Compatible Terpilih</x-ui.button>
                    </div>
                </div>
            </form>

            <x-ui.table variant="compact" frame="boxed" label="Daftar Relasi Compatible Item">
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
                        <td>
                            <strong>{{ $comp->deviceModel?->brand_display_name }} {{ $comp->deviceModel?->name }}</strong>
                            @if($comp->deviceModel?->model_code)
                                <span class="ui-sub-meta">Kode: {{ $comp->deviceModel->model_code }}</span>
                            @endif
                        </td>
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
                        <td colspan="4" class="text-center py-6 text-[var(--ui-muted)]">Belum ada relasi Compatible (boleh kosong untuk barang universal / alat service).</td>
                    </tr>
                @endforelse
                </tbody>
            </x-ui.table>
        </div>

    {{-- TAB 3: PERENCANAAN NON-GROUP (NGR-02/LT-03) & RELASI SUPPLIER (LT-01/02) --}}
    @else
        @if($e?->product_group_id && $e?->group)
            <div class="ui-notice ui-notice--info">
                <x-ui.icon name="layers" class="w-4 h-4 shrink-0 mt-0.5 text-[var(--ui-primary)]" />
                <div>
                    <strong>SKU Tergabung di Group "{{ $e->group->name }}" (NGR-03):</strong>
                    Selama SKU ini menjadi anggota Group, target Min Stock &amp; perhitungan mengikuti kebijakan Group (bukan jalur mandiri Non-Group). Pengaturan Non-Group di bawah tetap tersimpan aman apabila suatu saat dilepas dari Group.
                </div>
            </div>
        @endif

        <div class="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
            {{-- Panel 3A: Konfigurasi Non-Group per Cabang --}}
            <div class="ui-card p-5 space-y-4">
                <div>
                    <h2 class="text-sm font-bold text-[var(--ui-text)] m-0">1. Perencanaan SKU Mandiri / Non-Group (NGR-02 &amp; LT-03)</h2>
                    <p class="ui-sub-meta">Mode Manual/Auto dapat berbeda antar cabang. Safety Days ditunda (efektif 0 hari).</p>
                </div>

                <form method="POST" action="{{ route('items.planning.update', $item) }}" data-ui-dirty-guard class="space-y-4">
                    @csrf
                    @method('PUT')

                    <div>
                        <label for="e-sku-lt" class="ui-field-label">Planning Lead Time SKU (Hari Kalender — Fallback Tingkat 3)</label>
                        <input id="e-sku-lt" type="number" min="1" max="365" name="planning_lead_time_days"
                               value="{{ old('planning_lead_time_days', $e?->planning_lead_time_days) }}"
                               class="ui-control w-48" placeholder="Kosong = ikut global">
                    </div>

                    <x-ui.table variant="compact" frame="boxed" label="Konfigurasi Non-Group Per Cabang">
                        <thead>
                        <tr>
                            <th>Cabang</th>
                            <th>Mode Min</th>
                            <th class="ui-col-num">Manual Min</th>
                            <th class="ui-col-num">Lead Time (Hr)</th>
                        </tr>
                        </thead>
                        <tbody>
                        @foreach($branches as $b)
                            @php $cfg = $branchConfigsByBranch->get($b->id); @endphp
                            <tr>
                                <td><strong>{{ $b->code }}</strong></td>
                                <td>
                                    <select name="branch_configs[{{ $b->id }}][min_stock_mode]" class="ui-control !min-h-[30px] !py-0.5 text-xs">
                                        <option value="auto" @selected(($cfg?->min_stock_mode ?? 'auto') === 'auto')>Auto</option>
                                        <option value="manual" @selected(($cfg?->min_stock_mode ?? 'auto') === 'manual')>Manual</option>
                                    </select>
                                </td>
                                <td class="ui-col-num">
                                    <input type="number" min="0" name="branch_configs[{{ $b->id }}][manual_min_stock]"
                                           value="{{ $cfg?->manual_min_stock }}" class="ui-control !min-h-[30px] !py-0.5 w-20 text-right" placeholder="0">
                                </td>
                                <td class="ui-col-num">
                                    <input type="number" min="1" max="365" name="branch_configs[{{ $b->id }}][lead_time_days_override]"
                                           value="{{ $cfg?->lead_time_days_override }}" class="ui-control !min-h-[30px] !py-0.5 w-20 text-right" placeholder="Def">
                                </td>
                            </tr>
                        @endforeach
                        </tbody>
                    </x-ui.table>

                    <x-ui.button type="submit" variant="solid" tone="primary" icon="check">Simpan Perencanaan SKU</x-ui.button>
                </form>
            </div>

            {{-- Panel 3B: Relasi Produk-Supplier (LT-01/02) --}}
            <div class="ui-card p-5 space-y-4">
                <div>
                    <h2 class="text-sm font-bold text-[var(--ui-text)] m-0">2. Relasi Produk–Supplier &amp; Lead Time Spesifik (LT-01/02)</h2>
                    <p class="ui-sub-meta">Opsional. Supplier referensi analisis memberi estimasi Lead Time prioritas #1 tanpa mengikat pembelian.</p>
                </div>

                <form method="POST" action="{{ route('items.suppliers.store', $item) }}" class="pb-4 border-b border-dashed border-[var(--ui-border)] space-y-3">
                    @csrf
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div class="sm:col-span-2">
                            <label for="is-sup" class="ui-field-label">Supplier *</label>
                            <select id="is-sup" name="supplier_id" required data-tom-select data-placeholder="Pilih Supplier...">
                                <option value="">Pilih Supplier...</option>
                                @foreach($suppliers as $sp)
                                    <option value="{{ $sp->id }}">{{ $sp->name }}{{ $sp->default_lead_time_days ? ' (Default LT: ' . $sp->default_lead_time_days . ' hr)' : '' }}</option>
                                @endforeach
                            </select>
                        </div>
                        <div>
                            <label for="is-code" class="ui-field-label">Kode Produk Supplier</label>
                            <input id="is-code" type="text" name="supplier_sku_code" class="ui-control" placeholder="Opsional">
                        </div>
                        <div>
                            <label for="is-lt" class="ui-field-label">Lead Time Spesifik (Hari)</label>
                            <input id="is-lt" type="number" min="1" max="365" name="lead_time_days" class="ui-control" placeholder="Kosong = default supplier">
                        </div>
                        <div>
                            <label for="is-price" class="ui-field-label">Harga Referensi (Rp)</label>
                            <input id="is-price" type="number" min="0" step="100" name="reference_price" class="ui-control" placeholder="Opsional">
                        </div>
                        <div class="flex items-end">
                            <label class="inline-flex items-center gap-2 text-xs font-medium cursor-pointer pb-2">
                                <input type="checkbox" name="is_reference" value="1" class="ui-checkbox">
                                <span>Jadikan Supplier Referensi Analisis</span>
                            </label>
                        </div>
                    </div>
                    <x-ui.button type="submit" variant="soft" tone="primary" size="compact" icon="plus">Simpan Relasi Supplier</x-ui.button>
                </form>

                <x-ui.table variant="compact" frame="boxed" label="Daftar Relasi Supplier Item">
                    <thead>
                    <tr>
                        <th>Supplier</th>
                        <th class="ui-col-num">Lead Time</th>
                        <th class="ui-col-num">Harga Ref.</th>
                        <th class="ui-col-actions">Aksi</th>
                    </tr>
                    </thead>
                    <tbody>
                    @forelse($item->itemSuppliers as $isup)
                        <tr>
                            <td>
                                <strong>{{ $isup->supplier?->name ?? '-' }}</strong>
                                <span class="ui-sub-meta">
                                    {{ $isup->supplier_sku_code ?: 'Tanpa kode supplier' }}
                                    @if($isup->is_reference)
                                        · <span class="ui-badge ui-badge--cukup">Referensi</span>
                                    @endif
                                </span>
                            </td>
                            <td class="ui-col-num">
                                {{ $isup->lead_time_days ? $isup->lead_time_days . ' hr' : ($isup->supplier?->default_lead_time_days ? $isup->supplier->default_lead_time_days . ' hr (def)' : '—') }}
                            </td>
                            <td class="ui-col-num">
                                {{ $isup->reference_price !== null ? 'Rp ' . number_format($isup->reference_price, 0, ',', '.') : '—' }}
                            </td>
                            <td class="ui-col-actions">
                                <form method="POST" action="{{ route('items.suppliers.destroy', [$item, $isup]) }}"
                                      data-ui-confirm="Hapus relasi supplier ini?"
                                      data-ui-confirm-title="Hapus Relasi Supplier"
                                      data-ui-confirm-tone="danger">
                                    @csrf
                                    @method('DELETE')
                                    <x-ui.button type="submit" variant="soft" tone="danger" size="compact" icon="trash">Hapus</x-ui.button>
                                </form>
                            </td>
                        </tr>
                    @empty
                        <tr>
                            <td colspan="4" class="text-center py-5 text-[var(--ui-muted)]">Belum ada relasi Supplier untuk SKU ini.</td>
                        </tr>
                    @endforelse
                    </tbody>
                </x-ui.table>
            </div>
        </div>
    @endif
</x-ui.page-workspace>
@endsection

@push('scripts')
<script>
    const verifiedCompatNames = @json($verifiedCompatNames);

    function toggleBrandSelect() {
        const state = document.getElementById('brand-state-select')?.value;
        const wrap = document.getElementById('brand-select-wrapper');
        if (wrap) {
            wrap.style.opacity = state === 'named' ? '1' : '0.45';
            wrap.style.pointerEvents = state === 'named' ? 'auto' : 'none';
        }
    }

    function computeSuggestedNames() {
        const catSel = document.getElementById('e-category');
        const catOpt = catSel?.options[catSel.selectedIndex];
        const catName = (catOpt && catOpt.value) ? (catOpt.dataset.leafName || catOpt.text.trim()) : '';

        const prodCode = (document.getElementById('e-product-code')?.value || '').trim();

        const variants = [];
        document.querySelectorAll('.item-variant-select').forEach((sel) => {
            const opt = sel.options[sel.selectedIndex];
            if (opt && opt.value) variants.push(opt.dataset.varLabel || opt.text.trim());
        });
        const freeVar = (document.getElementById('e-variant')?.value || '').trim();
        if (freeVar) variants.push(freeVar);

        const brandState = document.getElementById('brand-state-select')?.value;
        let brandName = '';
        if (brandState === 'named') {
            const bSel = document.getElementById('brand-id-select');
            const bOpt = bSel?.options[bSel.selectedIndex];
            if (bOpt && bOpt.value) brandName = bOpt.dataset.brandName || bOpt.text.trim();
        }

        let gradeName = '';
        const gSel = document.getElementById('e-grade-id');
        if (gSel) {
            const gOpt = gSel.options[gSel.selectedIndex];
            if (gOpt && gOpt.value) gradeName = gOpt.dataset.gradeName || gOpt.text.trim();
        } else {
            gradeName = (document.getElementById('e-grade')?.value || '').trim();
        }

        // Full Name: Category + Kode + ALL verified Compatible + Variants + Brand + Grade
        const fullCompat = verifiedCompatNames.length > 0 ? verifiedCompatNames.join(' / ') : '';
        const fullParts = [catName, prodCode, fullCompat, ...variants, brandName, gradeName].filter(Boolean);

        // Display Name: skip Compatible if product code already identifies it; otherwise summarize if > 2 models
        let displayCompat = '';
        if (!prodCode && verifiedCompatNames.length > 0) {
            displayCompat = verifiedCompatNames.length <= 2
                ? verifiedCompatNames.join(' / ')
                : verifiedCompatNames.slice(0, 2).join(' / ') + ' dkk.';
        }
        const displayParts = [catName, prodCode, displayCompat, ...variants, brandName, gradeName].filter(Boolean);

        return {
            full: fullParts.join(' ') || @json($item->name),
            display: displayParts.join(' ') || @json($item->name),
        };
    }

    function updateNameSuggestions() {
        const res = computeSuggestedNames();
        const fullEl = document.getElementById('suggested-full-name');
        const dispEl = document.getElementById('suggested-display-name');
        if (fullEl) fullEl.textContent = res.full;
        if (dispEl) dispEl.textContent = res.display;
    }

    function applySuggestedName(kind) {
        const res = computeSuggestedNames();
        if (kind === 'full') {
            const inp = document.getElementById('e-full-name');
            if (inp) { inp.value = res.full; inp.dispatchEvent(new Event('input', { bubbles: true })); }
        } else {
            const inp = document.getElementById('e-display-name');
            if (inp) { inp.value = res.display; inp.dispatchEvent(new Event('input', { bubbles: true })); }
        }
    }

    function filterCompatModels() {
        const brandFilter = document.getElementById('compat-device-brand-filter')?.value || '';
        const modelSelect = document.getElementById('compat-device-model-select');
        if (!modelSelect) return;

        const ts = modelSelect.tomselect;
        if (ts) {
            Array.from(modelSelect.options).forEach((opt) => {
                if (!opt.value) return;
                const match = !brandFilter || opt.dataset.brandId === brandFilter;
                if (match) {
                    if (!ts.options[opt.value]) ts.addOption({ value: opt.value, text: opt.text });
                } else {
                    ts.removeOption(opt.value);
                }
            });
            ts.refreshOptions(false);
        }
    }

    document.addEventListener('DOMContentLoaded', () => {
        toggleBrandSelect();
        updateNameSuggestions();
    });
</script>
@endpush
