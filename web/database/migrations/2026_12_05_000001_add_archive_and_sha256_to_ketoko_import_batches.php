<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('ketoko_import_batches', function (Blueprint $table) {
            $table->string('file_sha256', 64)->nullable()->after('original_filename')->index();
            $table->string('archive_disk', 40)->nullable()->after('file_sha256');
            $table->string('archive_path', 255)->nullable()->after('archive_disk');
            $table->unsignedBigInteger('original_size_bytes')->nullable()->after('archive_path');
            $table->unsignedBigInteger('compressed_size_bytes')->nullable()->after('original_size_bytes');
            $table->timestamp('rolled_back_at')->nullable()->after('imported_at');
            $table->string('rollback_reason', 300)->nullable()->after('rolled_back_at');
        });
    }

    public function down(): void
    {
        Schema::table('ketoko_import_batches', function (Blueprint $table) {
            $table->dropIndex(['file_sha256']);
            $table->dropColumn([
                'file_sha256',
                'archive_disk',
                'archive_path',
                'original_size_bytes',
                'compressed_size_bytes',
                'rolled_back_at',
                'rollback_reason',
            ]);
        });
    }
};
