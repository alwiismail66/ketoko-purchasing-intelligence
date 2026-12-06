<?php

namespace App\Http\Controllers;

use App\Models\Branch;
use App\Models\Brand;
use App\Models\Category;
use App\Models\DeviceModel;
use App\Models\ItemBranchConfig;
use App\Models\ItemCompatibility;
use App\Models\ItemEnrichment;
use App\Models\ItemSupplier;
use App\Models\KetokoImportBatch;
use App\Models\KetokoItem;
use App\Models\KetokoStockSnapshot;
use App\Models\PlanningCartItem;
use App\Models\ProductGrade;
use App\Models\ProductGroup;
use App\Models\Supplier;
use App\Models\VariantType;
use App\Models\VariantValue;
use App\Support\UiPagination;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\View\View;

class ItemController extends Controller
{
    public function ketokoCatalog(Request $request): View
    {
        $q = trim((string) $request->input('q', ''));
        $branchId = (string) $request->input('branch_id', '');
        $jenis = trim((string) $request->input('jenis', ''));
        $merek = trim((string) $request->input('merek', ''));
        $rak = trim((string) $request->input('rak', ''));
        $itemType = trim((string) $request->input('item_type', ''));
        $quality = (string) $request->input('quality', 'all');
        $sort = (string) $request->input('sort', 'ketoko_code');
        $dir = strtolower((string) $request->input('dir', 'asc')) === 'desc' ? 'desc' : 'asc';
        $perPage = UiPagination::perPage($request, 25);

        $branches = Branch::query()->where('is_active', true)->orderBy('sort_order')->get();
        $selectedBranchId = ctype_digit($branchId) ? (int) $branchId : null;

        $latestStockBatch = KetokoImportBatch::query()
            ->where('import_type', 'mutasi_stock')
            ->where('status', 'completed')
            ->latest('imported_at')
            ->latest('id')
            ->first();

        $latestDatasheetBatch = KetokoImportBatch::query()
            ->where('import_type', 'datasheet_master')
            ->where('status', 'completed')
            ->latest('imported_at')
            ->latest('id')
            ->first();

        $query = KetokoItem::query()
            ->with([
                'enrichment.category.parent',
                'enrichment.brand',
                'enrichment.gradeRef',
                'enrichment.group',
                'compatibilities.deviceModel',
            ])
            ->select('ketoko_items.*');

        if ($latestStockBatch) {
            $stockSub = KetokoStockSnapshot::query()
                ->selectRaw('COALESCE(SUM(stock_qty), 0)')
                ->whereColumn('ketoko_stock_snapshots.item_id', 'ketoko_items.id')
                ->where('ketoko_stock_snapshots.batch_id', $latestStockBatch->id);
            $valSub = KetokoStockSnapshot::query()
                ->selectRaw('COALESCE(SUM(stock_value), 0)')
                ->whereColumn('ketoko_stock_snapshots.item_id', 'ketoko_items.id')
                ->where('ketoko_stock_snapshots.batch_id', $latestStockBatch->id);

            if ($selectedBranchId !== null) {
                $stockSub->where('ketoko_stock_snapshots.branch_id', $selectedBranchId);
                $valSub->where('ketoko_stock_snapshots.branch_id', $selectedBranchId);
            }

            $query->selectSub($stockSub, 'stock_total');
            $query->selectSub($valSub, 'stock_value_total');
        } else {
            $query->selectRaw('0 as stock_total, 0 as stock_value_total');
        }

        if ($q !== '') {
            $query->where(function ($sub) use ($q) {
                $sub->where('ketoko_code', 'like', "%{$q}%")
                    ->orWhere('barcode', 'like', "%{$q}%")
                    ->orWhere('sku', 'like', "%{$q}%")
                    ->orWhere('name', 'like', "%{$q}%")
                    ->orWhere('rack', 'like', "%{$q}%")
                    ->orWhere('description', 'like', "%{$q}%")
                    ->orWhere('ketoko_category', 'like', "%{$q}%")
                    ->orWhere('ketoko_brand', 'like', "%{$q}%")
                    ->orWhereHas('enrichment', function ($e) use ($q) {
                        $e->where('display_name', 'like', "%{$q}%")
                            ->orWhere('full_name', 'like', "%{$q}%");
                    })
                    ->orWhereHas('compatibilities', function ($c) use ($q) {
                        $c->where('claim_status', '!=', 'incompatible')
                            ->whereHas('deviceModel', fn ($dm) => $dm->where('name', 'like', "%{$q}%"));
                    });
            });
        }

        if ($jenis !== '') {
            $query->where('ketoko_category', $jenis);
        }
        if ($merek !== '') {
            $query->where('ketoko_brand', $merek);
        }
        if ($rak !== '') {
            $query->where('rack', 'like', "%{$rak}%");
        }
        if ($itemType !== '') {
            $query->where('item_type', $itemType);
        }

        if ($quality === 'synced') {
            $query->whereNotNull('last_datasheet_synced_at');
        } elseif ($quality === 'no_rack') {
            $query->where(fn ($sub) => $sub->whereNull('rack')->orWhere('rack', ''));
        } elseif ($quality === 'no_description') {
            $query->where(fn ($sub) => $sub->whereNull('description')->orWhere('description', ''));
        } elseif ($quality === 'no_sell_price') {
            $query->where(fn ($sub) => $sub->whereNull('sell_price')->orWhere('sell_price', '<=', 0));
        } elseif ($quality === 'no_sku') {
            $query->where(fn ($sub) => $sub->whereNull('sku')->orWhere('sku', ''));
        }

        $allowedSorts = ['ketoko_code', 'name', 'ketoko_category', 'ketoko_brand', 'rack', 'cost_price', 'sell_price', 'stock_total', 'description'];
        if (! in_array($sort, $allowedSorts, true)) {
            $sort = 'ketoko_code';
        }
        $query->orderBy($sort, $dir)->orderBy('id');

        $items = $query->paginate($perPage)->withQueryString();

        $totalCount = KetokoItem::query()->count();
        $syncedCount = KetokoItem::query()->whereNotNull('last_datasheet_synced_at')->count();
        $noRackCount = KetokoItem::query()->where(fn ($sub) => $sub->whereNull('rack')->orWhere('rack', ''))->count();
        $noDescCount = KetokoItem::query()->where(fn ($sub) => $sub->whereNull('description')->orWhere('description', ''))->count();

        $jenisOptions = KetokoItem::query()->whereNotNull('ketoko_category')->where('ketoko_category', '!=', '')->distinct()->orderBy('ketoko_category')->pluck('ketoko_category');
        $merekOptions = KetokoItem::query()->whereNotNull('ketoko_brand')->where('ketoko_brand', '!=', '')->distinct()->orderBy('ketoko_brand')->pluck('ketoko_brand');
        $itemTypeOptions = KetokoItem::query()->whereNotNull('item_type')->where('item_type', '!=', '')->distinct()->orderBy('item_type')->pluck('item_type');

        $activeCartCount = PlanningCartItem::query()
            ->where('status', 'active')
            ->whereHas('session', fn ($sub) => $sub->where('status', 'active'))
            ->count();

        return view('items.ketoko', [
            'items' => $items,
            'branches' => $branches,
            'filters' => [
                'q' => $q,
                'branch_id' => $branchId,
                'jenis' => $jenis,
                'merek' => $merek,
                'rak' => $rak,
                'item_type' => $itemType,
                'quality' => $quality,
                'sort' => $sort,
                'dir' => $dir,
            ],
            'perPage' => $perPage,
            'summary' => [
                'total' => $totalCount,
                'synced' => $syncedCount,
                'no_rack' => $noRackCount,
                'no_desc' => $noDescCount,
            ],
            'jenisOptions' => $jenisOptions,
            'merekOptions' => $merekOptions,
            'itemTypeOptions' => $itemTypeOptions,
            'latestStockBatch' => $latestStockBatch,
            'latestDatasheetBatch' => $latestDatasheetBatch,
            'activeCartCount' => $activeCartCount,
        ]);
    }

    public function index(Request $request): View
    {
        $q = trim((string) $request->input('q', ''));
        $categoryId = $request->input('category_id');
        $deviceModelId = $request->input('device_model_id');
        $brandFilter = (string) $request->input('brand_filter', '');
        $groupFilter = (string) $request->input('group_filter', 'all');
        $syncStatus = (string) $request->input('sync_status', 'active');
        $hygiene = (string) $request->input('hygiene', 'all');
        $perPage = UiPagination::perPage($request, 25);

        $query = KetokoItem::query()
            ->with([
                'enrichment.category.parent',
                'enrichment.group',
                'enrichment.brand',
                'enrichment.gradeRef',
                'compatibilities.deviceModel.brand',
                'compatibilities.deviceModel.deviceBrand',
            ])
            ->orderBy('ketoko_code');

        if ($syncStatus !== 'all') {
            $query->where('sync_status', $syncStatus);
        }

        // SRC-01: Search across Full Name, Display Name, SKU/Code, product_code, aliases, Brand & Device Model
        if ($q !== '') {
            $query->where(function ($sub) use ($q) {
                $sub->where('ketoko_code', 'like', "%{$q}%")
                    ->orWhere('name', 'like', "%{$q}%")
                    ->orWhereHas('enrichment', function ($e) use ($q) {
                        $e->where('display_name', 'like', "%{$q}%")
                            ->orWhere('full_name', 'like', "%{$q}%")
                            ->orWhere('product_code', 'like', "%{$q}%")
                            ->orWhere('search_aliases', 'like', "%{$q}%")
                            ->orWhere('product_brand', 'like', "%{$q}%")
                            ->orWhereHas('brand', function ($b) use ($q) {
                                $b->where('name', 'like', "%{$q}%")
                                    ->orWhereHas('aliases', fn ($a) => $a->where('alias_name', 'like', "%{$q}%"));
                            });
                    })
                    ->orWhereHas('compatibilities', function ($c) use ($q) {
                        $c->where('claim_status', '!=', 'incompatible')
                            ->whereHas('deviceModel', function ($dm) use ($q) {
                                $dm->where('name', 'like', "%{$q}%")
                                    ->orWhere('model_code', 'like', "%{$q}%")
                                    ->orWhere('aliases', 'like', "%{$q}%")
                                    ->orWhereHas('brand', fn ($b) => $b->where('name', 'like', "%{$q}%"));
                            });
                    });
            });
        }

        // CAT-01: Parent category filter automatically includes all its child subcategories
        if ($categoryId && ctype_digit((string) $categoryId)) {
            $cat = Category::query()->find((int) $categoryId);
            if ($cat) {
                $catIds = $cat->selfAndChildIds();
                $query->whereHas('enrichment', fn ($e) => $e->whereIn('category_id', $catIds));
            }
        }

        // BRD-05: Product list brand filter ALWAYS uses actual SKU data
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

        // Filter Compatible independent of Group & Product Brand (BRD-07)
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

        // Data hygiene quick filter
        if ($hygiene === 'missing_category') {
            $query->where(function ($sub) {
                $sub->whereDoesntHave('enrichment')
                    ->orWhereHas('enrichment', fn ($e) => $e->whereNull('category_id'));
            });
        } elseif ($hygiene === 'unknown_brand') {
            $query->where(function ($sub) {
                $sub->whereDoesntHave('enrichment')
                    ->orWhereHas('enrichment', fn ($e) => $e->where('brand_state', 'unknown'));
            });
        } elseif ($hygiene === 'missing_compatible') {
            $query->whereDoesntHave('compatibilities');
        }

        $items = $query->paginate($perPage)->withQueryString();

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

        $filterBrands = Brand::query()
            ->where(function ($q) {
                $q->where('is_product_brand', true)->orWhereHas('itemEnrichments');
            })
            ->orderBy('name')
            ->get();

        $categories = Category::query()
            ->with('parent')
            ->orderByRaw('COALESCE(parent_id, id), parent_id IS NOT NULL, name')
            ->get();

        [$activeCartCount, $activeCartQty] = $this->cartBadgeCounts();

        return view('items.index', [
            'items' => $items,
            'stockByItem' => $stockByItem,
            'categories' => $categories,
            'filterBrands' => $filterBrands,
            'deviceModels' => DeviceModel::query()->with(['brand', 'deviceBrand'])->orderBy('name')->get(),
            'perPage' => $perPage,
            'filters' => [
                'q' => $q,
                'category_id' => $categoryId,
                'brand_filter' => $brandFilter,
                'device_model_id' => $deviceModelId,
                'group_filter' => $groupFilter,
                'sync_status' => $syncStatus,
                'hygiene' => $hygiene,
            ],
            'activeCartCount' => $activeCartCount,
            'activeCartQty' => $activeCartQty,
        ]);
    }

    public function edit(Request $request, KetokoItem $item): View
    {
        $tab = (string) $request->input('tab', 'identity');
        if (! in_array($tab, ['identity', 'compatible', 'planning'], true)) {
            $tab = 'identity';
        }

        $item->load([
            'enrichment.category.parent',
            'enrichment.group',
            'enrichment.brand',
            'enrichment.gradeRef',
            'compatibilities.deviceModel.brand',
            'compatibilities.deviceModel.deviceBrand',
            'variantValues.type',
            'branchConfigs',
            'branchRacks',
            'itemSuppliers.supplier',
        ]);

        $verifiedModels = $item->compatibilities
            ->where('claim_status', 'verified')
            ->map(fn ($c) => $c->deviceModel)
            ->filter()
            ->values();
        $verifiedModelIds = $verifiedModels->pluck('id')->all();

        $allGroups = ProductGroup::query()
            ->where('is_active', true)
            ->with(['category', 'requiredModels.brand'])
            ->orderBy('name')
            ->get();

        // Annotate each group with eligibility based on verified Compatible (Q-PDM-GRP-02)
        $groupEligibility = [];
        $suggestedGroups = collect();
        foreach ($allGroups as $g) {
            $reqIds = $g->requiredModels->pluck('id')->all();
            $missingModels = $g->requiredModels->filter(fn ($m) => ! in_array($m->id, $verifiedModelIds, true));
            $isEligible = $missingModels->isEmpty();
            $groupEligibility[$g->id] = [
                'eligible' => $isEligible,
                'missing_names' => $missingModels->map(fn ($m) => trim($m->brand_display_name.' '.$m->name))->values()->all(),
            ];
            if (count($reqIds) > 0 && $isEligible) {
                $suggestedGroups->push($g);
            }
        }

        // BRD-04 & BRD-05: Hybrid Soft Filter
        $currentCategoryId = $item->enrichment?->category_id;
        $currentBrandId = $item->enrichment?->brand_id;

        $eligibleProductBrands = Brand::query()
            ->where(function ($q) use ($currentBrandId) {
                $q->where(fn ($sub) => $sub->where('is_product_brand', true)->where('is_active', true));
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

        $brandCategoryNeedsReview = $currentCategoryId
            && $currentBrandId
            && $item->enrichment?->brand_state === 'named'
            && ! in_array($currentBrandId, $recommendedBrandIds, true);

        $hasActiveCart = PlanningCartItem::query()
            ->where('fulfilling_item_id', $item->id)
            ->where('status', 'active')
            ->whereHas('session', fn ($q) => $q->where('status', 'active'))
            ->exists();

        $categories = Category::query()
            ->with('parent')
            ->where('is_active', true)
            ->orderByRaw('COALESCE(parent_id, id), parent_id IS NOT NULL, name')
            ->get();

        $grades = ProductGrade::query()->where('is_active', true)->orderBy('sort_order')->orderBy('name')->get();
        $variantTypes = VariantType::query()->where('is_active', true)->with(['values' => fn ($q) => $q->where('is_active', true)])->orderBy('sort_order')->orderBy('name')->get();
        $selectedVariantsByType = $item->variantValues->mapWithKeys(fn ($v) => [$v->pivot->variant_type_id => $v->id])->all();

        $deviceBrands = Brand::query()->where('is_device_brand', true)->where('is_active', true)->orderBy('name')->get();
        $deviceModels = DeviceModel::query()->where('is_active', true)->with(['brand', 'deviceBrand'])->orderBy('name')->get();
        $branches = Branch::query()->where('is_active', true)->orderBy('sort_order')->get();
        $branchConfigsByBranch = $item->branchConfigs->keyBy('branch_id');
        $suppliers = Supplier::query()->where('is_active', true)->orderBy('name')->get();

        // Build verified compatible summary for client-side real-time name suggestion (NAM-01R/03)
        $verifiedCompatNames = $verifiedModels->map(fn ($m) => trim($m->brand_display_name.' '.$m->name))->values()->all();

        [$activeCartCount, $activeCartQty] = $this->cartBadgeCounts();

        return view('items.edit', [
            'tab' => $tab,
            'item' => $item,
            'categories' => $categories,
            'groups' => $allGroups,
            'groupEligibility' => $groupEligibility,
            'suggestedGroups' => $suggestedGroups,
            'recommendedBrands' => $recommendedBrands,
            'otherProductBrands' => $otherProductBrands,
            'brandCategoryNeedsReview' => $brandCategoryNeedsReview,
            'hasActiveCart' => $hasActiveCart,
            'grades' => $grades,
            'variantTypes' => $variantTypes,
            'selectedVariantsByType' => $selectedVariantsByType,
            'deviceBrands' => $deviceBrands,
            'deviceModels' => $deviceModels,
            'verifiedCompatNames' => $verifiedCompatNames,
            'branches' => $branches,
            'branchConfigsByBranch' => $branchConfigsByBranch,
            'branchRacksByBranch' => $item->branchRacks->keyBy('branch_id'),
            'suppliers' => $suppliers,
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
            'grade_id' => ['nullable', 'integer', 'exists:product_grades,id'],
            'grade' => ['nullable', 'string', 'max:60'],
            'variant' => ['nullable', 'string', 'max:100'],
            'variant_values' => ['nullable', 'array'],
            'variant_values.*' => ['nullable', 'integer', 'exists:variant_values,id'],
            'product_code' => ['nullable', 'string', 'max:80'],
            'full_name' => ['nullable', 'string', 'max:500'],
            'display_name' => ['nullable', 'string', 'max:255'],
            'search_aliases' => ['nullable', 'string', 'max:500'],
            'is_purchasable' => ['nullable', 'boolean'],
            'lifecycle_status' => ['required', 'in:active,phase_out,discontinued'],
            'notes' => ['nullable', 'string', 'max:1000'],
            'draft_ketoko_name' => ['nullable', 'string', 'max:255'],
            'draft_ketoko_barcode' => ['nullable', 'string', 'max:80'],
            'draft_ketoko_category' => ['nullable', 'string', 'max:120'],
            'draft_ketoko_brand' => ['nullable', 'string', 'max:120'],
            'draft_ketoko_cost_price' => ['nullable', 'numeric', 'min:0'],
            'draft_ketoko_sell_price' => ['nullable', 'numeric', 'min:0'],
            'branch_racks' => ['nullable', 'array'],
            'branch_racks.*' => ['nullable', 'string', 'max:60'],
        ]);

        $brandState = $validated['brand_state'];
        $brandId = $brandState === 'named' ? ($validated['brand_id'] ?? null) : null;
        if ($brandState === 'named' && ! $brandId) {
            return back()->withInput()->withErrors(['brand_id' => 'Pilih Master Brand jika status merek adalah "Punya Brand", atau pilih "Tanpa Merek" / "Belum Diketahui".']);
        }

        // Q-PDM-GRP-02 Guard: Verify item satisfies all Required Compatible of selected Group
        $newGroupId = ! empty($validated['product_group_id']) ? (int) $validated['product_group_id'] : null;
        if ($newGroupId !== null) {
            $group = ProductGroup::query()->with('requiredModels.brand')->find($newGroupId);
            if ($group && $group->requiredModels->isNotEmpty()) {
                $verifiedModelIds = $item->compatibilities()
                    ->where('claim_status', 'verified')
                    ->pluck('device_model_id')
                    ->all();

                $missing = $group->requiredModels->filter(fn ($m) => ! in_array($m->id, $verifiedModelIds, true));
                if ($missing->isNotEmpty()) {
                    $missingText = $missing->map(fn ($m) => trim($m->brand_display_name.' '.$m->name))->implode(', ');

                    return back()->withInput()->withErrors([
                        'product_group_id' => "SKU ini belum memenuhi Required Compatible (Verified) milik Group \"{$group->name}\". Model yang masih kurang: {$missingText}. Lengkapi dulu di Tab Compatible Perangkat.",
                    ]);
                }
            }
        }

        $oldGroupId = $item->enrichment?->product_group_id;
        $brandName = $brandId ? Brand::query()->where('id', $brandId)->value('name') : null;
        $gradeId = ! empty($validated['grade_id']) ? (int) $validated['grade_id'] : null;
        $gradeText = $gradeId
            ? ProductGrade::query()->where('id', $gradeId)->value('name')
            : ($validated['grade'] ?? null);

        // Sync structured variants (VAR-02: max 1 value per type)
        $variantInput = $validated['variant_values'] ?? null;
        $variantSummary = $validated['variant'] ?? null;
        if (is_array($variantInput)) {
            $validValueIds = array_values(array_filter(array_map('intval', $variantInput), fn ($id) => $id > 0));
            $values = VariantValue::query()->whereIn('id', $validValueIds)->get();

            DB::table('item_variant_values')->where('item_id', $item->id)->delete();
            $seenTypes = [];
            $labels = [];
            foreach ($values as $v) {
                if (isset($seenTypes[$v->variant_type_id])) {
                    continue;
                }
                $seenTypes[$v->variant_type_id] = true;
                $labels[] = $v->value;
                DB::table('item_variant_values')->insert([
                    'item_id' => $item->id,
                    'variant_type_id' => $v->variant_type_id,
                    'variant_value_id' => $v->id,
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);
            }
            if (count($labels) > 0) {
                $variantSummary = implode(' ', $labels);
            }
        }

        ItemEnrichment::query()->updateOrCreate(
            ['item_id' => $item->id],
            [
                'category_id' => $validated['category_id'] ?? null,
                'product_group_id' => $newGroupId,
                'brand_id' => $brandId,
                'brand_state' => $brandState,
                'product_brand' => $brandName,
                'grade_id' => $gradeId,
                'grade' => $gradeText,
                'variant' => $variantSummary,
                'product_code' => ! empty($validated['product_code']) ? trim((string) $validated['product_code']) : null,
                'full_name' => ! empty($validated['full_name']) ? trim((string) $validated['full_name']) : null,
                'display_name' => ! empty($validated['display_name']) ? trim((string) $validated['display_name']) : null,
                'search_aliases' => $validated['search_aliases'] ?? null,
                'is_purchasable' => $request->boolean('is_purchasable'),
                'lifecycle_status' => $validated['lifecycle_status'],
                'notes' => $validated['notes'] ?? null,
                'draft_ketoko_name' => isset($validated['draft_ketoko_name']) && trim((string) $validated['draft_ketoko_name']) !== '' ? trim((string) $validated['draft_ketoko_name']) : null,
                'draft_ketoko_barcode' => isset($validated['draft_ketoko_barcode']) && trim((string) $validated['draft_ketoko_barcode']) !== '' ? trim((string) $validated['draft_ketoko_barcode']) : null,
                'draft_ketoko_category' => isset($validated['draft_ketoko_category']) && trim((string) $validated['draft_ketoko_category']) !== '' ? trim((string) $validated['draft_ketoko_category']) : null,
                'draft_ketoko_brand' => isset($validated['draft_ketoko_brand']) && trim((string) $validated['draft_ketoko_brand']) !== '' ? trim((string) $validated['draft_ketoko_brand']) : null,
                'draft_ketoko_cost_price' => array_key_exists('draft_ketoko_cost_price', $validated) && $validated['draft_ketoko_cost_price'] !== null && $validated['draft_ketoko_cost_price'] !== '' ? (float) $validated['draft_ketoko_cost_price'] : null,
                'draft_ketoko_sell_price' => array_key_exists('draft_ketoko_sell_price', $validated) && $validated['draft_ketoko_sell_price'] !== null && $validated['draft_ketoko_sell_price'] !== '' ? (float) $validated['draft_ketoko_sell_price'] : null,
            ]
        );

        // Sync canonical per-branch physical rack locations (Layer 2 — terpisah dari Group)
        if ($request->has('branch_racks')) {
            $validBranchIds = Branch::query()->pluck('id')->all();
            foreach ((array) ($validated['branch_racks'] ?? []) as $branchId => $rackCode) {
                $bId = (int) $branchId;
                if (! in_array($bId, $validBranchIds, true)) {
                    continue;
                }
                $cleanRack = trim((string) $rackCode);
                if ($cleanRack === '') {
                    \App\Models\ItemBranchRack::query()
                        ->where('ketoko_item_id', $item->id)
                        ->where('branch_id', $bId)
                        ->delete();
                } else {
                    \App\Models\ItemBranchRack::query()->updateOrCreate(
                        ['ketoko_item_id' => $item->id, 'branch_id' => $bId],
                        ['rack_code' => mb_substr($cleanRack, 0, 60)]
                    );
                }
            }
        }

        $msg = "Data pengayaan (Lapis 2) untuk {$item->ketoko_code} berhasil disimpan.";
        if ($oldGroupId !== $newGroupId) {
            $hasActiveCart = PlanningCartItem::query()
                ->where('fulfilling_item_id', $item->id)
                ->where('status', 'active')
                ->whereHas('session', fn ($q) => $q->where('status', 'active'))
                ->exists();
            if ($hasActiveCart) {
                $msg .= ' Perhatian (NGR-03): SKU ini memiliki baris di Cart aktif — tinjau kembali atribusi di halaman Cart.';
            }
        }

        return redirect()->route('items.edit', ['item' => $item, 'tab' => 'identity'])->with('success', $msg);
    }

    public function updatePlanningConfig(Request $request, KetokoItem $item): RedirectResponse
    {
        $validated = $request->validate([
            'planning_lead_time_days' => ['nullable', 'integer', 'min:1', 'max:365'],
            'branch_configs' => ['nullable', 'array'],
            'branch_configs.*.min_stock_mode' => ['nullable', 'in:auto,manual'],
            'branch_configs.*.manual_min_stock' => ['nullable', 'integer', 'min:0', 'max:999999'],
            'branch_configs.*.lead_time_days_override' => ['nullable', 'integer', 'min:1', 'max:365'],
        ]);

        ItemEnrichment::query()->updateOrCreate(
            ['item_id' => $item->id],
            ['planning_lead_time_days' => $validated['planning_lead_time_days'] ?? null]
        );

        foreach ($request->input('branch_configs', []) as $branchId => $cfg) {
            $mode = ($cfg['min_stock_mode'] ?? 'auto') === 'manual' ? 'manual' : 'auto';
            $manualMin = isset($cfg['manual_min_stock']) && $cfg['manual_min_stock'] !== '' ? (int) $cfg['manual_min_stock'] : null;
            $lt = isset($cfg['lead_time_days_override']) && $cfg['lead_time_days_override'] !== '' ? (int) $cfg['lead_time_days_override'] : null;

            if ($mode === 'auto' && $manualMin === null && $lt === null) {
                ItemBranchConfig::query()
                    ->where('item_id', $item->id)
                    ->where('branch_id', (int) $branchId)
                    ->delete();

                continue;
            }

            ItemBranchConfig::query()->updateOrCreate(
                ['item_id' => $item->id, 'branch_id' => (int) $branchId],
                [
                    'min_stock_mode' => $mode,
                    'manual_min_stock' => $manualMin,
                    'lead_time_days_override' => $lt,
                ]
            );
        }

        return redirect()->route('items.edit', ['item' => $item, 'tab' => 'planning'])
            ->with('success', "Pengaturan perencanaan Non-Group (NGR-02/LT-03) untuk {$item->ketoko_code} berhasil disimpan.");
    }

    public function storeSupplier(Request $request, KetokoItem $item): RedirectResponse
    {
        $validated = $request->validate([
            'supplier_id' => ['required', 'integer', 'exists:suppliers,id'],
            'supplier_sku_code' => ['nullable', 'string', 'max:80'],
            'lead_time_days' => ['nullable', 'integer', 'min:1', 'max:365'],
            'reference_price' => ['nullable', 'numeric', 'min:0'],
            'is_reference' => ['nullable', 'boolean'],
            'notes' => ['nullable', 'string', 'max:300'],
        ]);

        $isRef = $request->boolean('is_reference');
        if ($isRef) {
            ItemSupplier::query()->where('item_id', $item->id)->update(['is_reference' => false]);
        }

        ItemSupplier::query()->updateOrCreate(
            ['item_id' => $item->id, 'supplier_id' => (int) $validated['supplier_id']],
            [
                'supplier_sku_code' => ! empty($validated['supplier_sku_code']) ? trim((string) $validated['supplier_sku_code']) : null,
                'lead_time_days' => $validated['lead_time_days'] ?? null,
                'reference_price' => $validated['reference_price'] ?? null,
                'is_reference' => $isRef,
                'notes' => ! empty($validated['notes']) ? trim((string) $validated['notes']) : null,
            ]
        );

        return redirect()->route('items.edit', ['item' => $item, 'tab' => 'planning'])
            ->with('success', 'Relasi Produk–Supplier (LT-01) berhasil disimpan.');
    }

    public function destroySupplier(KetokoItem $item, ItemSupplier $itemSupplier): RedirectResponse
    {
        abort_if($itemSupplier->item_id !== $item->id, 404);
        $itemSupplier->delete();

        return redirect()->route('items.edit', ['item' => $item, 'tab' => 'planning'])
            ->with('success', 'Relasi Produk–Supplier telah dihapus.');
    }

    public function storeCompatibility(Request $request, KetokoItem $item): RedirectResponse
    {
        $validated = $request->validate([
            'device_model_id' => ['nullable', 'integer', 'exists:device_models,id'],
            'device_model_ids' => ['nullable', 'array'],
            'device_model_ids.*' => ['integer', 'exists:device_models,id'],
            'claim_status' => ['required', 'in:verified,unverified,conditional,incompatible'],
            'evidence_source' => ['nullable', 'string', 'max:120'],
            'notes' => ['nullable', 'string', 'max:500'],
        ]);

        $modelIds = array_values(array_unique(array_filter(array_merge(
            ! empty($validated['device_model_id']) ? [(int) $validated['device_model_id']] : [],
            array_map('intval', (array) ($validated['device_model_ids'] ?? []))
        ), fn ($id) => $id > 0)));

        if (count($modelIds) === 0) {
            return back()->withErrors(['device_model_ids' => 'Pilih minimal satu Model HP terlebih dahulu.']);
        }

        $now = Carbon::now();
        foreach ($modelIds as $modelId) {
            ItemCompatibility::query()->updateOrCreate(
                [
                    'item_id' => $item->id,
                    'device_model_id' => $modelId,
                ],
                [
                    'claim_status' => $validated['claim_status'],
                    'evidence_source' => $validated['evidence_source'] ?? null,
                    'notes' => $validated['notes'] ?? null,
                    'reviewed_at' => $now,
                ]
            );
        }

        $count = count($modelIds);

        return redirect()->route('items.edit', ['item' => $item, 'tab' => 'compatible'])
            ->with('success', "{$count} relasi Compatible berhasil ditambahkan/diperbarui.");
    }

    public function destroyCompatibility(KetokoItem $item, ItemCompatibility $compatibility): RedirectResponse
    {
        abort_if($compatibility->item_id !== $item->id, 404);
        $compatibility->delete();

        return redirect()->route('items.edit', ['item' => $item, 'tab' => 'compatible'])
            ->with('success', 'Relasi Compatible telah dihapus.');
    }

    public function ketokoDrafts(Request $request, \App\Services\Export\KetokoDatasheetSyncService $syncService): View
    {
        $q = trim((string) $request->input('q', ''));
        $fieldFilter = (string) $request->input('field', 'all');
        if (! in_array($fieldFilter, ['all', 'sku', 'rack', 'description', 'master', 'price'], true)) {
            $fieldFilter = 'all';
        }
        $perPage = (int) $request->input('per_page', 25);
        if (! in_array($perPage, [10, 25, 50, 100], true)) {
            $perPage = 25;
        }

        // Only inspect SKUs that actually have Layer 2 data (fast even with 15,000+ SKUs)
        $candidates = KetokoItem::query()
            ->where(function ($sub) {
                $sub->whereHas('enrichment', function ($e) {
                    $e->whereNotNull('product_group_id')
                        ->orWhereNotNull('product_code')
                        ->orWhereNotNull('draft_ketoko_name')
                        ->orWhereNotNull('draft_ketoko_barcode')
                        ->orWhereNotNull('draft_ketoko_category')
                        ->orWhereNotNull('draft_ketoko_brand')
                        ->orWhereNotNull('draft_ketoko_cost_price')
                        ->orWhereNotNull('draft_ketoko_sell_price');
                })
                    ->orWhereHas('branchRacks')
                    ->orWhereHas('compatibilities', fn ($c) => $c->where('claim_status', 'verified'));
            })
            ->when($q !== '', function ($sub) use ($q) {
                $sub->where(function ($s) use ($q) {
                    $s->where('ketoko_code', 'like', "%{$q}%")
                        ->orWhere('name', 'like', "%{$q}%")
                        ->orWhere('sku', 'like', "%{$q}%")
                        ->orWhere('rack', 'like', "%{$q}%");
                });
            })
            ->with([
                'enrichment.group',
                'branchRacks.branch',
                'compatibilities' => fn ($c) => $c->where('claim_status', 'verified')->with('deviceModel'),
            ])
            ->orderBy('ketoko_code')
            ->get();

        $allDiffs = $candidates
            ->map(fn (KetokoItem $item) => $syncService->buildDraftDiff($item))
            ->filter(fn (array $d) => $d['has_changes'])
            ->values();

        $counts = [
            'total' => $allDiffs->count(),
            'sku' => $allDiffs->filter(fn ($d) => in_array('sku', $d['changed_fields'], true))->count(),
            'rack' => $allDiffs->filter(fn ($d) => in_array('rack', $d['changed_fields'], true))->count(),
            'description' => $allDiffs->filter(fn ($d) => in_array('description', $d['changed_fields'], true))->count(),
            'master' => $allDiffs->filter(fn ($d) => count(array_intersect(['name', 'barcode', 'category', 'brand'], $d['changed_fields'])) > 0)->count(),
            'price' => $allDiffs->filter(fn ($d) => $d['has_price_change'])->count(),
        ];

        $filtered = match ($fieldFilter) {
            'all' => $allDiffs,
            'master' => $allDiffs->filter(fn ($d) => count(array_intersect(['name', 'barcode', 'category', 'brand'], $d['changed_fields'])) > 0)->values(),
            'price' => $allDiffs->filter(fn ($d) => $d['has_price_change'])->values(),
            default => $allDiffs->filter(fn ($d) => in_array($fieldFilter, $d['changed_fields'], true))->values(),
        };

        $page = max(1, (int) $request->input('page', 1));
        $paginator = new \Illuminate\Pagination\LengthAwarePaginator(
            $filtered->forPage($page, $perPage)->values(),
            $filtered->count(),
            $perPage,
            $page,
            ['path' => $request->url(), 'query' => $request->query()]
        );

        [$activeCartCount, $activeCartQty] = $this->cartBadgeCounts();

        return view('items.ketoko-drafts', [
            'drafts' => $paginator,
            'counts' => $counts,
            'filters' => [
                'q' => $q,
                'field' => $fieldFilter,
            ],
            'perPage' => $perPage,
            'activeCartCount' => $activeCartCount,
            'activeCartQty' => $activeCartQty,
        ]);
    }

    public function exportKetokoDrafts(Request $request, \App\Services\Export\KetokoDatasheetSyncService $syncService): \Illuminate\Http\Response|RedirectResponse
    {
        $selectedIds = array_values(array_filter(array_map('intval', (array) $request->input('item_ids', [])), fn ($id) => $id > 0));

        $query = KetokoItem::query()
            ->with([
                'enrichment.group',
                'branchRacks.branch',
                'compatibilities' => fn ($c) => $c->where('claim_status', 'verified')->with('deviceModel'),
            ])
            ->orderBy('ketoko_code');

        if (count($selectedIds) > 0) {
            $query->whereIn('id', $selectedIds);
        } else {
            $query->where(function ($sub) {
                $sub->whereHas('enrichment', function ($e) {
                    $e->whereNotNull('product_group_id')
                        ->orWhereNotNull('product_code')
                        ->orWhereNotNull('draft_ketoko_name')
                        ->orWhereNotNull('draft_ketoko_barcode')
                        ->orWhereNotNull('draft_ketoko_category')
                        ->orWhereNotNull('draft_ketoko_brand')
                        ->orWhereNotNull('draft_ketoko_cost_price')
                        ->orWhereNotNull('draft_ketoko_sell_price');
                })
                    ->orWhereHas('branchRacks')
                    ->orWhereHas('compatibilities', fn ($c) => $c->where('claim_status', 'verified'));
            });
        }

        $items = $query->get()->filter(fn (KetokoItem $item) => $syncService->buildDraftDiff($item)['has_changes'])->values();

        if ($items->isEmpty()) {
            return redirect()->route('items.ketoko.drafts')
                ->withErrors(['export' => 'Tidak ada SKU dengan perubahan untuk diekspor ke /datasheet Ketoko.']);
        }

        $binary = $syncService->generateDatasheetXlsxBinary($items, true);
        $filename = 'Datasheet-Perbaikan-Ketoko-'.Carbon::now()->format('Y-m-d_Hi').'.xlsx';

        return response($binary, 200, [
            'Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition' => 'attachment; filename="'.$filename.'"',
        ]);
    }

    public function exportKetokoSubset(Request $request, \App\Services\Export\KetokoDatasheetSyncService $syncService): \Illuminate\Http\Response|RedirectResponse
    {
        $q = trim((string) $request->input('q', ''));
        $rackFilter = trim((string) $request->input('rack', ''));
        $category = trim((string) $request->input('ketoko_category', ''));
        $brand = trim((string) $request->input('ketoko_brand', ''));

        $items = KetokoItem::query()
            ->when($q !== '', function ($sub) use ($q) {
                $sub->where(function ($s) use ($q) {
                    $s->where('ketoko_code', 'like', "%{$q}%")
                        ->orWhere('name', 'like', "%{$q}%")
                        ->orWhere('barcode', 'like', "%{$q}%")
                        ->orWhere('sku', 'like', "%{$q}%")
                        ->orWhere('description', 'like', "%{$q}%");
                });
            })
            ->when($rackFilter !== '', fn ($sub) => $sub->where('rack', 'like', "%{$rackFilter}%"))
            ->when($category !== '', fn ($sub) => $sub->where('ketoko_category', $category))
            ->when($brand !== '', fn ($sub) => $sub->where('ketoko_brand', $brand))
            ->orderBy('ketoko_code')
            ->limit(5000)
            ->get();

        if ($items->isEmpty()) {
            return redirect()->route('items.ketoko', $request->query())
                ->withErrors(['export' => 'Tidak ada SKU yang cocok dengan filter saat ini untuk diekspor.']);
        }

        $binary = $syncService->generateDatasheetXlsxBinary($items, false);
        $filename = 'Datasheet-Subset-Ketoko-'.Carbon::now()->format('Y-m-d_Hi').'.xlsx';

        return response($binary, 200, [
            'Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition' => 'attachment; filename="'.$filename.'"',
        ]);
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
