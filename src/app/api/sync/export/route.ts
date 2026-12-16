import { NextResponse } from "next/server";
import { buildBackupZipBuffer } from "@/lib/backup-zip";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const buffer = await buildBackupZipBuffer();
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": 'attachment; filename="puggynote-sync.zip"',
        "Content-Length": String(buffer.byteLength),
      },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not export sync ZIP.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
