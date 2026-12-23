import type { AiProviderId, DesktopUserPreferences } from "@/lib/user-preferences";

export type AiActionId = "summarize" | "flashcards" | "explain" | "cleanup";

export interface AiActionSpec {
  id: AiActionId;
  label: string;
  shortLabel: string;
  description: string;
  systemPrompt: string;
}

export const AI_ACTIONS: AiActionSpec[] = [
  {
    id: "summarize",
    label: "Summarize Note",
    shortLabel: "Summarize",
    description: "Distill key points into concise bullets",
    systemPrompt:
      "You are a concise study assistant. Summarize the provided note into clean Markdown bullet points covering the core concepts, definitions, and takeaways. Output only the summary Markdown with no intro or outro.",
  },
  {
    id: "flashcards",
    label: "Make Flashcards",
    shortLabel: "Flashcards",
    description: "Generate Q: / A: cards for the quiz modal",
    systemPrompt:
      "You are a study assistant. Create 5 to 8 focused flashcards from the provided text. Output ONLY plain Q:/A: blocks with a blank line between each card, matching this exact format:\nQ: Question here?\nA: Clear concise answer.\nDo not add numbering, headings, bullet symbols, or intro text.",
  },
  {
    id: "explain",
    label: "Explain Simply",
    shortLabel: "Explain",
    description: "Break down a concept in plain language",
    systemPrompt:
      "You are a clear tutor. Explain the provided concept or passage in plain, easy-to-understand language using a short analogy or concrete example. Output clean Markdown only with no filler preamble.",
  },
  {
    id: "cleanup",
    label: "Clean Up Note",
    shortLabel: "Clean Up",
    description: "Fix grammar and structure rough notes",
    systemPrompt:
      "You are a careful note editor. Fix grammar, spelling, and formatting in the provided rough notes while preserving every fact, formula, and meaning. Organize with clean Markdown headings and bullet lists where helpful. Output only the cleaned Markdown.",
  },
];

export const AI_ACTION_MAP: Record<AiActionId, AiActionSpec> = {
  summarize: AI_ACTIONS[0],
  flashcards: AI_ACTIONS[1],
  explain: AI_ACTIONS[2],
  cleanup: AI_ACTIONS[3],
};

export const GEMINI_FREE_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
];

export function normalizeGeminiModel(raw: string): string {
  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed === "gemini-2.5-flash" ||
    trimmed === "gemini-2.5-flash-lite"
  ) {
    return GEMINI_FREE_MODELS[0];
  }
  return trimmed;
}

export function defaultBaseUrlForProvider(provider: AiProviderId): string {
  if (provider === "openai-local") return "http://127.0.0.1:1234";
  return "http://127.0.0.1:11434";
}

export async function fetchInstalledAiModels(
  prefs: Pick<DesktopUserPreferences, "aiProvider" | "aiBaseUrl" | "aiGeminiKey">
): Promise<string[]> {
  if (prefs.aiProvider === "gemini") {
    return GEMINI_FREE_MODELS;
  }

  const res = await fetch("/api/ai/models", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      provider: prefs.aiProvider,
      baseUrl: prefs.aiBaseUrl.trim() || defaultBaseUrlForProvider(prefs.aiProvider),
    }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    models?: string[];
    error?: string;
  };
  if (!res.ok) {
    throw new Error(
      data.error ||
        "Could not reach your local AI server. Make sure it is running and try again."
    );
  }
  return Array.isArray(data.models) ? data.models : [];
}

export async function runAiStudyAction(params: {
  action: AiActionId;
  text: string;
  noteTitle?: string;
  prefs: DesktopUserPreferences;
  signal?: AbortSignal;
}): Promise<string> {
  const { action, text, noteTitle, prefs, signal } = params;
  const spec = AI_ACTION_MAP[action];
  const trimmed = text.trim();
  if (!trimmed) {
    throw new Error("Add some note text or highlight a passage first.");
  }

  const model =
    prefs.aiProvider === "gemini"
      ? normalizeGeminiModel(prefs.aiModel)
      : prefs.aiModel.trim();
  if (!model) {
    throw new Error(
      "Choose a model in Settings > AI Study first (click Detect Models to find installed models)."
    );
  }

  const userPrompt = noteTitle
    ? `Note title: ${noteTitle}\n\n${trimmed}`
    : trimmed;

  return runRawAiPrompt({
    prefs: { ...prefs, aiModel: model },
    systemPrompt: spec.systemPrompt,
    userPrompt,
    signal,
  });
}

export async function runRawAiPrompt(params: {
  prefs: DesktopUserPreferences;
  systemPrompt: string;
  userPrompt: string;
  signal?: AbortSignal;
}): Promise<string> {
  const { prefs, systemPrompt, userPrompt, signal } = params;
  const model =
    prefs.aiProvider === "gemini"
      ? normalizeGeminiModel(prefs.aiModel)
      : prefs.aiModel.trim();
  if (!model) {
    throw new Error("Select or enter a model name first.");
  }

  if (prefs.aiProvider === "gemini") {
    const apiKey = prefs.aiGeminiKey.trim();
    if (!apiKey) {
      throw new Error("Enter your Gemini API key in Settings > AI Study.");
    }
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: "user", parts: [{ text: userPrompt }] }],
      }),
      signal,
    });
    const data = (await res.json().catch(() => ({}))) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      error?: { message?: string };
    };
    if (!res.ok) {
      throw new Error(data.error?.message || `Gemini returned HTTP ${res.status}.`);
    }
    const out = (data.candidates?.[0]?.content?.parts ?? [])
      .map((p) => p.text ?? "")
      .join("")
      .trim();
    if (!out) {
      throw new Error("Gemini returned an empty response.");
    }
    return out;
  }

  const res = await fetch("/api/ai/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      provider: prefs.aiProvider,
      baseUrl: prefs.aiBaseUrl.trim() || defaultBaseUrlForProvider(prefs.aiProvider),
      model,
      systemPrompt,
      userPrompt,
    }),
    signal,
  });
  const data = (await res.json().catch(() => ({}))) as {
    text?: string;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(
      data.error ||
        "Could not get a response from your local AI server. Verify it is running."
    );
  }
  const out = (data.text ?? "").trim();
  if (!out) {
    throw new Error("The model returned an empty response.");
  }
  return out;
}
