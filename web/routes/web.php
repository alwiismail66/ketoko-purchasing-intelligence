<?php

use App\Http\Controllers\BrandController;
use App\Http\Controllers\CartController;
use App\Http\Controllers\ImportController;
use App\Http\Controllers\ItemController;
use App\Http\Controllers\PlanningController;
use App\Http\Controllers\ProductGroupController;
use App\Http\Controllers\SettingsController;
use Illuminate\Support\Facades\Route;

Route::get('/', fn () => redirect()->route('planning.index'));

// Slice 1: Purchase Planning -> Detail Group/SKU -> Cart + Slice 3 Excel Export
Route::prefix('planning')->name('planning.')->group(function () {
    Route::get('/', [PlanningController::class, 'index'])->name('index');
    Route::get('/groups/{group}', [PlanningController::class, 'showGroup'])->name('groups.show');

    Route::get('/cart', [CartController::class, 'index'])->name('cart.index');
    Route::get('/cart/export', [CartController::class, 'export'])->name('cart.export');
    Route::post('/cart/items', [CartController::class, 'store'])->name('cart.store');
    Route::patch('/cart/items/{cartItem}/qty', [CartController::class, 'updateQty'])->name('cart.update-qty');
    Route::patch('/cart/items/{cartItem}/status', [CartController::class, 'updateStatus'])->name('cart.update-status');
    Route::post('/cart/sessions/{session}/status', [CartController::class, 'closeSession'])->name('cart.session-status');
});

// Slice 2 + Batch 1: 1-Way Ketoko CSV Import (3 Tabs, SHA-256 Guard, Private Archive & Rollback)
Route::prefix('imports')->name('imports.')->group(function () {
    Route::get('/', [ImportController::class, 'index'])->name('index');
    Route::post('/mutasi', [ImportController::class, 'storeMutasi'])->name('mutasi');
    Route::post('/local-mutasi', [ImportController::class, 'importLocalMutasi'])->name('local-mutasi');
    Route::post('/sales', [ImportController::class, 'storeSales'])->name('sales');
    Route::get('/batches/{batch}/download', [ImportController::class, 'downloadBatch'])->name('batches.download');
    Route::post('/batches/{batch}/rollback', [ImportController::class, 'rollbackBatch'])->name('batches.rollback');
});

// Slice 3: Master Item & Compatible
Route::prefix('items')->name('items.')->group(function () {
    Route::get('/', [ItemController::class, 'index'])->name('index');
    Route::get('/{item}/edit', [ItemController::class, 'edit'])->name('edit');
    Route::put('/{item}', [ItemController::class, 'update'])->name('update');
    Route::post('/{item}/compatibilities', [ItemController::class, 'storeCompatibility'])->name('compatibilities.store');
    Route::delete('/{item}/compatibilities/{compatibility}', [ItemController::class, 'destroyCompatibility'])->name('compatibilities.destroy');
});

// Slice 3: Master Product Group & Directed Substitution
Route::prefix('groups')->name('groups.')->group(function () {
    Route::get('/', [ProductGroupController::class, 'index'])->name('index');
    Route::get('/create', [ProductGroupController::class, 'create'])->name('create');
    Route::post('/', [ProductGroupController::class, 'store'])->name('store');
    Route::get('/{group}/edit', [ProductGroupController::class, 'edit'])->name('edit');
    Route::put('/{group}', [ProductGroupController::class, 'update'])->name('update');
    Route::post('/{group}/members', [ProductGroupController::class, 'attachMember'])->name('members.attach');
    Route::delete('/{group}/members/{item}', [ProductGroupController::class, 'detachMember'])->name('members.detach');
    Route::post('/{group}/substitutions', [ProductGroupController::class, 'storeSubstitution'])->name('substitutions.store');
    Route::delete('/{group}/substitutions/{substitution}', [ProductGroupController::class, 'destroySubstitution'])->name('substitutions.destroy');
});

// Master Brand Bersama (v0.4 BRD-01..10)
Route::prefix('brands')->name('brands.')->group(function () {
    Route::get('/', [BrandController::class, 'index'])->name('index');
    Route::get('/create', [BrandController::class, 'create'])->name('create');
    Route::post('/', [BrandController::class, 'store'])->name('store');
    Route::get('/{brand}/edit', [BrandController::class, 'edit'])->name('edit');
    Route::put('/{brand}', [BrandController::class, 'update'])->name('update');
});

// Slice 3: Planning Settings & Reference Masters
Route::prefix('settings')->name('settings.')->group(function () {
    Route::get('/', [SettingsController::class, 'index'])->name('index');
    Route::put('/', [SettingsController::class, 'update'])->name('update');
    Route::post('/categories', [SettingsController::class, 'storeCategory'])->name('categories.store');
    Route::post('/device-models', [SettingsController::class, 'storeDeviceModel'])->name('device-models.store');
});
