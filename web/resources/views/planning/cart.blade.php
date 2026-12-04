@extends('layouts.app')

@section('title', 'Daftar Rencana (Cart)')

@section('content')
@php
    $formatRp = fn (?float $n) => $n === null ? 'UNKNOWN' : 'Rp ' . number_format($n, 0, ',', '.');
    $statusNav = [
        ['label' => 'Aktif', 'href' => route('planning.cart.index', ['status' => 'active']), 'active' => $statusFilter === 'active'],
        ['label' => 'Selesai Dieksekusi', 'href' => route('planning.cart.index', ['status' => 'completed']), 'active' => $statusFilter === 'completed'],
        ['label' => 'Dibatalkan', 'href' => route('planning.cart.index', ['status' => 'cancelled']), 'active' => $statusFilter === 'cancelled'],
        ['label' => 'Semua Riwayat', 'href' => route('planning.cart.index', ['status' => 'all']), 'active' => $statusFilter === 'all'],
    ];
@endphp

<x-ui.page-workspace
    canvas
    icon="cart"
    title="Daftar Rencana Pembelian (Cart)"
    description="Daftar SKU terencana beserta asal kebutuhan Group & kontribusi cabang. Siap diekspor ke Excel untuk eksekusi manual.">
    <x-slot:actions>
        <x-ui.button :href="route('planning.cart.export', ['status' => $statusFilter])" variant="gradient" tone="primary" icon="download">
            Download Excel (.xlsx)
        </x-ui.button>
        @if($session && $activeCartCount > 0)
            <form method="POST" action="{{ route('planning.cart.session-status', $session) }}"
                  data-ui-confirm="Tandai seluruh baris aktif di sesi Cart ini sebagai Selesai Dieksekusi? Item tidak akan lagi dihitung sebagai Pipeline aktif."
                  data-ui-confirm-title="Selesaikan Semua Baris Aktif?"
                  data-ui-confirm-ok="Ya, Selesaikan Semua">
                @csrf
                <input type="hidden" name="status" value="completed">
                <x-ui.header-action type="submit" :primary="true" icon="check">
                    Selesaikan Semua Aktif
                </x-ui.header-action>
            </form>
        @endif
    </x-slot:actions>

    <div class="ui-metrics-grid">
        <x-ui.metric-card label="Baris Rencana Aktif" :value="$activeCartCount" sub="Hanya status Aktif yang masuk Pipeline" />
        <x-ui.metric-card label="Total Qty Aktif" :value="$totalActiveQty . ' pcs'" sub="Dalam base unit (bukan MOQ/pack)" />
        <x-ui.metric-card
            feature
            label="Estimasi Belanja Cart Aktif"
            :value="$formatRp($totalAdvisorySpend)"
            :sub="'Panduan rencana · Bukan komitmen PO' . ($unknownPriceCount > 0 ? ' · ' . $unknownPriceCount . ' baris UNKNOWN' : '')" />
    </div>

    <section class="ui-table-panel" id="cart-table-panel" data-ui-table-panel>
        <x-ui.section-nav :items="$statusNav" label="Filter status daftar rencana" />

        <div class="ui-table-toolbar">
            <h2 class="ui-table-heading">Baris Rencana Pembelian</h2>
            <x-ui.table-expand target="cart-table-panel" label="tabel daftar rencana" />
        </div>

        <x-ui.table variant="wide" frame="bleed" label="Daftar Rencana Pembelian (Cart)">
            <thead>
            <tr>
                <th class="ui-col-center">Status</th>
                <th data-table-column="identity">SKU Pemenuh</th>
                <th>Asal Kebutuhan &amp; Cabang (Provenance)</th>
                <th class="ui-col-num">Auto Qty</th>
                <th class="ui-col-center">Qty Final</th>
                <th class="ui-col-num">Estimasi Harga</th>
                <th class="ui-col-actions">Aksi</th>
            </tr>
            </thead>
            <tbody>
            @forelse($items as $ci)
                @php
                    $basis = $ci->analysis_basis_json ?? [];
                    $contribs = $basis['branch_contributions'] ?? [];
                    $statusBadge = match ($ci->status) {
                        'active' => ['ui-badge--sub', 'Aktif'],
                        'completed' => ['ui-badge--cukup', 'Selesai'],
                        default => ['ui-badge--neutral', 'Dibatalkan'],
                    };
                @endphp
                <tr>
                    <td class="ui-col-center">
                        <span class="ui-badge {{ $statusBadge[0] }}">{{ $statusBadge[1] }}</span>
                        <span class="ui-sub-meta">{{ $ci->created_at?->format('d M H:i') }}</span>
                    </td>
                    <td data-table-column="identity">
                        <strong>{{ $ci->fulfillingItem?->name ?? '-' }}</strong>
                        <span class="ui-sub-meta">
                            {{ $ci->fulfillingItem?->ketoko_code ?? '-' }}
                            @if($ci->is_cross_group)
                                · <span class="ui-badge ui-badge--warn">Lintas Group</span>
                            @endif
                        </span>
                    </td>
                    <td>
                        <strong>{{ $ci->needGroup?->name ?? 'Tanpa Group (Per SKU)' }}</strong>
                        <span class="ui-sub-meta">
                            Periode {{ $ci->analysis_period_days }} hari ·
                            @forelse($contribs as $bCode => $bQty)
                                <span class="ui-badge ui-badge--neutral">{{ $bCode }}: {{ $bQty }}</span>
                            @empty
                                -
                            @endforelse
                        </span>
                    </td>
                    <td class="ui-col-num"><strong>{{ $ci->auto_qty_at_add ?? '-' }}</strong></td>
                    <td class="ui-col-center">
                        @if($ci->status === 'active')
                            <form method="POST" action="{{ route('planning.cart.update-qty', $ci) }}" class="inline-flex items-center gap-1.5">
                                @csrf
                                @method('PATCH')
                                <input type="number" name="qty_final" min="1" value="{{ $ci->qty_final }}" class="ui-control !w-[72px] !min-h-[32px] !py-1 !text-center">
                                <x-ui.row-action type="submit" variant="outline" tone="neutral">Simpan</x-ui.row-action>
                            </form>
                        @else
                            <strong>{{ $ci->qty_final }} pcs</strong>
                        @endif
                    </td>
                    <td class="ui-col-num">
                        @if($ci->resolved_unit_price !== null)
                            <strong>{{ $formatRp($ci->resolved_unit_price * $ci->qty_final) }}</strong>
                            <span class="ui-sub-meta">{{ $formatRp($ci->resolved_unit_price) }}/pcs ({{ $ci->resolved_price_source }})</span>
                        @else
                            <strong>UNKNOWN</strong>
                            <span class="ui-sub-meta">Belum ada referensi harga</span>
                        @endif
                    </td>
                    <td class="ui-col-actions">
                        <div class="inline-flex items-center gap-1.5">
                            @if($ci->status === 'active')
                                <form method="POST" action="{{ route('planning.cart.update-status', $ci) }}">
                                    @csrf
                                    @method('PATCH')
                                    <input type="hidden" name="status" value="completed">
                                    <x-ui.row-action type="submit" variant="soft" tone="success" icon="check">Selesai</x-ui.row-action>
                                </form>
                                <form method="POST" action="{{ route('planning.cart.update-status', $ci) }}"
                                      data-ui-confirm="Batalkan baris rencana ini? Kebutuhan akan kembali terbuka di halaman Rencana Pembelian."
                                      data-ui-confirm-title="Batalkan Baris Rencana?"
                                      data-ui-confirm-tone="danger">
                                    @csrf
                                    @method('PATCH')
                                    <input type="hidden" name="status" value="cancelled">
                                    <x-ui.row-action type="submit" variant="soft" tone="danger">Batalkan</x-ui.row-action>
                                </form>
                            @else
                                <form method="POST" action="{{ route('planning.cart.update-status', $ci) }}">
                                    @csrf
                                    @method('PATCH')
                                    <input type="hidden" name="status" value="active">
                                    <x-ui.row-action type="submit" variant="outline" tone="neutral">Aktifkan Lagi</x-ui.row-action>
                                </form>
                            @endif
                        </div>
                    </td>
                </tr>
            @empty
                <tr>
                    <td colspan="7" class="text-center py-8 text-[var(--ui-muted)]">
                        Belum ada baris rencana pada filter status ini.
                    </td>
                </tr>
            @endforelse
            </tbody>
        </x-ui.table>
    </section>
</x-ui.page-workspace>
@endsection
