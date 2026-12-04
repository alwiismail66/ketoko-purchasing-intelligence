@props([
    'id',
    'title',
    'subtitle' => null,
    'description' => null,
    'items' => [],
    'note' => null,
    'tone' => null,        // info, warn, danger, success, neutral
    'dialogIcon' => null,
    'closeText' => 'Mengerti',
    'triggerText' => null,
    'triggerTone' => 'neutral', // sub, warn, neutral
    'triggerIcon' => null,
])

@php
    $resolvedTone = $tone ?? match ($triggerTone) {
        'warn' => 'warn',
        'sub' => 'info',
        default => 'info',
    };
    $resolvedIcon = $dialogIcon ?? $triggerIcon ?? match ($resolvedTone) {
        'warn', 'danger' => 'alert',
        'success' => 'check',
        default => 'info',
    };
@endphp

@if($triggerText)
    <button type="button"
            class="ui-micro-pill-btn ui-micro-pill-btn--{{ $triggerTone }}"
            data-ui-help-open="{{ $id }}"
            aria-label="{{ $title }}"
            title="Klik untuk penjelasan: {{ $title }}">
        @if($triggerIcon)<x-ui.icon :name="$triggerIcon" />@endif
        <span>{{ $triggerText }}</span>
    </button>
@else
    <button type="button" class="ui-info-help-btn" data-ui-help-open="{{ $id }}" aria-label="Bantuan: {{ $title }}" title="{{ $title }}">?</button>
@endif

<dialog id="{{ $id }}" class="ui-help-dialog ui-help-dialog--{{ $resolvedTone }}" aria-labelledby="{{ $id }}-title">
    <div class="ui-help-dialog-head">
        <div class="ui-help-dialog-identity">
            <span class="ui-dialog-icon-badge" aria-hidden="true">
                <x-ui.icon :name="$resolvedIcon" />
            </span>
            <div class="min-w-0">
                <h3 id="{{ $id }}-title">{{ $title }}</h3>
                @if($subtitle)
                    <p class="ui-dialog-subtitle">{{ $subtitle }}</p>
                @endif
            </div>
        </div>
        <button type="button" class="ui-dialog-close" data-ui-help-close aria-label="Tutup dialog">
            <x-ui.icon name="close" />
        </button>
    </div>

    <div class="ui-help-dialog-content">
        @if($description)
            <p class="ui-help-dialog-body">{{ $description }}</p>
        @endif

        @if(!empty($items))
            <ul class="ui-dialog-list">
                @foreach($items as $item)
                    <li>
                        <span>
                            @if(is_array($item))
                                @if(!empty($item['lead']))<strong>{{ $item['lead'] }}</strong> @endif{{ $item['text'] ?? '' }}
                            @else
                                {{ $item }}
                            @endif
                        </span>
                    </li>
                @endforeach
            </ul>
        @endif

        @if(trim((string) $slot) !== '')
            {{ $slot }}
        @endif

        @if($note)
            <p class="ui-dialog-note">{{ $note }}</p>
        @endif
    </div>

    <div class="ui-help-dialog-foot">
        <button type="button" class="ui-btn" data-ui-action="soft" data-ui-tone="primary" data-ui-size="compact" data-ui-help-close>
            {{ $closeText }}
        </button>
    </div>
</dialog>
