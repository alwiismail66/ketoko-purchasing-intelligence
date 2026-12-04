@props([
    'label',
    'value',
    'sub' => null,
    'feature' => false,
    'tone' => null, // danger, warning, monitor, success
])
@php
    $valueColor = match ($tone) {
        'danger' => 'color: var(--palette-crimson-600);',
        'warning' => 'color: var(--palette-golden-tainoi-600);',
        'monitor' => 'color: var(--palette-lavender-600);',
        'success' => 'color: var(--palette-aquamarine-700);',
        default => '',
    };
@endphp
<div {{ $attributes->class(['ui-metric-card', 'ui-metric-card--feature' => $feature]) }}>
    <div class="ui-metric-label">{{ $label }}</div>
    <div class="ui-metric-value" @if(!$feature && $valueColor) style="{{ $valueColor }}" @endif>{{ $value }}</div>
    @if($sub)
        <div class="ui-metric-sub">{{ $sub }}</div>
    @endif
</div>
