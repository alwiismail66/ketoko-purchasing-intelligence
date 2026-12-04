<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ProductGroup extends Model
{
    protected $fillable = [
        'name',
        'category_id',
        'min_stock_mode',
        'lead_time_days_override',
        'safety_days_override',
        'business_criteria',
        'is_active',
    ];

    protected $casts = [
        'lead_time_days_override' => 'integer',
        'safety_days_override' => 'integer',
        'is_active' => 'boolean',
    ];

    public function category(): BelongsTo
    {
        return $this->belongsTo(Category::class);
    }

    public function requiredModels(): BelongsToMany
    {
        return $this->belongsToMany(DeviceModel::class, 'product_group_required_models');
    }

    public function branchConfigs(): HasMany
    {
        return $this->hasMany(ProductGroupBranchConfig::class);
    }

    public function itemEnrichments(): HasMany
    {
        return $this->hasMany(ItemEnrichment::class);
    }

    public function outgoingSubstitutions(): HasMany
    {
        return $this->hasMany(ProductGroupSubstitution::class, 'source_group_id');
    }

    public function incomingSubstitutions(): HasMany
    {
        return $this->hasMany(ProductGroupSubstitution::class, 'target_group_id');
    }
}
