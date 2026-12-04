<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class KetokoStockSnapshot extends Model
{
    protected $fillable = [
        'item_id',
        'branch_id',
        'stock_qty',
        'stock_value',
        'avg_cost',
        'batch_id',
        'snapshot_at',
    ];

    protected $casts = [
        'stock_qty' => 'integer',
        'stock_value' => 'decimal:2',
        'avg_cost' => 'decimal:2',
        'snapshot_at' => 'datetime',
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
