<?php

namespace App\Http\Controllers;

use App\Models\Branch;
use App\Models\KetokoImportBatch;
use App\Models\KetokoItem;
use App\Models\PlanningCartItem;
use App\Services\Import\KetokoCsvImportService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\View\View;
use Throwable;

class ImportController extends Controller
{
    public function __construct(
        private readonly KetokoCsvImportService $importer
    ) {}

    public function index(): View
    {
        $branches = Branch::query()->where('is_active', true)->orderBy('sort_order')->get();

        $latestStockBatch = KetokoImportBatch::query()
            ->where('import_type', 'mutasi_stock')
            ->latest('imported_at')
            ->latest('id')
            ->first();

        // Latest sales batch per branch
        $salesFreshnessByBranch = [];
        foreach ($branches as $branch) {
            $salesFreshnessByBranch[$branch->code] = KetokoImportBatch::query()
                ->where('import_type', 'sales_branch')
                ->where(function ($q) use ($branch) {
                    $q->where('branch_id', $branch->id)->orWhereNull('branch_id');
                })
                ->latest('imported_at')
                ->latest('id')
                ->first();
        }

        $batches = KetokoImportBatch::query()
            ->with('branch')
            ->latest('imported_at')
            ->latest('id')
            ->limit(25)
            ->get();

        $totalActiveItems = KetokoItem::query()->where('sync_status', 'active')->count();
        $missingReviewCount = KetokoItem::query()->where('sync_status', 'missing_review')->count();

        // Detect optional local data/raw/<YYYY-MM-DD>/mutasi_item.csv (Batch 2A option)
        $localMutasiCandidates = $this->findLocalMutasiFiles();

        $activeCartCount = PlanningCartItem::query()
            ->where('status', 'active')
            ->whereHas('session', fn ($q) => $q->where('status', 'active'))
            ->count();
        $activeCartQty = (int) PlanningCartItem::query()
            ->where('status', 'active')
            ->whereHas('session', fn ($q) => $q->where('status', 'active'))
            ->sum('qty_final');

        return view('imports.index', [
            'branches' => $branches,
            'latestStockBatch' => $latestStockBatch,
            'salesFreshnessByBranch' => $salesFreshnessByBranch,
            'batches' => $batches,
            'totalActiveItems' => $totalActiveItems,
            'missingReviewCount' => $missingReviewCount,
            'localMutasiCandidates' => $localMutasiCandidates,
            'defaultPeriodStart' => Carbon::now()->subDays(29)->toDateString(),
            'defaultPeriodEnd' => Carbon::now()->toDateString(),
            'activeCartCount' => $activeCartCount,
            'activeCartQty' => $activeCartQty,
        ]);
    }

    public function storeMutasi(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'csv_file' => ['required', 'file', 'mimes:csv,txt', 'max:51200'],
            'notes' => ['nullable', 'string', 'max:300'],
        ]);

        try {
            $file = $validated['csv_file'];
            $result = $this->importer->importMutasiStock(
                $file->getRealPath(),
                $file->getClientOriginalName(),
                $validated['notes'] ?? null
            );

            return back()->with('success', sprintf(
                'Impor Mutasi Stok selesai: %d SKU aktif (%d baru), %d baris stok diperbarui, %d item ditandai missing_review. Data Group/Compatible/Cart Anda aman tidak berubah.',
                $result['unique_items'],
                $result['new_items'],
                $result['snapshot_rows'],
                $result['missing_review_count']
            ));
        } catch (Throwable $e) {
            return back()->withErrors(['csv_file' => 'Gagal impor Mutasi Item: '.$e->getMessage()]);
        }
    }

    public function importLocalMutasi(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'date_folder' => ['required', 'regex:/^\d{4}-\d{2}-\d{2}$/'],
        ]);

        $rawBase = realpath(base_path('../data/raw'));
        if ($rawBase === false) {
            return back()->withErrors(['local' => 'Folder data/raw/ tidak ditemukan.']);
        }

        $targetPath = $rawBase.DIRECTORY_SEPARATOR.$validated['date_folder'].DIRECTORY_SEPARATOR.'mutasi_item.csv';
        if (! is_file($targetPath)) {
            return back()->withErrors(['local' => 'File mutasi_item.csv tidak ditemukan di folder tersebut.']);
        }

        try {
            $result = $this->importer->importMutasiStock(
                $targetPath,
                "data/raw/{$validated['date_folder']}/mutasi_item.csv",
                'Impor dari folder lokal data/raw'
            );

            return back()->with('success', sprintf(
                'Impor lokal (%s) selesai: %d SKU aktif (%d baru), %d baris stok diperbarui, %d item ditandai missing_review.',
                $validated['date_folder'],
                $result['unique_items'],
                $result['new_items'],
                $result['snapshot_rows'],
                $result['missing_review_count']
            ));
        } catch (Throwable $e) {
            return back()->withErrors(['local' => 'Gagal impor file lokal: '.$e->getMessage()]);
        }
    }

    public function storeSales(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'branch_id' => ['required', 'integer', 'exists:branches,id'],
            'period_start' => ['required', 'date'],
            'period_end' => ['required', 'date', 'after_or_equal:period_start'],
            'csv_file' => ['required', 'file', 'mimes:csv,txt', 'max:51200'],
            'notes' => ['nullable', 'string', 'max:300'],
        ]);

        $branch = Branch::query()->findOrFail($validated['branch_id']);

        try {
            $file = $validated['csv_file'];
            $result = $this->importer->importBranchSales(
                $file->getRealPath(),
                $file->getClientOriginalName(),
                $branch,
                $validated['period_start'],
                $validated['period_end'],
                $validated['notes'] ?? null
            );

            return back()->with('success', sprintf(
                'Impor Penjualan cabang %s selesai: %d SKU terjual (%d hari kalender).',
                $result['branch_code'],
                $result['sales_rows'],
                $result['calendar_days']
            ));
        } catch (Throwable $e) {
            return back()->withErrors(['csv_file' => 'Gagal impor Penjualan: '.$e->getMessage()]);
        }
    }

    /**
     * @return array<int, array{date_folder: string, size_kb: int}>
     */
    protected function findLocalMutasiFiles(): array
    {
        $rawBase = realpath(base_path('../data/raw'));
        if ($rawBase === false || ! is_dir($rawBase)) {
            return [];
        }

        $found = [];
        foreach (scandir($rawBase) ?: [] as $entry) {
            if (! preg_match('/^\d{4}-\d{2}-\d{2}$/', $entry)) {
                continue;
            }
            $file = $rawBase.DIRECTORY_SEPARATOR.$entry.DIRECTORY_SEPARATOR.'mutasi_item.csv';
            if (is_file($file)) {
                $found[] = [
                    'date_folder' => $entry,
                    'size_kb' => (int) round(filesize($file) / 1024),
                ];
            }
        }

        usort($found, fn ($a, $b) => strcmp($b['date_folder'], $a['date_folder']));

        return $found;
    }
}
