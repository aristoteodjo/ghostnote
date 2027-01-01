use crate::{
    onboarding,
    prefs::{self, Prefs, VisibilityMode},
    search::{Hit, Meta},
    shell::{self, ShellState, View},
    shortcuts,
    store::{now_ms, Document, Snapshot, Store},
    updates, AppState,
};
use serde::Serialize;
use tauri::{ipc, AppHandle, Manager, State, WebviewWindow, Wry};
use tauri_plugin_autostart::ManagerExt as _;
use tauri_plugin_dialog::{DialogExt, FileDialogBuilder, FilePath};
use tauri_plugin_opener::OpenerExt;

type Res<T> = Result<T, String>;

fn text(e: impl std::fmt::Display) -> String {
    e.to_string()
}

fn store(app: &AppHandle) -> Store {
    let st = app.state::<AppState>();
    let root = st.prefs.lock().unwrap().notes_dir.clone().into();
    Store {
        root,
        history: st.history_dir.clone(),
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Boot {
    last_doc: Option<String>,
    recovered: bool,
    launch_at_login: bool,
    shortcut_errors: Vec<String>,
    version: String,
}

/// Called once the editor webview listens to events.
#[tauri::command]
pub fn boot(app: AppHandle, st: State<'_, AppState>) -> Boot {
    let first = st.shell.lock().unwrap().view.is_none();
    if first {
        let (fresh, interrupted) = {
            let session = st.session.lock().unwrap();
            (session.last_doc.is_none(), session.onboarding)
        };
        let (mode, auto_close, onboarded) = {
            let prefs = st.prefs.lock().unwrap();
            (prefs.mode, prefs.auto_close, prefs.onboarded)
        };
        let view = match mode {
            _ if fresh || !auto_close => View::Editor,
            VisibilityMode::Always | VisibilityMode::Bubble => View::Bubble,
            VisibilityMode::AutoHide => View::Hidden,
        };
        if onboarding::needed(onboarded, !fresh, interrupted) {
            onboarding::open(&app);
        } else {
            shell::go(&app, view);
        }
    }
    let last_doc = st.session.lock().unwrap().last_doc.clone();
    let boot = Boot {
        last_doc,
        recovered: first && st.recovered,
        launch_at_login: app.autolaunch().is_enabled().unwrap_or(false),
        shortcut_errors: st.shortcut_errors.lock().unwrap().clone(),
        version: app.package_info().version.to_string(),
    };
    boot
}

#[tauri::command]
pub fn get_prefs(st: State<'_, AppState>) -> Prefs {
    st.prefs.lock().unwrap().clone()
}

#[tauri::command]
pub fn set_prefs(app: AppHandle, st: State<'_, AppState>, next: Prefs) -> Res<Prefs> {
    let mut next = next.sanitized();
    let previous = st.prefs.lock().unwrap().clone();
    // Only the tour itself ends the tour.
    next.onboarded = previous.onboarded;
    if next.shortcuts != previous.shortcuts {
        if let Some(error) = shortcuts::register(&app, &next.shortcuts)
            .into_iter()
            .next()
        {
            shortcuts::register(&app, &previous.shortcuts);
            return Err(error);
        }
        st.shortcut_errors.lock().unwrap().clear();
    }
    prefs::save(&st.prefs_path, &next).map_err(text)?;
    *st.prefs.lock().unwrap() = next.clone();
    crate::allow_images(&app, &next.notes_dir);
    shell::apply_prefs(&app, &next);
    use tauri::Emitter;
    app.emit("prefs:changed", &next).map_err(text)?;
    Ok(next)
}

#[tauri::command]
pub fn set_launch_at_login(app: AppHandle, on: bool) -> Res<bool> {
    let auto = app.autolaunch();
    if on { auto.enable() } else { auto.disable() }.map_err(text)?;
    auto.is_enabled().map_err(text)
}

/// Runs a native dialog without the editor closing behind it.
async fn pick(
    app: &AppHandle,
    open: impl FnOnce(FileDialogBuilder<Wry>, Box<dyn FnOnce(Option<FilePath>) + Send>),
) -> Option<FilePath> {
    let set = |open| app.state::<AppState>().shell.lock().unwrap().dialog_open = open;
    set(true);
    let (tx, rx) = std::sync::mpsc::channel();
    open(
        app.dialog().file(),
        Box::new(move |p| {
            let _ = tx.send(p);
        }),
    );
    let picked = tauri::async_runtime::spawn_blocking(move || rx.recv().ok().flatten()).await;
    set(false);
    if onboarding::is_open(app) {
        onboarding::open(app);
    } else {
        shell::go(app, View::Editor);
    }
    picked.ok().flatten()
}

#[tauri::command]
pub async fn pick_notes_dir(app: AppHandle) -> Option<String> {
    pick(&app, |dialog, done| {
        dialog.set_title("Dossier des notes").pick_folder(done);
    })
    .await
    .map(|p| p.to_string())
}

#[tauri::command]
pub async fn pick_bubble_image(app: AppHandle) -> Res<Option<String>> {
    let picked = pick(&app, |dialog, done| {
        dialog
            .set_title("Icône de la bulle")
            .add_filter("Images", &prefs::IMAGE_EXTENSIONS)
            .pick_file(done);
    })
    .await;
    let Some(picked) = picked else {
        return Ok(None);
    };
    let source = picked.into_path().map_err(text)?;
    let dir = app.state::<AppState>().bubble_dir.clone();
    let image = prefs::import_bubble_image(&source, &dir, now_ms()).map_err(text)?;
    Ok(Some(image.to_string_lossy().into_owned()))
}

#[tauri::command(async)]
pub fn list_docs(app: AppHandle, st: State<'_, AppState>) -> Vec<Meta> {
    let root = store(&app).root;
    let opened = st.session.lock().unwrap().opened.clone();
    let mut index = st.index.lock().unwrap();
    index.refresh(&root);
    index.list(&opened)
}

#[tauri::command(async)]
pub fn search_docs(app: AppHandle, st: State<'_, AppState>, query: String) -> Vec<Hit> {
    let root = store(&app).root;
    let opened = st.session.lock().unwrap().opened.clone();
    let mut index = st.index.lock().unwrap();
    index.refresh(&root);
    index.search(&query, &opened, now_ms())
}

#[derive(Serialize)]
pub struct Opened {
    #[serde(flatten)]
    doc: Document,
    cursor: u32,
}

#[tauri::command(async)]
pub fn open_doc(app: AppHandle, st: State<'_, AppState>, id: String) -> Res<Opened> {
    let doc = store(&app).read(&id).map_err(text)?;
    let cursor = {
        let mut session = st.session.lock().unwrap();
        session.last_doc = Some(id.clone());
        session.opened.insert(id.clone(), now_ms());
        session.cursors.get(&id).copied().unwrap_or(0)
    };
    shell::schedule_save(&app);
    Ok(Opened { doc, cursor })
}

/// Reads without touching recents, used to detect edits made elsewhere.
#[tauri::command(async)]
pub fn read_doc(app: AppHandle, id: String) -> Res<Document> {
    store(&app).read(&id).map_err(text)
}

#[tauri::command(async)]
pub fn create_doc(app: AppHandle, title: String, content: String) -> Res<Document> {
    store(&app).create(&title, &content).map_err(text)
}

#[derive(Serialize)]
pub struct Saved {
    modified: u64,
    external: bool,
}

#[tauri::command(async)]
pub fn save_doc(
    app: AppHandle,
    st: State<'_, AppState>,
    id: String,
    content: String,
    base: u64,
    cursor: u32,
) -> Res<Saved> {
    let (modified, external) = store(&app).save(&id, &content, base).map_err(text)?;
    st.session.lock().unwrap().cursors.insert(id, cursor);
    shell::schedule_save(&app);
    Ok(Saved { modified, external })
}

#[tauri::command(async)]
pub fn rename_doc(
    app: AppHandle,
    st: State<'_, AppState>,
    id: String,
    title: String,
) -> Res<Document> {
    let doc = store(&app).rename(&id, &title).map_err(text)?;
    if doc.id != id {
        let mut session = st.session.lock().unwrap();
        if let Some(at) = session.opened.remove(&id) {
            session.opened.insert(doc.id.clone(), at);
        }
        if let Some(at) = session.cursors.remove(&id) {
            session.cursors.insert(doc.id.clone(), at);
        }
        if session.last_doc.as_deref() == Some(id.as_str()) {
            session.last_doc = Some(doc.id.clone());
        }
    }
    shell::schedule_save(&app);
    Ok(doc)
}

#[tauri::command(async)]
pub fn duplicate_doc(app: AppHandle, id: String) -> Res<Document> {
    store(&app).duplicate(&id).map_err(text)
}

fn forget(app: &AppHandle, id: &str) {
    let st = app.state::<AppState>();
    let mut session = st.session.lock().unwrap();
    session.opened.remove(id);
    session.cursors.remove(id);
    drop(session);
    shell::schedule_save(app);
}

#[tauri::command(async)]
pub fn delete_doc(app: AppHandle, id: String) -> Res<()> {
    store(&app).delete(&id)?;
    forget(&app, &id);
    Ok(())
}

#[tauri::command(async)]
pub fn discard_if_empty(app: AppHandle, id: String) -> Res<bool> {
    let discarded = store(&app).discard_if_empty(&id).map_err(text)?;
    if discarded {
        forget(&app, &id);
    }
    Ok(discarded)
}

#[tauri::command(async)]
pub fn list_snapshots(app: AppHandle, id: String) -> Vec<Snapshot> {
    store(&app).snapshots(&id)
}

#[tauri::command(async)]
pub fn read_snapshot(app: AppHandle, id: String, at: u64) -> Res<String> {
    store(&app).read_snapshot(&id, at).map_err(text)
}

#[tauri::command(async)]
pub fn save_image(app: AppHandle, request: ipc::Request<'_>) -> Res<String> {
    let ext = request
        .headers()
        .get("x-ext")
        .and_then(|v| v.to_str().ok())
        .ok_or("Format d'image manquant")?;
    match request.body() {
        ipc::InvokeBody::Raw(bytes) => store(&app).save_image(ext, bytes).map_err(text),
        ipc::InvokeBody::Json(_) => Err("Image invalide".into()),
    }
}

#[tauri::command]
pub fn reveal_doc(app: AppHandle, id: String) -> Res<()> {
    let store = store(&app);
    let path = crate::store::resolve(&store.root, &id).map_err(text)?;
    app.opener().reveal_item_in_dir(path).map_err(text)
}

#[tauri::command]
pub fn open_link(app: AppHandle, url: String) -> Res<()> {
    let lower = url.to_lowercase();
    if !["https://", "http://", "mailto:"]
        .iter()
        .any(|s| lower.starts_with(s))
    {
        return Err("Seuls les liens web et e-mail peuvent être ouverts".into());
    }
    app.opener().open_url(url, None::<&str>).map_err(text)
}

#[tauri::command]
pub fn shell_state(app: AppHandle) -> ShellState {
    shell::snapshot(&app)
}

#[tauri::command]
pub fn shell_toggle(app: AppHandle) {
    let view = shell::snapshot(&app).view;
    if view == View::Editor {
        shell::collapse(&app);
    } else {
        shell::go(&app, View::Editor);
    }
}

#[tauri::command]
pub fn shell_collapse(app: AppHandle) {
    shell::collapse(&app);
}

#[tauri::command]
pub fn shell_hide(app: AppHandle) {
    shell::go(&app, View::Hidden);
}

#[tauri::command]
pub fn shell_zoom(app: AppHandle) {
    shell::zoom(&app);
}

#[tauri::command]
pub fn finish_hide(app: AppHandle) {
    shell::finish_hide(&app);
}

/// The entrance animation is over: the native shadow can hug the content.
#[tauri::command]
pub fn editor_settled(app: AppHandle) {
    shell::refresh_shadow(&app);
}

#[tauri::command]
pub fn set_click_through(app: AppHandle, on: bool) {
    shell::set_click_through(&app, on);
}

#[tauri::command]
pub fn bubble_menu(app: AppHandle, window: WebviewWindow) -> Res<()> {
    let menu = shell::bubble_menu(&app).map_err(text)?;
    window.popup_menu(&menu).map_err(text)
}

#[tauri::command]
pub fn start_onboarding(app: AppHandle) {
    onboarding::open(&app);
}

#[tauri::command]
pub fn finish_onboarding(app: AppHandle) {
    onboarding::finish(&app);
}

#[tauri::command]
pub async fn check_update(app: AppHandle) -> Res<Option<String>> {
    updates::check(&app).await
}

/// Goes through the normal exit, so that it is not taken for a crash.
#[tauri::command]
pub fn restart(app: AppHandle) {
    shell::mark_clean_exit(&app);
    app.request_restart();
}

#[tauri::command]
pub fn quit(app: AppHandle) {
    shell::quit(&app);
}
