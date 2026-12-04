@extends('layouts.app')

@section('title', 'Pengaturan Parameter')

@section('content')
<x-ui.page-workspace
    layout="canvas"
    icon="settings"
    title="Pengaturan Parameter & Master Referensi"
    description="Atur parameter perencanaan global (default mode Auto) serta master kategori dan device model.">

    <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {{-- Panel 1: Planning Parameters --}}
        <div class="ui-card p-5 space-y-4">
            <div>
                <h2 class="text-sm font-bold text-[var(--ui-text)] m-0">Parameter Perencanaan Global</h2>
                <p class="ui-sub-meta">Berlaku default untuk mode Auto (dapat di-override per Group/cabang).</p>
            </div>

            <form method="POST" action="{{ route('settings.update') }}" data-ui-dirty-guard class="space-y-4">
                @csrf
                @method('PUT')

                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                        <label for="s-lead" class="ui-field-label">Default Lead Time (Hari)</label>
                        <input id="s-lead" type="number" name="default_lead_time_days" min="0" max="365"
                               value="{{ old('default_lead_time_days', $settings['default_lead_time_days']) }}" required class="ui-control">
                    </div>
                    <div>
                        <label for="s-safety" class="ui-field-label">Default Safety Days (Hari Cadangan)</label>
                        <input id="s-safety" type="number" name="default_safety_days" min="0" max="365"
                               value="{{ old('default_safety_days', $settings['default_safety_days']) }}" required class="ui-control">
                    </div>
                    <div class="sm:col-span-2">
                        <label for="s-presets" class="ui-field-label">Preset Periode Penjualan (Hari, pisahkan koma)</label>
                        <input id="s-presets" type="text" name="period_presets" value="{{ old('period_presets', $periodPresetsText) }}" required class="ui-control" placeholder="7, 14, 30, 60, 90">
                    </div>
                    <div>
                        <label for="s-fast" class="ui-field-label">Batas Movement "Cepat" (pcs/hari &ge;)</label>
                        <input id="s-fast" type="number" step="0.01" min="0.01" name="movement_fast_min_daily"
                               value="{{ old('movement_fast_min_daily', $settings['movement_fast_min_daily']) }}" required class="ui-control">
                    </div>
                    <div>
                        <label for="s-med" class="ui-field-label">Batas Movement "Sedang" (pcs/hari &ge;)</label>
                        <input id="s-med" type="number" step="0.01" min="0.01" name="movement_medium_min_daily"
                               value="{{ old('movement_medium_min_daily', $settings['movement_medium_min_daily']) }}" required class="ui-control">
                    </div>
                </div>

                <x-ui.button type="submit" variant="solid" tone="primary" icon="check">Simpan Pengaturan</x-ui.button>
            </form>
        </div>

        {{-- Panel 2: Reference Masters --}}
        <div class="space-y-4">
            <div class="ui-card p-5 space-y-3">
                <h2 class="text-sm font-bold text-[var(--ui-text)] m-0">Master Kategori Produk ({{ $categories->count() }})</h2>
                <form method="POST" action="{{ route('settings.categories.store') }}" class="flex gap-2">
                    @csrf
                    <input type="text" name="name" required class="ui-control flex-1" placeholder="Tambah kategori baru (mis. Kamera / Backdoor)">
                    <x-ui.button type="submit" variant="soft" tone="primary" icon="plus">Tambah</x-ui.button>
                </form>
                <div class="flex flex-wrap gap-1.5">
                    @foreach($categories as $cat)
                        <span class="ui-badge ui-badge--neutral">{{ $cat->name }}</span>
                    @endforeach
                </div>
            </div>

            <div class="ui-card p-5 space-y-3">
                <div>
                    <h2 class="text-sm font-bold text-[var(--ui-text)] m-0">Master Device Brand &amp; Model (Compatible)</h2>
                    <p class="ui-sub-meta">Terpisah dari merek sparepart; identitas Brand terhubung ke Master Brand Bersama.</p>
                </div>
                <form method="POST" action="{{ route('settings.device-models.store') }}" class="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2">
                    @csrf
                    <input type="text" name="brand_name" required class="ui-control" placeholder="Brand HP (mis. Samsung)">
                    <input type="text" name="model_name" required class="ui-control" placeholder="Model HP (mis. Galaxy A55)">
                    <x-ui.button type="submit" variant="soft" tone="primary" icon="plus">Tambah</x-ui.button>
                </form>
                <div class="space-y-2 pt-1">
                    @foreach($deviceBrands as $brand)
                        <div class="flex flex-wrap items-center gap-1.5">
                            <strong class="text-xs text-[var(--ui-text)] mr-1">{{ $brand->name }}:</strong>
                            @foreach($brand->deviceModels as $m)
                                <span class="ui-badge ui-badge--sub">{{ $m->name }}</span>
                            @endforeach
                        </div>
                    @endforeach
                </div>
            </div>
        </div>
    </div>
</x-ui.page-workspace>
@endsection
