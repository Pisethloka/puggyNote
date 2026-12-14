import { NextRequest, NextResponse } from "next/server";
import { exportNoteToAppFolder } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const saved = exportNoteToAppFolder(id);
    if (!saved) {
      return NextResponse.json({ error: "Note not found." }, { status: 404 });
    }
    return NextResponse.json({
      saved: true,
      path: saved.path,
      relativePath: saved.relativePath,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to export note.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
