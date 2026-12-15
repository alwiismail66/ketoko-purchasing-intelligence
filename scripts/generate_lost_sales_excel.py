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
import re
import sys
import zipfile
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path
from xml.sax.saxutils import escape

sys.path.insert(0, str(Path(__file__).resolve().parent))
from device_master_py import DeviceMaster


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
        if f.name.startswith("~$") or f.name.startswith(".~lock."):
            continue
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
    """Returns (kode_to_rak, rak_to_jenis, rak_to_kodes)."""
    kode_to_rak = {}
    rak_to_jenis = {}
    rak_to_kodes = defaultdict(list)
    if not path or not path.exists():
        return kode_to_rak, rak_to_jenis, dict(rak_to_kodes)
    for row in read_xlsx_rows(path):
        kode = get_ci(row, "KodeItem", "Kode Item", "kodeitem").upper()
        rak = get_ci(row, "Rak", "Nama Grup", "rak")
        jenis = get_ci(row, "Jenis", "jenis").upper()
        if kode and rak:
            kode_to_rak[kode] = rak
            if jenis != "STOP ORDER" and kode not in rak_to_kodes[rak]:
                rak_to_kodes[rak].append(kode)
        if rak and jenis:
            if rak not in rak_to_jenis or rak_to_jenis[rak] == "STOP ORDER":
                rak_to_jenis[rak] = jenis
    return kode_to_rak, rak_to_jenis, dict(rak_to_kodes)


def load_stok_tsgd_by_rak(path: Path, kode_to_rak: dict):
    """Returns (stok_by_rak, stok_kodes_by_rak) from Stok_Ready_TSGD_Flat.mrt export."""
    stok_by_rak = defaultdict(float)
    stok_kodes = defaultdict(list)
    if not path or not path.exists():
        return None, {}
    for row in read_xlsx_rows(path):
        kode = get_ci(row, "Kode Item", "KodeItem", "kodeitem").upper()
        rak = get_ci(row, "Nama Grup", "Rak", "rak")
        if not rak and kode:
            rak = kode_to_rak.get(kode, "")
        qty = parse_number(get_ci(row, "Stok Ready", "akhir_total", "akhir", "Stok"))
        if rak and qty > 0:
            stok_by_rak[rak] += qty
            if kode and kode not in stok_kodes[rak]:
                stok_kodes[rak].append(kode)
    return dict(stok_by_rak), dict(stok_kodes)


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


def load_process_txt_raks(output_dir: Path, kode_to_rak: dict):
    """
    Auto-detects 02C_Fix_Order_*.txt and 02C_Cek_*.txt in output_dir.
    Returns (fix_order_raks: dict[rak, qty], cek_raks: set[rak], fix_files: list[str], cek_files: list[str]).
    """
    fix_order_raks = defaultdict(int)
    fix_kodes = defaultdict(list)
    cek_raks = set()
    cek_kodes = defaultdict(list)
    fix_files = []
    cek_files = []
    if not output_dir or not output_dir.exists():
        return dict(fix_order_raks), cek_raks, fix_files, cek_files, {}, {}

    kode_re = re.compile(r"\[([A-Za-z0-9_-]+)\]")
    qty_re = re.compile(r"\bx(\d+)\s*$", re.IGNORECASE)

    for f in sorted(output_dir.glob("02C_Fix_Order_*.txt")):
        fix_files.append(f.name)
        for line in f.read_text(encoding="utf-8", errors="ignore").splitlines():
            m_k = kode_re.search(line)
            if not m_k:
                continue
            kode = m_k.group(1).strip().upper()
            rak = kode_to_rak.get(kode, "")
            if rak:
                m_q = qty_re.search(line.strip())
                fix_order_raks[rak] += int(m_q.group(1)) if m_q else 1
                if kode not in fix_kodes[rak]:
                    fix_kodes[rak].append(kode)

    for f in sorted(output_dir.glob("02C_Cek_*.txt")):
        cek_files.append(f.name)
        for line in f.read_text(encoding="utf-8", errors="ignore").splitlines():
            s = line.strip().lstrip("-").strip()
            if not s:
                continue
            m_k = kode_re.search(s)
            if m_k:
                kode = m_k.group(1).strip().upper()
                rak = kode_to_rak.get(kode, "")
                if rak:
                    cek_raks.add(rak)
                    if kode not in cek_kodes[rak]:
                        cek_kodes[rak].append(kode)
            else:
                # Direct Rak name line (e.g. 02C_Cek_Sup2_Kosong_*.txt)
                cek_raks.add(s)

    return dict(fix_order_raks), cek_raks, fix_files, cek_files, dict(fix_kodes), dict(cek_kodes)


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
def archive_or_version_path(p: Path, overwrite: bool, history_dir: Path = None) -> Path:
    p.parent.mkdir(parents=True, exist_ok=True)
    if overwrite or not p.exists():
        return p
    target_history = history_dir or (p.parent.parent / "_history" if p.parent.name == "03_lost_sales" else p.parent / "_history")
    try:
        target_history.mkdir(parents=True, exist_ok=True)
        stem, suffix = p.stem, p.suffix
        v = 1
        dest = target_history / f"{stem}_v{v}{suffix}"
        while dest.exists():
            v += 1
            dest = target_history / f"{stem}_v{v}{suffix}"
        p.rename(dest)
        return p
    except OSError:
        stem, suffix = p.stem, p.suffix
        v = 2
        while True:
            cand = p.with_name(f"{stem}_v{v}{suffix}")
            if not cand.exists():
                return cand
            v += 1


def resolve_output_path(output_arg: str, periode: str, overwrite: bool, output_dir: Path = None) -> Path:
    if output_arg:
        p = Path(output_arg).expanduser()
    else:
        slug = periode.replace("/", "-").replace(" ", "_") if periode else datetime.date.today().isoformat()
        target_dir = output_dir if output_dir else DEFAULT_DOWNLOADS
        target_dir.mkdir(parents=True, exist_ok=True)
        p = target_dir / f"03_Lost_Sales_{slug}.xlsx"
    return archive_or_version_path(p, overwrite)


def build_report(payload: dict, datasheet_path: Path, stok_path: Path, po_path: Path, process_dir: Path = None):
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
    source_files = payload.get("source_files", [])
    records = payload.get("records", [])

    kode_to_rak, rak_to_jenis, rak_to_kodes = load_datasheet_index(datasheet_path)
    stok_by_rak, stok_kodes = load_stok_tsgd_by_rak(stok_path, kode_to_rak)
    po_by_rak = load_outstanding_po_by_rak(po_path, kode_to_rak)
    fix_by_rak, cek_raks, fix_files, cek_files, fix_kodes, cek_kodes = load_process_txt_raks(process_dir, kode_to_rak)
    has_stok = stok_by_rak is not None
    has_po = po_by_rak is not None
    has_fix = bool(fix_files)
    has_cek = bool(cek_files)

    # Pre-compute Rekomendasi_Order groups first so Ringkasan can show exact fulfillment counts
    groups = defaultdict(lambda: {"count": 0, "jenis": "", "is_new": False, "notes": set(), "req_items": [], "branches": []})
    for r in records:
        tag = r.get("tag", "-")
        item = r["item"].strip()
        br_short = r.get("branch", "").replace("TS ", "").strip()
        rak = (r.get("rak") or "").strip()
        jenis = (r.get("jenis") or rak_to_jenis.get(rak, "")).strip().upper()
        extra_note = (r.get("note") or "").strip()

        if tag == "B" or not rak:
            g = groups[item]
            g["count"] += 1
            g["is_new"] = True
            if item not in g["req_items"]:
                g["req_items"].append(item)
            if br_short and br_short not in g["branches"]:
                g["branches"].append(br_short)
            if extra_note:
                g["notes"].add(extra_note)
        else:
            g = groups[rak]
            g["count"] += 1
            if item not in g["req_items"]:
                g["req_items"].append(item)
            if br_short and br_short not in g["branches"]:
                g["branches"].append(br_short)
            if jenis:
                g["jenis"] = jenis
            if extra_note:
                g["notes"].add(extra_note)

    sorted_groups = sorted(groups.items(), key=lambda x: (-x[1]["count"], 1 if x[1]["is_new"] else 0, x[0]))

    stat_counts = defaultdict(int)
    rek_header = ["No", "Nama Grup (Rak) / Item", "Frekuensi"]
    rek_widths = [6, 58, 12]
    if has_stok:
        rek_header.append("Stok TSGD")
        rek_widths.append(12)
    if has_po:
        rek_header.append("Qty PO")
        rek_widths.append(12)
    rek_header.extend(["Rekomendasi Beli", "Keterangan", "Tahun Rilis", "Fase Device"])
    rek_widths.extend([20, 42, 12, 14])
    device_master = DeviceMaster.load()

    rek_rows = [rek_header]
    pic_proses_rows = [["No", "Kode Item", "Nama Request (Lost Sales)", "Nama Grup (Rak)", "Cabang Peminta", "Frekuensi", "Status"]]
    pic_all_rows = [["No", "Kode Item", "Nama Request (Lost Sales)", "Nama Grup (Rak)", "Cabang Peminta", "Frekuensi", "Status"]]
    pic_proses_no = 1
    group_info_map = {}  # key (rak or item) -> (kode_str, rak_disp, pic_st)

    def pick_kode(rak_name: str, mode: str) -> str:
        if mode == "transfer" and stok_kodes.get(rak_name):
            return ", ".join(stok_kodes[rak_name][:3])
        if mode == "fix" and fix_kodes.get(rak_name):
            return ", ".join(fix_kodes[rak_name][:3])
        if mode == "cek" and cek_kodes.get(rak_name):
            return ", ".join(cek_kodes[rak_name][:3])
        if rak_to_kodes.get(rak_name):
            return ", ".join(rak_to_kodes[rak_name][:2])
        return "-"

    for no, (name, d) in enumerate(sorted_groups, 1):
        stok_qty = int(stok_by_rak.get(name, 0)) if has_stok and not d["is_new"] else 0
        po_qty = int(po_by_rak.get(name, 0)) if has_po and not d["is_new"] else 0
        fix_qty = int(fix_by_rak.get(name, 0)) if has_fix and not d["is_new"] else 0
        in_cek = (name in cek_raks) if has_cek and not d["is_new"] else False
        req_str = ", ".join(d["req_items"])
        br_str = ", ".join(sorted(d["branches"]))
        num_br = max(1, len(d["branches"]))

        if d["is_new"]:
            rek_beli = ("Order (Item Baru)", 6)
            ket_txt = f"Baru ({'; '.join(sorted(d['notes']))})" if d["notes"] else "Baru"
            ket = (ket_txt, 6)
            stat_counts["baru"] += 1
            kode_str = "-"
            pic_st = ("Baru", 6)
        elif d["jenis"] == "STOP ORDER":
            rek_beli = ("Cek Dulu", 6)
            ket = ("STOP ORDER", 6)
            stat_counts["stop_order"] += 1
            kode_str = pick_kode(name, "default")
            pic_st = ("Cek Dulu", 6)
        elif has_stok and stok_qty > 0:
            rek_beli = ("Transfer Gudang", 7)
            ket = (f"Stok TSGD ready ({stok_qty})", 2)
            stat_counts["terpenuhi_tsgd"] += 1
            kode_str = pick_kode(name, "transfer")
            if stok_qty < num_br:
                pic_st = (f"Siap Transfer (Terbatas - Stok {stok_qty})", 6)
            else:
                pic_st = ("Siap Transfer", 7)
            pic_proses_rows.append([(pic_proses_no, 3), (kode_str, 3), req_str, name, br_str, (d["count"], 4), pic_st])
            pic_proses_no += 1
        elif has_po and po_qty > 0:
            rek_beli = ("Tunggu PO", 7)
            ket = (f"Sudah di-PO ({po_qty})", 2)
            stat_counts["tunggu_po"] += 1
            kode_str = pick_kode(name, "default")
            pic_st = ("On Proses Order", 6)
            pic_proses_rows.append([(pic_proses_no, 3), (kode_str, 3), req_str, name, br_str, (d["count"], 4), pic_st])
            pic_proses_no += 1
        elif has_fix and fix_qty > 0:
            rek_beli = ("Fix Order (Proses Beli)", 7)
            ket = (f"Fix order ke supplier ({fix_qty} pcs)", 2)
            stat_counts["fix_order"] += 1
            kode_str = pick_kode(name, "fix")
            pic_st = ("On Proses Order", 6)
            pic_proses_rows.append([(pic_proses_no, 3), (kode_str, 3), req_str, name, br_str, (d["count"], 4), pic_st])
            pic_proses_no += 1
        elif in_cek:
            rek_beli = ("Sedang Ditanyakan", 6)
            ket = ("Masih dicek/ditanyakan ke supplier", 6)
            stat_counts["sedang_ditanyakan"] += 1
            kode_str = pick_kode(name, "cek")
            pic_st = ("On Proses Order", 6)
            pic_proses_rows.append([(pic_proses_no, 3), (kode_str, 3), req_str, name, br_str, (d["count"], 4), pic_st])
            pic_proses_no += 1
        else:
            rek_beli = ("Order", 3)
            ket = ("Kosong", 2)
            stat_counts["order_db"] += 1
            kode_str = pick_kode(name, "default")
            pic_st = ("Belum Diorder", 2)

        rak_disp = "-" if d["is_new"] else name
        group_info_map[name] = (kode_str, rak_disp, pic_st)
        pic_all_rows.append([(no, 3), (kode_str, 3), req_str, rak_disp, br_str, (d["count"], 4), pic_st])

        dm_res = device_master.match_text(f"{name} {' '.join(d['req_items'])}")
        dm_yr = dm_res["latest_year"] if dm_res["latest_year"] else ""
        dm_lc = dm_res["lifecycle"] or ("Unmapped" if not dm_res["matched"] else "")
        dm_lc_style = 5 if dm_lc in ("NEW", "PRIME") else (6 if dm_lc == "MATURE" else (2 if dm_lc == "LEGACY" else 3))

        row = [(no, 3), name, (d["count"], 4)]
        if has_stok:
            row.append((stok_qty, 3))
        if has_po:
            row.append((po_qty, 3))
        row.extend([rek_beli, ket, (dm_yr, 3), (dm_lc, dm_lc_style)])
        rek_rows.append(row)

    sheets = []

    # 1. Ringkasan
    total_events = len(records)
    total_k = sum(1 for r in records if r.get("tag") == "K")
    total_b = sum(1 for r in records if r.get("tag") == "B")
    total_none = sum(1 for r in records if r.get("tag") not in ("K", "B"))
    total_ada_db = (
        stat_counts["order_db"]
        + stat_counts["terpenuhi_tsgd"]
        + stat_counts["tunggu_po"]
        + stat_counts["fix_order"]
        + stat_counts["sedang_ditanyakan"]
        + stat_counts["stop_order"]
    )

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
    ring_rows.append([("RINGKASAN STATUS PEMENUHAN (PER GRUP / ITEM)", 4)])
    ring_rows.append(["Kategori Status", "Jumlah Grup/Item", "Keterangan", "", ""])
    ring_rows.append(["Sudah Ada di DB Kita (Total)", (total_ada_db, 4), "Grup Rak terverifikasi ada di Datasheet Master", "", ""])
    ring_rows.append(["  - Sudah Terpenuhi (Stok Masuk TSGD)", (stat_counts["terpenuhi_tsgd"], 7), "Rekomendasi: Transfer Gudang (tidak perlu beli lagi)", "", ""])
    ring_rows.append(["  - Sudah Di-PO (Outstanding PO)", (stat_counts["tunggu_po"], 7), "Rekomendasi: Tunggu PO (sedang dalam perjalanan)", "", ""])
    ring_rows.append(["  - Fix Order (Proses Beli Hari Ini)", (stat_counts["fix_order"], 7), "Sudah fix order ke supplier (02C_Fix_Order)", "", ""])
    ring_rows.append(["  - Sedang Ditanyakan ke Supplier", (stat_counts["sedang_ditanyakan"], 6), "Masih dicek stok/harga (02C_Cek_PCB_NonIC / Sup2)", "", ""])
    ring_rows.append(["  - Masih Kosong (Perlu Order)", (stat_counts["order_db"], 4), "Rekomendasi: Order ke supplier", "", ""])
    ring_rows.append(["  - Status STOP ORDER", (stat_counts["stop_order"], 6), "Rekomendasi: Cek Dulu", "", ""])
    ring_rows.append(["Item Baru (Belum Ada di DB)", (stat_counts["baru"], 6), "Rekomendasi: Order (Item Baru) & buat grup baru", "", ""])
    ring_rows.append([("TOTAL BARIS REKOMENDASI ORDER", 4), (len(sorted_groups), 4), f"Mencakup 100% dari {total_events} kejadian lost sales", "", ""])

    ring_rows.append([])
    ring_rows.append([("AUDIT FILE SUMBER YANG DIBACA", 4)])
    if source_files:
        for sf in source_files:
            ring_rows.append([(f"- Input Lost Sales: {sf}", 0)])
    ring_rows.append([(f"- Datasheet Master: {datasheet_path.name if datasheet_path and datasheet_path.exists() else 'Tidak tersedia'}", 0)])
    ring_rows.append([(f"- Stok Ready TSGD: {stok_path.name if has_stok else 'Tidak digunakan'}", 0)])
    ring_rows.append([(f"- Outstanding PO: {po_path.name if has_po else 'Tidak digunakan'}", 0)])
    if fix_files:
        ring_rows.append([(f"- Fix Order Supplier: {', '.join(fix_files)}", 0)])
    if cek_files:
        ring_rows.append([(f"- Sedang Ditanyakan: {', '.join(cek_files)}", 0)])
    if notes:
        ring_rows.append([])
        ring_rows.append([("Catatan:", 4)])
        for n in notes:
            ring_rows.append([(f"- {n}", 0)])

    sheets.append(("Ringkasan", ring_rows, [38, 18, 44, 14, 14], 0, False, 3))

    # 2. Rekomendasi_Order
    sheets.append(("Rekomendasi_Order", rek_rows, rek_widths, 1, True, 1))

    # 3. Item_Baru_B
    b_counts = defaultdict(lambda: {"count": 0, "notes": set()})
    for r in records:
        if r.get("tag") == "B":
            it = r["item"].strip()
            b_counts[it]["count"] += 1
            if r.get("note"):
                b_counts[it]["notes"].add(r["note"].strip())
    b_rows = [["No", "Nama Item", "Frekuensi", "Keterangan", "Tahun Rilis", "Fase Device"]]
    for idx, (it, d) in enumerate(sorted(b_counts.items(), key=lambda x: (-x[1]["count"], x[0])), 1):
        ket_txt = "; ".join(sorted(d["notes"])) if d["notes"] else "Baru"
        ket_cell = (ket_txt, 6) if d["notes"] else (ket_txt, 2)
        dm_res = device_master.match_text(it)
        dm_yr = dm_res["latest_year"] if dm_res["latest_year"] else ""
        dm_lc = dm_res["lifecycle"] or ("Unmapped" if not dm_res["matched"] else "")
        dm_lc_style = 5 if dm_lc in ("NEW", "PRIME") else (6 if dm_lc == "MATURE" else (2 if dm_lc == "LEGACY" else 3))
        b_rows.append([(idx, 3), it, (d["count"], 4), ket_cell, (dm_yr, 3), (dm_lc, dm_lc_style)])
    sheets.append(("Item_Baru_B", b_rows, [6, 40, 12, 48, 12, 14], 1, True, 1))

    # 4-7. Per Cabang (includes Kode Item & Nama Grup (Rak) + synced Status, sorted A-Z by Nama Item)
    for br, sname in BRANCH_SHEETS:
        br_recs = [r for r in records if r.get("branch") == br]
        grp = defaultdict(lambda: {"count": 0, "rak": "", "tag": "-"})
        for r in br_recs:
            key = (r["item"].strip(), r.get("tag", "-"))
            grp[key]["count"] += 1
            grp[key]["tag"] = r.get("tag", "-")
            if r.get("rak"):
                grp[key]["rak"] = r["rak"].strip()
        rows = [["No", "Kode Item", "Nama Item", "Nama Grup (Rak)", "Frekuensi", "Status"]]
        sorted_grp = sorted(grp.items(), key=lambda x: x[0][0].upper())
        for idx, ((it, tag), d) in enumerate(sorted_grp, 1):
            lookup_key = d["rak"] if (tag != "B" and d["rak"]) else it
            kode_str, rak_disp, pic_st = group_info_map.get(
                lookup_key,
                ("-", "-", ("Baru", 6) if tag == "B" else ("Belum Diorder", 2)),
            )
            rows.append([(idx, 3), (kode_str, 3), it, rak_disp, (d["count"], 4), pic_st])
        sheets.append((sname, rows, [6, 20, 34, 48, 12, 26], 1, True, 1))

    # Sort Sedang_Diproses A-Z by Nama Request (col 2)
    pic_proses_body = sorted(pic_proses_rows[1:], key=lambda r: str(r[2]).upper())
    pic_proses_rows = [pic_proses_rows[0]] + [
        [(i, 3)] + row[1:] for i, row in enumerate(pic_proses_body, 1)
    ]

    # Sort Gabungan_Semua by Status priority (Belum Diorder first) then A-Z by Nama Request
    def gabungan_sort_key(row):
        st_val = row[6][0] if isinstance(row[6], tuple) else str(row[6])
        if st_val == "Belum Diorder":
            prio = 0
        elif st_val == "Baru":
            prio = 1
        elif st_val == "Cek Dulu":
            prio = 2
        elif st_val == "On Proses Order":
            prio = 3
        elif st_val.startswith("Siap Transfer (Terbatas"):
            prio = 4
        else:
            prio = 5
        return (prio, str(row[2]).upper())

    pic_all_body = sorted(pic_all_rows[1:], key=gabungan_sort_key)
    pic_all_rows = [pic_all_rows[0]] + [
        [(i, 3)] + row[1:] for i, row in enumerate(pic_all_body, 1)
    ]

    # Build PIC-only workbook sheets (Sedang_Diproses + Gabungan_Semua + 4 cabang)
    pic_sheets = [
        ("Sedang_Diproses", pic_proses_rows, [6, 20, 34, 48, 24, 12, 26], 1, True, 1),
        ("Gabungan_Semua", pic_all_rows, [6, 20, 34, 48, 24, 12, 26], 1, True, 1),
    ]
    for br_sheet in sheets[3:]:
        pic_sheets.append(br_sheet)

    return sheets, pic_sheets


def validate_payload(payload) -> list:
    """Fail-closed JSON schema validator agar output ekstraksi AI 100% konsisten lintas chat."""
    errors = []
    if not isinstance(payload, dict):
        return ["Root JSON harus berupa object ({...})."]
    records = payload.get("records")
    if not isinstance(records, list) or len(records) == 0:
        return ["Field wajib 'records' harus berupa array non-kosong."]

    valid_branches = {b for b, _ in BRANCH_SHEETS}
    valid_tags = {"K", "B", "-", ""}

    for idx, rec in enumerate(records, start=1):
        if not isinstance(rec, dict):
            errors.append(f"records[{idx}] harus berupa object.")
            continue
        br = str(rec.get("branch") or "").strip().upper()
        item = str(rec.get("item") or "").strip()
        tag = str(rec.get("tag") or "").strip().upper()
        if br not in valid_branches:
            errors.append(
                f"records[{idx}].branch='{rec.get('branch')}' tidak valid. "
                f"Wajib salah satu: {', '.join(sorted(valid_branches))}."
            )
        if not item:
            errors.append(f"records[{idx}].item wajib diisi (tidak boleh kosong).")
        if tag not in valid_tags:
            errors.append(f"records[{idx}].tag='{rec.get('tag')}' tidak valid (harus K, B, atau -).")
        if len(errors) >= 10:
            break
    return errors


def main():
    parser = argparse.ArgumentParser(description="Generate 7-sheet Lost Sales Excel report.")
    parser.add_argument("--input", required=True, help="Path to structured Lost Sales JSON file")
    parser.add_argument("--date", default="", help="Tanggal folder Ketoko_Ops (YYYY-MM-DD, default hari ini)")
    parser.add_argument("--snapshot-dir", default="", help="Override folder input (default: ~/Downloads/Ketoko_Ops/<date>/input)")
    parser.add_argument("--process-dir", default="", help="Folder berisi 02C_Fix_Order_*.txt & 02C_Cek_*.txt (default: folder output hari yang sama)")
    parser.add_argument("--datasheet", default="", help="Override path Datasheet .xlsx (opsional)")
    parser.add_argument("--stok-tsgd", default="", help="Override path Stok_Ready_TSGD .xlsx (opsional)")
    parser.add_argument("--outstanding-po", default="", help="Override path Outstanding_PO .xlsx (opsional)")
    parser.add_argument("--output", default="", help="Output .xlsx path (default: ~/Downloads/Ketoko_Ops/<date>/output/03_Lost_Sales_<periode>.xlsx)")
    parser.add_argument("--pic-output", default="", help="Optional output .xlsx khusus info ke PIC (Sedang_Diproses + Gabungan_Semua + 4 cabang)")
    parser.add_argument("--overwrite", action="store_true", help="Allow overwriting an existing output file")
    args = parser.parse_args()

    date_str = args.date.strip() or datetime.date.today().isoformat()
    day_dir = DEFAULT_OPS_ROOT / date_str
    if args.snapshot_dir:
        snap_dir = Path(args.snapshot_dir).expanduser()
        out_root = snap_dir.parent / "output" if snap_dir.name == "input" else snap_dir
        out_dir = out_root / "03_lost_sales" if snap_dir.name == "input" else snap_dir
    else:
        snap_dir = day_dir / "input"
        out_root = day_dir / "output"
        out_dir = out_root / "03_lost_sales"
        DEFAULT_OPS_MASTER_DIR.mkdir(parents=True, exist_ok=True)
        snap_dir.mkdir(parents=True, exist_ok=True)
        out_dir.mkdir(parents=True, exist_ok=True)

    ds_path, stok_path, po_path = resolve_snapshot_files(snap_dir, args.datasheet, args.stok_tsgd, args.outstanding_po)

    payload = json.loads(Path(args.input).read_text(encoding="utf-8"))
    schema_errors = validate_payload(payload)
    if schema_errors:
        print("ERROR: Validasi schema lost_sales.json GAGAL (fail-closed):", file=sys.stderr)
        for err in schema_errors:
            print(f"  - {err}", file=sys.stderr)
        print("Lihat SOP_Analisa_Lost_Sales_Excel.md atau jalankan `ketoko prompt lost-sales`.", file=sys.stderr)
        sys.exit(2)
    periode = payload.get("periode") or date_str
    payload["periode"] = periode

    out_path = resolve_output_path(args.output, periode, args.overwrite, out_dir)
    if args.process_dir:
        proc_dir = Path(args.process_dir).expanduser()
    else:
        rfq_dir = out_root / "02_po_rfq"
        proc_dir = rfq_dir if rfq_dir.exists() and any(rfq_dir.glob("02C_*.txt")) else out_root
    sheets, pic_sheets = build_report(payload, ds_path, stok_path, po_path, proc_dir)
    write_workbook(sheets, out_path)
    print(f"OK: {out_path} ({len(sheets)} sheets)")

    # Always generate 03B_On_Proses_Lost_Sales_<periode>.xlsx automatically by default
    if args.pic_output:
        pic_path = archive_or_version_path(Path(args.pic_output).expanduser(), args.overwrite)
    else:
        slug = periode.replace("/", "-").replace(" ", "_") if periode else datetime.date.today().isoformat()
        pic_path = archive_or_version_path(out_path.parent / f"03B_On_Proses_Lost_Sales_{slug}.xlsx", args.overwrite)
    write_workbook(pic_sheets, pic_path)
    print(f"OK (PIC): {pic_path} ({len(pic_sheets)} sheets)")
    print(f"  Input Dir     : {snap_dir}")
    print(f"  Datasheet     : {ds_path if ds_path else 'Tidak tersedia'}")
    print(f"  Stok TSGD     : {stok_path if stok_path else 'Tidak digunakan'}")
    print(f"  Outstanding PO: {po_path if po_path else 'Tidak digunakan'}")


if __name__ == "__main__":
    main()
