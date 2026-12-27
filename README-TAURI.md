# DisasterPR Editor — Tauri 2（WebView2 + Rust）專案骨架

這個壓縮包提供與原專案 `desktop/preload.cjs` 完全對齊的 **Tauri 2 後端 + 前端橋接層**，不需重寫 `js/cardpack.js`、`js/settings.js` 或編輯器 UI。

## 整合步驟

1. 將此壓縮包的內容解壓縮到 `disasterpr-editor` 專案根目錄（會新增 `src-tauri/`、`js/tauri-shim.js`、`scripts/stage-web.mjs`）。
2. 將原專案的 `build/icon.png` 複製為 `src-tauri/icons/icon.png`（或執行 `cargo tauri icon build/icon.png` 產生完整 Windows `.ico` 圖示）。
3. 在 `index.html` 的 `<script type="module" src="js/app.js"></script>` **前一行**加入：
   ```html
   <script src="js/tauri-shim.js"></script>
   ```
4. 安裝 Tauri CLI（如尚未安裝）：
   ```sh
   cargo install tauri-cli --version "^2"
   ```
5. 啟動開發模式或打包 Windows 版：
   ```sh
   cargo tauri dev
   cargo tauri build
   ```

## 已實作項目

- **全部 12 個 `window.desktop` API**：`info`、`findSettings`、`readSettings`、`chooseSettings`、`saveSettings`、`saveSettingsAs`、`findWorkshop`、`chooseWorkshop`、`revealWorkshop`、`revealSettings`、`revokeConsent`、`checkUpdate`。
- **原專案安全與防呆機制**：
  - `allowed_files` 記憶體白名單（僅允許讀取搜尋到或使用者透過對話框選取的檔案）
  - `consent.json` 與 `workshop-dirs.json` 存於 Tauri `app_data_dir`
  - 覆寫 `settings.json` 前的 `mtime` 衝突警告、確認對話框、備份保留最新 20 份（`backups/`）、`.tmp` 原子寫入取代
- **Windows Steam 路徑掃描**：透過 `reg query`（加上 `CREATE_NO_WINDOW` 避免閃出黑窗）查 Steam 路徑並解析 `libraryfolders.vdf`。

## Windows 建置注意事項

- **Toolchain**：Tauri 2 依賴 `webview2-com` / `wry`；若使用 MSYS2 (`x86_64-pc-windows-gnu`) 而非 MSVC，首次編譯請確認 GNU toolchain 能正確連結 Windows Import Libraries；若遇到 C/C++ 或 COM crate 編譯錯誤，最省事的解法是使用 `cargo-xwin` 或補齊 MSVC build tools。
- **圖示**：正式打包 Windows `.exe` 時建議先執行 `cargo tauri icon build/icon.png` 產生 `icon.ico`。
- **WebView2 Origin**：預設 `tauri.localhost` origin 穩定；若未來要推出可攜版且擔心使用者移動執行檔導致狀態分離，可進一步將 `js/library.js` 的儲存層改成讀寫本地 `library.json`。
