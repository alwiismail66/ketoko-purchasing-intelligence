<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class KetokoSalesRecord extends Model
{
    protected $fillable = [
        'item_id',
        'branch_id',
        'period_start',
        'period_end',
        'calendar_days',
        'sold_qty',
        'sold_revenue',
        'batch_id',
    ];

    protected $casts = [
        'period_start' => 'date',
        'period_end' => 'date',
        'calendar_days' => 'integer',
        'sold_qty' => 'integer',
        'sold_revenue' => 'decimal:2',
    ];

    public function item(): BelongsTo
    {
        return $this->belongsTo(KetokoItem::class, 'item_id');
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }
}
