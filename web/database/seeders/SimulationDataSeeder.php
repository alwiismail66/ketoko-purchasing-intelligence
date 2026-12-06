<?php

namespace Database\Seeders;

use App\Models\AppPlanningSetting;
use App\Models\Branch;
use App\Models\Brand;
use App\Models\BrandAlias;
use App\Models\Category;
use App\Models\DeviceBrand;
use App\Models\DeviceModel;
use App\Models\ItemCompatibility;
use App\Models\ItemEnrichment;
use App\Models\KetokoImportBatch;
use App\Models\KetokoItem;
use App\Models\KetokoPriceReference;
use App\Models\KetokoSalesRecord;
use App\Models\KetokoStockSnapshot;
use App\Models\PlanningCartItem;
use App\Models\PlanningCartSession;
use App\Models\ProductGroup;
use App\Models\ProductGroupBranchConfig;
use App\Models\ProductGroupSubstitution;
use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;

class SimulationDataSeeder extends Seeder
{
    public function run(): void
    {
        $now = Carbon::now();

        // 1. Default Planning Settings (LT-03: Lead Time saja, Safety Days efektif 0 di baseline awal)
        AppPlanningSetting::setValue('default_lead_time_days', 10);
        AppPlanningSetting::setValue('default_safety_days', 0);
        AppPlanningSetting::setValue('period_presets_json', [7, 14, 30, 60, 90]);
        AppPlanningSetting::setValue('movement_fast_min_daily', 0.5);
        AppPlanningSetting::setValue('movement_medium_min_daily', 0.15);

        // 2. 6 Verified Ketoko Branches / Warehouses
        $branches = collect([
            ['code' => 'UTM', 'name' => 'TOLERANT SMARTPHONE (Utama)', 'role_type' => 'main', 'sort_order' => 1],
            ['code' => 'TSBJ', 'name' => 'TOLERANT BANJARAN', 'role_type' => 'branch', 'sort_order' => 2],
            ['code' => 'TSBS', 'name' => 'TOLERANT BOJONGSOANG', 'role_type' => 'branch', 'sort_order' => 3],
            ['code' => 'TSSR', 'name' => 'TOLERANT SOREANG', 'role_type' => 'branch', 'sort_order' => 4],
            ['code' => 'TSGD', 'name' => 'TOLERANT WAREHOUSE', 'role_type' => 'warehouse', 'sort_order' => 5],
            ['code' => 'BO', 'name' => 'BACKOFFICE', 'role_type' => 'backoffice', 'sort_order' => 6],
        ])->mapWithKeys(function (array $row) {
            $b = Branch::query()->updateOrCreate(['code' => $row['code']], $row);

            return [$b->code => $b];
        });

        // 3. Simulated Import Batch (Freshness / Stale Basis)
        $stockBatch = KetokoImportBatch::query()->create([
            'import_type' => 'mutasi_stock',
            'original_filename' => 'simulasi_mutasi_item.csv',
            'row_count' => 12,
            'status' => 'completed',
            'notes' => 'Data simulasi Tahap 1 untuk verifikasi UI & rumus Group-first/Substitusi',
            'imported_at' => $now->copy()->subMinutes(15),
        ]);

        $salesBatch = KetokoImportBatch::query()->create([
            'import_type' => 'sales_branch',
            'period_start' => $now->copy()->subDays(30)->toDateString(),
            'period_end' => $now->toDateString(),
            'calendar_days' => 30,
            'original_filename' => 'simulasi_penjualan_30d.csv',
            'row_count' => 12,
            'status' => 'completed',
            'notes' => 'Data simulasi penjualan 30 hari per cabang',
            'imported_at' => $now->copy()->subMinutes(10),
        ]);

        // 4. Master Categories & Device Models (Compatible)
        $catLcd = Category::query()->firstOrCreate(['slug' => 'lcd'], ['name' => 'LCD / Display']);
        $catBat = Category::query()->firstOrCreate(['slug' => 'baterai'], ['name' => 'Baterai']);
        $catCon = Category::query()->firstOrCreate(['slug' => 'konektor'], ['name' => 'Konektor & Flex']);
        $catAcc = Category::query()->firstOrCreate(['slug' => 'aksesoris'], ['name' => 'Aksesoris & Consumable']);

        $brandVivo = DeviceBrand::query()->firstOrCreate(['name' => 'Vivo']);
        $brandApple = DeviceBrand::query()->firstOrCreate(['name' => 'Apple']);
        $brandXiaomi = DeviceBrand::query()->firstOrCreate(['name' => 'Xiaomi']);

        // Shared Master Brand (v0.4 BRD-01..10)
        $makeBrand = function (string $name, bool $isDevice, bool $isProduct, array $categoryIds = [], array $aliases = []): Brand {
            $b = Brand::query()->firstOrCreate(
                ['name' => $name],
                ['is_device_brand' => $isDevice, 'is_product_brand' => $isProduct, 'is_active' => true]
            );
            if (count($categoryIds) > 0) {
                $b->explicitCategories()->syncWithoutDetaching($categoryIds);
            }
            foreach ($aliases as $alias) {
                BrandAlias::query()->firstOrCreate(['brand_id' => $b->id, 'alias_name' => $alias]);
            }

            return $b;
        };

        $sharedBrands = [
            'Samsung' => $makeBrand('Samsung', true, true, [$catLcd->id, $catBat->id], ['SMG']),
            'Vivo' => $makeBrand('Vivo', true, true, [$catLcd->id], ['VVO']),
            'Apple' => $makeBrand('Apple', true, false, [], ['iPhone']),
            'Xiaomi' => $makeBrand('Xiaomi', true, false, [], ['Redmi', 'MI']),
            'OGS' => $makeBrand('OGS', false, true, [$catLcd->id]),
            'LF' => $makeBrand('LF', false, true, [$catLcd->id]),
            'Meeto' => $makeBrand('Meeto', false, true, [$catLcd->id], ['Meetoo']),
            'Relife' => $makeBrand('Relife', false, true, [$catLcd->id, $catAcc->id]),
            'Alfa' => $makeBrand('Alfa', false, true, [$catLcd->id, $catBat->id]),
            'Beta' => $makeBrand('Beta', false, true, [$catLcd->id, $catBat->id, $catAcc->id]),
            'Gamma' => $makeBrand('Gamma', false, true, [$catBat->id]),
            'Zhanlida' => $makeBrand('Zhanlida', false, true, [$catAcc->id]),
        ];

        $mY21 = DeviceModel::query()->updateOrCreate(
            ['device_brand_id' => $brandVivo->id, 'name' => 'Vivo Y21'],
            ['brand_id' => $sharedBrands['Vivo']->id]
        );
        $mY22 = DeviceModel::query()->updateOrCreate(
            ['device_brand_id' => $brandVivo->id, 'name' => 'Vivo Y22'],
            ['brand_id' => $sharedBrands['Vivo']->id]
        );
        $mIpX = DeviceModel::query()->updateOrCreate(
            ['device_brand_id' => $brandApple->id, 'name' => 'iPhone X'],
            ['brand_id' => $sharedBrands['Apple']->id]
        );
        $mRn4x = DeviceModel::query()->updateOrCreate(
            ['device_brand_id' => $brandXiaomi->id, 'name' => 'Redmi Note 4X (BM47)'],
            ['brand_id' => $sharedBrands['Xiaomi']->id]
        );

        // 5. Product Groups
        $groupA = ProductGroup::query()->create([
            'name' => 'LCD Vivo Y21/Y22',
            'category_id' => $catLcd->id,
            'min_stock_mode' => 'auto',
            'business_criteria' => 'LCD kompatibel penuh untuk Vivo Y21 & Y22',
        ]);
        $groupA->requiredModels()->sync([$mY21->id, $mY22->id]);

        $groupB = ProductGroup::query()->create([
            'name' => 'LCD Vivo Y22',
            'category_id' => $catLcd->id,
            'min_stock_mode' => 'auto',
            'business_criteria' => 'LCD khusus Vivo Y22 (dapat disubstitusi oleh surplus Y21/Y22)',
        ]);
        $groupB->requiredModels()->sync([$mY22->id]);

        // Approved Directed Substitution: A -> B (NOT B -> A)
        ProductGroupSubstitution::query()->create([
            'source_group_id' => $groupA->id,
            'target_group_id' => $groupB->id,
            'is_approved' => true,
            'approved_by' => 'Simulasi Teknisi',
            'approved_at' => $now,
            'notes' => 'Surplus fisik LCD Vivo Y21/Y22 di cabang sama boleh menutupi kekurangan LCD Vivo Y22.',
        ]);

        $groupC = ProductGroup::query()->create([
            'name' => 'LCD iPhone X INCELL',
            'category_id' => $catLcd->id,
            'min_stock_mode' => 'auto',
            'business_criteria' => 'LCD iPhone X kualitas INCELL',
        ]);
        $groupC->requiredModels()->sync([$mIpX->id]);

        $groupD = ProductGroup::query()->create([
            'name' => 'Baterai Xiaomi BM47',
            'category_id' => $catBat->id,
            'min_stock_mode' => 'manual',
            'business_criteria' => 'Mode Manual — contoh pembulatan Largest Remainder (50/30/20%)',
        ]);
        $groupD->requiredModels()->sync([$mRn4x->id]);

        ProductGroupBranchConfig::query()->create([
            'product_group_id' => $groupD->id,
            'branch_id' => $branches['UTM']->id,
            'manual_min_stock' => 5,
        ]);
        ProductGroupBranchConfig::query()->create([
            'product_group_id' => $groupD->id,
            'branch_id' => $branches['TSBJ']->id,
            'manual_min_stock' => 4,
        ]);

        $groupE = ProductGroup::query()->create([
            'name' => 'Konektor Cas Type-C Universal',
            'category_id' => $catCon->id,
            'min_stock_mode' => 'auto',
            'business_criteria' => 'Stok memadai di seluruh cabang',
        ]);

        // Helper to create item + enrichment + stock + sales + price
        $seedItem = function (array $def) use ($branches, $stockBatch, $salesBatch, $now, $sharedBrands): KetokoItem {
            $item = KetokoItem::query()->create([
                'ketoko_code' => $def['code'],
                'name' => $def['name'],
                'unit' => $def['unit'] ?? 'PCS',
                'ketoko_category' => $def['ketoko_category'] ?? null,
                'ketoko_brand' => $def['brand'] ?? null,
                'last_seen_batch_id' => $stockBatch->id,
                'sync_status' => 'active',
            ]);

            $brandModel = isset($def['brand']) && isset($sharedBrands[$def['brand']])
                ? $sharedBrands[$def['brand']]
                : null;
            $brandState = $def['brand_state'] ?? ($brandModel ? 'named' : 'unknown');

            ItemEnrichment::query()->create([
                'item_id' => $item->id,
                'category_id' => $def['category_id'] ?? null,
                'product_group_id' => $def['group_id'] ?? null,
                'brand_id' => $brandState === 'named' ? $brandModel?->id : null,
                'brand_state' => $brandState,
                'product_brand' => $brandState === 'named' ? ($brandModel?->name ?? ($def['brand'] ?? null)) : null,
                'grade' => $def['grade'] ?? null,
                'variant' => $def['variant'] ?? null,
                'display_name' => $def['name'],
                'is_purchasable' => $def['is_purchasable'] ?? true,
                'lifecycle_status' => 'active',
            ]);

            foreach ($def['models'] ?? [] as $modelId) {
                ItemCompatibility::query()->create([
                    'item_id' => $item->id,
                    'device_model_id' => $modelId,
                    'claim_status' => 'verified',
                    'evidence_source' => 'Simulasi',
                    'reviewed_at' => $now,
                ]);
            }

            if (isset($def['price'])) {
                KetokoPriceReference::query()->create([
                    'item_id' => $item->id,
                    'source_type' => $def['price_source'] ?? 'last_purchase',
                    'unit_price' => $def['price'],
                    'effective_date' => $now->toDateString(),
                    'batch_id' => $stockBatch->id,
                ]);
            }

            foreach ($def['stocks'] ?? [] as $bCode => $qty) {
                $avgCost = $def['price'] ?? 0;
                KetokoStockSnapshot::query()->create([
                    'item_id' => $item->id,
                    'branch_id' => $branches[$bCode]->id,
                    'stock_qty' => $qty,
                    'stock_value' => $qty * $avgCost,
                    'avg_cost' => $avgCost > 0 ? $avgCost : null,
                    'batch_id' => $stockBatch->id,
                    'snapshot_at' => $stockBatch->imported_at,
                ]);
            }

            foreach ($def['sales30'] ?? [] as $bCode => $soldQty) {
                $sellPrice = ($def['price'] ?? 100000) * 1.4;
                KetokoSalesRecord::query()->create([
                    'item_id' => $item->id,
                    'branch_id' => $branches[$bCode]->id,
                    'period_start' => $salesBatch->period_start,
                    'period_end' => $salesBatch->period_end,
                    'calendar_days' => 30,
                    'sold_qty' => $soldQty,
                    'sold_revenue' => $soldQty * $sellPrice,
                    'batch_id' => $salesBatch->id,
                ]);
            }

            return $item;
        };

        // Group A SKUs
        $seedItem([
            'code' => 'LCD-001',
            'name' => 'LCD Vivo Y21/Y22 OGS',
            'brand' => 'OGS',
            'grade' => 'OGS',
            'category_id' => $catLcd->id,
            'group_id' => $groupA->id,
            'models' => [$mY21->id, $mY22->id],
            'price' => 115000,
            'price_source' => 'supplier_price',
            'stocks' => ['UTM' => 4, 'TSBJ' => 0, 'TSBS' => 0, 'TSSR' => 2, 'TSGD' => 6],
            'sales30' => ['UTM' => 9, 'TSBJ' => 9, 'TSBS' => 9, 'TSSR' => 6, 'TSGD' => 0],
        ]);

        $seedItem([
            'code' => 'LCD-002',
            'name' => 'LCD Vivo Y21/Y22 LF',
            'brand' => 'LF',
            'grade' => 'LF',
            'category_id' => $catLcd->id,
            'group_id' => $groupA->id,
            'models' => [$mY21->id, $mY22->id],
            'price' => 108000,
            'price_source' => 'last_purchase',
            'stocks' => ['UTM' => 3, 'TSBJ' => 4, 'TSBS' => 5, 'TSSR' => 1, 'TSGD' => 4],
            'sales30' => ['UTM' => 6, 'TSBJ' => 6, 'TSBS' => 6, 'TSSR' => 3, 'TSGD' => 0],
        ]);

        // Group B SKU
        $seedItem([
            'code' => 'LCD-003',
            'name' => 'LCD Vivo Y22 Meeto',
            'brand' => 'Meeto',
            'grade' => 'Meeto',
            'category_id' => $catLcd->id,
            'group_id' => $groupB->id,
            'models' => [$mY22->id],
            'price' => 102000,
            'price_source' => 'last_purchase',
            'stocks' => ['UTM' => 0, 'TSBJ' => 0, 'TSBS' => 1, 'TSSR' => 0, 'TSGD' => 2],
            'sales30' => ['UTM' => 3, 'TSBJ' => 9, 'TSBS' => 3, 'TSSR' => 3, 'TSGD' => 0],
        ]);

        // Group C SKUs (iPhone X INCELL - P1 & Cart duplicate demo)
        $itemIpxAlfa = $seedItem([
            'code' => 'LCD-IPX-01',
            'name' => 'LCD iPhone X INCELL Merek Alfa',
            'brand' => 'Alfa',
            'grade' => 'INCELL',
            'category_id' => $catLcd->id,
            'group_id' => $groupC->id,
            'models' => [$mIpX->id],
            'price' => 245000,
            'price_source' => 'supplier_price',
            'stocks' => ['UTM' => 0, 'TSBJ' => 0, 'TSBS' => 1, 'TSSR' => 0, 'TSGD' => 1],
            'sales30' => ['UTM' => 18, 'TSBJ' => 12, 'TSBS' => 6, 'TSSR' => 3, 'TSGD' => 0],
        ]);

        $seedItem([
            'code' => 'LCD-IPX-02',
            'name' => 'LCD iPhone X INCELL Merek Beta',
            'brand' => 'Beta',
            'grade' => 'INCELL',
            'category_id' => $catLcd->id,
            'group_id' => $groupC->id,
            'models' => [$mIpX->id],
            'price' => 230000,
            'price_source' => 'last_purchase',
            'stocks' => ['UTM' => 0, 'TSBJ' => 1, 'TSBS' => 2, 'TSSR' => 0, 'TSGD' => 0],
            'sales30' => ['UTM' => 9, 'TSBJ' => 6, 'TSBS' => 3, 'TSSR' => 0, 'TSGD' => 0],
        ]);

        // Group D SKUs (Manual Mode - Largest Remainder 50/30/20%)
        $seedItem([
            'code' => 'BAT-BM47-01',
            'name' => 'Baterai BM47 Merek Alfa',
            'brand' => 'Alfa',
            'category_id' => $catBat->id,
            'group_id' => $groupD->id,
            'models' => [$mRn4x->id],
            'price' => 58000,
            'price_source' => 'supplier_price',
            'stocks' => ['UTM' => 1, 'TSBJ' => 0, 'TSBS' => 2, 'TSSR' => 1, 'TSGD' => 5],
            'sales30' => ['UTM' => 10, 'TSBJ' => 6, 'TSBS' => 4, 'TSSR' => 2, 'TSGD' => 0],
        ]);

        $seedItem([
            'code' => 'BAT-BM47-02',
            'name' => 'Baterai BM47 Merek Beta',
            'brand' => 'Beta',
            'category_id' => $catBat->id,
            'group_id' => $groupD->id,
            'models' => [$mRn4x->id],
            'price' => 52000,
            'price_source' => 'last_purchase',
            'stocks' => ['UTM' => 1, 'TSBJ' => 1, 'TSBS' => 1, 'TSSR' => 0, 'TSGD' => 3],
            'sales30' => ['UTM' => 6, 'TSBJ' => 3, 'TSBS' => 2, 'TSSR' => 0, 'TSGD' => 0],
        ]);

        $seedItem([
            'code' => 'BAT-BM47-03',
            'name' => 'Baterai BM47 Merek Gamma',
            'brand' => 'Gamma',
            'category_id' => $catBat->id,
            'group_id' => $groupD->id,
            'models' => [$mRn4x->id],
            'price' => 49000,
            'price_source' => 'hpp_avg',
            'stocks' => ['UTM' => 0, 'TSBJ' => 0, 'TSBS' => 0, 'TSSR' => 0, 'TSGD' => 2],
            'sales30' => ['UTM' => 4, 'TSBJ' => 1, 'TSBS' => 0, 'TSSR' => 0, 'TSGD' => 0],
        ]);

        // Group E SKU (Cukup — Unbranded example per BRD-06)
        $seedItem([
            'code' => 'CON-USBC-01',
            'name' => 'Konektor Cas Type-C Universal 16 Pin',
            'brand_state' => 'unbranded',
            'category_id' => $catCon->id,
            'group_id' => $groupE->id,
            'price' => 4500,
            'price_source' => 'hpp_avg',
            'stocks' => ['UTM' => 25, 'TSBJ' => 18, 'TSBS' => 20, 'TSSR' => 15, 'TSGD' => 80],
            'sales30' => ['UTM' => 30, 'TSBJ' => 15, 'TSBS' => 12, 'TSSR' => 9, 'TSGD' => 0],
        ]);

        // Non-Group SKUs (Appear in "Tanpa Group (Perlu Review)" tab)
        $seedItem([
            'code' => 'ACC-CBL-01',
            'name' => 'Kabel USB-C 60W 1m Merek Beta',
            'brand' => 'Beta',
            'category_id' => $catAcc->id,
            'group_id' => null,
            'price' => 18500,
            'price_source' => 'last_purchase',
            'stocks' => ['UTM' => 0, 'TSBJ' => 2, 'TSBS' => 3, 'TSSR' => 0, 'TSGD' => 4],
            'sales30' => ['UTM' => 21, 'TSBJ' => 9, 'TSBS' => 6, 'TSSR' => 6, 'TSGD' => 0],
        ]);

        $seedItem([
            'code' => 'LEM-B7000-50',
            'name' => 'Lem B7000 50ml',
            'brand' => 'Zhanlida',
            'category_id' => $catAcc->id,
            'group_id' => null,
            // Intentionally no price reference -> demonstrates UNKNOWN (not 0!)
            'stocks' => ['UTM' => 1, 'TSBJ' => 0, 'TSBS' => 2, 'TSSR' => 1, 'TSGD' => 3],
            'sales30' => ['UTM' => 12, 'TSBJ' => 9, 'TSBS' => 6, 'TSSR' => 3, 'TSGD' => 0],
        ]);

        // 6. Active Cart Session with 1 Sample Row (for LCD iPhone X at UTM)
        $session = PlanningCartSession::query()->create([
            'title' => 'Rencana Pembelian Simulasi — '.$now->format('d M Y'),
            'status' => 'active',
            'notes' => 'Sesi keranjang aktif contoh untuk uji tampilan & rekonsiliasi duplikat Cart.',
        ]);

        PlanningCartItem::query()->create([
            'session_id' => $session->id,
            'need_group_id' => $groupC->id,
            'fulfilling_item_id' => $itemIpxAlfa->id,
            'is_cross_group' => false,
            'qty_final' => 2,
            'auto_qty_at_add' => 6,
            'analysis_period_days' => 30,
            'analysis_basis_json' => [
                'branch_contributions' => [
                    'UTM' => 2,
                ],
                'stock_at_add' => 0,
                'min_at_add' => 9,
                'stock_batch_id' => $stockBatch->id,
                'captured_at' => $now->toIso8601String(),
            ],
            'status' => 'active',
        ]);
    }
}
