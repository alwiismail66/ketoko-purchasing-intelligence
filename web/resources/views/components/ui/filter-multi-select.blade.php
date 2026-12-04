@props([
    'id',
    'name',
    'label',
    'options' => [],
    'shortLabels' => [],
    'selected' => [],
    'placeholder' => 'Semua opsi...',
    'searchPlaceholder' => 'Cari opsi...',
    'emptyText' => 'Opsi tidak ditemukan.',
    'helpTitle' => null,
    'helpDescription' => null,
])

@php
    $selectedValues = array_values(array_map('strval', (array) $selected));
    $selectedCount = count($selectedValues);
    $displayParts = [];
    foreach ($selectedValues as $val) {
        $displayParts[] = $shortLabels[$val] ?? $val;
    }
    $initialSummary = $selectedCount === 0
        ? $placeholder
        : ($selectedCount <= 3
            ? implode(', ', $displayParts)
            : implode(', ', array_slice($displayParts, 0, 2)) . ' +' . ($selectedCount - 2));
@endphp

<div {{ $attributes->class(['ui-fms']) }} id="{{ $id }}" data-ui-fms data-placeholder="{{ $placeholder }}">
    <div class="ui-field-label-row">
        <label class="ui-field-label" for="{{ $id }}-trigger">{{ $label }}</label>
        @if($helpDescription)
            <x-ui.info-help :id="$id . '-help'" :title="$helpTitle ?? $label" :description="$helpDescription" />
        @endif
    </div>

    <button type="button"
            id="{{ $id }}-trigger"
            class="ui-fms-trigger"
            data-ui-fms-trigger
            aria-haspopup="listbox"
            aria-expanded="false">
        <span class="ui-fms-summary {{ $selectedCount === 0 ? 'is-placeholder' : '' }}" data-ui-fms-summary>{{ $initialSummary }}</span>
        <span class="ui-fms-count" data-ui-fms-count @if($selectedCount === 0) hidden @endif>{{ $selectedCount }}</span>
    </button>

    <div class="ui-fms-popover" data-ui-fms-popover hidden>
        <div class="ui-fms-toolbar">
            <div class="ui-fms-quick">
                <button type="button" data-ui-fms-select-all>Pilih Semua</button>
                <button type="button" data-ui-fms-clear>Kosongkan</button>
            </div>
        </div>

        <input type="search"
               class="ui-fms-search"
               data-ui-fms-search
               placeholder="{{ $searchPlaceholder }}"
               autocomplete="off">

        <div class="ui-fms-list" role="listbox" aria-multiselectable="true">
            @foreach($options as $val => $optLabel)
                @php
                    $valStr = (string) $val;
                    $short = (string) ($shortLabels[$val] ?? $valStr);
                    $isChecked = in_array($valStr, $selectedValues, true);
                @endphp
                <label class="ui-fms-option" data-ui-fms-item data-label="{{ strtolower($optLabel . ' ' . $short) }}">
                    <input type="checkbox"
                           name="{{ $name }}"
                           value="{{ $valStr }}"
                           data-short-label="{{ $short }}"
                           @checked($isChecked)>
                    <span>{{ $optLabel }}</span>
                </label>
            @endforeach
        </div>
        <p class="ui-fms-empty" data-ui-fms-empty hidden>{{ $emptyText }}</p>
    </div>
</div>
