# 災難公關卡包編輯器 — Tauri 2（WebView2 + Rust）

> 🌐 **網頁版（免安裝，開啟即用）**：**[https://pig23866.github.io/disasterpr-editor-tauri/](https://pig23866.github.io/disasterpr-editor-tauri/)**

本儲存庫最初基於上游專案 **[felix920506/disasterpr-editor](https://github.com/felix920506/disasterpr-editor)** 整合 **Tauri 2 + Rust + WebView2**，並已大幅改版擴充為獨立維護的 Windows 桌面版與 GitHub Pages 網頁版，支援 **`經典`／`簡報`／`動圖`** 三模式卡包編輯、Steam 工作坊圖片／GIF 卡包讀取、6 種單人試玩模式（含反轉模式）與 Canvas 圖片匯出。

> [!IMPORTANT]
> 本專案為第三方製作，和《災難公關》遊戲作者、發行商無任何關係。

## 下載（Windows x64）

目前桌面版僅提供 **Windows x64**，前往 **[Releases](https://github.com/pig23866/disasterpr-editor-tauri/releases/latest)** 下載（目前為 `v0.1.13`，由 GitHub Actions `windows-latest` MSVC 編譯）：

- **`_0.1.13_x64-setup.exe`**（標籤：`災難公關卡包編輯器_0.1.13_x64-setup.exe`，約 1.9 MB）：Windows NSIS 安裝程式
- **`disasterpr-editor-tauri.exe`**（約 4.75 MB）：單檔免安裝版（MSVC 靜態連結 `WebView2LoaderStatic.lib`）

> **環境與限制**
> - 目標電腦需具備 **Microsoft Edge WebView2 Runtime**。
> - 本儲存庫透過 GitHub Actions [`.github/workflows/build.yml`](.github/workflows/build.yml) 以 **`windows-latest` 原生 MSVC** 編譯（由 `webview2-com-sys` 預設靜態連結 `WebView2LoaderStatic.lib`，無需另外附帶或釋放 `WebView2Loader.dll`）。
> - 未進行 Windows 程式碼簽章，首次執行可能出現 SmartScreen 警告。
> - **實機測試狀態**：`windows-latest`（MSVC）`v0.1.13` GitHub Actions 建置與發布均已通過，GitHub Pages 網頁版已驗證可正常開啟；桌面版仍尚未在 Windows 實機逐項測試所有功能。

## 與原版（Electron）的差異

| 項目 | 原始上游（`felix920506/disasterpr-editor`） | 本版（Tauri 2 + WebView2） |
| --- | --- | --- |
| 桌面框架 | Electron `45.5.0` | Tauri `2`（Rust + 系統 WebView2） |
| 前端架構 | Vanilla HTML/CSS/JS | 同為無框架 Vanilla HTML/CSS/JS（由 `scripts/stage-web.mjs` 整理至 `dist-web/`） |
| 橋接層 | `desktop/preload.cjs` | `js/tauri-shim.js`（在 `index.html` 的 `js/app.js` 之前載入） |
| Windows 安裝檔大小 | 未實測 | **約 1.9 MB**（NSIS，MSVC；舊版 `v0.1.0` GNU 為 3.5 MB） |
| Windows 免安裝版 | 未實測 | **約 4.75 MB 單檔**（MSVC 靜態連結；舊版 `v0.1.0` GNU 為 12 MB） |
| 網頁版部署 | — | GitHub Pages 自動部署（[`.github/workflows/pages.yml`](.github/workflows/pages.yml)） |
| 卡包模式與工作坊支援 | 僅文字卡包可編輯 | **`經典`（`general`）／`簡報`（`image`）／`動圖`（`gif`）** 三模式嚴格分離、分類篩選列、工作坊 `mode: 0/1/2` 與 `publicUrl` 自動對應 |
| 單人試玩模式 | 無 | **6 種玩法**（`經典`／`經典反轉`／`簡報`／`簡報反轉`／`動圖`／`動圖反轉`）、多卡包合併、`經典反轉` `1張 / 2張`、懸停預覽、動態白板字級、不重疊雙排手牌與 `.jpg` 匯出 |
| 編輯強化與介面精簡 | 含「回報問題」按鈕、更新檢查指向原版 repo | `<#RRGGBB>` 選色器、智慧單欄輸入、批量管理／分頁、600／400 自動分包、HTML 預覽、併入去重報告、Local Storage 用量條；更新檢查改指向本儲存庫，已移除「回報問題」按鈕與新手教學導覽 |

## 本版主要調整內容

1. **去背圓角圖示**：移除原 `build/icon.png` 四角白色背景並去白邊（1024×1024 RGBA），由 `tauri-cli icon` 產生 `src-tauri/icons/` 內各尺寸圖示與 `icon.ico`。
2. **單檔免安裝與 `WebView2Loader` 連結方式**：
   - **`windows-latest`（MSVC，目前 CI 預設）**：由 `webview2-com-sys` 預設靜態連結 `WebView2LoaderStatic.lib`，產生無外部 DLL 依賴的單檔執行檔。
   - **`x86_64-pc-windows-gnu`（`v0.1.0` 交叉編譯相容層）**：僅於 `target_os = "windows"` 且 `target_env = "gnu"` 時透過 `src-tauri/build.rs` 與 `src-tauri/vendor/webview2_loader_shim.c` 內嵌 `WebView2Loader.dll`。
3. **WebView2 啟動參數**：在 `src-tauri/tauri.conf.json` 的 `additionalBrowserArgs` 加入關閉 GPU 與背景服務的參數以精簡資源佔用。
4. **三模式卡包架構與分類篩選**：`js/cardpack.js`、`js/workshop.js` 與 `js/app.js` 完整區分 `經典`（`general`）、`簡報`（`image`）、`動圖`（`gif`）三種獨立模式，左側「我的卡包」與「Steam 工作坊卡包」視窗均提供 `全部 / 經典 / 簡報 / 動圖` 篩選列。
5. **Steam 工作坊圖片／GIF 相容**：正確辨識 `pack.json` 的 `mode: 0/1/2` 與 `"image"`/`"gif"`，自動將 `publicUrl` 對應為 `url` 並保留原欄位；手動匯入／貼上／拖放亦相容工作坊 `pack.json`。
6. **單人試玩模式（6 種玩法）**：`js/game.js` 與簡化白板 UI 支援多卡包複選合併（含無情境卡的擴充包）、獨立「模式切換」與「純選卡包」彈窗、`經典反轉` `1張 / 2張` 嚴格條件檢查、滑鼠懸停即時預覽、動態白板字級、雙排不重疊手牌（5 + 6）、歷史紀錄與 Canvas 2D `.jpg` 匯出。
7. **編輯器強化與介面精簡**：整合 `<#RRGGBB>` 選色器、智慧單欄輸入、批量刪除、分頁、600／400 自動分包、HTML 預覽匯出、去重併入報告與 Local Storage 用量條；移除「回報問題」按鈕、新手教學導覽（`? 教學`）與智慧單欄後方括號文字。
8. **GitHub Pages 與 Windows 專屬更新檢查**：新增 [`.github/workflows/pages.yml`](.github/workflows/pages.yml) 自動部署網頁版，`src-tauri/src/lib.rs`、`js/update.js` 與 `PRIVACY.md` 連結皆指向 `pig23866/disasterpr-editor-tauri`。

## 已實作項目（`src-tauri/src/`）

- **12 個 `window.desktop` API**：`info`、`findSettings`、`readSettings`、`chooseSettings`、`saveSettings`、`saveSettingsAs`、`findWorkshop`、`chooseWorkshop`、`revealWorkshop`、`revealSettings`、`revokeConsent`、`checkUpdate`。
- **安全與防呆機制**：
  - `allowed_files` 記憶體白名單（僅允許讀取搜尋到或使用者透過對話框選取的檔案）
  - `consent.json` 與 `workshop-dirs.json` 存於 Tauri `app_data_dir`
  - 覆寫 `settings.json` 前檢查 `mtime` 差異並確認、備份原檔至 `app_data_dir/backups/`（保留最新 20 份）、寫入 `.tmp` 後原子取代
- **檢查更新（`lib.rs`）**：查詢 `https://api.github.com/repos/pig23866/disasterpr-editor-tauri/releases/latest`（`User-Agent: disasterpr-editor-tauri/<version>`），並以字串 `latest != version` 判斷是否有新版本（`version` 目前為 `0.1.13`）。

## 自行建置

### GitHub Pages 網頁版自動部署

[`.github/workflows/pages.yml`](.github/workflows/pages.yml) 會在推送到 `main`／`master` 或手動觸發 `workflow_dispatch` 時，執行 `node scripts/stage-web.mjs` 並將 `dist-web/` 自動部署至 **[https://pig23866.github.io/disasterpr-editor-tauri/](https://pig23866.github.io/disasterpr-editor-tauri/)**。

### GitHub Actions 自動編譯（Windows 原生 MSVC，目前預設）

本儲存庫內建 [`.github/workflows/build.yml`](.github/workflows/build.yml)，於 `windows-latest` 上使用 Node.js 22 與 Rust stable 原生編譯（MSVC）：

- **觸發條件**：推送或 PR 到 `main`／`master`、推送 `v*` 標籤，或手動執行 **Actions → Build Tauri (Windows) → Run workflow**。
- **建置產物**：NSIS 安裝檔（`src-tauri/target/release/bundle/nsis/*.exe`）與單檔免安裝執行檔（`src-tauri/target/release/disasterpr-editor-tauri.exe`）；推送 `v*` 標籤時會自動建立 GitHub Release 並附加這兩個檔案。

### Windows 原生（MSVC，本地建置）

```sh
npx @tauri-apps/cli@2 dev
npx @tauri-apps/cli@2 build --bundles nsis
```

## 其他說明

- 完整卡包規則與編輯／試玩操作方式請見 [README.md](README.md)。
