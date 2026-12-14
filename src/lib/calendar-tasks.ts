import type {
  CalendarTaskCategory,
  CalendarTaskItem,
  CalendarTaskRecurrence,
} from "@/types/notes";
import { parseDateKey } from "@/lib/calendar";

export interface TaskCategoryMeta {
  id: CalendarTaskCategory;
  label: string;
  shortLabel: string;
  colorVar: string;
}

export const TASK_CATEGORY_LIST: TaskCategoryMeta[] = [
  {
    id: "important",
    label: "Important",
    shortLabel: "Flag",
    colorVar: "var(--ink-burgundy)",
  },
  {
    id: "personal",
    label: "Personal",
    shortLabel: "Personal",
    colorVar: "var(--ink-blue)",
  },
  {
    id: "optional",
    label: "Optional",
    shortLabel: "Optional",
    colorVar: "var(--ink-green)",
  },
  {
    id: "exam",
    label: "Exam",
    shortLabel: "Exam",
    colorVar: "var(--ink-amber)",
  },
];

export const TASK_CATEGORY_MAP: Record<CalendarTaskCategory, TaskCategoryMeta> = {
  important: TASK_CATEGORY_LIST[0],
  personal: TASK_CATEGORY_LIST[1],
  optional: TASK_CATEGORY_LIST[2],
  exam: TASK_CATEGORY_LIST[3],
};

export const TASK_RECURRENCE_OPTIONS: Array<{
  value: CalendarTaskRecurrence;
  label: string;
}> = [
  { value: "none", label: "Once" },
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
];

export function doesTaskOccurOnDate(
  task: CalendarTaskItem,
  dateKey: string
): boolean {
  if (task.dueDate === dateKey) return true;
  if (task.recurrence === "none") return false;
  if (dateKey < task.dueDate) return false;

  const start = parseDateKey(task.dueDate);
  const target = parseDateKey(dateKey);
  if (!start || !target) return false;

  if (task.recurrence === "daily") {
    return true;
  }

  if (task.recurrence === "weekly") {
    return start.getDay() === target.getDay();
  }

  if (task.recurrence === "monthly") {
    const startDay = start.getDate();
    const targetLastDay = new Date(
      target.getFullYear(),
      target.getMonth() + 1,
      0
    ).getDate();
    const expectedDay = Math.min(startDay, targetLastDay);
    return target.getDate() === expectedDay;
  }

  return false;
}

export function isTaskCompletedOnDate(
  task: CalendarTaskItem,
  dateKey: string
): boolean {
  if (task.recurrence === "none") {
    return task.completed;
  }
  return Array.isArray(task.completedDates) && task.completedDates.includes(dateKey);
}
