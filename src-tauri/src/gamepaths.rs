use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

pub const COMPANY: &str = "TamaniDamani";
pub const PRODUCT: &str = "DisasterPRPlus";
pub const SETTINGS_FILE: &str = "settings.json";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocationPattern {
    pub label: String,
    pub path: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FoundSettingsFile {
    pub path: String,
    pub label: String,
    pub size: u64,
    pub mtime_ms: f64,
}

pub fn file_mtime_ms(path: &Path) -> Option<f64> {
    let meta = fs::metadata(path).ok()?;
    if !meta.is_file() {
        return None;
    }
    let dur = meta.modified().ok()?.duration_since(UNIX_EPOCH).ok()?;
    Some(dur.as_secs_f64() * 1000.0)
}

pub fn windows_local_low() -> Option<PathBuf> {
    let home = std::env::var_os("USERPROFILE")
        .map(PathBuf::from)
        .or_else(dirs::home_dir)?;
    Some(home.join("AppData").join("LocalLow"))
}

pub fn default_dialog_dir() -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        if let Some(local_low) = windows_local_low() {
            if local_low.exists() {
                return local_low;
            }
        }
    }
    dirs::home_dir().unwrap_or_else(|| PathBuf::from("."))
}

pub fn describe_patterns() -> Vec<LocationPattern> {
    #[cfg(target_os = "windows")]
    {
        let p = windows_local_low()
            .unwrap_or_else(|| PathBuf::from("%USERPROFILE%\\AppData\\LocalLow"))
            .join(COMPANY)
            .join(PRODUCT)
            .join(SETTINGS_FILE);
        return vec![LocationPattern {
            label: "Windows".into(),
            path: p.to_string_lossy().into_owned(),
        }];
    }

    #[cfg(target_os = "macos")]
    {
        let home = dirs::home_dir().unwrap_or_default();
        let support = home.join("Library/Application Support");
        return vec![
            LocationPattern {
                label: "CrossOver".into(),
                path: support
                    .join("CrossOver/Bottles/*/drive_c/users/*/AppData/LocalLow")
                    .join(COMPANY)
                    .join(PRODUCT)
                    .join(SETTINGS_FILE)
                    .to_string_lossy()
                    .into_owned(),
            },
            LocationPattern {
                label: "macOS".into(),
                path: support
                    .join(COMPANY)
                    .join(PRODUCT)
                    .join(SETTINGS_FILE)
                    .to_string_lossy()
                    .into_owned(),
            },
        ];
    }

    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        let home = dirs::home_dir().unwrap_or_default();
        let config = std::env::var_os("XDG_CONFIG_HOME")
            .map(PathBuf::from)
            .unwrap_or_else(|| home.join(".config"));
        vec![LocationPattern {
            label: "Linux".into(),
            path: config
                .join("unity3d")
                .join(COMPANY)
                .join(PRODUCT)
                .join(SETTINGS_FILE)
                .to_string_lossy()
                .into_owned(),
        }]
    }
}

pub fn find_settings_files() -> Vec<FoundSettingsFile> {
    let mut found = Vec::new();

    #[cfg(target_os = "windows")]
    {
        if let Some(local_low) = windows_local_low() {
            let candidate = local_low.join(COMPANY).join(PRODUCT).join(SETTINGS_FILE);
            push_if_exists(&mut found, "Windows", &candidate);
        }
    }

    #[cfg(target_os = "macos")]
    {
        if let Some(home) = dirs::home_dir() {
            let support = home.join("Library/Application Support");
            push_if_exists(&mut found, "macOS", &support.join(COMPANY).join(PRODUCT).join(SETTINGS_FILE));
            let bottles = support.join("CrossOver/Bottles");
            if let Ok(entries) = fs::read_dir(bottles) {
                for bottle in entries.flatten() {
                    let users = bottle.path().join("drive_c/users");
                    if let Ok(user_dirs) = fs::read_dir(users) {
                        for user in user_dirs.flatten() {
                            let candidate = user
                                .path()
                                .join("AppData/LocalLow")
                                .join(COMPANY)
                                .join(PRODUCT)
                                .join(SETTINGS_FILE);
                            push_if_exists(&mut found, "CrossOver", &candidate);
                        }
                    }
                }
            }
        }
    }

    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        if let Some(home) = dirs::home_dir() {
            let config = std::env::var_os("XDG_CONFIG_HOME")
                .map(PathBuf::from)
                .unwrap_or_else(|| home.join(".config"));
            let candidate = config.join("unity3d").join(COMPANY).join(PRODUCT).join(SETTINGS_FILE);
            push_if_exists(&mut found, "Linux", &candidate);
        }
    }

    found.sort_by(|a, b| b.mtime_ms.partial_cmp(&a.mtime_ms).unwrap_or(std::cmp::Ordering::Equal));
    found
}

fn push_if_exists(out: &mut Vec<FoundSettingsFile>, label: &str, path: &Path) {
    let Ok(meta) = fs::metadata(path) else { return };
    if !meta.is_file() {
        return;
    }
    let Some(mtime_ms) = file_mtime_ms(path) else { return };
    out.push(FoundSettingsFile {
        path: path.to_string_lossy().into_owned(),
        label: label.to_string(),
        size: meta.len(),
        mtime_ms,
    });
}
