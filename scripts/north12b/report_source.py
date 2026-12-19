"""Workbook layout and identity checks shared by the North12B report producers."""

import re
import unicodedata
from dataclasses import dataclass
from datetime import date
from math import isfinite

from openpyxl import load_workbook
from openpyxl.utils import get_column_letter

DISTRICT = "北一二B"
REGION = "北一二區"
STORE_CODES = {
    "酒泉": "DNB10062", "永吉": "DNB10082", "復興南": "DNB10094",
    "杭州南": "DNB10146", "萬大": "DNB10168", "通化": "DNB10174",
    "大稻埕": "DNB10284", "三創": "DNB10307", "六張犁": "DNB10440",
}
STORE_NAMES = {
    key: ("台灣大哥大數位生活台北三創" if key == "三創" else "台北" + key)
    for key in STORE_CODES
}
STORE_ALIASES = {"復興": "復興南", "杭州": "杭州南", "大稻": "大稻埕", "六張": "六張犁"}
IDENTITY_HEADERS = {
    "store": ("營業點名稱", "營業店點名稱", "店點名稱", "營業點", "門市名稱", "店點", "門市"),
    "code": ("營業店點代碼", "店點代碼", "門市代碼", "營業點代碼", "店號"),
    "employee_id": ("員工代碼", "人員代碼", "員工編號", "員編", "工號"),
    "role": ("職稱", "職務", "職級"),
    "pname": ("員工姓名", "人員姓名", "同仁姓名", "姓名"),
}
PERIOD_PATTERN = re.compile(
    r"(20\d{2})[/-](\d{1,2})[/-](\d{1,2})\s*[~至–-]\s*"
    r"(?:(20\d{2})[/-])?(\d{1,2})[/-](\d{1,2})"
)


def label(value):
    return unicodedata.normalize("NFKC", "" if value is None else str(value)).strip()


def header(value):
    return re.sub(r"\s+", "", label(value)).casefold()


def store_key(value):
    key = re.sub(r"^(?:台灣大哥大)?(?:數位生活)?(?:台北)?", "", header(value))
    return STORE_ALIASES.get(key, key)


def number(value, context, *, percentage=False):
    if value is None or (isinstance(value, str) and not value.strip()):
        return None
    text = label(value)
    percent_sign = percentage and text.endswith("%")
    if percent_sign:
        text = text[:-1]
    if re.fullmatch(r"[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?", text):
        text = text.replace(",", "")
    try:
        result = float(text)
    except ValueError:
        raise ValueError(f"{context}: expected a number") from None
    if not isfinite(result):
        raise ValueError(f"{context}: expected a finite number")
    return result / 100 if percent_sign else result


def person_role(value):
    return bool(re.match(r"^(?:代理|代)?店長$|^副店長|^業務代表|^業代|^銷售人員|^銷售代表|^門市人員|^門市專員",
                         label(value)))


def employee_key(value):
    return bool(re.fullmatch(r"(?=[A-Z0-9]{5,12}$)(?=.*\d)(?!DNB)[A-Z0-9]+", label(value)))


def report_period(text, run_date):
    found = PERIOD_PATTERN.fullmatch(label(text))
    if not found:
        return None
    year, month, day, end_year, end_month, end_day = found.groups()
    start = date(int(year), int(month), int(day))
    end = date(int(end_year or year), int(end_month), int(end_day))
    if start > end or end > run_date:
        raise ValueError("SOURCE_PERIOD_INVALID: business period is reversed or after the run date")
    return start, end


@dataclass
class PeriodEvidence:
    start: date
    end: date
    sheet: str
    text: str
    cells: list

    def provenance(self):
        return {"sheet": self.sheet, "value_kind": "literal-string", "cells": self.cells}


def read_period(path, sheet, rows, row_indices, run_date):
    """Bind the displayed period to its literal Excel cells."""
    candidates = []
    for rn in row_indices:
        for col, value in enumerate(rows[rn]):
            parsed = report_period(value, run_date)
            if parsed:
                address = f"{get_column_letter(col + 1)}{rn + 1}"
                candidates.append((address, value.strip(), parsed))
    context = f"{sheet}!資料期間"
    if len({parsed for _, _, parsed in candidates}) != 1:
        raise ValueError(f"{context}: missing or conflicting business period")
    if len({text for _, text, _ in candidates}) != 1:
        raise ValueError(f"{context}: inconsistent displayed periods")
    formulas = load_workbook(path, read_only=True, data_only=False, keep_links=False)
    try:
        formula_sheet = formulas[sheet]
        evidence = []
        for address, text, _ in candidates:
            cell = formula_sheet[address]
            if cell.data_type == "f" or not isinstance(cell.value, str) or cell.value.strip() != text:
                raise ValueError(f"{context}: {address} is not a verified literal period")
            evidence.append({"cell": address, "formula": None, "formula_layer_value": text,
                             "cached_value": text, "display_value": text, "number_format": cell.number_format})
    finally:
        formulas.close()
    _, text, (start, end) = candidates[0]
    return PeriodEvidence(start, end, sheet, text, evidence)


def columns_for(rows, aliases, context):
    """Require a unique column for each present field, allowing repeated labels down one column."""
    result = {}
    for field, accepted in aliases.items():
        names = {header(value) for value in accepted}
        matching = {col for row in rows for col, value in enumerate(row) if header(value) in names}
        if len(matching) > 1:
            raise ValueError(f"{context}: duplicate field {field}")
        if matching:
            result[field] = matching.pop()
    return result


def identity_columns(header_rows, rows, fields, context, *, exclude=()):
    """Use named fields when present, or require unique consistent identity evidence."""
    aliases = {field: IDENTITY_HEADERS[field] for field in fields}
    columns = columns_for(header_rows, aliases, context)
    excluded = set(exclude)
    for field, matches in fields.items():
        if field in columns:
            if not any(matches(row[columns[field]]) for row in rows):
                raise ValueError(f"{context}: invalid identity field {field}")
            continue
        hits = {col: sum(matches(row[col]) for row in rows)
                for col in range(len(rows[0])) if col not in excluded} if rows else {}
        best = max(hits.values(), default=0)
        matches_at = [col for col, count in hits.items() if count == best and count > 0]
        if len(matches_at) != 1:
            raise ValueError(f"{context}: missing or ambiguous identity field {field}")
        columns[field] = matches_at[0]
    if len(set(columns.values())) != len(columns) or excluded.intersection(columns.values()):
        raise ValueError(f"{context}: overlapping identity fields")
    return columns


def complete_stores(stores, context):
    if len(stores) != len(STORE_CODES) or set(stores) != set(STORE_CODES):
        raise ValueError(f"{context}: expected nine unique North12B stores")


@dataclass
class HeaderBand:
    top: int
    sub: int
    stop: int
    groups: dict

    def metric_columns(self):
        return {col for group in self.groups.values() for col in group.values()}


def header_bands(sheet, rows, group_key, metrics, required, *, marker=None):
    """Bind subheaders inside each group, using the actual merged range if provided."""
    merged_end = {(span.min_row - 1, span.min_col - 1): span.max_col
                  for span in sheet.merged_cells.ranges if span.max_col > span.min_col}
    metric_labels = {header(alias) for accepted in metrics.values() for alias in accepted}
    bands = []
    for rn, row in enumerate(rows[:-1]):
        anchors = [(col, group_key(value)) for col, value in enumerate(row) if label(value)]
        if not any(key is not None for _, key in anchors) and not (marker and any(map(marker, row))):
            continue
        sub = next((i for i in range(rn + 1, len(rows)) if any(label(v) for v in rows[i])), None)
        if sub is None or not any(header(value) in metric_labels for value in rows[sub]):
            continue
        groups = {}
        for pos, (start, key) in enumerate(anchors):
            if key is None:
                continue
            end = merged_end.get((rn, start), anchors[pos + 1][0] if pos + 1 < len(anchors) else len(row))
            context = f"{sheet.title}!{get_column_letter(start + 1)}{rn + 1} {key}"
            cols = columns_for([rows[sub][start:end]], metrics, context)
            if not required <= cols.keys():
                raise ValueError(f"{context}: missing subheaders {sorted(required - cols.keys())}")
            if key in groups:
                raise ValueError(f"{context}: duplicate group")
            groups[key] = {field: start + col for field, col in cols.items()}
        bands.append(HeaderBand(rn, sub, len(rows), groups))
    for left, right in zip(bands, bands[1:]):
        left.stop = right.top
    return bands
