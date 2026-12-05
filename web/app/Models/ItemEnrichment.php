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
        'grade_id',
        'grade',
        'variant',
        'display_name',
        'full_name',
        'product_code',
        'search_aliases',
        'is_purchasable',
        'lifecycle_status',
        'planning_lead_time_days',
        'notes',
    ];

    protected $casts = [
        'is_purchasable' => 'boolean',
        'planning_lead_time_days' => 'integer',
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

    public function gradeRef(): BelongsTo
    {
        return $this->belongsTo(ProductGrade::class, 'grade_id');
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
