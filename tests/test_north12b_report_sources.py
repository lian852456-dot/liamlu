"""Synthetic layout regressions. Formal reports stay out of version control."""

import sys
import tempfile
import unittest
from datetime import date
from pathlib import Path

from openpyxl import Workbook

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts/north12b"))
from award_source import read_awards
from kpi_source import BLOCK_SHEET, DETAIL_SHEET, ITEMS, PERSON_DETAIL, read_people, read_store_kpi
from report_source import DISTRICT, REGION, STORE_CODES, STORE_NAMES

RUN_DATE = date(2026, 12, 3)
PERIOD = "2026/12/01 ~ 12/02"
STORES = list(STORE_CODES)
ITEM_LABELS = {
    "Apple&Google服務及雜誌週刊開通數": "Google服務及雜誌週刊開通數",
    "AQ V+D 999 (含)以上": "AQ　V＋D ９９９（含）以上",
}


def write(ws, rn, values):
    for col, value in values.items():
        if value is not None:
            ws.cell(rn, col, value)


def kpi_value(key, index):
    actual = ITEMS.index(key) + index
    if key == "解約後NP OUT(督導績)":
        return (1, 2, 0.05, 0.5)
    return (actual, 100 + actual, 0.03, (index + ITEMS.index(key)) / 100)


def kpi_sum(key):
    rows = [kpi_value(key, index) for index in range(len(STORES))]
    if key == "解約後NP OUT(督導績)":
        return rows[0]
    actual, target = (sum(row[col] for row in rows) for col in (0, 1))
    return actual, target, 0.03, actual / target


def groups(ws, top, labels, fields, *, moved, first=14):
    # Shift the entire table and each field inside its merged group.
    width = len(fields) + (3 if moved else 0)
    order = [len(fields) - 1, *range(len(fields) - 1)] if moved else list(range(len(fields)))
    positions = {}
    start = first + (5 if moved else 0)
    for index, name in enumerate(reversed(labels) if moved else labels):
        col = start + index * (width + (1 if moved else 0))
        ws.merge_cells(start_row=top, end_row=top, start_column=col, end_column=col + width - 1)
        ws.cell(top, col, ITEM_LABELS.get(name, name))
        mapped = {role: col + offset + (2 if moved else 0) for offset, role in enumerate(order)}
        if moved:
            ws.cell(top + 1, col, "備註欄")
        write(ws, top + 1, {mapped[k]: fields[k] for k in range(len(fields))})
        positions[name] = mapped
    return positions


def measures(ws, row, positions, fn):
    for item, roles in positions.items():
        nums = fn(item)
        write(ws, row, {col: nums[metric] for metric, col in roles.items()})


def workbook_for(title):
    wb = Workbook()
    wb.active.title = title
    return wb, wb.active


def kpi_workbook(*, style="detail", moved=False, period=PERIOD):
    title = {"detail": DETAIL_SHEET, "blocks": BLOCK_SHEET, "person": PERSON_DETAIL}[style]
    wb, ws = workbook_for(title)
    first = 5 if moved else 3
    store_col, code_col, rank_col, overall_col, scope_col = (9, 5, 3, 12, 7) if moved else (3, 4, 5, 6, 1)
    write(ws, 2, {scope_col: "202612", overall_col: period})
    fields = ("實際數", "目標數", "權重", "進度\n達成率")

    def band(start, names, role):
        hdr = {overall_col: "總進度\n達成率"}
        if style != "blocks":
            hdr[rank_col] = "排名"
        if role != "district":
            hdr[store_col] = "門市名稱"
        write(ws, start, hdr)
        measures_at = groups(ws, start, names, fields, moved=moved)
        begin = start + 2
        if role == "district":
            write(ws, begin, {scope_col: DISTRICT, overall_col: 0.9, rank_col: 12 if style == "detail" else None})
            measures(ws, begin, measures_at, kpi_sum)
            return
        for offset, name in enumerate(STORES):
            row = begin + offset
            write(ws, row, {store_col: STORE_NAMES[name] if not moved else name,
                            code_col: STORE_CODES[name] if style != "blocks" else None,
                            rank_col: 30 + offset if style != "blocks" else None,
                            scope_col: DISTRICT if style != "blocks" else None,
                            overall_col: 0.7 + offset / 100})
            measures(ws, row, measures_at, lambda key: kpi_value(key, offset))
            if style == "person":
                write(ws, row, {1 if moved else 7: "店長", 2 if moved else 8: f"Z900{offset}",
                                4 if moved else 9: "王*甲"})
        if style == "blocks":
            write(ws, begin + 9, {store_col: "合計", overall_col: 0.9})
            measures(ws, begin + 9, measures_at, kpi_sum)

    if style == "detail":
        band(first, ITEMS, "district")
        band(first + 5, ITEMS, "stores")
    elif style == "person":
        band(first, ITEMS, "stores")
    else:
        write(ws, first, {scope_col: REGION, overall_col: period})
        write(ws, first + 14, {scope_col: DISTRICT, overall_col: period})
        for i, names in enumerate((ITEMS[:13], ITEMS[13:])):
            band(first + 2 + i * 5, names, "district")
            band(first + 16 + i * 15, names, "stores")
    return wb, ws


def award_workbook(kind, *, moved=False):
    title = DETAIL_SHEET if kind == "store" else "手機競賽_個人達成率"
    wb, ws = workbook_for(title)
    store, code, district, actual, projected, rank, award = (
        (9, 10, 3, 4, 8, 6, 12) if moved else (3, 4, 1, 5, 6, 7, 8)
    )
    write(ws, 2, {actual: PERIOD})

    def band(top, aggregate=False):
        write(ws, top + 1, {actual: "實際總獎金", projected: "推估獎金",
                            rank: "排名", award: "領獎與否"})
        labels = ["上線數_05_機型甲", "空機數_09_機型甲"]
        cols = groups(ws, top, labels, ("實際數", "店目標數", "推估\n達成率"), moved=moved)
        for i, key in enumerate([None] if aggregate else STORES):
            row = top + 2 + i
            write(ws, row, {district: DISTRICT, store: STORE_NAMES[key] if key else None,
                            code: STORE_CODES[key] if key else None, actual: i * 10,
                            projected: i * 50, rank: i + 20, award: "N"})
            actuals = 36 if aggregate else i
            targets = 90 if aggregate else 10
            measures(ws, row, cols, lambda name: (actuals if name.startswith("上線") else actuals * 5,
                                                   targets, 0.4))
            if kind == "person":
                write(ws, row, {1 if moved else 9: "業務代表(I)", 2 if moved else 10: f"Z900{i}",
                                5 if moved else 11: "王*乙"})
        return cols

    first = 8 if moved else 4
    if kind == "store":
        band(first, aggregate=True)
    return wb, ws, band(first + 6 if kind == "store" else first), first


class North12BReportSources(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)

    def save(self, wb, name):
        path = self.root / f"{name}.xlsx"
        wb.save(path)
        return path

    def test_store_detail_reads_moved_rows_and_split_headers(self):
        outputs = []
        for moved in (False, True):
            wb, _ = kpi_workbook(moved=moved)
            period, district, stores, rank = read_store_kpi(self.save(wb, f"detail-{moved}"), RUN_DATE)
            self.assertEqual(period.end, date(2026, 12, 2))
            self.assertEqual(rank.sheet, DETAIL_SHEET)
            outputs.append((district, stores))
        self.assertEqual(*outputs)
        self.assertEqual(outputs[0][1][0]["items"]["5G銷售數"]["a"], 0)

    def test_repeated_store_blocks_and_same_period_ranking_companion(self):
        workbook, _ = kpi_workbook(style="blocks", moved=True)
        path = self.save(workbook, "sections")
        _, district, stores, ranks = read_store_kpi(path, RUN_DATE)
        self.assertIsNone(ranks)
        self.assertIsNone(district["rank"])
        self.assertTrue(all(store["rank"] is None for store in stores))
        ranking = self.save(kpi_workbook()[0], "rank")
        _, district, stores, ranks = read_store_kpi(path, RUN_DATE, rank_source=ranking)
        self.assertEqual(ranks.sheet, DETAIL_SHEET)
        self.assertEqual(district["rank"], 12)
        self.assertEqual([store["rank"] for store in stores], list(range(30, 39)))

    def test_stale_ranking_companion_is_rejected(self):
        path = self.save(kpi_workbook(style="blocks")[0], "blocks")
        rank = self.save(kpi_workbook(period="2026/12/01 ~ 12/01")[0], "old-rank")
        with self.assertRaisesRegex(ValueError, "KPI_RANK_SOURCE_DATE_MISMATCH"):
            read_store_kpi(path, RUN_DATE, rank_source=rank)

    def test_ranking_companion_with_disagreeing_totals_is_rejected(self):
        path = self.save(kpi_workbook(style="blocks")[0], "blocks")
        wb, ws = kpi_workbook()
        ws['F10'] = 0.73
        rank = self.save(wb, "different-store-total")
        with self.assertRaisesRegex(ValueError, "KPI_RANK_SOURCE_STORE_MISMATCH"):
            read_store_kpi(path, RUN_DATE, rank_source=rank)

    def test_date_disagreement_between_repeated_sections_is_rejected(self):
        wb, ws = kpi_workbook(style="blocks")
        ws.cell(17, 6, "2026/12/01 ~ 12/01")
        with self.assertRaisesRegex(ValueError, "conflicting business period"):
            read_store_kpi(self.save(wb, "conflict"), RUN_DATE)

    def test_duplicates_and_wrong_numbers_are_rejected(self):
        for value, cell, expected in [
            ("目標數", "N9", "duplicate field"),
            ("99999", "N10", "nine-store total differs"),
            ("not numeric", "N10", "expected a number"),
            (STORE_NAMES[STORES[1]], "C10", "store name and code disagree"),
        ]:
            with self.subTest(cell=cell, value=value):
                wb, ws = kpi_workbook()
                ws[cell] = value
                with self.assertRaisesRegex(ValueError, expected):
                    read_store_kpi(self.save(wb, "invalid"), RUN_DATE)

    def test_missing_store_cannot_be_substituted_by_an_extra_row(self):
        wb, ws = kpi_workbook(style="blocks")
        ws["C22"] = STORE_NAMES[STORES[2]]
        with self.assertRaisesRegex(ValueError, "nine unique North12B stores"):
            read_store_kpi(self.save(wb, "duplicate-store"), RUN_DATE)

    def test_person_kpi_reads_unnamed_identity_fields_and_relocated_rank(self):
        wb, _ = kpi_workbook(style="person", moved=True)
        path = self.save(wb, "people")
        people = read_people(path, RUN_DATE, date(2026, 12, 2))
        self.assertEqual(len(people), 9)
        self.assertEqual(people[0]["rank"], 30)
        self.assertEqual(people[0]["employee_id"], "Z9000")
        with self.assertRaisesRegex(ValueError, "personal KPI cutoff differs"):
            read_people(path, RUN_DATE, date(2026, 12, 1))

    def test_awards_keep_activation_and_device_only_sales_distinct(self):
        for moved in (False, True):
            wb, _, _, _ = award_workbook("store", moved=moved)
            result = read_awards(self.save(wb, f"award-{moved}"), "store", RUN_DATE)
            self.assertEqual(result.models, ("機型甲",))
            self.assertEqual(len(result.records), 10)
            self.assertEqual(result.records[0]["models"]["機型甲"]["actual"], 36)
            self.assertEqual(result.records[1]["models"]["機型甲"]["actual"], 0)

    def test_awards_missing_cell_is_preserved_and_inconsistent_sum_fails(self):
        wb, ws, cols, first = award_workbook("store")
        actual = cols["上線數_05_機型甲"][0]
        ws.cell(first + 8, actual).value = None
        result = read_awards(self.save(wb, "missing"), "store", RUN_DATE)
        self.assertIsNone(result.records[1]["models"]["機型甲"]["actual"])
        ws.cell(first + 8, actual).value = 10
        with self.assertRaisesRegex(ValueError, "nine-store total differs"):
            read_awards(self.save(wb, "wrong-sum"), "store", RUN_DATE)

    def test_awards_person_rejects_duplicate_identity_and_future_date(self):
        wb, ws, _, first = award_workbook("person", moved=True)
        ws.cell(first + 3, 6).value = 0
        ws.cell(first + 4, 6).value = None
        valid = read_awards(self.save(wb, "personal-award"), "person", RUN_DATE)
        self.assertEqual(valid.records[0]["rank"], 20)
        self.assertEqual(valid.records[0]["actual_total"], 0)
        self.assertEqual(valid.records[1]["rank"], 0)
        self.assertIsNone(valid.records[2]["rank"])
        ws.cell(first + 3, 2).value = "Z9000"
        with self.assertRaisesRegex(ValueError, "duplicate award employees"):
            read_awards(self.save(wb, "duplicate-person"), "person", RUN_DATE)
        ws.cell(2, 4).value = "2026/12/01 ~ 12/04"
        with self.assertRaisesRegex(ValueError, "SOURCE_PERIOD_INVALID"):
            read_awards(self.save(wb, "future"), "person", RUN_DATE)


if __name__ == "__main__":
    unittest.main()
