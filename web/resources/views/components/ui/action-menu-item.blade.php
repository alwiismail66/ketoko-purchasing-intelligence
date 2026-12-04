@props([
    'href' => null,
    'icon' => null,
    'separated' => false,
    'danger' => false,
    'type' => 'button',
])

<li @class(['ui-action-separated' => $separated])>
    @if ($href)
        <a {{ $attributes->class(['ui-action-item', 'is-danger' => $danger])->merge(['href' => $href]) }}>
            @if ($icon)<x-ui.icon :name="$icon" />@endif
            <span>{{ $slot }}</span>
        </a>
    @else
        <button {{ $attributes->class(['ui-action-item', 'is-danger' => $danger])->merge(['type' => $type]) }}>
            @if ($icon)<x-ui.icon :name="$icon" />@endif
            <span>{{ $slot }}</span>
        </button>
    @endif
</li>
