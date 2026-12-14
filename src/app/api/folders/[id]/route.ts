import type { CoverStampId } from "@/types/notes";
import { NextRequest, NextResponse } from "next/server";
import { deleteFolder, updateFolder } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  let body: {
    name?: unknown;
    parentId?: unknown;
    tabColor?: unknown;
    coverStamp?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const updates: {
    name?: string;
    parentId?: string | null;
    tabColor?: string;
    coverStamp?: CoverStampId | null;
  } = {};
  if (body.name !== undefined) {
    if (typeof body.name !== "string") {
      return NextResponse.json({ error: "Invalid folder name." }, { status: 400 });
    }
    updates.name = body.name;
  }
  if (body.parentId !== undefined) {
    if (body.parentId !== null && typeof body.parentId !== "string") {
      return NextResponse.json(
        { error: "Invalid parent folder identifier." },
        { status: 400 }
      );
    }
    updates.parentId = body.parentId;
  }
  if (body.tabColor !== undefined) {
    if (typeof body.tabColor !== "string") {
      return NextResponse.json({ error: "Invalid folder tab color." }, { status: 400 });
    }
    updates.tabColor = body.tabColor;
  }
  if (body.coverStamp !== undefined) {
    if (body.coverStamp !== null && typeof body.coverStamp !== "string") {
      return NextResponse.json({ error: "Invalid cover stamp." }, { status: 400 });
    }
    updates.coverStamp = body.coverStamp as CoverStampId | null;
  }

  try {
    const updated = updateFolder(id, updates);
    if (!updated) {
      return NextResponse.json({ error: "Folder not found." }, { status: 404 });
    }
    return NextResponse.json(updated, { status: 200 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not update folder.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  try {
    const trashed = deleteFolder(id);
    if (!trashed) {
      return NextResponse.json({ error: "Folder not found." }, { status: 404 });
    }
    return NextResponse.json({ trashedId: id }, { status: 200 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not move folder to Trash.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
