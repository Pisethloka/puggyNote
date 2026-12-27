export interface StudyFlashcard {
  id: string;
  front: string;
  back: string;
}

/**
 * Extracts study flashcards from Markdown notes using:
 * 1) Q: ... / A: ... blocks (multi-line A: supported)
 * 2) Term :: Definition single-line pairs (outside code blocks and URLs)
 */
export function extractFlashcards(markdown: string): StudyFlashcard[] {
  if (!markdown) return [];
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const cards: StudyFlashcard[] = [];
  let inCodeFence = false;

  for (let i = 0; i < lines.length; i += 1) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (/^(```|~~~)/.test(trimmed)) {
      inCodeFence = !inCodeFence;
      continue;
    }
    if (inCodeFence || !trimmed) continue;

    // 1. Q: ... followed by A: ...
    const qMatch = /^(?:[-*]\s+)?(?:Q|Question)\s*:\s*(.+)$/i.exec(trimmed);
    if (qMatch) {
      const questionLines = [qMatch[1].trim()];
      let cursor = i + 1;

      while (cursor < lines.length) {
        const nextTrim = lines[cursor].trim();
        if (!nextTrim) {
          cursor += 1;
          continue;
        }
        if (
          /^(?:[-*]\s+)?(?:A|Answer)\s*:/i.test(nextTrim) ||
          /^(?:[-*]\s+)?(?:Q|Question)\s*:/i.test(nextTrim) ||
          /^(#{1,6}\s|---|___|\*\*\*|```|~~~)/.test(nextTrim)
        ) {
          break;
        }
        questionLines.push(nextTrim);
        cursor += 1;
      }

      if (cursor < lines.length) {
        const aMatch = /^(?:[-*]\s+)?(?:A|Answer)\s*:\s*(.*)$/i.exec(
          lines[cursor].trim()
        );
        if (aMatch) {
          const answerLines: string[] = [];
          if (aMatch[1].trim()) answerLines.push(aMatch[1].trim());
          cursor += 1;
          while (cursor < lines.length) {
            const contTrim = lines[cursor].trim();
            if (
              !contTrim ||
              /^(?:[-*]\s+)?(?:Q|Question)\s*:/i.test(contTrim) ||
              /^(#{1,6}\s|---|___|\*\*\*|```|~~~|>)/.test(contTrim)
            ) {
              break;
            }
            answerLines.push(contTrim);
            cursor += 1;
          }
          const front = questionLines.join(" ").trim();
          const back = answerLines.join("\n").trim();
          if (front && back) {
            cards.push({
              id: `qa-${i}-${cards.length}`,
              front,
              back,
            });
            i = cursor - 1;
            continue;
          }
        }
      }
    }

    // 2. Term :: Definition (require surrounding whitespace so std::vector / div::before stay ignored)
    const pairMatch = /^(?:[-*]\s+)?([^:\n][^:\n]*?)\s+::\s+(.+)$/.exec(trimmed);
    if (pairMatch && !trimmed.startsWith("http://") && !trimmed.startsWith("https://")) {
      const front = pairMatch[1].trim();
      const back = pairMatch[2].trim();
      if (front && back && !front.includes("://")) {
        cards.push({
          id: `pair-${i}-${cards.length}`,
          front,
          back,
        });
      }
    }
  }

  return cards;
}
