import fs from "node:fs";
import { NextRequest, NextResponse } from "next/server";
import { deleteAttachment, getAttachmentWithPath } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function sanitizeDispositionFilename(raw: string): string {
  return raw
    .replace(/[\r\n"\\]/g, "_")
    .replace(/[^\x20-\x7e]/g, "_")
    .trim() || "attachment";
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const result = getAttachmentWithPath(id);
  if (!result) {
    return NextResponse.json({ error: "Attachment not found." }, { status: 404 });
  }

  try {
    const bytes = fs.readFileSync(result.filePath);
    const mime = result.attachment.mimeType.toLowerCase();
    const forceDownload = request.nextUrl.searchParams.get("download") === "1";
    const isInlineSafe =
      !forceDownload &&
      (mime.startsWith("image/") || mime === "application/pdf");

    // Never serve HTML/XML/JS inline with active script content-types
    const safeMime =
      mime === "text/html" ||
      mime === "application/xml" ||
      mime === "text/javascript"
        ? "text/plain; charset=utf-8"
        : result.attachment.mimeType;

    const safeName = sanitizeDispositionFilename(result.attachment.filename);
    const disposition = isInlineSafe
      ? `inline; filename="${safeName}"`
      : `attachment; filename="${safeName}"`;

    return new NextResponse(bytes, {
      status: 200,
      headers: {
        "Content-Type": safeMime,
        "Content-Length": String(bytes.byteLength),
        "Content-Disposition": disposition,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=31536000, immutable",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to read attachment file." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  try {
    const deleted = deleteAttachment(id);
    if (!deleted) {
      return NextResponse.json({ error: "Attachment not found." }, { status: 404 });
    }
    return NextResponse.json({ deletedId: id }, { status: 200 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not delete attachment.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
