<?php

namespace App\Services\Export;

use App\Models\PlanningCartItem;
use Illuminate\Support\Carbon;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Style\Alignment;
use PhpOffice\PhpSpreadsheet\Style\Fill;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;

class CartExcelExportService
{
    /**
     * Build a clean 2-sheet .xlsx workbook for the Planning Cart.
     * Sheet 1: Daftar Rencana Pembelian (Display Name + Full Name + Brand Label + =SUM TOTAL + 3 manual columns)
     * Sheet 2: Rincian Kontribusi Per Cabang (with =SUM TOTAL)
     */
    public function generateTempFile(string $statusFilter = 'active'): array
    {
        $query = PlanningCartItem::query()
            ->with(['needGroup', 'fulfillingItem.enrichment.group', 'fulfillingItem.enrichment.brand', 'fulfillingItem.priceReferences', 'session'])
            ->orderBy('id');

        if ($statusFilter !== 'all') {
            $query->where('status', $statusFilter);
        }

        $items = $query->get();

        $spreadsheet = new Spreadsheet;
        $spreadsheet->getProperties()
            ->setCreator('Ketoko Companion App')
            ->setTitle('Daftar Rencana Pembelian (Cart)');

        // --- SHEET 1: Daftar Rencana Pembelian ---
        $sheet1 = $spreadsheet->getActiveSheet();
        $sheet1->setTitle('Rencana Pembelian');

        $headers1 = [
            'No',
            'Status',
            'Kode Item',
            'Display Name',
            'Nama Lengkap (Full Name)',
            'Merek',
            'Satuan',
            'Asal Kebutuhan (Group)',
            'Lintas Group?',
            'Qty Final',
            'Auto Qty Saat Add',
            'Kontribusi Cabang',
            'Periode (Hari)',
            'Est. Harga / Unit',
            'Sumber Harga',
            'Est. Total Belanja',
            'Supplier (Isi Manual)',
            'Status Konfirmasi (Isi Manual)',
            'Catatan (Isi Manual)',
        ];

        $sheet1->fromArray($headers1, null, 'A1');
        $this->styleHeaderRow($sheet1, 'A1:S1');

        // --- SHEET 2: Rincian Per Cabang ---
        $sheet2 = $spreadsheet->createSheet();
        $sheet2->setTitle('Rincian Per Cabang');

        $headers2 = [
            'Cabang',
            'Kode Item',
            'Display Name',
            'Asal Kebutuhan (Group)',
            'Lintas Group?',
            'Qty Kontribusi Cabang',
            'Satuan',
            'Status Rencana',
            'Est. Harga / Unit',
            'Est. Total Cabang',
        ];
        $sheet2->fromArray($headers2, null, 'A1');
        $this->styleHeaderRow($sheet2, 'A1:J1');

        $r1 = 2;
        $r2 = 2;
        $no = 1;

        foreach ($items as $ci) {
            $item = $ci->fulfillingItem;
            $basis = $ci->analysis_basis_json ?? [];
            $contribs = is_array($basis['branch_contributions'] ?? null) ? $basis['branch_contributions'] : [];

            $priceRef = $item?->priceReferences
                ?->sortBy(fn ($p) => match ($p->source_type) {
                    'supplier_price' => 1,
                    'last_purchase' => 2,
                    'hpp_avg' => 3,
                    default => 99,
                })
                ->first();

            $unitPrice = $priceRef ? (float) $priceRef->unit_price : null;
            $priceSource = $priceRef ? $priceRef->source_type : 'UNKNOWN';
            $estTotal = $unitPrice !== null ? $unitPrice * $ci->qty_final : null;

            $contribSummary = count($contribs) > 0
                ? implode(', ', array_map(fn ($b, $q) => "{$b}: {$q}", array_keys($contribs), $contribs))
                : '-';

            $statusLabel = match ($ci->status) {
                'active' => 'Aktif',
                'completed' => 'Selesai',
                default => 'Dibatalkan',
            };

            $needGroupName = $ci->needGroup?->name ?? 'Non-Group (Per SKU)';
            $displayName = $item?->effective_display_name ?? '-';
            $fullName = $item?->effective_full_name ?? $displayName;
            $brandLabel = $item?->enrichment?->brand_label ?: ($item?->ketoko_brand ?: 'Belum Diketahui');

            $sheet1->fromArray([
                $no++,
                $statusLabel,
                $item?->ketoko_code ?? '-',
                $displayName,
                $fullName,
                $brandLabel,
                $item?->unit ?? 'PCS',
                $needGroupName,
                $ci->is_cross_group ? 'Ya' : 'Tidak',
                $ci->qty_final,
                $ci->auto_qty_at_add ?? '',
                $contribSummary,
                $ci->analysis_period_days,
                $unitPrice !== null ? $unitPrice : 'UNKNOWN',
                $priceSource,
                $estTotal !== null ? $estTotal : 'UNKNOWN',
                '',
                '',
                '',
            ], null, "A{$r1}");

            if ($unitPrice !== null) {
                $sheet1->getStyle("N{$r1}")->getNumberFormat()->setFormatCode('#,##0');
                $sheet1->getStyle("P{$r1}")->getNumberFormat()->setFormatCode('#,##0');
            }
            $r1++;

            if (count($contribs) > 0) {
                foreach ($contribs as $bCode => $bQty) {
                    $q = (int) $bQty;
                    if ($q <= 0) {
                        continue;
                    }
                    $branchEst = $unitPrice !== null ? $unitPrice * $q : null;
                    $sheet2->fromArray([
                        $bCode,
                        $item?->ketoko_code ?? '-',
                        $displayName,
                        $needGroupName,
                        $ci->is_cross_group ? 'Ya' : 'Tidak',
                        $q,
                        $item?->unit ?? 'PCS',
                        $statusLabel,
                        $unitPrice !== null ? $unitPrice : 'UNKNOWN',
                        $branchEst !== null ? $branchEst : 'UNKNOWN',
                    ], null, "A{$r2}");
                    if ($unitPrice !== null) {
                        $sheet2->getStyle("I{$r2}")->getNumberFormat()->setFormatCode('#,##0');
                        $sheet2->getStyle("J{$r2}")->getNumberFormat()->setFormatCode('#,##0');
                    }
                    $r2++;
                }
            }
        }

        // Dynamic =SUM(...) TOTAL rows on Sheet 1 & Sheet 2
        if ($r1 > 2) {
            $lastRow1 = $r1 - 1;
            $sheet1->setCellValue("I{$r1}", 'TOTAL');
            $sheet1->setCellValue("J{$r1}", "=SUM(J2:J{$lastRow1})");
            $sheet1->setCellValue("P{$r1}", "=SUM(P2:P{$lastRow1})");
            $sheet1->getStyle("A{$r1}:S{$r1}")->applyFromArray([
                'font' => ['bold' => true, 'size' => 10],
                'fill' => ['fillType' => Fill::FILL_SOLID, 'startColor' => ['rgb' => 'EEF6F8']],
            ]);
            $sheet1->getStyle("J{$r1}")->getNumberFormat()->setFormatCode('#,##0');
            $sheet1->getStyle("P{$r1}")->getNumberFormat()->setFormatCode('#,##0');
        }

        if ($r2 > 2) {
            $lastRow2 = $r2 - 1;
            $sheet2->setCellValue("E{$r2}", 'TOTAL');
            $sheet2->setCellValue("F{$r2}", "=SUM(F2:F{$lastRow2})");
            $sheet2->setCellValue("J{$r2}", "=SUM(J2:J{$lastRow2})");
            $sheet2->getStyle("A{$r2}:J{$r2}")->applyFromArray([
                'font' => ['bold' => true, 'size' => 10],
                'fill' => ['fillType' => Fill::FILL_SOLID, 'startColor' => ['rgb' => 'EEF6F8']],
            ]);
            $sheet2->getStyle("F{$r2}")->getNumberFormat()->setFormatCode('#,##0');
            $sheet2->getStyle("J{$r2}")->getNumberFormat()->setFormatCode('#,##0');
        }

        foreach (range('A', 'S') as $col) {
            $sheet1->getColumnDimension($col)->setAutoSize(true);
        }
        foreach (range('A', 'J') as $col) {
            $sheet2->getColumnDimension($col)->setAutoSize(true);
        }

        $spreadsheet->setActiveSheetIndex(0);

        $filename = sprintf('rencana_pembelian_%s_%s.xlsx', $statusFilter, Carbon::now()->format('Y-m-d_Hi'));
        $tempPath = storage_path('app/private/'.$filename);
        if (! is_dir(dirname($tempPath))) {
            mkdir(dirname($tempPath), 0775, true);
        }

        $writer = new Xlsx($spreadsheet);
        $writer->save($tempPath);

        return [
            'path' => $tempPath,
            'filename' => $filename,
            'row_count' => $items->count(),
        ];
    }

    protected function styleHeaderRow(\PhpOffice\PhpSpreadsheet\Worksheet\Worksheet $sheet, string $range): void
    {
        $sheet->getStyle($range)->applyFromArray([
            'font' => ['bold' => true, 'color' => ['rgb' => 'FFFFFF'], 'size' => 10],
            'fill' => ['fillType' => Fill::FILL_SOLID, 'startColor' => ['rgb' => '0E7E90']],
            'alignment' => ['vertical' => Alignment::VERTICAL_CENTER],
        ]);
        $sheet->getRowDimension(1)->setRowHeight(24);
        $sheet->freezePane('A2');
    }
}
