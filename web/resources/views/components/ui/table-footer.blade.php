@props([
    'total' => 0,
    'page' => 1,
    'perPage' => 25,
    'lastPage' => 1,
    'label' => 'data',
    'pageParam' => 'page',
    'perPageOptions' => null,
    'fragment' => null,
])
@php
    $options = $perPageOptions ?? \App\Support\UiPagination::OPTIONS;
    $firstItem = $total > 0 ? (($page - 1) * $perPage) + 1 : 0;
    $lastItem = $total > 0 ? min($total, $page * $perPage) : 0;
    $frag = $fragment ? '#' . ltrim((string) $fragment, '#') : '';
@endphp
<div class="ui-table-footer">
    <div class="flex flex-wrap items-center gap-4">
        <span>
            Menampilkan <strong>{{ number_format($firstItem, 0, ',', '.') }}–{{ number_format($lastItem, 0, ',', '.') }}</strong>
            dari <strong>{{ number_format($total, 0, ',', '.') }}</strong> {{ $label }}
        </span>

        @if(count($options) > 0 && $total > min($options))
            <div class="ui-per-page" role="group" aria-label="Jumlah baris per halaman">
                <span class="mr-1">Baris:</span>
                @foreach($options as $opt)
                    @php
                        $url = request()->fullUrlWithQuery([$pageParam => 1, 'per_page' => $opt]) . $frag;
                        $isActive = (int) $perPage === (int) $opt;
                    @endphp
                    <a href="{{ $url }}" @class(['ui-per-page-link', 'is-active' => $isActive]) @if($isActive) aria-current="true" @endif>
                        {{ $opt }}
                    </a>
                @endforeach
            </div>
        @endif
    </div>

    @if($lastPage > 1)
        <nav class="flex items-center gap-1.5" aria-label="Navigasi halaman">
            @if($page > 1)
                <a href="{{ request()->fullUrlWithQuery([$pageParam => $page - 1]) . $frag }}" class="ui-per-page-link">
                    <x-ui.icon name="arrow-left" class="w-3.5 h-3.5" />
                </a>
            @endif

            <select class="ui-control !min-h-[28px] !py-0.5 !px-2 !text-xs !w-auto"
                    aria-label="Pilih halaman"
                    onchange="if (this.value) window.location.href = this.value;">
                @for($p = 1; $p <= min($lastPage, 200); $p++)
                    <option value="{{ request()->fullUrlWithQuery([$pageParam => $p]) . $frag }}" @selected($p === (int) $page)>
                        Hal. {{ $p }} / {{ $lastPage }}
                    </option>
                @endfor
            </select>

            @if($page < $lastPage)
                <a href="{{ request()->fullUrlWithQuery([$pageParam => $page + 1]) . $frag }}" class="ui-per-page-link">
                    <x-ui.icon name="chevron-right" class="w-3.5 h-3.5" />
                </a>
            @endif
        </nav>
    @endif
</div>
