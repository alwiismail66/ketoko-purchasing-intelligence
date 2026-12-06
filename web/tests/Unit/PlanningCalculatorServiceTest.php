<?php

namespace Tests\Unit;

use App\Models\Branch;
use App\Models\KetokoItem;
use App\Models\PlanningCartItem;
use App\Models\PlanningCartSession;
use App\Models\ProductGroup;
use App\Services\Purchasing\PlanningCalculatorService;
use Database\Seeders\SimulationDataSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PlanningCalculatorServiceTest extends TestCase
{
    use RefreshDatabase;

    private PlanningCalculatorService $calculator;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(SimulationDataSeeder::class);
        $this->calculator = app(PlanningCalculatorService::class);
    }

    public function test_oracle_1_directed_substitution_covers_target_from_same_branch_surplus(): void
    {
        // At UTM: Group A has stock 7 (min 5 -> surplus 2); Group B has stock 0 (min 1)
        // Approved A -> B must cover 1 unit for B without modifying B physical stock.
        $result = $this->calculator->calculate(['UTM'], 30);

        $groupA = collect($result['groups'])->firstWhere('name', 'LCD Vivo Y21/Y22');
        $groupB = collect($result['groups'])->firstWhere('name', 'LCD Vivo Y22');

        $this->assertNotNull($groupA);
        $this->assertNotNull($groupB);

        $this->assertSame(7, $groupA['stock_qty']);
        $this->assertSame(5, $groupA['min_stock']);
        $this->assertSame(0, $groupA['masih_kurang']);

        // Group B physical stock stays 0, substitution covers 1, Masih Kurang = 0, Priority = Monitor
        $this->assertSame(0, $groupB['stock_qty']);
        $this->assertSame(1, $groupB['min_stock']);
        $this->assertSame(1, $groupB['substitution_coverage']);
        $this->assertSame(0, $groupB['masih_kurang']);
        $this->assertSame('Monitor', $groupB['priority']);
    }

    public function test_oracle_2_group_first_flags_imbalance_without_forcing_purchase(): void
    {
        // At TSBS: Group A has OGS=0 (target 3), LF=5 (target 2) -> total stock 5 == min 5.
        // Group-first: Masih Kurang = 0, Auto Qty = 0, composition imbalance = true.
        $result = $this->calculator->calculate(['TSBS'], 30);
        $groupA = collect($result['groups'])->firstWhere('name', 'LCD Vivo Y21/Y22');

        $this->assertSame(5, $groupA['stock_qty']);
        $this->assertSame(5, $groupA['min_stock']);
        $this->assertSame(0, $groupA['masih_kurang']);
        $this->assertTrue($groupA['has_composition_imbalance']);

        $ogs = collect($groupA['skus'])->firstWhere('ketoko_code', 'LCD-001');
        $this->assertSame(0, $ogs['auto_qty']);
    }

    public function test_oracle_3_group_first_caps_sku_auto_qty_to_group_gap(): void
    {
        // At TSBJ: Group A has OGS=0 (target 3), LF=4 (target 2) -> total stock 4, min 5 -> gap 1.
        // OGS shortage is 3, but Auto Qty must be capped to Group gap = 1.
        $result = $this->calculator->calculate(['TSBJ'], 30);
        $groupA = collect($result['groups'])->firstWhere('name', 'LCD Vivo Y21/Y22');

        $this->assertSame(4, $groupA['stock_qty']);
        $this->assertSame(5, $groupA['min_stock']);
        $this->assertSame(1, $groupA['masih_kurang']);

        $ogs = collect($groupA['skus'])->firstWhere('ketoko_code', 'LCD-001');
        $lf = collect($groupA['skus'])->firstWhere('ketoko_code', 'LCD-002');
        $this->assertSame(1, $ogs['auto_qty']);
        $this->assertSame(0, $lf['auto_qty']);
    }

    public function test_oracle_4_cross_group_cart_item_attributes_exclusively_to_need_group(): void
    {
        // At TSBJ: Group A has gap 1 (stock 4, min 5); Group B has gap 3 (stock 0, min 3).
        // Add cross-group Cart: fulfilling item OGS (belongs to A) qty 3 for need_group B.
        // Expected: B Masih Kurang becomes 0 (Monitor), while A Masih Kurang remains 1 (NOT reduced!).
        $groupB = ProductGroup::query()->where('name', 'LCD Vivo Y22')->firstOrFail();
        $ogsItem = KetokoItem::query()->where('ketoko_code', 'LCD-001')->firstOrFail();
        $session = PlanningCartSession::query()->where('status', 'active')->firstOrFail();

        PlanningCartItem::query()->create([
            'session_id' => $session->id,
            'need_group_id' => $groupB->id,
            'fulfilling_item_id' => $ogsItem->id,
            'is_cross_group' => true,
            'qty_final' => 3,
            'auto_qty_at_add' => 3,
            'analysis_period_days' => 30,
            'analysis_basis_json' => [
                'branch_contributions' => ['TSBJ' => 3],
            ],
            'status' => 'active',
        ]);

        $result = $this->calculator->calculate(['TSBJ'], 30);
        $groupA = collect($result['groups'])->firstWhere('name', 'LCD Vivo Y21/Y22');
        $groupBRes = collect($result['groups'])->firstWhere('name', 'LCD Vivo Y22');

        $this->assertSame(1, $groupA['masih_kurang'], 'Cross-group Cart for B must NOT reduce Group A gap');
        $this->assertSame(0, $groupA['cart_qty']);

        $this->assertSame(3, $groupBRes['cart_qty']);
        $this->assertSame(0, $groupBRes['masih_kurang']);
        // PRI-01: Stock 0 + Cart 3 -> Masih Kurang = 0, but risk Priority stays P1 (Cart is not guaranteed stock!)
        $this->assertSame('P1', $groupBRes['priority']);
    }

    public function test_manual_mode_uses_largest_remainder_rounding_preserving_group_target(): void
    {
        // At UTM: Group D (Baterai BM47) manual min = 5, sales 10/6/4 (50%/30%/20%) -> exact 2.5/1.5/1.0 -> 3/1/1
        $result = $this->calculator->calculate(['UTM'], 30);
        $groupD = collect($result['groups'])->firstWhere('name', 'Baterai Xiaomi BM47');

        $this->assertSame(5, $groupD['min_stock']);

        $skus = collect($groupD['skus'])->keyBy('ketoko_code');
        $this->assertSame(3, $skus['BAT-BM47-01']['target_sku']);
        $this->assertSame(1, $skus['BAT-BM47-02']['target_sku']);
        $this->assertSame(1, $skus['BAT-BM47-03']['target_sku']);
        $this->assertSame(5, $skus->sum('target_sku'));
    }

    public function test_multi_branch_does_not_net_surplus_across_different_branches(): void
    {
        // UTM has Group A surplus 2 (covers UTM B=1); TSBJ has Group B gap 3 and A has no surplus.
        // Selecting UTM + TSBJ together must NOT let UTM's remaining surplus cover TSBJ's B!
        $result = $this->calculator->calculate(['UTM', 'TSBJ'], 30);
        $groupB = collect($result['groups'])->firstWhere('name', 'LCD Vivo Y22');

        $this->assertSame(1, $groupB['substitution_coverage'], 'Only UTM surplus may cover UTM need');
        $this->assertSame(3, $groupB['masih_kurang'], 'TSBJ need of 3 remains uncovered');
    }

    public function test_unknown_price_remains_null_not_zero(): void
    {
        $result = $this->calculator->calculate(['UTM'], 30);
        $lem = collect($result['non_group_items'])->firstWhere('ketoko_code', 'LEM-B7000-50');

        $this->assertNotNull($lem);
        $this->assertNull($lem['unit_price']);
        $this->assertSame('UNKNOWN', $lem['price_source']);
    }

    public function test_v08_multi_branch_priority_takes_highest_risk_across_branches(): void
    {
        // UTM Group B is Monitor (covered by A surplus), while TSBJ Group B has stock 0 & gap 3 (P1).
        // PRI-01: Combined multi-branch priority MUST be P1 (highest risk), never downgraded!
        $result = $this->calculator->calculate(['UTM', 'TSBJ'], 30);
        $groupB = collect($result['groups'])->firstWhere('name', 'LCD Vivo Y22');
        $this->assertSame('P1', $groupB['priority']);
    }

    public function test_v08_non_group_supports_manual_mode_per_branch_and_supplier_lead_time(): void
    {
        $utm = Branch::query()->where('code', 'UTM')->firstOrFail();
        $lem = KetokoItem::query()->where('ketoko_code', 'LEM-B7000-50')->firstOrFail();

        // Set Manual Min = 12 for LEM at UTM (NGR-02)
        \App\Models\ItemBranchConfig::query()->updateOrCreate(
            ['item_id' => $lem->id, 'branch_id' => $utm->id],
            ['min_stock_mode' => 'manual', 'manual_min_stock' => 12]
        );

        $res = $this->calculator->calculate(['UTM'], 30);
        $lemRow = $res['non_group_by_id'][$lem->id] ?? null;
        $this->assertNotNull($lemRow);
        $this->assertSame(12, $lemRow['min_stock']);
        $this->assertSame('manual', $lemRow['min_stock_mode']);

        // Test 5-tier Lead Time fallback (LT-01/02): Reference Product-Supplier overrides Global
        $supplier = \App\Models\Supplier::query()->create(['name' => 'Sup Cepat', 'default_lead_time_days' => 5, 'is_active' => true]);
        \App\Models\ItemSupplier::query()->create([
            'item_id' => $lem->id,
            'supplier_id' => $supplier->id,
            'lead_time_days' => 2,
            'is_reference' => true,
        ]);

        $res2 = $this->calculator->calculate(['UTM'], 30);
        $lemRow2 = $res2['non_group_by_id'][$lem->id];
        $this->assertSame(2, $lemRow2['lead_time_days']);
        $this->assertStringContainsString('Produk–Supplier', $lemRow2['lead_time_source']);
    }
}
