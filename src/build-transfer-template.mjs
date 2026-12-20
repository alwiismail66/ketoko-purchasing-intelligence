#!/usr/bin/env node
/**
 * Builds the upgraded Opsi A template: docs/templates/Transfer_Picking_Workbook.xlsx
 *
 * Features:
 * - Zero dummy data in input/override cells
 * - Waterfall multi-SKU allocation per Nama Grup (no double-allocation across interchangeable SKUs)
 * - Automatic recommended qty per branch (K..N):
 *   - Stock sufficient -> full branch need
 *   - Conflict & stock >= requesting branches -> Fair-Share (min 1 each, remainder by priority UTM > TSSR > TSBS > TSBJ)
 *   - Tight conflict (stock < requesting branches) -> 1 each by priority UTM > TSSR > TSBS > TSBJ + flag CEK ULANG - REBUTAN
 * - Separate Yellow Override columns (O..R) -> Final Kirim (S..V) so formulas never break on manual edits
 * - 100% compatible with LibreOffice Calc and Microsoft Excel (classic formulas only)
 */

import ExcelJS from 'exceljs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_PATH = path.resolve(__dirname, '../docs/templates/Transfer_Picking_Workbook.xlsx');

const MAX_PICKING_ROWS = 2500;
const START_ROW = 4;
const END_ROW = START_ROW + MAX_PICKING_ROWS - 1; // 2503

const FONT_BASE = { name: 'Calibri', size: 10 };
const FONT_HEADER = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
const FONT_BANNER = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1F3864' } };

const FILL_BANNER = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9E1F2' } };
const FILL_DARK = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E78' } };
const FILL_BLUE = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2F5597' } };
const FILL_TEAL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2E75B6' } };
const FILL_YELLOW_HDR = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFBF9000' } };
const FILL_GREEN_HDR = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF375623' } };

const FILL_SARAN_CELL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEDF4FF' } };
const FILL_REV_CELL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF2CC' } };
const FILL_FINAL_CELL = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2EFDA' } };

const BORDER_THIN = {
  top: { style: 'thin', color: { argb: 'FFD9D9D9' } },
  left: { style: 'thin', color: { argb: 'FFD9D9D9' } },
  bottom: { style: 'thin', color: { argb: 'FFD9D9D9' } },
  right: { style: 'thin', color: { argb: 'FFD9D9D9' } },
};

function styleHeaderRow(ws, rowIdx, headers, fills) {
  const row = ws.getRow(rowIdx);
  row.height = 28;
  headers.forEach((text, i) => {
    const cell = row.getCell(i + 1);
    cell.value = text;
    cell.font = FONT_HEADER;
    cell.fill = fills ? fills[i] : FILL_DARK;
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = BORDER_THIN;
  });
}

function addBanner(ws, colCount, text) {
  ws.mergeCells(1, 1, 1, colCount);
  const cell = ws.getCell(1, 1);
  cell.value = text;
  cell.font = FONT_BANNER;
  cell.fill = FILL_BANNER;
  cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
  ws.getRow(1).height = 30;
}

async function buildTemplate() {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Ketoko Purchasing Intelligence';
  wb.created = new Date();
  wb.calcProperties = { fullCalcOnLoad: true };

  // =========================================================================
  // SHEET 1A: 1A_Paste_Kurang_Grup
  // =========================================================================
  const s1a = wb.addWorksheet('1A_Paste_Kurang_Grup', { views: [{ state: 'frozen', ySplit: 3 }] });
  addBanner(
    s1a,
    8,
    '1x PASTE (UNLIMITED): Copy data dari PO_Khusus_Grup_90H_SM9H (tanpa baris Header & tanpa baris TOTAL), lalu Ctrl+V mulai sel A4 (Cabang di A, data B..H).'
  );
  styleHeaderRow(s1a, 3, [
    'Cabang',
    'Nama Grup (Rak)',
    'Jenis',
    'Keluar 90H',
    'SM 9 Hari',
    'Sisa Stok',
    'Qty Order',
    'Est. PO (Rp)',
  ]);
  [10, 44, 16, 12, 12, 12, 12, 16].forEach((w, i) => (s1a.getColumn(i + 1).width = w));

  // =========================================================================
  // SHEET 1B: 1B_Paste_Kurang_NonGrup
  // =========================================================================
  const s1b = wb.addWorksheet('1B_Paste_Kurang_NonGrup', { views: [{ state: 'frozen', ySplit: 3 }] });
  addBanner(
    s1b,
    10,
    'OPSIONAL (BOLEH KOSONG JIKA KHUSUS GRUP): Copy data dari PO_Khusus_NonGrup_90H_SM9H (tanpa Header & tanpa TOTAL), Ctrl+V mulai sel A4.'
  );
  styleHeaderRow(s1b, 3, [
    'Cabang',
    'Kode Item',
    'Nama Item (Non-Grup)',
    'Jenis',
    'Rak / Tag',
    'Keluar 90H',
    'SM 9 Hari',
    'Sisa Stok',
    'Qty Order',
    'Est. PO (Rp)',
  ]);
  [10, 14, 42, 16, 16, 12, 12, 12, 12, 16].forEach((w, i) => (s1b.getColumn(i + 1).width = w));

  // =========================================================================
  // SHEET 2: 2_Paste_Stok_Ready_TSGD
  // =========================================================================
  const s2 = wb.addWorksheet('2_Paste_Stok_Ready_TSGD', { views: [{ state: 'frozen', ySplit: 3 }] });
  addBanner(
    s2,
    7,
    '1x PASTE: Ctrl+V semua 7 kolom (A..G) dari Stok_Ready_TSGD_Flat.mrt (tanpa header) mulai sel A4. TIPS: Sort kolom G (Stok Ready) Z->A di sheet ini jika ingin Fast Pick (habiskan stok terbanyak dulu).'
  );
  styleHeaderRow(s2, 3, [
    'Kode Item',
    'Nama Item',
    'Jenis',
    'Sat',
    'Nama Grup',
    'Rak Fisik',
    'Stok Ready',
  ]);
  [14, 42, 16, 8, 42, 18, 12].forEach((w, i) => (s2.getColumn(i + 1).width = w));

  // =========================================================================
  // SHEET 3: 3_Picking_List_MultiCabang
  // =========================================================================
  const s3 = wb.addWorksheet('3_Picking_List_MultiCabang', {
    views: [{ state: 'frozen', xSplit: 5, ySplit: 3 }],
  });
  addBanner(
    s3,
    25,
    'AUTO-REKOMENDASI + WATERFALL MULTI-SKU: 1) Filter kolom Y (Status) hilangkan "TIDAK DIBUTUHKAN" agar bebas baris kosong. 2) Kolom BIRU (K..N) = Saran Otomatis. 3) Kolom KUNING (O..R) = Revisi Manual (kosongkan jika setuju, cukup cek baris "CEK ULANG - REBUTAN"). 4) Kolom HIJAU (S..W) = Final Kirim.'
  );

  const s3Headers = [
    'Rak GD',
    'Kode',
    'Nama Item',
    'Nama Grup',
    'Stok GD',
    'Butuh BJ',
    'Butuh BS',
    'Butuh SR',
    'Butuh UT',
    'Tot Butuh',
    'Saran BJ',
    'Saran BS',
    'Saran SR',
    'Saran UT',
    'Rev BJ',
    'Rev BS',
    'Rev SR',
    'Rev UT',
    'Final BJ',
    'Final BS',
    'Final SR',
    'Final UT',
    'Tot Kirim',
    'Sisa GD',
    'Status',
  ];
  const s3HeaderFills = [
    FILL_DARK, FILL_DARK, FILL_DARK, FILL_DARK, FILL_DARK,
    FILL_BLUE, FILL_BLUE, FILL_BLUE, FILL_BLUE, FILL_BLUE,
    FILL_TEAL, FILL_TEAL, FILL_TEAL, FILL_TEAL,
    FILL_YELLOW_HDR, FILL_YELLOW_HDR, FILL_YELLOW_HDR, FILL_YELLOW_HDR,
    FILL_GREEN_HDR, FILL_GREEN_HDR, FILL_GREEN_HDR, FILL_GREEN_HDR, FILL_GREEN_HDR,
    FILL_DARK, FILL_DARK,
  ];
  styleHeaderRow(s3, 3, s3Headers, s3HeaderFills);

  const s3Widths = [
    12, 13, 40, 34, 8,
    7, 7, 7, 7, 8,
    7, 7, 7, 7,
    7, 7, 7, 7,
    7, 7, 7, 7, 8,
    8, 22,
  ];
  s3Widths.forEach((w, i) => (s3.getColumn(i + 1).width = w));
  s3.getColumn(1).hidden = true; // Rak GD hidden by default (unhide if needed)
  s3.getColumn(4).hidden = true; // Nama Grup hidden by default (used by SUMIFS)

  // Populate formulas for rows 4..2503
  for (let r = START_ROW; r <= END_ROW; r++) {
    const row = s3.getRow(r);
    const prev = r - 1;

    // A: Rak TSGD
    row.getCell(1).value = {
      formula: `IF(INDEX('2_Paste_Stok_Ready_TSGD'!$A:$A,ROW())="","",IF(ISNUMBER(SEARCH("TSGD:",INDEX('2_Paste_Stok_Ready_TSGD'!$F:$F,ROW()))),MID(INDEX('2_Paste_Stok_Ready_TSGD'!$F:$F,ROW()),SEARCH("TSGD:",INDEX('2_Paste_Stok_Ready_TSGD'!$F:$F,ROW())),IF(ISNUMBER(FIND(" ",INDEX('2_Paste_Stok_Ready_TSGD'!$F:$F,ROW()),SEARCH("TSGD:",INDEX('2_Paste_Stok_Ready_TSGD'!$F:$F,ROW())))),FIND(" ",INDEX('2_Paste_Stok_Ready_TSGD'!$F:$F,ROW()),SEARCH("TSGD:",INDEX('2_Paste_Stok_Ready_TSGD'!$F:$F,ROW())))-SEARCH("TSGD:",INDEX('2_Paste_Stok_Ready_TSGD'!$F:$F,ROW())),20)),IF(INDEX('2_Paste_Stok_Ready_TSGD'!$F:$F,ROW())="","",INDEX('2_Paste_Stok_Ready_TSGD'!$F:$F,ROW()))))`,
    };
    // B: Kode Item
    row.getCell(2).value = {
      formula: `IF(INDEX('2_Paste_Stok_Ready_TSGD'!$A:$A,ROW())="","",INDEX('2_Paste_Stok_Ready_TSGD'!$A:$A,ROW()))`,
    };
    // C: Nama Item
    row.getCell(3).value = {
      formula: `IF(B${r}="","",INDEX('2_Paste_Stok_Ready_TSGD'!$B:$B,ROW()))`,
    };
    // D: Nama Grup
    row.getCell(4).value = {
      formula: `IF(OR(B${r}="",INDEX('2_Paste_Stok_Ready_TSGD'!$E:$E,ROW())=""),"",INDEX('2_Paste_Stok_Ready_TSGD'!$E:$E,ROW()))`,
    };
    // E: Ready TSGD
    row.getCell(5).value = {
      formula: `IF(B${r}="","",INDEX('2_Paste_Stok_Ready_TSGD'!$G:$G,ROW()))`,
    };

    // F..I: Sisa Butuh per Cabang (Waterfall: subtract Final Kirim already allocated above in same Nama Grup)
    const branches = [
      { col: 6, code: 'TSBJ', finalCol: 'S' },
      { col: 7, code: 'TSBS', finalCol: 'T' },
      { col: 8, code: 'TSSR', finalCol: 'U' },
      { col: 9, code: 'UTM', finalCol: 'V' },
    ];
    for (const br of branches) {
      const priorAllocated =
        r === START_ROW
          ? '0'
          : `SUMIFS($${br.finalCol}$${START_ROW - 1}:${br.finalCol}${prev},$D$${START_ROW - 1}:D${prev},D${r})`;
      row.getCell(br.col).value = {
        formula: `IF(B${r}="","",IF(LEN(D${r})>0,MAX(0,SUMIFS('1A_Paste_Kurang_Grup'!$G:$G,'1A_Paste_Kurang_Grup'!$A:$A,"${br.code}",'1A_Paste_Kurang_Grup'!$B:$B,D${r})-${priorAllocated}),SUMIFS('1B_Paste_Kurang_NonGrup'!$I:$I,'1B_Paste_Kurang_NonGrup'!$A:$A,"${br.code}",'1B_Paste_Kurang_NonGrup'!$B:$B,B${r})))`,
      };
    }

    // J: Total Sisa Butuh
    row.getCell(10).value = {
      formula: `IF(B${r}="","",SUM(F${r}:I${r}))`,
    };

    // K..N: Saran Kirim Otomatis (computed in priority order N=UTM -> M=TSSR -> L=TSBS -> K=TSBJ)
    const reqAll = `((F${r}>0)+(G${r}>0)+(H${r}>0)+(I${r}>0))`;
    const req3 = `((F${r}>0)+(G${r}>0)+(H${r}>0))`;
    const req2 = `((F${r}>0)+(G${r}>0))`;

    // N (14): Saran UTM
    row.getCell(14).value = {
      formula: `IF(OR(B${r}="",J${r}=0,E${r}<=0),0,IF(E${r}>=J${r},I${r},IF(E${r}>=${reqAll},IF(I${r}=0,0,1+MIN(I${r}-1,E${r}-${reqAll})),IF(I${r}>0,MIN(1,E${r}),0))))`,
    };
    // M (13): Saran TSSR
    row.getCell(13).value = {
      formula: `IF(OR(B${r}="",J${r}=0,E${r}<=0),0,IF(E${r}>=J${r},H${r},IF(E${r}>=${reqAll},IF(H${r}=0,0,1+MIN(H${r}-1,E${r}-N${r}-${req3})),IF(H${r}>0,MIN(1,MAX(0,E${r}-N${r})),0))))`,
    };
    // L (12): Saran TSBS
    row.getCell(12).value = {
      formula: `IF(OR(B${r}="",J${r}=0,E${r}<=0),0,IF(E${r}>=J${r},G${r},IF(E${r}>=${reqAll},IF(G${r}=0,0,1+MIN(G${r}-1,E${r}-N${r}-M${r}-${req2})),IF(G${r}>0,MIN(1,MAX(0,E${r}-N${r}-M${r})),0))))`,
    };
    // K (11): Saran TSBJ
    row.getCell(11).value = {
      formula: `IF(OR(B${r}="",J${r}=0,E${r}<=0),0,IF(E${r}>=J${r},F${r},IF(E${r}>=${reqAll},IF(F${r}=0,0,MIN(F${r},E${r}-N${r}-M${r}-L${r})),IF(F${r}>0,MIN(1,MAX(0,E${r}-N${r}-M${r}-L${r})),0))))`,
    };

    // O..R (15..18): Revisi Manual (EMPTY — NO DUMMY DATA!)
    // S..V (19..22): Final Kirim = IF(Rev="", Saran, Rev)
    row.getCell(19).value = { formula: `IF(B${r}="","",IF(O${r}="",K${r},O${r}))` };
    row.getCell(20).value = { formula: `IF(B${r}="","",IF(P${r}="",L${r},P${r}))` };
    row.getCell(21).value = { formula: `IF(B${r}="","",IF(Q${r}="",M${r},Q${r}))` };
    row.getCell(22).value = { formula: `IF(B${r}="","",IF(R${r}="",N${r},R${r}))` };

    // W (23): Total Kirim
    row.getCell(23).value = { formula: `IF(B${r}="","",SUM(S${r}:V${r}))` };

    // X (24): Sisa TSGD
    row.getCell(24).value = { formula: `IF(B${r}="","",E${r}-W${r})` };

    // Y (25): Status Alokasi
    row.getCell(25).value = {
      formula: `IF(B${r}="","",IF(W${r}>E${r},"MELEBIHI STOK TSGD!",IF(AND(J${r}=0,W${r}=0),"TIDAK DIBUTUHKAN",IF(COUNT(O${r}:R${r})>0,"SIAP KIRIM (REVISI)",IF(AND(E${r}<J${r},${reqAll}>1),"CEK ULANG - REBUTAN",IF(E${r}<J${r},"SIAP KIRIM (PARSIAL)",IF(AND(LEN(D${r})>0,COUNTIF($D$${START_ROW}:$D$${END_ROW},D${r})>1),"SIAP KIRIM (MULTI-SKU)","SIAP KIRIM (AUTO)")))))))`,
    };

    // Z (26) & AA (27) — hidden O(1) sequence index for 3B_Siap_Kirim_Saja (only rows with Total Kirim > 0)
    const prevRun = r === START_ROW ? '0' : `AA${prev}`;
    row.getCell(26).value = {
      formula: `IF(AND(B${r}<>"",N(W${r})>0),${prevRun}+1,"")`,
    };
    row.getCell(27).value = {
      formula: `${prevRun}+IF(ISNUMBER(Z${r}),1,0)`,
    };

    // Lightweight formatting for first 500 rows (keeps file fast & small while covering normal usage)
    if (r <= 503) {
      row.height = 20;
      const isOdd = (r - START_ROW) % 2 === 1;
      for (let c = 5; c <= 24; c++) {
        row.getCell(c).numFmt = c === 5 || c === 23 ? '#,##0' : '#,##0;-#,##0;"-"';
      }
      if (isOdd) {
        for (let c = 1; c <= 10; c++) row.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      }
      for (let c = 11; c <= 14; c++) row.getCell(c).fill = FILL_SARAN_CELL;
      for (let c = 15; c <= 18; c++) row.getCell(c).fill = FILL_REV_CELL;
      for (let c = 19; c <= 23; c++) row.getCell(c).fill = FILL_FINAL_CELL;
    }
  }

  // Hide helper index columns Z & AA
  s3.getColumn(26).hidden = true;
  s3.getColumn(27).hidden = true;

  // Enable AutoFilter on A3:Y2503
  s3.autoFilter = {
    from: { row: 3, column: 1 },
    to: { row: END_ROW, column: 25 },
  };

  // Conditional formatting for Status column (Y4:Y2503)
  s3.addConditionalFormatting({
    ref: `Y${START_ROW}:Y${END_ROW}`,
    rules: [
      {
        type: 'containsText',
        operator: 'containsText',
        text: 'MELEBIHI',
        style: {
          fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFFFC7CE' } },
          font: { color: { argb: 'FF9C0006' }, bold: true },
        },
      },
      {
        type: 'containsText',
        operator: 'containsText',
        text: 'CEK ULANG',
        style: {
          fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFFFEB9C' } },
          font: { color: { argb: 'FF9C6500' }, bold: true },
        },
      },
      {
        type: 'containsText',
        operator: 'containsText',
        text: 'SIAP KIRIM',
        style: {
          fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFC6EFCE' } },
          font: { color: { argb: 'FF006100' }, bold: true },
        },
      },
    ],
  });

  // =========================================================================
  // SHEET 3B: 3B_Siap_Kirim_Saja (Compact view, ZERO 0/blank rows, no filter needed!)
  // =========================================================================
  const s3b = wb.addWorksheet('3B_Siap_Kirim_Saja', {
    views: [{ state: 'frozen', xSplit: 3, ySplit: 3 }],
  });
  addBanner(
    s3b,
    11,
    'TAMPILAN BERSIH SIAP KIRIM (OTOMATIS BEBAS BARIS 0, TANPA PERLU FILTER): Hanya menarik baris dengan Total Kirim > 0 dari Sheet 3. Kolom Rak disembunyikan (unhide kapan saja). Untuk revisi jatah, edit di kolom KUNING pada Sheet "3_Picking_List_MultiCabang".'
  );
  styleHeaderRow(
    s3b,
    3,
    [
      'Rak GD', 'Kode', 'Nama Item', 'Stok GD',
      'Kirim BJ', 'Kirim BS', 'Kirim SR', 'Kirim UT',
      'Tot Kirim', 'Sisa GD', 'Status',
    ],
    [
      FILL_DARK, FILL_DARK, FILL_DARK, FILL_DARK,
      FILL_GREEN_HDR, FILL_GREEN_HDR, FILL_GREEN_HDR, FILL_GREEN_HDR,
      FILL_GREEN_HDR, FILL_DARK, FILL_DARK,
    ]
  );
  [12, 13, 44, 8, 8, 8, 8, 8, 9, 8, 22].forEach((w, i) => (s3b.getColumn(i + 1).width = w));
  s3b.getColumn(1).hidden = true; // Hide Rak GD by default

  const s3bMaxRows = 500;
  const colMap = ['A', 'B', 'C', 'E', 'S', 'T', 'U', 'V', 'W', 'X', 'Y'];
  for (let i = 0; i < s3bMaxRows; i++) {
    const r = START_ROW + i;
    const row = s3b.getRow(r);
    row.height = 20;
    const isOdd = i % 2 === 1;
    const seq = i + 1;
    const matchExpr = `MATCH(${seq},'3_Picking_List_MultiCabang'!$Z$${START_ROW}:$Z$${END_ROW},0)`;
    colMap.forEach((srcCol, cIdx) => {
      const cell = row.getCell(cIdx + 1);
      cell.value = {
        formula: `IFERROR(INDEX('3_Picking_List_MultiCabang'!$${srcCol}$${START_ROW}:$${srcCol}$${END_ROW},${matchExpr}),"")`,
      };
      if (cIdx === 3 || cIdx === 8) cell.numFmt = '#,##0';
      else if (cIdx >= 4 && cIdx <= 9) cell.numFmt = '#,##0;-#,##0;"-"';
      if (cIdx >= 4 && cIdx <= 8) cell.fill = FILL_FINAL_CELL;
      else if (isOdd) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
    });
  }
  s3b.addConditionalFormatting({
    ref: `K${START_ROW}:K${START_ROW + s3bMaxRows - 1}`,
    rules: [
      {
        type: 'containsText',
        operator: 'containsText',
        text: 'MELEBIHI',
        style: {
          fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFFFC7CE' } },
          font: { color: { argb: 'FF9C0006' }, bold: true },
        },
      },
      {
        type: 'containsText',
        operator: 'containsText',
        text: 'CEK ULANG',
        style: {
          fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFFFEB9C' } },
          font: { color: { argb: 'FF9C6500' }, bold: true },
        },
      },
      {
        type: 'containsText',
        operator: 'containsText',
        text: 'SIAP KIRIM',
        style: {
          fill: { type: 'pattern', pattern: 'solid', bgColor: { argb: 'FFC6EFCE' } },
          font: { color: { argb: 'FF006100' }, bold: true },
        },
      },
    ],
  });

  // =========================================================================
  // SHEET 4: 4_Rekap_Transfer_Per_Cabang
  // =========================================================================
  const s4 = wb.addWorksheet('4_Rekap_Transfer_Per_Cabang');
  addBanner(
    s4,
    3,
    'Ringkasan otomatis jumlah SKU dan total Qty Final Kirim dari TSGD ke masing-masing cabang + kontrol status alokasi.'
  );
  styleHeaderRow(s4, 3, ['Cabang Tujuan', 'Jumlah SKU Dikirim', 'Total Qty Dikirim']);
  [28, 22, 22].forEach((w, i) => (s4.getColumn(i + 1).width = w));

  const rekapRows = [
    { name: 'TSBJ', col: 'S' },
    { name: 'TSBS', col: 'T' },
    { name: 'TSSR', col: 'U' },
    { name: 'UTM', col: 'V' },
  ];
  rekapRows.forEach((item, idx) => {
    const r = 4 + idx;
    const row = s4.getRow(r);
    row.getCell(1).value = item.name;
    row.getCell(2).value = { formula: `COUNTIF('3_Picking_List_MultiCabang'!$${item.col}$${START_ROW}:$${item.col}$${END_ROW},">0")` };
    row.getCell(3).value = { formula: `SUM('3_Picking_List_MultiCabang'!$${item.col}$${START_ROW}:$${item.col}$${END_ROW})` };
    row.getCell(2).numFmt = '#,##0';
    row.getCell(3).numFmt = '#,##0';
    for (let c = 1; c <= 3; c++) row.getCell(c).border = BORDER_THIN;
  });

  const gt = s4.getRow(8);
  gt.getCell(1).value = 'GRAND TOTAL';
  gt.getCell(2).value = { formula: 'SUM(B4:B7)' };
  gt.getCell(3).value = { formula: 'SUM(C4:C7)' };
  for (let c = 1; c <= 3; c++) {
    gt.getCell(c).font = { ...FONT_BASE, bold: true };
    gt.getCell(c).fill = FILL_FINAL_CELL;
    gt.getCell(c).border = BORDER_THIN;
  }
  gt.getCell(2).numFmt = '#,##0';
  gt.getCell(3).numFmt = '#,##0';

  // Control summary table
  styleHeaderRow(s4, 11, ['Kontrol Status Alokasi', 'Jumlah Baris SKU', 'Keterangan']);
  const statusInfo = [
    ['CEK ULANG - REBUTAN', 'Stok TSGD kurang & diperebutkan >=2 cabang (wajib cek!)'],
    ['MELEBIHI STOK TSGD!', 'HARUS 0! Revisi manual melebihi stok ready TSGD'],
    ['SIAP KIRIM (AUTO)', 'Stok cukup, single-SKU, 100% otomatis'],
    ['SIAP KIRIM (MULTI-SKU)', 'Terpenuhi lintas SKU dalam 1 grup (waterfall)'],
    ['SIAP KIRIM (PARSIAL)', 'Stok kurang tapi hanya 1 cabang yang butuh'],
    ['SIAP KIRIM (REVISI)', 'Sudah direvisi manual di kolom kuning'],
    ['TIDAK DIBUTUHKAN', 'Sembunyikan via Filter di Sheet 3'],
  ];
  statusInfo.forEach(([label, desc], i) => {
    const r = 12 + i;
    const row = s4.getRow(r);
    row.getCell(1).value = label;
    row.getCell(2).value = {
      formula: `COUNTIF('3_Picking_List_MultiCabang'!$Y$${START_ROW}:$Y$${END_ROW},"${label}")`,
    };
    row.getCell(2).numFmt = '#,##0';
    row.getCell(3).value = desc;
    for (let c = 1; c <= 3; c++) row.getCell(c).border = BORDER_THIN;
  });
  s4.getColumn(3).width = 52;

  await wb.xlsx.writeFile(OUT_PATH);
  console.log('Successfully generated upgraded Opsi A template:', OUT_PATH);
}

buildTemplate().catch((err) => {
  console.error(err);
  process.exit(1);
});
