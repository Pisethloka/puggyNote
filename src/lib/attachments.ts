export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024;

const IMAGE_MIME_EXT: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
  "image/gif": ".gif",
};

const BLOCKED_EXTENSIONS = new Set([
  ".exe",
  ".bat",
  ".cmd",
  ".com",
  ".msi",
  ".ps1",
  ".vbs",
  ".scr",
  ".dll",
  ".pif",
  ".hta",
  ".jar",
  ".svg",
]);

const ALLOWED_FILE_EXTENSIONS: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".pdf": "application/pdf",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".ppt": "application/vnd.ms-powerpoint",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".xls": "application/vnd.ms-excel",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".odt": "application/vnd.oasis.opendocument.text",
  ".ods": "application/vnd.oasis.opendocument.spreadsheet",
  ".odp": "application/vnd.oasis.opendocument.presentation",
  ".rtf": "application/rtf",
  ".txt": "text/plain",
  ".md": "text/markdown",
  ".csv": "text/csv",
  ".json": "application/json",
  ".xml": "application/xml",
  ".zip": "application/zip",
  ".js": "text/javascript",
  ".ts": "text/typescript",
  ".tsx": "text/typescript",
  ".jsx": "text/javascript",
  ".py": "text/x-python",
  ".rs": "text/rust",
  ".php": "application/x-httpd-php",
  ".sql": "application/sql",
  ".html": "text/html",
  ".css": "text/css",
  ".c": "text/x-c",
  ".cpp": "text/x-c++",
  ".h": "text/x-c",
  ".java": "text/x-java-source",
  ".go": "text/x-go",
  ".sh": "application/x-sh",
  ".yaml": "application/yaml",
  ".yml": "application/yaml",
  ".toml": "application/toml",
  ".webm": "audio/webm",
  ".m4a": "audio/mp4",
  ".mp4": "audio/mp4",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".opus": "audio/ogg",
  ".wav": "audio/wav",
  ".aac": "audio/aac",
};

const EXTRA_MIME_EXT: Record<string, string> = {
  "application/pdf": ".pdf",
  "audio/webm": ".webm",
  "audio/mp4": ".m4a",
  "audio/x-m4a": ".m4a",
  "audio/m4a": ".m4a",
  "audio/mpeg": ".mp3",
  "audio/mp3": ".mp3",
  "audio/ogg": ".ogg",
  "audio/wav": ".wav",
  "audio/x-wav": ".wav",
  "audio/wave": ".wav",
  "audio/aac": ".aac",
  "audio/opus": ".opus",
  "text/plain": ".txt",
  "text/markdown": ".md",
  "text/csv": ".csv",
  "application/json": ".json",
  "application/zip": ".zip",
  "application/x-zip-compressed": ".zip",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": ".pptx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ".xlsx",
  "application/msword": ".doc",
  "application/vnd.ms-powerpoint": ".ppt",
  "application/vnd.ms-excel": ".xls",
};

export const ATTACHMENT_ACCEPT_ATTR =
  "image/png,image/jpeg,image/webp,image/gif,.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.odt,.ods,.odp,.rtf,.txt,.md,.csv,.json,.xml,.zip,.js,.ts,.tsx,.jsx,.py,.rs,.php,.sql,.html,.css,.c,.cpp,.h,.java,.go,.sh,.yaml,.yml,.toml,.webm,.m4a,.mp3,.ogg,.wav,.aac";

export function isImageMime(mime: string): boolean {
  return mime.toLowerCase().startsWith("image/");
}

export function isAudioMime(mime: string, filename = ""): boolean {
  const clean = mime.split(";")[0]?.trim().toLowerCase() ?? "";
  if (clean.startsWith("audio/")) return true;
  const lower = filename.toLowerCase();
  return (
    lower.endsWith(".webm") ||
    lower.endsWith(".m4a") ||
    lower.endsWith(".mp3") ||
    lower.endsWith(".ogg") ||
    lower.endsWith(".wav") ||
    lower.endsWith(".aac") ||
    lower.endsWith(".opus")
  );
}

export function isPdfAttachment(att: { mimeType: string; filename: string }): boolean {
  return (
    att.mimeType.toLowerCase() === "application/pdf" ||
    att.filename.toLowerCase().endsWith(".pdf")
  );
}

export function resolveAllowedAttachment(
  filename: string,
  rawMimeType: string
): { ext: string; mimeType: string } | null {
  const cleanMime = rawMimeType.split(";")[0]?.trim().toLowerCase() ?? "";
  const dotIdx = filename.lastIndexOf(".");
  const rawExt = dotIdx >= 0 ? filename.slice(dotIdx).toLowerCase() : "";

  if (rawExt && BLOCKED_EXTENSIONS.has(rawExt)) {
    return null;
  }
  if (cleanMime === "image/svg+xml") {
    return null;
  }

  if (cleanMime && IMAGE_MIME_EXT[cleanMime]) {
    return { ext: IMAGE_MIME_EXT[cleanMime], mimeType: cleanMime };
  }

  if (rawExt && ALLOWED_FILE_EXTENSIONS[rawExt]) {
    const fallbackMime = ALLOWED_FILE_EXTENSIONS[rawExt];
    const resolvedMime =
      cleanMime && cleanMime !== "application/octet-stream"
        ? cleanMime
        : fallbackMime;
    return { ext: rawExt, mimeType: resolvedMime };
  }

  if (cleanMime && EXTRA_MIME_EXT[cleanMime]) {
    return { ext: EXTRA_MIME_EXT[cleanMime], mimeType: cleanMime };
  }

  return null;
}

export function getFileBadgeLabel(filename: string, mimeType: string): string {
  const dotIdx = filename.lastIndexOf(".");
  if (dotIdx >= 0 && dotIdx < filename.length - 1) {
    return filename.slice(dotIdx + 1, dotIdx + 6).toUpperCase();
  }
  if (mimeType === "application/pdf") return "PDF";
  return "FILE";
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(1)} MB`;
}
