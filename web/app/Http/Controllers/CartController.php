<?php

namespace App\Http\Controllers;

use App\Models\Branch;
use App\Models\KetokoItem;
use App\Models\PlanningCartItem;
use App\Models\PlanningCartSession;
use App\Models\ProductGroup;
use App\Services\Export\CartExcelExportService;
use App\Services\Purchasing\PlanningCalculatorService;
use App\Support\UiPagination;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\View\View;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

class CartController extends Controller
{
    public function __construct(
        private readonly PlanningCalculatorService $calculator
    ) {}

    public function index(Request $request): View
    {
        $statusFilter = (string) $request->input('status', 'active'); // active, all, completed, cancelled
        $q = trim((string) $request->input('q', ''));
        $branchCode = trim((string) $request->input('branch_code', ''));
        $perPage = UiPagination::perPage($request, 25);

        $session = PlanningCartSession::query()
            ->where('status', 'active')
            ->latest('id')
            ->first();

        $itemsQuery = PlanningCartItem::query()
            ->with(['needGroup', 'fulfillingItem.enrichment.group', 'fulfillingItem.enrichment.brand', 'fulfillingItem.priceReferences', 'session'])
            ->latest('id');

        if ($statusFilter !== 'all') {
            $itemsQuery->where('status', $statusFilter);
        }

        if ($q !== '') {
            $itemsQuery->where(function ($sub) use ($q) {
                $sub->whereHas('fulfillingItem', function ($fi) use ($q) {
                    $fi->where('ketoko_code', 'like', "%{$q}%")
                        ->orWhere('name', 'like', "%{$q}%")
                        ->orWhereHas('enrichment', fn ($e) => $e->where('display_name', 'like', "%{$q}%")->orWhere('full_name', 'like', "%{$q}%"));
                })->orWhereHas('needGroup', fn ($g) => $g->where('name', 'like', "%{$q}%"));
            });
        }

        if ($branchCode !== '') {
            $itemsQuery->where('analysis_basis_json', 'like', '%"'.$branchCode.'"%');
        }

        $items = $itemsQuery->paginate($perPage)->withQueryString();

        // Compute advisory spend across ALL active cart items in active session (not just current page)
        $allActiveItems = PlanningCartItem::query()
            ->where('status', 'active')
            ->whereHas('session', fn ($s) => $s->where('status', 'active'))
            ->with('fulfillingItem.priceReferences')
            ->get();

        $totalActiveQty = (int) $allActiveItems->sum('qty_final');
        $totalAdvisorySpend = 0.0;
        $unknownPriceCount = 0;

        foreach ($allActiveItems as $ai) {
            $p = $this->resolveBestPrice($ai);
            if ($p['unit_price'] !== null) {
                $totalAdvisorySpend += $p['unit_price'] * $ai->qty_final;
            } else {
                $unknownPriceCount++;
            }
        }

        foreach ($items as $item) {
            $p = $this->resolveBestPrice($item);
            $item->resolved_unit_price = $p['unit_price'];
            $item->resolved_price_source = $p['source_type'];
        }

        return view('planning.cart', [
            'session' => $session,
            'items' => $items,
            'branches' => Branch::query()->where('is_active', true)->orderBy('sort_order')->get(),
            'statusFilter' => $statusFilter,
            'filters' => [
                'q' => $q,
                'branch_code' => $branchCode,
            ],
            'perPage' => $perPage,
            'totalActiveQty' => $totalActiveQty,
            'totalAdvisorySpend' => $totalAdvisorySpend,
            'unknownPriceCount' => $unknownPriceCount,
            'activeCartCount' => $allActiveItems->count(),
            'activeCartQty' => $totalActiveQty,
        ]);
    }

    /**
     * Add SKU to Cart with material fact revalidation (LC-PUR-PLN-30 / BR-PUR-PLN-09)
     * and explicit duplicate reconciliation (LC-PUR-PLN-29).
     */
    public function store(Request $request): JsonResponse|RedirectResponse
    {
        $validated = $request->validate([
            'fulfilling_item_id' => ['required', 'integer', 'exists:ketoko_items,id'],
            'need_group_id' => ['nullable', 'integer', 'exists:product_groups,id'],
            'qty' => ['required', 'integer', 'min:1', 'max:999999'],
            'branches' => ['required', 'array', 'min:1'],
            'branches.*' => ['string'],
            'period_days' => ['required', 'integer', 'min:1', 'max:365'],
            'expected_auto_qty' => ['nullable', 'integer', 'min:0'],
            'expected_stock_batch_id' => ['nullable', 'integer'],
            'is_cross_group' => ['nullable', 'boolean'],
            'duplicate_action' => ['nullable', 'in:add,replace'],
            'force_stale' => ['nullable', 'boolean'],
        ]);

        $branches = array_values(array_unique($validated['branches']));
        $periodDays = (int) $validated['period_days'];
        $qty = (int) $validated['qty'];
        $needGroupId = $validated['need_group_id'] ?? null;
        $fulfillingItem = KetokoItem::query()->with('enrichment')->findOrFail($validated['fulfilling_item_id']);

        // Revalidate against current authoritative facts (LC-PUR-PLN-30)
        $analysis = $this->calculator->calculate(
            $branches,
            $periodDays,
            $needGroupId !== null
                ? ['skip_non_group' => true]
                : ['only_non_group_item_id' => $fulfillingItem->id]
        );
        $currentBatchId = $analysis['freshness']['stock_batch_id'];
        $currentAutoQty = 0;
        $currentStockAtAdd = 0;
        $currentMinAtAdd = 0;
        $branchContributions = [];

        if ($needGroupId !== null) {
            $groupData = $analysis['groups_by_id'][$needGroupId] ?? null;
            if ($groupData !== null) {
                $currentStockAtAdd = $groupData['stock_qty'];
                $currentMinAtAdd = $groupData['min_stock'];
                $skuRow = collect($groupData['skus'])->firstWhere('item_id', $fulfillingItem->id);
                if ($skuRow) {
                    $currentAutoQty = (int) $skuRow['auto_qty'];
                } else {
                    // Cross-group fulfillment: reference group's remaining need
                    $currentAutoQty = (int) $groupData['masih_kurang'];
                }

                // Allocate qty across branches proportionally by branch Masih Kurang (provenance LC-PUR-PLN-25)
                $branchContributions = $this->distributeBranchProvenance($groupData['branch_breakdown'], $branches, $qty);
            }
        } else {
            $nonGroupRow = collect($analysis['non_group_items'])->firstWhere('item_id', $fulfillingItem->id);
            if ($nonGroupRow) {
                $currentAutoQty = (int) $nonGroupRow['auto_qty'];
                $currentStockAtAdd = (int) $nonGroupRow['stock_qty'];
                $currentMinAtAdd = (int) $nonGroupRow['min_stock'];
                $branchContributions = $this->distributeNonGroupBranchProvenance($nonGroupRow['branch_contributions'], $branches, $qty);
            }
        }

        if (count($branchContributions) === 0) {
            $branchContributions[$branches[0]] = $qty;
        }

        // Check Stale Basis (BR-PUR-PLN-09): warn without silently overwriting user Qty
        $expectedAuto = $validated['expected_auto_qty'] ?? null;
        $expectedBatch = $validated['expected_stock_batch_id'] ?? null;
        $isStale = (
            ($expectedAuto !== null && (int) $expectedAuto !== $currentAutoQty)
            || ($expectedBatch !== null && $currentBatchId !== null && (int) $expectedBatch !== (int) $currentBatchId)
        );

        if ($isStale && ! ($validated['force_stale'] ?? false)) {
            $payload = [
                'status' => 'stale',
                'message' => 'Fakta stok atau rekomendasi Auto Qty berubah sejak halaman dimuat. Qty pilihan Anda tetap dipertahankan — silakan tinjau sebelum melanjutkan.',
                'previous_auto_qty' => $expectedAuto,
                'current_auto_qty' => $currentAutoQty,
                'user_qty' => $qty,
                'current_stock_batch_id' => $currentBatchId,
            ];

            return $request->expectsJson()
                ? response()->json($payload, 409)
                : back()->with('stale_warning', $payload);
        }

        // Ensure active Cart session exists
        $session = PlanningCartSession::query()->where('status', 'active')->latest('id')->first();
        if (! $session) {
            $session = PlanningCartSession::query()->create([
                'title' => 'Rencana Pembelian — '.Carbon::now()->format('d M Y'),
                'status' => 'active',
            ]);
        }

        // Check Duplicate in active Cart (LC-PUR-PLN-29)
        $existing = PlanningCartItem::query()
            ->where('session_id', $session->id)
            ->where('status', 'active')
            ->where('fulfilling_item_id', $fulfillingItem->id)
            ->when(
                $needGroupId !== null,
                fn ($q) => $q->where('need_group_id', $needGroupId),
                fn ($q) => $q->whereNull('need_group_id')
            )
            ->first();

        if ($existing && empty($validated['duplicate_action'])) {
            $existingContribs = is_array($existing->analysis_basis_json['branch_contributions'] ?? null)
                ? $existing->analysis_basis_json['branch_contributions']
                : [];
            $combinedContribs = $existingContribs;
            foreach ($branchContributions as $bCode => $bQty) {
                $combinedContribs[$bCode] = ($combinedContribs[$bCode] ?? 0) + $bQty;
            }
            $fmtContribs = static fn (array $c): string => count($c) > 0
                ? implode(', ', array_map(fn ($b, $q) => "{$b}: {$q}", array_keys($c), $c))
                : '';

            $payload = [
                'status' => 'duplicate',
                'message' => 'SKU ini sudah ada di Cart aktif untuk kebutuhan yang sama. Pilih tindakan secara eksplisit.',
                'item_name' => $fulfillingItem->effective_display_name,
                'existing_qty' => (int) $existing->qty_final,
                'proposed_qty' => $qty,
                'combined_qty' => (int) $existing->qty_final + $qty,
                'existing_branch_summary' => $fmtContribs($existingContribs),
                'proposed_branch_summary' => $fmtContribs($branchContributions),
                'combined_branch_summary' => $fmtContribs($combinedContribs),
            ];

            return $request->expectsJson()
                ? response()->json($payload, 409)
                : back()->with('duplicate_warning', $payload);
        }

        $isCrossGroup = (bool) ($validated['is_cross_group'] ?? false);
        if ($needGroupId !== null && $fulfillingItem->enrichment?->product_group_id !== $needGroupId) {
            $isCrossGroup = true;
        }

        $needGroupName = $needGroupId ? ProductGroup::query()->where('id', $needGroupId)->value('name') : null;

        if ($existing) {
            $finalQty = $validated['duplicate_action'] === 'add'
                ? ((int) $existing->qty_final + $qty)
                : $qty;

            $existingBasis = $existing->analysis_basis_json ?? [];
            $mergedContribs = $existingBasis['branch_contributions'] ?? [];
            if ($validated['duplicate_action'] === 'add') {
                foreach ($branchContributions as $bCode => $bQty) {
                    $mergedContribs[$bCode] = ($mergedContribs[$bCode] ?? 0) + $bQty;
                }
            } else {
                $mergedContribs = $branchContributions;
            }

            $existing->update([
                'qty_final' => $finalQty,
                'auto_qty_at_add' => $currentAutoQty,
                'analysis_period_days' => $periodDays,
                'analysis_basis_json' => [
                    'branch_contributions' => $mergedContribs,
                    'stock_at_add' => $currentStockAtAdd,
                    'min_at_add' => $currentMinAtAdd,
                    'stock_batch_id' => $currentBatchId,
                    'need_group_name' => $needGroupName,
                    'captured_at' => Carbon::now()->toIso8601String(),
                ],
            ]);

            $savedItem = $existing;
        } else {
            $savedItem = PlanningCartItem::query()->create([
                'session_id' => $session->id,
                'need_group_id' => $needGroupId,
                'fulfilling_item_id' => $fulfillingItem->id,
                'is_cross_group' => $isCrossGroup,
                'qty_final' => $qty,
                'auto_qty_at_add' => $currentAutoQty,
                'analysis_period_days' => $periodDays,
                'analysis_basis_json' => [
                    'branch_contributions' => $branchContributions,
                    'stock_at_add' => $currentStockAtAdd,
                    'min_at_add' => $currentMinAtAdd,
                    'stock_batch_id' => $currentBatchId,
                    'need_group_name' => $needGroupName,
                    'captured_at' => Carbon::now()->toIso8601String(),
                ],
                'status' => 'active',
            ]);
        }

        if ($request->expectsJson()) {
            return response()->json([
                'status' => 'ok',
                'message' => "Berhasil menyimpan {$fulfillingItem->name} (Qty: {$savedItem->qty_final}) ke Daftar Rencana / Cart.",
                'cart_item_id' => $savedItem->id,
                'qty_final' => $savedItem->qty_final,
            ]);
        }

        return back()->with('success', "Berhasil menambahkan {$fulfillingItem->name} (Qty: {$savedItem->qty_final}) ke Cart.");
    }

    public function updateQty(Request $request, PlanningCartItem $cartItem): RedirectResponse
    {
        $validated = $request->validate([
            'qty_final' => ['required', 'integer', 'min:1', 'max:999999'],
        ]);

        $newQty = (int) $validated['qty_final'];
        $basis = $cartItem->analysis_basis_json ?? [];
        $oldContribs = $basis['branch_contributions'] ?? [];

        if (is_array($oldContribs) && count($oldContribs) === 1) {
            $onlyBranch = array_key_first($oldContribs);
            $basis['branch_contributions'] = [$onlyBranch => $newQty];
        } elseif (is_array($oldContribs) && count($oldContribs) > 1) {
            $oldTotal = max(1, array_sum($oldContribs));
            $rebuilt = [];
            $allocated = 0;
            $keys = array_keys($oldContribs);
            foreach ($keys as $idx => $bCode) {
                if ($idx === count($keys) - 1) {
                    $rebuilt[$bCode] = max(0, $newQty - $allocated);
                } else {
                    $share = (int) round(($oldContribs[$bCode] / $oldTotal) * $newQty);
                    $rebuilt[$bCode] = $share;
                    $allocated += $share;
                }
            }
            $basis['branch_contributions'] = array_filter($rebuilt, fn ($v) => $v > 0);
        }

        $cartItem->update([
            'qty_final' => $newQty,
            'analysis_basis_json' => $basis,
        ]);

        return back()->with('success', 'Qty baris rencana berhasil diperbarui.');
    }

    public function updateStatus(Request $request, PlanningCartItem $cartItem): RedirectResponse
    {
        $validated = $request->validate([
            'status' => ['required', 'in:active,completed,cancelled'],
        ]);

        if ($validated['status'] === 'active') {
            // Fix Bug "Aktifkan Lagi": ensure item belongs to an ACTIVE session so it enters Pipeline & Topbar badge
            $activeSession = PlanningCartSession::query()->where('status', 'active')->latest('id')->first();
            if (! $activeSession) {
                $activeSession = PlanningCartSession::query()->create([
                    'title' => 'Rencana Pembelian — '.Carbon::now()->format('d M Y'),
                    'status' => 'active',
                ]);
            }

            // Prevent creating duplicate active row for the same (fulfilling_item_id, need_group_id)
            $conflict = PlanningCartItem::query()
                ->where('id', '!=', $cartItem->id)
                ->where('session_id', $activeSession->id)
                ->where('status', 'active')
                ->where('fulfilling_item_id', $cartItem->fulfilling_item_id)
                ->when(
                    $cartItem->need_group_id !== null,
                    fn ($q) => $q->where('need_group_id', $cartItem->need_group_id),
                    fn ($q) => $q->whereNull('need_group_id')
                )
                ->exists();

            if ($conflict) {
                return back()->withErrors([
                    'status' => 'SKU ini sudah memiliki baris aktif di Cart sesi sekarang untuk kebutuhan yang sama. Ubah Qty pada baris aktif tersebut alih-alih mengaktifkan duplikat.',
                ]);
            }

            $cartItem->update([
                'session_id' => $activeSession->id,
                'status' => 'active',
                'closed_at' => null,
            ]);

            return back()->with('success', 'Baris rencana berhasil diaktifkan kembali ke sesi Cart aktif.');
        }

        $cartItem->update([
            'status' => $validated['status'],
            'closed_at' => Carbon::now(),
        ]);

        $label = $validated['status'] === 'completed'
            ? 'ditandai Selesai Dieksekusi (tidak lagi masuk Pipeline)'
            : 'Dibatalkan (kebutuhan kembali terbuka di Rencana Pembelian)';

        return back()->with('success', "Baris rencana berhasil {$label}.");
    }

    /**
     * @return array{unit_price: float|null, source_type: string}
     */
    protected function resolveBestPrice(PlanningCartItem $cartItem): array
    {
        $price = $cartItem->fulfillingItem?->priceReferences
            ?->sortBy(fn ($p) => match ($p->source_type) {
                'supplier_price' => 1,
                'last_purchase' => 2,
                'hpp_avg' => 3,
                default => 99,
            })
            ->first();

        return [
            'unit_price' => $price ? (float) $price->unit_price : null,
            'source_type' => $price ? $price->source_type : 'UNKNOWN',
        ];
    }

    public function closeSession(Request $request, PlanningCartSession $session): RedirectResponse
    {
        $validated = $request->validate([
            'status' => ['required', 'in:completed,cancelled'],
        ]);

        $now = Carbon::now();
        $session->items()->where('status', 'active')->update([
            'status' => $validated['status'],
            'closed_at' => $now,
        ]);
        $session->update([
            'status' => $validated['status'],
            'closed_at' => $now,
        ]);

        return back()->with('success', 'Seluruh baris aktif pada sesi Cart ini telah ditutup.');
    }

    public function export(Request $request, CartExcelExportService $exporter): BinaryFileResponse
    {
        $statusFilter = (string) $request->input('status', 'active');
        if (! in_array($statusFilter, ['active', 'completed', 'cancelled', 'all'], true)) {
            $statusFilter = 'active';
        }

        $result = $exporter->generateTempFile($statusFilter);

        return response()
            ->download($result['path'], $result['filename'], [
                'Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            ])
            ->deleteFileAfterSend(true);
    }

    /**
     * @param  array<string, array<string, mixed>>  $branchBreakdown
     * @param  array<int, string>  $selectedBranches
     * @return array<string, int>
     */
    protected function distributeBranchProvenance(array $branchBreakdown, array $selectedBranches, int $qty): array
    {
        $needs = [];
        foreach ($selectedBranches as $bCode) {
            $mk = (int) ($branchBreakdown[$bCode]['masih_kurang'] ?? 0);
            if ($mk > 0) {
                $needs[$bCode] = $mk;
            }
        }

        if (count($needs) === 0) {
            return [$selectedBranches[0] => $qty];
        }

        $totalNeed = array_sum($needs);
        $result = [];
        $remaining = $qty;
        $codes = array_keys($needs);

        foreach ($codes as $idx => $bCode) {
            if ($idx === count($codes) - 1) {
                $result[$bCode] = $remaining;
            } else {
                $alloc = min($remaining, (int) round(($needs[$bCode] / $totalNeed) * $qty));
                $result[$bCode] = $alloc;
                $remaining -= $alloc;
            }
        }

        return array_filter($result, fn ($v) => $v > 0);
    }

    /**
     * @param  array<string, array<string, mixed>>  $branchContribs
     * @param  array<int, string>  $selectedBranches
     * @return array<string, int>
     */
    protected function distributeNonGroupBranchProvenance(array $branchContribs, array $selectedBranches, int $qty): array
    {
        $needs = [];
        foreach ($selectedBranches as $bCode) {
            $mk = (int) ($branchContribs[$bCode]['auto_qty'] ?? 0);
            if ($mk > 0) {
                $needs[$bCode] = $mk;
            }
        }

        if (count($needs) === 0) {
            return [$selectedBranches[0] => $qty];
        }

        $totalNeed = array_sum($needs);
        $result = [];
        $remaining = $qty;
        $codes = array_keys($needs);

        foreach ($codes as $idx => $bCode) {
            if ($idx === count($codes) - 1) {
                $result[$bCode] = $remaining;
            } else {
                $alloc = min($remaining, (int) round(($needs[$bCode] / $totalNeed) * $qty));
                $result[$bCode] = $alloc;
                $remaining -= $alloc;
            }
        }

        return array_filter($result, fn ($v) => $v > 0);
    }
}
