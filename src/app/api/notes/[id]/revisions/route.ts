import { NextRequest, NextResponse } from "next/server";
import { createNoteRevision, listNoteRevisions } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  try {
    const revisions = listNoteRevisions(id);
    if (!revisions) {
      return NextResponse.json({ error: "Note not found." }, { status: 404 });
    }
    return NextResponse.json({ revisions }, { status: 200 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not load revisions.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  try {
    const revisions = createNoteRevision(id);
    if (!revisions) {
      return NextResponse.json({ error: "Note not found." }, { status: 404 });
    }
    return NextResponse.json({ revisions }, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not save revision.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
