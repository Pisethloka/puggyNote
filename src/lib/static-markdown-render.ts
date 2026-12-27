import { markdownToTiptapHtml } from "@/lib/markdown-doc";
import { renderLatexToHtml, type getLoadedKatex } from "@/lib/math-render";

type KatexApi = NonNullable<ReturnType<typeof getLoadedKatex>>;

function decodeHtmlAttr(raw: string): string {
  return raw
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function escapeHtmlText(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const CALLOUT_LABELS: Record<string, string> = {
  note: "Note",
  tip: "Tip",
  warning: "Warning",
};

/**
 * Renders stored Markdown into static HTML for print previews and Split-Note view,
 * hydrating KaTeX equations when loaded and labeling [!NOTE]/[!TIP]/[!WARNING] callouts.
 */
export function renderStaticNoteHtml(
  markdown: string,
  katexApi: KatexApi | null
): string {
  let html = markdownToTiptapHtml(markdown);

  // Hydrate block equations: <div data-math-block="true" data-latex="..."></div>
  html = html.replace(
    /<div\s+data-math-block="true"\s+data-latex="([^"]*)"\s*><\/div>/g,
    (_, rawLatex: string) => {
      const latex = decodeHtmlAttr(rawLatex);
      if (katexApi) {
        return `<div class="tiptap-math-block">${renderLatexToHtml(katexApi, latex, true)}</div>`;
      }
      return `<pre class="tiptap-math-block"><code>$$${escapeHtmlText(latex)}$$</code></pre>`;
    }
  );

  // Hydrate inline equations: <span data-inline-math="true" data-latex="...">...</span>
  html = html.replace(
    /<span\s+data-inline-math="true"\s+data-latex="([^"]*)"\s*>[\s\S]*?<\/span>/g,
    (_, rawLatex: string) => {
      const latex = decodeHtmlAttr(rawLatex);
      if (katexApi) {
        return `<span class="tiptap-inline-math">${renderLatexToHtml(katexApi, latex, false)}</span>`;
      }
      return `<code class="tiptap-inline-math">$${escapeHtmlText(latex)}$</code>`;
    }
  );

  // Inject clear header badge and variant class inside callout boxes
  html = html.replace(
    /<div\s+data-callout="(note|tip|warning)"\s*>/g,
    (_, variant: string) => {
      const label = CALLOUT_LABELS[variant] ?? "Note";
      return `<div data-callout="${variant}" class="tiptap-callout tiptap-callout-${variant}"><div class="tiptap-callout-header"><span class="tiptap-callout-badge">${label}</span></div><div class="tiptap-callout-body">`;
    }
  );

  // Render visible read-only checkboxes inside static task lists
  html = html.replace(
    /<li\s+data-type="taskItem"\s+data-checked="(true|false)"\s*>/g,
    (_, checked: string) => {
      const attr = checked === "true" ? ' checked=""' : "";
      return `<li data-type="taskItem" data-checked="${checked}"><label aria-hidden="true"><input type="checkbox" disabled=""${attr} /></label><div>`;
    }
  );
  html = html.replace(
    /(<li data-type="taskItem" data-checked="(?:true|false)">[\s\S]*?)<\/li>/g,
    "$1</div></li>"
  );

  // Close the injected .tiptap-callout-body wrapper before closing callout container
  // Balance nested divs inside callout blocks accurately using a small scanner.
  return closeCalloutBodyWrappers(html);
}

function closeCalloutBodyWrappers(html: string): string {
  const marker = '<div class="tiptap-callout-body">';
  let cursor = 0;
  let out = "";

  while (cursor < html.length) {
    const start = html.indexOf(marker, cursor);
    if (start === -1) {
      out += html.slice(cursor);
      break;
    }
    out += html.slice(cursor, start + marker.length);
    let scan = start + marker.length;
    let depth = 1;
    while (scan < html.length && depth > 0) {
      const nextOpen = html.indexOf("<div", scan);
      const nextClose = html.indexOf("</div>", scan);
      if (nextClose === -1) {
        scan = html.length;
        break;
      }
      if (nextOpen !== -1 && nextOpen < nextClose) {
        depth += 1;
        scan = nextOpen + 4;
      } else {
        depth -= 1;
        if (depth === 0) {
          out += html.slice(start + marker.length, nextClose) + "</div></div>";
          scan = nextClose + 6;
          break;
        }
        scan = nextClose + 6;
      }
    }
    if (depth > 0) {
      out += html.slice(start + marker.length);
    }
    cursor = scan;
  }

  return out;
}
