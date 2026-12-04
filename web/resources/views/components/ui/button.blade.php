@props([
    'href' => null,
    'type' => 'button',
    'variant' => 'solid', // solid, soft, outline, ghost
    'tone' => 'primary',  // primary, tertiary, neutral, danger, success
    'size' => 'normal',   // normal, compact, field
    'icon' => null,
])
@if($href)
    <a href="{{ $href }}"
       {{ $attributes->class(['ui-btn']) }}
       data-ui-action="{{ $variant }}"
       data-ui-tone="{{ $tone }}"
       data-ui-size="{{ $size }}">
        @if($icon)<x-ui.icon :name="$icon" />@endif
        <span>{{ $slot }}</span>
    </a>
@else
    <button type="{{ $type }}"
            {{ $attributes->class(['ui-btn']) }}
            data-ui-action="{{ $variant }}"
            data-ui-tone="{{ $tone }}"
            data-ui-size="{{ $size }}">
        @if($icon)<x-ui.icon :name="$icon" />@endif
        <span>{{ $slot }}</span>
    </button>
@endif
