<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Supplier extends Model
{
    protected $fillable = [
        'ketoko_code',
        'name',
        'contact_info',
        'default_lead_time_days',
        'is_active',
        'notes',
    ];

    protected $casts = [
        'default_lead_time_days' => 'integer',
        'is_active' => 'boolean',
    ];
}

