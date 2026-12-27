use chrono::Local;
use serde::Serialize;
use serde_json::Value;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use crate::gamepaths::file_mtime_ms;

pub const DEFAULT_KEEP_BACKUPS: usize = 20;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedFileResult {
    pub saved: bool,
    pub path: String,
    pub name: String,
    pub mtime_ms: f64,
    pub backup_path: Option<String>,
}

pub fn assert_settings_text(text: &str) -> Result<(), String> {
    if text.trim().is_empty() {
        return Err("沒有要寫入的內容".into());
    }
    let val: Value = serde_json::from_str(text)
        .map_err(|e| format!("內容不是有效的遊戲設定檔（JSON 格式錯誤）：{e}"))?;
    let obj = val
        .as_object()
        .ok_or_else(|| "內容不是有效的遊戲設定檔（最外層必須是物件）".to_string())?;
    if !obj.contains_key("deckShelfData") {
        return Err("內容缺少 deckShelfData 欄位，不像是《災難公關》設定檔".into());
    }
    Ok(())
}

fn backup_name(file: &Path) -> String {
    let now = Local::now();
    let base = file
        .file_name()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or_else(|| "settings.json".into());
    format!("{}-{base}", now.format("%Y%m%d-%H%M%S-%3f"))
}

fn is_backup_name(name: &str) -> bool {
    let bytes = name.as_bytes();
    bytes.len() > 20
        && bytes[8] == b'-'
        && bytes[15] == b'-'
        && bytes[19] == b'-'
        && bytes[..8].iter().all(|b| b.is_ascii_digit())
        && bytes[9..15].iter().all(|b| b.is_ascii_digit())
        && bytes[16..19].iter().all(|b| b.is_ascii_digit())
}

fn prune_backups(dir: &Path, keep: usize) {
    let Ok(entries) = fs::read_dir(dir) else { return };
    let mut names: Vec<String> = entries
        .flatten()
        .filter_map(|e| e.file_name().into_string().ok())
        .filter(|n| is_backup_name(n))
        .collect();
    names.sort();
    names.reverse();
    for old in names.into_iter().skip(keep) {
        let _ = fs::remove_file(dir.join(old));
    }
}

pub fn write_settings_file(
    file: &Path,
    text: &str,
    backup_dir: Option<&Path>,
    keep: usize,
) -> Result<SavedFileResult, String> {
    if !file.is_absolute() {
        return Err("設定檔路徑必須是絕對路徑".into());
    }
    assert_settings_text(text)?;

    let mut backup_path: Option<PathBuf> = None;
    if file.exists() {
        if !file.is_file() {
            return Err("目標路徑不是檔案".into());
        }
        if let Some(dir) = backup_dir {
            fs::create_dir_all(dir).map_err(|e| format!("無法建立備份資料夾：{e}"))?;
            let bp = dir.join(backup_name(file));
            fs::copy(file, &bp).map_err(|e| format!("備份原檔失敗：{e}"))?;
            backup_path = Some(bp);
        }
    } else if let Some(parent) = file.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("無法建立目標資料夾：{e}"))?;
    }

    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let base = file
        .file_name()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or_else(|| "settings.json".into());
    let tmp = file
        .parent()
        .unwrap_or_else(|| Path::new("."))
        .join(format!(".{base}.{}.{ts}.tmp", std::process::id()));

    fs::write(&tmp, text).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        format!("寫入暫存檔失敗：{e}")
    })?;

    #[cfg(target_os = "windows")]
    if file.exists() {
        // Windows 上 std::fs::rename 在部分情境覆寫既有檔案前需要確認權限；標準 rename 呼叫 MoveFileExW
        if let Err(e) = fs::rename(&tmp, file) {
            let _ = fs::remove_file(&tmp);
            return Err(format!("取代原設定檔失敗：{e}"));
        }
    } else {
        fs::rename(&tmp, file).map_err(|e| {
            let _ = fs::remove_file(&tmp);
            format!("寫入設定檔失敗：{e}")
        })?;
    }

    #[cfg(not(target_os = "windows"))]
    fs::rename(&tmp, file).map_err(|e| {
        let _ = fs::remove_file(&tmp);
        format!("取代原設定檔失敗：{e}")
    })?;

    if let Some(dir) = backup_dir {
        prune_backups(dir, keep);
    }

    let mtime_ms = file_mtime_ms(file).unwrap_or(0.0);
    Ok(SavedFileResult {
        saved: true,
        path: file.to_string_lossy().into_owned(),
        name: base,
        mtime_ms,
        backup_path: backup_path.map(|p| p.to_string_lossy().into_owned()),
    })
}
