<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ItemSupplier extends Model
{
    protected $fillable = [
        'item_id',
        'supplier_id',
        'supplier_sku_code',
        'lead_time_days',
        'reference_price',
        'is_reference',
        'notes',
    ];

    protected $casts = [
        'lead_time_days' => 'integer',
        'reference_price' => 'float',
        'is_reference' => 'boolean',
    ];

    public function item(): BelongsTo
    {
        return $this->belongsTo(KetokoItem::class, 'item_id');
    }

    public function supplier(): BelongsTo
    {
        return $this->belongsTo(Supplier::class, 'supplier_id');
    }
}

