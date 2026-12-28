import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json(
    { error: "One-click updates are available in the Windows desktop app." },
    { status: 400 }
  );
}
