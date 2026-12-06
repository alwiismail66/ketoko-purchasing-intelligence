<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ItemBranchRack extends Model
{
    protected $fillable = [
        'ketoko_item_id',
        'branch_id',
        'rack_code',
    ];

    public function item(): BelongsTo
    {
        return $this->belongsTo(KetokoItem::class, 'ketoko_item_id');
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }
}
