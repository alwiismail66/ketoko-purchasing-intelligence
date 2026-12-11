"""
Shared Device Master reader & matcher (Python 3 stdlib-only) untuk scripts/generate_lost_sales_excel.py.

Membaca (berurutan):
  1. ~/Downloads/Ketoko_Ops/_master/Device_Master.xlsx (editable oleh user)
  2. Fallback: data/devices/device-seed.json
"""

from __future__ import annotations

import datetime as dt
import json
import os
import re
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
SEED_PATH = REPO_ROOT / "data" / "devices" / "device-seed.json"

NS_MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"

BRAND_PATTERNS = [
    ("SAMSUNG", re.compile(r"\b(?:SAMSUNG|SAM|SAMS|GALAXY|SM-[A-Z]\d{3,4}[A-Z]?)\b")),
    ("OPPO", re.compile(r"\b(?:OPPO|OPP|RENO|CPH\d{4})\b")),
    ("REALME", re.compile(r"\b(?:REALME|RLM|NARZO|RMX\d{4})\b")),
    ("VIVO", re.compile(r"\b(?:VIVO|VV|V\d{4}[A-Z]?)\b")),
    ("IQOO", re.compile(r"\b(?:IQOO)\b")),
    ("REDMI", re.compile(r"\b(?:REDMI|RDM|XMI|XIAOMI)\b")),
    ("XIAOMI", re.compile(r"\b(?:XIAOMI|XMI|MI\s+\d|MI\s+A\d)\b")),
    ("POCO", re.compile(r"\b(?:POCO|POCOPHONE|XMI)\b")),
    ("IPHONE", re.compile(r"\b(?:IPHONE|IPH|IP\s*(?:6|7|8|X|XR|XS|11|12|13|14|15|16|17))\b")),
    ("INFINIX", re.compile(r"\b(?:INFINIX|INF|INFI|HOT\s+\d|SMART\s+\d|ZERO\s+\d|X6\d{2,3}[A-Z]?)\b")),
    ("TECNO", re.compile(r"\b(?:TECNO|TEC|SPARK|POVA|CAMON)\b")),
    ("ITEL", re.compile(r"\b(?:ITEL|ITL|VISION\s+\d)\b")),
    ("ASUS", re.compile(r"\b(?:ASUS|ZENFONE|ROG\s+PHONE|ROG\s+\d)\b")),
    ("HUAWEI", re.compile(r"\b(?:HUAWEI|NOVA\s+\d)\b")),
    ("HONOR", re.compile(r"\b(?:HONOR)\b")),
    ("NOKIA", re.compile(r"\b(?:NOKIA)\b")),
    ("NUBIA", re.compile(r"\b(?:NUBIA|BLADE\s+V\d)\b")),
]


def get_ops_root() -> Path:
    env = os.environ.get("KETOKO_OPS_DIR")
    if env:
        return Path(os.path.expanduser(env)).resolve()
    return (Path.home() / "Downloads" / "Ketoko_Ops").resolve()


def resolve_device_master_path(explicit: str | None = None) -> Path | None:
    if explicit:
        p = Path(os.path.expanduser(explicit)).resolve()
        return p if p.exists() else None
    ops_master = get_ops_root() / "_master" / "Device_Master.xlsx"
    if ops_master.exists():
        return ops_master
    if SEED_PATH.exists():
        return SEED_PATH
    return None


def compute_lifecycle(release_year: int | None, ref_year: int, override: str = "") -> str:
    ov = (override or "").strip().upper()
    if ov:
        return ov
    if not release_year or release_year < 2000:
        return ""
    age = ref_year - release_year
    if age <= 1:
        return "NEW"
    if age <= 4:
        return "PRIME"
    if age <= 6:
        return "MATURE"
    return "LEGACY"


def _split_list(val) -> list[str]:
    if isinstance(val, list):
        return [str(x).strip().upper() for x in val if str(x).strip()]
    return [x.strip().upper() for x in re.split(r"[|,;]", str(val or "")) if x.strip()]


def _col_letter_to_idx(col_ref: str) -> int:
    letters = "".join(ch for ch in col_ref if ch.isalpha()).upper()
    idx = 0
    for ch in letters:
        idx = idx * 26 + (ord(ch) - ord("A") + 1)
    return idx - 1


def _read_xlsx_first_sheet_rows(xlsx_path: Path) -> list[list[str]]:
    with zipfile.ZipFile(xlsx_path, "r") as zf:
        shared_strings: list[str] = []
        if "xl/sharedStrings.xml" in zf.namelist():
            root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in root.findall(f"{{{NS_MAIN}}}si"):
                parts = [t.text or "" for t in si.iter(f"{{{NS_MAIN}}}t")]
                shared_strings.append("".join(parts))

        sheet_name = "xl/worksheets/sheet1.xml"
        if sheet_name not in zf.namelist():
            sheets = sorted(n for n in zf.namelist() if n.startswith("xl/worksheets/sheet"))
            if not sheets:
                return []
            sheet_name = sheets[0]

        ws_root = ET.fromstring(zf.read(sheet_name))
        rows: list[list[str]] = []
        for row_el in ws_root.iter(f"{{{NS_MAIN}}}row"):
            row_vals: dict[int, str] = {}
            max_idx = -1
            for c in row_el.findall(f"{{{NS_MAIN}}}c"):
                ref = c.attrib.get("r", "")
                idx = _col_letter_to_idx(ref) if ref else (max_idx + 1)
                if idx > max_idx:
                    max_idx = idx
                ctype = c.attrib.get("t", "")
                val = ""
                if ctype == "s":
                    v = c.find(f"{{{NS_MAIN}}}v")
                    if v is not None and v.text and v.text.isdigit():
                        si = int(v.text)
                        if si < len(shared_strings):
                            val = shared_strings[si]
                elif ctype == "inlineStr":
                    val = "".join(t.text or "" for t in c.iter(f"{{{NS_MAIN}}}t"))
                else:
                    v = c.find(f"{{{NS_MAIN}}}v")
                    if v is not None and v.text is not None:
                        val = v.text
                row_vals[idx] = val
            if max_idx >= 0:
                rows.append([row_vals.get(i, "") for i in range(max_idx + 1)])
        return rows


def _is_strong_code(code: str) -> bool:
    if not code or len(code) < 4:
        return False
    return bool(
        re.match(r"^SM-[A-Z]\d{3,4}", code)
        or re.match(r"^(?:CPH|RMX)\d{4}", code)
        or re.match(r"^V\d{4}", code)
        or re.match(r"^(?:M\d{4}[A-Z0-9]{4,}|2\d{5}[A-Z0-9]{3,})", code)
        or re.match(r"^X6\d{2,3}[A-Z]?$", code)
        or re.match(r"^(?:ZB|ZA|ZS)\d{3,4}[A-Z]{2}$", code)
        or re.match(r"^[A-Z]{2,3}-L\d{2}$", code)
        or re.match(r"^TA-\d{4}$", code)
        or re.match(r"^[APSL]\d{3,4}[A-Z]{1,2}$", code)
    )


def _is_safe_term(term: str, brand: str) -> bool:
    if not term:
        return False
    if len(term) >= 2:
        if re.match(r"^\d{1,2}$", term) and brand != "IPHONE":
            return False
        return True
    return brand == "IPHONE" and term == "X"


def _norm_text(s: str) -> str:
    cleaned = re.sub(r"[_/\\()\[\],.;:]+", " ", str(s or "").upper())
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return f" {cleaned} "


class DeviceMaster:
    def __init__(self, records: list[dict], source_path: Path | None, ref_year: int | None = None):
        self.source_path = source_path
        self.ref_year = ref_year or dt.date.today().year
        self.records = records
        self.by_brand: dict[str, list[dict]] = {}
        self.strong_codes: list[tuple[dict, str, re.Pattern]] = []

        for r in records:
            brand = r["brand"]
            model = r["model_name"]
            display = model if model.startswith(brand) else f"{brand} {model}"
            entry = {
                **r,
                "display": display,
                "lifecycle": compute_lifecycle(r["release_year"], self.ref_year, r["lifecycle_override"]),
                "terms": [],
            }
            raw_terms = set([model] + r["aliases"] + r["model_codes"])
            for t in raw_terms:
                clean = re.sub(r"\s+", " ", t).strip()
                if not _is_safe_term(clean, brand):
                    continue
                pat = re.compile(rf"(?<![A-Z0-9]){re.escape(clean)}(?![A-Z0-9])")
                entry["terms"].append((clean, len(clean), pat))
                if _is_strong_code(clean):
                    self.strong_codes.append((entry, clean, pat))
            entry["terms"].sort(key=lambda x: x[1], reverse=True)
            self.by_brand.setdefault(brand, []).append(entry)

        for lst in self.by_brand.values():
            lst.sort(key=lambda e: len(e["model_name"]), reverse=True)

    @classmethod
    def load(cls, explicit_path: str | None = None, ref_year: int | None = None) -> "DeviceMaster":
        src = resolve_device_master_path(explicit_path)
        if not src:
            return cls([], None, ref_year)

        records: list[dict] = []
        if src.suffix.lower() == ".json":
            raw = json.loads(src.read_text(encoding="utf-8"))
            for r in raw:
                yr = r.get("release_year")
                records.append(
                    {
                        "device_id": str(r.get("device_id", "")).strip().upper(),
                        "brand": str(r.get("brand", "")).strip().upper(),
                        "model_name": str(r.get("model_name", "")).strip().upper(),
                        "model_codes": _split_list(r.get("model_codes", [])),
                        "aliases": _split_list(r.get("aliases", [])),
                        "release_year": int(yr) if yr else None,
                        "id_market": str(r.get("id_market", "Resmi")).strip(),
                        "lifecycle_override": str(r.get("lifecycle_override", "")).strip().upper(),
                    }
                )
        else:
            rows = _read_xlsx_first_sheet_rows(src)
            if rows:
                headers = [re.sub(r"[^a-z0-9]+", "_", h.strip().lower()) for h in rows[0]]
                idx_map = {h: i for i, h in enumerate(headers)}

                def col(*names):
                    for n in names:
                        if n in idx_map:
                            return idx_map[n]
                    return None

                c_id = col("device_id", "id")
                c_brand = col("brand", "merek")
                c_model = col("model_name", "model")
                c_codes = col("model_codes", "code", "codes")
                c_aliases = col("aliases", "alias")
                c_year = col("release_year", "tahun_rilis", "tahun_release", "tahun")
                c_market = col("id_market", "market", "pasar")
                c_ov = col("lifecycle_override", "override_fase", "override")

                for row in rows[1:]:
                    def cell(ci):
                        return row[ci].strip() if ci is not None and ci < len(row) else ""

                    brand = cell(c_brand).upper()
                    model = cell(c_model).upper()
                    if not brand or not model:
                        continue
                    yr_raw = cell(c_year)
                    try:
                        yr = int(float(yr_raw)) if yr_raw else None
                    except ValueError:
                        yr = None
                    did = cell(c_id).upper() or f"{brand[:3]}-{re.sub(r'[^A-Z0-9]+', '-', model)}"
                    records.append(
                        {
                            "device_id": did,
                            "brand": brand,
                            "model_name": model,
                            "model_codes": _split_list(cell(c_codes)),
                            "aliases": _split_list(cell(c_aliases)),
                            "release_year": yr,
                            "id_market": cell(c_market) or "Resmi",
                            "lifecycle_override": cell(c_ov).upper(),
                        }
                    )

        return cls(records, src, ref_year)

    def match_text(self, nama_item: str, keterangan: str = "") -> dict:
        p_norm = _norm_text(nama_item)
        ket_str = str(keterangan or "").strip()
        full_norm = f"{p_norm} {_norm_text(ket_str)}" if ket_str and not ket_str.isdigit() else p_norm

        brands: set[str] = set()
        for b, pat in BRAND_PATTERNS:
            if pat.search(full_norm):
                brands.add(b)
        if "OPPO" in brands and re.search(r"\b(?:C\d{2}[A-Z]?|NARZO|REALME)\b", full_norm):
            brands.add("REALME")
        if "REDMI" in brands and re.search(r"\bPOCO\b", full_norm):
            brands.add("POCO")
        if "INFINIX" in brands and re.search(r"\b(?:SPARK|POVA|CAMON)\b", full_norm):
            brands.add("TECNO")
        if "INFINIX" in brands and re.search(r"\bITEL\b", full_norm):
            brands.add("ITEL")

        matched: dict[str, tuple[dict, int]] = {}

        for entry, _code, pat in self.strong_codes:
            m = pat.search(full_norm)
            if m:
                did = entry["device_id"]
                if did not in matched or m.start() < matched[did][1]:
                    matched[did] = (entry, m.start())

        for b in brands:
            cands = self.by_brand.get(b)
            if not cands:
                continue
            hits = []
            for entry in cands:
                for _term, tlen, pat in entry["terms"]:
                    m = pat.search(full_norm)
                    if m:
                        hits.append((tlen, m.start(), m.end(), entry))
                        break
            hits.sort(key=lambda x: (-x[0], x[1]))
            spans: list[tuple[int, int]] = []
            for _tlen, start, end, entry in hits:
                if any(start >= s and end <= e for s, e in spans):
                    continue
                spans.append((start, end))
                did = entry["device_id"]
                if did not in matched or start < matched[did][1]:
                    matched[did] = (entry, start)

        if not matched:
            return {
                "matched": False,
                "primary": None,
                "matches": [],
                "latest_year": None,
                "lifecycle": "",
                "label": "",
                "devices_text": "",
            }

        ordered = [e for e, _pos in sorted(matched.values(), key=lambda x: x[1])]
        years = [e["release_year"] for e in ordered if e["release_year"]]
        latest_year = max(years) if years else None
        ov_entry = next((e for e in ordered if e["lifecycle_override"] in ("NEW", "PRIME")), None)
        lifecycle = ov_entry["lifecycle_override"] if ov_entry else compute_lifecycle(latest_year, self.ref_year)
        label = f"{latest_year} • {lifecycle}" if latest_year else lifecycle
        return {
            "matched": True,
            "primary": ordered[0],
            "matches": ordered,
            "latest_year": latest_year,
            "lifecycle": lifecycle,
            "label": label,
            "devices_text": ", ".join(e["display"] for e in ordered),
        }
