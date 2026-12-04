@props([
    'target',
    'label' => 'tabel',
    'filterForm' => null,
    'activeFilterCount' => 0,
])
<span class="ui-table-toolbar-actions">
    @if($filterForm)
        <button type="button"
                class="ui-btn"
                data-ui-action="outline"
                data-ui-tone="neutral"
                data-ui-size="compact"
                data-ui-open-filter-drawer="{{ $filterForm }}"
                title="Buka Filter Drawer">
            <x-ui.icon name="sliders" />
            <span>Filter</span>
            @if($activeFilterCount > 0)
                <span class="ui-badge ui-badge--sub">{{ $activeFilterCount }}</span>
            @endif
        </button>
    @endif
    <button type="button"
            class="ui-btn"
            data-ui-action="ghost"
            data-ui-tone="neutral"
            data-ui-size="compact"
            data-ui-table-expand="{{ $target }}"
            aria-expanded="false"
            title="Perluas {{ $label }} (Mode Fokus Layar Penuh)">
        <span data-expand-open class="inline-flex items-center gap-1.5">
            <x-ui.icon name="expand" />
            <span class="hidden sm:inline">Perluas</span>
        </span>
        <span data-expand-close hidden class="inline-flex items-center gap-1.5">
            <x-ui.icon name="close" />
            <span>Tutup</span>
        </span>
    </button>
</span>
