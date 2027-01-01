use crate::prefs::write_atomic;
use serde::Serialize;
use std::{
    fs, io,
    path::{Component, Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};

pub const UNTITLED: &str = "Sans titre";
const SNAPSHOT_EVERY_MS: u64 = 5 * 60 * 1000;
const SNAPSHOT_KEEP: usize = 50;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Document {
    pub id: String,
    pub title: String,
    pub content: String,
    pub modified: u64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    pub at: u64,
    pub size: u64,
    pub preview: String,
}

pub fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub fn mtime_ms(meta: &fs::Metadata) -> u64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn invalid(msg: &str) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidInput, msg)
}

/// A document id is its path relative to the notes folder, so folders can
/// come later without changing the model.
pub fn resolve(root: &Path, id: &str) -> io::Result<PathBuf> {
    let rel = Path::new(id);
    let safe = !id.is_empty() && rel.components().all(|c| matches!(c, Component::Normal(_)));
    if !safe
        || rel
            .extension()
            .is_none_or(|e| !e.eq_ignore_ascii_case("md"))
    {
        return Err(invalid("Identifiant de document invalide"));
    }
    Ok(root.join(rel))
}

pub fn id_of(root: &Path, path: &Path) -> Option<String> {
    Some(path.strip_prefix(root).ok()?.to_string_lossy().into_owned())
}

pub fn title_of(id: &str) -> String {
    Path::new(id)
        .file_stem()
        .map(|s| s.to_string_lossy().into_owned())
        .unwrap_or_default()
}

pub fn clean_title(raw: &str) -> String {
    let mapped: String = raw
        .chars()
        .map(|c| {
            if matches!(c, '/' | ':' | '\\') || c.is_control() {
                ' '
            } else {
                c
            }
        })
        .collect();
    let joined = mapped.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut title: String = joined.trim_start_matches('.').trim().to_string();
    // APFS limits names to 255 bytes; leave room for a suffix and extension.
    while title.len() > 200 || title.chars().count() > 80 {
        title.pop();
    }
    let title = title.trim_end();
    if title.is_empty() {
        UNTITLED.into()
    } else {
        title.into()
    }
}

fn free_path(dir: &Path, title: &str, current: Option<&Path>) -> PathBuf {
    let same_file = |p: &Path| {
        current.is_some_and(|c| {
            c.to_string_lossy().to_lowercase() == p.to_string_lossy().to_lowercase()
        })
    };
    let mut n = 1;
    loop {
        let name = if n == 1 {
            format!("{title}.md")
        } else {
            format!("{title} {n}.md")
        };
        let path = dir.join(name);
        if !path.exists() || same_file(&path) {
            return path;
        }
        n += 1;
    }
}

pub fn walk(root: &Path) -> Vec<PathBuf> {
    let mut out = Vec::new();
    let mut stack = vec![root.to_path_buf()];
    while let Some(dir) = stack.pop() {
        let Ok(entries) = fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            if entry.file_name().to_string_lossy().starts_with('.') {
                continue;
            }
            let Ok(kind) = entry.file_type() else {
                continue;
            };
            let path = entry.path();
            if kind.is_dir() {
                stack.push(path);
            } else if kind.is_file()
                && path
                    .extension()
                    .is_some_and(|e| e.eq_ignore_ascii_case("md"))
            {
                out.push(path);
            }
        }
    }
    out
}

pub struct Store {
    pub root: PathBuf,
    pub history: PathBuf,
}

impl Store {
    pub fn read(&self, id: &str) -> io::Result<Document> {
        let path = resolve(&self.root, id)?;
        let content = fs::read_to_string(&path)?;
        Ok(Document {
            id: id.into(),
            title: title_of(id),
            content,
            modified: mtime_ms(&fs::metadata(&path)?),
        })
    }

    pub fn create(&self, title: &str, content: &str) -> io::Result<Document> {
        fs::create_dir_all(&self.root)?;
        let path = free_path(&self.root, &clean_title(title), None);
        write_atomic(&path, content.as_bytes())?;
        self.read(&id_of(&self.root, &path).ok_or_else(|| invalid("Chemin invalide"))?)
    }

    /// Returns the new mtime. A version written by another app since
    /// `base` is always kept in history before being replaced.
    pub fn save(&self, id: &str, content: &str, base: u64) -> io::Result<(u64, bool)> {
        let path = resolve(&self.root, id)?;
        let mut external = false;
        if let Ok(previous) = fs::read(&path) {
            let disk = mtime_ms(&fs::metadata(&path)?);
            if previous == content.as_bytes() {
                return Ok((disk, false));
            }
            external = disk != base;
            let latest = self.snapshot_times(id).first().copied().unwrap_or(0);
            if external || now_ms().saturating_sub(latest) > SNAPSHOT_EVERY_MS {
                self.snapshot(id, &previous)?;
            }
        }
        write_atomic(&path, content.as_bytes())?;
        Ok((mtime_ms(&fs::metadata(&path)?), external))
    }

    pub fn rename(&self, id: &str, title: &str) -> io::Result<Document> {
        let from = resolve(&self.root, id)?;
        let dir = from.parent().unwrap_or(&self.root);
        let to = free_path(dir, &clean_title(title), Some(&from));
        fs::rename(&from, &to)?;
        let new_id = id_of(&self.root, &to).ok_or_else(|| invalid("Chemin invalide"))?;
        if new_id != id {
            let (old, new) = (self.history_dir(id), self.history_dir(&new_id));
            if old.exists() && !new.exists() {
                let _ = fs::rename(old, new);
            }
        }
        self.read(&new_id)
    }

    pub fn duplicate(&self, id: &str) -> io::Result<Document> {
        let doc = self.read(id)?;
        self.create(&format!("{} copie", doc.title), &doc.content)
    }

    pub fn delete(&self, id: &str) -> Result<(), String> {
        let path = resolve(&self.root, id).map_err(|e| e.to_string())?;
        if let Ok(content) = fs::read(&path) {
            if !content.is_empty() {
                self.snapshot(id, &content).map_err(|e| e.to_string())?;
            }
        }
        use trash::macos::{DeleteMethod, TrashContextExtMacos};
        let mut ctx = trash::TrashContext::default();
        ctx.set_delete_method(DeleteMethod::NsFileManager);
        ctx.delete(&path).map_err(|e| e.to_string())
    }

    /// Empty scratch notes are dropped without going through the trash.
    pub fn discard_if_empty(&self, id: &str) -> io::Result<bool> {
        let path = resolve(&self.root, id)?;
        if !title_of(id).starts_with(UNTITLED) || !fs::read_to_string(&path)?.trim().is_empty() {
            return Ok(false);
        }
        fs::remove_file(path)?;
        Ok(true)
    }

    fn history_dir(&self, id: &str) -> PathBuf {
        let key = format!("{}\0{}", self.root.display(), id);
        let hash = key.bytes().fold(0xcbf29ce484222325u64, |h, b| {
            (h ^ u64::from(b)).wrapping_mul(0x100000001b3)
        });
        self.history.join(format!("{hash:016x}"))
    }

    fn snapshot(&self, id: &str, content: &[u8]) -> io::Result<()> {
        let dir = self.history_dir(id);
        write_atomic(&dir.join(format!("{}.md", now_ms())), content)?;
        for old in self.snapshot_times(id).into_iter().skip(SNAPSHOT_KEEP) {
            let _ = fs::remove_file(dir.join(format!("{old}.md")));
        }
        Ok(())
    }

    fn snapshot_times(&self, id: &str) -> Vec<u64> {
        let mut times: Vec<u64> = fs::read_dir(self.history_dir(id))
            .into_iter()
            .flatten()
            .flatten()
            .filter_map(|e| e.path().file_stem()?.to_str()?.parse().ok())
            .collect();
        times.sort_unstable_by(|a, b| b.cmp(a));
        times
    }

    pub fn snapshots(&self, id: &str) -> Vec<Snapshot> {
        self.snapshot_times(id)
            .into_iter()
            .filter_map(|at| {
                let text = self.read_snapshot(id, at).ok()?;
                let preview = text
                    .split_whitespace()
                    .take(24)
                    .collect::<Vec<_>>()
                    .join(" ");
                Some(Snapshot {
                    at,
                    size: text.len() as u64,
                    preview,
                })
            })
            .collect()
    }

    pub fn read_snapshot(&self, id: &str, at: u64) -> io::Result<String> {
        fs::read_to_string(self.history_dir(id).join(format!("{at}.md")))
    }

    pub fn save_image(&self, ext: &str, bytes: &[u8]) -> io::Result<String> {
        if !matches!(ext, "png" | "jpg" | "gif" | "webp") {
            return Err(invalid("Format d'image non pris en charge"));
        }
        let rel = format!("assets/image-{}.{ext}", now_ms());
        write_atomic(&self.root.join(&rel), bytes)?;
        Ok(rel)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn store() -> (tempfile::TempDir, Store) {
        let dir = tempfile::tempdir().unwrap();
        let store = Store {
            root: dir.path().join("notes"),
            history: dir.path().join("history"),
        };
        (dir, store)
    }

    #[test]
    fn ids_cannot_escape_the_notes_folder() {
        let root = Path::new("/notes");
        for id in [
            "../x.md",
            "/etc/x.md",
            "a/../../x.md",
            "",
            "x.txt",
            "./x.md",
        ] {
            assert!(resolve(root, id).is_err(), "{id} accepted");
        }
        assert!(resolve(root, "folder/note.md").is_ok());
    }

    #[test]
    fn titles_become_safe_unique_file_names() {
        let (_dir, s) = store();
        assert_eq!(s.create("a/b: c", "").unwrap().id, "a b c.md");
        assert_eq!(s.create("a/b: c", "").unwrap().id, "a b c 2.md");
        assert_eq!(clean_title("  ..  "), UNTITLED);
        assert!(clean_title(&"é".repeat(500)).len() <= 200);
    }

    #[test]
    fn save_preserves_bytes_and_keeps_external_edits() {
        let (_dir, s) = store();
        let doc = s.create("n", "v1\r\n").unwrap();
        assert_eq!(s.read(&doc.id).unwrap().content, "v1\r\n");
        fs::write(s.root.join(&doc.id), "from another app").unwrap();
        let (_, external) = s.save(&doc.id, "v2", doc.modified.wrapping_sub(1)).unwrap();
        assert!(external);
        let snaps = s.snapshots(&doc.id);
        assert_eq!(
            s.read_snapshot(&doc.id, snaps[0].at).unwrap(),
            "from another app"
        );
        assert_eq!(s.read(&doc.id).unwrap().content, "v2");
    }

    #[test]
    fn rename_follows_history_and_accepts_case_changes() {
        let (_dir, s) = store();
        let doc = s.create("note", "v1").unwrap();
        s.save(&doc.id, "v2", doc.modified).unwrap();
        let renamed = s.rename(&doc.id, "Note").unwrap();
        assert_eq!(renamed.id, "Note.md");
        let renamed = s.rename(&renamed.id, "Other").unwrap();
        assert_eq!(s.snapshots(&renamed.id).len(), 1);
    }

    #[test]
    fn only_blank_untitled_notes_are_discarded() {
        let (_dir, s) = store();
        let blank = s.create("", " \n").unwrap();
        let named = s.create("Kept", "").unwrap();
        let full = s.create("", "text").unwrap();
        assert!(s.discard_if_empty(&blank.id).unwrap());
        assert!(!s.discard_if_empty(&named.id).unwrap());
        assert!(!s.discard_if_empty(&full.id).unwrap());
    }
}
