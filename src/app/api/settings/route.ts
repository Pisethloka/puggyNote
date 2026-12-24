import { NextRequest, NextResponse } from "next/server";
import {
  getAutoSyncExports,
  getDesktopPrefsJson,
  getHintsDismissed,
  setAutoSyncExports,
  setDesktopPrefsJson,
  setHintsDismissed,
} from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json(
      {
        autoSyncExports: getAutoSyncExports(),
        hintsDismissed: getHintsDismissed(),
        desktopPrefs: getDesktopPrefsJson(),
      },
      { status: 200 }
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to load settings.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  let body: {
    autoSyncExports?: unknown;
    hintsDismissed?: unknown;
    desktopPrefs?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const hasAutoSync = typeof body.autoSyncExports === "boolean";
  const hasHintsDismissed = typeof body.hintsDismissed === "boolean";
  const hasDesktopPrefs =
    body.desktopPrefs !== undefined && body.desktopPrefs !== null;
  if (!hasAutoSync && !hasHintsDismissed && !hasDesktopPrefs) {
    return NextResponse.json(
      { error: "At least one settings field is required." },
      { status: 400 }
    );
  }

  try {
    let hintsDismissed = getHintsDismissed();
    if (hasHintsDismissed) {
      hintsDismissed = setHintsDismissed(body.hintsDismissed as boolean);
    }

    let desktopPrefs = getDesktopPrefsJson();
    if (hasDesktopPrefs) {
      desktopPrefs = setDesktopPrefsJson(body.desktopPrefs);
    }

    if (hasAutoSync) {
      const syncResult = setAutoSyncExports(body.autoSyncExports as boolean);
      return NextResponse.json(
        { ...syncResult, hintsDismissed, desktopPrefs },
        { status: 200 }
      );
    }

    return NextResponse.json(
      {
        autoSyncExports: getAutoSyncExports(),
        hintsDismissed,
        desktopPrefs,
      },
      { status: 200 }
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to update settings.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
