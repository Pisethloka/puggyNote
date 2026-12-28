"use client";

export type DesktopUpdaterState =
  | "idle"
  | "checking"
  | "available"
  | "up-to-date"
  | "downloading"
  | "installing"
  | "error";

export interface DesktopUpdaterStatus {
  supported: boolean;
  currentVersion: string;
  state: DesktopUpdaterState;
  availableVersion: string | null;
  notes: string | null;
  pubDate: string | null;
  downloadedBytes: number;
  totalBytes: number | null;
  progressPercent: number | null;
  error: string | null;
  lastCheckedAt: string | null;
}

export const APP_RELEASES_URL =
  "https://github.com/Pisethloka/puggyNote/releases";

export const AUTO_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;

export function shouldRunAutoUpdateCheck(lastCheckedAt?: number): boolean {
  if (!lastCheckedAt || !Number.isFinite(lastCheckedAt) || lastCheckedAt <= 0) {
    return true;
  }
  return Date.now() - lastCheckedAt >= AUTO_CHECK_INTERVAL_MS;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 MB";
  const mb = bytes / (1024 * 1024);
  if (mb < 0.1) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${mb.toFixed(1)} MB`;
}

export function parseReleaseNotesLines(
  notes: string | null | undefined
): string[] {
  if (!notes) return [];
  return notes
    .split(/\r?\n/)
    .map((line) => line.replace(/^[\s\-*]+/, "").trim())
    .filter((line) => line.length > 0);
}

export async function fetchUpdaterStatus(): Promise<DesktopUpdaterStatus | null> {
  try {
    const res = await fetch("/api/updater/status", { cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as DesktopUpdaterStatus;
  } catch {
    return null;
  }
}

export async function checkForDesktopUpdates(): Promise<DesktopUpdaterStatus | null> {
  try {
    const res = await fetch("/api/updater/check", {
      method: "POST",
      cache: "no-store",
    });
    if (!res.ok) return null;
    return (await res.json()) as DesktopUpdaterStatus;
  } catch {
    return null;
  }
}

export async function startDesktopUpdateInstall(): Promise<{
  status: DesktopUpdaterStatus | null;
  error: string | null;
}> {
  try {
    const res = await fetch("/api/updater/install", {
      method: "POST",
      cache: "no-store",
    });
    const data = (await res.json().catch(() => null)) as
      | (DesktopUpdaterStatus & { error?: string })
      | null;
    if (!res.ok) {
      return {
        status: null,
        error:
          (data && typeof data.error === "string" && data.error) ||
          "Could not start the update download.",
      };
    }
    return { status: data, error: null };
  } catch {
    return {
      status: null,
      error: "Could not start the update download. Try again later.",
    };
  }
}
