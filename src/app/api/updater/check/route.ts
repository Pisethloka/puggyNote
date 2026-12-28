import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json({
    supported: false,
    currentVersion: "2.1.1",
    state: "idle",
    availableVersion: null,
    notes: null,
    pubDate: null,
    downloadedBytes: 0,
    totalBytes: null,
    progressPercent: null,
    error: null,
    lastCheckedAt: null,
  });
}
