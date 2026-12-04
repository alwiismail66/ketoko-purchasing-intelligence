@props(['items' => [], 'label' => 'Navigasi bagian'])
<nav class="ui-section-nav" aria-label="{{ $label }}">
    @foreach($items as $item)
        <a href="{{ $item['href'] }}"
           class="ui-section-nav-link"
           @if(!empty($item['active'])) aria-current="page" @endif>
            <span>{{ $item['label'] }}</span>
            @if(isset($item['count']))
                <span class="ui-section-nav-count">{{ $item['count'] }}</span>
            @endif
        </a>
    @endforeach
</nav>
