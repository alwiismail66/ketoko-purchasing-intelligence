<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ItemBranchConfig extends Model
{
    protected $fillable = [
        'item_id',
        'branch_id',
        'min_stock_mode',
        'manual_min_stock',
        'lead_time_days_override',
    ];

    protected $casts = [
        'manual_min_stock' => 'integer',
        'lead_time_days_override' => 'integer',
    ];

    public function item(): BelongsTo
    {
        return $this->belongsTo(KetokoItem::class, 'item_id');
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class, 'branch_id');
    }
}

