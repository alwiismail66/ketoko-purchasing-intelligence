<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class DeviceModel extends Model
{
    protected $fillable = [
        'device_brand_id',
        'brand_id',
        'name',
        'model_code',
        'aliases',
        'is_active',
    ];

    protected $casts = [
        'is_active' => 'boolean',
    ];

    public function deviceBrand(): BelongsTo
    {
        return $this->belongsTo(DeviceBrand::class, 'device_brand_id');
    }

    /**
     * Shared Master Brand (BRD-01: Device Brand context).
     */
    public function brand(): BelongsTo
    {
        return $this->belongsTo(Brand::class, 'brand_id');
    }

    public function compatibilities(): HasMany
    {
        return $this->hasMany(ItemCompatibility::class, 'device_model_id');
    }

    public function getBrandDisplayNameAttribute(): string
    {
        return $this->brand?->name ?? $this->deviceBrand?->name ?? '-';
    }
}
