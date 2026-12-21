import { NextRequest, NextResponse } from "next/server";

interface CloudProxyRequest {
  action?: "download" | "upload";
  url?: string;
  authHeader?: string;
  base64Body?: string;
}

const MAX_BYTES = 55 * 1024 * 1024;

function validateHttpUrl(raw: string): URL {
  const parsed = new URL(raw.trim());
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only http:// and https:// URLs are supported.");
  }
  return parsed;
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as CloudProxyRequest;
    if (!body.url) {
      return NextResponse.json({ error: "Missing WebDAV URL." }, { status: 400 });
    }
    const target = validateHttpUrl(body.url);
    const headers: Record<string, string> = {};
    if (body.authHeader && body.authHeader.trim()) {
      headers.Authorization = body.authHeader.trim();
    }

    if (body.action === "upload") {
      if (!body.base64Body) {
        return NextResponse.json({ error: "Missing upload payload." }, { status: 400 });
      }
      const bytes = Buffer.from(body.base64Body, "base64");
      if (bytes.byteLength > MAX_BYTES) {
        return NextResponse.json({ error: "Archive exceeds 55 MB limit." }, { status: 413 });
      }
      headers["Content-Type"] = "application/zip";
      const res = await fetch(target.toString(), {
        method: "PUT",
        headers,
        body: bytes,
      });
      if (!res.ok) {
        return NextResponse.json(
          { status: res.status, error: `Remote server returned HTTP ${res.status}.` },
          { status: 502 }
        );
      }
      return NextResponse.json({ status: res.status });
    }

    const res = await fetch(target.toString(), { method: "GET", headers });
    if (res.status === 404) {
      return NextResponse.json({ status: 404, base64: "" });
    }
    if (!res.ok) {
      return NextResponse.json(
        { status: res.status, error: `Remote server returned HTTP ${res.status}.` },
        { status: 502 }
      );
    }
    const arr = await res.arrayBuffer();
    if (arr.byteLength > MAX_BYTES) {
      return NextResponse.json({ error: "Remote archive exceeds 55 MB limit." }, { status: 413 });
    }
    return NextResponse.json({
      status: res.status,
      base64: Buffer.from(arr).toString("base64"),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Cloud sync request failed." },
      { status: 500 }
    );
  }
}
