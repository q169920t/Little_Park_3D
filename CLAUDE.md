# 小園長 3D — 專案說明書

家庭用的 3D 恐龍公園經營遊戲。遊戲畫面放在 **GitHub Pages**；登入、存檔等後端跑在 Google Apps Script 網頁應用程式上，用 clasp 同步（2026-12-05 搬家，見 `specs/20261205小園長_搬到GitHubPages.md`）。
後端與框架沿用「小市長 3D」（`q169920t/Little_Mayor_3D`），但兩個遊戲**完全分開**：不同的 GitHub 倉庫、Apps Script 專案、網址、雲端硬碟存檔資料夾。小園長出問題不能影響家人的小市長城市；**不得修改小市長倉庫的任何檔案**。

## 使用者
- 完全沒有程式背景，用繁體中文溝通。
- 每一步先用白話說明要做什麼、為什麼，再執行。
- 主要用 iPhone / iPad 試玩，所以手機觸控與畫面大小要優先考慮。

## 檔案
- `程式碼.js`：後端（玩家登入、邀請碼、管理員後台、存讀檔到雲端硬碟「小園長存檔」、每日備份 30 天、被換掉的進度 5 份、裝置接手）。
- `Index.html` → 依序載入 `Head.html`（樣式、HUD 外框）、`Three.html`（Three.js r158，和小市長同一份）、`Island.html`（地形、水、火山煙；也放共用小工具 `PK.util`）、`Trees.html`（樹木：使用者提供的熱帶與侏羅紀樹種原型）、`Plants.html`（把樹木和低矮植物種到島上）、`Sky.html`（時間、光影、天空）、`Perf.html`（面數與繪製次數量測，☰ 選單「面數報告」和 `tools/measure.mjs` 共用）、`Game.html`（框架：登入、存檔、選單、鏡頭、主迴圈）。
- 各檔案共用全域物件 `window.PK`（`PK.island`、`PK.trees`、`PK.plants`、`PK.sky`、`PK.util`、`PK.wind`）。
- `Trees.html` 前半段是從原型（https://claude.ai/artifact/WmxzSMPF2BuYaVvZDMb3sb ，「小市長 熱帶與侏羅紀樹種」）直接搬來的程式，只改了 three.js r128 → r158 的顏色寫法；要改樹的外觀時優先改原型那邊的參數，後半段是小園長加的「烘成遊戲網格」。
- `程式碼.js` 的 `doPost` 是 GitHub Pages 版呼叫後端的對外窗口，只開放白名單 `API_` 裡的函式。**新增給前端用的 `api…` 函式時，要同時加進 `API_`**，否則 GitHub Pages 版會收到 `NOAPI`。
- `Game.html` 的 `gs()` 兩用：在 Apps Script 裡用 `google.script.run`，在 GitHub Pages 上用 `fetch` 呼叫 `PK_CFG.api`。
- `tools/build.mjs`：把 `Index.html` 和各個 .html 接成 GitHub Pages 用的單一 `index.html`，並寫入後端網址（`PK_CFG`）。本機試：`node tools/build.mjs --src . --out _site/test --api <後端 /exec 網址> --env test`。
- `deploy.json`：GitHub Pages 正式版／測試版要連的後端網址（部署 ID 不是金鑰）。
- `appsscript.json`：專案設定（台北時區、V8、執行身分我、任何人可存取）。`.clasp.json`：clasp 對應的雲端專案，不要動。
- `tools/measure.mjs`：自動量測腳本（`node tools/measure.mjs --json 輸出檔 --shots 截圖資料夾`，也可用 `--dir` 量別的版本）；用 `.mjs` 是因為 `.claspignore` 會放行 `.js`，不能放進 Apps Script。
- `specs/`：規格檔（`.md`）與預覽檔（`.html`），**不上傳到 Apps Script**（`.claspignore` 已排除）。
- `更新紀錄.md`：每輪「這次改了什麼」的累積紀錄，最新的寫在最上面。

## 網址
- **測試網址**（GitHub Pages，`main` 推送後約 1–2 分鐘生效，不用登入 Google）：
  https://q169920t.github.io/Little_Park_3D/test/
  - 連的是「測試後端」部署（說明文字「測試後端」，網址記在 `deploy.json` 的 `testApi`），`程式碼.js` 或 `appsscript.json` 有改時由 GitHub Actions 自動更新。
- **正式網址**（家人用，GitHub Pages，內容是最新的 `v N` 標籤）：
  https://q169920t.github.io/Little_Park_3D/
  - 連的是正式部署 `AKfycbzx1kP7BejpQpWKVdHjAYWTLY0f5Xe6RoTEJ-8EoNWJkvTJG_GT7vQgzfRWiNwRad3F`。
- 舊網址（Apps Script 直接開的畫面）仍可用，當備援：
  - 舊測試網址（@HEAD，需用專用帳號登入）：https://script.google.com/macros/s/AKfycbw-yl2t3nDm3TkFlH-Tkt-uSz4FLLkrVQAlgKtx_C8/dev
  - 舊正式網址：https://script.google.com/macros/s/AKfycbzx1kP7BejpQpWKVdHjAYWTLY0f5Xe6RoTEJ-8EoNWJkvTJG_GT7vQgzfRWiNwRad3F/exec

## 專用帳號
- Apps Script 專案的擁有者是自動推送用的專用 Google 帳號（和小市長同一個）。
- 「執行身分：我」就是這個專用帳號，所以雲端硬碟「小園長存檔」資料夾建在**專用帳號的雲端硬碟**裡。

## 開發流程（每一輪）
1. 使用者在 Chat 討論新功能，產出 `specs/○○.md` 規格檔和預覽檔。
2. 使用者說「請讀 specs/○○.md，先提出計畫」：
   - 先讀規格與相關程式碼，用白話提出計畫（要改哪些地方、對家人存檔有沒有影響），**等使用者同意才動手**。
   - 實作 → `git commit`（中文說明）→ `git push`（GitHub）→ `main` 更新後 GitHub Actions 自動更新測試網址（GitHub Pages `/test/`、測試後端、舊 `/dev`）→ 給使用者測試網址。
3. 使用者用 iPhone / iPad 開測試網址試玩；有問題就修正，每次修正都 commit、push、推到測試網址。
4. 使用者說「發布正式版」時才發布，**沒有這句話絕不更新正式網址**：
   ```
   clasp push                                   # 確認雲端是最新程式碼
   clasp create-version "版本說明"               # 建立新版本，記下版本號 N
   clasp update-deployment AKfycbzx1kP7BejpQpWKVdHjAYWTLY0f5Xe6RoTEJ-8EoNWJkvTJG_GT7vQgzfRWiNwRad3F -V N -d "版本說明"
   ```
   發布後用 `clasp list-deployments` 確認正式部署指到新版本，並在 git 打標籤 `v N`（例如 `git tag v3`），再 `git push --tags`。
   最後重建 GitHub Pages 正式版：`gh workflow run pages.yml --ref main`；沒有 `gh` 就請使用者到 GitHub → Actions →「部署到 GitHub Pages」→ Run workflow。完成後打開正式網址確認。
5. 使用者要「這次改了什麼」時：寫一段白話摘要（新功能、修正、對存檔的影響、發布狀態與版本號），加到 `更新紀錄.md` 最上面並 commit，同時直接貼在回覆裡讓使用者複製回 Chat。

## 存檔規則（git）
- 每完成一項修改就 commit 一次，說明用繁體中文寫清楚改了什麼。
- 每次 commit 後都要 `git push` 上傳到 GitHub 倉庫：https://github.com/q169920t/Little_Park_3D （遠端名稱 `origin`，分支 `main`）。發布正式版打的 tag 也要 `git push --tags`。
- **倉庫是公開的**，任何人都看得到程式碼和全部歷史。上傳前一定確認沒有密碼或敏感資料（`.gitignore` 已排除憑證與家人存檔備份）；家人的名字、PIN、`RESET_PIN` 絕不能 commit。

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
- **測試網址和正式網址共用同一份玩家資料**（Script Properties + 雲端硬碟存檔；測試後端和正式後端是同一個 Apps Script 專案）。在測試網址用家人的帳號玩，會直接覆蓋家人的真實存檔。建議在測試網址只用專門的測試玩家。
- GitHub Pages 的正式版和測試版在同一個網域，瀏覽器記住的登入（`little-park-player`）和畫質設定會共用。
- 小園長的玩家名單、管理員密碼、邀請碼和小市長分開，家人要重新建立帳號。
- 管理員後台：登入畫面連點「誰要玩？」5 下，或遊戲中 ☰ 選單 →「管理員」。
- `clasp pull` 會用雲端版本覆蓋本機檔案；執行前先確認本機修改都已 commit。
- 家人忘記密碼：依 `程式碼.js` 最上方 `RESET_NAME` / `RESET_PIN` 的說明處理，用完改回空白，**不要把密碼 commit 進 git**。

## 美術規範（摘要）
- 電影感低多邊形（`flatShading`），所有物件用程式產生，不用外部模型檔。
- **樹木例外**（使用者決定）：照原型用程式畫的葉片卡貼圖和樹皮花紋（不是平面著色），近看每棵約 120 面、遠處約 60 面；9 種樹：棕櫚、筆筒樹、南洋杉、吉貝木棉、龍腦香、巨杉、智利南洋杉、巨型銀杏、鱗木。季節先固定夏天。
- 介面：科技灰 `#536B79`、建築白 `#E3E1D4`、叢林綠 `#183C2D`；警示黃 `#D5A33D`、危險紅 `#C64A36` 只用在警報。

## 效能規則（面數與繪製次數）— 每次改畫面都要遵守
小市長曾因手機發熱吃過虧，小園長從第一天就照這套規則開發。**基準裝置是 iPhone 11**（家人最舊的裝置）。

### 1. 整個畫面的上限（以「鏡頭移動中」為準，含影子重畫）
| 畫質 | 三角形 | 繪製次數（draw calls） |
|---|---|---|
| 高 | 45 萬 | 250 次 |
| 省電 | 25 萬 | 180 次 |
- 鏡頭移動時影子每格重畫，是最重的情況，所以一律用這個情況量。超過上限 80% 算警戒，要先提出減量辦法再往上加東西。
- 2026-12-04 減量前實測（只有地形＋植物，拉近森林）：約 19 萬三角形、約 260 次繪製（超標，主因是植物）；減量後約 19 萬、62 次。詳見 `更新紀錄.md`。
- 量測以 `PK.budget`（`Island.html`）的數字為準；`PK.perf.measure` 一類一類單獨畫並強制重畫影子，所以數字是影子重畫那一格的實際值。

### 2. 繪製次數分配（高畫質，含影子；省電照比例縮減）
| 類別 | 上限 |
|---|---|
| 地形、水、天空 | 40 |
| 植物 | 80 |
| 恐龍 | 40 |
| 建築 | 50 |
| 遊客與交通 | 20 |
| 特效與介面 | 20 |

### 3. 單件物件面數預算（近／中／遠三級）
| 物件 | 近 | 中 | 遠 |
|---|---|---|---|
| 小型恐龍（迅猛龍） | 1,500 | 600 | 150 |
| 大型恐龍（三角龍、副櫛龍） | 3,000 | 1,200 | 300 |
| 巨型恐龍（腕龍） | 4,000 | 1,600 | 400 |
| 遊客、員工 | 300 | 80 | 不畫或一個點 |
| 一般建築 | 2,000 | 800 | 200 |
| 地標建築（遊客中心等） | 6,000 | 2,500 | 500 |
| 交通工具 | 800 | 300 | 80 |
| 樹 | 120 | 60 | 20 |
| 灌木、草叢 | 40 | 15 | 不畫 |

### 4. 寫程式的硬規則
- 每種新物件都要有近、中、遠三級；距離門檻統一放在同一個地方設定，不能各自訂。
- 同一種東西用 InstancedMesh（或合併網格）一次畫完，不得一個一個分開畫。
- **每隻恐龍最多 3 次繪製**：頭、腳、頸盾等要合進同一個可彎曲的骨架網格。`specs/` 裡的三角龍預覽是 60 多個零件拼的示範，**不得照搬結構**。
- 影子只給近處的大物件：草、小石頭、遊客永遠不投影；中、遠級的植物、恐龍、建築不投影。
- 鏡頭外的物件不跑動畫；遠處恐龍每 3 格才更新骨架，行為判斷也降頻。
- 同時以「近」級顯示的上限：恐龍 8 隻、遊客 40 位，超過的自動用中級。
- 手機鎖 30 fps；解析度高畫質最多 1.4 倍、省電 1 倍。
- 省電模式必須**同時減少三角形和繪製次數**，不能只減面數。
- 不做自動降溫（使用者決定）。

### 5. 檢查方式（超標只警告，由使用者決定）
- 每份新物件的規格都要寫「面數預算」；提計畫時回報預估的三角形與繪製次數。
- 測試網址 ☰ 選單有「面數報告」：依類別列出三角形與繪製次數（含影子），超過分配的顯示紅字。
- 單件物件超過預算時，在瀏覽器主控台跳警告。
- **固定量測**：iPhone 11 大小畫面（414×896、解析度 2 倍），高畫質與省電各量「全島總覽、中距離、拉近森林、低角度近看」四個角度，以鏡頭移動中（影子重畫）為準。每次改到畫面的修改都要量，數字寫進 `更新紀錄.md` 與 commit 說明。
- 超標時照常可以合併，但要在回覆中清楚標示超標項目、超多少、建議怎麼減。

## 自動推送（GitHub Actions）
- `.github/workflows/deploy-gas.yml`：`main` 分支有更新（或在 GitHub 手動執行）時，自動用專用帳號 `clasp push --force` 到舊測試網址；並維護「測試後端」部署（沒有就建立；後端檔案有改才建新版本，避免用掉 Apps Script 的版本數）。執行摘要會顯示測試後端網址，和 `deploy.json` 不同時會警告。正式網址不受影響。
- `.github/workflows/pages.yml`：`main` 更新（或手動執行）時打包並部署 GitHub Pages：`/test/` 用 main 最新程式＋測試後端，根網址用最新 `v N` 標籤＋正式後端（標籤要是搬家後的版本，否則顯示「正式版尚未發布」）。不用任何金鑰。
  - 不用標籤觸發，因為 GitHub Pages 的部署環境預設只允許 `main`；發布後要在 main 上手動執行一次。
- clasp 版本固定 **3.4.1**（本機與自動推送一致）。
- 登入資料存在 GitHub 倉庫 Environment `gas-dev` 的 secret `CLASPRC_JSON`，只有 `main` 分支可用。

## 資安規則
- 修改 `.github/workflows` 內的檔案前，必須先向使用者說明要改什麼、為什麼，**經使用者明確同意才能改**（2026-12-05 搬到 GitHub Pages 時已同意一次，只限那次）。
- 不得讀取或輸出任何金鑰。
