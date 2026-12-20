/**
 * Shared Excel UI/UX Design System for Ketoko_Ops Workbooks.
 *
 * Standar visual terpadu agar seluruh workbook (Transfer, PO, RFQ, Supplier, Top Sales, Audit)
 * konsisten, bersih, ringan di mata, dan cepat di-scanning di layar laptop maupun cetak PDF.
 */

export const FONT_BASE = { name: 'Calibri', size: 10, color: { argb: 'FF1E293B' } };
export const FONT_BOLD = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
export const FONT_MUTED = { name: 'Calibri', size: 10, color: { argb: 'FF64748B' } };
export const FONT_HDR = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
export const FONT_SUBHDR = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FFFFFFFF' } };
export const FONT_TITLE = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FF1E3A5F' } };
export const FONT_SUBTITLE = { name: 'Calibri', size: 9.5, italic: true, color: { argb: 'FF475569' } };
export const FONT_DANGER = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF991B1B' } };
export const FONT_SUCCESS = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF166534' } };
export const FONT_WARN = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF9A3412' } };
export const FONT_REBALANCE = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF5B21B6' } };

export const FILL_NAVY = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A5F' } };
export const FILL_SLATE = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF475569' } };
export const FILL_BLUE = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };
export const FILL_EMERALD = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF15803D' } };
export const FILL_AMBER_DARK = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFB45309' } };
export const FILL_TEAL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };

export const FILL_BANNER = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
export const FILL_PARAM = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
export const FILL_INPUT = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF9C3' } };
export const FILL_ZEBRA = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
export const FILL_WHITE = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFFFF' } };
export const FILL_TOTAL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };

// Badge / Semantic Fills
export const FILL_P1 = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };
export const FILL_P2 = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFEDD5' } };
export const FILL_P3 = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
export const FILL_P5 = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE0F2FE' } };
export const FILL_P6 = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCFCE7' } };
export const FILL_PICKED = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCFCE7' } };
export const FILL_REBALANCE = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEDE9FE' } };
export const FILL_PURPLE = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF6D28D9' } };

export const NUM_FMT_QTY_DASH = '#,##0;-#,##0;"-"';
export const NUM_FMT_QTY = '#,##0';
export const NUM_FMT_RP_DASH = '#,##0;-#,##0;"-"';
export const NUM_FMT_DEC1_DASH = '0.0;-0.0;"-"';
export const NUM_FMT_DEC2_DASH = '0.00;-0.00;"-"';
export const NUM_FMT_PCT = '0.0%';

const THIN_EDGE = { style: 'thin', color: { argb: 'FFD1D5DB' } };
const DIVIDER_EDGE = { style: 'medium', color: { argb: 'FF94A3B8' } };

export const BORDER_THIN = {
  top: THIN_EDGE,
  left: THIN_EDGE,
  bottom: THIN_EDGE,
  right: THIN_EDGE,
};

export function makeBorder({ leftDivider = false, rightDivider = false, bottomMedium = false } = {}) {
  return {
    top: THIN_EDGE,
    left: leftDivider ? DIVIDER_EDGE : THIN_EDGE,
    bottom: bottomMedium ? DIVIDER_EDGE : THIN_EDGE,
    right: rightDivider ? DIVIDER_EDGE : THIN_EDGE,
  };
}

/**
 * Standar Print Setup untuk seluruh workbook: Landscape (atau Portrait), Fit-1-Page Wide,
 * tinggi otomatis (0), margin hemat, dan repeat header rows di setiap halaman cetak.
 */
export function applyPrintSetup(
  ws,
  { orientation = 'landscape', fitToWidth = 1, fitToHeight = 0, printTitlesRow = null } = {}
) {
  ws.pageSetup = {
    paperSize: 9, // A4
    orientation,
    fitToPage: true,
    fitToWidth,
    fitToHeight,
    horizontalCentered: true,
    margins: {
      left: 0.3,
      right: 0.3,
      top: 0.4,
      bottom: 0.4,
      header: 0.2,
      footer: 0.2,
    },
  };
  if (printTitlesRow) {
    ws.pageSetup.printTitlesRow = printTitlesRow;
  }
}

/**
 * Menambahkan Data Validation dropdown "Y" pada kolom pilihan agar user tidak typo ("Y ", "ya", dll).
 */
export function applyYesDropdownValidation(ws, colLetter, startRow, endRow) {
  if (endRow < startRow) return;
  for (let r = startRow; r <= endRow; r++) {
    ws.getCell(`${colLetter}${r}`).dataValidation = {
      type: 'list',
      allowBlank: true,
      formulae: ['"Y"'],
      showErrorMessage: true,
      errorStyle: 'warning',
      errorTitle: 'Input Pilihan',
      error: 'Ketik "Y" untuk memilih item, atau kosongkan untuk membatalkan.',
    };
  }
}

/**
 * Conditional Formatting: sorot seluruh baris dengan hijau lembut bila kolom pilihan = "Y".
 */
export function applyPickedRowHighlightCF(ws, pickColLetter, startRow, endRow, lastColLetter) {
  if (endRow < startRow) return;
  ws.addConditionalFormatting({
    ref: `A${startRow}:${lastColLetter}${endRow}`,
    rules: [
      {
        type: 'expression',
        priority: 1,
        formulae: [`UPPER(TRIM($${pickColLetter}${startRow}))="Y"`],
        style: {
          fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFDCFCE7' } },
        },
      },
    ],
  });
}

/**
 * Conditional Formatting: banner OVER BUDGET! otomatis merah tebal, BUDGET AMAN hijau lembut.
 */
export function applyBudgetStatusCF(ws, cellRef) {
  ws.addConditionalFormatting({
    ref: cellRef,
    rules: [
      {
        type: 'containsText',
        operator: 'containsText',
        text: 'OVER BUDGET',
        priority: 1,
        style: {
          fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFDC2626' } },
          font: { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } },
        },
      },
      {
        type: 'containsText',
        operator: 'containsText',
        text: 'BUDGET AMAN',
        priority: 2,
        style: {
          fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFDCFCE7' } },
          font: { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF166534' } },
        },
      },
    ],
  });
}

/**
 * Helper style untuk Lifecycle Badge ("2024 • PRIME", "NEW", "LEGACY", dll).
 */
export function lifecycleBadgeStyle(lifecycle) {
  const lc = String(lifecycle || '').toUpperCase();
  if (lc === 'LEGACY') return { fill: FILL_P1, font: FONT_DANGER };
  if (lc === 'NEW' || lc === 'PRIME') return { fill: FILL_P6, font: FONT_SUCCESS };
  if (lc === 'MATURE') return { fill: FILL_P3, font: FONT_WARN };
  return { fill: null, font: FONT_MUTED };
}

/**
 * Helper style untuk Prioritas P1..P6.
 */
export function priorityBadgeStyle(prioritas) {
  const p = String(prioritas || '');
  if (p.startsWith('P1')) return { fill: FILL_P1, font: { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF991B1B' } } };
  if (p.startsWith('P2')) return { fill: FILL_P2, font: { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF9A3412' } } };
  if (p.startsWith('P3')) return { fill: FILL_P3, font: { name: 'Calibri', size: 10, bold: false, color: { argb: 'FF92400E' } } };
  if (p.startsWith('P5')) return { fill: FILL_P5, font: { name: 'Calibri', size: 10, bold: false, color: { argb: 'FF075985' } } };
  if (p.startsWith('P6')) return { fill: FILL_P6, font: { name: 'Calibri', size: 10, bold: false, color: { argb: 'FF166534' } } };
  return { fill: null, font: FONT_MUTED };
}
