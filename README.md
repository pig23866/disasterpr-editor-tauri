<img src="assets/icon.svg" width="64" height="64" alt="">

# 災難公關卡包編輯器（Tauri 2 + WebView2 桌面版）

> [!TIP]
> 🌐 **網頁版（免安裝，開啟即用）**：**[https://pig23866.github.io/disasterpr-editor-tauri/](https://pig23866.github.io/disasterpr-editor-tauri/)**（支援任何現代瀏覽器）
>
> 本儲存庫最初源自 [felix920506/disasterpr-editor](https://github.com/felix920506/disasterpr-editor)，並已大幅改版與擴充為 **Tauri 2 + WebView2 桌面版**（目前僅提供 **Windows x64**，NSIS 安裝檔約 1.9 MB／單檔免安裝版約 4.75 MB）與 **GitHub Pages 網頁版**，完整支援 **`經典`／`簡報`／`動圖`** 三模式卡包編輯、Steam 工作坊 `mode: 0/1/2` 讀取與 6 種單人試玩模式（含反轉模式）。
> 下載位置、與原版（Electron）的差異與建置方式請見 **[README-TAURI.md](README-TAURI.md)** 與 **[Releases](https://github.com/pig23866/disasterpr-editor-tauri/releases/latest)**。

在瀏覽器或桌面視窗中編輯與試玩《災難公關》遊戲的自訂卡包。

> [!IMPORTANT]
> 本專案為第三方製作，和遊戲作者、發行商無任何關係。

本專案不收集任何遙測資料，卡包只儲存在你自己的裝置上。隱私權政策請見 [PRIVACY.md](PRIVACY.md)（其中包含原始上游專案保留之 Discord 機器人說明）。

## 目前支援範圍

| 項目 | 狀態 |
| --- | --- |
| 三種獨立卡包模式：**經典**（`general`）／**簡報**（`image`）／**動圖**（`gif`） | ✅ 嚴格分離管理，支援 `全部 / 經典 / 簡報 / 動圖` 分類篩選 |
| 遊戲「匯入／匯出」格式（剪貼簿、檔案、拖放） | ✅ 支援（含手動匯入 Steam 工作坊 `pack.json`） |
| 同時編輯多個卡包，分別匯入／匯出 | ✅ 支援 |
| 儲存在瀏覽器 Local Storage | ✅ 支援（自動儲存與空間用量進度條） |
| 合併多個卡包（同模式，剔除重複項目）、複製卡包 | ✅ 支援 |
| 從其他同模式卡包勾選匯入部分或全部項目 | ✅ 支援 |
| 比較兩個卡包的差異（類似 `diff`） | ✅ 支援 |
| 復原／重做、變更歷史（最多 100 步） | ✅ 支援 |
| 一次匯出多個卡包（合併成一個卡包，或放入遊戲設定檔） | ✅ 支援 |
| 新版輸出（`\uXXXX`）／舊版輸出（原始 Unicode 字元） | ✅ 支援（預設新版） |
| 自動修復被通訊軟體改動的 JSON（例如 `:[` 被換成 🙁、引號被換成 “ ”） | ✅ 支援 |
| 答案 `<#RRGGBB>` 顏色選擇器、智慧單欄輸入（`OO`／`〇〇`／`{}`／`[]`／`__`／`___`）與批量刪除 | ✅ 支援 |
| 單包上限（600 答案／400 題目）自動分包匯出、獨立 HTML 卡牌庫預覽匯出 | ✅ 支援 |
| 將外部題庫併入目前卡包並自動去重＋顯示重複明細報告 | ✅ 支援 |
| 簡報／動圖卡包編輯（情境卡 `imageQuestions`、圖片／動圖卡 `imageAnswers`） | ✅ 支援（縮圖預覽、批次新增、自動分包、HTML 預覽） |
| 單人試玩模式：**6 種玩法**（`經典`／`經典反轉`／`簡報`／`簡報反轉`／`動圖`／`動圖反轉`） | ✅ 支援多卡包複選合併、擴充包搭配、`經典反轉` `1張 / 2張` 切換、懸停即時預覽、動態白板字級、雙排不重疊手牌、歷史紀錄與 `.jpg` 圖片匯出 |
| GitHub Pages 網頁版（免安裝） | ✅ 支援（`main`／`master` 推送自動部署） |
| 遊戲設定檔 `settings.json`（經典文字卡包欄位） | ✅ 支援 |
| Windows 桌面版：經同意後自動尋找並讀取本機遊戲設定檔 | ✅ 支援 |
| Windows 桌面版：直接儲存回設定檔或另存新檔（覆寫前自動備份） | ✅ 支援 |
| Windows 桌面版：讀取 Steam 工作坊訂閱卡包（`mode: 0` 經典／`1` 簡報／`2` 動圖）並顯示啟用狀態 | ✅ 支援（分類篩選、`publicUrl` 自動對應、可複製到我的卡包） |

匯入時新舊兩種 JSON 字元格式都可以讀取，並會顯示偵測到的格式；匯出時可選擇新版或舊版，選擇會記在瀏覽器中。

## 測試狀態

| 平台／版本 | 狀態 |
| --- | --- |
| Windows x64（Tauri 2 `v0.1.11`，GitHub Actions `windows-latest` MSVC 原生編譯） | ✅ Actions 編譯與發布通過（尚未在實機完整測試所有功能） |
| 網頁版（GitHub Pages，`dist-web/`） | ✅ 已部署並驗證可開啟 |
| macOS／Linux（桌面版） | ⛔ 目前僅提供 Windows 桌面版（未提供其他平台建置） |

本版本問題可回報至 [pig23866/disasterpr-editor-tauri/issues](https://github.com/pig23866/disasterpr-editor-tauri/issues)；原始上游專案參考 [felix920506/disasterpr-editor](https://github.com/felix920506/disasterpr-editor)。

## 卡包規則

- **三種卡包模式（嚴格分開）**：
  - **經典模式（`mode: "general"`）**：僅包含 **題目（`questions`）＋ 答案（`answers`）**，不能混入情境卡或圖片／動圖卡。
  - **簡報模式（`mode: "image"`）**：僅包含 **情境（`imageQuestions`）＋ 圖片（`imageAnswers`）**，不能混入文字題目或答案。
  - **動圖模式（`mode: "gif"`）**：僅包含 **情境（`imageQuestions`）＋ 動圖（`imageAnswers`）**，不能混入文字題目或答案。
  - 新增卡包時需選擇模式；匯入時若偵測到同時含文字與圖片／動圖內容，會自動拆分為兩個獨立卡包。合併、從其他卡包勾選匯入與併入匯入皆限制僅限相同模式。
- **答案**：一個字串，不能是空的，也不能只有空格。
  - 支援 `<#RRGGBB>文字內容` 顏色標籤（例如 `<#FF5500>火焰答案`），標籤後不能沒有文字或只有空格。
- **題目**：`第一段文字 ＿＿ 第二段文字 ＿＿ 第三段文字`，對應 JSON 中的 `segmentA`、`segmentB`、`segmentC`。
  - 第三段文字可以留空；留空時遊戲只會顯示 1 個填答處（`第一段文字 ＿＿ 第二段文字`）。
  - 因此無法表示「第二個填答處後面沒有文字」的題目，例如 `關於＿＿和＿＿`。
  - 每段文字都不能「只有空格」；整個題目不能完全沒有文字。
- **圖片／動圖卡（`imageAnswers`）**：相容編輯器格式（`url`、`width`、`height`）與 Steam 工作坊格式（`publicUrl`，匯入時會自動補上 `url` 並保留 `fileName`、`gsUrl`、`publicUrl`、`timestampMs` 等原欄位）。
- **卡包名稱**（`label`）不能是空的。
- 重複的項目會顯示為「提醒」，不會阻擋匯出。

## 使用方式

1. **匯入卡包**：在遊戲中匯出卡包（或使用 Steam 工作坊的 `pack.json`），於編輯器按「匯入卡包」貼上、選檔或直接拖放進頁面。匯入對話框提供兩種方式：
   - **新增為獨立卡包**（預設）：一次選多個檔案時，每個檔案各自成為一個卡包，不會覆蓋現有卡包。
   - **併入目前卡包**：將單檔／多檔或貼上的 JSON 自動去重併入目前卡包，並在偵測到重複時彈出「匯入完成報告」列出重複明細。
2. **編輯卡片**：
   - **題目輸入模式**：可切換「三段式輸入」或「智慧單欄輸入」（使用 `OO`、`〇〇`、`{}`、`[]`、`__`、`___` 代表填答處，提供即時預覽並避免誤切 `Google`、`BOOK` 等英文單字）。
   - **答案顏色標籤**：新增列與既有答案列皆附帶 `<#RRGGBB>` 顏色選擇器與清除按鈕，支援即時彩色卡片預覽、重複檢查與字數過長提醒（建議不超過 50 字）。
   - **批次新增**：一次貼上多行；答案每行一個（支援 `<#RRGGBB>` 語法），題目每行一個並支援 `___`、`__`、`OO`、`〇〇`、`{}`、`[]` 作為填答處；簡報／動圖卡包亦支援批次新增情境與圖片／GIF 網址。
   - **批量管理與清空**：可切換「批量管理」勾選多筆或全選篩選結果後一鍵刪除，或在卡包資訊區按「清空內容」清除全部卡片（皆可復原）。
   - **分頁瀏覽**：大型卡包支援每頁 `50`／`200`／`全部` 切換。
3. **卡包列表與分類篩選**：左側「我的卡包」提供 **`全部 / 經典 / 簡報 / 動圖`** 分類篩選列並顯示各類數量，切換卡包後可新增（選擇經典／簡報／動圖模式）、複製或刪除（刪除後可在提示中按「復原」）。
   - **合併**：勾選兩個以上同模式卡包，建立新卡包並剔除重複項目（可選擇合併後刪除原卡包）。
   - **複製卡包**：以目前卡包的內容建立一個新卡包。
   - **比較**：選擇 A（舊）與 B（新）兩個卡包，類似 `diff` 列出刪除（−）與新增（＋）項目及名稱差異；支援「忽略順序」、完整顯示與「複製為 diff 文字」。
   - **從其他卡包匯入**：選擇同模式來源卡包，勾選要加入目前卡包的項目（可全選、搜尋），已存在的項目會標示「已存在」並略過。
4. **復原／重做**：左側列表下方的「↶ 復原」、「↷ 重做」可復原或重做任何修改，快速鍵為 `Ctrl+Z`／`Ctrl+Y`（macOS 為 `⌘Z`／`⌘⇧Z`）。按「變更歷史」可檢視最多 100 步修改並直接跳回任意狀態。
5. **匯出此卡包**：支援三種匯出模式：
   - **單一卡包 JSON**：選擇新版（`\uXXXX`）或舊版（原始字元）格式後複製到剪貼簿，或下載 `.json`／`.txt`。超過單包上限時會提示建議改用自動分包。
   - **自動分包**（上限 `600` 答案／`400` 題目）：自動拆分為編號卡包（`_01`、`_02`…），支援逐包複製或批次下載全部分包。
   - **HTML 預覽網頁**：輸出含色彩渲染、圖片縮圖與即時搜尋功能的獨立 `.html` 瀏覽檔案。
6. **匯出多個卡包**：勾選要匯出的卡包後可選擇：
   - **合併成一個卡包**（限同模式）：剔除重複項目後輸出單一卡包。
   - **放入遊戲設定檔**（限經典模式）：需先開啟 `settings.json`，可選擇「依序放入」或「只放入空欄位」並預覽結果。
7. **填空派對：單人試玩模式（6 種玩法）**：點擊頂部「▶ 開始試玩」進入簡化白板舞台：
   - 左上工具列拆分為獨立的 **`🎮 模式切換`**（`經典`／`經典反轉`／`簡報`／`簡報反轉`／`動圖`／`動圖反轉`）與 **`📦 選卡包`**（同模式複選合併抽牌，可搭配無情境卡的擴充包一起玩）。
   - **`經典反轉`**：白板右上支援 **`1張 / 2張`** 切換（嚴格符合條件才啟用：`1張` 需 ≥1 張答案＋單格題，`2張` 需 ≥2 張不同答案＋雙格題，不重複補齊）；2 張答案以 `；` 分隔。
   - **`簡報反轉`／`動圖反轉`**：白板顯示 1 張圖片／GIF 動圖，手牌改為情境文字卡。
   - **懸停即時預覽與動態字級**：反轉模式下將滑鼠移至下方手牌時，白板會即時預覽套入後的完整句子或情境配圖；白板文字依長度動態調整字級。
   - **不重疊雙排手牌**：底部 11 張手牌分為兩排獨立排列（第一排 5 張位於第二排 6 張上方，懸停微幅浮起）。
   - **紀錄與分享圖片**：提交後自動記入「紀錄」（反轉紀錄亦標示「經典反轉／簡報反轉」），可透過右上 `📷 存圖` 使用 Canvas 2D 匯出高畫質 `.jpg` 造句分享圖片。
8. **儲存空間用量**：左側欄下方顯示瀏覽器 Local Storage 使用量進度條（依使用率自動切換綠／黃／紅警示）。

### 遊戲設定檔

按頂端的「遊戲設定檔」開啟遊戲的 `settings.json`（也可以在「匯入卡包」中開啟或拖放，會自動辨識）。

- 設定檔中有內容的經典文字卡包欄位會加入「我的卡包」；列表中已有完全相同的卡包時會直接沿用，並標示「設定檔欄位 N」。
- 在設定檔對話框中，為每個欄位選擇要放入的經典卡包（或設為空欄位），並勾選「啟用」決定遊戲中要使用哪些欄位（對應 `selectedCustomDeckIndices`）。
- 編輯卡包後，按「下載設定檔」（或桌面版「儲存設定檔」）取得更新後的檔案；替換前請先關閉遊戲並備份。
- 只會改寫 `deckShelfData` 與 `selectedCustomDeckIndices`，其他遊戲設定與簡報卡包欄位（`imageDeckShelfData`）原樣保留。

### Windows 桌面版（Tauri 2）

目前桌面版僅發布 **Windows x64** 執行檔（原始碼中 `gamepaths.rs` 與 `workshop.rs` 保留跨平台路徑掃描邏輯）；介面亦已移除原上游專案的「回報問題」按鈕與新手教學導覽視窗。

本版透過 `js/tauri-shim.js` 將 `window.desktop` 轉接至 Rust 後端（`src-tauri/src/`）：

- 在「遊戲設定檔」對話框按「從電腦中尋找」，經使用者同意後記錄於 `app_data_dir/consent.json`，可隨時撤銷。
- 寫回來源檔案前會跳出確認對話框並偵測 `mtime` 變化；覆寫前自動備份至 `app_data_dir/backups/`（保留最新 20 份），並透過暫存檔（`.tmp`）原子取代。
- **Steam 工作坊卡包**（`src-tauri/src/workshop.rs`）：與設定檔共用同意，讀取 `<遊戲庫>/steamapps/workshop/content/2976890/<ID>/pack.json`。支援 **`全部 / 經典 / 簡報 / 動圖`** 分類篩選與 `mode: 0`（經典）、`mode: 1`（簡報）、`mode: 2` / `"gif"`（動圖）自動辨識與 `publicUrl` 對應，可一鍵複製到「我的卡包」（混合包自動拆分）。
- **檔案存取白名單**：`desktop_read` 僅允許讀取搜尋到或使用者透過系統對話框選擇的檔案。
- **檢查更新**（`src-tauri/src/lib.rs`）：查詢 `https://api.github.com/repos/pig23866/disasterpr-editor-tauri/releases/latest`（`User-Agent: disasterpr-editor-tauri/<version>`），並以字串 `latest != version` 判斷（目前 `tauri.conf.json` 版本為 `0.1.11`）。

### 卡包來源

每個卡包會記錄最早的來源：新建立、手動匯入、遊戲設定檔、Steam 工作坊（名稱與 ID）、複製、合併；按一下「來源」可手動修改類型與說明。

### 儲存

所有卡包自動儲存在瀏覽器 Local Storage（`disasterpr-editor:library`、`disasterpr-editor:settings`、`disasterpr-editor:play-history:<key>`），當前回合進度暫存於 `sessionStorage`（單一卡包沿用原 `entryId`，多卡包合併與反轉模式各自獨立保存不互相覆蓋）。

## 專案結構

```
index.html                          頁面（已於 js/app.js 前載入 js/tauri-shim.js）
css/style.css                       樣式（含簡化白板舞台、分類篩選列、三模式標籤樣式）
assets/icon.svg                     網頁圖示
js/cardpack.js                      核心邏輯：三模式（general/image/gif）解析、驗證、輸出、顏色與智慧填空、分包與 HTML 預覽
js/game.js                          試玩模式邏輯（正向／反轉、多卡包合併、動態字級）、歷史紀錄、儲存空間計算與 Canvas 匯出
js/library.js                       多卡包管理與儲存
js/settings.js                      遊戲設定檔（settings.json）解析與輸出
js/workshop.js                      Steam 工作坊卡包（pack.json，mode 0/1/2 與 publicUrl）轉換與偵測
js/update.js                        前端更新檢查輔助模組（指向 pig23866/disasterpr-editor-tauri）
js/history.js                       變更歷史
js/tauri-shim.js                    Tauri 2 前端橋接層（提供 window.desktop）
js/app.js                           編輯器與試玩介面控制
scripts/stage-web.mjs               複製純前端靜態檔案至 dist-web/
.github/workflows/build.yml         GitHub Actions Windows 原生 MSVC 編譯與發布流程
.github/workflows/pages.yml         GitHub Pages 網頁版自動部署流程
src-tauri/Cargo.toml                Rust 相依與建置設定
src-tauri/tauri.conf.json           Tauri 2 視窗、圖示與打包設定（含 additionalBrowserArgs）
src-tauri/build.rs                  僅於 windows + gnu 交叉編譯時內嵌 WebView2Loader.dll（MSVC 自動略過）
src-tauri/capabilities/default.json Tauri 權限設定
src-tauri/icons/                    各平台圖示（由 tauri-cli icon 產生）
src-tauri/vendor/                   供 windows + gnu 交叉編譯使用的 WebView2Loader.dll 與轉發層
src-tauri/src/main.rs               程式進入點
src-tauri/src/lib.rs                Tauri commands（12 個 window.desktop API）
src-tauri/src/gamepaths.rs          設定檔路徑搜尋
src-tauri/src/settingsfile.rs       設定檔驗證、備份與暫存檔寫入
src-tauri/src/workshop.rs           Steam 工作坊掃描與讀取
```

## 核心模組 API 摘要

- **`js/cardpack.js`**：`PACK_MODE`（`GENERAL` / `IMAGE` / `GIF`）、`isImagePack`、`isGifPack`、`isMediaPack`、`normalizePackMode`、`splitHybridPack`、`parsePack`、`fromJSON`、`serializePack`、`toJSON`、`createPack`、`createQuestion`、`createImageAnswer`、`validatePack`、`parseColoredText`／`formatColoredText`、`parseSmartQuestionText`／`parseSmartQuestionLines`、`mergePacks`、`addItemsToPack`、`importItemsWithReport`、`splitPack`、`packToHtmlPreview`。
- **`js/game.js`**：`createRoundState`、`createImageRoundState`、`getReverseTextAvailability`、`createReverseRoundState`、`createReverseImageRoundState`、`refreshRoundQuestion`、`refreshImageRoundQuestion`、`refreshReverseRoundPrompt`、`redrawRoundHand`、`redrawImageRoundHand`、`redrawReverseRoundHand`、`selectHandAnswer`、`removeSlotAnswer`、`canSubmitRound`、`submitRound`、`combinePlayablePacks`、`gameSelectionKey`、`computeWhiteboardFontSize`、`loadPlayHistory`／`savePlayHistory`、`loadPlaySession`／`savePlaySession`、`measureStorageUsage`、`renderRecordToDataUrl`、`renderImageRecordToDataUrl`。
- **`js/workshop.js`**：`looksLikeWorkshopPack`、`workshopInfo`、`workshopToPack`（支援 `mode: 0` / `1` / `2` / `'image'` / `'gif'` 及 `publicUrl` → `url` 自動對應）。
- **`js/library.js`**：`createLibrary`、`addPack`、`getEntry`、`getActiveEntry`、`setActive`、`removeEntry`、`duplicateEntry`、`mergeEntries`、`touchEntry`、`createOrigin`／`setOrigin`／`describeOrigin`、`loadLibrary`、`saveLibrary`。
- **`js/settings.js`**：`parseSettings`、`buildSettings`、`pageToPack`、`packToPage`、`linkSettingsToLibrary`、`resolveSlots`、`assignPacksToSlots`、`parseCommunitySelection`／`communityStatus`。

## 開發

ES Module 無法從 `file://` 載入，本地瀏覽前端請用伺服器開啟：

```sh
npm start          # 等同 python3 -m http.server 8000，然後開啟 http://localhost:8000
```

Tauri 2 桌面版的建置方式（含 GitHub Actions `windows-latest` MSVC 自動編譯 [`.github/workflows/build.yml`](.github/workflows/build.yml)）請見 **[README-TAURI.md](README-TAURI.md)**。
