<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class KetokoImportBatch extends Model
{
    protected $fillable = [
        'import_type',
        'branch_id',
        'period_start',
        'period_end',
        'calendar_days',
        'original_filename',
        'file_sha256',
        'archive_disk',
        'archive_path',
        'original_size_bytes',
        'compressed_size_bytes',
        'row_count',
        'status',
        'notes',
        'imported_at',
        'rolled_back_at',
        'rollback_reason',
    ];

    protected $casts = [
        'period_start' => 'date',
        'period_end' => 'date',
        'calendar_days' => 'integer',
        'original_size_bytes' => 'integer',
        'compressed_size_bytes' => 'integer',
        'row_count' => 'integer',
        'imported_at' => 'datetime',
        'rolled_back_at' => 'datetime',
    ];

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }

    public function hasArchive(): bool
    {
        return ! empty($this->archive_disk) && ! empty($this->archive_path);
    }

    public function shortHash(): string
    {
        return $this->file_sha256 ? substr($this->file_sha256, 0, 10) : '—';
    }
}
