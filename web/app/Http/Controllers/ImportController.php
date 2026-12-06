<?php

namespace App\Http\Controllers;

use App\Models\Branch;
use App\Models\KetokoImportBatch;
use App\Models\KetokoItem;
use App\Models\PlanningCartItem;
use App\Services\Import\ImportGuardException;
use App\Services\Import\KetokoCsvImportService;
use App\Support\UiPagination;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Carbon;
use Illuminate\View\View;
use Throwable;

class ImportController extends Controller
{
    public function __construct(
        private readonly KetokoCsvImportService $importer
    ) {}

    public function index(Request $request): View
    {
        $rawTab = (string) $request->input('tab', 'mutasi');
        $tab = match ($rawTab) {
            'routine', 'mutasi' => 'mutasi',
            'sales' => 'sales',
            'master', 'datasheet' => 'datasheet',
            'history' => 'history',
            default => 'mutasi',
        };
        $subView = (string) $request->input('view', 'upload');
        if (! in_array($subView, ['upload', 'history'], true)) {
            $subView = 'upload';
        }
        if ($tab === 'history') {
            $subView = 'history';
        }

        $branches = Branch::query()->where('is_active', true)->orderBy('sort_order')->get();

        $latestStockBatch = KetokoImportBatch::query()
            ->where('import_type', 'mutasi_stock')
            ->where('status', 'completed')
            ->latest('imported_at')
            ->latest('id')
            ->first();

        // Latest completed sales batch per branch
        $salesFreshnessByBranch = [];
        $staleBranchCodes = [];
        $newestSalesAt = null;
        foreach ($branches as $branch) {
            $sb = KetokoImportBatch::query()
                ->where('import_type', 'sales_branch')
                ->where('status', 'completed')
                ->where(function ($q) use ($branch) {
                    $q->where('branch_id', $branch->id)->orWhereNull('branch_id');
                })
                ->latest('imported_at')
                ->latest('id')
                ->first();

            $salesFreshnessByBranch[$branch->code] = $sb;
            if ($sb?->imported_at && ($newestSalesAt === null || $sb->imported_at->gt($newestSalesAt))) {
                $newestSalesAt = $sb->imported_at;
            }
        }

        if ($newestSalesAt !== null) {
            foreach ($branches as $branch) {
                $sb = $salesFreshnessByBranch[$branch->code] ?? null;
                if (! $sb || ! $sb->imported_at || $sb->imported_at->diffInDays($newestSalesAt) >= 3) {
                    $staleBranchCodes[] = $branch->code;
                }
            }
        }

        // History filters & pagination
        $historyFilters = [
            'q' => trim((string) $request->input('q', '')),
            'import_type' => (string) $request->input('import_type', 'all'),
            'branch_id' => (string) $request->input('branch_id', ''),
            'status' => (string) $request->input('status', 'all'),
        ];
        $perPage = UiPagination::perPage($request, 25);

        $batchesQuery = KetokoImportBatch::query()
            ->with('branch')
            ->latest('imported_at')
            ->latest('id');

        $forcedType = match ($tab) {
            'mutasi' => 'mutasi_stock',
            'sales' => 'sales_branch',
            'datasheet' => 'datasheet_master',
            default => null,
        };

        if ($forcedType !== null) {
            $batchesQuery->where('import_type', $forcedType);
        } elseif ($historyFilters['import_type'] !== 'all') {
            $batchesQuery->where('import_type', $historyFilters['import_type']);
        }
        if ($historyFilters['status'] !== 'all') {
            $batchesQuery->where('status', $historyFilters['status']);
        }
        if ($historyFilters['branch_id'] === 'all_branches') {
            $batchesQuery->whereNull('branch_id');
        } elseif (ctype_digit($historyFilters['branch_id'])) {
            $batchesQuery->where('branch_id', (int) $historyFilters['branch_id']);
        }
        if ($historyFilters['q'] !== '') {
            $q = $historyFilters['q'];
            $batchesQuery->where(function ($sub) use ($q) {
                $sub->where('original_filename', 'like', "%{$q}%")
                    ->orWhere('file_sha256', 'like', "%{$q}%")
                    ->orWhere('notes', 'like', "%{$q}%");
            });
        }

        $batches = $batchesQuery->paginate($perPage)->withQueryString();

        $totalActiveItems = KetokoItem::query()->where('sync_status', 'active')->count();
        $missingReviewCount = KetokoItem::query()->where('sync_status', 'missing_review')->count();
        $totalArchivedBatches = KetokoImportBatch::query()->whereNotNull('archive_path')->count();
        $totalBatchesCount = KetokoImportBatch::query()->count();

        $latestDatasheetBatch = KetokoImportBatch::query()
            ->where('import_type', 'datasheet_master')
            ->where('status', 'completed')
            ->latest('imported_at')
            ->latest('id')
            ->first();
        $syncedDatasheetCount = KetokoItem::query()->whereNotNull('last_datasheet_synced_at')->count();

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
            'tab' => $tab,
            'subView' => $subView,
            'branches' => $branches,
            'latestStockBatch' => $latestStockBatch,
            'salesFreshnessByBranch' => $salesFreshnessByBranch,
            'staleBranchCodes' => $staleBranchCodes,
            'batches' => $batches,
            'historyFilters' => $historyFilters,
            'perPage' => $perPage,
            'totalActiveItems' => $totalActiveItems,
            'missingReviewCount' => $missingReviewCount,
            'totalArchivedBatches' => $totalArchivedBatches,
            'totalBatchesCount' => $totalBatchesCount,
            'latestDatasheetBatch' => $latestDatasheetBatch,
            'syncedDatasheetCount' => $syncedDatasheetCount,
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
            'force_duplicate' => ['nullable', 'boolean'],
            'confirm_high_missing' => ['nullable', 'boolean'],
        ]);

        try {
            $file = $validated['csv_file'];
            $result = $this->importer->importMutasiStock(
                $file->getRealPath(),
                $file->getClientOriginalName(),
                $validated['notes'] ?? null,
                [
                    'force_duplicate' => $request->boolean('force_duplicate'),
                    'confirm_high_missing' => $request->boolean('confirm_high_missing'),
                ]
            );

            return redirect()->route('imports.index', ['tab' => 'routine'])->with('success', sprintf(
                'Impor Mutasi Stok selesai (arsip terkompresi aman): %d SKU aktif (%d baru), %d baris stok diperbarui, %d item ditandai missing_review. Data Group/Compatible/Cart Anda aman tidak berubah.',
                $result['unique_items'],
                $result['new_items'],
                $result['snapshot_rows'],
                $result['missing_review_count']
            ));
        } catch (ImportGuardException $e) {
            return redirect()->route('imports.index', ['tab' => 'routine'])
                ->withInput($request->except('csv_file'))
                ->with('import_guard', [
                    'form' => 'mutasi',
                    'code' => $e->guardCode,
                    'message' => $e->getMessage(),
                ])
                ->withErrors(['mutasi_csv' => $e->getMessage()]);
        } catch (Throwable $e) {
            return redirect()->route('imports.index', ['tab' => 'routine'])
                ->withErrors(['csv_file' => 'Gagal impor Mutasi Item: '.$e->getMessage()]);
        }
    }

    public function importLocalMutasi(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'date_folder' => ['required', 'regex:/^\d{4}-\d{2}-\d{2}$/'],
            'force_duplicate' => ['nullable', 'boolean'],
            'confirm_high_missing' => ['nullable', 'boolean'],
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
                'Impor dari folder lokal data/raw',
                [
                    'force_duplicate' => $request->boolean('force_duplicate'),
                    'confirm_high_missing' => $request->boolean('confirm_high_missing'),
                ]
            );

            return redirect()->route('imports.index', ['tab' => 'routine'])->with('success', sprintf(
                'Impor lokal (%s) selesai: %d SKU aktif (%d baru), %d baris stok diperbarui, %d item ditandai missing_review.',
                $validated['date_folder'],
                $result['unique_items'],
                $result['new_items'],
                $result['snapshot_rows'],
                $result['missing_review_count']
            ));
        } catch (ImportGuardException $e) {
            return redirect()->route('imports.index', ['tab' => 'routine'])
                ->with('import_guard', [
                    'form' => 'mutasi',
                    'code' => $e->guardCode,
                    'message' => $e->getMessage(),
                ])
                ->withErrors(['local' => $e->getMessage()]);
        } catch (Throwable $e) {
            return redirect()->route('imports.index', ['tab' => 'routine'])
                ->withErrors(['local' => 'Gagal impor file lokal: '.$e->getMessage()]);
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
            'force_duplicate' => ['nullable', 'boolean'],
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
                $validated['notes'] ?? null,
                [
                    'force_duplicate' => $request->boolean('force_duplicate'),
                ]
            );

            return redirect()->route('imports.index', ['tab' => 'routine'])->with('success', sprintf(
                'Impor Penjualan cabang %s selesai (arsip terkompresi aman): %d SKU terjual (%d hari kalender).',
                $result['branch_code'],
                $result['sales_rows'],
                $result['calendar_days']
            ));
        } catch (ImportGuardException $e) {
            return redirect()->route('imports.index', ['tab' => 'routine'])
                ->withInput($request->except('csv_file'))
                ->with('import_guard', [
                    'form' => 'sales',
                    'code' => $e->guardCode,
                    'message' => $e->getMessage(),
                ])
                ->withErrors(['sales_csv' => $e->getMessage()]);
        } catch (Throwable $e) {
            return redirect()->route('imports.index', ['tab' => 'routine'])
                ->withErrors(['csv_file' => 'Gagal impor Penjualan: '.$e->getMessage()]);
        }
    }

    public function storeDatasheet(Request $request): RedirectResponse
    {
        $maxUpload = ini_get('upload_max_filesize') ?: '2M';
        $validator = \Illuminate\Support\Facades\Validator::make($request->all(), [
            'datasheet_file' => ['required', 'file', 'extensions:xlsx,xls,csv,txt', 'max:51200'],
            'notes' => ['nullable', 'string', 'max:250'],
            'force_duplicate' => ['nullable', 'boolean'],
        ], [
            'datasheet_file.required' => 'Pilih file Datasheet (.xlsx) terlebih dahulu sebelum mengunggah.',
            'datasheet_file.uploaded' => "File gagal diunggah ke server. Kemungkinan ukuran file melebihi batas PHP server saat ini ({$maxUpload}).",
            'datasheet_file.extensions' => 'Format file tidak didukung. Gunakan file ekspor /datasheet Ketoko (.xlsx, .xls, atau .csv).',
            'datasheet_file.max' => 'Ukuran file melebihi batas maksimal 50 MB.',
        ]);

        if ($validator->fails()) {
            return redirect()->route('imports.index', ['tab' => 'datasheet'])
                ->withErrors($validator)
                ->withInput($request->except('datasheet_file'));
        }

        $validated = $validator->validated();

        try {
            $file = $validated['datasheet_file'];
            $result = $this->importer->importDatasheetExcel(
                $file->getRealPath(),
                $file->getClientOriginalName(),
                $validated['notes'] ?? null,
                [
                    'force_duplicate' => $request->boolean('force_duplicate'),
                ]
            );

            return redirect()->route('imports.index', ['tab' => 'datasheet'])->with('success', sprintf(
                'Impor Datasheet Ketoko selesai (arsip terkompresi aman): %d SKU diproses (%d diperbarui, %d baru). Layer 2 lokal tetap utuh.',
                $result['total_items'],
                $result['updated_items'],
                $result['new_items']
            ));
        } catch (ImportGuardException $e) {
            return redirect()->route('imports.index', ['tab' => 'datasheet'])
                ->withInput($request->except('datasheet_file'))
                ->with('import_guard', [
                    'form' => 'datasheet',
                    'code' => $e->guardCode,
                    'message' => $e->getMessage(),
                ])
                ->withErrors(['datasheet_file' => $e->getMessage()]);
        } catch (Throwable $e) {
            return redirect()->route('imports.index', ['tab' => 'datasheet'])
                ->withErrors(['datasheet_file' => 'Gagal impor Datasheet Ketoko: '.$e->getMessage()]);
        }
    }

    public function downloadBatch(KetokoImportBatch $batch): Response|RedirectResponse
    {
        try {
            $file = $this->importer->readArchivedCsv($batch);
            $ext = strtolower(pathinfo((string) $file['filename'], PATHINFO_EXTENSION));
            $contentType = $ext === 'xlsx'
                ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
                : 'text/csv; charset=UTF-8';

            return response($file['content'], 200, [
                'Content-Type' => $contentType,
                'Content-Disposition' => 'attachment; filename="'.addslashes($file['filename']).'"',
            ]);
        } catch (Throwable $e) {
            return redirect()->route('imports.index', ['tab' => 'history'])
                ->withErrors(['archive' => $e->getMessage()]);
        }
    }

    public function rollbackBatch(Request $request, KetokoImportBatch $batch): RedirectResponse
    {
        $validated = $request->validate([
            'reason' => ['nullable', 'string', 'max:300'],
        ]);

        try {
            $res = $this->importer->rollbackBatch($batch, $validated['reason'] ?? null);
            $extra = $res['restored_items'] > 0
                ? " ({$res['restored_items']} item dipulihkan ke status aktif dari batch sebelumnya)."
                : '.';

            return redirect()->route('imports.index', ['tab' => 'history'])
                ->with('success', "Batch #{$batch->id} berhasil dibatalkan (rolled back). Analisa otomatis kembali memakai batch sah sebelumnya{$extra}");
        } catch (Throwable $e) {
            return redirect()->route('imports.index', ['tab' => 'history'])
                ->withErrors(['rollback' => $e->getMessage()]);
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
