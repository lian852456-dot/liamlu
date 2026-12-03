"""Read the store and personal phone competition source workbooks."""

import re
from dataclasses import dataclass
from math import isclose

from openpyxl import load_workbook

from kpi_source import DETAIL_SHEET, known_code, known_store, personal_name, scoped_row
from report_source import (
    STORE_CODES, STORE_NAMES, PeriodEvidence, columns_for, complete_stores, employee_key, header,
    header_bands, identity_columns, label, number, person_role, read_period, store_key,
)

AWARD_SHEETS = {
    "store": (DETAIL_SHEET, "手機競賽_店點達成率", "手機競賽店點達成率&空機數"),
    "person": ("手機競賽_個人達成率", "手機競賽個人上線數&空機數"),
}
AWARD_HEADER = re.compile(r"(上線數|空機數)\s*_\s*\d+\s*_\s*(\S.*)")
MODEL_METRICS = {
    "actual": ("實際數", "實際件數", "實績"),
    "target": ("目標數", "店目標數", "目標件數"),
    "rate": ("推估達成率", "推估/達成率", "店推估達成率", "店推估/達成率", "達成率"),
}
AWARD_TOTALS = {
    "actual_total": ("實際總獎金", "實際獎金"),
    "projected": ("推估原始總獎金(不含排名權重獎金)", "推估原始總獎金", "推估獎金", "預估獎金"),
    "rank": ("排名", "名次", "獎金排名"),
    "award": ("領獎與否(排名同名者未依總KPI達成率做第二排序,僅參考)", "領獎與否", "是否領獎", "領獎"),
}


@dataclass
class AwardReport:
    period: PeriodEvidence
    models: tuple
    records: list


def source_model(value, canonical):
    match = AWARD_HEADER.fullmatch(label(value))
    return (match[1], canonical(match[2])) if match else None


def award_tables(path, kind, run_date, canonical):
    book = load_workbook(path, data_only=True, keep_links=False)
    try:
        accepted = set(map(header, AWARD_SHEETS[kind]))
        candidates = []
        for sheet in book:
            rows = list(sheet.values)
            if header(sheet.title) in accepted or any(header(v) in accepted for row in rows for v in row):
                candidates.append((sheet, rows))
        if len(candidates) != 1:
            raise ValueError(f"AWARD_{kind.upper()}_LAYOUT: missing or ambiguous phone competition worksheet")
        sheet, rows = candidates[0]
        bands = header_bands(sheet, rows, lambda value: source_model(value, canonical),
                             MODEL_METRICS, set(MODEL_METRICS))
        if len(bands) != (2 if kind == "store" else 1):
            raise ValueError(f"{sheet.title}: missing or ambiguous phone competition tables")
        return read_period(path, sheet.title, rows, range(bands[0].top), run_date), rows, bands
    finally:
        book.close()


def award_period(path, kind, run_date):
    return award_tables(path, kind, run_date, header)[0]


def model_columns(band):
    # The same family commonly appears twice in a source, for service activation
    # and device-only sales. Their values are distinct even if columns move.
    return {model: fields for (kind, model), fields in band.groups.items() if kind == "上線數"}


def read_row(row, columns, models, context):
    totals = {field: number(row[columns[field]], f"{context} {field}")
              for field in ("actual_total", "projected", "rank")}
    rank = totals["rank"]
    if rank is not None and (not rank.is_integer() or rank < 0):
        raise ValueError(f"{context}: invalid award rank")
    award = label(row[columns["award"]]) or None
    if award not in {"Y", "N", None}:
        raise ValueError(f"{context}: invalid award eligibility")
    totals.update(rank=int(rank) if rank is not None else None, award=award)
    totals["models"] = {
        model: {field: number(row[col], f"{context} {model}/{field}", percentage=field == "rate")
                for field, col in fields.items()}
        for model, fields in models.items()
    }
    return totals


def read_awards(path, kind, run_date, canonical=lambda value: value):
    period, rows, bands = award_tables(path, kind, run_date, canonical)
    tables = []
    model_names = None
    for band in bands:
        models = model_columns(band)
        if not models or (model_names is not None and set(model_names) != set(models)):
            raise ValueError(f"{period.sheet}: inconsistent activation model groups")
        model_names = tuple(models)
        hdr = rows[band.top:band.sub + 1]
        columns = columns_for(hdr, AWARD_TOTALS, period.sheet)
        if set(columns) != set(AWARD_TOTALS):
            raise ValueError(f"{period.sheet}: missing award total fields")
        records = [row for row in rows[band.sub + 1:band.stop] if scoped_row(row)]
        tables.append((records, hdr, columns, models, band.metric_columns()))
    if kind == "store":
        district_table, store_table = tables
        raw, _, columns, models, _ = district_table
        if len(raw) != 1:
            raise ValueError(f"{period.sheet}: expected one district total")
        district = {"store": "北一二B整體", "code": "", **read_row(raw[0], columns, models, period.sheet)}
        stores = read_award_records(store_table, kind, period.sheet)
        for name in model_names:
            for field in ("actual", "target"):
                total = district["models"][name][field]
                values = [store["models"][name][field] for store in stores]
                if total is not None and all(v is not None for v in values) and not isclose(total, sum(values), abs_tol=1e-7):
                    raise ValueError(f"{period.sheet}: nine-store total differs for {name}/{field}")
        return AwardReport(period, model_names, [district, *stores])
    return AwardReport(period, model_names, read_award_records(tables[0], kind, period.sheet))


def read_award_records(table, kind, context):
    raw, hdr, columns, models, metric_columns = table
    fields = {"store": known_store, "code": known_code}
    if kind == "person":
        fields.update(role=person_role, employee_id=employee_key, pname=personal_name)
    ids = identity_columns(hdr, raw, fields, context, exclude=metric_columns.union(columns.values()))
    records = []
    for row in raw:
        key = store_key(row[ids["store"]])
        code = label(row[ids["code"]])
        if STORE_CODES.get(key) != code:
            raise ValueError(f"{context}: store name and code disagree")
        record = {"store": STORE_NAMES[key], "code": code, **read_row(row, columns, models, context)}
        if kind == "person":
            emp_id, title = (label(row[ids[field]]) for field in ("employee_id", "role"))
            name = str(row[ids["pname"]] or "").strip()
            if not employee_key(emp_id) or not name or not title:
                raise ValueError(f"{context}: invalid personal award identity")
            record.update(emp_id=emp_id, name=name, title=title)
        records.append(record)
    keys = [store_key(row["store"]) for row in records]
    if kind == "person":
        if len({row["emp_id"] for row in records}) != len(records):
            raise ValueError(f"{context}: duplicate award employees")
        keys = sorted(set(keys))
    complete_stores(keys, context)
    return records
