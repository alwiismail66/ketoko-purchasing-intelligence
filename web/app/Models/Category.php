<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class Category extends Model
{
    protected $fillable = [
        'parent_id',
        'name',
        'slug',
        'aliases',
        'is_active',
        'notes',
    ];

    protected $casts = [
        'is_active' => 'boolean',
    ];

    public function parent(): BelongsTo
    {
        return $this->belongsTo(Category::class, 'parent_id');
    }

    public function children(): HasMany
    {
        return $this->hasMany(Category::class, 'parent_id')->orderBy('name');
    }

    public function explicitBrands(): BelongsToMany
    {
        return $this->belongsToMany(Brand::class, 'brand_category')->withTimestamps();
    }

    public function movementThreshold(): HasOne
    {
        return $this->hasOne(MovementThreshold::class, 'category_id');
    }

    public function itemEnrichments(): HasMany
    {
        return $this->hasMany(ItemEnrichment::class, 'category_id');
    }

    public function productGroups(): HasMany
    {
        return $this->hasMany(ProductGroup::class, 'category_id');
    }

    public function getFullPathAttribute(): string
    {
        return $this->parent ? ($this->parent->name.' → '.$this->name) : $this->name;
    }

    /**
     * Return this category's ID plus all direct child IDs (CAT-01: max 2 levels).
     *
     * @return array<int, int>
     */
    public function selfAndChildIds(): array
    {
        $childIds = $this->children()->pluck('id')->all();

        return array_values(array_unique(array_merge([$this->id], $childIds)));
    }
}
