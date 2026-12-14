import { NextRequest, NextResponse } from "next/server";
import { restoreNoteRevision } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ id: string; revId: string }> }
) {
  const { id, revId } = await context.params;
  try {
    const restored = restoreNoteRevision(id, revId);
    if (!restored) {
      return NextResponse.json(
        { error: "Note or revision not found." },
        { status: 404 }
      );
    }
    return NextResponse.json(restored, { status: 200 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not restore revision.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
