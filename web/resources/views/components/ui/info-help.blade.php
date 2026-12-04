@props([
    'id',
    'title',
    'description',
])

<button type="button" class="ui-info-help-btn" data-ui-help-open="{{ $id }}" aria-label="Bantuan: {{ $title }}" title="{{ $title }}">?</button>

<dialog id="{{ $id }}" class="ui-help-dialog" aria-labelledby="{{ $id }}-title">
    <div class="ui-help-dialog-head">
        <h3 id="{{ $id }}-title">{{ $title }}</h3>
        <button type="button" class="ui-btn" data-ui-action="ghost" data-ui-tone="neutral" data-ui-size="compact" data-ui-help-close aria-label="Tutup">&times;</button>
    </div>
    <p class="ui-help-dialog-body">{{ $description }}</p>
</dialog>
