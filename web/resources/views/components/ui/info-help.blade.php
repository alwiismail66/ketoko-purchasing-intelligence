@props([
    'id',
    'title',
    'description',
    'triggerText' => null,
    'triggerTone' => 'neutral', // sub, warn, neutral
    'triggerIcon' => null,
])

@if($triggerText)
    <button type="button"
            class="ui-micro-pill-btn ui-micro-pill-btn--{{ $triggerTone }}"
            data-ui-help-open="{{ $id }}"
            aria-label="{{ $title }}"
            title="Klik untuk penjelasan: {{ $title }}">
        @if($triggerIcon)<x-ui.icon :name="$triggerIcon" />@endif
        <span>{{ $triggerText }}</span>
    </button>
@else
    <button type="button" class="ui-info-help-btn" data-ui-help-open="{{ $id }}" aria-label="Bantuan: {{ $title }}" title="{{ $title }}">?</button>
@endif

<dialog id="{{ $id }}" class="ui-help-dialog" aria-labelledby="{{ $id }}-title">
    <div class="ui-help-dialog-head">
        <h3 id="{{ $id }}-title">{{ $title }}</h3>
        <button type="button" class="ui-btn" data-ui-action="ghost" data-ui-tone="neutral" data-ui-size="compact" data-ui-help-close aria-label="Tutup">&times;</button>
    </div>
    <p class="ui-help-dialog-body">{{ $description }}</p>
</dialog>
