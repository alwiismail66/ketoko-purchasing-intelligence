<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('item_enrichments', function (Blueprint $table) {
            $table->string('draft_ketoko_name', 255)->nullable()->after('notes');
            $table->string('draft_ketoko_barcode', 80)->nullable()->after('draft_ketoko_name');
            $table->string('draft_ketoko_category', 120)->nullable()->after('draft_ketoko_barcode');
            $table->string('draft_ketoko_brand', 120)->nullable()->after('draft_ketoko_category');
            $table->decimal('draft_ketoko_cost_price', 15, 2)->nullable()->after('draft_ketoko_brand');
            $table->decimal('draft_ketoko_sell_price', 15, 2)->nullable()->after('draft_ketoko_cost_price');
        });
    }

    public function down(): void
    {
        Schema::table('item_enrichments', function (Blueprint $table) {
            $table->dropColumn([
                'draft_ketoko_name',
                'draft_ketoko_barcode',
                'draft_ketoko_category',
                'draft_ketoko_brand',
                'draft_ketoko_cost_price',
                'draft_ketoko_sell_price',
            ]);
        });
    }
};
