<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('categories', function (Blueprint $table) {
            $table->id();
            $table->string('name', 120)->unique();
            $table->string('slug', 140)->unique();
            $table->timestamps();
        });

        Schema::create('device_brands', function (Blueprint $table) {
            $table->id();
            $table->string('name', 100)->unique();
            $table->timestamps();
        });

        Schema::create('device_models', function (Blueprint $table) {
            $table->id();
            $table->foreignId('device_brand_id')->constrained('device_brands')->cascadeOnDelete();
            $table->string('name', 120);
            $table->string('model_code', 80)->nullable();
            $table->timestamps();

            $table->unique(['device_brand_id', 'name']);
        });

        Schema::create('product_groups', function (Blueprint $table) {
            $table->id();
            $table->string('name', 180);
            $table->foreignId('category_id')->nullable()->constrained('categories')->nullOnDelete();
            $table->string('min_stock_mode', 20)->default('auto'); // auto, manual
            $table->unsignedSmallInteger('lead_time_days_override')->nullable();
            $table->unsignedSmallInteger('safety_days_override')->nullable();
            $table->text('business_criteria')->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });

        Schema::create('product_group_required_models', function (Blueprint $table) {
            $table->id();
            $table->foreignId('product_group_id')->constrained('product_groups')->cascadeOnDelete();
            $table->foreignId('device_model_id')->constrained('device_models')->cascadeOnDelete();
            $table->timestamps();

            $table->unique(['product_group_id', 'device_model_id'], 'pg_req_model_unique');
        });

        Schema::create('product_group_branch_configs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('product_group_id')->constrained('product_groups')->cascadeOnDelete();
            $table->foreignId('branch_id')->constrained('branches')->cascadeOnDelete();
            $table->integer('manual_min_stock')->nullable();
            $table->unsignedSmallInteger('lead_time_days_override')->nullable();
            $table->unsignedSmallInteger('safety_days_override')->nullable();
            $table->timestamps();

            $table->unique(['product_group_id', 'branch_id'], 'pg_branch_cfg_unique');
        });

        Schema::create('product_group_substitutions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('source_group_id')->constrained('product_groups')->cascadeOnDelete();
            $table->foreignId('target_group_id')->constrained('product_groups')->cascadeOnDelete();
            $table->boolean('is_approved')->default(true);
            $table->string('approved_by', 100)->nullable();
            $table->timestamp('approved_at')->nullable();
            $table->text('notes')->nullable();
            $table->timestamps();

            $table->unique(['source_group_id', 'target_group_id'], 'pg_sub_pair_unique');
        });

        Schema::create('item_enrichments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('item_id')->unique()->constrained('ketoko_items')->cascadeOnDelete();
            $table->foreignId('category_id')->nullable()->constrained('categories')->nullOnDelete();
            $table->foreignId('product_group_id')->nullable()->constrained('product_groups')->nullOnDelete();
            $table->string('product_brand', 100)->nullable();
            $table->string('grade', 60)->nullable();
            $table->string('variant', 100)->nullable();
            $table->string('display_name', 255)->nullable();
            $table->text('search_aliases')->nullable();
            $table->boolean('is_purchasable')->default(true);
            $table->string('lifecycle_status', 30)->default('active'); // active, phase_out, discontinued
            $table->text('notes')->nullable();
            $table->timestamps();

            $table->index('product_group_id');
        });

        Schema::create('item_compatibilities', function (Blueprint $table) {
            $table->id();
            $table->foreignId('item_id')->constrained('ketoko_items')->cascadeOnDelete();
            $table->foreignId('device_model_id')->constrained('device_models')->cascadeOnDelete();
            $table->string('claim_status', 30)->default('verified'); // verified, unverified, conditional, incompatible
            $table->string('evidence_source', 120)->nullable();
            $table->text('notes')->nullable();
            $table->timestamp('reviewed_at')->nullable();
            $table->timestamps();

            $table->unique(['item_id', 'device_model_id'], 'item_compat_unique');
        });

        Schema::create('planning_cart_sessions', function (Blueprint $table) {
            $table->id();
            $table->string('title', 160);
            $table->string('status', 30)->default('active'); // active, completed, cancelled
            $table->timestamp('closed_at')->nullable();
            $table->text('notes')->nullable();
            $table->timestamps();
        });

        Schema::create('planning_cart_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('session_id')->constrained('planning_cart_sessions')->cascadeOnDelete();
            $table->foreignId('need_group_id')->nullable()->constrained('product_groups')->nullOnDelete();
            $table->foreignId('fulfilling_item_id')->constrained('ketoko_items')->cascadeOnDelete();
            $table->boolean('is_cross_group')->default(false);
            $table->integer('qty_final');
            $table->integer('auto_qty_at_add')->nullable();
            $table->unsignedSmallInteger('analysis_period_days')->default(30);
            $table->json('analysis_basis_json')->nullable();
            $table->string('status', 30)->default('active'); // active, completed, cancelled
            $table->timestamp('closed_at')->nullable();
            $table->timestamps();

            $table->index(['status', 'need_group_id']);
            $table->index(['status', 'fulfilling_item_id']);
        });

        Schema::create('app_planning_settings', function (Blueprint $table) {
            $table->id();
            $table->string('setting_key', 80)->unique();
            $table->text('setting_value');
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('app_planning_settings');
        Schema::dropIfExists('planning_cart_items');
        Schema::dropIfExists('planning_cart_sessions');
        Schema::dropIfExists('item_compatibilities');
        Schema::dropIfExists('item_enrichments');
        Schema::dropIfExists('product_group_substitutions');
        Schema::dropIfExists('product_group_branch_configs');
        Schema::dropIfExists('product_group_required_models');
        Schema::dropIfExists('product_groups');
        Schema::dropIfExists('device_models');
        Schema::dropIfExists('device_brands');
        Schema::dropIfExists('categories');
    }
};
