import { NextRequest, NextResponse } from "next/server";
import { deleteTemplate } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  try {
    const deleted = deleteTemplate(id);
    if (!deleted) {
      return NextResponse.json(
        { error: "Template not found." },
        { status: 404 }
      );
    }
    return NextResponse.json({ deletedId: id }, { status: 200 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not delete template.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
