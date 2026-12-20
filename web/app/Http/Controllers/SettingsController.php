<?php

namespace App\Http\Controllers;

use App\Models\AppPlanningSetting;
use App\Models\Branch;
use App\Models\Brand;
use App\Models\Category;
use App\Models\DeviceBrand;
use App\Models\DeviceModel;
use App\Models\MovementThreshold;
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

    public function index(Request $request): View
    {
        $tab = (string) $request->input('tab', 'planning');
        if (! in_array($tab, ['planning', 'movement', 'branches'], true)) {
            $tab = 'planning';
        }

        $settings = $this->calculator->getSettings();
        $activeCartQ = PlanningCartItem::query()
            ->where('status', 'active')
            ->whereHas('session', fn ($q) => $q->where('status', 'active'));

        $globalThreshold = MovementThreshold::query()->whereNull('category_id')->first();
        if (! $globalThreshold) {
            $globalThreshold = MovementThreshold::query()->create([
                'category_id' => null,
                'group_fast_min_30d' => 30.0,
                'group_medium_min_30d' => 10.0,
                'sku_fast_min_30d' => 15.0,
                'sku_medium_min_30d' => 3.0,
            ]);
        }

        $categories = Category::query()
            ->with('parent')
            ->orderByRaw('COALESCE(parent_id, id), parent_id IS NOT NULL, name')
            ->get();

        $thresholdsByCategory = MovementThreshold::query()
            ->whereNotNull('category_id')
            ->get()
            ->keyBy('category_id');

        // Build resolved threshold table for every category (MOV-04 inheritance preview)
        $categoryThresholds = [];
        foreach ($categories as $cat) {
            $resolved = MovementThreshold::resolveForCategory($cat, $globalThreshold, $thresholdsByCategory->all());
            $categoryThresholds[] = [
                'category' => $cat,
                'has_override' => $thresholdsByCategory->has($cat->id),
                'override_id' => $thresholdsByCategory->get($cat->id)?->id,
                'resolved' => $resolved,
            ];
        }

        // Data-assisted calibration preview (MOV-03: read-only distribution preview, never auto-applies)
        $movementPreview = null;
        if ($tab === 'movement') {
            $activeBranchCodes = Branch::query()->where('is_active', true)->pluck('code')->all();
            $branchCount = max(1, count($activeBranchCodes));
            $analysis = $this->calculator->calculate($activeBranchCodes, 30, [
                'include_non_group_breakdown' => false,
            ]);

            $groupDist = ['Cepat' => 0, 'Sedang' => 0, 'Lambat' => 0, 'Tanpa Penjualan' => 0];
            $skuDist = ['Cepat' => 0, 'Sedang' => 0, 'Lambat' => 0, 'Tanpa Penjualan' => 0];

            foreach ($analysis['groups'] as $gRow) {
                $catObj = $gRow['group']?->category;
                $rule = MovementThreshold::resolveForCategory($catObj, $globalThreshold, $thresholdsByCategory->all());
                $eq30Group = ($gRow['sold_qty'] * 30) / (30 * $branchCount);
                $gLabel = $this->labelFromEq30($gRow['sold_qty'], $eq30Group, $rule['group_fast'], $rule['group_medium']);
                $groupDist[$gLabel]++;

                foreach ($gRow['skus'] as $sku) {
                    $eq30Sku = ($sku['sold_qty'] * 30) / (30 * $branchCount);
                    $sLabel = $this->labelFromEq30($sku['sold_qty'], $eq30Sku, $rule['sku_fast'], $rule['sku_medium']);
                    $skuDist[$sLabel]++;
                }
            }

            foreach ($analysis['non_group_items'] as $ng) {
                $eq30Sku = ($ng['sold_qty'] * 30) / (30 * $branchCount);
                $sLabel = $this->labelFromEq30(
                    $ng['sold_qty'],
                    $eq30Sku,
                    $globalThreshold->sku_fast_min_30d,
                    $globalThreshold->sku_medium_min_30d
                );
                $skuDist[$sLabel]++;
            }

            $movementPreview = [
                'branch_count' => $branchCount,
                'group_total' => array_sum($groupDist),
                'group_dist' => $groupDist,
                'sku_total' => array_sum($skuDist),
                'sku_dist' => $skuDist,
            ];
        }

        $branches = Branch::query()->orderBy('sort_order')->orderBy('code')->get();

        return view('settings.index', [
            'tab' => $tab,
            'settings' => $settings,
            'periodPresetsText' => implode(', ', $settings['period_presets']),
            'globalThreshold' => $globalThreshold,
            'categories' => $categories,
            'categoryThresholds' => $categoryThresholds,
            'movementPreview' => $movementPreview,
            'branches' => $branches,
            'activeCartCount' => $activeCartQ->count(),
            'activeCartQty' => (int) $activeCartQ->sum('qty_final'),
        ]);
    }

    public function update(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'default_lead_time_days' => ['required', 'integer', 'min:0', 'max:365'],
            'default_safety_days' => ['nullable', 'integer', 'min:0', 'max:365'],
            'period_presets' => ['required', 'string', 'max:100'],
            'movement_fast_min_daily' => ['nullable', 'numeric', 'min:0.01'],
            'movement_medium_min_daily' => ['nullable', 'numeric', 'min:0.01'],
        ]);

        if (
            isset($validated['movement_fast_min_daily'], $validated['movement_medium_min_daily'])
            && (float) $validated['movement_fast_min_daily'] <= (float) $validated['movement_medium_min_daily']
        ) {
            return back()->withInput()->withErrors([
                'movement_fast_min_daily' => 'Batas Movement "Cepat" wajib lebih besar dari batas "Sedang" (Cepat > Sedang > 0).',
            ]);
        }

        $presets = array_values(array_unique(array_filter(
            array_map(fn ($v) => (int) trim($v), explode(',', $validated['period_presets'])),
            fn ($v) => $v >= 1 && $v <= 365
        )));
        sort($presets);
        if (count($presets) === 0) {
            $presets = [7, 14, 30, 60, 90];
        }

        AppPlanningSetting::setValue('default_lead_time_days', (int) $validated['default_lead_time_days']);
        if (isset($validated['default_safety_days'])) {
            AppPlanningSetting::setValue('default_safety_days', (int) $validated['default_safety_days']);
        }
        AppPlanningSetting::setValue('period_presets_json', $presets);
        if (isset($validated['movement_fast_min_daily'])) {
            AppPlanningSetting::setValue('movement_fast_min_daily', (float) $validated['movement_fast_min_daily']);
        }
        if (isset($validated['movement_medium_min_daily'])) {
            AppPlanningSetting::setValue('movement_medium_min_daily', (float) $validated['movement_medium_min_daily']);
        }

        return redirect()->route('settings.index', ['tab' => 'planning'])
            ->with('success', 'Pengaturan parameter perencanaan berhasil disimpan.');
    }

    public function updateGlobalMovement(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'group_fast_min_30d' => ['required', 'numeric', 'gt:0'],
            'group_medium_min_30d' => ['required', 'numeric', 'gt:0'],
            'sku_fast_min_30d' => ['required', 'numeric', 'gt:0'],
            'sku_medium_min_30d' => ['required', 'numeric', 'gt:0'],
        ]);

        if ((float) $validated['group_fast_min_30d'] <= (float) $validated['group_medium_min_30d']) {
            return redirect()->route('settings.index', ['tab' => 'movement'])
                ->withInput()
                ->withErrors(['group_fast_min_30d' => 'Batas Group "Cepat" wajib lebih besar dari "Sedang" (Cepat > Sedang > 0).']);
        }

        if ((float) $validated['sku_fast_min_30d'] <= (float) $validated['sku_medium_min_30d']) {
            return redirect()->route('settings.index', ['tab' => 'movement'])
                ->withInput()
                ->withErrors(['sku_fast_min_30d' => 'Batas SKU "Cepat" wajib lebih besar dari "Sedang" (Cepat > Sedang > 0).']);
        }

        MovementThreshold::query()->updateOrCreate(
            ['category_id' => null],
            [
                'group_fast_min_30d' => (float) $validated['group_fast_min_30d'],
                'group_medium_min_30d' => (float) $validated['group_medium_min_30d'],
                'sku_fast_min_30d' => (float) $validated['sku_fast_min_30d'],
                'sku_medium_min_30d' => (float) $validated['sku_medium_min_30d'],
            ]
        );

        // Keep legacy daily keys synchronized with SKU 30d threshold for backward compatibility
        AppPlanningSetting::setValue('movement_fast_min_daily', round(((float) $validated['sku_fast_min_30d']) / 30, 4));
        AppPlanningSetting::setValue('movement_medium_min_daily', round(((float) $validated['sku_medium_min_30d']) / 30, 4));

        return redirect()->route('settings.index', ['tab' => 'movement'])
            ->with('success', 'Threshold Movement Default Global (ekuivalen 30 hari) berhasil diperbarui.');
    }

    public function storeCategoryMovement(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'category_id' => ['required', 'integer', 'exists:categories,id'],
            'group_fast_min_30d' => ['required', 'numeric', 'gt:0'],
            'group_medium_min_30d' => ['required', 'numeric', 'gt:0'],
            'sku_fast_min_30d' => ['required', 'numeric', 'gt:0'],
            'sku_medium_min_30d' => ['required', 'numeric', 'gt:0'],
        ]);

        if (
            (float) $validated['group_fast_min_30d'] <= (float) $validated['group_medium_min_30d']
            || (float) $validated['sku_fast_min_30d'] <= (float) $validated['sku_medium_min_30d']
        ) {
            return redirect()->route('settings.index', ['tab' => 'movement'])
                ->withInput()
                ->withErrors(['category_id' => 'Validasi gagal: batas Cepat wajib lebih besar dari Sedang (Cepat > Sedang > 0) untuk Group maupun SKU.']);
        }

        MovementThreshold::query()->updateOrCreate(
            ['category_id' => (int) $validated['category_id']],
            [
                'group_fast_min_30d' => (float) $validated['group_fast_min_30d'],
                'group_medium_min_30d' => (float) $validated['group_medium_min_30d'],
                'sku_fast_min_30d' => (float) $validated['sku_fast_min_30d'],
                'sku_medium_min_30d' => (float) $validated['sku_medium_min_30d'],
            ]
        );

        return redirect()->route('settings.index', ['tab' => 'movement'])
            ->with('success', 'Override Threshold Movement untuk kategori berhasil disimpan.');
    }

    public function destroyCategoryMovement(MovementThreshold $threshold): RedirectResponse
    {
        if ($threshold->category_id === null) {
            return redirect()->route('settings.index', ['tab' => 'movement'])
                ->withErrors(['threshold' => 'Threshold Default Global tidak dapat dihapus.']);
        }

        $threshold->delete();

        return redirect()->route('settings.index', ['tab' => 'movement'])
            ->with('success', 'Override kategori dihapus — kategori kini kembali mewarisi induk/global.');
    }

    public function updateBranch(Request $request, Branch $branch): RedirectResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'sort_order' => ['required', 'integer', 'min:0', 'max:999'],
            'is_active' => ['nullable', 'boolean'],
        ]);

        $wantsActive = $request->boolean('is_active');
        if (! $wantsActive && $branch->is_active) {
            $otherActiveCount = Branch::query()->where('is_active', true)->where('id', '!=', $branch->id)->count();
            if ($otherActiveCount === 0) {
                return redirect()->route('settings.index', ['tab' => 'branches'])
                    ->withErrors(['branch' => 'Minimal satu cabang/gudang harus tetap aktif.']);
            }
        }

        $branch->update([
            'name' => trim($validated['name']),
            'sort_order' => (int) $validated['sort_order'],
            'is_active' => $wantsActive,
        ]);

        return redirect()->route('settings.index', ['tab' => 'branches'])
            ->with('success', "Pengaturan cabang \"{$branch->code} — {$branch->name}\" berhasil diperbarui.");
    }

    // Legacy quick-add endpoints kept for backward compatibility with existing tests
    public function storeCategory(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:120'],
        ]);

        $slug = Str::slug($validated['name']);
        Category::query()->firstOrCreate(['slug' => $slug], ['name' => trim($validated['name']), 'is_active' => true]);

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
                'is_active' => true,
            ]
        );

        return back()->with('success', "Device Model \"{$sharedBrand->name} {$validated['model_name']}\" berhasil ditambahkan ke Master Brand bersama.");
    }

    protected function labelFromEq30(int $soldQty, float $eq30, float $fastMin, float $medMin): string
    {
        if ($soldQty <= 0) {
            return 'Tanpa Penjualan';
        }
        if ($eq30 >= $fastMin) {
            return 'Cepat';
        }
        if ($eq30 >= $medMin) {
            return 'Sedang';
        }

        return 'Lambat';
    }
}
