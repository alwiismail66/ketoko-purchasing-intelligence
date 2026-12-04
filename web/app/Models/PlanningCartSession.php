<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class PlanningCartSession extends Model
{
    protected $fillable = ['title', 'status', 'closed_at', 'notes'];

    protected $casts = [
        'closed_at' => 'datetime',
    ];

    public function items(): HasMany
    {
        return $this->hasMany(PlanningCartItem::class, 'session_id');
    }
}
