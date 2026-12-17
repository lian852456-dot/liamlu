import copy
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts/north12b"))
from repair_personal_kpi_fields import KEYS, STORES, bands, repair


class FieldRepair(unittest.TestCase):
    def setUp(self):
        names = sorted(STORES)
        self.source = {"source_file": "1217.xlsx", "cutoff": "2026-12-16", "sha256": "a"*64, "people": {}}
        self.base = {"meta": {"sourceFile": "1217.xlsx", "month": "2026-12", "snapshotDay": 16, "sourceSha256": "a"*64},
                     "stores": [], "persons": []}
        for i, name in enumerate(names):
            eid = f"TEST{i:03}"
            metrics = {k: {"a": 0, "t": 20, "w": 0.1, "reportRate": 0} for k in KEYS}
            self.source["people"][eid] = {"store": name, "name": "測*員", "overall": 0.9, "metrics": metrics}
            self.base["stores"].append({"code": str(i), "name": "台北"+name})
            self.base["persons"].append({"employee_id": eid, "store": str(i), "pname": "測*員", "official": 0.9,
                                          "items": {k: copy.deepcopy(v) for k, v in metrics.items() if k != "RT上線點數"}})

    def test_missing_metrics_only_and_zeros(self):
        before = copy.deepcopy(self.base)
        result, changes = repair(self.base, self.source)
        self.assertEqual(changes, 36)
        for row in result["persons"]:
            self.assertEqual(row["items"].pop("RT上線點數"), {"a": 0, "t": 20, "w": 0.1, "reportRate": 0})
        self.assertEqual(result, before)
        self.assertEqual(self.base, before)

    def test_hash_or_identity_mismatch_fails(self):
        for field in ["sourceSha256", "sourceFile", "snapshotDay"]:
            data = copy.deepcopy(self.base)
            data["meta"][field] = "wrong"
            with self.assertRaises(ValueError):
                repair(data, self.source)
        data = copy.deepcopy(self.base)
        data["persons"].pop()
        with self.assertRaises(ValueError):
            repair(data, self.source)

    def test_conflicting_partial_metric_fails_closed(self):
        self.base["persons"][0]["items"]["RT上線點數"] = {"a": 10}
        with self.assertRaisesRegex(ValueError, "CONFLICT"):
            repair(self.base, self.source)

    def test_exact_metric_headers_not_adjacent_rt_count(self):
        header, sub = [], []
        for key in [*KEYS, "RT上線數"]:
            header.extend([key, None, None, None])
            sub.extend(["實際數", "目標數", "權重", "進度\n達成率"])
        self.assertEqual(set(bands(header, sub)), set(KEYS))
        self.assertNotEqual(bands(header, sub)["RT上線點數"]["a"], len(header)-4)


if __name__ == "__main__":
    unittest.main()
