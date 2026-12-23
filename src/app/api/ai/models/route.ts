import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function validateLoopbackBaseUrl(raw: string): URL {
  const parsed = new URL(raw.trim().replace(/\/+$/, ""));
  if (parsed.protocol !== "http:") {
    throw new Error("Only http:// local server URLs are allowed.");
  }
  const host = parsed.hostname.toLowerCase();
  if (host !== "127.0.0.1" && host !== "localhost" && host !== "::1" && host !== "[::1]") {
    throw new Error("Local AI server URL must point to 127.0.0.1, localhost, or [::1].");
  }
  return parsed;
}

export async function POST(request: NextRequest) {
  let body: { provider?: unknown; baseUrl?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const provider = body.provider === "openai-local" ? "openai-local" : "ollama";
  const rawBase =
    typeof body.baseUrl === "string" && body.baseUrl.trim()
      ? body.baseUrl.trim()
      : provider === "openai-local"
        ? "http://127.0.0.1:1234"
        : "http://127.0.0.1:11434";

  let base: URL;
  try {
    base = validateLoopbackBaseUrl(rawBase);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid local AI URL." },
      { status: 400 }
    );
  }

  const suffix = provider === "openai-local" ? "/v1/models" : "/api/tags";
  const basePath = base.pathname.replace(/\/+$/, "");
  const target = `${base.origin}${basePath}${suffix}`;

  try {
    const res = await fetch(target, {
      method: "GET",
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) {
      return NextResponse.json(
        { error: `Local AI server returned HTTP ${res.status}.` },
        { status: 502 }
      );
    }
    const json = (await res.json()) as {
      models?: Array<{ name?: string; id?: string }>;
      data?: Array<{ id?: string; name?: string }>;
    };
    const rawList = provider === "openai-local" ? json.data ?? [] : json.models ?? [];
    const models = rawList
      .map((item) => (typeof item.name === "string" ? item.name : item.id ?? ""))
      .map((name) => name.trim())
      .filter(Boolean);
    return NextResponse.json({ ok: true, models });
  } catch {
    return NextResponse.json(
      {
        error: `Could not reach local AI server at ${base.origin}. Start ${
          provider === "openai-local" ? "LM Studio" : "Ollama"
        } and try again.`,
      },
      { status: 502 }
    );
  }
}
