import { sanitizeLinkHref } from "@/lib/markdown";

interface DesktopWindow extends Window {
  __PERSONAL_NOTES_DESKTOP__?: boolean;
  __PERSONAL_NOTES_MOBILE__?: boolean;
  PuggyAndroid?: {
    openExternalUrl?: (url: string) => boolean;
  };
}

/**
 * Opens an external http(s) or mailto URL safely. In the desktop Tauri shell,
 * delegates to `/api/internal/open-url` so the link opens in the user's OS
 * default browser instead of inside a blocked WebView2 popup. On Android,
 * delegates to the native `PuggyAndroid.openExternalUrl` Intent launcher.
 */
export async function openExternalUrl(rawUrl: string): Promise<boolean> {
  const safe = sanitizeLinkHref(rawUrl);
  if (!safe || safe.startsWith("/")) return false;

  if (typeof window !== "undefined") {
    const win = window as DesktopWindow;
    if (win.PuggyAndroid?.openExternalUrl) {
      try {
        if (win.PuggyAndroid.openExternalUrl(safe)) {
          return true;
        }
      } catch {
        // Fall through to window.open
      }
    }
    if (win.__PERSONAL_NOTES_DESKTOP__ && !win.__PERSONAL_NOTES_MOBILE__) {
      try {
        const res = await fetch("/api/internal/open-url", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: safe }),
        });
        if (res.ok) return true;
      } catch {
        // Fall back to browser window.open if internal bridge fails
      }
    }
    window.open(safe, "_blank", "noopener,noreferrer");
    return true;
  }
  return false;
}
