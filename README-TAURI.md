# 災難公關卡包編輯器 — Tauri 2（WebView2 + Rust）

> 🌐 **網頁版（免安裝，開啟即用）**：**[https://pig23866.github.io/disasterpr-editor-tauri/](https://pig23866.github.io/disasterpr-editor-tauri/)**

本儲存庫基於上游專案 **[felix920506/disasterpr-editor](https://github.com/felix920506/disasterpr-editor)** 整合 **Tauri 2 + Rust + WebView2**，保留原專案核心邏輯與 `window.desktop` 介面，並整合「填空派對」單人試玩與編輯強化功能。

> [!IMPORTANT]
> 本專案為第三方製作，和《災難公關》遊戲作者、發行商無任何關係。

## 下載（Windows x64）

目前桌面版僅提供 **Windows x64**，前往 **[Releases](https://github.com/pig23866/disasterpr-editor-tauri/releases/latest)** 下載（目前為 `v0.1.10`，由 GitHub Actions `windows-latest` MSVC 編譯）：

- **`_0.1.10_x64-setup.exe`**（標籤：`災難公關卡包編輯器_0.1.10_x64-setup.exe`，約 1.9 MB）：Windows NSIS 安裝程式
- **`disasterpr-editor-tauri.exe`**（約 4.75 MB）：單檔免安裝版（MSVC 靜態連結 `WebView2LoaderStatic.lib`）

> **環境與限制**
> - 目標電腦需具備 **Microsoft Edge WebView2 Runtime**。
> - 本儲存庫目前透過 GitHub Actions [`.github/workflows/build.yml`](.github/workflows/build.yml) 以 **`windows-latest` 原生 MSVC** 編譯（由 `webview2-com-sys` 預設靜態連結 `WebView2LoaderStatic.lib`，無需另外附帶或釋放 `WebView2Loader.dll`）。
> - 已發布的 `v0.1.0` 為先前使用 Linux `x86_64-pc-windows-gnu`（`mingw-w64` + `nsis`）交叉編譯的版本；未進行 Windows 程式碼簽章，首次執行可能出現 SmartScreen 警告。
> - **實機測試狀態**：`windows-latest`（MSVC）`v0.1.10` GitHub Actions 建置與發布均已通過，GitHub Pages 網頁版已驗證可正常開啟；桌面版仍尚未在 Windows 實機逐項測試所有功能。

## 與原版（Electron）的差異

| 項目 | 原版（`felix920506/disasterpr-editor`） | 本版（Tauri 2 + WebView2） |
| --- | --- | --- |
| 桌面框架 | Electron `45.5.0` | Tauri `2`（Rust + 系統 WebView2） |
| 前端檔案 | `index.html`、`css/`、`js/`、`assets/` | 相同（由 `scripts/stage-web.mjs` 複製至 `dist-web/`） |
| 橋接層 | `desktop/preload.cjs` | `js/tauri-shim.js`（在 `index.html` 的 `js/app.js` 之前載入） |
| Windows 安裝檔大小 | 未實測（原版 `package.json` 含 `nsis`、`portable` 目標） | **約 1.9 MB**（NSIS，MSVC；舊版 `v0.1.0` GNU 為 3.5 MB） |
| Windows 免安裝版 | 未實測 | **約 4.75 MB 單檔**（MSVC 靜態連結；舊版 `v0.1.0` GNU 為 12 MB） |
| 網頁版部署 | — | GitHub Pages 自動部署（[`.github/workflows/pages.yml`](.github/workflows/pages.yml)） |
| 擴充功能與介面差異 | 上游原版功能、含「回報問題」按鈕、檢查更新指向原版 repo | 整合「填空派對」文字與圖片雙模式試玩／編輯、Canvas 圖片匯出、選色器、智慧輸入、自動分包、HTML 預覽、更新檢查改指向本儲存庫、移除「回報問題」按鈕 |
| 執行期記憶體（加入 `additionalBrowserArgs` 前的 Windows 工作管理員截圖） | **157.1 MB**（4 行程；Renderer 處於效率模式） | **172.9 MB**（7 行程；Rust 主程式 3.8 MB） |

## 本版調整內容

1. **去背圓角圖示**：移除原 `build/icon.png` 四角不透明白色背景並對圓角邊緣去白邊，存為 `build/icon.png`（及 `build/icon-transparent.png`，皆為 1024×1024 RGBA），再由 `tauri-cli icon` 產生 `src-tauri/icons/` 內各尺寸圖示與 `icon.ico`。
2. **單檔免安裝與 `WebView2Loader` 連結方式**：
   - **`windows-latest`（MSVC，目前 CI 預設）**：由 `webview2-com-sys` 預設靜態連結 `WebView2LoaderStatic.lib`，直接產生無外部 DLL 依賴的單檔執行檔。
   - **`x86_64-pc-windows-gnu`（`v0.1.0` 交叉編譯相容層）**：透過 `src-tauri/vendor/webview2_loader_shim.c` 與 `src-tauri/build.rs`（僅在 `target_os = "windows"` 且 `target_env = "gnu"` 時啟用），以 `.incbin` 將 `src-tauri/vendor/WebView2Loader.dll`（158 KB）內嵌進執行檔。程式首次呼叫 WebView2 函式時，會將 DLL 釋放至 `%LOCALAPPDATA%\io.github.felix920506.disasterpr-editor\WebView2Loader.dll`（失敗則退回 `%TEMP%\disasterpr-editor-WebView2Loader.dll`）並以 `LoadLibraryW` 載入；已存在且檔案大小相同時不重複寫入。已以 `x86_64-w64-mingw32-objdump -p` 確認 GNU 版執行檔無 `WebView2Loader.dll` 匯入項。
3. **WebView2 啟動參數**：在 `src-tauri/tauri.conf.json` 的 `additionalBrowserArgs` 加入 `--disable-gpu --disable-gpu-compositing --disable-software-rasterizer --disable-crash-reporter --disable-breakpad --disable-extensions --disable-component-update --disable-background-networking --disable-sync --disable-translate --disable-default-apps --no-first-run --disable-features=msSmartScreenProtection,msEdgeTranslation,msEdgeShopping`。實際節省多少記憶體尚未在 Windows 實測。
4. **Rust 建置設定**：`src-tauri/Cargo.toml` 將 `crate-type` 由 `["staticlib", "cdylib", "rlib"]` 改為 `["rlib"]`。
5. **整合「填空派對」功能**：新增 `js/game.js` 並擴充 `js/cardpack.js`、`js/app.js`，加入單人試玩模式、11 張手牌抽牌填空、歷史紀錄與 Canvas 2D `.jpg` 圖片匯出、答案 `<#RRGGBB>` 選色器、智慧題目單欄輸入、批量管理／分頁、600／400 自動分包、HTML 預覽匯出、併入去重報告、Local Storage 用量條與 5 步驟新手教學。
6. **GitHub Pages 網頁版自動部署**：新增 [`.github/workflows/pages.yml`](.github/workflows/pages.yml)，推送至 `main`／`master` 時自動整理 `dist-web/` 並部署至 `https://pig23866.github.io/disasterpr-editor-tauri/`。
7. **Windows 專屬介面與檢查更新**：`src-tauri/src/lib.rs`、`js/update.js` 與相關介面連結皆改指向 `pig23866/disasterpr-editor-tauri`；移除「回報問題」按鈕，並將介面提示、`PRIVACY.md` 連結與網頁版 `isDesktopBrowser()` 偵測調整為僅針對 Windows 桌面版。

## 已實作項目（`src-tauri/src/`）

- **12 個 `window.desktop` API**：`info`、`findSettings`、`readSettings`、`chooseSettings`、`saveSettings`、`saveSettingsAs`、`findWorkshop`、`chooseWorkshop`、`revealWorkshop`、`revealSettings`、`revokeConsent`、`checkUpdate`。
- **安全與防呆機制**：
  - `allowed_files` 記憶體白名單（僅允許讀取搜尋到或使用者透過對話框選取的檔案）
  - `consent.json` 與 `workshop-dirs.json` 存於 Tauri `app_data_dir`；第一次搜尋會跳出「允許／不允許」對話框，按「允許」後直接寫入 `consent.json`（無額外勾選框）
  - 覆寫 `settings.json` 前檢查 `mtime` 差異並跳出確認對話框、將原檔備份至 `app_data_dir/backups/`（保留最新 20 份）、寫入 `.tmp` 後再 `rename` 取代
- **路徑掃描範圍（僅限目前 `src-tauri/src/` 實作）**：
  - 設定檔（`gamepaths.rs`）：Windows 掃描 `%USERPROFILE%\AppData\LocalLow\TamaniDamani\DisasterPRPlus\settings.json`；macOS 掃描原生路徑與 CrossOver Bottles；Linux 僅掃描 `$XDG_CONFIG_HOME/unity3d/TamaniDamani/DisasterPRPlus/settings.json`（不含 Proton／Wine）。
  - Steam 工作坊（`workshop.rs`）：Windows 透過 `reg query`（加上 `CREATE_NO_WINDOW`）及預設 Steam 路徑讀取 `libraryfolders.vdf`；非 Windows 僅檢查 `~/.local/share/Steam`、`~/.steam/steam`、`~/Library/Application Support/Steam`（不含 `dosdevices` 對應、Flatpak 或 Snap 路徑）。
- **檢查更新（`lib.rs`）**：查詢 `https://api.github.com/repos/pig23866/disasterpr-editor-tauri/releases/latest`（`User-Agent: disasterpr-editor-tauri/<version>`），並以字串 `latest != version` 判斷是否有新版本（`version` 目前為 `0.1.10`）。

## 自行建置

### GitHub Pages 網頁版自動部署

[`.github/workflows/pages.yml`](.github/workflows/pages.yml) 會在推送到 `main`／`master` 或手動觸發 `workflow_dispatch` 時，執行 `node scripts/stage-web.mjs` 並將 `dist-web/` 自動部署至 **[https://pig23866.github.io/disasterpr-editor-tauri/](https://pig23866.github.io/disasterpr-editor-tauri/)**。

### GitHub Actions 自動編譯（Windows 原生 MSVC，目前預設）

本儲存庫已內建 [`.github/workflows/build.yml`](.github/workflows/build.yml)，會在 `windows-latest` 上使用 Node.js 22 與 Rust stable 原生編譯（MSVC）：

- **觸發條件**：推送或 PR 到 `main`／`master`、推送 `v*` 標籤，或於 GitHub **Actions → Build Tauri (Windows) → Run workflow** 手動執行。
- **建置產物**：自動上傳 `src-tauri/target/release/bundle/nsis/*.exe`（NSIS 安裝檔）與 `src-tauri/target/release/disasterpr-editor-tauri.exe`（單檔執行檔，已由 `webview2-com-sys` 靜態連結 `WebView2LoaderStatic.lib`）作為 Artifacts；若由 `v*` 標籤觸發，會自動建立 GitHub Release 並附加這兩個檔案。

### Windows 原生（MSVC，本地建置）

```sh
npx @tauri-apps/cli@2 dev
npx @tauri-apps/cli@2 build --bundles nsis
```

*(註：Windows 原生 MSVC 建置尚未在本地環境實測。)*

### Linux 交叉編譯 Windows（`x86_64-pc-windows-gnu`，舊版／`v0.1.0` 方式）

需先安裝 `gcc-mingw-w64-x86-64-win32`、`g++-mingw-w64-x86-64-win32`、`nsis`，並執行 `rustup target add x86_64-pc-windows-gnu`：

```sh
CARGO_TARGET_X86_64_PC_WINDOWS_GNU_LINKER=x86_64-w64-mingw32-gcc \
CC_x86_64_pc_windows_gnu=x86_64-w64-mingw32-gcc \
CXX_x86_64_pc_windows_gnu=x86_64-w64-mingw32-g++ \
AR_x86_64_pc_windows_gnu=x86_64-w64-mingw32-ar \
WINDRES=x86_64-w64-mingw32-windres \
npx -y @tauri-apps/cli@2 build --target x86_64-pc-windows-gnu --bundles nsis
```

若建置環境記憶體較小（`v0.1.0` 建置環境為 2.9 GiB RAM，啟用完整 LTO 連結時曾發生 OOM），可加上：

```sh
CARGO_PROFILE_RELEASE_LTO=false CARGO_PROFILE_RELEASE_CODEGEN_UNITS=4
```

## 其他說明

- 完整卡包規則與前端編輯器操作方式請見 [README.md](README.md)。
