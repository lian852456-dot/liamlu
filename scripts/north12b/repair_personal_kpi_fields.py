"""Repair missing personal KPI fields from the same verified raw workbook.

Run against an authenticated private kpicalc readback, never a public asset.
This creates a candidate only; publish through the existing authorized KPI
component workflow after verifying unchanged components and readback.
"""
import argparse
import copy
import hashlib
import json
import os
import re
from datetime import date
from pathlib import Path

from openpyxl import load_workbook
from personal_rank_contract import mask_name, number, store_key

DETAIL = "上線數KPI_個人達成率_明細"
BY_STORE = "上線數KPI_個人達成率_店點"
KEYS = (
    "TTL AQ上線點數", "AQ V+D 999 (含)以上", "AQ V+D 1399 (含)以上",
    "好速案銷售點數", "RT上線點數", "RT V+D 999 (含)以上",
    "RT V+D 1399 (含)以上", "特殊維繫用戶續約數", "配件及其他營收", "包膜與保貼營收",
)
LABELS = {"實際數": "a", "目標數": "t", "權重": "w", "進度達成率": "reportRate"}
STORES = {"酒泉", "永吉", "復興南", "杭州南", "萬大", "通化", "大稻埕", "三創", "六張犁"}


def bands(header, sub):
    result = {}
    starts = [(i, str(v).strip()) for i, v in enumerate(header) if v not in (None, "")]
    for pos, (start, key) in enumerate(starts):
        if key not in KEYS:
            continue
        end = starts[pos + 1][0] if pos + 1 < len(starts) else len(sub)
        cols = {}
        for i in range(start, end):
            label = str(sub[i] or "").replace("\n", "").strip()
            if label in LABELS:
                field = LABELS[label]
                if field in cols:
                    raise ValueError("PERSON_FIELD_DUPLICATE_SUBHEADER")
                cols[field] = i
        if key in result or set(cols) != set(LABELS.values()):
            raise ValueError("PERSON_FIELD_HEADER_MISMATCH")
        result[key] = cols
    if set(result) != set(KEYS):
        raise ValueError("PERSON_FIELD_GROUP_MISSING")
    return result


def cutoff(value):
    match = re.fullmatch(r"\s*(\d{4})/(\d{1,2})/(\d{1,2})\s*[~～至-]\s*(?:(\d{4})/)?(\d{1,2})/(\d{1,2})\s*", str(value or ""))
    if not match:
        raise ValueError("PERSON_FIELD_PERIOD_INVALID")
    y, m, d, y2, m2, d2 = match.groups()
    return date(int(y2 or y), int(m2), int(d2)).isoformat()


def metric_number(value, field):
    if field in ("w", "reportRate") and isinstance(value, str) and value.strip().endswith("%"):
        return number(value.strip()[:-1]) / 100
    return number(value)


def read_metrics(path):
    workbook = load_workbook(path, read_only=True, data_only=True, keep_links=False)
    try:
        result = {}
        sections = set()
        raw_periods = set()
        # Both formats supply the same individual KPI bands. The store-grouped
        # report has no company personal rank; never infer one from its order.
        sheet = DETAIL if DETAIL in workbook.sheetnames else BY_STORE
        rows = list(workbook[sheet].values)
        if sheet == DETAIL:
            raw_periods.add(cutoff(rows[4][3]))
            columns = bands(rows[7], rows[8])
            entries = ((store_key(r[3]), r[5], r[6], r[9], columns, r)
                       for r in rows[9:] if r[1] == "北一二B" and str(r[2] or "").startswith("DNB"))
        else:
            def grouped():
                current = None
                columns = None
                for i, row in enumerate(rows):
                    title = str(row[0] or "")
                    if title.startswith("北一二區 / 北一二B / "):
                        current = store_key(title.split("/")[-1])
                        if current not in STORES or current in sections:
                            raise ValueError("PERSON_FIELD_STORE_MISMATCH")
                        sections.add(current)
                        columns = None
                    elif current and re.match(r"^\d{4}/", title):
                        raw_periods.add(cutoff(title))
                    elif current and KEYS[0] in row:
                        columns = bands(row, rows[i + 1])
                    elif current and columns and row[0] and row[1] and isinstance(row[2], (int, float)):
                        yield current, row[0], row[1], row[2], columns, row
            entries = grouped()
        for store, employee, name, overall, columns, row in entries:
            employee = str(employee or "").strip()
            if not re.fullmatch(r"[A-Z0-9]{5,12}", employee) or employee in result or store not in STORES:
                raise ValueError("PERSON_FIELD_IDENTITY_INVALID")
            result[employee] = {"store": store, "name": mask_name(name), "overall": number(overall),
                                "metrics": {key: {field: metric_number(row[col], field) for field, col in cols.items()}
                                            for key, cols in columns.items()}}
        if len(raw_periods) != 1 or {r["store"] for r in result.values()} != STORES:
            raise ValueError("PERSON_FIELD_COVERAGE_MISMATCH")
        return {"sheet": sheet, "cutoff": raw_periods.pop(), "sha256": hashlib.sha256(Path(path).read_bytes()).hexdigest(),
                "source_file": Path(path).name, "people": result}
    finally:
        workbook.close()


def repair(protected, source):
    meta = protected.get("meta", {})
    expected_date = f'{meta.get("month")}-{str(meta.get("snapshotDay")).zfill(2)}'
    if (meta.get("sourceFile") != source["source_file"] or expected_date != source["cutoff"]
            or meta.get("sourceSha256") != source["sha256"]):
        raise ValueError("PERSON_FIELD_SAME_SOURCE_PROOF_REQUIRED")
    people = protected.get("persons", [])
    identities = [str(r.get("employee_id") or "") for r in people]
    if len(set(identities)) != len(identities) or set(identities) != set(source["people"]):
        raise ValueError("PERSON_FIELD_ROSTER_MISMATCH")
    stores = {str(s["code"]): store_key(s["name"]) for s in protected.get("stores", [])}
    if len(stores) != len(STORES) or set(stores.values()) != STORES:
        raise ValueError("PERSON_FIELD_STORE_MISMATCH")
    result = copy.deepcopy(protected)
    changes = 0
    for row in result["persons"]:
        raw = source["people"][str(row["employee_id"])]
        if (stores.get(str(row["store"])) != raw["store"] or mask_name(row["pname"]) != raw["name"]
                or number(row["official"]) != raw["overall"]):
            raise ValueError("PERSON_FIELD_ROW_MISMATCH")
        items = row.setdefault("items", {})
        for key in KEYS:
            current = items.get(key)
            if current is not None and not isinstance(current, dict):
                raise ValueError("PERSON_FIELD_VALUE_INVALID")
            expected = raw["metrics"][key]
            if current is not None and all(current.get(field) not in (None, "") or value is None
                                           for field, value in expected.items()):
                continue
            for field, value in expected.items():
                existing = (current or {}).get(field)
                if existing not in (None, ""):
                    # A different existing value is not a missing field; don't overwrite.
                    if value is not None and metric_number(existing, field) != value:
                        raise ValueError("PERSON_FIELD_EXISTING_VALUE_CONFLICT")
                elif value is not None:
                    if current is None:
                        current = items[key] = {}
                    current[field] = value
                    changes += 1
    return result, changes


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--source", type=Path, required=True)
    p.add_argument("--protected", type=Path)
    p.add_argument("--output", type=Path)
    args = p.parse_args()
    source = read_metrics(args.source)
    coverage = {key: sum(all(r["metrics"][key][f] is not None for f in ("a", "t", "reportRate"))
                         for r in source["people"].values()) for key in KEYS}
    summary = {"source": source["source_file"], "cutoff": source["cutoff"], "sheet": source["sheet"],
               "people": len(source["people"]), "coverage": coverage}
    if args.protected or args.output:
        if not args.protected or not args.output:
            p.error("--protected and --output must be supplied together")
        result, changes = repair(json.loads(args.protected.read_text()), source)
        with os.fdopen(os.open(args.output, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w", encoding="utf-8") as f:
            json.dump(result, f, ensure_ascii=False)
        summary["filled_fields"] = changes
    print(json.dumps(summary, ensure_ascii=False))


if __name__ == "__main__":
    main()
