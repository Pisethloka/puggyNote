import { NextRequest, NextResponse } from "next/server";
import { createNote } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  let body: {
    title?: unknown;
    content?: unknown;
    folderId?: unknown;
    isFavorite?: unknown;
    isPinned?: unknown;
    tags?: unknown;
    scheduledDate?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const folderId =
    typeof body.folderId === "string"
      ? body.folderId
      : body.folderId === null || body.folderId === undefined
        ? null
        : undefined;

  if (folderId === undefined) {
    return NextResponse.json(
      { error: "Invalid folder identifier." },
      { status: 400 }
    );
  }

  try {
    const note = createNote({
      title: typeof body.title === "string" ? body.title : undefined,
      content: typeof body.content === "string" ? body.content : "",
      folderId,
      isFavorite: Boolean(body.isFavorite),
      isPinned: Boolean(body.isPinned),
      tags: Array.isArray(body.tags)
        ? body.tags.filter((t): t is string => typeof t === "string")
        : undefined,
      scheduledDate:
        body.scheduledDate === null || typeof body.scheduledDate === "string"
          ? body.scheduledDate
          : undefined,
    });
    return NextResponse.json(note, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not create note.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
