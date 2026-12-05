<?php

namespace App\Http\Controllers;

use App\Models\Branch;
use App\Models\Category;
use App\Models\DeviceModel;
use App\Models\ItemEnrichment;
use App\Models\KetokoItem;
use App\Models\PlanningCartItem;
use App\Models\ProductGroup;
use App\Models\ProductGroupBranchConfig;
use App\Models\ProductGroupSubstitution;
use App\Support\UiPagination;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\View\View;

class ProductGroupController extends Controller
{
    public function index(Request $request): View
    {
        $q = trim((string) $request->input('q', ''));
        $categoryId = (string) $request->input('category_id', '');
        $mode = (string) $request->input('mode', 'all');
        $memberFilter = (string) $request->input('member_filter', 'all'); // all, empty, has_members
        $perPage = UiPagination::perPage($request, 25);

        $query = ProductGroup::query()
            ->with([
                'category.parent',
                'requiredModels.brand',
                'outgoingSubstitutions.targetGroup',
                'incomingSubstitutions.sourceGroup',
            ])
            ->withCount('itemEnrichments')
            ->orderBy('name');

        if ($q !== '') {
            $query->where(function ($sub) use ($q) {
                $sub->where('name', 'like', "%{$q}%")
                    ->orWhere('business_criteria', 'like', "%{$q}%")
                    ->orWhereHas('requiredModels', fn ($m) => $m->where('name', 'like', "%{$q}%"));
            });
        }

        if (ctype_digit($categoryId)) {
            $cat = Category::query()->find((int) $categoryId);
            if ($cat) {
                $query->whereIn('category_id', $cat->selfAndChildIds());
            }
        }

        if (in_array($mode, ['auto', 'manual'], true)) {
            $query->where('min_stock_mode', $mode);
        }

        if ($memberFilter === 'empty') {
            $query->doesntHave('itemEnrichments');
        } elseif ($memberFilter === 'has_members') {
            $query->has('itemEnrichments');
        }

        $groups = $query->paginate($perPage)->withQueryString();
        $categories = Category::query()
            ->with('parent')
            ->orderByRaw('COALESCE(parent_id, id), parent_id IS NOT NULL, name')
            ->get();

        [$activeCartCount, $activeCartQty] = $this->cartBadgeCounts();

        return view('groups.index', [
            'groups' => $groups,
            'categories' => $categories,
            'perPage' => $perPage,
            'filters' => [
                'q' => $q,
                'category_id' => $categoryId,
                'mode' => $mode,
                'member_filter' => $memberFilter,
            ],
            'activeCartCount' => $activeCartCount,
            'activeCartQty' => $activeCartQty,
        ]);
    }

    public function create(): View
    {
        [$activeCartCount, $activeCartQty] = $this->cartBadgeCounts();

        return view('groups.form', [
            'group' => new ProductGroup(['min_stock_mode' => 'auto', 'is_active' => true]),
            'isEdit' => false,
            'categories' => Category::query()->with('parent')->orderByRaw('COALESCE(parent_id, id), parent_id IS NOT NULL, name')->get(),
            'deviceModels' => DeviceModel::query()->where('is_active', true)->with('brand')->orderBy('name')->get(),
            'branches' => Branch::query()->where('is_active', true)->orderBy('sort_order')->get(),
            'branchConfigsByBranch' => collect(),
            'members' => collect(),
            'memberReviewMap' => [],
            'candidateItems' => collect(),
            'candidateSearch' => '',
            'otherGroups' => collect(),
            'substitutionEligibility' => [],
            'activeCartCount' => $activeCartCount,
            'activeCartQty' => $activeCartQty,
        ]);
    }

    public function store(Request $request): RedirectResponse
    {
        $validated = $this->validateGroup($request);

        $group = ProductGroup::query()->create([
            'name' => $validated['name'],
            'category_id' => $validated['category_id'] ?? null,
            'min_stock_mode' => $validated['min_stock_mode'],
            'lead_time_days_override' => $validated['lead_time_days_override'] ?? null,
            'safety_days_override' => null, // LT-03: Safety Days ditunda di baseline awal
            'business_criteria' => $validated['business_criteria'] ?? null,
            'is_active' => $request->boolean('is_active', true),
        ]);

        $group->requiredModels()->sync($validated['required_model_ids'] ?? []);
        $this->syncBranchConfigs($group, $request->input('branch_configs', []));

        return redirect()->route('groups.edit', $group)
            ->with('success', "Product Group \"{$group->name}\" berhasil dibuat. Anda kini dapat mengonfirmasi anggota SKU dan relasi substitusi.");
    }

    public function edit(Request $request, ProductGroup $group): View
    {
        $group->load([
            'category.parent',
            'requiredModels.brand',
            'branchConfigs',
            'outgoingSubstitutions.targetGroup',
            'incomingSubstitutions.sourceGroup',
        ]);

        $members = KetokoItem::query()
            ->whereHas('enrichment', fn ($q) => $q->where('product_group_id', $group->id))
            ->with(['enrichment.brand', 'compatibilities.deviceModel'])
            ->orderBy('ketoko_code')
            ->get();

        // Check existing members against current Required Compatible (v0.8 §4: flag Perlu Review, NEVER silently detach!)
        $reqModelIds = $group->requiredModels->pluck('id')->all();
        $memberReviewMap = [];
        foreach ($members as $m) {
            if (count($reqModelIds) === 0) {
                $memberReviewMap[$m->id] = ['needs_review' => false, 'missing_names' => []];

                continue;
            }
            $verifiedIds = $m->compatibilities->where('claim_status', 'verified')->pluck('device_model_id')->all();
            $missing = $group->requiredModels->filter(fn ($rm) => ! in_array($rm->id, $verifiedIds, true));
            $memberReviewMap[$m->id] = [
                'needs_review' => $missing->isNotEmpty(),
                'missing_names' => $missing->map(fn ($rm) => trim($rm->brand_display_name.' '.$rm->name))->values()->all(),
            ];
        }

        // Candidate ungrouped SKUs matching Required Compatible (Q-PDM-GRP-02 & 03, searchable without 50-item dead-end)
        $candidateSearch = trim((string) $request->input('candidate_q', ''));
        $candidateQuery = KetokoItem::query()
            ->where('sync_status', 'active')
            ->where(function ($q) {
                $q->whereDoesntHave('enrichment')
                    ->orWhereHas('enrichment', fn ($e) => $e->whereNull('product_group_id'));
            })
            ->with(['enrichment', 'compatibilities.deviceModel'])
            ->orderBy('ketoko_code');

        if ($candidateSearch !== '') {
            $candidateQuery->where(function ($sub) use ($candidateSearch) {
                $sub->where('ketoko_code', 'like', "%{$candidateSearch}%")
                    ->orWhere('name', 'like', "%{$candidateSearch}%")
                    ->orWhereHas('enrichment', fn ($e) => $e->where('display_name', 'like', "%{$candidateSearch}%")->orWhere('full_name', 'like', "%{$candidateSearch}%"));
            });
        }

        if (count($reqModelIds) > 0) {
            foreach ($reqModelIds as $mId) {
                $candidateQuery->whereHas('compatibilities', function ($c) use ($mId) {
                    $c->where('device_model_id', $mId)->where('claim_status', 'verified');
                });
            }
        }

        $candidateItems = $candidateQuery->limit(250)->get();

        // Other active groups + directed substitution eligibility check (Q-PDM-GRP-08)
        $otherGroups = ProductGroup::query()
            ->where('id', '!=', $group->id)
            ->where('is_active', true)
            ->with(['category', 'requiredModels.brand'])
            ->orderBy('name')
            ->get();

        $substitutionEligibility = [];
        foreach ($otherGroups as $og) {
            $substitutionEligibility[$og->id] = $this->evaluateSubstitutionEligibility($group, $og);
        }

        [$activeCartCount, $activeCartQty] = $this->cartBadgeCounts();

        return view('groups.form', [
            'group' => $group,
            'isEdit' => true,
            'categories' => Category::query()->with('parent')->orderByRaw('COALESCE(parent_id, id), parent_id IS NOT NULL, name')->get(),
            'deviceModels' => DeviceModel::query()->where('is_active', true)->with('brand')->orderBy('name')->get(),
            'branches' => Branch::query()->where('is_active', true)->orderBy('sort_order')->get(),
            'branchConfigsByBranch' => $group->branchConfigs->keyBy('branch_id'),
            'members' => $members,
            'memberReviewMap' => $memberReviewMap,
            'candidateItems' => $candidateItems,
            'candidateSearch' => $candidateSearch,
            'otherGroups' => $otherGroups,
            'substitutionEligibility' => $substitutionEligibility,
            'activeCartCount' => $activeCartCount,
            'activeCartQty' => $activeCartQty,
        ]);
    }

    public function update(Request $request, ProductGroup $group): RedirectResponse
    {
        $validated = $this->validateGroup($request);

        $group->update([
            'name' => $validated['name'],
            'category_id' => $validated['category_id'] ?? null,
            'min_stock_mode' => $validated['min_stock_mode'],
            'lead_time_days_override' => $validated['lead_time_days_override'] ?? null,
            'business_criteria' => $validated['business_criteria'] ?? null,
            'is_active' => $request->boolean('is_active', true),
        ]);

        $group->requiredModels()->sync($validated['required_model_ids'] ?? []);
        $this->syncBranchConfigs($group, $request->input('branch_configs', []));

        return back()->with('success', "Master Group \"{$group->name}\" berhasil diperbarui.");
    }

    public function attachMember(Request $request, ProductGroup $group): RedirectResponse
    {
        $validated = $request->validate([
            'item_id' => ['required', 'integer', 'exists:ketoko_items,id'],
        ]);

        $item = KetokoItem::query()->with(['enrichment', 'compatibilities'])->findOrFail($validated['item_id']);
        $group->load('requiredModels.brand');

        if ($group->requiredModels->isNotEmpty()) {
            $verifiedIds = $item->compatibilities->where('claim_status', 'verified')->pluck('device_model_id')->all();
            $missing = $group->requiredModels->filter(fn ($m) => ! in_array($m->id, $verifiedIds, true));
            if ($missing->isNotEmpty()) {
                $missingText = $missing->map(fn ($m) => trim($m->brand_display_name.' '.$m->name))->implode(', ');

                return back()->withErrors([
                    'item_id' => "SKU {$item->ketoko_code} belum memenuhi Required Compatible (Verified) Group ini. Kurang: {$missingText}.",
                ]);
            }
        }

        ItemEnrichment::query()->updateOrCreate(
            ['item_id' => $item->id],
            [
                'product_group_id' => $group->id,
                'category_id' => $item->enrichment?->category_id ?? $group->category_id,
            ]
        );

        return back()->with('success', "SKU {$item->ketoko_code} dikonfirmasi masuk ke Group \"{$group->name}\".");
    }

    public function detachMember(ProductGroup $group, KetokoItem $item): RedirectResponse
    {
        ItemEnrichment::query()
            ->where('item_id', $item->id)
            ->where('product_group_id', $group->id)
            ->update(['product_group_id' => null]);

        return back()->with('success', "SKU {$item->ketoko_code} dilepas dari Group \"{$group->name}\" (kembali ke Non-Group).");
    }

    public function storeSubstitution(Request $request, ProductGroup $group): RedirectResponse
    {
        $validated = $request->validate([
            'target_group_id' => ['required', 'integer', 'exists:product_groups,id', 'not_in:'.$group->id],
            'notes' => ['nullable', 'string', 'max:400'],
        ]);

        $group->load(['category', 'requiredModels.brand']);
        $targetGroup = ProductGroup::query()->with(['category', 'requiredModels.brand'])->findOrFail($validated['target_group_id']);

        // Q-PDM-GRP-08 Guard: Source Group MUST cover all Required Compatible of Target Group
        $check = $this->evaluateSubstitutionEligibility($group, $targetGroup);
        if (! $check['eligible']) {
            return back()->withInput()->withErrors([
                'target_group_id' => "Substitusi {$group->name} → {$targetGroup->name} ditolak (Q-PDM-GRP-08): {$check['reason']}",
            ]);
        }

        // For two universal groups (both without Required Compatible), require explicit business notes
        if ($check['requires_notes'] && empty(trim((string) ($validated['notes'] ?? '')))) {
            return back()->withInput()->withErrors([
                'notes' => 'Kedua Group tidak memiliki Required Compatible (universal). Isi catatan alasan teknis/bisnis untuk menyetujui substitusi.',
            ]);
        }

        ProductGroupSubstitution::query()->updateOrCreate(
            [
                'source_group_id' => $group->id,
                'target_group_id' => $targetGroup->id,
            ],
            [
                'is_approved' => true,
                'approved_by' => 'Operator',
                'approved_at' => Carbon::now(),
                'notes' => ! empty($validated['notes']) ? trim((string) $validated['notes']) : null,
            ]
        );

        return back()->with('success', "Relasi substitusi terarah ({$group->name} → {$targetGroup->name}) berhasil disetujui.");
    }

    public function destroySubstitution(ProductGroup $group, ProductGroupSubstitution $substitution): RedirectResponse
    {
        abort_if($substitution->source_group_id !== $group->id, 404);
        $substitution->delete();

        return back()->with('success', 'Relasi substitusi terarah telah dihapus.');
    }

    /**
     * Evaluate technical eligibility of directed substitution Source -> Target (Q-PDM-GRP-08).
     *
     * @return array{eligible: bool, requires_notes: bool, reason: string}
     */
    protected function evaluateSubstitutionEligibility(ProductGroup $source, ProductGroup $target): array
    {
        if ($source->category_id && $target->category_id && $source->category_id !== $target->category_id) {
            return [
                'eligible' => false,
                'requires_notes' => false,
                'reason' => 'Kategori kedua Group berbeda ('.$source->category?->name.' vs '.$target->category?->name.').',
            ];
        }

        $sourceModelIds = $source->requiredModels->pluck('id')->all();
        $targetModels = $target->requiredModels;

        if ($targetModels->isEmpty()) {
            return [
                'eligible' => true,
                'requires_notes' => count($sourceModelIds) === 0,
                'reason' => count($sourceModelIds) === 0 ? 'Universal (wajib catatan bisnis)' : 'Eligible',
            ];
        }

        $missing = $targetModels->filter(fn ($m) => ! in_array($m->id, $sourceModelIds, true));
        if ($missing->isNotEmpty()) {
            $missingNames = $missing->map(fn ($m) => trim($m->brand_display_name.' '.$m->name))->implode(', ');

            return [
                'eligible' => false,
                'requires_notes' => false,
                'reason' => "Group sumber tidak memenuhi syarat Required Compatible milik Group tujuan ({$missingNames}).",
            ];
        }

        return [
            'eligible' => true,
            'requires_notes' => false,
            'reason' => 'Eligible (Compatible terpenuhi)',
        ];
    }

    protected function validateGroup(Request $request): array
    {
        return $request->validate([
            'name' => ['required', 'string', 'max:180'],
            'category_id' => ['nullable', 'integer', 'exists:categories,id'],
            'min_stock_mode' => ['required', 'in:auto,manual'],
            'lead_time_days_override' => ['nullable', 'integer', 'min:0', 'max:365'],
            'business_criteria' => ['nullable', 'string', 'max:1000'],
            'required_model_ids' => ['nullable', 'array'],
            'required_model_ids.*' => ['integer', 'exists:device_models,id'],
        ]);
    }

    protected function syncBranchConfigs(ProductGroup $group, array $branchConfigs): void
    {
        foreach ($branchConfigs as $branchId => $cfg) {
            $manualMin = isset($cfg['manual_min_stock']) && $cfg['manual_min_stock'] !== '' ? (int) $cfg['manual_min_stock'] : null;
            $lt = isset($cfg['lead_time_days_override']) && $cfg['lead_time_days_override'] !== '' ? (int) $cfg['lead_time_days_override'] : null;

            if ($manualMin === null && $lt === null) {
                ProductGroupBranchConfig::query()
                    ->where('product_group_id', $group->id)
                    ->where('branch_id', (int) $branchId)
                    ->delete();

                continue;
            }

            ProductGroupBranchConfig::query()->updateOrCreate(
                [
                    'product_group_id' => $group->id,
                    'branch_id' => (int) $branchId,
                ],
                [
                    'manual_min_stock' => $manualMin,
                    'lead_time_days_override' => $lt,
                ]
            );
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
