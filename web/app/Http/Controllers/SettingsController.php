<?php

namespace App\Http\Controllers;

use App\Models\AppPlanningSetting;
use App\Models\Brand;
use App\Models\Category;
use App\Models\DeviceBrand;
use App\Models\DeviceModel;
use App\Models\PlanningCartItem;
use App\Services\Purchasing\PlanningCalculatorService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\View\View;

class SettingsController extends Controller
{
    public function __construct(
        private readonly PlanningCalculatorService $calculator
    ) {}

    public function index(): View
    {
        $settings = $this->calculator->getSettings();
        $activeCartQ = PlanningCartItem::query()
            ->where('status', 'active')
            ->whereHas('session', fn ($q) => $q->where('status', 'active'));

        return view('settings.index', [
            'settings' => $settings,
            'periodPresetsText' => implode(', ', $settings['period_presets']),
            'categories' => Category::query()->orderBy('name')->get(),
            'deviceBrands' => Brand::query()->where('is_device_brand', true)->with('deviceModels')->orderBy('name')->get(),
            'activeCartCount' => $activeCartQ->count(),
            'activeCartQty' => (int) $activeCartQ->sum('qty_final'),
        ]);
    }

    public function update(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'default_lead_time_days' => ['required', 'integer', 'min:0', 'max:365'],
            'default_safety_days' => ['required', 'integer', 'min:0', 'max:365'],
            'period_presets' => ['required', 'string', 'max:100'],
            'movement_fast_min_daily' => ['required', 'numeric', 'min:0.01'],
            'movement_medium_min_daily' => ['required', 'numeric', 'min:0.01'],
        ]);

        $presets = array_values(array_unique(array_filter(
            array_map(fn ($v) => (int) trim($v), explode(',', $validated['period_presets'])),
            fn ($v) => $v >= 1 && $v <= 365
        )));
        sort($presets);
        if (count($presets) === 0) {
            $presets = [7, 14, 30, 60, 90];
        }

        AppPlanningSetting::setValue('default_lead_time_days', (int) $validated['default_lead_time_days']);
        AppPlanningSetting::setValue('default_safety_days', (int) $validated['default_safety_days']);
        AppPlanningSetting::setValue('period_presets_json', $presets);
        AppPlanningSetting::setValue('movement_fast_min_daily', (float) $validated['movement_fast_min_daily']);
        AppPlanningSetting::setValue('movement_medium_min_daily', (float) $validated['movement_medium_min_daily']);

        return back()->with('success', 'Pengaturan parameter perencanaan berhasil disimpan.');
    }

    public function storeCategory(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:120'],
        ]);

        $slug = Str::slug($validated['name']);
        Category::query()->firstOrCreate(['slug' => $slug], ['name' => trim($validated['name'])]);

        return back()->with('success', "Kategori \"{$validated['name']}\" berhasil ditambahkan.");
    }

    public function storeDeviceModel(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'brand_name' => ['required', 'string', 'max:100'],
            'model_name' => ['required', 'string', 'max:120'],
            'model_code' => ['nullable', 'string', 'max:80'],
        ]);

        $brandName = trim($validated['brand_name']);
        $sharedBrand = Brand::query()->whereRaw('LOWER(name) = ?', [mb_strtolower($brandName)])->first();
        if (! $sharedBrand) {
            $sharedBrand = Brand::query()->create([
                'name' => $brandName,
                'is_device_brand' => true,
                'is_product_brand' => false,
                'is_active' => true,
            ]);
        } elseif (! $sharedBrand->is_device_brand) {
            $sharedBrand->update(['is_device_brand' => true]);
        }

        $legacyBrand = DeviceBrand::query()->firstOrCreate(['name' => $sharedBrand->name]);
        DeviceModel::query()->updateOrCreate(
            ['device_brand_id' => $legacyBrand->id, 'name' => trim($validated['model_name'])],
            [
                'brand_id' => $sharedBrand->id,
                'model_code' => $validated['model_code'] ? trim($validated['model_code']) : null,
            ]
        );

        return back()->with('success', "Device Model \"{$sharedBrand->name} {$validated['model_name']}\" berhasil ditambahkan ke Master Brand bersama.");
    }
}
