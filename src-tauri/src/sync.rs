use crate::db::{DbError, DbState, SyncMergeStats};
use axum::body::Body;
use axum::extract::{DefaultBodyLimit, Multipart, Query, State};
use axum::http::{header, HeaderValue, StatusCode};
use axum::response::{Html, IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::io::{Read, Write};
use std::net::{IpAddr, Ipv4Addr, SocketAddr, TcpStream, UdpSocket};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::sync::oneshot;
use uuid::Uuid;

const DEFAULT_SYNC_PORT: u16 = 45821;
const MAX_SYNC_ZIP_BYTES: usize = 55 * 1024 * 1024;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncSessionInfo {
    pub active: bool,
    pub pin: Option<String>,
    pub ip: Option<String>,
    pub port: Option<u16>,
    pub portal_url: Option<String>,
}

struct ActiveLanServer {
    pin: String,
    ip: String,
    port: u16,
    shutdown_tx: oneshot::Sender<()>,
}

#[derive(Clone, Default)]
pub struct SyncSessionController {
    inner: Arc<Mutex<Option<ActiveLanServer>>>,
}

#[derive(Clone)]
struct LanState {
    db: DbState,
    pin: String,
}

#[derive(Deserialize)]
struct PinQuery {
    pin: Option<String>,
}

fn generate_six_digit_pin() -> String {
    let id = Uuid::new_v4();
    let b = id.as_bytes();
    let num = u32::from_le_bytes([b[0], b[1], b[2], b[3]]);
    format!("{:06}", (num % 900_000) + 100_000)
}

fn detect_local_ipv4() -> String {
    if let Ok(sock) = UdpSocket::bind("0.0.0.0:0") {
        if sock.connect("8.8.8.8:80").is_ok() {
            if let Ok(addr) = sock.local_addr() {
                if let IpAddr::V4(ipv4) = addr.ip() {
                    if !ipv4.is_loopback() && !ipv4.is_unspecified() {
                        return ipv4.to_string();
                    }
                }
            }
        }
    }
    "127.0.0.1".to_string()
}

fn constant_time_eq(a: &str, b: &str) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (x, y) in a.bytes().zip(b.bytes()) {
        diff |= x ^ y;
    }
    diff == 0
}

impl SyncSessionController {
    pub fn status(&self) -> SyncSessionInfo {
        let guard = self.inner.lock().ok();
        if let Some(Some(active)) = guard.as_deref() {
            return SyncSessionInfo {
                active: true,
                pin: Some(active.pin.clone()),
                ip: Some(active.ip.clone()),
                port: Some(active.port),
                portal_url: Some(format!("http://{}:{}/sync", active.ip, active.port)),
            };
        }
        SyncSessionInfo {
            active: false,
            pin: None,
            ip: None,
            port: None,
            portal_url: None,
        }
    }

    pub async fn start(&self, db: DbState) -> Result<SyncSessionInfo, DbError> {
        {
            let guard = self
                .inner
                .lock()
                .map_err(|_| DbError::Internal("Sync controller poisoned.".to_string()))?;
            if let Some(active) = guard.as_ref() {
                return Ok(SyncSessionInfo {
                    active: true,
                    pin: Some(active.pin.clone()),
                    ip: Some(active.ip.clone()),
                    port: Some(active.port),
                    portal_url: Some(format!("http://{}:{}/sync", active.ip, active.port)),
                });
            }
        }

        let listener = match tokio::net::TcpListener::bind(("0.0.0.0", DEFAULT_SYNC_PORT)).await {
            Ok(l) => l,
            Err(_) => tokio::net::TcpListener::bind(("0.0.0.0", 0))
                .await
                .map_err(|e| DbError::Internal(format!("Could not bind Wi-Fi sync port: {e}")))?,
        };
        let port = listener
            .local_addr()
            .map_err(|e| DbError::Internal(e.to_string()))?
            .port();
        let ip = detect_local_ipv4();
        let pin = generate_six_digit_pin();
        let (tx, rx) = oneshot::channel::<()>();

        let lan_state = LanState {
            db,
            pin: pin.clone(),
        };
        let router = Router::new()
            .route("/sync", get(lan_portal_html))
            .route("/api/sync/export", get(lan_export_zip))
            .route(
                "/api/sync/merge",
                post(lan_merge_zip).layer(DefaultBodyLimit::max(MAX_SYNC_ZIP_BYTES)),
            )
            .with_state(lan_state);

        tokio::spawn(async move {
            let _ = axum::serve(listener, router)
                .with_graceful_shutdown(async {
                    let _ = rx.await;
                })
                .await;
        });

        let info = SyncSessionInfo {
            active: true,
            pin: Some(pin.clone()),
            ip: Some(ip.clone()),
            port: Some(port),
            portal_url: Some(format!("http://{ip}:{port}/sync")),
        };

        let mut guard = self
            .inner
            .lock()
            .map_err(|_| DbError::Internal("Sync controller poisoned.".to_string()))?;
        *guard = Some(ActiveLanServer {
            pin,
            ip,
            port,
            shutdown_tx: tx,
        });

        Ok(info)
    }

    pub fn stop(&self) -> SyncSessionInfo {
        if let Ok(mut guard) = self.inner.lock() {
            if let Some(active) = guard.take() {
                let _ = active.shutdown_tx.send(());
            }
        }
        SyncSessionInfo {
            active: false,
            pin: None,
            ip: None,
            port: None,
            portal_url: None,
        }
    }
}

async fn lan_portal_html() -> Html<&'static str> {
    Html(LAN_SYNC_PORTAL_HTML)
}

async fn lan_export_zip(
    State(state): State<LanState>,
    Query(query): Query<PinQuery>,
) -> Response {
    let provided = query.pin.as_deref().unwrap_or("").trim();
    if !constant_time_eq(provided, &state.pin) {
        return (
            StatusCode::UNAUTHORIZED,
            Json(json!({ "error": "Invalid 6-digit sync PIN." })),
        )
            .into_response();
    }
    match state.db.create_backup_zip() {
        Ok(bytes) => {
            let len = bytes.len();
            let mut res = Response::new(Body::from(bytes));
            *res.status_mut() = StatusCode::OK;
            let headers = res.headers_mut();
            headers.insert(
                header::CONTENT_TYPE,
                HeaderValue::from_static("application/zip"),
            );
            headers.insert(
                header::CONTENT_DISPOSITION,
                HeaderValue::from_static("attachment; filename=\"puggynote-sync.zip\""),
            );
            if let Ok(cl) = HeaderValue::from_str(&len.to_string()) {
                headers.insert(header::CONTENT_LENGTH, cl);
            }
            res
        }
        Err(err) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "error": err.to_string() })),
        )
            .into_response(),
    }
}

async fn lan_merge_zip(
    State(state): State<LanState>,
    Query(query): Query<PinQuery>,
    mut multipart: Multipart,
) -> Response {
    let provided = query.pin.as_deref().unwrap_or("").trim();
    if !constant_time_eq(provided, &state.pin) {
        return (
            StatusCode::UNAUTHORIZED,
            Json(json!({ "error": "Invalid 6-digit sync PIN." })),
        )
            .into_response();
    }

    let mut zip_bytes: Option<Vec<u8>> = None;
    loop {
        match multipart.next_field().await {
            Ok(Some(field)) => {
                if field.name().unwrap_or("") == "file" {
                    match field.bytes().await {
                        Ok(b) => zip_bytes = Some(b.to_vec()),
                        Err(err) => {
                            return (
                                StatusCode::BAD_REQUEST,
                                Json(json!({ "error": format!("Upload stream error: {err}") })),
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
                    Json(json!({ "error": format!("Invalid multipart upload: {err}") })),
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

    match state.db.merge_sync_zip(&bytes) {
        Ok(stats) => (StatusCode::OK, Json(stats)).into_response(),
        Err(err) => (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": err.to_string() })),
        )
            .into_response(),
    }
}

fn parse_private_peer_addr(raw: &str) -> Result<SocketAddr, DbError> {
    let cleaned = raw
        .trim()
        .trim_start_matches("http://")
        .trim_start_matches("https://")
        .split('/')
        .next()
        .unwrap_or("")
        .trim();

    if cleaned.is_empty() {
        return Err(DbError::BadRequest(
            "Enter the peer device address (e.g. 192.168.1.42:45821).".to_string(),
        ));
    }

    let (host_str, port) = if let Some((h, p)) = cleaned.rsplit_once(':') {
        let parsed_port = p
            .parse::<u16>()
            .map_err(|_| DbError::BadRequest("Invalid peer port number.".to_string()))?;
        (h.trim(), parsed_port)
    } else {
        (cleaned, DEFAULT_SYNC_PORT)
    };

    let ip: Ipv4Addr = host_str.parse().map_err(|_| {
        DbError::BadRequest(
            "Enter a local Wi-Fi IPv4 address (for example 192.168.1.42).".to_string(),
        )
    })?;

    if ip.is_link_local() || (!ip.is_private() && !ip.is_loopback()) {
        return Err(DbError::Forbidden(
            "Wi-Fi sync only connects to private local network IP addresses.".to_string(),
        ));
    }

    Ok(SocketAddr::new(IpAddr::V4(ip), port))
}

fn decode_chunked_body(raw: &[u8]) -> Result<Vec<u8>, DbError> {
    let mut out = Vec::new();
    let mut pos = 0usize;
    while pos < raw.len() {
        let Some(rel_end) = raw[pos..].windows(2).position(|w| w == b"\r\n") else {
            return Err(DbError::Internal("Incomplete chunked HTTP response.".to_string()));
        };
        let line = std::str::from_utf8(&raw[pos..pos + rel_end])
            .unwrap_or("")
            .split(';')
            .next()
            .unwrap_or("")
            .trim();
        let size = usize::from_str_radix(line, 16)
            .map_err(|_| DbError::Internal("Invalid HTTP chunk size.".to_string()))?;
        pos += rel_end + 2;
        if size == 0 {
            break;
        }
        if pos + size > raw.len() {
            return Err(DbError::Internal("Truncated HTTP chunk body.".to_string()));
        }
        out.extend_from_slice(&raw[pos..pos + size]);
        pos += size + 2;
    }
    Ok(out)
}

fn read_http_response(stream: &mut TcpStream) -> Result<(u16, Vec<u8>), DbError> {
    let mut buf = Vec::new();
    let mut tmp = [0u8; 8192];
    loop {
        match stream.read(&mut tmp) {
            Ok(0) => break,
            Ok(n) => {
                buf.extend_from_slice(&tmp[..n]);
                if buf.len() > MAX_SYNC_ZIP_BYTES + 65536 {
                    return Err(DbError::BadRequest("Peer sync payload exceeds 55 MB.".to_string()));
                }
            }
            Err(err) => {
                return Err(DbError::Internal(format!("Failed reading peer response: {err}")));
            }
        }
    }

    let Some(header_end) = buf.windows(4).position(|w| w == b"\r\n\r\n") else {
        return Err(DbError::Internal("Peer returned invalid HTTP response.".to_string()));
    };
    let headers_str = String::from_utf8_lossy(&buf[..header_end]);
    let body_slice = &buf[header_end + 4..];

    let status = headers_str
        .lines()
        .next()
        .and_then(|l| l.split_whitespace().nth(1))
        .and_then(|s| s.parse::<u16>().ok())
        .unwrap_or(500);

    let is_chunked = headers_str
        .to_ascii_lowercase()
        .contains("transfer-encoding: chunked");
    let body = if is_chunked {
        decode_chunked_body(body_slice)?
    } else {
        body_slice.to_vec()
    };
    Ok((status, body))
}

pub fn sync_with_peer(db: &DbState, peer_input: &str, pin: &str) -> Result<SyncMergeStats, DbError> {
    let clean_pin = pin.trim();
    if clean_pin.len() != 6 || !clean_pin.bytes().all(|b| b.is_ascii_digit()) {
        return Err(DbError::BadRequest("Enter the 6-digit numeric PIN shown on the peer device.".to_string()));
    }

    let addr = parse_private_peer_addr(peer_input)?;

    // 1. Pull peer backup ZIP & merge into local DB
    let peer_zip = {
        let mut stream = TcpStream::connect_timeout(&addr, Duration::from_secs(6))
            .map_err(|e| DbError::Internal(format!("Could not connect to peer {addr}: {e}")))?;
        let _ = stream.set_read_timeout(Some(Duration::from_secs(20)));
        let _ = stream.set_write_timeout(Some(Duration::from_secs(10)));

        let req = format!(
            "GET /api/sync/export?pin={clean_pin} HTTP/1.1\r\nHost: {addr}\r\nConnection: close\r\n\r\n"
        );
        stream
            .write_all(req.as_bytes())
            .map_err(|e| DbError::Internal(format!("Failed contacting peer: {e}")))?;
        let (status, body) = read_http_response(&mut stream)?;
        if status == 401 {
            return Err(DbError::Forbidden("Incorrect 6-digit sync PIN on peer device.".to_string()));
        }
        if status != 200 {
            return Err(DbError::Internal(format!(
                "Peer sync export failed with status {status}."
            )));
        }
        body
    };

    let mut stats = db.merge_sync_zip(&peer_zip)?;

    // 2. Push our local backup ZIP so peer merges our notes too
    let my_zip = db.create_backup_zip()?;
    let boundary = format!("----puggySync{}", Uuid::new_v4().simple());
    let mut part_head = format!(
        "--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"sync.zip\"\r\nContent-Type: application/zip\r\n\r\n"
    )
    .into_bytes();
    let part_tail = format!("\r\n--{boundary}--\r\n").into_bytes();
    let content_len = part_head.len() + my_zip.len() + part_tail.len();

    let mut stream = TcpStream::connect_timeout(&addr, Duration::from_secs(6))
        .map_err(|e| DbError::Internal(format!("Could not push sync back to peer {addr}: {e}")))?;
    let _ = stream.set_read_timeout(Some(Duration::from_secs(25)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(20)));

    let req_headers = format!(
        "POST /api/sync/merge?pin={clean_pin} HTTP/1.1\r\nHost: {addr}\r\nContent-Type: multipart/form-data; boundary={boundary}\r\nContent-Length: {content_len}\r\nConnection: close\r\n\r\n"
    );
    stream
        .write_all(req_headers.as_bytes())
        .map_err(|e| DbError::Internal(e.to_string()))?;
    stream
        .write_all(&part_head)
        .map_err(|e| DbError::Internal(e.to_string()))?;
    stream
        .write_all(&my_zip)
        .map_err(|e| DbError::Internal(e.to_string()))?;
    stream
        .write_all(&part_tail)
        .map_err(|e| DbError::Internal(e.to_string()))?;

    part_head.clear();
    let (push_status, _) = read_http_response(&mut stream)?;
    if push_status != 200 {
        return Err(DbError::Internal(format!(
            "Pulled notes locally, but peer rejected push ({push_status})."
        )));
    }

    stats.workspace = db.get_workspace_data()?;
    Ok(stats)
}

const LAN_SYNC_PORTAL_HTML: &str = r#"<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>puggyNote Wi-Fi Sync</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #141416; color: #f4f4f5; margin: 0; padding: 24px; display: flex; justify-content: center; }
    .card { width: 100%; max-width: 440px; background: #1e1e22; border: 1px solid #2e2e36; border-radius: 16px; padding: 20px; box-shadow: 0 12px 32px rgba(0,0,0,0.35); }
    h1 { font-size: 18px; margin: 0 0 6px; }
    p { font-size: 13px; color: #a1a1aa; margin: 0 0 16px; line-height: 1.5; }
    label { display: block; font-size: 12px; font-weight: 600; margin-bottom: 6px; color: #d4d4d8; }
    input[type=text], input[type=file] { width: 100%; box-sizing: border-box; padding: 11px 12px; border-radius: 10px; border: 1px solid #3f3f46; background: #141416; color: #ffffff; font-size: 14px; margin-bottom: 14px; }
    button { width: 100%; min-height: 44px; border: 0; border-radius: 10px; font-size: 14px; font-weight: 600; cursor: pointer; margin-bottom: 10px; }
    .primary { background: #b5485d; color: #fff; }
    .secondary { background: #27272d; color: #f4f4f5; border: 1px solid #3f3f46; }
    #status { margin-top: 10px; font-size: 13px; color: #e4e4e7; white-space: pre-wrap; }
  </style>
</head>
<body>
  <div class="card">
    <h1>puggyNote Local Wi-Fi Sync</h1>
    <p>Keep the Sync dialog open on your tablet or phone, enter the 6-digit PIN below, then download or merge your notes ZIP over local Wi-Fi.</p>
    <label for="pin">6-Digit Sync PIN</label>
    <input id="pin" type="text" maxlength="6" placeholder="e.g. 482910" inputmode="numeric" />
    <button class="secondary" onclick="downloadZip()">Download Device Notes (.zip)</button>
    <label for="zipfile" style="margin-top:8px;">Upload & Merge PC Backup (.zip)</label>
    <input id="zipfile" type="file" accept=".zip" />
    <button class="primary" onclick="uploadZip()">Merge into Device</button>
    <div id="status"></div>
  </div>
  <script>
    function getPin() { return document.getElementById('pin').value.trim(); }
    function setStatus(msg) { document.getElementById('status').textContent = msg; }
    function downloadZip() {
      const pin = getPin();
      if (pin.length !== 6) { setStatus('Enter the 6-digit PIN first.'); return; }
      window.location.href = '/api/sync/export?pin=' + encodeURIComponent(pin);
      setStatus('Downloading backup ZIP...');
    }
    async function uploadZip() {
      const pin = getPin();
      const input = document.getElementById('zipfile');
      if (pin.length !== 6) { setStatus('Enter the 6-digit PIN first.'); return; }
      if (!input.files || !input.files[0]) { setStatus('Choose a .zip file first.'); return; }
      const form = new FormData();
      form.append('file', input.files[0]);
      setStatus('Merging notes over Wi-Fi...');
      const res = await fetch('/api/sync/merge?pin=' + encodeURIComponent(pin), { method: 'POST', body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setStatus(data.error || 'Merge failed.'); return; }
      setStatus('Merged: ' + data.importedNotes + ' new notes, ' + data.updatedNotes + ' updated notes, ' + data.importedFolders + ' folders.');
    }
  </script>
</body>
</html>
"#;
