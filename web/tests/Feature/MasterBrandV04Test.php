<?php

namespace Tests\Feature;

use App\Models\Brand;
use App\Models\Category;
use App\Models\KetokoItem;
use Database\Seeders\SimulationDataSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class MasterBrandV04Test extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(SimulationDataSeeder::class);
    }

    public function test_shared_brand_supports_independent_device_and_product_contexts_and_aliases(): void
    {
        $catLcd = Category::query()->where('slug', 'lcd')->firstOrFail();

        $this->get('/brands')->assertOk()->assertSee('Samsung')->assertSee('Meeto');

        // Create new Brand before any model/SKU exists (BRD-02)
        $this->post('/brands', [
            'name' => 'Mechanic',
            'aliases' => 'MCN, Mechanic Tools',
            'is_device_brand' => 0,
            'is_product_brand' => 1,
            'is_active' => 1,
            'category_ids' => [$catLcd->id],
        ])->assertRedirect();

        $brand = Brand::query()->where('name', 'Mechanic')->firstOrFail();
        $this->assertFalse($brand->is_device_brand);
        $this->assertTrue($brand->is_product_brand);
        $this->assertDatabaseHas('brand_aliases', ['brand_id' => $brand->id, 'alias_name' => 'MCN']);
        $this->assertDatabaseHas('brand_category', ['brand_id' => $brand->id, 'category_id' => $catLcd->id]);

        // Search by alias works (BRD-10)
        $this->get('/brands?q=MCN')->assertOk()->assertSee('Mechanic');
    }

    public function test_duplicate_brand_detection_blocks_accidental_duplicate_without_auto_merge(): void
    {
        // "Samsung" already exists; trying "SAMSUNG" must warn and NOT auto-merge (BRD-10)
        $this->post('/brands', [
            'name' => 'SAMSUNG',
            'is_product_brand' => 1,
            'is_active' => 1,
        ])->assertSessionHasErrors('name');

        $this->assertSame(1, Brand::query()->whereRaw('LOWER(name) = ?', ['samsung'])->count());

        // Explicit confirmation that it is a distinct brand allows saving separately (no auto-merge)
        $this->post('/brands', [
            'name' => 'SAMSUNG',
            'is_product_brand' => 1,
            'is_active' => 1,
            'confirm_duplicate_distinct' => 1,
        ])->assertRedirect();

        $this->assertSame(2, Brand::query()->whereRaw('LOWER(name) = ?', ['samsung'])->count());
    }

    public function test_deactivating_brand_preserves_existing_sku_and_device_model_relations(): void
    {
        $vivo = Brand::query()->where('name', 'Vivo')->firstOrFail();
        $meeto = Brand::query()->where('name', 'Meeto')->firstOrFail();

        // Deactivate Vivo & Meeto (BRD-09)
        $this->put("/brands/{$vivo->id}", [
            'name' => 'Vivo',
            'is_device_brand' => 1,
            'is_product_brand' => 1,
            'is_active' => 0,
        ])->assertRedirect();

        $this->put("/brands/{$meeto->id}", [
            'name' => 'Meeto',
            'is_device_brand' => 0,
            'is_product_brand' => 1,
            'is_active' => 0,
        ])->assertRedirect();

        // Existing Device Models and SKUs MUST remain linked
        $this->assertDatabaseHas('device_models', ['name' => 'Vivo Y22', 'brand_id' => $vivo->id]);
        $this->assertDatabaseHas('item_enrichments', ['brand_id' => $meeto->id, 'brand_state' => 'named']);
    }

    public function test_unbranded_and_unknown_brand_states_are_distinct_in_items_filter(): void
    {
        // CON-USBC-01 is seeded as 'unbranded' (BRD-06)
        $this->get('/items?brand_filter=unbranded')
            ->assertOk()
            ->assertSee('CON-USBC-01')
            ->assertDontSee('LCD-001');

        // Set ACC-CBL-01 to 'unknown' explicitly and verify distinct filter
        $cbl = KetokoItem::query()->where('ketoko_code', 'ACC-CBL-01')->firstOrFail();
        $this->put("/items/{$cbl->id}", [
            'brand_state' => 'unknown',
            'lifecycle_status' => 'active',
            'is_purchasable' => 1,
        ])->assertRedirect();

        $this->get('/items?brand_filter=unknown')
            ->assertOk()
            ->assertSee('ACC-CBL-01')
            ->assertDontSee('CON-USBC-01');
    }
}
