import { NextRequest, NextResponse } from "next/server";
import { deleteCalendarTask, updateCalendarTask } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  let body: {
    title?: unknown;
    dueDate?: unknown;
    category?: unknown;
    completed?: unknown;
    noteId?: unknown;
    recurrence?: unknown;
    completedDates?: unknown;
    toggleCompletedDate?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const updates: {
    title?: string;
    dueDate?: string;
    category?: string;
    completed?: boolean;
    noteId?: string | null;
    recurrence?: string;
    completedDates?: string[];
    toggleCompletedDate?: { date: string; completed: boolean };
  } = {};

  if (body.title !== undefined) {
    if (typeof body.title !== "string") {
      return NextResponse.json({ error: "Invalid task title." }, { status: 400 });
    }
    updates.title = body.title;
  }
  if (body.dueDate !== undefined) {
    if (typeof body.dueDate !== "string") {
      return NextResponse.json({ error: "Invalid task date." }, { status: 400 });
    }
    updates.dueDate = body.dueDate;
  }
  if (body.category !== undefined) {
    if (typeof body.category !== "string") {
      return NextResponse.json({ error: "Invalid task category." }, { status: 400 });
    }
    updates.category = body.category;
  }
  if (body.completed !== undefined) {
    if (typeof body.completed !== "boolean") {
      return NextResponse.json({ error: "Invalid completed flag." }, { status: 400 });
    }
    updates.completed = body.completed;
  }
  if (body.noteId !== undefined) {
    if (body.noteId !== null && typeof body.noteId !== "string") {
      return NextResponse.json({ error: "Invalid noteId." }, { status: 400 });
    }
    updates.noteId = typeof body.noteId === "string" ? body.noteId.trim() || null : null;
  }
  if (body.recurrence !== undefined) {
    if (typeof body.recurrence !== "string") {
      return NextResponse.json({ error: "Invalid recurrence." }, { status: 400 });
    }
    updates.recurrence = body.recurrence;
  }
  if (body.completedDates !== undefined) {
    if (
      !Array.isArray(body.completedDates) ||
      body.completedDates.some((d) => typeof d !== "string")
    ) {
      return NextResponse.json(
        { error: "Invalid completedDates array." },
        { status: 400 }
      );
    }
    updates.completedDates = body.completedDates as string[];
  }
  if (body.toggleCompletedDate !== undefined) {
    const rawToggle = body.toggleCompletedDate as {
      date?: unknown;
      completed?: unknown;
    } | null;
    if (
      !rawToggle ||
      typeof rawToggle !== "object" ||
      typeof rawToggle.date !== "string" ||
      typeof rawToggle.completed !== "boolean"
    ) {
      return NextResponse.json(
        { error: "Invalid toggleCompletedDate payload." },
        { status: 400 }
      );
    }
    updates.toggleCompletedDate = {
      date: rawToggle.date,
      completed: rawToggle.completed,
    };
  }

  try {
    const updated = updateCalendarTask(id, updates);
    if (!updated) {
      return NextResponse.json({ error: "Task not found." }, { status: 404 });
    }
    return NextResponse.json(updated, { status: 200 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not update task.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  try {
    const deleted = deleteCalendarTask(id);
    if (!deleted) {
      return NextResponse.json({ error: "Task not found." }, { status: 404 });
    }
    return NextResponse.json({ deletedId: id }, { status: 200 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not delete task.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
