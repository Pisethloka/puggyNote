import { NextRequest, NextResponse } from "next/server";
import { bulkFavorite, bulkMove, bulkTrash } from "@/lib/db";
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
  let body: {
    action?: unknown;
    items?: unknown;
    targetFolderId?: unknown;
    isFavorite?: unknown;
  };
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
    if (body.action === "move") {
      const target =
        typeof body.targetFolderId === "string"
          ? body.targetFolderId
          : body.targetFolderId === null || body.targetFolderId === undefined
            ? null
            : undefined;
      if (target === undefined) {
        return NextResponse.json(
          { error: "Invalid target folder." },
          { status: 400 }
        );
      }
      return NextResponse.json(bulkMove(items, target), { status: 200 });
    }

    if (body.action === "favorite") {
      if (typeof body.isFavorite !== "boolean") {
        return NextResponse.json(
          { error: "isFavorite boolean is required." },
          { status: 400 }
        );
      }
      const noteIds = items.filter((i) => i.type === "note").map((i) => i.id);
      return NextResponse.json(bulkFavorite(noteIds, body.isFavorite), {
        status: 200,
      });
    }

    if (body.action === "trash") {
      return NextResponse.json(bulkTrash(items), { status: 200 });
    }

    return NextResponse.json({ error: "Unsupported bulk action." }, { status: 400 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Bulk operation failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
