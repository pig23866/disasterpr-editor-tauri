use chrono::Local;
use serde::Serialize;
use serde_json::Value;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use crate::gamepaths::file_mtime_ms;

pub const DEFAULT_KEEP_BACKUPS: usize = 20;

/// 寫入既有設定檔時，只從編輯器輸出替換的卡包與工作坊啟用欄位；其餘欄位一律保留硬碟最新檔案的原值。
pub const DECK_MERGE_KEYS: &[&str] = &[
    "deckShelfData",
    "selectedCustomDeckIndices",
    "imageDeckShelfData",
    "selectedImageCustomDeckIndices",
    "gifDeckShelfData",
    "selectedGifCustomDeckIndices",
    "selectedCommunityFileIds",
    "selectedCommunityGeneralFileIds",
    "selectedCommunityImageFileIds",
    "selectedCommunityGifFileIds",
];

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedFileResult {
    pub saved: bool,
    pub path: String,
    pub name: String,
    pub mtime_ms: f64,
    pub backup_path: Option<String>,
    pub merged: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub text: Option<String>,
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

fn is_json_ws(b: u8) -> bool {
    matches!(b, b' ' | b'\t' | b'\n' | b'\r')
}

fn skip_ws(bytes: &[u8], mut i: usize) -> usize {
    while i < bytes.len() && is_json_ws(bytes[i]) {
        i += 1;
    }
    i
}

/// 從字串開頭的引號掃到結尾引號之後（UTF-8 位元組安全）。
fn scan_string(bytes: &[u8], mut i: usize) -> Result<usize, String> {
    if i >= bytes.len() || bytes[i] != b'"' {
        return Err("JSON 字串缺少開頭引號".into());
    }
    i += 1;
    while i < bytes.len() {
        match bytes[i] {
            b'\\' => i += 2,
            b'"' => return Ok(i + 1),
            _ => i += 1,
        }
    }
    Err("JSON 字串沒有結尾".into())
}

/// 掃描一個 JSON 值，回傳結束位元組位置。
fn scan_value(bytes: &[u8], mut i: usize) -> Result<usize, String> {
    if i >= bytes.len() {
        return Err("JSON 值不完整".into());
    }
    match bytes[i] {
        b'"' => scan_string(bytes, i),
        b'{' | b'[' => {
            let mut depth = 0usize;
            while i < bytes.len() {
                match bytes[i] {
                    b'"' => {
                        i = scan_string(bytes, i)?;
                        continue;
                    }
                    b'{' | b'[' => depth += 1,
                    b'}' | b']' => {
                        depth = depth.saturating_sub(1);
                        if depth == 0 {
                            return Ok(i + 1);
                        }
                    }
                    _ => {}
                }
                i += 1;
            }
            Err("JSON 括號沒有對應".into())
        }
        _ => {
            while i < bytes.len()
                && !is_json_ws(bytes[i])
                && !matches!(bytes[i], b',' | b'}' | b']')
            {
                i += 1;
            }
            Ok(i)
        }
    }
}

/// 找出 JSON 物件最外層每個欄位值在原始文字中的位元組範圍 `(start, end)`。
pub fn scan_top_level_members(text: &str) -> Result<HashMap<String, (usize, usize)>, String> {
    let bytes = text.as_bytes();
    let mut members = HashMap::new();
    let mut i = skip_ws(bytes, 0);
    if i >= bytes.len() || bytes[i] != b'{' {
        return Err("設定檔必須是 JSON 物件".into());
    }
    i = skip_ws(bytes, i + 1);
    if i < bytes.len() && bytes[i] == b'}' {
        return Ok(members);
    }
    loop {
        let key_start = i;
        i = scan_string(bytes, i)?;
        let key: String = serde_json::from_str(&text[key_start..i])
            .map_err(|e| format!("JSON 欄位名稱錯誤：{e}"))?;
        i = skip_ws(bytes, i);
        if i >= bytes.len() || bytes[i] != b':' {
            return Err("JSON 格式錯誤（缺少冒號）".into());
        }
        i = skip_ws(bytes, i + 1);
        let val_start = i;
        i = scan_value(bytes, i)?;
        members.insert(key, (val_start, i));
        i = skip_ws(bytes, i);
        if i >= bytes.len() {
            return Err("JSON 物件沒有結尾".into());
        }
        if bytes[i] == b',' {
            i = skip_ws(bytes, i + 1);
            continue;
        }
        if bytes[i] == b'}' {
            return Ok(members);
        }
        return Err("JSON 格式錯誤".into());
    }
}

fn replace_member(text: &str, key: &str, raw_value: &str) -> Result<String, String> {
    let members = scan_top_level_members(text)?;
    if let Some((start, end)) = members.get(key).copied() {
        let mut out = String::with_capacity(text.len() + raw_value.len());
        out.push_str(&text[..start]);
        out.push_str(raw_value);
        out.push_str(&text[end..]);
        return Ok(out);
    }
    let end = text
        .rfind('}')
        .ok_or_else(|| "設定檔缺少結尾大括號".to_string())?;
    let before = text[..end].trim_end();
    let sep = if before.ends_with('{') { "" } else { "," };
    let key_json = serde_json::to_string(key).map_err(|e| e.to_string())?;
    Ok(format!("{before}{sep}{key_json}:{raw_value}{}", &text[end..]))
}

/// 以 `base_text`（硬碟上最新的設定檔）為基底，只替換 `DECK_MERGE_KEYS` 中存在於 `incoming_text` 的欄位。
/// 其餘欄位（遊戲統計、音量/畫面設定、工作坊狀態、數字格式等）逐字元保留。
pub fn merge_deck_fields(base_text: &str, incoming_text: &str) -> Result<String, String> {
    let base_clean = base_text.strip_prefix('\u{feff}').unwrap_or(base_text);
    let incoming_clean = incoming_text
        .strip_prefix('\u{feff}')
        .unwrap_or(incoming_text);

    // 確認兩邊都是合法的 JSON 物件
    let base_val: Value = serde_json::from_str(base_clean)
        .map_err(|e| format!("現有設定檔不是有效 JSON：{e}"))?;
    if !base_val.is_object() {
        return Err("現有設定檔最外層不是物件".into());
    }
    let incoming_members = scan_top_level_members(incoming_clean)?;
    let _ = scan_top_level_members(base_clean)?;

    let mut result = base_clean.to_string();
    for &key in DECK_MERGE_KEYS {
        if let Some((start, end)) = incoming_members.get(key).copied() {
            let raw_val = &incoming_clean[start..end];
            result = replace_member(&result, key, raw_val)?;
        }
    }
    Ok(result)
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
    let mut final_text = text.to_string();
    let mut merged = false;

    if file.exists() {
        if !file.is_file() {
            return Err("目標路徑不是檔案".into());
        }
        // 自動讀取硬碟最新檔案並只合併卡包欄位，避免覆蓋遊戲統計與設定
        if let Ok(existing_text) = fs::read_to_string(file) {
            if let Ok(merged_text) = merge_deck_fields(&existing_text, text) {
                if assert_settings_text(&merged_text).is_ok() {
                    final_text = merged_text;
                    merged = true;
                }
            }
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

    fs::write(&tmp, &final_text).map_err(|e| {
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
        merged,
        text: if merged { Some(final_text) } else { None },
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn merge_preserves_latest_game_stats_and_float_format() {
        let disk = r#"{"volume":0.0,"gamesPlayed":42,"selectedCommunityFileIds":[12345678901234567890],"deckShelfData":"{\"pages\":[{\"label\":\"舊\",\"answers\":[],\"questions\":[]}]}","selectedCustomDeckIndices":[0]}"#;
        let incoming = r#"{"volume":0.5,"gamesPlayed":10,"selectedCommunityFileIds":[3694153150],"selectedCommunityGeneralFileIds":[3694153150],"deckShelfData":"{\"pages\":[{\"label\":\"新卡包\",\"answers\":[\"甲\"],\"questions\":[]}]}","selectedCustomDeckIndices":[0,1]}"#;

        let merged = merge_deck_fields(disk, incoming).expect("merge should succeed");
        assert!(merged.contains(r#""volume":0.0"#));
        assert!(merged.contains(r#""gamesPlayed":42"#));
        assert!(merged.contains(r#""selectedCommunityFileIds":[3694153150]"#));
        assert!(merged.contains(r#""selectedCommunityGeneralFileIds":[3694153150]"#));
        assert!(merged.contains("新卡包"));
        assert!(merged.contains(r#""selectedCustomDeckIndices":[0,1]"#));
        assert!(!merged.contains(r#""gamesPlayed":10"#));
        assert!(!merged.contains(r#""volume":0.5"#));
    }

    #[test]
    fn merge_inserts_missing_deck_key_and_keeps_other_keys() {
        let disk = r#"{"volume":1.0,"deckShelfData":"{\"pages\":[]}","selectedCustomDeckIndices":[]}"#;
        let incoming = r#"{"volume":0.0,"deckShelfData":"{\"pages\":[{\"label\":\"A\"}]}","selectedCustomDeckIndices":[0],"gifDeckShelfData":"{\"pages\":[{\"label\":\"GIF\"}]}","selectedGifCustomDeckIndices":[0]}"#;

        let merged = merge_deck_fields(disk, incoming).expect("merge should succeed");
        let v: Value = serde_json::from_str(&merged).expect("valid json");
        assert_eq!(v["volume"], 1.0);
        assert_eq!(v["selectedCustomDeckIndices"], serde_json::json!([0]));
        assert_eq!(v["selectedGifCustomDeckIndices"], serde_json::json!([0]));
        assert!(v["gifDeckShelfData"].as_str().unwrap().contains("GIF"));
    }

    #[test]
    fn merge_handles_bom_and_escaped_quotes() {
        let disk = "\u{feff}{\"note\":\"a\\\"b\\\\c\",\"gamesPlayed\":99,\"deckShelfData\":\"{\\\"pages\\\":[]}\",\"selectedCustomDeckIndices\":[]}";
        let incoming = r#"{"note":"old","gamesPlayed":1,"deckShelfData":"{\"pages\":[{\"label\":\"中文\"}]}","selectedCustomDeckIndices":[0]}"#;

        let merged = merge_deck_fields(disk, incoming).expect("merge should succeed");
        assert!(merged.contains(r#""note":"a\"b\\c""#));
        assert!(merged.contains(r#""gamesPlayed":99"#));
        assert!(merged.contains("中文"));
    }
}
