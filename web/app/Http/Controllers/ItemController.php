<?php

namespace App\Http\Controllers;

use App\Models\Brand;
use App\Models\Category;
use App\Models\DeviceModel;
use App\Models\ItemCompatibility;
use App\Models\ItemEnrichment;
use App\Models\KetokoImportBatch;
use App\Models\KetokoItem;
use App\Models\KetokoStockSnapshot;
use App\Models\PlanningCartItem;
use App\Models\ProductGroup;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\View\View;

class ItemController extends Controller
{
    public function index(Request $request): View
    {
        $q = trim((string) $request->input('q', ''));
        $categoryId = $request->input('category_id');
        $deviceModelId = $request->input('device_model_id');
        $brandFilter = (string) $request->input('brand_filter', ''); // brand_id, 'unbranded', 'unknown', or ''
        $groupFilter = (string) $request->input('group_filter', 'all'); // all, grouped, ungrouped
        $syncStatus = (string) $request->input('sync_status', 'active'); // active, missing_review, all

        $query = KetokoItem::query()
            ->with([
                'enrichment.category',
                'enrichment.group',
                'enrichment.brand',
                'compatibilities.deviceModel.brand',
                'compatibilities.deviceModel.deviceBrand',
            ])
            ->orderBy('ketoko_code');

        if ($syncStatus !== 'all') {
            $query->where('sync_status', $syncStatus);
        }

        if ($q !== '') {
            $query->where(function ($sub) use ($q) {
                $sub->where('ketoko_code', 'like', "%{$q}%")
                    ->orWhere('name', 'like', "%{$q}%")
                    ->orWhereHas('enrichment', function ($e) use ($q) {
                        $e->where('display_name', 'like', "%{$q}%")
                            ->orWhere('search_aliases', 'like', "%{$q}%")
                            ->orWhere('product_brand', 'like', "%{$q}%")
                            ->orWhereHas('brand', function ($b) use ($q) {
                                $b->where('name', 'like', "%{$q}%")
                                    ->orWhereHas('aliases', fn ($a) => $a->where('alias_name', 'like', "%{$q}%"));
                            });
                    });
            });
        }

        if ($categoryId) {
            $query->whereHas('enrichment', fn ($e) => $e->where('category_id', (int) $categoryId));
        }

        // BRD-05: Product list brand filter ALWAYS uses actual SKU data (never hides items due to brand_category config)
        if ($brandFilter === 'unbranded') {
            $query->whereHas('enrichment', fn ($e) => $e->where('brand_state', 'unbranded'));
        } elseif ($brandFilter === 'unknown') {
            $query->where(function ($sub) {
                $sub->whereDoesntHave('enrichment')
                    ->orWhereHas('enrichment', fn ($e) => $e->where('brand_state', 'unknown'));
            });
        } elseif (ctype_digit($brandFilter)) {
            $query->whereHas('enrichment', fn ($e) => $e->where('brand_id', (int) $brandFilter)->where('brand_state', 'named'));
        }

        // Filter Compatible independent of Group & Product Brand (Handoff v0.4 §4 & BRD-07)
        if ($deviceModelId) {
            $query->whereHas('compatibilities', function ($c) use ($deviceModelId) {
                $c->where('device_model_id', (int) $deviceModelId)
                    ->where('claim_status', '!=', 'incompatible');
            });
        }

        if ($groupFilter === 'grouped') {
            $query->whereHas('enrichment', fn ($e) => $e->whereNotNull('product_group_id'));
        } elseif ($groupFilter === 'ungrouped') {
            $query->where(function ($sub) {
                $sub->whereDoesntHave('enrichment')
                    ->orWhereHas('enrichment', fn ($e) => $e->whereNull('product_group_id'));
            });
        }

        $items = $query->paginate(50)->withQueryString();

        $latestBatchId = KetokoImportBatch::query()
            ->where('import_type', 'mutasi_stock')
            ->where('status', 'completed')
            ->latest('imported_at')
            ->latest('id')
            ->value('id');

        $stockByItem = [];
        if ($latestBatchId && $items->count() > 0) {
            $stockByItem = KetokoStockSnapshot::query()
                ->where('batch_id', $latestBatchId)
                ->whereIn('item_id', $items->pluck('id')->all())
                ->selectRaw('item_id, SUM(stock_qty) as total_stock')
                ->groupBy('item_id')
                ->pluck('total_stock', 'item_id')
                ->all();
        }

        // Brands available for list filtering (all product brands + any brand currently used on SKUs)
        $filterBrands = Brand::query()
            ->where(function ($q) {
                $q->where('is_product_brand', true)->orWhereHas('itemEnrichments');
            })
            ->orderBy('name')
            ->get();

        [$activeCartCount, $activeCartQty] = $this->cartBadgeCounts();

        return view('items.index', [
            'items' => $items,
            'stockByItem' => $stockByItem,
            'categories' => Category::query()->orderBy('name')->get(),
            'filterBrands' => $filterBrands,
            'deviceModels' => DeviceModel::query()->with(['brand', 'deviceBrand'])->orderBy('name')->get(),
            'filters' => [
                'q' => $q,
                'category_id' => $categoryId,
                'brand_filter' => $brandFilter,
                'device_model_id' => $deviceModelId,
                'group_filter' => $groupFilter,
                'sync_status' => $syncStatus,
            ],
            'activeCartCount' => $activeCartCount,
            'activeCartQty' => $activeCartQty,
        ]);
    }

    public function edit(KetokoItem $item): View
    {
        $item->load([
            'enrichment.category',
            'enrichment.group',
            'enrichment.brand',
            'compatibilities.deviceModel.brand',
            'compatibilities.deviceModel.deviceBrand',
        ]);

        $verifiedModelIds = $item->compatibilities
            ->where('claim_status', 'verified')
            ->pluck('device_model_id')
            ->all();

        $allGroups = ProductGroup::query()
            ->where('is_active', true)
            ->with(['category', 'requiredModels'])
            ->orderBy('name')
            ->get();

        $suggestedGroups = $allGroups->filter(function (ProductGroup $g) use ($verifiedModelIds) {
            $reqIds = $g->requiredModels->pluck('id')->all();
            if (count($reqIds) === 0) {
                return false;
            }

            return count(array_diff($reqIds, $verifiedModelIds)) === 0;
        });

        // BRD-04 & BRD-05: Hybrid Soft Filter (Explicit Brand-Category + Actual SKU usage for item's category)
        $currentCategoryId = $item->enrichment?->category_id;
        $currentBrandId = $item->enrichment?->brand_id;

        $eligibleProductBrands = Brand::query()
            ->where(function ($q) use ($currentBrandId) {
                $q->where(fn ($sub) => $sub->where('is_product_brand', true)->where('is_active', true));
                // Preserve currently linked brand even if deactivated (BRD-09)
                if ($currentBrandId) {
                    $q->orWhere('id', $currentBrandId);
                }
            })
            ->with(['explicitCategories', 'aliases'])
            ->orderBy('name')
            ->get();

        $recommendedBrandIds = [];
        if ($currentCategoryId) {
            $explicitIds = $eligibleProductBrands
                ->filter(fn (Brand $b) => $b->explicitCategories->contains('id', $currentCategoryId))
                ->pluck('id')
                ->all();
            $actualIds = ItemEnrichment::query()
                ->where('category_id', $currentCategoryId)
                ->where('brand_state', 'named')
                ->whereNotNull('brand_id')
                ->distinct()
                ->pluck('brand_id')
                ->all();
            $recommendedBrandIds = array_values(array_unique(array_merge($explicitIds, $actualIds)));
        }

        $recommendedBrands = $eligibleProductBrands->whereIn('id', $recommendedBrandIds)->values();
        $otherProductBrands = $eligibleProductBrands->whereNotIn('id', $recommendedBrandIds)->values();

        // Check if current brand is outside category config/usage (informational review notice, never auto-unlinks per BRD-09)
        $brandCategoryNeedsReview = $currentCategoryId
            && $currentBrandId
            && $item->enrichment?->brand_state === 'named'
            && ! in_array($currentBrandId, $recommendedBrandIds, true);

        $deviceBrands = Brand::query()
            ->where('is_device_brand', true)
            ->orderBy('name')
            ->get();

        [$activeCartCount, $activeCartQty] = $this->cartBadgeCounts();

        return view('items.edit', [
            'item' => $item,
            'categories' => Category::query()->orderBy('name')->get(),
            'groups' => $allGroups,
            'suggestedGroups' => $suggestedGroups,
            'recommendedBrands' => $recommendedBrands,
            'otherProductBrands' => $otherProductBrands,
            'brandCategoryNeedsReview' => $brandCategoryNeedsReview,
            'deviceBrands' => $deviceBrands,
            'deviceModels' => DeviceModel::query()->with(['brand', 'deviceBrand'])->orderBy('name')->get(),
            'activeCartCount' => $activeCartCount,
            'activeCartQty' => $activeCartQty,
        ]);
    }

    public function update(Request $request, KetokoItem $item): RedirectResponse
    {
        $validated = $request->validate([
            'category_id' => ['nullable', 'integer', 'exists:categories,id'],
            'product_group_id' => ['nullable', 'integer', 'exists:product_groups,id'],
            'brand_state' => ['required', 'in:named,unbranded,unknown'],
            'brand_id' => ['nullable', 'integer', 'exists:brands,id'],
            'grade' => ['nullable', 'string', 'max:60'],
            'variant' => ['nullable', 'string', 'max:100'],
            'display_name' => ['nullable', 'string', 'max:255'],
            'search_aliases' => ['nullable', 'string', 'max:500'],
            'is_purchasable' => ['nullable', 'boolean'],
            'lifecycle_status' => ['required', 'in:active,phase_out,discontinued'],
            'notes' => ['nullable', 'string', 'max:1000'],
        ]);

        $brandState = $validated['brand_state'];
        $brandId = $brandState === 'named' ? ($validated['brand_id'] ?? null) : null;
        if ($brandState === 'named' && ! $brandId) {
            return back()->withInput()->withErrors(['brand_id' => 'Pilih Master Brand jika status merek adalah "Punya Brand", atau pilih "Tanpa Merek" / "Belum Diketahui".']);
        }

        $brandName = $brandId ? Brand::query()->where('id', $brandId)->value('name') : null;

        ItemEnrichment::query()->updateOrCreate(
            ['item_id' => $item->id],
            [
                'category_id' => $validated['category_id'] ?? null,
                'product_group_id' => $validated['product_group_id'] ?? null,
                'brand_id' => $brandId,
                'brand_state' => $brandState,
                'product_brand' => $brandName,
                'grade' => $validated['grade'] ?? null,
                'variant' => $validated['variant'] ?? null,
                'display_name' => $validated['display_name'] ?? null,
                'search_aliases' => $validated['search_aliases'] ?? null,
                'is_purchasable' => $request->boolean('is_purchasable'),
                'lifecycle_status' => $validated['lifecycle_status'],
                'notes' => $validated['notes'] ?? null,
            ]
        );

        return back()->with('success', "Data pengayaan (Lapis 2) untuk {$item->ketoko_code} berhasil disimpan.");
    }

    public function storeCompatibility(Request $request, KetokoItem $item): RedirectResponse
    {
        $validated = $request->validate([
            'device_model_id' => ['required', 'integer', 'exists:device_models,id'],
            'claim_status' => ['required', 'in:verified,unverified,conditional,incompatible'],
            'evidence_source' => ['nullable', 'string', 'max:120'],
            'notes' => ['nullable', 'string', 'max:500'],
        ]);

        ItemCompatibility::query()->updateOrCreate(
            [
                'item_id' => $item->id,
                'device_model_id' => $validated['device_model_id'],
            ],
            [
                'claim_status' => $validated['claim_status'],
                'evidence_source' => $validated['evidence_source'] ?? null,
                'notes' => $validated['notes'] ?? null,
                'reviewed_at' => Carbon::now(),
            ]
        );

        return back()->with('success', 'Relasi Compatible perangkat berhasil disimpan (tidak mengubah Brand Produk).');
    }

    public function destroyCompatibility(KetokoItem $item, ItemCompatibility $compatibility): RedirectResponse
    {
        abort_if($compatibility->item_id !== $item->id, 404);
        $compatibility->delete();

        return back()->with('success', 'Relasi Compatible perangkat telah dihapus.');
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
