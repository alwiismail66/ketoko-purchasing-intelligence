<?php

namespace App\Http\Controllers;

use App\Models\Branch;
use App\Models\PlanningCartItem;
use App\Models\ProductGroup;
use App\Services\Purchasing\PlanningCalculatorService;
use Illuminate\Http\Request;
use Illuminate\View\View;

class PlanningController extends Controller
{
    public function __construct(
        private readonly PlanningCalculatorService $calculator
    ) {}

    public function index(Request $request): View
    {
        $allBranches = Branch::query()->where('is_active', true)->orderBy('sort_order')->get();
        $selectedBranches = array_values(array_filter((array) $request->input('branches', [])));
        if (count($selectedBranches) === 0) {
            // Default to UTM + TSBJ on first visit so multi-branch & substitution demos are immediately clear
            $selectedBranches = $allBranches->whereIn('code', ['UTM', 'TSBJ'])->pluck('code')->all();
            if (count($selectedBranches) === 0) {
                $selectedBranches = $allBranches->pluck('code')->all();
            }
        }

        $periodDays = max(1, min(365, (int) $request->input('period', 30)));
        $tab = $request->input('tab', 'groups') === 'non_group' ? 'non_group' : 'groups';

        $stockCondition = (string) $request->input('stock_condition', 'all'); // all, zero, below_min, sufficient
        $movement = (string) $request->input('movement', 'all');
        $belumDiproses = $request->boolean('belum_diproses');
        $masihKurangOnly = $request->boolean('masih_kurang');
        $search = trim((string) $request->input('q', ''));
        $sort = (string) $request->input('sort', 'priority');

        $showEstStock = $request->boolean('show_est_stock');
        $showEstSpend = $request->boolean('show_est_spend');

        $analysis = $this->calculator->calculate($selectedBranches, $periodDays);

        // Apply visible/editable filters on Groups
        $filteredGroups = array_values(array_filter($analysis['groups'], function (array $row) use (
            $stockCondition,
            $movement,
            $belumDiproses,
            $masihKurangOnly,
            $search
        ) {
            if ($stockCondition === 'zero' && $row['stock_qty'] !== 0) {
                return false;
            }
            if ($stockCondition === 'below_min' && ! ($row['stock_qty'] > 0 && $row['stock_qty'] < $row['min_stock'])) {
                return false;
            }
            if ($stockCondition === 'sufficient' && $row['stock_qty'] < $row['min_stock']) {
                return false;
            }
            if ($movement !== 'all' && $row['movement'] !== $movement) {
                return false;
            }
            if ($belumDiproses && ! $row['belum_diproses']) {
                return false;
            }
            if ($masihKurangOnly && $row['masih_kurang'] <= 0) {
                return false;
            }
            if ($search !== '') {
                $needle = mb_strtolower($search);
                $haystack = mb_strtolower($row['name'].' '.$row['category_name']);
                $skuMatch = false;
                foreach ($row['skus'] as $sku) {
                    if (str_contains(mb_strtolower($sku['ketoko_code'].' '.$sku['name']), $needle)) {
                        $skuMatch = true;
                        break;
                    }
                }
                if (! str_contains($haystack, $needle) && ! $skuMatch) {
                    return false;
                }
            }

            return true;
        }));

        // Explicit sorting with clear status
        usort($filteredGroups, function (array $a, array $b) use ($sort) {
            return match ($sort) {
                'sales_desc' => ($b['sold_qty'] <=> $a['sold_qty']) ?: strcmp($a['name'], $b['name']),
                'masih_kurang_desc' => ($b['masih_kurang'] <=> $a['masih_kurang']) ?: ($b['sold_qty'] <=> $a['sold_qty']),
                'stock_asc' => ($a['stock_qty'] <=> $b['stock_qty']) ?: ($b['sold_qty'] <=> $a['sold_qty']),
                default => (
                    (PlanningCalculatorService::PRIORITY_ORDER[$a['priority']] ?? 99)
                    <=> (PlanningCalculatorService::PRIORITY_ORDER[$b['priority']] ?? 99)
                ) ?: ($b['sold_qty'] <=> $a['sold_qty']) ?: strcmp($a['name'], $b['name']),
            };
        });

        // Apply matching search/stock filters on Non-Group SKUs
        $filteredNonGroup = array_values(array_filter($analysis['non_group_items'], function (array $row) use (
            $stockCondition,
            $movement,
            $masihKurangOnly,
            $search
        ) {
            if ($stockCondition === 'zero' && $row['stock_qty'] !== 0) {
                return false;
            }
            if ($stockCondition === 'below_min' && ! ($row['stock_qty'] > 0 && $row['stock_qty'] < $row['min_stock'])) {
                return false;
            }
            if ($stockCondition === 'sufficient' && $row['stock_qty'] < $row['min_stock']) {
                return false;
            }
            if ($movement !== 'all' && $row['movement'] !== $movement) {
                return false;
            }
            if ($masihKurangOnly && $row['masih_kurang'] <= 0) {
                return false;
            }
            if ($search !== '') {
                $needle = mb_strtolower($search);
                if (! str_contains(mb_strtolower($row['ketoko_code'].' '.$row['name'].' '.$row['category_name']), $needle)) {
                    return false;
                }
            }

            return true;
        }));

        $perPage = \App\Support\UiPagination::perPage($request, 25);

        $groupTotalCount = count($filteredGroups);
        $groupPage = max(1, (int) $request->input('page', 1));
        $groupLastPage = max(1, (int) ceil($groupTotalCount / $perPage));
        $groupPage = min($groupPage, $groupLastPage);
        $groupSlice = array_slice($filteredGroups, ($groupPage - 1) * $perPage, $perPage);

        $nonGroupTotalCount = count($filteredNonGroup);
        $nonGroupPage = max(1, (int) $request->input('ng_page', 1));
        $nonGroupLastPage = max(1, (int) ceil($nonGroupTotalCount / $perPage));
        $nonGroupPage = min($nonGroupPage, $nonGroupLastPage);
        $nonGroupSlice = array_slice($filteredNonGroup, ($nonGroupPage - 1) * $perPage, $perPage);

        $activeCartCount = PlanningCartItem::query()
            ->where('status', 'active')
            ->whereHas('session', fn ($q) => $q->where('status', 'active'))
            ->count();

        $activeCartQty = (int) PlanningCartItem::query()
            ->where('status', 'active')
            ->whereHas('session', fn ($q) => $q->where('status', 'active'))
            ->sum('qty_final');

        return view('planning.index', [
            'allBranches' => $allBranches,
            'selectedBranches' => $selectedBranches,
            'periodDays' => $periodDays,
            'tab' => $tab,
            'filters' => [
                'stock_condition' => $stockCondition,
                'movement' => $movement,
                'belum_diproses' => $belumDiproses,
                'masih_kurang' => $masihKurangOnly,
                'q' => $search,
                'sort' => $sort,
                'show_est_stock' => $showEstStock,
                'show_est_spend' => $showEstSpend,
            ],
            'analysis' => $analysis,
            'groups' => $groupSlice,
            'groupPagination' => [
                'total' => $groupTotalCount,
                'per_page' => $perPage,
                'page' => $groupPage,
                'last_page' => $groupLastPage,
            ],
            'nonGroupItems' => $nonGroupSlice,
            'nonGroupPagination' => [
                'total' => $nonGroupTotalCount,
                'per_page' => $perPage,
                'page' => $nonGroupPage,
                'last_page' => $nonGroupLastPage,
            ],
            'activeCartCount' => $activeCartCount,
            'activeCartQty' => $activeCartQty,
        ]);
    }

    public function showGroup(Request $request, ProductGroup $group): View
    {
        $allBranches = Branch::query()->where('is_active', true)->orderBy('sort_order')->get();
        $selectedBranches = array_values(array_filter((array) $request->input('branches', [])));
        if (count($selectedBranches) === 0) {
            $selectedBranches = $allBranches->whereIn('code', ['UTM', 'TSBJ'])->pluck('code')->all();
        }
        $periodDays = max(1, min(365, (int) $request->input('period', 30)));

        $analysis = $this->calculator->calculate($selectedBranches, $periodDays);
        $groupData = $analysis['groups_by_id'][$group->id] ?? null;
        abort_if($groupData === null, 404);

        $crossGroupCandidates = $this->calculator->getEligibleCrossGroupCandidates($group);

        // Existing active Cart items for this need_group (for duplicate Cart reconciliation UI)
        $existingCartByItem = PlanningCartItem::query()
            ->where('status', 'active')
            ->where('need_group_id', $group->id)
            ->whereHas('session', fn ($q) => $q->where('status', 'active'))
            ->get()
            ->keyBy('fulfilling_item_id');

        $activeCartCount = PlanningCartItem::query()
            ->where('status', 'active')
            ->whereHas('session', fn ($q) => $q->where('status', 'active'))
            ->count();

        $activeCartQty = (int) PlanningCartItem::query()
            ->where('status', 'active')
            ->whereHas('session', fn ($q) => $q->where('status', 'active'))
            ->sum('qty_final');

        return view('planning.group-detail', [
            'allBranches' => $allBranches,
            'selectedBranches' => $selectedBranches,
            'periodDays' => $periodDays,
            'analysis' => $analysis,
            'groupData' => $groupData,
            'crossGroupCandidates' => $crossGroupCandidates,
            'existingCartByItem' => $existingCartByItem,
            'activeCartCount' => $activeCartCount,
            'activeCartQty' => $activeCartQty,
        ]);
    }
}
