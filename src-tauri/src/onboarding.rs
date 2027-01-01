//! First launch: one window covering the screen, gone once it is done.

use crate::{
    prefs,
    shell::{self, View},
    AppState,
};
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder};

pub const WINDOW: &str = "onboarding";

/// Someone who already has notes never gets it uninvited, unless they left
/// halfway through: the welcome note exists by then.
pub fn needed(onboarded: bool, has_notes: bool, interrupted: bool) -> bool {
    !onboarded && (!has_notes || interrupted)
}

pub fn is_open(app: &AppHandle) -> bool {
    app.get_webview_window(WINDOW).is_some()
}

pub fn open(app: &AppHandle) {
    app.state::<AppState>().session.lock().unwrap().onboarding = true;
    shell::schedule_save(app);
    shell::go(app, View::Hidden);
    let app = app.clone();
    let _ = app.clone().run_on_main_thread(move || {
        if let Some(win) = app.get_webview_window(WINDOW) {
            let _ = win.set_focus();
            return;
        }
        if let Err(e) = build(&app) {
            eprintln!("onboarding failed: {e}");
            finish(&app);
        }
    });
}

fn build(app: &AppHandle) -> tauri::Result<()> {
    let (mut pos, mut size) = ((0.0, 0.0), (1440.0, 900.0));
    if let Some(m) = app.primary_monitor()? {
        let s = m.scale_factor();
        pos = m.position().to_logical::<f64>(s).into();
        size = m.size().to_logical::<f64>(s).into();
    }
    let url = WebviewUrl::App("index.html?view=onboarding".into());
    let win = WebviewWindowBuilder::new(app, WINDOW, url)
        .title("Bienvenue dans Ghostnote")
        .position(pos.0, pos.1)
        .inner_size(size.0, size.1)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .resizable(false)
        .always_on_top(true)
        .accept_first_mouse(true)
        .build()?;
    win.set_focus()
}

/// Also how it is skipped: it never comes back by itself.
pub fn finish(app: &AppHandle) {
    let st = app.state::<AppState>();
    let prefs = {
        let mut prefs = st.prefs.lock().unwrap();
        prefs.onboarded = true;
        prefs.clone()
    };
    if let Err(e) = prefs::save(&st.prefs_path, &prefs) {
        eprintln!("settings save failed: {e}");
    }
    st.session.lock().unwrap().onboarding = false;
    shell::schedule_save(app);
    let _ = app.emit("prefs:changed", &prefs);
    if let Some(win) = app.get_webview_window(WINDOW) {
        let _ = win.destroy();
    }
    shell::go(app, View::Editor);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_newcomers_are_onboarded() {
        assert!(needed(false, false, false));
        assert!(needed(false, true, true));
        assert!(!needed(false, true, false));
        assert!(!needed(true, false, true));
    }
}
