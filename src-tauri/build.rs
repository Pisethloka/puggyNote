use flate2::write::GzEncoder;
use flate2::Compression;
use std::env;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

fn collect_files(root: &Path, dir: &Path, out: &mut Vec<(String, PathBuf)>) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            collect_files(root, &path, out);
        } else if path.is_file() {
            let is_legacy_font = path
                .extension()
                .and_then(|e| e.to_str())
                .map(|e| {
                    e.eq_ignore_ascii_case("woff")
                        || e.eq_ignore_ascii_case("ttf")
                        || e.eq_ignore_ascii_case("eot")
                })
                .unwrap_or(false);
            if is_legacy_font {
                continue;
            }
            if let Ok(rel) = path.strip_prefix(root) {
                let web_path = rel
                    .components()
                    .map(|c| c.as_os_str().to_string_lossy().into_owned())
                    .collect::<Vec<_>>()
                    .join("/");
                out.push((web_path, path));
            }
        }
    }
}

fn is_compressible(web_path: &str) -> bool {
    let lower = web_path.to_ascii_lowercase();
    lower.ends_with(".html")
        || lower.ends_with(".js")
        || lower.ends_with(".mjs")
        || lower.ends_with(".css")
        || lower.ends_with(".svg")
        || lower.ends_with(".json")
}

fn content_type_for(path: &str) -> &'static str {
    let lower = path.to_ascii_lowercase();
    if lower.ends_with(".html") {
        "text/html; charset=utf-8"
    } else if lower.ends_with(".js") || lower.ends_with(".mjs") {
        "application/javascript; charset=utf-8"
    } else if lower.ends_with(".css") {
        "text/css; charset=utf-8"
    } else if lower.ends_with(".svg") {
        "image/svg+xml"
    } else if lower.ends_with(".png") {
        "image/png"
    } else if lower.ends_with(".jpg") || lower.ends_with(".jpeg") {
        "image/jpeg"
    } else if lower.ends_with(".webp") {
        "image/webp"
    } else if lower.ends_with(".ico") {
        "image/x-icon"
    } else if lower.ends_with(".woff2") {
        "font/woff2"
    } else if lower.ends_with(".wasm") {
        "application/wasm"
    } else if lower.ends_with(".json") {
        "application/json; charset=utf-8"
    } else {
        "application/octet-stream"
    }
}

fn main() {
    let manifest_dir = PathBuf::from(env::var("CARGO_MANIFEST_DIR").unwrap());
    let dist_dir = manifest_dir.join("..").join("dist-desktop");
    println!("cargo:rerun-if-changed={}", dist_dir.display());

    let out_dir = PathBuf::from(env::var("OUT_DIR").unwrap());
    let gz_dir = out_dir.join("compressed");
    let _ = fs::remove_dir_all(&gz_dir);
    fs::create_dir_all(&gz_dir).expect("failed to create compressed assets dir");

    let mut files = Vec::new();
    if dist_dir.exists() {
        collect_files(&dist_dir, &dist_dir, &mut files);
    }
    files.sort_by(|a, b| a.0.cmp(&b.0));

    let mut code = String::from(
        "pub fn get_asset(path: &str) -> Option<(&'static str, &'static [u8], bool)> {\n    match path {\n",
    );
    for (idx, (web_path, full_path)) in files.iter().enumerate() {
        println!("cargo:rerun-if-changed={}", full_path.display());
        let abs = fs::canonicalize(full_path).unwrap_or_else(|_| full_path.clone());
        let mime = content_type_for(web_path);

        let mut embed_path = abs.clone();
        let mut is_gzipped = false;

        if is_compressible(web_path) {
            if let Ok(raw) = fs::read(&abs) {
                let mut encoder = GzEncoder::new(Vec::new(), Compression::best());
                if encoder.write_all(&raw).is_ok() {
                    if let Ok(compressed) = encoder.finish() {
                        if compressed.len() < raw.len() {
                            let gz_file = gz_dir.join(format!("asset_{idx}.gz"));
                            if fs::write(&gz_file, &compressed).is_ok() {
                                embed_path = fs::canonicalize(&gz_file).unwrap_or(gz_file);
                                is_gzipped = true;
                            }
                        }
                    }
                }
            }
        }

        let escaped_abs = embed_path
            .to_string_lossy()
            .replace('\\', "\\\\")
            .replace('"', "\\\"");
        code.push_str(&format!(
            "        \"{}\" => Some((\"{}\", include_bytes!(\"{}\"), {})),\n",
            web_path, mime, escaped_abs, is_gzipped
        ));
    }
    code.push_str("        _ => None,\n    }\n}\n");

    fs::write(out_dir.join("embedded_assets.rs"), code)
        .expect("failed to write embedded_assets.rs");

    tauri_build::build();
}
