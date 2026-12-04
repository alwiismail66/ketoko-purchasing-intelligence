<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('branches', function (Blueprint $table) {
            $table->id();
            $table->string('code', 20)->unique();
            $table->string('name', 120);
            $table->string('role_type', 40)->default('branch'); // main, branch, warehouse, backoffice
            $table->boolean('is_active')->default(true);
            $table->unsignedSmallInteger('sort_order')->default(0);
            $table->timestamps();
        });

        Schema::create('ketoko_import_batches', function (Blueprint $table) {
            $table->id();
            $table->string('import_type', 40); // mutasi_stock, sales_branch, simulation_seed
            $table->foreignId('branch_id')->nullable()->constrained('branches')->nullOnDelete();
            $table->date('period_start')->nullable();
            $table->date('period_end')->nullable();
            $table->unsignedSmallInteger('calendar_days')->nullable();
            $table->string('original_filename')->nullable();
            $table->unsignedInteger('row_count')->default(0);
            $table->string('status', 30)->default('completed');
            $table->text('notes')->nullable();
            $table->timestamp('imported_at');
            $table->timestamps();

            $table->index(['import_type', 'imported_at']);
        });

        Schema::create('ketoko_items', function (Blueprint $table) {
            $table->id();
            $table->string('ketoko_code', 80)->unique();
            $table->string('name', 255);
            $table->string('unit', 30)->default('PCS');
            $table->string('ketoko_category', 120)->nullable();
            $table->string('ketoko_brand', 120)->nullable();
            $table->foreignId('last_seen_batch_id')->nullable()->constrained('ketoko_import_batches')->nullOnDelete();
            $table->string('sync_status', 30)->default('active'); // active, missing_review
            $table->timestamps();

            $table->index('sync_status');
        });

        Schema::create('ketoko_stock_snapshots', function (Blueprint $table) {
            $table->id();
            $table->foreignId('item_id')->constrained('ketoko_items')->cascadeOnDelete();
            $table->foreignId('branch_id')->constrained('branches')->cascadeOnDelete();
            $table->integer('stock_qty')->default(0);
            $table->decimal('stock_value', 18, 2)->default(0);
            $table->decimal('avg_cost', 18, 2)->nullable();
            $table->foreignId('batch_id')->constrained('ketoko_import_batches')->cascadeOnDelete();
            $table->timestamp('snapshot_at');
            $table->timestamps();

            $table->unique(['item_id', 'branch_id', 'batch_id']);
            $table->index(['branch_id', 'item_id']);
        });

        Schema::create('ketoko_sales_records', function (Blueprint $table) {
            $table->id();
            $table->foreignId('item_id')->constrained('ketoko_items')->cascadeOnDelete();
            $table->foreignId('branch_id')->constrained('branches')->cascadeOnDelete();
            $table->date('period_start');
            $table->date('period_end');
            $table->unsignedSmallInteger('calendar_days');
            $table->integer('sold_qty')->default(0);
            $table->decimal('sold_revenue', 18, 2)->default(0);
            $table->foreignId('batch_id')->constrained('ketoko_import_batches')->cascadeOnDelete();
            $table->timestamps();

            $table->index(['branch_id', 'calendar_days', 'item_id']);
            $table->index(['batch_id', 'item_id']);
        });

        Schema::create('ketoko_price_references', function (Blueprint $table) {
            $table->id();
            $table->foreignId('item_id')->constrained('ketoko_items')->cascadeOnDelete();
            $table->string('source_type', 40); // supplier_price, last_purchase, hpp_avg
            $table->decimal('unit_price', 18, 2);
            $table->date('effective_date')->nullable();
            $table->foreignId('batch_id')->nullable()->constrained('ketoko_import_batches')->nullOnDelete();
            $table->timestamps();

            $table->index(['item_id', 'source_type']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('ketoko_price_references');
        Schema::dropIfExists('ketoko_sales_records');
        Schema::dropIfExists('ketoko_stock_snapshots');
        Schema::dropIfExists('ketoko_items');
        Schema::dropIfExists('ketoko_import_batches');
        Schema::dropIfExists('branches');
    }
};
