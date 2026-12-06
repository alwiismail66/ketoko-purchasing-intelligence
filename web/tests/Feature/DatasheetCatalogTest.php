<?php

namespace Tests\Feature;

use App\Models\ItemEnrichment;
use App\Models\KetokoItem;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;
use Tests\TestCase;

class DatasheetCatalogTest extends TestCase
{
    use RefreshDatabase;

    private function createDatasheetUpload(array $rows, string $filename = 'datasheet.xlsx'): UploadedFile
    {
        $spreadsheet = new Spreadsheet();
        $sheet = $spreadsheet->getActiveSheet();
        $sheet->setTitle('Sheet1');
        $sheet->fromArray([
            'KodeItem', 'Barcode', 'SKU', 'NamaItem', 'Jenis', 'Merek',
            'Rak', 'TipeItem', 'Satuan', 'HargaPokok', 'HargaJual',
            'Keterangan', 'Poin', 'KomisiSales',
        ], null, 'A1');
        $sheet->fromArray($rows, null, 'A2');

        $tmpPath = tempnam(sys_get_temp_dir(), 'ds_').'.xlsx';
        (new Xlsx($spreadsheet))->save($tmpPath);

        return new UploadedFile(
            $tmpPath,
            $filename,
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            null,
            true
        );
    }

    public function test_datasheet_import_updates_layer1_without_overwriting_layer2_enrichment(): void
    {
        $existing = KetokoItem::query()->create([
            'ketoko_code' => 'IT0001',
            'name' => 'Nama Lama Ketoko',
            'unit' => 'PCS',
            'sync_status' => 'active',
        ]);
        ItemEnrichment::query()->create([
            'item_id' => $existing->id,
            'display_name' => 'LCD iPhone 11 Incell',
            'full_name' => 'LCD iPhone 11 Incell Hitam',
            'brand_state' => 'unbranded',
        ]);

        $upload = $this->createDatasheetUpload([
            ['IT0001', '8990001', 'SKU-01', 'Nama Baru Ketoko', 'LCD', 'ORI', 'GRP-IP11 | R01', 'INV', 'PCS', 120000, 185000, 'COMPAT: iPhone 11 / XR', 0, 0],
            ['IT0002', '8990002', 'SKU-02', 'Baterai A54', 'BTR', 'VIKING', 'GRP-A54 | R02', 'INV', 'PCS', 45000, 85000, 'COMPAT: Samsung A54', 1, 2],
        ]);

        $res = $this->post(route('imports.datasheet'), [
            'datasheet_file' => $upload,
            'notes' => 'Uji Datasheet Fase 1',
        ]);

        $res->assertRedirect(route('imports.index', ['tab' => 'datasheet']));
        $res->assertSessionHas('success');

        $existing->refresh();
        $this->assertSame('Nama Baru Ketoko', $existing->name);
        $this->assertSame('8990001', $existing->barcode);
        $this->assertSame('SKU-01', $existing->sku);
        $this->assertSame('GRP-IP11 | R01', $existing->rack);
        $this->assertSame('COMPAT: iPhone 11 / XR', $existing->description);
        $this->assertNotNull($existing->last_datasheet_synced_at);

        // Layer 2 local enrichment MUST remain untouched
        $this->assertSame('LCD iPhone 11 Incell', $existing->enrichment->display_name);
        $this->assertSame('LCD iPhone 11 Incell Hitam', $existing->enrichment->full_name);

        // New item inserted cleanly
        $this->assertDatabaseHas('ketoko_items', [
            'ketoko_code' => 'IT0002',
            'sku' => 'SKU-02',
            'rack' => 'GRP-A54 | R02',
        ]);
    }

    public function test_ketoko_catalog_page_supports_cross_column_search_and_quality_filters(): void
    {
        KetokoItem::query()->create([
            'ketoko_code' => 'IT0010',
            'barcode' => '8991010',
            'sku' => 'SKU-IP13',
            'name' => 'LCD iPhone 13',
            'unit' => 'PCS',
            'ketoko_category' => 'LCD',
            'ketoko_brand' => 'GX',
            'rack' => 'GRP-IP13 | R03',
            'item_type' => 'INV',
            'cost_price' => 250000,
            'sell_price' => 350000,
            'description' => 'COMPAT: iPhone 13 Pro',
            'sync_status' => 'active',
        ]);
        KetokoItem::query()->create([
            'ketoko_code' => 'IT0011',
            'name' => 'Kabel Data Tanpa Rak',
            'unit' => 'PCS',
            'sync_status' => 'active',
        ]);

        $this->get(route('items.ketoko'))
            ->assertOk()
            ->assertSee('Katalog Ketoko')
            ->assertSee('IT0010')
            ->assertSee('GRP-IP13 | R03');

        // Cross-column search finds description substring
        $this->get(route('items.ketoko', ['q' => 'iPhone 13 Pro']))
            ->assertOk()
            ->assertSee('IT0010')
            ->assertDontSee('IT0011');

        // Quality filter finds items missing rack
        $this->get(route('items.ketoko', ['quality' => 'no_rack']))
            ->assertOk()
            ->assertSee('IT0011')
            ->assertDontSee('IT0010');
    }
}
