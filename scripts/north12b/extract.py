import hashlib, json, os, re, sys
from collections import Counter, defaultdict
from datetime import datetime, date
from pathlib import Path
from openpyxl import load_workbook
from openpyxl.utils.datetime import to_excel

from kpi_source import ITEMS, ITEM_ALIASES, empty_items, read_people, read_store_kpi
from report_source import DISTRICT, columns_for, label, number, store_key

ROOT = Path(os.environ.get("RUN_ROOT", Path(__file__).resolve().parent))
CUR = Path(sys.argv[1])
PREV = Path(sys.argv[2]) if len(sys.argv) > 2 and sys.argv[2] != "-" else None
PREV_KPI = Path(sys.argv[3]) if len(sys.argv) > 3 else None
OUT = ROOT
REPORT_DATE = os.environ["REPORT_DATE"]
SOURCE_FILE = os.environ["SOURCE_FILE"]
SOURCE_SHA = hashlib.sha256(CUR.read_bytes()).hexdigest()
BATCH_ID = os.environ["BATCH_ID"]

ADDON = [
    "Device專案銷售數", "重點Device銷售量", "換約淨新增金額",
    "空機、3C、物聯網及門市購營收", "配件及其他營收", "包膜與保貼營收",
    "手機保險服務點數", "MyVideo&KKBOX", "Apple&Google服務及雜誌週刊開通數",
    "HBO Max&Disney+&Prime Video銷售數", "Netflix多享組銷售數",
]

def serial(v):
    if isinstance(v, (datetime, date)):
        return to_excel(v)
    return v

def values_book(path):
    wb = load_workbook(path, read_only=True, data_only=True, keep_links=False)
    try:
        return {ws.title: {"values": [[serial(v) for v in row] for row in ws.values]}
                for ws in wb.worksheets}
    finally:
        wb.close()


def addon_score(items, previous_items=None):
    def contributions(source):
        scored, missing = [], []
        for key in ADDON:
            item = source.get(key, {})
            rate, weight = item.get("reportRate"), item.get("w")
            if rate is None or weight is None:
                missing.append(key)
            else:
                scored.append(rate * weight * 100)
        return scored, missing

    scored, missing = contributions(items)
    subtotal = round(sum(scored), 4) if scored else None
    total = subtotal if not missing else None
    previous = None
    if previous_items is not None:
        previous_scored, previous_missing = contributions(previous_items)
        if not previous_missing:
            previous = round(sum(previous_scored), 4)
    return {
        "addon": total,
        "addon_partial": subtotal if missing else None,
        "addon_count": len(scored),
        "addon_expected": len(ADDON),
        "addon_missing": missing,
        "addon_previous": previous,
        "addon_dod": round(total - previous, 4) if total is not None and previous is not None else None,
    }

run_date = date.fromisoformat(REPORT_DATE)
rank_source = os.environ.get("KPI_STORE_RANK_SOURCE") or None
previous_rank_source = os.environ.get("KPI_PREVIOUS_STORE_RANK_SOURCE") or None
core, district, cur_stores, rank_period = read_store_kpi(CUR, run_date, rank_source=rank_source)
cur_agg, cur_rank, cur_official = district["items"], district["rank"], district["official"]
period, asof = core.text, core.end.isoformat()

if PREV and PREV.is_file():
    previous_core, prev_district, prev_stores, _ = read_store_kpi(
        PREV, run_date, rank_source=previous_rank_source)
    if previous_core.end >= core.end:
        raise ValueError("KPI_PREVIOUS_SOURCE_DATE: prior cutoff must be before the current cutoff")
    prev_agg, prev_rank, prev_official = (prev_district[key] for key in ("items", "rank", "official"))
    previous_period, previous_asof = previous_core.text, previous_core.end.isoformat()
else:
    if previous_rank_source:
        raise ValueError("KPI_PREVIOUS_RANK_SOURCE_REQUIRES_PREVIOUS_WORKBOOK")
    prev_agg, prev_stores, prev_rank, prev_official = empty_items(), [], None, None
    previous_period, previous_asof = "", None

if PREV_KPI and PREV_KPI.is_file():
    prev_people = json.loads(PREV_KPI.read_text())["persons"]
elif previous_asof is not None:
    prev_people = read_people(PREV, run_date, date.fromisoformat(previous_asof))
else:
    prev_people = []
people = read_people(CUR, run_date, core.end, prior_people=prev_people)
ids = [p["employee_id"] for p in people]

cur_book = values_book(CUR)
prev_book = values_book(PREV) if previous_asof is not None else {}
json.dump(cur_book, open(OUT / f"{Path(SOURCE_FILE).stem}-source-values.json", "w"), ensure_ascii=False)

def parse_asof(text):
    text=str(text or '').strip()
    m=re.search(r'(\d{1,2})/(\d{1,2})(?!.*\d)', text)
    if not m:
        return None
    year=int(re.search(r'(20\d{2})/', text).group(1)) if re.search(r'(20\d{2})/',text) else int(REPORT_DATE[:4])
    result=f'{year}-{int(m.group(1)):02d}-{int(m.group(2)):02d}'
    return result if result <= REPORT_DATE else None
same_month=bool(previous_asof and asof[:7] == previous_asof[:7])
# A month-start export with no valid targets has no achievement baseline.
# Explicit zero achievements with positive targets remain a valid zero.
previous_baseline_valid=any(isinstance(v.get('t'),(int,float)) and v['t']>0 for v in prev_agg.values())
same_month=same_month and previous_baseline_valid
qis_values=cur_book.get('QIS店績',{}).get('values',[])
qis_period=qis_values[2][4] if len(qis_values)>2 and len(qis_values[2])>4 else None
qis_asof=parse_asof(qis_period)
ins_person_key='搭售達成率 (手機保險) _個人'
ins_values=cur_book.get(ins_person_key,{}).get('values',[])
ins_period=ins_values[2][3] if len(ins_values)>2 and len(ins_values[2])>3 else None
ins_asof=parse_asof(ins_period)
prev_ins_values=prev_book.get(ins_person_key,{}).get('values',[])
prev_ins_period=prev_ins_values[2][3] if len(prev_ins_values)>2 and len(prev_ins_values[2])>3 else None
prev_ins_asof=parse_asof(prev_ins_period)

goods = cur_book["好速案銷售點數"]["values"]
goods_columns = {
    "district": ("業務分區", "業務組織"), "store": ("Sim_Bc_Nm", "營業點名稱", "門市名稱"),
    "code": ("營業店點代碼", "門市代碼"), "item": ("KPI項目", "績效項目"),
    "day": ("統計日期", "資料日期"), "person": ("員工姓名", "同仁姓名"),
    "plan": ("業績分類",), "product": ("用戶群組",), "classification": ("群組分類",),
    "bandwidth": ("頻寬",), "points": ("業績認列", "認列點數"),
}
goods_headers = []
for row_index, row in enumerate(goods):
    if set(columns_for([row], {k: goods_columns[k] for k in ("district", "item", "points")},
                       "好速明細")) == {"district", "item", "points"}:
        goods_headers.append(row_index)
if len(goods_headers) != 1:
    raise ValueError("Goodspeed source header missing or ambiguous")
goods_header = goods_headers[0]
cols = columns_for([goods[goods_header]], goods_columns, "好速明細")
if set(cols) != set(goods_columns):
    raise ValueError("Goodspeed source fields missing")

good_rows = []
accepted_by_code = defaultdict(float)
store_code_by_name = {store_key(row["name"]): row["code"] for row in cur_stores}
excluded = []
for row in goods[goods_header + 1:]:
    if label(row[cols["district"]]) != DISTRICT:
        continue
    record = {key: row[col] for key, col in cols.items()}
    points = number(record["points"], "好速明細／業績認列")
    code = label(record["code"])
    if not code or code != store_code_by_name.get(store_key(record["store"])):
        raise ValueError("Goodspeed store name and code disagree")
    record["points"] = points
    good_rows.append(record)
    if "剔除" in label(record["item"]):
        excluded.append(points)
    elif points is None:
        raise ValueError("Goodspeed accepted row has no points")
    else:
        accepted_by_code[code] += points

company_actual = cur_agg["好速案銷售點數"]["a"]
company_target = cur_agg["好速案銷售點數"]["t"]
company_rate = cur_agg["好速案銷售點數"]["reportRate"]
for store in cur_stores:
    actual = store["items"]["好速案銷售點數"]["a"]
    if actual is not None and abs(accepted_by_code.get(store["code"], 0) - actual) > 1e-6:
        raise ValueError(f"Goodspeed reconcile failed for {store['name']}")
if company_actual is None or abs(sum(accepted_by_code.values()) - company_actual) > 1e-6:
    raise ValueError("Goodspeed district total does not reconcile with eligible details")

core_source = {"sheet": core.sheet, "period_cells": [entry["cell"] for entry in core.cells]}
rank_evidence = None
if rank_period:
    rank_path = Path(rank_source) if rank_source else CUR
    rank_evidence = {"sheet": rank_period.sheet, "source_file": rank_path.name,
                     "sha256": hashlib.sha256(rank_path.read_bytes()).hexdigest()}
excluded_points = sum(excluded) if all(points is not None for points in excluded) else None

from calendar import monthrange
asof_dt=datetime.strptime(asof,'%Y-%m-%d')
meta={"period":period,"snapshotDay":asof_dt.day,"monthDays":monthrange(asof_dt.year,asof_dt.month)[1],"month":asof_dt.strftime('%Y-%m'),"sourceFile":SOURCE_FILE,
      "sourceSha256":SOURCE_SHA,"reportDate":REPORT_DATE,"processingRunId":BATCH_ID,
      "core_source":core_source,"rank_source":rank_evidence,
      "aggregateOfficialRaw":cur_official,"aggregateOfficialCorrected":cur_official,
      "goodspeedReconciliation":{"rawTotal":company_actual,"sourceExcludedCount":len(excluded),"excludedCount":len(excluded),
      "excludedPoints":excluded_points,"validTotal":company_actual,"companyActual":company_actual,
      "companyTarget":company_target,"companyRate":company_rate,
      "rule":"公司正式好速欄位；企客、4G與BB加掛可認列；僅來源標記降轉／剔除不認列；戰報加碼另列不回灌KPI"},
      "report_run_date":REPORT_DATE,"report_date":asof,"data_as_of_date":asof,"source_file":SOURCE_FILE,"processing_run_id":BATCH_ID,
      "qis_data_as_of_date":qis_asof,"insurance_data_as_of_date":ins_asof,
      "source_item_bindings":ITEM_ALIASES,
      "component_completeness":{"qis":"ok" if any(r[2:3]==["北一二B"] for r in qis_values) else "no_data","insurance":"partial" if any(r[:1]==["北一二B"] for r in cur_book.get("搭售達成率 (手機保險)",{}).get("values",[])) else "no_data"}}
prior_by_code={s['code']:s for s in prev_stores}
current_kpi={"meta":meta,
    "items":[{"key":k,"short":k,"step":1} for k in ITEMS],
    "aggregateRates":{k:cur_agg[k]['reportRate'] for k in ITEMS},
    "stores":cur_stores,"persons":people}
previous_kpi={"meta":{"period":previous_period,"report_date":previous_asof,"month":previous_asof[:7] if previous_asof else None},"items":current_kpi['items'],"aggregateRates":{k:prev_agg[k]['reportRate'] for k in ITEMS},"stores":prev_stores,"persons":prev_people}
json.dump(current_kpi,open(OUT/f'kpicalc-{Path(SOURCE_FILE).stem}-corrected.json','w'),ensure_ascii=False)
json.dump(previous_kpi,open(OUT/f'previous-kpicalc-{PREV.stem if PREV else "unavailable"}.json','w'),ensure_ascii=False)

summary=[{"store":"北一二B整體","rank":cur_rank,"overall":cur_official,
          "rank_dod":prev_rank-cur_rank if same_month and prev_rank is not None and cur_rank is not None else None,
          "overall_dod":cur_official-prev_official if same_month and prev_official is not None and cur_official is not None else None,
          **addon_score(cur_agg, prev_agg if same_month else None)}]
for s in cur_stores:
    p = prior_by_code.get(s['code'])
    summary.append({"store":s['name'],"rank":s['rank'],"overall":s['official'],
                    "rank_dod":p['rank']-s['rank'] if same_month and p and p['rank'] is not None and s['rank'] is not None else None,
                    "overall_dod":s['official']-p['official'] if same_month and p and p['official'] is not None and s['official'] is not None else None,
                    **addon_score(s['items'], p['items'] if same_month and p else None)})
daily={"summary":summary,
       "stores":[{"store":s['name'],"items":[{"key":k,"reportRate":s['items'][k]['reportRate']} for k in ITEMS]} for s in cur_stores],
       "items":[{"key":k,"rate":cur_agg[k]['reportRate']} for k in ITEMS],
       "persons":[{"name":p['pname'],"store":p['store_name'],"employee_id":p['employee_id']} for p in people],
       "meta":{"period":period,"coreSource":core_source,"rankSource":rank_evidence,"reportDate":REPORT_DATE,"sourceFile":SOURCE_FILE,
               "qisCutoff":qis_asof,"insuranceCutoff":ins_asof,"previousInsuranceCutoff":prev_ins_asof,
               "previousCoreAsOf":previous_asof,"sameMonthDod":same_month,"previousBaselineValid":previous_baseline_valid,"dodNote":"同月且兩次都有有效來源才比較；前日無資料時暫不比較",
               "goodspeed":{"rows":good_rows,"companyActual":company_actual,"companyTarget":company_target,"companyRate":company_rate,"rule":meta["goodspeedReconciliation"]["rule"],
                            "sourceExcludedCount":len(excluded),"excludedCount":len(excluded),"excludedPoints":excluded_points}}}
from sales_metrics import build_sales_metrics
sales_book=dict(cur_book)
vk_sources=[]
for vk_path in json.loads(os.environ.get('VK_SOURCE_PATHS','[]')):
    vk_path=Path(vk_path)
    vk_sources.append({'file':vk_path.name,'sha256':hashlib.sha256(vk_path.read_bytes()).hexdigest()})
    for sheet,data in values_book(vk_path).items():
        sales_book[f'{vk_path.name}/{sheet}']=data
sales_metrics = build_sales_metrics(sales_book, cur_stores, asof)
sales_metrics['additional_sources']=vk_sources
daily['salesMetrics'] = sales_metrics
from qis_personal import extract_personal_qis
personal_qis = extract_personal_qis(CUR, current_kpi, REPORT_DATE)
daily['qisPersonal'] = personal_qis
daily['meta']['qisPersonalCutoff'] = personal_qis['cutoffDate']
json.dump(personal_qis, open(OUT/f'qis-personal-{Path(SOURCE_FILE).stem}.json','w'), ensure_ascii=False)
json.dump(daily,open(OUT/'daily-kpi-data.json','w'),ensure_ascii=False)

# Closure audit.
den=cur_book['續約率(分母)']['values']; num=cur_book['續約率(分子)']['values']
dh=den[0]; nh=num[0]
denrows=[r for r in den[1:] if r[1]=='北一二B']
numrows=[r for r in num[1:] if r[1]=='北一二B']
def keyd(r): return f"{r[6]}|{r[2]}|{r[7]}"
def keyn(r): return f"{r[6]}|{r[2]}|{r[11]}"
if any(not r[6] or not r[2] or not r[7] for r in denrows) or len({keyd(r) for r in denrows})!=len(denrows):
    raise SystemExit("closure denominator blank/duplicate canonical key")
if any(not r[6] or not r[2] or not r[11] for r in numrows) or len({keyn(r) for r in numrows})!=len(numrows):
    raise SystemExit("closure numerator blank/duplicate canonical key")
dmap={keyd(r):r for r in denrows}; nmap={keyn(r):r for r in numrows}
missing_num=[k for k in nmap if k not in dmap]
if missing_num: raise SystemExit(f"closure numerator not subset: {len(missing_num)}")
actual_dates=sorted({r[6] for r in denrows})[-3:]
if not actual_dates:
    raise SystemExit('closure source has no actual statistical date')
# Month-start sources may contain fewer than three actual dates.  Preserve the
# missing dates as nulls (rendered as 尚未有資料) instead of borrowing the
# previous month or manufacturing calendar dates.
dates=[None] * (3-len(actual_dates)) + actual_dates
store_names={s['code']:s['name'] for s in cur_stores}
order=['北一二B整體']+[s['name'] for s in cur_stores]
daily_cl=[]
for label in order:
    code=None if label=='北一二B整體' else next(k for k,v in store_names.items() if v==label)
    cells=[]
    for dt in dates:
        if dt is None:
            cells.append({"numerator":None,"denominator":None,"rate":None})
            continue
        dr=[r for r in denrows if r[6]==dt and (code is None or r[2]==code)]
        nr=[r for r in numrows if r[6]==dt and (code is None or r[2]==code)]
        dv=sum(float(r[17] or 0) for r in dr); nv=sum(float(r[19] or 0) for r in nr)
        cells.append({"numerator":nv,"denominator":dv,"rate":nv/dv if dv else None})
    dod=None if not cells[-1]['denominator'] or not cells[-2]['denominator'] else round((cells[-1]['rate']-cells[-2]['rate'])*100,10)
    daily_cl.append({"store":label,"cells":cells,"dod_pp":dod})
latest=actual_dates[-1]; latest_den=[r for r in denrows if r[6]==latest]; latest_num_keys={keyn(r) for r in numrows if r[6]==latest}
roster_by_store_name={(p['store'],p['pname']):p for p in people}
formal=Counter(); unassigned=0; anomalies=0
for r in latest_den:
    if keyd(r) in latest_num_keys: continue
    qty=int(float(r[17] or 0))
    status=str(r[9] or '').strip()
    if status in {'Y','已續約'}:
        anomalies+=qty; continue
    name=str(r[19] or '').strip(); rec=roster_by_store_name.get((str(r[2]),name))
    if rec:
        formal[(store_names.get(str(r[2]),str(r[3])),rec['pname'])]+=qty
    else:
        unassigned+=qty
formal_rows=[{"store":k[0],"name":k[1],"count":v} for k,v in sorted(formal.items())]
latest_den_total=sum(float(r[17] or 0) for r in latest_den)
latest_num_total=sum(float(r[19] or 0) for r in numrows if r[6]==latest)
gap=int(latest_den_total-latest_num_total)
formal_cases=sum(formal.values())
if formal_cases+unassigned+anomalies!=gap:
    raise SystemExit(f"closure gap mismatch {formal_cases}+{unassigned}+{anomalies}!={gap}")
fmtdate=lambda s:(datetime(1899,12,30)+__import__('datetime').timedelta(days=float(s))).date().isoformat()
closure={"dates":[fmtdate(x) if x is not None else None for x in dates],"daily":daily_cl,
         "latest":{"date":fmtdate(latest),"numerator":int(latest_num_total),"denominator":int(latest_den_total),"gap":gap,
                   "formal_staff_count":len(formal_rows),"formal_cases":formal_cases,"formal_unclosed":formal_rows,
                   "unassigned_cases":unassigned,"anomaly_cases":anomalies}}
json.dump(closure,open(OUT/f'closure-audit-{Path(SOURCE_FILE).stem}.json','w'),ensure_ascii=False)

id_hash=lambda value: hashlib.sha256(str(value).encode('utf-8')).hexdigest()[:16]
audit={"source_file":SOURCE_FILE,"source_sha256":SOURCE_SHA,"source_bytes":CUR.stat().st_size,"period":period,
       "core_as_of":asof,"qis_as_of":qis_asof,"insurance_as_of":ins_asof,"previous_insurance_as_of":prev_ins_asof,
       "previous_core_as_of":previous_asof,"same_month_dod":same_month,
       "kpi_items":len(ITEMS),"stores":len(cur_stores),"roster":len(people),
       "new_id_hashes":[id_hash(x) for x in sorted(set(ids)-{p['employee_id'] for p in prev_people})],
       "removed_id_hashes":[id_hash(x) for x in sorted({p['employee_id'] for p in prev_people}-set(ids))],"goodspeed_actual":company_actual,
       "goodspeed_target":company_target,"goodspeed_rate":company_rate,"goodspeed_source_excluded":len(excluded),
       "closure_dates":closure['dates'],"closure_latest":closure['latest']}
json.dump(audit,open(OUT/f'source-audit-{Path(SOURCE_FILE).stem}.json','w'),ensure_ascii=False,indent=2)
print(json.dumps(audit,ensure_ascii=False,indent=2))
