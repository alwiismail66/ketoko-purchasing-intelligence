@extends('layouts.app')

@section('title', 'Detail SKU Non-Group: ' . $itemData['name'])

@section('content')
@php
    $formatRp = fn (?float $n) => $n === null ? 'UNKNOWN' : 'Rp ' . number_format($n, 0, ',', '.');
    $priorityTone = match ($itemData['priority']) {
        'P1' => 'danger',
        'P2' => 'warning',
        'P3' => 'warning',
        'Perlu Review' => 'warning',
        'Monitor' => 'monitor',
        default => 'success',
    };
@endphp

<x-ui.page-workspace
    :title="$itemData['name']"
    :description="'SKU Non-Group Mandiri · ' . $itemData['ketoko_code'] . ' · Scope: ' . implode(', ', $selectedBranches) . ' · Periode ' . $periodDays . ' hari'"
    :backUrl="$backUrl"
    backLabel="Kembali ke Rencana Pembelian"
    bodyClass="space-y-4">
    <x-slot:actions>
        <x-ui.header-action :href="route('items.edit', ['item' => $itemData['item_id'], 'tab' => 'planning'])" :primary="false" icon="settings">
            Atur Target / Lead Time SKU
        </x-ui.header-action>
        <x-ui.header-action :href="route('planning.cart.index')" :primary="true" icon="cart">
            Lihat Cart ({{ $activeCartCount }})
        </x-ui.header-action>
    </x-slot:actions>

    <div class="ui-metrics-grid">
        <x-ui.metric-card
            label="Prioritas Risiko"
            :value="$itemData['priority']"
            :sub="'Mode ' . strtoupper($itemData['min_stock_mode']) . ' · ' . $itemData['movement']"
            :tone="$priorityTone" />
        <x-ui.metric-card
            label="Stok Fisik / Min SKU"
            :value="$itemData['stock_qty'] . ' / ' . $itemData['min_stock']"
            :sub="'Total terjual: ' . $itemData['sold_qty'] . ' pcs'" />
        <x-ui.metric-card
            label="Cart Aktif SKU Ini"
            :value="$itemData['cart_qty'] . ' pcs'"
            :sub="'Estimasi Stok: ' . $itemData['estimated_stock'] . ' pcs'" />
        <x-ui.metric-card
            label="Masih Kurang"
            :value="$itemData['masih_kurang'] . ' pcs'"
            :sub="'Harga ref: ' . ($itemData['unit_price'] !== null ? $formatRp($itemData['unit_price']) . ' (' . $itemData['price_source'] . ')' : 'UNKNOWN')"
            :tone="$itemData['masih_kurang'] > 0 ? 'danger' : 'success'" />
    </div>

    {{-- Collapsible Calculation Basis & Per-Branch Read-Only Info --}}
    <details class="ui-card p-4">
        <summary class="text-xs font-bold text-[var(--ui-text)] cursor-pointer select-none flex items-center justify-between">
            <span>Dasar Hitungan &amp; Info Per Cabang (Read-Only · Lead Time: {{ $itemData['lead_time_days'] !== null ? $itemData['lead_time_days'] . ' hr' : 'UNKNOWN' }} — {{ $itemData['lead_time_source'] }})</span>
            <span class="text-[11px] font-normal text-[var(--ui-muted)]">Klik untuk buka/tutup</span>
        </summary>
        <div class="mt-3 pt-3 border-t border-[var(--ui-border)] space-y-3">
            <div class="flex flex-wrap gap-3 text-xs text-[var(--ui-muted)]">
                <span>Full Name: <strong class="text-[var(--ui-text)]">{{ $itemData['full_name'] }}</strong></span>
                <span>Brand: <strong>{{ $itemData['product_brand'] }}</strong></span>
                <span>Safety Days: <strong>0 hari (LT-03)</strong></span>
            </div>
            <x-ui.table variant="compact" frame="boxed" label="Ringkasan Stok dan Penjualan Per Cabang SKU Non-Group">
                <thead>
                <tr>
                    <th>Cabang</th>
                    <th class="ui-col-center">Mode</th>
                    <th class="ui-col-center">Prioritas</th>
                    <th class="ui-col-num">Penjualan</th>
                    <th class="ui-col-num">Stok Fisik</th>
                    <th class="ui-col-num">Min</th>
                    <th class="ui-col-num">Cart</th>
                    <th class="ui-col-num">Masih Kurang</th>
                </tr>
                </thead>
                <tbody>
                @foreach($itemData['branch_breakdown'] as $bb)
                    <tr>
                        <td><strong>{{ $bb['branch_code'] }}</strong> <span class="ui-sub-meta">{{ $bb['movement'] }}</span></td>
                        <td class="ui-col-center"><span class="ui-badge ui-badge--neutral">{{ strtoupper($bb['mode']) }}</span></td>
                        <td class="ui-col-center"><span class="ui-badge ui-badge--neutral">{{ $bb['priority'] }}</span></td>
                        <td class="ui-col-num">{{ $bb['sold_qty'] }}</td>
                        <td class="ui-col-num">{{ $bb['stock_qty'] }}</td>
                        <td class="ui-col-num">{{ $bb['min_stock'] }}</td>
                        <td class="ui-col-num">{{ $bb['cart_qty'] }}</td>
                        <td class="ui-col-num"><strong>{{ $bb['masih_kurang'] }}</strong></td>
                    </tr>
                @endforeach
                </tbody>
            </x-ui.table>
        </div>
    </details>

    {{-- 9-Column Detail Table (UX-01, same semantics as Group Detail without fake member list) --}}
    <section class="ui-table-panel">
        <div class="ui-table-toolbar">
            <div>
                <h2 class="ui-table-heading">Kebutuhan SKU Mandiri (Non-Group)</h2>
                <span class="ui-sub-meta">Tinjau Auto Qty, isi Qty manual, lalu Add to Cart</span>
            </div>
        </div>

        <x-ui.table variant="wide" frame="bleed" label="Detail Kebutuhan SKU Mandiri">
            <thead>
            <tr>
                <th data-table-column="identity">Produk / SKU</th>
                <th class="ui-col-num">Penjualan</th>
                <th class="ui-col-num">Stok</th>
                <th class="ui-col-num">Min Stock</th>
                <th class="ui-col-num">Cart</th>
                <th class="ui-col-num">Estimasi Stok</th>
                <th class="ui-col-num">Auto Qty</th>
                <th class="ui-col-center">Qty Pilihan</th>
                <th class="ui-col-actions">Aksi</th>
            </tr>
            </thead>
            <tbody>
            <tr>
                <td data-table-column="identity">
                    <strong title="{{ $itemData['full_name'] }}">{{ $itemData['name'] }}</strong>
                    <span class="ui-sub-meta">
                        {{ $itemData['ketoko_code'] }} · Brand: {{ $itemData['product_brand'] }} · {{ $itemData['category_name'] }}
                    </span>
                </td>
                <td class="ui-col-num">
                    <strong>{{ $itemData['sold_qty'] }}</strong>
                    <span class="ui-sub-meta">{{ $itemData['movement'] }}</span>
                </td>
                <td class="ui-col-num">
                    <strong @class(['text-[var(--ui-danger)]' => $itemData['stock_qty'] === 0])>{{ $itemData['stock_qty'] }}</strong>
                </td>
                <td class="ui-col-num"><strong>{{ $itemData['min_stock'] }}</strong></td>
                <td class="ui-col-num">
                    <strong>{{ $itemData['cart_qty'] }}</strong>
                    @if($existingCart)
                        <span class="ui-sub-meta">Di Cart</span>
                    @endif
                </td>
                <td class="ui-col-num"><strong>{{ $itemData['estimated_stock'] }}</strong></td>
                <td class="ui-col-num"><strong class="text-sm text-[var(--ui-primary)]">{{ $itemData['auto_qty'] }}</strong></td>
                <td class="ui-col-center">
                    <div class="ui-qty-stepper">
                        <button type="button" onclick="stepSingleQty(-1)">−</button>
                        <input type="number" min="0" value="0" id="ng-qty-input">
                        <button type="button" onclick="stepSingleQty(1)">+</button>
                    </div>
                </td>
                <td class="ui-col-actions">
                    <div class="inline-flex items-center gap-1.5">
                        <x-ui.row-action type="button" variant="outline" tone="neutral"
                                         onclick="document.getElementById('ng-qty-input').value = {{ (int) $itemData['auto_qty'] }}">
                            Auto
                        </x-ui.row-action>
                        <x-ui.row-action type="button" variant="soft" tone="primary" icon="plus"
                                         onclick="submitNonGroupCart(this)">
                            Cart
                        </x-ui.row-action>
                    </div>
                </td>
            </tr>
            </tbody>
        </x-ui.table>
    </section>
</x-ui.page-workspace>
@endsection

@push('scripts')
<script>
    const NG_CONTEXT = {
        itemId: {{ (int) $itemData['item_id'] }},
        itemName: @json($itemData['name']),
        expectedAutoQty: {{ (int) $itemData['auto_qty'] }},
        branches: @json($selectedBranches),
        periodDays: {{ $periodDays }},
        stockBatchId: @json($analysis['freshness']['stock_batch_id']),
        storeUrl: @json(route('planning.cart.store')),
        csrf: document.querySelector('meta[name="csrf-token"]').content,
    };

    function stepSingleQty(delta) {
        const inp = document.getElementById('ng-qty-input');
        if (!inp) return;
        inp.value = Math.max(0, (parseInt(inp.value || '0', 10) || 0) + delta);
    }

    async function submitNonGroupCart(triggerBtn, extra = {}) {
        const qty = parseInt(document.getElementById('ng-qty-input')?.value || '0', 10) || 0;
        if (qty <= 0) {
            window.AppButtons.flashError(triggerBtn);
            window.AppDialogs.info({ title: 'Qty Belum Diisi', text: 'Masukkan Qty minimal 1 sebelum menambahkan ke Cart.' });
            return;
        }

        window.AppButtons.setLoading(triggerBtn, true);
        let res, data;
        try {
            res = await fetch(NG_CONTEXT.storeUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'X-CSRF-TOKEN': NG_CONTEXT.csrf },
                body: JSON.stringify({
                    fulfilling_item_id: NG_CONTEXT.itemId,
                    need_group_id: null,
                    qty: qty,
                    branches: NG_CONTEXT.branches,
                    period_days: NG_CONTEXT.periodDays,
                    expected_auto_qty: NG_CONTEXT.expectedAutoQty,
                    expected_stock_batch_id: NG_CONTEXT.stockBatchId,
                    is_cross_group: false,
                    ...extra,
                }),
            });
            data = await res.json();
        } catch (err) {
            window.AppButtons.flashError(triggerBtn);
            window.AppDialogs.error({ title: 'Koneksi Terputus', text: 'Gagal menghubungi server.' });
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
                           <div class="ui-dialog-kv-row"><span class="ui-dialog-kv-label">Qty pilihan Anda</span><span class="ui-dialog-kv-value">${data.user_qty} pcs</span></div>
                       </div>`,
                showCancelButton: true,
                confirmButtonText: `Tetap Masukkan Qty ${data.user_qty}`,
                cancelButtonText: 'Batal & Muat Ulang',
            }, 'primary');
            if (choice.isConfirmed) submitNonGroupCart(triggerBtn, { ...extra, force_stale: true });
            else window.location.reload();
            return;
        }

        if (data.status === 'duplicate') {
            const existingDetail = data.existing_branch_summary ? ` (${data.existing_branch_summary})` : '';
            const proposedDetail = data.proposed_branch_summary ? ` (${data.proposed_branch_summary})` : '';
            const combinedDetail = data.combined_branch_summary ? ` (${data.combined_branch_summary})` : '';
            const choice = await window.AppDialogs.dialog({
                icon: 'question',
                title: 'SKU Sudah Ada di Cart Aktif',
                html: `<p class="ui-help-dialog-body mb-3"><strong>${data.item_name}</strong> sudah tercatat di Cart aktif:</p>
                       <div class="ui-dialog-kv">
                           <div class="ui-dialog-kv-row"><span class="ui-dialog-kv-label">Qty saat ini di Cart</span><span class="ui-dialog-kv-value">${data.existing_qty} pcs${existingDetail}</span></div>
                           <div class="ui-dialog-kv-row"><span class="ui-dialog-kv-label">Usulan tambahan</span><span class="ui-dialog-kv-value">+${data.proposed_qty} pcs${proposedDetail}</span></div>
                           <div class="ui-dialog-kv-row"><span class="ui-dialog-kv-label">Total jika ditambahkan</span><span class="ui-dialog-kv-value">${data.combined_qty} pcs${combinedDetail}</span></div>
                       </div>`,
                showDenyButton: true,
                showCancelButton: true,
                confirmButtonText: `Tambahkan (Jadi ${data.combined_qty})`,
                denyButtonText: `Ganti Total Jadi ${data.proposed_qty}`,
                cancelButtonText: 'Batal',
            }, 'primary');
            if (choice.isConfirmed) submitNonGroupCart(triggerBtn, { ...extra, duplicate_action: 'add' });
            else if (choice.isDenied) submitNonGroupCart(triggerBtn, { ...extra, duplicate_action: 'replace' });
            return;
        }

        window.AppDialogs.error({ title: 'Gagal Menyimpan', text: data.message || 'Terjadi kesalahan.' });
    }
</script>
@endpush
