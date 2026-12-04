<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Brand extends Model
{
    protected $fillable = [
        'name',
        'is_device_brand',
        'is_product_brand',
        'is_active',
        'notes',
    ];

    protected $casts = [
        'is_device_brand' => 'boolean',
        'is_product_brand' => 'boolean',
        'is_active' => 'boolean',
    ];

    public function aliases(): HasMany
    {
        return $this->hasMany(BrandAlias::class);
    }

    /**
     * Explicit Brand <-> Category configuration (Hybrid source A, BRD-04).
     */
    public function explicitCategories(): BelongsToMany
    {
        return $this->belongsToMany(Category::class, 'brand_category')->withTimestamps();
    }

    public function deviceModels(): HasMany
    {
        return $this->hasMany(DeviceModel::class, 'brand_id');
    }

    public function itemEnrichments(): HasMany
    {
        return $this->hasMany(ItemEnrichment::class, 'brand_id');
    }

    /**
     * Find potential duplicate brands by normalized name or alias (BRD-10: detect, never auto-merge).
     */
    public static function findDuplicateCandidates(string $name, ?int $ignoreId = null)
    {
        $norm = mb_strtolower(trim($name));
        if ($norm === '') {
            return collect();
        }

        return static::query()
            ->when($ignoreId !== null, fn ($q) => $q->where('id', '!=', $ignoreId))
            ->where(function ($q) use ($norm) {
                $q->whereRaw('LOWER(TRIM(name)) = ?', [$norm])
                    ->orWhereHas('aliases', fn ($a) => $a->whereRaw('LOWER(TRIM(alias_name)) = ?', [$norm]));
            })
            ->get();
    }
}
