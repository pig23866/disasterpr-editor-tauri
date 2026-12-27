# 災難公關卡包編輯器 — Tauri 2（WebView2 + Rust）

本儲存庫基於上游專案 **[felix920506/disasterpr-editor](https://github.com/felix920506/disasterpr-editor)** 整合 **Tauri 2 + Rust + WebView2**，保留原專案所有前端功能與 `window.desktop` 安全機制，大幅縮小 Windows 發行體積。

> [!IMPORTANT]
> 本專案為第三方製作，和《災難公關》遊戲作者、發行商無任何關係。

## 下載（Windows x64）

前往 **[Releases v0.1.0](https://github.com/pig23866/disasterpr-editor-tauri/releases/tag/v0.1.0)** 下載：

- **`disasterpr-editor-tauri_0.1.0_x64-setup.exe`**（3.5 MB）：Windows NSIS 安裝程式（建議使用）
- **`disasterpr-editor-tauri.exe`**（12 MB）：單檔免安裝版（已內嵌 `WebView2Loader.dll`，無需額外 DLL）

> **環境與提醒**
> - 目標電腦需具備 **Microsoft Edge WebView2 Runtime**（Windows 10/11 通常已內建）。
> - 本版以 Linux `x86_64-pc-windows-gnu`（`mingw-w64` + `nsis`）交叉編譯，未進行 Windows 程式碼簽章，首次執行可能出現 SmartScreen 警告。

## 與原版（Electron）的差異

| 項目 | 原版（Electron 45） | 本版（Tauri 2 + WebView2） |
| --- | --- | --- |
| 桌面框架 | Electron（Node.js + 內建 Chromium） | Tauri 2（Rust + 系統 WebView2） |
| 前端程式碼 | `index.html`、`css/`、`js/`、`assets/` | **完全相同**（透過 `scripts/stage-web.mjs` 打包至 `dist-web/`） |
| 橋接層 | `desktop/preload.cjs` | `js/tauri-shim.js`（在 `index.html` 的 `js/app.js` 之前載入） |
| 安裝檔大小 | ~80–120+ MB | **3.5 MB**（NSIS） |
| 免安裝版 | 需攜帶完整目錄 | **12 MB 單檔**（已內嵌 `WebView2Loader.dll`） |
| 執行期記憶體（優化前實測） | 157.1 MB（4 行程） | 172.9 MB（7 行程；Rust 主程式僅 3.8 MB） |

## 本版額外調整

1. **去背圓角圖示**：移除原 `build/icon.png` 四角白邊並進行邊緣反鋸齒去混色，重新產生 `src-tauri/icons/icon.ico` 與各尺寸圖示。
2. **單檔內嵌 `WebView2Loader.dll`**：透過 `src-tauri/vendor/webview2_loader_shim.c` 與 `src-tauri/build.rs`（僅在 `windows + gnu` 生效）以 `.incbin` 將官方 DLL（158 KB）內嵌進執行檔。首次呼叫時自動釋放至 `%LOCALAPPDATA%\io.github.felix920506.disasterpr-editor\WebView2Loader.dll`（失敗則退回 `%TEMP%`）並動態載入。
3. **低記憶體 WebView2 啟動參數**：在 `src-tauri/tauri.conf.json` 的 `additionalBrowserArgs` 停用 GPU 硬體合成、Crashpad 損毀回報與不需要的 Edge 背景功能。
4. **建置設定調整**：`src-tauri/Cargo.toml` 將 `crate-type` 設為 `["rlib"]`，避免交叉編譯與低記憶體環境連結時產生多餘的 DLL/OOM。

## 已實作項目

- **全部 12 個 `window.desktop` API**：`info`、`findSettings`、`readSettings`、`chooseSettings`、`saveSettings`、`saveSettingsAs`、`findWorkshop`、`chooseWorkshop`、`revealWorkshop`、`revealSettings`、`revokeConsent`、`checkUpdate`。
- **安全與防呆機制**：
  - `allowed_files` 記憶體白名單（僅允許讀取搜尋到或使用者透過對話框選取的檔案）
  - `consent.json` 與 `workshop-dirs.json` 存於 Tauri `app_data_dir`
  - 覆寫 `settings.json` 前的 `mtime` 衝突警告、確認對話框、備份保留最新 20 份（`backups/`）、`.tmp` 原子寫入取代
- **Windows Steam 路徑掃描**：透過 `reg query`（加上 `CREATE_NO_WINDOW` 避免閃出黑窗）查 Steam 路徑並解析 `libraryfolders.vdf`。

## 自行建置

### Windows 原生（MSVC）

```sh
npx @tauri-apps/cli@2 dev
npx @tauri-apps/cli@2 build
```

### Linux 交叉編譯 Windows（`x86_64-pc-windows-gnu`）

需先安裝 `gcc-mingw-w64-x86-64-win32`、`g++-mingw-w64-x86-64-win32`、`nsis` 與 `rustup target add x86_64-pc-windows-gnu`：

```sh
CARGO_TARGET_X86_64_PC_WINDOWS_GNU_LINKER=x86_64-w64-mingw32-gcc \
CC_x86_64_pc_windows_gnu=x86_64-w64-mingw32-gcc \
CXX_x86_64_pc_windows_gnu=x86_64-w64-mingw32-g++ \
AR_x86_64_pc_windows_gnu=x86_64-w64-mingw32-ar \
WINDRES=x86_64-w64-mingw32-windres \
npx -y @tauri-apps/cli@2 build --target x86_64-pc-windows-gnu --bundles nsis
```

若建置環境記憶體較小（如 3 GB 以下），可加上：

```sh
CARGO_PROFILE_RELEASE_LTO=false CARGO_PROFILE_RELEASE_CODEGEN_UNITS=4
```

## 備註

- **WebView2 Origin**：預設 `tauri.localhost` origin 穩定；若未來希望可攜版搬移執行檔後仍保留狀態一致性，可進一步將 `js/library.js` 的儲存層改成讀寫本地 `library.json`。
- **原專案說明**：完整卡包規則與編輯器使用方式請見 [README.md](README.md)。
