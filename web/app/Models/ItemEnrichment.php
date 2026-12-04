<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ItemEnrichment extends Model
{
    protected $fillable = [
        'item_id',
        'category_id',
        'product_group_id',
        'brand_id',
        'brand_state',
        'product_brand',
        'grade',
        'variant',
        'display_name',
        'search_aliases',
        'is_purchasable',
        'lifecycle_status',
        'notes',
    ];

    protected $casts = [
        'is_purchasable' => 'boolean',
    ];

    public function item(): BelongsTo
    {
        return $this->belongsTo(KetokoItem::class, 'item_id');
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(Category::class);
    }

    public function group(): BelongsTo
    {
        return $this->belongsTo(ProductGroup::class, 'product_group_id');
    }

    public function brand(): BelongsTo
    {
        return $this->belongsTo(Brand::class, 'brand_id');
    }

    /**
     * Human-readable brand label distinguishing Unbranded vs Unknown (BRD-06).
     */
    public function getBrandLabelAttribute(): string
    {
        if ($this->brand_state === 'named' && $this->brand) {
            return $this->brand->name;
        }
        if ($this->brand_state === 'unbranded') {
            return 'Tanpa Merek';
        }
        if ($this->product_brand) {
            return $this->product_brand;
        }

        return 'Belum Diketahui';
    }
}
