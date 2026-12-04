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
        'row_count',
        'status',
        'notes',
        'imported_at',
    ];

    protected $casts = [
        'period_start' => 'date',
        'period_end' => 'date',
        'calendar_days' => 'integer',
        'row_count' => 'integer',
        'imported_at' => 'datetime',
    ];

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }
}
