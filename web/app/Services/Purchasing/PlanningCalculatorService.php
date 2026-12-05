<?php

namespace App\Services\Purchasing;

use App\Models\AppPlanningSetting;
use App\Models\Branch;
use App\Models\KetokoImportBatch;
use App\Models\KetokoItem;
use App\Models\KetokoPriceReference;
use App\Models\KetokoSalesRecord;
use App\Models\KetokoStockSnapshot;
use App\Models\PlanningCartItem;
use App\Models\ProductGroup;
use App\Models\ProductGroupSubstitution;
use Illuminate\Support\Collection;

class PlanningCalculatorService
{
    public const PRIORITY_ORDER = [
        'P1' => 1,
        'P2' => 2,
        'P3' => 3,
        'Monitor' => 4,
        'Cukup' => 5,
    ];

    /**
     * Load configurable planning settings (no hardcoded thresholds).
     */
    public function getSettings(): array
    {
        $presetsRaw = AppPlanningSetting::getValue('period_presets_json', '[7,14,30,60,90]');
        $presets = json_decode((string) $presetsRaw, true);

        return [
            'default_lead_time_days' => (int) AppPlanningSetting::getValue('default_lead_time_days', 7),
            'default_safety_days' => (int) AppPlanningSetting::getValue('default_safety_days', 3),
            'period_presets' => is_array($presets) && count($presets) > 0 ? array_map('intval', $presets) : [7, 14, 30, 60, 90],
            'movement_fast_min_daily' => (float) AppPlanningSetting::getValue('movement_fast_min_daily', 0.5),
            'movement_medium_min_daily' => (float) AppPlanningSetting::getValue('movement_medium_min_daily', 0.15),
        ];
    }

    /**
     * Get latest stock & sales import metadata for freshness / stale check.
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
     * Calculate complete Group planning worklist + Non-Group SKUs for given branch codes & period.
     *
     * @param  array<int, string>  $branchCodes
     */
    public function calculate(array $branchCodes, int $periodDays = 30): array
    {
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

        // Latest stock per (item_id, branch_id)
        $stockByItemBranch = $this->loadLatestStockMap($branchIds);

        // Sales per (item_id, branch_id) for selected period (scaled proportionally if exact period unavailable)
        $salesByItemBranch = $this->loadSalesMap($branchIds, $periodDays);

        // Best price reference per item_id (supplier_price -> last_purchase -> hpp_avg -> null/UNKNOWN)
        $priceByItem = $this->loadPriceReferenceMap();

        // Active Cart items (ONLY status = 'active' enter Pipeline / activeCart)
        $activeCartItems = PlanningCartItem::query()
            ->where('status', 'active')
            ->whereHas('session', fn ($q) => $q->where('status', 'active'))
            ->get();

        // Group active cart exclusively by need_group_id + branch_code (Q-PDM-GRP-12)
        [$cartByGroupBranch, $cartByGroupSkuBranch, $cartByNonGroupItemBranch] = $this->buildActiveCartMaps(
            $activeCartItems,
            $branchCodeById
        );

        // Load active Product Groups & their items
        $groups = ProductGroup::query()
            ->where('is_active', true)
            ->with(['category', 'branchConfigs', 'requiredModels.brand'])
            ->orderBy('name')
            ->get()
            ->keyBy('id');

        $allItems = KetokoItem::query()
            ->where('sync_status', 'active')
            ->with(['enrichment.category', 'enrichment.brand', 'compatibilities.deviceModel.brand'])
            ->orderBy('ketoko_code')
            ->get();

        $itemsByGroup = [];
        $nonGroupItems = [];
        foreach ($allItems as $item) {
            $gid = $item->enrichment?->product_group_id;
            if ($gid && $groups->has($gid)) {
                $itemsByGroup[$gid][] = $item;
            } else {
                $nonGroupItems[] = $item;
            }
        }

        // Approved directed substitutions (Source -> Target)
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

                $leadTime = $bConfig?->lead_time_days_override
                    ?? $group->lead_time_days_override
                    ?? $settings['default_lead_time_days'];
                $safetyDays = $bConfig?->safety_days_override
                    ?? $group->safety_days_override
                    ?? $settings['default_safety_days'];
                $horizon = $leadTime + $safetyDays;

                $skuStates = [];
                $totalSales = 0;
                $totalStock = 0;
                $autoMinGroup = 0;

                foreach ($members as $item) {
                    $sold = $salesByItemBranch[$item->id][$bId] ?? 0;
                    $stock = $stockByItemBranch[$item->id][$bId] ?? 0;
                    $avgDaily = $sold / $periodDays;
                    $autoMinSku = $sold > 0 ? (int) ceil($avgDaily * $horizon) : 0;

                    $totalSales += $sold;
                    $totalStock += $stock;
                    $autoMinGroup += $autoMinSku;

                    $skuStates[$item->id] = [
                        'item' => $item,
                        'sold_qty' => $sold,
                        'stock_qty' => $stock,
                        'auto_min_sku' => $autoMinSku,
                        'target_sku' => $group->min_stock_mode === 'auto' ? $autoMinSku : null,
                        'no_history' => $sold === 0,
                        'cart_qty' => $cartByGroupSkuBranch[$gId][$item->id][$bCode] ?? 0,
                        'is_purchasable' => $item->enrichment?->is_purchasable ?? true,
                    ];
                }

                // Determine Min Stock Group & Manual target distribution (Q-PDM-GRP-13 & 14)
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
                    'lead_time_days' => $leadTime,
                    'safety_days' => $safetyDays,
                    'skus' => $skuStates,
                ];
            }

            // --- STEP 2: Directed Substitution Allocation within SAME branch (Q-PDM-GRP-08..10) ---
            $this->allocateSubstitutionsForBranch($branchGroupStates[$bId], $substitutions, $groups);

            // --- STEP 3: Compute Masih Kurang & Group-First Auto Qty per SKU (Q-PDM-GRP-04..06) ---
            foreach ($branchGroupStates[$bId] as $gId => &$state) {
                $masihKurang = max(
                    0,
                    $state['min_stock'] - $state['stock_qty'] - $state['cart_qty'] - $state['substitution_coverage']
                );
                $state['masih_kurang'] = $masihKurang;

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

        // --- STEP 4: Aggregate across selected branches (preserving per-branch provenance) ---
        $groupRows = [];
        $totalAdvisorySpend = 0.0;
        $hasUnknownPriceInAdvisory = false;

        foreach ($groups as $gId => $group) {
            $soldSum = 0;
            $stockSum = 0;
            $minSum = 0;
            $cartSum = 0;
            $subCovSum = 0;
            $masihKurangSum = 0;
            $hasImbalance = false;
            $manualNoHistory = false;
            $subSourcesAgg = [];
            $branchBreakdown = [];
            $skuAgg = [];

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
                ];

                foreach ($st['skus'] as $itemId => $sku) {
                    if (! isset($skuAgg[$itemId])) {
                        $priceInfo = $priceByItem[$itemId] ?? ['unit_price' => null, 'source_type' => 'UNKNOWN'];
                        $skuAgg[$itemId] = [
                            'item' => $sku['item'],
                            'item_id' => $itemId,
                            'ketoko_code' => $sku['item']->ketoko_code,
                            'name' => $sku['item']->enrichment?->display_name ?: $sku['item']->name,
                            'product_brand' => $sku['item']->enrichment?->brand_label ?: ($sku['item']->ketoko_brand ?: 'Belum Diketahui'),
                            'unit' => $sku['item']->unit,
                            'is_purchasable' => $sku['is_purchasable'],
                            'sold_qty' => 0,
                            'stock_qty' => 0,
                            'target_sku' => $group->min_stock_mode === 'manual' && $manualNoHistory ? null : 0,
                            'cart_qty' => 0,
                            'estimated_stock' => 0,
                            'auto_qty' => 0,
                            'no_history' => true,
                            'unit_price' => $priceInfo['unit_price'],
                            'price_source' => $priceInfo['source_type'],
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
                    $skuAgg[$itemId]['branch_contributions'][$bCode] = [
                        'stock_qty' => $sku['stock_qty'],
                        'sold_qty' => $sku['sold_qty'],
                        'auto_qty' => $sku['auto_qty'],
                        'masih_kurang_group' => $st['masih_kurang'],
                    ];
                }
            }

            // Finalize SKU rows: movement, estimated stock, advisory spend, sorting (LC-PUR-PLN-10)
            $groupEstimatedSpend = 0.0;
            $groupHasUnknownPrice = false;
            foreach ($skuAgg as &$skuRow) {
                $skuRow['estimated_stock'] = $skuRow['stock_qty'] + $skuRow['cart_qty'];
                $skuRow['movement'] = $this->classifyMovement($skuRow['sold_qty'], $periodDays, $settings);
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

            $priority = $this->determinePriority($stockSum, $minSum, $masihKurangSum);
            $movement = $this->classifyMovement($soldSum, $periodDays, $settings);
            $estimatedStock = $stockSum + $cartSum;
            $belumDiproses = $masihKurangSum > 0 && $cartSum === 0 && $subCovSum === 0;

            $groupRows[$gId] = [
                'group_id' => $gId,
                'group' => $group,
                'name' => $group->name,
                'category_name' => $group->category?->name ?? '-',
                'min_stock_mode' => $group->min_stock_mode,
                'priority' => $priority,
                'sold_qty' => $soldSum,
                'movement' => $movement,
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

        // Default worklist ordering: Priority tier -> Sales DESC -> Group Name ASC
        uasort($groupRows, function (array $a, array $b) {
            $pa = self::PRIORITY_ORDER[$a['priority']] ?? 99;
            $pb = self::PRIORITY_ORDER[$b['priority']] ?? 99;
            if ($pa !== $pb) {
                return $pa <=> $pb;
            }
            if ($a['sold_qty'] !== $b['sold_qty']) {
                return $b['sold_qty'] <=> $a['sold_qty'];
            }

            return strcmp($a['name'], $b['name']);
        });

        // --- STEP 5: Non-Group SKUs (Tab "Tanpa Group — Perlu Review") ---
        $nonGroupRows = $this->calculateNonGroupItems(
            $nonGroupItems,
            $branches,
            $stockByItemBranch,
            $salesByItemBranch,
            $priceByItem,
            $cartByNonGroupItemBranch,
            $periodDays,
            $settings
        );

        return [
            'branches' => $branches,
            'period_days' => $periodDays,
            'settings' => $settings,
            'freshness' => $freshness,
            'groups' => array_values($groupRows),
            'groups_by_id' => $groupRows,
            'non_group_items' => $nonGroupRows,
            'summary' => [
                'total_groups' => count($groupRows),
                'p1_count' => count(array_filter($groupRows, fn ($r) => $r['priority'] === 'P1')),
                'p2_count' => count(array_filter($groupRows, fn ($r) => $r['priority'] === 'P2')),
                'monitor_count' => count(array_filter($groupRows, fn ($r) => $r['priority'] === 'Monitor')),
                'masih_kurang_groups' => count(array_filter($groupRows, fn ($r) => $r['masih_kurang'] > 0)),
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
     * Tie-break: higher sold_qty, then ketoko_code ASC.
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
     * Allocate physical surplus along approved directed substitutions within the same branch (Q-PDM-GRP-08..10).
     * Uses most-constrained target first + risk priority so allocation is not row-order dependent.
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
            $incomingByTarget[$tId][] = $sId;
            $outgoingBySource[$sId][] = $tId;
        }

        // Collect needy targets that have at least one approved source
        $targetIds = array_keys($incomingByTarget);
        usort($targetIds, function (int $a, int $b) use ($statesByGroup, $incomingByTarget) {
            // 1. Physical stockout (P1 risk) first
            $aZero = $statesByGroup[$a]['stock_qty'] === 0 ? 0 : 1;
            $bZero = $statesByGroup[$b]['stock_qty'] === 0 ? 0 : 1;
            if ($aZero !== $bZero) {
                return $aZero <=> $bZero;
            }

            // 2. Most constrained target first (fewer available sources -> helps maximize total fulfillment)
            $aSrcCount = count($incomingByTarget[$a]);
            $bSrcCount = count($incomingByTarget[$b]);
            if ($aSrcCount !== $bSrcCount) {
                return $aSrcCount <=> $bSrcCount;
            }

            // 3. Higher sales, then stable group_id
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

            // Prefer sources with fewer outgoing targets (save versatile sources for targets that need them)
            $sourceIds = $incomingByTarget[$tId];
            usort($sourceIds, function (int $sA, int $sB) use ($outgoingBySource, $statesByGroup) {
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

    protected function determinePriority(int $stockQty, int $minStock, int $masihKurang): string
    {
        if ($minStock <= 0 && $masihKurang <= 0) {
            return 'Cukup';
        }
        if ($stockQty === 0 && $masihKurang > 0) {
            return 'P1';
        }
        if ($stockQty > 0 && $stockQty < $minStock && $masihKurang > 0) {
            return 'P2';
        }
        if ($stockQty < $minStock && $masihKurang === 0) {
            return 'Monitor';
        }

        return 'Cukup';
    }

    protected function classifyMovement(int $soldQty, int $periodDays, array $settings): string
    {
        if ($soldQty <= 0) {
            return 'Tanpa Penjualan';
        }
        $avgDaily = $soldQty / max(1, $periodDays);
        if ($avgDaily >= $settings['movement_fast_min_daily']) {
            return 'Cepat';
        }
        if ($avgDaily >= $settings['movement_medium_min_daily']) {
            return 'Sedang';
        }

        return 'Lambat';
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

        $rows = KetokoStockSnapshot::query()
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
     * Load latest sales batch independently per branch (supports both single multi-branch seed batch
     * and per-branch CSV uploads from Slice 2, per LC-PUR-PLN-35).
     *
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
            // Prefer branch-specific sales batch; fallback to latest multi-branch sales batch (branch_id IS NULL)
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
            $rows = KetokoSalesRecord::query()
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
     * Price priority: supplier_price -> last_purchase -> hpp_avg -> UNKNOWN (null).
     *
     * @return array<int, array{unit_price: float|null, source_type: string}>
     */
    protected function loadPriceReferenceMap(): array
    {
        $priority = [
            'supplier_price' => 1,
            'last_purchase' => 2,
            'hpp_avg' => 3,
        ];

        $rows = KetokoPriceReference::query()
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
     * @param  array<int, KetokoItem>  $nonGroupItems
     */
    protected function calculateNonGroupItems(
        array $nonGroupItems,
        Collection $branches,
        array $stockByItemBranch,
        array $salesByItemBranch,
        array $priceByItem,
        array $cartByNonGroupItemBranch,
        int $periodDays,
        array $settings
    ): array {
        $horizon = $settings['default_lead_time_days'] + $settings['default_safety_days'];
        $rows = [];

        foreach ($nonGroupItems as $item) {
            $soldSum = 0;
            $stockSum = 0;
            $minSum = 0;
            $cartSum = 0;
            $masihKurangSum = 0;
            $branchContribs = [];

            foreach ($branches as $branch) {
                $bId = $branch->id;
                $bCode = $branch->code;
                $sold = $salesByItemBranch[$item->id][$bId] ?? 0;
                $stock = $stockByItemBranch[$item->id][$bId] ?? 0;
                $minSku = $sold > 0 ? (int) ceil(($sold / $periodDays) * $horizon) : 0;
                $cart = $cartByNonGroupItemBranch[$item->id][$bCode] ?? 0;
                $mk = max(0, $minSku - $stock - $cart);

                $soldSum += $sold;
                $stockSum += $stock;
                $minSum += $minSku;
                $cartSum += $cart;
                $masihKurangSum += $mk;
                $branchContribs[$bCode] = [
                    'stock_qty' => $stock,
                    'sold_qty' => $sold,
                    'auto_qty' => $mk,
                ];
            }

            $priceInfo = $priceByItem[$item->id] ?? ['unit_price' => null, 'source_type' => 'UNKNOWN'];
            $rows[] = [
                'item_id' => $item->id,
                'ketoko_code' => $item->ketoko_code,
                'name' => $item->enrichment?->display_name ?: $item->name,
                'category_name' => $item->enrichment?->category?->name ?? ($item->ketoko_category ?: '-'),
                'unit' => $item->unit,
                'priority' => $this->determinePriority($stockSum, $minSum, $masihKurangSum),
                'sold_qty' => $soldSum,
                'movement' => $this->classifyMovement($soldSum, $periodDays, $settings),
                'stock_qty' => $stockSum,
                'min_stock' => $minSum,
                'cart_qty' => $cartSum,
                'masih_kurang' => $masihKurangSum,
                'auto_qty' => $masihKurangSum,
                'unit_price' => $priceInfo['unit_price'],
                'price_source' => $priceInfo['source_type'],
                'branch_contributions' => $branchContribs,
            ];
        }

        usort($rows, function (array $a, array $b) {
            $pa = self::PRIORITY_ORDER[$a['priority']] ?? 99;
            $pb = self::PRIORITY_ORDER[$b['priority']] ?? 99;
            if ($pa !== $pb) {
                return $pa <=> $pb;
            }

            return $b['sold_qty'] <=> $a['sold_qty'];
        });

        return $rows;
    }
}
