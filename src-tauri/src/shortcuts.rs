use crate::{onboarding, prefs::Shortcuts, shell};
use tauri::{AppHandle, Emitter};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

type Action = fn(&AppHandle);

pub fn new_note(app: &AppHandle) {
    shell::go(app, shell::View::Editor);
    let _ = app.emit_to(shell::EDITOR, "app:new", ());
}

/// Replaces every global shortcut and reports the ones macOS refused.
pub fn register(app: &AppHandle, keys: &Shortcuts) -> Vec<String> {
    let manager = app.global_shortcut();
    let _ = manager.unregister_all();
    let actions: [(&str, Action); 3] = [
        (&keys.toggle, |app| {
            if onboarding::is_open(app) {
                // The tour lets people try it without leaving.
                let _ = app.emit_to(onboarding::WINDOW, "onboarding:toggle", ());
            } else {
                shell::toggle(app);
            }
        }),
        (&keys.new_note, new_note),
        (&keys.click_through, |app| {
            let on = shell::snapshot(app).click_through;
            shell::set_click_through(app, !on);
        }),
    ];
    actions
        .into_iter()
        .filter(|(key, _)| !key.is_empty())
        .filter_map(|(key, action)| {
            manager
                .on_shortcut(key, move |app, _, event| {
                    if event.state == ShortcutState::Pressed {
                        action(app);
                    }
                })
                .err()
                .map(|e| format!("Raccourci indisponible : {key} ({e})"))
        })
        .collect()
}
