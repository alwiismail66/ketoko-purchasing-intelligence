<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\KetokoImportBatch;
use App\Models\KetokoItem;
use App\Models\PlanningCartItem;
use App\Services\Purchasing\PlanningCalculatorService;
use Database\Seeders\SimulationDataSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class KetokoCsvImportTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('import_archives');
        $this->seed(SimulationDataSeeder::class);
    }

    public function test_imports_page_renders_successfully(): void
    {
        $this->get('/imports')
            ->assertOk()
            ->assertSee('Impor Stok Mutasi')
            ->assertSee('Upload Laporan Mutasi Item (.csv)');

        $this->get('/imports?tab=sales')
            ->assertOk()
            ->assertSee('Impor Penjualan Cabang')
            ->assertSee('Upload Penjualan Per Item');

        $this->get('/imports?tab=datasheet')
            ->assertOk()
            ->assertSee('Impor Datasheet Item Ketoko')
            ->assertSee('Upload Datasheet Item Ketoko (.xlsx)');

        $this->get('/imports?tab=history')
            ->assertOk()
            ->assertSee('Riwayat & Backup Impor');
    }

    public function test_mutasi_import_updates_layer_1_preserves_layer_2_and_flags_missing_items(): void
    {
        // Before import: LCD-001 belongs to Group A, and LCD-IPX-01 is in active Cart.
        $ogsBefore = KetokoItem::query()->with('enrichment')->where('ketoko_code', 'LCD-001')->firstOrFail();
        $originalGroupId = $ogsBefore->enrichment->product_group_id;
        $activeCartBefore = PlanningCartItem::query()->where('status', 'active')->count();

        // Upload Stimulsoft Data-Only mutasi CSV containing LCD-001 (new stock 12), NEW-SKU-99,
        // and intentionally omitting LCD-003 so it must be flagged as missing_review (NOT deleted).
        $csvContent = implode("\n", [
            'Text1,Text2,Text10,Text11,Text19,Text8,Text33,Text37,Text34,Text36,Text32,Text35',
            'LCD-001,LCD Vivo Y21/Y22 OGS,UTM,PCS,0,0,0,0,0,0,12,1440000',
            'NEW-SKU-99,LCD Samsung A55 Baru,UTM,PCS,0,0,0,0,0,0,5,1250000',
        ]);

        $file = UploadedFile::fake()->createWithContent('mutasi_item.csv', $csvContent);

        $this->post('/imports/mutasi', ['csv_file' => $file, 'confirm_high_missing' => '1'])
            ->assertRedirect()
            ->assertSessionHas('success');

        // 1. Layer 2 enrichment & active Cart MUST remain intact!
        $ogsAfter = KetokoItem::query()->with('enrichment')->where('ketoko_code', 'LCD-001')->firstOrFail();
        $this->assertSame($originalGroupId, $ogsAfter->enrichment->product_group_id);
        $this->assertSame('active', $ogsAfter->sync_status);
        $this->assertSame($activeCartBefore, PlanningCartItem::query()->where('status', 'active')->count());

        // 2. New item imported cleanly into Layer 1
        $newItem = KetokoItem::query()->where('ketoko_code', 'NEW-SKU-99')->first();
        $this->assertNotNull($newItem);
        $this->assertSame('active', $newItem->sync_status);

        // 3. Omitted item flagged missing_review (NEVER deleted)
        $omitted = KetokoItem::query()->where('ketoko_code', 'LCD-003')->first();
        $this->assertNotNull($omitted);
        $this->assertSame('missing_review', $omitted->sync_status);

        // 4. Stock snapshot reflected in calculator (UTM LCD-001 stock = 12)
        $calc = app(PlanningCalculatorService::class)->calculate(['UTM'], 30);
        $groupA = collect($calc['groups'])->firstWhere('name', 'LCD Vivo Y21/Y22');
        $ogsRow = collect($groupA['skus'])->firstWhere('ketoko_code', 'LCD-001');
        $this->assertSame(12, $ogsRow['stock_qty']);
    }

    public function test_per_branch_sales_import_keeps_branches_independent(): void
    {
        $utm = Branch::query()->where('code', 'UTM')->firstOrFail();
        $tsbj = Branch::query()->where('code', 'TSBJ')->firstOrFail();

        $csvUtm = implode("\n", [
            'Text20,Text31,Text24,Text6,Text10,Text29,Text35',
            'LCD-001,LCD Vivo Y21/Y22 OGS,LCD,OGS,30,PCS,4500000',
        ]);
        $csvTsbj = implode("\n", [
            'Text20,Text31,Text24,Text6,Text10,Text29,Text35',
            'LCD-001,LCD Vivo Y21/Y22 OGS,LCD,OGS,6,PCS,900000',
        ]);

        $this->post('/imports/sales', [
            'branch_id' => $utm->id,
            'period_start' => '2026-11-01',
            'period_end' => '2026-11-30',
            'csv_file' => UploadedFile::fake()->createWithContent('sales_utm.csv', $csvUtm),
        ])->assertRedirect()->assertSessionHas('success');

        $this->post('/imports/sales', [
            'branch_id' => $tsbj->id,
            'period_start' => '2026-11-01',
            'period_end' => '2026-11-30',
            'csv_file' => UploadedFile::fake()->createWithContent('sales_tsbj.csv', $csvTsbj),
        ])->assertRedirect()->assertSessionHas('success');

        $calc = app(PlanningCalculatorService::class);

        $utmRes = $calc->calculate(['UTM'], 30);
        $utmOgs = collect(collect($utmRes['groups'])->firstWhere('name', 'LCD Vivo Y21/Y22')['skus'])
            ->firstWhere('ketoko_code', 'LCD-001');
        $this->assertSame(30, $utmOgs['sold_qty']);

        $tsbjRes = $calc->calculate(['TSBJ'], 30);
        $tsbjOgs = collect(collect($tsbjRes['groups'])->firstWhere('name', 'LCD Vivo Y21/Y22')['skus'])
            ->firstWhere('ketoko_code', 'LCD-001');
        $this->assertSame(6, $tsbjOgs['sold_qty']);
    }

    public function test_sha256_duplicate_guard_archive_download_and_rollback(): void
    {
        $csvContent = implode("\n", [
            'Text1,Text2,Text10,Text11,Text19,Text8,Text33,Text37,Text34,Text36,Text32,Text35',
            'LCD-001,LCD Vivo Y21/Y22 OGS,UTM,PCS,0,0,0,0,0,0,25,3000000',
        ]);

        // 1. First upload succeeds and archives compressed .csv.gz with SHA-256
        $this->post('/imports/mutasi', [
            'csv_file' => UploadedFile::fake()->createWithContent('mutasi_batch1.csv', $csvContent),
            'notes' => 'Batch pertama',
            'confirm_high_missing' => '1',
        ])->assertRedirect()->assertSessionHas('success');

        $batch = KetokoImportBatch::query()
            ->where('import_type', 'mutasi_stock')
            ->where('original_filename', 'mutasi_batch1.csv')
            ->latest('id')
            ->firstOrFail();

        $this->assertSame(hash('sha256', $csvContent), $batch->file_sha256);
        $this->assertTrue($batch->hasArchive());
        Storage::disk('import_archives')->assertExists($batch->archive_path);

        // 2. Download original CSV from private archive returns exact content
        $download = $this->get(route('imports.batches.download', $batch));
        $download->assertOk();
        $this->assertSame($csvContent, $download->getContent());

        // 3. Uploading identical content again is blocked by SHA-256 duplicate guard
        $this->post('/imports/mutasi', [
            'csv_file' => UploadedFile::fake()->createWithContent('mutasi_renamed.csv', $csvContent),
        ])->assertRedirect()->assertSessionHasErrors('mutasi_csv');

        // 4. Forcing duplicate explicitly succeeds
        $this->post('/imports/mutasi', [
            'csv_file' => UploadedFile::fake()->createWithContent('mutasi_forced.csv', $csvContent),
            'force_duplicate' => '1',
            'confirm_high_missing' => '1',
        ])->assertRedirect()->assertSessionHas('success');

        // 5. Rollback latest batch & first batch reverts calculator stock cleanly and restores missing_review items
        $forcedBatch = KetokoImportBatch::query()->latest('id')->firstOrFail();
        $this->post(route('imports.batches.rollback', $forcedBatch))
            ->assertRedirect()
            ->assertSessionHas('success');
        $this->post(route('imports.batches.rollback', $batch))
            ->assertRedirect()
            ->assertSessionHas('success');

        $this->assertSame('rolled_back', $batch->fresh()->status);
        $this->assertSame('active', KetokoItem::query()->where('ketoko_code', 'LCD-003')->value('sync_status'));
    }

    public function test_sales_sha256_detects_identical_file_uploaded_to_different_branch(): void
    {
        $utm = Branch::query()->where('code', 'UTM')->firstOrFail();
        $tsbj = Branch::query()->where('code', 'TSBJ')->firstOrFail();

        $csvSame = implode("\n", [
            'Text20,Text31,Text24,Text6,Text10,Text29,Text35',
            'LCD-001,LCD Vivo Y21/Y22 OGS,LCD,OGS,18,PCS,2700000',
        ]);

        // Upload to UTM succeeds
        $this->post('/imports/sales', [
            'branch_id' => $utm->id,
            'period_start' => '2026-11-01',
            'period_end' => '2026-11-30',
            'csv_file' => UploadedFile::fake()->createWithContent('sales_utm.csv', $csvSame),
        ])->assertRedirect()->assertSessionHas('success');

        // Accidentally uploading the exact same file to TSBJ is caught!
        $this->post('/imports/sales', [
            'branch_id' => $tsbj->id,
            'period_start' => '2026-11-01',
            'period_end' => '2026-11-30',
            'csv_file' => UploadedFile::fake()->createWithContent('sales_tsbj_oops.csv', $csvSame),
        ])->assertRedirect()->assertSessionHasErrors('sales_csv');
    }

    public function test_high_missing_review_guard_blocks_accidental_partial_mutasi_export(): void
    {
        // Seed 12 extra active items so total active >= 10
        for ($i = 1; $i <= 12; $i++) {
            KetokoItem::query()->create([
                'ketoko_code' => sprintf('EXTRA-%03d', $i),
                'name' => "Extra Item {$i}",
                'unit' => 'PCS',
                'sync_status' => 'active',
            ]);
        }

        // Partial CSV containing only 1 item (>30% would become missing_review)
        $partialCsv = implode("\n", [
            'Text1,Text2,Text10,Text11,Text19,Text8,Text33,Text37,Text34,Text36,Text32,Text35',
            'LCD-001,LCD Vivo Y21/Y22 OGS,UTM,PCS,0,0,0,0,0,0,10,1200000',
        ]);

        // Blocked without explicit confirmation
        $this->post('/imports/mutasi', [
            'csv_file' => UploadedFile::fake()->createWithContent('partial.csv', $partialCsv),
        ])->assertRedirect()->assertSessionHasErrors('mutasi_csv');

        // Allowed when explicitly confirmed
        $this->post('/imports/mutasi', [
            'csv_file' => UploadedFile::fake()->createWithContent('partial.csv', $partialCsv),
            'confirm_high_missing' => '1',
        ])->assertRedirect()->assertSessionHas('success');
    }
}
