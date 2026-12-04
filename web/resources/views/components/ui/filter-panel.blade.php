@props([
    'summary' => 'Filter data',
    'startClosed' => false,
])
<details {{ $attributes->class(['ui-filter-disclosure']) }} data-ui-filter-panel @if($startClosed) data-start-closed @endif>
    <summary>
        <span class="ui-filter-panel-context">
            <span class="ui-filter-panel-heading">
                <x-ui.icon name="sliders" class="w-4 h-4" />
                <span>Filter</span>
            </span>
            <span class="ui-filter-panel-summary">{{ $summary }}</span>
        </span>
        <span class="ui-filter-panel-toggle">
            <span class="ui-filter-draft-badge" data-ui-filter-draft hidden>Belum diterapkan</span>
            <span class="ui-filter-toggle-open">Ubah filter</span>
            <span class="ui-filter-toggle-close">Sembunyikan</span>
            <x-ui.icon name="chevron-down" class="ui-filter-chevron w-4 h-4 transition-transform" />
        </span>
    </summary>
    <div class="ui-filter-body">
        {{ $slot }}
    </div>
</details>
