import type { WorkspaceData } from "@/types/notes";

export type CloudSyncMode = "webdav" | "peer";

export interface CloudSyncConfig {
  enabled: boolean;
  mode: CloudSyncMode;
  webdavUrl: string;
  username: string;
  password: string;
  peerUrl: string;
  peerPin: string;
  autoOnSave: boolean;
  autoOnResume: boolean;
  lastSyncedAt: string | null;
  lastSummary: string | null;
  lastError: string | null;
}

const CLOUD_SYNC_KEY = "puggy-cloud-sync-v1";
const SYNC_ARCHIVE_NAME = "puggynote-sync.zip";

export const DEFAULT_CLOUD_SYNC_CONFIG: CloudSyncConfig = {
  enabled: false,
  mode: "webdav",
  webdavUrl: "",
  username: "",
  password: "",
  peerUrl: "",
  peerPin: "",
  autoOnSave: true,
  autoOnResume: true,
  lastSyncedAt: null,
  lastSummary: null,
  lastError: null,
};

interface AndroidWebDavBridge {
  webdavDownload?: (url: string, authHeader: string) => string;
  webdavUpload?: (url: string, authHeader: string, base64Body: string) => string;
}

function getAndroidWebDavBridge(): AndroidWebDavBridge | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { PuggyAndroid?: AndroidWebDavBridge };
  if (w.PuggyAndroid?.webdavDownload && w.PuggyAndroid?.webdavUpload) {
    return w.PuggyAndroid;
  }
  return null;
}

export function loadCloudSyncConfig(): CloudSyncConfig {
  if (typeof window === "undefined") return { ...DEFAULT_CLOUD_SYNC_CONFIG };
  try {
    const raw = localStorage.getItem(CLOUD_SYNC_KEY);
    if (!raw) return { ...DEFAULT_CLOUD_SYNC_CONFIG };
    const parsed = JSON.parse(raw) as Partial<CloudSyncConfig>;
    return {
      ...DEFAULT_CLOUD_SYNC_CONFIG,
      ...parsed,
      password: sessionStorage.getItem(`${CLOUD_SYNC_KEY}-pw`) ?? "",
      peerPin: sessionStorage.getItem(`${CLOUD_SYNC_KEY}-pin`) ?? "",
      mode: parsed.mode === "peer" ? "peer" : "webdav",
    };
  } catch {
    return { ...DEFAULT_CLOUD_SYNC_CONFIG };
  }
}

export function saveCloudSyncConfig(config: CloudSyncConfig): void {
  if (typeof window === "undefined") return;
  try {
    const saved = {
      ...DEFAULT_CLOUD_SYNC_CONFIG,
      ...config,
      // Keep password and peer PIN out of persistent plaintext localStorage
      password: "",
      peerPin: "",
    };
    localStorage.setItem(CLOUD_SYNC_KEY, JSON.stringify(saved));
    if (config.password) {
      sessionStorage.setItem(`${CLOUD_SYNC_KEY}-pw`, config.password);
    } else {
      sessionStorage.removeItem(`${CLOUD_SYNC_KEY}-pw`);
    }
    if (config.peerPin) {
      sessionStorage.setItem(`${CLOUD_SYNC_KEY}-pin`, config.peerPin);
    } else {
      sessionStorage.removeItem(`${CLOUD_SYNC_KEY}-pin`);
    }
  } catch {
    // Ignore storage quota errors
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const clean = base64.replace(/\s+/g, "");
  const binary = atob(clean);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function buildWebDavTargetUrl(rawBase: string): string {
  const trimmed = rawBase.trim().replace(/\/+$/, "");
  if (!trimmed) throw new Error("Enter a WebDAV folder URL.");
  if (!/^https?:\/\//i.test(trimmed)) {
    throw new Error("WebDAV URL must start with https:// or http://.");
  }
  if (trimmed.toLowerCase().endsWith(".zip")) return trimmed;
  return `${trimmed}/${SYNC_ARCHIVE_NAME}`;
}

function buildBasicAuth(username: string, password: string): string {
  if (!username.trim() && !password) return "";
  const raw = `${username.trim()}:${password}`;
  const bytes = new TextEncoder().encode(raw);
  return `Basic ${bytesToBase64(bytes)}`;
}

async function webdavDownload(
  url: string,
  authHeader: string
): Promise<{ status: number; base64: string }> {
  const bridge = getAndroidWebDavBridge();
  if (bridge?.webdavDownload) {
    const raw = bridge.webdavDownload(url, authHeader);
    const parsed = JSON.parse(raw) as { status?: number; base64?: string; error?: string };
    if (parsed.error && (!parsed.status || parsed.status >= 400)) {
      if (parsed.status === 404) return { status: 404, base64: "" };
      throw new Error(parsed.error);
    }
    return { status: parsed.status ?? 200, base64: parsed.base64 ?? "" };
  }

  const res = await fetch("/api/sync/cloud", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "download", url, authHeader }),
  });
  const data = (await res.json()) as { status?: number; base64?: string; error?: string };
  if (!res.ok) throw new Error(data.error || "WebDAV download failed.");
  return { status: data.status ?? 200, base64: data.base64 ?? "" };
}

async function webdavUpload(
  url: string,
  authHeader: string,
  base64Body: string
): Promise<void> {
  const bridge = getAndroidWebDavBridge();
  if (bridge?.webdavUpload) {
    const raw = bridge.webdavUpload(url, authHeader, base64Body);
    const parsed = JSON.parse(raw) as { status?: number; error?: string };
    if (parsed.error || (parsed.status && parsed.status >= 400)) {
      throw new Error(parsed.error || `WebDAV upload failed (HTTP ${parsed.status}).`);
    }
    return;
  }

  const res = await fetch("/api/sync/cloud", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "upload", url, authHeader, base64Body }),
  });
  const data = (await res.json()) as { status?: number; error?: string };
  if (!res.ok) throw new Error(data.error || "WebDAV upload failed.");
}

export interface CloudSyncResult {
  workspace: WorkspaceData | null;
  summary: string;
  config: CloudSyncConfig;
}

export async function runCloudSyncNow(config: CloudSyncConfig): Promise<CloudSyncResult> {
  const nowIso = new Date().toISOString();

  if (config.mode === "peer") {
    if (!config.peerUrl.trim() || !/^\d{6}$/.test(config.peerPin.trim())) {
      throw new Error("Enter the peer IP:port and 6-digit PIN first.");
    }
    const res = await fetch("/api/sync/peer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        peerUrl: config.peerUrl.trim(),
        pin: config.peerPin.trim(),
      }),
    });
    const data = (await res.json()) as {
      importedNotes?: number;
      updatedNotes?: number;
      importedFolders?: number;
      workspace?: WorkspaceData;
      error?: string;
    };
    if (!res.ok) {
      throw new Error(data.error || "Background peer sync failed.");
    }
    const summary = `Peer synced: +${data.importedNotes ?? 0} new, ${data.updatedNotes ?? 0} updated`;
    const nextConfig: CloudSyncConfig = {
      ...config,
      lastSyncedAt: nowIso,
      lastSummary: summary,
      lastError: null,
    };
    saveCloudSyncConfig(nextConfig);
    return { workspace: data.workspace ?? null, summary, config: nextConfig };
  }

  const targetUrl = buildWebDavTargetUrl(config.webdavUrl);
  const authHeader = buildBasicAuth(config.username, config.password);

  let mergedWorkspace: WorkspaceData | null = null;
  let importedNotes = 0;
  let updatedNotes = 0;

  const dl = await webdavDownload(targetUrl, authHeader);
  if (dl.status >= 200 && dl.status < 300 && dl.base64) {
    const remoteBytes = base64ToBytes(dl.base64);
    const remoteCopy = new Uint8Array(remoteBytes.byteLength);
    remoteCopy.set(remoteBytes);
    const blob = new Blob([remoteCopy.buffer], { type: "application/zip" });
    const form = new FormData();
    form.append("file", blob, SYNC_ARCHIVE_NAME);
    const mergeRes = await fetch("/api/sync/merge", {
      method: "POST",
      body: form,
    });
    const mergeData = (await mergeRes.json()) as {
      importedNotes?: number;
      updatedNotes?: number;
      workspace?: WorkspaceData;
      error?: string;
    };
    if (!mergeRes.ok) {
      throw new Error(mergeData.error || "Failed to merge remote archive.");
    }
    importedNotes = mergeData.importedNotes ?? 0;
    updatedNotes = mergeData.updatedNotes ?? 0;
    mergedWorkspace = mergeData.workspace ?? null;
  } else if (dl.status !== 404) {
    throw new Error(`Remote server returned HTTP ${dl.status}.`);
  }

  const exportRes = await fetch("/api/sync/export", { method: "GET" });
  if (!exportRes.ok) {
    throw new Error("Could not build local archive for cloud upload.");
  }
  const localBuf = new Uint8Array(await exportRes.arrayBuffer());
  await webdavUpload(targetUrl, authHeader, bytesToBase64(localBuf));

  const summary =
    dl.status === 404
      ? "Initial cloud backup uploaded"
      : `Cloud synced: +${importedNotes} new, ${updatedNotes} updated`;
  const nextConfig: CloudSyncConfig = {
    ...config,
    lastSyncedAt: nowIso,
    lastSummary: summary,
    lastError: null,
  };
  saveCloudSyncConfig(nextConfig);
  return { workspace: mergedWorkspace, summary, config: nextConfig };
}
