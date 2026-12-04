@props([
    'label' => 'Menu aksi',
    'heading' => null,
    'closeLabel' => 'Tutup menu',
])

<details {{ $attributes->class(['ui-actions']) }} data-ui-actions>
    <summary aria-label="{{ $label }}" aria-expanded="false" title="{{ $label }}">
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <circle cx="12" cy="5" r="1.8" />
            <circle cx="12" cy="12" r="1.8" />
            <circle cx="12" cy="19" r="1.8" />
        </svg>
    </summary>
    <div class="ui-action-popover" data-ui-action-menu hidden>
        <div class="ui-action-heading">
            <strong>{{ $heading ?? $label }}</strong>
            <button type="button" data-close-row-actions aria-label="{{ $closeLabel }}">
                <x-ui.icon name="close" />
            </button>
        </div>
        <ul>{{ $slot }}</ul>
    </div>
</details>
