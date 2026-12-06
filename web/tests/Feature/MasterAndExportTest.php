<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\DeviceModel;
use App\Models\KetokoItem;
use App\Models\ProductGroup;
use App\Services\Purchasing\PlanningCalculatorService;
use Database\Seeders\SimulationDataSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PhpOffice\PhpSpreadsheet\IOFactory;
use Tests\TestCase;

class MasterAndExportTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(SimulationDataSeeder::class);
    }

    public function test_cart_excel_export_generates_valid_two_sheet_xlsx(): void
    {
        $response = $this->get('/planning/cart/export?status=active');

        $response->assertOk();
        $this->assertStringContainsString(
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            (string) $response->headers->get('content-type')
        );

        $file = $response->getFile();
        $this->assertFileExists($file->getPathname());

        $spreadsheet = IOFactory::load($file->getPathname());
        $this->assertSame(['Rencana Pembelian', 'Rincian Per Cabang'], $spreadsheet->getSheetNames());
        $this->assertSame('LCD-IPX-01', $spreadsheet->getSheet(0)->getCell('C2')->getValue());
        $this->assertSame('UTM', $spreadsheet->getSheet(1)->getCell('A2')->getValue());
    }

    public function test_items_filter_by_compatible_works_independently_of_group(): void
    {
        $y22 = DeviceModel::query()->where('name', 'Vivo Y22')->firstOrFail();
        $y21 = DeviceModel::query()->where('name', 'Vivo Y21')->firstOrFail();

        // Filter Y22 must find OGS, LF (Group A) AND Meeto (Group B)
        $this->get('/items?device_model_id='.$y22->id)
            ->assertOk()
            ->assertSee('LCD-001')
            ->assertSee('LCD-002')
            ->assertSee('LCD-003');

        // Filter Y21 must find OGS and LF, NOT Meeto
        $this->get('/items?device_model_id='.$y21->id)
            ->assertOk()
            ->assertSee('LCD-001')
            ->assertSee('LCD-002')
            ->assertDontSee('LCD-003');
    }

    public function test_item_enrichment_and_compatibility_can_be_updated(): void
    {
        $item = KetokoItem::query()->where('ketoko_code', 'ACC-CBL-01')->firstOrFail();
        $y22 = DeviceModel::query()->where('name', 'Vivo Y22')->firstOrFail();
        $betaBrand = \App\Models\Brand::query()->where('name', 'Beta')->firstOrFail();

        $this->get("/items/{$item->id}/edit")->assertOk();

        $this->put("/items/{$item->id}", [
            'display_name' => 'Kabel USB-C 60W Fast',
            'brand_state' => 'named',
            'brand_id' => $betaBrand->id,
            'grade' => 'Premium',
            'is_purchasable' => 1,
            'lifecycle_status' => 'active',
        ])->assertRedirect();

        $this->post("/items/{$item->id}/compatibilities", [
            'device_model_id' => $y22->id,
            'claim_status' => 'verified',
            'evidence_source' => 'Uji fisik',
        ])->assertRedirect();

        $this->assertDatabaseHas('item_enrichments', [
            'item_id' => $item->id,
            'display_name' => 'Kabel USB-C 60W Fast',
            'brand_id' => $betaBrand->id,
            'brand_state' => 'named',
            'grade' => 'Premium',
        ]);
        $this->assertDatabaseHas('item_compatibilities', [
            'item_id' => $item->id,
            'device_model_id' => $y22->id,
            'claim_status' => 'verified',
        ]);
    }

    public function test_product_group_crud_member_confirmation_and_substitution(): void
    {
        $utm = Branch::query()->where('code', 'UTM')->firstOrFail();
        $y22 = DeviceModel::query()->where('name', 'Vivo Y22')->firstOrFail();
        $targetGroup = ProductGroup::query()->where('name', 'LCD Vivo Y22')->firstOrFail();

        $this->get('/groups')->assertOk()->assertSee('LCD Vivo Y21/Y22');
        $this->get('/groups/create')->assertOk();

        $this->post('/groups', [
            'name' => 'LCD Vivo Y22 OLED',
            'min_stock_mode' => 'manual',
            'required_model_ids' => [$y22->id],
            'branch_configs' => [
                $utm->id => ['manual_min_stock' => 6],
            ],
        ])->assertRedirect();

        $created = ProductGroup::query()->where('name', 'LCD Vivo Y22 OLED')->firstOrFail();
        $this->assertDatabaseHas('product_group_branch_configs', [
            'product_group_id' => $created->id,
            'branch_id' => $utm->id,
            'manual_min_stock' => 6,
        ]);

        // Approve directed substitution created -> targetGroup
        $this->post("/groups/{$created->id}/substitutions", [
            'target_group_id' => $targetGroup->id,
            'notes' => 'Boleh menggantikan Y22',
        ])->assertRedirect();

        $this->assertDatabaseHas('product_group_substitutions', [
            'source_group_id' => $created->id,
            'target_group_id' => $targetGroup->id,
            'is_approved' => true,
        ]);

        // Attach and detach a member explicitly (satisfy Required Compatible first per Q-PDM-GRP-02)
        $nonGroupItem = KetokoItem::query()->where('ketoko_code', 'ACC-CBL-01')->firstOrFail();
        \App\Models\ItemCompatibility::query()->updateOrCreate(
            ['item_id' => $nonGroupItem->id, 'device_model_id' => $y22->id],
            ['claim_status' => 'verified', 'evidence_source' => 'Test setup']
        );
        $this->post("/groups/{$created->id}/members", ['item_id' => $nonGroupItem->id])->assertRedirect();
        $this->assertDatabaseHas('item_enrichments', [
            'item_id' => $nonGroupItem->id,
            'product_group_id' => $created->id,
        ]);

        $this->delete("/groups/{$created->id}/members/{$nonGroupItem->id}")->assertRedirect();
        $this->assertDatabaseHas('item_enrichments', [
            'item_id' => $nonGroupItem->id,
            'product_group_id' => null,
        ]);
    }

    public function test_settings_update_changes_calculator_defaults(): void
    {
        $this->get('/settings')->assertOk()->assertSee('Parameter Perencanaan Global');

        $this->put('/settings', [
            'default_lead_time_days' => 10,
            'default_safety_days' => 5,
            'period_presets' => '7, 14, 30, 60',
            'movement_fast_min_daily' => 0.8,
            'movement_medium_min_daily' => 0.2,
        ])->assertRedirect();

        $settings = app(PlanningCalculatorService::class)->getSettings();
        $this->assertSame(10, $settings['default_lead_time_days']);
        $this->assertSame(0, $settings['default_safety_days']); // LT-03: Safety Days ditunda (efektif 0)
        $this->assertSame([7, 14, 30, 60], $settings['period_presets']);
    }
}
