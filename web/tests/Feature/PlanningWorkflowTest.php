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
        $this->get('/planning?tab=non_group')->assertOk()->assertSee('Tanpa Group (Perlu Review)')->assertSee('Lem B7000 50ml');

        $group = ProductGroup::query()->where('name', 'LCD Vivo Y21/Y22')->firstOrFail();
        $this->get("/planning/groups/{$group->id}?branches[]=UTM&period=30")
            ->assertOk()
            ->assertSee('Perbandingan SKU Anggota')
            ->assertSee('Isi Semua Qty Otomatis');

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
}
