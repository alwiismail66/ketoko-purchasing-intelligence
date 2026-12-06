<?php

namespace App\Services\Export;

use App\Models\KetokoItem;
use Illuminate\Support\Collection;
use PhpOffice\PhpSpreadsheet\Cell\DataType;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;

class KetokoDatasheetSyncService
{
    /**
     * Exact 14-column header contract verified empirically against Ketoko /datasheet Import Excel.
     *
     * @var array<int, string>
     */
    public const HEADERS = [
        'KodeItem',
        'Barcode',
        'SKU',
        'NamaItem',
        'Jenis',
        'Merek',
        'Rak',
        'TipeItem',
        'Satuan',
        'HargaPokok',
        'HargaJual',
        'Keterangan',
        'Poin',
        'KomisiSales',
    ];

    /**
     * Compose proposed Ketoko SKU from Layer 2 product_code (fallback to current Ketoko SKU).
     */
    public function composeSku(KetokoItem $item): string
    {
        $localCode = trim((string) ($item->enrichment?->product_code ?? ''));
        if ($localCode !== '') {
            return $localCode;
        }

        return trim((string) ($item->sku ?? ''));
    }

    /**
     * Compose proposed Ketoko Rak from Layer 2 Group + per-branch physical racks:
     * "[Nama Group] | [KODE:RAK ...]" — without ever mutating Layer 2 canonical data.
     */
    public function composeRack(KetokoItem $item): string
    {
        $groupName = trim((string) ($item->enrichment?->group?->name ?? ''));

        $branchParts = $item->branchRacks
            ->filter(fn ($r) => trim((string) $r->rack_code) !== '' && $r->branch !== null)
            ->sortBy(fn ($r) => (string) $r->branch->code)
            ->map(fn ($r) => strtoupper(trim((string) $r->branch->code)).':'.trim((string) $r->rack_code))
            ->values()
            ->all();

        $rackText = implode(' ', $branchParts);

        if ($groupName !== '' && $rackText !== '') {
            return $groupName.' | '.$rackText;
        }
        if ($groupName !== '') {
            return $groupName;
        }
        if ($rackText !== '') {
            return $rackText;
        }

        return trim((string) ($item->rack ?? ''));
    }

    /**
     * Compose proposed Ketoko Keterangan in non-destructive multiline format:
     *   COMP: Y20, Y20S, Y22
     *   MIN: 5
     *   CATATAN: BELUM TESTED
     *
     * Legacy numeric min-stock (e.g. "5") and legacy text notes are preserved,
     * while "0" or empty legacy values are omitted for cleanliness.
     */
    public function composeDescription(KetokoItem $item): string
    {
        $compatNames = $item->compatibilities
            ->where('claim_status', 'verified')
            ->map(function ($c) {
                $dm = $c->deviceModel;
                if (! $dm) {
                    return null;
                }

                return trim((string) $dm->name);
            })
            ->filter(fn ($v) => is_string($v) && $v !== '')
            ->unique(fn ($v) => mb_strtolower($v))
            ->values()
            ->all();

        $currentRaw = trim((string) ($item->description ?? ''));

        // If there is no verified compatibility in Layer 2, leave current Ketoko Keterangan untouched.
        if (count($compatNames) === 0) {
            return $currentRaw;
        }

        $legacy = $this->parseLegacyDescription($currentRaw);

        $lines = ['COMP: '.implode(', ', $compatNames)];

        if ($legacy['min'] !== null && $legacy['min'] !== '' && $legacy['min'] !== '0') {
            $lines[] = 'MIN: '.$legacy['min'];
        }

        if ($legacy['note'] !== null && $legacy['note'] !== '') {
            $lines[] = 'CATATAN: '.$legacy['note'];
        }

        return implode("\n", $lines);
    }

    /**
     * Parse existing Ketoko description safely so repeated exports are 100% idempotent
     * and never lose legacy min-stock numbers or text notes.
     *
     * @return array{min: ?string, note: ?string}
     */
    public function parseLegacyDescription(string $raw): array
    {
        $trimmed = trim(str_replace(["\r\n", "\r"], "\n", $raw));
        if ($trimmed === '' || $trimmed === '0') {
            return ['min' => null, 'note' => null];
        }

        // Pure positive integer -> legacy min stock
        if (preg_match('/^[1-9][0-9]*$/', $trimmed) === 1) {
            return ['min' => $trimmed, 'note' => null];
        }

        $lines = array_values(array_filter(array_map('trim', explode("\n", $trimmed)), fn ($l) => $l !== ''));
        $hasStructured = false;
        $min = null;
        $notes = [];

        foreach ($lines as $line) {
            if (preg_match('/^COMP\s*:/i', $line) === 1) {
                $hasStructured = true;

                continue;
            }
            if (preg_match('/^MIN\s*:\s*(.+)$/i', $line, $m) === 1) {
                $hasStructured = true;
                $val = trim($m[1]);
                if ($val !== '' && $val !== '0') {
                    $min = $val;
                }

                continue;
            }
            if (preg_match('/^CATATAN\s*:\s*(.+)$/i', $line, $m) === 1) {
                $hasStructured = true;
                $val = trim($m[1]);
                if ($val !== '') {
                    $notes[] = $val;
                }

                continue;
            }
            $notes[] = $line;
        }

        if (! $hasStructured) {
            return ['min' => null, 'note' => $trimmed];
        }

        return [
            'min' => $min,
            'note' => count($notes) > 0 ? implode(' ; ', $notes) : null,
        ];
    }

    /**
     * Build before/after diff payload for a single KetokoItem.
     *
     * @return array<string, mixed>
     */
    public function buildDraftDiff(KetokoItem $item): array
    {
        $currentSku = trim((string) ($item->sku ?? ''));
        $currentRack = trim((string) ($item->rack ?? ''));
        $currentDesc = trim(str_replace(["\r\n", "\r"], "\n", (string) ($item->description ?? '')));

        $proposedSku = $this->composeSku($item);
        $proposedRack = $this->composeRack($item);
        $proposedDesc = $this->composeDescription($item);

        $changedFields = [];
        if ($proposedSku !== $currentSku) {
            $changedFields[] = 'sku';
        }
        if ($proposedRack !== $currentRack) {
            $changedFields[] = 'rack';
        }
        if ($proposedDesc !== $currentDesc) {
            $changedFields[] = 'description';
        }

        return [
            'item' => $item,
            'current_sku' => $currentSku,
            'proposed_sku' => $proposedSku,
            'current_rack' => $currentRack,
            'proposed_rack' => $proposedRack,
            'current_description' => $currentDesc,
            'proposed_description' => $proposedDesc,
            'changed_fields' => $changedFields,
            'has_changes' => count($changedFields) > 0,
        ];
    }

    /**
     * Build 14-column Ketoko /datasheet Excel (.xlsx) binary content (Sheet1).
     *
     * @param  Collection<int, KetokoItem>  $items
     */
    public function generateDatasheetXlsxBinary(Collection $items, bool $applyProposed = true): string
    {
        $spreadsheet = new Spreadsheet();
        $sheet = $spreadsheet->getActiveSheet();
        $sheet->setTitle('Sheet1');

        foreach (self::HEADERS as $idx => $header) {
            $col = \PhpOffice\PhpSpreadsheet\Cell\Coordinate::stringFromColumnIndex($idx + 1);
            $sheet->setCellValueExplicit($col.'1', $header, DataType::TYPE_STRING);
        }

        $rowNum = 2;
        foreach ($items as $item) {
            $sku = $applyProposed ? $this->composeSku($item) : (string) ($item->sku ?? '');
            $rack = $applyProposed ? $this->composeRack($item) : (string) ($item->rack ?? '');
            $desc = $applyProposed ? $this->composeDescription($item) : (string) ($item->description ?? '');

            // Explicit string for code/barcode/sku so leading zeros (e.g. 0000000000, 010033) are never stripped
            $sheet->setCellValueExplicit('A'.$rowNum, (string) $item->ketoko_code, DataType::TYPE_STRING);
            $sheet->setCellValueExplicit('B'.$rowNum, (string) ($item->barcode ?? ''), DataType::TYPE_STRING);
            $sheet->setCellValueExplicit('C'.$rowNum, $sku, DataType::TYPE_STRING);
            $sheet->setCellValueExplicit('D'.$rowNum, (string) $item->name, DataType::TYPE_STRING);
            $sheet->setCellValueExplicit('E'.$rowNum, (string) ($item->ketoko_category ?? ''), DataType::TYPE_STRING);
            $sheet->setCellValueExplicit('F'.$rowNum, (string) ($item->ketoko_brand ?? ''), DataType::TYPE_STRING);
            $sheet->setCellValueExplicit('G'.$rowNum, $rack, DataType::TYPE_STRING);
            $sheet->setCellValueExplicit('H'.$rowNum, (string) ($item->item_type ?: 'INV'), DataType::TYPE_STRING);
            $sheet->setCellValueExplicit('I'.$rowNum, (string) ($item->unit ?: 'PCS'), DataType::TYPE_STRING);
            $sheet->setCellValue('J'.$rowNum, $item->cost_price !== null ? (float) $item->cost_price : 0);
            $sheet->setCellValue('K'.$rowNum, $item->sell_price !== null ? (float) $item->sell_price : 0);
            $sheet->setCellValueExplicit('L'.$rowNum, $desc, DataType::TYPE_STRING);
            $sheet->setCellValue('M'.$rowNum, $item->points !== null ? (float) $item->points : 0);
            $sheet->setCellValue('N'.$rowNum, $item->sales_commission !== null ? (float) $item->sales_commission : 0);

            $rowNum++;
        }

        $writer = new Xlsx($spreadsheet);
        ob_start();
        $writer->save('php://output');
        $binary = (string) ob_get_clean();
        $spreadsheet->disconnectWorksheets();
        unset($spreadsheet);

        return $binary;
    }
}
