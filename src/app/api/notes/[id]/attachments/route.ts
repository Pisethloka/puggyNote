import { NextRequest, NextResponse } from "next/server";
import { addAttachment } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function parsePositiveInt(value: FormDataEntryValue | null): number | null {
  if (typeof value !== "string") return null;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Expected multipart form data." },
      { status: 400 }
    );
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: "File field is required." },
      { status: 400 }
    );
  }

  const width = parsePositiveInt(formData.get("width"));
  const height = parsePositiveInt(formData.get("height"));

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const attachment = addAttachment(id, buffer, {
      filename: file.name || "attachment",
      mimeType: file.type,
      width,
      height,
    });
    return NextResponse.json(attachment, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not save attachment.";
    const status = message === "Note not found." ? 404 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
