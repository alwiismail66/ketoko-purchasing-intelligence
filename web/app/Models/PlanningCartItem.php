<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PlanningCartItem extends Model
{
    protected $fillable = [
        'session_id',
        'need_group_id',
        'fulfilling_item_id',
        'is_cross_group',
        'qty_final',
        'auto_qty_at_add',
        'analysis_period_days',
        'analysis_basis_json',
        'status',
        'closed_at',
    ];

    protected $casts = [
        'is_cross_group' => 'boolean',
        'qty_final' => 'integer',
        'auto_qty_at_add' => 'integer',
        'analysis_period_days' => 'integer',
        'analysis_basis_json' => 'array',
        'closed_at' => 'datetime',
    ];

    public function session(): BelongsTo
    {
        return $this->belongsTo(PlanningCartSession::class, 'session_id');
    }

    public function needGroup(): BelongsTo
    {
        return $this->belongsTo(ProductGroup::class, 'need_group_id');
    }

    public function fulfillingItem(): BelongsTo
    {
        return $this->belongsTo(KetokoItem::class, 'fulfilling_item_id');
    }
}
