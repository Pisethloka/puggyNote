import { NextRequest, NextResponse } from "next/server";
import {
  createAutoBackup,
  ensureAutoBackup,
  listAutoBackups,
} from "@/lib/backup-zip";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const ensure = request.nextUrl.searchParams.get("ensure") === "1";
    const backups = ensure ? await ensureAutoBackup(15) : listAutoBackups();
    return NextResponse.json({ backups }, { status: 200 });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Could not read automatic backups.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST() {
  try {
    const backups = await createAutoBackup();
    return NextResponse.json({ backups }, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Could not create automatic backup.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
