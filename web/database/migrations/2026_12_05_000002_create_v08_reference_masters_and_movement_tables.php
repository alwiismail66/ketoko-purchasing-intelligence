<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // 1. Upgrade categories for 2-level hierarchy (CAT-01)
        Schema::table('categories', function (Blueprint $table) {
            $table->foreignId('parent_id')->nullable()->after('id')->constrained('categories')->nullOnDelete();
            $table->string('aliases', 300)->nullable()->after('slug');
            $table->boolean('is_active')->default(true)->after('aliases');
            $table->string('notes', 500)->nullable()->after('is_active');
        });

        // 2. Upgrade device_models with aliases & active flag
        Schema::table('device_models', function (Blueprint $table) {
            $table->string('aliases', 300)->nullable()->after('model_code');
            $table->boolean('is_active')->default(true)->after('aliases');
        });

        // 3. Master Grade (GRD-01)
        Schema::create('product_grades', function (Blueprint $table) {
            $table->id();
            $table->string('name', 80)->unique();
            $table->string('code', 30)->nullable();
            $table->string('description', 300)->nullable();
            $table->unsignedInteger('sort_order')->default(0);
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });

        // 4. Master Variant Types & Values (VAR-01..03)
        Schema::create('variant_types', function (Blueprint $table) {
            $table->id();
            $table->string('name', 80)->unique();
            $table->unsignedInteger('sort_order')->default(0);
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });

        Schema::create('variant_values', function (Blueprint $table) {
            $table->id();
            $table->foreignId('variant_type_id')->constrained('variant_types')->cascadeOnDelete();
            $table->string('value', 120);
            $table->unsignedInteger('sort_order')->default(0);
            $table->boolean('is_active')->default(true);
            $table->timestamps();

            $table->unique(['variant_type_id', 'value']);
        });

        // 5. Master Supplier (LT-01/02 — reference & optional default Lead Time, no PO workflow)
        Schema::create('suppliers', function (Blueprint $table) {
            $table->id();
            $table->string('ketoko_code', 80)->nullable()->unique();
            $table->string('name', 180);
            $table->string('contact_info', 300)->nullable();
            $table->unsignedSmallInteger('default_lead_time_days')->nullable();
            $table->boolean('is_active')->default(true);
            $table->string('notes', 500)->nullable();
            $table->timestamps();
        });

        // 6. Movement Thresholds (MOV-03..05: 30-day equivalent, separate Group/SKU, Global + Category override)
        Schema::create('movement_thresholds', function (Blueprint $table) {
            $table->id();
            $table->foreignId('category_id')->nullable()->unique()->constrained('categories')->cascadeOnDelete();
            $table->decimal('group_fast_min_30d', 10, 2);
            $table->decimal('group_medium_min_30d', 10, 2);
            $table->decimal('sku_fast_min_30d', 10, 2);
            $table->decimal('sku_medium_min_30d', 10, 2);
            $table->timestamps();
        });

        // Seed 1 default global Movement threshold row (editable in /settings?tab=movement)
        DB::table('movement_thresholds')->insert([
            'category_id' => null,
            'group_fast_min_30d' => 30.00,
            'group_medium_min_30d' => 10.00,
            'sku_fast_min_30d' => 15.00,
            'sku_medium_min_30d' => 3.00,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    public function down(): void
    {
        Schema::dropIfExists('movement_thresholds');
        Schema::dropIfExists('suppliers');
        Schema::dropIfExists('variant_values');
        Schema::dropIfExists('variant_types');
        Schema::dropIfExists('product_grades');

        Schema::table('device_models', function (Blueprint $table) {
            $table->dropColumn(['aliases', 'is_active']);
        });

        Schema::table('categories', function (Blueprint $table) {
            $table->dropConstrainedForeignId('parent_id');
            $table->dropColumn(['aliases', 'is_active', 'notes']);
        });
    }
};

