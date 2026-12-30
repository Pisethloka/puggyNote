"use client";

export const MOBILE_APP_VERSION = "2.1.15";
export const MOBILE_UPDATE_MANIFEST_URL =
  "https://raw.githubusercontent.com/Pisethloka/puggyNote/mobile/updates/android-latest.json";
export const MOBILE_RELEASES_URL =
  "https://github.com/Pisethloka/puggyNote/releases";
export const MOBILE_AUTO_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;

export type MobileUpdateStatus =
  | "idle"
  | "checking"
  | "available"
  | "up-to-date"
  | "error";

export type MobileUpdateInstallState =
  | "idle"
  | "downloading"
  | "verifying"
  | "needs-permission"
  | "installing"
  | "cancelled"
  | "error";

export interface MobileUpdateProgress {
  state: MobileUpdateInstallState;
  downloadedBytes: number;
  totalBytes: number;
  progressPercent: number;
  message: string | null;
}

export const INITIAL_MOBILE_UPDATE_PROGRESS: MobileUpdateProgress = {
  state: "idle",
  downloadedBytes: 0,
  totalBytes: 0,
  progressPercent: 0,
  message: null,
};

export interface MobileUpdateCheckResult {
  status: MobileUpdateStatus;
  currentVersion: string;
  availableVersion: string | null;
  notes: string[];
  pubDate: string | null;
  downloadUrl: string | null;
  sha256: string | null;
  releaseUrl: string;
  error: string | null;
  checkedAt: number | null;
}

interface PuggyAndroidUpdaterBridge {
  supportsInAppApkUpdate?: () => boolean;
  getApkUpdateStatus?: () => string;
  startApkUpdate?: (url: string, sha256: string, versionLabel: string) => boolean;
  cancelApkUpdate?: () => boolean;
  installPendingApk?: () => boolean;
}

function getUpdaterBridge(): PuggyAndroidUpdaterBridge | null {
  if (typeof window === "undefined") return null;
  const bridge = (window as Window & { PuggyAndroid?: PuggyAndroidUpdaterBridge })
    .PuggyAndroid;
  return bridge ?? null;
}

export function supportsInAppMobileUpdate(): boolean {
  const bridge = getUpdaterBridge();
  if (!bridge || typeof bridge.supportsInAppApkUpdate !== "function") {
    return false;
  }
  try {
    return Boolean(bridge.supportsInAppApkUpdate());
  } catch {
    return false;
  }
}

export function formatMobileBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 MB";
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function normalizeProgress(raw: unknown): MobileUpdateProgress {
  if (!raw || typeof raw !== "object") {
    return INITIAL_MOBILE_UPDATE_PROGRESS;
  }
  const obj = raw as Record<string, unknown>;
  const stateRaw = typeof obj.state === "string" ? obj.state : "idle";
  const validStates = new Set<MobileUpdateInstallState>([
    "idle",
    "downloading",
    "verifying",
    "needs-permission",
    "installing",
    "cancelled",
    "error",
  ]);
  const state: MobileUpdateInstallState = validStates.has(
    stateRaw as MobileUpdateInstallState
  )
    ? (stateRaw as MobileUpdateInstallState)
    : "idle";
  const downloadedBytes =
    typeof obj.downloadedBytes === "number" && Number.isFinite(obj.downloadedBytes)
      ? Math.max(0, obj.downloadedBytes)
      : 0;
  const totalBytes =
    typeof obj.totalBytes === "number" && Number.isFinite(obj.totalBytes)
      ? Math.max(0, obj.totalBytes)
      : 0;
  const progressPercent =
    typeof obj.progressPercent === "number" && Number.isFinite(obj.progressPercent)
      ? Math.max(0, Math.min(100, Math.round(obj.progressPercent)))
      : 0;
  const message =
    typeof obj.message === "string" && obj.message.trim().length > 0
      ? obj.message.trim()
      : null;
  return { state, downloadedBytes, totalBytes, progressPercent, message };
}

export function startInAppMobileUpdate(
  url: string,
  sha256: string | null,
  version: string | null
): boolean {
  const bridge = getUpdaterBridge();
  if (!bridge || typeof bridge.startApkUpdate !== "function") {
    return false;
  }
  try {
    return Boolean(bridge.startApkUpdate(url, sha256 ?? "", version ?? ""));
  } catch {
    return false;
  }
}

export function cancelInAppMobileUpdate(): void {
  const bridge = getUpdaterBridge();
  if (!bridge || typeof bridge.cancelApkUpdate !== "function") return;
  try {
    bridge.cancelApkUpdate();
  } catch {
    // Ignore bridge cancellation failures
  }
}

export function installPendingMobileUpdate(): boolean {
  const bridge = getUpdaterBridge();
  if (!bridge || typeof bridge.installPendingApk !== "function") return false;
  try {
    return Boolean(bridge.installPendingApk());
  } catch {
    return false;
  }
}

export function subscribeMobileUpdateProgress(
  listener: (progress: MobileUpdateProgress) => void
): () => void {
  if (typeof window === "undefined") return () => {};
  const bridge = getUpdaterBridge();
  if (bridge && typeof bridge.getApkUpdateStatus === "function") {
    try {
      const raw = bridge.getApkUpdateStatus();
      if (raw) {
        listener(normalizeProgress(JSON.parse(raw)));
      }
    } catch {
      // Ignore malformed initial status JSON
    }
  }
  const onEvent = (ev: Event) => {
    const detail = (ev as CustomEvent<unknown>).detail;
    listener(normalizeProgress(detail));
  };
  window.addEventListener("puggy:android-update", onEvent);
  return () => {
    window.removeEventListener("puggy:android-update", onEvent);
  };
}

export function compareSemver(a: string, b: string): number {
  const parse = (raw: string): number[] =>
    raw
      .trim()
      .replace(/^v/i, "")
      .split(".")
      .map((part) => {
        const num = Number.parseInt(part.replace(/[^0-9].*$/, ""), 10);
        return Number.isFinite(num) && num >= 0 ? num : 0;
      });
  const left = parse(a);
  const right = parse(b);
  const maxLen = Math.max(left.length, right.length, 3);
  for (let i = 0; i < maxLen; i += 1) {
    const lv = left[i] ?? 0;
    const rv = right[i] ?? 0;
    if (lv > rv) return 1;
    if (lv < rv) return -1;
  }
  return 0;
}

export function isAllowedUpdateUrl(raw: string): boolean {
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "https:") return false;
    if (
      url.hostname === "github.com" &&
      url.pathname.startsWith("/Pisethloka/puggyNote/")
    ) {
      return true;
    }
    if (
      url.hostname === "objects.githubusercontent.com" ||
      url.hostname === "release-assets.githubusercontent.com"
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function shouldRunAutoMobileCheck(lastCheckedAt?: number): boolean {
  if (!lastCheckedAt || !Number.isFinite(lastCheckedAt) || lastCheckedAt <= 0) {
    return true;
  }
  return Date.now() - lastCheckedAt >= MOBILE_AUTO_CHECK_INTERVAL_MS;
}

export async function checkForMobileUpdate(): Promise<MobileUpdateCheckResult> {
  const checkedAt = Date.now();
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetch(MOBILE_UPDATE_MANIFEST_URL, {
      cache: "no-store",
      signal: controller.signal,
    });
    if (!res.ok) {
      return {
        status: "error",
        currentVersion: MOBILE_APP_VERSION,
        availableVersion: null,
        notes: [],
        pubDate: null,
        downloadUrl: null,
        sha256: null,
        releaseUrl: MOBILE_RELEASES_URL,
        error: "Could not check for updates right now. Please try again later.",
        checkedAt,
      };
    }

    const data = (await res.json()) as {
      version?: unknown;
      notes?: unknown;
      pubDate?: unknown;
      downloadUrl?: unknown;
      sha256?: unknown;
      releaseUrl?: unknown;
    };

    const remoteVersion =
      typeof data.version === "string" ? data.version.trim().replace(/^v/i, "") : "";
    const downloadUrl =
      typeof data.downloadUrl === "string" && isAllowedUpdateUrl(data.downloadUrl)
        ? data.downloadUrl.trim()
        : null;
    const sha256 =
      typeof data.sha256 === "string" && /^[0-9a-f]{64}$/i.test(data.sha256.trim())
        ? data.sha256.trim().toLowerCase()
        : null;
    const releaseUrl =
      typeof data.releaseUrl === "string" && isAllowedUpdateUrl(data.releaseUrl)
        ? data.releaseUrl.trim()
        : MOBILE_RELEASES_URL;
    const notes = Array.isArray(data.notes)
      ? data.notes
          .filter((item): item is string => typeof item === "string")
          .map((item) => item.trim())
          .filter((item) => item.length > 0)
      : [];
    const pubDate =
      typeof data.pubDate === "string" && data.pubDate.trim().length > 0
        ? data.pubDate.trim()
        : null;

    if (!remoteVersion || !/^\d+\.\d+\.\d+/.test(remoteVersion)) {
      return {
        status: "error",
        currentVersion: MOBILE_APP_VERSION,
        availableVersion: null,
        notes: [],
        pubDate: null,
        downloadUrl: null,
        sha256: null,
        releaseUrl: MOBILE_RELEASES_URL,
        error: "Update manifest format was invalid. Check the Releases Page instead.",
        checkedAt,
      };
    }

    if (compareSemver(remoteVersion, MOBILE_APP_VERSION) > 0 && downloadUrl) {
      return {
        status: "available",
        currentVersion: MOBILE_APP_VERSION,
        availableVersion: remoteVersion,
        notes,
        pubDate,
        downloadUrl,
        sha256,
        releaseUrl,
        error: null,
        checkedAt,
      };
    }

    return {
      status: "up-to-date",
      currentVersion: MOBILE_APP_VERSION,
      availableVersion: null,
      notes: [],
      pubDate,
      downloadUrl: null,
      sha256: null,
      releaseUrl,
      error: null,
      checkedAt,
    };
  } catch {
    return {
      status: "error",
      currentVersion: MOBILE_APP_VERSION,
      availableVersion: null,
      notes: [],
      pubDate: null,
      downloadUrl: null,
      sha256: null,
      releaseUrl: MOBILE_RELEASES_URL,
      error: "No connection to GitHub. Check your internet and try again.",
      checkedAt,
    };
  } finally {
    window.clearTimeout(timeout);
  }
}
