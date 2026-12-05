<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\Brand;
use App\Models\Category;
use App\Models\MovementThreshold;
use App\Models\VariantType;
use Database\Seeders\SimulationDataSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class MasterReferenceAndSettingsBatch2Test extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(SimulationDataSeeder::class);
    }

    public function test_all_6_master_reference_tabs_and_3_settings_tabs_render_ok(): void
    {
        $routes = [
            '/brands',
            '/masters/categories',
            '/masters/device-models',
            '/masters/grades',
            '/masters/variants',
            '/masters/suppliers',
            '/settings?tab=planning',
            '/settings?tab=movement',
            '/settings?tab=branches',
        ];

        foreach ($routes as $url) {
            $this->get($url)->assertOk();
        }
    }

    public function test_brand_requires_at_least_one_context(): void
    {
        $this->post('/brands', [
            'name' => 'TanpaKonteksBrand',
            'is_active' => '1',
        ])->assertRedirect()->assertSessionHasErrors('is_product_brand');

        $this->assertDatabaseMissing('brands', ['name' => 'TanpaKonteksBrand']);
    }

    public function test_category_two_level_hierarchy_enforces_max_depth_and_template(): void
    {
        $this->post('/masters/categories/seed-template')
            ->assertRedirect()
            ->assertSessionHas('success');

        $sparepart = Category::query()->where('name', 'Sparepart')->firstOrFail();
        $lcd = Category::query()->where('name', 'LCD')->firstOrFail();
        $this->assertSame($sparepart->id, $lcd->parent_id);

        // Reject 3rd level (child of child)
        $this->post('/masters/categories', [
            'name' => 'LCD OLED Khusus',
            'parent_id' => $lcd->id,
        ])->assertRedirect()->assertSessionHasErrors('parent_id');

        // Reject self-parent
        $this->put("/masters/categories/{$sparepart->id}", [
            'name' => 'Sparepart',
            'parent_id' => $sparepart->id,
            'is_active' => '1',
        ])->assertRedirect()->assertSessionHasErrors('parent_id');
    }

    public function test_device_model_grade_variant_and_supplier_crud(): void
    {
        $deviceBrand = Brand::query()->where('is_device_brand', true)->firstOrFail();

        $this->post('/masters/device-models', [
            'brand_id' => $deviceBrand->id,
            'name' => 'Galaxy A55',
            'model_code' => 'SM-A556',
            'aliases' => 'A55 5G, A556B',
        ])->assertRedirect()->assertSessionHas('success');

        $this->assertDatabaseHas('device_models', [
            'brand_id' => $deviceBrand->id,
            'name' => 'Galaxy A55',
            'model_code' => 'SM-A556',
            'aliases' => 'A55 5G, A556B',
        ]);

        $this->post('/masters/grades', [
            'name' => 'Original Service Pack',
            'code' => 'ORI-SP',
            'description' => 'Grade internal standar pabrik',
        ])->assertRedirect()->assertSessionHas('success');
        $this->assertDatabaseHas('product_grades', ['name' => 'Original Service Pack', 'code' => 'ORI-SP']);

        $this->post('/masters/variant-types', ['name' => 'Warna'])
            ->assertRedirect()->assertSessionHas('success');
        $type = VariantType::query()->where('name', 'Warna')->firstOrFail();
        $this->post('/masters/variant-values', ['variant_type_id' => $type->id, 'value' => 'Black'])
            ->assertRedirect()->assertSessionHas('success');
        $this->assertDatabaseHas('variant_values', ['variant_type_id' => $type->id, 'value' => 'Black']);

        $this->post('/masters/suppliers', [
            'ketoko_code' => 'SUP-01',
            'name' => 'PT Sparepart Jaya',
            'default_lead_time_days' => 5,
        ])->assertRedirect()->assertSessionHas('success');
        $this->assertDatabaseHas('suppliers', ['ketoko_code' => 'SUP-01', 'default_lead_time_days' => 5]);
    }

    public function test_movement_threshold_validation_and_category_inheritance(): void
    {
        // Reject Fast <= Medium
        $this->put('/settings/movement/global', [
            'group_fast_min_30d' => 10,
            'group_medium_min_30d' => 15,
            'sku_fast_min_30d' => 15,
            'sku_medium_min_30d' => 3,
        ])->assertRedirect()->assertSessionHasErrors('group_fast_min_30d');

        // Valid global update
        $this->put('/settings/movement/global', [
            'group_fast_min_30d' => 36,
            'group_medium_min_30d' => 12,
            'sku_fast_min_30d' => 18,
            'sku_medium_min_30d' => 5,
        ])->assertRedirect()->assertSessionHas('success');

        // Seed 2-level categories & override parent only
        $parent = Category::query()->create(['name' => 'Alat Service', 'slug' => 'alat-service', 'is_active' => true]);
        $child = Category::query()->create(['parent_id' => $parent->id, 'name' => 'Solder', 'slug' => 'solder', 'is_active' => true]);

        $this->post('/settings/movement/category', [
            'category_id' => $parent->id,
            'group_fast_min_30d' => 8,
            'group_medium_min_30d' => 3,
            'sku_fast_min_30d' => 6,
            'sku_medium_min_30d' => 2,
        ])->assertRedirect()->assertSessionHas('success');

        $resolvedChild = MovementThreshold::resolveForCategory($child->load('parent'));
        $this->assertSame(8.0, $resolvedChild['group_fast']);
        $this->assertSame(6.0, $resolvedChild['sku_fast']);
        $this->assertStringContainsString('Ikut Induk', $resolvedChild['source']);
    }

    public function test_branch_settings_prevents_deactivating_last_active_branch(): void
    {
        $branches = Branch::query()->orderBy('id')->get();
        $first = $branches->first();

        // Deactivate all except first
        foreach ($branches->slice(1) as $b) {
            $this->put("/settings/branches/{$b->id}", [
                'name' => $b->name,
                'sort_order' => $b->sort_order,
                'is_active' => '0',
            ])->assertRedirect()->assertSessionHas('success');
        }

        // Attempting to deactivate the last active branch is blocked
        $this->put("/settings/branches/{$first->id}", [
            'name' => $first->name,
            'sort_order' => $first->sort_order,
            'is_active' => '0',
        ])->assertRedirect()->assertSessionHasErrors('branch');

        $this->assertTrue($first->fresh()->is_active);
    }
}

