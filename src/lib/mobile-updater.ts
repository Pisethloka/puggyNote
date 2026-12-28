"use client";

export const MOBILE_APP_VERSION = "2.1.2";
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

export interface MobileUpdateCheckResult {
  status: MobileUpdateStatus;
  currentVersion: string;
  availableVersion: string | null;
  notes: string[];
  pubDate: string | null;
  downloadUrl: string | null;
  releaseUrl: string;
  error: string | null;
  checkedAt: number | null;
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
    if (url.hostname === "objects.githubusercontent.com") {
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
      releaseUrl?: unknown;
    };

    const remoteVersion =
      typeof data.version === "string" ? data.version.trim().replace(/^v/i, "") : "";
    const downloadUrl =
      typeof data.downloadUrl === "string" && isAllowedUpdateUrl(data.downloadUrl)
        ? data.downloadUrl.trim()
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
      releaseUrl: MOBILE_RELEASES_URL,
      error: "No connection to GitHub. Check your internet and try again.",
      checkedAt,
    };
  } finally {
    window.clearTimeout(timeout);
  }
}
