@props([
    'variant' => 'standard', // standard, wide, compact
    'frame' => null,         // boxed, bleed
    'label' => null,
    'sticky' => null,        // auto, none
    'tableClass' => '',
])
@php
    $resolvedVariant = in_array($variant, ['standard', 'wide', 'compact'], true) ? $variant : 'standard';
    $resolvedFrame = in_array($frame, ['boxed', 'bleed'], true)
        ? $frame
        : ($resolvedVariant === 'wide' ? 'bleed' : 'boxed');
    $resolvedSticky = in_array($sticky, ['auto', 'none'], true)
        ? $sticky
        : ($resolvedVariant === 'compact' ? 'none' : 'auto');
@endphp
<div {{ $attributes->class(['ui-data-scroll']) }}
     data-table-frame="{{ $resolvedFrame }}"
     data-table-variant="{{ $resolvedVariant }}"
     @if($resolvedSticky === 'auto') data-ui-table-sticky @endif
     tabindex="0"
     role="region"
     @if($label) aria-label="{{ $label }}" @endif>
    <table class="{{ trim('ui-data-table ' . $tableClass) }}"
           data-ui-table
           data-table-variant="{{ $resolvedVariant }}"
           @if($resolvedSticky === 'none') data-table-sticky="none" @endif>
        @if($label)
            <caption class="sr-only">{{ $label }}</caption>
        @endif
        {{ $slot }}
    </table>
</div>
