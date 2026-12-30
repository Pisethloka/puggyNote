use crate::lock;
use chrono::{Datelike, Duration, NaiveDate, Utc};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::{Cursor, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use uuid::Uuid;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

const MAX_ATTACHMENT_BYTES: usize = 25 * 1024 * 1024;
const MAX_BACKUP_BYTES: usize = 50 * 1024 * 1024;
const MAX_AUTO_BACKUPS: usize = 2;

fn is_already_compressed_ext(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    lower.ends_with(".png")
        || lower.ends_with(".jpg")
        || lower.ends_with(".jpeg")
        || lower.ends_with(".webp")
        || lower.ends_with(".gif")
        || lower.ends_with(".pdf")
        || lower.ends_with(".zip")
        || lower.ends_with(".gz")
        || lower.ends_with(".mp4")
        || lower.ends_with(".mp3")
        || lower.ends_with(".woff2")
}
const VALID_TAB_COLORS: [&str; 5] = ["burgundy", "slate", "sage", "ochre", "plum"];
const VALID_COVER_STAMPS: [&str; 8] = [
    "coffee", "book", "code", "leaf", "music", "bell", "star", "heart",
];
const VALID_TASK_CATEGORIES: [&str; 4] = ["important", "personal", "optional", "exam"];
const VALID_TASK_RECURRENCES: [&str; 4] = ["none", "daily", "weekly", "monthly"];

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SelectionEntry {
    #[serde(rename = "type")]
    pub kind: String,
    pub id: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderItem {
    pub id: String,
    pub name: String,
    pub parent_id: Option<String>,
    pub tab_color: String,
    pub cover_stamp: Option<String>,
    pub is_locked: bool,
    pub inherited_lock_folder_id: Option<String>,
    pub note_count: i64,
    pub subfolder_count: i64,
    pub deleted_at: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AttachmentItem {
    pub id: String,
    pub note_id: String,
    pub filename: String,
    pub mime_type: String,
    pub size_bytes: i64,
    pub width: Option<i64>,
    pub height: Option<i64>,
    pub url: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteItem {
    pub id: String,
    pub title: String,
    pub content: String,
    pub folder_id: Option<String>,
    pub is_favorite: bool,
    pub is_pinned: bool,
    pub tags: Vec<String>,
    pub scheduled_date: Option<String>,
    pub cover_stamp: Option<String>,
    pub is_locked: bool,
    pub inherited_lock_folder_id: Option<String>,
    pub attachment_count: usize,
    pub attachments: Vec<AttachmentItem>,
    pub deleted_at: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteTemplateItem {
    pub id: String,
    pub name: String,
    pub content: String,
    pub tags: Vec<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteRevisionItem {
    pub id: String,
    pub note_id: String,
    pub title: String,
    pub content: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AutoBackupItem {
    pub filename: String,
    pub size_bytes: u64,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CalendarTaskItem {
    pub id: String,
    pub title: String,
    pub due_date: String,
    pub category: String,
    pub completed: bool,
    pub note_id: Option<String>,
    pub recurrence: String,
    pub completed_dates: Vec<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FocusDayBucket {
    pub date_key: String,
    pub label: String,
    pub sessions: i64,
    pub minutes: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FocusStatsSummary {
    pub today_sessions: i64,
    pub today_minutes: i64,
    pub week_minutes: i64,
    pub streak_days: i64,
    pub last7_days: Vec<FocusDayBucket>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceData {
    pub folders: Vec<FolderItem>,
    pub notes: Vec<NoteItem>,
    pub trashed_folders: Vec<FolderItem>,
    pub trashed_notes: Vec<NoteItem>,
    pub templates: Vec<NoteTemplateItem>,
    pub calendar_tasks: Vec<CalendarTaskItem>,
    pub auto_sync_exports: bool,
    pub hints_dismissed: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LockActionResult {
    pub is_locked: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub unlocked: Option<bool>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AutoSyncSettingsResult {
    pub auto_sync_exports: bool,
    pub exported_notes: usize,
    pub exported_folders: usize,
    pub export_dir: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncMergeStats {
    pub imported_folders: usize,
    pub imported_notes: usize,
    pub updated_notes: usize,
    pub imported_tasks: usize,
    pub imported_attachments: usize,
    pub workspace: WorkspaceData,
}

#[derive(Debug)]
pub enum DbError {
    BadRequest(String),
    Forbidden(String),
    NotFound(String),
    Internal(String),
}

impl std::fmt::Display for DbError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            DbError::BadRequest(msg)
            | DbError::Forbidden(msg)
            | DbError::NotFound(msg)
            | DbError::Internal(msg) => f.write_str(msg),
        }
    }
}

#[derive(Clone)]
pub struct DbState {
    conn: Arc<Mutex<Option<Connection>>>,
    data_dir: PathBuf,
    db_path: PathBuf,
    uploads_dir: PathBuf,
    backups_dir: PathBuf,
}

fn resolve_preferred_appdata_dir(base: &Path) -> PathBuf {
    let new_dir = base.join("puggyNote").join("data");
    let legacy_dir = base.join("PersonalNotes").join("data");
    if new_dir.exists() {
        new_dir
    } else if legacy_dir.exists() {
        legacy_dir
    } else {
        new_dir
    }
}

pub fn resolve_data_dir() -> PathBuf {
    if let Some(env_dir) = std::env::var_os("NOTES_DATA_DIR") {
        let p = PathBuf::from(env_dir);
        if !p.as_os_str().is_empty() {
            return p;
        }
    }

    if let Ok(cwd) = std::env::current_dir() {
        if cwd.join("data").exists() || cwd.join("package.json").exists() {
            return cwd.join("data");
        }
    }

    if let Some(local_app_data) = std::env::var_os("LOCALAPPDATA") {
        let p = PathBuf::from(local_app_data);
        if !p.as_os_str().is_empty() {
            return resolve_preferred_appdata_dir(&p);
        }
    }

    if let Some(xdg_data) = std::env::var_os("XDG_DATA_HOME") {
        let p = PathBuf::from(xdg_data);
        if !p.as_os_str().is_empty() {
            return resolve_preferred_appdata_dir(&p);
        }
    }

    if let Some(home) = std::env::var_os("HOME") {
        let p = PathBuf::from(home);
        if !p.as_os_str().is_empty() {
            #[cfg(target_os = "macos")]
            let base = p.join("Library").join("Application Support");
            #[cfg(not(target_os = "macos"))]
            let base = p.join(".local").join("share");
            return resolve_preferred_appdata_dir(&base);
        }
    }

    if let Ok(exe) = std::env::current_exe() {
        if let Some(parent) = exe.parent() {
            return parent.join("data");
        }
    }

    PathBuf::from("data")
}

fn resolve_allowed_attachment(
    filename: &str,
    mime_type: &str,
) -> Result<(String, String), DbError> {
    let clean_mime = mime_type.trim().to_ascii_lowercase();
    let ext_lower = Path::new(filename)
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| format!(".{}", s.to_ascii_lowercase()))
        .unwrap_or_default();

    let blocked_exts = [
        ".exe", ".bat", ".cmd", ".com", ".msi", ".ps1", ".vbs", ".scr", ".dll", ".pif", ".hta",
        ".jar", ".svg",
    ];
    if blocked_exts.contains(&ext_lower.as_str()) || clean_mime == "image/svg+xml" {
        return Err(DbError::BadRequest(
            "Executable scripts and SVG files cannot be attached.".to_string(),
        ));
    }

    let resolved_mime = match clean_mime.as_str() {
        "image/png" => return Ok(("image/png".to_string(), ".png".to_string())),
        "image/jpeg" | "image/jpg" => return Ok(("image/jpeg".to_string(), ".jpg".to_string())),
        "image/webp" => return Ok(("image/webp".to_string(), ".webp".to_string())),
        "image/gif" => return Ok(("image/gif".to_string(), ".gif".to_string())),
        "application/pdf" => return Ok(("application/pdf".to_string(), ".pdf".to_string())),
        other => other,
    };

    if resolved_mime.starts_with("text/")
        || matches!(
            resolved_mime,
            "application/json"
                | "application/xml"
                | "application/javascript"
                | "application/zip"
                | "application/x-zip-compressed"
                | "application/gzip"
                | "application/msword"
                | "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                | "application/vnd.ms-excel"
                | "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                | "application/vnd.ms-powerpoint"
                | "application/vnd.openxmlformats-officedocument.presentationml.presentation"
        )
    {
        let final_ext = if ext_lower.is_empty() {
            match resolved_mime {
                "application/pdf" => ".pdf".to_string(),
                "application/json" => ".json".to_string(),
                "application/zip" | "application/x-zip-compressed" => ".zip".to_string(),
                "text/markdown" => ".md".to_string(),
                "text/csv" => ".csv".to_string(),
                _ => ".txt".to_string(),
            }
        } else {
            ext_lower
        };
        return Ok((resolved_mime.to_string(), final_ext));
    }

    let inferred = match ext_lower.as_str() {
        ".png" => ("image/png", ".png"),
        ".jpg" | ".jpeg" => ("image/jpeg", ".jpg"),
        ".webp" => ("image/webp", ".webp"),
        ".gif" => ("image/gif", ".gif"),
        ".pdf" => ("application/pdf", ".pdf"),
        ".txt" | ".log" | ".ini" | ".toml" | ".yaml" | ".yml" | ".rs" | ".py" | ".php"
        | ".sql" | ".ts" | ".tsx" | ".jsx" | ".c" | ".cpp" | ".h" | ".java" | ".go"
        | ".sh" => ("text/plain; charset=utf-8", ext_lower.as_str()),
        ".md" => ("text/markdown; charset=utf-8", ".md"),
        ".csv" => ("text/csv; charset=utf-8", ".csv"),
        ".json" => ("application/json", ".json"),
        ".xml" => ("application/xml", ".xml"),
        ".html" | ".htm" => ("text/html; charset=utf-8", ext_lower.as_str()),
        ".css" => ("text/css; charset=utf-8", ".css"),
        ".js" => ("application/javascript", ".js"),
        ".doc" => ("application/msword", ".doc"),
        ".docx" => (
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            ".docx",
        ),
        ".xls" => ("application/vnd.ms-excel", ".xls"),
        ".xlsx" => (
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            ".xlsx",
        ),
        ".ppt" => ("application/vnd.ms-powerpoint", ".ppt"),
        ".pptx" => (
            "application/vnd.openxmlformats-officedocument.presentationml.presentation",
            ".pptx",
        ),
        ".odt" => ("application/vnd.oasis.opendocument.text", ".odt"),
        ".ods" => ("application/vnd.oasis.opendocument.spreadsheet", ".ods"),
        ".odp" => ("application/vnd.oasis.opendocument.presentation", ".odp"),
        ".rtf" => ("application/rtf", ".rtf"),
        ".zip" => ("application/zip", ".zip"),
        ".tar" => ("application/x-tar", ".tar"),
        ".gz" => ("application/gzip", ".gz"),
        ".7z" => ("application/x-7z-compressed", ".7z"),
        ".rar" => ("application/vnd.rar", ".rar"),
        _ => {
            return Err(DbError::BadRequest(
                "Unsupported file type. Attach images, PDFs, Office docs, text/code files, or ZIP archives."
                    .to_string(),
            ))
        }
    };

    Ok((inferred.0.to_string(), inferred.1.to_string()))
}

fn normalize_tab_color(value: Option<&str>) -> String {
    match value {
        Some(v) if VALID_TAB_COLORS.contains(&v) => v.to_string(),
        _ => "burgundy".to_string(),
    }
}

fn validate_tab_color_input(value: &str) -> Result<String, DbError> {
    if VALID_TAB_COLORS.contains(&value) {
        Ok(value.to_string())
    } else {
        Err(DbError::BadRequest("Invalid folder tab color.".to_string()))
    }
}

fn normalize_cover_stamp(value: Option<&str>) -> Option<String> {
    match value {
        Some(v) if VALID_COVER_STAMPS.contains(&v) => Some(v.to_string()),
        _ => None,
    }
}

fn validate_cover_stamp_input(value: Option<&str>) -> Result<Option<String>, DbError> {
    match value {
        None => Ok(None),
        Some(v) if VALID_COVER_STAMPS.contains(&v) => Ok(Some(v.to_string())),
        Some(_) => Err(DbError::BadRequest("Invalid cover stamp.".to_string())),
    }
}

fn now_iso() -> String {
    Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

fn normalize_tag(raw: &str) -> Option<String> {
    let trimmed = raw.trim().trim_start_matches('#').to_lowercase();
    let mut cleaned = String::new();
    let mut prev_dash = false;
    for ch in trimmed.chars() {
        if ch.is_whitespace() {
            if !prev_dash {
                cleaned.push('-');
                prev_dash = true;
            }
        } else if ch.is_ascii_alphanumeric() || ch == '_' || ch == '-' {
            cleaned.push(ch);
            prev_dash = false;
        }
        if cleaned.chars().count() >= 32 {
            break;
        }
    }
    if cleaned.is_empty() {
        None
    } else {
        Some(cleaned)
    }
}

fn normalize_tags(raw: &[String]) -> Vec<String> {
    let mut seen = HashSet::new();
    let mut out = Vec::new();
    for item in raw {
        if let Some(tag) = normalize_tag(item) {
            if seen.insert(tag.clone()) {
                out.push(tag);
                if out.len() >= 20 {
                    break;
                }
            }
        }
    }
    out
}

fn parse_tags_json(raw: Option<String>) -> Vec<String> {
    let Some(s) = raw else {
        return Vec::new();
    };
    let Ok(parsed) = serde_json::from_str::<Vec<String>>(&s) else {
        return Vec::new();
    };
    normalize_tags(&parsed)
}

fn normalize_scheduled_date(raw: Option<&str>) -> Result<Option<String>, DbError> {
    let Some(val) = raw else {
        return Ok(None);
    };
    let trimmed = val.trim();
    if trimmed.is_empty() {
        return Ok(None);
    }
    let b = trimmed.as_bytes();
    if b.len() != 10
        || !b[0..4].iter().all(|c| c.is_ascii_digit())
        || b[4] != b'-'
        || !b[5..7].iter().all(|c| c.is_ascii_digit())
        || b[7] != b'-'
        || !b[8..10].iter().all(|c| c.is_ascii_digit())
    {
        return Err(DbError::BadRequest(
            "Scheduled date must use YYYY-MM-DD format.".to_string(),
        ));
    }
    if chrono::NaiveDate::parse_from_str(trimmed, "%Y-%m-%d").is_err() {
        return Err(DbError::BadRequest(
            "Scheduled date is not a valid calendar day.".to_string(),
        ));
    }
    Ok(Some(trimmed.to_string()))
}

fn normalize_required_date(raw: &str, label: &str) -> Result<String, DbError> {
    normalize_scheduled_date(Some(raw))?
        .ok_or_else(|| DbError::BadRequest(format!("{label} is required.")))
}

fn normalize_task_category(raw: &str) -> Result<String, DbError> {
    let normalized = raw.trim().to_ascii_lowercase();
    if VALID_TASK_CATEGORIES.contains(&normalized.as_str()) {
        Ok(normalized)
    } else {
        Err(DbError::BadRequest(
            "Task category must be important, personal, optional, or exam.".to_string(),
        ))
    }
}

fn normalize_task_recurrence(raw: Option<&str>) -> Result<String, DbError> {
    let normalized = raw.unwrap_or("none").trim().to_ascii_lowercase();
    if normalized.is_empty() {
        return Ok("none".to_string());
    }
    if VALID_TASK_RECURRENCES.contains(&normalized.as_str()) {
        Ok(normalized)
    } else {
        Err(DbError::BadRequest(
            "Recurrence must be none, daily, weekly, or monthly.".to_string(),
        ))
    }
}

fn parse_completed_dates_json(raw: Option<String>) -> Vec<String> {
    let Some(json_str) = raw else {
        return Vec::new();
    };
    let Ok(items) = serde_json::from_str::<Vec<String>>(&json_str) else {
        return Vec::new();
    };
    let mut set: HashSet<String> = HashSet::new();
    let mut out = Vec::new();
    for item in items {
        if let Ok(Some(valid)) = normalize_scheduled_date(Some(&item)) {
            if set.insert(valid.clone()) {
                out.push(valid);
            }
        }
    }
    out.sort();
    out
}

fn is_valid_auto_backup_name(name: &str) -> bool {
    let Some(stem) = name.strip_prefix("auto-").and_then(|s| s.strip_suffix(".zip")) else {
        return false;
    };
    let bytes = stem.as_bytes();
    if bytes.len() < 15 {
        return false;
    }
    let base_ok = bytes[0..8].iter().all(|b| b.is_ascii_digit())
        && bytes[8] == b'-'
        && bytes[9..15].iter().all(|b| b.is_ascii_digit());
    if !base_ok {
        return false;
    }
    if bytes.len() == 15 {
        return true;
    }
    bytes[15] == b'-'
        && bytes.len() > 16
        && bytes.len() <= 20
        && bytes[16..].iter().all(|b| b.is_ascii_digit())
}

impl DbState {
    pub fn open(data_dir: &Path) -> Result<Self, DbError> {
        let uploads_dir = data_dir.join("uploads");
        let backups_dir = data_dir.join("backups");
        fs::create_dir_all(data_dir)
            .map_err(|e| DbError::Internal(format!("Failed to create data directory: {e}")))?;
        fs::create_dir_all(&uploads_dir)
            .map_err(|e| DbError::Internal(format!("Failed to create uploads directory: {e}")))?;
        fs::create_dir_all(&backups_dir)
            .map_err(|e| DbError::Internal(format!("Failed to create backups directory: {e}")))?;

        let db_path = data_dir.join("notes.db");
        let mut conn = Connection::open(&db_path)
            .map_err(|e| DbError::Internal(format!("Failed to open SQLite database: {e}")))?;

        initialize_schema(&mut conn)?;

        Ok(Self {
            conn: Arc::new(Mutex::new(Some(conn))),
            data_dir: data_dir.to_path_buf(),
            db_path,
            uploads_dir,
            backups_dir,
        })
    }

    pub fn data_dir(&self) -> &Path {
        &self.data_dir
    }

    fn with_conn<T>(&self, f: impl FnOnce(&mut Connection) -> Result<T, DbError>) -> Result<T, DbError> {
        let mut guard = self
            .conn
            .lock()
            .map_err(|_| DbError::Internal("Database lock poisoned.".to_string()))?;
        let conn = guard
            .as_mut()
            .ok_or_else(|| DbError::Internal("Database connection is not initialized.".to_string()))?;
        f(conn)
    }

    fn unlink_stored_file(&self, stored_name: &str) {
        if let Some(file_name) = Path::new(stored_name).file_name() {
            let full_path = self.uploads_dir.join(file_name);
            if full_path.exists() {
                let _ = fs::remove_file(full_path);
            }
        }
    }

    pub fn get_workspace_data(&self) -> Result<WorkspaceData, DbError> {
        self.with_conn(get_workspace_data_conn)
    }

    pub fn create_folder(
        &self,
        name: &str,
        parent_id: Option<&str>,
        tab_color: Option<&str>,
    ) -> Result<FolderItem, DbError> {
        let trimmed = name.trim();
        if trimmed.is_empty() {
            return Err(DbError::BadRequest("Folder name cannot be empty.".to_string()));
        }
        if trimmed.chars().count() > 120 {
            return Err(DbError::BadRequest(
                "Folder name must be 120 characters or fewer.".to_string(),
            ));
        }

        let resolved_color = match tab_color {
            Some(c) => validate_tab_color_input(c)?,
            None => "burgundy".to_string(),
        };

        let folder = self.with_conn(|conn| {
            if let Some(pid) = parent_id {
                if !folder_exists_active_conn(conn, pid)? {
                    return Err(DbError::BadRequest(
                        "Target parent folder does not exist.".to_string(),
                    ));
                }
            }

            let id = Uuid::new_v4().to_string();
            let now = now_iso();
            conn.execute(
                "INSERT INTO folders (id, name, parent_id, tab_color, deleted_at, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, NULL, ?5, ?6)",
                params![id, trimmed, parent_id, resolved_color, now, now],
            )
            .map_err(|e| DbError::Internal(e.to_string()))?;

            get_folder_by_id_conn(conn, &id)?
                .ok_or_else(|| DbError::Internal("Failed to read created folder.".to_string()))
        })?;
        self.maybe_auto_sync_exports();
        Ok(folder)
    }

    pub fn update_folder(
        &self,
        id: &str,
        name: Option<&str>,
        parent_id: Option<Option<&str>>,
        tab_color: Option<&str>,
        cover_stamp: Option<Option<&str>>,
    ) -> Result<FolderItem, DbError> {
        let updated = self.with_conn(|conn| {
            let existing = get_folder_by_id_conn(conn, id)?
                .ok_or_else(|| DbError::NotFound("Folder not found.".to_string()))?;

            let next_name = match name {
                Some(raw) => {
                    let trimmed = raw.trim();
                    if trimmed.is_empty() {
                        return Err(DbError::BadRequest("Folder name cannot be empty.".to_string()));
                    }
                    if trimmed.chars().count() > 120 {
                        return Err(DbError::BadRequest(
                            "Folder name must be 120 characters or fewer.".to_string(),
                        ));
                    }
                    trimmed.to_string()
                }
                None => existing.name,
            };

            let next_parent_id = match parent_id {
                Some(Some(pid)) => {
                    if pid == id {
                        return Err(DbError::BadRequest(
                            "A folder cannot be moved into itself.".to_string(),
                        ));
                    }
                    if !folder_exists_active_conn(conn, pid)? {
                        return Err(DbError::BadRequest(
                            "Target folder does not exist.".to_string(),
                        ));
                    }
                    if is_folder_descendant_conn(conn, pid, id)? {
                        return Err(DbError::BadRequest(
                            "A folder cannot be moved into one of its subfolders.".to_string(),
                        ));
                    }
                    Some(pid.to_string())
                }
                Some(None) => None,
                None => existing.parent_id,
            };

            let next_tab_color = match tab_color {
                Some(c) => validate_tab_color_input(c)?,
                None => existing.tab_color,
            };

            let next_cover_stamp = match cover_stamp {
                Some(opt) => validate_cover_stamp_input(opt)?,
                None => existing.cover_stamp,
            };

            let now = now_iso();
            conn.execute(
                "UPDATE folders SET name = ?1, parent_id = ?2, tab_color = ?3, cover_stamp = ?4, updated_at = ?5 WHERE id = ?6",
                params![next_name, next_parent_id, next_tab_color, next_cover_stamp, now, id],
            )
            .map_err(|e| DbError::Internal(e.to_string()))?;

            get_folder_by_id_conn(conn, id)?
                .ok_or_else(|| DbError::NotFound("Folder not found.".to_string()))
        })?;
        self.maybe_auto_sync_exports();
        Ok(updated)
    }

    pub fn delete_folder(&self, id: &str) -> Result<bool, DbError> {
        let deleted = self.with_conn(|conn| {
            if !folder_exists_active_conn(conn, id)? {
                return Ok(false);
            }

            let folder_ids = collect_descendant_folder_ids_conn(conn, id, "active")?;
            let placeholders = vec!["?"; folder_ids.len()].join(", ");
            let now = now_iso();

            let tx = conn
                .transaction()
                .map_err(|e| DbError::Internal(e.to_string()))?;

            let notes_sql = format!(
                "UPDATE notes SET deleted_at = ?1, updated_at = ?2 WHERE folder_id IN ({placeholders}) AND deleted_at IS NULL"
            );
            let mut note_params: Vec<rusqlite::types::Value> = vec![now.clone().into(), now.clone().into()];
            for fid in &folder_ids {
                note_params.push(fid.clone().into());
            }
            tx.execute(&notes_sql, rusqlite::params_from_iter(note_params))
                .map_err(|e| DbError::Internal(e.to_string()))?;

            let folders_sql = format!(
                "UPDATE folders SET deleted_at = ?1, updated_at = ?2 WHERE id IN ({placeholders}) AND deleted_at IS NULL"
            );
            let mut folder_params: Vec<rusqlite::types::Value> = vec![now.clone().into(), now.into()];
            for fid in &folder_ids {
                folder_params.push(fid.clone().into());
            }
            tx.execute(&folders_sql, rusqlite::params_from_iter(folder_params))
                .map_err(|e| DbError::Internal(e.to_string()))?;

            tx.commit().map_err(|e| DbError::Internal(e.to_string()))?;
            Ok(true)
        })?;
        if deleted {
            self.maybe_auto_sync_exports();
        }
        Ok(deleted)
    }

    pub fn get_note_by_id(&self, id: &str) -> Result<Option<NoteItem>, DbError> {
        self.with_conn(|conn| get_note_by_id_conn(conn, id))
    }

    pub fn create_note(
        &self,
        title: Option<&str>,
        content: Option<&str>,
        folder_id: Option<&str>,
        is_favorite: bool,
        is_pinned: bool,
        tags: Option<&[String]>,
        scheduled_date: Option<&str>,
    ) -> Result<NoteItem, DbError> {
        let trimmed = title.unwrap_or("").trim();
        let next_title = if trimmed.is_empty() {
            "Untitled Note"
        } else {
            trimmed
        };
        if next_title.chars().count() > 200 {
            return Err(DbError::BadRequest(
                "Note title must be 200 characters or fewer.".to_string(),
            ));
        }
        let next_scheduled = normalize_scheduled_date(scheduled_date)?;

        let created = self.with_conn(|conn| {
            if let Some(fid) = folder_id {
                if !folder_exists_active_conn(conn, fid)? {
                    return Err(DbError::BadRequest(
                        "Target folder does not exist.".to_string(),
                    ));
                }
            }

            let id = Uuid::new_v4().to_string();
            let now = now_iso();
            let next_content = content.unwrap_or("");
            let fav_int = if is_favorite { 1 } else { 0 };
            let pin_int = if is_pinned { 1 } else { 0 };
            let normalized_tags = normalize_tags(tags.unwrap_or(&[]));
            let tags_json = serde_json::to_string(&normalized_tags)
                .map_err(|e| DbError::Internal(e.to_string()))?;

            conn.execute(
                "INSERT INTO notes (id, title, content, folder_id, is_favorite, is_pinned, tags, scheduled_date, deleted_at, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, NULL, ?9, ?10)",
                params![id, next_title, next_content, folder_id, fav_int, pin_int, tags_json, next_scheduled, now, now],
            )
            .map_err(|e| DbError::Internal(e.to_string()))?;

            get_note_by_id_conn(conn, &id)?
                .ok_or_else(|| DbError::Internal("Failed to read created note.".to_string()))
        })?;
        self.maybe_auto_sync_exports();
        Ok(created)
    }

    pub fn update_note(
        &self,
        id: &str,
        title: Option<&str>,
        content: Option<&str>,
        folder_id: Option<Option<&str>>,
        is_favorite: Option<bool>,
        is_pinned: Option<bool>,
        tags: Option<&[String]>,
        scheduled_date: Option<Option<&str>>,
        cover_stamp: Option<Option<&str>>,
    ) -> Result<NoteItem, DbError> {
        let parsed_scheduled = match scheduled_date {
            Some(opt) => Some(normalize_scheduled_date(opt)?),
            None => None,
        };
        let parsed_stamp = match cover_stamp {
            Some(opt) => Some(validate_cover_stamp_input(opt)?),
            None => None,
        };

        let updated = self.with_conn(|conn| {
            let existing = get_note_by_id_conn(conn, id)?
                .ok_or_else(|| DbError::NotFound("Note not found.".to_string()))?;

            let next_title = match title {
                Some(raw) => {
                    let trimmed = raw.trim();
                    let resolved = if trimmed.is_empty() {
                        "Untitled Note"
                    } else {
                        trimmed
                    };
                    if resolved.chars().count() > 200 {
                        return Err(DbError::BadRequest(
                            "Note title must be 200 characters or fewer.".to_string(),
                        ));
                    }
                    resolved.to_string()
                }
                None => existing.title.clone(),
            };

            let next_folder_id = match folder_id {
                Some(Some(fid)) => {
                    if !folder_exists_active_conn(conn, fid)? {
                        return Err(DbError::BadRequest(
                            "Target folder does not exist.".to_string(),
                        ));
                    }
                    Some(fid.to_string())
                }
                Some(None) => None,
                None => existing.folder_id.clone(),
            };

            let next_content = content
                .map(ToString::to_string)
                .unwrap_or_else(|| existing.content.clone());
            let next_fav = is_favorite.unwrap_or(existing.is_favorite);
            let fav_int = if next_fav { 1 } else { 0 };
            let next_pinned = is_pinned.unwrap_or(existing.is_pinned);
            let pin_int = if next_pinned { 1 } else { 0 };
            let next_tags = match tags {
                Some(t) => normalize_tags(t),
                None => existing.tags.clone(),
            };
            let tags_json = serde_json::to_string(&next_tags)
                .map_err(|e| DbError::Internal(e.to_string()))?;
            let next_scheduled = parsed_scheduled.unwrap_or(existing.scheduled_date.clone());
            let next_cover_stamp = parsed_stamp.unwrap_or(existing.cover_stamp.clone());
            let now = now_iso();

            maybe_record_revision_conn(conn, &existing, &next_title, &next_content)?;

            conn.execute(
                "UPDATE notes SET title = ?1, content = ?2, folder_id = ?3, is_favorite = ?4, is_pinned = ?5, tags = ?6, scheduled_date = ?7, cover_stamp = ?8, updated_at = ?9 WHERE id = ?10",
                params![next_title, next_content, next_folder_id, fav_int, pin_int, tags_json, next_scheduled, next_cover_stamp, now, id],
            )
            .map_err(|e| DbError::Internal(e.to_string()))?;

            get_note_by_id_conn(conn, id)?
                .ok_or_else(|| DbError::NotFound("Note not found.".to_string()))
        })?;
        self.maybe_auto_sync_exports();
        Ok(updated)
    }

    pub fn duplicate_note(&self, id: &str) -> Result<Option<NoteItem>, DbError> {
        let existing_opt = self.get_note_by_id(id)?;
        let Some(existing) = existing_opt else {
            return Ok(None);
        };

        let existing_att_rows = self.with_conn(|conn| {
            let mut stmt = conn
                .prepare(
                    "SELECT id, filename, stored_name, mime_type, size_bytes, width, height
                     FROM attachments WHERE note_id = ?1 ORDER BY created_at ASC",
                )
                .map_err(|e| DbError::Internal(e.to_string()))?;
            let rows = stmt
                .query_map(params![id], |row| {
                    Ok((
                        row.get::<_, String>(0)?,
                        row.get::<_, String>(1)?,
                        row.get::<_, String>(2)?,
                        row.get::<_, String>(3)?,
                        row.get::<_, i64>(4)?,
                        row.get::<_, Option<i64>>(5)?,
                        row.get::<_, Option<i64>>(6)?,
                    ))
                })
                .map_err(|e| DbError::Internal(e.to_string()))?;
            let mut out = Vec::new();
            for r in rows {
                out.push(r.map_err(|e| DbError::Internal(e.to_string()))?);
            }
            Ok(out)
        })?;

        fs::create_dir_all(&self.uploads_dir).map_err(|e| DbError::Internal(e.to_string()))?;
        let next_id = Uuid::new_v4().to_string();
        let base_title: String = existing.title.chars().take(190).collect();
        let next_title = format!("{base_title} (Copy)");
        let now = now_iso();
        let mut next_content = existing.content.clone();
        let mut copied_stored_names: Vec<String> = Vec::new();
        let mut cloned_atts = Vec::new();

        for (old_id, filename, stored_name, mime_type, size_bytes, width, height) in existing_att_rows {
            let safe_src = match Path::new(&stored_name).file_name() {
                Some(name) => self.uploads_dir.join(name),
                None => continue,
            };
            if !safe_src.exists() {
                continue;
            }
            let new_att_id = Uuid::new_v4().to_string();
            let ext = Path::new(&stored_name)
                .extension()
                .and_then(|s| s.to_str())
                .unwrap_or("png");
            let new_stored_name = format!("{new_att_id}.{ext}");
            if fs::copy(&safe_src, self.uploads_dir.join(&new_stored_name)).is_err() {
                for f in &copied_stored_names {
                    self.unlink_stored_file(f);
                }
                return Err(DbError::Internal("Failed to clone attachment file.".to_string()));
            }
            copied_stored_names.push(new_stored_name.clone());
            next_content = next_content.replace(
                &format!("/api/attachments/{old_id}"),
                &format!("/api/attachments/{new_att_id}"),
            );
            cloned_atts.push((
                new_att_id,
                filename,
                new_stored_name,
                mime_type,
                size_bytes,
                width,
                height,
            ));
        }

        let tags_json = serde_json::to_string(&existing.tags)
            .map_err(|e| DbError::Internal(e.to_string()))?;

        let db_res = self.with_conn(|conn| {
            let src_lock_hash: Option<String> = conn
                .query_row(
                    "SELECT lock_hash FROM notes WHERE id = ?1",
                    params![id],
                    |row| row.get(0),
                )
                .optional()
                .map_err(|e| DbError::Internal(e.to_string()))?
                .flatten();
            let tx = conn
                .transaction()
                .map_err(|e| DbError::Internal(e.to_string()))?;
            tx.execute(
                "INSERT INTO notes (id, title, content, folder_id, is_favorite, is_pinned, tags, scheduled_date, cover_stamp, lock_hash, deleted_at, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, 0, 0, ?5, ?6, ?7, ?8, NULL, ?9, ?10)",
                params![
                    next_id,
                    next_title,
                    next_content,
                    existing.folder_id,
                    tags_json,
                    existing.scheduled_date,
                    existing.cover_stamp,
                    src_lock_hash,
                    now,
                    now
                ],
            )
            .map_err(|e| DbError::Internal(e.to_string()))?;

            for (att_id, filename, stored_name, mime_type, size_bytes, width, height) in &cloned_atts {
                tx.execute(
                    "INSERT INTO attachments (id, note_id, filename, stored_name, mime_type, size_bytes, width, height, created_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                    params![att_id, next_id, filename, stored_name, mime_type, size_bytes, width, height, now],
                )
                .map_err(|e| DbError::Internal(e.to_string()))?;
            }
            tx.commit().map_err(|e| DbError::Internal(e.to_string()))?;
            get_note_by_id_conn(conn, &next_id)
        });

        match db_res {
            Ok(note) => {
                if note.is_some() {
                    self.maybe_auto_sync_exports();
                }
                Ok(note)
            }
            Err(err) => {
                for f in &copied_stored_names {
                    self.unlink_stored_file(f);
                }
                Err(err)
            }
        }
    }

    pub fn list_note_revisions(&self, note_id: &str) -> Result<Option<Vec<NoteRevisionItem>>, DbError> {
        self.with_conn(|conn| list_note_revisions_conn(conn, note_id))
    }

    pub fn create_note_revision(&self, note_id: &str) -> Result<Option<Vec<NoteRevisionItem>>, DbError> {
        self.with_conn(|conn| {
            let Some(existing) = get_note_by_id_conn(conn, note_id)? else {
                return Ok(None);
            };
            insert_revision_and_prune_conn(conn, note_id, &existing.title, &existing.content, &now_iso())?;
            list_note_revisions_conn(conn, note_id)
        })
    }

    pub fn restore_note_revision(
        &self,
        note_id: &str,
        revision_id: &str,
    ) -> Result<Option<NoteItem>, DbError> {
        let res = self.with_conn(|conn| {
            let Some(existing) = get_note_by_id_conn(conn, note_id)? else {
                return Ok(None);
            };
            let rev: Option<(String, String)> = conn
                .query_row(
                    "SELECT title, content FROM note_revisions WHERE id = ?1 AND note_id = ?2",
                    params![revision_id, note_id],
                    |row| Ok((row.get(0)?, row.get(1)?)),
                )
                .optional()
                .map_err(|e| DbError::Internal(e.to_string()))?;
            let Some((rev_title, rev_content)) = rev else {
                return Ok(None);
            };

            let now = now_iso();
            let tx = conn
                .transaction()
                .map_err(|e| DbError::Internal(e.to_string()))?;
            insert_revision_and_prune_conn(&tx, note_id, &existing.title, &existing.content, &now)?;
            tx.execute(
                "UPDATE notes SET title = ?1, content = ?2, updated_at = ?3 WHERE id = ?4",
                params![rev_title, rev_content, now, note_id],
            )
            .map_err(|e| DbError::Internal(e.to_string()))?;
            tx.commit().map_err(|e| DbError::Internal(e.to_string()))?;
            get_note_by_id_conn(conn, note_id)
        })?;
        if let Some(restored) = res {
            self.maybe_auto_sync_exports();
            Ok(Some(restored))
        } else {
            Ok(None)
        }
    }

    pub fn create_template(
        &self,
        name: &str,
        content: &str,
        tags: &[String],
    ) -> Result<NoteTemplateItem, DbError> {
        let trimmed = name.trim();
        if trimmed.is_empty() {
            return Err(DbError::BadRequest("Template name cannot be empty.".to_string()));
        }
        if trimmed.chars().count() > 120 {
            return Err(DbError::BadRequest(
                "Template name must be 120 characters or fewer.".to_string(),
            ));
        }

        let normalized_tags = normalize_tags(tags);
        let tags_json = serde_json::to_string(&normalized_tags)
            .map_err(|e| DbError::Internal(e.to_string()))?;
        let id = Uuid::new_v4().to_string();
        let now = now_iso();

        self.with_conn(|conn| {
            conn.execute(
                "INSERT INTO note_templates (id, name, content, tags, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                params![id, trimmed, content, tags_json, now, now],
            )
            .map_err(|e| DbError::Internal(e.to_string()))?;
            Ok(NoteTemplateItem {
                id,
                name: trimmed.to_string(),
                content: content.to_string(),
                tags: normalized_tags,
                created_at: now.clone(),
                updated_at: now,
            })
        })
    }

    pub fn delete_template(&self, id: &str) -> Result<bool, DbError> {
        self.with_conn(|conn| {
            let changed = conn
                .execute("DELETE FROM note_templates WHERE id = ?1", params![id])
                .map_err(|e| DbError::Internal(e.to_string()))?;
            Ok(changed > 0)
        })
    }

    pub fn delete_note(&self, id: &str) -> Result<bool, DbError> {
        let deleted = self.with_conn(|conn| {
            let exists: Option<String> = conn
                .query_row(
                    "SELECT id FROM notes WHERE id = ?1 AND deleted_at IS NULL",
                    params![id],
                    |row| row.get(0),
                )
                .optional()
                .map_err(|e| DbError::Internal(e.to_string()))?;

            if exists.is_none() {
                return Ok(false);
            }

            let now = now_iso();
            conn.execute(
                "UPDATE notes SET deleted_at = ?1, updated_at = ?2 WHERE id = ?3",
                params![now, now, id],
            )
            .map_err(|e| DbError::Internal(e.to_string()))?;
            Ok(true)
        })?;
        if deleted {
            self.maybe_auto_sync_exports();
        }
        Ok(deleted)
    }

    pub fn restore_items(&self, items: &[SelectionEntry]) -> Result<WorkspaceData, DbError> {
        let ws = self.with_conn(|conn| {
            let now = now_iso();
            let tx = conn
                .transaction()
                .map_err(|e| DbError::Internal(e.to_string()))?;

            for item in items {
                if item.kind == "folder" {
                    let parent_opt: Option<Option<String>> = tx
                        .query_row(
                            "SELECT parent_id FROM folders WHERE id = ?1 AND deleted_at IS NOT NULL",
                            params![item.id],
                            |row| row.get(0),
                        )
                        .optional()
                        .map_err(|e| DbError::Internal(e.to_string()))?;

                    let Some(parent_id) = parent_opt else {
                        continue;
                    };

                    let folder_ids = collect_descendant_folder_ids_conn(&tx, &item.id, "trashed")?;
                    let placeholders = vec!["?"; folder_ids.len()].join(", ");

                    let mut reset_parent = false;
                    if let Some(pid) = parent_id {
                        let parent_deleted: Option<Option<String>> = tx
                            .query_row(
                                "SELECT deleted_at FROM folders WHERE id = ?1",
                                params![pid],
                                |row| row.get(0),
                            )
                            .optional()
                            .map_err(|e| DbError::Internal(e.to_string()))?;
                        if !matches!(parent_deleted, Some(None)) {
                            reset_parent = true;
                        }
                    }

                    let restore_folders_sql = format!(
                        "UPDATE folders SET deleted_at = NULL, updated_at = ?1 WHERE id IN ({placeholders})"
                    );
                    let mut folder_params: Vec<rusqlite::types::Value> = vec![now.clone().into()];
                    for fid in &folder_ids {
                        folder_params.push(fid.clone().into());
                    }
                    tx.execute(&restore_folders_sql, rusqlite::params_from_iter(folder_params))
                        .map_err(|e| DbError::Internal(e.to_string()))?;

                    if reset_parent {
                        tx.execute(
                            "UPDATE folders SET parent_id = NULL WHERE id = ?1",
                            params![item.id],
                        )
                        .map_err(|e| DbError::Internal(e.to_string()))?;
                    }

                    let restore_notes_sql = format!(
                        "UPDATE notes SET deleted_at = NULL, updated_at = ?1 WHERE folder_id IN ({placeholders}) AND deleted_at IS NOT NULL"
                    );
                    let mut note_params: Vec<rusqlite::types::Value> = vec![now.clone().into()];
                    for fid in &folder_ids {
                        note_params.push(fid.clone().into());
                    }
                    tx.execute(&restore_notes_sql, rusqlite::params_from_iter(note_params))
                        .map_err(|e| DbError::Internal(e.to_string()))?;
                } else {
                    let note_opt: Option<Option<String>> = tx
                        .query_row(
                            "SELECT folder_id FROM notes WHERE id = ?1 AND deleted_at IS NOT NULL",
                            params![item.id],
                            |row| row.get(0),
                        )
                        .optional()
                        .map_err(|e| DbError::Internal(e.to_string()))?;

                    let Some(mut next_folder_id) = note_opt else {
                        continue;
                    };

                    if let Some(ref fid) = next_folder_id {
                        let parent_deleted: Option<Option<String>> = tx
                            .query_row(
                                "SELECT deleted_at FROM folders WHERE id = ?1",
                                params![fid],
                                |row| row.get(0),
                            )
                            .optional()
                            .map_err(|e| DbError::Internal(e.to_string()))?;
                        if !matches!(parent_deleted, Some(None)) {
                            next_folder_id = None;
                        }
                    }

                    tx.execute(
                        "UPDATE notes SET deleted_at = NULL, folder_id = ?1, updated_at = ?2 WHERE id = ?3",
                        params![next_folder_id, now, item.id],
                    )
                    .map_err(|e| DbError::Internal(e.to_string()))?;
                }
            }

            tx.commit().map_err(|e| DbError::Internal(e.to_string()))?;
            get_workspace_data_conn(conn)
        })?;
        self.maybe_auto_sync_exports();
        Ok(ws)
    }

    pub fn permanently_delete_items(&self, items: &[SelectionEntry]) -> Result<WorkspaceData, DbError> {
        let mut files_to_delete: Vec<String> = Vec::new();
        let ws = self.with_conn(|conn| {
            let tx = conn
                .transaction()
                .map_err(|e| DbError::Internal(e.to_string()))?;

            for item in items {
                if item.kind == "folder" {
                    let exists: Option<String> = tx
                        .query_row("SELECT id FROM folders WHERE id = ?1", params![item.id], |row| {
                            row.get(0)
                        })
                        .optional()
                        .map_err(|e| DbError::Internal(e.to_string()))?;
                    if exists.is_none() {
                        continue;
                    }

                    let folder_ids = collect_descendant_folder_ids_conn(&tx, &item.id, "all")?;
                    let placeholders = vec!["?"; folder_ids.len()].join(", ");

                    let att_sql = format!(
                        "SELECT a.stored_name FROM attachments a JOIN notes n ON a.note_id = n.id WHERE n.folder_id IN ({placeholders})"
                    );
                    {
                        let mut stmt = tx
                            .prepare(&att_sql)
                            .map_err(|e| DbError::Internal(e.to_string()))?;
                        let rows = stmt
                            .query_map(rusqlite::params_from_iter(folder_ids.iter()), |row| {
                                row.get::<_, String>(0)
                            })
                            .map_err(|e| DbError::Internal(e.to_string()))?;
                        for row in rows {
                            files_to_delete.push(row.map_err(|e| DbError::Internal(e.to_string()))?);
                        }
                    }

                    let del_notes_sql =
                        format!("DELETE FROM notes WHERE folder_id IN ({placeholders})");
                    tx.execute(&del_notes_sql, rusqlite::params_from_iter(folder_ids.iter()))
                        .map_err(|e| DbError::Internal(e.to_string()))?;
                    tx.execute("DELETE FROM folders WHERE id = ?1", params![item.id])
                        .map_err(|e| DbError::Internal(e.to_string()))?;
                } else {
                    {
                        let mut stmt = tx
                            .prepare("SELECT stored_name FROM attachments WHERE note_id = ?1")
                            .map_err(|e| DbError::Internal(e.to_string()))?;
                        let rows = stmt
                            .query_map(params![item.id], |row| row.get::<_, String>(0))
                            .map_err(|e| DbError::Internal(e.to_string()))?;
                        for row in rows {
                            files_to_delete.push(row.map_err(|e| DbError::Internal(e.to_string()))?);
                        }
                    }
                    tx.execute("DELETE FROM notes WHERE id = ?1", params![item.id])
                        .map_err(|e| DbError::Internal(e.to_string()))?;
                }
            }

            tx.execute(
                "UPDATE calendar_tasks
                 SET note_id = NULL
                 WHERE note_id IS NOT NULL
                   AND note_id NOT IN (SELECT id FROM notes)",
                [],
            )
            .map_err(|e| DbError::Internal(e.to_string()))?;
            tx.commit().map_err(|e| DbError::Internal(e.to_string()))?;
            get_workspace_data_conn(conn)
        })?;

        for file in files_to_delete {
            self.unlink_stored_file(&file);
        }
        self.maybe_auto_sync_exports();
        Ok(ws)
    }

    pub fn empty_trash(&self) -> Result<WorkspaceData, DbError> {
        let mut files_to_delete: Vec<String> = Vec::new();
        let ws = self.with_conn(|conn| {
            {
                let mut stmt = conn
                    .prepare(
                        "SELECT a.stored_name
                         FROM attachments a
                         JOIN notes n ON a.note_id = n.id
                         WHERE n.deleted_at IS NOT NULL
                            OR (n.folder_id IS NOT NULL AND EXISTS (
                              SELECT 1 FROM folders f WHERE f.id = n.folder_id AND f.deleted_at IS NOT NULL
                            ))",
                    )
                    .map_err(|e| DbError::Internal(e.to_string()))?;
                let rows = stmt
                    .query_map([], |row| row.get::<_, String>(0))
                    .map_err(|e| DbError::Internal(e.to_string()))?;
                for row in rows {
                    files_to_delete.push(row.map_err(|e| DbError::Internal(e.to_string()))?);
                }
            }

            let tx = conn
                .transaction()
                .map_err(|e| DbError::Internal(e.to_string()))?;
            tx.execute_batch(
                "DELETE FROM notes
                 WHERE deleted_at IS NOT NULL
                    OR (folder_id IS NOT NULL AND folder_id IN (SELECT id FROM folders WHERE deleted_at IS NOT NULL));
                 DELETE FROM folders WHERE deleted_at IS NOT NULL;
                 UPDATE calendar_tasks
                 SET note_id = NULL
                 WHERE note_id IS NOT NULL
                   AND note_id NOT IN (SELECT id FROM notes);",
            )
            .map_err(|e| DbError::Internal(e.to_string()))?;
            tx.commit().map_err(|e| DbError::Internal(e.to_string()))?;

            get_workspace_data_conn(conn)
        })?;

        for file in files_to_delete {
            self.unlink_stored_file(&file);
        }
        self.maybe_auto_sync_exports();
        Ok(ws)
    }

    pub fn bulk_move(
        &self,
        items: &[SelectionEntry],
        target_folder_id: Option<&str>,
    ) -> Result<WorkspaceData, DbError> {
        let ws = self.with_conn(|conn| {
            if let Some(tid) = target_folder_id {
                if !folder_exists_active_conn(conn, tid)? {
                    return Err(DbError::BadRequest(
                        "Target folder does not exist.".to_string(),
                    ));
                }
            }

            for item in items {
                if item.kind == "folder" {
                    if target_folder_id == Some(item.id.as_str()) {
                        return Err(DbError::BadRequest(
                            "A folder cannot be moved into itself.".to_string(),
                        ));
                    }
                    if let Some(tid) = target_folder_id {
                        if is_folder_descendant_conn(conn, tid, &item.id)? {
                            return Err(DbError::BadRequest(
                                "A folder cannot be moved into one of its subfolders.".to_string(),
                            ));
                        }
                    }
                }
            }

            let now = now_iso();
            let tx = conn
                .transaction()
                .map_err(|e| DbError::Internal(e.to_string()))?;
            for item in items {
                if item.kind == "folder" {
                    tx.execute(
                        "UPDATE folders SET parent_id = ?1, updated_at = ?2 WHERE id = ?3 AND deleted_at IS NULL",
                        params![target_folder_id, now, item.id],
                    )
                    .map_err(|e| DbError::Internal(e.to_string()))?;
                } else {
                    tx.execute(
                        "UPDATE notes SET folder_id = ?1, updated_at = ?2 WHERE id = ?3 AND deleted_at IS NULL",
                        params![target_folder_id, now, item.id],
                    )
                    .map_err(|e| DbError::Internal(e.to_string()))?;
                }
            }
            tx.commit().map_err(|e| DbError::Internal(e.to_string()))?;
            get_workspace_data_conn(conn)
        })?;
        self.maybe_auto_sync_exports();
        Ok(ws)
    }

    pub fn bulk_favorite(
        &self,
        note_ids: &[String],
        is_favorite: bool,
    ) -> Result<WorkspaceData, DbError> {
        let ws = self.with_conn(|conn| {
            let now = now_iso();
            let fav = if is_favorite { 1 } else { 0 };
            let tx = conn
                .transaction()
                .map_err(|e| DbError::Internal(e.to_string()))?;
            for id in note_ids {
                tx.execute(
                    "UPDATE notes SET is_favorite = ?1, updated_at = ?2 WHERE id = ?3 AND deleted_at IS NULL",
                    params![fav, now, id],
                )
                .map_err(|e| DbError::Internal(e.to_string()))?;
            }
            tx.commit().map_err(|e| DbError::Internal(e.to_string()))?;
            get_workspace_data_conn(conn)
        })?;
        self.maybe_auto_sync_exports();
        Ok(ws)
    }

    pub fn bulk_trash(&self, items: &[SelectionEntry]) -> Result<WorkspaceData, DbError> {
        let ws = self.with_conn(|conn| {
            let now = now_iso();
            let tx = conn
                .transaction()
                .map_err(|e| DbError::Internal(e.to_string()))?;

            for item in items {
                if item.kind == "folder" {
                    if !folder_exists_active_conn(&tx, &item.id)? {
                        continue;
                    }
                    let folder_ids = collect_descendant_folder_ids_conn(&tx, &item.id, "active")?;
                    let placeholders = vec!["?"; folder_ids.len()].join(", ");

                    let notes_sql = format!(
                        "UPDATE notes SET deleted_at = ?1, updated_at = ?2 WHERE folder_id IN ({placeholders}) AND deleted_at IS NULL"
                    );
                    let mut note_params: Vec<rusqlite::types::Value> = vec![now.clone().into(), now.clone().into()];
                    for fid in &folder_ids {
                        note_params.push(fid.clone().into());
                    }
                    tx.execute(&notes_sql, rusqlite::params_from_iter(note_params))
                        .map_err(|e| DbError::Internal(e.to_string()))?;

                    let folders_sql = format!(
                        "UPDATE folders SET deleted_at = ?1, updated_at = ?2 WHERE id IN ({placeholders}) AND deleted_at IS NULL"
                    );
                    let mut folder_params: Vec<rusqlite::types::Value> = vec![now.clone().into(), now.clone().into()];
                    for fid in &folder_ids {
                        folder_params.push(fid.clone().into());
                    }
                    tx.execute(&folders_sql, rusqlite::params_from_iter(folder_params))
                        .map_err(|e| DbError::Internal(e.to_string()))?;
                } else {
                    tx.execute(
                        "UPDATE notes SET deleted_at = ?1, updated_at = ?2 WHERE id = ?3 AND deleted_at IS NULL",
                        params![now, now, item.id],
                    )
                    .map_err(|e| DbError::Internal(e.to_string()))?;
                }
            }

            tx.commit().map_err(|e| DbError::Internal(e.to_string()))?;
            get_workspace_data_conn(conn)
        })?;
        self.maybe_auto_sync_exports();
        Ok(ws)
    }

    pub fn add_attachment(
        &self,
        note_id: &str,
        bytes: &[u8],
        filename: &str,
        mime_type: &str,
        width: Option<i64>,
        height: Option<i64>,
    ) -> Result<AttachmentItem, DbError> {
        let (resolved_mime, ext) = resolve_allowed_attachment(filename, mime_type)?;
        if bytes.is_empty() {
            return Err(DbError::BadRequest("Uploaded file is empty.".to_string()));
        }
        if bytes.len() > MAX_ATTACHMENT_BYTES {
            return Err(DbError::BadRequest(
                "File must be 25 MB or smaller.".to_string(),
            ));
        }

        self.with_conn(|conn| {
            let exists: Option<String> = conn
                .query_row(
                    "SELECT id FROM notes WHERE id = ?1 AND deleted_at IS NULL",
                    params![note_id],
                    |row| row.get(0),
                )
                .optional()
                .map_err(|e| DbError::Internal(e.to_string()))?;
            if exists.is_none() {
                return Err(DbError::NotFound("Note not found.".to_string()));
            }
            Ok(())
        })?;

        fs::create_dir_all(&self.uploads_dir)
            .map_err(|e| DbError::Internal(e.to_string()))?;

        let id = Uuid::new_v4().to_string();
        let stored_name = format!("{id}{ext}");
        let file_path = self.uploads_dir.join(&stored_name);

        let fallback_name = format!("attachment{ext}");
        let base_name = Path::new(filename)
            .file_name()
            .and_then(|s| s.to_str())
            .filter(|s| !s.is_empty())
            .unwrap_or(&fallback_name);
        let safe_filename: String = base_name.chars().take(180).collect();
        let now = now_iso();
        let size_bytes = bytes.len() as i64;
        let db_width = if resolved_mime.starts_with("image/") { width } else { None };
        let db_height = if resolved_mime.starts_with("image/") { height } else { None };

        fs::write(&file_path, bytes)
            .map_err(|e| DbError::Internal(format!("Failed to write upload file: {e}")))?;

        let db_res: Result<(), DbError> = self.with_conn(|conn| {
            let tx = conn
                .transaction()
                .map_err(|e| DbError::Internal(e.to_string()))?;
            tx.execute(
                "INSERT INTO attachments (id, note_id, filename, stored_name, mime_type, size_bytes, width, height, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                params![
                    id,
                    note_id,
                    safe_filename,
                    stored_name,
                    resolved_mime,
                    size_bytes,
                    db_width,
                    db_height,
                    now
                ],
            )
            .map_err(|e| DbError::Internal(e.to_string()))?;
            tx.execute(
                "UPDATE notes SET updated_at = ?1 WHERE id = ?2",
                params![now, note_id],
            )
            .map_err(|e| DbError::Internal(e.to_string()))?;
            tx.commit().map_err(|e| DbError::Internal(e.to_string()))?;
            Ok(())
        });

        if let Err(err) = db_res {
            self.unlink_stored_file(&stored_name);
            return Err(err);
        }

        Ok(AttachmentItem {
            id: id.clone(),
            note_id: note_id.to_string(),
            filename: safe_filename,
            mime_type: resolved_mime,
            size_bytes,
            width: db_width,
            height: db_height,
            url: format!("/api/attachments/{id}"),
            created_at: now,
        })
    }

    pub fn get_attachment_with_path(
        &self,
        id: &str,
    ) -> Result<Option<(AttachmentItem, PathBuf)>, DbError> {
        let row = self.with_conn(|conn| {
            conn.query_row(
                "SELECT id, note_id, filename, stored_name, mime_type, size_bytes, width, height, created_at
                 FROM attachments
                 WHERE id = ?1",
                params![id],
                |row| {
                    let att_id: String = row.get(0)?;
                    let stored_name: String = row.get(3)?;
                    let item = AttachmentItem {
                        url: format!("/api/attachments/{att_id}"),
                        id: att_id,
                        note_id: row.get(1)?,
                        filename: row.get(2)?,
                        mime_type: row.get(4)?,
                        size_bytes: row.get(5)?,
                        width: row.get(6)?,
                        height: row.get(7)?,
                        created_at: row.get(8)?,
                    };
                    Ok((item, stored_name))
                },
            )
            .optional()
            .map_err(|e| DbError::Internal(e.to_string()))
        })?;

        let Some((item, stored_name)) = row else {
            return Ok(None);
        };
        let Some(safe_name) = Path::new(&stored_name).file_name() else {
            return Ok(None);
        };
        let full_path = self.uploads_dir.join(safe_name);
        if !full_path.exists() {
            return Ok(None);
        }

        Ok(Some((item, full_path)))
    }

    pub fn delete_attachment(&self, id: &str) -> Result<bool, DbError> {
        let stored_name = self.with_conn(|conn| {
            let row: Option<(String, String)> = conn
                .query_row(
                    "SELECT note_id, stored_name FROM attachments WHERE id = ?1",
                    params![id],
                    |row| Ok((row.get(0)?, row.get(1)?)),
                )
                .optional()
                .map_err(|e| DbError::Internal(e.to_string()))?;

            let Some((note_id, stored_name)) = row else {
                return Ok(None);
            };

            let now = now_iso();
            let tx = conn
                .transaction()
                .map_err(|e| DbError::Internal(e.to_string()))?;
            tx.execute("DELETE FROM attachments WHERE id = ?1", params![id])
                .map_err(|e| DbError::Internal(e.to_string()))?;
            tx.execute(
                "UPDATE notes SET updated_at = ?1 WHERE id = ?2",
                params![now, note_id],
            )
            .map_err(|e| DbError::Internal(e.to_string()))?;
            tx.commit().map_err(|e| DbError::Internal(e.to_string()))?;

            Ok(Some(stored_name))
        })?;

        let Some(name) = stored_name else {
            return Ok(false);
        };
        self.unlink_stored_file(&name);
        Ok(true)
    }

    pub fn shrink_memory(&self) {
        let _ = self.with_conn(|conn| {
            let _ = conn.execute_batch(
                "PRAGMA wal_checkpoint(PASSIVE);
                 PRAGMA shrink_memory;",
            );
            Ok(())
        });
    }

    pub fn prune_orphan_uploads(&self, min_age_secs: u64) -> usize {
        let referenced: HashSet<String> = match self.with_conn(|conn| {
            let mut stmt = conn
                .prepare("SELECT stored_name FROM attachments")
                .map_err(|e| DbError::Internal(e.to_string()))?;
            let rows = stmt
                .query_map([], |row| row.get::<_, String>(0))
                .map_err(|e| DbError::Internal(e.to_string()))?;
            let mut names = HashSet::new();
            for item in rows.flatten() {
                names.insert(item);
            }
            Ok(names)
        }) {
            Ok(set) => set,
            Err(_) => return 0,
        };

        let Ok(entries) = fs::read_dir(&self.uploads_dir) else {
            return 0;
        };
        let now = std::time::SystemTime::now();
        let min_age = std::time::Duration::from_secs(min_age_secs);
        let mut removed = 0;

        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_file() {
                continue;
            }
            let file_name = entry.file_name().to_string_lossy().into_owned();
            if referenced.contains(&file_name) {
                continue;
            }
            if min_age_secs > 0 {
                let stale = entry
                    .metadata()
                    .ok()
                    .and_then(|m| m.modified().ok())
                    .and_then(|mtime| now.duration_since(mtime).ok())
                    .map(|age| age >= min_age)
                    .unwrap_or(false);
                if !stale {
                    continue;
                }
            }
            if fs::remove_file(&path).is_ok() {
                removed += 1;
            }
        }
        removed
    }

    pub fn compact_for_shutdown(&self) {
        let _ = self.with_conn(|conn| {
            let _ = conn.execute_batch(
                "PRAGMA incremental_vacuum;
                 PRAGMA wal_checkpoint(TRUNCATE);
                 PRAGMA shrink_memory;",
            );
            Ok(())
        });
    }

    fn latest_workspace_mtime(&self) -> Option<std::time::SystemTime> {
        let mut latest: Option<std::time::SystemTime> = None;
        let mut consider = |path: &Path| {
            if let Ok(meta) = fs::metadata(path) {
                if let Ok(modified) = meta.modified() {
                    if latest.map(|prev| modified > prev).unwrap_or(true) {
                        latest = Some(modified);
                    }
                }
            }
        };
        consider(&self.db_path);
        let wal_path = PathBuf::from(format!("{}-wal", self.db_path.display()));
        consider(&wal_path);
        if let Ok(entries) = fs::read_dir(&self.uploads_dir) {
            for entry in entries.flatten() {
                let p = entry.path();
                if p.is_file() {
                    consider(&p);
                }
            }
        }
        latest
    }

    pub fn create_backup_zip(&self) -> Result<Vec<u8>, DbError> {
        self.with_conn(|conn| {
            conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);")
                .map_err(|e| DbError::Internal(format!("Failed to checkpoint database: {e}")))?;
            Ok(())
        })?;

        let mut cursor = Cursor::new(Vec::new());
        {
            let mut zip = ZipWriter::new(&mut cursor);
            let deflated_options = SimpleFileOptions::default()
                .compression_method(CompressionMethod::Deflated)
                .unix_permissions(0o644);
            let stored_options = SimpleFileOptions::default()
                .compression_method(CompressionMethod::Stored)
                .unix_permissions(0o644);

            if self.db_path.exists() {
                let db_bytes = fs::read(&self.db_path)
                    .map_err(|e| DbError::Internal(format!("Failed to read notes.db: {e}")))?;
                zip.start_file("notes.db", deflated_options)
                    .map_err(|e| DbError::Internal(e.to_string()))?;
                zip.write_all(&db_bytes)
                    .map_err(|e| DbError::Internal(e.to_string()))?;
            }

            if self.uploads_dir.exists() {
                let entries = fs::read_dir(&self.uploads_dir)
                    .map_err(|e| DbError::Internal(e.to_string()))?;
                for entry in entries.flatten() {
                    let path = entry.path();
                    if path.is_file() {
                        if let Some(name) = path.file_name().and_then(|s| s.to_str()) {
                            let file_bytes = fs::read(&path)
                                .map_err(|e| DbError::Internal(e.to_string()))?;
                            let entry_opts = if is_already_compressed_ext(name) {
                                stored_options
                            } else {
                                deflated_options
                            };
                            zip.start_file(format!("uploads/{name}"), entry_opts)
                                .map_err(|e| DbError::Internal(e.to_string()))?;
                            zip.write_all(&file_bytes)
                                .map_err(|e| DbError::Internal(e.to_string()))?;
                        }
                    }
                }
            }

            zip.finish().map_err(|e| DbError::Internal(e.to_string()))?;
        }

        Ok(cursor.into_inner())
    }

    pub fn restore_backup_zip(&self, bytes: &[u8]) -> Result<WorkspaceData, DbError> {
        if bytes.is_empty() || bytes.len() > MAX_BACKUP_BYTES {
            return Err(DbError::BadRequest(
                "Backup file must be between 1 byte and 50 MB.".to_string(),
            ));
        }

        let temp_dir = std::env::temp_dir().join(format!("notes-restore-{}", Uuid::new_v4()));
        let temp_db_path = temp_dir.join("notes.db");
        let temp_uploads_dir = temp_dir.join("uploads");

        let res = (|| {
            fs::create_dir_all(&temp_uploads_dir)
                .map_err(|e| DbError::Internal(format!("Failed to prepare temp restore dir: {e}")))?;

            let mut archive = ZipArchive::new(Cursor::new(bytes))
                .map_err(|e| DbError::BadRequest(format!("Invalid ZIP archive: {e}")))?;

            let mut found_db = false;
            for i in 0..archive.len() {
                let mut file = archive
                    .by_index(i)
                    .map_err(|e| DbError::BadRequest(format!("Malformed ZIP entry: {e}")))?;
                if file.is_dir() {
                    continue;
                }
                let name = file.name().to_string();
                if name == "notes.db" {
                    let mut buf = Vec::new();
                    file.read_to_end(&mut buf)
                        .map_err(|e| DbError::BadRequest(format!("Could not read notes.db: {e}")))?;
                    fs::write(&temp_db_path, &buf)
                        .map_err(|e| DbError::Internal(e.to_string()))?;
                    found_db = true;
                } else if let Some(rel) = name.strip_prefix("uploads/") {
                    if rel.is_empty()
                        || rel.contains('/')
                        || rel.contains('\\')
                        || rel.contains("..")
                    {
                        continue;
                    }
                    let mut buf = Vec::new();
                    file.read_to_end(&mut buf)
                        .map_err(|e| DbError::BadRequest(format!("Could not read upload entry: {e}")))?;
                    fs::write(temp_uploads_dir.join(rel), &buf)
                        .map_err(|e| DbError::Internal(e.to_string()))?;
                }
            }

            if !found_db || !temp_db_path.exists() {
                return Err(DbError::BadRequest(
                    "Backup archive does not contain notes.db.".to_string(),
                ));
            }

            let db_header = fs::read(&temp_db_path)
                .map_err(|e| DbError::BadRequest(format!("Failed to read extracted database: {e}")))?;
            if db_header.len() < 16 || &db_header[..16] != b"SQLite format 3\0" {
                return Err(DbError::BadRequest(
                    "Backup archive does not contain a valid SQLite database.".to_string(),
                ));
            }

            {
                let test_conn = Connection::open(&temp_db_path)
                    .map_err(|e| DbError::BadRequest(format!("Invalid SQLite backup file: {e}")))?;
                let table_count: i64 = test_conn
                    .query_row(
                        "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name IN ('folders', 'notes')",
                        [],
                        |row| row.get(0),
                    )
                    .map_err(|e| DbError::BadRequest(format!("Unreadable backup schema: {e}")))?;
                if table_count < 2 {
                    return Err(DbError::BadRequest(
                        "Backup database is missing required notes tables.".to_string(),
                    ));
                }
            }

            let mut guard = self
                .conn
                .lock()
                .map_err(|_| DbError::Internal("Database lock poisoned.".to_string()))?;

            if let Some(old_conn) = guard.take() {
                let _ = old_conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);");
                drop(old_conn);
            }

            let replace_result: Result<(), DbError> = (|| {
                fs::create_dir_all(&self.data_dir)
                    .map_err(|e| DbError::Internal(e.to_string()))?;
                fs::create_dir_all(&self.uploads_dir)
                    .map_err(|e| DbError::Internal(e.to_string()))?;

                for suffix in ["-wal", "-shm"] {
                    let wal_path = PathBuf::from(format!("{}{}", self.db_path.display(), suffix));
                    if wal_path.exists() {
                        let _ = fs::remove_file(wal_path);
                    }
                }

                fs::copy(&temp_db_path, &self.db_path)
                    .map_err(|e| DbError::Internal(format!("Failed to write restored database: {e}")))?;

                if let Ok(existing) = fs::read_dir(&self.uploads_dir) {
                    for entry in existing.flatten() {
                        let p = entry.path();
                        if p.is_dir() {
                            let _ = fs::remove_dir_all(p);
                        } else {
                            let _ = fs::remove_file(p);
                        }
                    }
                }

                if let Ok(restored_files) = fs::read_dir(&temp_uploads_dir) {
                    for entry in restored_files.flatten() {
                        let p = entry.path();
                        if p.is_file() {
                            if let Some(name) = p.file_name() {
                                fs::copy(&p, self.uploads_dir.join(name))
                                    .map_err(|e| DbError::Internal(e.to_string()))?;
                            }
                        }
                    }
                }
                Ok(())
            })();

            let mut reopened = Connection::open(&self.db_path)
                .map_err(|e| DbError::Internal(format!("Failed to reopen SQLite database: {e}")))?;
            initialize_schema(&mut reopened)?;
            let workspace = get_workspace_data_conn(&mut reopened)?;
            *guard = Some(reopened);

            replace_result?;
            Ok(workspace)
        })();

        let _ = fs::remove_dir_all(&temp_dir);
        res
    }

    pub fn list_auto_backups(&self) -> Result<Vec<AutoBackupItem>, DbError> {
        fs::create_dir_all(&self.backups_dir).map_err(|e| DbError::Internal(e.to_string()))?;
        let entries =
            fs::read_dir(&self.backups_dir).map_err(|e| DbError::Internal(e.to_string()))?;
        let mut items: Vec<(std::time::SystemTime, AutoBackupItem)> = Vec::new();
        for entry in entries.flatten() {
            let file_name = entry.file_name().to_string_lossy().to_string();
            if !is_valid_auto_backup_name(&file_name) {
                continue;
            }
            let Ok(meta) = entry.metadata() else {
                continue;
            };
            if !meta.is_file() {
                continue;
            }
            let modified = meta.modified().unwrap_or(std::time::SystemTime::UNIX_EPOCH);
            let created_at =
                chrono::DateTime::<Utc>::from(modified).to_rfc3339_opts(chrono::SecondsFormat::Millis, true);
            items.push((
                modified,
                AutoBackupItem {
                    filename: file_name,
                    size_bytes: meta.len(),
                    created_at,
                },
            ));
        }
        items.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| b.1.filename.cmp(&a.1.filename)));
        Ok(items.into_iter().map(|(_, item)| item).collect())
    }

    pub fn create_auto_backup(&self) -> Result<Vec<AutoBackupItem>, DbError> {
        fs::create_dir_all(&self.backups_dir).map_err(|e| DbError::Internal(e.to_string()))?;
        let zip_bytes = self.create_backup_zip()?;
        let base_stamp = Utc::now().format("%Y%m%d-%H%M%S").to_string();
        let mut candidate = format!("auto-{base_stamp}.zip");
        let mut target = self.backups_dir.join(&candidate);
        let mut suffix = 1usize;
        while target.exists() {
            candidate = format!("auto-{base_stamp}-{suffix}.zip");
            target = self.backups_dir.join(&candidate);
            suffix += 1;
        }
        fs::write(&target, &zip_bytes).map_err(|e| DbError::Internal(e.to_string()))?;

        // Prune oldest auto backups beyond MAX_AUTO_BACKUPS
        let all = self.list_auto_backups()?;
        for stale in all.into_iter().skip(MAX_AUTO_BACKUPS) {
            let _ = fs::remove_file(self.backups_dir.join(stale.filename));
        }

        self.list_auto_backups()
    }

    pub fn merge_sync_zip(&self, bytes: &[u8]) -> Result<SyncMergeStats, DbError> {
        const MAX_SYNC_ZIP_BYTES: usize = 55 * 1024 * 1024;
        const MAX_SYNC_ENTRIES: usize = 4096;
        const MAX_SYNC_ENTRY_BYTES: u64 = 55 * 1024 * 1024;
        const MAX_SYNC_TOTAL_BYTES: u64 = 120 * 1024 * 1024;

        fn is_safe_upload_filename(rel: &str) -> bool {
            if rel.is_empty()
                || rel.contains('/')
                || rel.contains('\\')
                || rel.contains(':')
                || rel.contains('\0')
                || rel == "."
                || rel == ".."
            {
                return false;
            }
            let mut comps = Path::new(rel).components();
            matches!(comps.next(), Some(std::path::Component::Normal(_))) && comps.next().is_none()
        }

        fn is_newer_rfc3339(remote: &str, local: &str) -> bool {
            match (
                chrono::DateTime::parse_from_rfc3339(remote),
                chrono::DateTime::parse_from_rfc3339(local),
            ) {
                (Ok(r), Ok(l)) => r > l,
                _ => false,
            }
        }

        if bytes.is_empty() || bytes.len() > MAX_SYNC_ZIP_BYTES {
            return Err(DbError::BadRequest(
                "Sync archive must be between 1 byte and 55 MB.".to_string(),
            ));
        }

        let temp_dir = std::env::temp_dir().join(format!("notes-sync-{}", Uuid::new_v4()));
        let temp_db_path = temp_dir.join("notes.db");
        let temp_uploads_dir = temp_dir.join("uploads");

        let res = (|| {
            fs::create_dir_all(&temp_uploads_dir).map_err(|e| {
                DbError::Internal(format!("Failed to prepare temp sync dir: {e}"))
            })?;

            let mut archive = ZipArchive::new(Cursor::new(bytes))
                .map_err(|e| DbError::BadRequest(format!("Invalid sync ZIP archive: {e}")))?;

            if archive.len() > MAX_SYNC_ENTRIES {
                return Err(DbError::BadRequest(
                    "Sync archive contains too many entries.".to_string(),
                ));
            }

            let mut found_db = false;
            let mut total_extracted: u64 = 0;
            for i in 0..archive.len() {
                let file = archive
                    .by_index(i)
                    .map_err(|e| DbError::BadRequest(format!("Malformed ZIP entry: {e}")))?;
                if file.is_dir() {
                    continue;
                }
                let Some(enclosed) = file.enclosed_name().map(|p| p.to_path_buf()) else {
                    return Err(DbError::BadRequest(
                        "Sync archive contains an unsafe file path.".to_string(),
                    ));
                };
                let name = enclosed.to_string_lossy().replace('\\', "/");
                if name == "notes.db" {
                    let mut buf = Vec::new();
                    let remaining = MAX_SYNC_TOTAL_BYTES.saturating_sub(total_extracted);
                    let cap = MAX_SYNC_ENTRY_BYTES.min(remaining);
                    file.take(cap.saturating_add(1))
                        .read_to_end(&mut buf)
                        .map_err(|e| DbError::BadRequest(format!("Could not read notes.db: {e}")))?;
                    if (buf.len() as u64) > cap {
                        return Err(DbError::BadRequest(
                            "Sync database exceeds maximum allowed uncompressed size.".to_string(),
                        ));
                    }
                    total_extracted = total_extracted.saturating_add(buf.len() as u64);
                    fs::write(&temp_db_path, &buf)
                        .map_err(|e| DbError::Internal(e.to_string()))?;
                    found_db = true;
                } else if let Some(rel) = name.strip_prefix("uploads/") {
                    if !is_safe_upload_filename(rel) {
                        return Err(DbError::BadRequest(
                            "Sync archive contains an invalid upload filename.".to_string(),
                        ));
                    }
                    let mut buf = Vec::new();
                    let remaining = MAX_SYNC_TOTAL_BYTES.saturating_sub(total_extracted);
                    let cap = MAX_SYNC_ENTRY_BYTES.min(remaining);
                    file.take(cap.saturating_add(1))
                        .read_to_end(&mut buf)
                        .map_err(|e| {
                            DbError::BadRequest(format!("Could not read upload entry: {e}"))
                        })?;
                    if (buf.len() as u64) > cap {
                        return Err(DbError::BadRequest(
                            "Sync upload exceeds maximum allowed uncompressed size.".to_string(),
                        ));
                    }
                    total_extracted = total_extracted.saturating_add(buf.len() as u64);
                    fs::write(temp_uploads_dir.join(rel), &buf)
                        .map_err(|e| DbError::Internal(e.to_string()))?;
                }
            }

            if !found_db || !temp_db_path.exists() {
                return Err(DbError::BadRequest(
                    "Sync archive does not contain notes.db.".to_string(),
                ));
            }

            let mut db_header = [0u8; 16];
            {
                let mut f = fs::File::open(&temp_db_path).map_err(|e| {
                    DbError::BadRequest(format!("Failed to open extracted database: {e}"))
                })?;
                if f.read_exact(&mut db_header).is_err() || &db_header != b"SQLite format 3\0" {
                    return Err(DbError::BadRequest(
                        "Sync archive does not contain a valid SQLite database.".to_string(),
                    ));
                }
            }

            let src_conn = Connection::open(&temp_db_path)
                .map_err(|e| DbError::BadRequest(format!("Invalid SQLite sync file: {e}")))?;
            let table_count: i64 = src_conn
                .query_row(
                    "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name IN ('folders', 'notes')",
                    [],
                    |row| row.get(0),
                )
                .map_err(|e| DbError::BadRequest(format!("Unreadable sync schema: {e}")))?;
            if table_count < 2 {
                return Err(DbError::BadRequest(
                    "Sync database is missing required notes tables.".to_string(),
                ));
            }

            let stats = self.with_conn(|dst_conn| {
                let mut imported_folders = 0usize;
                let mut imported_notes = 0usize;
                let mut updated_notes = 0usize;
                let mut imported_tasks = 0usize;
                let mut imported_attachments = 0usize;

                dst_conn
                    .execute_batch("PRAGMA foreign_keys = OFF; BEGIN IMMEDIATE;")
                    .map_err(|e| DbError::Internal(e.to_string()))?;

                let merge_res: Result<(), DbError> = (|| {
                    // 1. Folders
                    {
                        let mut stmt = src_conn
                            .prepare(
                                "SELECT id, name, parent_id, tab_color, cover_stamp, lock_hash, deleted_at, created_at, updated_at FROM folders",
                            )
                            .map_err(|e| DbError::Internal(e.to_string()))?;
                        let rows = stmt
                            .query_map([], |row| {
                                Ok((
                                    row.get::<_, String>(0)?,
                                    row.get::<_, String>(1)?,
                                    row.get::<_, Option<String>>(2)?,
                                    row.get::<_, String>(3)?,
                                    row.get::<_, Option<String>>(4)?,
                                    row.get::<_, Option<String>>(5)?,
                                    row.get::<_, Option<String>>(6)?,
                                    row.get::<_, String>(7)?,
                                    row.get::<_, String>(8)?,
                                ))
                            })
                            .map_err(|e| DbError::Internal(e.to_string()))?;

                        for row in rows.flatten() {
                            let (id, name, parent_id, tab_color, cover_stamp, lock_hash, deleted_at, created_at, updated_at) = row;
                            let existing_upd: Option<String> = dst_conn
                                .query_row(
                                    "SELECT updated_at FROM folders WHERE id = ?1",
                                    params![id],
                                    |r| r.get(0),
                                )
                                .optional()
                                .map_err(|e| DbError::Internal(e.to_string()))?;

                            match existing_upd {
                                None => {
                                    dst_conn
                                        .execute(
                                            "INSERT INTO folders (id, name, parent_id, tab_color, cover_stamp, lock_hash, deleted_at, created_at, updated_at)
                                             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                                            params![id, name, parent_id, tab_color, cover_stamp, lock_hash, deleted_at, created_at, updated_at],
                                        )
                                        .map_err(|e| DbError::Internal(e.to_string()))?;
                                    imported_folders += 1;
                                }
                                Some(cur_upd) if is_newer_rfc3339(&updated_at, &cur_upd) => {
                                    dst_conn
                                        .execute(
                                            "UPDATE folders SET name = ?2, parent_id = ?3, tab_color = ?4, cover_stamp = ?5, lock_hash = ?6, deleted_at = ?7, updated_at = ?8 WHERE id = ?1",
                                            params![id, name, parent_id, tab_color, cover_stamp, lock_hash, deleted_at, updated_at],
                                        )
                                        .map_err(|e| DbError::Internal(e.to_string()))?;
                                }
                                _ => {}
                            }
                        }
                    }

                    // 2. Notes
                    {
                        let mut stmt = src_conn
                            .prepare(
                                "SELECT id, title, content, folder_id, is_favorite, is_pinned, tags, scheduled_date, cover_stamp, lock_hash, deleted_at, created_at, updated_at FROM notes",
                            )
                            .map_err(|e| DbError::Internal(e.to_string()))?;
                        let rows = stmt
                            .query_map([], |row| {
                                Ok((
                                    row.get::<_, String>(0)?,
                                    row.get::<_, String>(1)?,
                                    row.get::<_, String>(2)?,
                                    row.get::<_, Option<String>>(3)?,
                                    row.get::<_, i64>(4)?,
                                    row.get::<_, i64>(5)?,
                                    row.get::<_, String>(6)?,
                                    row.get::<_, Option<String>>(7)?,
                                    row.get::<_, Option<String>>(8)?,
                                    row.get::<_, Option<String>>(9)?,
                                    row.get::<_, Option<String>>(10)?,
                                    row.get::<_, String>(11)?,
                                    row.get::<_, String>(12)?,
                                ))
                            })
                            .map_err(|e| DbError::Internal(e.to_string()))?;

                        for row in rows.flatten() {
                            let (id, title, content, folder_id, is_fav, is_pin, tags, sched, cover, lock_h, del_at, created_at, updated_at) = row;
                            let existing_upd: Option<String> = dst_conn
                                .query_row(
                                    "SELECT updated_at FROM notes WHERE id = ?1",
                                    params![id],
                                    |r| r.get(0),
                                )
                                .optional()
                                .map_err(|e| DbError::Internal(e.to_string()))?;

                            match existing_upd {
                                None => {
                                    dst_conn
                                        .execute(
                                            "INSERT INTO notes (id, title, content, folder_id, is_favorite, is_pinned, tags, scheduled_date, cover_stamp, lock_hash, deleted_at, created_at, updated_at)
                                             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
                                            params![id, title, content, folder_id, is_fav, is_pin, tags, sched, cover, lock_h, del_at, created_at, updated_at],
                                        )
                                        .map_err(|e| DbError::Internal(e.to_string()))?;
                                    imported_notes += 1;
                                }
                                Some(cur_upd) if is_newer_rfc3339(&updated_at, &cur_upd) => {
                                    dst_conn
                                        .execute(
                                            "UPDATE notes SET title = ?2, content = ?3, folder_id = ?4, is_favorite = ?5, is_pinned = ?6, tags = ?7, scheduled_date = ?8, cover_stamp = ?9, lock_hash = ?10, deleted_at = ?11, updated_at = ?12 WHERE id = ?1",
                                            params![id, title, content, folder_id, is_fav, is_pin, tags, sched, cover, lock_h, del_at, updated_at],
                                        )
                                        .map_err(|e| DbError::Internal(e.to_string()))?;
                                    updated_notes += 1;
                                }
                                _ => {}
                            }
                        }
                    }

                    // 3. Calendar Tasks
                    if let Ok(mut stmt) = src_conn.prepare(
                        "SELECT id, title, due_date, category, completed, note_id, recurrence, completed_dates, created_at, updated_at FROM calendar_tasks",
                    ) {
                        if let Ok(rows) = stmt.query_map([], |row| {
                            Ok((
                                row.get::<_, String>(0)?,
                                row.get::<_, String>(1)?,
                                row.get::<_, String>(2)?,
                                row.get::<_, String>(3)?,
                                row.get::<_, i64>(4)?,
                                row.get::<_, Option<String>>(5)?,
                                row.get::<_, String>(6)?,
                                row.get::<_, String>(7)?,
                                row.get::<_, String>(8)?,
                                row.get::<_, String>(9)?,
                            ))
                        }) {
                            for row in rows.flatten() {
                                let (id, title, due_date, category, completed, note_id, recurrence, completed_dates, created_at, updated_at) = row;
                                let existing_upd: Option<String> = dst_conn
                                    .query_row(
                                        "SELECT updated_at FROM calendar_tasks WHERE id = ?1",
                                        params![id],
                                        |r| r.get(0),
                                    )
                                    .optional()
                                    .map_err(|e| DbError::Internal(e.to_string()))?;
                                match existing_upd {
                                    None => {
                                        let changed = dst_conn
                                            .execute(
                                                "INSERT INTO calendar_tasks (id, title, due_date, category, completed, note_id, recurrence, completed_dates, created_at, updated_at)
                                                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
                                                params![id, title, due_date, category, completed, note_id, recurrence, completed_dates, created_at, updated_at],
                                            )
                                            .map_err(|e| DbError::Internal(e.to_string()))?;
                                        imported_tasks += changed;
                                    }
                                    Some(cur_upd) if is_newer_rfc3339(&updated_at, &cur_upd) => {
                                        dst_conn
                                            .execute(
                                                "UPDATE calendar_tasks SET title = ?2, due_date = ?3, category = ?4, completed = ?5, note_id = ?6, recurrence = ?7, completed_dates = ?8, updated_at = ?9 WHERE id = ?1",
                                                params![id, title, due_date, category, completed, note_id, recurrence, completed_dates, updated_at],
                                            )
                                            .map_err(|e| DbError::Internal(e.to_string()))?;
                                    }
                                    _ => {}
                                }
                            }
                        }
                    }

                    // 4. Attachments & Focus Sessions
                    if let Ok(mut stmt) = src_conn.prepare(
                        "SELECT id, note_id, filename, stored_name, mime_type, size_bytes, width, height, created_at FROM attachments",
                    ) {
                        if let Ok(rows) = stmt.query_map([], |row| {
                            Ok((
                                row.get::<_, String>(0)?,
                                row.get::<_, String>(1)?,
                                row.get::<_, String>(2)?,
                                row.get::<_, String>(3)?,
                                row.get::<_, String>(4)?,
                                row.get::<_, i64>(5)?,
                                row.get::<_, Option<i64>>(6)?,
                                row.get::<_, Option<i64>>(7)?,
                                row.get::<_, String>(8)?,
                            ))
                        }) {
                            for row in rows.flatten() {
                                let (id, note_id, filename, stored_name, mime_type, size_bytes, width, height, created_at) = row;
                                if !is_safe_upload_filename(&stored_name) {
                                    continue;
                                }
                                let changed = dst_conn
                                    .execute(
                                        "INSERT OR IGNORE INTO attachments (id, note_id, filename, stored_name, mime_type, size_bytes, width, height, created_at)
                                         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9 WHERE EXISTS (SELECT 1 FROM notes WHERE id = ?2)",
                                        params![id, note_id, filename, stored_name, mime_type, size_bytes, width, height, created_at],
                                    )
                                    .map_err(|e| DbError::Internal(e.to_string()))?;
                                imported_attachments += changed;
                            }
                        }
                    }

                    if let Ok(mut stmt) = src_conn.prepare(
                        "SELECT id, date_key, duration_minutes, completed_at FROM focus_sessions",
                    ) {
                        if let Ok(rows) = stmt.query_map([], |row| {
                            Ok((
                                row.get::<_, String>(0)?,
                                row.get::<_, String>(1)?,
                                row.get::<_, i64>(2)?,
                                row.get::<_, String>(3)?,
                            ))
                        }) {
                            for row in rows.flatten() {
                                let (id, date_key, dur, completed_at) = row;
                                dst_conn
                                    .execute(
                                        "INSERT OR IGNORE INTO focus_sessions (id, date_key, duration_minutes, completed_at) VALUES (?1, ?2, ?3, ?4)",
                                        params![id, date_key, dur, completed_at],
                                    )
                                    .map_err(|e| DbError::Internal(e.to_string()))?;
                            }
                        }
                    }

                    // Clean orphaned foreign keys and break any folder parent_id cycles
                    dst_conn
                        .execute_batch(
                            "UPDATE folders SET parent_id = NULL WHERE parent_id IS NOT NULL AND parent_id NOT IN (SELECT id FROM folders);
                             UPDATE folders SET parent_id = NULL WHERE parent_id = id;
                             UPDATE notes SET folder_id = NULL WHERE folder_id IS NOT NULL AND folder_id NOT IN (SELECT id FROM folders);",
                        )
                        .map_err(|e| DbError::Internal(e.to_string()))?;

                    let mut parent_map: HashMap<String, Option<String>> = HashMap::new();
                    {
                        let mut stmt = dst_conn
                            .prepare("SELECT id, parent_id FROM folders")
                            .map_err(|e| DbError::Internal(e.to_string()))?;
                        let rows = stmt
                            .query_map([], |row| Ok((row.get::<_, String>(0)?, row.get::<_, Option<String>>(1)?)))
                            .map_err(|e| DbError::Internal(e.to_string()))?;
                        for (fid, pid) in rows.flatten() {
                            parent_map.insert(fid, pid);
                        }
                    }
                    let mut cycle_breakers: Vec<String> = Vec::new();
                    for fid in parent_map.keys() {
                        let mut seen = HashSet::new();
                        let mut cur = Some(fid.clone());
                        while let Some(node) = cur {
                            if !seen.insert(node.clone()) {
                                cycle_breakers.push(fid.clone());
                                break;
                            }
                            cur = parent_map.get(&node).and_then(|p| p.clone());
                        }
                    }
                    for fid in cycle_breakers {
                        let _ = dst_conn.execute(
                            "UPDATE folders SET parent_id = NULL WHERE id = ?1",
                            params![fid],
                        );
                    }

                    Ok(())
                })();

                if let Err(err) = merge_res {
                    let _ = dst_conn.execute_batch("ROLLBACK;");
                    let _ = dst_conn.execute_batch("PRAGMA foreign_keys = ON;");
                    return Err(err);
                }

                let commit_res = dst_conn.execute_batch("COMMIT;");
                let _ = dst_conn.execute_batch("PRAGMA foreign_keys = ON;");
                commit_res.map_err(|e| DbError::Internal(e.to_string()))?;

                let workspace = get_workspace_data_conn(dst_conn)?;
                Ok(SyncMergeStats {
                    imported_folders,
                    imported_notes,
                    updated_notes,
                    imported_tasks,
                    imported_attachments,
                    workspace,
                })
            })?;

            // Copy upload blobs only after DB merge has committed successfully
            fs::create_dir_all(&self.uploads_dir)
                .map_err(|e| DbError::Internal(e.to_string()))?;
            if let Ok(incoming_files) = fs::read_dir(&temp_uploads_dir) {
                for entry in incoming_files.flatten() {
                    let p = entry.path();
                    if p.is_file() {
                        if let Some(name) = p.file_name().and_then(|n| n.to_str()) {
                            if is_safe_upload_filename(name) {
                                let dest = self.uploads_dir.join(name);
                                if !dest.exists() {
                                    let _ = fs::copy(&p, &dest);
                                }
                            }
                        }
                    }
                }
            }

            Ok(stats)
        })();

        let _ = fs::remove_dir_all(&temp_dir);
        res
    }

    pub fn ensure_auto_backup(&self, min_interval_minutes: i64) -> Result<Vec<AutoBackupItem>, DbError> {
        let existing = self.list_auto_backups()?;
        if let Some(latest) = existing.first() {
            if let Ok(parsed) = chrono::DateTime::parse_from_rfc3339(&latest.created_at) {
                let latest_utc = parsed.with_timezone(&Utc);
                let elapsed = Utc::now().signed_duration_since(latest_utc);
                if elapsed < Duration::minutes(min_interval_minutes.max(1)) {
                    return Ok(existing);
                }
                if let Some(ws_mtime) = self.latest_workspace_mtime() {
                    let ws_utc = chrono::DateTime::<Utc>::from(ws_mtime);
                    if ws_utc <= latest_utc {
                        return Ok(existing);
                    }
                }
            }
        }
        self.create_auto_backup()
    }

    pub fn restore_auto_backup(&self, name: &str) -> Result<WorkspaceData, DbError> {
        if !is_valid_auto_backup_name(name) {
            return Err(DbError::BadRequest("Invalid auto-backup filename.".to_string()));
        }
        let target = self.backups_dir.join(name);
        if !target.exists() {
            return Err(DbError::NotFound("Auto-backup file not found.".to_string()));
        }
        let bytes = fs::read(&target).map_err(|e| DbError::Internal(e.to_string()))?;
        self.restore_backup_zip(&bytes)
    }

    pub fn create_calendar_task(
        &self,
        title: &str,
        due_date: &str,
        category: Option<&str>,
        note_id: Option<&str>,
        recurrence: Option<&str>,
    ) -> Result<CalendarTaskItem, DbError> {
        let trimmed = title.trim();
        if trimmed.is_empty() {
            return Err(DbError::BadRequest(
                "Task description cannot be empty.".to_string(),
            ));
        }
        if trimmed.chars().count() > 240 {
            return Err(DbError::BadRequest(
                "Task description must be 240 characters or fewer.".to_string(),
            ));
        }
        let next_due_date = normalize_scheduled_date(Some(due_date))?
            .ok_or_else(|| DbError::BadRequest("Valid task date (YYYY-MM-DD) is required.".to_string()))?;
        let next_category = normalize_task_category(category.unwrap_or("important"))?;
        let next_recurrence = normalize_task_recurrence(recurrence)?;
        let next_note_id = note_id
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty());
        let id = Uuid::new_v4().to_string();
        let now = now_iso();

        self.with_conn(|conn| {
            if let Some(ref nid) = next_note_id {
                let exists: Option<String> = conn
                    .query_row(
                        "SELECT id FROM notes WHERE id = ?1 AND deleted_at IS NULL",
                        params![nid],
                        |row| row.get(0),
                    )
                    .optional()
                    .map_err(|e| DbError::Internal(e.to_string()))?;
                if exists.is_none() {
                    return Err(DbError::BadRequest(
                        "Linked note does not exist.".to_string(),
                    ));
                }
            }

            conn.execute(
                "INSERT INTO calendar_tasks (id, title, due_date, category, completed, note_id, recurrence, completed_dates, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, 0, ?5, ?6, '[]', ?7, ?8)",
                params![
                    id,
                    trimmed,
                    next_due_date,
                    next_category,
                    next_note_id,
                    next_recurrence,
                    now,
                    now
                ],
            )
            .map_err(|e| DbError::Internal(e.to_string()))?;

            Ok(CalendarTaskItem {
                id,
                title: trimmed.to_string(),
                due_date: next_due_date,
                category: next_category,
                completed: false,
                note_id: next_note_id,
                recurrence: next_recurrence,
                completed_dates: Vec::new(),
                created_at: now.clone(),
                updated_at: now,
            })
        })
    }

    pub fn update_calendar_task(
        &self,
        id: &str,
        title: Option<&str>,
        due_date: Option<&str>,
        category: Option<&str>,
        completed: Option<bool>,
        note_id: Option<Option<&str>>,
        recurrence: Option<&str>,
        toggle_completed_date: Option<(&str, bool)>,
    ) -> Result<Option<CalendarTaskItem>, DbError> {
        self.with_conn(|conn| {
            let existing: Option<CalendarTaskItem> = conn
                .query_row(
                    "SELECT id, title, due_date, category, completed, note_id, recurrence, completed_dates, created_at, updated_at
                     FROM calendar_tasks WHERE id = ?1",
                    params![id],
                    |row| {
                        let done: i64 = row.get(4)?;
                        let rec_raw: Option<String> = row.get(6)?;
                        let dates_raw: Option<String> = row.get(7)?;
                        Ok(CalendarTaskItem {
                            id: row.get(0)?,
                            title: row.get(1)?,
                            due_date: row.get(2)?,
                            category: row.get(3)?,
                            completed: done != 0,
                            note_id: row.get(5)?,
                            recurrence: rec_raw.unwrap_or_else(|| "none".to_string()),
                            completed_dates: parse_completed_dates_json(dates_raw),
                            created_at: row.get(8)?,
                            updated_at: row.get(9)?,
                        })
                    },
                )
                .optional()
                .map_err(|e| DbError::Internal(e.to_string()))?;

            let Some(cur) = existing else {
                return Ok(None);
            };

            let next_title = match title {
                Some(raw) => {
                    let t = raw.trim();
                    if t.is_empty() {
                        return Err(DbError::BadRequest(
                            "Task description cannot be empty.".to_string(),
                        ));
                    }
                    if t.chars().count() > 240 {
                        return Err(DbError::BadRequest(
                            "Task description must be 240 characters or fewer.".to_string(),
                        ));
                    }
                    t.to_string()
                }
                None => cur.title.clone(),
            };

            let next_due_date = match due_date {
                Some(raw) => normalize_scheduled_date(Some(raw))?
                    .ok_or_else(|| DbError::BadRequest("Valid task date (YYYY-MM-DD) is required.".to_string()))?,
                None => cur.due_date.clone(),
            };

            let next_category = match category {
                Some(raw) => normalize_task_category(raw)?,
                None => cur.category.clone(),
            };
            let next_note_id = match note_id {
                Some(Some(nid)) => {
                    let trimmed_nid = nid.trim();
                    if trimmed_nid.is_empty() {
                        None
                    } else {
                        let exists: Option<String> = conn
                            .query_row(
                                "SELECT id FROM notes WHERE id = ?1 AND deleted_at IS NULL",
                                params![trimmed_nid],
                                |row| row.get(0),
                            )
                            .optional()
                            .map_err(|e| DbError::Internal(e.to_string()))?;
                        if exists.is_none() {
                            return Err(DbError::BadRequest(
                                "Linked note does not exist.".to_string(),
                            ));
                        }
                        Some(trimmed_nid.to_string())
                    }
                }
                Some(None) => None,
                None => cur.note_id.clone(),
            };
            let next_recurrence = match recurrence {
                Some(raw) => normalize_task_recurrence(Some(raw))?,
                None => cur.recurrence.clone(),
            };

            let mut next_completed_dates = cur.completed_dates.clone();
            let mut next_completed = completed.unwrap_or(cur.completed);
            if let Some((occ_date_raw, occ_done)) = toggle_completed_date {
                let occ_date = normalize_scheduled_date(Some(occ_date_raw))?
                    .ok_or_else(|| DbError::BadRequest("Valid occurrence date is required.".to_string()))?;
                let mut set: HashSet<String> = next_completed_dates.into_iter().collect();
                if occ_done {
                    set.insert(occ_date);
                } else {
                    set.remove(&occ_date);
                }
                let mut sorted: Vec<String> = set.into_iter().collect();
                sorted.sort();
                next_completed_dates = sorted;
                if next_recurrence == "none" {
                    next_completed = occ_done;
                }
            } else if next_recurrence == "none" && completed.is_some() {
                next_completed_dates.clear();
            }

            let done_int = if next_completed { 1 } else { 0 };
            let completed_dates_json = serde_json::to_string(&next_completed_dates)
                .map_err(|e| DbError::Internal(e.to_string()))?;
            let now = now_iso();

            conn.execute(
                "UPDATE calendar_tasks
                 SET title = ?1, due_date = ?2, category = ?3, completed = ?4, note_id = ?5, recurrence = ?6, completed_dates = ?7, updated_at = ?8
                 WHERE id = ?9",
                params![
                    next_title,
                    next_due_date,
                    next_category,
                    done_int,
                    next_note_id,
                    next_recurrence,
                    completed_dates_json,
                    now,
                    id
                ],
            )
            .map_err(|e| DbError::Internal(e.to_string()))?;

            Ok(Some(CalendarTaskItem {
                id: cur.id,
                title: next_title,
                due_date: next_due_date,
                category: next_category,
                completed: next_completed,
                note_id: next_note_id,
                recurrence: next_recurrence,
                completed_dates: next_completed_dates,
                created_at: cur.created_at,
                updated_at: now,
            }))
        })
    }

    pub fn delete_calendar_task(&self, id: &str) -> Result<bool, DbError> {
        self.with_conn(|conn| {
            let changed = conn
                .execute("DELETE FROM calendar_tasks WHERE id = ?1", params![id])
                .map_err(|e| DbError::Internal(e.to_string()))?;
            Ok(changed > 0)
        })
    }

    pub fn exports_dir(&self) -> PathBuf {
        self.data_dir
            .parent()
            .filter(|p| !p.as_os_str().is_empty())
            .map(|p| p.join("exports"))
            .unwrap_or_else(|| self.data_dir.join("exports"))
    }

    pub fn export_note_to_app_folder(
        &self,
        note_id: &str,
    ) -> Result<Option<(PathBuf, String)>, DbError> {
        let Some(note) = self.get_note_by_id(note_id)? else {
            return Ok(None);
        };
        let workspace = self.get_workspace_data()?;
        let mut folder_map: HashMap<String, (String, Option<String>)> = HashMap::new();
        for f in &workspace.folders {
            folder_map.insert(f.id.clone(), (f.name.clone(), f.parent_id.clone()));
        }

        let segments = resolve_folder_segments(note.folder_id.as_deref(), &folder_map);
        let mut target_dir = self.exports_dir();
        for seg in &segments {
            target_dir.push(seg);
        }
        fs::create_dir_all(&target_dir).map_err(|e| DbError::Internal(e.to_string()))?;

        let clean_title = if note.title.trim().is_empty() {
            "Untitled Note"
        } else {
            note.title.trim()
        };
        let file_base = sanitize_export_segment(clean_title, "note");
        let full_path = target_dir.join(format!("{file_base}.md"));
        let markdown = format!("# {clean_title}\n\n{}", note.content);
        fs::write(&full_path, markdown.as_bytes())
            .map_err(|e| DbError::Internal(e.to_string()))?;

        let mut rel_parts = vec!["exports".to_string()];
        rel_parts.extend(segments);
        rel_parts.push(format!("{file_base}.md"));
        let relative_path = rel_parts.join("/");

        Ok(Some((full_path, relative_path)))
    }

    pub fn manage_folder_lock(
        &self,
        folder_id: &str,
        action: &str,
        passcode: Option<&str>,
        current_passcode: Option<&str>,
    ) -> Result<Option<LockActionResult>, DbError> {
        self.manage_entity_lock("folders", "Folder", folder_id, action, passcode, current_passcode)
    }

    pub fn manage_note_lock(
        &self,
        note_id: &str,
        action: &str,
        passcode: Option<&str>,
        current_passcode: Option<&str>,
    ) -> Result<Option<LockActionResult>, DbError> {
        self.manage_entity_lock("notes", "Note", note_id, action, passcode, current_passcode)
    }

    fn manage_entity_lock(
        &self,
        table: &str,
        entity_label: &str,
        id: &str,
        action: &str,
        passcode: Option<&str>,
        current_passcode: Option<&str>,
    ) -> Result<Option<LockActionResult>, DbError> {
        let mut should_sync = false;
        let result = self.with_conn(|conn| {
            let select_sql =
                format!("SELECT lock_hash FROM {table} WHERE id = ?1 AND deleted_at IS NULL");
            let row: Option<Option<String>> = conn
                .query_row(&select_sql, params![id], |r| r.get(0))
                .optional()
                .map_err(|e| DbError::Internal(e.to_string()))?;

            let Some(lock_hash_opt) = row else {
                return Ok(None);
            };
            let now = now_iso();

            match action {
                "set" => {
                    if lock_hash_opt.is_some() {
                        return Err(DbError::BadRequest(format!(
                            "{entity_label} already has a passcode."
                        )));
                    }
                    let next_hash = lock::hash_passcode(passcode.unwrap_or(""))
                        .map_err(DbError::BadRequest)?;
                    let update_sql =
                        format!("UPDATE {table} SET lock_hash = ?1, updated_at = ?2 WHERE id = ?3");
                    conn.execute(&update_sql, params![next_hash, now, id])
                        .map_err(|e| DbError::Internal(e.to_string()))?;
                    should_sync = true;
                    Ok(Some(LockActionResult {
                        is_locked: true,
                        unlocked: None,
                    }))
                }
                "change" => {
                    let Some(existing_hash) = lock_hash_opt else {
                        return Err(DbError::BadRequest(format!(
                            "{entity_label} is not locked."
                        )));
                    };
                    if !lock::verify_passcode(current_passcode.unwrap_or(""), &existing_hash) {
                        return Err(DbError::Forbidden(
                            "Current passcode is incorrect.".to_string(),
                        ));
                    }
                    let next_hash = lock::hash_passcode(passcode.unwrap_or(""))
                        .map_err(DbError::BadRequest)?;
                    let update_sql =
                        format!("UPDATE {table} SET lock_hash = ?1, updated_at = ?2 WHERE id = ?3");
                    conn.execute(&update_sql, params![next_hash, now, id])
                        .map_err(|e| DbError::Internal(e.to_string()))?;
                    should_sync = true;
                    Ok(Some(LockActionResult {
                        is_locked: true,
                        unlocked: None,
                    }))
                }
                "remove" => {
                    let Some(existing_hash) = lock_hash_opt else {
                        return Ok(Some(LockActionResult {
                            is_locked: false,
                            unlocked: None,
                        }));
                    };
                    let provided = current_passcode.or(passcode).unwrap_or("");
                    if !lock::verify_passcode(provided, &existing_hash) {
                        return Err(DbError::Forbidden(
                            "Current passcode is incorrect.".to_string(),
                        ));
                    }
                    let update_sql = format!(
                        "UPDATE {table} SET lock_hash = NULL, updated_at = ?1 WHERE id = ?2"
                    );
                    conn.execute(&update_sql, params![now, id])
                        .map_err(|e| DbError::Internal(e.to_string()))?;
                    should_sync = true;
                    Ok(Some(LockActionResult {
                        is_locked: false,
                        unlocked: None,
                    }))
                }
                "verify" => {
                    let Some(existing_hash) = lock_hash_opt else {
                        return Ok(Some(LockActionResult {
                            is_locked: false,
                            unlocked: Some(true),
                        }));
                    };
                    if !lock::verify_passcode(passcode.unwrap_or(""), &existing_hash) {
                        return Err(DbError::Forbidden("Incorrect passcode.".to_string()));
                    }
                    Ok(Some(LockActionResult {
                        is_locked: true,
                        unlocked: Some(true),
                    }))
                }
                _ => Err(DbError::BadRequest(
                    "Action must be set, change, remove, or verify.".to_string(),
                )),
            }
        })?;

        if should_sync {
            self.maybe_auto_sync_exports();
        }
        Ok(result)
    }

    pub fn get_desktop_prefs(&self) -> Result<Option<serde_json::Value>, DbError> {
        self.with_conn(|conn| {
            let val: Option<String> = conn
                .query_row(
                    "SELECT value FROM meta WHERE key = 'desktop_prefs'",
                    [],
                    |r| r.get(0),
                )
                .optional()
                .map_err(|e| DbError::Internal(e.to_string()))?;
            let Some(raw) = val else {
                return Ok(None);
            };
            let Ok(mut parsed) = serde_json::from_str::<serde_json::Value>(&raw) else {
                return Ok(None);
            };
            if let Some(map) = parsed.as_object_mut() {
                map.remove("aiGeminiKey");
                Ok(Some(parsed))
            } else {
                Ok(None)
            }
        })
    }

    pub fn set_desktop_prefs(
        &self,
        mut val: serde_json::Value,
    ) -> Result<serde_json::Value, DbError> {
        let Some(map) = val.as_object_mut() else {
            return Err(DbError::BadRequest(
                "desktopPrefs must be a JSON object.".to_string(),
            ));
        };
        map.remove("aiGeminiKey");
        let serialized = serde_json::to_string(&val)
            .map_err(|e| DbError::BadRequest(format!("Invalid desktopPrefs JSON: {e}")))?;
        if serialized.len() > 16 * 1024 {
            return Err(DbError::BadRequest(
                "desktopPrefs payload exceeds 16 KB limit.".to_string(),
            ));
        }
        self.with_conn(|conn| {
            conn.execute(
                "INSERT OR REPLACE INTO meta (key, value) VALUES ('desktop_prefs', ?1)",
                params![serialized],
            )
            .map_err(|e| DbError::Internal(e.to_string()))?;
            Ok(val)
        })
    }

    pub fn get_auto_sync_exports(&self) -> Result<bool, DbError> {
        self.with_conn(|conn| {
            let val: Option<String> = conn
                .query_row(
                    "SELECT value FROM meta WHERE key = 'auto_sync_exports'",
                    [],
                    |r| r.get(0),
                )
                .optional()
                .map_err(|e| DbError::Internal(e.to_string()))?;
            Ok(val.as_deref() == Some("1"))
        })
    }

    pub fn get_hints_dismissed(&self) -> Result<bool, DbError> {
        self.with_conn(|conn| {
            let val: Option<String> = conn
                .query_row(
                    "SELECT value FROM meta WHERE key = 'hints_dismissed'",
                    [],
                    |r| r.get(0),
                )
                .optional()
                .map_err(|e| DbError::Internal(e.to_string()))?;
            Ok(val.as_deref() == Some("1"))
        })
    }

    pub fn set_hints_dismissed(&self, dismissed: bool) -> Result<bool, DbError> {
        let val = if dismissed { "1" } else { "0" };
        self.with_conn(|conn| {
            conn.execute(
                "INSERT OR REPLACE INTO meta (key, value) VALUES ('hints_dismissed', ?1)",
                params![val],
            )
            .map_err(|e| DbError::Internal(e.to_string()))?;
            Ok(dismissed)
        })
    }

    pub fn set_auto_sync_exports(&self, enabled: bool) -> Result<AutoSyncSettingsResult, DbError> {
        let exports_root = self.exports_dir();
        let val = if enabled { "1" } else { "0" };
        self.with_conn(|conn| {
            conn.execute(
                "INSERT OR REPLACE INTO meta (key, value) VALUES ('auto_sync_exports', ?1)",
                params![val],
            )
            .map_err(|e| DbError::Internal(e.to_string()))?;
            if enabled {
                let (exported_notes, exported_folders) =
                    write_exports_tree_conn(conn, &exports_root, true)?;
                Ok(AutoSyncSettingsResult {
                    auto_sync_exports: true,
                    exported_notes,
                    exported_folders,
                    export_dir: exports_root.to_string_lossy().into_owned(),
                })
            } else {
                Ok(AutoSyncSettingsResult {
                    auto_sync_exports: false,
                    exported_notes: 0,
                    exported_folders: 0,
                    export_dir: exports_root.to_string_lossy().into_owned(),
                })
            }
        })
    }

    pub fn maybe_auto_sync_exports(&self) {
        let exports_root = self.exports_dir();
        let _ = self.with_conn(|conn| {
            let val: Option<String> = conn
                .query_row(
                    "SELECT value FROM meta WHERE key = 'auto_sync_exports'",
                    [],
                    |r| r.get(0),
                )
                .optional()
                .map_err(|e| DbError::Internal(e.to_string()))?;
            if val.as_deref() == Some("1") {
                let _ = write_exports_tree_conn(conn, &exports_root, true);
            }
            Ok(())
        });
    }

    pub fn export_all_notes_to_app_folder(&self) -> Result<(usize, usize, PathBuf), DbError> {
        let exports_root = self.exports_dir();
        let (exported_notes, exported_folders) =
            self.with_conn(|conn| write_exports_tree_conn(conn, &exports_root, false))?;
        Ok((exported_notes, exported_folders, exports_root))
    }

    pub fn get_focus_stats(&self, today: Option<&str>) -> Result<FocusStatsSummary, DbError> {
        let resolved_today = match today {
            Some(raw) if !raw.trim().is_empty() => normalize_required_date(raw, "Focus dateKey")?,
            _ => Utc::now().date_naive().format("%Y-%m-%d").to_string(),
        };
        let today_date = NaiveDate::parse_from_str(&resolved_today, "%Y-%m-%d")
            .map_err(|_| DbError::BadRequest("Invalid focus dateKey.".to_string()))?;
        let start_date = today_date - Duration::days(6);
        let start_key = start_date.format("%Y-%m-%d").to_string();

        self.with_conn(|conn| get_focus_stats_conn(conn, &start_key, today_date))
    }

    pub fn record_focus_session(
        &self,
        date_key: &str,
        duration_minutes: i64,
    ) -> Result<FocusStatsSummary, DbError> {
        let normalized_date = normalize_required_date(date_key, "Focus dateKey")?;
        if !(1..=240).contains(&duration_minutes) {
            return Err(DbError::BadRequest(
                "Duration must be between 1 and 240 minutes.".to_string(),
            ));
        }
        let today_date = NaiveDate::parse_from_str(&normalized_date, "%Y-%m-%d")
            .map_err(|_| DbError::BadRequest("Invalid focus dateKey.".to_string()))?;
        let start_date = today_date - Duration::days(6);
        let start_key = start_date.format("%Y-%m-%d").to_string();

        self.with_conn(|conn| {
            let id = Uuid::new_v4().to_string();
            let completed_at = now_iso();
            conn.execute(
                "INSERT INTO focus_sessions (id, date_key, duration_minutes, completed_at)
                 VALUES (?1, ?2, ?3, ?4)",
                params![id, normalized_date, duration_minutes, completed_at],
            )
            .map_err(|e| DbError::Internal(e.to_string()))?;
            get_focus_stats_conn(conn, &start_key, today_date)
        })
    }
}

fn weekday_short_label(date: NaiveDate) -> &'static str {
    match date.weekday().num_days_from_sunday() {
        0 => "Sun",
        1 => "Mon",
        2 => "Tue",
        3 => "Wed",
        4 => "Thu",
        5 => "Fri",
        _ => "Sat",
    }
}

fn get_focus_stats_conn(
    conn: &Connection,
    start_key: &str,
    today_date: NaiveDate,
) -> Result<FocusStatsSummary, DbError> {
    let today_key = today_date.format("%Y-%m-%d").to_string();
    let mut stmt = conn
        .prepare(
            "SELECT date_key, COUNT(*) AS sessions, COALESCE(SUM(duration_minutes), 0) AS minutes
             FROM focus_sessions
             WHERE date_key >= ?1 AND date_key <= ?2
             GROUP BY date_key",
        )
        .map_err(|e| DbError::Internal(e.to_string()))?;

    let rows = stmt
        .query_map(params![start_key, today_key], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, i64>(1)?,
                row.get::<_, i64>(2)?,
            ))
        })
        .map_err(|e| DbError::Internal(e.to_string()))?;

    let mut by_date: HashMap<String, (i64, i64)> = HashMap::new();
    for item in rows {
        let (dk, sessions, minutes) = item.map_err(|e| DbError::Internal(e.to_string()))?;
        by_date.insert(dk, (sessions, minutes));
    }

    let mut last7_days = Vec::with_capacity(7);
    let mut week_minutes = 0_i64;
    for offset in (0..=6).rev() {
        let day = today_date - Duration::days(offset);
        let dk = day.format("%Y-%m-%d").to_string();
        let (sessions, minutes) = by_date.get(&dk).copied().unwrap_or((0, 0));
        week_minutes += minutes;
        last7_days.push(FocusDayBucket {
            date_key: dk,
            label: weekday_short_label(day).to_string(),
            sessions,
            minutes,
        });
    }

    let (today_sessions, today_minutes) = by_date.get(&today_key).copied().unwrap_or((0, 0));

    let mut active_stmt = conn
        .prepare(
            "SELECT DISTINCT date_key
             FROM focus_sessions
             WHERE date_key <= ?1
             ORDER BY date_key DESC
             LIMIT 400",
        )
        .map_err(|e| DbError::Internal(e.to_string()))?;
    let active_rows = active_stmt
        .query_map(params![today_key], |row| row.get::<_, String>(0))
        .map_err(|e| DbError::Internal(e.to_string()))?;

    let mut active_dates = HashSet::new();
    for item in active_rows {
        active_dates.insert(item.map_err(|e| DbError::Internal(e.to_string()))?);
    }

    let mut streak_days = 0_i64;
    let mut cursor = if active_dates.contains(&today_key) {
        today_date
    } else {
        today_date - Duration::days(1)
    };
    while active_dates.contains(&cursor.format("%Y-%m-%d").to_string()) {
        streak_days += 1;
        cursor -= Duration::days(1);
    }

    Ok(FocusStatsSummary {
        today_sessions,
        today_minutes,
        week_minutes,
        streak_days,
        last7_days,
    })
}

fn prune_empty_export_dirs(dir_path: &Path, root_path: &Path) {
    let Ok(entries) = fs::read_dir(dir_path) else {
        return;
    };
    for entry in entries.flatten() {
        let child = entry.path();
        if child.is_dir() {
            prune_empty_export_dirs(&child, root_path);
        }
    }
    if dir_path == root_path {
        return;
    }
    if let Ok(mut remaining) = fs::read_dir(dir_path) {
        if remaining.next().is_none() {
            let _ = fs::remove_dir(dir_path);
        }
    }
}

fn write_exports_tree_conn(
    conn: &Connection,
    exports_root: &Path,
    clean_stale_manifest: bool,
) -> Result<(usize, usize), DbError> {
    fs::create_dir_all(exports_root).map_err(|e| DbError::Internal(e.to_string()))?;

    let active_lock_map = build_active_folder_lock_map(conn)?;
    let mut folder_map: HashMap<String, (String, Option<String>)> = HashMap::new();
    {
        let mut stmt = conn
            .prepare("SELECT id, name, parent_id FROM folders WHERE deleted_at IS NULL")
            .map_err(|e| DbError::Internal(e.to_string()))?;
        let rows = stmt
            .query_map([], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, Option<String>>(2)?,
                ))
            })
            .map_err(|e| DbError::Internal(e.to_string()))?;
        for r in rows {
            let (id, name, parent_id) = r.map_err(|e| DbError::Internal(e.to_string()))?;
            folder_map.insert(id, (name, parent_id));
        }
    }

    let mut prev_manifest: HashMap<String, String> = HashMap::new();
    if clean_stale_manifest {
        let raw_manifest: Option<String> = conn
            .query_row(
                "SELECT value FROM meta WHERE key = 'export_sync_manifest'",
                [],
                |r| r.get(0),
            )
            .optional()
            .map_err(|e| DbError::Internal(e.to_string()))?;
        if let Some(raw) = raw_manifest {
            if let Ok(parsed) = serde_json::from_str::<HashMap<String, String>>(&raw) {
                prev_manifest = parsed;
            }
        }
    }

    let mut unlocked_folders = 0usize;
    for folder_id in folder_map.keys() {
        let is_locked = find_nearest_locked_folder_id(Some(folder_id.as_str()), &active_lock_map)
            .is_some();
        if is_locked {
            continue;
        }
        unlocked_folders += 1;
        let segments = resolve_folder_segments(Some(folder_id.as_str()), &folder_map);
        let mut dir = exports_root.to_path_buf();
        for seg in segments {
            dir.push(seg);
        }
        fs::create_dir_all(&dir).map_err(|e| DbError::Internal(e.to_string()))?;
    }

    let mut note_rows: Vec<(String, String, String, Option<String>, Option<String>)> = Vec::new();
    {
        let mut stmt = conn
            .prepare(
                "SELECT id, title, content, folder_id, lock_hash
                 FROM notes WHERE deleted_at IS NULL
                 ORDER BY created_at ASC, id ASC",
            )
            .map_err(|e| DbError::Internal(e.to_string()))?;
        let rows = stmt
            .query_map([], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                    row.get::<_, Option<String>>(3)?,
                    row.get::<_, Option<String>>(4)?,
                ))
            })
            .map_err(|e| DbError::Internal(e.to_string()))?;
        for r in rows {
            note_rows.push(r.map_err(|e| DbError::Internal(e.to_string()))?);
        }
    }

    let mut used_names_by_dir: HashMap<PathBuf, HashSet<String>> = HashMap::new();
    let mut next_manifest: HashMap<String, String> = HashMap::new();
    let mut next_rel_set: HashSet<String> = HashSet::new();
    let mut exported_notes = 0usize;

    for (note_id, title, content, folder_id, lock_hash) in note_rows {
        if lock_hash.is_some()
            || find_nearest_locked_folder_id(folder_id.as_deref(), &active_lock_map).is_some()
        {
            continue;
        }

        let segments = resolve_folder_segments(folder_id.as_deref(), &folder_map);
        let mut target_dir = exports_root.to_path_buf();
        for seg in &segments {
            target_dir.push(seg);
        }
        fs::create_dir_all(&target_dir).map_err(|e| DbError::Internal(e.to_string()))?;

        let used = used_names_by_dir.entry(target_dir.clone()).or_default();
        let clean_title = if title.trim().is_empty() {
            "Untitled Note"
        } else {
            title.trim()
        };
        let base_name = sanitize_export_segment(clean_title, "note");
        let mut candidate = format!("{base_name}.md");
        let mut suffix = 2usize;
        while used.contains(&candidate.to_lowercase()) {
            candidate = format!("{base_name} ({suffix}).md");
            suffix += 1;
        }
        used.insert(candidate.to_lowercase());

        let full_path = target_dir.join(&candidate);
        let markdown = format!("# {clean_title}\n\n{content}");
        fs::write(&full_path, markdown.as_bytes())
            .map_err(|e| DbError::Internal(e.to_string()))?;

        let mut rel_parts = segments;
        rel_parts.push(candidate);
        let rel = rel_parts.join("/");
        next_rel_set.insert(rel.to_lowercase());
        next_manifest.insert(note_id, rel);
        exported_notes += 1;
    }

    if clean_stale_manifest {
        let canonical_root = exports_root
            .canonicalize()
            .unwrap_or_else(|_| exports_root.to_path_buf());
        for old_rel in prev_manifest.values() {
            if next_rel_set.contains(&old_rel.to_lowercase()) {
                continue;
            }
            let mut old_path = exports_root.to_path_buf();
            for comp in old_rel.split('/') {
                if !comp.is_empty() && comp != "." && comp != ".." {
                    old_path.push(comp);
                }
            }
            if let Ok(resolved_old) = old_path.canonicalize() {
                if resolved_old.starts_with(&canonical_root) && resolved_old.is_file() {
                    let _ = fs::remove_file(resolved_old);
                }
            }
        }
        prune_empty_export_dirs(exports_root, exports_root);
    }

    let manifest_json =
        serde_json::to_string(&next_manifest).map_err(|e| DbError::Internal(e.to_string()))?;
    conn.execute(
        "INSERT OR REPLACE INTO meta (key, value) VALUES ('export_sync_manifest', ?1)",
        params![manifest_json],
    )
    .map_err(|e| DbError::Internal(e.to_string()))?;

    Ok((exported_notes, unlocked_folders))
}

fn is_reserved_windows_name(name: &str) -> bool {
    matches!(
        name.to_ascii_uppercase().as_str(),
        "CON"
            | "PRN"
            | "AUX"
            | "NUL"
            | "COM1"
            | "COM2"
            | "COM3"
            | "COM4"
            | "COM5"
            | "COM6"
            | "COM7"
            | "COM8"
            | "COM9"
            | "LPT1"
            | "LPT2"
            | "LPT3"
            | "LPT4"
            | "LPT5"
            | "LPT6"
            | "LPT7"
            | "LPT8"
            | "LPT9"
    )
}

fn sanitize_export_segment(raw: &str, fallback: &str) -> String {
    let replaced: String = raw
        .trim()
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
    let collapsed = replaced.split_whitespace().collect::<Vec<_>>().join(" ");
    let trimmed = collapsed.trim_matches('.').trim();
    let base = if trimmed.is_empty() {
        fallback.to_string()
    } else {
        trimmed.to_string()
    };
    if is_reserved_windows_name(&base) {
        format!("_{base}")
    } else {
        base
    }
}

fn resolve_folder_segments(
    folder_id: Option<&str>,
    folder_map: &HashMap<String, (String, Option<String>)>,
) -> Vec<String> {
    let mut segments = Vec::new();
    let mut seen = HashSet::new();
    let mut current = folder_id.map(str::to_string);
    while let Some(id) = current {
        if !seen.insert(id.clone()) {
            break;
        }
        let Some((name, parent)) = folder_map.get(&id) else {
            break;
        };
        segments.push(sanitize_export_segment(name, "Folder"));
        current = parent.clone();
    }
    segments.reverse();
    segments
}

fn table_has_column(conn: &Connection, table: &str, column: &str) -> Result<bool, DbError> {
    let mut stmt = conn
        .prepare(&format!("PRAGMA table_info({table})"))
        .map_err(|e| DbError::Internal(e.to_string()))?;
    let rows = stmt
        .query_map([], |row| row.get::<_, String>(1))
        .map_err(|e| DbError::Internal(e.to_string()))?;
    for row in rows {
        if row.map_err(|e| DbError::Internal(e.to_string()))? == column {
            return Ok(true);
        }
    }
    Ok(false)
}

fn initialize_schema(conn: &mut Connection) -> Result<(), DbError> {
    conn.execute_batch(
        "PRAGMA foreign_keys = ON;
         PRAGMA journal_mode = WAL;
         PRAGMA synchronous = NORMAL;
         PRAGMA busy_timeout = 5000;
         PRAGMA journal_size_limit = 4194304;
         PRAGMA cache_size = -8192;
         PRAGMA temp_store = MEMORY;
         PRAGMA mmap_size = 33554432;
         PRAGMA auto_vacuum = INCREMENTAL;

         CREATE TABLE IF NOT EXISTS meta (
           key TEXT PRIMARY KEY,
           value TEXT NOT NULL
         );

         CREATE TABLE IF NOT EXISTS folders (
           id TEXT PRIMARY KEY,
           name TEXT NOT NULL,
           parent_id TEXT NULL REFERENCES folders(id) ON DELETE CASCADE,
           tab_color TEXT NOT NULL DEFAULT 'burgundy',
           cover_stamp TEXT NULL,
           lock_hash TEXT NULL,
           deleted_at TEXT NULL,
           created_at TEXT NOT NULL,
           updated_at TEXT NOT NULL
         );

         CREATE TABLE IF NOT EXISTS notes (
           id TEXT PRIMARY KEY,
           title TEXT NOT NULL,
           content TEXT NOT NULL DEFAULT '',
           folder_id TEXT NULL REFERENCES folders(id) ON DELETE CASCADE,
           is_favorite INTEGER NOT NULL DEFAULT 0,
           is_pinned INTEGER NOT NULL DEFAULT 0,
           tags TEXT NOT NULL DEFAULT '[]',
           scheduled_date TEXT NULL,
           cover_stamp TEXT NULL,
           lock_hash TEXT NULL,
           deleted_at TEXT NULL,
           created_at TEXT NOT NULL,
           updated_at TEXT NOT NULL
         );

         CREATE TABLE IF NOT EXISTS note_revisions (
           id TEXT PRIMARY KEY,
           note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
           title TEXT NOT NULL,
           content TEXT NOT NULL,
           created_at TEXT NOT NULL
         );

         CREATE TABLE IF NOT EXISTS note_templates (
           id TEXT PRIMARY KEY,
           name TEXT NOT NULL,
           content TEXT NOT NULL DEFAULT '',
           tags TEXT NOT NULL DEFAULT '[]',
           created_at TEXT NOT NULL,
           updated_at TEXT NOT NULL
         );

         CREATE TABLE IF NOT EXISTS calendar_tasks (
           id TEXT PRIMARY KEY,
           title TEXT NOT NULL,
           due_date TEXT NOT NULL,
           category TEXT NOT NULL DEFAULT 'important',
           completed INTEGER NOT NULL DEFAULT 0,
           note_id TEXT NULL,
           recurrence TEXT NOT NULL DEFAULT 'none',
           completed_dates TEXT NOT NULL DEFAULT '[]',
           created_at TEXT NOT NULL,
           updated_at TEXT NOT NULL
         );

         CREATE TABLE IF NOT EXISTS focus_sessions (
           id TEXT PRIMARY KEY,
           date_key TEXT NOT NULL,
           duration_minutes INTEGER NOT NULL,
           completed_at TEXT NOT NULL
         );

         CREATE TABLE IF NOT EXISTS attachments (
           id TEXT PRIMARY KEY,
           note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
           filename TEXT NOT NULL,
           stored_name TEXT NOT NULL,
           mime_type TEXT NOT NULL,
           size_bytes INTEGER NOT NULL,
           width INTEGER NULL,
           height INTEGER NULL,
           created_at TEXT NOT NULL
         );

         CREATE INDEX IF NOT EXISTS idx_folders_parent ON folders(parent_id);
         CREATE INDEX IF NOT EXISTS idx_notes_folder ON notes(folder_id);
         CREATE INDEX IF NOT EXISTS idx_notes_updated ON notes(updated_at);
         CREATE INDEX IF NOT EXISTS idx_attachments_note ON attachments(note_id);
         CREATE INDEX IF NOT EXISTS idx_revisions_note_created ON note_revisions(note_id, created_at DESC);
         CREATE INDEX IF NOT EXISTS idx_calendar_tasks_due ON calendar_tasks(due_date);
         CREATE INDEX IF NOT EXISTS idx_focus_sessions_date ON focus_sessions(date_key);",
    )
    .map_err(|e| DbError::Internal(e.to_string()))?;

    if !table_has_column(conn, "folders", "tab_color")? {
        conn.execute_batch(
            "ALTER TABLE folders ADD COLUMN tab_color TEXT NOT NULL DEFAULT 'burgundy';",
        )
        .map_err(|e| DbError::Internal(e.to_string()))?;
    }
    if !table_has_column(conn, "folders", "deleted_at")? {
        conn.execute_batch("ALTER TABLE folders ADD COLUMN deleted_at TEXT NULL;")
            .map_err(|e| DbError::Internal(e.to_string()))?;
    }
    if !table_has_column(conn, "notes", "deleted_at")? {
        conn.execute_batch("ALTER TABLE notes ADD COLUMN deleted_at TEXT NULL;")
            .map_err(|e| DbError::Internal(e.to_string()))?;
    }
    if !table_has_column(conn, "notes", "is_pinned")? {
        conn.execute_batch("ALTER TABLE notes ADD COLUMN is_pinned INTEGER NOT NULL DEFAULT 0;")
            .map_err(|e| DbError::Internal(e.to_string()))?;
    }
    if !table_has_column(conn, "notes", "tags")? {
        conn.execute_batch("ALTER TABLE notes ADD COLUMN tags TEXT NOT NULL DEFAULT '[]';")
            .map_err(|e| DbError::Internal(e.to_string()))?;
    }
    if !table_has_column(conn, "notes", "scheduled_date")? {
        conn.execute_batch("ALTER TABLE notes ADD COLUMN scheduled_date TEXT NULL;")
            .map_err(|e| DbError::Internal(e.to_string()))?;
    }
    if !table_has_column(conn, "folders", "lock_hash")? {
        conn.execute_batch("ALTER TABLE folders ADD COLUMN lock_hash TEXT NULL;")
            .map_err(|e| DbError::Internal(e.to_string()))?;
    }
    if !table_has_column(conn, "notes", "lock_hash")? {
        conn.execute_batch("ALTER TABLE notes ADD COLUMN lock_hash TEXT NULL;")
            .map_err(|e| DbError::Internal(e.to_string()))?;
    }
    if !table_has_column(conn, "folders", "cover_stamp")? {
        conn.execute_batch("ALTER TABLE folders ADD COLUMN cover_stamp TEXT NULL;")
            .map_err(|e| DbError::Internal(e.to_string()))?;
    }
    if !table_has_column(conn, "notes", "cover_stamp")? {
        conn.execute_batch("ALTER TABLE notes ADD COLUMN cover_stamp TEXT NULL;")
            .map_err(|e| DbError::Internal(e.to_string()))?;
    }
    if !table_has_column(conn, "calendar_tasks", "note_id")? {
        conn.execute_batch("ALTER TABLE calendar_tasks ADD COLUMN note_id TEXT NULL;")
            .map_err(|e| DbError::Internal(e.to_string()))?;
    }
    if !table_has_column(conn, "calendar_tasks", "recurrence")? {
        conn.execute_batch(
            "ALTER TABLE calendar_tasks ADD COLUMN recurrence TEXT NOT NULL DEFAULT 'none';",
        )
        .map_err(|e| DbError::Internal(e.to_string()))?;
    }
    if !table_has_column(conn, "calendar_tasks", "completed_dates")? {
        conn.execute_batch(
            "ALTER TABLE calendar_tasks ADD COLUMN completed_dates TEXT NOT NULL DEFAULT '[]';",
        )
        .map_err(|e| DbError::Internal(e.to_string()))?;
    }

    conn.execute_batch(
        "CREATE INDEX IF NOT EXISTS idx_folders_deleted ON folders(deleted_at);
         CREATE INDEX IF NOT EXISTS idx_notes_deleted ON notes(deleted_at);
         CREATE INDEX IF NOT EXISTS idx_notes_deleted_folder_updated ON notes(deleted_at, folder_id, updated_at DESC);
         CREATE INDEX IF NOT EXISTS idx_notes_pinned ON notes(is_pinned);
         CREATE INDEX IF NOT EXISTS idx_notes_scheduled ON notes(scheduled_date);",
    )
    .map_err(|e| DbError::Internal(e.to_string()))?;

    let seeded: Option<String> = conn
        .query_row("SELECT value FROM meta WHERE key = 'seeded'", [], |row| row.get(0))
        .optional()
        .map_err(|e| DbError::Internal(e.to_string()))?;

    if seeded.is_none() {
        seed_initial_workspace(conn)?;
    }

    Ok(())
}

fn seed_initial_workspace(conn: &mut Connection) -> Result<(), DbError> {
    let base = Utc::now();
    let iso = |offset_minutes: i64| {
        (base - Duration::minutes(offset_minutes))
            .to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
    };

    let folders = [
        (Uuid::new_v4().to_string(), "University", iso(240)),
        (Uuid::new_v4().to_string(), "Personal", iso(220)),
        (Uuid::new_v4().to_string(), "Projects", iso(200)),
        (Uuid::new_v4().to_string(), "Ideas", iso(180)),
    ];

    let notes = [
        (
            "Meeting",
            "# Weekly Planning\n\n- Review open action items from Tuesday\n- Confirm schedule for next week\n- [ ] Share updated timeline notes",
            None,
            0_i64,
            iso(45),
        ),
        (
            "Programming",
            "# SQLite & TypeScript Notes\n\nKeep queries parameterized and store timestamps in ISO-8601 format.\n\n- Use `PRAGMA foreign_keys = ON` on every connection\n- Keep attachment files outside the database with cascade cleanup",
            None,
            0_i64,
            iso(35),
        ),
        (
            "References",
            "# Reference Material\n\nKey reading links, keyboard shortcuts, and formatting conventions collected for quick lookup.\n\n- Markdown headings use `#` and `##`\n- Checklists use `- [ ]` and `- [x]`",
            None,
            1_i64,
            iso(20),
        ),
        (
            "Notes",
            "# Scratchpad\n\nQuick daily thoughts, errands, and reminders.\n\n- Organize project folders\n- Archive completed checklists at the end of the week",
            None,
            0_i64,
            iso(10),
        ),
        (
            "Course syllabus notes",
            "# Semester Overview\n\n- Weekly lecture summaries\n- Lab assignment deadlines\n- Midterm review topics",
            Some(folders[0].0.as_str()),
            0_i64,
            iso(90),
        ),
        (
            "Reading list",
            "# Books to Read\n\n- [ ] Designing Data-Intensive Applications\n- [ ] The Design of Everyday Things\n- [x] Practical Typography",
            Some(folders[1].0.as_str()),
            0_i64,
            iso(75),
        ),
        (
            "Release checklist",
            "# Version 1.0 Checklist\n\n- [x] Verify SQLite persistence\n- [x] Test image attachments\n- [ ] Final keyboard shortcut pass",
            Some(folders[2].0.as_str()),
            0_i64,
            iso(60),
        ),
    ];

    let tx = conn
        .transaction()
        .map_err(|e| DbError::Internal(e.to_string()))?;

    for (id, name, ts) in &folders {
        tx.execute(
            "INSERT INTO folders (id, name, parent_id, tab_color, deleted_at, created_at, updated_at)
             VALUES (?1, ?2, NULL, 'burgundy', NULL, ?3, ?4)",
            params![id, name, ts, ts],
        )
        .map_err(|e| DbError::Internal(e.to_string()))?;
    }

    for (title, content, folder_id, is_fav, ts) in &notes {
        let note_id = Uuid::new_v4().to_string();
        tx.execute(
            "INSERT INTO notes (id, title, content, folder_id, is_favorite, deleted_at, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, NULL, ?6, ?7)",
            params![note_id, title, content, folder_id, is_fav, ts, ts],
        )
        .map_err(|e| DbError::Internal(e.to_string()))?;
    }

    tx.execute(
        "INSERT OR REPLACE INTO meta (key, value) VALUES ('seeded', '1')",
        [],
    )
    .map_err(|e| DbError::Internal(e.to_string()))?;

    tx.commit().map_err(|e| DbError::Internal(e.to_string()))?;
    Ok(())
}

fn build_active_folder_lock_map(
    conn: &Connection,
) -> Result<HashMap<String, (Option<String>, bool)>, DbError> {
    let mut stmt = conn
        .prepare("SELECT id, parent_id, lock_hash FROM folders WHERE deleted_at IS NULL")
        .map_err(|e| DbError::Internal(e.to_string()))?;
    let rows = stmt
        .query_map([], |row| {
            let lock_hash: Option<String> = row.get(2)?;
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, Option<String>>(1)?,
                lock_hash.is_some(),
            ))
        })
        .map_err(|e| DbError::Internal(e.to_string()))?;

    let mut map = HashMap::new();
    for item in rows {
        let (id, parent_id, locked) = item.map_err(|e| DbError::Internal(e.to_string()))?;
        map.insert(id, (parent_id, locked));
    }
    Ok(map)
}

fn find_nearest_locked_folder_id(
    start_folder_id: Option<&str>,
    lock_map: &HashMap<String, (Option<String>, bool)>,
) -> Option<String> {
    let mut cursor = start_folder_id.map(str::to_string);
    let mut seen: HashSet<String> = HashSet::new();
    while let Some(cur) = cursor {
        if !seen.insert(cur.clone()) {
            break;
        }
        let Some((parent_id, is_locked)) = lock_map.get(&cur) else {
            break;
        };
        if *is_locked {
            return Some(cur);
        }
        cursor = parent_id.clone();
    }
    None
}

fn read_folder_rows(
    conn: &Connection,
    sql: &str,
    lock_map: &HashMap<String, (Option<String>, bool)>,
    resolve_inherited_from_parent: bool,
) -> Result<Vec<FolderItem>, DbError> {
    let mut stmt = conn.prepare(sql).map_err(|e| DbError::Internal(e.to_string()))?;
    let rows = stmt
        .query_map([], |row| {
            let tab_raw: Option<String> = row.get(3)?;
            let parent_id: Option<String> = row.get(2)?;
            let lock_hash: Option<String> = row.get(9)?;
            let stamp_raw: Option<String> = row.get(10)?;
            let inherited = if resolve_inherited_from_parent {
                find_nearest_locked_folder_id(parent_id.as_deref(), lock_map)
            } else {
                None
            };
            Ok(FolderItem {
                id: row.get(0)?,
                name: row.get(1)?,
                parent_id,
                tab_color: normalize_tab_color(tab_raw.as_deref()),
                cover_stamp: normalize_cover_stamp(stamp_raw.as_deref()),
                is_locked: lock_hash.is_some(),
                inherited_lock_folder_id: inherited,
                deleted_at: row.get(4)?,
                created_at: row.get(5)?,
                updated_at: row.get(6)?,
                note_count: row.get(7)?,
                subfolder_count: row.get(8)?,
            })
        })
        .map_err(|e| DbError::Internal(e.to_string()))?;

    let mut out = Vec::new();
    for item in rows {
        out.push(item.map_err(|e| DbError::Internal(e.to_string()))?);
    }
    Ok(out)
}

fn read_note_rows(
    conn: &Connection,
    sql: &str,
    attachments_by_note: &mut HashMap<String, Vec<AttachmentItem>>,
    lock_map: &HashMap<String, (Option<String>, bool)>,
    resolve_inherited: bool,
) -> Result<Vec<NoteItem>, DbError> {
    let mut stmt = conn.prepare(sql).map_err(|e| DbError::Internal(e.to_string()))?;
    let rows = stmt
        .query_map([], |row| {
            let is_fav_int: i64 = row.get(4)?;
            let is_pin_int: i64 = row.get(5)?;
            let tags_raw: Option<String> = row.get(6)?;
            let folder_id: Option<String> = row.get(3)?;
            let lock_hash: Option<String> = row.get(11)?;
            let stamp_raw: Option<String> = row.get(12)?;
            let inherited = if resolve_inherited {
                find_nearest_locked_folder_id(folder_id.as_deref(), lock_map)
            } else {
                None
            };
            Ok(NoteItem {
                id: row.get(0)?,
                title: row.get(1)?,
                content: row.get(2)?,
                folder_id,
                is_favorite: is_fav_int != 0,
                is_pinned: is_pin_int != 0,
                tags: parse_tags_json(tags_raw),
                scheduled_date: row.get(7)?,
                cover_stamp: normalize_cover_stamp(stamp_raw.as_deref()),
                is_locked: lock_hash.is_some(),
                inherited_lock_folder_id: inherited,
                attachment_count: 0,
                attachments: Vec::new(),
                deleted_at: row.get(8)?,
                created_at: row.get(9)?,
                updated_at: row.get(10)?,
            })
        })
        .map_err(|e| DbError::Internal(e.to_string()))?;

    let mut notes = Vec::new();
    for item in rows {
        let mut note = item.map_err(|e| DbError::Internal(e.to_string()))?;
        let attachments = attachments_by_note.remove(&note.id).unwrap_or_default();
        note.attachment_count = attachments.len();
        note.attachments = attachments;
        notes.push(note);
    }
    Ok(notes)
}

fn list_note_revisions_conn(conn: &Connection, note_id: &str) -> Result<Option<Vec<NoteRevisionItem>>, DbError> {
    let exists: Option<String> = conn
        .query_row(
            "SELECT id FROM notes WHERE id = ?1 AND deleted_at IS NULL",
            params![note_id],
            |row| row.get(0),
        )
        .optional()
        .map_err(|e| DbError::Internal(e.to_string()))?;
    if exists.is_none() {
        return Ok(None);
    }

    let mut stmt = conn
        .prepare(
            "SELECT id, note_id, title, content, created_at
             FROM note_revisions
             WHERE note_id = ?1
             ORDER BY created_at DESC",
        )
        .map_err(|e| DbError::Internal(e.to_string()))?;
    let rows = stmt
        .query_map(params![note_id], |row| {
            Ok(NoteRevisionItem {
                id: row.get(0)?,
                note_id: row.get(1)?,
                title: row.get(2)?,
                content: row.get(3)?,
                created_at: row.get(4)?,
            })
        })
        .map_err(|e| DbError::Internal(e.to_string()))?;
    let mut list = Vec::new();
    for r in rows {
        list.push(r.map_err(|e| DbError::Internal(e.to_string()))?);
    }
    Ok(Some(list))
}

fn insert_revision_and_prune_conn(
    conn: &Connection,
    note_id: &str,
    title: &str,
    content: &str,
    created_at: &str,
) -> Result<(), DbError> {
    let id = Uuid::new_v4().to_string();
    conn.execute(
        "INSERT INTO note_revisions (id, note_id, title, content, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5)",
        params![id, note_id, title, content, created_at],
    )
    .map_err(|e| DbError::Internal(e.to_string()))?;

    conn.execute(
        "DELETE FROM note_revisions
         WHERE note_id = ?1
           AND id NOT IN (
             SELECT id FROM note_revisions
             WHERE note_id = ?1
             ORDER BY created_at DESC
             LIMIT 10
           )",
        params![note_id],
    )
    .map_err(|e| DbError::Internal(e.to_string()))?;

    Ok(())
}

fn maybe_record_revision_conn(
    conn: &Connection,
    existing: &NoteItem,
    next_title: &str,
    next_content: &str,
) -> Result<(), DbError> {
    if existing.title == next_title && existing.content == next_content {
        return Ok(());
    }
    let latest_created: Option<String> = conn
        .query_row(
            "SELECT created_at FROM note_revisions
             WHERE note_id = ?1
             ORDER BY created_at DESC
             LIMIT 1",
            params![existing.id],
            |row| row.get(0),
        )
        .optional()
        .map_err(|e| DbError::Internal(e.to_string()))?;

    let should_insert = match latest_created {
        Some(ts) => {
            if let Ok(parsed) = chrono::DateTime::parse_from_rfc3339(&ts) {
                let elapsed = Utc::now().signed_duration_since(parsed.with_timezone(&Utc));
                elapsed >= Duration::minutes(2)
            } else {
                true
            }
        }
        None => true,
    };

    if should_insert {
        let created_at = now_iso();
        insert_revision_and_prune_conn(conn, &existing.id, &existing.title, &existing.content, &created_at)?;
    }
    Ok(())
}

fn get_workspace_data_conn(conn: &mut Connection) -> Result<WorkspaceData, DbError> {
    let active_lock_map = build_active_folder_lock_map(conn)?;
    let folders = read_folder_rows(
        conn,
        "SELECT
           f.id,
           f.name,
           f.parent_id,
           f.tab_color,
           f.deleted_at,
           f.created_at,
           f.updated_at,
           (SELECT COUNT(*) FROM notes n WHERE n.folder_id = f.id AND n.deleted_at IS NULL) AS note_count,
           (SELECT COUNT(*) FROM folders c WHERE c.parent_id = f.id AND c.deleted_at IS NULL) AS subfolder_count,
           f.lock_hash,
           f.cover_stamp
         FROM folders f
         WHERE f.deleted_at IS NULL
         ORDER BY LOWER(f.name) ASC",
        &active_lock_map,
        true,
    )?;

    let trashed_folders = read_folder_rows(
        conn,
        "SELECT
           f.id,
           f.name,
           f.parent_id,
           f.tab_color,
           f.deleted_at,
           f.created_at,
           f.updated_at,
           (SELECT COUNT(*) FROM notes n WHERE n.folder_id = f.id AND n.deleted_at IS NOT NULL) AS note_count,
           (SELECT COUNT(*) FROM folders c WHERE c.parent_id = f.id AND c.deleted_at IS NOT NULL) AS subfolder_count,
           f.lock_hash,
           f.cover_stamp
         FROM folders f
         WHERE f.deleted_at IS NOT NULL
           AND (
             f.parent_id IS NULL
             OR NOT EXISTS (
               SELECT 1 FROM folders p WHERE p.id = f.parent_id AND p.deleted_at IS NOT NULL
             )
           )
         ORDER BY f.deleted_at DESC",
        &active_lock_map,
        false,
    )?;

    let mut att_stmt = conn
        .prepare(
            "SELECT id, note_id, filename, mime_type, size_bytes, width, height, created_at
             FROM attachments
             ORDER BY created_at ASC",
        )
        .map_err(|e| DbError::Internal(e.to_string()))?;

    let att_rows = att_stmt
        .query_map([], |row| {
            let id: String = row.get(0)?;
            Ok(AttachmentItem {
                url: format!("/api/attachments/{id}"),
                id,
                note_id: row.get(1)?,
                filename: row.get(2)?,
                mime_type: row.get(3)?,
                size_bytes: row.get(4)?,
                width: row.get(5)?,
                height: row.get(6)?,
                created_at: row.get(7)?,
            })
        })
        .map_err(|e| DbError::Internal(e.to_string()))?;

    let mut attachments_by_note: HashMap<String, Vec<AttachmentItem>> = HashMap::new();
    for item in att_rows {
        let att = item.map_err(|e| DbError::Internal(e.to_string()))?;
        attachments_by_note
            .entry(att.note_id.clone())
            .or_default()
            .push(att);
    }

    let notes = read_note_rows(
        conn,
        "SELECT id, title, content, folder_id, is_favorite, is_pinned, tags, scheduled_date, deleted_at, created_at, updated_at, lock_hash, cover_stamp
         FROM notes
         WHERE deleted_at IS NULL
         ORDER BY is_pinned DESC, updated_at DESC",
        &mut attachments_by_note,
        &active_lock_map,
        true,
    )?;

    let trashed_notes = read_note_rows(
        conn,
        "SELECT n.id, n.title, n.content, n.folder_id, n.is_favorite, n.is_pinned, n.tags, n.scheduled_date, n.deleted_at, n.created_at, n.updated_at, n.lock_hash, n.cover_stamp
         FROM notes n
         WHERE n.deleted_at IS NOT NULL
           AND (
             n.folder_id IS NULL
             OR NOT EXISTS (
               SELECT 1 FROM folders p WHERE p.id = n.folder_id AND p.deleted_at IS NOT NULL
             )
           )
         ORDER BY n.deleted_at DESC",
        &mut attachments_by_note,
        &active_lock_map,
        false,
    )?;

    let mut tpl_stmt = conn
        .prepare(
            "SELECT id, name, content, tags, created_at, updated_at
             FROM note_templates
             ORDER BY name COLLATE NOCASE ASC",
        )
        .map_err(|e| DbError::Internal(e.to_string()))?;
    let tpl_rows = tpl_stmt
        .query_map([], |row| {
            let tags_raw: Option<String> = row.get(3)?;
            Ok(NoteTemplateItem {
                id: row.get(0)?,
                name: row.get(1)?,
                content: row.get(2)?,
                tags: parse_tags_json(tags_raw),
                created_at: row.get(4)?,
                updated_at: row.get(5)?,
            })
        })
        .map_err(|e| DbError::Internal(e.to_string()))?;
    let mut templates = Vec::new();
    for r in tpl_rows {
        templates.push(r.map_err(|e| DbError::Internal(e.to_string()))?);
    }

    let mut task_stmt = conn
        .prepare(
            "SELECT id, title, due_date, category, completed, note_id, recurrence, completed_dates, created_at, updated_at
             FROM calendar_tasks
             ORDER BY due_date ASC, completed ASC, created_at ASC",
        )
        .map_err(|e| DbError::Internal(e.to_string()))?;
    let task_rows = task_stmt
        .query_map([], |row| {
            let done: i64 = row.get(4)?;
            let rec_raw: Option<String> = row.get(6)?;
            let dates_raw: Option<String> = row.get(7)?;
            Ok(CalendarTaskItem {
                id: row.get(0)?,
                title: row.get(1)?,
                due_date: row.get(2)?,
                category: row.get(3)?,
                completed: done != 0,
                note_id: row.get(5)?,
                recurrence: rec_raw.unwrap_or_else(|| "none".to_string()),
                completed_dates: parse_completed_dates_json(dates_raw),
                created_at: row.get(8)?,
                updated_at: row.get(9)?,
            })
        })
        .map_err(|e| DbError::Internal(e.to_string()))?;
    let mut calendar_tasks = Vec::new();
    for r in task_rows {
        calendar_tasks.push(r.map_err(|e| DbError::Internal(e.to_string()))?);
    }

    let auto_sync_val: Option<String> = conn
        .query_row(
            "SELECT value FROM meta WHERE key = 'auto_sync_exports'",
            [],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| DbError::Internal(e.to_string()))?;

    let hints_val: Option<String> = conn
        .query_row(
            "SELECT value FROM meta WHERE key = 'hints_dismissed'",
            [],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| DbError::Internal(e.to_string()))?;

    Ok(WorkspaceData {
        folders,
        notes,
        trashed_folders,
        trashed_notes,
        templates,
        calendar_tasks,
        auto_sync_exports: auto_sync_val.as_deref() == Some("1"),
        hints_dismissed: hints_val.as_deref() == Some("1"),
    })
}

fn folder_exists_active_conn(conn: &Connection, id: &str) -> Result<bool, DbError> {
    let found: Option<i64> = conn
        .query_row(
            "SELECT 1 FROM folders WHERE id = ?1 AND deleted_at IS NULL",
            params![id],
            |row| row.get(0),
        )
        .optional()
        .map_err(|e| DbError::Internal(e.to_string()))?;
    Ok(found.is_some())
}

fn get_folder_by_id_conn(conn: &Connection, id: &str) -> Result<Option<FolderItem>, DbError> {
    let active_lock_map = build_active_folder_lock_map(conn)?;
    conn.query_row(
        "SELECT
           f.id,
           f.name,
           f.parent_id,
           f.tab_color,
           f.deleted_at,
           f.created_at,
           f.updated_at,
           (SELECT COUNT(*) FROM notes n WHERE n.folder_id = f.id AND n.deleted_at IS NULL) AS note_count,
           (SELECT COUNT(*) FROM folders c WHERE c.parent_id = f.id AND c.deleted_at IS NULL) AS subfolder_count,
           f.lock_hash,
           f.cover_stamp
         FROM folders f
         WHERE f.id = ?1 AND f.deleted_at IS NULL",
        params![id],
        |row| {
            let tab_raw: Option<String> = row.get(3)?;
            let parent_id: Option<String> = row.get(2)?;
            let lock_hash: Option<String> = row.get(9)?;
            let stamp_raw: Option<String> = row.get(10)?;
            let inherited = find_nearest_locked_folder_id(parent_id.as_deref(), &active_lock_map);
            Ok(FolderItem {
                id: row.get(0)?,
                name: row.get(1)?,
                parent_id,
                tab_color: normalize_tab_color(tab_raw.as_deref()),
                cover_stamp: normalize_cover_stamp(stamp_raw.as_deref()),
                is_locked: lock_hash.is_some(),
                inherited_lock_folder_id: inherited,
                deleted_at: row.get(4)?,
                created_at: row.get(5)?,
                updated_at: row.get(6)?,
                note_count: row.get(7)?,
                subfolder_count: row.get(8)?,
            })
        },
    )
    .optional()
    .map_err(|e| DbError::Internal(e.to_string()))
}

fn is_folder_descendant_conn(
    conn: &Connection,
    candidate_parent_id: &str,
    folder_id: &str,
) -> Result<bool, DbError> {
    let mut current = Some(candidate_parent_id.to_string());
    let mut visited = HashSet::new();

    while let Some(cur) = current {
        if cur == folder_id || !visited.insert(cur.clone()) {
            return Ok(true);
        }
        current = conn
            .query_row(
                "SELECT parent_id FROM folders WHERE id = ?1",
                params![cur],
                |row| row.get::<_, Option<String>>(0),
            )
            .optional()
            .map_err(|e| DbError::Internal(e.to_string()))?
            .flatten();
    }

    Ok(false)
}

fn collect_descendant_folder_ids_conn(
    conn: &Connection,
    root_id: &str,
    filter: &str,
) -> Result<Vec<String>, DbError> {
    let mut collected = vec![root_id.to_string()];
    let mut queue = vec![root_id.to_string()];
    let sql = match filter {
        "active" => "SELECT id FROM folders WHERE parent_id = ?1 AND deleted_at IS NULL",
        "trashed" => "SELECT id FROM folders WHERE parent_id = ?1 AND deleted_at IS NOT NULL",
        _ => "SELECT id FROM folders WHERE parent_id = ?1",
    };

    let mut stmt = conn
        .prepare(sql)
        .map_err(|e| DbError::Internal(e.to_string()))?;

    while let Some(current) = queue.pop() {
        let rows = stmt
            .query_map(params![current], |row| row.get::<_, String>(0))
            .map_err(|e| DbError::Internal(e.to_string()))?;
        for row in rows {
            let child_id = row.map_err(|e| DbError::Internal(e.to_string()))?;
            collected.push(child_id.clone());
            queue.push(child_id);
        }
    }

    Ok(collected)
}

fn get_note_by_id_conn(conn: &Connection, id: &str) -> Result<Option<NoteItem>, DbError> {
    let active_lock_map = build_active_folder_lock_map(conn)?;
    let note_opt: Option<NoteItem> = conn
        .query_row(
            "SELECT id, title, content, folder_id, is_favorite, is_pinned, tags, scheduled_date, deleted_at, created_at, updated_at, lock_hash, cover_stamp
             FROM notes
             WHERE id = ?1 AND deleted_at IS NULL",
            params![id],
            |row| {
                let is_fav_int: i64 = row.get(4)?;
                let is_pin_int: i64 = row.get(5)?;
                let tags_raw: Option<String> = row.get(6)?;
                let folder_id: Option<String> = row.get(3)?;
                let lock_hash: Option<String> = row.get(11)?;
                let stamp_raw: Option<String> = row.get(12)?;
                let inherited =
                    find_nearest_locked_folder_id(folder_id.as_deref(), &active_lock_map);
                Ok(NoteItem {
                    id: row.get(0)?,
                    title: row.get(1)?,
                    content: row.get(2)?,
                    folder_id,
                    is_favorite: is_fav_int != 0,
                    is_pinned: is_pin_int != 0,
                    tags: parse_tags_json(tags_raw),
                    scheduled_date: row.get(7)?,
                    cover_stamp: normalize_cover_stamp(stamp_raw.as_deref()),
                    is_locked: lock_hash.is_some(),
                    inherited_lock_folder_id: inherited,
                    attachment_count: 0,
                    attachments: Vec::new(),
                    deleted_at: row.get(8)?,
                    created_at: row.get(9)?,
                    updated_at: row.get(10)?,
                })
            },
        )
        .optional()
        .map_err(|e| DbError::Internal(e.to_string()))?;

    let Some(mut note) = note_opt else {
        return Ok(None);
    };

    let mut stmt = conn
        .prepare(
            "SELECT id, note_id, filename, mime_type, size_bytes, width, height, created_at
             FROM attachments
             WHERE note_id = ?1
             ORDER BY created_at ASC",
        )
        .map_err(|e| DbError::Internal(e.to_string()))?;

    let rows = stmt
        .query_map(params![id], |row| {
            let att_id: String = row.get(0)?;
            Ok(AttachmentItem {
                url: format!("/api/attachments/{att_id}"),
                id: att_id,
                note_id: row.get(1)?,
                filename: row.get(2)?,
                mime_type: row.get(3)?,
                size_bytes: row.get(4)?,
                width: row.get(5)?,
                height: row.get(6)?,
                created_at: row.get(7)?,
            })
        })
        .map_err(|e| DbError::Internal(e.to_string()))?;

    let mut attachments = Vec::new();
    for row in rows {
        attachments.push(row.map_err(|e| DbError::Internal(e.to_string()))?);
    }
    note.attachment_count = attachments.len();
    note.attachments = attachments;

    Ok(Some(note))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_db() -> (DbState, PathBuf) {
        let dir = std::env::temp_dir().join(format!("notes_test_{}", Uuid::new_v4()));
        let state = DbState::open(&dir).expect("open temp db");
        (state, dir)
    }

    #[test]
    fn seeds_initial_workspace_once() {
        let (db, dir) = temp_db();
        let ws = db.get_workspace_data().expect("workspace");
        assert_eq!(ws.folders.len(), 4);
        assert_eq!(ws.notes.len(), 7);
        assert!(ws.trashed_folders.is_empty());
        assert!(ws.trashed_notes.is_empty());
        assert!(ws
            .folders
            .iter()
            .any(|f| f.name == "Ideas" && f.note_count == 0 && f.tab_color == "burgundy"));
        assert!(ws
            .notes
            .iter()
            .any(|n| n.title == "References" && n.is_favorite));

        let db2 = DbState::open(&dir).expect("reopen temp db");
        let ws2 = db2.get_workspace_data().expect("workspace reopen");
        assert_eq!(ws2.folders.len(), 4);
        assert_eq!(ws2.notes.len(), 7);

        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn migrates_legacy_schema_without_new_columns() {
        let dir = std::env::temp_dir().join(format!("notes_legacy_{}", Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        let db_path = dir.join("notes.db");
        {
            let conn = Connection::open(&db_path).unwrap();
            conn.execute_batch(
                "CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
                 INSERT INTO meta VALUES ('seeded', '1');
                 CREATE TABLE folders (
                   id TEXT PRIMARY KEY,
                   name TEXT NOT NULL,
                   parent_id TEXT NULL,
                   created_at TEXT NOT NULL,
                   updated_at TEXT NOT NULL
                 );
                 CREATE TABLE notes (
                   id TEXT PRIMARY KEY,
                   title TEXT NOT NULL,
                   content TEXT NOT NULL DEFAULT '',
                   folder_id TEXT NULL,
                   is_favorite INTEGER NOT NULL DEFAULT 0,
                   created_at TEXT NOT NULL,
                   updated_at TEXT NOT NULL
                 );
                 CREATE TABLE attachments (
                   id TEXT PRIMARY KEY,
                   note_id TEXT NOT NULL,
                   filename TEXT NOT NULL,
                   stored_name TEXT NOT NULL,
                   mime_type TEXT NOT NULL,
                   size_bytes INTEGER NOT NULL,
                   width INTEGER NULL,
                   height INTEGER NULL,
                   created_at TEXT NOT NULL
                 );
                 INSERT INTO folders VALUES ('f1', 'Legacy', NULL, '2025-01-01T00:00:00Z', '2025-01-01T00:00:00Z');
                 INSERT INTO notes VALUES ('n1', 'Legacy Note', 'Hi', 'f1', 0, '2025-01-01T00:00:00Z', '2025-01-01T00:00:00Z');",
            )
            .unwrap();
        }

        let db = DbState::open(&dir).expect("open legacy db");
        let ws = db.get_workspace_data().expect("read migrated workspace");
        assert_eq!(ws.folders.len(), 1);
        assert_eq!(ws.folders[0].tab_color, "burgundy");
        assert_eq!(ws.notes.len(), 1);

        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn folder_cycle_soft_delete_restore_and_empty_trash() {
        let (db, dir) = temp_db();
        let parent = db
            .create_folder("Parent", None, Some("sage"))
            .expect("create parent");
        assert_eq!(parent.tab_color, "sage");

        assert!(matches!(
            db.create_folder("BadColor", None, Some("neon")),
            Err(DbError::BadRequest(_))
        ));

        let child = db
            .create_folder("Child", Some(&parent.id), None)
            .expect("create child");

        assert!(matches!(
            db.update_folder(&parent.id, None, Some(Some(&parent.id)), None, None),
            Err(DbError::BadRequest(_))
        ));
        assert!(matches!(
            db.update_folder(&parent.id, None, Some(Some(&child.id)), None, None),
            Err(DbError::BadRequest(_))
        ));

        let note = db
            .create_note(Some("Inside Child"), Some("Hello"), Some(&child.id), false, false, None, None)
            .expect("create note");
        let att = db
            .add_attachment(
                &note.id,
                b"\x89PNG\r\n\x1a\n123",
                "pic.png",
                "image/png",
                Some(4),
                Some(4),
            )
            .expect("add attachment");

        let (_, att_path) = db
            .get_attachment_with_path(&att.id)
            .expect("lookup")
            .expect("exists");
        assert!(att_path.exists());

        // Soft-delete cascades to trash, keeping file on disk until permanent delete
        assert!(db.delete_folder(&parent.id).expect("soft-delete parent"));
        assert!(att_path.exists());
        assert!(db.get_note_by_id(&note.id).expect("lookup note").is_none());

        let ws_trashed = db.get_workspace_data().expect("trashed workspace");
        assert_eq!(ws_trashed.trashed_folders.len(), 1);
        assert_eq!(ws_trashed.trashed_folders[0].id, parent.id);

        // Restore brings folder hierarchy & note back
        let ws_restored = db
            .restore_items(&[SelectionEntry {
                kind: "folder".to_string(),
                id: parent.id.clone(),
            }])
            .expect("restore");
        assert!(ws_restored.trashed_folders.is_empty());
        assert!(db.get_note_by_id(&note.id).expect("restored note").is_some());

        // Soft-delete again then empty trash deletes disk file permanently
        assert!(db.delete_folder(&parent.id).expect("soft-delete again"));
        let ws_emptied = db.empty_trash().expect("empty trash");
        assert!(ws_emptied.trashed_folders.is_empty());
        assert!(ws_emptied.trashed_notes.is_empty());
        assert!(!att_path.exists());

        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn bulk_ops_and_zip_backup_restore_roundtrip() {
        let (db, dir) = temp_db();
        let f1 = db.create_folder("Batch", None, Some("ochre")).unwrap();
        let n1 = db.create_note(Some("B1"), Some("One"), None, false, false, None, None).unwrap();
        let n2 = db.create_note(Some("B2"), Some("Two"), None, false, false, None, None).unwrap();

        let items = vec![
            SelectionEntry {
                kind: "note".to_string(),
                id: n1.id.clone(),
            },
            SelectionEntry {
                kind: "note".to_string(),
                id: n2.id.clone(),
            },
        ];

        let ws = db
            .bulk_favorite(&[n1.id.clone(), n2.id.clone()], true)
            .expect("bulk favorite");
        assert_eq!(ws.notes.iter().filter(|n| n.is_favorite).count(), 3);

        let ws = db.bulk_move(&items, Some(&f1.id)).expect("bulk move");
        assert_eq!(
            ws.notes
                .iter()
                .filter(|n| n.folder_id.as_deref() == Some(f1.id.as_str()))
                .count(),
            2
        );

        let att = db
            .add_attachment(&n1.id, b"\x89PNG\r\n\x1a\nimg", "a.png", "image/png", None, None)
            .unwrap();
        let zip_bytes = db.create_backup_zip().expect("create backup zip");
        assert!(zip_bytes.starts_with(b"PK\x03\x04"));

        // Mutate state, then restore backup ZIP
        db.bulk_trash(&items).unwrap();
        db.empty_trash().unwrap();
        assert!(db.get_note_by_id(&n1.id).unwrap().is_none());

        let restored = db.restore_backup_zip(&zip_bytes).expect("restore backup zip");
        assert!(restored.notes.iter().any(|n| n.id == n1.id));
        assert!(db.get_attachment_with_path(&att.id).unwrap().is_some());

        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn tags_pin_duplicate_revisions_templates_and_auto_backup_work() {
        let (db, dir) = temp_db();
        let created = db
            .create_note(
                Some("Pinned Spec"),
                Some("Initial body"),
                None,
                false,
                true,
                Some(&["#Alpha".to_string(), "alpha".to_string(), "Beta Tag".to_string()]),
                Some("2026-12-05"),
            )
            .expect("create note");
        assert!(created.is_pinned);
        assert_eq!(created.tags, vec!["alpha".to_string(), "beta-tag".to_string()]);
        assert_eq!(created.scheduled_date.as_deref(), Some("2026-12-05"));

        // Invalid scheduled_date is rejected
        assert!(db
            .create_note(Some("Bad Date"), None, None, false, false, None, Some("2026-02-30"))
            .is_err());

        let att = db
            .add_attachment(&created.id, b"\x89PNG\r\n\x1a\npayload", "snap.png", "image/png", None, None)
            .expect("attach");
        let with_img = db
            .update_note(
                &created.id,
                None,
                Some(&format!("See ![snap.png]({})", att.url)),
                None,
                None,
                None,
                None,
                Some(Some("2026-12-18")),
                Some(Some("book")),
            )
            .expect("update with img");
        assert!(with_img.content.contains(&att.url));
        assert_eq!(with_img.scheduled_date.as_deref(), Some("2026-12-18"));
        assert_eq!(with_img.cover_stamp.as_deref(), Some("book"));

        // Duplicate clones note, scheduled_date, cover_stamp & rewrites attachment URL
        let copy = db
            .duplicate_note(&created.id)
            .expect("duplicate")
            .expect("copy exists");
        assert_ne!(copy.id, created.id);
        assert_eq!(copy.title, "Pinned Spec (Copy)");
        assert_eq!(copy.scheduled_date.as_deref(), Some("2026-12-18"));
        assert_eq!(copy.cover_stamp.as_deref(), Some("book"));
        assert_eq!(copy.attachment_count, 1);
        assert!(!copy.content.contains(&att.id));
        assert!(copy.content.contains(&copy.attachments[0].url));

        // Clear scheduled_date and cover_stamp cleanly
        let cleared = db
            .update_note(&copy.id, None, None, None, None, None, None, Some(None), Some(None))
            .expect("clear scheduled_date");
        assert!(cleared.scheduled_date.is_none());
        assert!(cleared.cover_stamp.is_none());

        // Revisions: save 12 manual snapshots (11 + auto initial), pruned to 10; restore an earlier one
        let mut target_rev_id = String::new();
        for i in 0..12 {
            db.update_note(
                &created.id,
                Some(&format!("Title {i}")),
                Some(&format!("Body {i}")),
                None,
                None,
                None,
                None,
                None,
                None,
            )
            .expect("update for rev");
            let revs = db
                .create_note_revision(&created.id)
                .expect("create rev")
                .expect("note exists");
            if i == 5 {
                target_rev_id = revs[0].id.clone();
            }
            std::thread::sleep(std::time::Duration::from_millis(2));
        }
        let revs = db
            .list_note_revisions(&created.id)
            .expect("list revisions")
            .expect("note exists");
        assert_eq!(revs.len(), 10);
        let restored = db
            .restore_note_revision(&created.id, &target_rev_id)
            .expect("restore rev")
            .expect("restored note");
        assert_eq!(restored.title, "Title 5");
        assert_eq!(restored.content, "Body 5");

        // Templates
        let tpl = db
            .create_template("Daily Standup", "## Yesterday\n- \n", &["daily".to_string()])
            .expect("create template");
        let ws = db.get_workspace_data().expect("workspace");
        assert_eq!(ws.templates.len(), 1);
        assert_eq!(ws.templates[0].name, "Daily Standup");
        assert!(db.delete_template(&tpl.id).expect("delete template"));

        // Auto backups: rolling cap 2 & restore
        for _ in 0..4 {
            db.create_auto_backup().expect("create auto backup");
        }
        let backups = db.list_auto_backups().expect("list auto backups");
        assert_eq!(backups.len(), 2);
        let ensured = db.ensure_auto_backup(60).expect("ensure skipped");
        assert_eq!(ensured.len(), 2);
        assert_eq!(ensured[0].filename, backups[0].filename);
        let ws_after = db
            .restore_auto_backup(&backups[0].filename)
            .expect("restore auto");
        assert!(ws_after.notes.iter().any(|n| n.id == copy.id));

        // Calendar tasks CRUD, note links & recurring completion validation
        let linked = db
            .create_note(Some("OS Syllabus"), Some("# Syllabus"), None, false, false, None, None)
            .expect("create linked note");
        let task = db
            .create_calendar_task(
                "Study OS exam",
                "2026-12-10",
                Some("exam"),
                Some(&linked.id),
                Some("weekly"),
            )
            .expect("create calendar task");
        assert_eq!(task.category, "exam");
        assert_eq!(task.note_id.as_deref(), Some(linked.id.as_str()));
        assert_eq!(task.recurrence, "weekly");
        assert!(!task.completed);
        assert!(db
            .create_calendar_task("Bad cat", "2026-12-10", Some("unknown"), None, None)
            .is_err());

        let updated_task = db
            .update_calendar_task(
                &task.id,
                Some("Submit project"),
                Some("2026-12-14"),
                Some("important"),
                None,
                None,
                None,
                Some(("2026-12-14", true)),
            )
            .expect("update calendar task")
            .expect("task exists");
        assert_eq!(updated_task.title, "Submit project");
        assert_eq!(updated_task.due_date, "2026-12-14");
        assert_eq!(updated_task.category, "important");
        assert_eq!(updated_task.completed_dates, vec!["2026-12-14".to_string()]);

        let ws_tasks = db.get_workspace_data().expect("workspace with tasks");
        assert_eq!(ws_tasks.calendar_tasks.len(), 1);
        assert!(db.delete_calendar_task(&task.id).expect("delete task"));
        assert!(db
            .get_workspace_data()
            .expect("workspace empty tasks")
            .calendar_tasks
            .is_empty());

        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn locks_auto_sync_and_pdf_attachments_work() {
        let base_dir = std::env::temp_dir().join(format!("personal-notes-parity-{}", Uuid::new_v4()));
        let data_dir = base_dir.join("data");
        let db = DbState::open(&data_dir).expect("open db");

        let folder = db.create_folder("PrivateStudy", None, None).expect("folder");
        let child_note = db
            .create_note(
                Some("Exam Answers"),
                Some("Secret notes"),
                Some(&folder.id),
                false,
                false,
                None,
                None,
            )
            .expect("child note");
        let open_note = db
            .create_note(
                Some("Public Summary"),
                Some("Public markdown"),
                None,
                false,
                false,
                None,
                None,
            )
            .expect("public note");

        // Manual lock only when requested
        let lock_res = db
            .manage_folder_lock(&folder.id, "set", Some("1234"), None)
            .expect("set folder lock")
            .expect("folder exists");
        assert!(lock_res.is_locked);
        assert!(matches!(
            db.manage_folder_lock(&folder.id, "verify", Some("9999"), None),
            Err(DbError::Forbidden(_))
        ));
        let ok_verify = db
            .manage_folder_lock(&folder.id, "verify", Some("1234"), None)
            .expect("verify lock")
            .expect("folder exists");
        assert_eq!(ok_verify.unlocked, Some(true));

        let fetched_child = db.get_note_by_id(&child_note.id).unwrap().unwrap();
        assert_eq!(
            fetched_child.inherited_lock_folder_id.as_deref(),
            Some(folder.id.as_str())
        );

        // Auto-sync exports skips locked folder notes
        let sync_res = db.set_auto_sync_exports(true).expect("enable auto sync");
        assert!(sync_res.auto_sync_exports);
        assert!(base_dir.join("exports").join("Public Summary.md").exists());
        assert!(!base_dir
            .join("exports")
            .join("PrivateStudy")
            .join("Exam Answers.md")
            .exists());

        // Rename unlocked note -> stale old export file pruned
        db.update_note(
            &open_note.id,
            Some("Updated Summary"),
            None,
            None,
            None,
            None,
            None,
            None,
            None,
        )
        .expect("rename open note");
        assert!(!base_dir.join("exports").join("Public Summary.md").exists());
        assert!(base_dir.join("exports").join("Updated Summary.md").exists());

        // PDF attachment succeeds; .exe rejected
        let pdf_att = db
            .add_attachment(&open_note.id, b"%PDF-1.4\n%%EOF", "slides.pdf", "application/pdf", None, None)
            .expect("pdf attachment");
        assert_eq!(pdf_att.mime_type, "application/pdf");
        assert!(db
            .add_attachment(&open_note.id, b"MZ", "virus.exe", "application/octet-stream", None, None)
            .is_err());

        // Hints start visible on first install and stay permanently dismissed once hidden
        assert!(!db.get_hints_dismissed().expect("default hints visible"));
        assert!(db.set_hints_dismissed(true).expect("dismiss hints"));
        assert!(db.get_hints_dismissed().expect("dismiss persisted"));
        assert!(db.get_workspace_data().expect("workspace").hints_dismissed);

        // Focus sessions log + 7-day buckets + consecutive streak + validation
        assert!(db.record_focus_session("2026-12-13", 0).is_err());
        assert!(db.record_focus_session("bad-date", 25).is_err());
        db.record_focus_session("2026-12-11", 25).expect("day -2");
        db.record_focus_session("2026-12-12", 50).expect("day -1");
        let stats = db.record_focus_session("2026-12-13", 25).expect("today");
        assert_eq!(stats.today_sessions, 1);
        assert_eq!(stats.today_minutes, 25);
        assert_eq!(stats.week_minutes, 100);
        assert_eq!(stats.streak_days, 3);
        assert_eq!(stats.last7_days.len(), 7);
        assert_eq!(stats.last7_days[6].date_key, "2026-12-13");

        let _ = fs::remove_dir_all(base_dir);
    }

    #[test]
    fn resolve_appdata_prefers_puggynote_or_legacy_fallback() {
        let root = std::env::temp_dir().join(format!("puggynote_appdata_{}", Uuid::new_v4()));
        fs::create_dir_all(&root).expect("create root");

        // Fresh install uses puggyNote/data
        assert_eq!(
            resolve_preferred_appdata_dir(&root),
            root.join("puggyNote").join("data")
        );

        // Existing legacy folder is preserved until puggyNote/data exists
        let legacy = root.join("PersonalNotes").join("data");
        fs::create_dir_all(&legacy).expect("create legacy");
        assert_eq!(resolve_preferred_appdata_dir(&root), legacy);

        // Explicit puggyNote/data wins once created
        let modern = root.join("puggyNote").join("data");
        fs::create_dir_all(&modern).expect("create modern");
        assert_eq!(resolve_preferred_appdata_dir(&root), modern);

        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn prune_orphan_uploads_removes_only_unreferenced_stale_files() {
        let (db, dir) = temp_db();
        let note = db
            .create_note(Some("Assets"), Some("hello"), None, false, false, None, None)
            .expect("create note");
        let att = db
            .add_attachment(&note.id, b"%PDF-1.4\n%%EOF", "keep.pdf", "application/pdf", None, None)
            .expect("add attachment");

        let orphan = db.uploads_dir.join("orphan-file.png");
        fs::write(&orphan, b"stale-bytes").expect("write orphan");

        // Protected when min_age_secs is large and file was just created
        assert_eq!(db.prune_orphan_uploads(3600), 0);
        assert!(orphan.exists());

        // Removed when min_age_secs is 0 while real attachment remains untouched
        assert_eq!(db.prune_orphan_uploads(0), 1);
        assert!(!orphan.exists());
        let stored_files: Vec<_> = fs::read_dir(&db.uploads_dir)
            .expect("read uploads")
            .flatten()
            .filter_map(|e| e.file_name().into_string().ok())
            .collect();
        assert_eq!(stored_files.len(), 1);
        assert!(db.get_attachment_with_path(&att.id).expect("get att").is_some());

        db.shrink_memory();
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn merge_sync_zip_inserts_new_and_respects_newer_timestamps() {
        let (local_db, local_dir) = temp_db();
        let (remote_db, remote_dir) = temp_db();

        let shared = local_db
            .create_note(Some("Shared"), Some("local newer"), None, false, false, None, None)
            .expect("local shared");
        let stale = local_db
            .create_note(Some("Stale"), Some("local older"), None, false, false, None, None)
            .expect("local stale");
        let folder = remote_db
            .create_folder("Tablet Notes", None, Some("sage"))
            .expect("remote folder");
        let remote_only = remote_db
            .create_note(Some("Class 1"), Some("ink"), Some(&folder.id), false, false, None, None)
            .expect("remote only");
        remote_db
            .add_attachment(&remote_only.id, b"pngdata", "pic.png", "image/png", None, None)
            .expect("remote att");

        // Inject shared (older) and stale (newer) into remote DB directly
        remote_db
            .with_conn(|conn| {
                conn.execute(
                    "INSERT INTO notes (id, title, content, folder_id, is_favorite, is_pinned, tags, scheduled_date, cover_stamp, lock_hash, deleted_at, created_at, updated_at)
                     VALUES (?1, 'Shared', 'remote older', NULL, 0, 0, '[]', NULL, NULL, NULL, NULL, '2020-01-01T00:00:00.000Z', '2020-01-01T00:00:00.000Z')",
                    params![shared.id],
                ).map_err(|e| DbError::Internal(e.to_string()))?;
                conn.execute(
                    "INSERT INTO notes (id, title, content, folder_id, is_favorite, is_pinned, tags, scheduled_date, cover_stamp, lock_hash, deleted_at, created_at, updated_at)
                     VALUES (?1, 'Stale', 'remote newer', NULL, 0, 0, '[]', NULL, NULL, NULL, NULL, '2020-01-01T00:00:00.000Z', '2099-01-01T00:00:00.000Z')",
                    params![stale.id],
                ).map_err(|e| DbError::Internal(e.to_string()))?;
                Ok(())
            })
            .expect("seed remote");

        let zip = remote_db.create_backup_zip().expect("zip");
        let stats = local_db.merge_sync_zip(&zip).expect("merge");
        // remote_db also has its own UUID-seeded default folders/notes
        assert!(stats.imported_folders >= 1);
        assert!(stats.workspace.folders.iter().any(|f| f.id == folder.id));
        assert!(stats.imported_notes >= 1);
        assert_eq!(stats.updated_notes, 1);
        assert_eq!(stats.imported_attachments, 1);

        let local_shared = local_db.get_note_by_id(&shared.id).unwrap().unwrap();
        assert_eq!(local_shared.content, "local newer");
        let local_stale = local_db.get_note_by_id(&stale.id).unwrap().unwrap();
        assert_eq!(local_stale.content, "remote newer");
        let local_remote = local_db.get_note_by_id(&remote_only.id).unwrap().unwrap();
        assert_eq!(local_remote.title, "Class 1");

        local_db.shrink_memory();
        remote_db.shrink_memory();
        let _ = fs::remove_dir_all(local_dir);
        let _ = fs::remove_dir_all(remote_dir);
    }

    #[test]
    fn merge_sync_zip_rejects_drive_relative_upload_escape() {
        let (db, dir) = temp_db();
        let mut cursor = Cursor::new(Vec::new());
        {
            let mut zip = ZipWriter::new(&mut cursor);
            let opts = SimpleFileOptions::default().compression_method(CompressionMethod::Stored);
            zip.start_file("uploads/D:evil.png", opts).expect("start");
            zip.write_all(b"bad").expect("write");
            zip.finish().expect("finish");
        }
        assert!(db.merge_sync_zip(&cursor.into_inner()).is_err());
        db.shrink_memory();
        let _ = fs::remove_dir_all(dir);
    }
}
