import { NextResponse } from "next/server";
import { exportAllNotesToAppFolder } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const result = exportAllNotesToAppFolder();
    return NextResponse.json(result);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to export notes to app folder.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
