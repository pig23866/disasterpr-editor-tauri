mod gamepaths;
mod settingsfile;
mod workshop;

use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{AppHandle, Manager, State};
#[allow(unused_imports)]
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
#[allow(unused_imports)]
use tauri_plugin_opener::OpenerExt;

#[allow(unused_imports)]
use gamepaths::{default_dialog_dir, describe_patterns, file_mtime_ms, find_settings_files, FoundSettingsFile, LocationPattern};
#[allow(unused_imports)]
use settingsfile::{write_settings_file, SavedFileResult, DEFAULT_KEEP_BACKUPS};
use workshop::{find_workshop_dirs, read_workshop_dir, read_workshop_dirs, WorkshopDirInfo, WorkshopResult};

const MAX_SETTINGS_BYTES: u64 = 32 * 1024 * 1024;
const GITHUB_RELEASES_API: &str = "https://api.github.com/repos/pig23866/disasterpr-editor-tauri/releases/latest";

#[derive(Default)]
struct AppState {
    allowed_files: Mutex<HashSet<PathBuf>>,
    workshop_items: Mutex<HashMap<String, PathBuf>>,
    /// 僅本次執行期間有效的授權覆寫：Some(true)=允許一次，Some(false)=本次拒絕，None=依 consent.json 判斷
    session_consent: Mutex<Option<bool>>,
    #[cfg(desktop)]
    window_state: Mutex<Option<WindowState>>,
}

#[cfg(desktop)]
#[derive(Serialize, Deserialize, Debug, Clone)]
struct WindowState {
    x: i32,
    y: i32,
    width: u32,
    height: u32,
    #[serde(default)]
    maximized: bool,
}

#[cfg(desktop)]
fn window_state_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app_data_dir(app)?.join("window-state.json"))
}

#[cfg(desktop)]
fn load_window_state(app: &AppHandle) -> Option<WindowState> {
    let p = window_state_path(app).ok()?;
    let text = fs::read_to_string(p).ok()?;
    let ws: WindowState = serde_json::from_str(&text).ok()?;
    if ws.width < 360 || ws.height < 480 {
        return None;
    }
    Some(ws)
}

#[cfg(desktop)]
fn save_window_state(app: &AppHandle, ws: &WindowState) {
    let Ok(p) = window_state_path(app) else { return };
    let Some(parent) = p.parent() else { return };
    let _ = fs::create_dir_all(parent);
    let Ok(body) = serde_json::to_string_pretty(ws) else { return };
    let tmp = p.with_extension("json.tmp");
    if fs::write(&tmp, body.as_bytes()).is_ok() {
        if fs::rename(&tmp, &p).is_err() {
            if p.exists() {
                let _ = fs::remove_file(&p);
            }
            if fs::rename(&tmp, &p).is_err() {
                let _ = fs::remove_file(&tmp);
            }
        }
    }
}

#[cfg(desktop)]
fn is_window_rect_on_screen(window: &tauri::WebviewWindow, ws: &WindowState) -> bool {
    let Ok(monitors) = window.available_monitors() else { return false };
    if monitors.is_empty() {
        return false;
    }
    let wx1 = ws.x as i64;
    let wy1 = ws.y as i64;
    let wx2 = wx1 + ws.width as i64;
    let wy2 = wy1 + ws.height as i64;
    monitors.iter().any(|m| {
        let mp = m.position();
        let ms = m.size();
        let mx1 = mp.x as i64;
        let my1 = mp.y as i64;
        let mx2 = mx1 + ms.width as i64;
        let my2 = my1 + ms.height as i64;
        // 至少有 100×80 像素落在某個螢幕內，避免視窗跑出畫面外或螢幕拔除後找不到
        let overlap_w = wx2.min(mx2) - wx1.max(mx1);
        let overlap_h = wy2.min(my2) - wy1.max(my1);
        overlap_w >= 100 && overlap_h >= 80
    })
}

#[cfg(desktop)]
fn capture_window_state(window: &tauri::WebviewWindow, app_state: &AppState) {
    if window.is_minimized().unwrap_or(false) {
        return;
    }
    let maximized = window.is_maximized().unwrap_or(false);
    let Ok(mut guard) = app_state.window_state.lock() else { return };
    if maximized {
        if let Some(prev) = guard.as_mut() {
            prev.maximized = true;
            return;
        }
    }
    let Ok(pos) = window.outer_position() else { return };
    let Ok(size) = window.inner_size() else { return };
    if size.width < 360 || size.height < 480 {
        return;
    }
    *guard = Some(WindowState {
        x: pos.x,
        y: pos.y,
        width: size.width,
        height: size.height,
        maximized,
    });
}

#[cfg(desktop)]
fn persist_window_state(app: &AppHandle) {
    let state = app.state::<AppState>();
    let snapshot = state.window_state.lock().ok().and_then(|g| g.clone());
    if let Some(ws) = snapshot {
        save_window_state(app, &ws);
    }
}

#[cfg(desktop)]
fn setup_window_state(app: &AppHandle) {
    let Some(window) = app.get_webview_window("main") else { return };
    if let Some(ws) = load_window_state(app) {
        if is_window_rect_on_screen(&window, &ws) {
            let _ = window.set_size(tauri::PhysicalSize::new(ws.width, ws.height));
            let _ = window.set_position(tauri::PhysicalPosition::new(ws.x, ws.y));
            if let Ok(mut guard) = app.state::<AppState>().window_state.lock() {
                *guard = Some(ws.clone());
            }
        }
        if ws.maximized {
            let _ = window.maximize();
        }
    }
    let app_handle = app.clone();
    let win_clone = window.clone();
    window.on_window_event(move |event| match event {
        tauri::WindowEvent::Moved(_) | tauri::WindowEvent::Resized(_) => {
            capture_window_state(&win_clone, &app_handle.state::<AppState>());
        }
        tauri::WindowEvent::CloseRequested { .. } | tauri::WindowEvent::Focused(false) => {
            capture_window_state(&win_clone, &app_handle.state::<AppState>());
            persist_window_state(&app_handle);
        }
        _ => {}
    });
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct BuildInfo {
    dev: bool,
    version: Option<String>,
    commit: Option<String>,
    label: String,
    commit_url: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DesktopInfo {
    platform: String,
    version: String,
    build: BuildInfo,
    consent: bool,
    consent_state: String,
    locations: Vec<LocationPattern>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ConsentResult {
    consent: bool,
    consent_state: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct FindSettingsResult {
    consent: bool,
    files: Vec<FoundSettingsFile>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ReadSettingsResult {
    path: String,
    name: String,
    text: String,
    mtime_ms: f64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateCheckResult {
    status: String,
    current: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    latest: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    tag: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    message: Option<String>,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ConsentFile {
    read_game_settings: bool,
    #[serde(default)]
    decision: Option<String>,
    at: String,
}

#[derive(Serialize, Deserialize)]
struct WorkshopDirsFile {
    dirs: Vec<String>,
}

fn app_data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map_err(|e| format!("無法取得應用程式資料目錄：{e}"))
}

fn consent_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app_data_dir(app)?.join("consent.json"))
}

fn workshop_dirs_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app_data_dir(app)?.join("workshop-dirs.json"))
}

fn backup_dir(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app_data_dir(app)?.join("backups"))
}

fn load_consent_decision(app: &AppHandle) -> &'static str {
    let Ok(p) = consent_path(app) else { return "unset" };
    let Ok(text) = fs::read_to_string(p) else { return "unset" };
    let Ok(c) = serde_json::from_str::<ConsentFile>(&text) else { return "unset" };
    match c.decision.as_deref() {
        Some("allow") => "allow",
        Some("deny") => "deny",
        _ => {
            if c.read_game_settings {
                "allow"
            } else {
                "unset"
            }
        }
    }
}

fn save_consent_decision(app: &AppHandle, decision: Option<&str>) -> Result<(), String> {
    let p = consent_path(app)?;
    match decision {
        Some(d @ ("allow" | "deny")) => {
            if let Some(parent) = p.parent() {
                fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            let body = serde_json::to_string(&ConsentFile {
                read_game_settings: d == "allow",
                decision: Some(d.to_string()),
                at: chrono::Utc::now().to_rfc3339(),
            })
            .map_err(|e| e.to_string())?;
            fs::write(p, body).map_err(|e| e.to_string())?;
        }
        _ => {
            if p.exists() {
                let _ = fs::remove_file(p);
            }
        }
    }
    Ok(())
}

fn effective_consent_state(app: &AppHandle, state: &AppState) -> &'static str {
    if let Ok(guard) = state.session_consent.lock() {
        match *guard {
            Some(true) => return "once",
            Some(false) => return "deny",
            None => {}
        }
    }
    load_consent_decision(app)
}

fn is_consent_granted(app: &AppHandle, state: &AppState) -> bool {
    matches!(effective_consent_state(app, state), "allow" | "once")
}

fn clear_session_consent(state: &AppState) {
    if let Ok(mut guard) = state.session_consent.lock() {
        *guard = None;
    }
}

fn set_session_consent(state: &AppState, value: Option<bool>) {
    if let Ok(mut guard) = state.session_consent.lock() {
        *guard = value;
    }
}

fn load_chosen_workshop_dirs(app: &AppHandle) -> Vec<PathBuf> {
    let Ok(p) = workshop_dirs_path(app) else { return Vec::new() };
    let Ok(text) = fs::read_to_string(p) else { return Vec::new() };
    serde_json::from_str::<WorkshopDirsFile>(&text)
        .map(|f| f.dirs.into_iter().map(PathBuf::from).filter(|d| d.is_absolute()).collect())
        .unwrap_or_default()
}

fn save_chosen_workshop_dirs(app: &AppHandle, dirs: &[PathBuf]) -> Result<(), String> {
    let p = workshop_dirs_path(app)?;
    if let Some(parent) = p.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let body = serde_json::to_string(&WorkshopDirsFile {
        dirs: dirs.iter().map(|d| d.to_string_lossy().into_owned()).collect(),
    })
    .map_err(|e| e.to_string())?;
    fs::write(p, body).map_err(|e| e.to_string())
}

fn read_settings_file_inner(file: &Path) -> Result<ReadSettingsResult, String> {
    let meta = fs::metadata(file).map_err(|e| format!("無法讀取檔案資訊：{e}"))?;
    if !meta.is_file() {
        return Err("不是檔案".into());
    }
    if meta.len() > MAX_SETTINGS_BYTES {
        return Err("檔案太大，不像是遊戲設定檔".into());
    }
    let text = fs::read_to_string(file).map_err(|e| format!("無法讀取檔案：{e}"))?;
    let name = file
        .file_name()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or_else(|| "settings.json".into());
    let mtime_ms = file_mtime_ms(file).unwrap_or(0.0);
    Ok(ReadSettingsResult {
        path: file.to_string_lossy().into_owned(),
        name,
        text,
        mtime_ms,
    })
}

fn store_workshop_items(state: &State<'_, AppState>, items: &[workshop::WorkshopItem]) {
    if let Ok(mut map) = state.workshop_items.lock() {
        map.clear();
        for item in items {
            map.insert(item.file_id.clone(), item.pack_path.clone());
        }
    }
}

fn scan_workshop_inner(app: &AppHandle, state: &State<'_, AppState>, include_auto: bool) -> WorkshopResult {
    let mut dirs = if include_auto { find_workshop_dirs() } else { Vec::new() };
    for chosen in load_chosen_workshop_dirs(app) {
        let p = chosen.to_string_lossy().into_owned();
        if !dirs.iter().any(|d| d.path == p) {
            dirs.push(WorkshopDirInfo {
                label: "自行選擇".into(),
                path: p,
            });
        }
    }
    let items = read_workshop_dirs(&dirs);
    store_workshop_items(state, &items);
    WorkshopResult {
        consent: include_auto,
        dirs,
        items,
    }
}

fn current_platform() -> &'static str {
    if cfg!(target_os = "windows") {
        "win32"
    } else if cfg!(target_os = "macos") {
        "darwin"
    } else if cfg!(target_os = "android") {
        "android"
    } else if cfg!(target_os = "ios") {
        "ios"
    } else {
        "linux"
    }
}

#[tauri::command]
fn desktop_info(app: AppHandle, state: State<'_, AppState>) -> DesktopInfo {
    let version = app.package_info().version.to_string();
    let is_dev = cfg!(debug_assertions);
    let consent_state = effective_consent_state(&app, &state);
    DesktopInfo {
        platform: current_platform().into(),
        version: version.clone(),
        build: BuildInfo {
            dev: is_dev,
            version: if is_dev { None } else { Some(version.clone()) },
            commit: None,
            label: if is_dev { format!("{version}-dev") } else { version },
            commit_url: None,
        },
        consent: matches!(consent_state, "allow" | "once"),
        consent_state: consent_state.into(),
        locations: describe_patterns(),
    }
}

#[tauri::command]
fn desktop_set_consent(
    app: AppHandle,
    state: State<'_, AppState>,
    decision: String,
) -> Result<ConsentResult, String> {
    match decision.as_str() {
        "allow" => {
            save_consent_decision(&app, Some("allow"))?;
            clear_session_consent(&state);
        }
        "once" => {
            // 允許一次：不寫入磁碟，重開編輯器後會再次詢問
            save_consent_decision(&app, None)?;
            set_session_consent(&state, Some(true));
        }
        "deny" => {
            // 拒絕：記住決定以免每次啟動打擾；使用者仍可隨時主動變更授權或手動選檔
            save_consent_decision(&app, Some("deny"))?;
            set_session_consent(&state, Some(false));
        }
        "reset" => {
            save_consent_decision(&app, None)?;
            clear_session_consent(&state);
        }
        _ => return Err("不支援的授權選項".into()),
    }
    let consent_state = effective_consent_state(&app, &state);
    Ok(ConsentResult {
        consent: matches!(consent_state, "allow" | "once"),
        consent_state: consent_state.into(),
    })
}

#[tauri::command]
fn desktop_find(app: AppHandle, state: State<'_, AppState>) -> FindSettingsResult {
    if !is_consent_granted(&app, &state) {
        return FindSettingsResult {
            consent: false,
            files: Vec::new(),
        };
    }
    let files = find_settings_files();
    if let Ok(mut allowed) = state.allowed_files.lock() {
        for f in &files {
            allowed.insert(PathBuf::from(&f.path));
        }
    }
    FindSettingsResult {
        consent: true,
        files,
    }
}

#[tauri::command]
fn desktop_read(state: State<'_, AppState>, file: String) -> Result<ReadSettingsResult, String> {
    let path = PathBuf::from(&file);
    let ok = state
        .allowed_files
        .lock()
        .map(|set| set.contains(&path))
        .unwrap_or(false);
    if !ok {
        return Err("只能讀取搜尋到或自行選擇的設定檔".into());
    }
    read_settings_file_inner(&path)
}

#[allow(unused_variables)]
#[tauri::command]
fn desktop_choose(
    app: AppHandle,
    state: State<'_, AppState>,
    default_path: Option<String>,
) -> Result<Option<ReadSettingsResult>, String> {
    #[cfg(not(desktop))]
    {
        Ok(None)
    }
    #[cfg(desktop)]
    {
        let start_dir = default_path
            .map(PathBuf::from)
            .filter(|p| p.is_absolute())
            .and_then(|p| if p.is_dir() { Some(p) } else { p.parent().map(Path::to_path_buf) })
            .unwrap_or_else(default_dialog_dir);

        let picked = app
            .dialog()
            .file()
            .set_title("選擇遊戲設定檔")
            .set_directory(start_dir)
            .add_filter("遊戲設定檔", &["json"])
            .blocking_pick_file();

        let Some(file_path) = picked.and_then(|p| p.into_path().ok()) else {
            return Ok(None);
        };
        if let Ok(mut allowed) = state.allowed_files.lock() {
            allowed.insert(file_path.clone());
        }
        read_settings_file_inner(&file_path).map(Some)
    }
}

#[allow(unused_variables)]
#[tauri::command]
fn desktop_save(
    app: AppHandle,
    state: State<'_, AppState>,
    file: String,
    text: String,
    expected_mtime_ms: Option<f64>,
) -> Result<SavedFileResult, String> {
    #[cfg(not(desktop))]
    {
        Err("行動版不支援本機檔案系統操作".into())
    }
    #[cfg(desktop)]
    {
        let path = PathBuf::from(&file);
        if !path.is_absolute() || !file.to_lowercase().ends_with(".json") {
            return Err("設定檔路徑不正確".into());
        }

        let exists = path.is_file();
        let bdir = backup_dir(&app)?;
        let mut detail = format!("{file}\n\n");
        if exists {
            detail.push_str("只會更新卡包相關欄位，遊戲的其他設定、統計與工作坊狀態會自動保留最新內容。\n\n");
        } else {
            detail.push_str("這個位置目前沒有檔案，將會建立新的設定檔。\n\n");
        }
        detail.push_str("請先關閉遊戲：遊戲執行中可能不會重新讀取，或是在關閉遊戲時把檔案寫回去。");
        if exists {
            detail.push_str(&format!("\n原本的檔案會先備份到：{}", bdir.display()));
        }

        let confirmed = app
            .dialog()
            .message(detail)
            .title("儲存設定檔")
            .kind(MessageDialogKind::Info)
            .buttons(MessageDialogButtons::OkCancelCustom("儲存".into(), "取消".into()))
            .blocking_show();

        if !confirmed {
            return Ok(SavedFileResult {
                saved: false,
                path: String::new(),
                name: String::new(),
                mtime_ms: 0.0,
                backup_path: None,
                merged: false,
                text: None,
            });
        }

        let res = write_settings_file(&path, &text, Some(&bdir), DEFAULT_KEEP_BACKUPS)?;
        if let Ok(mut allowed) = state.allowed_files.lock() {
            allowed.insert(path);
        }
        Ok(res)
    }
}

#[allow(unused_variables)]
#[tauri::command]
fn desktop_save_as(
    app: AppHandle,
    state: State<'_, AppState>,
    text: String,
    default_path: Option<String>,
) -> Result<SavedFileResult, String> {
    #[cfg(not(desktop))]
    {
        Err("行動版不支援本機檔案系統操作".into())
    }
    #[cfg(desktop)]
    {
        let mut builder = app
            .dialog()
            .file()
            .set_title("另存設定檔")
            .add_filter("遊戲設定檔", &["json"]);

        if let Some(dp) = default_path {
            let p = PathBuf::from(&dp);
            if p.is_absolute() {
                if let Some(parent) = p.parent() {
                    builder = builder.set_directory(parent);
                }
                if let Some(name) = p.file_name().and_then(|s| s.to_str()) {
                    builder = builder.set_file_name(name);
                }
            } else if !dp.is_empty() {
                builder = builder.set_directory(default_dialog_dir()).set_file_name(&dp);
            }
        } else {
            builder = builder
                .set_directory(default_dialog_dir())
                .set_file_name("settings.json");
        }

        let Some(file_path) = builder.blocking_save_file().and_then(|p| p.into_path().ok()) else {
            return Ok(SavedFileResult {
                saved: false,
                path: String::new(),
                name: String::new(),
                mtime_ms: 0.0,
                backup_path: None,
                merged: false,
                text: None,
            });
        };

        let bdir = backup_dir(&app)?;
        let res = write_settings_file(&file_path, &text, Some(&bdir), DEFAULT_KEEP_BACKUPS)?;
        if let Ok(mut allowed) = state.allowed_files.lock() {
            allowed.insert(file_path);
        }
        Ok(res)
    }
}

#[tauri::command]
fn desktop_workshop(app: AppHandle, state: State<'_, AppState>) -> WorkshopResult {
    if !is_consent_granted(&app, &state) {
        return scan_workshop_inner(&app, &state, false);
    }
    scan_workshop_inner(&app, &state, true)
}

#[allow(unused_variables)]
#[tauri::command]
fn desktop_workshop_choose(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Option<WorkshopResult>, String> {
    #[cfg(not(desktop))]
    {
        Ok(None)
    }
    #[cfg(desktop)]
    {
        let picked = app
            .dialog()
            .file()
            .set_title("選擇 Steam 工作坊資料夾（workshop/content/2976890）")
            .set_directory(default_dialog_dir())
            .blocking_pick_folder();

        let Some(dir) = picked.and_then(|p| p.into_path().ok()) else {
            return Ok(None);
        };
        if read_workshop_dir(&dir).is_empty() {
            return Err("這個資料夾中找不到工作坊卡包（pack.json）".into());
        }
        let mut chosen = load_chosen_workshop_dirs(&app);
        if !chosen.contains(&dir) {
            chosen.push(dir);
            save_chosen_workshop_dirs(&app, &chosen)?;
        }
        let include_auto = is_consent_granted(&app, &state);
        Ok(Some(scan_workshop_inner(&app, &state, include_auto)))
    }
}

#[allow(unused_variables)]
#[tauri::command]
fn desktop_workshop_reveal(
    app: AppHandle,
    state: State<'_, AppState>,
    file_id: String,
) -> Result<(), String> {
    #[cfg(not(desktop))]
    {
        Ok(())
    }
    #[cfg(desktop)]
    {
        let target = state
            .workshop_items
            .lock()
            .ok()
            .and_then(|m| m.get(&file_id).cloned());
        if let Some(pack_path) = target {
            app.opener()
                .reveal_item_in_dir(&pack_path)
                .map_err(|e| format!("無法在檔案總管中顯示：{e}"))?;
        }
        Ok(())
    }
}

#[allow(unused_variables)]
#[tauri::command]
fn desktop_reveal(app: AppHandle, file: String) -> Result<(), String> {
    #[cfg(not(desktop))]
    {
        Ok(())
    }
    #[cfg(desktop)]
    {
        let path = PathBuf::from(&file);
        if path.is_absolute() && file.to_lowercase().ends_with(".json") && path.exists() {
            app.opener()
                .reveal_item_in_dir(&path)
                .map_err(|e| format!("無法在檔案總管中顯示：{e}"))?;
        }
        Ok(())
    }
}

#[tauri::command]
fn desktop_revoke(app: AppHandle, state: State<'_, AppState>) -> Result<bool, String> {
    save_consent_decision(&app, None)?;
    clear_session_consent(&state);
    if let Ok(p) = workshop_dirs_path(&app) {
        let _ = fs::remove_file(p);
    }
    Ok(true)
}

#[tauri::command]
async fn desktop_check_update(app: AppHandle) -> UpdateCheckResult {
    let version = app.package_info().version.to_string();
    if cfg!(debug_assertions) {
        return UpdateCheckResult {
            status: "dev".into(),
            current: format!("{version}-dev"),
            latest: None,
            tag: None,
            name: None,
            url: None,
            message: None,
        };
    }

    let client = match reqwest::Client::builder()
        .user_agent(format!("disasterpr-editor-tauri/{version}"))
        .build()
    {
        Ok(c) => c,
        Err(e) => {
            return UpdateCheckResult {
                status: "error".into(),
                current: version,
                latest: None,
                tag: None,
                name: None,
                url: None,
                message: Some(e.to_string()),
            }
        }
    };

    let resp = match client.get(GITHUB_RELEASES_API).send().await {
        Ok(r) => r,
        Err(e) => {
            return UpdateCheckResult {
                status: "error".into(),
                current: version,
                latest: None,
                tag: None,
                name: None,
                url: None,
                message: Some(e.to_string()),
            }
        }
    };

    let json: serde_json::Value = match resp.json().await {
        Ok(j) => j,
        Err(e) => {
            return UpdateCheckResult {
                status: "error".into(),
                current: version,
                latest: None,
                tag: None,
                name: None,
                url: None,
                message: Some(e.to_string()),
            }
        }
    };

    let tag = json.get("tag_name").and_then(|v| v.as_str()).unwrap_or("").to_string();
    let latest = tag.trim_start_matches('v').to_string();
    let url = json.get("html_url").and_then(|v| v.as_str()).map(|s| s.to_string());
    let name = json.get("name").and_then(|v| v.as_str()).map(|s| s.to_string());

    let available = !latest.is_empty() && latest != version;
    UpdateCheckResult {
        status: if available { "available" } else { "latest" }.into(),
        current: version,
        latest: if latest.is_empty() { None } else { Some(latest) },
        tag: if tag.is_empty() { None } else { Some(tag) },
        name,
        url,
        message: None,
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct StorageStatsResult {
    keys: Vec<String>,
    total_bytes: u64,
    dir: String,
}

fn storage_dir(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app_data_dir(app)?.join("storage"))
}

fn storage_key_to_filename(key: &str) -> Result<String, String> {
    if key.is_empty() || key.len() > 200 {
        return Err("儲存鍵名稱長度不合法".into());
    }
    if !key.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, ':' | '.' | '_' | '-' | ',')) {
        return Err("儲存鍵名稱包含不允許的字元".into());
    }
    if key.contains("..") {
        return Err("儲存鍵名稱不允許包含 ..".into());
    }
    Ok(format!("{}.json", key.replace(':', "__")))
}

fn storage_filename_to_key(file_name: &str) -> Option<String> {
    let stem = file_name.strip_suffix(".json")?;
    Some(stem.replace("__", ":"))
}

fn storage_file_path(app: &AppHandle, key: &str) -> Result<PathBuf, String> {
    Ok(storage_dir(app)?.join(storage_key_to_filename(key)?))
}

#[tauri::command]
fn storage_get(app: AppHandle, key: String) -> Result<Option<String>, String> {
    let path = storage_file_path(&app, &key)?;
    if !path.is_file() {
        return Ok(None);
    }
    let text = fs::read_to_string(&path).map_err(|e| format!("無法讀取資料檔：{e}"))?;
    Ok(Some(text))
}

#[tauri::command]
fn storage_set(app: AppHandle, key: String, value: String) -> Result<bool, String> {
    let path = storage_file_path(&app, &key)?;
    let dir = path.parent().ok_or_else(|| "無效的儲存路徑".to_string())?;
    fs::create_dir_all(dir).map_err(|e| format!("無法建立資料目錄：{e}"))?;
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, value.as_bytes()).map_err(|e| format!("無法寫入暫存資料檔：{e}"))?;
    if fs::rename(&tmp, &path).is_err() {
        if path.exists() {
            let _ = fs::remove_file(&path);
        }
        fs::rename(&tmp, &path).map_err(|e| {
            let _ = fs::remove_file(&tmp);
            format!("無法取代資料檔：{e}")
        })?;
    }
    Ok(true)
}

#[tauri::command]
fn storage_remove(app: AppHandle, key: String) -> Result<bool, String> {
    let path = storage_file_path(&app, &key)?;
    if path.exists() {
        fs::remove_file(&path).map_err(|e| format!("無法刪除資料檔：{e}"))?;
    }
    Ok(true)
}

#[tauri::command]
fn storage_list_and_stats(app: AppHandle) -> Result<StorageStatsResult, String> {
    let dir = storage_dir(&app)?;
    let mut keys = Vec::new();
    let mut total_bytes: u64 = 0;
    if dir.is_dir() {
        let entries = fs::read_dir(&dir).map_err(|e| format!("無法讀取資料目錄：{e}"))?;
        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_file() {
                continue;
            }
            let Some(name) = path.file_name().and_then(|s| s.to_str()) else {
                continue;
            };
            let Some(key) = storage_filename_to_key(name) else {
                continue;
            };
            if let Ok(meta) = entry.metadata() {
                total_bytes = total_bytes.saturating_add(meta.len());
            }
            keys.push(key);
        }
    }
    keys.sort();
    Ok(StorageStatsResult {
        keys,
        total_bytes,
        dir: dir.to_string_lossy().into_owned(),
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AppState::default())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            #[cfg(desktop)]
            setup_window_state(app.handle());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            desktop_info,
            desktop_set_consent,
            desktop_find,
            desktop_read,
            desktop_choose,
            desktop_save,
            desktop_save_as,
            desktop_workshop,
            desktop_workshop_choose,
            desktop_workshop_reveal,
            desktop_reveal,
            desktop_revoke,
            desktop_check_update,
            storage_get,
            storage_set,
            storage_remove,
            storage_list_and_stats,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
