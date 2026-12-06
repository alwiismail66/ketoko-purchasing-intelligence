<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // 1. Upgrade item_enrichments for v0.8 naming (Full/Display Name), Grade FK & Non-Group Lead Time (LT-03)
        Schema::table('item_enrichments', function (Blueprint $table) {
            $table->string('full_name', 500)->nullable()->after('display_name');
            $table->string('product_code', 80)->nullable()->after('full_name');
            $table->foreignId('grade_id')->nullable()->after('product_brand')->constrained('product_grades')->nullOnDelete();
            $table->unsignedSmallInteger('planning_lead_time_days')->nullable()->after('lifecycle_status');
        });

        // 2. Pivot item_variant_values enforcing VAR-02 (max 1 value per Variant Type per SKU)
        Schema::create('item_variant_values', function (Blueprint $table) {
            $table->id();
            $table->foreignId('item_id')->constrained('ketoko_items')->cascadeOnDelete();
            $table->foreignId('variant_type_id')->constrained('variant_types')->cascadeOnDelete();
            $table->foreignId('variant_value_id')->constrained('variant_values')->cascadeOnDelete();
            $table->timestamps();

            $table->unique(['item_id', 'variant_type_id']);
        });

        // 3. Per-branch Non-Group Min Stock config (NGR-02)
        Schema::create('item_branch_configs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('item_id')->constrained('ketoko_items')->cascadeOnDelete();
            $table->foreignId('branch_id')->constrained('branches')->cascadeOnDelete();
            $table->enum('min_stock_mode', ['auto', 'manual'])->default('auto');
            $table->unsignedInteger('manual_min_stock')->nullable();
            $table->unsignedSmallInteger('lead_time_days_override')->nullable();
            $table->timestamps();

            $table->unique(['item_id', 'branch_id']);
        });

        // 4. Product <-> Supplier relation for LT-01/02 Lead Time & reference price (no PO workflow)
        Schema::create('item_suppliers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('item_id')->constrained('ketoko_items')->cascadeOnDelete();
            $table->foreignId('supplier_id')->constrained('suppliers')->cascadeOnDelete();
            $table->string('supplier_sku_code', 80)->nullable();
            $table->unsignedSmallInteger('lead_time_days')->nullable();
            $table->decimal('reference_price', 15, 2)->nullable();
            $table->boolean('is_reference')->default(false);
            $table->string('notes', 300)->nullable();
            $table->timestamps();

            $table->unique(['item_id', 'supplier_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('item_suppliers');
        Schema::dropIfExists('item_branch_configs');
        Schema::dropIfExists('item_variant_values');

        Schema::table('item_enrichments', function (Blueprint $table) {
            $table->dropConstrainedForeignId('grade_id');
            $table->dropColumn(['full_name', 'product_code', 'planning_lead_time_days']);
        });
    }
};

