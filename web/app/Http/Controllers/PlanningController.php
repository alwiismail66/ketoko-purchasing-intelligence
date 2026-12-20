<?php

namespace App\Http\Controllers;

use App\Models\Branch;
use App\Models\Category;
use App\Models\KetokoItem;
use App\Models\PlanningCartItem;
use App\Models\ProductGroup;
use App\Services\Purchasing\PlanningCalculatorService;
use App\Support\UiPagination;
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
        $activeBranchCodes = $allBranches->pluck('code')->all();

        // Remember last selected branches in session; first visit defaults to ALL active branches
        $requestedBranches = array_values(array_intersect(
            array_filter((array) $request->input('branches', [])),
            $activeBranchCodes
        ));
        if (count($requestedBranches) > 0) {
            $selectedBranches = $requestedBranches;
            $request->session()->put('planning_selected_branches', $selectedBranches);
        } else {
            $remembered = array_values(array_intersect(
                (array) $request->session()->get('planning_selected_branches', []),
                $activeBranchCodes
            ));
            $selectedBranches = count($remembered) > 0 ? $remembered : $activeBranchCodes;
        }

        $periodDays = max(1, min(365, (int) $request->input('period', 30)));

        // Backward-compat: ?tab=non_group maps cleanly to needs_type=non_group
        $needsType = (string) $request->input('needs_type', $request->input('tab') === 'non_group' ? 'non_group' : 'all');
        if (! in_array($needsType, ['all', 'group', 'non_group'], true)) {
            $needsType = 'all';
        }

        $categoryId = (string) $request->input('category_id', '');
        $stockCondition = (string) $request->input('stock_condition', 'all'); // all, zero, below_min, sufficient
        $movement = (string) $request->input('movement', 'all');
        $movementPerspective = (string) $request->input('movement_perspective', 'default'); // default, group, sku
        $movementScope = (string) $request->input('movement_scope', 'combined'); // combined, any_branch
        $riskTier = (string) $request->input('risk_tier', 'all'); // all, high, review
        $belumDiproses = $request->boolean('belum_diproses');
        $masihKurangOnly = $request->boolean('masih_kurang');
        $search = trim((string) $request->input('q', ''));
        $sort = (string) $request->input('sort', 'priority');

        $showEstStock = $request->boolean('show_est_stock');
        $showEstSpend = $request->boolean('show_est_spend');

        $analysis = $this->calculator->calculate($selectedBranches, $periodDays, [
            'include_non_group_breakdown' => false,
        ]);

        // Resolve Category 2-level filter IDs (CAT-01: parent includes children)
        $categoryFilterIds = null;
        if (ctype_digit($categoryId)) {
            $catObj = Category::query()->find((int) $categoryId);
            if ($catObj) {
                $categoryFilterIds = $catObj->selfAndChildIds();
            }
        }

        $filteredRows = array_values(array_filter($analysis['worklist'], function (array $row) use (
            $needsType,
            $categoryFilterIds,
            $stockCondition,
            $movement,
            $movementPerspective,
            $movementScope,
            $riskTier,
            $belumDiproses,
            $masihKurangOnly,
            $search
        ) {
            if ($needsType === 'group' && $row['row_type'] !== 'group') {
                return false;
            }
            if ($needsType === 'non_group' && $row['row_type'] !== 'non_group') {
                return false;
            }

            if ($categoryFilterIds !== null) {
                $rowCatId = $row['category_id'] ?? null;
                if (! $rowCatId || ! in_array((int) $rowCatId, $categoryFilterIds, true)) {
                    return false;
                }
            }

            if ($stockCondition === 'zero' && $row['stock_qty'] !== 0) {
                return false;
            }
            if ($stockCondition === 'below_min' && ! ($row['stock_qty'] > 0 && $row['stock_qty'] < $row['min_stock'])) {
                return false;
            }
            if ($stockCondition === 'sufficient' && $row['stock_qty'] < $row['min_stock']) {
                return false;
            }

            if ($riskTier === 'high' && ! in_array($row['priority'], ['P1', 'P2'], true)) {
                return false;
            }
            if ($riskTier === 'review' && $row['priority'] !== 'Perlu Review' && ! ($row['needs_review'] ?? false)) {
                return false;
            }

            // Movement filter with perspective (default / group / sku — NGR-04) & scope (combined / any_branch — MOV-07R)
            if ($movement !== 'all') {
                if (! $this->matchesMovementFilter($row, $movement, $movementPerspective, $movementScope)) {
                    return false;
                }
            }

            if ($belumDiproses && ! $row['belum_diproses']) {
                return false;
            }
            if ($masihKurangOnly && $row['masih_kurang'] <= 0) {
                return false;
            }

            if ($search !== '') {
                $needle = mb_strtolower($search);
                $haystack = mb_strtolower(
                    ($row['name'] ?? '').' '.($row['full_name'] ?? '').' '.($row['ketoko_code'] ?? '').' '.($row['category_name'] ?? '')
                );
                $matched = str_contains($haystack, $needle);
                if (! $matched && $row['row_type'] === 'group') {
                    foreach ($row['skus'] as $sku) {
                        $skuHay = mb_strtolower(($sku['ketoko_code'] ?? '').' '.($sku['name'] ?? '').' '.($sku['full_name'] ?? ''));
                        if (str_contains($skuHay, $needle)) {
                            $matched = true;
                            break;
                        }
                    }
                }
                if (! $matched) {
                    return false;
                }
            }

            return true;
        }));

        // Explicit sorting with clear status (PRI-01 default)
        usort($filteredRows, function (array $a, array $b) use ($sort) {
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

        $perPage = UiPagination::perPage($request, 25);
        $totalCount = count($filteredRows);
        $page = max(1, (int) $request->input('page', 1));
        $lastPage = max(1, (int) ceil($totalCount / $perPage));
        $page = min($page, $lastPage);
        $worklistSlice = array_slice($filteredRows, ($page - 1) * $perPage, $perPage);

        $categories = Category::query()
            ->with('parent')
            ->where('is_active', true)
            ->orderByRaw('COALESCE(parent_id, id), parent_id IS NOT NULL, name')
            ->get();

        [$activeCartCount, $activeCartQty] = $this->cartBadgeCounts();

        return view('planning.index', [
            'allBranches' => $allBranches,
            'selectedBranches' => $selectedBranches,
            'periodDays' => $periodDays,
            'categories' => $categories,
            'filters' => [
                'needs_type' => $needsType,
                'category_id' => $categoryId,
                'stock_condition' => $stockCondition,
                'movement' => $movement,
                'movement_perspective' => $movementPerspective,
                'movement_scope' => $movementScope,
                'risk_tier' => $riskTier,
                'belum_diproses' => $belumDiproses,
                'masih_kurang' => $masihKurangOnly,
                'q' => $search,
                'sort' => $sort,
                'show_est_stock' => $showEstStock,
                'show_est_spend' => $showEstSpend,
            ],
            'analysis' => $analysis,
            'worklist' => $worklistSlice,
            'pagination' => [
                'total' => $totalCount,
                'per_page' => $perPage,
                'page' => $page,
                'last_page' => $lastPage,
            ],
            'currentReturnUrl' => $request->getRequestUri(),
            'activeCartCount' => $activeCartCount,
            'activeCartQty' => $activeCartQty,
        ]);
    }

    public function showGroup(Request $request, ProductGroup $group): View
    {
        $allBranches = Branch::query()->where('is_active', true)->orderBy('sort_order')->get();
        $activeBranchCodes = $allBranches->pluck('code')->all();
        $selectedBranches = array_values(array_intersect(
            array_filter((array) $request->input('branches', [])),
            $activeBranchCodes
        ));
        if (count($selectedBranches) === 0) {
            $remembered = array_values(array_intersect(
                (array) $request->session()->get('planning_selected_branches', []),
                $activeBranchCodes
            ));
            $selectedBranches = count($remembered) > 0 ? $remembered : $activeBranchCodes;
        }
        $periodDays = max(1, min(365, (int) $request->input('period', 30)));

        $analysis = $this->calculator->calculate($selectedBranches, $periodDays, [
            'skip_non_group' => true,
        ]);
        $groupData = $analysis['groups_by_id'][$group->id] ?? null;
        abort_if($groupData === null, 404);

        $crossGroupCandidates = $this->calculator->getEligibleCrossGroupCandidates($group);

        $existingCartByItem = PlanningCartItem::query()
            ->where('status', 'active')
            ->where('need_group_id', $group->id)
            ->whereHas('session', fn ($q) => $q->where('status', 'active'))
            ->get()
            ->keyBy('fulfilling_item_id');

        [$activeCartCount, $activeCartQty] = $this->cartBadgeCounts();

        return view('planning.group-detail', [
            'allBranches' => $allBranches,
            'selectedBranches' => $selectedBranches,
            'periodDays' => $periodDays,
            'analysis' => $analysis,
            'groupData' => $groupData,
            'crossGroupCandidates' => $crossGroupCandidates,
            'existingCartByItem' => $existingCartByItem,
            'backUrl' => $this->resolveSafeReturnUrl($request, $selectedBranches, $periodDays),
            'activeCartCount' => $activeCartCount,
            'activeCartQty' => $activeCartQty,
        ]);
    }

    /**
     * Detail page for an independent Non-Group SKU (v1.4 §4.6, NGR-02/03/04, UX-01).
     */
    public function showItem(Request $request, KetokoItem $item): View
    {
        $allBranches = Branch::query()->where('is_active', true)->orderBy('sort_order')->get();
        $activeBranchCodes = $allBranches->pluck('code')->all();
        $selectedBranches = array_values(array_intersect(
            array_filter((array) $request->input('branches', [])),
            $activeBranchCodes
        ));
        if (count($selectedBranches) === 0) {
            $remembered = array_values(array_intersect(
                (array) $request->session()->get('planning_selected_branches', []),
                $activeBranchCodes
            ));
            $selectedBranches = count($remembered) > 0 ? $remembered : $activeBranchCodes;
        }
        $periodDays = max(1, min(365, (int) $request->input('period', 30)));

        $analysis = $this->calculator->calculate($selectedBranches, $periodDays, [
            'only_non_group_item_id' => $item->id,
        ]);
        $itemData = $analysis['non_group_by_id'][$item->id] ?? null;

        // If item was recently moved into a Group, redirect cleanly to its Group detail
        if ($itemData === null && $item->enrichment?->product_group_id) {
            abort(404);
        }
        abort_if($itemData === null, 404);

        $existingCart = PlanningCartItem::query()
            ->where('status', 'active')
            ->whereNull('need_group_id')
            ->where('fulfilling_item_id', $item->id)
            ->whereHas('session', fn ($q) => $q->where('status', 'active'))
            ->first();

        [$activeCartCount, $activeCartQty] = $this->cartBadgeCounts();

        return view('planning.item-detail', [
            'allBranches' => $allBranches,
            'selectedBranches' => $selectedBranches,
            'periodDays' => $periodDays,
            'analysis' => $analysis,
            'itemData' => $itemData,
            'existingCart' => $existingCart,
            'backUrl' => $this->resolveSafeReturnUrl($request, $selectedBranches, $periodDays),
            'activeCartCount' => $activeCartCount,
            'activeCartQty' => $activeCartQty,
        ]);
    }

    protected function matchesMovementFilter(array $row, string $targetMovement, string $perspective, string $scope): bool
    {
        // Perspective = SKU on a Group row: match if AT LEAST ONE member SKU matches (NGR-04)
        if ($perspective === 'sku' && $row['row_type'] === 'group') {
            foreach ($row['skus'] as $sku) {
                if ($scope === 'any_branch') {
                    if (in_array($targetMovement, array_values($sku['branch_movements'] ?? []), true)) {
                        return true;
                    }
                } elseif (($sku['movement'] ?? '') === $targetMovement) {
                    return true;
                }
            }

            return false;
        }

        // Default or Group perspective: use row's own Movement (Group uses Group movement, Non-Group uses SKU movement)
        if ($scope === 'any_branch') {
            return in_array($targetMovement, array_values($row['branch_movements'] ?? []), true);
        }

        return ($row['movement'] ?? '') === $targetMovement;
    }

    /**
     * Preserve filter, sort, & page when returning from Detail Group/SKU (v1.4 §4.2).
     *
     * @param  array<int, string>  $selectedBranches
     */
    protected function resolveSafeReturnUrl(Request $request, array $selectedBranches, int $periodDays): string
    {
        $ret = trim((string) $request->input('return_url', ''));
        if ($ret !== '' && str_starts_with($ret, '/planning') && ! str_starts_with($ret, '//')) {
            return $ret;
        }

        return route('planning.index', ['branches' => $selectedBranches, 'period' => $periodDays]);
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
