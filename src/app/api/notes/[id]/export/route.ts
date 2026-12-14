import { NextRequest, NextResponse } from "next/server";
import { getNoteById } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function sanitizeExportFilename(rawTitle: string): string {
  const cleaned = rawTitle
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]+/g, "-")
    .replace(/\s+/g, " ")
    .replace(/^\.+|\.+$/g, "")
    .trim();
  return cleaned || "note";
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const note = getNoteById(id);
  if (!note) {
    return NextResponse.json({ error: "Note not found." }, { status: 404 });
  }

  const cleanTitle = note.title.trim() || "Untitled Note";
  const markdown = `# ${cleanTitle}\n\n${note.content}`;
  const safeName = `${sanitizeExportFilename(cleanTitle)}.md`;
  const asciiFallback =
    safeName.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "'") || "note.md";
  const encodedName = encodeURIComponent(safeName);

  return new NextResponse(markdown, {
    status: 200,
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodedName}`,
      "Cache-Control": "no-store",
    },
  });
}
