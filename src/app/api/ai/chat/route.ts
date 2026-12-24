import { NextRequest, NextResponse } from "next/server";
import { loadGeminiSecret, validateGeminiModel } from "@/lib/ai-secret-server";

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
  let body: {
    provider?: unknown;
    baseUrl?: unknown;
    model?: unknown;
    systemPrompt?: unknown;
    userPrompt?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const rawProvider = typeof body.provider === "string" ? body.provider : "ollama";
  const model = typeof body.model === "string" ? body.model.trim() : "";
  const systemPrompt =
    typeof body.systemPrompt === "string" ? body.systemPrompt : "";
  const userPrompt = typeof body.userPrompt === "string" ? body.userPrompt : "";

  if (!model) {
    return NextResponse.json({ error: "Missing model name." }, { status: 400 });
  }
  if (!userPrompt.trim()) {
    return NextResponse.json({ error: "Missing prompt text." }, { status: 400 });
  }

  if (rawProvider === "gemini") {
    let validModel: string;
    try {
      validModel = validateGeminiModel(model);
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Invalid Gemini model name." },
        { status: 400 }
      );
    }

    let apiKey: string | null;
    try {
      apiKey = loadGeminiSecret();
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Failed to load saved Gemini API key." },
        { status: 500 }
      );
    }

    if (!apiKey) {
      return NextResponse.json(
        { error: "Save your Gemini API key in Settings > AI Study first." },
        { status: 400 }
      );
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(validModel)}:generateContent`;
    const geminiBody = systemPrompt.trim()
      ? {
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: userPrompt }] }],
        }
      : {
          contents: [{ role: "user", parts: [{ text: userPrompt }] }],
        };

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify(geminiBody),
        signal: AbortSignal.timeout(120000),
      });
      const data = (await res.json().catch(() => ({}))) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        error?: { message?: string };
      };
      if (!res.ok) {
        const msg = (data.error?.message || `Gemini returned HTTP ${res.status}.`).replaceAll(
          apiKey,
          "[redacted]"
        );
        return NextResponse.json({ error: msg }, { status: 502 });
      }
      const out = (data.candidates?.[0]?.content?.parts ?? [])
        .map((p) => p.text ?? "")
        .join("")
        .trim();
      if (!out) {
        return NextResponse.json({ error: "Gemini returned an empty response." }, { status: 502 });
      }
      return NextResponse.json({ ok: true, text: out }, { status: 200 });
    } catch {
      return NextResponse.json(
        { error: "Could not reach Gemini API. Check your internet connection." },
        { status: 502 }
      );
    }
  }

  const provider = rawProvider === "openai-local" ? "openai-local" : "ollama";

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

  const suffix =
    provider === "openai-local" ? "/v1/chat/completions" : "/api/chat";
  const basePath = base.pathname.replace(/\/+$/, "");
  const target = `${base.origin}${basePath}${suffix}`;

  const messages = [
    ...(systemPrompt.trim() ? [{ role: "system", content: systemPrompt }] : []),
    { role: "user", content: userPrompt },
  ];

  try {
    const res = await fetch(target, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model, messages, stream: false }),
      signal: AbortSignal.timeout(120000),
    });
    const rawText = await res.text();
    let json: Record<string, unknown> = {};
    try {
      json = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      json = {};
    }
    if (!res.ok) {
      const serverErr =
        typeof json.error === "string"
          ? json.error
          : (json.error as { message?: string } | undefined)?.message;
      return NextResponse.json(
        { error: serverErr || `Local AI server returned HTTP ${res.status}.` },
        { status: 502 }
      );
    }

    let text = "";
    if (provider === "openai-local") {
      const choices = json.choices as
        | Array<{ message?: { content?: string } }>
        | undefined;
      text = choices?.[0]?.message?.content ?? "";
    } else {
      const message = json.message as { content?: string } | undefined;
      text =
        message?.content ??
        (typeof json.response === "string" ? json.response : "");
    }

    return NextResponse.json({ ok: true, text: text.trim() });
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
