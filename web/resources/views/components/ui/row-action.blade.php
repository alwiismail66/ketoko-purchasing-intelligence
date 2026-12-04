@props(['href' => null, 'type' => 'button', 'variant' => 'soft', 'tone' => 'primary', 'icon' => null])
<x-ui.button
    :href="$href"
    :type="$type"
    :variant="$variant"
    :tone="$tone"
    size="compact"
    :icon="$icon"
    {{ $attributes }}>
    {{ $slot }}
</x-ui.button>
