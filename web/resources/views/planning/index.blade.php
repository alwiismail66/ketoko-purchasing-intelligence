@extends('layouts.app')

@section('title', 'Rencana Pembelian')

@section('content')
    @php
        $baseQuery = [
            'branches' => $selectedBranches,
            'period' => $periodDays,
            'tab' => $tab,
        ];
        $formatRp = fn(?float $n) => $n === null ? 'UNKNOWN' : 'Rp ' . number_format($n, 0, ',', '.');
        $activeFilterCount = collect([
            $filters['stock_condition'] !== 'all',
            $filters['movement'] !== 'all',
            $filters['belum_diproses'],
            $filters['masih_kurang'],
            $filters['q'] !== '',
        ])
            ->filter()
            ->count();

        $filterSummary = 'Cabang: ' . implode(', ', $selectedBranches) . ' · Periode ' . $periodDays . ' hari';
        if ($activeFilterCount > 0) {
            $filterSummary .= " · {$activeFilterCount} filter aktif";
        }

        $navItems = [
            [
                'label' => 'Product Group (Utama)',
                'href' => route('planning.index', array_merge(request()->query(), ['tab' => 'groups', 'page' => 1])),
                'active' => $tab === 'groups',
                'count' => number_format($groupPagination['total'], 0, ',', '.'),
            ],
            [
                'label' => 'Tanpa Group (Perlu Review)',
                'href' => route(
                    'planning.index',
                    array_merge(request()->query(), ['tab' => 'non_group', 'ng_page' => 1]),
                ),
                'active' => $tab === 'non_group',
                'count' => number_format($nonGroupPagination['total'], 0, ',', '.'),
            ],
        ];
    @endphp

    <x-ui.page-workspace canvas icon="chart" title="Rencana Pembelian Produk"
        description="Analisis kebutuhan per cabang (Group-first & substitusi cabang sama) sampai Daftar Rencana / Cart.">
        <x-slot:actions>
            <x-ui.header-action :href="route('imports.index')" :primary="false" icon="upload">
                Impor Ketoko
            </x-ui.header-action>
            <x-ui.header-action :href="route('planning.cart.index')" :primary="true" icon="cart">
                Buka Cart ({{ $activeCartCount }})
            </x-ui.header-action>
        </x-slot:actions>

    {{-- Advisory KPI & Spend Summary (HRD Tinted Metric Cards + Clickable Quick-Filter) --}}
    <div class="ui-metrics-grid">
        <x-ui.metric-card
            label="Prioritas P1 (Stok 0 & Kurang)"
            :value="$analysis['summary']['p1_count']"
            sub="Klik untuk filter stok 0 · Group butuh tindakan segera"
            tone="danger"
            icon="alert"
            :href="route('planning.index', array_merge($baseQuery, ['stock_condition' => 'zero', 'masih_kurang' => 1]))"
            :active="$filters['stock_condition'] === 'zero' && $filters['masih_kurang']" />
        <x-ui.metric-card
            label="Prioritas P2 (Tipis & Kurang)"
            :value="$analysis['summary']['p2_count']"
            sub="Klik untuk filter stok tipis di bawah Min"
            tone="warning"
            icon="sparkles"
            :href="route('planning.index', array_merge($baseQuery, ['stock_condition' => 'below_min', 'masih_kurang' => 1]))"
            :active="$filters['stock_condition'] === 'below_min' && $filters['masih_kurang']" />
        <x-ui.metric-card
            label="Monitor (Tercakup Cart/Pengganti)"
            :value="$analysis['summary']['monitor_count']"
            sub="Klik untuk lihat semua · Risiko fisik tetap dipantau"
            tone="monitor"
            icon="eye"
            :href="route('planning.index', array_merge($baseQuery, ['stock_condition' => 'all']))" />
        <x-ui.metric-card
            feature
            icon="cart"
            label="Estimasi Belanja (Panduan)"
            :value="$formatRp($analysis['summary']['advisory_spend'])"
            :sub="'Klik untuk buka Cart · Bersifat panduan' . ($analysis['summary']['has_unknown_price'] ? ' · Ada SKU UNKNOWN' : '')"
            :href="route('planning.cart.index')" />
    </div>

        {{-- Collapsible Filter Panel (Default Collapsed agar tabel utama langsung tampil above-the-fold) --}}
        <x-ui.filter-panel :summary="$filterSummary" startClosed>
            <form method="GET" action="{{ route('planning.index') }}" id="planning-filter-form" class="space-y-4">
                <input type="hidden" name="tab" value="{{ $tab }}">
                <input type="hidden" name="per_page" value="{{ $groupPagination['per_page'] }}">

                {{-- Quick Filters (visible presets over normal filters, LC-PUR-PLN-37) --}}
                <div class="flex flex-wrap items-center gap-2">
                    <span class="text-xs font-bold uppercase tracking-wide text-[var(--ui-muted)]">Quick Filter:</span>
                    @php
                        $isQfZeroUnprocessed = $filters['stock_condition'] === 'zero' && $filters['belum_diproses'];
                        $isQfMasihKurang =
                            $filters['masih_kurang'] &&
                            $filters['stock_condition'] === 'all' &&
                            !$filters['belum_diproses'];
                    @endphp
                    <x-ui.button :href="route(
                        'planning.index',
                        array_merge($baseQuery, ['stock_condition' => 'zero', 'belum_diproses' => 1]),
                    )" :variant="$isQfZeroUnprocessed ? 'soft' : 'outline'" :tone="$isQfZeroUnprocessed ? 'danger' : 'neutral'" size="compact" icon="alert">
                        Stok 0 &amp; Belum Diproses
                    </x-ui.button>
                    <x-ui.button :href="route('planning.index', array_merge($baseQuery, ['masih_kurang' => 1]))" :variant="$isQfMasihKurang ? 'soft' : 'outline'" :tone="$isQfMasihKurang ? 'primary' : 'neutral'" size="compact" icon="sparkles">
                        Masih Kurang
                    </x-ui.button>
                    <x-ui.button :href="route('planning.index', $baseQuery)" variant="ghost" tone="neutral" size="compact" icon="refresh">
                        Reset Cepat
                    </x-ui.button>
                </div>

                {{-- Filter Grid (Seragam 38px semua field, otomatis 1 kolom di Filter Drawer 440px) --}}
                <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 items-end">
                    <div>
                        @php
                            $branchOptions = $allBranches
                                ->mapWithKeys(fn($b) => [$b->code => $b->code . ' — ' . $b->name])
                                ->all();
                            $branchShortLabels = $allBranches
                                ->mapWithKeys(fn($b) => [$b->code => $b->code])
                                ->all();
                        @endphp
                        <x-ui.filter-multi-select id="f-branches" name="branches[]" label="Scope Cabang"
                            :options="$branchOptions" :shortLabels="$branchShortLabels" :selected="$selectedBranches"
                            placeholder="Pilih cabang..." searchPlaceholder="Cari kode / nama cabang..."
                            helpTitle="Scope Cabang"
                            helpDescription="Pilih satu atau beberapa cabang untuk analisis kebutuhan. Perhitungan tetap per cabang secara terpisah (tanpa netting lintas cabang)." />
                    </div>

                    <div>
                        <label for="f-period" class="ui-field-label">Periode Penjualan</label>
                        <select id="f-period" name="period" class="ui-control">
                            @foreach ($analysis['settings']['period_presets'] as $preset)
                                <option value="{{ $preset }}" @selected($periodDays === $preset)>{{ $preset }} Hari
                                    Terakhir</option>
                            @endforeach
                        </select>
                    </div>

                    <div>
                        <label for="f-search" class="ui-field-label">Pencarian</label>
                        <input id="f-search" type="search" name="q" value="{{ $filters['q'] }}" class="ui-control"
                            placeholder="Nama Group / SKU / kode...">
                    </div>

                    <div>
                        <label for="f-stock" class="ui-field-label">Kondisi Stok</label>
                        <select id="f-stock" name="stock_condition" class="ui-control">
                            <option value="all" @selected($filters['stock_condition'] === 'all')>Semua Kondisi Stok</option>
                            <option value="zero" @selected($filters['stock_condition'] === 'zero')>Stok 0 (Kosong Fisik)</option>
                            <option value="below_min" @selected($filters['stock_condition'] === 'below_min')>Stok Tipis (&gt; 0 &amp; &lt; Min)
                            </option>
                            <option value="sufficient" @selected($filters['stock_condition'] === 'sufficient')>Stok Cukup (&ge; Min)</option>
                        </select>
                    </div>

                    <div>
                        <label for="f-movement" class="ui-field-label">Movement</label>
                        <select id="f-movement" name="movement" class="ui-control">
                            <option value="all" @selected($filters['movement'] === 'all')>Semua Movement</option>
                            <option value="Cepat" @selected($filters['movement'] === 'Cepat')>Cepat</option>
                            <option value="Sedang" @selected($filters['movement'] === 'Sedang')>Sedang</option>
                            <option value="Lambat" @selected($filters['movement'] === 'Lambat')>Lambat</option>
                            <option value="Tanpa Penjualan" @selected($filters['movement'] === 'Tanpa Penjualan')>Tanpa Penjualan</option>
                        </select>
                    </div>

                    <div>
                        <label for="f-sort" class="ui-field-label">Urutan Tabel</label>
                        <select id="f-sort" name="sort" class="ui-control">
                            <option value="priority" @selected($filters['sort'] === 'priority')>Prioritas → Penjualan</option>
                            <option value="sales_desc" @selected($filters['sort'] === 'sales_desc')>Penjualan Tertinggi</option>
                            <option value="masih_kurang_desc" @selected($filters['sort'] === 'masih_kurang_desc')>Masih Kurang Terbanyak</option>
                            <option value="stock_asc" @selected($filters['sort'] === 'stock_asc')>Stok Terendah</option>
                        </select>
                    </div>

                    <div class="sm:col-span-2 flex flex-wrap items-center gap-4 min-h-[38px]">
                        <label class="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                            <input type="checkbox" name="belum_diproses" value="1" @checked($filters['belum_diproses'])
                                class="rounded accent-[var(--ui-primary)]">
                            <span>Belum Diproses</span>
                        </label>
                        <label class="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                            <input type="checkbox" name="masih_kurang" value="1" @checked($filters['masih_kurang'])
                                class="rounded accent-[var(--ui-primary)]">
                            <span>Masih Kurang</span>
                        </label>
                    </div>
                </div>

                {{-- Optional Columns & Filter Action Bar (Apply Solid / Cancel Outline / Reset Ghost) --}}
                <div class="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--ui-border)]">
                    <div class="flex flex-wrap items-center gap-3 text-xs">
                        <span class="font-bold text-[var(--ui-muted)]">Kolom Opsional:</span>
                        <label class="inline-flex items-center gap-1.5 font-medium cursor-pointer">
                            <input type="checkbox" name="show_est_stock" value="1" @checked($filters['show_est_stock'])
                                class="accent-[var(--ui-primary)]">
                            <span>Estimasi Stok</span>
                        </label>
                        <label class="inline-flex items-center gap-1.5 font-medium cursor-pointer">
                            <input type="checkbox" name="show_est_spend" value="1" @checked($filters['show_est_spend'])
                                class="accent-[var(--ui-primary)]">
                            <span>Estimasi Belanja</span>
                        </label>
                    </div>

                    <div class="flex flex-wrap items-center gap-2">
                        <x-ui.button type="submit" variant="solid" tone="primary" size="field" icon="check">
                            Terapkan
                        </x-ui.button>
                        <x-ui.button type="button" variant="outline" tone="neutral" size="field"
                            data-ui-filter-cancel>
                            Batalkan
                        </x-ui.button>
                        <x-ui.button :href="route('planning.index', ['tab' => $tab])" variant="ghost" tone="neutral" size="field">
                            Reset
                        </x-ui.button>
                    </div>
                </div>
            </form>
        </x-ui.filter-panel>

        {{-- Main Data Table Panel (Tabs + Toolbar + Expand + Filter Drawer + Zebra + Sticky + Footer) --}}
        <section class="ui-table-panel" id="planning-table-panel" data-ui-table-panel>
            <x-ui.section-nav :items="$navItems" label="Tab daftar rencana pembelian" />

            <div class="ui-table-toolbar">
                <div>
                    <h2 class="ui-table-heading">
                        {{ $tab === 'groups' ? 'Daftar Product Group' : 'Produk Tanpa Group (Perlu Review)' }}
                    </h2>
                </div>

                <x-ui.table-expand target="planning-table-panel" label="tabel rencana pembelian"
                    filterForm="#planning-filter-form" :activeFilterCount="$activeFilterCount" />
            </div>

            @if ($tab === 'groups')
                <x-ui.table variant="wide" frame="bleed" label="Tabel Rencana Pembelian per Product Group">
                    <thead>
                        <tr>
                            <th class="ui-col-center">Prioritas</th>
                            <th data-table-column="identity">Product Group</th>
                            <th class="ui-col-num">Penjualan</th>
                            <th class="ui-col-num">Stok Fisik</th>
                            <th class="ui-col-num">Min</th>
                            <th class="ui-col-num">Cart</th>
                            @if ($filters['show_est_stock'])
                                <th class="ui-col-num">Estimasi Stok</th>
                            @endif
                            <th class="ui-col-num">Masih Kurang</th>
                            @if ($filters['show_est_spend'])
                                <th class="ui-col-num">Estimasi Belanja</th>
                            @endif
                            <th class="ui-col-actions">Aksi</th>
                        </tr>
                    </thead>
                    <tbody>
                        @forelse($groups as $row)
                            @php
                                $badgeClass = match ($row['priority']) {
                                    'P1' => 'ui-badge--p1',
                                    'P2' => 'ui-badge--p2',
                                    'Monitor' => 'ui-badge--monitor',
                                    default => 'ui-badge--cukup',
                                };
                                $detailUrl = route('planning.groups.show', [
                                    'group' => $row['group_id'],
                                    'branches' => $selectedBranches,
                                    'period' => $periodDays,
                                ]);
                            @endphp
                            <tr>
                                <td class="ui-col-center">
                                    <span class="ui-badge {{ $badgeClass }}">{{ $row['priority'] }}</span>
                                </td>
                                <td data-table-column="identity">
                                    <div class="ui-cell-stack">
                                        <div class="ui-cell-title-row">
                                            <a href="{{ $detailUrl }}"
                                                class="font-semibold text-[var(--ui-primary)] hover:underline">
                                                {{ $row['name'] }}
                                            </a>
                                            @if ($row['has_composition_imbalance'])
                                                <x-ui.info-help
                                                    :id="'help-imbalance-' . $row['group_id']"
                                                    title="Komposisi Stok Timpang"
                                                    :subtitle="$row['name']"
                                                    description="Distribusi stok antar anggota atau cabang pada group ini belum merata:"
                                                    :items="[
                                                        ['lead' => 'Risiko stok kosong:', 'text' => 'Ada cabang atau SKU utama di dalam group ini yang stok fisiknya 0 atau di bawah porsi penjualan.'],
                                                        ['lead' => 'Tindakan disarankan:', 'text' => 'Klik tombol Detail untuk meninjau perbandingan SKU dan mengisi Qty manual bila diperlukan.'],
                                                    ]"
                                                    note="Saran Auto Qty tetap 0 bila total stok group sudah mencapai target Min."
                                                    triggerText="Timpang"
                                                    triggerTone="warn"
                                                    triggerIcon="alert" />
                                            @endif
                                            @if ($row['manual_no_history'])
                                                <x-ui.info-help
                                                    :id="'help-manual-' . $row['group_id']"
                                                    title="Target Manual Tanpa Histori"
                                                    :subtitle="$row['name']"
                                                    description="Group ini memakai target stok minimum Manual dan belum mencatat transaksi penjualan pada periode yang dipilih."
                                                    note="Tinjau kembali target Manual di Master Group apabila produk sudah jarang bergerak."
                                                    triggerText="Manual"
                                                    triggerTone="neutral"
                                                    triggerIcon="info" />
                                            @endif
                                        </div>
                                        <span class="ui-sub-meta">
                                            {{ $row['category_name'] }} · {{ count($row['skus']) }} SKU ·
                                            {{ strtoupper($row['min_stock_mode']) }}
                                        </span>
                                    </div>
                                </td>
                                <td class="ui-col-num">
                                    <strong>{{ $row['sold_qty'] }}</strong>
                                    <span class="ui-sub-meta">{{ $row['movement'] }}</span>
                                </td>
                                <td class="ui-col-num">
                                    <strong @class(['text-[var(--ui-danger)]' => $row['stock_qty'] === 0])>{{ $row['stock_qty'] }}</strong>
                                </td>
                                <td class="ui-col-num"><strong>{{ $row['min_stock'] }}</strong></td>
                                <td class="ui-col-num"><strong>{{ $row['cart_qty'] }}</strong></td>
                                @if ($filters['show_est_stock'])
                                    <td class="ui-col-num">
                                        <strong>{{ $row['estimated_stock'] }}</strong>
                                        <span class="ui-sub-meta">Stok + Cart</span>
                                    </td>
                                @endif
                                <td class="ui-col-num">
                                    <div class="ui-cell-stack ui-cell-stack--end">
                                        <strong
                                            class="text-sm {{ $row['masih_kurang'] > 0 ? 'text-[var(--ui-danger)]' : '' }}">
                                            {{ $row['masih_kurang'] }}
                                        </strong>
                                        @if ($row['substitution_coverage'] > 0)
                                            @php
                                                $subItems = collect($row['substitution_sources'])
                                                    ->map(fn($src) => [
                                                        'lead' => $src['qty'] . ' pcs',
                                                        'text' => 'surplus fisik dari ' . $src['source_group_name'] . ' (cabang sama)',
                                                    ])
                                                    ->all();
                                            @endphp
                                            <x-ui.info-help
                                                :id="'help-sub-' . $row['group_id']"
                                                title="Cakupan Substitusi"
                                                :subtitle="$row['name']"
                                                description="Kekurangan group ini terbantu oleh surplus stok fisik dari group pengganti terarah:"
                                                :items="$subItems"
                                                :note="'Stok fisik group ini tetap ' . $row['stock_qty'] . ' pcs; substitusi hanya membantu menutup risiko kekurangan pada cabang yang sama.'"
                                                :triggerText="'+' . $row['substitution_coverage'] . ' sub'"
                                                triggerTone="sub"
                                                triggerIcon="swap" />
                                        @endif
                                    </div>
                                </td>
                                @if ($filters['show_est_spend'])
                                    <td class="ui-col-num">
                                        <strong>{{ $formatRp($row['estimated_spend']) }}</strong>
                                        @if ($row['has_unknown_price'])
                                            <span class="ui-sub-meta">Ada SKU UNKNOWN</span>
                                        @endif
                                    </td>
                                @endif
                                <td class="ui-col-actions">
                                    <div class="ui-row-actions-group">
                                        <x-ui.row-action :href="$detailUrl" icon="eye">Detail</x-ui.row-action>
                                        <x-ui.action-menu :heading="$row['name']" label="Aksi lainnya">
                                            <x-ui.action-menu-item :href="$detailUrl" icon="eye">Buka Detail &amp;
                                                Tambah ke Cart</x-ui.action-menu-item>
                                            <x-ui.action-menu-item :href="route('groups.edit', $row['group_id'])" icon="layers">Edit Master
                                                Group</x-ui.action-menu-item>
                                            <x-ui.action-menu-item :href="route('planning.cart.index')" icon="cart" separated>Buka Daftar
                                                Rencana / Cart</x-ui.action-menu-item>
                                        </x-ui.action-menu>
                                    </div>
                                </td>
                            </tr>
                        @empty
                            <tr>
                                <td colspan="10" class="text-center py-8 text-[var(--ui-muted)]">
                                    Tidak ada Product Group yang cocok dengan filter saat ini.
                                </td>
                            </tr>
                        @endforelse
                    </tbody>
                </x-ui.table>

                <x-ui.table-footer :total="$groupPagination['total']" :page="$groupPagination['page']" :perPage="$groupPagination['per_page']" :lastPage="$groupPagination['last_page']"
                    label="Product Group" pageParam="page" fragment="planning-table-panel" />
            @else
                <div class="px-4 pt-3">
                    <div class="ui-notice ui-notice--info">
                        <x-ui.icon name="info" class="w-4 h-4 mt-0.5 shrink-0" />
                        <span>SKU di bawah belum tergabung ke Product Group mana pun. Anda tetap dapat merencanakan
                            pembelian per SKU tanpa mengarang Group otomatis.</span>
                    </div>
                </div>

                <x-ui.table variant="wide" frame="bleed" label="Tabel SKU Tanpa Group">
                    <thead>
                        <tr>
                            <th class="ui-col-center">Prioritas</th>
                            <th data-table-column="identity">Produk / SKU</th>
                            <th class="ui-col-num">Penjualan</th>
                            <th class="ui-col-num">Stok Fisik</th>
                            <th class="ui-col-num">Min Auto</th>
                            <th class="ui-col-num">Cart</th>
                            <th class="ui-col-num">Auto Qty</th>
                            <th class="ui-col-actions">Qty &amp; Aksi</th>
                        </tr>
                    </thead>
                    <tbody>
                        @forelse($nonGroupItems as $sku)
                            @php
                                $badgeClass = match ($sku['priority']) {
                                    'P1' => 'ui-badge--p1',
                                    'P2' => 'ui-badge--p2',
                                    'Monitor' => 'ui-badge--monitor',
                                    default => 'ui-badge--cukup',
                                };
                            @endphp
                            <tr>
                                <td class="ui-col-center"><span
                                        class="ui-badge {{ $badgeClass }}">{{ $sku['priority'] }}</span></td>
                                <td data-table-column="identity">
                                    <strong>{{ $sku['name'] }}</strong>
                                    <span class="ui-sub-meta">
                                        {{ $sku['ketoko_code'] }} · {{ $sku['category_name'] }} · Harga:
                                        {{ $sku['unit_price'] !== null ? $formatRp($sku['unit_price']) . ' (' . $sku['price_source'] . ')' : 'UNKNOWN' }}
                                    </span>
                                </td>
                                <td class="ui-col-num">
                                    <strong>{{ $sku['sold_qty'] }}</strong>
                                    <span class="ui-sub-meta">{{ $sku['movement'] }}</span>
                                </td>
                                <td class="ui-col-num"><strong>{{ $sku['stock_qty'] }}</strong></td>
                                <td class="ui-col-num"><strong>{{ $sku['min_stock'] }}</strong></td>
                                <td class="ui-col-num"><strong>{{ $sku['cart_qty'] }}</strong></td>
                                <td class="ui-col-num"><strong
                                        class="text-[var(--ui-primary)]">{{ $sku['auto_qty'] }}</strong></td>
                                <td class="ui-col-actions">
                                    <form method="POST" action="{{ route('planning.cart.store') }}"
                                        class="inline-flex items-center gap-1.5">
                                        @csrf
                                        <input type="hidden" name="fulfilling_item_id" value="{{ $sku['item_id'] }}">
                                        <input type="hidden" name="period_days" value="{{ $periodDays }}">
                                        <input type="hidden" name="expected_auto_qty" value="{{ $sku['auto_qty'] }}">
                                        <input type="hidden" name="expected_stock_batch_id"
                                            value="{{ $analysis['freshness']['stock_batch_id'] }}">
                                        @foreach ($selectedBranches as $bCode)
                                            <input type="hidden" name="branches[]" value="{{ $bCode }}">
                                        @endforeach
                                        <input type="number" name="qty" min="1"
                                            value="{{ max(1, $sku['auto_qty']) }}"
                                            class="ui-control !w-[70px] !min-h-[32px] !py-1 !text-center">
                                        <x-ui.row-action type="submit" variant="soft"
                                            icon="plus">Cart</x-ui.row-action>
                                    </form>
                                </td>
                            </tr>
                        @empty
                            <tr>
                                <td colspan="8" class="text-center py-8 text-[var(--ui-muted)]">
                                    Tidak ada produk Tanpa Group yang cocok dengan filter saat ini.
                                </td>
                            </tr>
                        @endforelse
                    </tbody>
                </x-ui.table>

                <x-ui.table-footer :total="$nonGroupPagination['total']" :page="$nonGroupPagination['page']" :perPage="$nonGroupPagination['per_page']" :lastPage="$nonGroupPagination['last_page']"
                    label="SKU Tanpa Group" pageParam="ng_page" fragment="planning-table-panel" />
            @endif
        </section>
    </x-ui.page-workspace>
@endsection
