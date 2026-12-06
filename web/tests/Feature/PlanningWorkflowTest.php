<?php

namespace Tests\Feature;

use App\Models\KetokoItem;
use App\Models\ProductGroup;
use Database\Seeders\SimulationDataSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PlanningWorkflowTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(SimulationDataSeeder::class);
    }

    public function test_planning_pages_and_cart_render_successfully(): void
    {
        $this->get('/planning')->assertOk()->assertSee('Rencana Pembelian Produk')->assertSee('LCD Vivo Y21/Y22');
        $this->get('/planning?tab=non_group')->assertOk()->assertSee('SKU Non-Group')->assertSee('Lem B7000 50ml');

        $group = ProductGroup::query()->where('name', 'LCD Vivo Y21/Y22')->firstOrFail();
        $this->get("/planning/groups/{$group->id}?branches[]=UTM&period=30")
            ->assertOk()
            ->assertSee('Perbandingan SKU Anggota')
            ->assertSee('Isi Semua Qty Otomatis')
            ->assertSee('Dasar Hitungan');

        $lem = KetokoItem::query()->where('ketoko_code', 'LEM-B7000-50')->firstOrFail();
        $this->get("/planning/items/{$lem->id}?branches[]=UTM&period=30")
            ->assertOk()
            ->assertSee('Kebutuhan SKU Mandiri (Non-Group)')
            ->assertSee('Dasar Hitungan');

        $this->get('/planning/cart')->assertOk()->assertSee('Daftar Rencana Pembelian (Cart)');
    }

    public function test_add_to_cart_returns_duplicate_reconciliation_when_sku_exists(): void
    {
        $groupC = ProductGroup::query()->where('name', 'LCD iPhone X INCELL')->firstOrFail();
        $item = KetokoItem::query()->where('ketoko_code', 'LCD-IPX-01')->firstOrFail();

        // Already seeded in active Cart for Group C at UTM with qty 2
        $res = $this->postJson('/planning/cart/items', [
            'fulfilling_item_id' => $item->id,
            'need_group_id' => $groupC->id,
            'qty' => 3,
            'branches' => ['UTM'],
            'period_days' => 30,
        ]);

        $res->assertStatus(409)
            ->assertJson([
                'status' => 'duplicate',
                'existing_qty' => 2,
                'proposed_qty' => 3,
                'combined_qty' => 5,
            ])
            ->assertJsonStructure([
                'existing_branch_summary',
                'proposed_branch_summary',
                'combined_branch_summary',
            ]);

        // Explicit "add" action succeeds and updates qty to 5
        $this->postJson('/planning/cart/items', [
            'fulfilling_item_id' => $item->id,
            'need_group_id' => $groupC->id,
            'qty' => 3,
            'branches' => ['UTM'],
            'period_days' => 30,
            'duplicate_action' => 'add',
        ])->assertOk()->assertJson(['status' => 'ok', 'qty_final' => 5]);
    }

    public function test_add_to_cart_returns_stale_warning_without_overwriting_user_qty(): void
    {
        $groupA = ProductGroup::query()->where('name', 'LCD Vivo Y21/Y22')->firstOrFail();
        $ogs = KetokoItem::query()->where('ketoko_code', 'LCD-001')->firstOrFail();

        // At TSBJ, actual Auto Qty for OGS is 1. Simulate stale client expecting 5.
        $res = $this->postJson('/planning/cart/items', [
            'fulfilling_item_id' => $ogs->id,
            'need_group_id' => $groupA->id,
            'qty' => 5,
            'branches' => ['TSBJ'],
            'period_days' => 30,
            'expected_auto_qty' => 5,
        ]);

        $res->assertStatus(409)
            ->assertJson([
                'status' => 'stale',
                'previous_auto_qty' => 5,
                'current_auto_qty' => 1,
                'user_qty' => 5,
            ]);
    }

    public function test_reactivating_cart_item_from_closed_session_moves_it_into_active_session(): void
    {
        $session = \App\Models\PlanningCartSession::query()->where('status', 'active')->firstOrFail();
        $cartItem = \App\Models\PlanningCartItem::query()->where('session_id', $session->id)->firstOrFail();

        // Close entire session
        $this->post(route('planning.cart.session-status', $session), ['status' => 'completed'])
            ->assertRedirect();
        $this->assertSame('completed', $session->fresh()->status);

        // Reactivate the closed item -> MUST create/join an ACTIVE session so it re-enters Pipeline!
        $this->patch(route('planning.cart.update-status', $cartItem), ['status' => 'active'])
            ->assertRedirect()
            ->assertSessionHas('success');

        $cartItem->refresh();
        $this->assertSame('active', $cartItem->status);
        $this->assertSame('active', $cartItem->session->status);
    }

    public function test_excel_export_contains_full_name_and_sum_total_formulas(): void
    {
        $service = app(\App\Services\Export\CartExcelExportService::class);
        $file = $service->generateTempFile('active');

        $spreadsheet = \PhpOffice\PhpSpreadsheet\IOFactory::load($file['path']);
        $sheet1 = $spreadsheet->getSheet(0);
        $sheet2 = $spreadsheet->getSheet(1);

        $this->assertSame('Nama Lengkap (Full Name)', $sheet1->getCell('E1')->getValue());
        $lastRow1 = $sheet1->getHighestRow();
        $this->assertSame('TOTAL', $sheet1->getCell("I{$lastRow1}")->getValue());
        $this->assertStringStartsWith('=SUM(', (string) $sheet1->getCell("J{$lastRow1}")->getValue());

        $lastRow2 = $sheet2->getHighestRow();
        $this->assertSame('TOTAL', $sheet2->getCell("E{$lastRow2}")->getValue());
        $this->assertStringStartsWith('=SUM(', (string) $sheet2->getCell("F{$lastRow2}")->getValue());

        @unlink($file['path']);
    }
}
