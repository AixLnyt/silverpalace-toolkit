# 破幕紀錄分析（網站）

網址：<https://sp-gacha.aixlnyt.workers.dev>

匯入匯出工具產生的 JSON，查看各卡池抽數與五星歷史。React + TypeScript + Tailwind CSS，後端為 Cloudflare Workers（Hono）與 D1。只儲存 Discord ID 與抽卡紀錄，不需要 ticket 或 token。

## 使用方式

1. 用 Discord 登入，進入帳號總覽。
2. 按「匯入 JSON」選匯出工具產生的檔案。重複匯入時只新增沒有的紀錄。
3. 總覽以卡片列出每個 UID 的總抽數、五星數與最後一抽日期，點卡片進入分析頁。
4. 分析頁有整體統計、依卡池分頁的五星紀錄與已墊抽數，以及限定五星檔期。頁面底部可刪除該 UID 的資料。

保底：限時劇目 100 抽（限定五星）、首演劇目 50 抽、其他卡池 80 抽。限時劇目與限時獨白的限定保底只在抽到限定五星時重算，歪到常駐五星不會重算。

網站的隱私說明在 `public/privacy.html`，收集的資料有變動時要一起更新。

限定五星檔期寫在 `src/game.tsx` 的 `BANNERS`，需手動更新。

## 部署

1. 到 [Discord Developer Portal](https://discord.com/developers/applications) 建立 Application（只用登入功能，不用建立 Bot）。
2. 在本資料夾執行 `npm install`、`npx wrangler login`、`npx wrangler d1 create sp-gacha`，把得到的 `database_id` 填進 `wrangler.toml`。
3. `npm run db:remote` 建立資料表。
4. 分別執行 `npx wrangler secret put DISCORD_CLIENT_ID`、`DISCORD_CLIENT_SECRET`、`SESSION_SECRET`（最後一個填一長串亂數）。
5. `npm run deploy`，再到 Discord 的 OAuth2 → Redirects 加上 `https://你的網址/api/callback`。

## 本機開發

把上述三個變數寫進 `.dev.vars`，Redirects 加上 `http://localhost:8787/api/callback`，執行 `npm run db:local` 後 `npm run dev`。
