@props([
    'label',
    'value',
    'sub' => null,
    'variant' => 'soft-glow', // soft-glow (Style B default), feature (Style A), corner-tint (Style C), plain (Style D)
    'feature' => false,
    'plain' => false,
    'tone' => 'primary', // primary, danger, warning, monitor, success, neutral
    'icon' => null,
    'href' => null,
    'active' => false,
])

@php
    $resolvedVariant = $feature ? 'feature' : ($plain ? 'plain' : $variant);
    $toneClass = ($resolvedVariant !== 'feature' && $resolvedVariant !== 'plain' && $tone) ? 'ui-metric-card--' . $tone : null;
    $classes = [
        'ui-metric-card',
        'ui-metric-card--' . $resolvedVariant,
        $toneClass,
        'ui-metric-card--interactive' => filled($href),
    ];
@endphp

@if($href)
    <a href="{{ $href }}" @if($active) aria-current="true" @endif {{ $attributes->class($classes) }}>
        @if($icon)
            <span class="ui-metric-icon" aria-hidden="true"><x-ui.icon :name="$icon" /></span>
        @endif
        <div class="ui-metric-label">{{ $label }}</div>
        <div class="ui-metric-value">{{ $value }}</div>
        @if($sub)
            <div class="ui-metric-sub">{{ $sub }}</div>
        @endif
    </a>
@else
    <div {{ $attributes->class($classes) }}>
        @if($icon)
            <span class="ui-metric-icon" aria-hidden="true"><x-ui.icon :name="$icon" /></span>
        @endif
        <div class="ui-metric-label">{{ $label }}</div>
        <div class="ui-metric-value">{{ $value }}</div>
        @if($sub)
            <div class="ui-metric-sub">{{ $sub }}</div>
        @endif
    </div>
@endif
