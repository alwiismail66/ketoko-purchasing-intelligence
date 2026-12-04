<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class BrandAlias extends Model
{
    protected $fillable = ['brand_id', 'alias_name'];

    public function brand(): BelongsTo
    {
        return $this->belongsTo(Brand::class);
    }
}
