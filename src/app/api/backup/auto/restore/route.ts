import { NextRequest, NextResponse } from "next/server";
import { restoreAutoBackup } from "@/lib/backup-zip";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  let body: { filename?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (typeof body.filename !== "string" || !body.filename.trim()) {
    return NextResponse.json(
      { error: "Backup filename is required." },
      { status: 400 }
    );
  }

  try {
    const workspace = await restoreAutoBackup(body.filename.trim());
    return NextResponse.json(workspace, { status: 200 });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Could not restore automatic backup.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
