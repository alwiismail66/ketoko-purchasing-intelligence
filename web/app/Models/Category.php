<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

class Category extends Model
{
    protected $fillable = ['name', 'slug'];

    public function explicitBrands(): BelongsToMany
    {
        return $this->belongsToMany(Brand::class, 'brand_category')->withTimestamps();
    }
}
