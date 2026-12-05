@php
    $masterNav = [
        [
            'label' => 'Brand',
            'href' => route('brands.index'),
            'active' => request()->routeIs('brands.*'),
        ],
        [
            'label' => 'Kategori',
            'href' => route('masters.categories.index'),
            'active' => request()->routeIs('masters.categories.*'),
        ],
        [
            'label' => 'Model HP',
            'href' => route('masters.device-models.index'),
            'active' => request()->routeIs('masters.device-models.*'),
        ],
        [
            'label' => 'Grade',
            'href' => route('masters.grades.index'),
            'active' => request()->routeIs('masters.grades.*'),
        ],
        [
            'label' => 'Variant',
            'href' => route('masters.variants.index'),
            'active' => request()->routeIs('masters.variants.*'),
        ],
        [
            'label' => 'Supplier',
            'href' => route('masters.suppliers.index'),
            'active' => request()->routeIs('masters.suppliers.*'),
        ],
    ];
@endphp
<div class="ui-card overflow-hidden">
    <x-ui.section-nav :items="$masterNav" label="Navigasi Master Referensi" />
</div>

