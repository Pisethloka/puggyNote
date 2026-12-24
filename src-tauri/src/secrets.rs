use serde_json::json;
use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};

const SECRET_FILE_NAME: &str = "gemini-key.dpapi";
#[cfg(target_os = "windows")]
const DPAPI_ENTROPY: &[u8] = b"puggyNote.gemini.apiKey.v1";
const MAX_API_KEY_LEN: usize = 512;
const MAX_MODEL_LEN: usize = 120;
#[cfg(target_os = "windows")]
const MAX_RESPONSE_BYTES: usize = 4 * 1024 * 1024;

pub fn storage_backend_name() -> &'static str {
    #[cfg(target_os = "windows")]
    {
        "windows-dpapi"
    }
    #[cfg(not(target_os = "windows"))]
    {
        "local-file"
    }
}

pub fn validate_api_key(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("API key cannot be empty.".to_string());
    }
    if trimmed.len() > MAX_API_KEY_LEN {
        return Err("API key is too long.".to_string());
    }
    if trimmed.bytes().any(|b| b <= 0x20 || b == 0x7f) {
        return Err("API key cannot contain spaces or control characters.".to_string());
    }
    Ok(trimmed.to_string())
}

pub fn validate_gemini_model(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("Gemini model name cannot be empty.".to_string());
    }
    if trimmed.len() > MAX_MODEL_LEN {
        return Err("Gemini model name is too long.".to_string());
    }
    if !trimmed
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-'))
    {
        return Err("Gemini model name contains invalid characters.".to_string());
    }
    Ok(trimmed.to_string())
}

pub fn mask_api_key(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.len() >= 10 {
        format!("{}••••{}", &trimmed[..4], &trimmed[trimmed.len() - 4..])
    } else {
        "••••••••".to_string()
    }
}

fn secret_path(data_dir: &Path) -> PathBuf {
    data_dir.join(SECRET_FILE_NAME)
}

#[cfg(target_os = "windows")]
fn to_wide_null(s: &str) -> Vec<u16> {
    use std::os::windows::ffi::OsStrExt;
    std::ffi::OsStr::new(s)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect()
}

#[cfg(target_os = "windows")]
mod win_dpapi {
    use super::DPAPI_ENTROPY;
    use std::ffi::c_void;

    const CRYPTPROTECT_UI_FORBIDDEN: u32 = 0x1;

    #[repr(C)]
    struct DataBlob {
        cb_data: u32,
        pb_data: *mut u8,
    }

    #[link(name = "crypt32")]
    extern "system" {
        fn CryptProtectData(
            p_data_in: *const DataBlob,
            sz_data_descr: *const u16,
            p_optional_entropy: *const DataBlob,
            pv_reserved: *mut c_void,
            p_prompt_struct: *mut c_void,
            dw_flags: u32,
            p_data_out: *mut DataBlob,
        ) -> i32;

        fn CryptUnprotectData(
            p_data_in: *const DataBlob,
            ppsz_data_descr: *mut *mut u16,
            p_optional_entropy: *const DataBlob,
            pv_reserved: *mut c_void,
            p_prompt_struct: *mut c_void,
            dw_flags: u32,
            p_data_out: *mut DataBlob,
        ) -> i32;
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn LocalFree(h_mem: *mut c_void) -> *mut c_void;
    }

    pub fn encrypt(plaintext: &[u8]) -> Result<Vec<u8>, String> {
        if plaintext.len() > u32::MAX as usize {
            return Err("Secret value is too large to encrypt.".to_string());
        }
        let in_blob = DataBlob {
            cb_data: plaintext.len() as u32,
            pb_data: plaintext.as_ptr() as *mut u8,
        };
        let entropy_blob = DataBlob {
            cb_data: DPAPI_ENTROPY.len() as u32,
            pb_data: DPAPI_ENTROPY.as_ptr() as *mut u8,
        };
        let mut out_blob = DataBlob {
            cb_data: 0,
            pb_data: std::ptr::null_mut(),
        };

        let ok = unsafe {
            CryptProtectData(
                &in_blob,
                std::ptr::null(),
                &entropy_blob,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out_blob,
            )
        };
        if ok == 0 || out_blob.pb_data.is_null() {
            return Err("Windows DPAPI failed to encrypt the API key.".to_string());
        }

        let slice = unsafe { std::slice::from_raw_parts(out_blob.pb_data, out_blob.cb_data as usize) };
        let encrypted = slice.to_vec();
        unsafe {
            LocalFree(out_blob.pb_data as *mut c_void);
        }
        Ok(encrypted)
    }

    pub fn decrypt(ciphertext: &[u8]) -> Result<Vec<u8>, String> {
        if ciphertext.is_empty() || ciphertext.len() > u32::MAX as usize {
            return Err("Saved secret file is empty or corrupted.".to_string());
        }
        let in_blob = DataBlob {
            cb_data: ciphertext.len() as u32,
            pb_data: ciphertext.as_ptr() as *mut u8,
        };
        let entropy_blob = DataBlob {
            cb_data: DPAPI_ENTROPY.len() as u32,
            pb_data: DPAPI_ENTROPY.as_ptr() as *mut u8,
        };
        let mut out_blob = DataBlob {
            cb_data: 0,
            pb_data: std::ptr::null_mut(),
        };

        let ok = unsafe {
            CryptUnprotectData(
                &in_blob,
                std::ptr::null_mut(),
                &entropy_blob,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out_blob,
            )
        };
        if ok == 0 || out_blob.pb_data.is_null() {
            return Err("Could not decrypt the saved Gemini API key on this account.".to_string());
        }

        let slice = unsafe { std::slice::from_raw_parts(out_blob.pb_data, out_blob.cb_data as usize) };
        let plaintext = slice.to_vec();
        unsafe {
            LocalFree(out_blob.pb_data as *mut c_void);
        }
        Ok(plaintext)
    }
}

fn encrypt_bytes(plaintext: &[u8]) -> Result<Vec<u8>, String> {
    #[cfg(target_os = "windows")]
    {
        win_dpapi::encrypt(plaintext)
    }
    #[cfg(not(target_os = "windows"))]
    {
        Ok(plaintext.to_vec())
    }
}

fn decrypt_bytes(ciphertext: &[u8]) -> Result<Vec<u8>, String> {
    #[cfg(target_os = "windows")]
    {
        win_dpapi::decrypt(ciphertext)
    }
    #[cfg(not(target_os = "windows"))]
    {
        Ok(ciphertext.to_vec())
    }
}

pub fn save_gemini_key(data_dir: &Path, raw_key: &str) -> Result<String, String> {
    let clean = validate_api_key(raw_key)?;
    fs::create_dir_all(data_dir)
        .map_err(|_| "Failed to prepare local storage directory for API key.".to_string())?;
    let encrypted = encrypt_bytes(clean.as_bytes())?;

    let target = secret_path(data_dir);
    let tmp = data_dir.join(format!("{SECRET_FILE_NAME}.tmp"));
    fs::write(&tmp, &encrypted)
        .map_err(|_| "Failed to write encrypted API key file.".to_string())?;

    if target.exists() {
        let _ = fs::remove_file(&target);
    }
    if fs::rename(&tmp, &target).is_err() {
        fs::write(&target, &encrypted)
            .map_err(|_| "Failed to finalize encrypted API key file.".to_string())?;
        let _ = fs::remove_file(&tmp);
    }

    Ok(mask_api_key(&clean))
}

pub fn load_gemini_key(data_dir: &Path) -> Result<Option<String>, String> {
    let path = secret_path(data_dir);
    let raw = match fs::read(&path) {
        Ok(bytes) => bytes,
        Err(err) if err.kind() == ErrorKind::NotFound => return Ok(None),
        Err(_) => return Err("Failed to read encrypted Gemini API key file.".to_string()),
    };

    let decrypted = decrypt_bytes(&raw)?;
    let key_str = String::from_utf8(decrypted)
        .map_err(|_| "Saved Gemini API key could not be decoded.".to_string())?;
    let trimmed = key_str.trim().to_string();
    if trimmed.is_empty() {
        return Ok(None);
    }
    Ok(Some(trimmed))
}

pub fn get_gemini_key_status(data_dir: &Path) -> Result<(bool, Option<String>), String> {
    match load_gemini_key(data_dir)? {
        Some(key) => Ok((true, Some(mask_api_key(&key)))),
        None => Ok((false, None)),
    }
}

pub fn delete_gemini_key(data_dir: &Path) -> Result<(), String> {
    let path = secret_path(data_dir);
    match fs::remove_file(&path) {
        Ok(()) => Ok(()),
        Err(err) if err.kind() == ErrorKind::NotFound => Ok(()),
        Err(_) => Err("Failed to remove saved Gemini API key.".to_string()),
    }
}

fn parse_gemini_response(status: u16, bytes: &[u8]) -> Result<String, String> {
    let val: serde_json::Value =
        serde_json::from_slice(bytes).unwrap_or_else(|_| json!({}));
    if !(200..300).contains(&status) {
        let msg = val
            .get("error")
            .and_then(|e| e.get("message"))
            .and_then(|m| m.as_str())
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| format!("Gemini returned HTTP {status}."));
        return Err(msg);
    }

    let mut out = String::new();
    if let Some(parts) = val
        .get("candidates")
        .and_then(|c| c.as_array())
        .and_then(|arr| arr.first())
        .and_then(|first| first.get("content"))
        .and_then(|content| content.get("parts"))
        .and_then(|p| p.as_array())
    {
        for part in parts {
            if let Some(text) = part.get("text").and_then(|t| t.as_str()) {
                out.push_str(text);
            }
        }
    }

    let trimmed = out.trim().to_string();
    if trimmed.is_empty() {
        return Err("Gemini returned an empty response.".to_string());
    }
    Ok(trimmed)
}

#[cfg(target_os = "windows")]
mod win_http {
    use super::{to_wide_null, MAX_RESPONSE_BYTES};
    use std::ffi::c_void;

    const WINHTTP_ACCESS_TYPE_NO_PROXY: u32 = 1;
    const WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY: u32 = 4;
    const WINHTTP_FLAG_SECURE: u32 = 0x0080_0000;
    const WINHTTP_QUERY_STATUS_CODE: u32 = 19;
    const WINHTTP_QUERY_FLAG_NUMBER: u32 = 0x2000_0000;
    const INTERNET_DEFAULT_HTTPS_PORT: u16 = 443;

    #[link(name = "winhttp")]
    extern "system" {
        fn WinHttpOpen(
            psz_agent_w: *const u16,
            dw_access_type: u32,
            psz_proxy_w: *const u16,
            psz_proxy_bypass_w: *const u16,
            dw_flags: u32,
        ) -> *mut c_void;

        fn WinHttpSetTimeouts(
            h_internet: *mut c_void,
            n_resolve_timeout: i32,
            n_connect_timeout: i32,
            n_send_timeout: i32,
            n_receive_timeout: i32,
        ) -> i32;

        fn WinHttpConnect(
            h_session: *mut c_void,
            pswz_server_name: *const u16,
            n_server_port: u16,
            dw_reserved: u32,
        ) -> *mut c_void;

        fn WinHttpOpenRequest(
            h_connect: *mut c_void,
            pwsz_verb: *const u16,
            pwsz_object_name: *const u16,
            pwsz_version: *const u16,
            pwsz_referrer: *const u16,
            ppwsz_accept_types: *const *const u16,
            dw_flags: u32,
        ) -> *mut c_void;

        fn WinHttpSendRequest(
            h_request: *mut c_void,
            lpsz_headers: *const u16,
            dw_headers_length: u32,
            lp_optional: *const c_void,
            dw_optional_length: u32,
            dw_total_length: u32,
            dw_context: usize,
        ) -> i32;

        fn WinHttpReceiveResponse(h_request: *mut c_void, lp_reserved: *mut c_void) -> i32;

        fn WinHttpQueryHeaders(
            h_request: *mut c_void,
            dw_info_level: u32,
            pwsz_name: *const u16,
            lp_buffer: *mut c_void,
            lpdw_buffer_length: *mut u32,
            lpdw_index: *mut u32,
        ) -> i32;

        fn WinHttpQueryDataAvailable(
            h_request: *mut c_void,
            lpdw_number_of_bytes_available: *mut u32,
        ) -> i32;

        fn WinHttpReadData(
            h_request: *mut c_void,
            lp_buffer: *mut c_void,
            dw_number_of_bytes_to_read: u32,
            lpdw_number_of_bytes_read: *mut u32,
        ) -> i32;

        fn WinHttpCloseHandle(h_internet: *mut c_void) -> i32;
    }

    struct WinHttpHandle(*mut c_void);

    impl Drop for WinHttpHandle {
        fn drop(&mut self) {
            if !self.0.is_null() {
                unsafe {
                    WinHttpCloseHandle(self.0);
                }
            }
        }
    }

    pub fn post_gemini_json(model: &str, api_key: &str, body: &[u8]) -> Result<(u16, Vec<u8>), String> {
        let agent = to_wide_null("puggyNote/2.0");
        let mut session_raw = unsafe {
            WinHttpOpen(
                agent.as_ptr(),
                WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
                std::ptr::null(),
                std::ptr::null(),
                0,
            )
        };
        if session_raw.is_null() {
            session_raw = unsafe {
                WinHttpOpen(
                    agent.as_ptr(),
                    WINHTTP_ACCESS_TYPE_NO_PROXY,
                    std::ptr::null(),
                    std::ptr::null(),
                    0,
                )
            };
        }
        if session_raw.is_null() {
            return Err("Could not initialize Windows HTTPS client for Gemini.".to_string());
        }
        let session = WinHttpHandle(session_raw);

        unsafe {
            WinHttpSetTimeouts(session.0, 15_000, 15_000, 30_000, 120_000);
        }

        let host = to_wide_null("generativelanguage.googleapis.com");
        let connect_raw = unsafe {
            WinHttpConnect(session.0, host.as_ptr(), INTERNET_DEFAULT_HTTPS_PORT, 0)
        };
        if connect_raw.is_null() {
            return Err("Could not connect to Gemini API host.".to_string());
        }
        let connect = WinHttpHandle(connect_raw);

        let verb = to_wide_null("POST");
        let path = to_wide_null(&format!("/v1beta/models/{model}:generateContent"));
        let request_raw = unsafe {
            WinHttpOpenRequest(
                connect.0,
                verb.as_ptr(),
                path.as_ptr(),
                std::ptr::null(),
                std::ptr::null(),
                std::ptr::null(),
                WINHTTP_FLAG_SECURE,
            )
        };
        if request_raw.is_null() {
            return Err("Could not prepare HTTPS request to Gemini API.".to_string());
        }
        let request = WinHttpHandle(request_raw);

        let headers = to_wide_null(&format!(
            "Content-Type: application/json\r\nx-goog-api-key: {api_key}\r\n"
        ));
        let body_len = u32::try_from(body.len())
            .map_err(|_| "Request payload is too large for Gemini API.".to_string())?;

        let sent = unsafe {
            WinHttpSendRequest(
                request.0,
                headers.as_ptr(),
                u32::MAX,
                body.as_ptr() as *const c_void,
                body_len,
                body_len,
                0,
            )
        };
        if sent == 0 {
            return Err("Could not reach Gemini API. Check your internet connection.".to_string());
        }

        let received = unsafe { WinHttpReceiveResponse(request.0, std::ptr::null_mut()) };
        if received == 0 {
            return Err("Gemini API did not send a valid response.".to_string());
        }

        let mut status_code: u32 = 0;
        let mut status_size: u32 = std::mem::size_of::<u32>() as u32;
        let queried = unsafe {
            WinHttpQueryHeaders(
                request.0,
                WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
                std::ptr::null(),
                (&mut status_code as *mut u32).cast::<c_void>(),
                &mut status_size,
                std::ptr::null_mut(),
            )
        };
        let status = if queried != 0 { status_code as u16 } else { 502 };

        let mut resp_bytes = Vec::new();
        loop {
            let mut available: u32 = 0;
            let avail_ok = unsafe { WinHttpQueryDataAvailable(request.0, &mut available) };
            if avail_ok == 0 {
                return Err("Failed while reading Gemini API response.".to_string());
            }
            if available == 0 {
                break;
            }
            let remaining_cap = MAX_RESPONSE_BYTES.saturating_sub(resp_bytes.len());
            if remaining_cap == 0 {
                return Err("Gemini API response exceeded maximum allowed size.".to_string());
            }
            let chunk_size = (available as usize).min(remaining_cap) as u32;
            let mut chunk = vec![0_u8; chunk_size as usize];
            let mut read_len: u32 = 0;
            let read_ok = unsafe {
                WinHttpReadData(
                    request.0,
                    chunk.as_mut_ptr().cast::<c_void>(),
                    chunk_size,
                    &mut read_len,
                )
            };
            if read_ok == 0 {
                return Err("Failed while reading Gemini API response body.".to_string());
            }
            if read_len == 0 {
                break;
            }
            resp_bytes.extend_from_slice(&chunk[..read_len as usize]);
        }

        Ok((status, resp_bytes))
    }
}

pub fn call_gemini_generate_content(
    api_key: &str,
    model: &str,
    system_prompt: &str,
    user_prompt: &str,
) -> Result<String, String> {
    let clean_key = validate_api_key(api_key)?;
    let clean_model = validate_gemini_model(model)?;
    let payload = if system_prompt.trim().is_empty() {
        json!({
            "contents": [{ "role": "user", "parts": [{ "text": user_prompt }] }]
        })
    } else {
        json!({
            "systemInstruction": { "parts": [{ "text": system_prompt }] },
            "contents": [{ "role": "user", "parts": [{ "text": user_prompt }] }]
        })
    };
    let body_bytes =
        serde_json::to_vec(&payload).map_err(|_| "Failed to encode Gemini request.".to_string())?;

    #[cfg(target_os = "windows")]
    {
        let (status, resp_bytes) = win_http::post_gemini_json(&clean_model, &clean_key, &body_bytes)?;
        let result = parse_gemini_response(status, &resp_bytes);
        result.map_err(|msg| msg.replace(&clean_key, "[redacted]"))
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (clean_key, clean_model, body_bytes);
        Err("Direct Gemini requests are only supported on Windows builds.".to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use uuid::Uuid;

    #[test]
    fn dpapi_round_trip_encrypts_and_decrypts() {
        let dir = std::env::temp_dir().join(format!("puggynote_secret_test_{}", Uuid::new_v4()));
        fs::create_dir_all(&dir).expect("create temp dir");

        let sample_key = "AIzaSyTestSecretKey9876543210ABCD";
        let masked = save_gemini_key(&dir, sample_key).expect("save key");
        assert_eq!(masked, "AIza••••ABCD");

        let disk_bytes = fs::read(dir.join(SECRET_FILE_NAME)).expect("read ciphertext");
        #[cfg(target_os = "windows")]
        assert!(
            !disk_bytes
                .windows(sample_key.len())
                .any(|w| w == sample_key.as_bytes()),
            "raw key must never appear on disk"
        );

        let loaded = load_gemini_key(&dir).expect("load key");
        assert_eq!(loaded.as_deref(), Some(sample_key));

        let (has_key, status_mask) = get_gemini_key_status(&dir).expect("status");
        assert!(has_key);
        assert_eq!(status_mask.as_deref(), Some("AIza••••ABCD"));

        delete_gemini_key(&dir).expect("delete key");
        let (has_after, mask_after) = get_gemini_key_status(&dir).expect("status after delete");
        assert!(!has_after);
        assert!(mask_after.is_none());

        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn rejects_invalid_keys_and_models() {
        assert!(validate_api_key("").is_err());
        assert!(validate_api_key("   ").is_err());
        assert!(validate_api_key("bad key with spaces").is_err());
        assert!(validate_api_key("bad\nkey").is_err());
        assert!(validate_api_key(&"a".repeat(513)).is_err());
        assert!(validate_api_key("AIzaValidKey123").is_ok());

        assert!(validate_gemini_model("").is_err());
        assert!(validate_gemini_model("../evil").is_err());
        assert!(validate_gemini_model("gemini?key=x").is_err());
        assert!(validate_gemini_model("gemini-3.5-flash-lite").is_ok());
    }

    #[test]
    fn masks_keys_without_leaking_middle() {
        let masked = mask_api_key("AIzaSyMiddleSecretValue99ZZ");
        assert_eq!(masked, "AIza••••99ZZ");
        assert!(!masked.contains("Middle"));
        assert_eq!(mask_api_key("short"), "••••••••");
    }

    #[test]
    fn parses_gemini_success_and_error_json() {
        let ok_json = br#"{"candidates":[{"content":{"parts":[{"text":"Hello "},{"text":"world"}]}}]}"#;
        assert_eq!(parse_gemini_response(200, ok_json).unwrap(), "Hello world");

        let err_json = br#"{"error":{"message":"API key not valid."}}"#;
        assert_eq!(
            parse_gemini_response(400, err_json).unwrap_err(),
            "API key not valid."
        );
    }
}
