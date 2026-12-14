import type { LanguageFn } from "highlight.js";
import { createLowlight } from "lowlight";
import { normalizeCodeLanguage, type CodeLanguageId } from "@/lib/code-languages";

type LanguageModule = { default: LanguageFn };

const LANGUAGE_LOADERS: Record<CodeLanguageId, () => Promise<LanguageModule>> = {
  javascript: () => import("highlight.js/lib/languages/javascript"),
  typescript: () => import("highlight.js/lib/languages/typescript"),
  php: () => import("highlight.js/lib/languages/php"),
  python: () => import("highlight.js/lib/languages/python"),
  rust: () => import("highlight.js/lib/languages/rust"),
  sql: () => import("highlight.js/lib/languages/sql"),
  bash: () => import("highlight.js/lib/languages/bash"),
  json: () => import("highlight.js/lib/languages/json"),
  css: () => import("highlight.js/lib/languages/css"),
  xml: () => import("highlight.js/lib/languages/xml"),
  c: () => import("highlight.js/lib/languages/c"),
  cpp: () => import("highlight.js/lib/languages/cpp"),
  java: () => import("highlight.js/lib/languages/java"),
  go: () => import("highlight.js/lib/languages/go"),
  markdown: () => import("highlight.js/lib/languages/markdown"),
};

export type AppLowlight = ReturnType<typeof createLowlight>;

const inFlightLoads = new WeakMap<AppLowlight, Map<CodeLanguageId, Promise<boolean>>>();

export function createLazyLowlight(): AppLowlight {
  return createLowlight();
}

export async function ensureLowlightLanguage(
  lowlight: AppLowlight,
  rawLang: string
): Promise<boolean> {
  const normalized = normalizeCodeLanguage(rawLang);
  if (!normalized) return false;
  if (lowlight.registered(normalized)) return false;

  let pendingMap = inFlightLoads.get(lowlight);
  if (!pendingMap) {
    pendingMap = new Map();
    inFlightLoads.set(lowlight, pendingMap);
  }

  const existing = pendingMap.get(normalized);
  if (existing) {
    return existing;
  }

  const loader = LANGUAGE_LOADERS[normalized];
  const promise = loader()
    .then((mod) => {
      if (!lowlight.registered(normalized)) {
        lowlight.register(normalized, mod.default);
        return true;
      }
      return false;
    })
    .catch(() => false)
    .finally(() => {
      pendingMap?.delete(normalized);
    });

  pendingMap.set(normalized, promise);
  return promise;
}
