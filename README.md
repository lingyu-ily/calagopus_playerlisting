# Player Listing — Calagopus 1.2.1+

`ily.gfs.playerlisting` 1.0.2 是 Calagopus 原生 Rust／Axum + React／Mantine 擴充，依照 Euphoria Development 的 Pterodactyl／Blueprint Player Listing 1.6.0 功能重寫。原始 Pterodactyl 插件未修改。

1.0.2 將在線玩家數移至控制台右側的小型資訊卡，接在硬碟與網路資訊之後；下方不再顯示重複的大型圖表卡片。1.0.1 的 camelCase 欄位兼容與未設定 Egg 防查詢行為保持不變。

## 功能

- 依 Egg 對應 Euphoria Game API 支援的遊戲，顯示在線玩家、玩家上限與查詢延遲。
- 在伺服器 `/players` 頁面顯示玩家詳細資料，並在 Console 加入在線人數卡片。
- 每位使用者可為每台伺服器設定自訂 IP／網域、查詢連接埠及遊戲；設定會同步至 Calagopus 帳號。
- Minecraft 顯示玩家 UUID 與 Crafatar 頭像；缺少 UUID 時透過 PlayerDB 補查。
- FiveM 顯示 API 提供的 Discord、Steam 與 identifier。
- 具備權限的使用者可執行 Minecraft kick、ban、unban、op、deop，並查看 `banned-players.json`。
- 管理後台可搜尋 Egg、讀取遊戲目錄、建立多對多 Egg／遊戲對應及變更查詢 API URL。

## 安裝

1. 備份面板，確認使用 Calagopus 1.2.1+ Heavy 映像或完整開發環境。
2. 在管理後台 Extensions 上傳 `ily_gfs_playerlisting.c7s.zip`，或執行：

   ```text
   panel-rs extensions add /absolute/path/ily_gfs_playerlisting.c7s.zip
   ```

3. 開啟插件設定，為需要玩家查詢的 Egg 建立遊戲對應。
4. 為使用者或角色授予 `playerlisting.view`。允許玩家管理時另授予 `playerlisting.manage` 與 `control.console`；查看封禁名單另需 `files.read-content`。
5. 重新載入伺服器頁面，從 `/players` 開啟玩家列表。

若 Egg Configuration 設有自訂側欄 `routeOrder`，需加入 `/players`。本插件不需要資料庫 migration，也不會匯入舊 Blueprint 設定。

## 安全行為

- 外部查詢只允許目前 Egg 已由管理員設定的遊戲 ID，API URL 只在後端使用。
- 外部請求使用 Calagopus 的 SSRF 防護 HTTP client，逾時 12 秒，回應上限 2 MiB。
- 自訂 host、port、遊戲 ID、玩家名稱及原因均在後端驗證；玩家名稱只接受 Minecraft 合法的 1–16 位英數字與底線。
- 玩家管理指令由後端重新建構後送往 Wings，並寫入 `server:playerlisting.action` 活動記錄。
- 封禁名單固定讀取 `/banned-players.json`，大小上限 1 MiB，不接受使用者指定路徑。

## 外部服務

- 預設遊戲目錄與玩家查詢：`https://api.euphoriadevelopment.uk/gameapi`
- Minecraft UUID 補查：`https://playerdb.co`
- Minecraft 頭像：`https://crafatar.com`

外部服務故障時，插件只顯示查詢失敗，不會切換至 Calagopus query tunnel。

## API

管理前綴：`/api/admin/extensions/ily.gfs.playerlisting`

- `GET`／`PUT /settings`
- `GET /eggs`
- `GET /games`

伺服器前綴：`/api/client/servers/{server}/extensions/ily.gfs.playerlisting`

- `GET /config`
- `POST /query`
- `GET /bans`
- `POST /actions`

## 開發驗證

將此目錄以 `backend-extensions/ily_gfs_playerlisting` 掛入 Calagopus 1.2.1 workspace。

```powershell
$env:SQLX_OFFLINE = 'true'
cargo test -p ily_gfs_playerlisting --no-fail-fast
node frontend/node_modules/typescript/bin/tsc --project backend-extensions/ily_gfs_playerlisting/frontend/tsconfig.json
pwsh backend-extensions/ily_gfs_playerlisting/scripts/test-frontend.ps1 -PanelRoot $PWD
pwsh backend-extensions/ily_gfs_playerlisting/scripts/package.ps1
```

封裝後設定 `PLAYERLISTING_ARCHIVE`，執行 ignored archive test 驗證 `.c7s.zip`。

## 致謝

功能與介面概念源自 Euphoria Development 的 Player Listing／Blueprint 插件。本移植版由 Lingyu-ILY 針對 Calagopus 1.2.1+ 重寫。
