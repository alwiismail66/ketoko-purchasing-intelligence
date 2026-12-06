<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('item_branch_racks', function (Blueprint $table) {
            $table->id();
            $table->foreignId('ketoko_item_id')->constrained('ketoko_items')->cascadeOnDelete();
            $table->foreignId('branch_id')->constrained('branches')->cascadeOnDelete();
            $table->string('rack_code', 60);
            $table->timestamps();

            $table->unique(['ketoko_item_id', 'branch_id'], 'item_branch_racks_unique');
            $table->index(['branch_id', 'rack_code'], 'item_branch_racks_branch_code_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('item_branch_racks');
    }
};
