<?php

namespace App\Support;

use Illuminate\Http\Request;

class UiPagination
{
    public const DEFAULT_PER_PAGE = 25;

    /** @var array<int, int> */
    public const OPTIONS = [10, 25, 50, 100];

    public static function perPage(Request $request, int $default = self::DEFAULT_PER_PAGE): int
    {
        $requested = (int) $request->input('per_page', $default);

        return in_array($requested, self::OPTIONS, true) ? $requested : $default;
    }
}
