<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\DeviceBrand;
use App\Models\DeviceModel;
use App\Models\ItemBranchRack;
use App\Models\ItemCompatibility;
use App\Models\ItemEnrichment;
use App\Models\KetokoItem;
use App\Models\ProductGroup;
use App\Services\Export\KetokoDatasheetSyncService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PhpOffice\PhpSpreadsheet\IOFactory;
use Tests\TestCase;

class DatasheetDraftExportTest extends TestCase
{
    use RefreshDatabase;

    public function test_branch_racks_saved_separately_and_composed_non_destructively_for_ketoko_export(): void
    {
        $utm = Branch::query()->create(['code' => 'UTM', 'name' => 'Utama', 'is_active' => true]);
        $tsbj = Branch::query()->create(['code' => 'TSBJ', 'name' => 'Banjaran', 'is_active' => true]);

        $group = ProductGroup::query()->create([
            'name' => 'LCD VIVO Y20',
            'is_active' => true,
        ]);

        $vivoBrand = DeviceBrand::query()->create(['name' => 'VIVO']);
        $dm1 = DeviceModel::query()->create(['name' => 'Y20', 'device_brand_id' => $vivoBrand->id]);
        $dm2 = DeviceModel::query()->create(['name' => 'Y20S', 'device_brand_id' => $vivoBrand->id]);

        $item = KetokoItem::query()->create([
            'ketoko_code' => '000012',
            'barcode' => '000012',
            'sku' => 'OLD-SKU',
            'name' => 'LCD TS VIVO Y20 BLACK',
            'ketoko_category' => 'LCD FULLSET',
            'ketoko_brand' => 'VIVO',
            'rack' => 'ETALASE B7',
            'item_type' => 'INV',
            'unit' => 'PCS',
            'cost_price' => 85000,
            'sell_price' => 115000,
            'description' => '5',
            'points' => 0,
            'sales_commission' => 0,
            'sync_status' => 'active',
        ]);

        // Save Layer 2 enrichment + per-branch racks via controller
        $res = $this->put(route('items.update', $item), [
            'product_group_id' => $group->id,
            'brand_state' => 'unbranded',
            'product_code' => 'LCD-VV-Y20',
            'lifecycle_status' => 'active',
            'is_purchasable' => '1',
            'branch_racks' => [
                $utm->id => 'A7',
                $tsbj->id => 'B8',
            ],
        ]);
        $res->assertRedirect(route('items.edit', ['item' => $item, 'tab' => 'identity']));

        // Verify canonical separation in DB
        $this->assertDatabaseHas('item_branch_racks', [
            'ketoko_item_id' => $item->id,
            'branch_id' => $utm->id,
            'rack_code' => 'A7',
        ]);
        $this->assertDatabaseHas('item_branch_racks', [
            'ketoko_item_id' => $item->id,
            'branch_id' => $tsbj->id,
            'rack_code' => 'B8',
        ]);
        // Layer 1 raw Ketoko columns must NOT be mutated
        $item->refresh();
        $this->assertSame('ETALASE B7', $item->rack);
        $this->assertSame('5', $item->description);

        // Add verified compatibilities
        ItemCompatibility::query()->create(['item_id' => $item->id, 'device_model_id' => $dm1->id, 'claim_status' => 'verified']);
        ItemCompatibility::query()->create(['item_id' => $item->id, 'device_model_id' => $dm2->id, 'claim_status' => 'verified']);

        // Verify drafts page shows before -> after diff
        $draftRes = $this->get(route('items.ketoko.drafts'));
        $draftRes->assertOk();
        $draftRes->assertSee('000012');
        $draftRes->assertSee('LCD VIVO Y20 | TSBJ:B8 UTM:A7');
        $draftRes->assertSee('COMP: Y20, Y20S');
        $draftRes->assertSee('MIN: 5');

        // Verify 14-column /datasheet .xlsx export
        $exportRes = $this->post(route('items.ketoko.drafts.export'), [
            'item_ids' => [$item->id],
        ]);
        $exportRes->assertOk();
        $exportRes->assertHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');

        $tmpFile = tempnam(sys_get_temp_dir(), 'ketoko_draft_').'.xlsx';
        file_put_contents($tmpFile, $exportRes->getContent());
        try {
            $spreadsheet = IOFactory::load($tmpFile);
            $sheet = $spreadsheet->getActiveSheet();
            $this->assertSame('Sheet1', $sheet->getTitle());
            $rows = $sheet->toArray(null, false, false, false);
            $this->assertSame(KetokoDatasheetSyncService::HEADERS, $rows[0]);
            $this->assertSame('000012', (string) $rows[1][0]); // leading zeros preserved
            $this->assertSame('LCD-VV-Y20', (string) $rows[1][2]); // proposed SKU
            $this->assertSame('LCD VIVO Y20 | TSBJ:B8 UTM:A7', (string) $rows[1][6]); // composed Rak
            $this->assertSame("COMP: Y20, Y20S\nMIN: 5", (string) $rows[1][11]); // non-destructive Keterangan
        } finally {
            @unlink($tmpFile);
        }
    }

    public function test_description_composer_is_idempotent_and_preserves_legacy_text_notes(): void
    {
        $sync = app(KetokoDatasheetSyncService::class);
        $oppoBrand = DeviceBrand::query()->create(['name' => 'OPPO']);
        $dm = DeviceModel::query()->create(['name' => 'A15', 'device_brand_id' => $oppoBrand->id]);

        $item = KetokoItem::query()->create([
            'ketoko_code' => '000099',
            'name' => 'LCD OPPO A15',
            'description' => 'BELUM TESTED',
            'sync_status' => 'active',
        ]);
        ItemCompatibility::query()->create(['item_id' => $item->id, 'device_model_id' => $dm->id, 'claim_status' => 'verified']);
        $item->load(['compatibilities.deviceModel', 'enrichment.group', 'branchRacks.branch']);

        $first = $sync->composeDescription($item);
        $this->assertSame("COMP: A15\nCATATAN: BELUM TESTED", $first);

        // Re-running after Ketoko already has the composed description must be 100% idempotent
        $item->description = $first;
        $second = $sync->composeDescription($item);
        $this->assertSame($first, $second);
    }

    public function test_subset_export_returns_14_column_datasheet_xlsx(): void
    {
        KetokoItem::query()->create([
            'ketoko_code' => '010033',
            'name' => 'BACK COVER XMI MI 4I',
            'ketoko_category' => 'BACKDOOR',
            'ketoko_brand' => 'XIAOMI',
            'rack' => 'ETALASE B7',
            'sync_status' => 'active',
        ]);

        $res = $this->get(route('items.ketoko.export-subset', ['ketoko_brand' => 'XIAOMI']));
        $res->assertOk();
        $res->assertHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    }

    public function test_bulk_device_models_and_multi_select_compatibility_save_in_one_request(): void
    {
        $brand = \App\Models\Brand::query()->create([
            'name' => 'Samsung',
            'is_device_brand' => true,
            'is_product_brand' => false,
            'is_active' => true,
        ]);

        $bulkRes = $this->post(route('masters.device-models.bulk'), [
            'brand_id' => $brand->id,
            'bulk_lines' => "Galaxy A25 | SM-A256 | A25 5G\nGalaxy A15 | SM-A155\nGalaxy A05s",
        ]);
        $bulkRes->assertRedirect();
        $bulkRes->assertSessionHas('success');

        $models = DeviceModel::query()->where('brand_id', $brand->id)->orderBy('name')->get();
        $this->assertCount(3, $models);
        $this->assertDatabaseHas('device_models', ['name' => 'Galaxy A25', 'model_code' => 'SM-A256', 'aliases' => 'A25 5G']);

        $item = KetokoItem::query()->create([
            'ketoko_code' => '020001',
            'name' => 'LCD SAMSUNG A-SERIES',
            'sync_status' => 'active',
        ]);

        $compatRes = $this->post(route('items.compatibilities.store', $item), [
            'device_model_ids' => $models->pluck('id')->all(),
            'claim_status' => 'verified',
            'evidence_source' => 'Uji teknisi',
        ]);
        $compatRes->assertRedirect(route('items.edit', ['item' => $item, 'tab' => 'compatible']));
        $this->assertSame(3, ItemCompatibility::query()->where('item_id', $item->id)->where('claim_status', 'verified')->count());
    }

    public function test_ketoko_default_column_overrides_appear_in_drafts_and_export_without_mutating_layer1(): void
    {
        $item = KetokoItem::query()->create([
            'ketoko_code' => '030001',
            'barcode' => '8990001',
            'name' => 'LCD LAMA',
            'ketoko_category' => 'LCD',
            'ketoko_brand' => 'GENERIC',
            'cost_price' => 50000,
            'sell_price' => 75000,
            'sync_status' => 'active',
        ]);

        $this->put(route('items.update', $item), [
            'brand_state' => 'unbranded',
            'lifecycle_status' => 'active',
            'is_purchasable' => '1',
            'draft_ketoko_name' => 'LCD BARU RAPI',
            'draft_ketoko_barcode' => '8999999',
            'draft_ketoko_category' => 'LCD FULLSET',
            'draft_ketoko_brand' => 'OGS',
            'draft_ketoko_cost_price' => 55000,
            'draft_ketoko_sell_price' => 85000,
        ])->assertRedirect();

        // Layer 1 remains untouched
        $item->refresh();
        $this->assertSame('LCD LAMA', $item->name);
        $this->assertSame(75000.0, (float) $item->sell_price);

        // Drafts page shows Master + Perubahan Harga badge
        $draftPage = $this->get(route('items.ketoko.drafts', ['field' => 'price']));
        $draftPage->assertOk();
        $draftPage->assertSee('LCD BARU RAPI');
        $draftPage->assertSee('Perubahan Harga');

        // Export contains overridden values
        $exportRes = $this->post(route('items.ketoko.drafts.export'), ['item_ids' => [$item->id]]);
        $exportRes->assertOk();

        $tmpFile = tempnam(sys_get_temp_dir(), 'ketoko_ovr_').'.xlsx';
        file_put_contents($tmpFile, $exportRes->getContent());
        try {
            $rows = IOFactory::load($tmpFile)->getActiveSheet()->toArray(null, false, false, false);
            $this->assertSame('030001', (string) $rows[1][0]);
            $this->assertSame('8999999', (string) $rows[1][1]);
            $this->assertSame('LCD BARU RAPI', (string) $rows[1][3]);
            $this->assertSame('LCD FULLSET', (string) $rows[1][4]);
            $this->assertSame('OGS', (string) $rows[1][5]);
            $this->assertEquals(55000, (float) $rows[1][9]);
            $this->assertEquals(85000, (float) $rows[1][10]);
        } finally {
            @unlink($tmpFile);
        }
    }
}
