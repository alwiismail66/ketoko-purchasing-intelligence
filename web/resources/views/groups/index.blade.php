@extends('layouts.app')

@section('title', 'Master Group & Substitusi')

@section('content')
<x-ui.page-workspace
    layout="canvas"
    icon="layers"
    title="Master Product Group & Substitusi"
    description="1 SKU maksimal masuk 1 Group aktif · Substitusi antar-Group bersifat terarah & wajib disetujui.">
    <x-slot:actions>
        <x-ui.header-action :href="route('groups.create')" :primary="true" icon="plus">
            Buat Group Baru
        </x-ui.header-action>
    </x-slot:actions>

    <div class="ui-table-panel" id="groups-table-panel" data-ui-table-panel>
        <div class="ui-table-toolbar">
            <div>
                <h2 class="ui-table-heading">Daftar Product Group ({{ $groups->count() }} Group)</h2>
                <span class="ui-sub-meta">Kelola keanggotaan SKU, Required Compatible, target Min Stock, dan substitusi terarah</span>
            </div>
            <div class="ui-table-toolbar-actions">
                <x-ui.table-expand target="groups-table-panel" />
            </div>
        </div>

        <x-ui.table variant="standard" frame="bleed">
            <thead>
            <tr>
                <th data-table-column="identity">Product Group</th>
                <th>Kategori</th>
                <th>Required Compatible</th>
                <th class="ui-col-center">Mode Min Stock</th>
                <th class="ui-col-num">Anggota SKU</th>
                <th>Relasi Substitusi Disetujui</th>
                <th class="ui-col-actions">Aksi</th>
            </tr>
            </thead>
            <tbody>
            @forelse($groups as $g)
                <tr>
                    <td data-table-column="identity">
                        <strong>{{ $g->name }}</strong>
                        @if($g->business_criteria)
                            <span class="ui-sub-meta">{{ $g->business_criteria }}</span>
                        @endif
                    </td>
                    <td>{{ $g->category?->name ?? '—' }}</td>
                    <td>
                        <div class="flex flex-wrap gap-1">
                            @forelse($g->requiredModels as $m)
                                <span class="ui-badge ui-badge--neutral">{{ $m->name }}</span>
                            @empty
                                <span class="ui-sub-meta mt-0">Universal / Bebas</span>
                            @endforelse
                        </div>
                    </td>
                    <td class="ui-col-center">
                        <span class="ui-badge {{ $g->min_stock_mode === 'manual' ? 'ui-badge--warn' : 'ui-badge--sub' }}">
                            {{ strtoupper($g->min_stock_mode) }}
                        </span>
                    </td>
                    <td class="ui-col-num"><strong>{{ $g->item_enrichments_count }}</strong></td>
                    <td>
                        <div class="flex flex-wrap gap-1">
                            @foreach($g->outgoingSubstitutions as $sub)
                                <span class="ui-badge ui-badge--cukup">→ {{ $sub->targetGroup?->name }}</span>
                            @endforeach
                            @foreach($g->incomingSubstitutions as $sub)
                                <span class="ui-badge ui-badge--monitor">← dari {{ $sub->sourceGroup?->name }}</span>
                            @endforeach
                            @if($g->outgoingSubstitutions->isEmpty() && $g->incomingSubstitutions->isEmpty())
                                <span class="ui-sub-meta mt-0">—</span>
                            @endif
                        </div>
                    </td>
                    <td class="ui-col-actions">
                        <div class="ui-row-actions-group">
                            <x-ui.row-action :href="route('groups.edit', $g)" icon="edit">Kelola</x-ui.row-action>
                            <x-ui.action-menu :heading="$g->name" label="Aksi lainnya">
                                <x-ui.action-menu-item :href="route('groups.edit', $g)" icon="edit">Kelola Group &amp; Substitusi</x-ui.action-menu-item>
                                <x-ui.action-menu-item :href="route('planning.index', ['q' => $g->name])" icon="planning">Lihat di Rencana Pembelian</x-ui.action-menu-item>
                            </x-ui.action-menu>
                        </div>
                    </td>
                </tr>
            @empty
                <tr>
                    <td colspan="7" class="text-center py-8 text-[var(--ui-muted)]">Belum ada Product Group.</td>
                </tr>
            @endforelse
            </tbody>
        </x-ui.table>
    </div>
</x-ui.page-workspace>
@endsection
