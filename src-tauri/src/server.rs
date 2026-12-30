use crate::db::{DbError, DbState, SelectionEntry};
use axum::body::Body;
use axum::extract::{DefaultBodyLimit, Multipart, Path, Query, State};
use axum::http::{header, HeaderMap, HeaderValue, StatusCode, Uri};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use chrono::Utc;
use flate2::read::GzDecoder;
use serde::{Deserialize, Deserializer};
use serde_json::json;
use std::io::Read;
use std::sync::Arc;

mod embedded {
    include!(concat!(env!("OUT_DIR"), "/embedded_assets.rs"));
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct WindowControlState {
    pub maximized: bool,
    pub always_on_top: bool,
}

#[derive(Clone)]
pub struct AppState {
    pub db: DbState,
    pub on_focus: Option<Arc<dyn Fn() + Send + Sync>>,
    pub on_ready: Option<Arc<dyn Fn() + Send + Sync>>,
    pub pick_save_path: Option<Arc<dyn Fn(&str) -> Option<std::path::PathBuf> + Send + Sync>>,
    pub on_open_url: Option<Arc<dyn Fn(&str) -> Result<(), String> + Send + Sync>>,
    pub on_window_action:
        Option<Arc<dyn Fn(&str) -> Result<WindowControlState, String> + Send + Sync>>,
    pub updater: Option<Arc<crate::updater::DesktopUpdaterController>>,
    pub sync: crate::sync::SyncSessionController,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SyncPeerBody {
    peer_url: Option<String>,
    pin: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CloudSyncProxyBody {
    action: Option<String>,
    url: Option<String>,
    auth_header: Option<String>,
    base64_body: Option<String>,
}

#[derive(Deserialize)]
struct OpenUrlBody {
    url: String,
}

#[derive(Deserialize)]
struct WindowActionBody {
    action: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CreateFolderBody {
    name: Option<String>,
    parent_id: Option<String>,
    tab_color: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct UpdateFolderBody {
    name: Option<String>,
    #[serde(default, deserialize_with = "deserialize_nullable_field")]
    parent_id: Option<Option<String>>,
    tab_color: Option<String>,
    #[serde(default, deserialize_with = "deserialize_nullable_field")]
    cover_stamp: Option<Option<String>>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CreateNoteBody {
    title: Option<String>,
    content: Option<String>,
    folder_id: Option<String>,
    is_favorite: Option<bool>,
    is_pinned: Option<bool>,
    tags: Option<Vec<String>>,
    scheduled_date: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct UpdateNoteBody {
    title: Option<String>,
    content: Option<String>,
    #[serde(default, deserialize_with = "deserialize_nullable_field")]
    folder_id: Option<Option<String>>,
    is_favorite: Option<bool>,
    is_pinned: Option<bool>,
    tags: Option<Vec<String>>,
    #[serde(default, deserialize_with = "deserialize_nullable_field")]
    scheduled_date: Option<Option<String>>,
    #[serde(default, deserialize_with = "deserialize_nullable_field")]
    cover_stamp: Option<Option<String>>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CreateTemplateBody {
    name: Option<String>,
    content: Option<String>,
    tags: Option<Vec<String>>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ToggleCompletedDateBody {
    date: String,
    completed: bool,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct CreateCalendarTaskBody {
    title: Option<String>,
    due_date: Option<String>,
    category: Option<String>,
    note_id: Option<String>,
    recurrence: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct UpdateCalendarTaskBody {
    title: Option<String>,
    due_date: Option<String>,
    category: Option<String>,
    completed: Option<bool>,
    #[serde(default, deserialize_with = "deserialize_nullable_field")]
    note_id: Option<Option<String>>,
    recurrence: Option<String>,
    toggle_completed_date: Option<ToggleCompletedDateBody>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct UpdateSettingsBody {
    auto_sync_exports: Option<bool>,
    hints_dismissed: Option<bool>,
    desktop_prefs: Option<serde_json::Value>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LockActionBody {
    action: Option<String>,
    passcode: Option<String>,
    current_passcode: Option<String>,
}

#[derive(Deserialize)]
struct AttachmentQuery {
    download: Option<String>,
}

#[derive(Deserialize)]
struct AutoBackupQuery {
    ensure: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RestoreAutoBackupBody {
    filename: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ItemsBody {
    items: Option<Vec<SelectionEntry>>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct BulkBody {
    action: Option<String>,
    items: Option<Vec<SelectionEntry>>,
    target_folder_id: Option<String>,
    is_favorite: Option<bool>,
}

fn deserialize_nullable_field<'de, D>(
    deserializer: D,
) -> Result<Option<Option<String>>, D::Error>
where
    D: Deserializer<'de>,
{
    Ok(Some(Option::<String>::deserialize(deserializer)?))
}

fn error_response(err: DbError) -> Response {
    let status = match &err {
        DbError::BadRequest(_) => StatusCode::BAD_REQUEST,
        DbError::Forbidden(_) => StatusCode::FORBIDDEN,
        DbError::NotFound(_) => StatusCode::NOT_FOUND,
        DbError::Internal(_) => StatusCode::INTERNAL_SERVER_ERROR,
    };
    (status, Json(json!({ "error": err.to_string() }))).into_response()
}

fn validate_items(raw: Option<Vec<SelectionEntry>>) -> Result<Vec<SelectionEntry>, Response> {
    let Some(items) = raw else {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "No items specified." })),
        )
            .into_response());
    };
    if items.is_empty() {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "No items specified." })),
        )
            .into_response());
    }
    for entry in &items {
        if (entry.kind != "folder" && entry.kind != "note") || entry.id.trim().is_empty() {
            return Err((
                StatusCode::BAD_REQUEST,
                Json(json!({ "error": "Invalid selection entry." })),
            )
                .into_response());
        }
    }
    Ok(items)
}

#[cfg(test)]
pub fn build_router(db: DbState) -> Router {
    build_router_with_callbacks(db, None, None, None, None, None, None)
}

pub fn build_router_with_callbacks(
    db: DbState,
    on_focus: Option<Arc<dyn Fn() + Send + Sync>>,
    on_ready: Option<Arc<dyn Fn() + Send + Sync>>,
    pick_save_path: Option<Arc<dyn Fn(&str) -> Option<std::path::PathBuf> + Send + Sync>>,
    on_open_url: Option<Arc<dyn Fn(&str) -> Result<(), String> + Send + Sync>>,
    on_window_action:
        Option<Arc<dyn Fn(&str) -> Result<WindowControlState, String> + Send + Sync>>,
    updater: Option<Arc<crate::updater::DesktopUpdaterController>>,
) -> Router {
    let state = AppState {
        db,
        on_focus,
        on_ready,
        pick_save_path,
        on_open_url,
        on_window_action,
        updater,
        sync: crate::sync::SyncSessionController::default(),
    };
    Router::new()
        .route("/api/workspace", get(get_workspace))
        .route("/api/settings", get(get_settings).patch(update_settings))
        .route("/api/folders", post(create_folder))
        .route(
            "/api/folders/{id}",
            axum::routing::patch(update_folder).delete(delete_folder),
        )
        .route("/api/folders/{id}/lock", post(manage_folder_lock_route))
        .route("/api/notes", post(create_note))
        .route(
            "/api/notes/{id}",
            get(get_note).patch(update_note).delete(delete_note),
        )
        .route("/api/notes/{id}/lock", post(manage_note_lock_route))
        .route("/api/notes/{id}/export", get(export_note_markdown))
        .route("/api/notes/{id}/export-save-as", post(export_note_save_as))
        .route("/api/notes/{id}/export-folder", post(export_note_to_folder))
        .route("/api/export/folder", post(export_all_to_folder))
        .route("/api/notes/{id}/duplicate", post(duplicate_note))
        .route(
            "/api/notes/{id}/revisions",
            get(list_revisions).post(create_revision),
        )
        .route(
            "/api/notes/{id}/revisions/{rev_id}/restore",
            post(restore_revision),
        )
        .route("/api/templates", post(create_template))
        .route(
            "/api/templates/{id}",
            axum::routing::delete(delete_template),
        )
        .route("/api/calendar-tasks", post(create_calendar_task))
        .route(
            "/api/calendar-tasks/{id}",
            axum::routing::patch(update_calendar_task).delete(delete_calendar_task),
        )
        .route(
            "/api/focus-sessions",
            get(get_focus_sessions).post(record_focus_session),
        )
        .route("/api/trash/restore", post(trash_restore))
        .route("/api/trash/delete", post(trash_delete))
        .route("/api/trash/empty", post(trash_empty))
        .route("/api/bulk", post(bulk_action))
        .route("/api/backup", get(download_backup))
        .route(
            "/api/backup/restore",
            post(restore_backup).layer(DefaultBodyLimit::max(55 * 1024 * 1024)),
        )
        .route(
            "/api/backup/auto",
            get(get_auto_backups).post(create_auto_backup),
        )
        .route("/api/backup/auto/restore", post(restore_auto_backup))
        .route(
            "/api/sync/session",
            get(get_sync_session)
                .post(start_sync_session)
                .delete(stop_sync_session),
        )
        .route("/api/sync/peer", post(sync_with_peer_route))
        .route("/api/sync/export", get(download_backup))
        .route(
            "/api/sync/merge",
            post(merge_sync_zip_route).layer(DefaultBodyLimit::max(55 * 1024 * 1024)),
        )
        .route(
            "/api/sync/cloud",
            post(cloud_sync_proxy_route).layer(DefaultBodyLimit::max(75 * 1024 * 1024)),
        )
        .route(
            "/api/notes/{id}/attachments",
            post(upload_attachment).layer(DefaultBodyLimit::max(28 * 1024 * 1024)),
        )
        .route(
            "/api/attachments/{id}",
            get(get_attachment).delete(delete_attachment),
        )
        .route("/api/internal/focus", post(focus_window))
        .route("/api/internal/ready", post(mark_window_ready))
        .route("/api/internal/open-url", post(open_external_url))
        .route("/api/internal/window/state", get(get_window_state_route))
        .route("/api/internal/window/action", post(window_action_route))
        .route("/api/updater/status", get(updater_status_route))
        .route("/api/updater/check", post(updater_check_route))
        .route("/api/updater/install", post(updater_install_route))
        .route("/api/ai/models", post(ai_list_models))
        .route("/api/ai/chat", post(ai_chat))
        .route(
            "/api/ai/secret",
            get(ai_get_secret)
                .put(ai_put_secret)
                .delete(ai_delete_secret),
        )
        .fallback(static_asset_handler)
        .with_state(state)
}

async fn focus_window(State(state): State<AppState>) -> Response {
    if let Some(ref cb) = state.on_focus {
        cb();
    }
    (StatusCode::OK, Json(json!({ "ok": true }))).into_response()
}

async fn mark_window_ready(State(state): State<AppState>) -> Response {
    if let Some(ref cb) = state.on_ready {
        cb();
    }
    (StatusCode::OK, Json(json!({ "ok": true }))).into_response()
}

async fn updater_status_route(State(state): State<AppState>) -> Response {
    let snap = state
        .updater
        .as_ref()
        .map(|u| u.snapshot())
        .unwrap_or_else(crate::updater::unsupported_snapshot);
    (StatusCode::OK, Json(snap)).into_response()
}

async fn updater_check_route(State(state): State<AppState>) -> Response {
    let snap = match state.updater.as_ref() {
        Some(u) => u.check_for_updates().await,
        None => crate::updater::unsupported_snapshot(),
    };
    (StatusCode::OK, Json(snap)).into_response()
}

async fn updater_install_route(State(state): State<AppState>) -> Response {
    match state.updater.as_ref() {
        Some(u) => match u.start_install().await {
            Ok(snap) => (StatusCode::OK, Json(snap)).into_response(),
            Err(msg) => (StatusCode::CONFLICT, Json(json!({ "error": msg }))).into_response(),
        },
        None => (
            StatusCode::BAD_REQUEST,
            Json(json!({
                "error": "Auto-update is only available in the installed desktop app."
            })),
        )
            .into_response(),
    }
}

fn is_allowed_external_url(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty()
        || trimmed.len() > 2048
        || trimmed.bytes().any(|b| b < 0x20 || b == 0x7f)
    {
        return None;
    }
    let lower = trimmed.to_ascii_lowercase();
    if lower.starts_with("http://")
        || lower.starts_with("https://")
        || lower.starts_with("mailto:")
    {
        Some(trimmed.to_string())
    } else {
        None
    }
}

async fn open_external_url(
    State(state): State<AppState>,
    Json(body): Json<OpenUrlBody>,
) -> Response {
    let Some(safe_url) = is_allowed_external_url(&body.url) else {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "Only http, https, and mailto URLs can be opened." })),
        )
            .into_response();
    };
    if let Some(ref cb) = state.on_open_url {
        if let Err(err) = cb(&safe_url) {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "error": err })),
            )
                .into_response();
        }
    }
    (StatusCode::OK, Json(json!({ "ok": true }))).into_response()
}

fn is_allowed_window_action(action: &str) -> bool {
    matches!(
        action,
        "medium"
            | "minimize"
            | "toggle-maximize"
            | "toggle-always-on-top"
            | "close"
            | "start-drag"
    )
}

async fn get_window_state_route(State(state): State<AppState>) -> Response {
    let win_state = match state.on_window_action {
        Some(ref cb) => cb("state").unwrap_or_default(),
        None => WindowControlState::default(),
    };
    (
        StatusCode::OK,
        Json(json!({
            "maximized": win_state.maximized,
            "alwaysOnTop": win_state.always_on_top,
        })),
    )
        .into_response()
}

async fn window_action_route(
    State(state): State<AppState>,
    Json(body): Json<WindowActionBody>,
) -> Response {
    let action = body.action.trim();
    if !is_allowed_window_action(action) {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "Unknown window action." })),
        )
            .into_response();
    }
    let win_state = if let Some(ref cb) = state.on_window_action {
        match cb(action) {
            Ok(next) => next,
            Err(err) => {
                return (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    Json(json!({ "error": err })),
                )
                    .into_response();
            }
        }
    } else {
        WindowControlState::default()
    };
    (
        StatusCode::OK,
        Json(json!({
            "ok": true,
            "maximized": win_state.maximized,
            "alwaysOnTop": win_state.always_on_top,
        })),
    )
        .into_response()
}

async fn get_workspace(State(state): State<AppState>) -> Response {
    match state.db.get_workspace_data() {
        Ok(data) => (StatusCode::OK, Json(data)).into_response(),
        Err(err) => error_response(err),
    }
}

async fn create_folder(
    State(state): State<AppState>,
    Json(body): Json<CreateFolderBody>,
) -> Response {
    let name = body.name.unwrap_or_default();
    match state
        .db
        .create_folder(&name, body.parent_id.as_deref(), body.tab_color.as_deref())
    {
        Ok(folder) => (StatusCode::CREATED, Json(folder)).into_response(),
        Err(err) => error_response(err),
    }
}

async fn update_folder(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(body): Json<UpdateFolderBody>,
) -> Response {
    let parent_opt = body.parent_id.as_ref().map(|opt| opt.as_deref());
    let stamp_opt = body.cover_stamp.as_ref().map(|opt| opt.as_deref());
    match state.db.update_folder(
        &id,
        body.name.as_deref(),
        parent_opt,
        body.tab_color.as_deref(),
        stamp_opt,
    ) {
        Ok(folder) => (StatusCode::OK, Json(folder)).into_response(),
        Err(err) => error_response(err),
    }
}

async fn delete_folder(State(state): State<AppState>, Path(id): Path<String>) -> Response {
    match state.db.delete_folder(&id) {
        Ok(true) => (StatusCode::OK, Json(json!({ "trashedId": id }))).into_response(),
        Ok(false) => (
            StatusCode::NOT_FOUND,
            Json(json!({ "error": "Folder not found." })),
        )
            .into_response(),
        Err(err) => error_response(err),
    }
}

async fn create_note(
    State(state): State<AppState>,
    Json(body): Json<CreateNoteBody>,
) -> Response {
    match state.db.create_note(
        body.title.as_deref(),
        body.content.as_deref(),
        body.folder_id.as_deref(),
        body.is_favorite.unwrap_or(false),
        body.is_pinned.unwrap_or(false),
        body.tags.as_deref(),
        body.scheduled_date.as_deref(),
    ) {
        Ok(note) => (StatusCode::CREATED, Json(note)).into_response(),
        Err(err) => error_response(err),
    }
}

async fn get_note(State(state): State<AppState>, Path(id): Path<String>) -> Response {
    match state.db.get_note_by_id(&id) {
        Ok(Some(note)) => (StatusCode::OK, Json(note)).into_response(),
        Ok(None) => (
            StatusCode::NOT_FOUND,
            Json(json!({ "error": "Note not found." })),
        )
            .into_response(),
        Err(err) => error_response(err),
    }
}

fn build_note_markdown_export(title: &str, content: &str) -> (String, String) {
    let clean_title = if title.trim().is_empty() {
        "Untitled Note"
    } else {
        title.trim()
    };
    let markdown = format!("# {clean_title}\n\n{content}");
    let safe_stem: String = clean_title
        .chars()
        .map(|c| {
            if c.is_control()
                || matches!(c, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*')
            {
                '-'
            } else {
                c
            }
        })
        .collect();
    let trimmed_stem = safe_stem.trim().trim_matches('.');
    let base = if trimmed_stem.is_empty() {
        "note"
    } else {
        trimmed_stem
    };
    let ascii_stem: String = base
        .chars()
        .map(|c| if c.is_ascii_graphic() || c == ' ' { c } else { '_' })
        .collect();
    (format!("{ascii_stem}.md"), markdown)
}

async fn export_note_markdown(State(state): State<AppState>, Path(id): Path<String>) -> Response {
    match state.db.get_note_by_id(&id) {
        Ok(Some(note)) => {
            let (filename, markdown) = build_note_markdown_export(&note.title, &note.content);

            let mut resp = Response::new(Body::from(markdown));
            *resp.status_mut() = StatusCode::OK;
            let headers = resp.headers_mut();
            headers.insert(
                header::CONTENT_TYPE,
                HeaderValue::from_static("text/markdown; charset=utf-8"),
            );
            if let Ok(cd) = HeaderValue::from_str(&format!("attachment; filename=\"{filename}\"")) {
                headers.insert(header::CONTENT_DISPOSITION, cd);
            }
            headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
            resp
        }
        Ok(None) => (
            StatusCode::NOT_FOUND,
            Json(json!({ "error": "Note not found." })),
        )
            .into_response(),
        Err(err) => error_response(err),
    }
}

async fn export_note_save_as(State(state): State<AppState>, Path(id): Path<String>) -> Response {
    let note = match state.db.get_note_by_id(&id) {
        Ok(Some(note)) => note,
        Ok(None) => {
            return (
                StatusCode::NOT_FOUND,
                Json(json!({ "error": "Note not found." })),
            )
                .into_response();
        }
        Err(err) => return error_response(err),
    };

    let Some(picker) = state.pick_save_path.clone() else {
        return (
            StatusCode::NOT_IMPLEMENTED,
            Json(json!({ "error": "Save dialog is unavailable." })),
        )
            .into_response();
    };

    let (suggested_filename, markdown) = build_note_markdown_export(&note.title, &note.content);
    let suggested_for_thread = suggested_filename.clone();
    match tokio::task::spawn_blocking(move || picker(&suggested_for_thread)).await {
        Ok(Some(path)) => match std::fs::write(&path, markdown.as_bytes()) {
            Ok(()) => (
                StatusCode::OK,
                Json(json!({
                    "saved": true,
                    "path": path.to_string_lossy()
                })),
            )
                .into_response(),
            Err(err) => (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "error": format!("Failed to write file: {err}") })),
            )
                .into_response(),
        },
        Ok(None) => (
            StatusCode::OK,
            Json(json!({ "saved": false, "cancelled": true })),
        )
            .into_response(),
        Err(_) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "error": "Save dialog failed." })),
        )
            .into_response(),
    }
}

async fn export_note_to_folder(State(state): State<AppState>, Path(id): Path<String>) -> Response {
    match state.db.export_note_to_app_folder(&id) {
        Ok(Some((full_path, relative_path))) => (
            StatusCode::OK,
            Json(json!({
                "saved": true,
                "path": full_path.to_string_lossy(),
                "relativePath": relative_path
            })),
        )
            .into_response(),
        Ok(None) => (
            StatusCode::NOT_FOUND,
            Json(json!({ "error": "Note not found." })),
        )
            .into_response(),
        Err(err) => error_response(err),
    }
}

async fn export_all_to_folder(State(state): State<AppState>) -> Response {
    match state.db.export_all_notes_to_app_folder() {
        Ok((exported_notes, exported_folders, export_dir)) => (
            StatusCode::OK,
            Json(json!({
                "exportedNotes": exported_notes,
                "exportedFolders": exported_folders,
                "exportDir": export_dir.to_string_lossy()
            })),
        )
            .into_response(),
        Err(err) => error_response(err),
    }
}

async fn update_note(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(body): Json<UpdateNoteBody>,
) -> Response {
    let folder_opt = body.folder_id.as_ref().map(|opt| opt.as_deref());
    let scheduled_opt = body.scheduled_date.as_ref().map(|opt| opt.as_deref());
    let stamp_opt = body.cover_stamp.as_ref().map(|opt| opt.as_deref());
    match state.db.update_note(
        &id,
        body.title.as_deref(),
        body.content.as_deref(),
        folder_opt,
        body.is_favorite,
        body.is_pinned,
        body.tags.as_deref(),
        scheduled_opt,
        stamp_opt,
    ) {
        Ok(note) => (StatusCode::OK, Json(note)).into_response(),
        Err(err) => error_response(err),
    }
}

async fn duplicate_note(State(state): State<AppState>, Path(id): Path<String>) -> Response {
    match state.db.duplicate_note(&id) {
        Ok(Some(note)) => (StatusCode::CREATED, Json(note)).into_response(),
        Ok(None) => (
            StatusCode::NOT_FOUND,
            Json(json!({ "error": "Note not found." })),
        )
            .into_response(),
        Err(err) => error_response(err),
    }
}

async fn list_revisions(State(state): State<AppState>, Path(id): Path<String>) -> Response {
    match state.db.list_note_revisions(&id) {
        Ok(Some(revisions)) => (StatusCode::OK, Json(json!({ "revisions": revisions }))).into_response(),
        Ok(None) => (
            StatusCode::NOT_FOUND,
            Json(json!({ "error": "Note not found." })),
        )
            .into_response(),
        Err(err) => error_response(err),
    }
}

async fn create_revision(State(state): State<AppState>, Path(id): Path<String>) -> Response {
    match state.db.create_note_revision(&id) {
        Ok(Some(revisions)) => {
            (StatusCode::CREATED, Json(json!({ "revisions": revisions }))).into_response()
        }
        Ok(None) => (
            StatusCode::NOT_FOUND,
            Json(json!({ "error": "Note not found." })),
        )
            .into_response(),
        Err(err) => error_response(err),
    }
}

async fn restore_revision(
    State(state): State<AppState>,
    Path((id, rev_id)): Path<(String, String)>,
) -> Response {
    match state.db.restore_note_revision(&id, &rev_id) {
        Ok(Some(note)) => (StatusCode::OK, Json(note)).into_response(),
        Ok(None) => (
            StatusCode::NOT_FOUND,
            Json(json!({ "error": "Note or revision not found." })),
        )
            .into_response(),
        Err(err) => error_response(err),
    }
}

async fn create_template(
    State(state): State<AppState>,
    Json(body): Json<CreateTemplateBody>,
) -> Response {
    let tags = body.tags.unwrap_or_default();
    match state.db.create_template(
        body.name.as_deref().unwrap_or(""),
        body.content.as_deref().unwrap_or(""),
        &tags,
    ) {
        Ok(template) => (StatusCode::CREATED, Json(template)).into_response(),
        Err(err) => error_response(err),
    }
}

async fn delete_template(State(state): State<AppState>, Path(id): Path<String>) -> Response {
    match state.db.delete_template(&id) {
        Ok(true) => (StatusCode::OK, Json(json!({ "deletedId": id }))).into_response(),
        Ok(false) => (
            StatusCode::NOT_FOUND,
            Json(json!({ "error": "Template not found." })),
        )
            .into_response(),
        Err(err) => error_response(err),
    }
}

async fn create_calendar_task(
    State(state): State<AppState>,
    Json(body): Json<CreateCalendarTaskBody>,
) -> Response {
    match state.db.create_calendar_task(
        body.title.as_deref().unwrap_or(""),
        body.due_date.as_deref().unwrap_or(""),
        body.category.as_deref(),
        body.note_id.as_deref(),
        body.recurrence.as_deref(),
    ) {
        Ok(task) => (StatusCode::CREATED, Json(task)).into_response(),
        Err(err) => error_response(err),
    }
}

async fn update_calendar_task(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(body): Json<UpdateCalendarTaskBody>,
) -> Response {
    let toggle_tuple = body
        .toggle_completed_date
        .as_ref()
        .map(|t| (t.date.as_str(), t.completed));
    let note_id_ref = body.note_id.as_ref().map(|opt| opt.as_deref());
    match state.db.update_calendar_task(
        &id,
        body.title.as_deref(),
        body.due_date.as_deref(),
        body.category.as_deref(),
        body.completed,
        note_id_ref,
        body.recurrence.as_deref(),
        toggle_tuple,
    ) {
        Ok(Some(task)) => (StatusCode::OK, Json(task)).into_response(),
        Ok(None) => (
            StatusCode::NOT_FOUND,
            Json(json!({ "error": "Task not found." })),
        )
            .into_response(),
        Err(err) => error_response(err),
    }
}

async fn get_settings(State(state): State<AppState>) -> Response {
    let auto_sync = match state.db.get_auto_sync_exports() {
        Ok(v) => v,
        Err(err) => return error_response(err),
    };
    let hints_dismissed = match state.db.get_hints_dismissed() {
        Ok(v) => v,
        Err(err) => return error_response(err),
    };
    let desktop_prefs = match state.db.get_desktop_prefs() {
        Ok(v) => v,
        Err(err) => return error_response(err),
    };
    (
        StatusCode::OK,
        Json(json!({
            "autoSyncExports": auto_sync,
            "hintsDismissed": hints_dismissed,
            "desktopPrefs": desktop_prefs,
        })),
    )
        .into_response()
}

async fn update_settings(
    State(state): State<AppState>,
    Json(body): Json<UpdateSettingsBody>,
) -> Response {
    if body.auto_sync_exports.is_none()
        && body.hints_dismissed.is_none()
        && body.desktop_prefs.is_none()
    {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "At least one settings field is required." })),
        )
            .into_response();
    }

    let hints_dismissed = if let Some(dismissed) = body.hints_dismissed {
        match state.db.set_hints_dismissed(dismissed) {
            Ok(v) => v,
            Err(err) => return error_response(err),
        }
    } else {
        match state.db.get_hints_dismissed() {
            Ok(v) => v,
            Err(err) => return error_response(err),
        }
    };

    let desktop_prefs = if let Some(prefs) = body.desktop_prefs {
        match state.db.set_desktop_prefs(prefs) {
            Ok(v) => Some(v),
            Err(err) => return error_response(err),
        }
    } else {
        match state.db.get_desktop_prefs() {
            Ok(v) => v,
            Err(err) => return error_response(err),
        }
    };

    if let Some(enabled) = body.auto_sync_exports {
        return match state.db.set_auto_sync_exports(enabled) {
            Ok(result) => (
                StatusCode::OK,
                Json(json!({
                    "autoSyncExports": result.auto_sync_exports,
                    "exportedNotes": result.exported_notes,
                    "exportedFolders": result.exported_folders,
                    "exportDir": result.export_dir,
                    "hintsDismissed": hints_dismissed,
                    "desktopPrefs": desktop_prefs,
                })),
            )
                .into_response(),
            Err(err) => error_response(err),
        };
    }

    let auto_sync = match state.db.get_auto_sync_exports() {
        Ok(v) => v,
        Err(err) => return error_response(err),
    };
    (
        StatusCode::OK,
        Json(json!({
            "autoSyncExports": auto_sync,
            "hintsDismissed": hints_dismissed,
            "desktopPrefs": desktop_prefs,
        })),
    )
        .into_response()
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct FocusQuery {
    today: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RecordFocusBody {
    date_key: Option<String>,
    duration_minutes: Option<i64>,
}

async fn get_focus_sessions(
    State(state): State<AppState>,
    Query(query): Query<FocusQuery>,
) -> Response {
    match state.db.get_focus_stats(query.today.as_deref()) {
        Ok(summary) => (StatusCode::OK, Json(summary)).into_response(),
        Err(err) => error_response(err),
    }
}

async fn record_focus_session(
    State(state): State<AppState>,
    Json(body): Json<RecordFocusBody>,
) -> Response {
    let Some(date_key) = body.date_key.as_deref() else {
        return error_response(DbError::BadRequest(
            "dateKey is required (YYYY-MM-DD).".to_string(),
        ));
    };
    let Some(duration_minutes) = body.duration_minutes else {
        return error_response(DbError::BadRequest(
            "durationMinutes is required.".to_string(),
        ));
    };
    match state.db.record_focus_session(date_key, duration_minutes) {
        Ok(summary) => (StatusCode::CREATED, Json(summary)).into_response(),
        Err(err) => error_response(err),
    }
}

async fn manage_folder_lock_route(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(body): Json<LockActionBody>,
) -> Response {
    let action = body.action.as_deref().unwrap_or("");
    match state.db.manage_folder_lock(
        &id,
        action,
        body.passcode.as_deref(),
        body.current_passcode.as_deref(),
    ) {
        Ok(Some(result)) => (StatusCode::OK, Json(result)).into_response(),
        Ok(None) => (
            StatusCode::NOT_FOUND,
            Json(json!({ "error": "Folder not found." })),
        )
            .into_response(),
        Err(err) => error_response(err),
    }
}

async fn manage_note_lock_route(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(body): Json<LockActionBody>,
) -> Response {
    let action = body.action.as_deref().unwrap_or("");
    match state.db.manage_note_lock(
        &id,
        action,
        body.passcode.as_deref(),
        body.current_passcode.as_deref(),
    ) {
        Ok(Some(result)) => (StatusCode::OK, Json(result)).into_response(),
        Ok(None) => (
            StatusCode::NOT_FOUND,
            Json(json!({ "error": "Note not found." })),
        )
            .into_response(),
        Err(err) => error_response(err),
    }
}

async fn delete_calendar_task(State(state): State<AppState>, Path(id): Path<String>) -> Response {
    match state.db.delete_calendar_task(&id) {
        Ok(true) => (StatusCode::OK, Json(json!({ "deletedId": id }))).into_response(),
        Ok(false) => (
            StatusCode::NOT_FOUND,
            Json(json!({ "error": "Task not found." })),
        )
            .into_response(),
        Err(err) => error_response(err),
    }
}

async fn delete_note(State(state): State<AppState>, Path(id): Path<String>) -> Response {
    match state.db.delete_note(&id) {
        Ok(true) => (StatusCode::OK, Json(json!({ "trashedId": id }))).into_response(),
        Ok(false) => (
            StatusCode::NOT_FOUND,
            Json(json!({ "error": "Note not found." })),
        )
            .into_response(),
        Err(err) => error_response(err),
    }
}

async fn trash_restore(State(state): State<AppState>, Json(body): Json<ItemsBody>) -> Response {
    let items = match validate_items(body.items) {
        Ok(v) => v,
        Err(res) => return res,
    };
    match state.db.restore_items(&items) {
        Ok(ws) => (StatusCode::OK, Json(ws)).into_response(),
        Err(err) => error_response(err),
    }
}

async fn trash_delete(State(state): State<AppState>, Json(body): Json<ItemsBody>) -> Response {
    let items = match validate_items(body.items) {
        Ok(v) => v,
        Err(res) => return res,
    };
    match state.db.permanently_delete_items(&items) {
        Ok(ws) => (StatusCode::OK, Json(ws)).into_response(),
        Err(err) => error_response(err),
    }
}

async fn trash_empty(State(state): State<AppState>) -> Response {
    match state.db.empty_trash() {
        Ok(ws) => (StatusCode::OK, Json(ws)).into_response(),
        Err(err) => error_response(err),
    }
}

async fn bulk_action(State(state): State<AppState>, Json(body): Json<BulkBody>) -> Response {
    let items = match validate_items(body.items) {
        Ok(v) => v,
        Err(res) => return res,
    };

    match body.action.as_deref() {
        Some("move") => match state.db.bulk_move(&items, body.target_folder_id.as_deref()) {
            Ok(ws) => (StatusCode::OK, Json(ws)).into_response(),
            Err(err) => error_response(err),
        },
        Some("favorite") => {
            let Some(is_fav) = body.is_favorite else {
                return (
                    StatusCode::BAD_REQUEST,
                    Json(json!({ "error": "isFavorite boolean is required." })),
                )
                    .into_response();
            };
            let note_ids: Vec<String> = items
                .into_iter()
                .filter(|i| i.kind == "note")
                .map(|i| i.id)
                .collect();
            match state.db.bulk_favorite(&note_ids, is_fav) {
                Ok(ws) => (StatusCode::OK, Json(ws)).into_response(),
                Err(err) => error_response(err),
            }
        }
        Some("trash") => match state.db.bulk_trash(&items) {
            Ok(ws) => (StatusCode::OK, Json(ws)).into_response(),
            Err(err) => error_response(err),
        },
        _ => (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "Unsupported bulk action." })),
        )
            .into_response(),
    }
}

async fn download_backup(State(state): State<AppState>) -> Response {
    match state.db.create_backup_zip() {
        Ok(bytes) => {
            let len = bytes.len();
            let date_stamp = Utc::now().format("%Y-%m-%d").to_string();
            let mut res = Response::new(Body::from(bytes));
            *res.status_mut() = StatusCode::OK;
            let headers = res.headers_mut();
            headers.insert(
                header::CONTENT_TYPE,
                HeaderValue::from_static("application/zip"),
            );
            if let Ok(cd) = HeaderValue::from_str(&format!(
                "attachment; filename=\"personal-notes-backup-{date_stamp}.zip\""
            )) {
                headers.insert(header::CONTENT_DISPOSITION, cd);
            }
            if let Ok(cl) = HeaderValue::from_str(&len.to_string()) {
                headers.insert(header::CONTENT_LENGTH, cl);
            }
            res
        }
        Err(err) => error_response(err),
    }
}

async fn restore_backup(State(state): State<AppState>, mut multipart: Multipart) -> Response {
    let mut zip_bytes: Option<Vec<u8>> = None;

    loop {
        match multipart.next_field().await {
            Ok(Some(field)) => {
                if field.name().unwrap_or("") == "file" {
                    match field.bytes().await {
                        Ok(bytes) => zip_bytes = Some(bytes.to_vec()),
                        Err(err) => {
                            return (
                                StatusCode::BAD_REQUEST,
                                Json(json!({ "error": format!("Invalid upload stream: {err}") })),
                            )
                                .into_response();
                        }
                    }
                }
            }
            Ok(None) => break,
            Err(err) => {
                return (
                    StatusCode::BAD_REQUEST,
                    Json(json!({ "error": format!("Invalid multipart form data: {err}") })),
                )
                    .into_response();
            }
        }
    }

    let Some(bytes) = zip_bytes else {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "Backup ZIP file is required." })),
        )
            .into_response();
    };

    match state.db.restore_backup_zip(&bytes) {
        Ok(ws) => (StatusCode::OK, Json(ws)).into_response(),
        Err(err) => error_response(err),
    }
}

async fn get_sync_session(State(state): State<AppState>) -> Response {
    (StatusCode::OK, Json(state.sync.status())).into_response()
}

async fn start_sync_session(State(state): State<AppState>) -> Response {
    match state.sync.start(state.db.clone()).await {
        Ok(info) => (StatusCode::OK, Json(info)).into_response(),
        Err(err) => error_response(err),
    }
}

async fn stop_sync_session(State(state): State<AppState>) -> Response {
    (StatusCode::OK, Json(state.sync.stop())).into_response()
}

async fn sync_with_peer_route(
    State(state): State<AppState>,
    body: Result<Json<SyncPeerBody>, axum::extract::rejection::JsonRejection>,
) -> Response {
    let Json(payload) = match body {
        Ok(val) => val,
        Err(_) => {
            return (
                StatusCode::BAD_REQUEST,
                Json(json!({ "error": "Invalid JSON body for peer sync." })),
            )
                .into_response();
        }
    };
    let peer_url = payload.peer_url.unwrap_or_default();
    let pin = payload.pin.unwrap_or_default();
    let db = state.db.clone();
    match tokio::task::spawn_blocking(move || crate::sync::sync_with_peer(&db, &peer_url, &pin))
        .await
    {
        Ok(Ok(stats)) => (StatusCode::OK, Json(stats)).into_response(),
        Ok(Err(err)) => error_response(err),
        Err(err) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "error": format!("Peer sync worker failed: {err}") })),
        )
            .into_response(),
    }
}

async fn merge_sync_zip_route(
    State(state): State<AppState>,
    mut multipart: Multipart,
) -> Response {
    let mut zip_bytes: Option<Vec<u8>> = None;

    loop {
        match multipart.next_field().await {
            Ok(Some(field)) => {
                if field.name().unwrap_or("") == "file" {
                    match field.bytes().await {
                        Ok(bytes) => zip_bytes = Some(bytes.to_vec()),
                        Err(err) => {
                            return (
                                StatusCode::BAD_REQUEST,
                                Json(json!({ "error": format!("Invalid upload stream: {err}") })),
                            )
                                .into_response();
                        }
                    }
                }
            }
            Ok(None) => break,
            Err(err) => {
                return (
                    StatusCode::BAD_REQUEST,
                    Json(json!({ "error": format!("Invalid multipart form data: {err}") })),
                )
                    .into_response();
            }
        }
    }

    let Some(bytes) = zip_bytes else {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "Sync ZIP file is required." })),
        )
            .into_response();
    };

    let db = state.db.clone();
    match tokio::task::spawn_blocking(move || db.merge_sync_zip(&bytes)).await {
        Ok(Ok(stats)) => (StatusCode::OK, Json(stats)).into_response(),
        Ok(Err(err)) => error_response(err),
        Err(err) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "error": format!("Sync merge worker failed: {err}") })),
        )
            .into_response(),
    }
}

async fn cloud_sync_proxy_route(
    body: Result<Json<CloudSyncProxyBody>, axum::extract::rejection::JsonRejection>,
) -> Response {
    let Json(payload) = match body {
        Ok(val) => val,
        Err(_) => {
            return (
                StatusCode::BAD_REQUEST,
                Json(json!({ "error": "Invalid JSON body for cloud sync." })),
            )
                .into_response();
        }
    };
    let action = payload.action.unwrap_or_default();
    let url = payload.url.unwrap_or_default();
    let auth_header = payload.auth_header.unwrap_or_default();
    match crate::sync::cloud_webdav_proxy(
        action.trim(),
        url.trim(),
        auth_header.trim(),
        payload.base64_body.as_deref(),
    )
    .await
    {
        Ok(val) => (StatusCode::OK, Json(val)).into_response(),
        Err(err) => error_response(err),
    }
}

async fn get_auto_backups(
    State(state): State<AppState>,
    Query(query): Query<AutoBackupQuery>,
) -> Response {
    let ensure = query.ensure.as_deref() == Some("1");
    let result = if ensure {
        state.db.ensure_auto_backup(15)
    } else {
        state.db.list_auto_backups()
    };
    match result {
        Ok(backups) => (StatusCode::OK, Json(json!({ "backups": backups }))).into_response(),
        Err(err) => error_response(err),
    }
}

async fn create_auto_backup(State(state): State<AppState>) -> Response {
    match state.db.create_auto_backup() {
        Ok(backups) => (StatusCode::CREATED, Json(json!({ "backups": backups }))).into_response(),
        Err(err) => error_response(err),
    }
}

async fn restore_auto_backup(
    State(state): State<AppState>,
    Json(body): Json<RestoreAutoBackupBody>,
) -> Response {
    let Some(filename) = body
        .filename
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    else {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "Backup filename is required." })),
        )
            .into_response();
    };

    match state.db.restore_auto_backup(filename) {
        Ok(ws) => (StatusCode::OK, Json(ws)).into_response(),
        Err(err) => error_response(err),
    }
}

async fn upload_attachment(
    State(state): State<AppState>,
    Path(note_id): Path<String>,
    mut multipart: Multipart,
) -> Response {
    let mut file_bytes: Option<Vec<u8>> = None;
    let mut filename = String::from("attachment.png");
    let mut mime_type = String::new();
    let mut width: Option<i64> = None;
    let mut height: Option<i64> = None;

    loop {
        match multipart.next_field().await {
            Ok(Some(field)) => {
                let name = field.name().unwrap_or("").to_string();
                match name.as_str() {
                    "file" => {
                        if let Some(fname) = field.file_name() {
                            if !fname.is_empty() {
                                filename = fname.to_string();
                            }
                        }
                        if let Some(ct) = field.content_type() {
                            mime_type = ct.to_string();
                        }
                        match field.bytes().await {
                            Ok(bytes) => file_bytes = Some(bytes.to_vec()),
                            Err(err) => {
                                return (
                                    StatusCode::BAD_REQUEST,
                                    Json(json!({ "error": format!("Invalid upload stream: {err}") })),
                                )
                                    .into_response();
                            }
                        }
                    }
                    "width" => {
                        if let Ok(txt) = field.text().await {
                            if let Ok(val) = txt.trim().parse::<i64>() {
                                if val > 0 {
                                    width = Some(val);
                                }
                            }
                        }
                    }
                    "height" => {
                        if let Ok(txt) = field.text().await {
                            if let Ok(val) = txt.trim().parse::<i64>() {
                                if val > 0 {
                                    height = Some(val);
                                }
                            }
                        }
                    }
                    _ => {}
                }
            }
            Ok(None) => break,
            Err(err) => {
                return (
                    StatusCode::BAD_REQUEST,
                    Json(json!({ "error": format!("Invalid multipart form data: {err}") })),
                )
                    .into_response();
            }
        }
    }

    let Some(bytes) = file_bytes else {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "Attached file field is required." })),
        )
            .into_response();
    };

    match state
        .db
        .add_attachment(&note_id, &bytes, &filename, &mime_type, width, height)
    {
        Ok(att) => (StatusCode::CREATED, Json(att)).into_response(),
        Err(err) => error_response(err),
    }
}

async fn get_attachment(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Query(query): Query<AttachmentQuery>,
) -> Response {
    let found = match state.db.get_attachment_with_path(&id) {
        Ok(res) => res,
        Err(err) => return error_response(err),
    };

    let Some((att, file_path)) = found else {
        return (
            StatusCode::NOT_FOUND,
            Json(json!({ "error": "Attachment not found." })),
        )
            .into_response();
    };

    match std::fs::read(&file_path) {
        Ok(bytes) => {
            let mut res = Response::new(Body::from(bytes));
            *res.status_mut() = StatusCode::OK;
            let headers = res.headers_mut();
            if let Ok(ct) = HeaderValue::from_str(&att.mime_type) {
                headers.insert(header::CONTENT_TYPE, ct);
            }
            let force_download = query.download.as_deref() == Some("1");
            let inline_safe =
                att.mime_type.starts_with("image/") || att.mime_type == "application/pdf";
            let disp_type = if force_download || !inline_safe {
                "attachment"
            } else {
                "inline"
            };
            let clean_name = att.filename.replace(['"', '\\', '\r', '\n'], "_");
            if let Ok(cd) = HeaderValue::from_str(&format!("{disp_type}; filename=\"{clean_name}\"")) {
                headers.insert(header::CONTENT_DISPOSITION, cd);
            }
            headers.insert(
                header::X_CONTENT_TYPE_OPTIONS,
                HeaderValue::from_static("nosniff"),
            );
            headers.insert(
                header::CACHE_CONTROL,
                HeaderValue::from_static("private, max-age=31536000, immutable"),
            );
            res
        }
        Err(_) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "error": "Failed to read attachment file." })),
        )
            .into_response(),
    }
}

async fn delete_attachment(State(state): State<AppState>, Path(id): Path<String>) -> Response {
    match state.db.delete_attachment(&id) {
        Ok(true) => (StatusCode::OK, Json(json!({ "deletedId": id }))).into_response(),
        Ok(false) => (
            StatusCode::NOT_FOUND,
            Json(json!({ "error": "Attachment not found." })),
        )
            .into_response(),
        Err(err) => error_response(err),
    }
}

async fn static_asset_handler(headers: HeaderMap, uri: Uri) -> Response {
    let raw_path = uri.path().trim_start_matches('/');
    let lookup = if raw_path.is_empty() { "index.html" } else { raw_path };

    let asset = embedded::get_asset(lookup).or_else(|| embedded::get_asset("index.html"));
    let Some((mime, bytes, is_gzipped)) = asset else {
        return (StatusCode::NOT_FOUND, "Not found").into_response();
    };

    let accepts_gzip = headers
        .get(header::ACCEPT_ENCODING)
        .and_then(|v| v.to_str().ok())
        .map(|s| s.to_ascii_lowercase().contains("gzip"))
        .unwrap_or(false);

    let mut res = if is_gzipped && accepts_gzip {
        let mut r = Response::new(Body::from(bytes));
        r.headers_mut().insert(
            header::CONTENT_ENCODING,
            HeaderValue::from_static("gzip"),
        );
        r.headers_mut()
            .insert(header::VARY, HeaderValue::from_static("Accept-Encoding"));
        r
    } else if is_gzipped {
        let mut decoder = GzDecoder::new(bytes);
        let mut plain = Vec::new();
        if decoder.read_to_end(&mut plain).is_err() {
            return (StatusCode::INTERNAL_SERVER_ERROR, "Asset decode error").into_response();
        }
        let mut r = Response::new(Body::from(plain));
        r.headers_mut()
            .insert(header::VARY, HeaderValue::from_static("Accept-Encoding"));
        r
    } else {
        Response::new(Body::from(bytes))
    };

    *res.status_mut() = StatusCode::OK;
    if let Ok(ct) = HeaderValue::from_str(mime) {
        res.headers_mut().insert(header::CONTENT_TYPE, ct);
    }
    let cache_ctrl = if lookup.starts_with("assets/") {
        HeaderValue::from_static("public, max-age=31536000, immutable")
    } else if lookup.starts_with("scenes/")
        || lookup.starts_with("covers/")
        || lookup.ends_with(".jpg")
        || lookup.ends_with(".webp")
        || lookup.ends_with(".svg")
        || lookup.ends_with(".mjs")
        || lookup.ends_with(".ico")
    {
        HeaderValue::from_static("public, max-age=86400")
    } else {
        HeaderValue::from_static("no-cache")
    };
    res.headers_mut().insert(header::CACHE_CONTROL, cache_ctrl);
    res
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AiModelsBody {
    provider: Option<String>,
    base_url: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AiChatBody {
    provider: Option<String>,
    base_url: Option<String>,
    model: Option<String>,
    system_prompt: Option<String>,
    user_prompt: Option<String>,
}

fn parse_loopback_base_url(raw: &str) -> Result<(String, u16, String), String> {
    let trimmed = raw.trim().trim_end_matches('/');
    let rest = trimmed
        .strip_prefix("http://")
        .ok_or_else(|| "Only http:// local server URLs are allowed.".to_string())?;
    let (authority, path_part) = match rest.find('/') {
        Some(idx) => (&rest[..idx], rest[idx..].trim_end_matches('/').to_string()),
        None => (rest, String::new()),
    };

    let (host, port) = if let Some(after_bracket) = authority.strip_prefix('[') {
        let close = after_bracket
            .find(']')
            .ok_or_else(|| "Invalid IPv6 loopback URL.".to_string())?;
        let ip = &after_bracket[..close];
        if ip != "::1" {
            return Err(
                "Local AI server URL must point to 127.0.0.1, localhost, or [::1].".to_string(),
            );
        }
        let remainder = &after_bracket[close + 1..];
        let port = if let Some(p) = remainder.strip_prefix(':') {
            p.parse::<u16>()
                .map_err(|_| "Invalid port number.".to_string())?
        } else if remainder.is_empty() {
            80
        } else {
            return Err("Invalid URL authority.".to_string());
        };
        ("::1".to_string(), port)
    } else {
        let (h, p_opt) = match authority.rsplit_once(':') {
            Some((h, p)) => (h, Some(p)),
            None => (authority, None),
        };
        let lower = h.to_ascii_lowercase();
        if lower != "127.0.0.1" && lower != "localhost" {
            return Err(
                "Local AI server URL must point to 127.0.0.1, localhost, or [::1].".to_string(),
            );
        }
        let port = match p_opt {
            Some(p) => p
                .parse::<u16>()
                .map_err(|_| "Invalid port number.".to_string())?,
            None => 80,
        };
        (lower, port)
    };

    Ok((host, port, path_part))
}

fn decode_chunked_body(raw: &[u8]) -> Result<Vec<u8>, String> {
    let mut out = Vec::new();
    let mut pos = 0usize;
    while pos < raw.len() {
        let line_end = raw[pos..]
            .windows(2)
            .position(|w| w == b"\r\n")
            .ok_or_else(|| "Malformed chunked HTTP response.".to_string())?;
        let size_line = std::str::from_utf8(&raw[pos..pos + line_end])
            .map_err(|_| "Invalid chunk size encoding.".to_string())?;
        let hex_str = size_line.split(';').next().unwrap_or("").trim();
        let chunk_len = usize::from_str_radix(hex_str, 16)
            .map_err(|_| "Invalid chunk size.".to_string())?;
        pos += line_end + 2;
        if chunk_len == 0 {
            break;
        }
        if pos + chunk_len > raw.len() {
            return Err("Truncated chunked HTTP response.".to_string());
        }
        out.extend_from_slice(&raw[pos..pos + chunk_len]);
        pos += chunk_len;
        if raw.get(pos..pos + 2) == Some(b"\r\n") {
            pos += 2;
        }
    }
    Ok(out)
}

async fn local_http_request(
    method: &str,
    host: &str,
    port: u16,
    path: &str,
    body: Option<&[u8]>,
    timeout_secs: u64,
) -> Result<(u16, Vec<u8>), String> {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::time::{timeout, Duration};

    let addr = if host == "::1" {
        format!("[::1]:{}", port)
    } else {
        format!("{}:{}", host, port)
    };
    let host_header = addr.clone();
    let payload = body.unwrap_or(&[]);
    let mut req = format!(
        "{method} {path} HTTP/1.1\r\nHost: {host_header}\r\nConnection: close\r\n"
    );
    if !payload.is_empty() {
        req.push_str(&format!(
            "Content-Type: application/json\r\nContent-Length: {}\r\n",
            payload.len()
        ));
    }
    req.push_str("\r\n");

    let dur = Duration::from_secs(timeout_secs);
    let resp_bytes = timeout(dur, async {
        let mut stream = tokio::net::TcpStream::connect(&addr)
            .await
            .map_err(|_| format!("Could not reach local AI server at http://{addr}."))?;
        stream
            .write_all(req.as_bytes())
            .await
            .map_err(|e| format!("Failed writing to local AI server: {e}"))?;
        if !payload.is_empty() {
            stream
                .write_all(payload)
                .await
                .map_err(|e| format!("Failed sending payload to local AI server: {e}"))?;
        }
        stream
            .flush()
            .await
            .map_err(|e| format!("Failed flushing request: {e}"))?;
        let mut buf = Vec::new();
        stream
            .take(8 * 1024 * 1024)
            .read_to_end(&mut buf)
            .await
            .map_err(|e| format!("Failed reading from local AI server: {e}"))?;
        Ok::<Vec<u8>, String>(buf)
    })
    .await
    .map_err(|_| "Local AI server timed out.".to_string())??;

    let header_end = resp_bytes
        .windows(4)
        .position(|w| w == b"\r\n\r\n")
        .ok_or_else(|| "Invalid HTTP response from local AI server.".to_string())?;
    let header_str = String::from_utf8_lossy(&resp_bytes[..header_end]);
    let mut lines = header_str.split("\r\n");
    let status_line = lines.next().unwrap_or("");
    let status = status_line
        .split_whitespace()
        .nth(1)
        .and_then(|s| s.parse::<u16>().ok())
        .unwrap_or(502);
    let is_chunked = lines.any(|line| {
        let lower = line.to_ascii_lowercase();
        lower.starts_with("transfer-encoding:") && lower.contains("chunked")
    });
    let raw_body = &resp_bytes[header_end + 4..];
    let body_out = if is_chunked {
        decode_chunked_body(raw_body)?
    } else {
        raw_body.to_vec()
    };
    Ok((status, body_out))
}

async fn ai_list_models(Json(body): Json<AiModelsBody>) -> Response {
    let provider = if body.provider.as_deref() == Some("openai-local") {
        "openai-local"
    } else {
        "ollama"
    };
    let default_base = if provider == "openai-local" {
        "http://127.0.0.1:1234"
    } else {
        "http://127.0.0.1:11434"
    };
    let raw_base = body
        .base_url
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(default_base);

    let (host, port, base_path) = match parse_loopback_base_url(raw_base) {
        Ok(parts) => parts,
        Err(msg) => return (StatusCode::BAD_REQUEST, Json(json!({ "error": msg }))).into_response(),
    };
    let suffix = if provider == "openai-local" {
        "/v1/models"
    } else {
        "/api/tags"
    };
    let path = format!("{base_path}{suffix}");

    match local_http_request("GET", &host, port, &path, None, 5).await {
        Ok((status, bytes)) if (200..300).contains(&status) => {
            let val: serde_json::Value =
                serde_json::from_slice(&bytes).unwrap_or_else(|_| json!({}));
            let arr = if provider == "openai-local" {
                val.get("data").and_then(|v| v.as_array())
            } else {
                val.get("models").and_then(|v| v.as_array())
            };
            let models: Vec<String> = arr
                .into_iter()
                .flatten()
                .filter_map(|item| {
                    item.get("name")
                        .and_then(|v| v.as_str())
                        .or_else(|| item.get("id").and_then(|v| v.as_str()))
                })
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .collect();
            (StatusCode::OK, Json(json!({ "ok": true, "models": models }))).into_response()
        }
        Ok((status, _)) => (
            StatusCode::BAD_GATEWAY,
            Json(json!({ "error": format!("Local AI server returned HTTP {status}.") })),
        )
            .into_response(),
        Err(msg) => (
            StatusCode::BAD_GATEWAY,
            Json(json!({ "error": msg })),
        )
            .into_response(),
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AiSecretBody {
    gemini_key: Option<String>,
}

async fn ai_get_secret(State(state): State<AppState>) -> Response {
    let data_dir = state.db.data_dir().to_path_buf();
    let res = tokio::task::spawn_blocking(move || crate::secrets::get_gemini_key_status(&data_dir))
        .await
        .unwrap_or_else(|_| Err("Failed to inspect saved API key.".to_string()));
    match res {
        Ok((has_key, masked_key)) => (
            StatusCode::OK,
            Json(json!({
                "hasGeminiKey": has_key,
                "maskedKey": masked_key,
                "storage": crate::secrets::storage_backend_name(),
            })),
        )
            .into_response(),
        Err(msg) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "error": msg })),
        )
            .into_response(),
    }
}

async fn ai_put_secret(
    State(state): State<AppState>,
    Json(body): Json<AiSecretBody>,
) -> Response {
    let raw = body.gemini_key.unwrap_or_default();
    if let Err(msg) = crate::secrets::validate_api_key(&raw) {
        return (StatusCode::BAD_REQUEST, Json(json!({ "error": msg }))).into_response();
    }
    let data_dir = state.db.data_dir().to_path_buf();
    let res = tokio::task::spawn_blocking(move || crate::secrets::save_gemini_key(&data_dir, &raw))
        .await
        .unwrap_or_else(|_| Err("Failed to save API key.".to_string()));
    match res {
        Ok(masked_key) => (
            StatusCode::OK,
            Json(json!({
                "ok": true,
                "hasGeminiKey": true,
                "maskedKey": masked_key,
                "storage": crate::secrets::storage_backend_name(),
            })),
        )
            .into_response(),
        Err(msg) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "error": msg })),
        )
            .into_response(),
    }
}

async fn ai_delete_secret(State(state): State<AppState>) -> Response {
    let data_dir = state.db.data_dir().to_path_buf();
    let res = tokio::task::spawn_blocking(move || crate::secrets::delete_gemini_key(&data_dir))
        .await
        .unwrap_or_else(|_| Err("Failed to delete API key.".to_string()));
    match res {
        Ok(()) => (
            StatusCode::OK,
            Json(json!({
                "ok": true,
                "hasGeminiKey": false,
                "maskedKey": serde_json::Value::Null,
                "storage": crate::secrets::storage_backend_name(),
            })),
        )
            .into_response(),
        Err(msg) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "error": msg })),
        )
            .into_response(),
    }
}

async fn ai_chat(
    State(state): State<AppState>,
    Json(body): Json<AiChatBody>,
) -> Response {
    let provider_raw = body.provider.as_deref().unwrap_or("ollama");
    let model = body.model.as_deref().unwrap_or("").trim().to_string();
    let system_prompt = body.system_prompt.as_deref().unwrap_or("").to_string();
    let user_prompt = body.user_prompt.as_deref().unwrap_or("").to_string();

    if model.is_empty() {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "Missing model name." })),
        )
            .into_response();
    }
    if user_prompt.trim().is_empty() {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "Missing prompt text." })),
        )
            .into_response();
    }

    if provider_raw == "gemini" {
        let valid_model = match crate::secrets::validate_gemini_model(&model) {
            Ok(m) => m,
            Err(msg) => {
                return (StatusCode::BAD_REQUEST, Json(json!({ "error": msg }))).into_response();
            }
        };
        let data_dir = state.db.data_dir().to_path_buf();
        let key_opt = match tokio::task::spawn_blocking(move || {
            crate::secrets::load_gemini_key(&data_dir)
        })
        .await
        .unwrap_or_else(|_| Err("Failed to load saved Gemini API key.".to_string()))
        {
            Ok(k) => k,
            Err(msg) => {
                return (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    Json(json!({ "error": msg })),
                )
                    .into_response();
            }
        };
        let Some(api_key) = key_opt else {
            return (
                StatusCode::BAD_REQUEST,
                Json(json!({ "error": "Save your Gemini API key in Settings > AI Study first." })),
            )
                .into_response();
        };

        let result = tokio::task::spawn_blocking(move || {
            crate::secrets::call_gemini_generate_content(
                &api_key,
                &valid_model,
                &system_prompt,
                &user_prompt,
            )
        })
        .await
        .unwrap_or_else(|_| Err("Gemini request failed unexpectedly.".to_string()));

        return match result {
            Ok(text) => (
                StatusCode::OK,
                Json(json!({ "ok": true, "text": text })),
            )
                .into_response(),
            Err(msg) => (
                StatusCode::BAD_GATEWAY,
                Json(json!({ "error": msg })),
            )
                .into_response(),
        };
    }

    let provider = if provider_raw == "openai-local" {
        "openai-local"
    } else {
        "ollama"
    };

    let default_base = if provider == "openai-local" {
        "http://127.0.0.1:1234"
    } else {
        "http://127.0.0.1:11434"
    };
    let raw_base = body
        .base_url
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(default_base);

    let (host, port, base_path) = match parse_loopback_base_url(raw_base) {
        Ok(parts) => parts,
        Err(msg) => return (StatusCode::BAD_REQUEST, Json(json!({ "error": msg }))).into_response(),
    };

    let mut messages = Vec::new();
    if !system_prompt.trim().is_empty() {
        messages.push(json!({ "role": "system", "content": system_prompt }));
    }
    messages.push(json!({ "role": "user", "content": user_prompt }));

    let payload = json!({
        "model": model,
        "messages": messages,
        "stream": false
    });
    let payload_bytes = serde_json::to_vec(&payload).unwrap_or_default();
    let suffix = if provider == "openai-local" {
        "/v1/chat/completions"
    } else {
        "/api/chat"
    };
    let path = format!("{base_path}{suffix}");

    match local_http_request("POST", &host, port, &path, Some(&payload_bytes), 120).await {
        Ok((status, bytes)) if (200..300).contains(&status) => {
            let val: serde_json::Value =
                serde_json::from_slice(&bytes).unwrap_or_else(|_| json!({}));
            let text = if provider == "openai-local" {
                val.get("choices")
                    .and_then(|v| v.as_array())
                    .and_then(|a| a.first())
                    .and_then(|c| c.get("message"))
                    .and_then(|m| m.get("content"))
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
            } else {
                val.get("message")
                    .and_then(|m| m.get("content"))
                    .and_then(|v| v.as_str())
                    .or_else(|| val.get("response").and_then(|v| v.as_str()))
                    .unwrap_or("")
            };
            (
                StatusCode::OK,
                Json(json!({ "ok": true, "text": text.trim() })),
            )
                .into_response()
        }
        Ok((status, bytes)) => {
            let val: serde_json::Value =
                serde_json::from_slice(&bytes).unwrap_or_else(|_| json!({}));
            let err_msg = val
                .get("error")
                .and_then(|v| v.as_str().or_else(|| v.get("message").and_then(|m| m.as_str())))
                .map(|s| s.to_string())
                .unwrap_or_else(|| format!("Local AI server returned HTTP {status}."));
            (
                StatusCode::BAD_GATEWAY,
                Json(json!({ "error": err_msg })),
            )
                .into_response()
        }
        Err(msg) => (
            StatusCode::BAD_GATEWAY,
            Json(json!({ "error": msg })),
        )
            .into_response(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::body::to_bytes;
    use axum::http::Request;
    use std::path::PathBuf;
    use tower::ServiceExt;
    use uuid::Uuid;

    fn test_router() -> (Router, PathBuf) {
        let dir = std::env::temp_dir().join(format!("notes_srv_test_{}", Uuid::new_v4()));
        let db = DbState::open(&dir).expect("open db");
        (build_router(db), dir)
    }

    #[tokio::test]
    async fn workspace_and_note_patch_null_roundtrip() {
        let (app, dir) = test_router();

        let ws_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .uri("/api/workspace")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(ws_res.status(), StatusCode::OK);
        let ws_bytes = to_bytes(ws_res.into_body(), 1024 * 1024).await.unwrap();
        let ws_json: serde_json::Value = serde_json::from_slice(&ws_bytes).unwrap();
        assert_eq!(ws_json["folders"].as_array().unwrap().len(), 4);
        assert_eq!(ws_json["notes"].as_array().unwrap().len(), 7);
        assert_eq!(ws_json["trashedFolders"].as_array().unwrap().len(), 0);
        assert_eq!(ws_json["trashedNotes"].as_array().unwrap().len(), 0);

        let folder_id = ws_json["folders"][0]["id"].as_str().unwrap().to_string();

        let create_note_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/notes")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({ "title": "InFolder", "folderId": folder_id }).to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(create_note_res.status(), StatusCode::CREATED);
        let note_bytes = to_bytes(create_note_res.into_body(), 1024 * 1024)
            .await
            .unwrap();
        let note_json: serde_json::Value = serde_json::from_slice(&note_bytes).unwrap();
        let note_id = note_json["id"].as_str().unwrap();
        assert_eq!(note_json["folderId"], folder_id);

        let patch_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("PATCH")
                    .uri(format!("/api/notes/{note_id}"))
                    .header("content-type", "application/json")
                    .body(Body::from(r#"{"folderId": null, "coverStamp": "coffee"}"#))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(patch_res.status(), StatusCode::OK);
        let patched_bytes = to_bytes(patch_res.into_body(), 1024 * 1024).await.unwrap();
        let patched_json: serde_json::Value = serde_json::from_slice(&patched_bytes).unwrap();
        assert!(patched_json["folderId"].is_null());
        assert_eq!(patched_json["coverStamp"], "coffee");

        let clear_note_stamp = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("PATCH")
                    .uri(format!("/api/notes/{note_id}"))
                    .header("content-type", "application/json")
                    .body(Body::from(r#"{"coverStamp": null}"#))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(clear_note_stamp.status(), StatusCode::OK);
        let cleared_note_json: serde_json::Value = serde_json::from_slice(
            &to_bytes(clear_note_stamp.into_body(), 1024 * 1024)
                .await
                .unwrap(),
        )
        .unwrap();
        assert!(cleared_note_json["coverStamp"].is_null());

        let _ = std::fs::remove_dir_all(dir);
    }

    #[tokio::test]
    async fn folder_tab_color_soft_delete_bulk_and_backup_endpoints() {
        let (app, dir) = test_router();

        // Create folder with tabColor
        let cf = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/folders")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({ "name": "ColorTest", "tabColor": "plum" }).to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(cf.status(), StatusCode::CREATED);
        let cf_json: serde_json::Value =
            serde_json::from_slice(&to_bytes(cf.into_body(), 1024 * 1024).await.unwrap()).unwrap();
        assert_eq!(cf_json["tabColor"], "plum");
        let fid = cf_json["id"].as_str().unwrap().to_string();

        // Update folder coverStamp and clear it back to null
        let pf = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("PATCH")
                    .uri(format!("/api/folders/{fid}"))
                    .header("content-type", "application/json")
                    .body(Body::from(r#"{"coverStamp": "coffee"}"#))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(pf.status(), StatusCode::OK);
        let pf_json: serde_json::Value =
            serde_json::from_slice(&to_bytes(pf.into_body(), 1024 * 1024).await.unwrap()).unwrap();
        assert_eq!(pf_json["coverStamp"], "coffee");

        let pf_clear = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("PATCH")
                    .uri(format!("/api/folders/{fid}"))
                    .header("content-type", "application/json")
                    .body(Body::from(r#"{"coverStamp": null}"#))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(pf_clear.status(), StatusCode::OK);
        let pf_clear_json: serde_json::Value =
            serde_json::from_slice(&to_bytes(pf_clear.into_body(), 1024 * 1024).await.unwrap())
                .unwrap();
        assert!(pf_clear_json["coverStamp"].is_null());

        // Soft-delete returns trashedId
        let del = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("DELETE")
                    .uri(format!("/api/folders/{fid}"))
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(del.status(), StatusCode::OK);
        let del_json: serde_json::Value =
            serde_json::from_slice(&to_bytes(del.into_body(), 1024 * 1024).await.unwrap())
                .unwrap();
        assert_eq!(del_json["trashedId"], fid);

        // Restore via /api/trash/restore
        let restore = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/trash/restore")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({ "items": [{ "type": "folder", "id": fid }] }).to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(restore.status(), StatusCode::OK);

        // Bulk trash + empty
        let btrash = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/bulk")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({ "action": "trash", "items": [{ "type": "folder", "id": fid }] })
                            .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(btrash.status(), StatusCode::OK);

        let empty = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/trash/empty")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(empty.status(), StatusCode::OK);
        let empty_json: serde_json::Value =
            serde_json::from_slice(&to_bytes(empty.into_body(), 1024 * 1024).await.unwrap())
                .unwrap();
        assert_eq!(empty_json["trashedFolders"].as_array().unwrap().len(), 0);

        // Backup ZIP download + multipart restore
        let backup_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .uri("/api/backup")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(backup_res.status(), StatusCode::OK);
        assert_eq!(
            backup_res.headers().get(header::CONTENT_TYPE).unwrap(),
            "application/zip"
        );
        let zip_bytes = to_bytes(backup_res.into_body(), 10 * 1024 * 1024)
            .await
            .unwrap();
        assert!(zip_bytes.starts_with(b"PK\x03\x04"));

        let boundary = "----NotesTestBoundary123";
        let mut multipart_body = Vec::new();
        multipart_body.extend_from_slice(
            format!(
                "--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"backup.zip\"\r\nContent-Type: application/zip\r\n\r\n"
            )
            .as_bytes(),
        );
        multipart_body.extend_from_slice(&zip_bytes);
        multipart_body.extend_from_slice(format!("\r\n--{boundary}--\r\n").as_bytes());

        let restore_zip_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/backup/restore")
                    .header(
                        "content-type",
                        format!("multipart/form-data; boundary={boundary}"),
                    )
                    .body(Body::from(multipart_body))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(restore_zip_res.status(), StatusCode::OK);

        let _ = std::fs::remove_dir_all(dir);
    }

    #[tokio::test]
    async fn serves_embedded_index_html() {
        let (app, dir) = test_router();
        let res = app
            .clone()
            .oneshot(Request::builder().uri("/").body(Body::empty()).unwrap())
            .await
            .unwrap();
        assert_eq!(res.status(), StatusCode::OK);
        let body = to_bytes(res.into_body(), 1024 * 1024).await.unwrap();
        let html = String::from_utf8_lossy(&body);
        assert!(html.contains("<div id=\"root\"></div>"));

        let gz_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .uri("/")
                    .header(header::ACCEPT_ENCODING, "gzip, deflate")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(gz_res.status(), StatusCode::OK);
        assert_eq!(
            gz_res
                .headers()
                .get(header::CONTENT_ENCODING)
                .and_then(|v| v.to_str().ok()),
            Some("gzip")
        );
        let gz_body = to_bytes(gz_res.into_body(), 1024 * 1024).await.unwrap();
        assert!(gz_body.starts_with(&[0x1f, 0x8b]));

        let ready_res = app
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/internal/ready")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(ready_res.status(), StatusCode::OK);

        let _ = std::fs::remove_dir_all(dir);
    }

    #[tokio::test]
    async fn pin_tags_duplicate_revisions_templates_and_auto_backups_api() {
        let (app, dir) = test_router();

        // Create pinned & tagged note
        let create_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/notes")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({
                            "title": "API Spec",
                            "content": "v1 content",
                            "isPinned": true,
                            "tags": ["#backend", "rust"],
                            "scheduledDate": "2026-12-10"
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(create_res.status(), StatusCode::CREATED);
        let note_json: serde_json::Value = serde_json::from_slice(
            &to_bytes(create_res.into_body(), 1024 * 1024).await.unwrap(),
        )
        .unwrap();
        let note_id = note_json["id"].as_str().unwrap().to_string();
        assert_eq!(note_json["isPinned"], json!(true));
        assert_eq!(note_json["tags"], json!(["backend", "rust"]));
        assert_eq!(note_json["scheduledDate"], json!("2026-12-10"));

        // Save snapshot revision, update note, then restore snapshot
        let rev_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri(format!("/api/notes/{note_id}/revisions"))
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(rev_res.status(), StatusCode::CREATED);
        let rev_json: serde_json::Value = serde_json::from_slice(
            &to_bytes(rev_res.into_body(), 1024 * 1024).await.unwrap(),
        )
        .unwrap();
        let rev_id = rev_json["revisions"][0]["id"].as_str().unwrap().to_string();

        let patch_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("PATCH")
                    .uri(format!("/api/notes/{note_id}"))
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({ "content": "v2 content", "tags": ["updated"], "scheduledDate": "2026-12-20" }).to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(patch_res.status(), StatusCode::OK);
        let patched_note: serde_json::Value = serde_json::from_slice(
            &to_bytes(patch_res.into_body(), 1024 * 1024).await.unwrap(),
        )
        .unwrap();
        assert_eq!(patched_note["scheduledDate"], json!("2026-12-20"));

        let clear_date_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("PATCH")
                    .uri(format!("/api/notes/{note_id}"))
                    .header("content-type", "application/json")
                    .body(Body::from(json!({ "scheduledDate": null }).to_string()))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(clear_date_res.status(), StatusCode::OK);
        let cleared_note: serde_json::Value = serde_json::from_slice(
            &to_bytes(clear_date_res.into_body(), 1024 * 1024).await.unwrap(),
        )
        .unwrap();
        assert!(cleared_note["scheduledDate"].is_null());

        let restore_rev_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri(format!("/api/notes/{note_id}/revisions/{rev_id}/restore"))
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(restore_rev_res.status(), StatusCode::OK);
        let restored_note: serde_json::Value = serde_json::from_slice(
            &to_bytes(restore_rev_res.into_body(), 1024 * 1024).await.unwrap(),
        )
        .unwrap();
        assert_eq!(restored_note["content"], json!("v1 content"));

        // Duplicate note
        let dup_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri(format!("/api/notes/{note_id}/duplicate"))
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(dup_res.status(), StatusCode::CREATED);

        // Templates CRUD
        let tpl_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/templates")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({ "name": "Review", "content": "## Notes", "tags": ["qa"] })
                            .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(tpl_res.status(), StatusCode::CREATED);
        let tpl_json: serde_json::Value = serde_json::from_slice(
            &to_bytes(tpl_res.into_body(), 1024 * 1024).await.unwrap(),
        )
        .unwrap();
        let tpl_id = tpl_json["id"].as_str().unwrap();

        let del_tpl_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("DELETE")
                    .uri(format!("/api/templates/{tpl_id}"))
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(del_tpl_res.status(), StatusCode::OK);

        // Auto backup create & restore
        let ab_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/backup/auto")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(ab_res.status(), StatusCode::CREATED);
        let ab_json: serde_json::Value = serde_json::from_slice(
            &to_bytes(ab_res.into_body(), 1024 * 1024).await.unwrap(),
        )
        .unwrap();
        let filename = ab_json["backups"][0]["filename"].as_str().unwrap();

        let restore_ab_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/backup/auto/restore")
                    .header("content-type", "application/json")
                    .body(Body::from(json!({ "filename": filename }).to_string()))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(restore_ab_res.status(), StatusCode::OK);

        // Calendar tasks CRUD endpoints
        let ct_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/calendar-tasks")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({
                            "title": "Submit Lab",
                            "dueDate": "2026-12-08",
                            "category": "important"
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(ct_res.status(), StatusCode::CREATED);
        let ct_json: serde_json::Value = serde_json::from_slice(
            &to_bytes(ct_res.into_body(), 1024 * 1024).await.unwrap(),
        )
        .unwrap();
        let ct_id = ct_json["id"].as_str().unwrap();

        let patch_ct_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("PATCH")
                    .uri(format!("/api/calendar-tasks/{ct_id}"))
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({
                            "category": "optional",
                            "completed": true
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(patch_ct_res.status(), StatusCode::OK);
        let patched_ct: serde_json::Value = serde_json::from_slice(
            &to_bytes(patch_ct_res.into_body(), 1024 * 1024).await.unwrap(),
        )
        .unwrap();
        assert_eq!(patched_ct["category"], json!("optional"));
        assert_eq!(patched_ct["completed"], json!(true));

        let del_ct_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("DELETE")
                    .uri(format!("/api/calendar-tasks/{ct_id}"))
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(del_ct_res.status(), StatusCode::OK);

        // Export .md endpoint check
        let exp_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("GET")
                    .uri(format!("/api/notes/{note_id}/export"))
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(exp_res.status(), StatusCode::OK);
        assert_eq!(
            exp_res.headers().get(header::CONTENT_TYPE).unwrap(),
            "text/markdown; charset=utf-8"
        );
        let disp = exp_res
            .headers()
            .get(header::CONTENT_DISPOSITION)
            .unwrap()
            .to_str()
            .unwrap();
        assert!(disp.contains("attachment; filename=\"API Spec.md\""));
        let md_bytes = to_bytes(exp_res.into_body(), 1024 * 1024).await.unwrap();
        let md_text = String::from_utf8_lossy(&md_bytes);
        assert!(md_text.starts_with("# API Spec\n\nv1 content"));

        let _ = std::fs::remove_dir_all(dir);
    }

    #[tokio::test]
    async fn export_save_as_writes_file_and_handles_cancel() {
        let dir = std::env::temp_dir().join(format!(
            "personal-notes-save-as-test-{}",
            uuid::Uuid::new_v4()
        ));
        let db = DbState::open(&dir).unwrap();
        let note = db
            .create_note(
                Some("Save As Test"),
                Some("Line one\nLine two"),
                None,
                false,
                false,
                None,
                None,
            )
            .unwrap();
        let target_path = dir.join("custom-picked.md");
        let target_clone = target_path.clone();

        let picker_app = build_router_with_callbacks(
            db.clone(),
            None,
            None,
            Some(Arc::new(move |suggested: &str| {
                assert_eq!(suggested, "Save As Test.md");
                Some(target_clone.clone())
            })),
            None,
            None,
            None,
        );

        let save_res = picker_app
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri(format!("/api/notes/{}/export-save-as", note.id))
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(save_res.status(), StatusCode::OK);
        let save_json: serde_json::Value = serde_json::from_slice(
            &to_bytes(save_res.into_body(), 1024 * 1024).await.unwrap(),
        )
        .unwrap();
        assert_eq!(save_json["saved"], json!(true));
        let written = std::fs::read_to_string(&target_path).unwrap();
        assert_eq!(written, "# Save As Test\n\nLine one\nLine two");

        let cancel_app = build_router_with_callbacks(
            db,
            None,
            None,
            Some(Arc::new(|_suggested: &str| None)),
            None,
            None,
            None,
        );
        let cancel_res = cancel_app
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri(format!("/api/notes/{}/export-save-as", note.id))
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(cancel_res.status(), StatusCode::OK);
        let cancel_json: serde_json::Value = serde_json::from_slice(
            &to_bytes(cancel_res.into_body(), 1024 * 1024).await.unwrap(),
        )
        .unwrap();
        assert_eq!(cancel_json["saved"], json!(false));
        assert_eq!(cancel_json["cancelled"], json!(true));

        let _ = std::fs::remove_dir_all(dir);
    }

    #[tokio::test]
    async fn export_to_app_folder_mirrors_nested_folders_and_all_notes() {
        let base_dir = std::env::temp_dir().join(format!(
            "personal-notes-folder-export-test-{}",
            uuid::Uuid::new_v4()
        ));
        let db_dir = base_dir.join("data");
        let db = DbState::open(&db_dir).unwrap();
        let base_ws = db.get_workspace_data().unwrap();
        let uni = db.create_folder("University", None, None).unwrap();
        let wct = db.create_folder("WCT", Some(&uni.id), None).unwrap();
        let nested_note = db
            .create_note(
                Some("Week 11"),
                Some("Distributed notes"),
                Some(&wct.id),
                false,
                false,
                None,
                None,
            )
            .unwrap();
        let _root_note = db
            .create_note(
                Some("Root Note"),
                Some("Top level"),
                None,
                false,
                false,
                None,
                None,
            )
            .unwrap();

        let app = build_router(db);
        let single_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri(format!("/api/notes/{}/export-folder", nested_note.id))
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(single_res.status(), StatusCode::OK);
        let single_json: serde_json::Value = serde_json::from_slice(
            &to_bytes(single_res.into_body(), 1024 * 1024).await.unwrap(),
        )
        .unwrap();
        assert_eq!(single_json["saved"], json!(true));
        assert_eq!(
            single_json["relativePath"],
            json!("exports/University/WCT/Week 11.md")
        );
        let expected_nested = base_dir.join("exports").join("University").join("WCT").join("Week 11.md");
        assert_eq!(
            std::fs::read_to_string(&expected_nested).unwrap(),
            "# Week 11\n\nDistributed notes"
        );

        let all_res = app
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/export/folder")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(all_res.status(), StatusCode::OK);
        let all_json: serde_json::Value = serde_json::from_slice(
            &to_bytes(all_res.into_body(), 1024 * 1024).await.unwrap(),
        )
        .unwrap();
        assert_eq!(all_json["exportedNotes"], json!(base_ws.notes.len() + 2));
        assert_eq!(
            all_json["exportedFolders"],
            json!(base_ws.folders.len() + 2)
        );
        let expected_root = base_dir.join("exports").join("Root Note.md");
        assert_eq!(
            std::fs::read_to_string(&expected_root).unwrap(),
            "# Root Note\n\nTop level"
        );

        let _ = std::fs::remove_dir_all(base_dir);
    }

    #[tokio::test]
    async fn locks_settings_pdf_attachments_and_recurring_calendar_routes() {
        let base_dir = std::env::temp_dir().join(format!(
            "personal-notes-parity-router-{}",
            uuid::Uuid::new_v4()
        ));
        let db_dir = base_dir.join("data");
        let db = DbState::open(&db_dir).unwrap();
        let note = db
            .create_note(
                Some("Study Target"),
                Some("Content"),
                None,
                false,
                false,
                None,
                None,
            )
            .unwrap();
        let app = build_router(db);

        // Settings GET & PATCH
        let patch_set = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("PATCH")
                    .uri("/api/settings")
                    .header("content-type", "application/json")
                    .body(Body::from(json!({ "autoSyncExports": true }).to_string()))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(patch_set.status(), StatusCode::OK);
        assert!(base_dir.join("exports").join("Study Target.md").exists());

        let dismiss_hints = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("PATCH")
                    .uri("/api/settings")
                    .header("content-type", "application/json")
                    .body(Body::from(json!({ "hintsDismissed": true }).to_string()))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(dismiss_hints.status(), StatusCode::OK);
        let dismiss_bytes = to_bytes(dismiss_hints.into_body(), usize::MAX).await.unwrap();
        let dismiss_json: serde_json::Value = serde_json::from_slice(&dismiss_bytes).unwrap();
        assert_eq!(dismiss_json["hintsDismissed"], true);
        assert_eq!(dismiss_json["autoSyncExports"], true);

        // Lock note + wrong PIN -> 403 + right PIN -> 200
        let set_lock = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri(format!("/api/notes/{}/lock", note.id))
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({ "action": "set", "passcode": "4321" }).to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(set_lock.status(), StatusCode::OK);
        assert!(!base_dir.join("exports").join("Study Target.md").exists());

        let bad_verify = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri(format!("/api/notes/{}/lock", note.id))
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({ "action": "verify", "passcode": "0000" }).to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(bad_verify.status(), StatusCode::FORBIDDEN);

        let good_verify = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri(format!("/api/notes/{}/lock", note.id))
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({ "action": "verify", "passcode": "4321" }).to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(good_verify.status(), StatusCode::OK);

        // PDF attachment upload + inline & ?download=1 serving
        let boundary = "----PdfTestBoundary987";
        let mut pdf_body = Vec::new();
        pdf_body.extend_from_slice(
            format!(
                "--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"handout.pdf\"\r\nContent-Type: application/pdf\r\n\r\n"
            )
            .as_bytes(),
        );
        pdf_body.extend_from_slice(b"%PDF-1.4\n%%EOF");
        pdf_body.extend_from_slice(format!("\r\n--{boundary}--\r\n").as_bytes());

        let up_pdf = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri(format!("/api/notes/{}/attachments", note.id))
                    .header(
                        "content-type",
                        format!("multipart/form-data; boundary={boundary}"),
                    )
                    .body(Body::from(pdf_body))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(up_pdf.status(), StatusCode::CREATED);
        let pdf_json: serde_json::Value =
            serde_json::from_slice(&to_bytes(up_pdf.into_body(), 1024 * 1024).await.unwrap())
                .unwrap();
        let att_id = pdf_json["id"].as_str().unwrap();

        let inline_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .uri(format!("/api/attachments/{att_id}"))
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(inline_res.status(), StatusCode::OK);
        assert!(inline_res
            .headers()
            .get(header::CONTENT_DISPOSITION)
            .unwrap()
            .to_str()
            .unwrap()
            .starts_with("inline;"));

        let dl_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .uri(format!("/api/attachments/{att_id}?download=1"))
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert!(dl_res
            .headers()
            .get(header::CONTENT_DISPOSITION)
            .unwrap()
            .to_str()
            .unwrap()
            .starts_with("attachment;"));

        // Recurring calendar task linked to note + per-date toggle
        let ct_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/calendar-tasks")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({
                            "title": "Weekly Quiz",
                            "dueDate": "2026-12-08",
                            "category": "exam",
                            "noteId": note.id,
                            "recurrence": "weekly"
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(ct_res.status(), StatusCode::CREATED);
        let ct_json: serde_json::Value =
            serde_json::from_slice(&to_bytes(ct_res.into_body(), 1024 * 1024).await.unwrap())
                .unwrap();
        let ct_id = ct_json["id"].as_str().unwrap();
        assert_eq!(ct_json["recurrence"], json!("weekly"));
        assert_eq!(ct_json["noteId"], json!(note.id));

        let tog_res = app
            .oneshot(
                Request::builder()
                    .method("PATCH")
                    .uri(format!("/api/calendar-tasks/{ct_id}"))
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({
                            "toggleCompletedDate": { "date": "2026-12-15", "completed": true }
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(tog_res.status(), StatusCode::OK);
        let tog_json: serde_json::Value =
            serde_json::from_slice(&to_bytes(tog_res.into_body(), 1024 * 1024).await.unwrap())
                .unwrap();
        assert_eq!(tog_json["completedDates"], json!(["2026-12-15"]));

        // Focus session SQLite HTTP round-trip
        let (app_focus, dir_focus) = test_router();
        let focus_post = app_focus
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/focus-sessions")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({ "dateKey": "2026-12-13", "durationMinutes": 25 }).to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(focus_post.status(), StatusCode::CREATED);
        let focus_get = app_focus
            .oneshot(
                Request::builder()
                    .method("GET")
                    .uri("/api/focus-sessions?today=2026-12-13")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(focus_get.status(), StatusCode::OK);
        let focus_json: serde_json::Value =
            serde_json::from_slice(&to_bytes(focus_get.into_body(), 1024 * 1024).await.unwrap())
                .unwrap();
        assert_eq!(focus_json["todaySessions"], json!(1));
        assert_eq!(focus_json["todayMinutes"], json!(25));
        assert_eq!(focus_json["streakDays"], json!(1));

        let _ = std::fs::remove_dir_all(dir_focus);
        let _ = std::fs::remove_dir_all(base_dir);
    }

    #[tokio::test]
    async fn internal_open_url_validates_scheme_and_invokes_callback() {
        let dir = std::env::temp_dir().join(format!("notes_open_url_{}", Uuid::new_v4()));
        let db = DbState::open(&dir).expect("open db");
        let captured = std::sync::Arc::new(std::sync::Mutex::new(Vec::<String>::new()));
        let cap_clone = std::sync::Arc::clone(&captured);
        let open_cb: Arc<dyn Fn(&str) -> Result<(), String> + Send + Sync> =
            Arc::new(move |url: &str| {
                cap_clone.lock().unwrap().push(url.to_string());
                Ok(())
            });
        let app = build_router_with_callbacks(db, None, None, None, Some(open_cb), None, None);

        let ok_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/internal/open-url")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({ "url": "https://roadmap.sh/flutter" }).to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(ok_res.status(), StatusCode::OK);
        assert_eq!(
            captured.lock().unwrap().as_slice(),
            &["https://roadmap.sh/flutter".to_string()]
        );

        for bad in ["javascript:alert(1)", "file:///C:/Windows/win.ini", "data:text/html,hi"] {
            let bad_res = app
                .clone()
                .oneshot(
                    Request::builder()
                        .method("POST")
                        .uri("/api/internal/open-url")
                        .header("content-type", "application/json")
                        .body(Body::from(json!({ "url": bad }).to_string()))
                        .unwrap(),
                )
                .await
                .unwrap();
            assert_eq!(bad_res.status(), StatusCode::BAD_REQUEST);
        }

        let _ = std::fs::remove_dir_all(dir);
    }

    #[tokio::test]
    async fn internal_window_action_validates_and_dispatches() {
        let dir = std::env::temp_dir().join(format!("notes_win_act_{}", Uuid::new_v4()));
        let db = DbState::open(&dir).expect("open db");
        let calls = std::sync::Arc::new(std::sync::Mutex::new(Vec::<String>::new()));
        let calls_clone = std::sync::Arc::clone(&calls);
        let pinned = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
        let pinned_clone = std::sync::Arc::clone(&pinned);
        let action_cb: Arc<dyn Fn(&str) -> Result<WindowControlState, String> + Send + Sync> =
            Arc::new(move |action: &str| {
                calls_clone.lock().unwrap().push(action.to_string());
                if action == "toggle-always-on-top" {
                    let prev = pinned_clone.load(std::sync::atomic::Ordering::SeqCst);
                    pinned_clone.store(!prev, std::sync::atomic::Ordering::SeqCst);
                }
                Ok(WindowControlState {
                    maximized: action == "toggle-maximize",
                    always_on_top: pinned_clone.load(std::sync::atomic::Ordering::SeqCst),
                })
            });
        let app = build_router_with_callbacks(db, None, None, None, None, Some(action_cb), None);

        let state_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("GET")
                    .uri("/api/internal/window/state")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(state_res.status(), StatusCode::OK);
        let state_json: serde_json::Value =
            serde_json::from_slice(&to_bytes(state_res.into_body(), 1024 * 1024).await.unwrap())
                .unwrap();
        assert_eq!(state_json["maximized"], json!(false));
        assert_eq!(state_json["alwaysOnTop"], json!(false));

        for action in [
            "medium",
            "toggle-maximize",
            "toggle-always-on-top",
            "minimize",
            "start-drag",
            "close",
        ] {
            let res = app
                .clone()
                .oneshot(
                    Request::builder()
                        .method("POST")
                        .uri("/api/internal/window/action")
                        .header("content-type", "application/json")
                        .body(Body::from(json!({ "action": action }).to_string()))
                        .unwrap(),
                )
                .await
                .unwrap();
            assert_eq!(res.status(), StatusCode::OK);
            let body: serde_json::Value =
                serde_json::from_slice(&to_bytes(res.into_body(), 1024 * 1024).await.unwrap())
                    .unwrap();
            assert_eq!(body["ok"], json!(true));
            assert_eq!(body["maximized"], json!(action == "toggle-maximize"));
            assert_eq!(
                body["alwaysOnTop"],
                json!(matches!(
                    action,
                    "toggle-always-on-top" | "minimize" | "start-drag" | "close"
                ))
            );
        }

        let bad_res = app
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/internal/window/action")
                    .header("content-type", "application/json")
                    .body(Body::from(json!({ "action": "invalid-op" }).to_string()))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(bad_res.status(), StatusCode::BAD_REQUEST);

        assert_eq!(
            calls.lock().unwrap().as_slice(),
            &[
                "state".to_string(),
                "medium".to_string(),
                "toggle-maximize".to_string(),
                "toggle-always-on-top".to_string(),
                "minimize".to_string(),
                "start-drag".to_string(),
                "close".to_string(),
            ]
        );

        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn parse_loopback_base_url_blocks_non_local_hosts() {
        assert_eq!(
            parse_loopback_base_url("http://127.0.0.1:11434/").unwrap(),
            ("127.0.0.1".to_string(), 11434, "".to_string())
        );
        assert_eq!(
            parse_loopback_base_url("http://localhost:1234/api").unwrap(),
            ("localhost".to_string(), 1234, "/api".to_string())
        );
        assert_eq!(
            parse_loopback_base_url("http://[::1]:11434").unwrap(),
            ("::1".to_string(), 11434, "".to_string())
        );
        assert!(parse_loopback_base_url("https://example.com").is_err());
        assert!(parse_loopback_base_url("http://169.254.169.254").is_err());
        assert!(parse_loopback_base_url("http://192.168.1.5:11434").is_err());
    }

    #[tokio::test]
    async fn ai_secret_put_get_delete_never_leaks_raw_key_or_enters_backup() {
        let dir = std::env::temp_dir().join(format!("notes_secret_srv_{}", Uuid::new_v4()));
        let db = DbState::open(&dir).expect("open db");
        let app = build_router(db.clone());
        let raw_key = "AIzaSyVerySecretTestKey1234567890XYZW";

        let put_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("PUT")
                    .uri("/api/ai/secret")
                    .header("content-type", "application/json")
                    .body(Body::from(json!({ "geminiKey": raw_key }).to_string()))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(put_res.status(), StatusCode::OK);
        let put_bytes = to_bytes(put_res.into_body(), 1024 * 1024).await.unwrap();
        let put_text = String::from_utf8_lossy(&put_bytes);
        assert!(!put_text.contains(raw_key));
        let put_json: serde_json::Value = serde_json::from_slice(&put_bytes).unwrap();
        assert_eq!(put_json["hasGeminiKey"], json!(true));
        assert_eq!(put_json["maskedKey"], json!("AIza••••XYZW"));

        let get_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("GET")
                    .uri("/api/ai/secret")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(get_res.status(), StatusCode::OK);
        let get_bytes = to_bytes(get_res.into_body(), 1024 * 1024).await.unwrap();
        let get_text = String::from_utf8_lossy(&get_bytes);
        assert!(!get_text.contains(raw_key));
        let get_json: serde_json::Value = serde_json::from_slice(&get_bytes).unwrap();
        assert_eq!(get_json["hasGeminiKey"], json!(true));
        assert_eq!(get_json["maskedKey"], json!("AIza••••XYZW"));

        let backup_bytes = db.create_backup_zip().expect("backup zip");
        let backup_str = String::from_utf8_lossy(&backup_bytes);
        assert!(!backup_str.contains("gemini-key.dpapi"));
        assert!(!backup_str.contains(raw_key));

        let del_res = app
            .oneshot(
                Request::builder()
                    .method("DELETE")
                    .uri("/api/ai/secret")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(del_res.status(), StatusCode::OK);
        let del_json: serde_json::Value =
            serde_json::from_slice(&to_bytes(del_res.into_body(), 1024 * 1024).await.unwrap())
                .unwrap();
        assert_eq!(del_json["hasGeminiKey"], json!(false));

        let _ = std::fs::remove_dir_all(dir);
    }

    #[tokio::test]
    async fn ai_chat_gemini_requires_saved_key_and_valid_model() {
        let (app, dir) = test_router();

        let bad_model_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/ai/chat")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({
                            "provider": "gemini",
                            "model": "../evil",
                            "userPrompt": "Hello"
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(bad_model_res.status(), StatusCode::BAD_REQUEST);

        let no_key_res = app
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/ai/chat")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({
                            "provider": "gemini",
                            "model": "gemini-3.5-flash-lite",
                            "userPrompt": "Hello"
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(no_key_res.status(), StatusCode::BAD_REQUEST);

        let _ = std::fs::remove_dir_all(dir);
    }

    #[tokio::test]
    async fn settings_persists_desktop_prefs_and_strips_gemini_key() {
        let (app, dir) = test_router();

        let patch_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("PATCH")
                    .uri("/api/settings")
                    .header("content-type", "application/json")
                    .body(Body::from(
                        json!({
                            "desktopPrefs": {
                                "aiProvider": "gemini",
                                "aiModel": "gemini-3.5-flash-lite",
                                "aiGeminiKey": "should-never-store"
                            }
                        })
                        .to_string(),
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(patch_res.status(), StatusCode::OK);

        let get_res = app
            .oneshot(
                Request::builder()
                    .method("GET")
                    .uri("/api/settings")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(get_res.status(), StatusCode::OK);
        let get_bytes = to_bytes(get_res.into_body(), 1024 * 1024).await.unwrap();
        let get_text = String::from_utf8_lossy(&get_bytes);
        assert!(!get_text.contains("should-never-store"));
        let get_json: serde_json::Value = serde_json::from_slice(&get_bytes).unwrap();
        assert_eq!(get_json["desktopPrefs"]["aiProvider"], json!("gemini"));
        assert_eq!(
            get_json["desktopPrefs"]["aiModel"],
            json!("gemini-3.5-flash-lite")
        );
        assert!(get_json["desktopPrefs"].get("aiGeminiKey").is_none());

        let _ = std::fs::remove_dir_all(dir);
    }

    #[tokio::test]
    async fn updater_routes_return_unsupported_when_controller_missing() {
        let (app, dir) = test_router();

        let status_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("GET")
                    .uri("/api/updater/status")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(status_res.status(), StatusCode::OK);
        let status_json: serde_json::Value = serde_json::from_slice(
            &to_bytes(status_res.into_body(), 1024 * 1024).await.unwrap(),
        )
        .unwrap();
        assert_eq!(status_json["supported"], json!(false));
        assert_eq!(status_json["currentVersion"], json!(env!("CARGO_PKG_VERSION")));
        assert_eq!(status_json["state"], json!("idle"));

        let install_res = app
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/updater/install")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(install_res.status(), StatusCode::BAD_REQUEST);

        let _ = std::fs::remove_dir_all(dir);
    }

    #[tokio::test]
    async fn sync_session_starts_and_stops_and_cloud_blocks_ssrf() {
        let dir = std::env::temp_dir().join(format!("notes_sync_srv_{}", Uuid::new_v4()));
        let db = DbState::open(&dir).expect("open db");
        let app = build_router(db);

        let start_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/api/sync/session")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(start_res.status(), StatusCode::OK);
        let started: serde_json::Value = serde_json::from_slice(
            &to_bytes(start_res.into_body(), 1024 * 1024).await.unwrap(),
        )
        .unwrap();
        assert_eq!(started["active"], json!(true));
        assert_eq!(started["pin"].as_str().unwrap_or("").len(), 6);

        let stop_res = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("DELETE")
                    .uri("/api/sync/session")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(stop_res.status(), StatusCode::OK);
        let stopped: serde_json::Value = serde_json::from_slice(
            &to_bytes(stop_res.into_body(), 1024 * 1024).await.unwrap(),
        )
        .unwrap();
        assert_eq!(stopped["active"], json!(false));

        for bad_url in ["http://169.254.169.254/latest/meta-data", "file:///etc/passwd"] {
            let cloud_res = app
                .clone()
                .oneshot(
                    Request::builder()
                        .method("POST")
                        .uri("/api/sync/cloud")
                        .header("content-type", "application/json")
                        .body(Body::from(
                            json!({ "action": "download", "url": bad_url }).to_string(),
                        ))
                        .unwrap(),
                )
                .await
                .unwrap();
            assert!(
                cloud_res.status() == StatusCode::FORBIDDEN
                    || cloud_res.status() == StatusCode::BAD_REQUEST,
                "expected rejection for {bad_url}, got {}",
                cloud_res.status()
            );
        }

        let _ = std::fs::remove_dir_all(dir);
    }
}
