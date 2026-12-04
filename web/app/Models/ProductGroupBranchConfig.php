<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ProductGroupBranchConfig extends Model
{
    protected $fillable = [
        'product_group_id',
        'branch_id',
        'manual_min_stock',
        'lead_time_days_override',
        'safety_days_override',
    ];

    protected $casts = [
        'manual_min_stock' => 'integer',
        'lead_time_days_override' => 'integer',
        'safety_days_override' => 'integer',
    ];

    public function group(): BelongsTo
    {
        return $this->belongsTo(ProductGroup::class, 'product_group_id');
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }
}
