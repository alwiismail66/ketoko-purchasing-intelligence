@props([
    'id',
    'name' => 'csv_file',
    'label' => 'Pilih File CSV',
    'accept' => '.csv,.txt',
    'hint' => 'Format CSV Data-Only dari Stimulsoft (maks. 50 MB)',
    'required' => true,
])

<div class="space-y-1.5">
    <label for="{{ $id }}" class="ui-field-label">{{ $label }}</label>
    <div class="ui-dropzone" data-ui-dropzone>
        <input
            id="{{ $id }}"
            type="file"
            name="{{ $name }}"
            accept="{{ $accept }}"
            @if($required) required @endif
            class="ui-dropzone-input"
            data-ui-dropzone-input>
        <div class="ui-dropzone-icon" aria-hidden="true">
            <x-ui.icon name="upload" class="w-5 h-5" />
        </div>
        <div class="ui-dropzone-copy">
            <div class="ui-dropzone-title" data-ui-dropzone-title>
                Klik untuk memilih file atau seret file ke sini
            </div>
            <div class="ui-dropzone-meta" data-ui-dropzone-meta>
                {{ $hint }}
            </div>
        </div>
        <span class="ui-dropzone-badge" data-ui-dropzone-badge>Pilih File</span>
    </div>
</div>
