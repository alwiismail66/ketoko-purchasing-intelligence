<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('brands', function (Blueprint $table) {
            $table->id();
            $table->string('name', 120)->index();
            $table->boolean('is_device_brand')->default(false);
            $table->boolean('is_product_brand')->default(false);
            $table->boolean('is_active')->default(true);
            $table->text('notes')->nullable();
            $table->timestamps();
        });

        Schema::create('brand_aliases', function (Blueprint $table) {
            $table->id();
            $table->foreignId('brand_id')->constrained('brands')->cascadeOnDelete();
            $table->string('alias_name', 120)->index();
            $table->timestamps();

            $table->unique(['brand_id', 'alias_name']);
        });

        // Explicit Brand <-> Category configuration (Hybrid source A; actual SKU usage is source B)
        Schema::create('brand_category', function (Blueprint $table) {
            $table->id();
            $table->foreignId('brand_id')->constrained('brands')->cascadeOnDelete();
            $table->foreignId('category_id')->constrained('categories')->cascadeOnDelete();
            $table->timestamps();

            $table->unique(['brand_id', 'category_id']);
        });

        Schema::table('device_models', function (Blueprint $table) {
            $table->foreignId('brand_id')->nullable()->after('device_brand_id')->constrained('brands')->nullOnDelete();
        });

        Schema::table('item_enrichments', function (Blueprint $table) {
            $table->foreignId('brand_id')->nullable()->after('product_group_id')->constrained('brands')->nullOnDelete();
            $table->string('brand_state', 20)->default('unknown')->after('brand_id'); // named, unbranded, unknown
            $table->index(['brand_id', 'brand_state']);
        });

        // Migrate any existing device_brands into shared brands table cleanly
        if (Schema::hasTable('device_brands')) {
            $now = now();
            $oldBrands = DB::table('device_brands')->get();
            foreach ($oldBrands as $old) {
                $existing = DB::table('brands')->whereRaw('LOWER(name) = ?', [mb_strtolower($old->name)])->first();
                if ($existing) {
                    DB::table('brands')->where('id', $existing->id)->update(['is_device_brand' => true, 'updated_at' => $now]);
                    $brandId = $existing->id;
                } else {
                    $brandId = DB::table('brands')->insertGetId([
                        'name' => $old->name,
                        'is_device_brand' => true,
                        'is_product_brand' => false,
                        'is_active' => true,
                        'created_at' => $now,
                        'updated_at' => $now,
                    ]);
                }
                DB::table('device_models')->where('device_brand_id', $old->id)->update(['brand_id' => $brandId]);
            }
        }
    }

    public function down(): void
    {
        Schema::table('item_enrichments', function (Blueprint $table) {
            $table->dropConstrainedForeignId('brand_id');
            $table->dropColumn('brand_state');
        });

        Schema::table('device_models', function (Blueprint $table) {
            $table->dropConstrainedForeignId('brand_id');
        });

        Schema::dropIfExists('brand_category');
        Schema::dropIfExists('brand_aliases');
        Schema::dropIfExists('brands');
    }
};
