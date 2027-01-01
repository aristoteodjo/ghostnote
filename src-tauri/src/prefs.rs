use serde::{de::DeserializeOwned, Deserialize, Serialize};
use std::{collections::HashMap, fs, io, io::Write, path::Path};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum VisibilityMode {
    /// Former mode, read as `auto_close: false`.
    Always,
    Bubble,
    AutoHide,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Shortcuts {
    pub toggle: String,
    pub new_note: String,
    pub click_through: String,
}

impl Default for Shortcuts {
    fn default() -> Self {
        Self {
            toggle: "Alt+Super+KeyG".into(),
            new_note: "Alt+Super+KeyN".into(),
            click_through: "Alt+Shift+Super+KeyG".into(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Prefs {
    pub auto_close: bool,
    pub mode: VisibilityMode,
    pub always_on_top: bool,
    pub privacy: bool,
    pub sidebar: bool,
    pub opacity: f64,
    pub min_width: f64,
    pub min_height: f64,
    pub font_size: f64,
    pub editor_mode: String,
    pub theme: String,
    pub notes_dir: String,
    pub shortcuts: Shortcuts,
}

impl Default for Prefs {
    fn default() -> Self {
        let notes_dir = dirs::home_dir()
            .unwrap_or_default()
            .join("Ghostnote")
            .to_string_lossy()
            .into_owned();
        Self {
            auto_close: false,
            mode: VisibilityMode::Bubble,
            always_on_top: true,
            privacy: false,
            sidebar: false,
            opacity: 1.0,
            min_width: 240.0,
            min_height: 160.0,
            font_size: 15.0,
            editor_mode: "hybrid".into(),
            theme: "system".into(),
            notes_dir,
            shortcuts: Shortcuts::default(),
        }
    }
}

impl Prefs {
    pub fn sanitized(mut self) -> Self {
        let bound = |v: f64, lo: f64, hi: f64| if v.is_finite() { v.clamp(lo, hi) } else { lo };
        if self.mode == VisibilityMode::Always {
            self.mode = VisibilityMode::Bubble;
            self.auto_close = false;
        }
        self.opacity = bound(self.opacity, 0.2, 1.0);
        self.min_width = bound(self.min_width, 200.0, 900.0);
        self.min_height = bound(self.min_height, 120.0, 900.0);
        self.font_size = bound(self.font_size, 12.0, 24.0);
        self
    }
}

/// Window geometry and navigation state, in logical points.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Session {
    pub bubble: Option<(f64, f64)>,
    pub editor_pos: Option<(f64, f64)>,
    pub editor_size: (f64, f64),
    pub last_doc: Option<String>,
    pub opened: HashMap<String, u64>,
    pub cursors: HashMap<String, u32>,
    pub clean_exit: bool,
}

impl Default for Session {
    fn default() -> Self {
        Self {
            bubble: None,
            editor_pos: None,
            editor_size: (520.0, 620.0),
            last_doc: None,
            opened: HashMap::new(),
            cursors: HashMap::new(),
            clean_exit: true,
        }
    }
}

pub fn load<T: DeserializeOwned + Default>(path: &Path) -> T {
    let Ok(raw) = fs::read(path) else {
        return T::default();
    };
    serde_json::from_slice(&raw).unwrap_or_else(|_| {
        let _ = fs::rename(path, path.with_extension("json.bad"));
        T::default()
    })
}

pub fn save<T: Serialize>(path: &Path, value: &T) -> io::Result<()> {
    write_atomic(path, &serde_json::to_vec_pretty(value)?)
}

/// Readers never observe a partial file: write aside, sync, then rename.
pub fn write_atomic(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let dir = path
        .parent()
        .ok_or_else(|| io::Error::other("path without parent"))?;
    fs::create_dir_all(dir)?;
    let mut tmp = tempfile::Builder::new()
        .prefix(".ghostnote-")
        .tempfile_in(dir)?;
    tmp.write_all(bytes)?;
    tmp.as_file().sync_all()?;
    let perms = fs::metadata(path)
        .map(|m| m.permissions())
        .unwrap_or_else(|_| std::os::unix::fs::PermissionsExt::from_mode(0o644));
    tmp.as_file().set_permissions(perms)?;
    tmp.persist(path).map_err(|e| e.error)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn always_visible_becomes_no_auto_close() {
        let old: Prefs = serde_json::from_str(r#"{"mode":"always"}"#).unwrap();
        let prefs = old.sanitized();
        assert_eq!(
            (prefs.mode, prefs.auto_close),
            (VisibilityMode::Bubble, false)
        );
        let fresh: Prefs = serde_json::from_str("{}").unwrap();
        assert!(!fresh.sanitized().auto_close);
    }
}
