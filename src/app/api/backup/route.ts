import { NextResponse } from "next/server";
import { buildBackupZipBuffer } from "@/lib/backup-zip";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const buffer = await buildBackupZipBuffer();
    const dateStamp = new Date().toISOString().slice(0, 10);
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="personal-notes-backup-${dateStamp}.zip"`,
        "Content-Length": String(buffer.byteLength),
      },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not create backup archive.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
