@props([
    'title',
    'description' => null,
    'icon' => 'chart',
    'backUrl' => null,
    'backLabel' => 'Kembali',
    'backLeaveGuard' => false,
    'canvas' => false,
    'layout' => null, // workspace | canvas (alias untuk :canvas="true")
    'bodyClass' => '',
])
@php
    $isCanvas = (bool) $canvas || $layout === 'canvas';
@endphp
<div {{ $attributes->class(['app-ui', 'ui-page']) }} data-ui-page>
    <section @class(['ui-page-workspace' => !$isCanvas, 'ui-page-canvas' => $isCanvas])>
        <header class="ui-workspace-header">
            <div class="ui-workspace-identity">
                @if($backUrl)
                    <a href="{{ $backUrl }}"
                       class="ui-workspace-back"
                       aria-label="{{ $backLabel }}"
                       title="{{ $backLabel }}"
                       @if($backLeaveGuard) data-ui-form-leave @endif>
                        <x-ui.icon name="arrow-left" class="w-[18px] h-[18px]" />
                    </a>
                @else
                    <span class="ui-workspace-icon" aria-hidden="true">
                        <x-ui.icon :name="$icon" class="w-[19px] h-[19px]" />
                    </span>
                @endif
                <div class="min-w-0">
                    <h1>{{ $title }}</h1>
                    @if($description)<p>{{ $description }}</p>@endif
                </div>
            </div>
            @isset($actions)
                <div class="ui-page-actions">{{ $actions }}</div>
            @endisset
        </header>
        @isset($navigation)
            {{ $navigation }}
        @endisset
        <div @class(['ui-workspace-body' => !$isCanvas, 'ui-canvas-body' => $isCanvas, $bodyClass])>
            {{ $slot }}
        </div>
    </section>
</div>
