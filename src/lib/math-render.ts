import type katex from "katex";

type KatexModule = typeof katex;

let cachedKatex: KatexModule | null = null;
let loadPromise: Promise<KatexModule> | null = null;

export function getLoadedKatex(): KatexModule | null {
  return cachedKatex;
}

export function loadKatex(): Promise<KatexModule> {
  if (cachedKatex) {
    return Promise.resolve(cachedKatex);
  }
  if (!loadPromise) {
    loadPromise = Promise.all([
      import("katex"),
      import("katex/dist/katex.min.css"),
    ])
      .then(([mod]) => {
        const resolved = (mod as unknown as { default?: KatexModule }).default ?? (mod as unknown as KatexModule);
        cachedKatex = resolved;
        return resolved;
      })
      .catch((err) => {
        loadPromise = null;
        throw err;
      });
  }
  return loadPromise;
}

export function renderLatexToHtml(
  katexApi: KatexModule,
  latex: string,
  displayMode: boolean
): string {
  return katexApi.renderToString(latex, {
    displayMode,
    throwOnError: false,
    strict: false,
    trust: false,
  });
}
