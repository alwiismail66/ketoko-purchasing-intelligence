<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class MovementThreshold extends Model
{
    protected $fillable = [
        'category_id',
        'group_fast_min_30d',
        'group_medium_min_30d',
        'sku_fast_min_30d',
        'sku_medium_min_30d',
    ];

    protected $casts = [
        'group_fast_min_30d' => 'float',
        'group_medium_min_30d' => 'float',
        'sku_fast_min_30d' => 'float',
        'sku_medium_min_30d' => 'float',
    ];

    public function category(): BelongsTo
    {
        return $this->belongsTo(Category::class, 'category_id');
    }

    /**
     * Resolve effective movement threshold using inheritance: subcategory -> parent -> global (MOV-04).
     *
     * @return array{group_fast: float, group_medium: float, sku_fast: float, sku_medium: float, source: string}
     */
    public static function resolveForCategory(?Category $category, ?self $global = null, ?array $byCategoryId = null): array
    {
        $global ??= static::query()->whereNull('category_id')->first();
        $fallback = [
            'group_fast' => (float) ($global?->group_fast_min_30d ?? 30.0),
            'group_medium' => (float) ($global?->group_medium_min_30d ?? 10.0),
            'sku_fast' => (float) ($global?->sku_fast_min_30d ?? 15.0),
            'sku_medium' => (float) ($global?->sku_medium_min_30d ?? 3.0),
            'source' => 'Default Global',
        ];

        if (! $category) {
            return $fallback;
        }

        $own = $byCategoryId !== null
            ? ($byCategoryId[$category->id] ?? null)
            : static::query()->where('category_id', $category->id)->first();

        if ($own) {
            return [
                'group_fast' => (float) $own->group_fast_min_30d,
                'group_medium' => (float) $own->group_medium_min_30d,
                'sku_fast' => (float) $own->sku_fast_min_30d,
                'sku_medium' => (float) $own->sku_medium_min_30d,
                'source' => 'Override Kategori',
            ];
        }

        if ($category->parent_id) {
            $parentRule = $byCategoryId !== null
                ? ($byCategoryId[$category->parent_id] ?? null)
                : static::query()->where('category_id', $category->parent_id)->first();

            if ($parentRule) {
                $parentName = $category->parent?->name ?? 'Induk';

                return [
                    'group_fast' => (float) $parentRule->group_fast_min_30d,
                    'group_medium' => (float) $parentRule->group_medium_min_30d,
                    'sku_fast' => (float) $parentRule->sku_fast_min_30d,
                    'sku_medium' => (float) $parentRule->sku_medium_min_30d,
                    'source' => "Ikut Induk ({$parentName})",
                ];
            }
        }

        return $fallback;
    }
}

