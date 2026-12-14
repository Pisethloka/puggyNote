import { NextResponse } from "next/server";
import { emptyTrash } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const workspace = emptyTrash();
    return NextResponse.json(workspace, { status: 200 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not empty Trash.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
