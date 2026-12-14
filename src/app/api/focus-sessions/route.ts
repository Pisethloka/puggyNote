import { NextRequest, NextResponse } from "next/server";
import { getFocusStats, recordFocusSession } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const today = request.nextUrl.searchParams.get("today") ?? undefined;
    const summary = getFocusStats(today);
    return NextResponse.json(summary, { status: 200 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not load focus stats.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function POST(request: NextRequest) {
  let body: { dateKey?: unknown; durationMinutes?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (typeof body.dateKey !== "string") {
    return NextResponse.json(
      { error: "dateKey is required (YYYY-MM-DD)." },
      { status: 400 }
    );
  }
  const duration = Number(body.durationMinutes);
  if (!Number.isInteger(duration)) {
    return NextResponse.json(
      { error: "durationMinutes must be an integer." },
      { status: 400 }
    );
  }

  try {
    const summary = recordFocusSession(body.dateKey, duration);
    return NextResponse.json(summary, { status: 201 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not record focus session.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
