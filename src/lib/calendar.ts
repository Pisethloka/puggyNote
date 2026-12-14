export interface CalendarDayCell {
  dateKey: string;
  year: number;
  monthIndex: number;
  day: number;
  inCurrentMonth: boolean;
  isToday: boolean;
  label: string;
}

const MONTH_ABBR = [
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

const MONTH_FULL = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function isoToLocalDateKey(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return toLocalDateKey(new Date());
  }
  return toLocalDateKey(parsed);
}

export function parseDateKey(dateKey: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!m) return null;
  const year = Number.parseInt(m[1], 10);
  const monthIndex = Number.parseInt(m[2], 10) - 1;
  const day = Number.parseInt(m[3], 10);
  const date = new Date(year, monthIndex, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== monthIndex ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

export function formatMonthYear(year: number, monthIndex: number): string {
  const monthName = MONTH_FULL[monthIndex] ?? "";
  return `${monthName} ${year}`;
}

export function formatShortDateLabel(dateKey: string): string {
  const date = parseDateKey(dateKey);
  if (!date) return dateKey;
  return `${MONTH_ABBR[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
}

export function formatLongDateLabel(dateKey: string): string {
  const date = parseDateKey(dateKey);
  if (!date) return dateKey;
  return date.toLocaleDateString(undefined, {
    weekday: "long",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function buildMonthGrid(year: number, monthIndex: number): CalendarDayCell[] {
  const todayKey = toLocalDateKey(new Date());
  const firstOfMonth = new Date(year, monthIndex, 1);
  const startOffset = firstOfMonth.getDay();
  const lastOfMonth = new Date(year, monthIndex + 1, 0);
  const daysInMonth = lastOfMonth.getDate();
  const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;

  const cells: CalendarDayCell[] = [];
  for (let i = 0; i < totalCells; i += 1) {
    const cellDate = new Date(year, monthIndex, 1 - startOffset + i);
    const cellYear = cellDate.getFullYear();
    const cellMonth = cellDate.getMonth();
    const cellDay = cellDate.getDate();
    const dateKey = toLocalDateKey(cellDate);
    const inCurrentMonth = cellYear === year && cellMonth === monthIndex;
    const label =
      cellDay === 1 ? `${MONTH_ABBR[cellMonth]} 1` : String(cellDay);

    cells.push({
      dateKey,
      year: cellYear,
      monthIndex: cellMonth,
      day: cellDay,
      inCurrentMonth,
      isToday: dateKey === todayKey,
      label,
    });
  }
  return cells;
}
