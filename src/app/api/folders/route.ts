import { NextRequest, NextResponse } from "next/server";
import { createFolder } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  let body: { name?: unknown; parentId?: unknown; tabColor?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const name = typeof body.name === "string" ? body.name : "";
  const parentId =
    typeof body.parentId === "string"
      ? body.parentId
      : body.parentId === null || body.parentId === undefined
        ? null
        : undefined;

  if (parentId === undefined) {
    return NextResponse.json(
      { error: "Invalid parent folder identifier." },
      { status: 400 }
    );
  }

  const tabColor = typeof body.tabColor === "string" ? body.tabColor : undefined;

  try {
    const folder = createFolder(name, parentId, tabColor);
    return NextResponse.json(folder, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not create folder.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
