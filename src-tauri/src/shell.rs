//! Window state machine: compact bubble, expanded editor, hidden.

use crate::{
    geometry::{clamp_into, place_editor, screen_for, Rect},
    prefs::{self, Prefs, Session, VisibilityMode},
    AppState,
};
use objc2_foundation::{NSNotificationCenter, NSOperationQueue, NSString};
use serde::Serialize;
use std::{ptr::NonNull, sync::atomic::Ordering, thread, time::Duration};
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, WebviewWindow, Wry,
};
use tauri_nspanel::{
    tauri_panel, CollectionBehavior, ManagerExt, PanelLevel, StyleMask, WebviewWindowExt,
};

tauri_panel! {
    panel!(EditorPanel {
        config: { can_become_key_window: true, is_floating_panel: true }
    })
    panel!(BubblePanel {
        config: { can_become_key_window: false, is_floating_panel: true }
    })
}

pub const BUBBLE: &str = "bubble";
pub const EDITOR: &str = "editor";
const BUBBLE_SIZE: f64 = 72.0;
const HIDE_FALLBACK: Duration = Duration::from_millis(600);

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum View {
    Bubble,
    Editor,
    Hidden,
}

#[derive(Debug, Default)]
pub struct Shell {
    pub view: Option<View>,
    pub focused: bool,
    pub click_through: bool,
    /// A native dialog is open: losing focus to it is not leaving the app.
    pub dialog_open: bool,
    /// Last position we set ourselves, to tell user drags apart.
    placed: Option<(f64, f64)>,
    /// Frame to return to after a zoom, and whether the user had placed it.
    unzoomed: Option<(Rect, Option<(f64, f64)>)>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShellState {
    pub view: View,
    pub click_through: bool,
}

/// Where the editor goes when the user puts it away.
pub fn rest_view(mode: VisibilityMode) -> View {
    match mode {
        VisibilityMode::AutoHide => View::Hidden,
        VisibilityMode::Always | VisibilityMode::Bubble => View::Bubble,
    }
}

pub fn on_focus_lost(mode: VisibilityMode, held: bool) -> Option<View> {
    (!held).then(|| rest_view(mode))
}

pub fn on_toggle(view: View, focused: bool, mode: VisibilityMode) -> View {
    if view == View::Editor && focused {
        rest_view(mode)
    } else {
        View::Editor
    }
}

fn bubble_visible(view: View, mode: VisibilityMode) -> bool {
    match view {
        View::Bubble => true,
        View::Editor => mode == VisibilityMode::Bubble,
        View::Hidden => false,
    }
}

fn state(app: &AppHandle) -> tauri::State<'_, AppState> {
    app.state::<AppState>()
}

fn window(app: &AppHandle, label: &str) -> Option<WebviewWindow> {
    app.get_webview_window(label)
}

pub fn snapshot(app: &AppHandle) -> ShellState {
    let st = state(app);
    let shell = st.shell.lock().unwrap();
    ShellState {
        view: shell.view.unwrap_or(View::Hidden),
        click_through: shell.click_through,
    }
}

pub fn broadcast(app: &AppHandle) {
    let _ = app.emit("shell:state", snapshot(app));
}

fn prefs_of(app: &AppHandle) -> Prefs {
    state(app).prefs.lock().unwrap().clone()
}

fn session_of(app: &AppHandle) -> Session {
    state(app).session.lock().unwrap().clone()
}

/// Work areas of every display, in logical points.
fn screens(win: &WebviewWindow) -> Vec<Rect> {
    win.available_monitors()
        .unwrap_or_default()
        .iter()
        .map(|m| {
            let (s, area) = (m.scale_factor(), m.work_area());
            Rect {
                x: f64::from(area.position.x) / s,
                y: f64::from(area.position.y) / s,
                w: f64::from(area.size.width) / s,
                h: f64::from(area.size.height) / s,
            }
        })
        .collect()
}

pub fn setup(app: &AppHandle) -> tauri::Result<()> {
    let behavior = CollectionBehavior::new()
        .can_join_all_spaces()
        .full_screen_auxiliary()
        .ignores_cycle();
    if let Some(win) = window(app, BUBBLE) {
        let panel = win.to_panel::<BubblePanel>()?;
        let _ = panel.set_style_mask(StyleMask::empty().borderless().nonactivating_panel().into());
        panel.set_collection_behavior(behavior.into());
        panel.set_hides_on_deactivate(false);
        panel.set_has_shadow(false);
    }
    if let Some(win) = window(app, EDITOR) {
        let panel = win.to_panel::<EditorPanel>()?;
        let _ = panel.set_style_mask(
            StyleMask::empty()
                .borderless()
                .resizable()
                .nonactivating_panel()
                .into(),
        );
        panel.set_collection_behavior(behavior.into());
        panel.set_hides_on_deactivate(false);
    }
    watch_screens(app);
    apply_prefs(app, &prefs_of(app));
    Ok(())
}

/// macOS leaves panels where an unplugged display used to be.
fn watch_screens(app: &AppHandle) {
    let app = app.clone();
    let block = block2::RcBlock::new(move |_: NonNull<objc2_foundation::NSNotification>| {
        sync_bubble(&app);
        let open = state(&app).shell.lock().unwrap().view == Some(View::Editor);
        if let (true, Some(win)) = (open, window(&app, EDITOR)) {
            place(&app, &win);
        }
    });
    let name = NSString::from_str("NSApplicationDidChangeScreenParametersNotification");
    // Kept for the life of the app, so the observer is never removed.
    let observer = unsafe {
        NSNotificationCenter::defaultCenter().addObserverForName_object_queue_usingBlock(
            Some(&name),
            None,
            Some(&NSOperationQueue::mainQueue()),
            &block,
        )
    };
    std::mem::forget(observer);
}

pub fn apply_prefs(app: &AppHandle, prefs: &Prefs) {
    let (app, prefs) = (app.clone(), prefs.clone());
    let _ = app.clone().run_on_main_thread(move || {
        let (editor, bubble) = if prefs.always_on_top {
            (PanelLevel::Floating.value(), PanelLevel::Status.value())
        } else {
            (PanelLevel::Normal.value(), PanelLevel::Normal.value())
        };
        for (label, level) in [(EDITOR, editor), (BUBBLE, bubble)] {
            if let Ok(panel) = app.get_webview_panel(label) {
                panel.set_floating_panel(prefs.always_on_top);
                panel.set_level(level);
            }
            if let Some(win) = window(&app, label) {
                let _ = win.set_content_protected(prefs.privacy);
            }
        }
        if let Some(win) = window(&app, EDITOR) {
            let _ = win.set_min_size(Some(LogicalSize::new(prefs.min_width, prefs.min_height)));
        }
        sync_bubble(&app);
    });
}

fn bubble_rect(app: &AppHandle, screens: &[Rect]) -> Rect {
    let main = screens.first().copied().unwrap_or(Rect {
        x: 0.0,
        y: 0.0,
        w: 1440.0,
        h: 900.0,
    });
    let (x, y) = session_of(app)
        .bubble
        .unwrap_or((main.x + main.w - BUBBLE_SIZE - 12.0, main.y + main.h * 0.3));
    let rect = Rect {
        x,
        y,
        w: BUBBLE_SIZE,
        h: BUBBLE_SIZE,
    };
    screen_for(rect, screens).map_or(rect, |s| clamp_into(rect, s))
}

/// Main thread only.
fn sync_bubble(app: &AppHandle) {
    let Some(view) = state(app).shell.lock().unwrap().view else {
        return;
    };
    let mode = prefs_of(app).mode;
    let (Some(win), Ok(panel)) = (window(app, BUBBLE), app.get_webview_panel(BUBBLE)) else {
        return;
    };
    if !bubble_visible(view, mode) {
        panel.hide();
        return;
    }
    let rect = bubble_rect(app, &screens(&win));
    let moved = logical_position(&win)
        .is_none_or(|(x, y)| (x - rect.x).abs() > 1.0 || (y - rect.y).abs() > 1.0);
    if moved {
        let _ = win.set_position(LogicalPosition::new(rect.x, rect.y));
    }
    if !panel.is_visible() {
        panel.order_front_regardless();
    }
}

fn place(app: &AppHandle, win: &WebviewWindow) -> (f64, f64) {
    let (screens, session) = (screens(win), session_of(app));
    let bubble = bubble_rect(app, &screens);
    let (w, h) = session.editor_size;
    let wanted = match session.editor_pos {
        Some((x, y)) => {
            let rect = Rect { x, y, w, h };
            screen_for(rect, &screens).map_or(rect, |s| clamp_into(rect, s))
        }
        None => screen_for(bubble, &screens).map_or(
            Rect {
                x: 80.0,
                y: 80.0,
                w,
                h,
            },
            |s| place_editor(bubble, (w, h), s),
        ),
    };
    state(app).shell.lock().unwrap().placed = Some((wanted.x, wanted.y));
    let _ = win.set_size(LogicalSize::new(wanted.w, wanted.h));
    let _ = win.set_position(LogicalPosition::new(wanted.x, wanted.y));
    let (bx, by) = bubble.center();
    (bx - wanted.x, by - wanted.y)
}

pub fn go(app: &AppHandle, target: View) {
    let app = app.clone();
    let _ = app.clone().run_on_main_thread(move || {
        let previous = {
            let st = state(&app);
            let mut shell = st.shell.lock().unwrap();
            shell.view.replace(target)
        };
        if target == View::Editor {
            show_editor(&app, previous != Some(View::Editor));
        } else if previous == Some(View::Editor) {
            hide_editor(&app);
        }
        sync_bubble(&app);
        broadcast(&app);
    });
}

fn show_editor(app: &AppHandle, opening: bool) {
    let (Some(win), Ok(panel)) = (window(app, EDITOR), app.get_webview_panel(EDITOR)) else {
        return;
    };
    if opening {
        let origin = place(app, &win);
        set_shadow(app, false);
        let _ = win.emit("editor:show", origin);
    }
    panel.show_and_make_key();
}

fn set_shadow(app: &AppHandle, on: bool) {
    if let Ok(panel) = app.get_webview_panel(EDITOR) {
        panel.set_has_shadow(on);
        panel.as_panel().invalidateShadow();
    }
}

pub fn refresh_shadow(app: &AppHandle) {
    let app = app.clone();
    let _ = app.clone().run_on_main_thread(move || {
        if state(&app).shell.lock().unwrap().view == Some(View::Editor) {
            set_shadow(&app, true);
        }
    });
}

/// The webview saves and plays its exit first, then calls `finish_hide`.
/// A stuck webview must not leave the window on screen.
fn hide_editor(app: &AppHandle) {
    set_shadow(app, false);
    let _ = app.emit_to(EDITOR, "editor:hide", ());
    let app = app.clone();
    thread::spawn(move || {
        thread::sleep(HIDE_FALLBACK);
        finish_hide(&app);
    });
}

pub fn finish_hide(app: &AppHandle) {
    let app = app.clone();
    let _ = app.clone().run_on_main_thread(move || {
        if state(&app).shell.lock().unwrap().view == Some(View::Editor) {
            return;
        }
        if let Ok(panel) = app.get_webview_panel(EDITOR) {
            panel.hide();
        }
    });
}

/// Fills the work area, or returns to the previous frame.
pub fn zoom(app: &AppHandle) {
    let app = app.clone();
    let _ = app.clone().run_on_main_thread(move || {
        let Some(win) = window(&app, EDITOR) else {
            return;
        };
        let (Some((x, y)), Ok(scale), Ok(size)) =
            (logical_position(&win), win.scale_factor(), win.inner_size())
        else {
            return;
        };
        let size = size.to_logical::<f64>(scale);
        let now = Rect {
            x,
            y,
            w: size.width,
            h: size.height,
        };
        let Some(screen) = screen_for(now, &screens(&win)) else {
            return;
        };
        let full = (now.w - screen.w).abs() < 2.0 && (now.h - screen.h).abs() < 2.0;
        let previous = state(&app).shell.lock().unwrap().unzoomed.take();
        let target = match previous {
            Some((rect, pos)) if full => {
                state(&app).session.lock().unwrap().editor_pos = pos;
                clamp_into(rect, screen)
            }
            _ => {
                let pos = session_of(&app).editor_pos;
                state(&app).shell.lock().unwrap().unzoomed = Some((now, pos));
                screen
            }
        };
        let _ = win.set_size(LogicalSize::new(target.w, target.h));
        let _ = win.set_position(LogicalPosition::new(target.x, target.y));
    });
}

pub fn toggle(app: &AppHandle) {
    let (view, focused) = {
        let st = state(app);
        let shell = st.shell.lock().unwrap();
        (shell.view.unwrap_or(View::Hidden), shell.focused)
    };
    go(app, on_toggle(view, focused, prefs_of(app).mode));
}

pub fn collapse(app: &AppHandle) {
    go(app, rest_view(prefs_of(app).mode));
}

pub fn set_click_through(app: &AppHandle, on: bool) {
    state(app).shell.lock().unwrap().click_through = on;
    if let Some(win) = window(app, EDITOR) {
        let _ = win.set_ignore_cursor_events(on);
    }
    let _ = state(app)
        .click_through_item
        .lock()
        .unwrap()
        .as_ref()
        .map(|i| i.set_checked(on));
    broadcast(app);
}

pub fn editor_focus(app: &AppHandle, focused: bool) {
    let next = {
        let st = state(app);
        let (mode, auto_close) = {
            let prefs = st.prefs.lock().unwrap();
            (prefs.mode, prefs.auto_close)
        };
        let mut shell = st.shell.lock().unwrap();
        shell.focused = focused;
        let held = !auto_close || shell.click_through || shell.dialog_open;
        if focused || shell.view != Some(View::Editor) {
            None
        } else {
            on_focus_lost(mode, held)
        }
    };
    if !focused {
        let _ = app.emit_to(EDITOR, "editor:flush", ());
    }
    if let Some(view) = next {
        go(app, view);
    }
}

fn logical_position(win: &WebviewWindow) -> Option<(f64, f64)> {
    let scale = win.scale_factor().ok()?;
    let pos = win.outer_position().ok()?.to_logical::<f64>(scale);
    Some((pos.x, pos.y))
}

pub fn bubble_moved(app: &AppHandle) {
    let Some(win) = window(app, BUBBLE) else {
        return;
    };
    if !win.is_visible().unwrap_or(false) {
        return;
    }
    let Some(pos) = logical_position(&win) else {
        return;
    };
    let st = state(app);
    let open = st.shell.lock().unwrap().view == Some(View::Editor);
    let follow = {
        let mut session = st.session.lock().unwrap();
        if session.bubble == Some(pos) {
            return;
        }
        session.bubble = Some(pos);
        if !open {
            session.editor_pos = None;
        }
        open && session.editor_pos.is_none()
    };
    if follow {
        if let Some(editor) = window(app, EDITOR) {
            place(app, &editor);
        }
    }
    schedule_save(app);
}

pub fn editor_moved(app: &AppHandle) {
    let Some(pos) = window(app, EDITOR).and_then(|w| logical_position(&w)) else {
        return;
    };
    let st = state(app);
    {
        let shell = st.shell.lock().unwrap();
        let ours = shell
            .placed
            .is_some_and(|(x, y)| (x - pos.0).abs() < 2.0 && (y - pos.1).abs() < 2.0);
        if shell.view != Some(View::Editor) || ours {
            return;
        }
    }
    st.session.lock().unwrap().editor_pos = Some(pos);
    schedule_save(app);
}

pub fn editor_resized(app: &AppHandle) {
    let Some(win) = window(app, EDITOR) else {
        return;
    };
    let (Ok(scale), Ok(size)) = (win.scale_factor(), win.inner_size()) else {
        return;
    };
    let size = size.to_logical::<f64>(scale);
    let st = state(app);
    if st.shell.lock().unwrap().view != Some(View::Editor) || size.width < 100.0 {
        return;
    }
    st.session.lock().unwrap().editor_size = (size.width, size.height);
    schedule_save(app);
}

/// Coalesces bursts (drags, cursor moves) into one write.
pub fn schedule_save(app: &AppHandle) {
    if state(app).save_pending.swap(true, Ordering::SeqCst) {
        return;
    }
    let app = app.clone();
    thread::spawn(move || {
        thread::sleep(Duration::from_millis(600));
        state(&app).save_pending.store(false, Ordering::SeqCst);
        save_session(&app);
    });
}

pub fn save_session(app: &AppHandle) {
    let st = state(app);
    let session = st.session.lock().unwrap();
    if let Err(e) = prefs::save(&st.session_path, &*session) {
        eprintln!("session save failed: {e}");
    }
}

pub fn request_quit(app: &AppHandle) {
    let _ = app.emit_to(EDITOR, "app:quit", ());
    let app = app.clone();
    thread::spawn(move || {
        thread::sleep(Duration::from_millis(1500));
        quit(&app);
    });
}

pub fn mark_clean_exit(app: &AppHandle) {
    state(app).session.lock().unwrap().clean_exit = true;
    save_session(app);
}

pub fn quit(app: &AppHandle) {
    mark_clean_exit(app);
    app.exit(0);
}

pub fn bubble_menu(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let item = |id: &str, text: &str| MenuItem::with_id(app, id, text, true, None::<&str>);
    Menu::with_items(
        app,
        &[
            &item("toggle", "Ouvrir ou réduire")?,
            &item("new", "Nouvelle note")?,
            &PredefinedMenuItem::separator(app)?,
            &item("hide", "Masquer la bulle")?,
            &item("settings", "Réglages…")?,
            &PredefinedMenuItem::separator(app)?,
            &item("quit", "Quitter Ghostnote")?,
        ],
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use VisibilityMode::*;

    #[test]
    fn leaving_the_app_follows_the_mode() {
        assert_eq!(on_focus_lost(Bubble, false), Some(View::Bubble));
        assert_eq!(on_focus_lost(AutoHide, false), Some(View::Hidden));
        assert_eq!(on_focus_lost(Bubble, true), None);
        assert_eq!(on_focus_lost(AutoHide, true), None);
    }

    #[test]
    fn shortcut_focuses_before_it_hides() {
        assert_eq!(on_toggle(View::Editor, false, Bubble), View::Editor);
        assert_eq!(on_toggle(View::Editor, true, Bubble), View::Bubble);
        assert_eq!(on_toggle(View::Editor, true, AutoHide), View::Hidden);
        assert_eq!(on_toggle(View::Hidden, false, AutoHide), View::Editor);
    }

    #[test]
    fn auto_hide_never_shows_the_bubble() {
        for view in [View::Editor, View::Hidden, rest_view(AutoHide)] {
            assert!(!bubble_visible(view, AutoHide));
        }
        assert!(bubble_visible(View::Editor, Bubble));
    }
}
