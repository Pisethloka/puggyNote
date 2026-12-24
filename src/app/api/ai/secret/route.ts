import { NextRequest, NextResponse } from "next/server";
import {
  deleteGeminiSecret,
  getGeminiSecretStatus,
  saveGeminiSecret,
} from "@/lib/ai-secret-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json(getGeminiSecretStatus(), { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to inspect API key." },
      { status: 500 }
    );
  }
}

export async function PUT(request: NextRequest) {
  let body: { geminiKey?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const raw = typeof body.geminiKey === "string" ? body.geminiKey : "";
  try {
    const status = saveGeminiSecret(raw);
    return NextResponse.json({ ok: true, ...status }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid API key." },
      { status: 400 }
    );
  }
}

export async function DELETE() {
  try {
    const status = deleteGeminiSecret();
    return NextResponse.json({ ok: true, ...status }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete API key." },
      { status: 500 }
    );
  }
}
