@extends('layouts.app')

@section('title', 'Draf Perbaikan Ketoko')

@php
    $summaryParts = [];
    if ($filters['q'] !== '') $summaryParts[] = 'Cari: "'.$filters['q'].'"';
    if ($filters['field'] !== 'all') $summaryParts[] = 'Kolom: '.strtoupper($filters['field']);
    $summaryParts[] = 'Total Draf: '.number_format($counts['total'], 0, ',', '.').' SKU';
    $summaryParts[] = 'Rak: '.$counts['rack'];
    $summaryParts[] = 'Keterangan/COMP: '.$counts['description'];
    $summaryParts[] = 'SKU: '.$counts['sku'];
    $filterSummary = implode(' · ', $summaryParts);
@endphp

@section('content')
<x-ui.page-workspace
    layout="canvas"
    icon="upload"
    title="Draf Perbaikan Ketoko"
    description="Tinjau selisih Layer 2 lokal vs Ketoko, lalu ekspor Excel /datasheet (14 kolom) siap unggah.">
    <x-slot:actions>
        <x-ui.header-action :href="route('items.ketoko')" :primary="false" icon="box">
            Katalog Ketoko
        </x-ui.header-action>
        <x-ui.header-action :href="route('imports.index', ['tab' => 'datasheet'])" :primary="false" icon="upload">
            Impor Ulang Datasheet
        </x-ui.header-action>
    </x-slot:actions>

    <x-ui.filter-panel
        id="ketoko-drafts-filter"
        :summary="$filterSummary"
        :start-closed="true">
        <form method="GET" action="{{ route('items.ketoko.drafts') }}" id="ketoko-drafts-filter-form" class="space-y-3">
            <input type="hidden" name="per_page" value="{{ $perPage }}">
            <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div class="md:col-span-2">
                    <label for="kd-q" class="ui-field-label">Kata Kunci (Kode / Nama / SKU / Rak)</label>
                    <input id="kd-q" type="text" name="q" value="{{ $filters['q'] }}" class="ui-control" placeholder="Cari SKU yang berubah...">
                </div>
                <div>
                    <label for="kd-field" class="ui-field-label">Jenis Perubahan</label>
                    <select id="kd-field" name="field" data-tom-select="compact">
                        <option value="all" @selected($filters['field'] === 'all')>Semua Perubahan ({{ $counts['total'] }})</option>
                        <option value="rack" @selected($filters['field'] === 'rack')>Perubahan Rak / Group ({{ $counts['rack'] }})</option>
                        <option value="description" @selected($filters['field'] === 'description')>Perubahan Keterangan / COMP ({{ $counts['description'] }})</option>
                        <option value="sku" @selected($filters['field'] === 'sku')>Perubahan SKU ({{ $counts['sku'] }})</option>
                        <option value="master" @selected($filters['field'] === 'master')>Master Ketoko: Nama / Barcode / Jenis / Merek ({{ $counts['master'] }})</option>
                        <option value="price" @selected($filters['field'] === 'price')>Perubahan Harga Pokok / Jual ({{ $counts['price'] }})</option>
                    </select>
                </div>
            </div>
            <div class="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--ui-border)]">
                <x-ui.button type="submit" variant="solid" tone="primary" size="compact" icon="search">Terapkan Filter</x-ui.button>
                <x-ui.button :href="route('items.ketoko.drafts')" variant="outline" tone="neutral" size="compact">Reset</x-ui.button>
            </div>
        </form>
    </x-ui.filter-panel>

    <form method="POST" action="{{ route('items.ketoko.drafts.export') }}" id="ketoko-drafts-export-form" x-data="{ allChecked: false, toggleAll() { document.querySelectorAll('.js-draft-cb').forEach(cb => cb.checked = this.allChecked); } }">
        @csrf
        <div id="ketoko-drafts-panel" class="ui-table-panel">
            <div class="ui-table-toolbar">
                <div class="min-w-0">
                    <div class="flex items-center gap-1.5">
                        <h2 class="ui-table-heading">Daftar Selisih Siap Ekspor ({{ $drafts->total() }} SKU)</h2>
                        <x-ui.info-help
                            id="help-ketoko-drafts"
                            title="Keamanan Ekspor /datasheet (14 Kolom)"
                            description="File .xlsx menggunakan format persis Sheet1 /datasheet Ketoko (KodeItem..KomisiSales). Unggah di menu /datasheet → Import Excel Ketoko bersifat UPSERT dan TIDAK menyentuh Stok Fisik maupun HPP AVG. Angka min stok lama &amp; catatan lama otomatis dijaga di baris MIN: / CATATAN:." />
                    </div>
                    <p class="ui-sub-meta">Centang SKU tertentu atau langsung ekspor seluruh draf perubahan.</p>
                </div>
                <div class="ui-table-toolbar-actions flex-wrap">
                    @if($drafts->total() > 0)
                        <x-ui.button type="submit" variant="solid" tone="primary" size="compact" icon="download">
                            Ekspor Excel /datasheet (14 Kolom)
                        </x-ui.button>
                    @endif
                    <x-ui.button type="button" variant="outline" tone="neutral" size="compact" icon="filter" data-ui-open-filter-drawer="#ketoko-drafts-filter-form">
                        Filter
                    </x-ui.button>
                    <x-ui.table-expand target="ketoko-drafts-panel" />
                </div>
            </div>

            <x-ui.table variant="wide" frame="bleed" label="Daftar Draf Perbaikan Ketoko">
                <thead>
                    <tr>
                        <th style="width: 38px;">
                            <input type="checkbox" class="ui-checkbox" x-model="allChecked" @change="toggleAll()" aria-label="Pilih semua baris di halaman ini">
                        </th>
                        <th data-table-column="identity">Item &amp; Kode</th>
                        <th>Perubahan</th>
                        <th>SKU (Sebelum → Sesudah)</th>
                        <th>Rak (Sebelum → Sesudah)</th>
                        <th>Keterangan / COMP (Sebelum → Sesudah)</th>
                        <th>Master &amp; Harga (Sebelum → Sesudah)</th>
                        <th class="text-right">Aksi</th>
                    </tr>
                </thead>
                <tbody>
                    @forelse($drafts as $d)
                        @php $it = $d['item']; @endphp
                        <tr>
                            <td>
                                <input type="checkbox" name="item_ids[]" value="{{ $it->id }}" class="ui-checkbox js-draft-cb" aria-label="Pilih {{ $it->ketoko_code }}">
                            </td>
                            <td data-table-column="identity">
                                <div class="font-semibold text-[var(--ui-text)] leading-snug">{{ $it->name }}</div>
                                <div class="ui-sub-meta font-mono">{{ $it->ketoko_code }}</div>
                            </td>
                            <td>
                                <div class="flex flex-wrap gap-1">
                                    @if(in_array('rack', $d['changed_fields'], true))
                                        <span class="ui-chip ui-chip--info">Rak</span>
                                    @endif
                                    @if(in_array('description', $d['changed_fields'], true))
                                        <span class="ui-chip ui-chip--success">Keterangan</span>
                                    @endif
                                    @if(in_array('sku', $d['changed_fields'], true))
                                        <span class="ui-chip ui-chip--warn">SKU</span>
                                    @endif
                                    @if(count(array_intersect(['name', 'barcode', 'category', 'brand'], $d['changed_fields'])) > 0)
                                        <span class="ui-chip ui-chip--neutral">Master</span>
                                    @endif
                                    @if($d['has_price_change'])
                                        <span class="ui-chip ui-chip--danger">Perubahan Harga</span>
                                    @endif
                                </div>
                            </td>
                            <td class="text-xs font-mono">
                                @if(in_array('sku', $d['changed_fields'], true))
                                    <div class="text-[var(--ui-muted)] line-through">{{ $d['current_sku'] !== '' ? $d['current_sku'] : '—' }}</div>
                                    <div class="font-semibold text-[var(--ui-text)]">{{ $d['proposed_sku'] }}</div>
                                @else
                                    <span class="text-[var(--ui-muted)]">{{ $d['current_sku'] !== '' ? $d['current_sku'] : '—' }}</span>
                                @endif
                            </td>
                            <td class="text-xs">
                                @if(in_array('rack', $d['changed_fields'], true))
                                    <div class="text-[var(--ui-muted)] line-through">{{ $d['current_rack'] !== '' ? $d['current_rack'] : '—' }}</div>
                                    <div class="font-semibold text-[var(--ui-text)]">{{ $d['proposed_rack'] }}</div>
                                @else
                                    <span class="text-[var(--ui-muted)]">{{ $d['current_rack'] !== '' ? $d['current_rack'] : '—' }}</span>
                                @endif
                            </td>
                            <td class="text-xs" style="min-width: 240px;">
                                @if(in_array('description', $d['changed_fields'], true))
                                    <div class="text-[var(--ui-muted)] line-through whitespace-pre-line">{{ $d['current_description'] !== '' ? $d['current_description'] : '—' }}</div>
                                    <div class="font-semibold text-[var(--ui-text)] whitespace-pre-line mt-1">{{ $d['proposed_description'] }}</div>
                                @else
                                    <span class="text-[var(--ui-muted)] whitespace-pre-line">{{ $d['current_description'] !== '' ? $d['current_description'] : '—' }}</span>
                                @endif
                            </td>
                            <td class="text-xs" style="min-width: 210px;">
                                @php
                                    $masterChanges = [];
                                    if (in_array('name', $d['changed_fields'], true)) $masterChanges[] = ['Nama', $d['current_name'], $d['proposed_name']];
                                    if (in_array('barcode', $d['changed_fields'], true)) $masterChanges[] = ['Barcode', $d['current_barcode'] ?: '—', $d['proposed_barcode']];
                                    if (in_array('category', $d['changed_fields'], true)) $masterChanges[] = ['Jenis', $d['current_category'] ?: '—', $d['proposed_category']];
                                    if (in_array('brand', $d['changed_fields'], true)) $masterChanges[] = ['Merek', $d['current_brand'] ?: '—', $d['proposed_brand']];
                                    if (in_array('cost_price', $d['changed_fields'], true)) $masterChanges[] = ['H.Pokok', number_format((float) ($d['current_cost_price'] ?? 0), 0, ',', '.'), number_format((float) $d['proposed_cost_price'], 0, ',', '.')];
                                    if (in_array('sell_price', $d['changed_fields'], true)) $masterChanges[] = ['H.Jual', number_format((float) ($d['current_sell_price'] ?? 0), 0, ',', '.'), number_format((float) $d['proposed_sell_price'], 0, ',', '.')];
                                @endphp
                                @forelse($masterChanges as [$lbl, $oldV, $newV])
                                    <div class="mb-1">
                                        <span class="font-semibold text-[var(--ui-muted)]">{{ $lbl }}:</span>
                                        <span class="text-[var(--ui-muted)] line-through">{{ $oldV }}</span> →
                                        <span class="font-semibold text-[var(--ui-text)]">{{ $newV }}</span>
                                    </div>
                                @empty
                                    <span class="text-[var(--ui-muted)]">—</span>
                                @endforelse
                            </td>
                            <td class="text-right whitespace-nowrap">
                                <x-ui.button :href="route('items.edit', $it)" variant="outline" tone="neutral" size="compact">
                                    Edit Lokal
                                </x-ui.button>
                            </td>
                        </tr>
                    @empty
                        <tr>
                            <td colspan="8" class="text-center py-8 text-[var(--ui-muted)]">
                                Belum ada selisih perbaikan. Lengkapi Group, Lokasi Rak per cabang, atau Compatible di menu <strong>Item &amp; Compatible</strong> untuk membuat draf perbaikan.
                            </td>
                        </tr>
                    @endforelse
                </tbody>
            </x-ui.table>

            <x-ui.table-footer
                :total="$drafts->total()"
                :page="$drafts->currentPage()"
                :per-page="$perPage"
                :last-page="$drafts->lastPage()"
                label="SKU draf perbaikan" />
        </div>
    </form>
</x-ui.page-workspace>
@endsection
