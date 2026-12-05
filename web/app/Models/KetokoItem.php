<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class KetokoItem extends Model
{
    protected $fillable = [
        'ketoko_code',
        'name',
        'unit',
        'ketoko_category',
        'ketoko_brand',
        'last_seen_batch_id',
        'sync_status',
    ];

    public function enrichment(): HasOne
    {
        return $this->hasOne(ItemEnrichment::class, 'item_id');
    }

    public function compatibilities(): HasMany
    {
        return $this->hasMany(ItemCompatibility::class, 'item_id');
    }

    public function variantValues(): BelongsToMany
    {
        return $this->belongsToMany(VariantValue::class, 'item_variant_values', 'item_id', 'variant_value_id')
            ->withPivot('variant_type_id')
            ->withTimestamps();
    }

    public function branchConfigs(): HasMany
    {
        return $this->hasMany(ItemBranchConfig::class, 'item_id');
    }

    public function itemSuppliers(): HasMany
    {
        return $this->hasMany(ItemSupplier::class, 'item_id');
    }

    public function stockSnapshots(): HasMany
    {
        return $this->hasMany(KetokoStockSnapshot::class, 'item_id');
    }

    public function salesRecords(): HasMany
    {
        return $this->hasMany(KetokoSalesRecord::class, 'item_id');
    }

    public function priceReferences(): HasMany
    {
        return $this->hasMany(KetokoPriceReference::class, 'item_id');
    }

    public function getEffectiveDisplayNameAttribute(): string
    {
        return $this->enrichment?->display_name
            ?: ($this->enrichment?->full_name ?: $this->name);
    }

    public function getEffectiveFullNameAttribute(): string
    {
        return $this->enrichment?->full_name
            ?: ($this->enrichment?->display_name ?: $this->name);
    }
}
