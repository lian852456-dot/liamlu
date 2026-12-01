# 在 liam-agent 更新北一二B 小城

這個發布包用於保有正式存檔的 Mac。在該主機解開發布包，進入含有 `apply.mjs`、`promote.mjs`、`manifest.json` 與 `gameplay.patch` 的資料夾。使用原服務的 Node.js（需支援 `node:sqlite` 的 `backup`）及 Git。本版測試使用 Node.js 24。

將 `CITY_LIVE` 設為執行中小城的程式目錄。可由該服務的 `backend-main.mjs` 路徑確認，目錄內有 `stable-manifest.json` 與 `.private-runtime/config.json`。

```sh
node ./apply.mjs --live "$CITY_LIVE" --check
node ./apply.mjs --live "$CITY_LIVE" --stage "$PWD/../city-gameplay-staged"
node ./promote.mjs --live "$CITY_LIVE" --stage "$PWD/../city-gameplay-staged" --bundle "$PWD" --apply
```

前兩步核對每個修改檔的新舊 SHA-256 與 JavaScript 語法，並產生待切換的程式。暫存目錄必須尚未建立。若顯示 `Live source differs`，訊息中的檔案與 11 月已發布的版本不同，應先整合該機上的變更。

第三步只在原 Mac 正式執行。程式會確認後端程序、監管程序與既有 HTTP 服務，保留原程式及資產清單，進入維護並停止寫入，再備份目前世界、舊世界及拳擊資料庫。切換後會等待原監管程序重啟後端，讀取本機的 `/api/access`，並逐一核對此次更動的公開資產。讀回失敗時會嘗試復原程式並驗證舊版本。若無法確認程序身分或寫入狀態，請依錯誤中指定的備份目錄與 `RECOVERY.txt` 檢查。

看到 `status: promoted` 代表主機端驗證完成。資產清單中的 `gameplayRelease.release` 是本次玩法版本。最後請從同仁平常使用的固定入口確認可進城，並以測試角色開啟寵物店及 AI 拳台，驗證對外通道。
