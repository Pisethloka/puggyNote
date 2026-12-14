import { NextRequest, NextResponse } from "next/server";
import { ForbiddenError, manageFolderLock } from "@/lib/db";
import { parseLockActionBody } from "@/lib/lock";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  let body: ReturnType<typeof parseLockActionBody>;
  try {
    const json = await request.json();
    body = parseLockActionBody(json);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid JSON body." },
      { status: 400 }
    );
  }

  try {
    const result = manageFolderLock(id, body);
    if (!result) {
      return NextResponse.json({ error: "Folder not found." }, { status: 404 });
    }
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    if (error instanceof ForbiddenError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    const message =
      error instanceof Error ? error.message : "Could not update folder lock.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
