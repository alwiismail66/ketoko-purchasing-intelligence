@extends('layouts.app')

@section('title', 'Rencana Pembelian')

@section('content')
    @php
        $baseQuery = [
            'branches' => $selectedBranches,
            'period' => $periodDays,
        ];
        $formatRp = fn(?float $n) => $n === null ? 'UNKNOWN' : 'Rp ' . number_format($n, 0, ',', '.');
        $activeFilterCount = collect([
            $filters['needs_type'] !== 'all',
            $filters['category_id'] !== '',
            $filters['stock_condition'] !== 'all',
            $filters['movement'] !== 'all',
            $filters['movement_perspective'] !== 'default',
            $filters['movement_scope'] !== 'combined',
            $filters['risk_tier'] !== 'all',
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

        $needsNav = [
            [
                'label' => 'Semua Kebutuhan',
                'href' => route('planning.index', array_merge(request()->query(), ['needs_type' => 'all', 'page' => 1])),
                'active' => $filters['needs_type'] === 'all',
                'count' => number_format($analysis['summary']['total_worklist'], 0, ',', '.'),
            ],
            [
                'label' => 'Product Group',
                'href' => route('planning.index', array_merge(request()->query(), ['needs_type' => 'group', 'page' => 1])),
                'active' => $filters['needs_type'] === 'group',
                'count' => number_format($analysis['summary']['total_groups'], 0, ',', '.'),
            ],
            [
                'label' => 'SKU Non-Group',
                'href' => route('planning.index', array_merge(request()->query(), ['needs_type' => 'non_group', 'page' => 1])),
                'active' => $filters['needs_type'] === 'non_group',
                'count' => number_format($analysis['summary']['non_group_count'], 0, ',', '.'),
            ],
        ];
    @endphp

    <x-ui.page-workspace canvas icon="chart" title="Rencana Pembelian Produk"
        description="Worklist terpadu Group & SKU Non-Group (v1.4 UX-01 · Group-first, Lead Time saja, prioritas risiko PRI-01) sampai Cart.">
        <x-slot:actions>
            <x-ui.header-action :href="route('imports.index')" :primary="false" icon="upload">
                Impor Ketoko
            </x-ui.header-action>
            <x-ui.header-action :href="route('planning.cart.index')" :primary="true" icon="cart">
                Buka Cart ({{ $activeCartCount }})
            </x-ui.header-action>
        </x-slot:actions>

        {{-- Advisory KPI & Spend Summary --}}
        <div class="ui-metrics-grid">
            <x-ui.metric-card
                label="Prioritas P1 (Stok 0)"
                :value="$analysis['summary']['p1_count']"
                sub="Stok fisik kosong · Cart tidak menurunkan P1 (PRI-01)"
                tone="danger"
                icon="alert"
                :href="route('planning.index', array_merge($baseQuery, ['risk_tier' => 'high']))"
                :active="$filters['risk_tier'] === 'high' || ($filters['stock_condition'] === 'zero' && $filters['masih_kurang'])" />
            <x-ui.metric-card
                label="Prioritas P2 / P3"
                :value="$analysis['summary']['p2_count'] . ' / ' . $analysis['summary']['p3_count']"
                sub="P2 kritis · P3 cukup selama Lead Time"
                tone="warning"
                icon="sparkles"
                :href="route('planning.index', array_merge($baseQuery, ['stock_condition' => 'below_min', 'masih_kurang' => 1]))"
                :active="$filters['stock_condition'] === 'below_min' && $filters['masih_kurang']" />
            <x-ui.metric-card
                label="Perlu Review / Monitor"
                :value="$analysis['summary']['review_count'] . ' / ' . $analysis['summary']['monitor_count']"
                sub="Klik untuk cek item Perlu Review"
                tone="monitor"
                icon="eye"
                :href="route('planning.index', array_merge($baseQuery, ['risk_tier' => 'review']))"
                :active="$filters['risk_tier'] === 'review'" />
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
                <input type="hidden" name="per_page" value="{{ $pagination['per_page'] }}">

                {{-- 4 Quick Filters Operasional (Visible & Editable Presets) --}}
                <div class="flex flex-wrap items-center gap-2">
                    <span class="text-xs font-bold uppercase tracking-wide text-[var(--ui-muted)]">Quick Filter:</span>
                    @php
                        $isQfHigh = $filters['risk_tier'] === 'high';
                        $isQfZeroUnprocessed = $filters['stock_condition'] === 'zero' && $filters['belum_diproses'];
                        $isQfMasihKurang = $filters['masih_kurang'] && $filters['stock_condition'] === 'all' && !$filters['belum_diproses'] && $filters['risk_tier'] === 'all';
                        $isQfReview = $filters['risk_tier'] === 'review';
                    @endphp
                    <x-ui.button :href="route('planning.index', array_merge($baseQuery, ['risk_tier' => 'high']))"
                        :variant="$isQfHigh ? 'soft' : 'outline'" :tone="$isQfHigh ? 'danger' : 'neutral'" size="compact" icon="alert">
                        Risiko Tinggi (P1 &amp; P2)
                    </x-ui.button>
                    <x-ui.button :href="route('planning.index', array_merge($baseQuery, ['stock_condition' => 'zero', 'belum_diproses' => 1]))"
                        :variant="$isQfZeroUnprocessed ? 'soft' : 'outline'" :tone="$isQfZeroUnprocessed ? 'danger' : 'neutral'" size="compact" icon="alert">
                        Stok 0 &amp; Belum Diproses
                    </x-ui.button>
                    <x-ui.button :href="route('planning.index', array_merge($baseQuery, ['masih_kurang' => 1]))"
                        :variant="$isQfMasihKurang ? 'soft' : 'outline'" :tone="$isQfMasihKurang ? 'primary' : 'neutral'" size="compact" icon="sparkles">
                        Masih Kurang
                    </x-ui.button>
                    <x-ui.button :href="route('planning.index', array_merge($baseQuery, ['risk_tier' => 'review']))"
                        :variant="$isQfReview ? 'soft' : 'outline'" :tone="$isQfReview ? 'warning' : 'neutral'" size="compact" icon="eye">
                        Perlu Review
                    </x-ui.button>
                    <x-ui.button :href="route('planning.index', $baseQuery)" variant="ghost" tone="neutral" size="compact" icon="refresh">
                        Reset Cepat
                    </x-ui.button>
                </div>

                {{-- Filter Grid (Seragam 38px semua field, otomatis 1 kolom di Filter Drawer 440px) --}}
                <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 items-end">
                    <div>
                        @php
                            $branchOptions = $allBranches->mapWithKeys(fn($b) => [$b->code => $b->code . ' — ' . $b->name])->all();
                            $branchShortLabels = $allBranches->mapWithKeys(fn($b) => [$b->code => $b->code])->all();
                        @endphp
                        <x-ui.filter-multi-select id="f-branches" name="branches[]" label="Scope Cabang"
                            :options="$branchOptions" :shortLabels="$branchShortLabels" :selected="$selectedBranches"
                            placeholder="Pilih cabang..." searchPlaceholder="Cari kode / nama cabang..."
                            helpTitle="Scope Cabang"
                            helpDescription="Pilihan cabang terakhir diingat otomatis. Kebutuhan dihitung independen per cabang tanpa netting lintas cabang." />
                    </div>

                    <div>
                        <label for="f-period" class="ui-field-label">Periode Penjualan</label>
                        <select id="f-period" name="period" data-tom-select="compact">
                            @foreach ($analysis['settings']['period_presets'] as $preset)
                                <option value="{{ $preset }}" @selected($periodDays === $preset)>{{ $preset }} Hari Terakhir</option>
                            @endforeach
                        </select>
                    </div>

                    <div>
                        <label for="f-search" class="ui-field-label">Pencarian</label>
                        <input id="f-search" type="search" name="q" value="{{ $filters['q'] }}" class="ui-control"
                            placeholder="Nama Group / SKU / Display / Full Name...">
                    </div>

                    <div>
                        <label for="f-category" class="ui-field-label">Kategori (2 Tingkat)</label>
                        <select id="f-category" name="category_id" data-tom-select data-placeholder="Semua Kategori">
                            <option value="">Semua Kategori</option>
                            @foreach ($categories as $cat)
                                <option value="{{ $cat->id }}" @selected($filters['category_id'] === (string) $cat->id)>{{ $cat->full_path }}</option>
                            @endforeach
                        </select>
                    </div>

                    <div>
                        <label for="f-needs-type" class="ui-field-label">Jenis Kebutuhan</label>
                        <select id="f-needs-type" name="needs_type" data-tom-select="compact">
                            <option value="all" @selected($filters['needs_type'] === 'all')>Semua (Group + Non-Group)</option>
                            <option value="group" @selected($filters['needs_type'] === 'group')>Hanya Product Group</option>
                            <option value="non_group" @selected($filters['needs_type'] === 'non_group')>Hanya SKU Non-Group</option>
                        </select>
                    </div>

                    <div>
                        <label for="f-stock" class="ui-field-label">Kondisi Stok</label>
                        <select id="f-stock" name="stock_condition" data-tom-select="compact">
                            <option value="all" @selected($filters['stock_condition'] === 'all')>Semua Kondisi Stok</option>
                            <option value="zero" @selected($filters['stock_condition'] === 'zero')>Stok 0 (Kosong Fisik)</option>
                            <option value="below_min" @selected($filters['stock_condition'] === 'below_min')>Di Bawah Min (Stok &gt; 0)</option>
                            <option value="sufficient" @selected($filters['stock_condition'] === 'sufficient')>Cukup (&ge; Min)</option>
                        </select>
                    </div>

                    <div>
                        <label for="f-movement" class="ui-field-label">Movement</label>
                        <select id="f-movement" name="movement" data-tom-select="compact">
                            <option value="all" @selected($filters['movement'] === 'all')>Semua Movement</option>
                            <option value="Cepat" @selected($filters['movement'] === 'Cepat')>Cepat</option>
                            <option value="Sedang" @selected($filters['movement'] === 'Sedang')>Sedang</option>
                            <option value="Lambat" @selected($filters['movement'] === 'Lambat')>Lambat</option>
                            <option value="Tanpa Penjualan" @selected($filters['movement'] === 'Tanpa Penjualan')>Tanpa Penjualan</option>
                        </select>
                    </div>

                    <div>
                        <label for="f-mov-persp" class="ui-field-label">Perspektif &amp; Cakupan Movement</label>
                        <div class="grid grid-cols-2 gap-1.5">
                            <select id="f-mov-persp" name="movement_perspective" data-tom-select="compact" aria-label="Perspektif Movement">
                                <option value="default" @selected($filters['movement_perspective'] === 'default')>Default</option>
                                <option value="group" @selected($filters['movement_perspective'] === 'group')>Group</option>
                                <option value="sku" @selected($filters['movement_perspective'] === 'sku')>SKU</option>
                            </select>
                            <select id="f-mov-scope" name="movement_scope" data-tom-select="compact" aria-label="Cakupan Movement">
                                <option value="combined" @selected($filters['movement_scope'] === 'combined')>Gabungan</option>
                                <option value="any_branch" @selected($filters['movement_scope'] === 'any_branch')>Min 1 Cabang</option>
                            </select>
                        </div>
                    </div>

                    <div>
                        <label for="f-sort" class="ui-field-label">Urutkan</label>
                        <select id="f-sort" name="sort" data-tom-select="compact">
                            <option value="priority" @selected($filters['sort'] === 'priority')>Prioritas (P1→P2→P3→Review→Monitor)</option>
                            <option value="sales_desc" @selected($filters['sort'] === 'sales_desc')>Penjualan Tertinggi</option>
                            <option value="masih_kurang_desc" @selected($filters['sort'] === 'masih_kurang_desc')>Masih Kurang Terbesar</option>
                            <option value="stock_asc" @selected($filters['sort'] === 'stock_asc')>Stok Fisik Terkecil</option>
                        </select>
                    </div>

                    <div class="sm:col-span-2 lg:col-span-3 flex flex-wrap items-center gap-4 pt-1">
                        <label class="inline-flex items-center gap-2 text-xs font-medium text-[var(--ui-text)] cursor-pointer">
                            <input type="checkbox" name="belum_diproses" value="1" class="ui-checkbox" @checked($filters['belum_diproses'])>
                            <span>Belum Diproses</span>
                        </label>
                        <label class="inline-flex items-center gap-2 text-xs font-medium text-[var(--ui-text)] cursor-pointer">
                            <input type="checkbox" name="masih_kurang" value="1" class="ui-checkbox" @checked($filters['masih_kurang'])>
                            <span>Hanya Masih Kurang (&gt; 0)</span>
                        </label>
                        <label class="inline-flex items-center gap-2 text-xs font-medium text-[var(--ui-text)] cursor-pointer">
                            <input type="checkbox" name="show_est_stock" value="1" class="ui-checkbox" @checked($filters['show_est_stock'])>
                            <span>Kolom Estimasi Stok</span>
                        </label>
                        <label class="inline-flex items-center gap-2 text-xs font-medium text-[var(--ui-text)] cursor-pointer">
                            <input type="checkbox" name="show_est_spend" value="1" class="ui-checkbox" @checked($filters['show_est_spend'])>
                            <span>Kolom Estimasi Belanja</span>
                        </label>
                    </div>
                </div>

                <div class="flex flex-wrap items-center gap-2 pt-3 border-t border-[var(--ui-border)]">
                    <x-ui.button type="submit" variant="solid" tone="primary" size="field" icon="filter">Terapkan Filter</x-ui.button>
                    <x-ui.button :href="route('planning.index', $baseQuery)" variant="ghost" tone="neutral" icon="refresh">Reset Semua</x-ui.button>
                </div>
            </form>
        </x-ui.filter-panel>

        {{-- Unified Worklist Panel (8 Default Columns UX-01: Group + Non-Group in 1 Table) --}}
        <section class="ui-table-panel" id="planning-table-panel" data-ui-table-panel>
            <x-ui.section-nav :items="$needsNav" label="Filter jenis kebutuhan" />

            <div class="ui-table-toolbar">
                <div>
                    <h2 class="ui-table-heading">Worklist Rencana Pembelian ({{ number_format($pagination['total'], 0, ',', '.') }} Baris)</h2>
                    <span class="ui-sub-meta">8 kolom baku UX-01 · Urutan: P1 → P2 → P3 → Perlu Review → Monitor → Cukup</span>
                </div>
                <div class="ui-table-toolbar-actions">
                    <x-ui.table-expand target="planning-table-panel" filterForm="#planning-filter-form" label="tabel rencana pembelian" />
                </div>
            </div>

            <x-ui.table variant="wide" frame="bleed" label="Daftar Rencana Pembelian Gabungan">
                <thead>
                <tr>
                    <th class="ui-col-center">Prioritas</th>
                    <th data-table-column="identity">Group / Produk</th>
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
                @forelse ($worklist as $row)
                    @php
                        $pBadge = match ($row['priority']) {
                            'P1' => 'ui-badge--p1',
                            'P2' => 'ui-badge--p2',
                            'P3' => 'ui-badge--warn',
                            'Perlu Review' => 'ui-badge--warn',
                            'Monitor' => 'ui-badge--monitor',
                            default => 'ui-badge--cukup',
                        };
                        $detailUrl = $row['row_type'] === 'group'
                            ? route('planning.groups.show', [
                                'group' => $row['group_id'],
                                'branches' => $selectedBranches,
                                'period' => $periodDays,
                                'return_url' => $currentReturnUrl,
                            ])
                            : route('planning.items.show', [
                                'item' => $row['item_id'],
                                'branches' => $selectedBranches,
                                'period' => $periodDays,
                                'return_url' => $currentReturnUrl,
                            ]);
                    @endphp
                    <tr>
                        <td class="ui-col-center">
                            <span class="ui-badge {{ $pBadge }}">{{ $row['priority'] }}</span>
                        </td>
                        <td data-table-column="identity">
                            <a href="{{ $detailUrl }}" class="font-bold text-[var(--ui-text)] hover:text-[var(--ui-primary)] no-underline block" title="{{ $row['full_name'] }}">
                                {{ $row['name'] }}
                            </a>
                            <span class="ui-sub-meta">
                                @if ($row['row_type'] === 'group')
                                    Group ({{ count($row['skus']) }} SKU) · {{ $row['category_name'] }}
                                @else
                                    Non-Group · {{ $row['ketoko_code'] }} · {{ $row['category_name'] }}
                                @endif
                            </span>
                        </td>
                        <td class="ui-col-num">
                            <strong>{{ number_format($row['sold_qty'], 0, ',', '.') }}</strong>
                            <span class="ui-sub-meta">{{ $row['movement'] }}</span>
                        </td>
                        <td class="ui-col-num">
                            <strong @class(['text-[var(--ui-danger)]' => $row['stock_qty'] === 0])>{{ number_format($row['stock_qty'], 0, ',', '.') }}</strong>
                        </td>
                        <td class="ui-col-num">
                            <strong>{{ number_format($row['min_stock'], 0, ',', '.') }}</strong>
                            <span class="ui-sub-meta">{{ strtoupper($row['min_stock_mode']) }}</span>
                        </td>
                        <td class="ui-col-num">
                            <strong>{{ number_format($row['cart_qty'], 0, ',', '.') }}</strong>
                        </td>
                        @if ($filters['show_est_stock'])
                            <td class="ui-col-num"><strong>{{ number_format($row['estimated_stock'], 0, ',', '.') }}</strong></td>
                        @endif
                        <td class="ui-col-num">
                            <strong @class(['text-[var(--ui-danger)]' => $row['masih_kurang'] > 0])>{{ number_format($row['masih_kurang'], 0, ',', '.') }}</strong>
                            @if (($row['substitution_coverage'] ?? 0) > 0)
                                @php
                                    $subLines = array_map(
                                        fn($s) => "{$s['qty']} pcs dari {$s['source_group_name']} (surplus stok fisik cabang sama)",
                                        $row['substitution_sources']
                                    );
                                @endphp
                                <div class="mt-0.5">
                                    <x-ui.info-help
                                        :id="'sub-info-' . $row['row_id']"
                                        triggerText="+{{ $row['substitution_coverage'] }} sub"
                                        triggerTone="info"
                                        triggerIcon="swap"
                                        title="Cakupan Substitusi Terarah"
                                        :subtitle="$row['name']"
                                        description="Sebagian kebutuhan Group ini tercakup oleh surplus stok fisik aktual dari Group substitusi yang disetujui di cabang yang sama."
                                        :items="$subLines"
                                        note="Stok fisik Group ini tetap {{ $row['stock_qty'] }} pcs — cakupan substitusi tidak menambah saldo fisik." />
                                </div>
                            @elseif ($row['has_composition_imbalance'] ?? false)
                                <div class="mt-0.5">
                                    <x-ui.info-help
                                        :id="'imb-info-' . $row['row_id']"
                                        triggerText="Timpang"
                                        triggerTone="warn"
                                        triggerIcon="alert"
                                        title="Komposisi Merek Timpang (Group-First)"
                                        :subtitle="$row['name']"
                                        description="Total stok Group sudah memenuhi target Min, sehingga Auto Qty = 0. Namun ada SKU anggota yang stoknya di bawah komposisi penjualan."
                                        :items="[
                                            'Aturan Group-first tidak memaksa pembelian otomatis ketika total stok Group cukup.',
                                            'Buka Detail Group untuk melihat SKU mana yang stoknya kosong/tipis dan isi Qty manual bila diperlukan.',
                                        ]"
                                        note="Jika SKU tertentu wajib tersedia independen, pertimbangkan memisahkan Group-nya." />
                                </div>
                            @elseif (($row['needs_review'] ?? false) && !empty($row['review_reason']))
                                <div class="mt-0.5">
                                    <x-ui.info-help
                                        :id="'rev-info-' . $row['row_id']"
                                        triggerText="Review"
                                        triggerTone="warn"
                                        triggerIcon="alert"
                                        title="Perlu Review Data"
                                        :subtitle="$row['name']"
                                        :description="$row['review_reason']"
                                        :items="['Lengkapi parameter/master yang kurang agar rekomendasi otomatis dapat dihitung akurat.']"
                                        note="Sistem tidak mengarang angka 0 untuk data yang belum valid." />
                                </div>
                            @endif
                        </td>
                        @if ($filters['show_est_spend'])
                            <td class="ui-col-num">
                                <strong>{{ $formatRp($row['estimated_spend']) }}</strong>
                            </td>
                        @endif
                        <td class="ui-col-actions">
                            <x-ui.row-action :href="$detailUrl" icon="eye">
                                {{ $row['row_type'] === 'group' ? 'Detail' : 'Detail SKU' }}
                            </x-ui.row-action>
                        </td>
                    </tr>
                @empty
                    <tr>
                        <td colspan="{{ 8 + ($filters['show_est_stock'] ? 1 : 0) + ($filters['show_est_spend'] ? 1 : 0) }}"
                            class="text-center py-10 text-[var(--ui-muted)]">
                            Tidak ada baris kebutuhan yang cocok dengan filter saat ini.
                        </td>
                    </tr>
                @endforelse
                </tbody>
            </x-ui.table>

            <x-ui.table-footer
                :total="$pagination['total']"
                :page="$pagination['page']"
                :perPage="$pagination['per_page']"
                :lastPage="$pagination['last_page']"
                label="kebutuhan" />
        </section>
    </x-ui.page-workspace>
@endsection
