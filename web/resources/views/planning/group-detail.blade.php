@extends('layouts.app')

@section('title', 'Detail Group: ' . $groupData['name'])

@section('content')
    @php
        $formatRp = fn(?float $n) => $n === null ? 'UNKNOWN' : 'Rp ' . number_format($n, 0, ',', '.');
        $priorityTone = match ($groupData['priority']) {
            'P1' => 'danger',
            'P2' => 'warning',
            'P3' => 'warning',
            'Perlu Review' => 'warning',
            'Monitor' => 'monitor',
            default => 'success',
        };
    @endphp

    <x-ui.page-workspace :title="$groupData['name']" :description="'Scope: ' .
        implode(', ', $selectedBranches) .
        ' · Periode ' .
        $periodDays .
        ' hari · Mode ' .
        strtoupper($groupData['min_stock_mode'])" :backUrl="$backUrl" backLabel="Kembali ke Rencana Pembelian"
        bodyClass="space-y-4">
        <x-slot:actions>
            <x-ui.header-action type="button" :primary="false" icon="sparkles" id="fill-all-auto-btn"
                title="Hanya mengisi input kosong/0, tidak menimpa pilihan manual, dan tidak otomatis masuk Cart">
                Isi Semua Qty Otomatis
            </x-ui.header-action>
            <x-ui.header-action :href="route('planning.cart.index')" :primary="true" icon="cart">
                Lihat Cart ({{ $activeCartCount }})
            </x-ui.header-action>
        </x-slot:actions>

        {{-- Group Summary Metrics (No branch distribution panel per LC-PUR-PLN-14) --}}
        <div class="ui-metrics-grid">
            <x-ui.metric-card label="Prioritas Risiko" :value="$groupData['priority']" :sub="'Mode ' . strtoupper($groupData['min_stock_mode']) . ' · ' . $groupData['movement']" :tone="$priorityTone" />
            <x-ui.metric-card label="Stok Fisik / Min Group" :value="$groupData['stock_qty'] . ' / ' . $groupData['min_stock']" :sub="'Total terjual: ' . $groupData['sold_qty'] . ' pcs'" />
            <x-ui.metric-card label="Cart Aktif Group Ini" :value="$groupData['cart_qty'] . ' pcs'" :sub="'Estimasi Stok: ' . $groupData['estimated_stock'] . ' pcs'" />
            <x-ui.metric-card label="Masih Kurang (Batas Normal)" :value="$groupData['masih_kurang'] . ' pcs'" :sub="$groupData['substitution_coverage'] > 0
                ? $groupData['substitution_coverage'] . ' pcs tercakup substitusi'
                : 'Batas rekomendasi Group-first'"
                :tone="$groupData['masih_kurang'] > 0 ? 'danger' : 'success'" />
        </div>

        @if ($groupData['has_composition_imbalance'])
            <div class="ui-notice ui-notice--warn">
                <x-ui.icon name="alert" class="w-4 h-4 mt-0.5 shrink-0" />
                <span><strong>Komposisi Merek Timpang:</strong> Total stok Group sudah mencukupi target Min
                    ({{ $groupData['stock_qty'] }} / {{ $groupData['min_stock'] }}), sehingga saran otomatis = 0. Namun ada
                    SKU anggota yang stoknya di bawah komposisi penjualan — Anda tetap bebas mengisi Qty manual bila
                    diperlukan.</span>
            </div>
        @endif

        @if ($groupData['substitution_coverage'] > 0)
            <div class="ui-notice ui-notice--info">
                <x-ui.icon name="swap" class="w-4 h-4 mt-0.5 shrink-0" />
                <span>
                    <strong>Cakupan Substitusi Aktif:</strong>
                    @foreach ($groupData['substitution_sources'] as $src)
                        {{ $src['qty'] }} pcs kebutuhan Group ini tercakup surplus stok fisik dari
                        <strong>{{ $src['source_group_name'] }}</strong> (cabang sama). Stok fisik Group ini tetap
                        <strong>{{ $groupData['stock_qty'] }}</strong>.
                    @endforeach
                </span>
            </div>
        @endif

        {{-- Collapsible Calculation Basis & Per-Branch Read-Only Info (v1.4 §4.4, NO branch input panel per LC-PUR-PLN-14) --}}
        <details class="ui-card p-4">
            <summary
                class="text-xs font-bold text-[var(--ui-text)] cursor-pointer select-none flex items-center justify-between">
                <span>Dasar Hitungan &amp; Info Per Cabang (Read-Only · Lead Time:
                    {{ $groupData['lead_time_days'] !== null ? $groupData['lead_time_days'] . ' hr' : 'UNKNOWN' }} —
                    {{ $groupData['lead_time_source'] }})</span>
                <span class="text-[11px] font-normal text-[var(--ui-muted)]">Klik untuk buka/tutup</span>
            </summary>
            <div class="mt-3 pt-3 border-t border-[var(--ui-border)] space-y-3">
                <div class="flex flex-wrap gap-3 text-xs text-[var(--ui-muted)]">
                    <span>Periode: <strong>{{ $periodDays }} hari</strong></span>
                    <span>Safety Days: <strong>0 hari (LT-03)</strong></span>
                    <span>Threshold Group (30hr): <strong>Cepat &ge;
                            {{ $groupData['threshold_rule']['group_fast'] }}</strong> / <strong>Sedang &ge;
                            {{ $groupData['threshold_rule']['group_medium'] }}</strong>
                        ({{ $groupData['threshold_rule']['source'] }})</span>
                </div>
                <x-ui.table variant="compact" frame="boxed" label="Ringkasan Stok dan Penjualan Per Cabang">
                    <thead>
                        <tr>
                            <th>Cabang</th>
                            <th class="ui-col-center">Prioritas</th>
                            <th class="ui-col-num">Penjualan</th>
                            <th class="ui-col-num">Stok Fisik</th>
                            <th class="ui-col-num">Min</th>
                            <th class="ui-col-num">Cart</th>
                            <th class="ui-col-num">Substitusi</th>
                            <th class="ui-col-num">Masih Kurang</th>
                        </tr>
                    </thead>
                    <tbody>
                        @foreach ($groupData['branch_breakdown'] as $bb)
                            <tr>
                                <td><strong>{{ $bb['branch_code'] }}</strong> <span
                                        class="ui-sub-meta">{{ $bb['movement'] }}</span></td>
                                <td class="ui-col-center"><span
                                        class="ui-badge ui-badge--neutral">{{ $bb['priority'] }}</span></td>
                                <td class="ui-col-num">{{ $bb['sold_qty'] }}</td>
                                <td class="ui-col-num">{{ $bb['stock_qty'] }}</td>
                                <td class="ui-col-num">{{ $bb['min_stock'] }}</td>
                                <td class="ui-col-num">{{ $bb['cart_qty'] }}</td>
                                <td class="ui-col-num">{{ $bb['substitution_coverage'] }}</td>
                                <td class="ui-col-num"><strong>{{ $bb['masih_kurang'] }}</strong></td>
                            </tr>
                        @endforeach
                    </tbody>
                </x-ui.table>
            </div>
        </details>

        {{-- SKU Comparison Table (Sorted by higher sales first, LC-PUR-PLN-10) --}}
        <section class="ui-table-panel" id="detail-sku-panel" data-ui-table-panel>
            <div class="ui-table-toolbar">
                <div>
                    <h2 class="ui-table-heading">Perbandingan SKU Anggota</h2>
                    <span class="ui-sub-meta ml-3">Diurutkan penjualan tertinggi di depan · Add to Cart per SKU/baris</span>
                </div>
                <x-ui.table-expand target="detail-sku-panel" label="tabel perbandingan SKU" />
            </div>

            <x-ui.table variant="wide" frame="bleed" label="Perbandingan SKU Anggota Group">
                <thead>
                    <tr>
                        <th data-table-column="identity">Produk / SKU</th>
                        <th class="ui-col-num">Penjualan</th>
                        <th class="ui-col-num">Stok</th>
                        <th class="ui-col-num">Target SKU</th>
                        <th class="ui-col-num">Cart</th>
                        <th class="ui-col-num">Estimasi Stok</th>
                        <th class="ui-col-num">Auto Qty</th>
                        <th class="ui-col-center">Qty Pilihan</th>
                        <th class="ui-col-actions">Aksi</th>
                    </tr>
                </thead>
                <tbody>
                    @foreach ($groupData['skus'] as $sku)
                        @php $existingCart = $existingCartByItem->get($sku['item_id']); @endphp
                        <tr>
                            <td data-table-column="identity">
                                <strong>{{ $sku['name'] }}</strong>
                                <span class="ui-sub-meta">
                                    {{ $sku['ketoko_code'] }} · Brand: {{ $sku['product_brand'] }} · Harga:
                                    {{ $sku['unit_price'] !== null ? $formatRp($sku['unit_price']) . ' (' . $sku['price_source'] . ')' : 'UNKNOWN' }}
                                </span>
                                @if ($sku['no_history'])
                                    <span class="ui-badge ui-badge--neutral mt-1">Tanpa histori penjualan</span>
                                @endif
                            </td>
                            <td class="ui-col-num">
                                <strong>{{ $sku['sold_qty'] }}</strong>
                                <span class="ui-sub-meta">{{ $sku['movement'] }}</span>
                            </td>
                            <td class="ui-col-num">
                                <strong @class(['text-[var(--ui-danger)]' => $sku['stock_qty'] === 0])>{{ $sku['stock_qty'] }}</strong>
                            </td>
                            <td class="ui-col-num">
                                <strong>{{ $sku['target_sku'] !== null ? $sku['target_sku'] : 'Manual' }}</strong></td>
                            <td class="ui-col-num">
                                <strong>{{ $sku['cart_qty'] }}</strong>
                                @if ($existingCart)
                                    <span class="ui-sub-meta">Di Cart</span>
                                @endif
                            </td>
                            <td class="ui-col-num"><strong>{{ $sku['estimated_stock'] }}</strong></td>
                            <td class="ui-col-num">
                                <strong class="text-sm text-[var(--ui-primary)]">{{ $sku['auto_qty'] }}</strong>
                            </td>
                            <td class="ui-col-center">
                                <div class="ui-qty-stepper">
                                    <button type="button" onclick="stepQty({{ $sku['item_id'] }}, -1)">−</button>
                                    <input type="number" min="0" value="0"
                                        id="qty-input-{{ $sku['item_id'] }}" class="sku-qty-input"
                                        data-auto-qty="{{ $sku['auto_qty'] }}" data-manual-edited="0"
                                        oninput="this.dataset.manualEdited = this.value !== '' && Number(this.value) > 0 ? '1' : '0'">
                                    <button type="button" onclick="stepQty({{ $sku['item_id'] }}, 1)">+</button>
                                </div>
                            </td>
                            <td class="ui-col-actions">
                                <div class="inline-flex items-center gap-1.5">
                                    <x-ui.row-action type="button" variant="outline" tone="neutral"
                                        onclick="applySingleAuto({{ $sku['item_id'] }}, {{ $sku['auto_qty'] }})">
                                        Auto
                                    </x-ui.row-action>
                                    <x-ui.row-action type="button" variant="soft" tone="primary" icon="plus"
                                        onclick="submitAddToCart({
                                                 itemId: {{ $sku['item_id'] }},
                                                 itemName: @js($sku['name']),
                                                 needGroupId: {{ $groupData['group_id'] }},
                                                 expectedAutoQty: {{ $sku['auto_qty'] }},
                                                 isCrossGroup: false,
                                                 buttonEl: this
                                             })">
                                        Cart
                                    </x-ui.row-action>
                                </div>
                            </td>
                        </tr>
                    @endforeach
                </tbody>
            </x-ui.table>
        </section>

        {{-- Explicit Cross-Group Eligible Substitution Purchase (Q-PDM-GRP-11) --}}
        @if ($crossGroupCandidates->isNotEmpty())
            <section class="ui-table-panel">
                <div class="ui-table-toolbar">
                    <div>
                        <h2 class="ui-table-heading">Opsi Eksplisit: Beli SKU Substitusi Lintas Group</h2>
                        <span class="ui-sub-meta ml-3">Asal kebutuhan tetap dicatat ke
                            <strong>{{ $groupData['name'] }}</strong> secara eksklusif.</span>
                    </div>
                </div>
                <x-ui.table variant="standard" frame="bleed" label="Kandidat Substitusi Lintas Group">
                    <thead>
                        <tr>
                            <th data-table-column="identity">SKU Lintas Group</th>
                            <th>Group Asal SKU</th>
                            <th class="ui-col-center">Qty Pilihan</th>
                            <th class="ui-col-actions">Aksi</th>
                        </tr>
                    </thead>
                    <tbody>
                        @foreach ($crossGroupCandidates as $cand)
                            <tr>
                                <td data-table-column="identity">
                                    <strong>{{ $cand->name }}</strong>
                                    <span class="ui-sub-meta">{{ $cand->ketoko_code }}</span>
                                </td>
                                <td><span
                                        class="ui-badge ui-badge--sub">{{ $cand->enrichment?->group?->name ?? '-' }}</span>
                                </td>
                                <td class="ui-col-center">
                                    <div class="ui-qty-stepper">
                                        <button type="button"
                                            onclick="stepQty('cross-{{ $cand->id }}', -1)">−</button>
                                        <input type="number" min="0" value="0"
                                            id="qty-input-cross-{{ $cand->id }}">
                                        <button type="button"
                                            onclick="stepQty('cross-{{ $cand->id }}', 1)">+</button>
                                    </div>
                                </td>
                                <td class="ui-col-actions">
                                    <x-ui.row-action type="button" variant="soft" tone="primary" icon="plus"
                                        onclick="submitAddToCart({
                                                 itemId: {{ $cand->id }},
                                                 itemName: @js($cand->name),
                                                 needGroupId: {{ $groupData['group_id'] }},
                                                 expectedAutoQty: {{ $groupData['masih_kurang'] }},
                                                 isCrossGroup: true,
                                                 inputId: 'qty-input-cross-{{ $cand->id }}',
                                                 buttonEl: this
                                             })">
                                        Add Lintas Group
                                    </x-ui.row-action>
                                </td>
                            </tr>
                        @endforeach
                    </tbody>
                </x-ui.table>
            </section>
        @endif
    </x-ui.page-workspace>
@endsection

@push('scripts')
    <script>
        const PLANNING_CONTEXT = {
            branches: @json($selectedBranches),
            periodDays: {{ $periodDays }},
            stockBatchId: @json($analysis['freshness']['stock_batch_id']),
            storeUrl: @json(route('planning.cart.store')),
            csrf: document.querySelector('meta[name="csrf-token"]').content,
        };

        function stepQty(idKey, delta) {
            const input = document.getElementById('qty-input-' + idKey);
            if (!input) return;
            const next = Math.max(0, (parseInt(input.value || '0', 10) || 0) + delta);
            input.value = next;
            input.dataset.manualEdited = next > 0 ? '1' : '0';
        }

        function applySingleAuto(itemId, autoQty) {
            const input = document.getElementById('qty-input-' + itemId);
            if (!input) return;
            input.value = autoQty;
            input.dataset.manualEdited = '0';
        }

        // UX-01: Manual draft Qty reduces remaining Group normal cap for auto-fill of other rows
        const GROUP_MASIH_KURANG_CAP = {{ (int) $groupData['masih_kurang'] }};

        document.getElementById('fill-all-auto-btn')?.addEventListener('click', function() {
            const inputs = Array.from(document.querySelectorAll('.sku-qty-input'));
            let manualDraftUsed = 0;
            inputs.forEach(function(input) {
                const cur = parseInt(input.value || '0', 10) || 0;
                if (cur > 0) manualDraftUsed += cur;
            });

            let remainingCap = Math.max(0, GROUP_MASIH_KURANG_CAP - manualDraftUsed);
            inputs.forEach(function(input) {
                const cur = parseInt(input.value || '0', 10) || 0;
                const isManual = input.dataset.manualEdited === '1';
                const autoQty = parseInt(input.dataset.autoQty || '0', 10) || 0;
                if (!isManual && cur === 0 && remainingCap > 0) {
                    const fill = Math.min(autoQty, remainingCap);
                    input.value = fill;
                    remainingCap -= fill;
                }
            });
        });

        async function submitAddToCart(opts, extra = {}) {
            const inputId = opts.inputId || ('qty-input-' + opts.itemId);
            const qty = parseInt(document.getElementById(inputId)?.value || '0', 10) || 0;
            const triggerBtn = opts.buttonEl || null;
            if (qty <= 0) {
                window.AppButtons.flashError(triggerBtn);
                window.AppDialogs.info({
                    title: 'Qty Belum Diisi',
                    text: 'Masukkan Qty minimal 1 sebelum menambahkan SKU ke Cart.',
                });
                return;
            }

            window.AppButtons.setLoading(triggerBtn, true);
            let res;
            let data;
            try {
                res = await fetch(PLANNING_CONTEXT.storeUrl, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Accept': 'application/json',
                        'X-CSRF-TOKEN': PLANNING_CONTEXT.csrf,
                    },
                    body: JSON.stringify({
                        fulfilling_item_id: opts.itemId,
                        need_group_id: opts.needGroupId,
                        qty: qty,
                        branches: PLANNING_CONTEXT.branches,
                        period_days: PLANNING_CONTEXT.periodDays,
                        expected_auto_qty: opts.expectedAutoQty,
                        expected_stock_batch_id: PLANNING_CONTEXT.stockBatchId,
                        is_cross_group: opts.isCrossGroup,
                        ...extra,
                    }),
                });
                data = await res.json();
            } catch (err) {
                window.AppButtons.flashError(triggerBtn);
                window.AppDialogs.error({
                    title: 'Koneksi Terputus',
                    text: 'Gagal menghubungi server saat menyimpan ke Cart.'
                });
                return;
            }

            if (res.ok && data.status === 'ok') {
                window.AppButtons.flashSuccess(triggerBtn);
                window.location.reload();
                return;
            }
            window.AppButtons.setLoading(triggerBtn, false);

            if (data.status === 'stale') {
                const choice = await window.AppDialogs.dialog({
                    icon: 'warning',
                    title: 'Data / Rekomendasi Berubah',
                    html: `<p class="ui-help-dialog-body mb-3">${data.message}</p>
                       <div class="ui-dialog-kv">
                           <div class="ui-dialog-kv-row"><span class="ui-dialog-kv-label">Auto Qty sebelumnya</span><span class="ui-dialog-kv-value">${data.previous_auto_qty} pcs</span></div>
                           <div class="ui-dialog-kv-row"><span class="ui-dialog-kv-label">Auto Qty terbaru</span><span class="ui-dialog-kv-value">${data.current_auto_qty} pcs</span></div>
                           <div class="ui-dialog-kv-row"><span class="ui-dialog-kv-label">Qty pilihan Anda (dipertahankan)</span><span class="ui-dialog-kv-value">${data.user_qty} pcs</span></div>
                       </div>`,
                    showCancelButton: true,
                    confirmButtonText: `Tetap Masukkan Qty ${data.user_qty}`,
                    cancelButtonText: 'Batal & Muat Ulang',
                }, 'primary');
                if (choice.isConfirmed) {
                    submitAddToCart(opts, {
                        ...extra,
                        force_stale: true
                    });
                } else {
                    window.location.reload();
                }
                return;
            }

            if (data.status === 'duplicate') {
                const existingDetail = data.existing_branch_summary ? ` (${data.existing_branch_summary})` : '';
                const proposedDetail = data.proposed_branch_summary ? ` (${data.proposed_branch_summary})` : '';
                const combinedDetail = data.combined_branch_summary ? ` (${data.combined_branch_summary})` : '';
                const choice = await window.AppDialogs.dialog({
                    icon: 'question',
                    title: 'SKU Sudah Ada di Cart Aktif',
                    html: `<p class="ui-help-dialog-body mb-3"><strong>${data.item_name}</strong> sudah tercatat di Cart aktif untuk kebutuhan ini:</p>
                       <div class="ui-dialog-kv">
                           <div class="ui-dialog-kv-row"><span class="ui-dialog-kv-label">Qty saat ini di Cart</span><span class="ui-dialog-kv-value">${data.existing_qty} pcs${existingDetail}</span></div>
                           <div class="ui-dialog-kv-row"><span class="ui-dialog-kv-label">Usulan tambahan</span><span class="ui-dialog-kv-value">+${data.proposed_qty} pcs${proposedDetail}</span></div>
                           <div class="ui-dialog-kv-row"><span class="ui-dialog-kv-label">Total jika ditambahkan</span><span class="ui-dialog-kv-value">${data.combined_qty} pcs${combinedDetail}</span></div>
                       </div>
                       <p class="ui-dialog-note mt-2">Tips: Pilih <strong>Tambahkan</strong> agar jatah cabang lain yang sudah ada tetap aman. Pilih <strong>Ganti Total</strong> hanya jika ingin mengganti seluruh rincian existing.</p>`,
                    showDenyButton: true,
                    showCancelButton: true,
                    confirmButtonText: `Tambahkan (Jadi ${data.combined_qty})`,
                    denyButtonText: `Ganti Total Jadi ${data.proposed_qty}`,
                    cancelButtonText: 'Batal',
                }, 'primary');
                if (choice.isConfirmed) {
                    submitAddToCart(opts, {
                        ...extra,
                        duplicate_action: 'add'
                    });
                } else if (choice.isDenied) {
                    submitAddToCart(opts, {
                        ...extra,
                        duplicate_action: 'replace'
                    });
                }
                return;
            }

            window.AppDialogs.error({
                title: 'Gagal Menyimpan ke Cart',
                text: data.message || 'Terjadi kesalahan saat menyimpan ke Cart.',
            });
        }
    </script>
@endpush
