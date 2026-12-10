#!/usr/bin/env python3
"""
Portable Lost Sales Excel Generator — Ketoko Purchasing Intelligence
Zero external dependencies (Python 3 stdlib only, cross-platform Linux/Windows/macOS).

Reads:
  - Input JSON (extracted Lost Sales records from WA PDF/screenshots)
  - data/master/Datasheet_Master.xlsx (required for Rak/Grup & KodeItem mapping)
  - data/master/Stok_Ready_TSGD.xlsx  (optional, from Stok_Ready_TSGD_Flat.mrt)
  - data/master/Outstanding_PO.xlsx   (optional, from Outstanding_PO_Flat.mrt)

Writes:
  - ~/Downloads/Analisa_Lost_Sales_<periode>.xlsx (never overwrites existing dates unless --overwrite)
"""

import argparse
import datetime
import json
import os
import zipfile
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path
from xml.sax.saxutils import escape


REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_DOWNLOADS = Path.home() / "Downloads"
DEFAULT_OPS_ROOT = Path(os.environ.get("KETOKO_OPS_DIR", str(DEFAULT_DOWNLOADS / "Ketoko_Ops"))).expanduser()
DEFAULT_OPS_MASTER_DIR = DEFAULT_OPS_ROOT / "_master"
DEFAULT_SNAPSHOTS_DIR = DEFAULT_DOWNLOADS / "Lost_Sales"
DEFAULT_MASTER_DIR = REPO_ROOT / "data" / "master"
DEFAULT_DATASHEET = DEFAULT_MASTER_DIR / "Datasheet_Master.xlsx"
DEFAULT_STOK_TSGD = DEFAULT_MASTER_DIR / "Stok_Ready_TSGD.xlsx"
DEFAULT_OUTSTANDING_PO = DEFAULT_MASTER_DIR / "Outstanding_PO.xlsx"


def find_file_by_keywords(folder: Path, include_any: tuple, exclude_any: tuple = ()):
    if not folder or not folder.exists():
        return None
    matches = []
    for f in sorted(folder.glob("*.xlsx")):
        name = f.name.lower()
        if any(ex in name for ex in exclude_any):
            continue
        if any(inc in name for inc in include_any):
            matches.append(f)
    if not matches:
        return None
    # Prefer most recently modified if multiple exist
    matches.sort(key=lambda p: p.stat().st_mtime, reverse=True)
    return matches[0]


def resolve_snapshot_files(snapshot_dir: Path, datasheet_arg: str, stok_arg: str, po_arg: str):
    """
    Auto-detects Datasheet, Stok_Ready_TSGD, and Outstanding_PO inside snapshot_dir.
    Datasheet falls back to latest earlier snapshot -> data/master/Datasheet_Master.xlsx.
    """
    ds_path = Path(datasheet_arg).expanduser() if datasheet_arg else None
    stok_path = Path(stok_arg).expanduser() if stok_arg else None
    po_path = Path(po_arg).expanduser() if po_arg else None

    if snapshot_dir and snapshot_dir.exists():
        if not ds_path:
            ds_path = find_file_by_keywords(snapshot_dir, ("datasheet",))
        if not stok_path:
            stok_path = find_file_by_keywords(snapshot_dir, ("stok", "tsgd"), ("datasheet", "analisa"))
        if not po_path:
            po_path = find_file_by_keywords(snapshot_dir, ("outstanding", "_po", "po_"), ("datasheet", "stok", "analisa"))

    # Smart Datasheet fallback: pick the MOST RECENTLY UPDATED Datasheet among
    # ~/Downloads/Ketoko_Ops/_master, earlier snapshots, ~/Downloads, and data/master/Datasheet_Master.xlsx
    if not ds_path:
        candidates = []
        ops_master_cand = find_file_by_keywords(DEFAULT_OPS_MASTER_DIR, ("datasheet",))
        if ops_master_cand:
            candidates.append(ops_master_cand)
        if DEFAULT_SNAPSHOTS_DIR.exists():
            for d in DEFAULT_SNAPSHOTS_DIR.iterdir():
                if d.is_dir():
                    cand = find_file_by_keywords(d, ("datasheet",))
                    if cand:
                        candidates.append(cand)
        dl_cand = find_file_by_keywords(DEFAULT_DOWNLOADS, ("datasheet",))
        if dl_cand:
            candidates.append(dl_cand)
        if DEFAULT_DATASHEET.exists():
            candidates.append(DEFAULT_DATASHEET)
        if candidates:
            candidates.sort(key=lambda p: p.stat().st_mtime, reverse=True)
            ds_path = candidates[0]

    # Optional fallback to data/master/ only if snapshot_dir was NOT given
    if not snapshot_dir:
        if not stok_path and DEFAULT_STOK_TSGD.exists():
            stok_path = DEFAULT_STOK_TSGD
        if not po_path and DEFAULT_OUTSTANDING_PO.exists():
            po_path = DEFAULT_OUTSTANDING_PO

    return ds_path, stok_path, po_path

BRANCH_SHEETS = [
    ("TS KOPO SAYATI", "Kopo_Sayati"),
    ("TS SOREANG", "Soreang"),
    ("TS BANJARAN", "Banjaran"),
    ("TS BOJONGSOANG", "Bojongsoang"),
]


# ---------------------------------------------------------------------------
# Lightweight XLSX Reader (stdlib only)
# ---------------------------------------------------------------------------
def read_xlsx_rows(path: Path):
    ns = {"main": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    with zipfile.ZipFile(path, "r") as z:
        shared_strings = []
        if "xl/sharedStrings.xml" in z.namelist():
            root = ET.fromstring(z.read("xl/sharedStrings.xml"))
            for si in root.findall("main:si", ns):
                shared_strings.append("".join(t.text or "" for t in si.findall(".//main:t", ns)))

        sheet_name = "xl/worksheets/sheet1.xml"
        if sheet_name not in z.namelist():
            candidates = sorted(n for n in z.namelist() if n.startswith("xl/worksheets/sheet") and n.endswith(".xml"))
            if not candidates:
                return []
            sheet_name = candidates[0]

        root = ET.fromstring(z.read(sheet_name))
        raw_rows = []
        for row_el in root.findall(".//main:sheetData/main:row", ns):
            row_dict = {}
            for c in row_el.findall("main:c", ns):
                ref = c.attrib.get("r", "")
                col = "".join(ch for ch in ref if ch.isalpha())
                ctype = c.attrib.get("t", "")
                v_el = c.find("main:v", ns)
                is_el = c.find("main:is", ns)
                val = ""
                if ctype == "s" and v_el is not None and v_el.text is not None:
                    val = shared_strings[int(v_el.text)]
                elif ctype == "inlineStr" and is_el is not None:
                    val = "".join(t.text or "" for t in is_el.findall(".//main:t", ns))
                elif v_el is not None and v_el.text is not None:
                    val = v_el.text
                row_dict[col] = val.strip()
            if any(row_dict.values()):
                raw_rows.append(row_dict)

    if not raw_rows:
        return []

    # Auto-detect header row (first row containing at least 3 non-empty cells)
    header_idx = 0
    for idx, r in enumerate(raw_rows[:10]):
        non_empty = [v for v in r.values() if v]
        if len(non_empty) >= 3:
            header_idx = idx
            break

    headers = raw_rows[header_idx]
    col_keys = sorted(headers.keys(), key=lambda x: (len(x), x))
    result = []
    for r in raw_rows[header_idx + 1:]:
        result.append({headers[k]: r.get(k, "") for k in col_keys if headers.get(k)})
    return result


def parse_number(val) -> float:
    if val is None or val == "":
        return 0.0
    s = str(val).strip().replace(" ", "")
    if "," in s and "." in s:
        if s.rfind(",") > s.rfind("."):
            s = s.replace(".", "").replace(",", ".")
        else:
            s = s.replace(",", "")
    elif "," in s:
        s = s.replace(",", ".")
    try:
        return float(s)
    except ValueError:
        return 0.0


def get_ci(row: dict, *candidates: str) -> str:
    lower_map = {k.strip().lower(): v for k, v in row.items()}
    for c in candidates:
        v = lower_map.get(c.lower())
        if v is not None and str(v).strip() != "":
            return str(v).strip()
    return ""


# ---------------------------------------------------------------------------
# Master / Stock / PO Loaders
# ---------------------------------------------------------------------------
def load_datasheet_index(path: Path):
    """Returns (kode_to_rak, rak_to_jenis)."""
    kode_to_rak = {}
    rak_to_jenis = {}
    if not path or not path.exists():
        return kode_to_rak, rak_to_jenis
    for row in read_xlsx_rows(path):
        kode = get_ci(row, "KodeItem", "Kode Item", "kodeitem").upper()
        rak = get_ci(row, "Rak", "Nama Grup", "rak")
        jenis = get_ci(row, "Jenis", "jenis").upper()
        if kode and rak:
            kode_to_rak[kode] = rak
        if rak and jenis:
            if rak not in rak_to_jenis or rak_to_jenis[rak] == "STOP ORDER":
                rak_to_jenis[rak] = jenis
    return kode_to_rak, rak_to_jenis


def load_stok_tsgd_by_rak(path: Path, kode_to_rak: dict):
    """Sums Stok Ready per Rak group from Stok_Ready_TSGD_Flat.mrt export."""
    stok_by_rak = defaultdict(float)
    if not path or not path.exists():
        return None
    for row in read_xlsx_rows(path):
        kode = get_ci(row, "Kode Item", "KodeItem", "kodeitem").upper()
        rak = get_ci(row, "Nama Grup", "Rak", "rak")
        if not rak and kode:
            rak = kode_to_rak.get(kode, "")
        qty = parse_number(get_ci(row, "Stok Ready", "akhir_total", "akhir", "Stok"))
        if rak and qty > 0:
            stok_by_rak[rak] += qty
    return dict(stok_by_rak)


def load_outstanding_po_by_rak(path: Path, kode_to_rak: dict):
    """Sums Qty Pesan per Rak group from Outstanding_PO_Flat.mrt export."""
    po_by_rak = defaultdict(float)
    if not path or not path.exists():
        return None
    for row in read_xlsx_rows(path):
        kode = get_ci(row, "Kode Item", "KodeItem", "kodeitem").upper()
        rak = get_ci(row, "Nama Grup", "Rak", "rak") or kode_to_rak.get(kode, "")
        qty = parse_number(get_ci(row, "Qty Pesan", "jumlah", "Qty", "Outstanding"))
        if rak and qty > 0:
            po_by_rak[rak] += qty
    return dict(po_by_rak)


# ---------------------------------------------------------------------------
# Lightweight XLSX Writer (stdlib only)
# ---------------------------------------------------------------------------
def col_letter(n: int) -> str:
    res = ""
    while n > 0:
        n, r = divmod(n - 1, 26)
        res = chr(65 + r) + res
    return res


def build_sheet_xml(rows, col_widths=None, freeze_row=1, autofilter=True, header_row=1):
    lines = [
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
    ]
    if freeze_row and freeze_row > 0:
        lines.append('<sheetViews><sheetView workbookViewId="0">')
        lines.append(f'<pane ySplit="{freeze_row}" topLeftCell="A{freeze_row+1}" activePane="bottomLeft" state="frozen"/>')
        lines.append('</sheetView></sheetViews>')
    if col_widths:
        lines.append("<cols>")
        for idx, w in enumerate(col_widths, 1):
            lines.append(f'<col min="{idx}" max="{idx}" width="{w}" customWidth="1"/>')
        lines.append("</cols>")

    lines.append("<sheetData>")
    max_cols = 0
    for r_idx, row in enumerate(rows, 1):
        max_cols = max(max_cols, len(row))
        ht = ' ht="22" customHeight="1"' if r_idx == header_row else ""
        lines.append(f'<row r="{r_idx}"{ht}>')
        for c_idx, cell in enumerate(row, 1):
            ref = f"{col_letter(c_idx)}{r_idx}"
            if isinstance(cell, tuple):
                val, style = cell
            else:
                val = cell
                style = 1 if r_idx == header_row else 2
            if isinstance(val, (int, float)) and not isinstance(val, bool):
                lines.append(f'<c r="{ref}" s="{style}"><v>{val}</v></c>')
            else:
                s = "" if val is None else str(val)
                lines.append(f'<c r="{ref}" t="inlineStr" s="{style}"><is><t xml:space="preserve">{escape(s)}</t></is></c>')
        lines.append("</row>")
    lines.append("</sheetData>")

    if autofilter and header_row and len(rows) > header_row and max_cols > 0:
        lines.append(f'<autoFilter ref="A{header_row}:{col_letter(max_cols)}{len(rows)}"/>')
    lines.append("</worksheet>")
    return "\n".join(lines)


def write_workbook(sheets, out_path: Path):
    styles_xml = '''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="4">
    <font><sz val="10"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><name val="Calibri"/></font>
    <font><b/><sz val="13"/><color rgb="FF1F4E78"/><name val="Calibri"/></font>
  </fonts>
  <fills count="5">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1F4E78"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFFF2CC"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFE2EFDA"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFD9D9D9"/></left>
      <right style="thin"><color rgb="FFD9D9D9"/></right>
      <top style="thin"><color rgb="FFD9D9D9"/></top>
      <bottom style="thin"><color rgb="FFD9D9D9"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="8">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"><alignment vertical="top" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>
    <xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="2" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top" wrapText="1"/></xf>
  </cellXfs>
</styleSheet>'''

    ct_overrides = [
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>',
    ]
    wb_sheets = []
    wb_rels = [
        '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
    ]

    out_path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(out_path, "w", zipfile.ZIP_DEFLATED) as z:
        for idx, (name, rows, widths, freeze_row, autofilter, header_row) in enumerate(sheets, 1):
            sname = name[:31]
            ct_overrides.append(
                f'<Override PartName="/xl/worksheets/sheet{idx}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
            )
            wb_sheets.append(f'<sheet name="{escape(sname)}" sheetId="{idx}" r:id="rId{idx}"/>')
            wb_rels.append(
                f'<Relationship Id="rId{idx}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet{idx}.xml"/>'
            )
            z.writestr(f"xl/worksheets/sheet{idx}.xml", build_sheet_xml(rows, widths, freeze_row, autofilter, header_row))

        z.writestr(
            "[Content_Types].xml",
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-officedocument.package.relationships+xml"/>'
            '<Default Extension="xml" ContentType="application/xml"/>'
            + "".join(ct_overrides)
            + "</Types>",
        )
        z.writestr(
            "_rels/.rels",
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
            "</Relationships>",
        )
        z.writestr(
            "xl/workbook.xml",
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
            'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
            "<sheets>" + "".join(wb_sheets) + "</sheets></workbook>",
        )
        z.writestr(
            "xl/_rels/workbook.xml.rels",
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            + "".join(wb_rels)
            + "</Relationships>",
        )
        z.writestr("xl/styles.xml", styles_xml)


# ---------------------------------------------------------------------------
# Report Builder (7-Sheet Standard Format)
# ---------------------------------------------------------------------------
def resolve_output_path(output_arg: str, periode: str, overwrite: bool, output_dir: Path = None) -> Path:
    if output_arg:
        p = Path(output_arg).expanduser()
    else:
        slug = periode.replace("/", "-").replace(" ", "_") if periode else datetime.date.today().isoformat()
        target_dir = output_dir if output_dir else DEFAULT_DOWNLOADS
        target_dir.mkdir(parents=True, exist_ok=True)
        p = target_dir / f"03_Lost_Sales_{slug}.xlsx"
    if not overwrite and p.exists():
        stem, suffix = p.stem, p.suffix
        v = 2
        while True:
            cand = p.with_name(f"{stem}_v{v}{suffix}")
            if not cand.exists():
                return cand
            v += 1
    return p


def build_report(payload: dict, datasheet_path: Path, stok_path: Path, po_path: Path):
    """
    Expected payload JSON structure:
    {
      "periode": "07-09_Des_2026",
      "notes": ["Catatan 1", ...],
      "records": [
        {
          "branch": "TS KOPO SAYATI",
          "item": "LCD INF SMART 9",
          "tag": "K" | "B" | "-",
          "rak": "LCD TS INF SMART 9 / ..." (empty or null if not in DB / new),
          "jenis": "LCD TOUCHSCREEN" | "STOP ORDER" | "" (optional),
          "note": "" (optional extra context, e.g. variant/stop-order note)
        }
      ]
    }
    """
    periode = payload.get("periode", datetime.date.today().isoformat())
    notes = payload.get("notes", [])
    records = payload.get("records", [])

    kode_to_rak, rak_to_jenis = load_datasheet_index(datasheet_path)
    stok_by_rak = load_stok_tsgd_by_rak(stok_path, kode_to_rak)
    po_by_rak = load_outstanding_po_by_rak(po_path, kode_to_rak)
    has_stok = stok_by_rak is not None
    has_po = po_by_rak is not None

    sheets = []

    # 1. Ringkasan
    total_events = len(records)
    total_k = sum(1 for r in records if r.get("tag") == "K")
    total_b = sum(1 for r in records if r.get("tag") == "B")
    total_none = sum(1 for r in records if r.get("tag") not in ("K", "B"))

    ring_rows = [
        [(f"RINGKASAN LOST SALES ({periode})", 5)],
        [],
        ["Cabang", "Total Lost Sales", "Kosong (K)", "Baru (B)", "Tanpa Tanda"],
    ]
    known_branches = [b for b, _ in BRANCH_SHEETS]
    extra_branches = sorted({r["branch"] for r in records if r.get("branch") not in known_branches})
    for br in known_branches + extra_branches:
        br_r = [r for r in records if r.get("branch") == br]
        ring_rows.append([
            br,
            (len(br_r), 4),
            (sum(1 for r in br_r if r.get("tag") == "K"), 3),
            (sum(1 for r in br_r if r.get("tag") == "B"), 3),
            (sum(1 for r in br_r if r.get("tag") not in ("K", "B")), 3),
        ])
    ring_rows.append([
        ("TOTAL GABUNGAN", 4),
        (total_events, 4),
        (total_k, 4),
        (total_b, 4),
        (total_none, 4),
    ])
    ring_rows.append([])
    ring_rows.append([("Sumber Cek Silang Aktif:", 4)])
    ring_rows.append([(f"- Datasheet Master: {datasheet_path.name if datasheet_path and datasheet_path.exists() else 'Tidak tersedia'}", 0)])
    ring_rows.append([(f"- Stok Ready TSGD: {stok_path.name if has_stok else 'Tidak digunakan'}", 0)])
    ring_rows.append([(f"- Outstanding PO: {po_path.name if has_po else 'Tidak digunakan'}", 0)])
    if notes:
        ring_rows.append([])
        ring_rows.append([("Catatan:", 4)])
        for n in notes:
            ring_rows.append([(f"- {n}", 0)])

    sheets.append(("Ringkasan", ring_rows, [26, 18, 14, 14, 14], 0, False, 3))

    # 2. Rekomendasi_Order (all 100% lost sales: Rak groups + Baru items)
    groups = defaultdict(lambda: {"count": 0, "jenis": "", "is_new": False, "notes": set()})
    for r in records:
        tag = r.get("tag", "-")
        item = r["item"].strip()
        rak = (r.get("rak") or "").strip()
        jenis = (r.get("jenis") or rak_to_jenis.get(rak, "")).strip().upper()
        extra_note = (r.get("note") or "").strip()

        if tag == "B" or not rak:
            g = groups[item]
            g["count"] += 1
            g["is_new"] = True
            if extra_note:
                g["notes"].add(extra_note)
        else:
            g = groups[rak]
            g["count"] += 1
            if jenis:
                g["jenis"] = jenis
            if extra_note:
                g["notes"].add(extra_note)

    sorted_groups = sorted(groups.items(), key=lambda x: (-x[1]["count"], 1 if x[1]["is_new"] else 0, x[0]))

    rek_header = ["No", "Nama Grup (Rak) / Item", "Frekuensi"]
    rek_widths = [6, 58, 12]
    if has_stok:
        rek_header.append("Stok TSGD")
        rek_widths.append(12)
    if has_po:
        rek_header.append("Qty PO")
        rek_widths.append(12)
    rek_header.extend(["Rekomendasi Beli", "Keterangan"])
    rek_widths.extend([20, 42])

    rek_rows = [rek_header]
    for no, (name, d) in enumerate(sorted_groups, 1):
        stok_qty = int(stok_by_rak.get(name, 0)) if has_stok and not d["is_new"] else 0
        po_qty = int(po_by_rak.get(name, 0)) if has_po and not d["is_new"] else 0

        if d["is_new"]:
            rek_beli = ("Order (Item Baru)", 6)
            ket_txt = f"Baru ({'; '.join(sorted(d['notes']))})" if d["notes"] else "Baru"
            ket = (ket_txt, 6)
        elif d["jenis"] == "STOP ORDER":
            rek_beli = ("Cek Dulu", 6)
            ket = ("STOP ORDER", 6)
        elif has_stok and stok_qty > 0:
            rek_beli = ("Transfer Gudang", 7)
            ket = (f"Stok TSGD ready ({stok_qty})", 2)
        elif has_po and po_qty > 0:
            rek_beli = ("Tunggu PO", 7)
            ket = (f"Sudah di-PO ({po_qty})", 2)
        else:
            rek_beli = ("Order", 3)
            ket = ("Kosong", 2)

        row = [(no, 3), name, (d["count"], 4)]
        if has_stok:
            row.append((stok_qty, 3))
        if has_po:
            row.append((po_qty, 3))
        row.extend([rek_beli, ket])
        rek_rows.append(row)

    sheets.append(("Rekomendasi_Order", rek_rows, rek_widths, 1, True, 1))

    # 3. Item_Baru_B
    b_counts = defaultdict(lambda: {"count": 0, "notes": set()})
    for r in records:
        if r.get("tag") == "B":
            it = r["item"].strip()
            b_counts[it]["count"] += 1
            if r.get("note"):
                b_counts[it]["notes"].add(r["note"].strip())
    b_rows = [["No", "Nama Item", "Frekuensi", "Keterangan"]]
    for idx, (it, d) in enumerate(sorted(b_counts.items(), key=lambda x: (-x[1]["count"], x[0])), 1):
        ket_txt = "; ".join(sorted(d["notes"])) if d["notes"] else "Baru"
        ket_cell = (ket_txt, 6) if d["notes"] else (ket_txt, 2)
        b_rows.append([(idx, 3), it, (d["count"], 4), ket_cell])
    sheets.append(("Item_Baru_B", b_rows, [6, 40, 12, 48], 1, True, 1))

    # 4-7. Per Cabang
    tag_order = {"K": 0, "-": 1, "B": 2}
    for br, sname in BRANCH_SHEETS:
        br_recs = [r for r in records if r.get("branch") == br]
        grp = defaultdict(lambda: {"count": 0, "has_rak": False})
        for r in br_recs:
            key = (r["item"].strip(), r.get("tag", "-"))
            grp[key]["count"] += 1
            if r.get("rak"):
                grp[key]["has_rak"] = True
        rows = [["No", "Nama Item", "Frekuensi", "Keterangan"]]
        sorted_grp = sorted(grp.items(), key=lambda x: (-x[1]["count"], tag_order.get(x[0][1], 1), x[0][0]))
        for idx, ((it, tag), d) in enumerate(sorted_grp, 1):
            if tag == "B":
                ket = ("Baru", 6)
            elif tag == "K":
                ket = ("Kosong", 2)
            else:
                ket = ("Kosong (tanpa tanda di WA)", 2) if d["has_rak"] else ("Baru (tanpa tanda di WA)", 6)
            rows.append([(idx, 3), it, (d["count"], 4), ket])
        sheets.append((sname, rows, [6, 40, 12, 28], 1, True, 1))

    return sheets


def main():
    parser = argparse.ArgumentParser(description="Generate 7-sheet Lost Sales Excel report.")
    parser.add_argument("--input", required=True, help="Path to structured Lost Sales JSON file")
    parser.add_argument("--date", default="", help="Tanggal folder Ketoko_Ops (YYYY-MM-DD, default hari ini)")
    parser.add_argument("--snapshot-dir", default="", help="Override folder input (default: ~/Downloads/Ketoko_Ops/<date>/input)")
    parser.add_argument("--datasheet", default="", help="Override path Datasheet .xlsx (opsional)")
    parser.add_argument("--stok-tsgd", default="", help="Override path Stok_Ready_TSGD .xlsx (opsional)")
    parser.add_argument("--outstanding-po", default="", help="Override path Outstanding_PO .xlsx (opsional)")
    parser.add_argument("--output", default="", help="Output .xlsx path (default: ~/Downloads/Ketoko_Ops/<date>/output/03_Lost_Sales_<periode>.xlsx)")
    parser.add_argument("--overwrite", action="store_true", help="Allow overwriting an existing output file")
    args = parser.parse_args()

    date_str = args.date.strip() or datetime.date.today().isoformat()
    day_dir = DEFAULT_OPS_ROOT / date_str
    if args.snapshot_dir:
        snap_dir = Path(args.snapshot_dir).expanduser()
        out_dir = snap_dir.parent / "output" if snap_dir.name == "input" else snap_dir
    else:
        snap_dir = day_dir / "input"
        out_dir = day_dir / "output"
        DEFAULT_OPS_MASTER_DIR.mkdir(parents=True, exist_ok=True)
        snap_dir.mkdir(parents=True, exist_ok=True)
        out_dir.mkdir(parents=True, exist_ok=True)

    ds_path, stok_path, po_path = resolve_snapshot_files(snap_dir, args.datasheet, args.stok_tsgd, args.outstanding_po)

    payload = json.loads(Path(args.input).read_text(encoding="utf-8"))
    periode = payload.get("periode") or date_str
    payload["periode"] = periode

    out_path = resolve_output_path(args.output, periode, args.overwrite, out_dir)
    sheets = build_report(payload, ds_path, stok_path, po_path)
    write_workbook(sheets, out_path)
    print(f"OK: {out_path} ({len(sheets)} sheets)")
    print(f"  Input Dir     : {snap_dir}")
    print(f"  Datasheet     : {ds_path if ds_path else 'Tidak tersedia'}")
    print(f"  Stok TSGD     : {stok_path if stok_path else 'Tidak digunakan'}")
    print(f"  Outstanding PO: {po_path if po_path else 'Tidak digunakan'}")


if __name__ == "__main__":
    main()
