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
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\View\View;

class ProductGroupController extends Controller
{
    public function index(): View
    {
        $groups = ProductGroup::query()
            ->with([
                'category',
                'requiredModels.brand',
                'outgoingSubstitutions.targetGroup',
                'incomingSubstitutions.sourceGroup',
            ])
            ->withCount('itemEnrichments')
            ->orderBy('name')
            ->get();

        [$activeCartCount, $activeCartQty] = $this->cartBadgeCounts();

        return view('groups.index', [
            'groups' => $groups,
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
            'categories' => Category::query()->orderBy('name')->get(),
            'deviceModels' => DeviceModel::query()->with('brand')->orderBy('name')->get(),
            'branches' => Branch::query()->where('is_active', true)->orderBy('sort_order')->get(),
            'branchConfigsByBranch' => collect(),
            'members' => collect(),
            'candidateItems' => collect(),
            'otherGroups' => collect(),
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
            'safety_days_override' => $validated['safety_days_override'] ?? null,
            'business_criteria' => $validated['business_criteria'] ?? null,
            'is_active' => $request->boolean('is_active', true),
        ]);

        $group->requiredModels()->sync($validated['required_model_ids'] ?? []);
        $this->syncBranchConfigs($group, $request->input('branch_configs', []));

        return redirect()->route('groups.edit', $group)
            ->with('success', "Product Group \"{$group->name}\" berhasil dibuat. Anda kini dapat mengonfirmasi anggota SKU dan relasi substitusi.");
    }

    public function edit(ProductGroup $group): View
    {
        $group->load([
            'category',
            'requiredModels.brand',
            'branchConfigs',
            'outgoingSubstitutions.targetGroup',
            'incomingSubstitutions.sourceGroup',
        ]);

        $members = KetokoItem::query()
            ->whereHas('enrichment', fn ($q) => $q->where('product_group_id', $group->id))
            ->with(['enrichment', 'compatibilities.deviceModel'])
            ->orderBy('ketoko_code')
            ->get();

        // Suggest eligible ungrouped candidates matching Required Compatible (Q-PDM-GRP-02 & 03, no auto-assign)
        $reqModelIds = $group->requiredModels->pluck('id')->all();
        $candidateQuery = KetokoItem::query()
            ->where('sync_status', 'active')
            ->where(function ($q) {
                $q->whereDoesntHave('enrichment')
                    ->orWhereHas('enrichment', fn ($e) => $e->whereNull('product_group_id'));
            })
            ->with(['enrichment', 'compatibilities.deviceModel'])
            ->orderBy('ketoko_code');

        if (count($reqModelIds) > 0) {
            foreach ($reqModelIds as $mId) {
                $candidateQuery->whereHas('compatibilities', function ($c) use ($mId) {
                    $c->where('device_model_id', $mId)->where('claim_status', 'verified');
                });
            }
        }

        $candidateItems = $candidateQuery->limit(50)->get();

        $otherGroups = ProductGroup::query()
            ->where('id', '!=', $group->id)
            ->where('is_active', true)
            ->orderBy('name')
            ->get();

        [$activeCartCount, $activeCartQty] = $this->cartBadgeCounts();

        return view('groups.form', [
            'group' => $group,
            'isEdit' => true,
            'categories' => Category::query()->orderBy('name')->get(),
            'deviceModels' => DeviceModel::query()->with('brand')->orderBy('name')->get(),
            'branches' => Branch::query()->where('is_active', true)->orderBy('sort_order')->get(),
            'branchConfigsByBranch' => $group->branchConfigs->keyBy('branch_id'),
            'members' => $members,
            'candidateItems' => $candidateItems,
            'otherGroups' => $otherGroups,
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
            'safety_days_override' => $validated['safety_days_override'] ?? null,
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

        $item = KetokoItem::query()->findOrFail($validated['item_id']);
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

        return back()->with('success', "SKU {$item->ketoko_code} dilepas dari Group \"{$group->name}\" (kembali ke Tanpa Group).");
    }

    public function storeSubstitution(Request $request, ProductGroup $group): RedirectResponse
    {
        $validated = $request->validate([
            'target_group_id' => ['required', 'integer', 'exists:product_groups,id', 'not_in:'.$group->id],
            'notes' => ['nullable', 'string', 'max:400'],
        ]);

        ProductGroupSubstitution::query()->updateOrCreate(
            [
                'source_group_id' => $group->id,
                'target_group_id' => (int) $validated['target_group_id'],
            ],
            [
                'is_approved' => true,
                'approved_by' => 'Operator',
                'approved_at' => Carbon::now(),
                'notes' => $validated['notes'] ?? null,
            ]
        );

        return back()->with('success', 'Relasi substitusi terarah berhasil disetujui.');
    }

    public function destroySubstitution(ProductGroup $group, ProductGroupSubstitution $substitution): RedirectResponse
    {
        abort_if($substitution->source_group_id !== $group->id, 404);
        $substitution->delete();

        return back()->with('success', 'Relasi substitusi terarah telah dihapus.');
    }

    protected function validateGroup(Request $request): array
    {
        return $request->validate([
            'name' => ['required', 'string', 'max:180'],
            'category_id' => ['nullable', 'integer', 'exists:categories,id'],
            'min_stock_mode' => ['required', 'in:auto,manual'],
            'lead_time_days_override' => ['nullable', 'integer', 'min:0', 'max:365'],
            'safety_days_override' => ['nullable', 'integer', 'min:0', 'max:365'],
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
            $sd = isset($cfg['safety_days_override']) && $cfg['safety_days_override'] !== '' ? (int) $cfg['safety_days_override'] : null;

            if ($manualMin === null && $lt === null && $sd === null) {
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
                    'safety_days_override' => $sd,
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
