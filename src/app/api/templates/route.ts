import { NextRequest, NextResponse } from "next/server";
import { createTemplate } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  let body: { name?: unknown; content?: unknown; tags?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  try {
    const template = createTemplate({
      name: typeof body.name === "string" ? body.name : "",
      content: typeof body.content === "string" ? body.content : "",
      tags: Array.isArray(body.tags)
        ? body.tags.filter((t): t is string => typeof t === "string")
        : [],
    });
    return NextResponse.json(template, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not save template.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
