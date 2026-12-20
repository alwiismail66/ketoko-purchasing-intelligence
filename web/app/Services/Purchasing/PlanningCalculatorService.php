<?php

namespace App\Services\Purchasing;

use App\Models\AppPlanningSetting;
use App\Models\Branch;
use App\Models\Category;
use App\Models\ItemBranchConfig;
use App\Models\ItemEnrichment;
use App\Models\ItemSupplier;
use App\Models\KetokoImportBatch;
use App\Models\KetokoItem;
use App\Models\KetokoPriceReference;
use App\Models\KetokoSalesRecord;
use App\Models\KetokoStockSnapshot;
use App\Models\MovementThreshold;
use App\Models\PlanningCartItem;
use App\Models\ProductGroup;
use App\Models\ProductGroupSubstitution;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

class PlanningCalculatorService
{
    /**
     * PRI-01 + Operational Audit Decision (Putaran 2B):
     * P1 -> P2 -> P3 -> Perlu Review -> Monitor -> Cukup.
     */
    public const PRIORITY_ORDER = [
        'P1' => 1,
        'P2' => 2,
        'P3' => 3,
        'Perlu Review' => 4,
        'Monitor' => 5,
        'Cukup' => 6,
    ];

    public const MOVEMENT_ORDER = [
        'Cepat' => 1,
        'Sedang' => 2,
        'Lambat' => 3,
        'Tanpa Penjualan' => 4,
    ];

    /**
     * Load configurable planning settings (LT-03: Safety Days ditunda / efektif 0 di baseline awal).
     */
    public function getSettings(): array
    {
        $presetsRaw = AppPlanningSetting::getValue('period_presets_json', '[7,14,30,60,90]');
        $presets = json_decode((string) $presetsRaw, true);

        return [
            'default_lead_time_days' => (int) AppPlanningSetting::getValue('default_lead_time_days', 7),
            'default_safety_days' => 0, // LT-03: Safety Days ditunda (efektif 0 di baseline awal)
            'period_presets' => is_array($presets) && count($presets) > 0 ? array_map('intval', $presets) : [7, 14, 30, 60, 90],
            'movement_fast_min_daily' => (float) AppPlanningSetting::getValue('movement_fast_min_daily', 0.5),
            'movement_medium_min_daily' => (float) AppPlanningSetting::getValue('movement_medium_min_daily', 0.15),
        ];
    }

    /**
     * Get latest completed stock & sales import metadata for freshness / stale check.
     */
    public function getFreshnessMetadata(): array
    {
        $latestStock = KetokoImportBatch::query()
            ->where('import_type', 'mutasi_stock')
            ->where('status', 'completed')
            ->latest('imported_at')
            ->latest('id')
            ->first();

        $latestSales = KetokoImportBatch::query()
            ->where('import_type', 'sales_branch')
            ->where('status', 'completed')
            ->latest('imported_at')
            ->latest('id')
            ->first();

        return [
            'stock_batch_id' => $latestStock?->id,
            'stock_imported_at' => $latestStock?->imported_at,
            'sales_batch_id' => $latestSales?->id,
            'sales_imported_at' => $latestSales?->imported_at,
        ];
    }

    /**
     * Calculate complete Group + Non-Group planning worklist for given branch codes & period (v0.8 / v1.4).
     *
     * @param  array<int, string>  $branchCodes
     * @param  array<string, mixed>  $options
     */
    public function calculate(array $branchCodes, int $periodDays = 30, array $options = []): array
    {
        $includeNonGroupBreakdown = (bool) ($options['include_non_group_breakdown'] ?? true);
        $skipNonGroup = (bool) ($options['skip_non_group'] ?? false);
        $onlyNonGroupItemId = isset($options['only_non_group_item_id']) ? (int) $options['only_non_group_item_id'] : null;

        $periodDays = max(1, $periodDays);
        $settings = $this->getSettings();
        $freshness = $this->getFreshnessMetadata();

        $branches = Branch::query()
            ->where('is_active', true)
            ->when(count($branchCodes) > 0, fn ($q) => $q->whereIn('code', $branchCodes))
            ->orderBy('sort_order')
            ->get();

        if ($branches->isEmpty()) {
            $branches = Branch::query()->where('is_active', true)->orderBy('sort_order')->get();
        }

        $branchIds = $branches->pluck('id')->all();
        $branchCodeById = $branches->pluck('code', 'id')->all();
        $branchCount = max(1, count($branchIds));

        // Load Movement thresholds (Global + Category overrides, MOV-03..05)
        $globalThreshold = MovementThreshold::query()->whereNull('category_id')->first();
        $thresholdsByCategory = MovementThreshold::query()
            ->whereNotNull('category_id')
            ->get()
            ->keyBy('category_id')
            ->all();

        $stockByItemBranch = $this->loadLatestStockMap($branchIds);
        $salesByItemBranch = $this->loadSalesMap($branchIds, $periodDays);
        $priceByItem = $this->loadPriceReferenceMap();

        // Active Cart items (ONLY status = 'active' in active session enter Pipeline / activeCart)
        $activeCartItems = PlanningCartItem::query()
            ->where('status', 'active')
            ->whereHas('session', fn ($q) => $q->where('status', 'active'))
            ->get();

        [$cartByGroupBranch, $cartByGroupSkuBranch, $cartByNonGroupItemBranch] = $this->buildActiveCartMaps(
            $activeCartItems,
            $branchCodeById
        );

        // Load active Product Groups & their items
        $groups = ProductGroup::query()
            ->where('is_active', true)
            ->with(['category.parent', 'branchConfigs', 'requiredModels.brand'])
            ->orderBy('name')
            ->get()
            ->keyBy('id');

        $enrichmentsByItemId = ItemEnrichment::query()
            ->with(['category.parent', 'brand', 'gradeRef'])
            ->get()
            ->keyBy('item_id');

        $groupItemIds = [];
        foreach ($enrichmentsByItemId as $itemId => $enrichment) {
            $gid = $enrichment->product_group_id;
            if ($gid && $groups->has($gid)) {
                $groupItemIds[] = $itemId;
            }
        }

        $itemsByGroup = [];
        if (count($groupItemIds) > 0) {
            $groupItems = KetokoItem::query()
                ->where('sync_status', 'active')
                ->whereIn('id', $groupItemIds)
                ->with([
                    'enrichment.category.parent',
                    'enrichment.brand',
                    'enrichment.gradeRef',
                    'compatibilities.deviceModel.brand',
                    'branchConfigs',
                    'itemSuppliers.supplier',
                ])
                ->orderBy('ketoko_code')
                ->get();

            foreach ($groupItems as $item) {
                $gid = $item->enrichment?->product_group_id;
                if ($gid && $groups->has($gid)) {
                    $itemsByGroup[$gid][] = $item;
                }
            }
        }

        $nonGroupItems = [];
        $branchConfigsByItemId = [];
        $refSupplierByItemId = collect();
        if (! $skipNonGroup) {
            $branchConfigs = ItemBranchConfig::query()
                ->whereIn('branch_id', $branchIds)
                ->when($onlyNonGroupItemId !== null, fn ($q) => $q->where('item_id', $onlyNonGroupItemId))
                ->get();
            foreach ($branchConfigs as $cfg) {
                $branchConfigsByItemId[$cfg->item_id][$cfg->branch_id] = $cfg;
            }

            $refSupplierByItemId = ItemSupplier::query()
                ->where('is_reference', true)
                ->when($onlyNonGroupItemId !== null, fn ($q) => $q->where('item_id', $onlyNonGroupItemId))
                ->with('supplier')
                ->get()
                ->keyBy('item_id');

            $nonGroupItems = DB::table('ketoko_items')
                ->where('sync_status', 'active')
                ->when($onlyNonGroupItemId !== null, fn ($q) => $q->where('id', $onlyNonGroupItemId))
                ->when(count($groupItemIds) > 0, fn ($q) => $q->whereNotIn('id', $groupItemIds))
                ->orderBy('ketoko_code')
                ->get(['id', 'ketoko_code', 'name', 'unit', 'ketoko_brand', 'ketoko_category'])
                ->all();
        }

        $substitutions = ProductGroupSubstitution::query()
            ->where('is_approved', true)
            ->get();

        // --- STEP 1: Compute per-branch independent state for every Group (LC-PUR-PLN-35) ---
        $branchGroupStates = []; // [branch_id][group_id] => state

        foreach ($branches as $branch) {
            $bId = $branch->id;
            $bCode = $branch->code;

            foreach ($groups as $gId => $group) {
                $members = $itemsByGroup[$gId] ?? [];
                $bConfig = $group->branchConfigs->firstWhere('branch_id', $bId);
                $thresholdRule = MovementThreshold::resolveForCategory($group->category, $globalThreshold, $thresholdsByCategory);

                $skuStates = [];
                $totalSales = 0;
                $totalStock = 0;
                $autoMinGroup = 0;
                $hasUnknownLeadTime = false;
                $groupLeadTimeInfo = $this->resolveGroupLeadTime($group, $bConfig, $settings);

                foreach ($members as $item) {
                    $sold = $salesByItemBranch[$item->id][$bId] ?? 0;
                    $stock = $stockByItemBranch[$item->id][$bId] ?? 0;
                    $avgDaily = $sold / $periodDays;

                    $ltInfo = $this->resolveItemLeadTime($item, $group, $bConfig, null, $settings);
                    $effLt = $ltInfo['days'];
                    if ($group->min_stock_mode === 'auto' && $effLt === null && $sold > 0) {
                        $hasUnknownLeadTime = true;
                    }

                    // LT-03: Auto Min = CEIL(avgDaily * LeadTime) with Safety Days = 0
                    $autoMinSku = ($sold > 0 && $effLt !== null && $effLt > 0)
                        ? (int) ceil($avgDaily * $effLt)
                        : 0;

                    $totalSales += $sold;
                    $totalStock += $stock;
                    $autoMinGroup += $autoMinSku;

                    $eq30Local = ($sold * 30.0) / $periodDays;
                    $localSkuMovement = $this->classifyMovementFromEq30(
                        $sold,
                        $eq30Local,
                        $thresholdRule['sku_fast'],
                        $thresholdRule['sku_medium']
                    );

                    $skuStates[$item->id] = [
                        'item' => $item,
                        'sold_qty' => $sold,
                        'stock_qty' => $stock,
                        'auto_min_sku' => $autoMinSku,
                        'target_sku' => $group->min_stock_mode === 'auto' ? $autoMinSku : null,
                        'no_history' => $sold === 0,
                        'lead_time_days' => $effLt,
                        'lead_time_source' => $ltInfo['source'],
                        'local_movement' => $localSkuMovement,
                        'cart_qty' => $cartByGroupSkuBranch[$gId][$item->id][$bCode] ?? 0,
                        'is_purchasable' => $item->enrichment?->is_purchasable ?? true,
                    ];
                }

                $manualNoHistory = false;
                if ($group->min_stock_mode === 'manual') {
                    $minGroup = max(0, (int) ($bConfig?->manual_min_stock ?? 0));
                    if ($totalSales > 0 && $minGroup > 0) {
                        $allocations = $this->allocateLargestRemainder($skuStates, $minGroup);
                        foreach ($allocations as $itemId => $targetVal) {
                            $skuStates[$itemId]['target_sku'] = $targetVal;
                        }
                    } else {
                        $manualNoHistory = $minGroup > 0;
                    }
                } else {
                    $minGroup = $autoMinGroup;
                }

                $activeCartGroup = $cartByGroupBranch[$gId][$bCode] ?? 0;
                $surplusActual = max(0, $totalStock - $minGroup);
                $residualBeforeSub = max(0, $minGroup - $totalStock - $activeCartGroup);

                $eq30LocalGroup = ($totalSales * 30.0) / $periodDays;
                $localGroupMovement = $this->classifyMovementFromEq30(
                    $totalSales,
                    $eq30LocalGroup,
                    $thresholdRule['group_fast'],
                    $thresholdRule['group_medium']
                );

                $needsReview = count($members) === 0 || $hasUnknownLeadTime;

                $branchGroupStates[$bId][$gId] = [
                    'group_id' => $gId,
                    'branch_id' => $bId,
                    'branch_code' => $bCode,
                    'sold_qty' => $totalSales,
                    'stock_qty' => $totalStock,
                    'min_stock' => $minGroup,
                    'cart_qty' => $activeCartGroup,
                    'surplus_actual' => $surplusActual,
                    'surplus_remaining' => $surplusActual,
                    'residual_before_sub' => $residualBeforeSub,
                    'substitution_coverage' => 0,
                    'substitution_sources' => [],
                    'manual_no_history' => $manualNoHistory,
                    'lead_time_days' => $groupLeadTimeInfo['days'],
                    'lead_time_source' => $groupLeadTimeInfo['source'],
                    'local_movement' => $localGroupMovement,
                    'needs_review' => $needsReview,
                    'review_reason' => count($members) === 0
                        ? 'Group kosong (belum memiliki anggota SKU)'
                        : ($hasUnknownLeadTime ? 'Lead Time belum ditentukan (UNKNOWN)' : null),
                    'skus' => $skuStates,
                ];
            }

            // --- STEP 2: Directed Substitution Allocation within SAME branch (PLN-01: maximize total fulfillment first) ---
            $this->allocateSubstitutionsForBranch($branchGroupStates[$bId], $substitutions, $groups);

            // --- STEP 3: Compute Masih Kurang, Local Priority (PRI-01), & Group-First Auto Qty per SKU ---
            foreach ($branchGroupStates[$bId] as $gId => &$state) {
                $masihKurang = max(
                    0,
                    $state['min_stock'] - $state['stock_qty'] - $state['cart_qty'] - $state['substitution_coverage']
                );
                $state['masih_kurang'] = $masihKurang;

                $avgDailyGroup = $state['sold_qty'] / $periodDays;
                $state['priority'] = $this->determinePriorityV08(
                    $state['stock_qty'],
                    $state['min_stock'],
                    $state['substitution_coverage'],
                    $avgDailyGroup,
                    $state['lead_time_days'],
                    $state['needs_review']
                );

                // Sort SKUs by sales DESC, ketoko_code ASC (LC-PUR-PLN-10)
                uasort($state['skus'], function (array $a, array $b) {
                    if ($a['sold_qty'] !== $b['sold_qty']) {
                        return $b['sold_qty'] <=> $a['sold_qty'];
                    }

                    return strcmp($a['item']->ketoko_code, $b['item']->ketoko_code);
                });

                $remainingNeed = $masihKurang;
                $hasImbalance = false;

                foreach ($state['skus'] as &$sku) {
                    $skuTarget = $sku['target_sku'];
                    $skuShortage = $skuTarget !== null
                        ? max(0, $skuTarget - ($sku['stock_qty'] + $sku['cart_qty']))
                        : 0;

                    $sku['sku_shortage'] = $skuShortage;

                    if (! $sku['is_purchasable'] || $skuTarget === null) {
                        $sku['auto_qty'] = 0;

                        continue;
                    }

                    $allocated = min($remainingNeed, $skuShortage);
                    $sku['auto_qty'] = $allocated;
                    $remainingNeed -= $allocated;

                    if ($masihKurang === 0 && $skuShortage > 0) {
                        $hasImbalance = true;
                    }
                }
                unset($sku);

                $state['has_composition_imbalance'] = $hasImbalance;
            }
            unset($state);
        }

        // --- STEP 4: Aggregate across selected branches (PRI-01 highest risk, MOV-07R avg per branch) ---
        $groupRows = [];
        $totalAdvisorySpend = 0.0;
        $hasUnknownPriceInAdvisory = false;

        foreach ($groups as $gId => $group) {
            $thresholdRule = MovementThreshold::resolveForCategory($group->category, $globalThreshold, $thresholdsByCategory);
            $soldSum = 0;
            $stockSum = 0;
            $minSum = 0;
            $cartSum = 0;
            $subCovSum = 0;
            $masihKurangSum = 0;
            $hasImbalance = false;
            $manualNoHistory = false;
            $needsReview = false;
            $reviewReason = null;
            $highestPriority = 'Cukup';
            $subSourcesAgg = [];
            $branchBreakdown = [];
            $branchMovements = [];
            $skuAgg = [];
            $effectiveLtDays = null;
            $effectiveLtSource = 'Default Global';

            foreach ($branches as $branch) {
                $bId = $branch->id;
                $bCode = $branch->code;
                $st = $branchGroupStates[$bId][$gId];

                $soldSum += $st['sold_qty'];
                $stockSum += $st['stock_qty'];
                $minSum += $st['min_stock'];
                $cartSum += $st['cart_qty'];
                $subCovSum += $st['substitution_coverage'];
                $masihKurangSum += $st['masih_kurang'];
                $hasImbalance = $hasImbalance || $st['has_composition_imbalance'];
                $manualNoHistory = $manualNoHistory || $st['manual_no_history'];
                if ($st['needs_review']) {
                    $needsReview = true;
                    $reviewReason ??= $st['review_reason'];
                }
                $effectiveLtDays ??= $st['lead_time_days'];
                $effectiveLtSource = $st['lead_time_source'];

                // PRI-01: Multi-branch priority = highest risk across selected branches
                if ((self::PRIORITY_ORDER[$st['priority']] ?? 99) < (self::PRIORITY_ORDER[$highestPriority] ?? 99)) {
                    $highestPriority = $st['priority'];
                }

                $branchMovements[$bCode] = $st['local_movement'];

                foreach ($st['substitution_sources'] as $src) {
                    $key = $src['source_group_id'];
                    if (! isset($subSourcesAgg[$key])) {
                        $subSourcesAgg[$key] = [
                            'source_group_id' => $src['source_group_id'],
                            'source_group_name' => $src['source_group_name'],
                            'qty' => 0,
                        ];
                    }
                    $subSourcesAgg[$key]['qty'] += $src['qty'];
                }

                $branchBreakdown[$bCode] = [
                    'branch_id' => $bId,
                    'branch_code' => $bCode,
                    'sold_qty' => $st['sold_qty'],
                    'stock_qty' => $st['stock_qty'],
                    'min_stock' => $st['min_stock'],
                    'cart_qty' => $st['cart_qty'],
                    'substitution_coverage' => $st['substitution_coverage'],
                    'masih_kurang' => $st['masih_kurang'],
                    'priority' => $st['priority'],
                    'movement' => $st['local_movement'],
                    'lead_time_days' => $st['lead_time_days'],
                    'lead_time_source' => $st['lead_time_source'],
                ];

                foreach ($st['skus'] as $itemId => $sku) {
                    if (! isset($skuAgg[$itemId])) {
                        $priceInfo = $priceByItem[$itemId] ?? ['unit_price' => null, 'source_type' => 'UNKNOWN'];
                        $skuAgg[$itemId] = [
                            'item' => $sku['item'],
                            'item_id' => $itemId,
                            'ketoko_code' => $sku['item']->ketoko_code,
                            'name' => $sku['item']->effective_display_name,
                            'full_name' => $sku['item']->effective_full_name,
                            'product_brand' => $sku['item']->enrichment?->brand_label ?: ($sku['item']->ketoko_brand ?: 'Belum Diketahui'),
                            'grade' => $sku['item']->enrichment?->grade,
                            'variant' => $sku['item']->enrichment?->variant,
                            'unit' => $sku['item']->unit,
                            'is_purchasable' => $sku['is_purchasable'],
                            'lead_time_days' => $sku['lead_time_days'],
                            'lead_time_source' => $sku['lead_time_source'],
                            'sold_qty' => 0,
                            'stock_qty' => 0,
                            'target_sku' => $group->min_stock_mode === 'manual' && $manualNoHistory ? null : 0,
                            'cart_qty' => 0,
                            'estimated_stock' => 0,
                            'auto_qty' => 0,
                            'no_history' => true,
                            'unit_price' => $priceInfo['unit_price'],
                            'price_source' => $priceInfo['source_type'],
                            'branch_movements' => [],
                            'branch_contributions' => [],
                        ];
                    }

                    $skuAgg[$itemId]['sold_qty'] += $sku['sold_qty'];
                    $skuAgg[$itemId]['stock_qty'] += $sku['stock_qty'];
                    if ($sku['target_sku'] !== null && $skuAgg[$itemId]['target_sku'] !== null) {
                        $skuAgg[$itemId]['target_sku'] += $sku['target_sku'];
                    } elseif ($sku['target_sku'] === null) {
                        $skuAgg[$itemId]['target_sku'] = null;
                    }
                    $skuAgg[$itemId]['cart_qty'] += $sku['cart_qty'];
                    $skuAgg[$itemId]['auto_qty'] += $sku['auto_qty'];
                    if (! $sku['no_history']) {
                        $skuAgg[$itemId]['no_history'] = false;
                    }
                    $skuAgg[$itemId]['branch_movements'][$bCode] = $sku['local_movement'];
                    $skuAgg[$itemId]['branch_contributions'][$bCode] = [
                        'stock_qty' => $sku['stock_qty'],
                        'sold_qty' => $sku['sold_qty'],
                        'auto_qty' => $sku['auto_qty'],
                        'masih_kurang_group' => $st['masih_kurang'],
                        'movement' => $sku['local_movement'],
                    ];
                }
            }

            // Finalize SKU rows: MOV-07R combined movement, estimated stock, advisory spend
            $groupEstimatedSpend = 0.0;
            $groupHasUnknownPrice = false;
            foreach ($skuAgg as &$skuRow) {
                $skuRow['estimated_stock'] = $skuRow['stock_qty'] + $skuRow['cart_qty'];
                $eq30SkuCombined = ($skuRow['sold_qty'] * 30.0) / ($periodDays * $branchCount);
                $skuRow['movement'] = $this->classifyMovementFromEq30(
                    $skuRow['sold_qty'],
                    $eq30SkuCombined,
                    $thresholdRule['sku_fast'],
                    $thresholdRule['sku_medium']
                );
                if ($skuRow['auto_qty'] > 0) {
                    if ($skuRow['unit_price'] !== null) {
                        $lineSpend = $skuRow['auto_qty'] * $skuRow['unit_price'];
                        $skuRow['estimated_spend'] = $lineSpend;
                        $groupEstimatedSpend += $lineSpend;
                        $totalAdvisorySpend += $lineSpend;
                    } else {
                        $skuRow['estimated_spend'] = null;
                        $groupHasUnknownPrice = true;
                        $hasUnknownPriceInAdvisory = true;
                    }
                } else {
                    $skuRow['estimated_spend'] = 0.0;
                }
            }
            unset($skuRow);

            uasort($skuAgg, function (array $a, array $b) {
                if ($a['sold_qty'] !== $b['sold_qty']) {
                    return $b['sold_qty'] <=> $a['sold_qty'];
                }

                return strcmp($a['ketoko_code'], $b['ketoko_code']);
            });

            // MOV-07R: Combined Group movement = SUM(Sales) * 30 / (periodDays * branchCount)
            $eq30GroupCombined = ($soldSum * 30.0) / ($periodDays * $branchCount);
            $movement = $this->classifyMovementFromEq30(
                $soldSum,
                $eq30GroupCombined,
                $thresholdRule['group_fast'],
                $thresholdRule['group_medium']
            );

            $estimatedStock = $stockSum + $cartSum;
            $belumDiproses = $masihKurangSum > 0 && $cartSum === 0 && $subCovSum === 0;

            $groupRows[$gId] = [
                'row_type' => 'group',
                'row_id' => 'group-'.$gId,
                'group_id' => $gId,
                'item_id' => null,
                'group' => $group,
                'name' => $group->name,
                'full_name' => $group->name,
                'ketoko_code' => null,
                'category_id' => $group->category_id,
                'parent_category_id' => $group->category?->parent_id,
                'category_name' => $group->category?->full_path ?? '—',
                'min_stock_mode' => $group->min_stock_mode,
                'priority' => $highestPriority,
                'needs_review' => $needsReview,
                'review_reason' => $reviewReason,
                'sold_qty' => $soldSum,
                'movement' => $movement,
                'branch_movements' => $branchMovements,
                'threshold_rule' => $thresholdRule,
                'lead_time_days' => $effectiveLtDays,
                'lead_time_source' => $effectiveLtSource,
                'stock_qty' => $stockSum,
                'min_stock' => $minSum,
                'cart_qty' => $cartSum,
                'substitution_coverage' => $subCovSum,
                'substitution_sources' => array_values($subSourcesAgg),
                'masih_kurang' => $masihKurangSum,
                'estimated_stock' => $estimatedStock,
                'estimated_spend' => $groupHasUnknownPrice && $groupEstimatedSpend == 0.0 ? null : $groupEstimatedSpend,
                'has_unknown_price' => $groupHasUnknownPrice,
                'has_composition_imbalance' => $hasImbalance,
                'manual_no_history' => $manualNoHistory,
                'belum_diproses' => $belumDiproses,
                'branch_breakdown' => $branchBreakdown,
                'skus' => array_values($skuAgg),
            ];
        }

        // --- STEP 5: Non-Group SKUs (NGR-01..04: Manual & Auto per branch + LT-03) ---
        $nonGroupRows = $skipNonGroup ? [] : $this->calculateNonGroupItems(
            $nonGroupItems,
            $enrichmentsByItemId,
            $branchConfigsByItemId,
            $refSupplierByItemId,
            $branches,
            $stockByItemBranch,
            $salesByItemBranch,
            $priceByItem,
            $cartByNonGroupItemBranch,
            $periodDays,
            $settings,
            $globalThreshold,
            $thresholdsByCategory,
            $includeNonGroupBreakdown
        );

        foreach ($nonGroupRows as $ng) {
            if ($ng['auto_qty'] > 0) {
                if ($ng['unit_price'] !== null) {
                    $totalAdvisorySpend += $ng['auto_qty'] * $ng['unit_price'];
                } else {
                    $hasUnknownPriceInAdvisory = true;
                }
            }
        }

        $nonGroupById = [];
        foreach ($nonGroupRows as $ng) {
            $nonGroupById[$ng['item_id']] = $ng;
        }

        // Sort Group rows (PRI-01)
        $sortedGroups = array_values($groupRows);
        usort($sortedGroups, fn (array $a, array $b) => $this->compareWorklistRows($a, $b));

        // Combined Worklist (Group + Non-Group, UX-01 / NGR-01)
        $worklist = array_merge($sortedGroups, $nonGroupRows);
        usort($worklist, fn (array $a, array $b) => $this->compareWorklistRows($a, $b));

        return [
            'branches' => $branches,
            'period_days' => $periodDays,
            'settings' => $settings,
            'freshness' => $freshness,
            'worklist' => $worklist,
            'groups' => $sortedGroups,
            'groups_by_id' => $groupRows,
            'non_group_items' => $nonGroupRows,
            'non_group_by_id' => $nonGroupById,
            'summary' => [
                'total_worklist' => count($worklist),
                'total_groups' => count($sortedGroups),
                'p1_count' => count(array_filter($worklist, fn ($r) => $r['priority'] === 'P1')),
                'p2_count' => count(array_filter($worklist, fn ($r) => $r['priority'] === 'P2')),
                'p3_count' => count(array_filter($worklist, fn ($r) => $r['priority'] === 'P3')),
                'review_count' => count(array_filter($worklist, fn ($r) => $r['priority'] === 'Perlu Review' || ($r['needs_review'] ?? false))),
                'monitor_count' => count(array_filter($worklist, fn ($r) => $r['priority'] === 'Monitor')),
                'masih_kurang_groups' => count(array_filter($worklist, fn ($r) => $r['masih_kurang'] > 0)),
                'non_group_count' => count($nonGroupRows),
                'advisory_spend' => $totalAdvisorySpend,
                'has_unknown_price' => $hasUnknownPriceInAdvisory,
            ],
        ];
    }

    /**
     * Find eligible cross-group SKUs that user may explicitly pick on Detail Group page (Q-PDM-GRP-11).
     */
    public function getEligibleCrossGroupCandidates(ProductGroup $targetGroup): Collection
    {
        $sourceGroupIds = ProductGroupSubstitution::query()
            ->where('target_group_id', $targetGroup->id)
            ->where('is_approved', true)
            ->pluck('source_group_id')
            ->all();

        if (count($sourceGroupIds) === 0) {
            return collect();
        }

        return KetokoItem::query()
            ->where('sync_status', 'active')
            ->whereHas('enrichment', function ($q) use ($sourceGroupIds) {
                $q->whereIn('product_group_id', $sourceGroupIds)
                    ->where('is_purchasable', true);
            })
            ->with(['enrichment.group', 'priceReferences'])
            ->orderBy('ketoko_code')
            ->get();
    }

    /**
     * Largest Remainder method for Manual Min Stock SKU allocation (Q-PDM-GRP-14).
     *
     * @param  array<int, array<string, mixed>>  $skuStates
     * @return array<int, int>
     */
    public function allocateLargestRemainder(array $skuStates, int $manualMinGroup): array
    {
        $totalSales = array_sum(array_column($skuStates, 'sold_qty'));
        if ($totalSales <= 0 || $manualMinGroup <= 0) {
            return [];
        }

        $floors = [];
        $remainders = [];
        $floorSum = 0;

        foreach ($skuStates as $itemId => $sku) {
            $exact = ($manualMinGroup * $sku['sold_qty']) / $totalSales;
            $fl = (int) floor($exact);
            $floors[$itemId] = $fl;
            $floorSum += $fl;
            $remainders[$itemId] = [
                'item_id' => $itemId,
                'remainder' => $exact - $fl,
                'sold_qty' => $sku['sold_qty'],
                'ketoko_code' => $sku['item']->ketoko_code,
            ];
        }

        $leftover = $manualMinGroup - $floorSum;
        if ($leftover > 0) {
            uasort($remainders, function (array $a, array $b) {
                if (abs($a['remainder'] - $b['remainder']) > 1e-9) {
                    return $b['remainder'] <=> $a['remainder'];
                }
                if ($a['sold_qty'] !== $b['sold_qty']) {
                    return $b['sold_qty'] <=> $a['sold_qty'];
                }

                return strcmp($a['ketoko_code'], $b['ketoko_code']);
            });

            foreach ($remainders as $r) {
                if ($leftover <= 0) {
                    break;
                }
                $floors[$r['item_id']]++;
                $leftover--;
            }
        }

        return $floors;
    }

    /**
     * Resolve 5-tier Lead Time fallback (LT-01..03):
     * 1) Reference Product-Supplier -> 2) Reference Supplier Default -> 3) Group or SKU Planning LT -> 4) Global -> 5) UNKNOWN (null).
     *
     * @return array{days: int|null, source: string}
     */
    protected function resolveItemLeadTime(
        KetokoItem $item,
        ?ProductGroup $group,
        mixed $groupBranchConfig,
        mixed $itemBranchConfig,
        array $settings
    ): array {
        $refSup = $item->itemSuppliers->firstWhere('is_reference', true);
        if ($refSup) {
            if ($refSup->lead_time_days !== null && $refSup->lead_time_days > 0) {
                return [
                    'days' => (int) $refSup->lead_time_days,
                    'source' => 'Produk–Supplier ('.($refSup->supplier?->name ?? 'Ref').')',
                ];
            }
            if ($refSup->supplier?->default_lead_time_days !== null && $refSup->supplier->default_lead_time_days > 0) {
                return [
                    'days' => (int) $refSup->supplier->default_lead_time_days,
                    'source' => 'Default Supplier ('.$refSup->supplier->name.')',
                ];
            }
        }

        if ($group !== null) {
            if ($groupBranchConfig?->lead_time_days_override !== null && $groupBranchConfig->lead_time_days_override > 0) {
                return ['days' => (int) $groupBranchConfig->lead_time_days_override, 'source' => 'Group (Override Cabang)'];
            }
            if ($group->lead_time_days_override !== null && $group->lead_time_days_override > 0) {
                return ['days' => (int) $group->lead_time_days_override, 'source' => 'Planning Lead Time Group'];
            }
        } else {
            if ($itemBranchConfig?->lead_time_days_override !== null && $itemBranchConfig->lead_time_days_override > 0) {
                return ['days' => (int) $itemBranchConfig->lead_time_days_override, 'source' => 'SKU (Override Cabang)'];
            }
            if ($item->enrichment?->planning_lead_time_days !== null && $item->enrichment->planning_lead_time_days > 0) {
                return ['days' => (int) $item->enrichment->planning_lead_time_days, 'source' => 'Planning Lead Time SKU'];
            }
        }

        $globalLt = (int) ($settings['default_lead_time_days'] ?? 0);
        if ($globalLt > 0) {
            return ['days' => $globalLt, 'source' => 'Default Global'];
        }

        return ['days' => null, 'source' => 'UNKNOWN'];
    }

    /**
     * Resolve 5-tier Lead Time fallback for lightweight Non-Group rows (LT-01..03).
     *
     * @return array{days: int|null, source: string}
     */
    protected function resolveNonGroupLeadTime(
        ?ItemEnrichment $enrichment,
        ?ItemSupplier $refSup,
        ?ItemBranchConfig $itemBranchConfig,
        array $settings
    ): array {
        if ($refSup) {
            if ($refSup->lead_time_days !== null && $refSup->lead_time_days > 0) {
                return [
                    'days' => (int) $refSup->lead_time_days,
                    'source' => 'Produk–Supplier ('.($refSup->supplier?->name ?? 'Ref').')',
                ];
            }
            if ($refSup->supplier?->default_lead_time_days !== null && $refSup->supplier->default_lead_time_days > 0) {
                return [
                    'days' => (int) $refSup->supplier->default_lead_time_days,
                    'source' => 'Default Supplier ('.$refSup->supplier->name.')',
                ];
            }
        }

        if ($itemBranchConfig?->lead_time_days_override !== null && $itemBranchConfig->lead_time_days_override > 0) {
            return ['days' => (int) $itemBranchConfig->lead_time_days_override, 'source' => 'SKU (Override Cabang)'];
        }
        if ($enrichment?->planning_lead_time_days !== null && $enrichment->planning_lead_time_days > 0) {
            return ['days' => (int) $enrichment->planning_lead_time_days, 'source' => 'Planning Lead Time SKU'];
        }

        $globalLt = (int) ($settings['default_lead_time_days'] ?? 0);
        if ($globalLt > 0) {
            return ['days' => $globalLt, 'source' => 'Default Global'];
        }

        return ['days' => null, 'source' => 'UNKNOWN'];
    }

    /**
     * @return array{days: int|null, source: string}
     */
    protected function resolveGroupLeadTime(ProductGroup $group, mixed $groupBranchConfig, array $settings): array
    {
        if ($groupBranchConfig?->lead_time_days_override !== null && $groupBranchConfig->lead_time_days_override > 0) {
            return ['days' => (int) $groupBranchConfig->lead_time_days_override, 'source' => 'Group (Override Cabang)'];
        }
        if ($group->lead_time_days_override !== null && $group->lead_time_days_override > 0) {
            return ['days' => (int) $group->lead_time_days_override, 'source' => 'Planning Lead Time Group'];
        }
        $globalLt = (int) ($settings['default_lead_time_days'] ?? 0);
        if ($globalLt > 0) {
            return ['days' => $globalLt, 'source' => 'Default Global'];
        }

        return ['days' => null, 'source' => 'UNKNOWN'];
    }

    /**
     * Allocate physical surplus along approved directed substitutions within the same branch (PLN-01).
     * Maximizes total fulfillment FIRST (most-constrained targets & least-versatile sources),
     * then breaks ties by physical risk (stockout P1 first) & higher sales.
     *
     * @param  array<int, array<string, mixed>>  $statesByGroup
     */
    protected function allocateSubstitutionsForBranch(
        array &$statesByGroup,
        Collection $substitutions,
        Collection $groups
    ): void {
        $incomingByTarget = [];
        $outgoingBySource = [];

        foreach ($substitutions as $sub) {
            $sId = $sub->source_group_id;
            $tId = $sub->target_group_id;
            if (! isset($statesByGroup[$sId]) || ! isset($statesByGroup[$tId])) {
                continue;
            }
            if (($statesByGroup[$sId]['surplus_remaining'] ?? 0) <= 0 || ($statesByGroup[$tId]['residual_before_sub'] ?? 0) <= 0) {
                continue;
            }
            $incomingByTarget[$tId][] = $sId;
            $outgoingBySource[$sId][] = $tId;
        }

        if (count($incomingByTarget) === 0) {
            return;
        }

        // PLN-01: Most-constrained targets first (fewer incoming sources) maximizes total fulfillment
        // (e.g. A->C,D & B->C: D only has A, so D is satisfied by A first, then C is satisfied by B -> max total 5!)
        $targetIds = array_keys($incomingByTarget);
        usort($targetIds, function (int $a, int $b) use ($statesByGroup, $incomingByTarget) {
            $aSrcCount = count($incomingByTarget[$a]);
            $bSrcCount = count($incomingByTarget[$b]);
            if ($aSrcCount !== $bSrcCount) {
                return $aSrcCount <=> $bSrcCount;
            }

            // Tie-break by risk priority (physical stockout P1 first)
            $aZero = $statesByGroup[$a]['stock_qty'] === 0 ? 0 : 1;
            $bZero = $statesByGroup[$b]['stock_qty'] === 0 ? 0 : 1;
            if ($aZero !== $bZero) {
                return $aZero <=> $bZero;
            }

            if ($statesByGroup[$a]['sold_qty'] !== $statesByGroup[$b]['sold_qty']) {
                return $statesByGroup[$b]['sold_qty'] <=> $statesByGroup[$a]['sold_qty'];
            }

            return $a <=> $b;
        });

        foreach ($targetIds as $tId) {
            $need = $statesByGroup[$tId]['residual_before_sub'];
            if ($need <= 0) {
                continue;
            }

            $sourceIds = $incomingByTarget[$tId];
            usort($sourceIds, function (int $sA, int $sB) use ($outgoingBySource, $statesByGroup) {
                // Use least-versatile source first so versatile sources remain available for other targets
                $degA = count($outgoingBySource[$sA] ?? []);
                $degB = count($outgoingBySource[$sB] ?? []);
                if ($degA !== $degB) {
                    return $degA <=> $degB;
                }
                if ($statesByGroup[$sA]['surplus_remaining'] !== $statesByGroup[$sB]['surplus_remaining']) {
                    return $statesByGroup[$sB]['surplus_remaining'] <=> $statesByGroup[$sA]['surplus_remaining'];
                }

                return $sA <=> $sB;
            });

            foreach ($sourceIds as $sId) {
                if ($need <= 0) {
                    break;
                }
                $available = $statesByGroup[$sId]['surplus_remaining'];
                if ($available <= 0) {
                    continue;
                }

                $take = min($need, $available);
                $statesByGroup[$sId]['surplus_remaining'] -= $take;
                $statesByGroup[$tId]['substitution_coverage'] += $take;
                $statesByGroup[$tId]['substitution_sources'][] = [
                    'source_group_id' => $sId,
                    'source_group_name' => $groups[$sId]->name ?? ('Group #'.$sId),
                    'qty' => $take,
                ];
                $need -= $take;
            }
        }
    }

    /**
     * PRI-01 Risk Priority (strictly separate from Masih Kurang; Cart NEVER downgrades P1/P2 risk).
     */
    protected function determinePriorityV08(
        int $stockQty,
        int $minStock,
        int $substitutionCoverage,
        float $avgDailySales,
        ?int $leadTimeDays,
        bool $needsReview
    ): string {
        if ($needsReview) {
            return 'Perlu Review';
        }
        if ($minStock <= 0) {
            return 'Cukup';
        }
        if ($stockQty >= $minStock) {
            return 'Cukup';
        }

        // Physical substitution coverage in the SAME branch covers the physical gap -> Monitor
        if ($stockQty + $substitutionCoverage >= $minStock) {
            return 'Monitor';
        }

        // PRI-01: Stock 0 & target > 0 -> ALWAYS P1 even if Cart covers Masih Kurang!
        if ($stockQty === 0) {
            return 'P1';
        }

        // PRI-01: P3 if stock is below Min, positive, AND covers estimated demand during Lead Time
        if ($leadTimeDays !== null && $leadTimeDays > 0 && $avgDailySales > 0) {
            $ltDemand = (int) ceil($avgDailySales * $leadTimeDays);
            if ($stockQty >= $ltDemand) {
                return 'P3';
            }
        }

        return 'P2';
    }

    protected function classifyMovementFromEq30(int $soldQty, float $eq30, float $fastMin, float $medMin): string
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

    protected function compareWorklistRows(array $a, array $b): int
    {
        $pa = self::PRIORITY_ORDER[$a['priority']] ?? 99;
        $pb = self::PRIORITY_ORDER[$b['priority']] ?? 99;
        if ($pa !== $pb) {
            return $pa <=> $pb;
        }
        if ($a['sold_qty'] !== $b['sold_qty']) {
            return $b['sold_qty'] <=> $a['sold_qty'];
        }
        $ma = self::MOVEMENT_ORDER[$a['movement']] ?? 99;
        $mb = self::MOVEMENT_ORDER[$b['movement']] ?? 99;
        if ($ma !== $mb) {
            return $ma <=> $mb;
        }

        return strcmp((string) $a['name'], (string) $b['name']);
    }

    /**
     * @param  array<int, int>  $branchIds
     * @return array<int, array<int, int>>
     */
    protected function loadLatestStockMap(array $branchIds): array
    {
        $latestBatchId = KetokoImportBatch::query()
            ->where('import_type', 'mutasi_stock')
            ->where('status', 'completed')
            ->latest('imported_at')
            ->latest('id')
            ->value('id');

        if (! $latestBatchId) {
            return [];
        }

        $rows = DB::table('ketoko_stock_snapshots')
            ->where('batch_id', $latestBatchId)
            ->whereIn('branch_id', $branchIds)
            ->get(['item_id', 'branch_id', 'stock_qty']);

        $map = [];
        foreach ($rows as $row) {
            $map[$row->item_id][$row->branch_id] = (int) $row->stock_qty;
        }

        return $map;
    }

    /**
     * @param  array<int, int>  $branchIds
     * @return array<int, array<int, int>>
     */
    protected function loadSalesMap(array $branchIds, int $periodDays): array
    {
        if (count($branchIds) === 0) {
            return [];
        }

        $latestBatchByBranch = [];
        foreach ($branchIds as $bId) {
            $batchId = KetokoImportBatch::query()
                ->where('import_type', 'sales_branch')
                ->where('status', 'completed')
                ->where(function ($q) use ($bId) {
                    $q->where('branch_id', $bId)->orWhereNull('branch_id');
                })
                ->latest('imported_at')
                ->latest('id')
                ->value('id');

            if ($batchId) {
                $latestBatchByBranch[$bId] = $batchId;
            }
        }

        if (count($latestBatchByBranch) === 0) {
            return [];
        }

        $map = [];
        foreach ($latestBatchByBranch as $bId => $batchId) {
            $rows = DB::table('ketoko_sales_records')
                ->where('batch_id', $batchId)
                ->where('branch_id', $bId)
                ->get(['item_id', 'branch_id', 'sold_qty', 'calendar_days']);

            foreach ($rows as $row) {
                $qty = (int) $row->sold_qty;
                if ((int) $row->calendar_days > 0 && (int) $row->calendar_days !== $periodDays) {
                    $qty = (int) round(($qty / (int) $row->calendar_days) * $periodDays);
                }
                $map[$row->item_id][$row->branch_id] = ($map[$row->item_id][$row->branch_id] ?? 0) + $qty;
            }
        }

        return $map;
    }

    /**
     * @return array<int, array{unit_price: float|null, source_type: string}>
     */
    protected function loadPriceReferenceMap(): array
    {
        $priority = [
            'supplier_price' => 1,
            'last_purchase' => 2,
            'hpp_avg' => 3,
        ];

        $rows = DB::table('ketoko_price_references')
            ->orderByDesc('effective_date')
            ->orderByDesc('id')
            ->get(['item_id', 'source_type', 'unit_price']);

        $map = [];
        foreach ($rows as $row) {
            $rank = $priority[$row->source_type] ?? 99;
            if (! isset($map[$row->item_id]) || $rank < $map[$row->item_id]['rank']) {
                $map[$row->item_id] = [
                    'rank' => $rank,
                    'unit_price' => (float) $row->unit_price,
                    'source_type' => $row->source_type,
                ];
            }
        }

        return array_map(fn ($v) => [
            'unit_price' => $v['unit_price'],
            'source_type' => $v['source_type'],
        ], $map);
    }

    /**
     * @param  array<int, string>  $branchCodeById
     */
    protected function buildActiveCartMaps(Collection $activeCartItems, array $branchCodeById): array
    {
        $selectedCodes = array_values($branchCodeById);
        $cartByGroupBranch = [];
        $cartByGroupSkuBranch = [];
        $cartByNonGroupItemBranch = [];

        foreach ($activeCartItems as $ci) {
            $basis = $ci->analysis_basis_json ?? [];
            $contribs = $basis['branch_contributions'] ?? [];

            if (is_array($contribs) && count($contribs) > 0) {
                foreach ($contribs as $bCode => $qty) {
                    $q = (int) $qty;
                    if ($q <= 0 || ! in_array($bCode, $selectedCodes, true)) {
                        continue;
                    }
                    if ($ci->need_group_id) {
                        $cartByGroupBranch[$ci->need_group_id][$bCode] = ($cartByGroupBranch[$ci->need_group_id][$bCode] ?? 0) + $q;
                        $cartByGroupSkuBranch[$ci->need_group_id][$ci->fulfilling_item_id][$bCode] =
                            ($cartByGroupSkuBranch[$ci->need_group_id][$ci->fulfilling_item_id][$bCode] ?? 0) + $q;
                    } else {
                        $cartByNonGroupItemBranch[$ci->fulfilling_item_id][$bCode] =
                            ($cartByNonGroupItemBranch[$ci->fulfilling_item_id][$bCode] ?? 0) + $q;
                    }
                }
            } elseif (count($selectedCodes) === 1) {
                $bCode = $selectedCodes[0];
                $q = (int) $ci->qty_final;
                if ($ci->need_group_id) {
                    $cartByGroupBranch[$ci->need_group_id][$bCode] = ($cartByGroupBranch[$ci->need_group_id][$bCode] ?? 0) + $q;
                    $cartByGroupSkuBranch[$ci->need_group_id][$ci->fulfilling_item_id][$bCode] =
                        ($cartByGroupSkuBranch[$ci->need_group_id][$ci->fulfilling_item_id][$bCode] ?? 0) + $q;
                } else {
                    $cartByNonGroupItemBranch[$ci->fulfilling_item_id][$bCode] =
                        ($cartByNonGroupItemBranch[$ci->fulfilling_item_id][$bCode] ?? 0) + $q;
                }
            }
        }

        return [$cartByGroupBranch, $cartByGroupSkuBranch, $cartByNonGroupItemBranch];
    }

    /**
     * @param  array<int, object>  $nonGroupItems
     * @param  array<int, array<int, ItemBranchConfig>>  $branchConfigsByItemId
     */
    protected function calculateNonGroupItems(
        array $nonGroupItems,
        Collection $enrichmentsByItemId,
        array $branchConfigsByItemId,
        Collection $refSupplierByItemId,
        Collection $branches,
        array $stockByItemBranch,
        array $salesByItemBranch,
        array $priceByItem,
        array $cartByNonGroupItemBranch,
        int $periodDays,
        array $settings,
        ?MovementThreshold $globalThreshold,
        array $thresholdsByCategory,
        bool $includeBranchBreakdown = true
    ): array {
        $branchCount = max(1, $branches->count());
        $rows = [];

        foreach ($nonGroupItems as $item) {
            /** @var ItemEnrichment|null $enrichment */
            $enrichment = $enrichmentsByItemId->get($item->id);
            $category = $enrichment?->category;
            $thresholdRule = MovementThreshold::resolveForCategory($category, $globalThreshold, $thresholdsByCategory);
            $configsByBranch = $branchConfigsByItemId[$item->id] ?? [];
            /** @var ItemSupplier|null $refSup */
            $refSup = $refSupplierByItemId->get($item->id);

            $soldSum = 0;
            $stockSum = 0;
            $minSum = 0;
            $cartSum = 0;
            $masihKurangSum = 0;
            $highestPriority = 'Cukup';
            $needsReview = false;
            $reviewReason = null;
            $modesSeen = [];
            $branchContribs = [];
            $branchMovements = [];
            $effectiveLtDays = null;
            $effectiveLtSource = 'Default Global';

            foreach ($branches as $branch) {
                $bId = $branch->id;
                $bCode = $branch->code;
                $bCfg = $configsByBranch[$bId] ?? null;
                $mode = $bCfg?->min_stock_mode ?? 'auto';
                $modesSeen[$mode] = true;

                $sold = $salesByItemBranch[$item->id][$bId] ?? 0;
                $stock = $stockByItemBranch[$item->id][$bId] ?? 0;
                $ltInfo = $this->resolveNonGroupLeadTime($enrichment, $refSup, $bCfg, $settings);
                $effLt = $ltInfo['days'];
                $effectiveLtDays ??= $effLt;
                $effectiveLtSource = $ltInfo['source'];

                $localNeedsReview = false;
                if ($mode === 'manual') {
                    $minSku = max(0, (int) ($bCfg?->manual_min_stock ?? 0));
                } else {
                    if ($effLt === null && $sold > 0) {
                        $localNeedsReview = true;
                        $needsReview = true;
                        $reviewReason = 'Lead Time belum ditentukan (UNKNOWN)';
                    }
                    $minSku = ($sold > 0 && $effLt !== null && $effLt > 0)
                        ? (int) ceil(($sold / $periodDays) * $effLt)
                        : 0;
                }

                $cart = $cartByNonGroupItemBranch[$item->id][$bCode] ?? 0;
                $mk = max(0, $minSku - $stock - $cart);

                $localPriority = $this->determinePriorityV08(
                    $stock,
                    $minSku,
                    0,
                    $sold / $periodDays,
                    $effLt,
                    $localNeedsReview
                );
                if ((self::PRIORITY_ORDER[$localPriority] ?? 99) < (self::PRIORITY_ORDER[$highestPriority] ?? 99)) {
                    $highestPriority = $localPriority;
                }

                $eq30Local = ($sold * 30.0) / $periodDays;
                $localMovement = $this->classifyMovementFromEq30(
                    $sold,
                    $eq30Local,
                    $thresholdRule['sku_fast'],
                    $thresholdRule['sku_medium']
                );
                $branchMovements[$bCode] = $localMovement;

                $soldSum += $sold;
                $stockSum += $stock;
                $minSum += $minSku;
                $cartSum += $cart;
                $masihKurangSum += $mk;

                if ($includeBranchBreakdown) {
                    $branchContribs[$bCode] = [
                        'branch_id' => $bId,
                        'branch_code' => $bCode,
                        'mode' => $mode,
                        'stock_qty' => $stock,
                        'sold_qty' => $sold,
                        'min_stock' => $minSku,
                        'cart_qty' => $cart,
                        'auto_qty' => $mk,
                        'masih_kurang' => $mk,
                        'priority' => $localPriority,
                        'movement' => $localMovement,
                        'lead_time_days' => $effLt,
                        'lead_time_source' => $ltInfo['source'],
                    ];
                }
            }

            $eq30Combined = ($soldSum * 30.0) / ($periodDays * $branchCount);
            $movement = $this->classifyMovementFromEq30(
                $soldSum,
                $eq30Combined,
                $thresholdRule['sku_fast'],
                $thresholdRule['sku_medium']
            );

            $priceInfo = $priceByItem[$item->id] ?? ['unit_price' => null, 'source_type' => 'UNKNOWN'];
            $modeLabel = count($modesSeen) > 1 ? 'mixed' : (array_key_first($modesSeen) ?? 'auto');
            $estSpend = ($masihKurangSum > 0 && $priceInfo['unit_price'] !== null)
                ? $masihKurangSum * $priceInfo['unit_price']
                : ($masihKurangSum > 0 ? null : 0.0);

            $effectiveDisplayName = $enrichment?->display_name
                ?: ($enrichment?->full_name ?: $item->name);
            $effectiveFullName = $enrichment?->full_name
                ?: ($enrichment?->display_name ?: $item->name);

            $rows[] = [
                'row_type' => 'non_group',
                'row_id' => 'item-'.$item->id,
                'group_id' => null,
                'item_id' => $item->id,
                'ketoko_code' => $item->ketoko_code,
                'name' => $effectiveDisplayName,
                'full_name' => $effectiveFullName,
                'product_brand' => $enrichment?->brand_label ?: ($item->ketoko_brand ?: 'Belum Diketahui'),
                'grade' => $enrichment?->grade,
                'variant' => $enrichment?->variant,
                'category_id' => $enrichment?->category_id,
                'parent_category_id' => $category?->parent_id,
                'category_name' => $category?->full_path ?? ($item->ketoko_category ?: '—'),
                'min_stock_mode' => $modeLabel,
                'unit' => $item->unit,
                'priority' => $highestPriority,
                'needs_review' => $needsReview,
                'review_reason' => $reviewReason,
                'sold_qty' => $soldSum,
                'movement' => $movement,
                'branch_movements' => $branchMovements,
                'threshold_rule' => $thresholdRule,
                'lead_time_days' => $effectiveLtDays,
                'lead_time_source' => $effectiveLtSource,
                'stock_qty' => $stockSum,
                'min_stock' => $minSum,
                'cart_qty' => $cartSum,
                'substitution_coverage' => 0,
                'substitution_sources' => [],
                'masih_kurang' => $masihKurangSum,
                'estimated_stock' => $stockSum + $cartSum,
                'estimated_spend' => $estSpend,
                'has_unknown_price' => $masihKurangSum > 0 && $priceInfo['unit_price'] === null,
                'has_composition_imbalance' => false,
                'belum_diproses' => $masihKurangSum > 0 && $cartSum === 0,
                'auto_qty' => $masihKurangSum,
                'unit_price' => $priceInfo['unit_price'],
                'price_source' => $priceInfo['source_type'],
                'branch_breakdown' => $branchContribs,
                'branch_contributions' => $branchContribs,
                'skus' => [],
            ];
        }

        usort($rows, fn (array $a, array $b) => $this->compareWorklistRows($a, $b));

        return $rows;
    }
}
