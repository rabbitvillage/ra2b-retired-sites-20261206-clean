# FR-20261206：退役網站封存公開版去敏感化

## 1. 這次改了什麼
- 移除：私人企劃書副本（`wbos-plan/` 整個資料夾）、Cloudflare API 匯出的帳號中繼資料（`rcss-backup-runner/runner-full-meta.json`、`registry-images/`）、各站重複的原始抓取檔 `*/raw-root.html`、建置產物 `shop-p/worker-script/index.js.map`、超過 1MB 的圖示 `backuplook/site/rcss-logo-v2.png`、第三方軟體截圖 `hiddify/site/shots/`。
- 替換：所有自有網域改成 `*.example.com`；`worker-settings.json` 的 D1／KV／Durable Object ID 改成 `YOUR_XXX_HERE`；備份還原腳本中的主機名稱與雲端路徑改成 `vps-host`、`VPS-Backup/`；登入帳號名稱改成 `admin`；第三方金流測試主機改成 `payment-gateway.example.com`；客戶案名改成 `demo-shop`；團隊 Trello 看板連結改成範例網址。
- `backuplook` 的手機桌面圖示改指向既有的 `rcss-logo-v3.svg`；`hiddify` 頁面刪除 4 張截圖的 `<figure>`。
- 整個 `rcss-signer/`（Polymarket 下單簽名服務的 Worker 打包程式與說明、帳號中繼資料）不公開：這個服務據舊說明仍在線上，公開會讓外人看到它的驗證與政策設計。README 與 `.env.example` 中對應的段落一併刪除。
- 新增 `.env.example`（只列綁定名稱）、`.gitignore`、`LICENSE`；README 改寫成英文為主並附繁體中文。

## 2. 為什麼要改
準備以全新歷史公開，必須移除網域、帳號 ID、信箱、主機資訊、私人文件與客戶識別。

## 3. 修改前行為
封存包含 Cloudflare 帳號中繼資料、真實網域、私人企劃書與主機路徑。

## 4. 修改後行為
封存仍保留各站靜態前端與 Worker 打包程式，可供閱讀；不含任何可識別帳號或主機的資訊。這些服務已下線，封存本來就不用於部署。
- 注意：`shop-p/worker-script/index.js` 兩個 HMAC／雜湊的區隔字串從案名改成 `demo-shop/...`，若有人拿這份打包檔重新部署，產生的通知路徑與金鑰指紋會和舊資料不同（服務已下線，不影響現況）。
- `backuplook` 固定登入帳號改為 `admin`。

## 5. 影響的檔案
README.md、.env.example、.gitignore、LICENSE、rcss-backup-runner/README.md、*/worker-settings.json、backuplook/site/index.html、backuplook/site/app.js、backuplook/worker-script/index.js、hiddify/site/index.html、kanban/site/index.html、rcss-backup-runner/worker-script/{index.js,restore-agent.sh,bootstrap-restore.sh}、shop-p/worker-script/index.js，以及上方列出的移除檔案。

## 6. 是否影響交易、下單、風控或資料判斷
不影響。全部是已退役服務的封存檔。`rcss-signer` 整個不收錄，線上的簽名服務本身沒有任何改動。
