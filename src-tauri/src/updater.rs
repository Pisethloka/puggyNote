use crate::db::DbState;
use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri_plugin_updater::UpdaterExt;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdaterStatusSnapshot {
    pub supported: bool,
    pub current_version: String,
    pub state: String,
    pub available_version: Option<String>,
    pub notes: Option<String>,
    pub pub_date: Option<String>,
    pub downloaded_bytes: u64,
    pub total_bytes: Option<u64>,
    pub progress_percent: Option<u8>,
    pub error: Option<String>,
    pub last_checked_at: Option<String>,
}

pub fn unsupported_snapshot() -> UpdaterStatusSnapshot {
    UpdaterStatusSnapshot {
        supported: false,
        current_version: env!("CARGO_PKG_VERSION").to_string(),
        state: "idle".to_string(),
        available_version: None,
        notes: None,
        pub_date: None,
        downloaded_bytes: 0,
        total_bytes: None,
        progress_percent: None,
        error: None,
        last_checked_at: None,
    }
}

pub fn compute_progress_percent(downloaded: u64, total: Option<u64>) -> Option<u8> {
    let total_bytes = total?;
    if total_bytes == 0 {
        return None;
    }
    let scaled = (u128::from(downloaded) * 100) / u128::from(total_bytes);
    Some(scaled.min(100) as u8)
}

fn friendly_updater_error(raw: &str) -> String {
    let trimmed = raw.trim();
    let lower = trimmed.to_ascii_lowercase();
    if lower.contains("dns")
        || lower.contains("connect")
        || lower.contains("timed out")
        || lower.contains("timeout")
        || lower.contains("network")
    {
        return "Could not reach the update server. Check your internet connection and try again."
            .to_string();
    }
    if lower.contains("signature") || lower.contains("pubkey") {
        return "Update signature check failed. Please download the installer from GitHub Releases."
            .to_string();
    }
    if lower.contains("404") || lower.contains("not found") {
        return "No update manifest was found yet. Check the GitHub Releases page instead."
            .to_string();
    }
    if trimmed.is_empty() {
        return "Update check failed. Please try again later.".to_string();
    }
    let capped: String = trimmed.chars().take(180).collect();
    capped
}

struct BusyGuard(Arc<AtomicBool>);

impl Drop for BusyGuard {
    fn drop(&mut self) {
        self.0.store(false, Ordering::SeqCst);
    }
}

pub struct DesktopUpdaterController {
    app: tauri::AppHandle,
    port_file: PathBuf,
    db: DbState,
    status: Arc<Mutex<UpdaterStatusSnapshot>>,
    pending_update: Arc<tokio::sync::Mutex<Option<tauri_plugin_updater::Update>>>,
    busy: Arc<AtomicBool>,
}

impl DesktopUpdaterController {
    pub fn new(app: tauri::AppHandle, port_file: PathBuf, db: DbState) -> Self {
        Self {
            app,
            port_file,
            db,
            status: Arc::new(Mutex::new(UpdaterStatusSnapshot {
                supported: true,
                current_version: env!("CARGO_PKG_VERSION").to_string(),
                state: "idle".to_string(),
                available_version: None,
                notes: None,
                pub_date: None,
                downloaded_bytes: 0,
                total_bytes: None,
                progress_percent: None,
                error: None,
                last_checked_at: None,
            })),
            pending_update: Arc::new(tokio::sync::Mutex::new(None)),
            busy: Arc::new(AtomicBool::new(false)),
        }
    }

    pub fn snapshot(&self) -> UpdaterStatusSnapshot {
        self.status
            .lock()
            .map(|g| g.clone())
            .unwrap_or_else(|_| unsupported_snapshot())
    }

    fn update_status<F>(&self, mutate: F)
    where
        F: FnOnce(&mut UpdaterStatusSnapshot),
    {
        if let Ok(mut guard) = self.status.lock() {
            mutate(&mut guard);
        }
    }

    pub async fn check_for_updates(&self) -> UpdaterStatusSnapshot {
        if self.busy.swap(true, Ordering::SeqCst) {
            return self.snapshot();
        }
        let _guard = BusyGuard(Arc::clone(&self.busy));

        self.update_status(|s| {
            s.state = "checking".to_string();
            s.error = None;
            s.downloaded_bytes = 0;
            s.total_bytes = None;
            s.progress_percent = None;
        });

        let checked_at = Utc::now().to_rfc3339();
        let updater = match self.app.updater() {
            Ok(u) => u,
            Err(err) => {
                let message = friendly_updater_error(&err.to_string());
                self.update_status(|s| {
                    s.state = "error".to_string();
                    s.error = Some(message);
                    s.last_checked_at = Some(checked_at);
                });
                return self.snapshot();
            }
        };

        match updater.check().await {
            Ok(Some(update)) => {
                let version = update.version.clone();
                let notes = update.body.clone();
                let pub_date = update.date.map(|d| d.to_string());
                *self.pending_update.lock().await = Some(update);
                self.update_status(|s| {
                    s.state = "available".to_string();
                    s.available_version = Some(version);
                    s.notes = notes;
                    s.pub_date = pub_date;
                    s.error = None;
                    s.last_checked_at = Some(checked_at);
                });
            }
            Ok(None) => {
                *self.pending_update.lock().await = None;
                self.update_status(|s| {
                    s.state = "up-to-date".to_string();
                    s.available_version = None;
                    s.notes = None;
                    s.pub_date = None;
                    s.error = None;
                    s.last_checked_at = Some(checked_at);
                });
            }
            Err(err) => {
                let message = friendly_updater_error(&err.to_string());
                self.update_status(|s| {
                    s.state = "error".to_string();
                    s.error = Some(message);
                    s.last_checked_at = Some(checked_at);
                });
            }
        }

        self.snapshot()
    }

    pub async fn start_install(self: &Arc<Self>) -> Result<UpdaterStatusSnapshot, String> {
        if self.busy.swap(true, Ordering::SeqCst) {
            return Err("An update check or download is already in progress.".to_string());
        }

        let maybe_update = {
            let mut slot = self.pending_update.lock().await;
            slot.take()
        };

        let update = match maybe_update {
            Some(found) => found,
            None => {
                let updater = match self.app.updater() {
                    Ok(u) => u,
                    Err(err) => {
                        let msg = friendly_updater_error(&err.to_string());
                        self.update_status(|s| {
                            s.state = "error".to_string();
                            s.error = Some(msg.clone());
                        });
                        self.busy.store(false, Ordering::SeqCst);
                        return Err(msg);
                    }
                };
                match updater.check().await {
                    Ok(Some(found)) => found,
                    Ok(None) => {
                        let now = Utc::now().to_rfc3339();
                        self.update_status(|s| {
                            s.state = "up-to-date".to_string();
                            s.available_version = None;
                            s.notes = None;
                            s.pub_date = None;
                            s.error = None;
                            s.last_checked_at = Some(now);
                        });
                        self.busy.store(false, Ordering::SeqCst);
                        return Ok(self.snapshot());
                    }
                    Err(err) => {
                        let msg = friendly_updater_error(&err.to_string());
                        self.update_status(|s| {
                            s.state = "error".to_string();
                            s.error = Some(msg.clone());
                        });
                        self.busy.store(false, Ordering::SeqCst);
                        return Err(msg);
                    }
                }
            }
        };

        let version = update.version.clone();
        let notes = update.body.clone();
        let pub_date = update.date.map(|d| d.to_string());
        self.update_status(|s| {
            s.state = "downloading".to_string();
            s.available_version = Some(version);
            s.notes = notes;
            s.pub_date = pub_date;
            s.downloaded_bytes = 0;
            s.total_bytes = None;
            s.progress_percent = Some(0);
            s.error = None;
        });

        let controller = Arc::clone(self);
        tauri::async_runtime::spawn(async move {
            let _guard = BusyGuard(Arc::clone(&controller.busy));
            let progress_ctrl = Arc::clone(&controller);
            let finish_ctrl = Arc::clone(&controller);
            let mut downloaded: u64 = 0;
            let mut last_pct: Option<u8> = None;
            let mut last_emit: Option<std::time::Instant> = None;

            let result = update
                .download_and_install(
                    move |chunk_len, content_len| {
                        downloaded = downloaded.saturating_add(chunk_len as u64);
                        let pct = compute_progress_percent(downloaded, content_len);
                        let now = std::time::Instant::now();
                        let should_emit = last_emit
                            .map(|prev| now.duration_since(prev) >= std::time::Duration::from_millis(80))
                            .unwrap_or(true)
                            || pct != last_pct;
                        if should_emit {
                            last_pct = pct;
                            last_emit = Some(now);
                            progress_ctrl.update_status(|s| {
                                s.state = "downloading".to_string();
                                s.downloaded_bytes = downloaded;
                                s.total_bytes = content_len;
                                s.progress_percent = pct;
                            });
                        }
                    },
                    move || {
                        finish_ctrl.update_status(|s| {
                            s.state = "installing".to_string();
                            s.progress_percent = Some(100);
                        });
                        finish_ctrl.db.compact_for_shutdown();
                        let _ = std::fs::remove_file(&finish_ctrl.port_file);
                    },
                )
                .await;

            match result {
                Ok(()) => {
                    controller.app.restart();
                }
                Err(err) => {
                    let message = friendly_updater_error(&err.to_string());
                    controller.update_status(|s| {
                        s.state = "error".to_string();
                        s.error = Some(message);
                    });
                }
            }
        });

        Ok(self.snapshot())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compute_progress_percent_handles_edge_cases() {
        assert_eq!(compute_progress_percent(0, None), None);
        assert_eq!(compute_progress_percent(500, Some(0)), None);
        assert_eq!(compute_progress_percent(0, Some(1000)), Some(0));
        assert_eq!(compute_progress_percent(250, Some(1000)), Some(25));
        assert_eq!(compute_progress_percent(999, Some(1000)), Some(99));
        assert_eq!(compute_progress_percent(1000, Some(1000)), Some(100));
        assert_eq!(compute_progress_percent(1500, Some(1000)), Some(100));
    }

    #[test]
    fn unsupported_snapshot_serializes_expected_camel_case_shape() {
        let snap = unsupported_snapshot();
        assert!(!snap.supported);
        assert_eq!(snap.current_version, env!("CARGO_PKG_VERSION"));
        assert_eq!(snap.state, "idle");
        let json = serde_json::to_value(&snap).expect("serialize snapshot");
        assert_eq!(json["supported"], serde_json::json!(false));
        assert_eq!(json["currentVersion"], serde_json::json!(env!("CARGO_PKG_VERSION")));
        assert_eq!(json["downloadedBytes"], serde_json::json!(0));
        assert!(json.get("availableVersion").is_some());
        assert!(json.get("progressPercent").is_some());
        assert!(json.get("lastCheckedAt").is_some());
    }
}
