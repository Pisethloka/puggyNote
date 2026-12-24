import type { AiProviderId, DesktopUserPreferences } from "@/lib/user-preferences";
import type { RelatedNoteMatch } from "@/lib/note-style";

export type AiActionId =
  | "ask"
  | "summarize"
  | "flashcards"
  | "explain"
  | "cleanup"
  | "table"
  | "continue";

export interface AiActionSpec {
  id: AiActionId;
  label: string;
  shortLabel: string;
  description: string;
  systemPrompt: string;
}

export interface AiStudyContext {
  noteTitle?: string;
  noteTags?: string[];
  noteHeadings?: string[];
  stylePromptBlock?: string;
  relatedNotes?: RelatedNoteMatch[];
}

const ASK_ACTION: AiActionSpec = {
  id: "ask",
  label: "Ask Anything",
  shortLabel: "Ask AI",
  description: "Write a custom prompt using this note as context",
  systemPrompt:
    "You are a focused study and note-taking assistant. Answer the user's request accurately using the provided note context and any related notes when helpful. Output clean Markdown ready to insert into a note, with no conversational filler preamble.",
};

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
  {
    id: "table",
    label: "Make Table",
    shortLabel: "Table",
    description: "Turn key facts or comparisons into a GFM table",
    systemPrompt:
      "You are a study assistant. Organize the key concepts, comparisons, or facts from the provided text into a clean GitHub Flavored Markdown table with clear column headers. Output only the table Markdown (plus an optional 1-line title if genuinely needed) with no intro or outro.",
  },
  {
    id: "continue",
    label: "Continue Writing",
    shortLabel: "Continue",
    description: "Extend the current note naturally",
    systemPrompt:
      "You are a study assistant helping the user continue their note seamlessly. Write the next logical section or bullet points matching the note's topic, depth, and formatting. Do not repeat what is already written. Output only the new Markdown continuation.",
  },
];

export const AI_ACTION_MAP: Record<AiActionId, AiActionSpec> = {
  ask: ASK_ACTION,
  summarize: AI_ACTIONS[0],
  flashcards: AI_ACTIONS[1],
  explain: AI_ACTIONS[2],
  cleanup: AI_ACTIONS[3],
  table: AI_ACTIONS[4],
  continue: AI_ACTIONS[5],
};

function buildSystemPrompt(
  basePrompt: string,
  action: AiActionId,
  context?: AiStudyContext
): string {
  const parts = [basePrompt];
  if (context?.stylePromptBlock) {
    parts.push(context.stylePromptBlock);
    if (action === "flashcards") {
      parts.push(
        "IMPORTANT: Keep the exact plain Q:/A: card format above with blank lines between cards. Do not add Markdown headings, bullets, or numbering."
      );
    } else if (action === "table") {
      parts.push(
        "IMPORTANT: Output a valid GitHub Flavored Markdown table as requested."
      );
    }
  }
  return parts.join("\n\n");
}

function buildContextHeader(context?: AiStudyContext): string {
  if (!context) return "";
  const lines: string[] = [];
  if (context.noteTitle?.trim()) {
    lines.push(`Note title: ${context.noteTitle.trim()}`);
  }
  if (context.noteTags && context.noteTags.length > 0) {
    lines.push(`Tags: ${context.noteTags.map((t) => `#${t}`).join(" ")}`);
  }
  if (context.noteHeadings && context.noteHeadings.length > 0) {
    lines.push(`Headings: ${context.noteHeadings.slice(0, 12).join(" > ")}`);
  }
  if (context.relatedNotes && context.relatedNotes.length > 0) {
    lines.push("Related notes for background context:");
    for (const rel of context.relatedNotes) {
      lines.push(`[[${rel.title}]]:\n${rel.snippet}`);
    }
  }
  return lines.join("\n\n");
}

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

export interface GeminiSecretStatus {
  hasGeminiKey: boolean;
  maskedKey: string | null;
  storage: string;
}

export async function fetchGeminiKeyStatus(): Promise<GeminiSecretStatus> {
  const res = await fetch("/api/ai/secret", { cache: "no-store" });
  const data = (await res.json().catch(() => ({}))) as Partial<GeminiSecretStatus> & {
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || "Could not check saved Gemini API key.");
  }
  return {
    hasGeminiKey: Boolean(data.hasGeminiKey),
    maskedKey: typeof data.maskedKey === "string" ? data.maskedKey : null,
    storage: typeof data.storage === "string" ? data.storage : "encrypted-file",
  };
}

export async function saveGeminiKey(geminiKey: string): Promise<GeminiSecretStatus> {
  const res = await fetch("/api/ai/secret", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ geminiKey: geminiKey.trim() }),
  });
  const data = (await res.json().catch(() => ({}))) as Partial<GeminiSecretStatus> & {
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || "Could not save Gemini API key.");
  }
  return {
    hasGeminiKey: Boolean(data.hasGeminiKey),
    maskedKey: typeof data.maskedKey === "string" ? data.maskedKey : null,
    storage: typeof data.storage === "string" ? data.storage : "encrypted-file",
  };
}

export async function deleteGeminiKey(): Promise<GeminiSecretStatus> {
  const res = await fetch("/api/ai/secret", { method: "DELETE" });
  const data = (await res.json().catch(() => ({}))) as Partial<GeminiSecretStatus> & {
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || "Could not remove Gemini API key.");
  }
  return {
    hasGeminiKey: Boolean(data.hasGeminiKey),
    maskedKey: null,
    storage: typeof data.storage === "string" ? data.storage : "encrypted-file",
  };
}

export async function fetchInstalledAiModels(
  prefs: Pick<DesktopUserPreferences, "aiProvider" | "aiBaseUrl">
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
  customPrompt?: string;
  noteTitle?: string;
  context?: AiStudyContext;
  prefs: DesktopUserPreferences;
  signal?: AbortSignal;
}): Promise<string> {
  const { action, text, customPrompt, noteTitle, context, prefs, signal } = params;
  const spec = AI_ACTION_MAP[action];
  const trimmedText = text.trim();
  const trimmedPrompt = (customPrompt ?? "").trim();

  if (action === "ask") {
    if (!trimmedPrompt) {
      throw new Error("Enter a prompt or pick one of the quick actions below.");
    }
  } else if (!trimmedText) {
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

  const mergedContext: AiStudyContext = {
    ...context,
    noteTitle: context?.noteTitle ?? noteTitle,
  };
  const header = buildContextHeader(mergedContext);
  const parts: string[] = [];
  if (header) parts.push(header);
  if (trimmedPrompt) {
    parts.push(`User request: ${trimmedPrompt}`);
  }
  if (trimmedText) {
    parts.push(`Current note content:\n${trimmedText}`);
  }

  return runRawAiPrompt({
    prefs: { ...prefs, aiModel: model },
    systemPrompt: buildSystemPrompt(spec.systemPrompt, action, mergedContext),
    userPrompt: parts.join("\n\n"),
    signal,
  });
}

export async function runAiRefineAction(params: {
  currentDraft: string;
  instruction: string;
  action?: AiActionId;
  context?: AiStudyContext;
  prefs: DesktopUserPreferences;
  signal?: AbortSignal;
}): Promise<string> {
  const {
    currentDraft,
    instruction,
    action = "ask",
    context,
    prefs,
    signal,
  } = params;
  const draft = currentDraft.trim();
  const trimmedInstruction = instruction.trim();
  if (!draft) {
    throw new Error("Generate an AI draft before refining it.");
  }
  if (!trimmedInstruction) {
    throw new Error("Type how you want to refine this draft.");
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

  const baseRefinePrompt =
    "You are a precise study assistant revising an existing Markdown draft according to the user's follow-up instruction. Keep accurate details from the draft unless asked to change them. Output only the revised Markdown with no intro or outro.";
  const header = buildContextHeader(context);
  const userParts = [
    header,
    `Follow-up instruction: ${trimmedInstruction}`,
    `Current draft:\n${draft}`,
  ].filter(Boolean);

  return runRawAiPrompt({
    prefs: { ...prefs, aiModel: model },
    systemPrompt: buildSystemPrompt(baseRefinePrompt, action, context),
    userPrompt: userParts.join("\n\n"),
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
    const res = await fetch("/api/ai/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        provider: "gemini",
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
      throw new Error(data.error || `Gemini returned HTTP ${res.status}.`);
    }
    const out = (data.text ?? "").trim();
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
