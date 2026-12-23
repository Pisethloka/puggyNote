export interface InlineTaskCandidate {
  title: string;
  dueDate: string;
  dateLabel: string;
}

const MONTH_MAP: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatDateLabel(d: Date, ref: Date): string {
  const refStart = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate());
  const targetStart = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diffDays = Math.round(
    (targetStart.getTime() - refStart.getTime()) / (1000 * 60 * 60 * 24)
  );
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Tomorrow";
  return `${SHORT_MONTHS[d.getMonth()]} ${d.getDate()}`;
}

const UNCHECKED_TASK_RE = /^\s*-\s+\[\s\]\s+(.+)$/;
const RELATIVE_DATE_RE = /(?:^|\s)@(today|tomorrow)\b/i;
const ISO_DATE_RE = /(?:^|\s)@(\d{4})-(\d{2})-(\d{2})\b/;
const MONTH_DAY_RE =
  /(?:^|\s)@(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})\b/i;

function parseDateToken(
  text: string,
  ref: Date
): { matchStr: string; date: Date } | null {
  const rel = RELATIVE_DATE_RE.exec(text);
  if (rel) {
    const d = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate());
    if (rel[1].toLowerCase() === "tomorrow") {
      d.setDate(d.getDate() + 1);
    }
    return { matchStr: rel[0], date: d };
  }

  const iso = ISO_DATE_RE.exec(text);
  if (iso) {
    const year = Number.parseInt(iso[1], 10);
    const month = Number.parseInt(iso[2], 10) - 1;
    const day = Number.parseInt(iso[3], 10);
    if (month >= 0 && month <= 11 && day >= 1 && day <= 31) {
      const d = new Date(year, month, day);
      if (d.getFullYear() === year && d.getMonth() === month && d.getDate() === day) {
        return { matchStr: iso[0], date: d };
      }
    }
  }

  const md = MONTH_DAY_RE.exec(text);
  if (md) {
    const month = MONTH_MAP[md[1].toLowerCase()];
    const day = Number.parseInt(md[2], 10);
    if (month !== undefined && day >= 1 && day <= 31) {
      let year = ref.getFullYear();
      let candidate = new Date(year, month, day);
      const refStart = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate());
      const diffDays =
        (candidate.getTime() - refStart.getTime()) / (1000 * 60 * 60 * 24);
      if (diffDays < -30) {
        year += 1;
        candidate = new Date(year, month, day);
      }
      if (candidate.getMonth() === month && candidate.getDate() === day) {
        return { matchStr: md[0], date: candidate };
      }
    }
  }

  return null;
}

export function extractDatedChecklistTasks(
  markdown: string,
  referenceDate?: Date
): InlineTaskCandidate[] {
  if (!markdown) return [];
  const ref = referenceDate ?? new Date();
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const seen = new Set<string>();
  const out: InlineTaskCandidate[] = [];
  let inCodeBlock = false;

  for (const line of lines) {
    if (line.trim().startsWith("```")) {
      inCodeBlock = !inCodeBlock;
      continue;
    }
    if (inCodeBlock) continue;

    const taskMatch = UNCHECKED_TASK_RE.exec(line);
    if (!taskMatch) continue;

    const rawBody = taskMatch[1];
    const parsed = parseDateToken(rawBody, ref);
    if (!parsed) continue;

    const cleanTitle = rawBody
      .replace(parsed.matchStr, " ")
      .replace(/\s{2,}/g, " ")
      .trim();
    if (!cleanTitle) continue;

    const dueDate = toIsoDate(parsed.date);
    const key = `${cleanTitle.toLowerCase()}|${dueDate}`;
    if (seen.has(key)) continue;
    seen.add(key);

    out.push({
      title: cleanTitle,
      dueDate,
      dateLabel: formatDateLabel(parsed.date, ref),
    });
  }

  return out;
}
