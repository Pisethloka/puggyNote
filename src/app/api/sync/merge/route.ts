import { NextRequest, NextResponse } from "next/server";
import { mergeFromZipBuffer } from "@/lib/backup-zip";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_SYNC_BYTES = 55 * 1024 * 1024;

export async function POST(request: NextRequest) {
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Expected multipart form data." },
      { status: 400 }
    );
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: "Sync ZIP file is required." },
      { status: 400 }
    );
  }

  if (file.size === 0 || file.size > MAX_SYNC_BYTES) {
    return NextResponse.json(
      { error: "Sync archive must be between 1 byte and 55 MB." },
      { status: 400 }
    );
  }

  try {
    const bytes = Buffer.from(await file.arrayBuffer());
    const stats = await mergeFromZipBuffer(bytes);
    return NextResponse.json(stats, { status: 200 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not merge sync archive.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
