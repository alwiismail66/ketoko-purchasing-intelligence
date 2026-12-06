<?php

namespace App\Services\Import;

use App\Models\Branch;
use App\Models\KetokoImportBatch;
use App\Models\KetokoItem;
use App\Models\KetokoPriceReference;
use App\Models\KetokoSalesRecord;
use App\Models\KetokoStockSnapshot;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use PhpOffice\PhpSpreadsheet\IOFactory;
use RuntimeException;

class KetokoCsvImportService
{
    public const ARCHIVE_DISK = 'import_archives';

    public const HIGH_MISSING_MIN_ACTIVE = 10;

    public const HIGH_MISSING_RATIO = 0.30;

    /**
     * Import Ketoko "Laporan Mutasi Item" CSV (Stimulsoft Data-Only or human headers).
     * Updates Layer 1 (ketoko_*) ONLY — never overwrites Layer 2 (Local Enrichment / Group / Cart).
     *
     * @param  array{force_duplicate?: bool, confirm_high_missing?: bool}  $options
     * @return array<string, mixed>
     */
    public function importMutasiStock(
        string $filePath,
        string $originalFilename,
        ?string $notes = null,
        array $options = []
    ): array {
        $forceDuplicate = (bool) ($options['force_duplicate'] ?? false);
        $confirmHighMissing = (bool) ($options['confirm_high_missing'] ?? false);

        $fileSha256 = $this->computeSha256($filePath);

        if (! $forceDuplicate) {
            $dupSame = KetokoImportBatch::query()
                ->where('import_type', 'mutasi_stock')
                ->where('status', 'completed')
                ->where('file_sha256', $fileSha256)
                ->latest('imported_at')
                ->first();

            if ($dupSame) {
                throw new ImportGuardException(
                    'duplicate_same',
                    sprintf(
                        'File ini 100%% identik (SHA-256: %s) dengan Batch #%d ("%s") yang sudah diimpor pada %s. Tidak perlu impor ulang kecuali Anda mencentang opsi paksa impor.',
                        $dupSame->shortHash(),
                        $dupSame->id,
                        $dupSame->original_filename ?? '-',
                        $dupSame->imported_at?->format('d M Y H:i') ?? '-'
                    ),
                    ['existing_batch_id' => $dupSame->id, 'sha256' => $fileSha256]
                );
            }
        }

        [$headers, $rows] = $this->readCsvFile($filePath);
        $colMap = $this->resolveMutasiColumns($headers);

        $branchesByCode = Branch::query()->pluck('id', 'code')->all();
        $now = Carbon::now();

        // Pre-scan unique codes to guard against accidental partial-export missing_review spike
        if (! $confirmHighMissing) {
            $incomingCodes = [];
            foreach ($rows as $row) {
                $code = trim((string) ($row[$colMap['code']] ?? ''));
                $deptCode = strtoupper(trim((string) ($row[$colMap['dept']] ?? '')));
                if ($code !== '' && $deptCode !== '') {
                    $incomingCodes[$code] = true;
                }
            }

            if (count($incomingCodes) > 0) {
                $activeCodes = KetokoItem::query()->where('sync_status', 'active')->pluck('ketoko_code')->all();
                $activeTotal = count($activeCodes);
                if ($activeTotal >= self::HIGH_MISSING_MIN_ACTIVE) {
                    $wouldBeMissing = 0;
                    foreach ($activeCodes as $ac) {
                        if (! isset($incomingCodes[$ac])) {
                            $wouldBeMissing++;
                        }
                    }
                    $ratio = $wouldBeMissing / $activeTotal;
                    if ($ratio >= self::HIGH_MISSING_RATIO) {
                        throw new ImportGuardException(
                            'high_missing_review',
                            sprintf(
                                'Peringatan Impor Parsial: File ini akan menandai %d dari %d SKU aktif (%.0f%%) sebagai missing_review. Pastikan Anda mengekspor Mutasi Item untuk "-- Semua Gudang --", atau centang konfirmasi di bawah bila memang disengaja.',
                                $wouldBeMissing,
                                $activeTotal,
                                $ratio * 100
                            ),
                            [
                                'would_be_missing' => $wouldBeMissing,
                                'active_total' => $activeTotal,
                                'ratio' => round($ratio, 4),
                            ]
                        );
                    }
                }
            }
        }

        $archive = $this->archiveRawFile($filePath, $fileSha256, $now);

        return DB::transaction(function () use ($rows, $colMap, $branchesByCode, $originalFilename, $notes, $now, $archive) {
            $batch = KetokoImportBatch::query()->create([
                'import_type' => 'mutasi_stock',
                'original_filename' => $originalFilename,
                'file_sha256' => $archive['file_sha256'],
                'archive_disk' => $archive['archive_disk'],
                'archive_path' => $archive['archive_path'],
                'original_size_bytes' => $archive['original_size_bytes'],
                'compressed_size_bytes' => $archive['compressed_size_bytes'],
                'row_count' => 0,
                'status' => 'processing',
                'notes' => $notes,
                'imported_at' => $now,
            ]);

            $uniqueItems = [];
            $stockRowsByKey = []; // item_code|branch_id => aggregated row
            $skippedRows = 0;

            foreach ($rows as $row) {
                $code = trim((string) ($row[$colMap['code']] ?? ''));
                $deptCode = strtoupper(trim((string) ($row[$colMap['dept']] ?? '')));

                if ($code === '' || $deptCode === '') {
                    $skippedRows++;

                    continue;
                }

                // Auto-register branch if Ketoko introduces a new dept code (non-hardcoded)
                if (! isset($branchesByCode[$deptCode])) {
                    $newBranch = Branch::query()->create([
                        'code' => $deptCode,
                        'name' => $deptCode,
                        'role_type' => 'branch',
                        'is_active' => true,
                        'sort_order' => count($branchesByCode) + 1,
                    ]);
                    $branchesByCode[$deptCode] = $newBranch->id;
                }

                $name = trim((string) ($row[$colMap['name']] ?? $code));
                $unit = trim((string) ($row[$colMap['unit']] ?? 'PCS')) ?: 'PCS';
                $stockQty = (int) round($this->parseNumber($row[$colMap['stock_qty']] ?? '0'));
                $stockVal = $this->parseNumber($row[$colMap['stock_val']] ?? '0');

                $uniqueItems[$code] = [
                    'ketoko_code' => $code,
                    'name' => mb_substr($name, 0, 255),
                    'unit' => mb_substr($unit, 0, 30),
                    'last_seen_batch_id' => $batch->id,
                    'sync_status' => 'active',
                    'created_at' => $now,
                    'updated_at' => $now,
                ];

                $bId = $branchesByCode[$deptCode];
                $key = $code.'|'.$bId;
                if (! isset($stockRowsByKey[$key])) {
                    $stockRowsByKey[$key] = [
                        'code' => $code,
                        'branch_id' => $bId,
                        'stock_qty' => 0,
                        'stock_value' => 0.0,
                    ];
                }
                $stockRowsByKey[$key]['stock_qty'] += $stockQty;
                $stockRowsByKey[$key]['stock_value'] += $stockVal;
            }

            if (count($uniqueItems) === 0) {
                throw new RuntimeException('File CSV Mutasi Item tidak memiliki baris data valid.');
            }

            // Track how many items existed before this import
            $existingCodes = KetokoItem::query()->pluck('ketoko_code')->flip()->all();
            $newItemCount = 0;
            foreach (array_keys($uniqueItems) as $c) {
                if (! isset($existingCodes[$c])) {
                    $newItemCount++;
                }
            }

            // Upsert ketoko_items in chunks (Layer 1 only)
            foreach (array_chunk(array_values($uniqueItems), 500) as $chunk) {
                KetokoItem::query()->upsert(
                    $chunk,
                    ['ketoko_code'],
                    ['name', 'unit', 'last_seen_batch_id', 'sync_status', 'updated_at']
                );
            }

            // Flag previously active items missing from this full stock snapshot as missing_review (NEVER delete!)
            $missingReviewCount = KetokoItem::query()
                ->where('sync_status', 'active')
                ->where(function ($q) use ($batch) {
                    $q->whereNull('last_seen_batch_id')
                        ->orWhere('last_seen_batch_id', '!=', $batch->id);
                })
                ->update(['sync_status' => 'missing_review', 'updated_at' => $now]);

            // Resolve item_id map
            $itemIdByCode = KetokoItem::query()
                ->whereIn('ketoko_code', array_keys($uniqueItems))
                ->pluck('id', 'ketoko_code')
                ->all();

            // Insert stock snapshots in chunks & collect HPP AVG price references
            $snapshotInserts = [];
            $hppAggByItem = []; // item_id => ['qty' => ..., 'val' => ...]

            foreach ($stockRowsByKey as $sr) {
                $itemId = $itemIdByCode[$sr['code']] ?? null;
                if (! $itemId) {
                    continue;
                }

                $avgCost = ($sr['stock_qty'] > 0 && $sr['stock_value'] > 0)
                    ? round($sr['stock_value'] / $sr['stock_qty'], 2)
                    : null;

                $snapshotInserts[] = [
                    'item_id' => $itemId,
                    'branch_id' => $sr['branch_id'],
                    'stock_qty' => $sr['stock_qty'],
                    'stock_value' => round($sr['stock_value'], 2),
                    'avg_cost' => $avgCost,
                    'batch_id' => $batch->id,
                    'snapshot_at' => $now,
                    'created_at' => $now,
                    'updated_at' => $now,
                ];

                if ($sr['stock_qty'] > 0 && $sr['stock_value'] > 0) {
                    if (! isset($hppAggByItem[$itemId])) {
                        $hppAggByItem[$itemId] = ['qty' => 0, 'val' => 0.0];
                    }
                    $hppAggByItem[$itemId]['qty'] += $sr['stock_qty'];
                    $hppAggByItem[$itemId]['val'] += $sr['stock_value'];
                }
            }

            foreach (array_chunk($snapshotInserts, 1000) as $chunk) {
                KetokoStockSnapshot::query()->insert($chunk);
            }

            // Refresh hpp_avg price references for items with positive stock value (keep supplier_price/last_purchase intact)
            if (count($hppAggByItem) > 0) {
                $hppItemIds = array_keys($hppAggByItem);
                foreach (array_chunk($hppItemIds, 1000) as $idChunk) {
                    KetokoPriceReference::query()
                        ->where('source_type', 'hpp_avg')
                        ->whereIn('item_id', $idChunk)
                        ->delete();
                }

                $priceInserts = [];
                foreach ($hppAggByItem as $itemId => $agg) {
                    $priceInserts[] = [
                        'item_id' => $itemId,
                        'source_type' => 'hpp_avg',
                        'unit_price' => round($agg['val'] / $agg['qty'], 2),
                        'effective_date' => $now->toDateString(),
                        'batch_id' => $batch->id,
                        'created_at' => $now,
                        'updated_at' => $now,
                    ];
                }

                foreach (array_chunk($priceInserts, 1000) as $chunk) {
                    KetokoPriceReference::query()->insert($chunk);
                }
            }

            $batch->update([
                'row_count' => count($snapshotInserts),
                'status' => 'completed',
                'notes' => trim(($notes ? $notes.' · ' : '').sprintf(
                    '%d SKU aktif (%d baru), %d baris stok, %d item ditandai missing_review',
                    count($uniqueItems),
                    $newItemCount,
                    count($snapshotInserts),
                    $missingReviewCount
                )),
            ]);

            return [
                'batch' => $batch->fresh(),
                'unique_items' => count($uniqueItems),
                'new_items' => $newItemCount,
                'snapshot_rows' => count($snapshotInserts),
                'missing_review_count' => $missingReviewCount,
                'skipped_rows' => $skippedRows,
            ];
        });
    }

    /**
     * Import Ketoko "Laporan Penjualan Per Item" CSV for a SPECIFIC branch (LC-PUR-PLN-35).
     *
     * @param  array{force_duplicate?: bool}  $options
     * @return array<string, mixed>
     */
    public function importBranchSales(
        string $filePath,
        string $originalFilename,
        Branch $branch,
        string $periodStart,
        string $periodEnd,
        ?string $notes = null,
        array $options = []
    ): array {
        $forceDuplicate = (bool) ($options['force_duplicate'] ?? false);
        $fileSha256 = $this->computeSha256($filePath);

        if (! $forceDuplicate) {
            // Layer 1: Identical file already imported for the SAME branch
            $dupSame = KetokoImportBatch::query()
                ->where('import_type', 'sales_branch')
                ->where('branch_id', $branch->id)
                ->where('status', 'completed')
                ->where('file_sha256', $fileSha256)
                ->latest('imported_at')
                ->first();

            if ($dupSame) {
                throw new ImportGuardException(
                    'duplicate_same',
                    sprintf(
                        'File penjualan cabang %s ini 100%% identik (SHA-256: %s) dengan Batch #%d yang sudah diimpor pada %s. Tidak perlu impor ulang kecuali Anda mencentang opsi paksa impor.',
                        $branch->code,
                        $dupSame->shortHash(),
                        $dupSame->id,
                        $dupSame->imported_at?->format('d M Y H:i') ?? '-'
                    ),
                    ['existing_batch_id' => $dupSame->id, 'sha256' => $fileSha256]
                );
            }

            // Layer 2: Identical file previously uploaded to a DIFFERENT branch (catch wrong-branch file upload!)
            $dupOther = KetokoImportBatch::query()
                ->with('branch')
                ->where('import_type', 'sales_branch')
                ->whereNotNull('branch_id')
                ->where('branch_id', '!=', $branch->id)
                ->where('status', 'completed')
                ->where('file_sha256', $fileSha256)
                ->latest('imported_at')
                ->first();

            if ($dupOther) {
                $otherCode = $dupOther->branch?->code ?? ('#'.$dupOther->branch_id);
                throw new ImportGuardException(
                    'duplicate_other_branch',
                    sprintf(
                        'Peringatan Salah Pilih File: Isi file ini 100%% identik (SHA-256: %s) dengan file penjualan yang sudah diimpor untuk cabang %s (Batch #%d pada %s). Pastikan Anda tidak salah memilih file cabang, atau centang opsi paksa impor bila memang benar identik.',
                        $dupOther->shortHash(),
                        $otherCode,
                        $dupOther->id,
                        $dupOther->imported_at?->format('d M Y H:i') ?? '-'
                    ),
                    ['existing_batch_id' => $dupOther->id, 'other_branch_code' => $otherCode, 'sha256' => $fileSha256]
                );
            }
        }

        [$headers, $rows] = $this->readCsvFile($filePath);
        $colMap = $this->resolveSalesColumns($headers);

        $start = Carbon::parse($periodStart)->startOfDay();
        $end = Carbon::parse($periodEnd)->startOfDay();
        if ($end->lt($start)) {
            throw new RuntimeException('Tanggal akhir periode tidak boleh lebih awal dari tanggal mulai.');
        }
        $calendarDays = max(1, (int) $start->diffInDays($end) + 1);
        $now = Carbon::now();

        $archive = $this->archiveRawFile($filePath, $fileSha256, $now);

        return DB::transaction(function () use (
            $rows,
            $colMap,
            $branch,
            $originalFilename,
            $start,
            $end,
            $calendarDays,
            $notes,
            $now,
            $archive
        ) {
            $batch = KetokoImportBatch::query()->create([
                'import_type' => 'sales_branch',
                'branch_id' => $branch->id,
                'period_start' => $start->toDateString(),
                'period_end' => $end->toDateString(),
                'calendar_days' => $calendarDays,
                'original_filename' => $originalFilename,
                'file_sha256' => $archive['file_sha256'],
                'archive_disk' => $archive['archive_disk'],
                'archive_path' => $archive['archive_path'],
                'original_size_bytes' => $archive['original_size_bytes'],
                'compressed_size_bytes' => $archive['compressed_size_bytes'],
                'row_count' => 0,
                'status' => 'processing',
                'notes' => $notes,
                'imported_at' => $now,
            ]);

            $itemsToUpsert = [];
            $salesAggByCode = [];
            $skippedRows = 0;

            foreach ($rows as $row) {
                $code = trim((string) ($row[$colMap['code']] ?? ''));
                if ($code === '') {
                    $skippedRows++;

                    continue;
                }

                $name = trim((string) ($row[$colMap['name']] ?? $code));
                $category = $colMap['category'] !== null ? trim((string) ($row[$colMap['category']] ?? '')) : null;
                $brand = $colMap['brand'] !== null ? trim((string) ($row[$colMap['brand']] ?? '')) : null;
                $unit = $colMap['unit'] !== null ? (trim((string) ($row[$colMap['unit']] ?? 'PCS')) ?: 'PCS') : 'PCS';
                $soldQty = (int) round($this->parseNumber($row[$colMap['sold_qty']] ?? '0'));
                $soldRev = $colMap['sold_rev'] !== null ? $this->parseNumber($row[$colMap['sold_rev']] ?? '0') : 0.0;

                $itemsToUpsert[$code] = [
                    'ketoko_code' => $code,
                    'name' => mb_substr($name, 0, 255),
                    'unit' => mb_substr($unit, 0, 30),
                    'ketoko_category' => $category !== '' ? mb_substr((string) $category, 0, 120) : null,
                    'ketoko_brand' => $brand !== '' ? mb_substr((string) $brand, 0, 120) : null,
                    'sync_status' => 'active',
                    'created_at' => $now,
                    'updated_at' => $now,
                ];

                if (! isset($salesAggByCode[$code])) {
                    $salesAggByCode[$code] = ['qty' => 0, 'rev' => 0.0];
                }
                $salesAggByCode[$code]['qty'] += $soldQty;
                $salesAggByCode[$code]['rev'] += $soldRev;
            }

            if (count($salesAggByCode) === 0) {
                throw new RuntimeException('File CSV Penjualan tidak memiliki baris data valid.');
            }

            // Upsert ketoko_items metadata without altering enrichment
            foreach (array_chunk(array_values($itemsToUpsert), 500) as $chunk) {
                KetokoItem::query()->upsert(
                    $chunk,
                    ['ketoko_code'],
                    ['name', 'unit', 'ketoko_category', 'ketoko_brand', 'updated_at']
                );
            }

            $itemIdByCode = KetokoItem::query()
                ->whereIn('ketoko_code', array_keys($salesAggByCode))
                ->pluck('id', 'ketoko_code')
                ->all();

            $salesInserts = [];
            foreach ($salesAggByCode as $code => $agg) {
                $itemId = $itemIdByCode[$code] ?? null;
                if (! $itemId) {
                    continue;
                }
                $salesInserts[] = [
                    'item_id' => $itemId,
                    'branch_id' => $branch->id,
                    'period_start' => $start->toDateString(),
                    'period_end' => $end->toDateString(),
                    'calendar_days' => $calendarDays,
                    'sold_qty' => $agg['qty'],
                    'sold_revenue' => round($agg['rev'], 2),
                    'batch_id' => $batch->id,
                    'created_at' => $now,
                    'updated_at' => $now,
                ];
            }

            foreach (array_chunk($salesInserts, 1000) as $chunk) {
                KetokoSalesRecord::query()->insert($chunk);
            }

            $batch->update([
                'row_count' => count($salesInserts),
                'status' => 'completed',
                'notes' => trim(($notes ? $notes.' · ' : '').sprintf(
                    'Cabang %s · %d SKU terjual (%d hari kalender)',
                    $branch->code,
                    count($salesInserts),
                    $calendarDays
                )),
            ]);

            return [
                'batch' => $batch->fresh(),
                'branch_code' => $branch->code,
                'sales_rows' => count($salesInserts),
                'calendar_days' => $calendarDays,
                'skipped_rows' => $skippedRows,
            ];
        });
    }

    /**
     * @return array{0: array<int, string>, 1: array<int, array<int, string>>}
     */
    protected function readCsvFile(string $filePath): array
    {
        if (! is_readable($filePath)) {
            throw new RuntimeException('File CSV tidak dapat dibaca.');
        }

        $handle = fopen($filePath, 'r');
        if ($handle === false) {
            throw new RuntimeException('Gagal membuka file CSV.');
        }

        $headers = null;
        $rows = [];
        while (($line = fgetcsv($handle)) !== false) {
            if ($headers === null) {
                // Strip UTF-8 BOM on first cell
                if (isset($line[0])) {
                    $line[0] = preg_replace('/^\xEF\xBB\xBF/', '', (string) $line[0]);
                }
                $headers = array_map(fn ($h) => trim((string) $h), $line);

                continue;
            }

            if (count($line) === 1 && trim((string) $line[0]) === '') {
                continue;
            }
            $rows[] = $line;
        }
        fclose($handle);

        if (! $headers || count($headers) < 3) {
            throw new RuntimeException('Header CSV tidak valid atau file kosong.');
        }

        return [$headers, $rows];
    }

    /**
     * @param  array<int, string>  $headers
     * @return array<string, int>
     */
    protected function resolveMutasiColumns(array $headers): array
    {
        $index = array_flip($headers);
        $lower = array_flip(array_map('mb_strtolower', $headers));

        // Stimulsoft Data-Only format (verified on Ketoko 2.3.1.3)
        if (isset($index['Text1'], $index['Text10'], $index['Text32'])) {
            return [
                'code' => $index['Text1'],
                'name' => $index['Text2'] ?? $index['Text1'],
                'dept' => $index['Text10'],
                'unit' => $index['Text11'] ?? $index['Text1'],
                'stock_qty' => $index['Text32'],
                'stock_val' => $index['Text35'] ?? $index['Text32'],
            ];
        }

        // Human-readable header fallback
        $codeIdx = $lower['kode item'] ?? $lower['kode_item'] ?? null;
        $deptIdx = $lower['dept.'] ?? $lower['dept'] ?? $lower['gudang'] ?? null;
        $qtyIdx = $lower['akhir'] ?? $lower['stok akhir'] ?? $lower['stok'] ?? null;

        if ($codeIdx === null || $deptIdx === null || $qtyIdx === null) {
            throw new RuntimeException(
                'Format kolom CSV Mutasi Item tidak dikenali. Gunakan ekspor Stimulsoft "Csv (Data only)" (Text1, Text2, Text10, Text11, Text32, Text35) atau kolom standar (Kode Item, Nama Item, Dept., Satuan, Akhir, Nilai Akhir).'
            );
        }

        return [
            'code' => $codeIdx,
            'name' => $lower['nama item'] ?? $lower['nama_item'] ?? $codeIdx,
            'dept' => $deptIdx,
            'unit' => $lower['satuan'] ?? $codeIdx,
            'stock_qty' => $qtyIdx,
            'stock_val' => $lower['nilai akhir'] ?? $lower['nilai'] ?? $qtyIdx,
        ];
    }

    /**
     * @param  array<int, string>  $headers
     * @return array<string, int|null>
     */
    protected function resolveSalesColumns(array $headers): array
    {
        $index = array_flip($headers);
        $lower = array_flip(array_map('mb_strtolower', $headers));

        // Stimulsoft Data-Only format (verified on Ketoko 2.3.1.3)
        if (isset($index['Text20'], $index['Text10'])) {
            return [
                'code' => $index['Text20'],
                'name' => $index['Text31'] ?? $index['Text20'],
                'category' => $index['Text24'] ?? null,
                'brand' => $index['Text6'] ?? null,
                'sold_qty' => $index['Text10'],
                'unit' => $index['Text29'] ?? null,
                'sold_rev' => $index['Text35'] ?? null,
            ];
        }

        // Human-readable header fallback
        $codeIdx = $lower['kode item'] ?? $lower['kode_item'] ?? null;
        $qtyIdx = $lower['jumlah'] ?? $lower['qty'] ?? $lower['terjual'] ?? null;

        if ($codeIdx === null || $qtyIdx === null) {
            throw new RuntimeException(
                'Format kolom CSV Penjualan tidak dikenali. Gunakan ekspor Stimulsoft "Csv (Data only)" (Text20, Text31, Text24, Text6, Text10, Text29, Text35) atau kolom standar (Kode Item, Nama Item, Jumlah).'
            );
        }

        return [
            'code' => $codeIdx,
            'name' => $lower['nama item'] ?? $lower['nama_item'] ?? $codeIdx,
            'category' => $lower['jenis'] ?? $lower['kategori'] ?? null,
            'brand' => $lower['merek'] ?? $lower['brand'] ?? null,
            'sold_qty' => $qtyIdx,
            'unit' => $lower['satuan'] ?? null,
            'sold_rev' => $lower['total harga'] ?? $lower['total'] ?? null,
        ];
    }

    /**
     * Rollback an import batch without deleting audit history.
     * PlanningCalculatorService & ItemController only read status='completed' batches,
     * so rolling back immediately reverts active stock/sales to the previous completed batch.
     *
     * @return array{batch: KetokoImportBatch, restored_items: int}
     */
    public function rollbackBatch(KetokoImportBatch $batch, ?string $reason = null): array
    {
        if ($batch->status === 'rolled_back') {
            throw new RuntimeException("Batch #{$batch->id} sudah berstatus dibatalkan (rolled back).");
        }

        return DB::transaction(function () use ($batch, $reason) {
            $now = Carbon::now();
            $batch->update([
                'status' => 'rolled_back',
                'rolled_back_at' => $now,
                'rollback_reason' => $reason ? mb_substr(trim($reason), 0, 300) : 'Dibatalkan manual oleh operator',
            ]);

            $restoredItems = 0;
            if ($batch->import_type === 'mutasi_stock') {
                $prevBatch = KetokoImportBatch::query()
                    ->where('import_type', 'mutasi_stock')
                    ->where('status', 'completed')
                    ->latest('imported_at')
                    ->latest('id')
                    ->first();

                if ($prevBatch) {
                    $prevItemIds = KetokoStockSnapshot::query()
                        ->where('batch_id', $prevBatch->id)
                        ->distinct()
                        ->pluck('item_id')
                        ->all();

                    if (count($prevItemIds) > 0) {
                        $restoredItems = KetokoItem::query()
                            ->whereIn('id', $prevItemIds)
                            ->where('sync_status', 'missing_review')
                            ->update([
                                'sync_status' => 'active',
                                'last_seen_batch_id' => $prevBatch->id,
                                'updated_at' => $now,
                            ]);
                    }
                }
            }

            return [
                'batch' => $batch->fresh(),
                'restored_items' => $restoredItems,
            ];
        });
    }

    /**
     * Read and decompress the original CSV file archived for a batch.
     *
     * @return array{content: string, filename: string}
     */
    public function readArchivedCsv(KetokoImportBatch $batch): array
    {
        if (! $batch->hasArchive()) {
            throw new RuntimeException("Batch #{$batch->id} tidak memiliki arsip file (kemungkinan dari data simulasi/impor lama).");
        }

        $disk = Storage::disk((string) $batch->archive_disk);
        if (! $disk->exists((string) $batch->archive_path)) {
            throw new RuntimeException("File arsip untuk Batch #{$batch->id} tidak ditemukan di storage.");
        }

        $raw = (string) $disk->get((string) $batch->archive_path);
        $decoded = str_ends_with((string) $batch->archive_path, '.gz')
            ? gzdecode($raw)
            : $raw;

        if ($decoded === false) {
            throw new RuntimeException("Gagal membaca/mendekompresi arsip Batch #{$batch->id}.");
        }

        $filename = basename((string) ($batch->original_filename ?: "batch_{$batch->id}.csv"));
        if (! str_ends_with(mb_strtolower($filename), '.csv') && ! str_ends_with(mb_strtolower($filename), '.txt')) {
            $filename .= '.csv';
        }

        return [
            'content' => $decoded,
            'filename' => $filename,
        ];
    }

    protected function computeSha256(string $filePath): string
    {
        if (! is_readable($filePath)) {
            throw new RuntimeException('File CSV tidak dapat dibaca.');
        }
        $hash = hash_file('sha256', $filePath);
        if ($hash === false) {
            throw new RuntimeException('Gagal menghitung sidik jari SHA-256 file.');
        }

        return $hash;
    }

    /**
     * Store gzip-compressed raw CSV in private disk, deduplicated by SHA-256.
     *
     * @return array{file_sha256: string, archive_disk: string, archive_path: string, original_size_bytes: int, compressed_size_bytes: int}
     */
    protected function archiveRawFile(string $filePath, string $sha256, Carbon $now): array
    {
        $rawContent = file_get_contents($filePath);
        if ($rawContent === false) {
            throw new RuntimeException('Gagal membaca isi file untuk diarsipkan.');
        }

        $originalSize = strlen($rawContent);
        $compressed = gzencode($rawContent, 6);
        if ($compressed === false) {
            throw new RuntimeException('Gagal mengompresi file arsip.');
        }
        $compressedSize = strlen($compressed);

        $diskName = (string) env('IMPORT_ARCHIVES_DISK', self::ARCHIVE_DISK);
        $disk = Storage::disk($diskName);

        // Reuse existing archive path if identical SHA-256 already archived
        $existingArchive = KetokoImportBatch::query()
            ->where('file_sha256', $sha256)
            ->whereNotNull('archive_disk')
            ->whereNotNull('archive_path')
            ->first(['archive_disk', 'archive_path', 'compressed_size_bytes']);

        if ($existingArchive && Storage::disk((string) $existingArchive->archive_disk)->exists((string) $existingArchive->archive_path)) {
            return [
                'file_sha256' => $sha256,
                'archive_disk' => (string) $existingArchive->archive_disk,
                'archive_path' => (string) $existingArchive->archive_path,
                'original_size_bytes' => $originalSize,
                'compressed_size_bytes' => (int) ($existingArchive->compressed_size_bytes ?? $compressedSize),
            ];
        }

        $relativePath = sprintf('%s/%s/%s.csv.gz', $now->format('Y'), $now->format('m'), $sha256);
        if (! $disk->exists($relativePath)) {
            $disk->put($relativePath, $compressed);
        }

        return [
            'file_sha256' => $sha256,
            'archive_disk' => $diskName,
            'archive_path' => $relativePath,
            'original_size_bytes' => $originalSize,
            'compressed_size_bytes' => $compressedSize,
        ];
    }

    /**
     * Import Ketoko "/datasheet" Excel (.xlsx) — 14 core columns + optional superset columns.
     * Updates Layer 1 (ketoko_items) ONLY — never overwrites Layer 2 (Local Enrichment / Group / Stock).
     *
     * @param  array{force_duplicate?: bool}  $options
     * @return array<string, mixed>
     */
    public function importDatasheetExcel(
        string $filePath,
        string $originalFilename,
        ?string $notes = null,
        array $options = []
    ): array {
        $forceDuplicate = (bool) ($options['force_duplicate'] ?? false);
        $fileSha256 = $this->computeSha256($filePath);

        if (! $forceDuplicate) {
            $dupSame = KetokoImportBatch::query()
                ->where('import_type', 'datasheet_master')
                ->where('status', 'completed')
                ->where('file_sha256', $fileSha256)
                ->latest('imported_at')
                ->first();

            if ($dupSame) {
                throw new ImportGuardException(
                    'duplicate_same',
                    sprintf(
                        'File Datasheet ini 100%% identik (SHA-256: %s) dengan Batch #%d ("%s") yang sudah diimpor pada %s. Centang opsi paksa impor jika tetap ingin memproses ulang.',
                        $dupSame->shortHash(),
                        $dupSame->id,
                        $dupSame->original_filename ?? '-',
                        $dupSame->imported_at?->format('d M Y H:i') ?? '-'
                    ),
                    ['existing_batch_id' => $dupSame->id, 'sha256' => $fileSha256]
                );
            }
        }

        [$headers, $rows] = $this->readSpreadsheetFile($filePath);
        $colMap = $this->resolveDatasheetColumns($headers);
        $now = Carbon::now();
        $archive = $this->archiveRawFile($filePath, $fileSha256, $now);

        return DB::transaction(function () use ($rows, $colMap, $originalFilename, $notes, $now, $archive) {
            $batch = KetokoImportBatch::query()->create([
                'import_type' => 'datasheet_master',
                'original_filename' => $originalFilename,
                'file_sha256' => $archive['file_sha256'],
                'archive_disk' => $archive['archive_disk'],
                'archive_path' => $archive['archive_path'],
                'original_size_bytes' => $archive['original_size_bytes'],
                'compressed_size_bytes' => $archive['compressed_size_bytes'],
                'status' => 'processing',
                'notes' => $notes,
                'imported_at' => $now,
            ]);

            $itemsToUpsert = [];
            $skippedRows = 0;

            foreach ($rows as $row) {
                $code = $this->cleanCell($row[$colMap['code']] ?? null);
                if ($code === '') {
                    $skippedRows++;

                    continue;
                }

                $name = $this->cleanCell($row[$colMap['name']] ?? null) ?: $code;
                $unit = $colMap['unit'] !== null ? ($this->cleanCell($row[$colMap['unit']] ?? null) ?: 'PCS') : 'PCS';

                $record = [
                    'ketoko_code' => mb_substr($code, 0, 80),
                    'barcode' => $this->nullableCell($row, $colMap['barcode'], 100),
                    'sku' => $this->nullableCell($row, $colMap['sku'], 100),
                    'name' => mb_substr($name, 0, 255),
                    'unit' => mb_substr($unit, 0, 30),
                    'ketoko_category' => $this->nullableCell($row, $colMap['category'], 120),
                    'ketoko_sub_category' => $this->nullableCell($row, $colMap['sub_category'], 100),
                    'ketoko_brand' => $this->nullableCell($row, $colMap['brand'], 120),
                    'rack' => $this->nullableCell($row, $colMap['rack'], 150),
                    'item_type' => $this->nullableCell($row, $colMap['item_type'], 30),
                    'cost_price' => $colMap['cost_price'] !== null ? round($this->parseNumber($row[$colMap['cost_price']] ?? null), 2) : null,
                    'sell_price' => $colMap['sell_price'] !== null ? round($this->parseNumber($row[$colMap['sell_price']] ?? null), 2) : null,
                    'description' => $this->nullableCell($row, $colMap['description'], 65000),
                    'point' => $colMap['point'] !== null ? round($this->parseNumber($row[$colMap['point']] ?? null), 2) : null,
                    'sales_commission' => $colMap['sales_commission'] !== null ? round($this->parseNumber($row[$colMap['sales_commission']] ?? null), 2) : null,
                    'ketoko_min_stock' => $colMap['min_stock'] !== null ? round($this->parseNumber($row[$colMap['min_stock']] ?? null), 2) : null,
                    'ketoko_supplier_code' => $this->nullableCell($row, $colMap['supplier_code'], 100),
                    'uses_serial' => $colMap['uses_serial'] !== null ? $this->parseBoolFlag($row[$colMap['uses_serial']] ?? null) : null,
                    'is_consignment' => $colMap['is_consignment'] !== null ? $this->parseBoolFlag($row[$colMap['is_consignment']] ?? null) : null,
                    'sales_status' => $this->nullableCell($row, $colMap['sales_status'], 40),
                    'tax_type' => $this->nullableCell($row, $colMap['tax_type'], 30),
                    'tax_system' => $this->nullableCell($row, $colMap['tax_system'], 30),
                    'djp_ref_code' => $this->nullableCell($row, $colMap['djp_ref_code'], 60),
                    'djp_item_option' => $this->nullableCell($row, $colMap['djp_item_option'], 20),
                    'last_datasheet_batch_id' => $batch->id,
                    'last_datasheet_synced_at' => $now,
                    'sync_status' => 'active',
                    'created_at' => $now,
                    'updated_at' => $now,
                ];

                $itemsToUpsert[$record['ketoko_code']] = $record;
            }

            if (count($itemsToUpsert) === 0) {
                throw new RuntimeException('File Datasheet tidak memiliki baris item valid.');
            }

            $existingCount = KetokoItem::query()
                ->whereIn('ketoko_code', array_keys($itemsToUpsert))
                ->count();
            $newCount = count($itemsToUpsert) - $existingCount;

            $updateCols = [
                'barcode',
                'sku',
                'name',
                'unit',
                'ketoko_category',
                'ketoko_brand',
                'rack',
                'item_type',
                'cost_price',
                'sell_price',
                'description',
                'point',
                'sales_commission',
                'last_datasheet_batch_id',
                'last_datasheet_synced_at',
                'updated_at',
            ];

            // Include optional superset columns in update only when present in the uploaded sheet
            $optionalMap = [
                'sub_category' => 'ketoko_sub_category',
                'min_stock' => 'ketoko_min_stock',
                'supplier_code' => 'ketoko_supplier_code',
                'uses_serial' => 'uses_serial',
                'is_consignment' => 'is_consignment',
                'sales_status' => 'sales_status',
                'tax_type' => 'tax_type',
                'tax_system' => 'tax_system',
                'djp_ref_code' => 'djp_ref_code',
                'djp_item_option' => 'djp_item_option',
            ];
            foreach ($optionalMap as $key => $dbCol) {
                if ($colMap[$key] !== null) {
                    $updateCols[] = $dbCol;
                }
            }

            foreach (array_chunk(array_values($itemsToUpsert), 500) as $chunk) {
                KetokoItem::query()->upsert($chunk, ['ketoko_code'], $updateCols);
            }

            $batch->update([
                'row_count' => count($itemsToUpsert),
                'status' => 'completed',
                'notes' => trim(($notes ? $notes.' · ' : '').sprintf(
                    'Datasheet Ketoko · %d SKU (%d diperbarui, %d baru)',
                    count($itemsToUpsert),
                    $existingCount,
                    $newCount
                )),
            ]);

            return [
                'batch' => $batch->fresh(),
                'total_items' => count($itemsToUpsert),
                'updated_items' => $existingCount,
                'new_items' => $newCount,
                'skipped_rows' => $skippedRows,
            ];
        });
    }

    /**
     * @return array{0: array<int, string>, 1: array<int, array<int, mixed>>}
     */
    protected function readSpreadsheetFile(string $filePath): array
    {
        if (! is_readable($filePath)) {
            throw new RuntimeException('File Excel Datasheet tidak dapat dibaca.');
        }

        $spreadsheet = IOFactory::load($filePath);
        $sheet = $spreadsheet->getActiveSheet();
        $allRows = $sheet->toArray(null, false, false, false);

        if (count($allRows) < 2) {
            throw new RuntimeException('File Excel Datasheet kosong atau hanya berisi header.');
        }

        $headers = array_map(fn ($h) => trim((string) $h), $allRows[0]);
        $rows = array_slice($allRows, 1);

        return [$headers, $rows];
    }

    /**
     * @param  array<int, string>  $headers
     * @return array<string, int|null>
     */
    protected function resolveDatasheetColumns(array $headers): array
    {
        $normalized = [];
        foreach ($headers as $idx => $h) {
            $key = preg_replace('/[^a-z0-9]/', '', mb_strtolower(trim($h)));
            if ($key !== '' && ! isset($normalized[$key])) {
                $normalized[$key] = $idx;
            }
        }

        $codeIdx = $normalized['kodeitem'] ?? null;
        $nameIdx = $normalized['namaitem'] ?? null;

        if ($codeIdx === null || $nameIdx === null) {
            throw new RuntimeException(
                'Format kolom Datasheet Ketoko tidak dikenali. Pastikan menggunakan file "Export Excel" dari halaman /datasheet Ketoko (minimal memuat kolom KodeItem dan NamaItem).'
            );
        }

        return [
            'code' => $codeIdx,
            'barcode' => $normalized['barcode'] ?? null,
            'sku' => $normalized['sku'] ?? $normalized['skustockkeepingunit'] ?? null,
            'name' => $nameIdx,
            'category' => $normalized['jenis'] ?? null,
            'sub_category' => $normalized['subjenis'] ?? null,
            'brand' => $normalized['merek'] ?? $normalized['merk'] ?? null,
            'rack' => $normalized['rak'] ?? null,
            'item_type' => $normalized['tipeitem'] ?? null,
            'unit' => $normalized['satuan'] ?? null,
            'cost_price' => $normalized['hargapokok'] ?? null,
            'sell_price' => $normalized['hargajual'] ?? null,
            'description' => $normalized['keterangan'] ?? null,
            'point' => $normalized['poin'] ?? $normalized['point'] ?? null,
            'sales_commission' => $normalized['komisisales'] ?? null,
            'min_stock' => $normalized['stokminimum'] ?? $normalized['stokmin'] ?? null,
            'supplier_code' => $normalized['kodesupplier'] ?? $normalized['supplier'] ?? null,
            'uses_serial' => $normalized['menggunakanserial'] ?? $normalized['itemserial'] ?? null,
            'is_consignment' => $normalized['konsinyasi'] ?? null,
            'sales_status' => $normalized['statusjual'] ?? null,
            'tax_type' => $normalized['jenispajak'] ?? null,
            'tax_system' => $normalized['sistempajak'] ?? null,
            'djp_ref_code' => $normalized['koderefbrgjasa'] ?? null,
            'djp_item_option' => $normalized['opsibrgjasa'] ?? null,
        ];
    }

    protected function cleanCell(mixed $value): string
    {
        if ($value === null) {
            return '';
        }

        return trim(ltrim((string) $value, "'"));
    }

    /**
     * @param  array<int, mixed>  $row
     */
    protected function nullableCell(array $row, ?int $idx, int $maxLen): ?string
    {
        if ($idx === null) {
            return null;
        }
        $val = $this->cleanCell($row[$idx] ?? null);

        return $val !== '' ? mb_substr($val, 0, $maxLen) : null;
    }

    protected function parseBoolFlag(mixed $val): ?bool
    {
        $clean = strtoupper(trim((string) ($val ?? '')));
        if ($clean === '') {
            return null;
        }
        if (in_array($clean, ['Y', 'YES', '1', 'TRUE', 'YA'], true)) {
            return true;
        }
        if (in_array($clean, ['N', 'NO', '0', 'FALSE', 'TIDAK'], true)) {
            return false;
        }

        return null;
    }

    protected function parseNumber(mixed $val): float
    {
        if ($val === null) {
            return 0.0;
        }
        $clean = str_replace([',', ' '], '', trim((string) $val));

        return is_numeric($clean) ? (float) $clean : 0.0;
    }
}
