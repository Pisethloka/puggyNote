import { NextRequest, NextResponse } from "next/server";
import { permanentlyDeleteItems } from "@/lib/db";
import type { SelectionEntry } from "@/types/notes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function parseItems(raw: unknown): SelectionEntry[] | null {
  if (!Array.isArray(raw)) return null;
  const out: SelectionEntry[] = [];
  for (const entry of raw) {
    if (
      typeof entry === "object" &&
      entry !== null &&
      (entry.type === "folder" || entry.type === "note") &&
      typeof entry.id === "string"
    ) {
      out.push({ type: entry.type, id: entry.id });
    } else {
      return null;
    }
  }
  return out;
}

export async function POST(request: NextRequest) {
  let body: { items?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const items = parseItems(body.items);
  if (!items || items.length === 0) {
    return NextResponse.json({ error: "No items specified." }, { status: 400 });
  }

  try {
    const workspace = permanentlyDeleteItems(items);
    return NextResponse.json(workspace, { status: 200 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not permanently delete items.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
