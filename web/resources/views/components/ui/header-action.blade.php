@props(['href' => null, 'type' => 'button', 'primary' => true, 'icon' => null])
<x-ui.button
    :href="$href"
    :type="$type"
    :variant="$primary ? 'solid' : 'soft'"
    :tone="$primary ? 'primary' : 'tertiary'"
    size="normal"
    :icon="$icon"
    {{ $attributes }}>
    {{ $slot }}
</x-ui.button>
