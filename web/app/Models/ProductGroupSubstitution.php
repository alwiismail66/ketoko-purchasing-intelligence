<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ProductGroupSubstitution extends Model
{
    protected $fillable = [
        'source_group_id',
        'target_group_id',
        'is_approved',
        'approved_by',
        'approved_at',
        'notes',
    ];

    protected $casts = [
        'is_approved' => 'boolean',
        'approved_at' => 'datetime',
    ];

    public function sourceGroup(): BelongsTo
    {
        return $this->belongsTo(ProductGroup::class, 'source_group_id');
    }

    public function targetGroup(): BelongsTo
    {
        return $this->belongsTo(ProductGroup::class, 'target_group_id');
    }
}
