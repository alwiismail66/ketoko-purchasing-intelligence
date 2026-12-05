<?php

namespace App\Http\Controllers;

use App\Models\Brand;
use App\Models\BrandAlias;
use App\Models\Category;
use App\Models\ItemEnrichment;
use App\Models\PlanningCartItem;
use App\Support\UiPagination;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\View\View;

class BrandController extends Controller
{
    public function index(Request $request): View
    {
        $q = trim((string) $request->input('q', ''));
        $context = (string) $request->input('context', 'all'); // all, device, product, both
        $status = (string) $request->input('status', 'active'); // active, inactive, all

        $query = Brand::query()
            ->with(['aliases', 'explicitCategories'])
            ->withCount(['deviceModels', 'itemEnrichments'])
            ->orderBy('name');

        if ($status === 'active') {
            $query->where('is_active', true);
        } elseif ($status === 'inactive') {
            $query->where('is_active', false);
        }

        if ($context === 'device') {
            $query->where('is_device_brand', true);
        } elseif ($context === 'product') {
            $query->where('is_product_brand', true);
        } elseif ($context === 'both') {
            $query->where('is_device_brand', true)->where('is_product_brand', true);
        }

        if ($q !== '') {
            $query->where(function ($sub) use ($q) {
                $sub->where('name', 'like', "%{$q}%")
                    ->orWhereHas('aliases', fn ($a) => $a->where('alias_name', 'like', "%{$q}%"));
            });
        }

        $perPage = UiPagination::perPage($request, 25);
        $brands = $query->paginate($perPage)->withQueryString();

        // Compute Hybrid Source B: actual category usage derived from valid SKUs (BRD-04)
        $actualUsageRows = ItemEnrichment::query()
            ->whereNotNull('brand_id')
            ->where('brand_state', 'named')
            ->whereNotNull('category_id')
            ->with('category')
            ->get(['brand_id', 'category_id']);

        $actualCategoriesByBrand = [];
        foreach ($actualUsageRows as $row) {
            if ($row->category) {
                $actualCategoriesByBrand[$row->brand_id][$row->category_id] = $row->category->name;
            }
        }

        [$activeCartCount, $activeCartQty] = $this->cartBadgeCounts();

        return view('brands.index', [
            'brands' => $brands,
            'actualCategoriesByBrand' => $actualCategoriesByBrand,
            'perPage' => $perPage,
            'filters' => [
                'q' => $q,
                'context' => $context,
                'status' => $status,
            ],
            'activeCartCount' => $activeCartCount,
            'activeCartQty' => $activeCartQty,
        ]);
    }

    public function create(): View
    {
        [$activeCartCount, $activeCartQty] = $this->cartBadgeCounts();

        return view('brands.form', [
            'brand' => new Brand(['is_product_brand' => true, 'is_active' => true]),
            'isEdit' => false,
            'categories' => Category::query()->orderBy('name')->get(),
            'actualCategories' => collect(),
            'aliasesText' => '',
            'activeCartCount' => $activeCartCount,
            'activeCartQty' => $activeCartQty,
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'aliases' => ['nullable', 'string', 'max:500'],
            'category_ids' => ['nullable', 'array'],
            'category_ids.*' => ['integer', 'exists:categories,id'],
            'notes' => ['nullable', 'string', 'max:1000'],
            'confirm_duplicate_distinct' => ['nullable', 'boolean'],
        ]);

        if (! $request->boolean('is_device_brand') && ! $request->boolean('is_product_brand')) {
            return back()->withInput()->withErrors([
                'is_product_brand' => 'Pilih minimal satu konteks peran (Device Brand dan/atau Product Brand) agar Brand dapat digunakan.',
            ]);
        }

        // Duplicate candidate detection without auto-merge (BRD-10)
        $duplicates = Brand::findDuplicateCandidates($validated['name']);
        if ($duplicates->isNotEmpty() && ! $request->boolean('confirm_duplicate_distinct')) {
            return back()
                ->withInput()
                ->with('duplicate_candidates', $duplicates->pluck('name')->all())
                ->withErrors([
                    'name' => 'Kandidat duplikat Brand terdeteksi ('.$duplicates->pluck('name')->implode(', ').'). Gunakan Brand yang sudah ada jika mereknya sama, atau centang konfirmasi bila benar-benar merek berbeda (tidak auto-merge).',
                ]);
        }

        $brand = Brand::query()->create([
            'name' => trim($validated['name']),
            'is_device_brand' => $request->boolean('is_device_brand'),
            'is_product_brand' => $request->boolean('is_product_brand'),
            'is_active' => $request->boolean('is_active', true),
            'notes' => $validated['notes'] ?? null,
        ]);

        $brand->explicitCategories()->sync($validated['category_ids'] ?? []);
        $this->syncAliases($brand, (string) ($validated['aliases'] ?? ''));

        return redirect()->route('brands.edit', $brand)
            ->with('success', "Master Brand \"{$brand->name}\" berhasil dibuat.");
    }

    public function edit(Brand $brand): View
    {
        $brand->load(['aliases', 'explicitCategories'])
            ->loadCount(['deviceModels', 'itemEnrichments']);

        $actualCategories = Category::query()
            ->whereIn('id', ItemEnrichment::query()
                ->where('brand_id', $brand->id)
                ->where('brand_state', 'named')
                ->whereNotNull('category_id')
                ->pluck('category_id')
                ->unique()
                ->all())
            ->orderBy('name')
            ->get();

        [$activeCartCount, $activeCartQty] = $this->cartBadgeCounts();

        return view('brands.form', [
            'brand' => $brand,
            'isEdit' => true,
            'categories' => Category::query()->orderBy('name')->get(),
            'actualCategories' => $actualCategories,
            'aliasesText' => $brand->aliases->pluck('alias_name')->implode(', '),
            'activeCartCount' => $activeCartCount,
            'activeCartQty' => $activeCartQty,
        ]);
    }

    public function update(Request $request, Brand $brand): RedirectResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'aliases' => ['nullable', 'string', 'max:500'],
            'category_ids' => ['nullable', 'array'],
            'category_ids.*' => ['integer', 'exists:categories,id'],
            'notes' => ['nullable', 'string', 'max:1000'],
            'confirm_duplicate_distinct' => ['nullable', 'boolean'],
        ]);

        if (! $request->boolean('is_device_brand') && ! $request->boolean('is_product_brand')) {
            return back()->withInput()->withErrors([
                'is_product_brand' => 'Pilih minimal satu konteks peran (Device Brand dan/atau Product Brand).',
            ]);
        }

        $duplicates = Brand::findDuplicateCandidates($validated['name'], $brand->id);
        if ($duplicates->isNotEmpty() && ! $request->boolean('confirm_duplicate_distinct')) {
            return back()
                ->withInput()
                ->with('duplicate_candidates', $duplicates->pluck('name')->all())
                ->withErrors([
                    'name' => 'Kandidat duplikat Brand terdeteksi ('.$duplicates->pluck('name')->implode(', ').'). Centang konfirmasi bila memang merek berbeda.',
                ]);
        }

        // BRD-09: Updating/deactivating Brand NEVER deletes or unlinks existing Device Models or SKUs!
        $brand->update([
            'name' => trim($validated['name']),
            'is_device_brand' => $request->boolean('is_device_brand'),
            'is_product_brand' => $request->boolean('is_product_brand'),
            'is_active' => $request->boolean('is_active'),
            'notes' => $validated['notes'] ?? null,
        ]);

        $brand->explicitCategories()->sync($validated['category_ids'] ?? []);
        $this->syncAliases($brand, (string) ($validated['aliases'] ?? ''));

        // Keep cached display text in sync for linked enrichments without unlinking anything
        ItemEnrichment::query()
            ->where('brand_id', $brand->id)
            ->where('brand_state', 'named')
            ->update(['product_brand' => $brand->name]);

        return back()->with('success', "Master Brand \"{$brand->name}\" berhasil diperbarui. Relasi SKU & Device Model yang sudah ada tetap terjaga.");
    }

    protected function syncAliases(Brand $brand, string $aliasesText): void
    {
        $aliases = array_values(array_unique(array_filter(
            array_map('trim', explode(',', $aliasesText)),
            fn ($v) => $v !== '' && mb_strtolower($v) !== mb_strtolower($brand->name)
        )));

        $brand->aliases()->whereNotIn('alias_name', $aliases)->delete();
        foreach ($aliases as $alias) {
            BrandAlias::query()->firstOrCreate([
                'brand_id' => $brand->id,
                'alias_name' => mb_substr($alias, 0, 120),
            ]);
        }
    }

    /**
     * @return array{0: int, 1: int}
     */
    protected function cartBadgeCounts(): array
    {
        $q = PlanningCartItem::query()
            ->where('status', 'active')
            ->whereHas('session', fn ($s) => $s->where('status', 'active'));

        return [$q->count(), (int) $q->sum('qty_final')];
    }
}
