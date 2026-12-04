<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\KetokoItem;
use App\Models\PlanningCartItem;
use App\Services\Purchasing\PlanningCalculatorService;
use Database\Seeders\SimulationDataSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Tests\TestCase;

class KetokoCsvImportTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(SimulationDataSeeder::class);
    }

    public function test_imports_page_renders_successfully(): void
    {
        $this->get('/imports')
            ->assertOk()
            ->assertSee('Impor Data Ketoko (1 Arah)')
            ->assertSee('Proteksi 2 Lapis Aktif');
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

        $this->post('/imports/mutasi', ['csv_file' => $file])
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
}
