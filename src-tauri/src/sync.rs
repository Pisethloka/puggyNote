use crate::db::{DbError, DbState, SyncMergeStats};
use axum::body::Body;
use axum::extract::{DefaultBodyLimit, Multipart, Query, State};
use axum::http::{header, HeaderValue, StatusCode};
use axum::response::{Html, IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::io::{Read, Write};
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr, TcpStream, UdpSocket};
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

const MAX_LAN_PIN_FAILURES: u32 = 10;

#[derive(Clone)]
struct LanState {
    db: DbState,
    pin: String,
    failed_attempts: Arc<Mutex<u32>>,
}

fn check_lan_pin(state: &LanState, provided: &str) -> Result<(), Response> {
    {
        let fails = state.failed_attempts.lock().map(|g| *g).unwrap_or(MAX_LAN_PIN_FAILURES);
        if fails >= MAX_LAN_PIN_FAILURES {
            return Err((
                StatusCode::TOO_MANY_REQUESTS,
                Json(json!({ "error": "Too many wrong PIN attempts. Restart sharing to get a new PIN." })),
            )
                .into_response());
        }
    }
    if constant_time_eq(provided.trim(), &state.pin) {
        return Ok(());
    }
    if let Ok(mut fails) = state.failed_attempts.lock() {
        *fails = fails.saturating_add(1);
    }
    Err((
        StatusCode::UNAUTHORIZED,
        Json(json!({ "error": "Invalid 6-digit sync PIN." })),
    )
        .into_response())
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
            failed_attempts: Arc::new(Mutex::new(0)),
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
    if let Err(resp) = check_lan_pin(&state, query.pin.as_deref().unwrap_or("")) {
        return resp;
    }
    let db = state.db.clone();
    match tokio::task::spawn_blocking(move || db.create_backup_zip()).await {
        Ok(Ok(bytes)) => {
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
        Ok(Err(err)) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "error": err.to_string() })),
        )
            .into_response(),
        Err(err) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "error": format!("Sync export worker failed: {err}") })),
        )
            .into_response(),
    }
}

async fn lan_merge_zip(
    State(state): State<LanState>,
    Query(query): Query<PinQuery>,
    mut multipart: Multipart,
) -> Response {
    if let Err(resp) = check_lan_pin(&state, query.pin.as_deref().unwrap_or("")) {
        return resp;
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

    let db = state.db.clone();
    match tokio::task::spawn_blocking(move || db.merge_sync_zip(&bytes)).await {
        Ok(Ok(stats)) => (StatusCode::OK, Json(stats)).into_response(),
        Ok(Err(err)) => (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": err.to_string() })),
        )
            .into_response(),
        Err(err) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "error": format!("Sync merge worker failed: {err}") })),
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

    let is_chunked = headers_str.lines().skip(1).any(|line| {
        if let Some((k, v)) = line.split_once(':') {
            k.trim().eq_ignore_ascii_case("transfer-encoding")
                && v.to_ascii_lowercase().contains("chunked")
        } else {
            false
        }
    });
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
        return Err(DbError::BadRequest(
            "Enter the 6-digit numeric PIN shown on the peer device.".to_string(),
        ));
    }

    let addr = parse_private_peer_addr(peer_input)?;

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
            return Err(DbError::Forbidden(
                "Incorrect 6-digit sync PIN on peer device.".to_string(),
            ));
        }
        if status != 200 {
            return Err(DbError::Internal(format!(
                "Peer sync export failed with status {status}."
            )));
        }
        body
    };

    let mut stats = db.merge_sync_zip(&peer_zip)?;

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

fn base64_encode(input: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(input.len().div_ceil(3) * 4);
    for chunk in input.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let triple = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((triple >> 18) & 0x3f) as usize] as char);
        out.push(TABLE[((triple >> 12) & 0x3f) as usize] as char);
        if chunk.len() > 1 {
            out.push(TABLE[((triple >> 6) & 0x3f) as usize] as char);
        } else {
            out.push('=');
        }
        if chunk.len() > 2 {
            out.push(TABLE[(triple & 0x3f) as usize] as char);
        } else {
            out.push('=');
        }
    }
    out
}

fn b64_val(b: u8) -> Option<u32> {
    match b {
        b'A'..=b'Z' => Some((b - b'A') as u32),
        b'a'..=b'z' => Some((b - b'a' + 26) as u32),
        b'0'..=b'9' => Some((b - b'0' + 52) as u32),
        b'+' => Some(62),
        b'/' => Some(63),
        _ => None,
    }
}

fn base64_decode(input: &str) -> Result<Vec<u8>, DbError> {
    const MAX_BASE64_LEN: usize = 76 * 1024 * 1024;
    if input.len() > MAX_BASE64_LEN {
        return Err(DbError::BadRequest("Base64 upload payload exceeds limit.".to_string()));
    }
    let bytes: Vec<u8> = input
        .bytes()
        .filter(|b| !b.is_ascii_whitespace())
        .collect();
    if bytes.is_empty() {
        return Ok(Vec::new());
    }
    if bytes.len() % 4 != 0 {
        return Err(DbError::BadRequest("Invalid base64 upload payload.".to_string()));
    }
    let mut out = Vec::with_capacity((bytes.len() / 4) * 3);
    let last_chunk_idx = bytes.len() / 4 - 1;
    for (idx, chunk) in bytes.chunks_exact(4).enumerate() {
        let v0 = b64_val(chunk[0])
            .ok_or_else(|| DbError::BadRequest("Invalid base64 character.".to_string()))?;
        let v1 = b64_val(chunk[1])
            .ok_or_else(|| DbError::BadRequest("Invalid base64 character.".to_string()))?;
        let pad2 = chunk[2] == b'=';
        let pad3 = chunk[3] == b'=';
        if (pad2 || pad3) && idx != last_chunk_idx {
            return Err(DbError::BadRequest("Invalid base64 padding.".to_string()));
        }
        if pad2 && !pad3 {
            return Err(DbError::BadRequest("Invalid base64 padding.".to_string()));
        }
        let v2 = if pad2 {
            0
        } else {
            b64_val(chunk[2])
                .ok_or_else(|| DbError::BadRequest("Invalid base64 character.".to_string()))?
        };
        let v3 = if pad3 {
            0
        } else {
            b64_val(chunk[3])
                .ok_or_else(|| DbError::BadRequest("Invalid base64 character.".to_string()))?
        };
        let triple = (v0 << 18) | (v1 << 12) | (v2 << 6) | v3;
        out.push(((triple >> 16) & 0xff) as u8);
        if !pad2 {
            out.push(((triple >> 8) & 0xff) as u8);
        }
        if !pad3 {
            out.push((triple & 0xff) as u8);
        }
    }
    Ok(out)
}

fn is_blocked_cloud_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => v4.is_loopback() || v4.is_link_local() || v4.is_unspecified(),
        IpAddr::V6(v6) => {
            if let Some(mapped) = v6.to_ipv4_mapped() {
                return mapped.is_loopback() || mapped.is_link_local() || mapped.is_unspecified();
            }
            let segs = v6.segments();
            let is_link_local = (segs[0] & 0xffc0) == 0xfe80;
            v6 == Ipv6Addr::LOCALHOST || v6.is_unspecified() || is_link_local
        }
    }
}

fn validate_webdav_url(raw_url: &str) -> Result<(String, String, u16), DbError> {
    let trimmed = raw_url.trim();
    let parsed = reqwest::Url::parse(trimmed)
        .map_err(|_| DbError::BadRequest("Invalid WebDAV server URL.".to_string()))?;
    if parsed.scheme() != "https" && parsed.scheme() != "http" {
        return Err(DbError::BadRequest(
            "WebDAV URL must start with https:// or http://.".to_string(),
        ));
    }
    if !parsed.username().is_empty() || parsed.password().is_some() {
        return Err(DbError::BadRequest(
            "Do not embed credentials inside the WebDAV URL.".to_string(),
        ));
    }
    let Some(host_str) = parsed.host_str() else {
        return Err(DbError::BadRequest("WebDAV URL is missing a host.".to_string()));
    };
    let host_clean = host_str.trim_matches(['[', ']']).to_ascii_lowercase();
    let port = parsed
        .port_or_known_default()
        .ok_or_else(|| DbError::BadRequest("Invalid WebDAV port.".to_string()))?;

    if host_clean.is_empty()
        || host_clean == "localhost"
        || host_clean.ends_with(".localhost")
    {
        return Err(DbError::Forbidden(
            "WebDAV cloud sync cannot target localhost or loopback addresses.".to_string(),
        ));
    }

    if let Ok(ip) = host_clean.parse::<IpAddr>() {
        if is_blocked_cloud_ip(ip) {
            return Err(DbError::Forbidden(
                "WebDAV cloud sync cannot target loopback or link-local addresses.".to_string(),
            ));
        }
    }

    Ok((parsed.to_string(), host_clean, port))
}

pub async fn cloud_webdav_proxy(
    action: &str,
    raw_url: &str,
    auth_header: &str,
    base64_body: Option<&str>,
) -> Result<Value, DbError> {
    let (url, host, port) = validate_webdav_url(raw_url)?;

    let mut client_builder = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(15))
        .timeout(Duration::from_secs(30))
        .redirect(reqwest::redirect::Policy::none());

    if host.parse::<IpAddr>().is_err() {
        let addrs: Vec<SocketAddr> = tokio::net::lookup_host((host.as_str(), port))
            .await
            .map_err(|e| DbError::Internal(format!("Could not resolve WebDAV host: {e}")))?
            .collect();
        if addrs.is_empty() {
            return Err(DbError::Internal("WebDAV host did not resolve to any address.".to_string()));
        }
        for addr in &addrs {
            if is_blocked_cloud_ip(addr.ip()) {
                return Err(DbError::Forbidden(
                    "WebDAV host resolved to a blocked loopback or link-local address.".to_string(),
                ));
            }
        }
        // Pin validated SocketAddrs to prevent DNS rebinding TOCTOU
        client_builder = client_builder.resolve_to_addrs(&host, &addrs);
    }

    let client = client_builder
        .build()
        .map_err(|e| DbError::Internal(format!("Failed to initialize HTTP client: {e}")))?;

    match action {
        "download" => {
            let mut req = client.get(&url);
            if !auth_header.trim().is_empty() {
                req = req.header(reqwest::header::AUTHORIZATION, auth_header.trim());
            }
            let mut res = req
                .send()
                .await
                .map_err(|e| DbError::Internal(format!("WebDAV download failed: {e}")))?;
            let status = res.status().as_u16();
            if status == 404 {
                return Ok(json!({ "status": 404, "base64": "" }));
            }
            if !(200..300).contains(&status) {
                return Err(DbError::Internal(format!(
                    "Remote server returned HTTP {status}."
                )));
            }
            if let Some(cl) = res.content_length() {
                if cl > MAX_SYNC_ZIP_BYTES as u64 {
                    return Err(DbError::BadRequest(
                        "Remote sync archive exceeds 55 MB limit.".to_string(),
                    ));
                }
            }
            let mut bytes = Vec::new();
            while let Some(chunk) = res
                .chunk()
                .await
                .map_err(|e| DbError::Internal(format!("Failed reading remote archive: {e}")))?
            {
                if bytes.len().saturating_add(chunk.len()) > MAX_SYNC_ZIP_BYTES {
                    return Err(DbError::BadRequest(
                        "Remote sync archive exceeds 55 MB limit.".to_string(),
                    ));
                }
                bytes.extend_from_slice(&chunk);
            }
            Ok(json!({
                "status": status,
                "base64": base64_encode(&bytes),
            }))
        }
        "upload" => {
            let encoded = base64_body.unwrap_or("");
            let body = base64_decode(encoded)?;
            if body.len() > MAX_SYNC_ZIP_BYTES {
                return Err(DbError::BadRequest(
                    "Sync archive exceeds 55 MB limit.".to_string(),
                ));
            }
            let mut req = client
                .put(&url)
                .header(reqwest::header::CONTENT_TYPE, "application/zip")
                .body(body);
            if !auth_header.trim().is_empty() {
                req = req.header(reqwest::header::AUTHORIZATION, auth_header.trim());
            }
            let res = req
                .send()
                .await
                .map_err(|e| DbError::Internal(format!("WebDAV upload failed: {e}")))?;
            let status = res.status().as_u16();
            if !(200..300).contains(&status) {
                return Err(DbError::Internal(format!(
                    "Remote server returned HTTP {status}."
                )));
            }
            Ok(json!({ "status": status }))
        }
        _ => Err(DbError::BadRequest(
            "Invalid cloud sync action (expected download or upload).".to_string(),
        )),
    }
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
    <p>Keep the Sync dialog open on this device, enter the 6-digit PIN below, then download or merge your notes ZIP over local Wi-Fi.</p>
    <label for="pin">6-Digit Sync PIN</label>
    <input id="pin" type="text" maxlength="6" placeholder="e.g. 482910" inputmode="numeric" />
    <button class="secondary" onclick="downloadZip()">Download Device Notes (.zip)</button>
    <label for="zipfile" style="margin-top:8px;">Upload &amp; Merge Backup (.zip)</label>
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn base64_round_trip() {
        let data = b"hello puggyNote sync 12345!";
        let encoded = base64_encode(data);
        let decoded = base64_decode(&encoded).expect("decode");
        assert_eq!(decoded, data);
        assert!(base64_decode("AA==AAAA").is_err());
        assert!(base64_decode("AA=A").is_err());
    }

    #[test]
    fn validate_webdav_url_blocks_ssrf_and_invalid_schemes() {
        assert!(validate_webdav_url("file:///etc/passwd").is_err());
        assert!(validate_webdav_url("http://127.0.0.1:8080/dav").is_err());
        assert!(validate_webdav_url("http://localhost/dav").is_err());
        assert!(validate_webdav_url("http://169.254.169.254/latest/meta-data").is_err());
        assert!(validate_webdav_url("http://[::1]/dav").is_err());
        assert!(validate_webdav_url("https://cloud.example.com/remote.php/webdav/puggynote-sync.zip").is_ok());
    }
}
