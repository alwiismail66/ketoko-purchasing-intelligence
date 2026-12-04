<?php

namespace Tests\Feature;

use App\Models\Brand;
use App\Models\KetokoItem;
use App\Models\ProductGroup;
use Database\Seeders\SimulationDataSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * Lapis 2 UI/UX Testing: Route Render Matrix (Empty + Seeded) & HTML Contract Guards.
 * Dijaga bersama docs/design/03-ui-testing-and-regressions.md.
 */
class UiContractAndRoutesTest extends TestCase
{
    use RefreshDatabase;

    public function test_all_primary_routes_render_cleanly_on_empty_database(): void
    {
        $routes = [
            '/planning',
            '/planning?tab=non_group',
            '/planning/cart',
            '/imports',
            '/items',
            '/groups',
            '/groups/create',
            '/brands',
            '/brands/create',
            '/settings',
        ];

        foreach ($routes as $url) {
            $response = $this->get($url);
            $response->assertOk();
            $response->assertSee('data-ui-page', false);
            $response->assertSee('app-shell', false);
            $response->assertDontSee('layout="canvas"', false);
            $response->assertDontSee('layout="workspace"', false);
        }
    }

    public function test_all_twelve_views_render_cleanly_with_seeded_data(): void
    {
        $this->seed(SimulationDataSeeder::class);

        $group = ProductGroup::query()->firstOrFail();
        $item = KetokoItem::query()->firstOrFail();
        $brand = Brand::query()->firstOrFail();

        $routes = [
            '/planning',
            '/planning?tab=non_group',
            '/planning?status=stok_0',
            "/planning/groups/{$group->id}?branches[]=UTM&period=30",
            '/planning/cart',
            '/imports',
            '/items',
            "/items/{$item->id}/edit",
            '/groups',
            '/groups/create',
            "/groups/{$group->id}/edit",
            '/brands',
            '/brands/create',
            "/brands/{$brand->id}/edit",
            '/settings',
        ];

        foreach ($routes as $url) {
            $response = $this->get($url);
            $response->assertOk();
            $response->assertSee('data-ui-page', false);
            $response->assertDontSee('layout="canvas"', false);
            $response->assertDontSee('layout="workspace"', false);
        }
    }

    public function test_planning_kpi_cards_follow_affordance_and_active_state_contract(): void
    {
        $this->seed(SimulationDataSeeder::class);

        // REG-UI-005: Unfiltered /planning MUST NOT highlight any KPI card with aria-current="true"
        $defaultHtml = $this->get('/planning')->assertOk()->getContent();
        $this->assertEquals(4, substr_count($defaultHtml, 'ui-metric-card--interactive'));
        $this->assertEquals(1, substr_count($defaultHtml, 'ui-metric-card--feature'));
        $this->assertDoesNotMatchRegularExpression('/<a[^>]*aria-current="true"[^>]*class="[^"]*ui-metric-card/', $defaultHtml);

        // Filtered by P1 stock condition MUST highlight the corresponding KPI card
        $filteredHtml = $this->get('/planning?stock_condition=zero&masih_kurang=1')->assertOk()->getContent();
        $this->assertMatchesRegularExpression('/<a[^>]*aria-current="true"[^>]*class="[^"]*ui-metric-card/', $filteredHtml);
    }

    public function test_forms_and_tables_expose_required_foundation_contracts(): void
    {
        $this->seed(SimulationDataSeeder::class);

        $group = ProductGroup::query()->firstOrFail();
        $item = KetokoItem::query()->firstOrFail();
        $brand = Brand::query()->firstOrFail();

        // Forms must carry dirty-leave guard
        foreach ([
            "/items/{$item->id}/edit",
            '/groups/create',
            "/groups/{$group->id}/edit",
            '/brands/create',
            "/brands/{$brand->id}/edit",
            '/settings',
        ] as $formUrl) {
            $this->get($formUrl)->assertOk()->assertSee('data-ui-dirty-guard', false);
        }

        // Table index pages must expose data-ui-table & ui-page-canvas
        foreach (['/planning', '/items', '/groups', '/brands'] as $tableUrl) {
            $res = $this->get($tableUrl)->assertOk();
            $res->assertSee('data-ui-table', false);
            $res->assertSee('ui-page-canvas', false);
        }

        // Cart export CTA uses Hero gradient variant (max 1 per page)
        $cartHtml = $this->get('/planning/cart')->assertOk()->getContent();
        $this->assertEquals(1, substr_count($cartHtml, 'data-ui-action="gradient"'));
    }
}
