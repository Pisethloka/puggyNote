import type { JSONContent } from "@tiptap/core";
import { normalizeCodeLanguage } from "@/lib/code-languages";
import { sanitizeLinkHref } from "@/lib/markdown";

const VALID_INK_COLORS = new Set([
  "burgundy",
  "blue",
  "green",
  "amber",
  "plum",
  "muted",
]);

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeAttr(raw: string): string {
  return escapeHtml(raw);
}

function sanitizeImageSrc(raw: string): string | null {
  const trimmed = raw.trim();
  if (/^\/api\/attachments\/[a-zA-Z0-9_-]+$/.test(trimmed)) {
    return trimmed;
  }
  return sanitizeLinkHref(trimmed);
}

function parseImageAltAndWidth(rawAlt: string): {
  alt: string;
  width: number | null;
} {
  const match = /^(.*?)\|(\d{2,4})$/.exec(rawAlt);
  if (!match) {
    return { alt: rawAlt, width: null };
  }
  const widthNum = Number.parseInt(match[2], 10);
  if (!Number.isFinite(widthNum) || widthNum < 120 || widthNum > 1400) {
    return { alt: rawAlt, width: null };
  }
  return {
    alt: match[1],
    width: widthNum,
  };
}

function buildImgHtml(safeSrc: string, rawAlt: string): string {
  const { alt, width } = parseImageAltAndWidth(rawAlt);
  const widthAttrs =
    width !== null ? ` width="${width}" data-width="${width}"` : "";
  return `<img src="${escapeAttr(safeSrc)}" alt="${escapeAttr(alt)}"${widthAttrs} />`;
}

function formatImageMarkdown(src: string, alt: string, widthRaw: unknown): string {
  const cleanSrc = src.trim();
  if (!cleanSrc) return "";
  const cleanAlt = (alt || "image").replace(/\|/g, "/").trim() || "image";
  const widthNum = Number(widthRaw);
  const suffix =
    Number.isFinite(widthNum) && widthNum >= 120 && widthNum <= 1400
      ? `|${Math.round(widthNum)}`
      : "";
  return `![${cleanAlt}${suffix}](${cleanSrc})`;
}

const TABLE_SEPARATOR_RE =
  /^\s*\|?(?:\s*:?-{3,}:?\s*\|)+\s*(?::?-{3,}:?\s*)?\|?\s*$/;

function splitGfmRowCells(line: string): string[] {
  let inner = line.trim();
  if (inner.startsWith("|")) inner = inner.slice(1);
  if (inner.endsWith("|") && !inner.endsWith("\\|")) inner = inner.slice(0, -1);

  const cells: string[] = [];
  let cur = "";
  for (let i = 0; i < inner.length; i += 1) {
    if (inner[i] === "\\" && i + 1 < inner.length && inner[i + 1] === "|") {
      cur += "|";
      i += 1;
      continue;
    }
    if (inner[i] === "|") {
      cells.push(cur.trim());
      cur = "";
      continue;
    }
    cur += inner[i];
  }
  cells.push(cur.trim());
  return cells;
}

function isTableHeaderAt(lines: string[], idx: number): boolean {
  if (idx + 1 >= lines.length) return false;
  const headerLine = lines[idx].trim();
  const sepLine = lines[idx + 1].trim();
  if (!headerLine.includes("|")) return false;
  if (!TABLE_SEPARATOR_RE.test(sepLine)) return false;
  return splitGfmRowCells(headerLine).length >= 1;
}

function inlineMarkdownToHtml(raw: string): string {
  if (!raw) return "";
  const slots: string[] = [];
  const hold = (html: string) => {
    const idx = slots.length;
    slots.push(html);
    return `\u0000SLOT${idx}\u0000`;
  };

  let text = raw;

  // 1. Protect inline code spans first so inner Markdown and $ stay literal
  text = text.replace(/`([^`\n]+)`/g, (_, code: string) =>
    hold(`<code>${escapeHtml(code)}</code>`)
  );

  // 2. Protect inline KaTeX math $...$ before formatting marks
  text = text.replace(
    /(^|[^\\$])\$([^\s$\n](?:[^$\n]*?[^\s$\n])?)\$(?!\$)/g,
    (_, prefix: string, latex: string) =>
      `${prefix}${hold(
        `<span data-inline-math="true" data-latex="${escapeAttr(latex)}">$${escapeHtml(latex)}$</span>`
      )}`
  );

  // 3. Protect inline images
  text = text.replace(
    /!\[([^\]]*)\]\(([^)\s]+)\)/g,
    (full, alt: string, url: string) => {
      const safe = sanitizeImageSrc(url);
      if (!safe) return full;
      return hold(buildImgHtml(safe, alt));
    }
  );

  // 3. Protect Markdown links [label](href)
  text = text.replace(
    /\[([^\]]+)\]\(([^)\s]+)\)/g,
    (full, label: string, href: string) => {
      const safe = sanitizeLinkHref(href);
      if (!safe) return full;
      return hold(`<a href="${escapeAttr(safe)}">${escapeHtml(label)}</a>`);
    }
  );

  // 4. Protect wiki-links [[Target Note]]
  text = text.replace(/\[\[([^\]\n]+?)\]\]/g, (full, inner: string) => {
    const target = inner.trim();
    if (!target) return full;
    return hold(
      `<span data-wiki-link="true" data-target="${escapeAttr(target)}">[[${escapeHtml(target)}]]</span>`
    );
  });

  // 5. Protect bare http(s) URLs
  text = text.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/gi, (_, prefix: string, url: string) => {
    const safe = sanitizeLinkHref(url);
    if (!safe) return `${prefix}${url}`;
    return `${prefix}${hold(`<a href="${escapeAttr(safe)}">${escapeHtml(url)}</a>`)}`;
  });

  // 6. Convert ink color tags {color:id}...{/color}
  text = text.replace(
    /\{color:(burgundy|blue|green|amber|plum|muted)\}([\s\S]*?)\{\/color\}/g,
    (_, colorId: string, inner: string) => {
      const safeColor = VALID_INK_COLORS.has(colorId) ? colorId : "burgundy";
      return hold(
        `<span data-ink-color="${safeColor}" style="color: var(--ink-${safeColor})">${convertTextMarksAndRestore(inner, slots)}</span>`
      );
    }
  );

  return convertTextMarksAndRestore(text, slots);
}

function convertTextMarksAndRestore(input: string, existingSlots: string[]): string {
  const localSlots: string[] = [];
  const holdLocal = (html: string) => {
    const idx = localSlots.length;
    localSlots.push(html);
    return `\u0000LSLOT${idx}\u0000`;
  };

  let working = input;

  // Underline <u>...</u>
  working = working.replace(/<u>([\s\S]*?)<\/u>/gi, (_, inner: string) =>
    holdLocal(`<u>${convertTextMarksAndRestore(inner, existingSlots)}</u>`)
  );

  // Highlight ==...== or <mark>...</mark>
  working = working.replace(/==([^\n=][\s\S]*?)==/g, (_, inner: string) =>
    holdLocal(`<mark>${convertTextMarksAndRestore(inner, existingSlots)}</mark>`)
  );
  working = working.replace(/<mark>([\s\S]*?)<\/mark>/gi, (_, inner: string) =>
    holdLocal(`<mark>${convertTextMarksAndRestore(inner, existingSlots)}</mark>`)
  );

  // Strikethrough ~~...~~
  working = working.replace(/~~([^\n~][\s\S]*?)~~/g, (_, inner: string) =>
    holdLocal(`<s>${convertTextMarksAndRestore(inner, existingSlots)}</s>`)
  );

  // Bold **...**
  working = working.replace(/\*\*([^\n*][\s\S]*?)\*\*/g, (_, inner: string) =>
    holdLocal(`<strong>${convertTextMarksAndRestore(inner, existingSlots)}</strong>`)
  );

  // Italic *...*
  working = working.replace(/\*([^*\n]+)\*/g, (_, inner: string) =>
    holdLocal(`<em>${convertTextMarksAndRestore(inner, existingSlots)}</em>`)
  );

  let escaped = escapeHtml(working);
  escaped = escaped.replace(/\u0000LSLOT(\d+)\u0000/g, (_, n: string) => localSlots[Number(n)] ?? "");
  escaped = escaped.replace(/\u0000SLOT(\d+)\u0000/g, (_, n: string) => existingSlots[Number(n)] ?? "");
  return escaped;
}

type ListKind = "task" | "bullet" | "ordered";

function detectListItem(line: string): {
  kind: ListKind;
  indent: number;
  text: string;
  checked?: boolean;
} | null {
  const taskMatch = /^(\s*)- \[([ xX])\] (.*)$/.exec(line);
  if (taskMatch) {
    return {
      kind: "task",
      indent: taskMatch[1].length,
      checked: taskMatch[2].toLowerCase() === "x",
      text: taskMatch[3],
    };
  }
  const bulletMatch = /^(\s*)(?:-|\*) (.*)$/.exec(line);
  if (bulletMatch) {
    return {
      kind: "bullet",
      indent: bulletMatch[1].length,
      text: bulletMatch[2],
    };
  }
  const orderedMatch = /^(\s*)\d+\. (.*)$/.exec(line);
  if (orderedMatch) {
    return {
      kind: "ordered",
      indent: orderedMatch[1].length,
      text: orderedMatch[2],
    };
  }
  return null;
}

function parseListBlock(
  lines: string[],
  startIdx: number,
  expectedIndent: number,
  expectedKind: ListKind
): { html: string; nextIdx: number } {
  const items: string[] = [];
  let i = startIdx;

  while (i < lines.length) {
    const cur = detectListItem(lines[i]);
    if (!cur || cur.indent < expectedIndent) break;
    if (cur.indent === expectedIndent && cur.kind !== expectedKind) break;
    if (cur.indent > expectedIndent) break;

    i += 1;
    let nestedHtml = "";
    while (i < lines.length) {
      const next = detectListItem(lines[i]);
      if (next && next.indent > expectedIndent) {
        const sub = parseListBlock(lines, i, next.indent, next.kind);
        nestedHtml += sub.html;
        i = sub.nextIdx;
        continue;
      }
      break;
    }

    const bodyHtml = `<p>${inlineMarkdownToHtml(cur.text)}</p>${nestedHtml}`;
    if (expectedKind === "task") {
      items.push(
        `<li data-type="taskItem" data-checked="${cur.checked ? "true" : "false"}">${bodyHtml}</li>`
      );
    } else {
      items.push(`<li>${bodyHtml}</li>`);
    }
  }

  const tag =
    expectedKind === "ordered"
      ? `<ol>${items.join("")}</ol>`
      : expectedKind === "task"
        ? `<ul data-type="taskList">${items.join("")}</ul>`
        : `<ul>${items.join("")}</ul>`;

  return { html: tag, nextIdx: i };
}

export function markdownToTiptapHtml(markdown: string): string {
  const normalized = markdown.replace(/\r\n/g, "\n");
  if (!normalized.trim()) {
    return "<p></p>";
  }

  const lines = normalized.split("\n");
  const blocks: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (trimmed.startsWith("```")) {
      const rawLang = trimmed.slice(3).trim();
      const lowerRawLang = rawLang.toLowerCase();
      if (lowerRawLang === "sketch") {
        const sketchLines: string[] = [];
        i += 1;
        while (i < lines.length && !lines[i].trim().startsWith("```")) {
          sketchLines.push(lines[i]);
          i += 1;
        }
        if (i < lines.length && lines[i].trim().startsWith("```")) {
          i += 1;
        }
        const payload = sketchLines.join("\n").trim();
        blocks.push(
          `<div data-sketch-block="true" data-sketch="${escapeAttr(payload)}"></div>`
        );
        continue;
      }
      const normalizedLang = normalizeCodeLanguage(rawLang);
      const langAttr = normalizedLang || rawLang.replace(/[^a-zA-Z0-9_-]/g, "");
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length && lines[i].trim().startsWith("```")) {
        i += 1;
      }
      blocks.push(
        `<pre><code${langAttr ? ` class="language-${escapeAttr(langAttr)}"` : ""}>${escapeHtml(codeLines.join("\n"))}</code></pre>`
      );
      continue;
    }

    if (trimmed.startsWith("$$")) {
      const afterOpen = trimmed.slice(2);
      const closingSameLine = afterOpen.indexOf("$$");
      if (closingSameLine !== -1 && afterOpen.slice(closingSameLine + 2).trim() === "") {
        const latex = afterOpen.slice(0, closingSameLine).trim();
        blocks.push(
          `<div data-math-block="true" data-latex="${escapeAttr(latex)}"></div>`
        );
        i += 1;
        continue;
      }
      const mathLines: string[] = [];
      if (afterOpen.trim()) mathLines.push(afterOpen);
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith("$$")) {
        mathLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length && lines[i].trim().startsWith("$$")) {
        i += 1;
      }
      const latex = mathLines.join("\n").trim();
      blocks.push(
        `<div data-math-block="true" data-latex="${escapeAttr(latex)}"></div>`
      );
      continue;
    }

    if (/^(---|___|\*\*\*)$/.test(trimmed)) {
      blocks.push("<hr />");
      i += 1;
      continue;
    }

    if (/^>\s?/.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^>\s?/, ""));
        i += 1;
      }
      const calloutHeader = /^\[!(NOTE|TIP|WARNING)\]$/i.exec(
        (quoteLines[0] ?? "").trim()
      );
      if (calloutHeader) {
        const variant = calloutHeader[1].toLowerCase();
        const bodyMd = quoteLines.slice(1).join("\n");
        const bodyHtml = bodyMd.trim() ? markdownToTiptapHtml(bodyMd) : "<p></p>";
        blocks.push(`<div data-callout="${escapeAttr(variant)}">${bodyHtml}</div>`);
        continue;
      }
      blocks.push(
        `<blockquote>${quoteLines.map((q) => `<p>${inlineMarkdownToHtml(q)}</p>`).join("")}</blockquote>`
      );
      continue;
    }

    if (isTableHeaderAt(lines, i)) {
      const headerCells = splitGfmRowCells(lines[i]);
      i += 2;
      const bodyRows: string[][] = [];
      while (i < lines.length) {
        const rowTrim = lines[i].trim();
        if (!rowTrim || !rowTrim.includes("|") || isTableHeaderAt(lines, i)) {
          break;
        }
        bodyRows.push(splitGfmRowCells(lines[i]));
        i += 1;
      }
      const colCount = Math.max(
        1,
        headerCells.length,
        ...bodyRows.map((r) => r.length)
      );
      const padRow = (cells: string[]) =>
        Array.from({ length: colCount }, (_, idx) => cells[idx] ?? "");

      const theadHtml = `<thead><tr>${padRow(headerCells)
        .map((c) => `<th><p>${inlineMarkdownToHtml(c)}</p></th>`)
        .join("")}</tr></thead>`;
      const tbodyRows =
        bodyRows.length > 0
          ? bodyRows
              .map(
                (r) =>
                  `<tr>${padRow(r)
                    .map((c) => `<td><p>${inlineMarkdownToHtml(c)}</p></td>`)
                    .join("")}</tr>`
              )
              .join("")
          : "";
      blocks.push(`<table>${theadHtml}${tbodyRows ? `<tbody>${tbodyRows}</tbody>` : ""}</table>`);
      continue;
    }

    const standaloneImg = /^!\[([^\]]*)\]\(([^)\s]+)\)$/.exec(trimmed);
    if (standaloneImg) {
      const safe = sanitizeImageSrc(standaloneImg[2]);
      if (safe) {
        blocks.push(buildImgHtml(safe, standaloneImg[1]));
        i += 1;
        continue;
      }
    }

    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(line);
    if (headingMatch) {
      const level = headingMatch[1].length;
      blocks.push(`<h${level}>${inlineMarkdownToHtml(headingMatch[2])}</h${level}>`);
      i += 1;
      continue;
    }

    const listStart = detectListItem(line);
    if (listStart) {
      const parsed = parseListBlock(lines, i, listStart.indent, listStart.kind);
      blocks.push(parsed.html);
      i = parsed.nextIdx;
      continue;
    }

    if (trimmed === "") {
      i += 1;
      continue;
    }

    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i];
      const curTrim = cur.trim();
      if (
        curTrim === "" ||
        curTrim.startsWith("```") ||
        curTrim.startsWith("$$") ||
        /^(---|___|\*\*\*)$/.test(curTrim) ||
        /^>\s?/.test(cur) ||
        isTableHeaderAt(lines, i) ||
        /^!\[([^\]]*)\]\(([^)\s]+)\)$/.test(curTrim) ||
        /^(#{1,3})\s+(.+)$/.test(cur) ||
        detectListItem(cur) !== null
      ) {
        break;
      }
      paraLines.push(inlineMarkdownToHtml(cur));
      i += 1;
    }
    blocks.push(`<p>${paraLines.join("<br />")}</p>`);
  }

  return blocks.length > 0 ? blocks.join("") : "<p></p>";
}

function serializeInlineNodes(nodes: JSONContent[] | undefined): string {
  if (!nodes || nodes.length === 0) return "";
  return nodes
    .map((node) => {
      if (node.type === "hardBreak") {
        return "\n";
      }
      if (node.type === "wikiLink") {
        const target = String(node.attrs?.target ?? "").trim();
        return target ? `[[${target}]]` : "";
      }
      if (node.type === "inlineMath") {
        const latex = String(node.attrs?.latex ?? "").trim();
        return latex ? `$${latex}$` : "";
      }
      if (node.type === "image") {
        return formatImageMarkdown(
          String(node.attrs?.src ?? ""),
          String(node.attrs?.alt ?? "image"),
          node.attrs?.width
        );
      }
      if (node.type !== "text") {
        return serializeInlineNodes(node.content);
      }

      let out = node.text ?? "";
      if (!out) return "";

      const marks = node.marks ?? [];
      if (marks.some((m) => m.type === "code")) {
        return `\`${out.replace(/`/g, "\\`")}\``;
      }

      if (marks.some((m) => m.type === "bold")) out = `**${out}**`;
      if (marks.some((m) => m.type === "italic")) out = `*${out}*`;
      if (marks.some((m) => m.type === "strike")) out = `~~${out}~~`;
      if (marks.some((m) => m.type === "underline")) out = `<u>${out}</u>`;
      if (marks.some((m) => m.type === "highlight")) out = `==${out}==`;

      const inkMark = marks.find((m) => m.type === "inkColor");
      const inkId = String(inkMark?.attrs?.color ?? "");
      if (inkId && VALID_INK_COLORS.has(inkId)) {
        out = `{color:${inkId}}${out}{/color}`;
      }

      const linkMark = marks.find((m) => m.type === "link");
      const href = String(linkMark?.attrs?.href ?? "").trim();
      if (href) {
        if (out === href && /^https?:\/\//i.test(href)) {
          return out;
        }
        return `[${out}](${href})`;
      }
      return out;
    })
    .join("");
}

function serializeListNode(
  node: JSONContent,
  kind: ListKind,
  depth: number
): string[] {
  const indent = "  ".repeat(depth);
  const startOrder = Number(node.attrs?.start ?? 1);
  const out: string[] = [];

  (node.content ?? []).forEach((item, idx) => {
    const checked = Boolean(item.attrs?.checked);
    const prefix =
      kind === "task"
        ? `${indent}- [${checked ? "x" : " "}] `
        : kind === "ordered"
          ? `${indent}${startOrder + idx}. `
          : `${indent}- `;

    const children = item.content ?? [];
    if (children.length === 0) {
      out.push(prefix.trimEnd());
      return;
    }

    const firstChild = children[0];
    const firstText =
      firstChild.type === "paragraph"
        ? serializeInlineNodes(firstChild.content)
        : "";
    out.push(`${prefix}${firstText}`);

    for (let cIdx = 1; cIdx < children.length; cIdx += 1) {
      const sub = children[cIdx];
      if (sub.type === "bulletList") {
        out.push(...serializeListNode(sub, "bullet", depth + 1));
      } else if (sub.type === "orderedList") {
        out.push(...serializeListNode(sub, "ordered", depth + 1));
      } else if (sub.type === "taskList") {
        out.push(...serializeListNode(sub, "task", depth + 1));
      } else {
        const subText = serializeBlockNode(sub);
        if (subText) out.push(subText);
      }
    }
  });

  return out;
}

function serializeBlockNode(node: JSONContent): string {
  switch (node.type) {
    case "heading": {
      const level = Math.min(3, Math.max(1, Number(node.attrs?.level ?? 1)));
      return `${"#".repeat(level)} ${serializeInlineNodes(node.content)}`;
    }
    case "paragraph":
      return serializeInlineNodes(node.content);
    case "blockquote": {
      const innerLines = (node.content ?? [])
        .map((child) => serializeBlockNode(child))
        .join("\n")
        .split("\n");
      return innerLines.map((l) => (l ? `> ${l}` : ">")).join("\n");
    }
    case "callout": {
      const rawVariant = String(node.attrs?.variant ?? "note").toUpperCase();
      const variant =
        rawVariant === "TIP" || rawVariant === "WARNING" ? rawVariant : "NOTE";
      const innerBlocks = (node.content ?? [])
        .map((child) => serializeBlockNode(child))
        .filter((b, idx, arr) => !(b === "" && idx === arr.length - 1));
      const innerLines = innerBlocks.join("\n\n").split("\n");
      const prefixed = innerLines.map((l) => (l ? `> ${l}` : ">")).join("\n");
      return `> [!${variant}]\n${prefixed || ">"}`;
    }
    case "table": {
      const rows = (node.content ?? []).map((row) =>
        (row.content ?? []).map((cell) => {
          const text = (cell.content ?? [])
            .map((child) => serializeBlockNode(child))
            .filter(Boolean)
            .join("<br />")
            .replace(/\r?\n/g, "<br />")
            .replace(/\|/g, "\\|")
            .trim();
          return text;
        })
      );
      if (rows.length === 0) return "";
      const colCount = Math.max(1, ...rows.map((r) => r.length));
      const formatRow = (cells: string[]) =>
        `| ${Array.from({ length: colCount }, (_, idx) => cells[idx] ?? "").join(" | ")} |`;
      const headerLine = formatRow(rows[0]);
      const sepLine = `| ${Array.from({ length: colCount }, () => "---").join(" | ")} |`;
      const bodyLines = rows.slice(1).map(formatRow);
      return [headerLine, sepLine, ...bodyLines].join("\n");
    }
    case "mathBlock": {
      const latex = String(node.attrs?.latex ?? "").trim();
      return `$$\n${latex}\n$$`;
    }
    case "sketchBlock": {
      const payload = String(node.attrs?.data ?? "").trim();
      return `\`\`\`sketch\n${payload}\n\`\`\``;
    }
    case "bulletList":
      return serializeListNode(node, "bullet", 0).join("\n");
    case "orderedList":
      return serializeListNode(node, "ordered", 0).join("\n");
    case "taskList":
      return serializeListNode(node, "task", 0).join("\n");
    case "codeBlock": {
      const lang = String(node.attrs?.language ?? "").trim();
      const body = (node.content ?? []).map((n) => n.text ?? "").join("");
      return `\`\`\`${lang}\n${body}\n\`\`\``;
    }
    case "horizontalRule":
      return "---";
    case "image": {
      return formatImageMarkdown(
        String(node.attrs?.src ?? ""),
        String(node.attrs?.alt ?? "image"),
        node.attrs?.width
      );
    }
    default:
      return serializeInlineNodes(node.content);
  }
}

export function tiptapJsonToMarkdown(doc: JSONContent): string {
  const children = doc.content ?? [];
  if (
    children.length === 1 &&
    children[0].type === "paragraph" &&
    (!children[0].content || children[0].content.length === 0)
  ) {
    return "";
  }
  const serialized = children
    .map((node) => serializeBlockNode(node))
    .filter((block, idx) => !(block === "" && idx === children.length - 1));
  return serialized.join("\n\n").replace(/\n+$/g, "");
}
