<?php

use App\Http\Controllers\BrandController;
use App\Http\Controllers\CartController;
use App\Http\Controllers\ImportController;
use App\Http\Controllers\ItemController;
use App\Http\Controllers\MasterReferenceController;
use App\Http\Controllers\PlanningController;
use App\Http\Controllers\ProductGroupController;
use App\Http\Controllers\SettingsController;
use Illuminate\Support\Facades\Route;

Route::get('/', fn () => redirect()->route('planning.index'));

// Slice 1 + Batch 4: Purchase Planning (Unified Worklist) -> Detail Group/Non-Group -> Cart + Excel Export
Route::prefix('planning')->name('planning.')->group(function () {
    Route::get('/', [PlanningController::class, 'index'])->name('index');
    Route::get('/groups/{group}', [PlanningController::class, 'showGroup'])->name('groups.show');
    Route::get('/items/{item}', [PlanningController::class, 'showItem'])->name('items.show');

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
    Route::post('/datasheet', [ImportController::class, 'storeDatasheet'])->name('datasheet');
    Route::get('/batches/{batch}/download', [ImportController::class, 'downloadBatch'])->name('batches.download');
    Route::post('/batches/{batch}/rollback', [ImportController::class, 'rollbackBatch'])->name('batches.rollback');
});

// Slice 3 + Batch 3: Master Item, Penamaan v0.8, Compatible, Non-Group Planning & Supplier
Route::prefix('items')->name('items.')->group(function () {
    Route::get('/', [ItemController::class, 'index'])->name('index');
    Route::get('/ketoko', [ItemController::class, 'ketokoCatalog'])->name('ketoko');
    Route::get('/ketoko/drafts', [ItemController::class, 'ketokoDrafts'])->name('ketoko.drafts');
    Route::post('/ketoko/drafts/export', [ItemController::class, 'exportKetokoDrafts'])->name('ketoko.drafts.export');
    Route::get('/ketoko/export-subset', [ItemController::class, 'exportKetokoSubset'])->name('ketoko.export-subset');
    Route::get('/{item}/edit', [ItemController::class, 'edit'])->name('edit');
    Route::put('/{item}', [ItemController::class, 'update'])->name('update');
    Route::put('/{item}/planning-config', [ItemController::class, 'updatePlanningConfig'])->name('planning.update');
    Route::post('/{item}/suppliers', [ItemController::class, 'storeSupplier'])->name('suppliers.store');
    Route::delete('/{item}/suppliers/{itemSupplier}', [ItemController::class, 'destroySupplier'])->name('suppliers.destroy');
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

// Master Referensi (6 Tabs: Brand | Kategori | Model HP | Grade | Variant | Supplier)
Route::prefix('masters')->name('masters.')->group(function () {
    Route::get('/categories', [MasterReferenceController::class, 'categories'])->name('categories.index');
    Route::post('/categories', [MasterReferenceController::class, 'storeCategory'])->name('categories.store');
    Route::put('/categories/{category}', [MasterReferenceController::class, 'updateCategory'])->name('categories.update');
    Route::post('/categories/seed-template', [MasterReferenceController::class, 'seedCategoryTemplate'])->name('categories.seed-template');

    Route::get('/device-models', [MasterReferenceController::class, 'deviceModels'])->name('device-models.index');
    Route::post('/device-models', [MasterReferenceController::class, 'storeDeviceModel'])->name('device-models.store');
    Route::post('/device-models/bulk', [MasterReferenceController::class, 'bulkStoreDeviceModels'])->name('device-models.bulk');
    Route::put('/device-models/{deviceModel}', [MasterReferenceController::class, 'updateDeviceModel'])->name('device-models.update');

    Route::get('/grades', [MasterReferenceController::class, 'grades'])->name('grades.index');
    Route::post('/grades', [MasterReferenceController::class, 'storeGrade'])->name('grades.store');
    Route::put('/grades/{grade}', [MasterReferenceController::class, 'updateGrade'])->name('grades.update');

    Route::get('/variants', [MasterReferenceController::class, 'variants'])->name('variants.index');
    Route::post('/variant-types', [MasterReferenceController::class, 'storeVariantType'])->name('variant-types.store');
    Route::post('/variant-values', [MasterReferenceController::class, 'storeVariantValue'])->name('variant-values.store');
    Route::put('/variant-values/{variantValue}', [MasterReferenceController::class, 'updateVariantValue'])->name('variant-values.update');

    Route::get('/suppliers', [MasterReferenceController::class, 'suppliers'])->name('suppliers.index');
    Route::post('/suppliers', [MasterReferenceController::class, 'storeSupplier'])->name('suppliers.store');
    Route::put('/suppliers/{supplier}', [MasterReferenceController::class, 'updateSupplier'])->name('suppliers.update');
});

// Slice 3 + Batch 2: Planning Settings (3 Tabs: Default Lead Time | Threshold Movement | Cabang)
Route::prefix('settings')->name('settings.')->group(function () {
    Route::get('/', [SettingsController::class, 'index'])->name('index');
    Route::put('/', [SettingsController::class, 'update'])->name('update');
    Route::put('/movement/global', [SettingsController::class, 'updateGlobalMovement'])->name('movement.global');
    Route::post('/movement/category', [SettingsController::class, 'storeCategoryMovement'])->name('movement.category');
    Route::delete('/movement/category/{threshold}', [SettingsController::class, 'destroyCategoryMovement'])->name('movement.category.destroy');
    Route::put('/branches/{branch}', [SettingsController::class, 'updateBranch'])->name('branches.update');
    Route::post('/categories', [SettingsController::class, 'storeCategory'])->name('categories.store');
    Route::post('/device-models', [SettingsController::class, 'storeDeviceModel'])->name('device-models.store');
});
