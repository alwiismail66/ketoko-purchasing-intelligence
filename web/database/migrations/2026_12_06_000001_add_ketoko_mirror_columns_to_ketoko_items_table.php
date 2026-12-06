<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('ketoko_items', function (Blueprint $table) {
            // 14-column /datasheet mirror fields (ketoko_code, name, unit, ketoko_category, ketoko_brand already exist)
            $table->string('barcode', 100)->nullable()->index()->after('ketoko_code');
            $table->string('sku', 100)->nullable()->index()->after('barcode');
            $table->string('rack', 150)->nullable()->index()->after('ketoko_brand');
            $table->string('item_type', 30)->nullable()->after('rack');
            $table->decimal('cost_price', 15, 2)->nullable()->after('item_type');
            $table->decimal('sell_price', 15, 2)->nullable()->after('cost_price');
            $table->text('description')->nullable()->after('sell_price');
            $table->decimal('point', 12, 2)->nullable()->after('description');
            $table->decimal('sales_commission', 12, 2)->nullable()->after('point');

            // Extra superset columns from /importdataitemone & /itemad for future-proof consistency
            $table->string('ketoko_sub_category', 100)->nullable()->after('ketoko_category');
            $table->decimal('ketoko_min_stock', 14, 2)->nullable()->after('sales_commission');
            $table->string('ketoko_supplier_code', 100)->nullable()->after('ketoko_min_stock');
            $table->boolean('uses_serial')->nullable()->after('ketoko_supplier_code');
            $table->boolean('is_consignment')->nullable()->after('uses_serial');
            $table->string('sales_status', 40)->nullable()->after('is_consignment');
            $table->string('tax_type', 30)->nullable()->after('sales_status');
            $table->string('tax_system', 30)->nullable()->after('tax_type');
            $table->string('djp_ref_code', 60)->nullable()->after('tax_system');
            $table->string('djp_item_option', 20)->nullable()->after('djp_ref_code');

            // Datasheet sync metadata
            $table->unsignedBigInteger('last_datasheet_batch_id')->nullable()->index()->after('last_seen_batch_id');
            $table->timestamp('last_datasheet_synced_at')->nullable()->after('last_datasheet_batch_id');
        });
    }

    public function down(): void
    {
        Schema::table('ketoko_items', function (Blueprint $table) {
            $table->dropColumn([
                'barcode',
                'sku',
                'rack',
                'item_type',
                'cost_price',
                'sell_price',
                'description',
                'point',
                'sales_commission',
                'ketoko_sub_category',
                'ketoko_min_stock',
                'ketoko_supplier_code',
                'uses_serial',
                'is_consignment',
                'sales_status',
                'tax_type',
                'tax_system',
                'djp_ref_code',
                'djp_item_option',
                'last_datasheet_batch_id',
                'last_datasheet_synced_at',
            ]);
        });
    }
};
