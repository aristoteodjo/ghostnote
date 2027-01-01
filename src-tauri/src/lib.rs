mod commands;
mod geometry;
mod onboarding;
mod prefs;
mod search;
mod shell;
mod shortcuts;
mod store;
mod updates;

use prefs::{Prefs, Session};
use std::{
    path::PathBuf,
    sync::{atomic::AtomicBool, Mutex},
};
use tauri::{
    image::Image,
    menu::{AboutMetadata, CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu},
    tray::TrayIconBuilder,
    AppHandle, Emitter, Manager, RunEvent, WindowEvent, Wry,
};

pub struct AppState {
    pub prefs: Mutex<Prefs>,
    pub session: Mutex<Session>,
    pub shell: Mutex<shell::Shell>,
    pub index: Mutex<search::Index>,
    pub click_through_item: Mutex<Option<CheckMenuItem<Wry>>>,
    pub shortcut_errors: Mutex<Vec<String>>,
    pub save_pending: AtomicBool,
    pub installed_update: Mutex<Option<String>>,
    pub recovered: bool,
    pub prefs_path: PathBuf,
    pub session_path: PathBuf,
    pub history_dir: PathBuf,
    pub bubble_dir: PathBuf,
}

pub fn allow_images(app: &AppHandle, notes_dir: &str) {
    let _ = app
        .asset_protocol_scope()
        .allow_directory(PathBuf::from(notes_dir).join("assets"), true);
}

fn on_menu(app: &AppHandle, id: &str) {
    match id {
        "toggle" => shell::toggle(app),
        "new" => shortcuts::new_note(app),
        "hide" => shell::go(app, shell::View::Hidden),
        "click-through" => {
            let on = shell::snapshot(app).click_through;
            shell::set_click_through(app, !on);
        }
        "settings" => {
            shell::go(app, shell::View::Editor);
            let _ = app.emit_to(shell::EDITOR, "app:settings", ());
        }
        "quit" => shell::request_quit(app),
        _ => {}
    }
}

/// Without an Edit menu, macOS never sends copy and paste to the webview.
fn app_menu(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    Menu::with_items(
        app,
        &[
            &Submenu::with_items(
                app,
                "Ghostnote",
                true,
                &[
                    &PredefinedMenuItem::about(
                        app,
                        Some("À propos de Ghostnote"),
                        Some(AboutMetadata::default()),
                    )?,
                    &MenuItem::with_id(app, "settings", "Réglages…", true, Some("Cmd+,"))?,
                    &MenuItem::with_id(app, "quit", "Quitter Ghostnote", true, Some("Cmd+Q"))?,
                ],
            )?,
            &Submenu::with_items(
                app,
                "Édition",
                true,
                &[
                    &PredefinedMenuItem::cut(app, Some("Couper"))?,
                    &PredefinedMenuItem::copy(app, Some("Copier"))?,
                    &PredefinedMenuItem::paste(app, Some("Coller"))?,
                    &PredefinedMenuItem::select_all(app, Some("Tout sélectionner"))?,
                ],
            )?,
        ],
    )
}

fn tray(app: &AppHandle) -> tauri::Result<()> {
    let item = |id: &str, text: &str| MenuItem::with_id(app, id, text, true, None::<&str>);
    let click_through = CheckMenuItem::with_id(
        app,
        "click-through",
        "Laisser passer les clics",
        true,
        false,
        None::<&str>,
    )?;
    let menu = Menu::with_items(
        app,
        &[
            &item("toggle", "Afficher ou réduire")?,
            &item("new", "Nouvelle note")?,
            &item("hide", "Tout masquer")?,
            &PredefinedMenuItem::separator(app)?,
            &click_through,
            &item("settings", "Réglages…")?,
            &PredefinedMenuItem::separator(app)?,
            &item("quit", "Quitter Ghostnote")?,
        ],
    )?;
    *app.state::<AppState>().click_through_item.lock().unwrap() = Some(click_through);
    TrayIconBuilder::with_id("main")
        .icon_templated(Image::from_bytes(include_bytes!("../icons/tray.png"))?)
        .tooltip("Ghostnote")
        .menu(&menu)
        .build(app)?;
    Ok(())
}

fn setup(app: &AppHandle) -> Result<(), Box<dyn std::error::Error>> {
    app.set_activation_policy(tauri::ActivationPolicy::Accessory)?;
    let data = app.path().app_data_dir()?;
    let (prefs_path, session_path) = (data.join("settings.json"), data.join("session.json"));
    let prefs = prefs::load::<Prefs>(&prefs_path).sanitized();
    let mut session = prefs::load::<Session>(&session_path);
    let recovered = !session.clean_exit;
    session.clean_exit = false;
    prefs::save(&session_path, &session)?;
    allow_images(app, &prefs.notes_dir);
    let bubble_dir = data.join("bubble");
    app.asset_protocol_scope()
        .allow_directory(&bubble_dir, false)?;
    let keys = prefs.shortcuts.clone();
    app.manage(AppState {
        prefs: Mutex::new(prefs),
        session: Mutex::new(session),
        shell: Mutex::default(),
        index: Mutex::default(),
        click_through_item: Mutex::new(None),
        shortcut_errors: Mutex::default(),
        save_pending: AtomicBool::new(false),
        installed_update: Mutex::default(),
        recovered,
        prefs_path,
        session_path,
        history_dir: data.join("history"),
        bubble_dir,
    });
    app.set_menu(app_menu(app)?)?;
    tray(app)?;
    shell::setup(app)?;
    let errors = shortcuts::register(app, &keys);
    *app.state::<AppState>().shortcut_errors.lock().unwrap() = errors;
    updates::watch(app);
    Ok(())
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            shell::go(app, shell::View::Editor);
        }))
        .plugin(tauri_nspanel::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_autostart::Builder::new().build())
        .setup(|app| setup(app.handle()))
        .on_menu_event(|app, event| on_menu(app, event.id().as_ref()))
        .on_window_event(|window, event| {
            let app = window.app_handle();
            match (window.label(), event) {
                (shell::EDITOR, WindowEvent::Focused(on)) => shell::editor_focus(app, *on),
                (shell::EDITOR, WindowEvent::Moved(_)) => shell::editor_moved(app),
                (shell::EDITOR, WindowEvent::Resized(_)) => shell::editor_resized(app),
                (shell::BUBBLE, WindowEvent::Moved(_)) => shell::bubble_moved(app),
                (onboarding::WINDOW, WindowEvent::CloseRequested { api, .. }) => {
                    api.prevent_close();
                    onboarding::finish(app);
                }
                (_, WindowEvent::CloseRequested { api, .. }) => {
                    api.prevent_close();
                    shell::collapse(app);
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::boot,
            commands::get_prefs,
            commands::set_prefs,
            commands::set_launch_at_login,
            commands::pick_notes_dir,
            commands::pick_bubble_image,
            commands::list_docs,
            commands::search_docs,
            commands::open_doc,
            commands::read_doc,
            commands::create_doc,
            commands::save_doc,
            commands::rename_doc,
            commands::duplicate_doc,
            commands::delete_doc,
            commands::discard_if_empty,
            commands::list_snapshots,
            commands::read_snapshot,
            commands::save_image,
            commands::reveal_doc,
            commands::open_link,
            commands::shell_state,
            commands::shell_toggle,
            commands::shell_collapse,
            commands::shell_hide,
            commands::shell_zoom,
            commands::finish_hide,
            commands::editor_settled,
            commands::set_click_through,
            commands::bubble_menu,
            commands::start_onboarding,
            commands::finish_onboarding,
            commands::check_update,
            commands::restart,
            commands::quit,
        ])
        .build(tauri::generate_context!())
        .expect("error while building Ghostnote")
        .run(|app, event| match event {
            RunEvent::Reopen { .. } => shell::go(app, shell::View::Editor),
            // Also reached on logout and shutdown, which are not crashes.
            RunEvent::Exit => shell::mark_clean_exit(app),
            _ => {}
        });
}
