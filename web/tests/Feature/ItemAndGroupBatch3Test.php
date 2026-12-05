<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\Brand;
use App\Models\Category;
use App\Models\DeviceModel;
use App\Models\ItemCompatibility;
use App\Models\KetokoItem;
use App\Models\ProductGrade;
use App\Models\ProductGroup;
use App\Models\Supplier;
use App\Models\VariantType;
use App\Models\VariantValue;
use Database\Seeders\SimulationDataSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ItemAndGroupBatch3Test extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(SimulationDataSeeder::class);
    }

    public function test_items_search_includes_device_model_and_parent_category_includes_children(): void
    {
        $parent = Category::query()->create(['name' => 'Sparepart', 'slug' => 'sparepart', 'is_active' => true]);
        $lcdItem = KetokoItem::query()->with('enrichment.category')->where('ketoko_code', 'LCD-001')->firstOrFail();
        $lcd = $lcdItem->enrichment->category;
        $lcd->update(['parent_id' => $parent->id]);

        // Filter by parent category "Sparepart" finds child "LCD" items (CAT-01)
        $this->get('/items?category_id='.$parent->id)
            ->assertOk()
            ->assertSee('LCD-001');

        // Search by Device Model name finds compatible SKU even when searching model text (SRC-01)
        $this->get('/items?q=Y22')
            ->assertOk()
            ->assertSee('LCD-001')
            ->assertSee('LCD-003');
    }

    public function test_item_edit_3_tabs_naming_variants_nongroup_and_supplier(): void
    {
        $item = KetokoItem::query()->where('ketoko_code', 'LCD-001')->firstOrFail();
        $brand = Brand::query()->where('is_product_brand', true)->firstOrFail();
        $grade = ProductGrade::query()->create(['name' => 'OEM', 'code' => 'OEM', 'is_active' => true]);
        $vType = VariantType::query()->create(['name' => 'Warna', 'is_active' => true]);
        $vVal = VariantValue::query()->create(['variant_type_id' => $vType->id, 'value' => 'Black', 'is_active' => true]);
        $supplier = Supplier::query()->create(['name' => 'PT Jaya Part', 'default_lead_time_days' => 4, 'is_active' => true]);
        $utm = Branch::query()->where('code', 'UTM')->firstOrFail();

        // All 3 tabs render OK
        $this->get(route('items.edit', ['item' => $item, 'tab' => 'identity']))->assertOk();
        $this->get(route('items.edit', ['item' => $item, 'tab' => 'compatible']))->assertOk();
        $this->get(route('items.edit', ['item' => $item, 'tab' => 'planning']))->assertOk();

        // Update Tab 1: Full Name, Display Name, Grade, Variant
        $this->put(route('items.update', $item), [
            'brand_state' => 'named',
            'brand_id' => $brand->id,
            'grade_id' => $grade->id,
            'variant_values' => [$vType->id => $vVal->id],
            'product_code' => 'Y21-FS',
            'full_name' => 'LCD Y21-FS Vivo Y21 / Vivo Y22 Black '.$brand->name.' OEM',
            'display_name' => 'LCD Y21-FS Black '.$brand->name.' OEM',
            'lifecycle_status' => 'active',
            'is_purchasable' => '1',
        ])->assertRedirect()->assertSessionHas('success');

        $this->assertDatabaseHas('item_enrichments', [
            'item_id' => $item->id,
            'product_code' => 'Y21-FS',
            'grade_id' => $grade->id,
            'display_name' => 'LCD Y21-FS Black '.$brand->name.' OEM',
        ]);
        $this->assertDatabaseHas('item_variant_values', [
            'item_id' => $item->id,
            'variant_type_id' => $vType->id,
            'variant_value_id' => $vVal->id,
        ]);

        // Update Tab 3: Non-Group per-branch config & SKU Lead Time + Supplier relation
        $this->put(route('items.planning.update', $item), [
            'planning_lead_time_days' => 6,
            'branch_configs' => [
                $utm->id => [
                    'min_stock_mode' => 'manual',
                    'manual_min_stock' => 8,
                    'lead_time_days_override' => 5,
                ],
            ],
        ])->assertRedirect()->assertSessionHas('success');

        $this->assertDatabaseHas('item_branch_configs', [
            'item_id' => $item->id,
            'branch_id' => $utm->id,
            'min_stock_mode' => 'manual',
            'manual_min_stock' => 8,
        ]);

        $this->post(route('items.suppliers.store', $item), [
            'supplier_id' => $supplier->id,
            'supplier_sku_code' => 'JP-Y21',
            'lead_time_days' => 3,
            'reference_price' => 115000,
            'is_reference' => '1',
        ])->assertRedirect()->assertSessionHas('success');

        $this->assertDatabaseHas('item_suppliers', [
            'item_id' => $item->id,
            'supplier_id' => $supplier->id,
            'lead_time_days' => 3,
            'is_reference' => true,
        ]);
    }

    public function test_group_membership_guard_blocks_sku_missing_required_compatible(): void
    {
        $groupA = ProductGroup::query()->where('name', 'LCD Vivo Y21/Y22')->firstOrFail();
        // LCD-003 only supports Y22, NOT Y21 -> MUST be blocked from joining Group A (Q-PDM-GRP-02)
        $meeto = KetokoItem::query()->where('ketoko_code', 'LCD-003')->firstOrFail();

        $this->put(route('items.update', $meeto), [
            'product_group_id' => $groupA->id,
            'brand_state' => 'unknown',
            'lifecycle_status' => 'active',
            'is_purchasable' => '1',
        ])->assertRedirect()->assertSessionHasErrors('product_group_id');
    }

    public function test_directed_substitution_guard_blocks_reverse_incompatible_direction(): void
    {
        $groupA = ProductGroup::query()->where('name', 'LCD Vivo Y21/Y22')->firstOrFail();
        $groupB = ProductGroup::query()->where('name', 'LCD Vivo Y22')->firstOrFail();

        // Reverse direction B (Y22) -> A (Y21/Y22) MUST be rejected because B does not cover Y21 (Q-PDM-GRP-08)
        $this->post(route('groups.substitutions.store', $groupB), [
            'target_group_id' => $groupA->id,
            'notes' => 'Coba balik arah',
        ])->assertRedirect()->assertSessionHasErrors('target_group_id');

        // Valid direction A (Y21/Y22) -> B (Y22) succeeds
        $this->post(route('groups.substitutions.store', $groupA), [
            'target_group_id' => $groupB->id,
            'notes' => 'Valid secara teknis',
        ])->assertRedirect()->assertSessionHas('success');
    }

    public function test_changing_group_required_compatible_flags_existing_members_without_detaching(): void
    {
        $groupB = ProductGroup::query()->where('name', 'LCD Vivo Y22')->firstOrFail();
        $y21Model = DeviceModel::query()->where('name', 'like', '%Y21%')->firstOrFail();
        $y22Model = DeviceModel::query()->where('name', 'like', '%Y22%')->firstOrFail();

        // Add Y21 as new required model on Group B (LCD-003 only has Y22)
        $this->put(route('groups.update', $groupB), [
            'name' => $groupB->name,
            'category_id' => $groupB->category_id,
            'min_stock_mode' => $groupB->min_stock_mode,
            'required_model_ids' => [$y22Model->id, $y21Model->id],
        ])->assertRedirect()->assertSessionHas('success');

        // LCD-003 MUST still belong to Group B (never silently detached), and Group edit shows "Perlu Review"
        $meeto = KetokoItem::query()->where('ketoko_code', 'LCD-003')->with('enrichment')->firstOrFail();
        $this->assertSame($groupB->id, $meeto->enrichment->product_group_id);

        $this->get(route('groups.edit', $groupB))
            ->assertOk()
            ->assertSee('Perlu Review');
    }
}
