"""Read both formal store KPI layouts and the verified personal detail table."""

import re
from math import isclose

from openpyxl import load_workbook

from report_source import (
    DISTRICT, REGION, STORE_CODES, STORE_NAMES, columns_for, complete_stores, employee_key,
    header, header_bands, identity_columns, label, number, person_role, read_period,
    report_period, store_key,
)

ITEMS = [
    "5G銷售數", "HBO Max&Disney+&Prime Video銷售數", "Netflix多享組銷售數",
    "TTL AQ上線點數", "自退數", "解約後NP OUT", "解約後NP OUT(督導績)",
    "AQ V+D 999 (含)以上", "AQ V+D 1399 (含)以上", "預付卡開卡面額",
    "RT上線點數", "特殊維繫用戶續約數", "高高特維用戶續約數",
    "RT V+D 999 (含)以上", "RT V+D 1399 (含)以上", "Device專案銷售數",
    "重點Device銷售量", "好速案銷售點數", "換約淨新增金額",
    "空機、3C、物聯網及門市購營收", "配件及其他營收", "包膜與保貼營收",
    "手機保險服務點數", "MyVideo&KKBOX", "Apple&Google服務及雜誌週刊開通數",
]
ITEM_ALIASES = {"Google服務及雜誌週刊開通數": "Apple&Google服務及雜誌週刊開通數"}
SUPERVISOR_NP_OUT = "解約後NP OUT(督導績)"
DETAIL_SHEET = "上線數KPI_店點達成率_明細"
BLOCK_SHEET = "上線數KPI_達成率"
PERSON_DETAIL = "上線數KPI_個人達成率_明細"
PERSON_SECTIONS = "上線數KPI_個人達成率_店點"
METRICS = {
    "a": ("實際數", "實績", "實際件數"),
    "t": ("目標數", "目標", "目標件數"),
    "w": ("權重", "KPI權重"),
    "reportRate": ("進度達成率", "進度/達成率", "達成率"),
}
SUMMARY = {"rank": ("排名", "公司排名", "名次"),
           "official": ("總進度達成率", "總進度/達成率", "總達成率")}
ITEM_NAMES = {header(key): key for key in ITEMS}
ITEM_NAMES.update({header(alias): key for alias, key in ITEM_ALIASES.items()})
SECTION_PATTERN = re.compile(r"北一二區\s*/\s*北一二B\s*/\s*(.+)")


def empty_items():
    return {key: dict.fromkeys(METRICS) for key in ITEMS}


def close(left, right):
    return isclose(left, right, rel_tol=1e-9, abs_tol=1e-7)


def read_items(row, columns, context):
    values = {}
    for key, fields in columns.items():
        item = {role: number(row[col], f"{context} {key}/{role}", percentage=role in {"w", "reportRate"})
                for role, col in fields.items()}
        if item["w"] is not None and not 0 <= item["w"] <= 1:
            raise ValueError(f"{context} {key}: KPI weight must be between 0 and 1")
        values[key] = item
    return values


def read_summary(row, columns, context):
    if "official" not in columns:
        raise ValueError(f"{context}: missing total KPI rate column")
    official = number(row[columns["official"]], context, percentage=True)
    rank = number(row[columns["rank"]], context) if "rank" in columns else None
    if rank is not None and (rank < 1 or not rank.is_integer()):
        raise ValueError(f"{context}: invalid official KPI rank")
    return {"official": official, "rank": int(rank) if rank is not None else None}


def store_record(key):
    return {"code": STORE_CODES[key], "name": STORE_NAMES[key], "official": None,
            "rank": None, "items": empty_items()}


def require_items(groups, context, *, district=False):
    remaining = set(ITEMS) - set(groups)
    if district:
        remaining.discard(SUPERVISOR_NP_OUT)
    if remaining:
        raise ValueError(f"{context}: missing KPI item groups {sorted(remaining)}")


def scoped_row(row):
    return header(DISTRICT) in map(header, row)


def known_store(value):
    return store_key(value) in STORE_CODES


def known_code(value):
    return label(value) in STORE_CODES.values()


def source_layout(sheet, rows):
    summary_labels = set(map(header, SUMMARY["official"]))
    bands = header_bands(sheet, rows, lambda value: ITEM_NAMES.get(header(value)),
                         METRICS, set(METRICS), marker=lambda value: header(value) in summary_labels)
    if not bands:
        raise ValueError(f"{sheet.title}: no KPI header bands")
    return bands


def selected_records(rows, band):
    return [row for row in rows[band.sub + 1:band.stop] if scoped_row(row)]


def merge_record(record, row, columns, groups, context):
    summary = read_summary(row, columns, context)
    for field, value in summary.items():
        if record[field] is not None and value is not None and not close(record[field], value):
            raise ValueError(f"{context}: inconsistent repeated {field}")
        if value is not None:
            record[field] = value
    record["items"].update(read_items(row, groups, context))


def fill_supervisor_np_out(aggregate, stores):
    item = aggregate["items"][SUPERVISOR_NP_OUT]
    if item["reportRate"] is not None:
        return
    fields = ("a", "t", "reportRate")
    reported = {tuple(store["items"][SUPERVISOR_NP_OUT][field] for field in fields) for store in stores}
    if len(reported) != 1:
        return
    values = next(iter(reported))
    if all(value is not None and item[field] in (None, value) for field, value in zip(fields, values)):
        # Each store repeats this district-level metric. It is not additive.
        item.update(zip(fields, values))


def verify_additive(aggregate, stores, fields, context):
    for key in aggregate.keys() - {SUPERVISOR_NP_OUT}:
        for field in fields:
            total = aggregate[key][field]
            values = [store["items"][key][field] for store in stores]
            if total is not None and all(v is not None for v in values) and not close(total, sum(values)):
                raise ValueError(f"{context}: nine-store total differs for {key}/{field}")


def compare_records(left, right, context):
    a, b = left["official"], right["official"]
    if a is not None and b is not None and not close(a, b):
        raise ValueError(f"{context}: independent total KPI rates disagree")
    for key in ITEMS:
        for field in ("a", "t", "reportRate"):
            a, b = left["items"][key][field], right["items"][key][field]
            if a is not None and b is not None and not close(a, b):
                raise ValueError(f"{context}: independent KPI values disagree for {key}/{field}")


def read_store_detail(path, sheet, run_date):
    """Read the horizontal report, including genuine company ranks."""
    rows = list(sheet.values)
    bands = source_layout(sheet, rows)
    if len(bands) != 2:
        raise ValueError(f"{sheet.title}: expected district and store KPI tables")
    period = read_period(path, sheet.title, rows, range(bands[0].top), run_date)
    district_band, store_band = bands
    district_rows = selected_records(rows, district_band)
    if len(district_rows) != 1:
        raise ValueError(f"{sheet.title}: expected one district KPI row")
    district = {"items": empty_items(), **dict.fromkeys(SUMMARY)}
    require_items(district_band.groups, sheet.title, district=True)
    require_items(store_band.groups, sheet.title)
    summary = columns_for(rows[district_band.top:district_band.sub + 1], SUMMARY, sheet.title)
    merge_record(district, district_rows[0], summary, district_band.groups, sheet.title)

    records = selected_records(rows, store_band)
    hdr = rows[store_band.top:store_band.sub + 1]
    columns = columns_for(hdr, SUMMARY, sheet.title)
    identities = identity_columns(hdr, records, {"store": known_store, "code": known_code}, sheet.title,
                                  exclude=store_band.metric_columns().union(columns.values()))
    stores = []
    keys = []
    for row in records:
        key = store_key(row[identities["store"]])
        if STORE_CODES.get(key) != label(row[identities["code"]]):
            raise ValueError(f"{sheet.title}: store name and code disagree")
        keys.append(key)
        record = store_record(key)
        merge_record(record, row, columns, store_band.groups, f"{sheet.title}/{key}")
        stores.append(record)
    complete_stores(keys, sheet.title)
    verify_additive(district["items"], stores, ("a", "t"), sheet.title)
    fill_supervisor_np_out(district, stores)
    return period, district, stores


def read_store_blocks(path, sheet, run_date):
    """Read the report with separate, vertically repeated KPI groups."""
    rows = list(sheet.values)
    bands = source_layout(sheet, rows)
    scope_rows = {}
    for rn, row in enumerate(rows):
        values = {header(v) for v in row}
        if any(report_period(value, run_date) for value in row):
            for scope in (REGION, DISTRICT):
                if header(scope) in values:
                    if scope in scope_rows:
                        raise ValueError(f"{sheet.title}: duplicate section for {scope}")
                    scope_rows[scope] = rn
    if (set(scope_rows) != {REGION, DISTRICT} or
            not scope_rows[REGION] < bands[0].top < scope_rows[DISTRICT] < bands[-1].top):
        raise ValueError(f"{sheet.title}: district/store section periods missing")
    split = scope_rows[DISTRICT]
    period = read_period(path, sheet.title, rows, [*range(bands[0].top), split], run_date)
    district = {"items": empty_items(), **dict.fromkeys(SUMMARY)}
    stores = {key: store_record(key) for key in STORE_CODES}
    subtotal = {"items": empty_items(), **dict.fromkeys(SUMMARY)}
    seen_district, seen_stores = set(), set()
    for band in bands:
        is_district = band.top < split
        seen = seen_district if is_district else seen_stores
        if seen.intersection(band.groups):
            raise ValueError(f"{sheet.title}: repeated KPI groups in one section")
        seen.update(band.groups)
        hdr = rows[band.top:band.sub + 1]
        columns = columns_for(hdr, SUMMARY, sheet.title)
        records = rows[band.sub + 1:min(band.stop, split) if is_district else band.stop]
        if is_district:
            records = [row for row in records if scoped_row(row)]
            if len(records) != 1:
                raise ValueError(f"{sheet.title}: expected one district value row per KPI table")
            merge_record(district, records[0], columns, band.groups, sheet.title)
            continue
        name_col = identity_columns(hdr, records, {"store": known_store}, sheet.title,
                                    exclude=band.metric_columns().union(columns.values()))["store"]
        store_rows = []
        subtotals = []
        for row in records:
            key = store_key(row[name_col])
            if key in stores:
                store_rows.append((key, row))
            elif key in {"合計", "小計", "總計"}:
                subtotals.append(row)
            elif key and "official" in columns and row[columns["official"]] not in (None, ""):
                raise ValueError(f"{sheet.title}: unrecognized store in KPI table")
        complete_stores([key for key, _ in store_rows], f"{sheet.title} row {band.top + 1}")
        for key, row in store_rows:
            merge_record(stores[key], row, columns, band.groups, f"{sheet.title}/{key}")
        if len(subtotals) != 1:
            raise ValueError(f"{sheet.title}: missing or ambiguous district subtotal")
        merge_record(subtotal, subtotals[0], columns, band.groups, sheet.title)
    require_items(seen_district, sheet.title, district=True)
    require_items(seen_stores, sheet.title)
    compare_records(district, subtotal, sheet.title)
    verify_additive(subtotal["items"], list(stores.values()), ("a", "t"), sheet.title)
    fill_supervisor_np_out(district, list(stores.values()))
    return period, district, list(stores.values())


def sheets_named(book, name):
    return [ws for ws in book if header(ws.title).replace("_", "") == header(name).replace("_", "")]


def kpi_period(path, run_date):
    """Keep the date evidence from the sectioned worksheet when the workbook contains it."""
    book = load_workbook(path, data_only=True, keep_links=False)
    try:
        blocks = sheets_named(book, BLOCK_SHEET)
        if len(blocks) == 1:
            return read_store_blocks(path, blocks[0], run_date)[0]
    finally:
        book.close()
    return read_store_kpi(path, run_date)[0]


def read_store_kpi(path, run_date, *, rank_source=None):
    book = load_workbook(path, data_only=True, keep_links=False)
    try:
        detail = sheets_named(book, DETAIL_SHEET)
        blocks = sheets_named(book, BLOCK_SHEET)
        if len(detail) > 1 or len(blocks) > 1 or not (detail or blocks):
            raise ValueError("KPI_SOURCE_LAYOUT_UNSUPPORTED: missing or ambiguous formal store KPI worksheet")
        period, district, stores = (read_store_detail(path, detail[0], run_date) if detail
                                    else read_store_blocks(path, blocks[0], run_date))
        rank_period = period if detail else None
    finally:
        book.close()
    if rank_source:
        other = load_workbook(rank_source, data_only=True, keep_links=False)
        try:
            candidates = sheets_named(other, DETAIL_SHEET)
            if len(candidates) != 1:
                raise ValueError("KPI_RANK_SOURCE_LAYOUT: formal store KPI detail required")
            rank_period, rank_district, rank_stores = read_store_detail(rank_source, candidates[0], run_date)
        finally:
            other.close()
        if (rank_period.start, rank_period.end) != (period.start, period.end):
            raise ValueError("KPI_RANK_SOURCE_DATE_MISMATCH")
        compare_records(district, rank_district, "KPI_RANK_SOURCE_DISTRICT_MISMATCH")
        by_code = {row["code"]: row for row in rank_stores}
        for row in stores:
            companion = by_code[row["code"]]
            compare_records(row, companion, f"KPI_RANK_SOURCE_STORE_MISMATCH/{row['code']}")
            row["rank"] = companion["rank"]
        district["rank"] = rank_district["rank"]
    if any(row["official"] is None for row in [district, *stores]):
        raise ValueError(f"{period.sheet}: total KPI rate missing for district or store")
    return period, district, stores, rank_period


def personal_name(value):
    name = label(value)
    return (bool(name) and (any(char in name for char in ("*", "?")) or
                            (2 <= len(name) <= 5 and all("\u3400" <= char <= "\u9fff" for char in name)))
            and not (person_role(name) or known_store(name) or name == REGION))


def read_person_detail(path, sheet, run_date, *, require_cutoff=None):
    rows = list(sheet.values)
    bands = source_layout(sheet, rows)
    if len(bands) != 1:
        raise ValueError(f"{sheet.title}: expected one personal KPI table")
    band = bands[0]
    period = read_period(path, sheet.title, rows, range(band.top), run_date)
    if require_cutoff is not None and period.end != require_cutoff:
        raise ValueError(f"{sheet.title}: personal KPI cutoff differs from store KPI")
    require_items(band.groups, sheet.title)
    records = selected_records(rows, band)
    hdr = rows[band.top:band.sub + 1]
    columns = columns_for(hdr, SUMMARY, sheet.title)
    ids = identity_columns(hdr, records, {"store": known_store, "code": known_code,
                                          "role": person_role, "employee_id": employee_key,
                                          "pname": personal_name}, sheet.title,
                           exclude=band.metric_columns().union(columns.values()))
    people = []
    for row in records:
        key = store_key(row[ids["store"]])
        code, employee, role = (label(row[ids[field]]) for field in ("code", "employee_id", "role"))
        name = str(row[ids["pname"]] or "").strip()
        if STORE_CODES.get(key) != code or not employee_key(employee) or not role or not name:
            raise ValueError(f"{sheet.title}: invalid personal KPI identity")
        people.append({"store": code, "store_name": STORE_NAMES[key], "role": role,
                       "employee_id": employee, "pname": name,
                       **read_summary(row, columns, sheet.title),
                       "items": read_items(row, band.groups, sheet.title)})
    validate_people(people, sheet.title)
    return people


def validate_people(people, context):
    ids = {person["employee_id"] for person in people}
    if not people or len(ids) != len(people):
        raise ValueError(f"{context}: missing or duplicate employee identities")
    complete_stores(sorted({store_key(person["store_name"]) for person in people}), context)


def read_person_sections(path, sheet, run_date, cutoff, prior_people):
    rows = list(sheet.values)
    bands = source_layout(sheet, rows)
    prior = {p["employee_id"]: p for p in prior_people}
    people = []
    section_start = 0
    for band in bands:
        markers = [(rn, match) for rn in range(section_start, band.top) for value in rows[rn]
                   if (match := SECTION_PATTERN.fullmatch(label(value)))]
        section_start = band.sub + 1
        if not markers:
            continue
        if len(markers) != 1:
            raise ValueError(f"{sheet.title}: multiple personal store section identifiers")
        rn, match = markers[0]
        key = store_key(match[1])
        if key not in STORE_CODES:
            raise ValueError(f"{sheet.title}: unrecognized North12B store")
        require_items(band.groups, sheet.title)
        if any(report_period(value, run_date) for r in rows[rn:band.top] for value in r):
            if read_period(path, sheet.title, rows, range(rn, band.top), run_date).end != cutoff:
                raise ValueError(f"{sheet.title}: personal KPI cutoff differs from store KPI")
        records = [row for row in rows[band.sub + 1:band.stop]
                   if any(label(value) in prior for value in row)]
        hdr = rows[band.top:band.sub + 1]
        fields = {"employee_id": lambda value: label(value) in prior, "pname": personal_name}
        columns = columns_for(hdr, SUMMARY, sheet.title)
        ids = identity_columns(hdr, records, fields, sheet.title,
                               exclude=band.metric_columns().union(columns.values()))
        for row in records:
            employee, name = (label(row[ids[field]]) for field in ("employee_id", "pname"))
            original = prior[employee]
            people.append({"store": STORE_CODES[key], "store_name": STORE_NAMES[key],
                           "role": original["role"], "employee_id": employee,
                           "pname": original["pname"] if "?" in name else name,
                           **read_summary(row, columns, sheet.title),
                           "items": read_items(row, band.groups, sheet.title)})
    validate_people(people, sheet.title)
    return people


def read_people(path, run_date, cutoff, *, prior_people=None):
    book = load_workbook(path, data_only=True, keep_links=False)
    try:
        detail = sheets_named(book, PERSON_DETAIL)
        if len(detail) == 1:
            return read_person_detail(path, detail[0], run_date, require_cutoff=cutoff)
        sections = sheets_named(book, PERSON_SECTIONS)
        if not detail and len(sections) == 1 and prior_people is not None:
            return read_person_sections(path, sections[0], run_date, cutoff, prior_people)
        if not detail and prior_people is None:
            return []
        raise ValueError("KPI_PERSON_SOURCE_LAYOUT: missing or ambiguous personal KPI worksheet")
    finally:
        book.close()
