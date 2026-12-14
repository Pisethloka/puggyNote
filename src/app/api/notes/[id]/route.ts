import type { CoverStampId } from "@/types/notes";
import { NextRequest, NextResponse } from "next/server";
import { deleteNote, getNoteById, updateNote } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  try {
    const note = getNoteById(id);
    if (!note) {
      return NextResponse.json({ error: "Note not found." }, { status: 404 });
    }
    return NextResponse.json(note, { status: 200 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not load note.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  let body: {
    title?: unknown;
    content?: unknown;
    folderId?: unknown;
    isFavorite?: unknown;
    isPinned?: unknown;
    tags?: unknown;
    scheduledDate?: unknown;
    coverStamp?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const updates: {
    title?: string;
    content?: string;
    folderId?: string | null;
    isFavorite?: boolean;
    isPinned?: boolean;
    tags?: string[];
    scheduledDate?: string | null;
    coverStamp?: CoverStampId | null;
  } = {};

  if (body.title !== undefined) {
    if (typeof body.title !== "string") {
      return NextResponse.json({ error: "Invalid note title." }, { status: 400 });
    }
    updates.title = body.title;
  }
  if (body.content !== undefined) {
    if (typeof body.content !== "string") {
      return NextResponse.json({ error: "Invalid note content." }, { status: 400 });
    }
    updates.content = body.content;
  }
  if (body.folderId !== undefined) {
    if (body.folderId !== null && typeof body.folderId !== "string") {
      return NextResponse.json(
        { error: "Invalid folder identifier." },
        { status: 400 }
      );
    }
    updates.folderId = body.folderId;
  }
  if (body.isFavorite !== undefined) {
    if (typeof body.isFavorite !== "boolean") {
      return NextResponse.json(
        { error: "Invalid favorite flag." },
        { status: 400 }
      );
    }
    updates.isFavorite = body.isFavorite;
  }
  if (body.isPinned !== undefined) {
    if (typeof body.isPinned !== "boolean") {
      return NextResponse.json(
        { error: "Invalid pin flag." },
        { status: 400 }
      );
    }
    updates.isPinned = body.isPinned;
  }
  if (body.tags !== undefined) {
    if (!Array.isArray(body.tags) || body.tags.some((t) => typeof t !== "string")) {
      return NextResponse.json(
        { error: "Invalid tags list." },
        { status: 400 }
      );
    }
    updates.tags = body.tags;
  }
  if (body.scheduledDate !== undefined) {
    if (body.scheduledDate !== null && typeof body.scheduledDate !== "string") {
      return NextResponse.json(
        { error: "Invalid scheduled date." },
        { status: 400 }
      );
    }
    updates.scheduledDate = body.scheduledDate;
  }
  if (body.coverStamp !== undefined) {
    if (body.coverStamp !== null && typeof body.coverStamp !== "string") {
      return NextResponse.json(
        { error: "Invalid cover stamp." },
        { status: 400 }
      );
    }
    updates.coverStamp = body.coverStamp as CoverStampId | null;
  }

  try {
    const updated = updateNote(id, updates);
    if (!updated) {
      return NextResponse.json({ error: "Note not found." }, { status: 404 });
    }
    return NextResponse.json(updated, { status: 200 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not update note.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  try {
    const trashed = deleteNote(id);
    if (!trashed) {
      return NextResponse.json({ error: "Note not found." }, { status: 404 });
    }
    return NextResponse.json({ trashedId: id }, { status: 200 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not move note to Trash.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
