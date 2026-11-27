use notify::{Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use tauri::{ipc::Response, AppHandle, Emitter, Manager, State};

const MD_EXT: [&str; 5] = ["md", "markdown", "mdown", "mkd", "mdx"];
const MAX_FILES: usize = 5000;
const MAX_DEPTH: usize = 12;

#[derive(Serialize)]
struct Node {
    name: String,
    path: String,
    is_dir: bool,
    children: Vec<Node>,
}

#[derive(Default)]
struct WatchState {
    watcher: Mutex<Option<RecommendedWatcher>>,
    paths: Arc<Mutex<HashSet<PathBuf>>>,
}

fn is_md(p: &Path) -> bool {
    p.extension()
        .and_then(|e| e.to_str())
        .map(|e| MD_EXT.contains(&e.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

fn walk(dir: &Path, depth: usize, count: &mut usize) -> Vec<Node> {
    let mut out = Vec::new();
    if depth > MAX_DEPTH || *count >= MAX_FILES {
        return out;
    }
    let Ok(rd) = fs::read_dir(dir) else { return out };
    let mut entries: Vec<_> = rd.filter_map(|e| e.ok()).collect();
    entries.sort_by_key(|e| e.file_name().to_string_lossy().to_lowercase());
    for e in entries {
        let name = e.file_name().to_string_lossy().to_string();
        if name.starts_with('.') || name == "node_modules" || name == "target" {
            continue;
        }
        let path = e.path();
        let Ok(ft) = e.file_type() else { continue };
        if ft.is_dir() {
            let children = walk(&path, depth + 1, count);
            if !children.is_empty() {
                out.push(Node { name, path: path.to_string_lossy().into(), is_dir: true, children });
            }
        } else if is_md(&path) {
            *count += 1;
            out.push(Node { name, path: path.to_string_lossy().into(), is_dir: false, children: vec![] });
        }
    }
    // folders first
    out.sort_by_key(|n| !n.is_dir);
    out
}

#[tauri::command]
fn read_text(path: String) -> Result<String, String> {
    let bytes = fs::read(&path).map_err(|e| e.to_string())?;
    Ok(String::from_utf8_lossy(&bytes).into_owned())
}

#[tauri::command]
fn read_bytes(path: String) -> Result<Response, String> {
    fs::read(&path).map(Response::new).map_err(|e| e.to_string())
}

#[tauri::command]
fn write_text(path: String, content: String) -> Result<(), String> {
    fs::write(&path, content).map_err(|e| e.to_string())
}

#[tauri::command]
fn list_tree(root: String) -> Result<Vec<Node>, String> {
    let p = PathBuf::from(&root);
    if !p.is_dir() {
        return Err("not a directory".into());
    }
    let mut count = 0;
    Ok(walk(&p, 0, &mut count))
}

#[tauri::command]
fn initial_files() -> Vec<String> {
    std::env::args()
        .skip(1)
        .filter(|a| !a.starts_with('-') && Path::new(a).exists())
        .collect()
}

#[tauri::command]
fn watch_files(app: AppHandle, state: State<'_, WatchState>, paths: Vec<String>) -> Result<(), String> {
    let set: HashSet<PathBuf> = paths.iter().map(PathBuf::from).collect();
    *state.paths.lock().unwrap() = set.clone();
    let mut guard = state.watcher.lock().unwrap();
    *guard = None; // drop the previous watcher
    if set.is_empty() {
        return Ok(());
    }
    let shared = state.paths.clone();
    let handle = app.clone();
    let mut w = notify::recommended_watcher(move |res: notify::Result<Event>| {
        if let Ok(ev) = res {
            if matches!(ev.kind, EventKind::Modify(_) | EventKind::Create(_)) {
                let watched = shared.lock().unwrap();
                for p in ev.paths {
                    if watched.contains(&p) {
                        let _ = handle.emit("file-changed", p.to_string_lossy().to_string());
                    }
                }
            }
        }
    })
    .map_err(|e| e.to_string())?;
    // watch parent dirs so atomic-rename saves (most editors) are still seen
    let dirs: HashSet<PathBuf> = set.iter().filter_map(|p| p.parent().map(|d| d.to_path_buf())).collect();
    for d in dirs {
        let _ = w.watch(&d, RecursiveMode::NonRecursive);
    }
    *guard = Some(w);
    Ok(())
}

#[cfg(not(any(target_os = "android", target_os = "ios")))]
fn focus_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[allow(unused_mut)]
    let mut builder = tauri::Builder::default();

    #[cfg(not(any(target_os = "android", target_os = "ios")))]
    {
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            let files: Vec<String> = args
                .into_iter()
                .skip(1)
                .filter(|a| !a.starts_with('-') && Path::new(a).exists())
                .collect();
            let _ = app.emit("open-files", files);
            focus_main(app);
        }));
    }

    builder
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .manage(WatchState::default())
        .invoke_handler(tauri::generate_handler![
            read_text,
            read_bytes,
            write_text,
            list_tree,
            initial_files,
            watch_files
        ])
        .build(tauri::generate_context!())
        .expect("error while building OctavoMD")
        .run(|_app, _event| {
            // macOS / iOS: files opened from Finder or "Open With"
            #[cfg(any(target_os = "macos", target_os = "ios"))]
            if let tauri::RunEvent::Opened { urls } = &_event {
                let files: Vec<String> = urls
                    .iter()
                    .filter_map(|u| u.to_file_path().ok())
                    .map(|p| p.to_string_lossy().to_string())
                    .collect();
                if !files.is_empty() {
                    let _ = _app.emit("open-files", files);
                }
            }
        });
}
