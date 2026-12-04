<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class AppPlanningSetting extends Model
{
    protected $fillable = ['setting_key', 'setting_value'];

    public static function getValue(string $key, mixed $default = null): mixed
    {
        $row = static::query()->where('setting_key', $key)->first();

        return $row ? $row->setting_value : $default;
    }

    public static function setValue(string $key, mixed $value): void
    {
        static::query()->updateOrCreate(
            ['setting_key' => $key],
            ['setting_value' => is_array($value) ? json_encode($value) : (string) $value]
        );
    }
}
