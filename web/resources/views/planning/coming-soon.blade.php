@extends('layouts.app')

@section('title', $pageTitle)
@section('page_title', $pageTitle)

@section('content')
<div class="panel">
    <div class="panel-body" style="padding: 28px;">
        <span class="badge badge-sub" style="margin-bottom: 10px;">Roadmap MVP</span>
        <h2 style="margin: 0 0 8px; font-size: 18px;">{{ $pageTitle }}</h2>
        <p style="margin: 0 0 18px; color: var(--text-secondary); max-width: 640px;">
            {{ $description }}
        </p>
        <a href="{{ route('planning.index') }}" class="btn btn-primary btn-sm">← Kembali ke Rencana Pembelian</a>
    </div>
</div>
@endsection
