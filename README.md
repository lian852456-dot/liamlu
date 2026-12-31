# 北一二B 每日回報系統

單一檔案 HTML App（`index.html`），部署於 GitHub Pages。後端為 Google Apps Script（`gas/Code.gs`）＋ Google Sheets。

## 手機與舊換新優惠核對

`threec-query.html` 與 `tradein-query.html` 提供當月活動JSON與已下載報價中心HTML的本機載入。保留原線上查詢，活動折價、疊加最高額、專案價與回收價分開呈現；私有內容不提交公開站。本機參考來源另有兩家獨立選級、價差、完整料號及Mac分級、回收檢測入口與複製報價。首頁以「舊換新進度追蹤」保留門市／同仁進度與TOP3入口；首頁及 APP 統一從「查價&回收系統」進入手機與回收價查詢，不另列重複回收查價入口；進度追蹤仍獨立；正式來源預設使用三家獨立選級、價差、分頁、來源明細、檢測入口與複製報價的比較工作區，原始卡片另以 `?view=source` 保留。正式及參考來源保留各自的來源版本及異動功能；來源未提供的欄位不補猜。來源格式、日期／通路核對與測試方式見 [活動查詢說明](docs/PROMOTION_CATALOG.md)。

兩個查價頁上方的「匯出整合唯讀 HTML」都會一次下載一個 HTML，包含手機專案及舊換新回收價完整來源，門市可在同一檔案內切換兩種查價，保留第 6 版篩選與比較介面。檔案沿用 `north12-single-html/v1` 單檔 UTF-8 格式，可離線開啟，不含登入資料、遠端元件或自動更新；本機參考來源保留有效期及分級說明。兩類資料都完整載入才可匯出；任一來源切換或讀取失敗時停止匯出。產生公開顯示元件：`node scripts/build-threec-readonly-assets.mjs`。

## 每日移動里程

- `app.html` 自 2026/09 起與 `patrol.html` 共用 `patrol-question-versions.js`：App 以正式 `ptdetail` 呈現新版 25 項、每店每月 2 次且至少相隔 7 天；並以既有唯讀 `ptmileage2` 顯示本月累積公里、報銷出差日、待確認路段與最近路線。8 月以前的 33 題歷史摘要維持原規則。
- App 的「督導到店檢查」同樣依日期切版：2026/09/01 起顯示第 1–9 項，舊日期保留 18 題。上述 App 增補均沿用既有巡店短效 session，沒有新增正式寫入 action。
- `patrol.html` 的里程頁在督導驗證後，直接使用既有受保護 `ptdetail`，依目前月份、北一二B九店與每頁 100 筆完整分頁讀回；不需要貼上巡店資料、匯入 JSON，也不新增第二套 GAS API。
- 里程只從本次成功讀回的正式明細推導；載入中、token 逾時、月份／店點／分頁 contract 不一致或筆數未讀完整時一律 fail closed，不以 `rawDetails`、舊月份或空資料代替。
- 登出會清除本頁正式明細快取；reload 或重新登入後會重新讀取 `ptdetail`。預設月份沿用正式巡店頁目前月份，無值時才依 Asia/Taipei 當月決定，不再因硬編碼六月對帳基準跳回六月。
- `ptsummary` 與 `ptdetail` 共用 `patrolSummaryRowMonth_()`：有效 `row.month` 優先，否則由到店／填表時間依 Asia/Taipei 補成 canonical `YYYY-MM`。因此 8/1 起既有列不需重填，也不會因月份欄缺漏只出現在看板、不出現在里程。
- 健康檢查會比較正式巡店來源列、去重後店次與里程日；「巡店來源 > 0、里程明細 = 0」視為異常並 fail closed。畫面與 console 會留下 `MILEAGE_NO_PATROL`、`MILEAGE_SOURCE_MISSING`、`MILEAGE_DATE_PARSE_ERROR`、`MILEAGE_STORE_MAPPING_ERROR`、`MILEAGE_CLOUD_READ_ERROR`、`MILEAGE_API_ERROR`、`MILEAGE_AUTH_ERROR`、`MILEAGE_DATA_FORMAT_ERROR`、`MILEAGE_CALC_ERROR`，不再把所有情況顯示成正常 0 KM。
- 每一段路線提供公里數補登／更新欄位；輸入限制為 0.1–999 KM，更新既有距離前需再次確認。人工值只寫入既有里程 localStorage 資料層，不改巡店 Sheet、GAS、登入／Session 或原始到店紀錄。2026-08-27「台北通化→台北萬大」7.4 KM 已列為人工確認受控距離，當日「台北三創→台北通化→台北萬大」合計 11.0 KM。
- 六月受控對帳仍固定為 11 天／74.5 KM；正式雲端資料不足的三天只依既有受控基準補入，不改寫巡店 Sheet。`gas/Code.gs` 只調整既有 read-only `ptdetail` 的月份 fallback／canonical 回傳，不改寫巡店 Sheet、schema 或任何 write action。

## 稽核回報專區

- `audit-report.html` 是九店手機優先的環境清潔回報與督導逐項驗收頁；入口位於 `home.html`。
- `gas/AuditReport.gs` 使用獨立的批次、提交、照片與 append-only 時間軸模型；只在 `gas/Code.gs` 增加隔離的 `audit_*` POST dispatch，不改巡店、半月檢查、每日回報、KPI、台獎或班表資料列。
- 門市自助回報必填九店店點、實際檢查人員姓名與本人員編；員編只做格式清理與正式紀錄，不查名冊或核准裝置。`audit_start` 建立後，店點／姓名／員編不可靜默切換；後續上傳、刪除、送出、狀態與門市照片讀取均核對目前 active batch、canonical store、`submission_id + edit token`。
- 私有照片只可經 `audit_photo_read` 讀取：督導驗證既有 PT token，門市驗證自己的 submission ownership；GAS 讀取 Drive Blob 後回傳 MIME＋base64，前端只建立暫時 Blob URL並釋放，不取得 Drive URL／file ID。
- 督導可取消／重設遺失草稿或 edit token 的舊回報；舊照片與 append-only 事件保留為 `cancelled`，該店才能建立新的 submission。
- 門市填報頁在批次資訊後提供品質管理整理提醒原圖，可點擊或以鍵盤開啟單張全螢幕預覽；督導模式不顯示此圖卡。
- 九店稽核值使用既有正式 canonical ID；其中萬大為 `DNB10168`、通化為 `DNB10174`，不沿用巡店相容層的 provisional／legacy code。介面仍統一顯示「台北三創」。
- 私有照片重新載入統一走永遠回傳 Promise 的 `ensurePrivatePhoto()`；照片仍只由 `audit_photo_read` 讀成暫時 Blob URL，頁面卸載時釋放。歷史實作與 Liam iPhone UAT evidence 見 [`docs/AUDIT_REPORT_HANDOFF.md`](docs/AUDIT_REPORT_HANDOFF.md)。

## 部區管理共用讀取（第一階段候選）

`department-ops.html` 的金牌月報與店務成績使用各自獨立的記憶體讀取管理器，合併並行請求、按需載入及手動更新；同一有效登入返回時保留已載入儀表板。保存與回復仍完整讀回；未改計算公式、來源或正式部署。架構、版本相容、合成效能及待正式驗收項目見 [第一階段說明](docs/DEPARTMENT_FAST_READ_PHASE1.md) 與 [量測收據](docs/DEPARTMENT_FAST_READ_PHASE1_MEASUREMENTS.md)。

## 每日日誌檢查（本機候選）

- `home.html` 的督導專區提供 `daily-log-dashboard.html` 入口，以本機 Excel／CSV 呈現北一二B九店每日四項、每週第一至第四週及每月兩項的完成狀況。
- `home.html` 的督導專區提供 `department-ops.html`「北一二部｜部區管理」入口。月報候選版本沿用巡店短效督導驗證，登入自動載入已保存月報；更新時才在本機解密助理原檔，經差異預覽與確認後替代指定月份，保留歷史並逐值讀回。季度按員編累計、保留當月店區與缺月；Q2 已呈報資料保留，未明示確認的月份與季度標為暫定。只採全員主表淨金牌，發獎資格待確認；月報與北一二B每日接龍分開。私有儲存、契約與整合發布流程見 [月報自助更新契約](docs/DEPARTMENT_GOLD_MONTHLY.md)。此候選未代表已部署；店務頁籤由獨立模組延續。
- `home.html` 的同仁大廳提供 `gold-medal.html`「北一二B 金牌明細」入口，免登入即可查詢；後端只回傳北一二B已確認的每日接龍代稱、結算總牌數、跨日增減及增減原因／免扣，不把員編或 A／C／D 明細送到同仁頁面。每日增減與原因置於個人總牌數之前，未提供的原因會明確標示，不從數字推測。
- 已扣金牌備註使用獨立的 `gold-annotations-public.json` 公開遮罩投影，私有原始身份與核定來源保留於既有私有 Drive 資料夾。`gold-annotations-core.js` 僅接受 `annotation-only`、`alreadyApplied:true`、`applyToBalance:false` 的唯一批次；說明額不進入日結餘額、每日增減或 SPE。備註載入失敗不修改既有日結，重新整理會重新讀取兩個來源。
- 尚未到期的週／月表不列入需追蹤；點擊門市可展開長細項、填寫人及最後填寫時間。第五週與失分計算仍待規則確認。
- 候選版只在瀏覽器解析並保存目前裝置預覽，尚未建立正式日誌 API、中央寫入、readback、權限或 Pages 部署。資料契約與發布條件見 [`docs/DAILY-LOG-DASHBOARD.md`](docs/DAILY-LOG-DASHBOARD.md)。

## 北一二B 商品庫存與去化（Apple iPhone 第一階段）

- 督導專區由 `product-stock-dashboard.html` 進入；原 `phone-stock-dashboard.html` 由新版「原手機庫存／同步 APP」進入，既有資料契約及 APP 同步權限不變。
- 新版支援多檔 Excel／CSV／TSV 本機解析，Apple iPhone 機型、容量、顏色、各日各店版本，九店總覽、規格庫存、每日、日週、渠道明細與異常；不使用其他區資料或預填營運數字。後續品牌以商品辨識擴充，沿用共用聚合。
- 預設每日報表以歷日清單與單日明細雙欄查閱：點選日期不改動全域查閱區間；同日切換門市和機型規格表，單日匯出與歷日 CSV／Excel 分開。手機改上下排列；匯入與進階條件預設收合。
- 同店同日採最新啟用的來源；版本仍可停用回復，需對來源所列完整店日人工覆核，缺報不得補零，未完整的數字標為部分。區率由淨售與庫存總和計算，跨日標出快照日；待確認 NP 不計已售。不能辨識渠道就標未分渠道。
- 原始檔不離開瀏覽器。資料僅保留當次記憶體；可主動下載標準化版本 JSON 到核准私人位置後再匯入，還原須重新覆核。不新增私有 API、授權、持久雲端銷售資料或自動發布。CSV、Excel、完整 PNG 與 16:9 戰報僅由使用者下載。正式格式已進行本機樣本對帳；其他報表格式及完整性仍須逐項驗收。
- 正式格式：全機款銷售 CSV 以 SIM_Bc_Nm、統計日期、筆數及資料來源註記解析（負數保留、NP 依申請狀態分類）；INVRC101 分倉 CSV 按新品／在途／保留倉數量加總，核對列合計與末列總計，商品規格色以品名為準。未列的店日及未確認全規格範圍不補零。
- 回歸：`node --test tests/product-stock-core.test.cjs tests/phone-stock-dashboard.test.cjs`；瀏覽器測試 `tests/product-stock-ui.spec.js` 僅採合成報表，禁止正式資料寫入。

## 手機近三日銷售與庫存（本機）

- `home.html` 的督導專區提供 `phone-stock-dashboard.html`；使用者上傳銷售與庫存檔後，瀏覽器在本機解析北一二B九店資料。按「同步庫存到 APP」才會將機款、店點、庫存數送至既有私有 GAS；APP「戰情 → 庫存」以同一套核准裝置識別讀取。
- 銷售檔支援「店點、機型、銷售日期、銷售數」直列，或將各日期做成欄位的近三日分欄格式；庫存檔需「店點、機型、庫存數」，如有庫存日期會選資料截止日前最新快照。
- 去化率固定為「近三日銷售 ÷（近三日銷售＋目前庫存）」；庫存同步不包含銷售數，也不保存原始檔。網站與 APP 均需該督導員編綁定已核准裝置；前端部署後仍須更新對應的私有 GAS Web App 部署才可跨裝置同步。

## 舊換新目標進度（公開候選）

此分支的 `tradein-progress.html` 提供免登入的區、店、個人目標進度候選。公開資料由後端另外建立白名單：姓名中間隱碼、各層實績、核定目標與尚缺；不回傳員編、交易或原始檔。管理者更新仍沿用既有密碼與上傳者名單，先預覽及保存更新前檢查點，再更新本月與公開投影。2026-10 檢視目標由 `tradein-target-policy.mjs` 按使用者核定規則套用：各店重點Device ×12%逐店進位，合計159台；全員每人4台，含店長／代理。店與個人目標分開計算。2026-11 全員個人目標改為每人3台，含店長／代理店長；店與個人的達標人數、差異及匯出均納入全員；11 月區目標另定 154 台，區達成率及尚缺以 154 台計算，門市及個人目標維持既有規則。歷史月份保留原規則。交易、名冊及來源驗證仍沿用私有資料層。`tradein-brief.html` 僅供督導使用，沿用既有巡店 `ptauth` 通行碼／session；一般同仁頁面的簡報入口預設隱藏，督導可從首頁督導專區進入。頁面驗證後使用相同核對來源產出一頁可編輯PPT，含動員、全部排名、TOP機款、近五天趨勢與回收提醒。讀取、下載及列印前會重新向後端驗證，登出／到期／切到背景立即清除簡報預覽；進度與回收價仍依原公開讀取契約。簡報由瀏覽器產生，沒有新增後端產出 API，也不改公開進度的資料權限。未知月份不補零；同月成交 +1／取消 −1，跨月取消批次停止。

候選的本機驗證不代表正式部署。正式 GAS 版本、私有配置、來源及公開回讀驗收完成後才可發布。詳見 [公開進度契約](docs/TRADEIN-PUBLIC-PROGRESS.md)；原私人流程保留於 [私人月進度契約](docs/TRADEIN-PERFORMANCE.md)。

## 行進間戰報

- `home.html` 的督導專區已有 `live-battle.html` 正式入口；AQ／RT 可先在公司電腦本機選檔，不必先載入目標。第一張戰報分成 AQ、RT 兩張全國各部明細表，依原表順序呈現合計、999↑、999↑占比、小A／小R、999／1199／1399／1599／1899／2699，並將好速接在 2699 後；RT 另列提前續約，原表有 RANK 時一併保留。九店戰情保留 AQ 上線、A999、A1399、RT 上線、R999、R1399、好速七項欄位。
- 正式目標是選用加值：沿用 Approved Device 的 `private_access → kpicalc_access` 唯讀流程並要求 `profile.isTrusted=true`，以各項「月目標－正式截止累積實績」除以截止後剩餘天數、無條件進位，追加今日動態目標與目前尚缺。較昨日舊但仍屬當月的正式資料會標示落後天數後繼續計算；未來日期、跨月或五項資料不完整仍會停止冒算。
- RT 另依 5G 599 型（含）以上規則檢查 KKBOX 與 MyVideo；提前續約同樣適用，企客排除，只缺任一項也列為漏搭。明細只顯示店點、承辦人、遮罩門號／案件、資費與缺少項目。
- 原始檔不轉 base64、不呼叫上傳 action、不寫 localStorage／IndexedDB／Cookie。頁面提供安全辨識資訊，只列工作表結構、欄位名稱與資費／商品／合約代碼等業務分類值，不列姓名、門號或案件資料。
- CSV／TSV 支援 UTF-8 與 Big5／CP950；XLSX／XLS 延用 repo 既有固定 SheetJS。若店碼需正式對照，載入目標後會自動以同一個本機 File 重新辨識，不需把原始檔送出公司電腦。
- AQ／RT 若同一工作簿有全國彙總表，會保留所有部別列與完整資費帶；北一二 A／B／C／D 區域彙總仍用於北一二B對應與安全備援。只有原始明細時則依資費欄拆出各帶，並明確標示非全國資料。明細列的區域空白時，已辨識的北一二B九店會安全回填為 B。影音漏搭承辦人只保留姓名，商品型號會移除 Google、Samsung、Apple 等品牌前綴與品牌括號。
- 產生辨識預覽後，可分開下載四張 PNG：全國完整 AQ／RT／好速戰情、九店七項戰情、目前上線商品、KKBOX／MyVideo 漏搭明細。商品名稱不依品牌分色；各店設備上線數大於 0 的格子以深紫色高對比標註，督導區與九店 AQ／RT 指標大於 0 的格子以綠色標註，0 維持原底色。圖片由瀏覽器 Canvas 在本機產生並存入電腦預設下載資料夾，不新增 CDN、套件、後端上傳或個資留存。
- 歷史部署、測試與回退 evidence 見 [`docs/LIVE_BATTLE_AQRT_20260830.md`](docs/LIVE_BATTLE_AQRT_20260830.md)。

## 智慧營運中心 Phase 1A（未部署）

- `kpi-battle.html` 是 KPI 戰情的獨立入口殼層；它在同源載入 `index.html` 的既有 KPI 面板，因此沿用同一套員編／核准裝置權限、資料來源、計算與 fail-closed 行為，不建立第二套公式、API 或快取。
- `home.html` 同仁大廳以「KPI 戰情」為第一順位入口；原 `index.html` KPI 戰情與每日回報、`kpi.html`、`kpitry.html`、店務檢查連結均保留。
- Phase 1A 只完成隔離分支、本機測試與畫面比對；未合併、未部署，也不代表 Liam 已正式驗收。

## 首頁白橘改版與營運提醒（候選分支，未部署）

- 候選 PR #125 的測試限定 CI 已通過30項契約與33項 Chromium 測試；測試使用合成資料，正式登入／資料與部署另行驗證。
- `home.html`／`home.css`：四個常用入口、同頁工作分區、工具搜尋與寬版／手機排版；保留北一二部部區管理與北一二B金牌管理的獨立入口。
- `home.js`：每 5 秒一則提醒，提供前後切換、暫停與更新；鍵盤聚焦／滑鼠停留暫停，尊重減少動態效果設定。只恢復各系統既有驗證，不新增登入或權限。
- `home-reminder-model.js`：昨日業績只採 Asia/Taipei 昨日 21:00 正式 summary，明確零值才列零業績；未回報另列待更新。巡店只採受保護 `ptdashboard` 的九店／25題完整契約；每月到店日計數低於2次列0/2、1/2，大盤沿用既有奇偶月配對及第10題 ANY V。
- 提醒不寫持久快取；按更新時重新驗證與讀取，背景／返回保留已載入畫面。臺北跨日、登入變更與短效連線到期仍清除過時資訊。常用入口的 KPI／台獎／個績沿用有效登入快照；每日回報彙整在本文件內按日期與時段保留成功讀取，金牌頁返回保留結果與篩選。更新期間及暫時性失敗不清空最後有效畫面，並顯示上次讀取時間；登出與明確授權拒絕仍清除受保護資料。每日回報舊 `read` action 的伺服器端授權限制未變，首頁保留其既有 `private_access` 前置檢查。

## 功能頁籤

- `📝 填報（店長）`：門市每日回報；台獎填報欄位已更新為目前協作的 10 台機款。
- `📊 彙整大盤（督導）`：當日回報與門市彙整。
- `🕐 日期回放`：單日歷史回放，僅保留 16:00 與 21:00 正式時段。
- `👤 個人追蹤`：個人回報與追蹤牆。
- `🏆 KPI戰情`：以正式每日戰報呈現北一二B與各店KPI總達成、公司排名、A999／A1399／好速／R1399，並標示相較前一日的 DOD；各項明細固定顯示「實績／月目標／100%日目標／差異」，日目標依報表資料截至日計算。個績排名提供遮罩姓名、總達成率與排名 DOD，以及個人台獎預估／獎金排名。
- `🏅 台獎戰情`：督導獎金置頂呈現；每店顯示店長／督導預估、前三項優先補量與完整 10 機款下一獎階。補量規則先救差 1～3 台的店長 50% 門檻，其餘依可增加獎金除以所需台數排序。

兩個戰情頁籤都受保護：首次以「員編＋啟用碼」提出裝置綁定，必須由管理者核准；核准後，該員編只可在該一台手機或電腦輸入員編登入。重新核准新裝置時，舊裝置會立即失效。登入後可查看所有店點與個人 KPI／獎金資料，但所有姓名一律維持遮罩。
- `📈 區間彙整`：讀取 OneDrive 每日報表的 `上線數KPI_每日上線`，呈現 AQ／A999／好速／RT／R1399 等日動能趨勢、掛蛋與下滑提醒。
- `🏅 台獎提醒`：讀取最新 10 台機款的店點實際、目標、達成率與缺口。

## 分析資料更新

每日報表流程可用下列工作區腳本，把 OneDrive `TWM每日戰報` 的日期報表整理成網站資料；原始 Excel 不會被修改：

```bash
python3 /Users/liamlu/Downloads/liam-agent/report-automation/work/build_github_pages_data.py \
  --report-run-date YYYY-MM-DD \
  --data-cutoff-date YYYY-MM-DD
```

`report_run_date`／`mail_date` 是執行與寄信日；`data_cutoff_date` 是
`today_report_data.json` 的 `source_date_range` 最後一日。KPI／台獎網站 snapshot 的
`report_date` 與 KPI `data_as_of_date` 一律使用 `data_cutoff_date`，不得由
`MMDD.xlsx`、郵件主旨或附件檔名推導。正式發布另須顯式傳入
`REPORT_RUN_DATE_ISO` 與 `REPORT_DATA_CUTOFF_DATE`；任一缺少或不一致都 fail closed。

輸出會更新：

- `data/daily-momentum.json`
- `data/phone-awards-latest.json`

目前產生的 KPI／台獎 JSON 都保留在本機並由 `.gitignore` 排除；不得把它們放進 GitHub Pages。

## KPI／台獎私有戰情部署與每日更新

私有資料已建立在 Google Drive 的系統管理資料夾，不分享給同仁，也不提交 GitHub。Google Apps Script 透過該資料夾提供登入後的快照。

第一次啟用時：

1. 將 `gas/Code.gs` 儲存到既有 Apps Script 專案。
2. 在「專案設定 → 指令碼屬性」設定：
   - `DASHBOARD_PRIVATE_FOLDER_ID`：私有 Drive 資料夾 ID。
   - `DASHBOARD_ADMIN_SECRET`：僅區主管持有的高強度密碼；不可放在程式或聊天室。
   - `DASHBOARD_BOOTSTRAP_CODE`：首次綁定碼（目前為 `0935`）。
3. 在 Apps Script 編輯器手動執行 `setupPrivateDashboard()` 一次，授權並建立登入名冊試算表。
4. 「部署 → 管理部署作業 → 編輯 → 新版本」重新部署 Web App；執行身分選自己、存取權選任何人。這只公開驗證入口，實際資料仍會驗證員編與綁定裝置。

每天兩封 Outlook 信都寄出、且 `寄件備份` 驗證附件成功後，才可把同一批資料發布到私有 Drive：

```bash
PRIVATE_DASHBOARD_GAS_URL='既有 Apps Script Web App URL' \
PRIVATE_DASHBOARD_ADMIN_SECRET='僅存於本機安全環境的管理者密碼' \
node /Users/liamlu/Downloads/liam-agent/report-automation/work/publish_private_dashboard_snapshot.mjs
```

這個命令會重新生成遮罩後 KPI／台獎快照與登入名冊、同步到私有 Drive；任一段失敗即非 0 結束，不會改動公開 GitHub 資料。

## patrol.html 受保護工作頁籤與個資邊界

`patrol.html` 除原有巡店看板外，另有兩個使用既有 GAS／Google Sheet／私有 Drive
資料流的工作頁籤；Microsoft 365／MSAL 路線已停用：

- `每月班表`：透過 GAS `sread` 讀取班表封存，支援每日、每週、每月檢視與 Excel `.xls` 匯出。
- `半月督導檢查`：固定第 1–18 項，透過 `hread`／`hwrite` 保存檢查、缺失與改善；照片／影片由 `half_media_upload` 存入私有 Drive，Excel 保留私有附件連結。

GitHub Pages 只放介面程式，不提交員工姓名、班表、檢查紀錄或媒體原檔。**2026-07-29 起
`ptAuthorized()` 已改回真的檢查**（`ptread`／`ptwrite`／`sread`／`hread`／`hwrite` 都要
`PT_KEY` 才能通過），因為新增的導覽首頁 `home.html` 會給門市同仁用來跳轉，Liam情報站的
卡片也會被看到，免密碼不再安全。媒體 POST 仍另外由 `HalfMedia.gs` 驗證同一組 `PT_KEY`。
`PT_KEY` 真實密碼只存在 GAS 編輯器，repo 只放 `CHANGE_ME` 佔位字。

## 文件定位

Agent 工作規則只在 `AGENTS.md` 維護。`CLAUDE.md` 保存現行產品契約與技術注意事項；日期型 handoff、incident、predeploy、QA 與 `docs/COLLAB-LOG.md` 保留為歷史 evidence，不是永久工作流程。


### 手機專案／3C＋舊換新正式查詢

智慧營運中心的同仁大廳提供 `threec-query.html`。免登入、自動讀取既有資料層的正式 active 版本；手機專案分成一般方案與企業用戶專區，企業選單只列所選機款原表有報價的條件，完整資格與原始資費／合約仍可展開核對。舊換新分別顯示點子行動、FDI、愛鋒派三家回收商 S/A/B/C；來源未標等級時另列「未分級」，不代填 S。沒有正式版本時明確顯示未發布，缺價不補零。價格更新由督導使用原「資料快速上傳」選檔、解析、核對並明確確認，完成逐價正式讀回後門市重新讀取。詳見 [3C更新與查詢契約](docs/THREEC_FORMAL_UPLOAD.md)。
