<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ItemCompatibility extends Model
{
    protected $fillable = [
        'item_id',
        'device_model_id',
        'claim_status',
        'evidence_source',
        'notes',
        'reviewed_at',
    ];

    protected $casts = [
        'reviewed_at' => 'datetime',
    ];

    public function item(): BelongsTo
    {
        return $this->belongsTo(KetokoItem::class, 'item_id');
    }

    public function deviceModel(): BelongsTo
    {
        return $this->belongsTo(DeviceModel::class);
    }
}
