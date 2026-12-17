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

function parseByteRange(
  raw: string,
  total: number
): [number, number] | null {
  if (total <= 0) return null;
  const spec = raw.trim();
  if (!spec.startsWith("bytes=")) return null;
  const first = spec.slice(6).split(",")[0]?.trim() ?? "";
  const dashIdx = first.indexOf("-");
  if (dashIdx === -1) return null;
  const startStr = first.slice(0, dashIdx).trim();
  const endStr = first.slice(dashIdx + 1).trim();
  if (!startStr) {
    const suffixLen = Number(endStr);
    if (!Number.isInteger(suffixLen) || suffixLen <= 0) return null;
    return [Math.max(0, total - suffixLen), total - 1];
  }
  const start = Number(startStr);
  if (!Number.isInteger(start) || start < 0 || start >= total) return null;
  const end = endStr
    ? Math.min(total - 1, Number(endStr))
    : total - 1;
  if (!Number.isInteger(end) || end < start) return null;
  return [start, end];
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
      (mime.startsWith("image/") ||
        mime === "application/pdf" ||
        mime.startsWith("audio/"));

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

    const rangeHeader = request.headers.get("range");
    if (rangeHeader) {
      const parsedRange = parseByteRange(rangeHeader, bytes.byteLength);
      if (!parsedRange) {
        return new NextResponse(null, {
          status: 416,
          headers: {
            "Content-Range": `bytes */${bytes.byteLength}`,
          },
        });
      }
      const [start, end] = parsedRange;
      const chunk = bytes.subarray(start, end + 1);
      return new NextResponse(new Uint8Array(chunk), {
        status: 206,
        headers: {
          "Content-Type": safeMime,
          "Content-Length": String(chunk.byteLength),
          "Content-Range": `bytes ${start}-${end}/${bytes.byteLength}`,
          "Accept-Ranges": "bytes",
          "Content-Disposition": disposition,
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "private, max-age=31536000, immutable",
        },
      });
    }

    return new NextResponse(bytes, {
      status: 200,
      headers: {
        "Content-Type": safeMime,
        "Content-Length": String(bytes.byteLength),
        "Accept-Ranges": "bytes",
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
