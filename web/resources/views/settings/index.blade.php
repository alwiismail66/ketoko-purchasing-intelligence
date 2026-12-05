@extends('layouts.app')

@section('title', 'Pengaturan Sistem')

@section('content')
@php
    $settingsNav = [
        [
            'label' => 'Default Lead Time & Periode',
            'href' => route('settings.index', ['tab' => 'planning']),
            'active' => $tab === 'planning',
        ],
        [
            'label' => 'Threshold Movement',
            'href' => route('settings.index', ['tab' => 'movement']),
            'active' => $tab === 'movement',
        ],
        [
            'label' => 'Cabang / Gudang',
            'href' => route('settings.index', ['tab' => 'branches']),
            'active' => $tab === 'branches',
            'count' => $branches->where('is_active', true)->count(),
        ],
    ];
@endphp

<x-ui.page-workspace
    layout="workspace"
    icon="settings"
    title="Pengaturan Perencanaan & Cabang"
    description="Atur Default Lead Time global, kebijakan Threshold Movement (ekuivalen 30 hari), dan daftar Cabang/Gudang aktif.">
    <x-slot:actions>
        <x-ui.header-action :href="route('brands.index')" :primary="false" icon="tag">
            Master Referensi
        </x-ui.header-action>
    </x-slot:actions>

    <div class="ui-card overflow-hidden">
        <x-ui.section-nav :items="$settingsNav" label="Navigasi Pengaturan" />
    </div>

    {{-- TAB 1: DEFAULT LEAD TIME & PERIODE (LT-03: Safety Days Ditunda) --}}
    @if($tab === 'planning')
        @if((int) $settings['default_lead_time_days'] === 0)
            <div class="ui-notice ui-notice--warn">
                <x-ui.icon name="alert" class="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                    <strong>Perhatian:</strong> Default Lead Time Global saat ini bernilai <strong>0 hari</strong>. Produk mode Auto yang mengandalkan default global akan menghasilkan target Min Stock 0.
                </div>
            </div>
        @endif

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
            <div class="ui-card p-5 space-y-4">
                <div>
                    <h2 class="text-sm font-bold text-[var(--ui-text)] m-0">Parameter Perencanaan Global</h2>
                    <p class="ui-sub-meta">Berlaku sebagai fallback tingkat 4 (LT-02/03) bila Produk–Supplier, Supplier, dan Group/SKU belum memiliki Lead Time spesifik.</p>
                </div>

                <form method="POST" action="{{ route('settings.update') }}" data-ui-dirty-guard class="space-y-4">
                    @csrf
                    @method('PUT')

                    <div class="space-y-3.5">
                        <div>
                            <label for="s-lead" class="ui-field-label">Default Lead Time Global (Hari Kalender)</label>
                            <input id="s-lead" type="number" name="default_lead_time_days" min="0" max="365"
                                   value="{{ old('default_lead_time_days', $settings['default_lead_time_days']) }}" required class="ui-control">
                        </div>

                        <div>
                            <label for="s-presets" class="ui-field-label">Preset Periode Penjualan (Hari, pisahkan koma)</label>
                            <input id="s-presets" type="text" name="period_presets" value="{{ old('period_presets', $periodPresetsText) }}" required class="ui-control" placeholder="7, 14, 30, 60, 90">
                        </div>
                    </div>

                    <x-ui.button type="submit" variant="solid" tone="primary" icon="check">Simpan Pengaturan</x-ui.button>
                </form>
            </div>

            <div class="ui-card p-5 space-y-3">
                <h2 class="text-sm font-bold text-[var(--ui-text)] m-0">Ringkasan Kebijakan Baseline v0.8 (LT-03)</h2>
                <div class="ui-notice ui-notice--info">
                    <x-ui.icon name="info" class="w-4 h-4 shrink-0 mt-0.5 text-[var(--ui-primary)]" />
                    <div>
                        <strong>Safety Days Ditunda (Efektif 0 Hari):</strong> Sesuai keputusan <code>LT-03</code>, baseline awal menggunakan rumus
                        <code>Auto Min = CEIL(rata-rata harian × Lead Time)</code> tanpa buffer Safety Days tambahan.
                    </div>
                </div>
                <div class="text-xs text-[var(--ui-muted)] space-y-1.5 leading-relaxed">
                    <div><strong>Urutan Fallback Lead Time Efektif:</strong></div>
                    <ol class="list-decimal pl-5 space-y-1">
                        <li>Lead Time Produk–Supplier referensi yang dipilih</li>
                        <li>Default Lead Time Supplier tersebut</li>
                        <li>Planning Lead Time Group (anggota Group) atau Planning Lead Time SKU (Non-Group)</li>
                        <li><strong>Default Lead Time Global</strong> (diatur di halaman ini)</li>
                        <li><code>UNKNOWN</code> jika semua kosong (tidak pernah dianggap 0 otomatis)</li>
                    </ol>
                </div>
            </div>
        </div>

    {{-- TAB 2: THRESHOLD MOVEMENT + PREVIEW DISTRIBUSI (MOV-01..07R) --}}
    @elseif($tab === 'movement')
        @if($movementPreview)
            <div class="ui-metrics-grid">
                <x-ui.metric-card label="Preview Group Cepat" :value="$movementPreview['group_dist']['Cepat'] . ' / ' . $movementPreview['group_total']" :sub="$movementPreview['group_total'] > 0 ? round(($movementPreview['group_dist']['Cepat'] / $movementPreview['group_total']) * 100) . '% Group' : '0%'" tone="success" icon="sparkles" />
                <x-ui.metric-card label="Preview Group Sedang / Lambat" :value="$movementPreview['group_dist']['Sedang'] . ' / ' . $movementPreview['group_dist']['Lambat']" :sub="'Tanpa Jual: ' . $movementPreview['group_dist']['Tanpa Penjualan']" tone="monitor" icon="chart" />
                <x-ui.metric-card label="Preview SKU Cepat" :value="$movementPreview['sku_dist']['Cepat'] . ' / ' . $movementPreview['sku_total']" :sub="$movementPreview['sku_total'] > 0 ? round(($movementPreview['sku_dist']['Cepat'] / $movementPreview['sku_total']) * 100) . '% SKU' : '0%'" tone="primary" icon="box" />
                <x-ui.metric-card label="Basis Preview" :value="$movementPreview['branch_count'] . ' Cabang'" sub="Rata-rata ekuivalen 30 hari/cabang (MOV-07R)" icon="layers" />
            </div>
        @endif

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
            {{-- Default Global Movement --}}
            <div class="ui-card p-5 space-y-4">
                <div>
                    <h2 class="text-sm font-bold text-[var(--ui-text)] m-0">1. Threshold Default Global (Ekuivalen 30 Hari)</h2>
                    <p class="ui-sub-meta">Wajib memenuhi <code>Cepat &gt; Sedang &gt; 0</code>. Group dan SKU memiliki batas terpisah (MOV-04/05).</p>
                </div>

                <form method="POST" action="{{ route('settings.movement.global') }}" data-ui-dirty-guard class="space-y-4">
                    @csrf
                    @method('PUT')

                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div>
                            <label for="mg-fast" class="ui-field-label">Group — Batas Cepat (&ge; pcs/30hr)</label>
                            <input id="mg-fast" type="number" step="0.1" min="0.1" name="group_fast_min_30d"
                                   value="{{ old('group_fast_min_30d', $globalThreshold->group_fast_min_30d) }}" required class="ui-control">
                        </div>
                        <div>
                            <label for="mg-med" class="ui-field-label">Group — Batas Sedang (&ge; pcs/30hr)</label>
                            <input id="mg-med" type="number" step="0.1" min="0.1" name="group_medium_min_30d"
                                   value="{{ old('group_medium_min_30d', $globalThreshold->group_medium_min_30d) }}" required class="ui-control">
                        </div>
                        <div>
                            <label for="ms-fast" class="ui-field-label">SKU — Batas Cepat (&ge; pcs/30hr)</label>
                            <input id="ms-fast" type="number" step="0.1" min="0.1" name="sku_fast_min_30d"
                                   value="{{ old('sku_fast_min_30d', $globalThreshold->sku_fast_min_30d) }}" required class="ui-control">
                        </div>
                        <div>
                            <label for="ms-med" class="ui-field-label">SKU — Batas Sedang (&ge; pcs/30hr)</label>
                            <input id="ms-med" type="number" step="0.1" min="0.1" name="sku_medium_min_30d"
                                   value="{{ old('sku_medium_min_30d', $globalThreshold->sku_medium_min_30d) }}" required class="ui-control">
                        </div>
                    </div>

                    <x-ui.button type="submit" variant="solid" tone="primary" icon="check">Simpan Default Global</x-ui.button>
                </form>
            </div>

            {{-- Override per Kategori --}}
            <div class="ui-card p-5 space-y-4">
                <div>
                    <h2 class="text-sm font-bold text-[var(--ui-text)] m-0">2. Tambah / Ubah Override Per Kategori</h2>
                    <p class="ui-sub-meta">Opsional. Subkategori tanpa override otomatis mewarisi induknya lalu Default Global.</p>
                </div>

                <form method="POST" action="{{ route('settings.movement.category') }}" class="space-y-3.5">
                    @csrf
                    <div>
                        <label for="mc-cat" class="ui-field-label">Pilih Kategori *</label>
                        <select id="mc-cat" name="category_id" required data-tom-select data-placeholder="Pilih kategori...">
                            <option value="">Pilih kategori...</option>
                            @foreach($categories as $cat)
                                <option value="{{ $cat->id }}">{{ $cat->full_path }}</option>
                            @endforeach
                        </select>
                    </div>
                    <div class="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        <div>
                            <label for="mc-gf" class="ui-field-label">Group Cepat</label>
                            <input id="mc-gf" type="number" step="0.1" min="0.1" name="group_fast_min_30d" value="{{ $globalThreshold->group_fast_min_30d }}" required class="ui-control">
                        </div>
                        <div>
                            <label for="mc-gm" class="ui-field-label">Group Sedang</label>
                            <input id="mc-gm" type="number" step="0.1" min="0.1" name="group_medium_min_30d" value="{{ $globalThreshold->group_medium_min_30d }}" required class="ui-control">
                        </div>
                        <div>
                            <label for="mc-sf" class="ui-field-label">SKU Cepat</label>
                            <input id="mc-sf" type="number" step="0.1" min="0.1" name="sku_fast_min_30d" value="{{ $globalThreshold->sku_fast_min_30d }}" required class="ui-control">
                        </div>
                        <div>
                            <label for="mc-sm" class="ui-field-label">SKU Sedang</label>
                            <input id="mc-sm" type="number" step="0.1" min="0.1" name="sku_medium_min_30d" value="{{ $globalThreshold->sku_medium_min_30d }}" required class="ui-control">
                        </div>
                    </div>
                    <x-ui.button type="submit" variant="soft" tone="primary" icon="plus">Simpan Override Kategori</x-ui.button>
                </form>
            </div>
        </div>

        <div class="ui-table-panel">
            <div class="ui-table-toolbar">
                <div>
                    <h2 class="ui-table-heading">Matriks Threshold Efektif Per Kategori (Ekuivalen 30 Hari)</h2>
                    <span class="ui-sub-meta">Pewarisan otomatis: Subkategori → Kategori Induk → Default Global.</span>
                </div>
            </div>
            <x-ui.table variant="compact" frame="bleed" label="Matriks Threshold Movement Per Kategori">
                <thead>
                <tr>
                    <th data-table-column="identity">Kategori</th>
                    <th class="ui-col-num">Group Cepat / Sedang</th>
                    <th class="ui-col-num">SKU Cepat / Sedang</th>
                    <th>Sumber Kebijakan</th>
                    <th class="ui-col-actions">Aksi</th>
                </tr>
                </thead>
                <tbody>
                @forelse($categoryThresholds as $row)
                    <tr>
                        <td data-table-column="identity"><strong>{{ $row['category']->full_path }}</strong></td>
                        <td class="ui-col-num">{{ $row['resolved']['group_fast'] }} / {{ $row['resolved']['group_medium'] }}</td>
                        <td class="ui-col-num">{{ $row['resolved']['sku_fast'] }} / {{ $row['resolved']['sku_medium'] }}</td>
                        <td>
                            <span class="ui-badge {{ $row['has_override'] ? 'ui-badge--sub' : 'ui-badge--neutral' }}">
                                {{ $row['resolved']['source'] }}
                            </span>
                        </td>
                        <td class="ui-col-actions">
                            @if($row['has_override'] && $row['override_id'])
                                <form method="POST" action="{{ route('settings.movement.category.destroy', $row['override_id']) }}"
                                      data-ui-confirm="Hapus override kategori {{ $row['category']->name }} agar kembali mewarisi induk/global?"
                                      data-ui-confirm-title="Hapus Override Threshold?"
                                      data-ui-confirm-tone="danger">
                                    @csrf
                                    @method('DELETE')
                                    <x-ui.row-action type="submit" icon="trash">Reset</x-ui.row-action>
                                </form>
                            @else
                                <span class="ui-sub-meta mt-0">—</span>
                            @endif
                        </td>
                    </tr>
                @empty
                    <tr>
                        <td colspan="5" class="text-center py-6 text-[var(--ui-muted)]">Belum ada kategori. Semua perhitungan memakai Default Global.</td>
                    </tr>
                @endforelse
                </tbody>
            </x-ui.table>
        </div>

    {{-- TAB 3: CABANG / GUDANG --}}
    @else
        <div class="ui-table-panel">
            <div class="ui-table-toolbar">
                <div>
                    <h2 class="ui-table-heading">Daftar Cabang / Gudang ({{ $branches->count() }})</h2>
                    <span class="ui-sub-meta">Kode cabang mengikuti Dept./Gudang Ketoko. Cabang nonaktif tidak muncul di Scope Cabang Rencana Pembelian.</span>
                </div>
            </div>
            <x-ui.table variant="standard" frame="bleed" label="Pengaturan Cabang dan Gudang">
                <thead>
                <tr>
                    <th>Kode Ketoko</th>
                    <th data-table-column="identity">Nama Tampilan Cabang</th>
                    <th class="ui-col-num">Urutan</th>
                    <th class="ui-col-center">Status</th>
                    <th class="ui-col-actions">Simpan</th>
                </tr>
                </thead>
                <tbody>
                @foreach($branches as $b)
                    @php $formId = 'br-edit-' . $b->id; @endphp
                    <tr>
                        <td>
                            <form id="{{ $formId }}" method="POST" action="{{ route('settings.branches.update', $b) }}">
                                @csrf
                                @method('PUT')
                            </form>
                            <strong>{{ $b->code }}</strong>
                        </td>
                        <td data-table-column="identity">
                            <input type="text" form="{{ $formId }}" name="name" value="{{ $b->name }}" required class="ui-control !min-h-[32px] !py-1">
                        </td>
                        <td class="ui-col-num">
                            <input type="number" form="{{ $formId }}" name="sort_order" min="0" max="999" value="{{ $b->sort_order }}" required class="ui-control !min-h-[32px] !py-1 w-20 text-right">
                        </td>
                        <td class="ui-col-center">
                            <label class="inline-flex items-center gap-1.5 text-xs cursor-pointer">
                                <input type="checkbox" form="{{ $formId }}" name="is_active" value="1" class="ui-checkbox" @checked($b->is_active)>
                                <span>{{ $b->is_active ? 'Aktif' : 'Nonaktif' }}</span>
                            </label>
                        </td>
                        <td class="ui-col-actions">
                            <x-ui.row-action type="submit" form="{{ $formId }}" icon="check">Simpan</x-ui.row-action>
                        </td>
                    </tr>
                @endforeach
                </tbody>
            </x-ui.table>
        </div>
    @endif
</x-ui.page-workspace>
@endsection
