@extends('layouts.app')

@section('title', $isEdit ? 'Kelola Group: ' . $group->name : 'Buat Product Group Baru')

@section('content')
@php
    $selectedModelIds = old('required_model_ids', $isEdit ? $group->requiredModels->pluck('id')->all() : []);
    $deviceModelOptions = $deviceModels->mapWithKeys(fn($dm) => [$dm->id => trim(($dm->brand?->name ?? '') . ' ' . $dm->name)])->all();
@endphp

<x-ui.page-workspace
    layout="canvas"
    :backUrl="route('groups.index')"
    :title="$isEdit ? $group->name : 'Buat Product Group Baru'"
    description="Identitas Group, Mode Min Stock, Required Compatible, serta konfigurasi per cabang.">

    <form method="POST" action="{{ $isEdit ? route('groups.update', $group) : route('groups.store') }}" data-ui-dirty-guard>
        @csrf
        @if($isEdit)
            @method('PUT')
        @endif

        <div class="ui-card p-5 space-y-5">
            <div>
                <h2 class="text-sm font-bold text-[var(--ui-text)] m-0">Identitas Group, Mode Min Stock &amp; Required Compatible</h2>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                <div>
                    <label for="g-name" class="ui-field-label">Nama Product Group *</label>
                    <input id="g-name" type="text" name="name" value="{{ old('name', $group->name) }}" required class="ui-control">
                </div>

                <div>
                    <label for="g-cat" class="ui-field-label">Kategori</label>
                    <select id="g-cat" name="category_id" data-tom-select data-placeholder="— Pilih Kategori —">
                        <option value="">— Pilih Kategori —</option>
                        @foreach($categories as $cat)
                            <option value="{{ $cat->id }}" @selected((string) old('category_id', $group->category_id) === (string) $cat->id)>{{ $cat->name }}</option>
                        @endforeach
                    </select>
                </div>

                <div>
                    <label for="g-mode" class="ui-field-label">Mode Min Stock *</label>
                    <select id="g-mode" name="min_stock_mode" required class="ui-control">
                        <option value="auto" @selected(old('min_stock_mode', $group->min_stock_mode) === 'auto')>Automatic (dari penjualan)</option>
                        <option value="manual" @selected(old('min_stock_mode', $group->min_stock_mode) === 'manual')>Manual (target per cabang)</option>
                    </select>
                </div>

                <div>
                    <label for="g-lead" class="ui-field-label">Override Lead Time (Hari, opsional)</label>
                    <input id="g-lead" type="number" name="lead_time_days_override" min="0" value="{{ old('lead_time_days_override', $group->lead_time_days_override) }}" class="ui-control" placeholder="Kosong = ikut default global">
                </div>

                <div>
                    <label for="g-safety" class="ui-field-label">Override Safety Days (Hari, opsional)</label>
                    <input id="g-safety" type="number" name="safety_days_override" min="0" value="{{ old('safety_days_override', $group->safety_days_override) }}" class="ui-control" placeholder="Kosong = ikut default global">
                </div>

                <div>
                    <label for="g-criteria" class="ui-field-label">Kriteria Bisnis / Catatan Group</label>
                    <input id="g-criteria" type="text" name="business_criteria" value="{{ old('business_criteria', $group->business_criteria) }}" class="ui-control" placeholder="Contoh: LCD kompatibel penuh untuk Vivo Y21 &amp; Y22">
                </div>
            </div>

            <x-ui.chip-select
                id="group-required-models"
                name="required_model_ids[]"
                label="Required Compatible (Perangkat Wajib Didukung)"
                :options="$deviceModelOptions"
                :selected="$selectedModelIds"
                placeholder="Cari & pilih model perangkat..."
                helpTitle="Required Compatible"
                helpDescription="Semua anggota SKU yang masuk Group ini wajib mendukung perangkat terpilih. Kosongkan jika Group bersifat universal." />

            <div class="space-y-2">
                <div class="ui-field-label">Konfigurasi Per Cabang (Target Manual Min Stock &amp; Override Opsional)</div>
                <x-ui.table variant="compact" frame="boxed">
                    <thead>
                    <tr>
                        <th>Cabang</th>
                        <th>Target Min Manual (pcs)</th>
                        <th>Override Lead Time (Hari)</th>
                        <th>Override Safety Days (Hari)</th>
                    </tr>
                    </thead>
                    <tbody>
                    @foreach($branches as $b)
                        @php $cfg = $branchConfigsByBranch->get($b->id); @endphp
                        <tr>
                            <td><strong>{{ $b->code }}</strong> <span class="ui-sub-meta">{{ $b->name }}</span></td>
                            <td>
                                <input type="number" min="0" name="branch_configs[{{ $b->id }}][manual_min_stock]"
                                       value="{{ old("branch_configs.{$b->id}.manual_min_stock", $cfg?->manual_min_stock) }}"
                                       class="ui-control w-28" placeholder="0">
                            </td>
                            <td>
                                <input type="number" min="0" name="branch_configs[{{ $b->id }}][lead_time_days_override]"
                                       value="{{ old("branch_configs.{$b->id}.lead_time_days_override", $cfg?->lead_time_days_override) }}"
                                       class="ui-control w-28" placeholder="Default">
                            </td>
                            <td>
                                <input type="number" min="0" name="branch_configs[{{ $b->id }}][safety_days_override]"
                                       value="{{ old("branch_configs.{$b->id}.safety_days_override", $cfg?->safety_days_override) }}"
                                       class="ui-control w-28" placeholder="Default">
                            </td>
                        </tr>
                    @endforeach
                    </tbody>
                </x-ui.table>
            </div>

            <div class="flex flex-wrap items-center gap-2 pt-3 border-t border-[var(--ui-border)]">
                <x-ui.button type="submit" variant="solid" tone="primary" icon="check">
                    {{ $isEdit ? 'Simpan Perubahan Group' : 'Buat Group' }}
                </x-ui.button>
                <x-ui.button :href="route('groups.index')" variant="outline" tone="neutral" data-ui-form-leave>
                    Kembali
                </x-ui.button>
            </div>
        </div>
    </form>

    @if($isEdit)
        <div class="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
            {{-- Panel Anggota SKU --}}
            <div class="ui-card p-5 space-y-4">
                <div>
                    <h2 class="text-sm font-bold text-[var(--ui-text)] m-0">Anggota SKU Group Ini ({{ $members->count() }})</h2>
                    <p class="ui-sub-meta">Konfirmasi manual, tidak auto-assign.</p>
                </div>

                <x-ui.table variant="compact" frame="boxed">
                    <thead>
                    <tr>
                        <th>SKU</th>
                        <th>Merek</th>
                        <th class="ui-col-actions">Aksi</th>
                    </tr>
                    </thead>
                    <tbody>
                    @forelse($members as $m)
                        <tr>
                            <td>
                                <strong>{{ $m->enrichment?->display_name ?: $m->name }}</strong>
                                <span class="ui-sub-meta">{{ $m->ketoko_code }}</span>
                            </td>
                            <td>{{ $m->enrichment?->product_brand ?: '—' }}</td>
                            <td class="ui-col-actions">
                                <form method="POST" action="{{ route('groups.members.detach', [$group, $m]) }}"
                                      data-ui-confirm="Lepas SKU ini dari Group {{ $group->name }}?"
                                      data-ui-confirm-title="Lepas Anggota SKU"
                                      data-ui-confirm-tone="danger">
                                    @csrf
                                    @method('DELETE')
                                    <x-ui.button type="submit" variant="soft" tone="danger" size="compact">Lepas</x-ui.button>
                                </form>
                            </td>
                        </tr>
                    @empty
                        <tr>
                            <td colspan="3" class="text-center py-5 text-[var(--ui-muted)]">Belum ada anggota SKU.</td>
                        </tr>
                    @endforelse
                    </tbody>
                </x-ui.table>

                @if($candidateItems->isNotEmpty())
                    <form method="POST" action="{{ route('groups.members.attach', $group) }}" class="flex flex-wrap items-center gap-2">
                        @csrf
                        <div class="flex-1 min-w-[220px]">
                            <select name="item_id" required data-tom-select data-placeholder="Pilih kandidat SKU...">
                                @foreach($candidateItems as $cand)
                                    <option value="{{ $cand->id }}">{{ $cand->ketoko_code }} — {{ $cand->name }}</option>
                                @endforeach
                            </select>
                        </div>
                        <x-ui.button type="submit" variant="soft" tone="primary" icon="plus">Konfirmasi Masuk Group</x-ui.button>
                    </form>
                @else
                    <p class="ui-sub-meta">Tidak ada kandidat SKU tanpa Group yang memenuhi Required Compatible saat ini.</p>
                @endif
            </div>

            {{-- Panel Substitusi Terarah --}}
            <div class="ui-card p-5 space-y-4">
                <div>
                    <h2 class="text-sm font-bold text-[var(--ui-text)] m-0">Substitusi Terarah (Surplus Group Ini → Group Tujuan)</h2>
                    <p class="ui-sub-meta">Satu arah &amp; tidak otomatis transitif · Hanya memakai surplus stok fisik cabang sama.</p>
                </div>

                @if($otherGroups->isNotEmpty())
                    <form method="POST" action="{{ route('groups.substitutions.store', $group) }}" class="pb-4 border-b border-dashed border-[var(--ui-border)] space-y-2.5">
                        @csrf
                        <div class="flex flex-wrap items-center gap-2">
                            <div class="flex-1 min-w-[200px]">
                                <select name="target_group_id" required data-tom-select data-placeholder="Pilih Group tujuan...">
                                    @foreach($otherGroups as $og)
                                        <option value="{{ $og->id }}">→ {{ $og->name }}</option>
                                    @endforeach
                                </select>
                            </div>
                            <x-ui.button type="submit" variant="soft" tone="primary" icon="check">Setujui Substitusi</x-ui.button>
                        </div>
                        <input type="text" name="notes" class="ui-control" placeholder="Catatan alasan/validasi teknis (opsional)">
                    </form>
                @endif

                <x-ui.table variant="compact" frame="boxed">
                    <thead>
                    <tr>
                        <th>Group Tujuan</th>
                        <th>Catatan</th>
                        <th class="ui-col-actions">Aksi</th>
                    </tr>
                    </thead>
                    <tbody>
                    @forelse($group->outgoingSubstitutions as $sub)
                        <tr>
                            <td><strong>→ {{ $sub->targetGroup?->name }}</strong></td>
                            <td><span class="ui-sub-meta mt-0">{{ $sub->notes ?: '—' }}</span></td>
                            <td class="ui-col-actions">
                                <form method="POST" action="{{ route('groups.substitutions.destroy', [$group, $sub]) }}"
                                      data-ui-confirm="Hapus relasi substitusi ini?"
                                      data-ui-confirm-title="Hapus Substitusi"
                                      data-ui-confirm-tone="danger">
                                    @csrf
                                    @method('DELETE')
                                    <x-ui.button type="submit" variant="soft" tone="danger" size="compact" icon="trash">Hapus</x-ui.button>
                                </form>
                            </td>
                        </tr>
                    @empty
                        <tr>
                            <td colspan="3" class="text-center py-5 text-[var(--ui-muted)]">Belum ada relasi substitusi keluar.</td>
                        </tr>
                    @endforelse
                    </tbody>
                </x-ui.table>
            </div>
        </div>
    @endif
</x-ui.page-workspace>
@endsection
