"use client";

import { useMemo, useRef, useState } from "react";
import type {
  CalendarTaskCategory,
  CalendarTaskItem,
  CalendarTaskRecurrence,
  FocusStatsSummary,
  NoteItem,
} from "@/types/notes";
import {
  WEEKDAY_LABELS,
  buildMonthGrid,
  formatLongDateLabel,
  formatMonthYear,
  formatShortDateLabel,
  toLocalDateKey,
} from "@/lib/calendar";
import {
  TASK_CATEGORY_LIST,
  TASK_CATEGORY_MAP,
  TASK_RECURRENCE_OPTIONS,
  doesTaskOccurOnDate,
  isTaskCompletedOnDate,
} from "@/lib/calendar-tasks";
import { spawnClickRipple } from "@/lib/motion";
import { StyledSelect, type StyledSelectOption } from "@/components/StyledSelect";
import {
  CalendarGlyph,
  CheckGlyph,
  ChevronLeftGlyph,
  ChevronRightGlyph,
  ExamGlyph,
  FlagGlyph,
  LinkGlyph,
  OptionalGlyph,
  PersonGlyph,
  PlusGlyph,
  RepeatGlyph,
  TrashGlyph,
} from "@/components/icons/UiGlyphs";

type CategoryFilter = "all" | CalendarTaskCategory;

interface CalendarViewProps {
  tasks: CalendarTaskItem[];
  notes: NoteItem[];
  focusStats?: FocusStatsSummary;
  searchQuery: string;
  onOpenNoteById: (noteId: string) => void;
  onCreateTask: (input: {
    title: string;
    dueDate: string;
    category: CalendarTaskCategory;
    noteId?: string | null;
    recurrence?: CalendarTaskRecurrence;
  }) => Promise<void>;
  onUpdateTask: (
    id: string,
    updates: {
      title?: string;
      dueDate?: string;
      category?: CalendarTaskCategory;
      completed?: boolean;
      noteId?: string | null;
      recurrence?: CalendarTaskRecurrence;
      toggleCompletedDate?: { date: string; completed: boolean };
    }
  ) => Promise<void>;
  onDeleteTask: (id: string) => Promise<void>;
}

export function renderTaskCategoryGlyph(
  category: CalendarTaskCategory,
  size = 14
) {
  const color = TASK_CATEGORY_MAP[category].colorVar;
  switch (category) {
    case "important":
      return (
        <span style={{ color }} className="inline-flex shrink-0 items-center">
          <FlagGlyph size={size} filled />
        </span>
      );
    case "personal":
      return (
        <span style={{ color }} className="inline-flex shrink-0 items-center">
          <PersonGlyph size={size} />
        </span>
      );
    case "optional":
      return (
        <span style={{ color }} className="inline-flex shrink-0 items-center">
          <OptionalGlyph size={size} />
        </span>
      );
    case "exam":
      return (
        <span style={{ color }} className="inline-flex shrink-0 items-center">
          <ExamGlyph size={size} />
        </span>
      );
  }
}

export function CalendarView({
  tasks,
  notes,
  focusStats,
  searchQuery,
  onOpenNoteById,
  onCreateTask,
  onUpdateTask,
  onDeleteTask,
}: CalendarViewProps) {
  const initialToday = useMemo(() => new Date(), []);
  const initialTodayKey = useMemo(() => toLocalDateKey(initialToday), [initialToday]);

  const [cursorYear, setCursorYear] = useState(initialToday.getFullYear());
  const [cursorMonth, setCursorMonth] = useState(initialToday.getMonth());
  const [selectedDateKey, setSelectedDateKey] = useState<string>(initialTodayKey);
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("all");
  const [newCategory, setNewCategory] = useState<CalendarTaskCategory>("important");
  const [newRecurrence, setNewRecurrence] = useState<CalendarTaskRecurrence>("none");
  const [newNoteId, setNewNoteId] = useState<string>("");
  const [newTitle, setNewTitle] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");

  const [slideDir, setSlideDir] = useState<"next" | "prev" | null>(null);
  const [gridAnimSeq, setGridAnimSeq] = useState(0);
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dropDateKey, setDropDateKey] = useState<string | null>(null);

  const composerInputRef = useRef<HTMLInputElement>(null);

  const categoryOptions: Array<StyledSelectOption<CalendarTaskCategory>> = useMemo(
    () =>
      TASK_CATEGORY_LIST.map((cat) => ({
        value: cat.id,
        label: cat.label,
        icon: renderTaskCategoryGlyph(cat.id, 14),
      })),
    []
  );

  const filterOptions: Array<StyledSelectOption<CategoryFilter>> = useMemo(
    () => [
      { value: "all", label: "All categories" },
      ...categoryOptions,
    ],
    [categoryOptions]
  );

  const recurrenceOptions: Array<StyledSelectOption<CalendarTaskRecurrence>> = useMemo(
    () =>
      TASK_RECURRENCE_OPTIONS.map((opt) => ({
        value: opt.value,
        label: opt.label,
        icon: <RepeatGlyph size={13} className="text-[var(--text-secondary)]" />,
      })),
    []
  );

  const noteMap = useMemo(
    () => new Map(notes.filter((n) => !n.deletedAt).map((n) => [n.id, n])),
    [notes]
  );

  const noteLinkOptions: Array<StyledSelectOption<string>> = useMemo(() => {
    const activeNotes = [...notes]
      .filter((n) => !n.deletedAt)
      .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" }));
    return [
      { value: "", label: "No note linked" },
      ...activeNotes.map((n) => ({
        value: n.id,
        label: n.title || "Untitled Note",
        icon: <LinkGlyph size={13} className="text-[var(--accent)]" />,
      })),
    ];
  }, [notes]);

  const dayCells = useMemo(
    () => buildMonthGrid(cursorYear, cursorMonth),
    [cursorYear, cursorMonth]
  );

  const tasksByDate = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const map = new Map<string, CalendarTaskItem[]>();

    const visibleDateKeys = Array.from(
      new Set([...dayCells.map((c) => c.dateKey), selectedDateKey])
    );

    const filteredTasks = tasks.filter((task) => {
      if (categoryFilter !== "all" && task.category !== categoryFilter) {
        return false;
      }
      if (q) {
        const matchTitle = task.title.toLowerCase().includes(q);
        const matchCat = TASK_CATEGORY_MAP[task.category].label.toLowerCase().includes(q);
        const linkedTitle = task.noteId ? noteMap.get(task.noteId)?.title.toLowerCase() ?? "" : "";
        if (!matchTitle && !matchCat && !linkedTitle.includes(q)) {
          return false;
        }
      }
      return true;
    });

    for (const dateKey of visibleDateKeys) {
      const list = filteredTasks.filter((task) => doesTaskOccurOnDate(task, dateKey));
      if (list.length > 0) {
        list.sort((a, b) => {
          const aDone = isTaskCompletedOnDate(a, dateKey);
          const bDone = isTaskCompletedOnDate(b, dateKey);
          if (aDone !== bDone) return aDone ? 1 : -1;
          return a.createdAt.localeCompare(b.createdAt);
        });
        map.set(dateKey, list);
      }
    }

    return map;
  }, [categoryFilter, dayCells, noteMap, searchQuery, selectedDateKey, tasks]);

  function selectDate(dateKey: string, focusComposer = false) {
    setSelectedDateKey(dateKey);
    if (focusComposer) {
      requestAnimationFrame(() => composerInputRef.current?.focus());
    }
  }

  function stepMonth(delta: number) {
    const next = new Date(cursorYear, cursorMonth + delta, 1);
    setCursorYear(next.getFullYear());
    setCursorMonth(next.getMonth());
    setSlideDir(delta > 0 ? "next" : "prev");
    setGridAnimSeq((seq) => seq + 1);
  }

  function jumpToToday() {
    const now = new Date();
    const targetKey = toLocalDateKey(now);
    const currentIndex = cursorYear * 12 + cursorMonth;
    const todayIndex = now.getFullYear() * 12 + now.getMonth();
    if (todayIndex !== currentIndex) {
      setSlideDir(todayIndex > currentIndex ? "next" : "prev");
      setGridAnimSeq((seq) => seq + 1);
    }
    setCursorYear(now.getFullYear());
    setCursorMonth(now.getMonth());
    setSelectedDateKey(targetKey);
  }

  async function handleComposerSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newTitle.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    try {
      await onCreateTask({
        title: trimmed,
        dueDate: selectedDateKey,
        category: newCategory,
        noteId: newNoteId || null,
        recurrence: newRecurrence,
      });
      setNewTitle("");
      setNewRecurrence("none");
      setNewNoteId("");
    } catch {
      // Keep typed input on failure so user can retry
    } finally {
      setSubmitting(false);
    }
  }

  function handleToggleTaskCompletion(
    task: CalendarTaskItem,
    dateKey: string,
    currentlyCompleted: boolean
  ) {
    if (task.recurrence === "none") {
      void onUpdateTask(task.id, { completed: !currentlyCompleted });
    } else {
      void onUpdateTask(task.id, {
        toggleCompletedDate: { date: dateKey, completed: !currentlyCompleted },
      });
    }
  }

  async function commitInlineTitle(task: CalendarTaskItem) {
    const trimmed = editingTitle.trim();
    setEditingTaskId(null);
    if (!trimmed || trimmed === task.title) return;
    await onUpdateTask(task.id, { title: trimmed });
  }

  const monthPendingCount = useMemo(() => {
    let count = 0;
    for (const cell of dayCells) {
      if (cell.inCurrentMonth) {
        const list = tasksByDate.get(cell.dateKey) ?? [];
        count += list.filter((t) => !isTaskCompletedOnDate(t, cell.dateKey)).length;
      }
    }
    return count;
  }, [dayCells, tasksByDate]);

  const selectedDayTasks = tasksByDate.get(selectedDateKey) ?? [];
  const selectedPendingCount = selectedDayTasks.filter(
    (t) => !isTaskCompletedOnDate(t, selectedDateKey)
  ).length;

  const slideClass =
    slideDir === "next"
      ? "cal-slide-next"
      : slideDir === "prev"
        ? "cal-slide-prev"
        : "";

  return (
    <section
      aria-label="Calendar daily task planner"
      className="view-enter mx-auto flex w-full max-w-[1440px] flex-col gap-4"
    >
      {/* Top month controls + category filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <div className="flex items-center gap-2">
            <CalendarGlyph size={18} className="text-[var(--accent)]" />
            <h2 className="theme-heading text-[17px] font-bold tracking-tight text-[var(--text-primary)] sm:text-[21px]">
              {formatMonthYear(cursorYear, cursorMonth)}
            </h2>
          </div>

          <span className="theme-meta rounded-md border border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-2 py-0.5 text-[11.5px] font-medium text-[var(--text-secondary)] tabular-nums">
            {monthPendingCount} pending
          </span>

          <div
            className="inline-flex items-center rounded-md border"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-chrome)",
            }}
          >
            <button
              type="button"
              onClick={(e) => {
                spawnClickRipple(e);
                stepMonth(-1);
              }}
              aria-label="Previous month"
              title="Previous month"
              className="ui-press ui-ripple-host flex h-10 w-10 items-center justify-center rounded-l-md text-[var(--text-primary)] hover:bg-[var(--surface-hover)] sm:h-9 sm:w-9"
            >
              <ChevronLeftGlyph size={15} />
            </button>
            <button
              type="button"
              onClick={(e) => {
                spawnClickRipple(e);
                jumpToToday();
              }}
              className="ui-press ui-ripple-host h-10 border-x px-3 text-[12.5px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)] sm:h-9"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              Today
            </button>
            <button
              type="button"
              onClick={(e) => {
                spawnClickRipple(e);
                stepMonth(1);
              }}
              aria-label="Next month"
              title="Next month"
              className="ui-press ui-ripple-host flex h-10 w-10 items-center justify-center rounded-r-md text-[var(--text-primary)] hover:bg-[var(--surface-hover)] sm:h-9 sm:w-9"
            >
              <ChevronRightGlyph size={15} />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <StyledSelect
            id="calendar-filter-category"
            ariaLabel="Filter tasks by category"
            value={categoryFilter}
            options={filterOptions}
            onChange={setCategoryFilter}
            size="sm"
            align="right"
            menuMinWidthPx={176}
          />
        </div>
      </div>

      {/* Quick-add task composer with prefix dropdown right before task text */}
      <form
        onSubmit={(e) => void handleComposerSubmit(e)}
        aria-label="Add task for selected day"
        className="theme-surface flex flex-col gap-2 border p-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:p-3"
        style={{
          backgroundColor: "var(--bg-elevated)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto sm:flex-1">
          <StyledSelect
            id="calendar-task-category"
            ariaLabel="Task category prefix"
            value={newCategory}
            options={categoryOptions}
            onChange={setNewCategory}
            size="md"
            align="left"
            menuMinWidthPx={164}
          />

          <div className="min-w-0 flex-1">
            <label htmlFor="calendar-task-input" className="sr-only">
              Task description
            </label>
            <input
              id="calendar-task-input"
              ref={composerInputRef}
              type="text"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              maxLength={240}
              placeholder={`Add ${TASK_CATEGORY_MAP[newCategory].label.toLowerCase()} task...`}
              className="min-h-[44px] w-full rounded-md border px-3 text-[13.5px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
              style={{
                backgroundColor: "var(--bg-canvas)",
                borderColor: "var(--border-control)",
              }}
            />
          </div>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <div className="min-w-[132px] flex-1 sm:flex-initial">
            <label htmlFor="calendar-task-date" className="sr-only">
              Task date
            </label>
            <input
              id="calendar-task-date"
              type="date"
              value={selectedDateKey}
              onChange={(e) => {
                const next = e.target.value;
                if (next) {
                  setSelectedDateKey(next);
                  const parts = next.split("-").map((n) => Number.parseInt(n, 10));
                  if (parts.length === 3 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
                    setCursorYear(parts[0]);
                    setCursorMonth(parts[1] - 1);
                  }
                }
              }}
              className="min-h-[44px] w-full rounded-md border px-2.5 text-[13px] font-medium text-[var(--text-primary)] sm:w-auto"
              style={{
                backgroundColor: "var(--bg-canvas)",
                borderColor: "var(--border-subtle)",
              }}
            />
          </div>

          <StyledSelect
            id="calendar-task-recurrence"
            ariaLabel="Task repeat cadence"
            value={newRecurrence}
            options={recurrenceOptions}
            onChange={setNewRecurrence}
            size="md"
            align="left"
            menuMinWidthPx={136}
          />

          <StyledSelect
            id="calendar-task-note"
            ariaLabel="Link study note"
            value={newNoteId}
            options={noteLinkOptions}
            onChange={setNewNoteId}
            size="md"
            align="right"
            menuMinWidthPx={200}
            className="max-w-[180px]"
          />

          <button
            type="submit"
            disabled={!newTitle.trim() || submitting}
            onClick={(e) => spawnClickRipple(e)}
            className="ui-press ui-ripple-host inline-flex min-h-[44px] flex-1 shrink-0 items-center justify-center gap-1.5 rounded-md px-3.5 text-[13px] font-semibold disabled:opacity-45 sm:flex-initial"
            style={{
              backgroundColor: "var(--accent)",
              color: "var(--accent-fg)",
            }}
          >
            <PlusGlyph size={14} />
            <span>{submitting ? "Adding..." : "Add Task"}</span>
          </button>
        </div>
      </form>

      {/* Study Streak & 7-Day Focus Log (SQLite) */}
      {focusStats && (
        <div
          aria-label="Study log for last 7 days"
          className="theme-surface flex flex-col gap-2.5 border p-3 sm:flex-row sm:items-center sm:justify-between"
          style={{
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <div className="min-w-0">
            <p className="text-[12px] font-bold uppercase tracking-[0.05em] text-[var(--text-secondary)]">
              Study Log (Last 7 Days)
            </p>
            <p className="mt-0.5 text-[13.5px] font-semibold text-[var(--text-primary)] tabular-nums">
              {focusStats.weekMinutes > 0
                ? `Today: ${focusStats.todaySessions} (${focusStats.todayMinutes}m) | Week: ${focusStats.weekMinutes}m | Streak: ${focusStats.streakDays}d`
                : "No study sessions logged this week yet."}
            </p>
          </div>
          <div className="grid grid-cols-7 items-end gap-2 self-stretch sm:w-[238px] sm:self-auto">
            {(() => {
              const maxMins = Math.max(
                1,
                ...focusStats.last7Days.map((d) => d.minutes)
              );
              return focusStats.last7Days.map((day) => {
                const barHeight =
                  day.minutes > 0
                    ? Math.max(6, Math.round((day.minutes / maxMins) * 26))
                    : 3;
                return (
                  <div
                    key={day.dateKey}
                    title={`${day.label} (${day.dateKey}): ${day.minutes}m across ${day.sessions} session${day.sessions === 1 ? "" : "s"}`}
                    className="flex flex-col items-center justify-end gap-1"
                  >
                    <span
                      className="w-4 rounded-[2px]"
                      style={{
                        height: `${barHeight}px`,
                        backgroundColor:
                          day.minutes > 0 ? "var(--accent)" : "var(--border-subtle)",
                      }}
                    />
                    <span className="text-[10px] font-medium text-[var(--text-secondary)]">
                      {day.label}
                    </span>
                  </div>
                );
              });
            })()}
          </div>
        </div>
      )}

      {/* Desktop & Tablet Month Grid */}
      <div
        className="hidden overflow-hidden rounded-lg border md:block"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <div
          className="calendar-desktop-grid border-b"
          style={{
            borderColor: "var(--border-subtle)",
            backgroundColor: "var(--bg-chrome)",
          }}
        >
          {WEEKDAY_LABELS.map((dayName) => (
            <div
              key={dayName}
              className="px-2.5 py-2 text-center text-[11.5px] font-semibold tracking-wide text-[var(--text-secondary)]"
            >
              {dayName}
            </div>
          ))}
        </div>

        <div key={gridAnimSeq} className={`calendar-desktop-grid ${slideClass}`}>
          {dayCells.map((cell, cellIdx) => {
            const cellTasks = tasksByDate.get(cell.dateKey) ?? [];
            const isSelectedDay = selectedDateKey === cell.dateKey;
            const isDropTarget = dropDateKey === cell.dateKey && draggedTaskId !== null;
            const col = cellIdx % 7;
            const totalRows = dayCells.length / 7;
            const row = Math.floor(cellIdx / 7);

            return (
              <div
                key={cell.dateKey}
                data-calendar-day={cell.dateKey}
                onClick={() => selectDate(cell.dateKey)}
                onDoubleClick={() => selectDate(cell.dateKey, true)}
                onDragOver={(e) => {
                  if (!draggedTaskId) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  if (dropDateKey !== cell.dateKey) {
                    setDropDateKey(cell.dateKey);
                  }
                }}
                onDragLeave={() => {
                  if (dropDateKey === cell.dateKey) {
                    setDropDateKey(null);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const droppedId = e.dataTransfer.getData("text/plain") || draggedTaskId;
                  setDraggedTaskId(null);
                  setDropDateKey(null);
                  if (droppedId) {
                    const draggedTask = tasks.find((t) => t.id === droppedId);
                    if (draggedTask && draggedTask.recurrence !== "none") {
                      return;
                    }
                    void onUpdateTask(droppedId, { dueDate: cell.dateKey });
                  }
                }}
                className="calendar-day-cell group relative flex min-h-[124px] flex-col gap-1.5 p-2"
                style={{
                  borderRight: col < 6 ? "1px solid var(--border-subtle)" : undefined,
                  borderBottom:
                    row < totalRows - 1 ? "1px solid var(--border-subtle)" : undefined,
                  backgroundColor: isDropTarget
                    ? "var(--surface-selected)"
                    : cell.inCurrentMonth
                      ? "var(--bg-canvas)"
                      : "var(--bg-chrome)",
                  boxShadow: isDropTarget
                    ? "inset 0 0 0 2px var(--accent)"
                    : isSelectedDay
                      ? "inset 0 0 0 2px color-mix(in srgb, var(--accent) 55%, transparent)"
                      : undefined,
                }}
              >
                <div className="flex items-center justify-between gap-1">
                  <button
                    type="button"
                    aria-label={`Add task on ${cell.dateKey}`}
                    title={`Add task on ${formatShortDateLabel(cell.dateKey)}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      spawnClickRipple(e);
                      selectDate(cell.dateKey, true);
                    }}
                    className="ui-press ui-ripple-host flex h-6 w-6 items-center justify-center rounded border text-[var(--text-secondary)] opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                    style={{ borderColor: "var(--border-subtle)" }}
                  >
                    <PlusGlyph size={12} />
                  </button>

                  <span
                    className={`inline-flex h-[26px] min-w-[26px] items-center justify-center rounded-[5px] px-1.5 text-[12px] tabular-nums transition-colors ${
                      cell.isToday
                        ? "font-bold shadow-xs"
                        : cell.inCurrentMonth
                          ? "font-medium text-[var(--text-primary)]"
                          : "font-normal text-[var(--text-secondary)]"
                    }`}
                    style={
                      cell.isToday
                        ? {
                            backgroundColor: "var(--accent)",
                            color: "var(--accent-fg)",
                          }
                        : undefined
                    }
                  >
                    {cell.label}
                  </span>
                </div>

                <div className="flex flex-1 flex-col gap-1">
                  {cellTasks.map((task) => {
                    const isDragged = draggedTaskId === task.id;
                    const isCompleted = isTaskCompletedOnDate(task, cell.dateKey);
                    const linkedNote = task.noteId ? noteMap.get(task.noteId) ?? null : null;
                    return (
                      <div
                        key={task.id}
                        draggable={task.recurrence === "none"}
                        onDragStart={(e) => {
                          if (task.recurrence !== "none") {
                            e.preventDefault();
                            return;
                          }
                          setDraggedTaskId(task.id);
                          e.dataTransfer.effectAllowed = "move";
                          e.dataTransfer.setData("text/plain", task.id);
                        }}
                        onDragEnd={() => {
                          setDraggedTaskId(null);
                          setDropDateKey(null);
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          selectDate(cell.dateKey);
                        }}
                        title={`${TASK_CATEGORY_MAP[task.category].label}: ${task.title}${
                          linkedNote ? ` (${linkedNote.title})` : ""
                        }`}
                        className={`cal-card-enter flex items-center gap-1.5 rounded border px-1.5 py-1 text-[12px] transition-colors hover:bg-[var(--surface-hover)] ${
                          isDragged ? "opacity-45" : ""
                        }`}
                        style={{
                          backgroundColor: "var(--bg-elevated)",
                          borderColor: "var(--border-subtle)",
                        }}
                      >
                        <button
                          type="button"
                          aria-label={
                            isCompleted
                              ? `Mark ${task.title} incomplete`
                              : `Mark ${task.title} complete`
                          }
                          aria-pressed={isCompleted}
                          onClick={(e) => {
                            e.stopPropagation();
                            spawnClickRipple(e);
                            handleToggleTaskCompletion(task, cell.dateKey, isCompleted);
                          }}
                          className="ui-press ui-ripple-host flex h-6 w-6 shrink-0 items-center justify-center rounded border"
                          style={{
                            borderColor: isCompleted
                              ? "var(--accent)"
                              : "var(--border-control)",
                            backgroundColor: isCompleted
                              ? "var(--accent)"
                              : "transparent",
                            color: "var(--accent-fg)",
                          }}
                        >
                          {isCompleted && (
                            <CheckGlyph size={10} className="icon-pop" />
                          )}
                        </button>

                        {renderTaskCategoryGlyph(task.category, 13)}

                        <span
                          className={`min-w-0 flex-1 truncate font-medium ${
                            isCompleted
                              ? "text-[var(--text-secondary)] line-through"
                              : "text-[var(--text-primary)]"
                          }`}
                        >
                          {task.title}
                        </span>

                        {task.recurrence !== "none" && (
                          <span
                            title={`Repeats ${task.recurrence}`}
                            aria-hidden="true"
                            className="shrink-0 text-[var(--text-secondary)]"
                          >
                            <RepeatGlyph size={11} />
                          </span>
                        )}

                        {linkedNote && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenNoteById(linkedNote.id);
                            }}
                            aria-label={`Open linked note ${linkedNote.title}`}
                            title={`Open note: ${linkedNote.title}`}
                            className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-[var(--accent)] hover:bg-[var(--surface-selected)]"
                          >
                            <LinkGlyph size={11} />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Mobile Mini-Month Date Selector */}
      <div
        className="overflow-hidden rounded-lg border md:hidden"
        style={{
          borderColor: "var(--border-subtle)",
          backgroundColor: "var(--bg-canvas)",
        }}
      >
        <div
          className="calendar-desktop-grid border-b"
          style={{
            borderColor: "var(--border-subtle)",
            backgroundColor: "var(--bg-chrome)",
          }}
        >
          {WEEKDAY_LABELS.map((dayName) => (
            <div
              key={dayName}
              className="py-1.5 text-center text-[11px] font-semibold text-[var(--text-secondary)]"
            >
              {dayName.slice(0, 2)}
            </div>
          ))}
        </div>

        <div key={`mob-${gridAnimSeq}`} className={`calendar-desktop-grid ${slideClass}`}>
          {dayCells.map((cell, cellIdx) => {
            const list = tasksByDate.get(cell.dateKey) ?? [];
            const isSelected = selectedDateKey === cell.dateKey;
            const col = cellIdx % 7;
            const totalRows = dayCells.length / 7;
            const row = Math.floor(cellIdx / 7);
            const firstCategory = list[0]?.category;

            return (
              <button
                key={cell.dateKey}
                type="button"
                onClick={(e) => {
                  spawnClickRipple(e);
                  selectDate(cell.dateKey);
                }}
                aria-label={`${formatShortDateLabel(cell.dateKey)}${list.length > 0 ? `, ${list.length} tasks` : ""}`}
                aria-pressed={isSelected}
                className="ui-press ui-ripple-host flex min-h-[44px] flex-col items-center justify-center gap-0.5"
                style={{
                  borderRight: col < 6 ? "1px solid var(--border-subtle)" : undefined,
                  borderBottom:
                    row < totalRows - 1 ? "1px solid var(--border-subtle)" : undefined,
                  backgroundColor: isSelected
                    ? "var(--surface-selected)"
                    : cell.inCurrentMonth
                      ? "var(--bg-canvas)"
                      : "var(--bg-chrome)",
                }}
              >
                <span
                  className={`inline-flex h-6 w-6 items-center justify-center rounded-[5px] text-[12px] tabular-nums ${
                    cell.isToday
                      ? "font-bold"
                      : cell.inCurrentMonth
                        ? "font-medium text-[var(--text-primary)]"
                        : "text-[var(--text-secondary)]"
                  }`}
                  style={
                    cell.isToday
                      ? {
                          backgroundColor: "var(--accent)",
                          color: "var(--accent-fg)",
                        }
                      : undefined
                  }
                >
                  {cell.day}
                </span>
                {list.length > 0 && firstCategory && (
                  <span
                    aria-hidden="true"
                    className="h-[3px] w-3 rounded-[1px]"
                    style={{ backgroundColor: TASK_CATEGORY_MAP[firstCategory].colorVar }}
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Day Task Checklist Panel (always visible below calendar) */}
      <div
        aria-label={`Tasks for ${formatShortDateLabel(selectedDateKey)}`}
        className="theme-surface border p-4"
        style={{
          backgroundColor: "var(--bg-elevated)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="theme-heading text-[15px] font-bold text-[var(--text-primary)]">
              {formatLongDateLabel(selectedDateKey)}
            </h3>
            <p className="text-[12px] text-[var(--text-secondary)]">
              {selectedDayTasks.length === 0
                ? "No tasks scheduled"
                : `${selectedPendingCount} pending, ${selectedDayTasks.length - selectedPendingCount} completed`}
            </p>
          </div>
          <button
            type="button"
            onClick={(e) => {
              spawnClickRipple(e);
              composerInputRef.current?.focus();
            }}
            className="ui-press ui-ripple-host inline-flex min-h-[38px] items-center gap-1.5 rounded-md border px-3 text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <PlusGlyph size={13} />
            <span>Focus task input</span>
          </button>
        </div>

        {selectedDayTasks.length === 0 ? (
          <p className="rounded-md border border-dashed border-[var(--border-subtle)] px-4 py-6 text-center text-[13px] text-[var(--text-secondary)]">
            No tasks listed for {formatShortDateLabel(selectedDateKey)} yet. Pick a prefix option above and add what you need to do.
          </p>
        ) : (
          <ul className="space-y-2">
            {selectedDayTasks.map((task) => {
              const isEditing = editingTaskId === task.id;
              const isCompleted = isTaskCompletedOnDate(task, selectedDateKey);
              const linkedNote = task.noteId ? noteMap.get(task.noteId) ?? null : null;
              return (
                <li
                  key={task.id}
                  className="cal-card-enter flex flex-wrap items-center gap-2 rounded-md border px-3 py-2"
                  style={{
                    backgroundColor: "var(--bg-canvas)",
                    borderColor: "var(--border-subtle)",
                  }}
                >
                  <button
                    type="button"
                    aria-label={
                      isCompleted
                        ? `Mark ${task.title} incomplete`
                        : `Mark ${task.title} complete`
                    }
                    aria-pressed={isCompleted}
                    onClick={(e) => {
                      spawnClickRipple(e);
                      handleToggleTaskCompletion(task, selectedDateKey, isCompleted);
                    }}
                    className="ui-press ui-ripple-host flex h-6 w-6 shrink-0 items-center justify-center rounded border"
                    style={{
                      borderColor: isCompleted
                        ? "var(--accent)"
                        : "var(--border-control)",
                      backgroundColor: isCompleted
                        ? "var(--accent)"
                        : "transparent",
                      color: "var(--accent-fg)",
                    }}
                  >
                    {isCompleted && <CheckGlyph size={12} className="icon-pop" />}
                  </button>

                  {/* Prefix category StyledSelect right before task text */}
                  <StyledSelect
                    ariaLabel={`Category for ${task.title}`}
                    value={task.category}
                    options={categoryOptions}
                    onChange={(nextCat) =>
                      void onUpdateTask(task.id, { category: nextCat })
                    }
                    size="sm"
                    align="left"
                    menuMinWidthPx={156}
                  />

                  <div className="min-w-[160px] flex-1">
                    {isEditing ? (
                      <input
                        id={`calendar-task-edit-${task.id}`}
                        name="taskTitle"
                        type="text"
                        value={editingTitle}
                        autoFocus
                        maxLength={240}
                        onChange={(e) => setEditingTitle(e.target.value)}
                        onBlur={() => void commitInlineTitle(task)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void commitInlineTitle(task);
                          } else if (e.key === "Escape") {
                            setEditingTaskId(null);
                          }
                        }}
                        aria-label={`Edit task ${task.title}`}
                        className="min-h-[38px] w-full rounded border px-2.5 text-[13.5px] text-[var(--text-primary)]"
                        style={{
                          backgroundColor: "var(--bg-elevated)",
                          borderColor: "var(--accent)",
                        }}
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingTaskId(task.id);
                          setEditingTitle(task.title);
                        }}
                        title="Click to edit task"
                        className={`min-h-[38px] w-full rounded px-2 text-left text-[13.5px] font-medium hover:bg-[var(--surface-hover)] ${
                          isCompleted
                            ? "text-[var(--text-secondary)] line-through"
                            : "text-[var(--text-primary)]"
                        }`}
                      >
                        {task.title}
                      </button>
                    )}
                  </div>

                  {linkedNote && (
                    <button
                      type="button"
                      onClick={(e) => {
                        spawnClickRipple(e);
                        onOpenNoteById(linkedNote.id);
                      }}
                      title={`Jump to linked note: ${linkedNote.title}`}
                      className="ui-press ui-ripple-host inline-flex min-h-[34px] max-w-[200px] items-center gap-1.5 rounded-md border px-2.5 text-[12px] font-semibold hover:bg-[var(--surface-selected)]"
                      style={{
                        borderColor: "var(--accent)",
                        color: "var(--accent)",
                        backgroundColor: "var(--bg-elevated)",
                      }}
                    >
                      <LinkGlyph size={12} className="shrink-0" />
                      <span className="truncate">{linkedNote.title}</span>
                    </button>
                  )}

                  <div className="flex flex-wrap items-center gap-1.5">
                    <StyledSelect
                      ariaLabel={`Repeat cadence for ${task.title}`}
                      value={task.recurrence}
                      options={recurrenceOptions}
                      onChange={(nextRec) =>
                        void onUpdateTask(task.id, { recurrence: nextRec })
                      }
                      size="sm"
                      align="left"
                      menuMinWidthPx={124}
                    />

                    <StyledSelect
                      ariaLabel={`Linked note for ${task.title}`}
                      value={task.noteId ?? ""}
                      options={noteLinkOptions}
                      onChange={(nextNote) =>
                        void onUpdateTask(task.id, { noteId: nextNote || null })
                      }
                      size="sm"
                      align="right"
                      menuMinWidthPx={190}
                      className="max-w-[160px]"
                    />

                    <label htmlFor={`task-date-${task.id}`} className="sr-only">
                      Move task date
                    </label>
                    <input
                      id={`task-date-${task.id}`}
                      type="date"
                      value={task.dueDate}
                      onChange={(e) => {
                        const next = e.target.value;
                        if (next && next !== task.dueDate) {
                          void onUpdateTask(task.id, { dueDate: next });
                        }
                      }}
                      className="min-h-[38px] rounded-md border px-2 text-[12px] font-medium text-[var(--text-primary)]"
                      style={{
                        backgroundColor: "var(--bg-chrome)",
                        borderColor: "var(--border-subtle)",
                      }}
                    />

                    <button
                      type="button"
                      aria-label={`Delete task ${task.title}`}
                      onClick={(e) => {
                        spawnClickRipple(e);
                        const label =
                          task.recurrence !== "none"
                            ? `Delete recurring task "${task.title}" and all its occurrences?`
                            : `Delete task "${task.title}"?`;
                        if (window.confirm(label)) {
                          void onDeleteTask(task.id);
                        }
                      }}
                      className="ui-press ui-ripple-host flex h-9 w-9 items-center justify-center rounded-md border text-[var(--danger)] hover:bg-[var(--danger-hover-bg)]"
                      style={{ borderColor: "var(--border-subtle)" }}
                    >
                      <TrashGlyph size={14} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
