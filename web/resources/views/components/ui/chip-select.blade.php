@props([
    'id',
    'name',
    'label',
    'options' => [],
    'selected' => [],
    'placeholder' => 'Cari & pilih...',
    'helpTitle' => null,
    'helpDescription' => null,
    'emptyText' => 'Opsi tidak ditemukan.',
])

@php
    $selectedValues = array_values(array_map('strval', (array) $selected));
@endphp

<div {{ $attributes->class(['ui-chip-picker']) }} id="{{ $id }}" data-ui-chip-picker>
    <div class="ui-chip-head">
        <div class="ui-field-label-row">
            <label class="ui-field-label" for="{{ $id }}-search">{{ $label }}</label>
            @if ($helpDescription)
                <x-ui.info-help :id="$id . '-help'" :title="$helpTitle ?? $label" :description="$helpDescription" />
            @endif
        </div>
        <button type="button" class="ui-btn" data-ui-action="outline" data-ui-tone="neutral" data-ui-size="compact" data-ui-chip-clear hidden>Kosongkan</button>
    </div>

    <div class="ui-chip-combobox" data-ui-chip-combobox>
        <div class="ui-chip-box" data-ui-chip-box>
            <span class="ui-chip-list" data-ui-chip-list aria-live="polite"></span>
            <input type="search" id="{{ $id }}-search" class="ui-chip-input" placeholder="{{ $placeholder }}" autocomplete="off" aria-expanded="false" aria-controls="{{ $id }}-dropdown" data-ui-chip-search>
        </div>

        <div class="ui-chip-dropdown" id="{{ $id }}-dropdown" data-ui-chip-dropdown hidden>
            @foreach ($options as $optValue => $optLabel)
                @php $checked = in_array((string) $optValue, $selectedValues, true); @endphp
                <label class="ui-chip-option" data-ui-chip-item data-label="{{ strtolower((string) $optLabel) }}">
                    <input type="checkbox" name="{{ $name }}" value="{{ $optValue }}" data-chip-label="{{ $optLabel }}" @checked($checked)>
                    <span>{{ $optLabel }}</span>
                </label>
            @endforeach
            <p class="ui-chip-no-match" data-ui-chip-empty hidden>{{ $emptyText }}</p>
        </div>
    </div>
</div>
