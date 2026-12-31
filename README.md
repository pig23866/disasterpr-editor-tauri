<img src="assets/icon.svg" width="64" height="64" alt="">

# 災難公關卡包編輯器（Tauri 2 + WebView2 桌面版）

> [!TIP]
> 🌐 **網頁版（免安裝，開啟即用）**：**[https://pig23866.github.io/disasterpr-editor-tauri/](https://pig23866.github.io/disasterpr-editor-tauri/)**（支援任何現代瀏覽器）
>
> 本儲存庫是 [felix920506/disasterpr-editor](https://github.com/felix920506/disasterpr-editor) 的 **Tauri 2 + WebView2 桌面版**，目前桌面版僅提供 **Windows x64**（NSIS 安裝檔約 1.9 MB／單檔免安裝版約 4.75 MB）。
> 下載位置、與原版（Electron）的差異、本版調整項目與建置方式請見 **[README-TAURI.md](README-TAURI.md)** 與 **[Releases](https://github.com/pig23866/disasterpr-editor-tauri/releases/latest)**。

在瀏覽器或桌面視窗中編輯《災難公關》遊戲的自訂卡包。

> [!IMPORTANT]
> 本專案為第三方製作，和遊戲作者、發行商無任何關係。

本專案不收集任何遙測資料，卡包只儲存在你自己的裝置上。上游專案的隱私權政策保留於 [PRIVACY.md](PRIVACY.md)（其中包含本儲存庫未收錄之 Discord 機器人說明）。

## 目前支援範圍

| 項目 | 狀態 |
| --- | --- |
| 文字卡包（答案、題目） | ✅ 支援 |
| 遊戲「匯入／匯出」格式（剪貼簿，單一卡包） | ✅ 支援 |
| 同時編輯多個卡包，分別匯入／匯出 | ✅ 支援 |
| 儲存在瀏覽器 Local Storage | ✅ 支援（自動儲存） |
| 合併多個卡包（剔除重複項目）、複製卡包 | ✅ 支援 |
| 從其他卡包勾選匯入部分或全部題目／答案 | ✅ 支援 |
| 比較兩個卡包的差異（類似 `diff`） | ✅ 支援 |
| 復原／重做、變更歷史 | ✅ 支援 |
| 一次匯出多個卡包（合併成一個卡包，或放入遊戲設定檔） | ✅ 支援 |
| 新版輸出（非 ASCII 字元轉為 `\uXXXX`） | ✅ 支援（預設） |
| 舊版輸出（直接輸出 Unicode 字元） | ✅ 支援 |
| 自動修復被通訊軟體改動的卡包（例如 `:[` 被換成 🙁、引號被換成 “ ”） | ✅ 支援 |
| 單人填空派對試玩模式（抽題與 11 張手牌填空、歷史紀錄、儲存造句圖片） | ✅ 支援 |
| 答案 `<#RRGGBB>` 顏色選擇器、智慧題目單欄輸入（`OO`／`{}`／`[]`／`__`）與批量刪除 | ✅ 支援 |
| 單包上限（600 答案／400 題目）自動分包匯出、獨立 HTML 卡牌庫預覽匯出 | ✅ 支援 |
| 將外部題庫併入目前卡包並自動去重＋顯示重複明細報告 | ✅ 支援 |
| Local Storage 儲存空間用量進度條與新手教學導覽 | ✅ 支援 |
| 圖片卡包（情境卡 `imageQuestions`、圖片卡 `imageAnswers`） | ✅ 支援（縮圖預覽、批次新增、自動分包、HTML 預覽與圖片試玩模式） |
| GitHub Pages 網頁版（免安裝） | ✅ 支援（`main`／`master` 推送自動部署） |
| 遊戲設定檔 `settings.json`（文字卡包欄位） | ✅ 支援 |
| Windows 桌面版：經同意後自動尋找並讀取本機的遊戲設定檔 | ✅ 支援 |
| Windows 桌面版：直接儲存回設定檔或另存新檔（覆寫前自動備份） | ✅ 支援 |
| Windows 桌面版：讀取 Steam 工作坊訂閱的卡包並顯示啟用狀態 | ✅ 支援（只讀，可複製到我的卡包） |

匯入時新舊兩種格式都可以讀取，並會顯示偵測到的格式；匯出時可選擇新版或舊版，選擇會記在瀏覽器中。

## 測試狀態

| 平台／版本 | 狀態 |
| --- | --- |
| Windows x64（Tauri 2 `v0.1.11`，GitHub Actions `windows-latest` MSVC 原生編譯） | ✅ Actions 編譯與發布通過（尚未在實機完整測試所有功能） |
| 網頁版（GitHub Pages，`dist-web/`） | ✅ 已部署並驗證可開啟 |
| macOS／Linux（桌面版） | ⛔ 目前僅提供 Windows 桌面版（未提供其他平台建置） |

上游專案問題可回報至 [felix920506/disasterpr-editor/issues](https://github.com/felix920506/disasterpr-editor/issues)；本 Tauri 版本的問題可回報至 [pig23866/disasterpr-editor-tauri/issues](https://github.com/pig23866/disasterpr-editor-tauri/issues)。

## 卡包規則

- **卡包模式（嚴格分開）**：
  - **一般模式（`mode: "general"`）**：僅包含 **題目（`questions`）＋ 答案（`answers`）**，不能混入情境卡或圖片卡。
  - **圖片模式（`mode: "image"`）**：僅包含 **情境（`imageQuestions`）＋ 圖片（`imageAnswers`）**，不能混入文字題目或答案。
  - 新增卡包時需選擇模式；匯入時若偵測到同時含文字與圖片內容，會自動拆分為兩個獨立卡包。合併、從其他卡包勾選匯入與併入匯入皆限制僅限相同模式。
- **答案**：一個字串，不能是空的，也不能只有空格。
  - 支援 `<#RRGGBB>文字內容` 顏色標籤（例如 `<#FF5500>火焰答案`），標籤後不能沒有文字或只有空格。
- **題目**：`第一段文字 ＿＿ 第二段文字 ＿＿ 第三段文字`，對應 JSON 中的 `segmentA`、`segmentB`、`segmentC`。
  - 第三段文字可以留空；留空時遊戲只會顯示 1 個填答處（`第一段文字 ＿＿ 第二段文字`）。
  - 因此無法表示「第二個填答處後面沒有文字」的題目，例如 `關於＿＿和＿＿`。
  - 每段文字都不能「只有空格」；整個題目不能完全沒有文字。
- **卡包名稱**（`label`）不能是空的。
- 重複的答案或題目會顯示為「提醒」，不會阻擋匯出。

## 使用方式

1. 在遊戲中匯出卡包（會複製到剪貼簿），在編輯器按「匯入卡包」貼上。也可以開啟檔案或直接把檔案拖進頁面；匯入對話框提供兩種方式：
   - **新增為獨立卡包**（預設）：一次選多個檔案時，每個檔案各自成為一個卡包，不會覆蓋現有卡包。
   - **併入目前卡包**：將單檔／多檔或貼上的 JSON 自動去重併入目前卡包，並在偵測到重複時彈出「匯入完成報告」列出重複明細。
2. 編輯題目與答案：
   - **題目輸入模式**：可切換「三段式輸入」或「智慧單欄輸入」（使用 `OO`、`〇〇`、`{}`、`[]`、`__`、`___` 代表填答處，提供即時預覽並避免誤切 `Google`、`BOOK` 等英文單字）。
   - **答案顏色標籤**：新增列與既有答案列皆附帶 `<#RRGGBB>` 顏色選擇器與清除按鈕，支援即時彩色卡片預覽、重複檢查與字數過長提醒（建議不超過 50 字）。
   - **批次新增**：一次貼上多行；答案每行一個（支援 `<#RRGGBB>` 語法），題目每行一個並支援 `___`、`__`、`OO`、`〇〇`、`{}`、`[]` 作為填答處（例如 `今天的___要感謝___。`、`開拓者的每日任務竟然是 {} 和 {}。`）。
   - **批量管理與清空**：可切換「批量管理」勾選多筆或全選篩選結果後一鍵刪除，或在卡包資訊區按「清空內容」清除全部題目與答案（皆可復原）。
   - **分頁瀏覽**：大型卡包支援每頁 `50`／`200`／`全部` 切換。
3. 在左側「我的卡包」列表切換要編輯的卡包，可新增、複製、刪除（刪除後可在提示中按「復原」）。
   - **合併**：按列表上方的「合併」，勾選兩個以上的卡包，會建立一個新卡包並剔除重複的題目與答案（比對時忽略前後空白）。可選擇合併後刪除原卡包。
   - **複製卡包**：以目前卡包的內容建立一個新卡包。
   - **比較**：按列表上方的「比較」，選擇 A（舊）與 B（新）兩個卡包，類似 `diff` 指令列出從 A 變成 B 時刪除（−）與新增（＋）的題目與答案，以及卡包名稱等資訊的差異（比對時忽略前後空白，不比較建立時間）。
     - 預設「忽略順序」，只比較兩個卡包各有哪些項目（遊戲中卡片會洗牌，順序通常不重要），列出刪除與新增的項目。
     - 取消「忽略順序」時依順序比較，只顯示有變更的地方與前後各 3 個相同項目。
     - 可勾選「顯示所有相同的項目」看完整內容。
     - 「複製為 diff 文字」會把差異以類似 `diff -u` 的文字格式複製到剪貼簿，方便貼到聊天或 issue 中。
   - **從其他卡包匯入**：選擇來源卡包，勾選要加入目前卡包的題目或答案（可全選、搜尋）；目前卡包已有的項目會標示「已存在」並略過。
4. **復原／重做**：左側列表下方的「↶ 復原」、「↷ 重做」可復原或重做對卡包的任何修改（編輯、新增、刪除、匯入、合併等），也可以用快速鍵 `Ctrl+Z`／`Ctrl+Y`（macOS 為 `⌘Z`／`⌘⇧Z`）。
   - 按「變更歷史」可列出每一步修改與時間，點選任一步驟即可回到當時的狀態。
   - 在同一個欄位連續打字會合併為一步；復原時會自動切換到被修改的卡包。
   - 游標在新增欄、搜尋欄或對話框中時，快速鍵維持瀏覽器原本的文字復原。
   - 變更歷史只存在目前的分頁（最多 100 步），重新整理、關閉頁面或其他分頁同步修改後會清除。設定檔欄位的對應不在變更歷史中。
5. 按「匯出此卡包」，支援三種匯出模式：
   - **單一卡包 JSON**：選擇新版（`\uXXXX`）或舊版（原始字元）格式後複製到剪貼簿，或下載 `.json`／`.txt`。超過單包上限時會提示建議改用自動分包。
   - **自動分包**（上限 `600` 答案／`400` 題目）：自動拆分為編號卡包（`_01`、`_02`…），支援逐包複製到剪貼簿或批次下載全部分包（`.txt`／`.json`）。
   - **HTML 預覽網頁**：輸出含 `<#RRGGBB>` 色彩渲染與即時搜尋功能的獨立 `.html` 瀏覽檔案。
6. 按「匯出多個卡包」，勾選要匯出的卡包（依列表順序），再選擇匯出方式：
   - **合併成一個卡包**：剔除重複的題目與答案後輸出單一卡包，可複製到剪貼簿或下載。不會在「我的卡包」新增卡包。
   - **放入遊戲設定檔**：需要先開啟 `settings.json`（可直接在對話框中開啟）。可選擇「依序放入欄位 1 起，其餘欄位清空」或「只放入空欄位，保留現有欄位」，並決定是否啟用放入的欄位。對話框會預覽每個欄位的結果；欄位不夠時會提示，不會輸出。下載或複製時，新的欄位對應會一併套用到「遊戲設定檔」。
7. **填空派對：單人試玩模式**：點擊頂部「▶ 開始試玩」，系統會以目前卡包隨機抽取題目與 11 張手牌，並支援在試玩畫面中即時切換卡包。
   - 支援「更換題目」、「重抽手牌」、點擊已填入空格退回手牌，回合進度會暫存於 `sessionStorage`。
   - 提交後自動寫入各卡包的「歷史紀錄」，可隨時透過原生 Canvas 2D 匯出高解析度 `.jpg` 造句分享圖片。
8. **儲存空間用量與新手教學**：左側欄下方顯示瀏覽器 Local Storage 使用量進度條（依使用率自動切換綠／黃／紅警示）；頂部「? 教學」可隨時重新開啟 5 步驟互動導覽（首次全新開啟時自動顯示）。

### 遊戲設定檔

按頂端的「遊戲設定檔」開啟遊戲的 `settings.json`（也可以在「匯入卡包」中開啟或拖放，會自動辨識）。

- 設定檔中有內容的文字卡包欄位會加入「我的卡包」；列表中已有完全相同的卡包時會直接沿用。列表上會標示「設定檔欄位 N」。
- 在設定檔對話框中，為每個欄位選擇要放入的卡包（或設為空欄位），並勾選「啟用」決定遊戲中要使用哪些欄位（對應 `selectedCustomDeckIndices`）。
- 編輯卡包後，按「下載設定檔」取得新的設定檔，關閉遊戲並備份後替換原檔。
  - 遊戲執行中會覆蓋設定檔，而且不會重新讀取：若在遊戲開著時替換，你的修改會被遊戲蓋掉；替換後要重開遊戲才會讀取新的設定檔。
- 只會改寫 `deckShelfData` 與 `selectedCustomDeckIndices`，其他遊戲設定逐字元保留；未修改時下載的檔案與原檔完全相同。
- 輸出格式預設沿用原檔（新版 `\uXXXX` 或舊版原始字元），可切換。
- 欄位數量維持原檔的數量；圖片卡包欄位（`imageDeckShelfData`）原樣保留。
- 若欄位對應的卡包已從列表刪除，下載時該欄位保留設定檔原本的內容。

### Windows 桌面版（Tauri 2）

目前桌面版僅發布 **Windows x64** 執行檔（原始碼中 `gamepaths.rs` 與 `workshop.rs` 保留跨平台路徑掃描邏輯）；介面亦已移除上游專案的「回報問題」按鈕。

本版透過 `js/tauri-shim.js` 將 `window.desktop` 轉接至 Rust 後端（`src-tauri/src/`）：

- 在「遊戲設定檔」對話框按「從電腦中尋找」。第一次會跳出系統對話框，列出要搜尋的位置並詢問「允許／不允許」；按下「允許」後會記錄在 `app_data_dir/consent.json`，之後可透過撤銷功能移除 `consent.json` 與已記住的工作坊資料夾清單。
- 找到一個設定檔時直接讀取；找到多個時依修改時間排序，由使用者選擇。找不到時可按「自行選擇檔案…」。
- 搜尋與讀取不會修改或上傳任何檔案。
- 編輯完成後按「儲存設定檔」寫回來源檔案，或按「另存新檔…」選擇位置。
- 每次寫回來源檔案前都會以系統對話框確認，提醒先關閉遊戲；若檔案在讀取後 `mtime` 變動，對話框會顯示警告。
- 覆寫既有檔案前，會把原檔備份到 Tauri 的 `app_data_dir/backups/`，保留最新 20 份。
- 寫入時先檢查內容是否為有效 JSON 且含 `deckShelfData` 欄位，再寫入暫存檔（`.tmp`）後取代原檔。
- **工作坊卡包**（`src-tauri/src/workshop.rs`）：與設定檔共用同意。從 Steam 的 `libraryfolders.vdf` 找出遊戲庫，讀取 `<遊戲庫>/steamapps/workshop/content/2976890/<ID>/pack.json`。找不到時可按「自行選擇資料夾…」（記於 `app_data_dir/workshop-dirs.json`）。工作坊卡包僅供讀取，可複製到「我的卡包」。
- **檔案存取白名單**：`desktop_read` 僅允許讀取搜尋到或使用者透過系統對話框選擇的檔案。
- **檢查更新**（`src-tauri/src/lib.rs`）：查詢 `https://api.github.com/repos/pig23866/disasterpr-editor-tauri/releases/latest`（`User-Agent: disasterpr-editor-tauri/<version>`），並以字串 `latest != version` 判斷（目前 `tauri.conf.json` 版本為 `0.1.11`）。

`src-tauri/src/gamepaths.rs` 搜尋設定檔的位置：

| 平台 | 位置 |
| --- | --- |
| Windows | `%USERPROFILE%\AppData\LocalLow\TamaniDamani\DisasterPRPlus\settings.json` |
| macOS | `~/Library/Application Support/TamaniDamani/DisasterPRPlus/settings.json`、`~/Library/Application Support/CrossOver/Bottles/*/drive_c/users/*/AppData/LocalLow/TamaniDamani/DisasterPRPlus/settings.json` |
| Linux | `$XDG_CONFIG_HOME/unity3d/TamaniDamani/DisasterPRPlus/settings.json`（預設 `~/.config/unity3d/...`） |

`src-tauri/src/workshop.rs` 掃描 Steam 根目錄：

| 平台 | 位置 |
| --- | --- |
| Windows | 登錄檔 `HKCU\Software\Valve\Steam\SteamPath`、`HKLM\SOFTWARE\WOW6432Node\Valve\Steam\InstallPath`、`C:\Program Files (x86)\Steam`、`C:\Program Files\Steam` |
| 非 Windows | `~/.local/share/Steam`、`~/.steam/steam`、`~/Library/Application Support/Steam` |

### 卡包來源

每個卡包會記錄最早是從哪裡來的，顯示在卡包資訊的「來源」：新建立、手動匯入（檔案名稱或貼上的內容）、遊戲設定檔（檔案與欄位）、Steam 工作坊（卡包名稱與 ID）、複製（來源卡包）、合併（各來源卡包）。之後編輯卡包內容不會改變來源；按一下「來源」可以手動修改類型與說明（例如補上原作者或網址）。舊版編輯器建立的卡包顯示為「未記錄」。

### 儲存

所有卡包會自動儲存在瀏覽器的 Local Storage（鍵名 `disasterpr-editor:library`，開啟中的設定檔為 `disasterpr-editor:settings`，各卡包的試玩歷史紀錄為 `disasterpr-editor:play-history:<id>`），重新整理或關閉頁面都不會遺失，左側列表下方會顯示儲存空間使用量進度條與儲存狀態。

- 資料只存在目前這個環境的儲存空間，不會上傳；清除資料、換瀏覽器或裝置就看不到，重要的卡包請匯出備份。
- 同時開多個分頁時，任一分頁的修改會同步到其他分頁。
- 儲存空間不足或禁止使用 Local Storage 時，會顯示警告。
- 舊版編輯器暫存的單一卡包會在第一次開啟時自動移到卡包列表。
- 頁尾有[隱私權政策](PRIVACY.md)的連結。

## 專案結構

```
index.html                          頁面（已於 js/app.js 前載入 js/tauri-shim.js）
css/style.css                       樣式
assets/icon.svg                     網頁圖示
js/cardpack.js                      核心邏輯：單一卡包的解析、驗證、輸出、顏色與智慧填空、分包與 HTML 預覽（不依賴 DOM）
js/game.js                          填空派對試玩邏輯、歷史紀錄、儲存空間計算與 Canvas 造句圖片匯出
js/library.js                       多卡包管理與儲存（不依賴 DOM）
js/settings.js                      遊戲設定檔的解析與輸出（不依賴 DOM）
js/workshop.js                      工作坊卡包（pack.json）轉換為一般卡包（不依賴 DOM）
js/update.js                        前端更新檢查輔助模組（指向 pig23866/disasterpr-editor-tauri）
js/history.js                       變更歷史
js/tauri-shim.js                    Tauri 2 前端橋接層（提供 window.desktop）
js/app.js                           編輯器介面
scripts/stage-web.mjs               複製純前端靜態檔案至 dist-web/
scripts/after-pack.mjs              保留自上游的 Electron 打包腳本（本版不使用）
scripts/build-version.mjs           保留自上游的版本號腳本（本版不使用）
build/icon.png                      去背後的 1024×1024 圖示
build/icon-transparent.png          與 build/icon.png 相同的去背圖示
.github/workflows/build.yml         GitHub Actions Windows 原生 MSVC 編譯與發布流程
.github/workflows/pages.yml         GitHub Pages 網頁版自動部署流程
src-tauri/Cargo.toml                Rust 相依與建置設定
src-tauri/tauri.conf.json           Tauri 2 視窗、圖示與打包設定（含 additionalBrowserArgs）
src-tauri/build.rs                  僅於 windows + gnu 交叉編譯時內嵌 WebView2Loader.dll（MSVC 自動略過）
src-tauri/capabilities/default.json Tauri 權限設定
src-tauri/icons/                    各平台圖示（由 tauri-cli icon 產生）
src-tauri/vendor/                   供 windows + gnu 交叉編譯使用的官方 WebView2Loader.dll 與轉發層 C 檔
src-tauri/src/main.rs               程式進入點
src-tauri/src/lib.rs                Tauri commands（12 個 window.desktop API）
src-tauri/src/gamepaths.rs          設定檔路徑搜尋
src-tauri/src/settingsfile.rs       設定檔驗證、備份與暫存檔寫入
src-tauri/src/workshop.rs           Steam 工作坊掃描與讀取
package.json                        保留自上游的設定檔（不含 desktop/、tests/）
```

## 核心模組 `js/cardpack.js`

核心邏輯都在這個 ES Module 中，不依賴 DOM，可在瀏覽器或 Node.js 中重複使用。

```js
import { parsePack, serializePack, validatePack, createPack, createQuestion } from './js/cardpack.js';

const { pack, inputStyle, notices } = parsePack(clipboardText); // inputStyle: 'escaped' | 'raw' | 'ascii'
pack.answers.push('新答案');
pack.questions.push(createQuestion('今天的', '要感謝', '。'));

const issues = validatePack(pack);            // [{ severity, kind, index, field, message }]
const text = serializePack(pack);             // 新版 \uXXXX 樣式（預設）
const legacy = serializePack(pack, { style: 'raw' }); // 舊版樣式
```

主要 API：

| 函式 | 說明 |
| --- | --- |
| `parsePack(text)` | 解析匯出文字，回傳 `{ pack, inputStyle, notices }`；格式錯誤時丟出 `CardPackError` |
| `fromJSON(data)` | 從已解析的 JSON 值建立卡包並檢查結構 |
| `serializePack(pack, { style })` | 輸出為遊戲可匯入的單行 JSON；`style` 為 `'escaped'`（預設）或 `'raw'` |
| `toJSON(pack)` | 依遊戲欄位順序產生純物件 |
| `escapeNonAscii(json)` | 將 JSON 字串中的非 ASCII 字元轉為 `\uXXXX` |
| `detectInputStyle(text)` | 判斷輸入文字是新版、舊版或純 ASCII |
| `createPack(init)` / `createQuestion(a, b, c)` | 建立新卡包／題目 |
| `validatePack(pack)` / `validateAnswer(s)` / `validateQuestion(q)` | 驗證 |
| `questionToText(q, blank)` / `parseQuestionText(line)` | 題目與 `今天的___要感謝___。` 文字互轉（第三段文字留空時只有 1 個填答處） |
| `questionBlankCount(q)` | 題目在遊戲中的填答處數量（1 或 2） |
| `parseAnswerLines(text)` / `parseQuestionLines(text)` | 解析多行文字（批次新增用） |
| `mergePacks(packs, { label })` | 合併多個卡包為新卡包並剔除重複項目，回傳 `{ pack, stats }` |
| `addItemsToPack(target, { answers, questions })` | 將項目加入卡包，預設略過已存在的項目 |
| `answerKey(a)` / `questionKey(q)` / `dedupe(items, keyOf)` | 重複判斷（忽略前後空白） |
| `parseColoredText(raw)` / `formatColoredText(raw, color)` | 解析或套用／移除答案開頭的 `<#RRGGBB>` 顏色標籤 |
| `parseSmartQuestionText(line)` / `parseSmartQuestionLines(text)` | 智慧解析題目填答處（支援 `OO`、`〇〇`、`{}`、`[]`、`__`、`___`，避開英文單字內部） |
| `importItemsWithReport(target, sources)` | 將一或多個來源併入目標卡包、自動去重並回傳新增與重複明細 |
| `splitPack(pack, options)` | 依 `MAX_ANSWERS_PER_PACK`（`600`）／`MAX_QUESTIONS_PER_PACK`（`400`）自動拆分為編號卡包 |
| `packToHtmlPreview(pack)` | 輸出含色彩渲染與即時搜尋功能的獨立 HTML 卡牌庫預覽網頁 |

## 試玩與輔助模組 `js/game.js`

提供單人試玩「填空派對」的回合邏輯（不依賴 DOM，可在 Node.js 測試）、遊玩歷史存取、Local Storage 用量計算，以及瀏覽器端 Canvas 2D 造句圖片匯出。

主要 API：`createRoundState`、`selectHandAnswer`、`removeSlotAnswer`、`refreshRoundQuestion`、`redrawRoundHand`、`canSubmitRound`、`submitRound`、`loadPlayHistory`／`savePlayHistory`、`loadPlaySession`／`savePlaySession`、`measureStorageUsage`、`renderRecordToDataUrl`。

## 卡包庫模組 `js/library.js`

管理多個卡包並存入任何提供 `getItem` / `setItem` 的儲存空間（瀏覽器中為 `localStorage`）。

```js
import { createLibrary, addPack, getActiveEntry, saveLibrary, loadLibrary } from './js/library.js';

const lib = loadLibrary(localStorage)?.library ?? createLibrary();
addPack(lib, parsePack(text).pack);   // 新增並設為目前卡包
getActiveEntry(lib).pack.answers.push('新答案');
saveLibrary(localStorage, lib);       // 空間不足時丟出 CardPackError
```

主要 API：`createLibrary`、`addPack`、`getEntry`、`getActiveEntry`、`setActive`、`removeEntry`、`insertEntry`、`duplicateEntry`、`mergeEntries`、`touchEntry`、`createOrigin`／`setOrigin`／`describeOrigin`（卡包來源，`OriginType`）、`serializeLibrary`、`parseLibrary`、`loadLibrary`、`saveLibrary`。讀取時損毀的單一卡包會被略過並回報數量。

## 設定檔模組 `js/settings.js`

```js
import { parseSettings, buildSettings, pageToPack, packToPage } from './js/settings.js';

const doc = parseSettings(settingsText);          // { pages, selected, inputStyle, … }
const pages = [...doc.pages];
pages[2] = packToPage(myPack);                      // 將卡包放入第 3 個欄位
const text = buildSettings(doc, { pages, selected: [0, 2] }); // 其他設定逐字元保留
```

主要 API：`parseSettings`、`buildSettings`、`pageToPack`、`packToPage`、`isEmptyPage`、`emptyPage`、`linkSettingsToLibrary`（將設定檔卡包加入卡包庫）、`resolveSlots`（依欄位對應產生輸出內容）、`assignPacksToSlots`（將多個卡包依序放入欄位，`AssignMode.REPLACE`／`AssignMode.FILL`）、`scanTopLevelMembers`、`unescapeNonAscii`、`parseCommunitySelection`／`communityStatus`（工作坊卡包啟用清單，ID 以字串表示避免失去精度）。

未知欄位（包含圖片卡包內容）會原樣保留，匯出時接在已知欄位之後，因此「匯入 → 不修改 → 匯出」會得到與原文完全相同的內容。

## 開發

ES Module 無法從 `file://` 載入，本地瀏覽前端請用伺服器開啟：

```sh
npm start          # 等同 python3 -m http.server 8000，然後開啟 http://localhost:8000
```

`package.json` 保留自上游專案，其中的 `npm test`、`npm run desktop`、`npm run dist` 依賴的 `tests/` 與 `desktop/` 目錄未包含在此儲存庫中。Tauri 2 桌面版的建置方式（含 GitHub Actions `windows-latest` MSVC 自動編譯 [`.github/workflows/build.yml`](.github/workflows/build.yml)）請見 **[README-TAURI.md](README-TAURI.md)**。
