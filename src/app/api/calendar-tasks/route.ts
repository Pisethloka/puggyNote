import { NextRequest, NextResponse } from "next/server";
import { createCalendarTask } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  let body: {
    title?: unknown;
    dueDate?: unknown;
    category?: unknown;
    noteId?: unknown;
    recurrence?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  let noteId: string | null = null;
  if (body.noteId !== undefined && body.noteId !== null) {
    if (typeof body.noteId !== "string") {
      return NextResponse.json({ error: "Invalid noteId." }, { status: 400 });
    }
    noteId = body.noteId.trim() || null;
  }

  try {
    const task = createCalendarTask({
      title: typeof body.title === "string" ? body.title : "",
      dueDate: typeof body.dueDate === "string" ? body.dueDate : "",
      category: typeof body.category === "string" ? body.category : "important",
      noteId,
      recurrence: typeof body.recurrence === "string" ? body.recurrence : "none",
    });
    return NextResponse.json(task, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not create task.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
