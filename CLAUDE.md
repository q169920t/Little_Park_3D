# 小園長 3D — 專案說明書

家庭用的 3D 恐龍公園經營遊戲，跑在 Google Apps Script 網頁應用程式上，用 clasp 同步。
後端與框架沿用「小市長 3D」（`q169920t/Little_Mayor_3D`），但兩個遊戲**完全分開**：不同的 GitHub 倉庫、Apps Script 專案、網址、雲端硬碟存檔資料夾。小園長出問題不能影響家人的小市長城市；**不得修改小市長倉庫的任何檔案**。

## 使用者
- 完全沒有程式背景，用繁體中文溝通。
- 每一步先用白話說明要做什麼、為什麼，再執行。
- 主要用 iPhone / iPad 試玩，所以手機觸控與畫面大小要優先考慮。

## 檔案
- `程式碼.js`：後端（玩家登入、邀請碼、管理員後台、存讀檔到雲端硬碟「小園長存檔」、每日備份 30 天、被換掉的進度 5 份、裝置接手）。
- `Index.html` → 依序載入 `Head.html`（樣式、HUD 外框）、`Three.html`（Three.js r158，和小市長同一份）、`Island.html`（地形、水、火山煙；也放共用小工具 `PK.util`）、`Trees.html`（樹木：使用者提供的熱帶與侏羅紀樹種原型）、`Plants.html`（把樹木和低矮植物種到島上）、`Sky.html`（時間、光影、天空）、`Game.html`（框架：登入、存檔、選單、鏡頭、主迴圈）。
- 各檔案共用全域物件 `window.PK`（`PK.island`、`PK.trees`、`PK.plants`、`PK.sky`、`PK.util`、`PK.wind`）。
- `Trees.html` 前半段是從原型（https://claude.ai/artifact/WmxzSMPF2BuYaVvZDMb3sb ，「小市長 熱帶與侏羅紀樹種」）直接搬來的程式，只改了 three.js r128 → r158 的顏色寫法；要改樹的外觀時優先改原型那邊的參數，後半段是小園長加的「烘成遊戲網格」。
- `appsscript.json`：專案設定（台北時區、V8、執行身分我、任何人可存取）。`.clasp.json`：clasp 對應的雲端專案，不要動。
- `specs/`：規格檔（`.md`）與預覽檔（`.html`），**不上傳到 Apps Script**（`.claspignore` 已排除）。
- `更新紀錄.md`：每輪「這次改了什麼」的累積紀錄，最新的寫在最上面。

## 網址
- **測試網址**（@HEAD，推送後立即生效，需用專案擁有者＝專用帳號登入才能開）：
  https://script.google.com/macros/s/AKfycbw-yl2t3nDm3TkFlH-Tkt-uSz4FLLkrVQAlgKtx_C8/dev
- **正式網址**（家人用，部署 ID `AKfycbzx1kP7BejpQpWKVdHjAYWTLY0f5Xe6RoTEJ-8EoNWJkvTJG_GT7vQgzfRWiNwRad3F`）：
  https://script.google.com/macros/s/AKfycbzx1kP7BejpQpWKVdHjAYWTLY0f5Xe6RoTEJ-8EoNWJkvTJG_GT7vQgzfRWiNwRad3F/exec

## 專用帳號
- Apps Script 專案的擁有者是自動推送用的專用 Google 帳號（和小市長同一個）。
- 「執行身分：我」就是這個專用帳號，所以雲端硬碟「小園長存檔」資料夾建在**專用帳號的雲端硬碟**裡。

## 開發流程（每一輪）
1. 使用者在 Chat 討論新功能，產出 `specs/○○.md` 規格檔和預覽檔。
2. 使用者說「請讀 specs/○○.md，先提出計畫」：
   - 先讀規格與相關程式碼，用白話提出計畫（要改哪些地方、對家人存檔有沒有影響），**等使用者同意才動手**。
   - 實作 → `git commit`（中文說明）→ `git push`（GitHub）→ 推到測試網址（`main` 更新後 GitHub Actions 自動 `clasp push`，或本機 `clasp push`）→ 給使用者測試網址。
3. 使用者用 iPhone / iPad 開測試網址試玩；有問題就修正，每次修正都 commit、push、推到測試網址。
4. 使用者說「發布正式版」時才發布，**沒有這句話絕不更新正式網址**：
   ```
   clasp push                                   # 確認雲端是最新程式碼
   clasp create-version "版本說明"               # 建立新版本，記下版本號 N
   clasp update-deployment AKfycbzx1kP7BejpQpWKVdHjAYWTLY0f5Xe6RoTEJ-8EoNWJkvTJG_GT7vQgzfRWiNwRad3F -V N -d "版本說明"
   ```
   發布後用 `clasp list-deployments` 確認正式部署指到新版本，並在 git 打標籤 `v N`（例如 `git tag v3`），再 `git push --tags`。
5. 使用者要「這次改了什麼」時：寫一段白話摘要（新功能、修正、對存檔的影響、發布狀態與版本號），加到 `更新紀錄.md` 最上面並 commit，同時直接貼在回覆裡讓使用者複製回 Chat。

## 存檔規則（git）
- 每完成一項修改就 commit 一次，說明用繁體中文寫清楚改了什麼。
- 每次 commit 後都要 `git push` 上傳到 GitHub 私人倉庫：https://github.com/q169920t/Little_Park_3D （遠端名稱 `origin`，分支 `main`）。發布正式版打的 tag 也要 `git push --tags`。
- 上傳前確認沒有密碼或敏感資料（`.gitignore` 已排除憑證與家人存檔備份）。

## 遊戲存檔格式（`apiSave` 收到的 JSON）
```js
{ ver: 1, seed: 123456, day: 1, time: 480, money: 0, park: {}, meta: {} }
```
- `ver`：存檔版本。**改格式時 `SAVE_VER` +1，並在 `Game.html` 的 `UPGRADES` 加一段升級**，`migrate()` 讀檔時會一路升到最新版，舊存檔一定讀得到。計畫中必須特別說明格式改動。
- `seed`：島的亂數種子，新玩家建立時隨機產生，之後固定。地形完全由 seed 決定，存檔不存地形本身。
- `time`：一天中的第幾分鐘（0–1439）。關掉遊戲就暫停，不做離線累積。
- 存檔比程式還新（舊網頁讀到新存檔）時不讀也不存，請玩家重新整理。
- 後端 `parseSave_` 只檢查有 `ver`、`park`。
- **島的生成方式（`Island.html`、`Plants.html` 依 seed 擺放的部分）在家人開始玩之後要凍結**：之後要改，必須讓舊玩家的島保持原樣（例如在存檔記生成版本號，舊島用舊算法），計畫中要特別說明。

## 重要注意事項
- **測試網址和正式網址共用同一份玩家資料**（Script Properties + 雲端硬碟存檔）。在測試網址用家人的帳號玩，會直接覆蓋家人的真實存檔。建議在測試網址只用專門的測試玩家。
- 小園長的玩家名單、管理員密碼、邀請碼和小市長分開，家人要重新建立帳號。
- 管理員後台：登入畫面連點「誰要玩？」5 下，或遊戲中 ☰ 選單 →「管理員」。
- `clasp pull` 會用雲端版本覆蓋本機檔案；執行前先確認本機修改都已 commit。
- 家人忘記密碼：依 `程式碼.js` 最上方 `RESET_NAME` / `RESET_PIN` 的說明處理，用完改回空白，**不要把密碼 commit 進 git**。

## 美術規範（摘要）
- 電影感低多邊形（`flatShading`），所有物件用程式產生，不用外部模型檔。
- **樹木例外**（使用者決定）：照原型用程式畫的葉片卡貼圖和樹皮花紋（不是平面著色），近看每棵約 120 面、遠處約 60 面；9 種樹：棕櫚、筆筒樹、南洋杉、吉貝木棉、龍腦香、巨杉、智利南洋杉、巨型銀杏、鱗木。季節先固定夏天。
- 介面：科技灰 `#536B79`、建築白 `#E3E1D4`、叢林綠 `#183C2D`；警示黃 `#D5A33D`、危險紅 `#C64A36` 只用在警報。

## 自動推送（GitHub Actions）
- `.github/workflows/deploy-gas.yml`：`main` 分支有更新（或在 GitHub 手動執行）時，自動用專用帳號 `clasp push --force` 到測試網址。正式網址不受影響。
- clasp 版本固定 **3.4.1**（本機與自動推送一致）。
- 登入資料存在 GitHub 倉庫 Environment `gas-dev` 的 secret `CLASPRC_JSON`，只有 `main` 分支可用。

## 資安規則
- 不得修改 `.github/workflows` 內的檔案。
- 不得讀取或輸出任何金鑰。
