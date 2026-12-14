import type { AttachmentItem } from "@/types/notes";

export const IMAGE_TOKEN = "--[image]--";

export interface ImageSlot {
  alt: string;
  url: string;
}

export const MARKDOWN_ATTACHMENT_RE =
  /!\[([^\]]*)\]\((\/api\/attachments\/[^)\s]+)\)/g;

const TOKEN_OR_MARKDOWN_RE =
  /!\[([^\]]*)\]\((\/api\/attachments\/[^)\s]+)\)|--\[image\]--/g;

function findTokenRanges(text: string): Array<{ start: number; end: number }> {
  const ranges: Array<{ start: number; end: number }> = [];
  let cursor = 0;
  while (cursor < text.length) {
    const idx = text.indexOf(IMAGE_TOKEN, cursor);
    if (idx === -1) break;
    ranges.push({ start: idx, end: idx + IMAGE_TOKEN.length });
    cursor = idx + IMAGE_TOKEN.length;
  }
  return ranges;
}

export function unpackNoteContent(rawContent: string): {
  editorText: string;
  slots: ImageSlot[];
} {
  const slots: ImageSlot[] = [];
  const editorText = rawContent.replace(
    MARKDOWN_ATTACHMENT_RE,
    (_full, rawAlt: string, url: string) => {
      slots.push({ alt: rawAlt || "image", url });
      return IMAGE_TOKEN;
    }
  );
  return { editorText, slots };
}

export function packNoteContent(
  editorText: string,
  slots: ImageSlot[],
  attachments: AttachmentItem[]
): string {
  const usedUrls = new Set(slots.map((s) => s.url).filter(Boolean));
  const imageAttachments = attachments.filter((a) =>
    a.mimeType.toLowerCase().startsWith("image/")
  );
  let fallbackCursor = 0;
  const takeFallbackSlot = (): ImageSlot | null => {
    while (fallbackCursor < imageAttachments.length) {
      const candidate = imageAttachments[fallbackCursor++];
      if (!usedUrls.has(candidate.url)) {
        usedUrls.add(candidate.url);
        return { alt: candidate.filename || "image", url: candidate.url };
      }
    }
    return null;
  };

  let result = "";
  let cursor = 0;
  let slotIndex = 0;

  while (cursor < editorText.length) {
    const idx = editorText.indexOf(IMAGE_TOKEN, cursor);
    if (idx === -1) {
      result += editorText.slice(cursor);
      break;
    }
    result += editorText.slice(cursor, idx);
    const slot = slots[slotIndex];
    slotIndex += 1;
    const resolved = slot && slot.url ? slot : takeFallbackSlot();
    if (resolved && resolved.url) {
      result += `![${resolved.alt || "image"}](${resolved.url})`;
    } else {
      result += IMAGE_TOKEN;
    }
    cursor = idx + IMAGE_TOKEN.length;
  }

  return result;
}

export function insertImageSlotsAtSelection(
  editorText: string,
  slots: ImageSlot[],
  rawStart: number,
  rawEnd: number,
  inserted: ImageSlot[]
): {
  editorText: string;
  slots: ImageSlot[];
  cursorPos: number;
} {
  const start = Math.max(0, Math.min(rawStart, editorText.length));
  const end = Math.max(start, Math.min(rawEnd, editorText.length));
  const ranges = findTokenRanges(editorText);

  let leftCount = 0;
  let rightCount = 0;
  for (const r of ranges) {
    if (r.end <= start) {
      leftCount += 1;
    } else if (r.start >= end) {
      rightCount += 1;
    }
  }

  const rightStart = Math.max(leftCount, slots.length - rightCount);
  const nextSlots = [
    ...slots.slice(0, leftCount),
    ...inserted,
    ...slots.slice(rightStart),
  ];

  const tokenText = inserted.map(() => IMAGE_TOKEN).join("\n");
  const nextText =
    editorText.slice(0, start) + tokenText + editorText.slice(end);
  return {
    editorText: nextText,
    slots: nextSlots,
    cursorPos: start + tokenText.length,
  };
}

export function reconcileEditorImageChange(
  prevText: string,
  nextRawText: string,
  prevSlots: ImageSlot[],
  attachments: AttachmentItem[]
): {
  editorText: string;
  slots: ImageSlot[];
} {
  const prevRanges = findTokenRanges(prevText);
  const minLen = Math.min(prevText.length, nextRawText.length);

  let prefixLen = 0;
  while (prefixLen < minLen && prevText[prefixLen] === nextRawText[prefixLen]) {
    prefixLen += 1;
  }

  let suffixLen = 0;
  while (
    suffixLen < minLen - prefixLen &&
    prevText[prevText.length - 1 - suffixLen] ===
      nextRawText[nextRawText.length - 1 - suffixLen]
  ) {
    suffixLen += 1;
  }

  for (const r of prevRanges) {
    if (r.start < prefixLen && r.end > prefixLen) {
      prefixLen = r.start;
    }
  }

  let prevSuffixStart = prevText.length - suffixLen;
  for (const r of prevRanges) {
    if (r.start < prevSuffixStart && r.end > prevSuffixStart) {
      prevSuffixStart = r.end;
      suffixLen = prevText.length - prevSuffixStart;
    }
  }

  if (prefixLen + suffixLen > nextRawText.length) {
    suffixLen = Math.max(0, nextRawText.length - prefixLen);
    prevSuffixStart = prevText.length - suffixLen;
  }

  let leftCount = 0;
  let rightCount = 0;
  for (const r of prevRanges) {
    if (r.end <= prefixLen) {
      leftCount += 1;
    } else if (r.start >= prevSuffixStart) {
      rightCount += 1;
    }
  }

  const rightStart = Math.max(leftCount, prevSlots.length - rightCount);
  const leftSlots = prevSlots.slice(0, leftCount);
  const midPrevSlots = prevSlots.slice(leftCount, rightStart);
  const rightSlots = prevSlots.slice(rightStart);

  const usedUrls = new Set<string>();
  for (const s of leftSlots) {
    if (s.url) usedUrls.add(s.url);
  }
  for (const s of rightSlots) {
    if (s.url) usedUrls.add(s.url);
  }

  const imageAttachments = attachments.filter((a) =>
    a.mimeType.toLowerCase().startsWith("image/")
  );
  let midPrevCursor = 0;
  let attCursor = 0;
  const takeMidFallback = (): ImageSlot => {
    while (midPrevCursor < midPrevSlots.length) {
      const candidate = midPrevSlots[midPrevCursor++];
      if (candidate.url && !usedUrls.has(candidate.url)) {
        usedUrls.add(candidate.url);
        return candidate;
      }
    }
    while (attCursor < imageAttachments.length) {
      const candidate = imageAttachments[attCursor++];
      if (!usedUrls.has(candidate.url)) {
        usedUrls.add(candidate.url);
        return { alt: candidate.filename || "image", url: candidate.url };
      }
    }
    return { alt: "image", url: "" };
  };

  const midRaw = nextRawText.slice(prefixLen, nextRawText.length - suffixLen);
  const midSlots: ImageSlot[] = [];
  let midCollapsed = "";
  let scanCursor = 0;
  TOKEN_OR_MARKDOWN_RE.lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = TOKEN_OR_MARKDOWN_RE.exec(midRaw)) !== null) {
    midCollapsed += midRaw.slice(scanCursor, match.index);
    if (match[2]) {
      const url = match[2];
      usedUrls.add(url);
      midSlots.push({ alt: match[1] || "image", url });
    } else {
      midSlots.push(takeMidFallback());
    }
    midCollapsed += IMAGE_TOKEN;
    scanCursor = match.index + match[0].length;
  }
  midCollapsed += midRaw.slice(scanCursor);

  const editorText =
    nextRawText.slice(0, prefixLen) +
    midCollapsed +
    nextRawText.slice(nextRawText.length - suffixLen);

  return {
    editorText,
    slots: [...leftSlots, ...midSlots, ...rightSlots],
  };
}

export function removeAttachmentTokens(
  editorText: string,
  slots: ImageSlot[],
  targetUrl: string
): {
  editorText: string;
  slots: ImageSlot[];
} {
  const ranges = findTokenRanges(editorText);
  const nextSlots: ImageSlot[] = [];
  let nextText = "";
  let cursor = 0;

  ranges.forEach((range, idx) => {
    const slot = slots[idx];
    if (slot && slot.url === targetUrl) {
      const before = editorText.slice(cursor, range.start);
      nextText += before;
      let skipEnd = range.end;
      const atLineStart =
        range.start === 0 || editorText[range.start - 1] === "\n";
      const atLineEnd =
        range.end === editorText.length || editorText[range.end] === "\n";
      if (atLineStart && atLineEnd && editorText[range.end] === "\n") {
        skipEnd += 1;
      }
      cursor = skipEnd;
    } else {
      nextText += editorText.slice(cursor, range.end);
      cursor = range.end;
      if (slot) nextSlots.push(slot);
    }
  });

  nextText += editorText.slice(cursor);
  return { editorText: nextText, slots: nextSlots };
}
