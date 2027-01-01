//! Updates are fetched and installed in the background, then take effect at
//! the next start. Each one must carry our signature, checked by the plugin.

use crate::{shell, AppState};
use std::{thread, time::Duration};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_updater::UpdaterExt;

const FIRST_CHECK: Duration = Duration::from_secs(8);
const INTERVAL: Duration = Duration::from_secs(6 * 60 * 60);

pub fn watch(app: &AppHandle) {
    // A development build is not an app bundle that could be replaced.
    if tauri::is_dev() {
        return;
    }
    let app = app.clone();
    thread::spawn(move || {
        thread::sleep(FIRST_CHECK);
        loop {
            if app.state::<AppState>().prefs.lock().unwrap().auto_update {
                match tauri::async_runtime::block_on(check(&app)) {
                    Ok(Some(version)) => {
                        let _ = app.emit_to(shell::EDITOR, "update:ready", version);
                    }
                    Ok(None) => {}
                    // Offline most of the time: not worth a message.
                    Err(e) => eprintln!("update check failed: {e}"),
                }
            }
            thread::sleep(INTERVAL);
        }
    });
}

/// Installs the latest version if it is newer, and returns its number.
pub async fn check(app: &AppHandle) -> Result<Option<String>, String> {
    let text = |e: tauri_plugin_updater::Error| e.to_string();
    let Some(update) = app.updater().map_err(text)?.check().await.map_err(text)? else {
        return Ok(None);
    };
    let st = app.state::<AppState>();
    // Once installed, this process is still the old version.
    let installed = st.installed_update.lock().unwrap().clone();
    if installed.as_deref() != Some(update.version.as_str()) {
        update
            .download_and_install(|_, _| {}, || {})
            .await
            .map_err(text)?;
        *st.installed_update.lock().unwrap() = Some(update.version.clone());
    }
    Ok(Some(update.version))
}
