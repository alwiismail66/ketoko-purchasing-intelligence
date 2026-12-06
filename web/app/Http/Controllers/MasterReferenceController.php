<?php

namespace App\Http\Controllers;

use App\Models\Brand;
use App\Models\Category;
use App\Models\DeviceBrand;
use App\Models\DeviceModel;
use App\Models\PlanningCartItem;
use App\Models\ProductGrade;
use App\Models\Supplier;
use App\Models\VariantType;
use App\Models\VariantValue;
use App\Support\UiPagination;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\View\View;

class MasterReferenceController extends Controller
{
    // --- TAB 2: KATEGORI (2 TINGKAT — CAT-01) ---

    public function categories(Request $request): View
    {
        $q = trim((string) $request->input('q', ''));
        $status = (string) $request->input('status', 'active');

        $parents = Category::query()
            ->whereNull('parent_id')
            ->with(['children' => fn ($c) => $c->withCount(['itemEnrichments', 'productGroups'])])
            ->withCount(['itemEnrichments', 'productGroups'])
            ->orderBy('name')
            ->get();

        $allCategoriesQuery = Category::query()
            ->with('parent')
            ->withCount(['children', 'itemEnrichments', 'productGroups'])
            ->orderByRaw('COALESCE(parent_id, id), parent_id IS NOT NULL, name');

        if ($status === 'active') {
            $allCategoriesQuery->where('is_active', true);
        } elseif ($status === 'inactive') {
            $allCategoriesQuery->where('is_active', false);
        }

        if ($q !== '') {
            $allCategoriesQuery->where(function ($sub) use ($q) {
                $sub->where('name', 'like', "%{$q}%")
                    ->orWhere('aliases', 'like', "%{$q}%");
            });
        }

        $categories = $allCategoriesQuery->get();
        $parentOptions = Category::query()->whereNull('parent_id')->where('is_active', true)->orderBy('name')->get();
        [$activeCartCount, $activeCartQty] = $this->cartBadgeCounts();

        return view('masters.categories', [
            'categories' => $categories,
            'parents' => $parents,
            'parentOptions' => $parentOptions,
            'filters' => ['q' => $q, 'status' => $status],
            'activeCartCount' => $activeCartCount,
            'activeCartQty' => $activeCartQty,
        ]);
    }

    public function storeCategory(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'parent_id' => ['nullable', 'integer', 'exists:categories,id'],
            'aliases' => ['nullable', 'string', 'max:300'],
            'notes' => ['nullable', 'string', 'max:500'],
        ]);

        $parentId = $validated['parent_id'] ?? null;
        if ($parentId) {
            $parent = Category::query()->find($parentId);
            if ($parent && $parent->parent_id !== null) {
                return back()->withInput()->withErrors([
                    'parent_id' => 'Kategori maksimal 2 tingkat (CAT-01). Pilih kategori induk tingkat 1, bukan subkategori.',
                ]);
            }
        }

        $name = trim($validated['name']);
        $slugBase = Str::slug($name) ?: 'kategori';
        $slug = $slugBase;
        $suffix = 2;
        while (Category::query()->where('slug', $slug)->exists()) {
            $slug = $slugBase.'-'.$suffix++;
        }

        Category::query()->create([
            'parent_id' => $parentId,
            'name' => $name,
            'slug' => $slug,
            'aliases' => ! empty($validated['aliases']) ? trim((string) $validated['aliases']) : null,
            'notes' => ! empty($validated['notes']) ? trim((string) $validated['notes']) : null,
            'is_active' => true,
        ]);

        return back()->with('success', "Kategori \"{$name}\" berhasil ditambahkan.");
    }

    public function updateCategory(Request $request, Category $category): RedirectResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'parent_id' => ['nullable', 'integer', 'exists:categories,id'],
            'aliases' => ['nullable', 'string', 'max:300'],
            'is_active' => ['nullable', 'boolean'],
        ]);

        $parentId = $validated['parent_id'] ?? null;
        if ($parentId !== null) {
            if ((int) $parentId === $category->id) {
                return back()->withErrors(['parent_id' => 'Kategori tidak boleh menjadi induk bagi dirinya sendiri.']);
            }
            $parent = Category::query()->find($parentId);
            if ($parent && $parent->parent_id !== null) {
                return back()->withErrors(['parent_id' => 'Kategori maksimal 2 tingkat (CAT-01).']);
            }
            if ($category->children()->exists()) {
                return back()->withErrors(['parent_id' => 'Kategori ini sudah memiliki subkategori sehingga tidak bisa dijadikan anak (maks. 2 tingkat).']);
            }
        }

        $category->update([
            'name' => trim($validated['name']),
            'parent_id' => $parentId,
            'aliases' => ! empty($validated['aliases']) ? trim((string) $validated['aliases']) : null,
            'is_active' => $request->boolean('is_active'),
        ]);

        return back()->with('success', "Kategori \"{$category->name}\" berhasil diperbarui.");
    }

    public function seedCategoryTemplate(): RedirectResponse
    {
        $template = [
            'Sparepart' => ['LCD', 'Baterai', 'Konektor', 'Flex Cable', 'Kamera', 'Speaker', 'Housing', 'IC'],
            'Alat Service' => ['Solder', 'Blower', 'Power Supply', 'Mikroskop', 'Multimeter', 'Obeng'],
            'Bahan Habis Pakai' => ['Flux', 'Lem', 'Timah Solder', 'Cairan Pembersih', 'Tape'],
            'Aksesori' => ['Charger', 'Kabel Data', 'Case', 'Tempered Glass', 'Power Bank'],
            'Perangkat' => ['Smartphone', 'Tablet'],
        ];

        $added = 0;
        foreach ($template as $parentName => $children) {
            $parent = Category::query()->firstOrCreate(
                ['slug' => Str::slug($parentName)],
                ['name' => $parentName, 'is_active' => true]
            );
            if ($parent->wasRecentlyCreated) {
                $added++;
            }

            foreach ($children as $childName) {
                $existing = Category::query()
                    ->whereRaw('LOWER(name) = ?', [mb_strtolower($childName)])
                    ->first();

                if (! $existing) {
                    $slugBase = Str::slug($childName);
                    $slug = $slugBase;
                    $i = 2;
                    while (Category::query()->where('slug', $slug)->exists()) {
                        $slug = $slugBase.'-'.$i++;
                    }
                    Category::query()->create([
                        'parent_id' => $parent->id,
                        'name' => $childName,
                        'slug' => $slug,
                        'is_active' => true,
                    ]);
                    $added++;
                } elseif ($existing->parent_id === null && ! $existing->children()->exists() && $existing->id !== $parent->id) {
                    $existing->update(['parent_id' => $parent->id]);
                }
            }
        }

        return back()->with('success', "Template awal kategori 2 tingkat berhasil diterapkan ({$added} kategori baru ditambahkan; kategori lama tetap aman).");
    }

    // --- TAB 3: MODEL HP (COMPATIBLE) ---

    public function deviceModels(Request $request): View
    {
        $q = trim((string) $request->input('q', ''));
        $brandId = (string) $request->input('brand_id', '');
        $status = (string) $request->input('status', 'active');
        $perPage = UiPagination::perPage($request, 25);

        $query = DeviceModel::query()
            ->with(['brand', 'deviceBrand'])
            ->withCount('compatibilities')
            ->orderBy('name');

        if ($status === 'active') {
            $query->where('is_active', true);
        } elseif ($status === 'inactive') {
            $query->where('is_active', false);
        }

        if (ctype_digit($brandId)) {
            $query->where('brand_id', (int) $brandId);
        }

        if ($q !== '') {
            $query->where(function ($sub) use ($q) {
                $sub->where('name', 'like', "%{$q}%")
                    ->orWhere('model_code', 'like', "%{$q}%")
                    ->orWhere('aliases', 'like', "%{$q}%")
                    ->orWhereHas('brand', fn ($b) => $b->where('name', 'like', "%{$q}%"));
            });
        }

        $models = $query->paginate($perPage)->withQueryString();
        $deviceBrands = Brand::query()
            ->where('is_device_brand', true)
            ->where('is_active', true)
            ->orderBy('name')
            ->get();

        [$activeCartCount, $activeCartQty] = $this->cartBadgeCounts();

        return view('masters.device-models', [
            'models' => $models,
            'deviceBrands' => $deviceBrands,
            'filters' => ['q' => $q, 'brand_id' => $brandId, 'status' => $status],
            'perPage' => $perPage,
            'activeCartCount' => $activeCartCount,
            'activeCartQty' => $activeCartQty,
        ]);
    }

    public function storeDeviceModel(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'brand_id' => ['required', 'integer', 'exists:brands,id'],
            'name' => ['required', 'string', 'max:120'],
            'model_code' => ['nullable', 'string', 'max:80'],
            'aliases' => ['nullable', 'string', 'max:300'],
        ]);

        $brand = Brand::query()->findOrFail($validated['brand_id']);
        if (! $brand->is_device_brand) {
            return back()->withInput()->withErrors(['brand_id' => 'Pilih Master Brand yang memiliki konteks Device Brand.']);
        }

        $legacyBrand = DeviceBrand::query()->firstOrCreate(['name' => $brand->name]);
        DeviceModel::query()->updateOrCreate(
            ['device_brand_id' => $legacyBrand->id, 'name' => trim($validated['name'])],
            [
                'brand_id' => $brand->id,
                'model_code' => ! empty($validated['model_code']) ? trim((string) $validated['model_code']) : null,
                'aliases' => ! empty($validated['aliases']) ? trim((string) $validated['aliases']) : null,
                'is_active' => true,
            ]
        );

        return back()->with('success', "Model HP \"{$brand->name} {$validated['name']}\" berhasil disimpan.");
    }

    public function bulkStoreDeviceModels(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'brand_id' => ['required', 'integer', 'exists:brands,id'],
            'bulk_lines' => ['required', 'string', 'max:20000'],
        ]);

        $brand = Brand::query()->findOrFail($validated['brand_id']);
        if (! $brand->is_device_brand) {
            return back()->withInput()->withErrors(['brand_id' => 'Pilih Master Brand yang memiliki konteks Device Brand.']);
        }

        $legacyBrand = DeviceBrand::query()->firstOrCreate(['name' => $brand->name]);
        $lines = preg_split('/\r\n|\r|\n/', (string) $validated['bulk_lines']) ?: [];
        $saved = 0;

        foreach ($lines as $rawLine) {
            $line = trim($rawLine);
            if ($line === '') {
                continue;
            }
            $parts = array_map('trim', explode('|', $line));
            $name = mb_substr((string) ($parts[0] ?? ''), 0, 120);
            if ($name === '') {
                continue;
            }
            $modelCode = isset($parts[1]) && $parts[1] !== '' ? mb_substr($parts[1], 0, 80) : null;
            $aliases = isset($parts[2]) && $parts[2] !== '' ? mb_substr($parts[2], 0, 300) : null;

            DeviceModel::query()->updateOrCreate(
                ['device_brand_id' => $legacyBrand->id, 'name' => $name],
                [
                    'brand_id' => $brand->id,
                    'model_code' => $modelCode,
                    'aliases' => $aliases,
                    'is_active' => true,
                ]
            );
            $saved++;
        }

        if ($saved === 0) {
            return back()->withInput()->withErrors(['bulk_lines' => 'Tidak ada baris Model HP valid yang ditemukan.']);
        }

        return back()->with('success', "{$saved} Model HP untuk brand \"{$brand->name}\" berhasil disimpan sekaligus.");
    }

    public function updateDeviceModel(Request $request, DeviceModel $deviceModel): RedirectResponse
    {
        $validated = $request->validate([
            'brand_id' => ['required', 'integer', 'exists:brands,id'],
            'name' => ['required', 'string', 'max:120'],
            'model_code' => ['nullable', 'string', 'max:80'],
            'aliases' => ['nullable', 'string', 'max:300'],
            'is_active' => ['nullable', 'boolean'],
        ]);

        $brand = Brand::query()->findOrFail($validated['brand_id']);
        $legacyBrand = DeviceBrand::query()->firstOrCreate(['name' => $brand->name]);

        $deviceModel->update([
            'brand_id' => $brand->id,
            'device_brand_id' => $legacyBrand->id,
            'name' => trim($validated['name']),
            'model_code' => $validated['model_code'] ? trim($validated['model_code']) : null,
            'aliases' => ! empty($validated['aliases']) ? trim((string) $validated['aliases']) : null,
            'is_active' => $request->boolean('is_active'),
        ]);

        return back()->with('success', "Model HP \"{$brand->name} {$deviceModel->name}\" berhasil diperbarui.");
    }

    // --- TAB 4: GRADE (GRD-01) ---

    public function grades(): View
    {
        $grades = ProductGrade::query()->orderBy('sort_order')->orderBy('name')->get();
        [$activeCartCount, $activeCartQty] = $this->cartBadgeCounts();

        return view('masters.grades', [
            'grades' => $grades,
            'activeCartCount' => $activeCartCount,
            'activeCartQty' => $activeCartQty,
        ]);
    }

    public function storeGrade(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:80', 'unique:product_grades,name'],
            'code' => ['nullable', 'string', 'max:30'],
            'description' => ['nullable', 'string', 'max:300'],
        ]);

        ProductGrade::query()->create([
            'name' => trim($validated['name']),
            'code' => ! empty($validated['code']) ? trim((string) $validated['code']) : null,
            'description' => ! empty($validated['description']) ? trim((string) $validated['description']) : null,
            'sort_order' => ProductGrade::query()->count() + 1,
            'is_active' => true,
        ]);

        return back()->with('success', "Grade \"{$validated['name']}\" berhasil ditambahkan.");
    }

    public function updateGrade(Request $request, ProductGrade $grade): RedirectResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:80', 'unique:product_grades,name,'.$grade->id],
            'code' => ['nullable', 'string', 'max:30'],
            'description' => ['nullable', 'string', 'max:300'],
            'is_active' => ['nullable', 'boolean'],
        ]);

        $grade->update([
            'name' => trim($validated['name']),
            'code' => ! empty($validated['code']) ? trim((string) $validated['code']) : null,
            'description' => ! empty($validated['description']) ? trim((string) $validated['description']) : null,
            'is_active' => $request->boolean('is_active'),
        ]);

        return back()->with('success', "Grade \"{$grade->name}\" berhasil diperbarui.");
    }

    // --- TAB 5: VARIANT SEDERHANA (VAR-01..03) ---

    public function variants(): View
    {
        $types = VariantType::query()->with('values')->orderBy('sort_order')->orderBy('name')->get();
        [$activeCartCount, $activeCartQty] = $this->cartBadgeCounts();

        return view('masters.variants', [
            'types' => $types,
            'activeCartCount' => $activeCartCount,
            'activeCartQty' => $activeCartQty,
        ]);
    }

    public function storeVariantType(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:80', 'unique:variant_types,name'],
        ]);

        VariantType::query()->create([
            'name' => trim($validated['name']),
            'sort_order' => VariantType::query()->count() + 1,
            'is_active' => true,
        ]);

        return back()->with('success', "Tipe Variant \"{$validated['name']}\" berhasil ditambahkan.");
    }

    public function storeVariantValue(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'variant_type_id' => ['required', 'integer', 'exists:variant_types,id'],
            'value' => ['required', 'string', 'max:120'],
        ]);

        $val = trim($validated['value']);
        VariantValue::query()->firstOrCreate(
            ['variant_type_id' => $validated['variant_type_id'], 'value' => $val],
            ['sort_order' => 0, 'is_active' => true]
        );

        return back()->with('success', "Nilai Variant \"{$val}\" berhasil ditambahkan.");
    }

    public function updateVariantValue(Request $request, VariantValue $variantValue): RedirectResponse
    {
        $validated = $request->validate([
            'value' => ['required', 'string', 'max:120'],
            'is_active' => ['nullable', 'boolean'],
        ]);

        $variantValue->update([
            'value' => trim($validated['value']),
            'is_active' => $request->boolean('is_active'),
        ]);

        return back()->with('success', "Nilai Variant \"{$variantValue->value}\" berhasil diperbarui.");
    }

    // --- TAB 6: SUPPLIER (LT-01/02) ---

    public function suppliers(Request $request): View
    {
        $q = trim((string) $request->input('q', ''));
        $status = (string) $request->input('status', 'active');
        $perPage = UiPagination::perPage($request, 25);

        $query = Supplier::query()->orderBy('name');
        if ($status === 'active') {
            $query->where('is_active', true);
        } elseif ($status === 'inactive') {
            $query->where('is_active', false);
        }
        if ($q !== '') {
            $query->where(function ($sub) use ($q) {
                $sub->where('name', 'like', "%{$q}%")
                    ->orWhere('ketoko_code', 'like', "%{$q}%")
                    ->orWhere('contact_info', 'like', "%{$q}%");
            });
        }

        $suppliers = $query->paginate($perPage)->withQueryString();
        [$activeCartCount, $activeCartQty] = $this->cartBadgeCounts();

        return view('masters.suppliers', [
            'suppliers' => $suppliers,
            'filters' => ['q' => $q, 'status' => $status],
            'perPage' => $perPage,
            'activeCartCount' => $activeCartCount,
            'activeCartQty' => $activeCartQty,
        ]);
    }

    public function storeSupplier(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'ketoko_code' => ['nullable', 'string', 'max:80', 'unique:suppliers,ketoko_code'],
            'name' => ['required', 'string', 'max:180'],
            'contact_info' => ['nullable', 'string', 'max:300'],
            'default_lead_time_days' => ['nullable', 'integer', 'min:1', 'max:365'],
            'notes' => ['nullable', 'string', 'max:500'],
        ]);

        Supplier::query()->create([
            'ketoko_code' => ! empty($validated['ketoko_code']) ? trim((string) $validated['ketoko_code']) : null,
            'name' => trim($validated['name']),
            'contact_info' => ! empty($validated['contact_info']) ? trim((string) $validated['contact_info']) : null,
            'default_lead_time_days' => $validated['default_lead_time_days'] ?? null,
            'notes' => ! empty($validated['notes']) ? trim((string) $validated['notes']) : null,
            'is_active' => true,
        ]);

        return back()->with('success', "Supplier \"{$validated['name']}\" berhasil ditambahkan.");
    }

    public function updateSupplier(Request $request, Supplier $supplier): RedirectResponse
    {
        $validated = $request->validate([
            'ketoko_code' => ['nullable', 'string', 'max:80', 'unique:suppliers,ketoko_code,'.$supplier->id],
            'name' => ['required', 'string', 'max:180'],
            'contact_info' => ['nullable', 'string', 'max:300'],
            'default_lead_time_days' => ['nullable', 'integer', 'min:1', 'max:365'],
            'notes' => ['nullable', 'string', 'max:500'],
            'is_active' => ['nullable', 'boolean'],
        ]);

        $supplier->update([
            'ketoko_code' => ! empty($validated['ketoko_code']) ? trim((string) $validated['ketoko_code']) : null,
            'name' => trim($validated['name']),
            'contact_info' => ! empty($validated['contact_info']) ? trim((string) $validated['contact_info']) : null,
            'default_lead_time_days' => $validated['default_lead_time_days'] ?? null,
            'notes' => ! empty($validated['notes']) ? trim((string) $validated['notes']) : null,
            'is_active' => $request->boolean('is_active'),
        ]);

        return back()->with('success', "Supplier \"{$supplier->name}\" berhasil diperbarui.");
    }

    /**
     * @return array{0: int, 1: int}
     */
    protected function cartBadgeCounts(): array
    {
        $q = PlanningCartItem::query()
            ->where('status', 'active')
            ->whereHas('session', fn ($s) => $s->where('status', 'active'));

        return [$q->count(), (int) $q->sum('qty_final')];
    }
}
