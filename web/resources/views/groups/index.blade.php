@extends('layouts.app')

@section('title', 'Master Group & Substitusi')

@section('content')
<x-ui.page-workspace
    layout="canvas"
    icon="layers"
    title="Master Product Group & Substitusi"
    description="1 SKU maksimal masuk 1 Group aktif · Substitusi antar-Group bersifat terarah & wajib memenuhi Required Compatible (Q-PDM-GRP-08).">
    <x-slot:actions>
        <x-ui.header-action :href="route('groups.create')" :primary="true" icon="plus">
            Buat Group Baru
        </x-ui.header-action>
    </x-slot:actions>

    <x-ui.filter-panel summary="Filter pencarian Group/Model HP, kategori 2 tingkat, mode Min Stock, dan status anggota">
        <form method="GET" action="{{ route('groups.index') }}" id="groups-filter-form" class="space-y-3">
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 items-end">
                <div>
                    <label for="gf-q" class="ui-field-label">Cari Group / Model HP</label>
                    <input id="gf-q" type="search" name="q" value="{{ $filters['q'] }}" class="ui-control" placeholder="Nama Group, kriteria, atau model HP...">
                </div>
                <div>
                    <label for="gf-cat" class="ui-field-label">Kategori (Induk ikut Anak)</label>
                    <select id="gf-cat" name="category_id" data-tom-select data-placeholder="Semua Kategori">
                        <option value="">Semua Kategori</option>
                        @foreach($categories as $cat)
                            <option value="{{ $cat->id }}" @selected($filters['category_id'] === (string) $cat->id)>{{ $cat->full_path }}</option>
                        @endforeach
                    </select>
                </div>
                <div>
                    <label for="gf-mode" class="ui-field-label">Mode Min Stock</label>
                    <select id="gf-mode" name="mode" data-tom-select="compact">
                        <option value="all" @selected($filters['mode'] === 'all')>Semua Mode</option>
                        <option value="auto" @selected($filters['mode'] === 'auto')>Automatic</option>
                        <option value="manual" @selected($filters['mode'] === 'manual')>Manual</option>
                    </select>
                </div>
                <div>
                    <label for="gf-member" class="ui-field-label">Keanggotaan SKU</label>
                    <select id="gf-member" name="member_filter" data-tom-select="compact">
                        <option value="all" @selected($filters['member_filter'] === 'all')>Semua Group</option>
                        <option value="has_members" @selected($filters['member_filter'] === 'has_members')>Sudah Ada Anggota</option>
                        <option value="empty" @selected($filters['member_filter'] === 'empty')>Group Kosong (Perlu Review)</option>
                    </select>
                </div>
            </div>
            <div class="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--ui-border)]">
                <x-ui.button type="submit" variant="solid" tone="primary" size="field" icon="filter">Terapkan Filter</x-ui.button>
                <x-ui.button :href="route('groups.index')" variant="ghost" tone="neutral" icon="refresh">Reset</x-ui.button>
            </div>
        </form>
    </x-ui.filter-panel>

    <div class="ui-table-panel" id="groups-table-panel" data-ui-table-panel>
        <div class="ui-table-toolbar">
            <div>
                <h2 class="ui-table-heading">Daftar Product Group ({{ number_format($groups->total(), 0, ',', '.') }} Group)</h2>
                <span class="ui-sub-meta">Kelola keanggotaan SKU, Required Compatible, target Min Stock, dan substitusi terarah</span>
            </div>
            <div class="ui-table-toolbar-actions">
                <x-ui.table-expand target="groups-table-panel" filterForm="#groups-filter-form" />
            </div>
        </div>

        <x-ui.table variant="standard" frame="bleed" label="Daftar Master Product Group">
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
                    <td>{{ $g->category?->full_path ?? '—' }}</td>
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
                    <td class="ui-col-num">
                        @if($g->item_enrichments_count === 0)
                            <span class="ui-badge ui-badge--warn">0 · Kosong</span>
                        @else
                            <strong>{{ $g->item_enrichments_count }}</strong>
                        @endif
                    </td>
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
                    <td colspan="7" class="text-center py-8 text-[var(--ui-muted)]">Belum ada Product Group yang cocok dengan filter.</td>
                </tr>
            @endforelse
            </tbody>
        </x-ui.table>

        <x-ui.table-footer
            :total="$groups->total()"
            :page="$groups->currentPage()"
            :perPage="$perPage"
            :lastPage="$groups->lastPage()"
            label="group" />
    </div>
</x-ui.page-workspace>
@endsection
