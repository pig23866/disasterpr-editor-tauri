use serde::Serialize;
use serde_json::Value;
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

use crate::gamepaths::file_mtime_ms;

pub const APP_ID: &str = "2976890";
pub const PACK_FILE: &str = "pack.json";
pub const MAX_PACK_BYTES: u64 = 16 * 1024 * 1024;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkshopDirInfo {
    pub label: String,
    pub path: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkshopItem {
    pub file_id: String,
    pub dir: String,
    pub mtime_ms: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub data: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    #[serde(skip_serializing)]
    pub pack_path: PathBuf,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkshopResult {
    pub consent: bool,
    pub dirs: Vec<WorkshopDirInfo>,
    pub items: Vec<WorkshopItem>,
}

/// 從 libraryfolders.vdf 簡易取出所有 "path" 欄位
pub fn parse_library_paths(vdf_text: &str) -> Vec<String> {
    let mut paths = Vec::new();
    let mut chars = vdf_text.chars().peekable();
    let mut tokens = Vec::new();

    while let Some(c) = chars.next() {
        if c == '"' {
            let mut s = String::new();
            while let Some(nc) = chars.next() {
                if nc == '\\' {
                    if let Some(esc) = chars.next() {
                        match esc {
                            'n' => s.push('\n'),
                            't' => s.push('\t'),
                            other => s.push(other),
                        }
                    }
                } else if nc == '"' {
                    break;
                } else {
                    s.push(nc);
                }
            }
            tokens.push(s);
        } else if c == '/' && chars.peek() == Some(&'/') {
            for nc in chars.by_ref() {
                if nc == '\n' {
                    break;
                }
            }
        }
    }

    let mut i = 0;
    while i + 1 < tokens.len() {
        if tokens[i].eq_ignore_ascii_case("path") && !tokens[i + 1].is_empty() {
            paths.push(tokens[i + 1].clone());
            i += 2;
        } else {
            i += 1;
        }
    }
    paths
}

#[cfg(target_os = "windows")]
fn windows_steam_path() -> Option<PathBuf> {
    use std::os::windows::process::CommandExt;
    use std::process::Command;

    const CREATE_NO_WINDOW: u32 = 0x08000000;
    for (key, name) in [
        (r"HKCU\Software\Valve\Steam", "SteamPath"),
        (r"HKLM\SOFTWARE\WOW6432Node\Valve\Steam", "InstallPath"),
    ] {
        if let Ok(out) = Command::new("reg")
            .args(["query", key, "/v", name])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
        {
            if !out.status.success() {
                continue;
            }
            let stdout = String::from_utf8_lossy(&out.stdout);
            for line in stdout.lines() {
                if line.contains(name) {
                    if let Some(idx) = line.find("REG_SZ") {
                        let val = line[idx + "REG_SZ".len()..].trim();
                        if !val.is_empty() {
                            return Some(PathBuf::from(val));
                        }
                    }
                }
            }
        }
    }
    None
}

pub fn find_workshop_dirs() -> Vec<WorkshopDirInfo> {
    let mut steam_roots: Vec<PathBuf> = Vec::new();

    #[cfg(target_os = "windows")]
    {
        if let Some(p) = windows_steam_path() {
            steam_roots.push(p);
        }
        steam_roots.push(PathBuf::from(r"C:\Program Files (x86)\Steam"));
        steam_roots.push(PathBuf::from(r"C:\Program Files\Steam"));
    }

    #[cfg(not(target_os = "windows"))]
    {
        if let Some(home) = dirs::home_dir() {
            steam_roots.push(home.join(".local/share/Steam"));
            steam_roots.push(home.join(".steam/steam"));
            steam_roots.push(home.join("Library/Application Support/Steam"));
        }
    }

    let mut libraries: Vec<PathBuf> = Vec::new();
    let mut seen_libs = HashSet::new();

    for root in steam_roots {
        if seen_libs.insert(root.clone()) {
            libraries.push(root.clone());
        }
        let vdf = root.join("steamapps").join("libraryfolders.vdf");
        if let Ok(text) = fs::read_to_string(&vdf) {
            for lib in parse_library_paths(&text) {
                let lp = PathBuf::from(lib);
                if seen_libs.insert(lp.clone()) {
                    libraries.push(lp);
                }
            }
        }
    }

    let mut out = Vec::new();
    for lib in libraries {
        let dir = lib
            .join("steamapps")
            .join("workshop")
            .join("content")
            .join(APP_ID);
        if dir.is_dir() {
            out.push(WorkshopDirInfo {
                label: "Steam 工作坊".into(),
                path: dir.to_string_lossy().into_owned(),
            });
        }
    }
    out
}

pub fn read_workshop_dir(dir: &Path) -> Vec<WorkshopItem> {
    let Ok(entries) = fs::read_dir(dir) else {
        return Vec::new();
    };
    let mut items = Vec::new();
    for entry in entries.flatten() {
        let item_dir = entry.path();
        if !item_dir.is_dir() {
            continue;
        }
        let file_id = match item_dir.file_name().and_then(|n| n.to_str()) {
            Some(s) => s.to_string(),
            None => continue,
        };
        let pack_path = item_dir.join(PACK_FILE);
        let Ok(meta) = fs::metadata(&pack_path) else {
            continue;
        };
        if !meta.is_file() {
            continue;
        }
        let mtime_ms = file_mtime_ms(&pack_path).unwrap_or(0.0);
        if meta.len() > MAX_PACK_BYTES {
            items.push(WorkshopItem {
                file_id,
                dir: item_dir.to_string_lossy().into_owned(),
                mtime_ms,
                data: None,
                error: Some("pack.json 檔案過大".into()),
                pack_path,
            });
            continue;
        }
        match fs::read_to_string(&pack_path)
            .map_err(|e| format!("讀取失敗：{e}"))
            .and_then(|t| serde_json::from_str::<Value>(&t).map_err(|e| format!("JSON 格式錯誤：{e}")))
        {
            Ok(data) => items.push(WorkshopItem {
                file_id,
                dir: item_dir.to_string_lossy().into_owned(),
                mtime_ms,
                data: Some(data),
                error: None,
                pack_path,
            }),
            Err(err) => items.push(WorkshopItem {
                file_id,
                dir: item_dir.to_string_lossy().into_owned(),
                mtime_ms,
                data: None,
                error: Some(err),
                pack_path,
            }),
        }
    }
    items
}

pub fn read_workshop_dirs(dirs: &[WorkshopDirInfo]) -> Vec<WorkshopItem> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for d in dirs {
        for item in read_workshop_dir(Path::new(&d.path)) {
            if seen.insert(item.file_id.clone()) {
                out.push(item);
            }
        }
    }
    out
}
