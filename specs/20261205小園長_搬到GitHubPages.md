# 小園長：遊戲畫面搬到 GitHub Pages（2026-12-05）

## 決定（使用者已同意）
- 遊戲畫面（前端）放 GitHub Pages；Google Apps Script 留下來當後端（登入、邀請碼、管理員、雲端硬碟存檔、備份）。
- 倉庫改成**公開**（免費）。公開前已掃過全部 16 個 commit：沒有密碼、PIN 或金鑰。
- 同意修改 `.github/workflows`（只限這次搬家需要的部分）。
- 正式網址：`https://q169920t.github.io/Little_Park_3D/`；測試網址：同一個網址後面加 `test/`。
- 遊戲還沒給家人玩，現有存檔都是測試資料，所以不需要家人搬家流程。

## 做法
1. **後端對外窗口**：`程式碼.js` 加 `doPost`，只開放原本前端就在用的 18 個 `api…` 函式（白名單），回傳 JSON。原本的 `doGet`（舊網址）不變。
   - 這 18 個函式原本就能被任何拿到網址的人呼叫（`google.script.run`），所以沒有多開放任何東西；登入一樣靠 PIN 與 token。
2. **前端兩用**：`Game.html` 的 `gs()` 在 Apps Script 裡照舊用 `google.script.run`；在 GitHub Pages 上改用網路呼叫（`fetch` 到後端 `/exec`）。全遊戲只有這一個地方要改。
3. **打包**：`tools/build.mjs` 照 `Index.html` 的順序把 Head、Three、Island、Trees、Plants、Sky、Game 組成一個 `index.html`，並寫入這份網頁要連哪個後端。原始檔不拆、不改結構。
4. **兩個後端部署（同一個 Apps Script 專案，玩家資料共用）**：
   - 正式後端：原本的正式部署 `AKfycbzx…`，照舊只在「發布正式版」時更新。
   - 測試後端：新的部署，說明文字固定為「測試後端」。`main` 更新且 `程式碼.js` 或 `appsscript.json` 有改時，GitHub Actions 自動把它更新到最新版本。只有後端有改才更新，避免用掉 Apps Script 的版本數。
   - 原本的 `/dev` 測試網址要登入專用帳號才能開，從 GitHub Pages 呼叫不到，所以才需要測試後端。
5. **GitHub Pages 自動部署**（`.github/workflows/pages.yml`）：
   - `main` 有更新 → 重建 `/test/`（最新程式＋測試後端）。
   - 推上 `v N` 標籤（發布正式版）→ 重建根網址（該版本的程式＋正式後端）。
   - 還沒有支援 GitHub Pages 的正式版時，根網址顯示「正式版尚未發布」。
6. 兩個後端的網址記在 `deploy.json`（不是金鑰，可以公開）。

## 使用者要手動做的事
1. GitHub 倉庫 Settings → General → 最下面 Danger Zone → Change visibility → Public。
2. Settings → Pages → Source 選「GitHub Actions」。
3. 第一次自動推送跑完後，測試後端的部署 ID 會出現在 Actions 的摘要頁；由 Claude 填進 `deploy.json`。

## 對存檔的影響
- 存檔格式不變（`SAVE_VER` 不變），島的生成方式不變。
- 新網址第一次要重新選玩家、輸入 PIN（瀏覽器記住的登入資料不會跨網址）。
- 測試與正式仍共用同一份玩家資料，測試時只用測試玩家。

## 不在這次範圍
- 加到主畫面的 App 圖示、離線遊玩（之後另開一輪）。
- 繪製次數超標（約 350 次，上限 250 次）要另外從植物處理，搬家不會改善這點。
