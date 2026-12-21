import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import type {
  AttachmentItem,
  CalendarTaskCategory,
  CalendarTaskItem,
  CalendarTaskRecurrence,
  CoverStampId,
  FocusDayBucket,
  FocusStatsSummary,
  FolderItem,
  FolderTabColor,
  NoteItem,
  NoteRevisionItem,
  NoteTemplateItem,
  SelectionEntry,
  WorkspaceData,
} from "@/types/notes";
import { normalizeTagList } from "@/lib/markdown";
import { MAX_ATTACHMENT_BYTES, resolveAllowedAttachment } from "@/lib/attachments";
import { hashPasscode, validatePasscodeInput, verifyPasscode } from "@/lib/lock";

interface SqliteStatement {
  run: (...params: Array<string | number | null>) => unknown;
  get: (...params: Array<string | number | null>) => unknown;
  all: (...params: Array<string | number | null>) => unknown[];
}

interface SqliteDatabase {
  exec: (sql: string) => void;
  prepare: (sql: string) => SqliteStatement;
  close?: () => void;
}

interface SqliteModule {
  DatabaseSync: new (path: string) => SqliteDatabase;
}

type DatabaseSyncInstance = SqliteDatabase;

const DATA_DIR = path.join(process.cwd(), "data");
const DB_PATH = path.join(DATA_DIR, "notes.db");
const UPLOADS_DIR = path.join(DATA_DIR, "uploads");
const BACKUPS_DIR = path.join(DATA_DIR, "backups");
const EXPORTS_DIR = path.join(process.cwd(), "exports");

export class ForbiddenError extends Error {}

export const VALID_TAB_COLORS: FolderTabColor[] = [
  "burgundy",
  "slate",
  "sage",
  "ochre",
  "plum",
];

export const VALID_COVER_STAMPS: CoverStampId[] = [
  "coffee",
  "book",
  "code",
  "leaf",
  "music",
  "bell",
  "star",
  "heart",
];

export const VALID_TASK_CATEGORIES: CalendarTaskCategory[] = [
  "important",
  "personal",
  "optional",
  "exam",
];

export const VALID_TASK_RECURRENCES: CalendarTaskRecurrence[] = [
  "none",
  "daily",
  "weekly",
  "monthly",
];

declare global {
  var __notesDb: DatabaseSyncInstance | undefined;
}

function getSqliteModule(): SqliteModule {
  const proc = process as unknown as {
    getBuiltinModule?: (id: string) => SqliteModule | undefined;
  };
  const mod = proc.getBuiltinModule?.("node:sqlite");
  if (!mod) {
    throw new Error("Built-in node:sqlite module is unavailable in this Node.js runtime.");
  }
  return mod;
}

function ensureDirectories(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  fs.mkdirSync(BACKUPS_DIR, { recursive: true });
}

export function getBackupsDir(): string {
  ensureDirectories();
  return BACKUPS_DIR;
}

function parseTagsJson(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    return normalizeTagList(JSON.parse(raw));
  } catch {
    return [];
  }
}

function normalizeScheduledDate(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") {
    throw new Error("Scheduled date must be a YYYY-MM-DD string or null.");
  }
  const trimmed = value.trim();
  if (!trimmed) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) {
    throw new Error("Scheduled date must use YYYY-MM-DD format.");
  }
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    throw new Error("Scheduled date is not a valid calendar day.");
  }
  return trimmed;
}

function normalizeTaskCategory(value: unknown): CalendarTaskCategory {
  if (typeof value === "string") {
    const lower = value.trim().toLowerCase() as CalendarTaskCategory;
    if (VALID_TASK_CATEGORIES.includes(lower)) {
      return lower;
    }
  }
  throw new Error("Task category must be important, personal, optional, or exam.");
}

function normalizeTaskRecurrence(value: unknown): CalendarTaskRecurrence {
  if (value === undefined || value === null) return "none";
  if (typeof value === "string") {
    const lower = value.trim().toLowerCase() as CalendarTaskRecurrence;
    if (VALID_TASK_RECURRENCES.includes(lower)) {
      return lower;
    }
  }
  throw new Error("Task recurrence must be none, daily, weekly, or monthly.");
}

function parseCompletedDatesJson(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of parsed) {
      if (typeof item !== "string") continue;
      const valid = normalizeScheduledDate(item);
      if (valid && !seen.has(valid)) {
        seen.add(valid);
        out.push(valid);
      }
    }
    return out;
  } catch {
    return [];
  }
}

function normalizeTabColor(value: string | null | undefined): FolderTabColor {
  if (value && VALID_TAB_COLORS.includes(value as FolderTabColor)) {
    return value as FolderTabColor;
  }
  return "burgundy";
}

function validateTabColorInput(value: string): FolderTabColor {
  if (!VALID_TAB_COLORS.includes(value as FolderTabColor)) {
    throw new Error("Invalid folder tab color.");
  }
  return value as FolderTabColor;
}

function normalizeCoverStamp(
  value: string | null | undefined
): CoverStampId | null {
  if (value && VALID_COVER_STAMPS.includes(value as CoverStampId)) {
    return value as CoverStampId;
  }
  return null;
}

function validateCoverStampInput(value: string | null): CoverStampId | null {
  if (value === null) {
    return null;
  }
  if (!VALID_COVER_STAMPS.includes(value as CoverStampId)) {
    throw new Error("Invalid cover stamp.");
  }
  return value as CoverStampId;
}

function tableHasColumn(
  db: DatabaseSyncInstance,
  table: "folders" | "notes" | "calendar_tasks",
  column: string
): boolean {
  const rows = db.prepare(`PRAGMA table_info(${table})`).all() as unknown as Array<{
    name: string;
  }>;
  return rows.some((r) => r.name === column);
}

function initializeSchema(db: DatabaseSyncInstance): void {
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    PRAGMA cache_size = -1024;
    PRAGMA temp_store = MEMORY;
    PRAGMA mmap_size = 0;
    PRAGMA auto_vacuum = INCREMENTAL;

    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS folders (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      parent_id TEXT NULL REFERENCES folders(id) ON DELETE CASCADE,
      tab_color TEXT NOT NULL DEFAULT 'burgundy',
      cover_stamp TEXT NULL,
      lock_hash TEXT NULL,
      deleted_at TEXT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notes (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      content TEXT NOT NULL DEFAULT '',
      folder_id TEXT NULL REFERENCES folders(id) ON DELETE CASCADE,
      is_favorite INTEGER NOT NULL DEFAULT 0,
      is_pinned INTEGER NOT NULL DEFAULT 0,
      tags TEXT NOT NULL DEFAULT '[]',
      scheduled_date TEXT NULL,
      cover_stamp TEXT NULL,
      lock_hash TEXT NULL,
      deleted_at TEXT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS attachments (
      id TEXT PRIMARY KEY,
      note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
      filename TEXT NOT NULL,
      stored_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      width INTEGER NULL,
      height INTEGER NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS note_revisions (
      id TEXT PRIMARY KEY,
      note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS note_templates (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      content TEXT NOT NULL DEFAULT '',
      tags TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS calendar_tasks (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      due_date TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'important',
      completed INTEGER NOT NULL DEFAULT 0,
      note_id TEXT NULL,
      recurrence TEXT NOT NULL DEFAULT 'none',
      completed_dates TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS focus_sessions (
      id TEXT PRIMARY KEY,
      date_key TEXT NOT NULL,
      duration_minutes INTEGER NOT NULL,
      completed_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_folders_parent ON folders(parent_id);
    CREATE INDEX IF NOT EXISTS idx_notes_folder ON notes(folder_id);
    CREATE INDEX IF NOT EXISTS idx_notes_updated ON notes(updated_at);
    CREATE INDEX IF NOT EXISTS idx_attachments_note ON attachments(note_id);
    CREATE INDEX IF NOT EXISTS idx_revisions_note_created ON note_revisions(note_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_calendar_tasks_due ON calendar_tasks(due_date);
    CREATE INDEX IF NOT EXISTS idx_focus_sessions_date ON focus_sessions(date_key);
  `);

  if (!tableHasColumn(db, "folders", "tab_color")) {
    db.exec("ALTER TABLE folders ADD COLUMN tab_color TEXT NOT NULL DEFAULT 'burgundy';");
  }
  if (!tableHasColumn(db, "folders", "deleted_at")) {
    db.exec("ALTER TABLE folders ADD COLUMN deleted_at TEXT NULL;");
  }
  if (!tableHasColumn(db, "notes", "deleted_at")) {
    db.exec("ALTER TABLE notes ADD COLUMN deleted_at TEXT NULL;");
  }
  if (!tableHasColumn(db, "notes", "is_pinned")) {
    db.exec("ALTER TABLE notes ADD COLUMN is_pinned INTEGER NOT NULL DEFAULT 0;");
  }
  if (!tableHasColumn(db, "notes", "tags")) {
    db.exec("ALTER TABLE notes ADD COLUMN tags TEXT NOT NULL DEFAULT '[]';");
  }
  if (!tableHasColumn(db, "notes", "scheduled_date")) {
    db.exec("ALTER TABLE notes ADD COLUMN scheduled_date TEXT NULL;");
  }
  if (!tableHasColumn(db, "folders", "lock_hash")) {
    db.exec("ALTER TABLE folders ADD COLUMN lock_hash TEXT NULL;");
  }
  if (!tableHasColumn(db, "notes", "lock_hash")) {
    db.exec("ALTER TABLE notes ADD COLUMN lock_hash TEXT NULL;");
  }
  if (!tableHasColumn(db, "folders", "cover_stamp")) {
    db.exec("ALTER TABLE folders ADD COLUMN cover_stamp TEXT NULL;");
  }
  if (!tableHasColumn(db, "notes", "cover_stamp")) {
    db.exec("ALTER TABLE notes ADD COLUMN cover_stamp TEXT NULL;");
  }
  if (!tableHasColumn(db, "calendar_tasks", "note_id")) {
    db.exec("ALTER TABLE calendar_tasks ADD COLUMN note_id TEXT NULL;");
  }
  if (!tableHasColumn(db, "calendar_tasks", "recurrence")) {
    db.exec("ALTER TABLE calendar_tasks ADD COLUMN recurrence TEXT NOT NULL DEFAULT 'none';");
  }
  if (!tableHasColumn(db, "calendar_tasks", "completed_dates")) {
    db.exec("ALTER TABLE calendar_tasks ADD COLUMN completed_dates TEXT NOT NULL DEFAULT '[]';");
  }

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_folders_deleted ON folders(deleted_at);
    CREATE INDEX IF NOT EXISTS idx_notes_deleted ON notes(deleted_at);
    CREATE INDEX IF NOT EXISTS idx_notes_pinned ON notes(is_pinned);
    CREATE INDEX IF NOT EXISTS idx_notes_scheduled ON notes(scheduled_date);
  `);

  const seededRow = db
    .prepare("SELECT value FROM meta WHERE key = 'seeded'")
    .get() as { value: string } | undefined;

  if (!seededRow) {
    seedInitialWorkspace(db);
  }
}

function seedInitialWorkspace(db: DatabaseSyncInstance): void {
  const baseTime = Date.now();
  const iso = (offsetMinutes: number) =>
    new Date(baseTime - offsetMinutes * 60_000).toISOString();

  const folders = [
    { id: crypto.randomUUID(), name: "University", parentId: null, ts: iso(240) },
    { id: crypto.randomUUID(), name: "Personal", parentId: null, ts: iso(220) },
    { id: crypto.randomUUID(), name: "Projects", parentId: null, ts: iso(200) },
    { id: crypto.randomUUID(), name: "Ideas", parentId: null, ts: iso(180) },
  ];

  const insertFolder = db.prepare(
    "INSERT INTO folders (id, name, parent_id, tab_color, deleted_at, created_at, updated_at) VALUES (?, ?, ?, 'burgundy', NULL, ?, ?)"
  );

  const insertNote = db.prepare(
    "INSERT INTO notes (id, title, content, folder_id, is_favorite, deleted_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, NULL, ?, ?)"
  );

  const rootNotes = [
    {
      title: "Meeting",
      content:
        "# Weekly Planning\n\n- Review open action items from Tuesday\n- Confirm schedule for next week\n- [ ] Share updated timeline notes",
      folderId: null,
      isFavorite: 0,
      ts: iso(45),
    },
    {
      title: "Programming",
      content:
        "# SQLite & TypeScript Notes\n\nKeep queries parameterized and store timestamps in ISO-8601 format.\n\n- Use `PRAGMA foreign_keys = ON` on every connection\n- Keep attachment files outside the database with cascade cleanup",
      folderId: null,
      isFavorite: 0,
      ts: iso(35),
    },
    {
      title: "References",
      content:
        "# Reference Material\n\nKey reading links, keyboard shortcuts, and formatting conventions collected for quick lookup.\n\n- Markdown headings use `#` and `##`\n- Checklists use `- [ ]` and `- [x]`",
      folderId: null,
      isFavorite: 1,
      ts: iso(20),
    },
    {
      title: "Notes",
      content:
        "# Scratchpad\n\nQuick daily thoughts, errands, and reminders.\n\n- Organize project folders\n- Archive completed checklists at the end of the week",
      folderId: null,
      isFavorite: 0,
      ts: iso(10),
    },
  ];

  const folderNotes = [
    {
      title: "Course syllabus notes",
      content:
        "# Semester Overview\n\n- Weekly lecture summaries\n- Lab assignment deadlines\n- Midterm review topics",
      folderId: folders[0].id,
      isFavorite: 0,
      ts: iso(90),
    },
    {
      title: "Reading list",
      content:
        "# Books to Read\n\n- [ ] Designing Data-Intensive Applications\n- [ ] The Design of Everyday Things\n- [x] Practical Typography",
      folderId: folders[1].id,
      isFavorite: 0,
      ts: iso(75),
    },
    {
      title: "Release checklist",
      content:
        "# Version 1.0 Checklist\n\n- [x] Verify SQLite persistence\n- [x] Test image attachments\n- [ ] Final keyboard shortcut pass",
      folderId: folders[2].id,
      isFavorite: 0,
      ts: iso(60),
    },
  ];

  db.exec("BEGIN IMMEDIATE");
  try {
    for (const folder of folders) {
      insertFolder.run(folder.id, folder.name, folder.parentId, folder.ts, folder.ts);
    }
    for (const note of [...rootNotes, ...folderNotes]) {
      insertNote.run(
        crypto.randomUUID(),
        note.title,
        note.content,
        note.folderId,
        note.isFavorite,
        note.ts,
        note.ts
      );
    }
    db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('seeded', '1')").run();
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function getDb(): DatabaseSyncInstance {
  if (!globalThis.__notesDb) {
    ensureDirectories();
    const { DatabaseSync } = getSqliteModule();
    const db = new DatabaseSync(DB_PATH);
    initializeSchema(db);
    globalThis.__notesDb = db;
  }
  return globalThis.__notesDb;
}

interface RawFolderRow {
  id: string;
  name: string;
  parent_id: string | null;
  tab_color: string | null;
  cover_stamp: string | null;
  lock_hash: string | null;
  deleted_at: string | null;
  note_count: number;
  subfolder_count: number;
  created_at: string;
  updated_at: string;
}

interface RawNoteRow {
  id: string;
  title: string;
  content: string;
  folder_id: string | null;
  is_favorite: number;
  is_pinned: number;
  tags: string | null;
  scheduled_date: string | null;
  cover_stamp: string | null;
  lock_hash: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

interface RawTemplateRow {
  id: string;
  name: string;
  content: string;
  tags: string | null;
  created_at: string;
  updated_at: string;
}

interface RawRevisionRow {
  id: string;
  note_id: string;
  title: string;
  content: string;
  created_at: string;
}

interface RawAttachmentRow {
  id: string;
  note_id: string;
  filename: string;
  stored_name: string;
  mime_type: string;
  size_bytes: number;
  width: number | null;
  height: number | null;
  created_at: string;
}

function mapAttachmentRow(row: RawAttachmentRow): AttachmentItem {
  return {
    id: row.id,
    noteId: row.note_id,
    filename: row.filename,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    width: row.width,
    height: row.height,
    url: `/api/attachments/${row.id}`,
    createdAt: row.created_at,
  };
}

function buildActiveFolderLockMap(
  db: DatabaseSyncInstance
): Map<string, { parent_id: string | null; is_locked: boolean }> {
  const rows = db
    .prepare("SELECT id, parent_id, lock_hash FROM folders WHERE deleted_at IS NULL")
    .all() as unknown as Array<{
    id: string;
    parent_id: string | null;
    lock_hash: string | null;
  }>;
  const map = new Map<string, { parent_id: string | null; is_locked: boolean }>();
  for (const row of rows) {
    map.set(row.id, {
      parent_id: row.parent_id,
      is_locked: Boolean(row.lock_hash),
    });
  }
  return map;
}

function findNearestLockedFolderId(
  startFolderId: string | null,
  lockMap: Map<string, { parent_id: string | null; is_locked: boolean }>
): string | null {
  let current = startFolderId;
  const seen = new Set<string>();
  while (current && !seen.has(current)) {
    seen.add(current);
    const entry = lockMap.get(current);
    if (!entry) break;
    if (entry.is_locked) {
      return current;
    }
    current = entry.parent_id;
  }
  return null;
}

function mapFolderRow(
  row: RawFolderRow,
  inheritedLockFolderId: string | null
): FolderItem {
  return {
    id: row.id,
    name: row.name,
    parentId: row.parent_id,
    tabColor: normalizeTabColor(row.tab_color),
    coverStamp: normalizeCoverStamp(row.cover_stamp),
    noteCount: Number(row.note_count ?? 0),
    subfolderCount: Number(row.subfolder_count ?? 0),
    isLocked: Boolean(row.lock_hash),
    inheritedLockFolderId,
    deletedAt: row.deleted_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function unlinkStoredFile(storedName: string): void {
  const safeName = path.basename(storedName);
  const fullPath = path.join(UPLOADS_DIR, safeName);
  try {
    if (fs.existsSync(fullPath)) {
      fs.unlinkSync(fullPath);
    }
  } catch {
    // Best-effort cleanup if file was already removed externally
  }
}

export function getAutoSyncExports(): boolean {
  const db = getDb();
  const row = db
    .prepare("SELECT value FROM meta WHERE key = 'auto_sync_exports'")
    .get() as { value: string } | undefined;
  return row?.value === "1";
}

export function getHintsDismissed(): boolean {
  const db = getDb();
  const row = db
    .prepare("SELECT value FROM meta WHERE key = 'hints_dismissed'")
    .get() as { value: string } | undefined;
  return row?.value === "1";
}

export function setHintsDismissed(dismissed: boolean): boolean {
  const db = getDb();
  db.prepare(
    "INSERT OR REPLACE INTO meta (key, value) VALUES ('hints_dismissed', ?)"
  ).run(dismissed ? "1" : "0");
  return dismissed;
}

export function getCompanionProfile(): string | null {
  const db = getDb();
  const row = db
    .prepare("SELECT value FROM meta WHERE key = 'companion_profile'")
    .get() as { value: string } | undefined;
  return row?.value ?? null;
}

export function setCompanionProfile(json: string): string {
  const db = getDb();
  db.prepare(
    "INSERT OR REPLACE INTO meta (key, value) VALUES ('companion_profile', ?)"
  ).run(json);
  return json;
}

export function getWorkspaceData(): WorkspaceData {
  const db = getDb();
  const activeLockMap = buildActiveFolderLockMap(db);

  const folderRows = db
    .prepare(
      `
      SELECT
        f.id,
        f.name,
        f.parent_id,
        f.tab_color,
        f.cover_stamp,
        f.lock_hash,
        f.deleted_at,
        f.created_at,
        f.updated_at,
        (SELECT COUNT(*) FROM notes n WHERE n.folder_id = f.id AND n.deleted_at IS NULL) AS note_count,
        (SELECT COUNT(*) FROM folders c WHERE c.parent_id = f.id AND c.deleted_at IS NULL) AS subfolder_count
      FROM folders f
      WHERE f.deleted_at IS NULL
      ORDER BY LOWER(f.name) ASC
      `
    )
    .all() as unknown as RawFolderRow[];

  const trashedFolderRows = db
    .prepare(
      `
      SELECT
        f.id,
        f.name,
        f.parent_id,
        f.tab_color,
        f.cover_stamp,
        f.lock_hash,
        f.deleted_at,
        f.created_at,
        f.updated_at,
        (SELECT COUNT(*) FROM notes n WHERE n.folder_id = f.id AND n.deleted_at IS NOT NULL) AS note_count,
        (SELECT COUNT(*) FROM folders c WHERE c.parent_id = f.id AND c.deleted_at IS NOT NULL) AS subfolder_count
      FROM folders f
      WHERE f.deleted_at IS NOT NULL
        AND (
          f.parent_id IS NULL
          OR NOT EXISTS (
            SELECT 1 FROM folders p WHERE p.id = f.parent_id AND p.deleted_at IS NOT NULL
          )
        )
      ORDER BY f.deleted_at DESC
      `
    )
    .all() as unknown as RawFolderRow[];

  const noteRows = db
    .prepare(
      `
      SELECT id, title, content, folder_id, is_favorite, is_pinned, tags, scheduled_date, cover_stamp, lock_hash, deleted_at, created_at, updated_at
      FROM notes
      WHERE deleted_at IS NULL
      ORDER BY updated_at DESC
      `
    )
    .all() as unknown as RawNoteRow[];

  const trashedNoteRows = db
    .prepare(
      `
      SELECT n.id, n.title, n.content, n.folder_id, n.is_favorite, n.is_pinned, n.tags, n.scheduled_date, n.cover_stamp, n.lock_hash, n.deleted_at, n.created_at, n.updated_at
      FROM notes n
      WHERE n.deleted_at IS NOT NULL
        AND (
          n.folder_id IS NULL
          OR NOT EXISTS (
            SELECT 1 FROM folders p WHERE p.id = n.folder_id AND p.deleted_at IS NOT NULL
          )
        )
      ORDER BY n.deleted_at DESC
      `
    )
    .all() as unknown as RawNoteRow[];

  const attachmentRows = db
    .prepare(
      `
      SELECT id, note_id, filename, stored_name, mime_type, size_bytes, width, height, created_at
      FROM attachments
      ORDER BY created_at ASC
      `
    )
    .all() as unknown as RawAttachmentRow[];

  const templateRows = db
    .prepare(
      `
      SELECT id, name, content, tags, created_at, updated_at
      FROM note_templates
      ORDER BY LOWER(name) ASC
      `
    )
    .all() as unknown as RawTemplateRow[];

  const taskRows = db
    .prepare(
      `
      SELECT id, title, due_date, category, completed, note_id, recurrence, completed_dates, created_at, updated_at
      FROM calendar_tasks
      ORDER BY due_date ASC, completed ASC, created_at ASC
      `
    )
    .all() as unknown as Array<{
      id: string;
      title: string;
      due_date: string;
      category: string;
      completed: number;
      note_id: string | null;
      recurrence: string | null;
      completed_dates: string | null;
      created_at: string;
      updated_at: string;
    }>;

  const attachmentsByNote = new Map<string, AttachmentItem[]>();
  for (const row of attachmentRows) {
    const list = attachmentsByNote.get(row.note_id) ?? [];
    list.push(mapAttachmentRow(row));
    attachmentsByNote.set(row.note_id, list);
  }

  const mapNote = (row: RawNoteRow, isActive: boolean): NoteItem => {
    const attachments = attachmentsByNote.get(row.id) ?? [];
    return {
      id: row.id,
      title: row.title,
      content: row.content,
      folderId: row.folder_id,
      isFavorite: Boolean(row.is_favorite),
      isPinned: Boolean(row.is_pinned),
      tags: parseTagsJson(row.tags),
      scheduledDate: row.scheduled_date ?? null,
      coverStamp: normalizeCoverStamp(row.cover_stamp),
      isLocked: Boolean(row.lock_hash),
      inheritedLockFolderId: isActive
        ? findNearestLockedFolderId(row.folder_id, activeLockMap)
        : null,
      attachmentCount: attachments.length,
      attachments,
      deletedAt: row.deleted_at ?? null,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  };

  return {
    folders: folderRows.map((row) =>
      mapFolderRow(row, findNearestLockedFolderId(row.parent_id, activeLockMap))
    ),
    notes: noteRows.map((row) => mapNote(row, true)),
    trashedFolders: trashedFolderRows.map((row) => mapFolderRow(row, null)),
    trashedNotes: trashedNoteRows.map((row) => mapNote(row, false)),
    templates: templateRows.map((row) => ({
      id: row.id,
      name: row.name,
      content: row.content,
      tags: parseTagsJson(row.tags),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      builtIn: false,
    })),
    calendarTasks: taskRows.map((row) => mapCalendarTaskRow(row)),
    autoSyncExports: getAutoSyncExports(),
    hintsDismissed: getHintsDismissed(),
    companionProfile: getCompanionProfile(),
  };
}

export function getFolderById(id: string): FolderItem | null {
  const db = getDb();
  const row = db
    .prepare(
      `
      SELECT
        f.id,
        f.name,
        f.parent_id,
        f.tab_color,
        f.cover_stamp,
        f.lock_hash,
        f.deleted_at,
        f.created_at,
        f.updated_at,
        (SELECT COUNT(*) FROM notes n WHERE n.folder_id = f.id AND n.deleted_at IS NULL) AS note_count,
        (SELECT COUNT(*) FROM folders c WHERE c.parent_id = f.id AND c.deleted_at IS NULL) AS subfolder_count
      FROM folders f
      WHERE f.id = ? AND f.deleted_at IS NULL
      `
    )
    .get(id) as RawFolderRow | undefined;

  if (!row) return null;
  const activeLockMap = buildActiveFolderLockMap(db);
  return mapFolderRow(row, findNearestLockedFolderId(row.parent_id, activeLockMap));
}

export function folderExistsActive(id: string): boolean {
  const db = getDb();
  const row = db
    .prepare("SELECT 1 AS ok FROM folders WHERE id = ? AND deleted_at IS NULL")
    .get(id) as { ok: number } | undefined;
  return Boolean(row);
}

export function createFolder(
  name: string,
  parentId: string | null,
  tabColor?: string
): FolderItem {
  const db = getDb();
  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error("Folder name cannot be empty.");
  }
  if (trimmed.length > 120) {
    throw new Error("Folder name must be 120 characters or fewer.");
  }
  if (parentId !== null && !folderExistsActive(parentId)) {
    throw new Error("Target parent folder does not exist.");
  }

  const resolvedColor =
    tabColor !== undefined ? validateTabColorInput(tabColor) : "burgundy";

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    "INSERT INTO folders (id, name, parent_id, tab_color, deleted_at, created_at, updated_at) VALUES (?, ?, ?, ?, NULL, ?, ?)"
  ).run(id, trimmed, parentId, resolvedColor, now, now);

  const created = getFolderById(id);
  if (!created) {
    throw new Error("Failed to read created folder.");
  }
  maybeAutoSyncExports();
  return created;
}

function isFolderDescendant(candidateParentId: string, folderId: string): boolean {
  const db = getDb();
  let current: string | null = candidateParentId;
  const visited = new Set<string>();

  while (current !== null) {
    if (current === folderId) {
      return true;
    }
    if (visited.has(current)) {
      return true;
    }
    visited.add(current);
    const row = db
      .prepare("SELECT parent_id FROM folders WHERE id = ?")
      .get(current) as { parent_id: string | null } | undefined;
    current = row ? row.parent_id : null;
  }

  return false;
}

export function updateFolder(
  id: string,
  updates: {
    name?: string;
    parentId?: string | null;
    tabColor?: string;
    coverStamp?: CoverStampId | null;
  }
): FolderItem | null {
  const db = getDb();
  const existing = getFolderById(id);
  if (!existing) {
    return null;
  }

  let nextName = existing.name;
  if (updates.name !== undefined) {
    const trimmed = updates.name.trim();
    if (!trimmed) {
      throw new Error("Folder name cannot be empty.");
    }
    if (trimmed.length > 120) {
      throw new Error("Folder name must be 120 characters or fewer.");
    }
    nextName = trimmed;
  }

  let nextParentId = existing.parentId;
  if (updates.parentId !== undefined) {
    if (updates.parentId === id) {
      throw new Error("A folder cannot be moved into itself.");
    }
    if (updates.parentId !== null) {
      if (!folderExistsActive(updates.parentId)) {
        throw new Error("Target folder does not exist.");
      }
      if (isFolderDescendant(updates.parentId, id)) {
        throw new Error("A folder cannot be moved into one of its subfolders.");
      }
    }
    nextParentId = updates.parentId;
  }

  const nextTabColor =
    updates.tabColor !== undefined
      ? validateTabColorInput(updates.tabColor)
      : existing.tabColor;

  const nextCoverStamp =
    updates.coverStamp !== undefined
      ? validateCoverStampInput(updates.coverStamp)
      : existing.coverStamp;

  const now = new Date().toISOString();
  db.prepare(
    "UPDATE folders SET name = ?, parent_id = ?, tab_color = ?, cover_stamp = ?, updated_at = ? WHERE id = ?"
  ).run(nextName, nextParentId, nextTabColor, nextCoverStamp, now, id);

  const updated = getFolderById(id);
  maybeAutoSyncExports();
  return updated;
}

function collectDescendantFolderIds(
  db: DatabaseSyncInstance,
  rootId: string,
  filter: "all" | "active" | "trashed" = "all"
): string[] {
  const collected: string[] = [rootId];
  const queue: string[] = [rootId];
  const sql =
    filter === "active"
      ? "SELECT id FROM folders WHERE parent_id = ? AND deleted_at IS NULL"
      : filter === "trashed"
        ? "SELECT id FROM folders WHERE parent_id = ? AND deleted_at IS NOT NULL"
        : "SELECT id FROM folders WHERE parent_id = ?";
  const findChildren = db.prepare(sql);

  while (queue.length > 0) {
    const current = queue.shift()!;
    const children = findChildren.all(current) as unknown as Array<{ id: string }>;
    for (const child of children) {
      collected.push(child.id);
      queue.push(child.id);
    }
  }
  return collected;
}

export function deleteFolder(id: string): boolean {
  const db = getDb();
  if (!folderExistsActive(id)) {
    return false;
  }

  const folderIds = collectDescendantFolderIds(db, id, "active");
  const placeholders = folderIds.map(() => "?").join(", ");
  const now = new Date().toISOString();

  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare(
      `UPDATE notes SET deleted_at = ?, updated_at = ? WHERE folder_id IN (${placeholders}) AND deleted_at IS NULL`
    ).run(now, now, ...folderIds);
    db.prepare(
      `UPDATE folders SET deleted_at = ?, updated_at = ? WHERE id IN (${placeholders}) AND deleted_at IS NULL`
    ).run(now, now, ...folderIds);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }

  maybeAutoSyncExports();
  return true;
}

function insertRevisionAndPrune(
  db: DatabaseSyncInstance,
  noteId: string,
  title: string,
  content: string,
  createdAt: string
): void {
  const revId = crypto.randomUUID();
  db.prepare(
    "INSERT INTO note_revisions (id, note_id, title, content, created_at) VALUES (?, ?, ?, ?, ?)"
  ).run(revId, noteId, title, content, createdAt);
  db.prepare(
    `DELETE FROM note_revisions
     WHERE note_id = ?
       AND id NOT IN (
         SELECT id FROM note_revisions WHERE note_id = ? ORDER BY created_at DESC LIMIT 10
       )`
  ).run(noteId, noteId);
}

function maybeRecordRevision(
  db: DatabaseSyncInstance,
  existing: NoteItem,
  nextTitle: string,
  nextContent: string
): void {
  if (nextTitle === existing.title && nextContent === existing.content) {
    return;
  }

  const latest = db
    .prepare(
      "SELECT title, content, created_at FROM note_revisions WHERE note_id = ? ORDER BY created_at DESC LIMIT 1"
    )
    .get(existing.id) as
    | { title: string; content: string; created_at: string }
    | undefined;

  if (!latest) {
    if (
      existing.content.trim().length > 0 ||
      existing.title !== "Untitled Note"
    ) {
      insertRevisionAndPrune(
        db,
        existing.id,
        existing.title,
        existing.content,
        new Date().toISOString()
      );
    }
    return;
  }

  if (latest.title === existing.title && latest.content === existing.content) {
    return;
  }

  const elapsedMs = Date.now() - Date.parse(latest.created_at);
  const lengthDelta = Math.abs(nextContent.length - existing.content.length);
  if (!Number.isFinite(elapsedMs) || elapsedMs >= 120_000 || lengthDelta >= 120) {
    insertRevisionAndPrune(
      db,
      existing.id,
      existing.title,
      existing.content,
      new Date().toISOString()
    );
  }
}

export function getNoteById(id: string): NoteItem | null {
  const db = getDb();
  const row = db
    .prepare(
      "SELECT id, title, content, folder_id, is_favorite, is_pinned, tags, scheduled_date, cover_stamp, lock_hash, deleted_at, created_at, updated_at FROM notes WHERE id = ? AND deleted_at IS NULL"
    )
    .get(id) as RawNoteRow | undefined;

  if (!row) {
    return null;
  }

  const activeLockMap = buildActiveFolderLockMap(db);
  const attachmentRows = db
    .prepare(
      `
      SELECT id, note_id, filename, stored_name, mime_type, size_bytes, width, height, created_at
      FROM attachments
      WHERE note_id = ?
      ORDER BY created_at ASC
      `
    )
    .all(id) as unknown as RawAttachmentRow[];

  const attachments = attachmentRows.map(mapAttachmentRow);
  return {
    id: row.id,
    title: row.title,
    content: row.content,
    folderId: row.folder_id,
    isFavorite: Boolean(row.is_favorite),
    isPinned: Boolean(row.is_pinned),
    tags: parseTagsJson(row.tags),
    scheduledDate: row.scheduled_date ?? null,
    coverStamp: normalizeCoverStamp(row.cover_stamp),
    isLocked: Boolean(row.lock_hash),
    inheritedLockFolderId: findNearestLockedFolderId(row.folder_id, activeLockMap),
    attachmentCount: attachments.length,
    attachments,
    deletedAt: row.deleted_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createNote(input: {
  title?: string;
  content?: string;
  folderId?: string | null;
  isFavorite?: boolean;
  isPinned?: boolean;
  tags?: string[];
  scheduledDate?: string | null;
}): NoteItem {
  const db = getDb();
  const title = (input.title ?? "").trim() || "Untitled Note";
  if (title.length > 200) {
    throw new Error("Note title must be 200 characters or fewer.");
  }

  const folderId = input.folderId ?? null;
  if (folderId !== null && !folderExistsActive(folderId)) {
    throw new Error("Target folder does not exist.");
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const content = typeof input.content === "string" ? input.content : "";
  const isFavorite = input.isFavorite ? 1 : 0;
  const isPinned = input.isPinned ? 1 : 0;
  const normalizedTags = normalizeTagList(input.tags ?? []);
  const scheduledDate = normalizeScheduledDate(input.scheduledDate);

  db.prepare(
    "INSERT INTO notes (id, title, content, folder_id, is_favorite, is_pinned, tags, scheduled_date, deleted_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)"
  ).run(
    id,
    title,
    content,
    folderId,
    isFavorite,
    isPinned,
    JSON.stringify(normalizedTags),
    scheduledDate,
    now,
    now
  );

  const created = getNoteById(id);
  if (!created) {
    throw new Error("Failed to read created note.");
  }
  maybeAutoSyncExports();
  return created;
}

export function updateNote(
  id: string,
  updates: {
    title?: string;
    content?: string;
    folderId?: string | null;
    isFavorite?: boolean;
    isPinned?: boolean;
    tags?: string[];
    scheduledDate?: string | null;
    coverStamp?: CoverStampId | null;
  }
): NoteItem | null {
  const db = getDb();
  const existing = getNoteById(id);
  if (!existing) {
    return null;
  }

  let nextTitle = existing.title;
  if (updates.title !== undefined) {
    const trimmed = updates.title.trim();
    nextTitle = trimmed || "Untitled Note";
    if (nextTitle.length > 200) {
      throw new Error("Note title must be 200 characters or fewer.");
    }
  }

  let nextFolderId = existing.folderId;
  if (updates.folderId !== undefined) {
    if (updates.folderId !== null && !folderExistsActive(updates.folderId)) {
      throw new Error("Target folder does not exist.");
    }
    nextFolderId = updates.folderId;
  }

  const nextContent = updates.content !== undefined ? updates.content : existing.content;
  const nextFavorite =
    updates.isFavorite !== undefined
      ? updates.isFavorite
        ? 1
        : 0
      : existing.isFavorite
        ? 1
        : 0;
  const nextPinned =
    updates.isPinned !== undefined
      ? updates.isPinned
        ? 1
        : 0
      : existing.isPinned
        ? 1
        : 0;
  const nextTags =
    updates.tags !== undefined ? normalizeTagList(updates.tags) : existing.tags;
  const nextScheduledDate =
    updates.scheduledDate !== undefined
      ? normalizeScheduledDate(updates.scheduledDate)
      : existing.scheduledDate;
  const nextCoverStamp =
    updates.coverStamp !== undefined
      ? validateCoverStampInput(updates.coverStamp)
      : existing.coverStamp;
  const now = new Date().toISOString();

  maybeRecordRevision(db, existing, nextTitle, nextContent);

  db.prepare(
    "UPDATE notes SET title = ?, content = ?, folder_id = ?, is_favorite = ?, is_pinned = ?, tags = ?, scheduled_date = ?, cover_stamp = ?, updated_at = ? WHERE id = ?"
  ).run(
    nextTitle,
    nextContent,
    nextFolderId,
    nextFavorite,
    nextPinned,
    JSON.stringify(nextTags),
    nextScheduledDate,
    nextCoverStamp,
    now,
    id
  );

  const updated = getNoteById(id);
  maybeAutoSyncExports();
  return updated;
}

export function duplicateNote(id: string): NoteItem | null {
  const db = getDb();
  const existing = getNoteById(id);
  if (!existing) {
    return null;
  }

  const baseTitle = existing.title.slice(0, 190);
  const nextTitle = `${baseTitle} (Copy)`;
  const nextId = crypto.randomUUID();
  const now = new Date().toISOString();
  let nextContent = existing.content;

  const existingAttRows = db
    .prepare(
      "SELECT id, filename, stored_name, mime_type, size_bytes, width, height FROM attachments WHERE note_id = ? ORDER BY created_at ASC"
    )
    .all(id) as unknown as Array<{
    id: string;
    filename: string;
    stored_name: string;
    mime_type: string;
    size_bytes: number;
    width: number | null;
    height: number | null;
  }>;

  ensureDirectories();
  const copiedStoredNames: string[] = [];
  const clonedAttachments: Array<{
    newId: string;
    filename: string;
    storedName: string;
    mimeType: string;
    sizeBytes: number;
    width: number | null;
    height: number | null;
  }> = [];

  try {
    for (const att of existingAttRows) {
      const srcPath = path.join(UPLOADS_DIR, path.basename(att.stored_name));
      if (!fs.existsSync(srcPath)) continue;
      const newAttId = crypto.randomUUID();
      const ext = path.extname(att.stored_name) || ".png";
      const newStoredName = `${newAttId}${ext}`;
      fs.copyFileSync(srcPath, path.join(UPLOADS_DIR, newStoredName));
      copiedStoredNames.push(newStoredName);
      nextContent = nextContent
        .split(`/api/attachments/${att.id}`)
        .join(`/api/attachments/${newAttId}`);
      clonedAttachments.push({
        newId: newAttId,
        filename: att.filename,
        storedName: newStoredName,
        mimeType: att.mime_type,
        sizeBytes: att.size_bytes,
        width: att.width,
        height: att.height,
      });
    }

    db.exec("BEGIN IMMEDIATE");
    db.prepare(
      "INSERT INTO notes (id, title, content, folder_id, is_favorite, is_pinned, tags, scheduled_date, cover_stamp, deleted_at, created_at, updated_at) VALUES (?, ?, ?, ?, 0, 0, ?, ?, ?, NULL, ?, ?)"
    ).run(
      nextId,
      nextTitle,
      nextContent,
      existing.folderId,
      JSON.stringify(existing.tags),
      existing.scheduledDate,
      existing.coverStamp,
      now,
      now
    );

    const insertAtt = db.prepare(
      "INSERT INTO attachments (id, note_id, filename, stored_name, mime_type, size_bytes, width, height, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
    );
    for (const att of clonedAttachments) {
      insertAtt.run(
        att.newId,
        nextId,
        att.filename,
        att.storedName,
        att.mimeType,
        att.sizeBytes,
        att.width,
        att.height,
        now
      );
    }
    db.exec("COMMIT");
  } catch (err) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // Ignore rollback error if transaction not started
    }
    for (const file of copiedStoredNames) {
      unlinkStoredFile(file);
    }
    throw err;
  }

  const duplicated = getNoteById(nextId);
  maybeAutoSyncExports();
  return duplicated;
}

export function listNoteRevisions(noteId: string): NoteRevisionItem[] | null {
  const db = getDb();
  const exists = db
    .prepare("SELECT 1 AS ok FROM notes WHERE id = ? AND deleted_at IS NULL")
    .get(noteId) as { ok: number } | undefined;
  if (!exists) return null;

  const rows = db
    .prepare(
      "SELECT id, note_id, title, content, created_at FROM note_revisions WHERE note_id = ? ORDER BY created_at DESC LIMIT 10"
    )
    .all(noteId) as unknown as RawRevisionRow[];

  return rows.map((r) => ({
    id: r.id,
    noteId: r.note_id,
    title: r.title,
    content: r.content,
    createdAt: r.created_at,
  }));
}

export function createNoteRevision(noteId: string): NoteRevisionItem[] | null {
  const db = getDb();
  const existing = getNoteById(noteId);
  if (!existing) return null;

  insertRevisionAndPrune(
    db,
    noteId,
    existing.title,
    existing.content,
    new Date().toISOString()
  );
  return listNoteRevisions(noteId);
}

export function restoreNoteRevision(
  noteId: string,
  revisionId: string
): NoteItem | null {
  const db = getDb();
  const existing = getNoteById(noteId);
  if (!existing) return null;

  const rev = db
    .prepare(
      "SELECT id, note_id, title, content, created_at FROM note_revisions WHERE id = ? AND note_id = ?"
    )
    .get(revisionId, noteId) as RawRevisionRow | undefined;
  if (!rev) return null;

  const now = new Date().toISOString();
  db.exec("BEGIN IMMEDIATE");
  try {
    insertRevisionAndPrune(db, noteId, existing.title, existing.content, now);
    db.prepare(
      "UPDATE notes SET title = ?, content = ?, updated_at = ? WHERE id = ?"
    ).run(rev.title, rev.content, now, noteId);
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  const restored = getNoteById(noteId);
  maybeAutoSyncExports();
  return restored;
}

export function createTemplate(input: {
  name: string;
  content?: string;
  tags?: string[];
}): NoteTemplateItem {
  const db = getDb();
  const trimmed = input.name.trim();
  if (!trimmed) {
    throw new Error("Template name cannot be empty.");
  }
  if (trimmed.length > 120) {
    throw new Error("Template name must be 120 characters or fewer.");
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const content = typeof input.content === "string" ? input.content : "";
  const tags = normalizeTagList(input.tags ?? []);

  db.prepare(
    "INSERT INTO note_templates (id, name, content, tags, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)"
  ).run(id, trimmed, content, JSON.stringify(tags), now, now);

  return {
    id,
    name: trimmed,
    content,
    tags,
    createdAt: now,
    updatedAt: now,
    builtIn: false,
  };
}

export function deleteTemplate(id: string): boolean {
  const db = getDb();
  const existing = db
    .prepare("SELECT id FROM note_templates WHERE id = ?")
    .get(id) as { id: string } | undefined;
  if (!existing) return false;
  db.prepare("DELETE FROM note_templates WHERE id = ?").run(id);
  return true;
}

export function deleteNote(id: string): boolean {
  const db = getDb();
  const existing = db
    .prepare("SELECT id FROM notes WHERE id = ? AND deleted_at IS NULL")
    .get(id) as { id: string } | undefined;
  if (!existing) {
    return false;
  }

  const now = new Date().toISOString();
  db.prepare("UPDATE notes SET deleted_at = ?, updated_at = ? WHERE id = ?").run(
    now,
    now,
    id
  );
  maybeAutoSyncExports();
  return true;
}

export function restoreItems(items: SelectionEntry[]): WorkspaceData {
  const db = getDb();
  const now = new Date().toISOString();

  db.exec("BEGIN IMMEDIATE");
  try {
    for (const item of items) {
      if (item.type === "folder") {
        const folderRow = db
          .prepare("SELECT id, parent_id FROM folders WHERE id = ? AND deleted_at IS NOT NULL")
          .get(item.id) as { id: string; parent_id: string | null } | undefined;
        if (!folderRow) continue;

        const folderIds = collectDescendantFolderIds(db, item.id, "trashed");
        const placeholders = folderIds.map(() => "?").join(", ");

        let resetParentToRoot = false;
        if (folderRow.parent_id !== null) {
          const parentRow = db
            .prepare("SELECT deleted_at FROM folders WHERE id = ?")
            .get(folderRow.parent_id) as { deleted_at: string | null } | undefined;
          if (!parentRow || parentRow.deleted_at !== null) {
            resetParentToRoot = true;
          }
        }

        db.prepare(
          `UPDATE folders SET deleted_at = NULL, updated_at = ? WHERE id IN (${placeholders})`
        ).run(now, ...folderIds);
        if (resetParentToRoot) {
          db.prepare("UPDATE folders SET parent_id = NULL WHERE id = ?").run(item.id);
        }
        db.prepare(
          `UPDATE notes SET deleted_at = NULL, updated_at = ? WHERE folder_id IN (${placeholders}) AND deleted_at IS NOT NULL`
        ).run(now, ...folderIds);
      } else {
        const noteRow = db
          .prepare("SELECT id, folder_id FROM notes WHERE id = ? AND deleted_at IS NOT NULL")
          .get(item.id) as { id: string; folder_id: string | null } | undefined;
        if (!noteRow) continue;

        let nextFolderId = noteRow.folder_id;
        if (nextFolderId !== null) {
          const parentRow = db
            .prepare("SELECT deleted_at FROM folders WHERE id = ?")
            .get(nextFolderId) as { deleted_at: string | null } | undefined;
          if (!parentRow || parentRow.deleted_at !== null) {
            nextFolderId = null;
          }
        }
        db.prepare(
          "UPDATE notes SET deleted_at = NULL, folder_id = ?, updated_at = ? WHERE id = ?"
        ).run(nextFolderId, now, item.id);
      }
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }

  maybeAutoSyncExports();
  return getWorkspaceData();
}

export function permanentlyDeleteItems(items: SelectionEntry[]): WorkspaceData {
  const db = getDb();
  const filesToDelete: string[] = [];

  db.exec("BEGIN IMMEDIATE");
  try {
    for (const item of items) {
      if (item.type === "folder") {
        const exists = db
          .prepare("SELECT id FROM folders WHERE id = ?")
          .get(item.id) as { id: string } | undefined;
        if (!exists) continue;

        const folderIds = collectDescendantFolderIds(db, item.id, "all");
        const placeholders = folderIds.map(() => "?").join(", ");
        const attRows = db
          .prepare(
            `SELECT a.stored_name FROM attachments a JOIN notes n ON a.note_id = n.id WHERE n.folder_id IN (${placeholders})`
          )
          .all(...folderIds) as unknown as Array<{ stored_name: string }>;
        for (const r of attRows) filesToDelete.push(r.stored_name);

        db.prepare(
          `UPDATE calendar_tasks SET note_id = NULL WHERE note_id IN (SELECT id FROM notes WHERE folder_id IN (${placeholders}))`
        ).run(...folderIds);
        db.prepare(`DELETE FROM notes WHERE folder_id IN (${placeholders})`).run(
          ...folderIds
        );
        db.prepare("DELETE FROM folders WHERE id = ?").run(item.id);
      } else {
        const attRows = db
          .prepare("SELECT stored_name FROM attachments WHERE note_id = ?")
          .all(item.id) as unknown as Array<{ stored_name: string }>;
        for (const r of attRows) filesToDelete.push(r.stored_name);

        db.prepare("UPDATE calendar_tasks SET note_id = NULL WHERE note_id = ?").run(item.id);
        db.prepare("DELETE FROM notes WHERE id = ?").run(item.id);
      }
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }

  for (const file of filesToDelete) {
    unlinkStoredFile(file);
  }
  maybeAutoSyncExports();
  return getWorkspaceData();
}

export function emptyTrash(): WorkspaceData {
  const db = getDb();

  const attRows = db
    .prepare(
      `
      SELECT a.stored_name
      FROM attachments a
      JOIN notes n ON a.note_id = n.id
      WHERE n.deleted_at IS NOT NULL
         OR (n.folder_id IS NOT NULL AND EXISTS (
           SELECT 1 FROM folders f WHERE f.id = n.folder_id AND f.deleted_at IS NOT NULL
         ))
      `
    )
    .all() as unknown as Array<{ stored_name: string }>;

  db.exec("BEGIN IMMEDIATE");
  try {
    db.exec(
      `
      UPDATE calendar_tasks
      SET note_id = NULL
      WHERE note_id IN (
        SELECT id FROM notes
        WHERE deleted_at IS NOT NULL
           OR (folder_id IS NOT NULL AND folder_id IN (SELECT id FROM folders WHERE deleted_at IS NOT NULL))
      );
      DELETE FROM notes
      WHERE deleted_at IS NOT NULL
         OR (folder_id IS NOT NULL AND folder_id IN (SELECT id FROM folders WHERE deleted_at IS NOT NULL));
      DELETE FROM folders WHERE deleted_at IS NOT NULL;
      `
    );
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }

  for (const row of attRows) {
    unlinkStoredFile(row.stored_name);
  }
  maybeAutoSyncExports();
  return getWorkspaceData();
}

export function bulkMove(
  items: SelectionEntry[],
  targetFolderId: string | null
): WorkspaceData {
  const db = getDb();
  if (targetFolderId !== null && !folderExistsActive(targetFolderId)) {
    throw new Error("Target folder does not exist.");
  }

  for (const item of items) {
    if (item.type === "folder") {
      if (targetFolderId === item.id) {
        throw new Error("A folder cannot be moved into itself.");
      }
      if (targetFolderId !== null && isFolderDescendant(targetFolderId, item.id)) {
        throw new Error("A folder cannot be moved into one of its subfolders.");
      }
    }
  }

  const now = new Date().toISOString();
  db.exec("BEGIN IMMEDIATE");
  try {
    for (const item of items) {
      if (item.type === "folder") {
        db.prepare(
          "UPDATE folders SET parent_id = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL"
        ).run(targetFolderId, now, item.id);
      } else {
        db.prepare(
          "UPDATE notes SET folder_id = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL"
        ).run(targetFolderId, now, item.id);
      }
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }

  maybeAutoSyncExports();
  return getWorkspaceData();
}

export function bulkFavorite(noteIds: string[], isFavorite: boolean): WorkspaceData {
  const db = getDb();
  const now = new Date().toISOString();
  const fav = isFavorite ? 1 : 0;

  db.exec("BEGIN IMMEDIATE");
  try {
    const stmt = db.prepare(
      "UPDATE notes SET is_favorite = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL"
    );
    for (const id of noteIds) {
      stmt.run(fav, now, id);
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }

  return getWorkspaceData();
}

export function bulkTrash(items: SelectionEntry[]): WorkspaceData {
  const db = getDb();
  const now = new Date().toISOString();

  db.exec("BEGIN IMMEDIATE");
  try {
    for (const item of items) {
      if (item.type === "folder") {
        if (!folderExistsActive(item.id)) continue;
        const folderIds = collectDescendantFolderIds(db, item.id, "active");
        const placeholders = folderIds.map(() => "?").join(", ");
        db.prepare(
          `UPDATE notes SET deleted_at = ?, updated_at = ? WHERE folder_id IN (${placeholders}) AND deleted_at IS NULL`
        ).run(now, now, ...folderIds);
        db.prepare(
          `UPDATE folders SET deleted_at = ?, updated_at = ? WHERE id IN (${placeholders}) AND deleted_at IS NULL`
        ).run(now, now, ...folderIds);
      } else {
        db.prepare(
          "UPDATE notes SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL"
        ).run(now, now, item.id);
      }
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }

  maybeAutoSyncExports();
  return getWorkspaceData();
}

export function addAttachment(
  noteId: string,
  fileBuffer: Buffer,
  meta: {
    filename: string;
    mimeType: string;
    width?: number | null;
    height?: number | null;
  }
): AttachmentItem {
  const db = getDb();
  const noteRow = db
    .prepare("SELECT id FROM notes WHERE id = ? AND deleted_at IS NULL")
    .get(noteId) as { id: string } | undefined;
  if (!noteRow) {
    throw new Error("Note not found.");
  }

  const resolved = resolveAllowedAttachment(meta.filename, meta.mimeType);
  if (!resolved) {
    throw new Error(
      "Unsupported or blocked file type. Images, PDFs, office documents, archives, and code files are allowed."
    );
  }
  if (fileBuffer.byteLength === 0) {
    throw new Error("Uploaded file is empty.");
  }
  if (fileBuffer.byteLength > MAX_ATTACHMENT_BYTES) {
    throw new Error("File must be 25 MB or smaller.");
  }

  ensureDirectories();
  const id = crypto.randomUUID();
  const storedName = `${id}${resolved.ext}`;
  const filePath = path.join(UPLOADS_DIR, storedName);
  const safeFilename = path.basename(meta.filename || `attachment${resolved.ext}`).slice(0, 180);
  const now = new Date().toISOString();

  fs.writeFileSync(filePath, fileBuffer);

  try {
    db.exec("BEGIN IMMEDIATE");
    db.prepare(
      `
      INSERT INTO attachments (id, note_id, filename, stored_name, mime_type, size_bytes, width, height, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `
    ).run(
      id,
      noteId,
      safeFilename,
      storedName,
      resolved.mimeType,
      fileBuffer.byteLength,
      meta.width ?? null,
      meta.height ?? null,
      now
    );
    db.prepare("UPDATE notes SET updated_at = ? WHERE id = ?").run(now, noteId);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    unlinkStoredFile(storedName);
    throw error;
  }

  return {
    id,
    noteId,
    filename: safeFilename,
    mimeType: resolved.mimeType,
    sizeBytes: fileBuffer.byteLength,
    width: meta.width ?? null,
    height: meta.height ?? null,
    url: `/api/attachments/${id}`,
    createdAt: now,
  };
}

export function getAttachmentWithPath(id: string): {
  attachment: AttachmentItem;
  filePath: string;
} | null {
  const db = getDb();
  const row = db
    .prepare(
      `
      SELECT id, note_id, filename, stored_name, mime_type, size_bytes, width, height, created_at
      FROM attachments
      WHERE id = ?
      `
    )
    .get(id) as RawAttachmentRow | undefined;

  if (!row) {
    return null;
  }

  const safeName = path.basename(row.stored_name);
  const filePath = path.join(UPLOADS_DIR, safeName);
  if (!fs.existsSync(filePath)) {
    return null;
  }

  return {
    attachment: mapAttachmentRow(row),
    filePath,
  };
}

export function deleteAttachment(id: string): boolean {
  const db = getDb();
  const row = db
    .prepare("SELECT id, note_id, stored_name FROM attachments WHERE id = ?")
    .get(id) as { id: string; note_id: string; stored_name: string } | undefined;

  if (!row) {
    return false;
  }

  const now = new Date().toISOString();
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare("DELETE FROM attachments WHERE id = ?").run(id);
    db.prepare("UPDATE notes SET updated_at = ? WHERE id = ?").run(now, row.note_id);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }

  unlinkStoredFile(row.stored_name);
  return true;
}

export function checkpointDatabase(): { dbPath: string; uploadsDir: string } {
  const db = getDb();
  db.exec("PRAGMA wal_checkpoint(TRUNCATE);");
  ensureDirectories();
  return { dbPath: DB_PATH, uploadsDir: UPLOADS_DIR };
}

export function restoreDatabaseFiles(
  tempDbPath: string,
  tempUploadsDir: string
): WorkspaceData {
  const headerBuf = Buffer.alloc(16);
  const fd = fs.openSync(tempDbPath, "r");
  try {
    fs.readSync(fd, headerBuf, 0, 16, 0);
  } finally {
    fs.closeSync(fd);
  }
  if (headerBuf.toString("utf8") !== "SQLite format 3\0") {
    throw new Error("Backup archive does not contain a valid SQLite database.");
  }

  const { DatabaseSync } = getSqliteModule();
  const testDb = new DatabaseSync(tempDbPath);
  try {
    const tables = testDb
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('folders', 'notes')"
      )
      .all() as unknown as Array<{ name: string }>;
    if (tables.length < 2) {
      throw new Error("Backup database is missing required notes tables.");
    }
  } finally {
    testDb.close?.();
  }

  if (globalThis.__notesDb) {
    try {
      globalThis.__notesDb.exec("PRAGMA wal_checkpoint(TRUNCATE);");
    } catch {
      // Ignore checkpoint errors right before closing
    }
    globalThis.__notesDb.close?.();
    globalThis.__notesDb = undefined;
  }

  ensureDirectories();
  for (const suffix of ["-wal", "-shm"]) {
    const walPath = `${DB_PATH}${suffix}`;
    if (fs.existsSync(walPath)) {
      fs.unlinkSync(walPath);
    }
  }

  fs.copyFileSync(tempDbPath, DB_PATH);

  for (const existing of fs.readdirSync(UPLOADS_DIR)) {
    fs.rmSync(path.join(UPLOADS_DIR, existing), { recursive: true, force: true });
  }
  if (fs.existsSync(tempUploadsDir)) {
    for (const file of fs.readdirSync(tempUploadsDir)) {
      const safe = path.basename(file);
      const src = path.join(tempUploadsDir, safe);
      if (fs.statSync(src).isFile()) {
        fs.copyFileSync(src, path.join(UPLOADS_DIR, safe));
      }
    }
  }

  getDb();
  return getWorkspaceData();
}

export interface SyncMergeStats {
  importedFolders: number;
  importedNotes: number;
  updatedNotes: number;
  importedTasks: number;
  importedAttachments: number;
  workspace: WorkspaceData;
}

export function mergeSyncDatabaseFiles(
  tempDbPath: string,
  tempUploadsDir: string
): SyncMergeStats {
  const headerBuf = Buffer.alloc(16);
  const fd = fs.openSync(tempDbPath, "r");
  try {
    fs.readSync(fd, headerBuf, 0, 16, 0);
  } finally {
    fs.closeSync(fd);
  }
  if (headerBuf.toString("utf8") !== "SQLite format 3\0") {
    throw new Error("Sync archive does not contain a valid SQLite database.");
  }

  const { DatabaseSync } = getSqliteModule();
  const srcDb = new DatabaseSync(tempDbPath);
  let importedFolders = 0;
  let importedNotes = 0;
  let updatedNotes = 0;
  let importedTasks = 0;
  let importedAttachments = 0;

  try {
    const tables = srcDb
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('folders', 'notes')"
      )
      .all() as unknown as Array<{ name: string }>;
    if (tables.length < 2) {
      throw new Error("Sync database is missing required notes tables.");
    }

    ensureDirectories();
    if (fs.existsSync(tempUploadsDir)) {
      for (const file of fs.readdirSync(tempUploadsDir)) {
        const safe = path.basename(file);
        const src = path.join(tempUploadsDir, safe);
        const dst = path.join(UPLOADS_DIR, safe);
        if (fs.statSync(src).isFile() && !fs.existsSync(dst)) {
          fs.copyFileSync(src, dst);
        }
      }
    }

    const dstDb = getDb();
    dstDb.exec("PRAGMA foreign_keys = OFF; BEGIN IMMEDIATE;");
    try {
      const folders = srcDb
        .prepare(
          "SELECT id, name, parent_id, tab_color, cover_stamp, lock_hash, deleted_at, created_at, updated_at FROM folders"
        )
        .all() as Array<{
        id: string;
        name: string;
        parent_id: string | null;
        tab_color: string;
        cover_stamp: string | null;
        lock_hash: string | null;
        deleted_at: string | null;
        created_at: string;
        updated_at: string;
      }>;

      for (const f of folders) {
        const cur = dstDb
          .prepare("SELECT updated_at FROM folders WHERE id = ?")
          .get(f.id) as { updated_at: string } | undefined;
        if (!cur) {
          dstDb
            .prepare(
              "INSERT INTO folders (id, name, parent_id, tab_color, cover_stamp, lock_hash, deleted_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
            )
            .run(
              f.id,
              f.name,
              f.parent_id,
              f.tab_color,
              f.cover_stamp,
              f.lock_hash,
              f.deleted_at,
              f.created_at,
              f.updated_at
            );
          importedFolders += 1;
        } else if (f.updated_at > cur.updated_at) {
          dstDb
            .prepare(
              "UPDATE folders SET name = ?, parent_id = ?, tab_color = ?, cover_stamp = ?, lock_hash = ?, deleted_at = ?, updated_at = ? WHERE id = ?"
            )
            .run(
              f.name,
              f.parent_id,
              f.tab_color,
              f.cover_stamp,
              f.lock_hash,
              f.deleted_at,
              f.updated_at,
              f.id
            );
        }
      }

      const notes = srcDb
        .prepare(
          "SELECT id, title, content, folder_id, is_favorite, is_pinned, tags, scheduled_date, cover_stamp, lock_hash, deleted_at, created_at, updated_at FROM notes"
        )
        .all() as Array<{
        id: string;
        title: string;
        content: string;
        folder_id: string | null;
        is_favorite: number;
        is_pinned: number;
        tags: string;
        scheduled_date: string | null;
        cover_stamp: string | null;
        lock_hash: string | null;
        deleted_at: string | null;
        created_at: string;
        updated_at: string;
      }>;

      for (const n of notes) {
        const cur = dstDb
          .prepare("SELECT updated_at FROM notes WHERE id = ?")
          .get(n.id) as { updated_at: string } | undefined;
        if (!cur) {
          dstDb
            .prepare(
              "INSERT INTO notes (id, title, content, folder_id, is_favorite, is_pinned, tags, scheduled_date, cover_stamp, lock_hash, deleted_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
            )
            .run(
              n.id,
              n.title,
              n.content,
              n.folder_id,
              n.is_favorite,
              n.is_pinned,
              n.tags,
              n.scheduled_date,
              n.cover_stamp,
              n.lock_hash,
              n.deleted_at,
              n.created_at,
              n.updated_at
            );
          importedNotes += 1;
        } else if (n.updated_at > cur.updated_at) {
          dstDb
            .prepare(
              "UPDATE notes SET title = ?, content = ?, folder_id = ?, is_favorite = ?, is_pinned = ?, tags = ?, scheduled_date = ?, cover_stamp = ?, lock_hash = ?, deleted_at = ?, updated_at = ? WHERE id = ?"
            )
            .run(
              n.title,
              n.content,
              n.folder_id,
              n.is_favorite,
              n.is_pinned,
              n.tags,
              n.scheduled_date,
              n.cover_stamp,
              n.lock_hash,
              n.deleted_at,
              n.updated_at,
              n.id
            );
          updatedNotes += 1;
        }
      }

      try {
        const tasks = srcDb
          .prepare(
            "SELECT id, title, due_date, category, completed, note_id, recurrence, completed_dates, created_at, updated_at FROM calendar_tasks"
          )
          .all() as Array<{
          id: string;
          title: string;
          due_date: string;
          category: string;
          completed: number;
          note_id: string | null;
          recurrence: string;
          completed_dates: string;
          created_at: string;
          updated_at: string;
        }>;
        for (const t of tasks) {
          const cur = dstDb
            .prepare("SELECT updated_at FROM calendar_tasks WHERE id = ?")
            .get(t.id) as { updated_at: string } | undefined;
          if (!cur) {
            dstDb
              .prepare(
                "INSERT INTO calendar_tasks (id, title, due_date, category, completed, note_id, recurrence, completed_dates, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
              )
              .run(
                t.id,
                t.title,
                t.due_date,
                t.category,
                t.completed,
                t.note_id,
                t.recurrence,
                t.completed_dates,
                t.created_at,
                t.updated_at
              );
            importedTasks += 1;
          } else if (t.updated_at > cur.updated_at) {
            dstDb
              .prepare(
                "UPDATE calendar_tasks SET title = ?, due_date = ?, category = ?, completed = ?, note_id = ?, recurrence = ?, completed_dates = ?, updated_at = ? WHERE id = ?"
              )
              .run(
                t.title,
                t.due_date,
                t.category,
                t.completed,
                t.note_id,
                t.recurrence,
                t.completed_dates,
                t.updated_at,
                t.id
              );
          }
        }
      } catch {
        // Older snapshot may lack calendar_tasks
      }

      try {
        const atts = srcDb
          .prepare(
            "SELECT id, note_id, filename, stored_name, mime_type, size_bytes, width, height, created_at FROM attachments"
          )
          .all() as Array<{
          id: string;
          note_id: string;
          filename: string;
          stored_name: string;
          mime_type: string;
          size_bytes: number;
          width: number | null;
          height: number | null;
          created_at: string;
        }>;
        for (const a of atts) {
          const existsAtt = dstDb
            .prepare("SELECT 1 FROM attachments WHERE id = ?")
            .get(a.id);
          const existsNote = dstDb
            .prepare("SELECT 1 FROM notes WHERE id = ?")
            .get(a.note_id);
          if (!existsAtt && existsNote) {
            dstDb
              .prepare(
                "INSERT INTO attachments (id, note_id, filename, stored_name, mime_type, size_bytes, width, height, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
              )
              .run(
                a.id,
                a.note_id,
                a.filename,
                a.stored_name,
                a.mime_type,
                a.size_bytes,
                a.width,
                a.height,
                a.created_at
              );
            importedAttachments += 1;
          }
        }
      } catch {
        // Older snapshot may lack attachments
      }

      dstDb.exec(
        "UPDATE folders SET parent_id = NULL WHERE parent_id IS NOT NULL AND parent_id NOT IN (SELECT id FROM folders);" +
          "UPDATE notes SET folder_id = NULL WHERE folder_id IS NOT NULL AND folder_id NOT IN (SELECT id FROM folders);"
      );
      dstDb.exec("COMMIT; PRAGMA foreign_keys = ON;");
    } catch (err) {
      try {
        dstDb.exec("ROLLBACK; PRAGMA foreign_keys = ON;");
      } catch {
        // Ignore rollback failure
      }
      throw err;
    }
  } finally {
    srcDb.close?.();
  }

  return {
    importedFolders,
    importedNotes,
    updatedNotes,
    importedTasks,
    importedAttachments,
    workspace: getWorkspaceData(),
  };
}

function mapCalendarTaskRow(row: {
  id: string;
  title: string;
  due_date: string;
  category: string;
  completed: number;
  note_id: string | null;
  recurrence: string | null;
  completed_dates: string | null;
  created_at: string;
  updated_at: string;
}): CalendarTaskItem {
  const recurrence =
    row.recurrence && VALID_TASK_RECURRENCES.includes(row.recurrence as CalendarTaskRecurrence)
      ? (row.recurrence as CalendarTaskRecurrence)
      : "none";
  return {
    id: row.id,
    title: row.title,
    dueDate: row.due_date,
    category: VALID_TASK_CATEGORIES.includes(row.category as CalendarTaskCategory)
      ? (row.category as CalendarTaskCategory)
      : "important",
    completed: Boolean(row.completed),
    noteId: row.note_id ?? null,
    recurrence,
    completedDates: parseCompletedDatesJson(row.completed_dates),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function noteExistsActive(db: DatabaseSyncInstance, noteId: string): boolean {
  const row = db
    .prepare("SELECT 1 AS ok FROM notes WHERE id = ? AND deleted_at IS NULL")
    .get(noteId) as { ok: number } | undefined;
  return Boolean(row);
}

export function createCalendarTask(input: {
  title: string;
  dueDate: string;
  category?: string;
  noteId?: string | null;
  recurrence?: string;
}): CalendarTaskItem {
  const db = getDb();
  const title = input.title.trim();
  if (!title) {
    throw new Error("Task description cannot be empty.");
  }
  if (title.length > 240) {
    throw new Error("Task description must be 240 characters or fewer.");
  }
  const dueDate = normalizeScheduledDate(input.dueDate);
  if (!dueDate) {
    throw new Error("Valid task date (YYYY-MM-DD) is required.");
  }
  const category = normalizeTaskCategory(input.category ?? "important");
  const recurrence = normalizeTaskRecurrence(input.recurrence);
  const noteId = input.noteId ?? null;
  if (noteId !== null && !noteExistsActive(db, noteId)) {
    throw new Error("Linked note does not exist.");
  }
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare(
    "INSERT INTO calendar_tasks (id, title, due_date, category, completed, note_id, recurrence, completed_dates, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?, '[]', ?, ?)"
  ).run(id, title, dueDate, category, noteId, recurrence, now, now);

  const row = db
    .prepare(
      "SELECT id, title, due_date, category, completed, note_id, recurrence, completed_dates, created_at, updated_at FROM calendar_tasks WHERE id = ?"
    )
    .get(id) as
    | {
        id: string;
        title: string;
        due_date: string;
        category: string;
        completed: number;
        note_id: string | null;
        recurrence: string | null;
        completed_dates: string | null;
        created_at: string;
        updated_at: string;
      }
    | undefined;
  if (!row) {
    throw new Error("Failed to read created task.");
  }
  return mapCalendarTaskRow(row);
}

export function updateCalendarTask(
  id: string,
  updates: {
    title?: string;
    dueDate?: string;
    category?: string;
    completed?: boolean;
    noteId?: string | null;
    recurrence?: string;
    completedDates?: string[];
    toggleCompletedDate?: { date: string; completed: boolean };
  }
): CalendarTaskItem | null {
  const db = getDb();
  const existing = db
    .prepare(
      "SELECT id, title, due_date, category, completed, note_id, recurrence, completed_dates, created_at, updated_at FROM calendar_tasks WHERE id = ?"
    )
    .get(id) as
    | {
        id: string;
        title: string;
        due_date: string;
        category: string;
        completed: number;
        note_id: string | null;
        recurrence: string | null;
        completed_dates: string | null;
        created_at: string;
        updated_at: string;
      }
    | undefined;

  if (!existing) {
    return null;
  }

  let nextTitle = existing.title;
  if (updates.title !== undefined) {
    const trimmed = updates.title.trim();
    if (!trimmed) {
      throw new Error("Task description cannot be empty.");
    }
    if (trimmed.length > 240) {
      throw new Error("Task description must be 240 characters or fewer.");
    }
    nextTitle = trimmed;
  }

  let nextDueDate = existing.due_date;
  if (updates.dueDate !== undefined) {
    const normalized = normalizeScheduledDate(updates.dueDate);
    if (!normalized) {
      throw new Error("Valid task date (YYYY-MM-DD) is required.");
    }
    nextDueDate = normalized;
  }

  const nextCategory =
    updates.category !== undefined
      ? normalizeTaskCategory(updates.category)
      : existing.category;
  const nextCompleted =
    updates.completed !== undefined ? (updates.completed ? 1 : 0) : existing.completed;

  let nextNoteId = existing.note_id;
  if (updates.noteId !== undefined) {
    if (updates.noteId !== null && !noteExistsActive(db, updates.noteId)) {
      throw new Error("Linked note does not exist.");
    }
    nextNoteId = updates.noteId;
  }

  const nextRecurrence =
    updates.recurrence !== undefined
      ? normalizeTaskRecurrence(updates.recurrence)
      : existing.recurrence ?? "none";

  let nextCompletedDates = parseCompletedDatesJson(existing.completed_dates);
  if (updates.completedDates !== undefined) {
    nextCompletedDates = parseCompletedDatesJson(JSON.stringify(updates.completedDates));
  }
  if (updates.toggleCompletedDate) {
    const validDate = normalizeScheduledDate(updates.toggleCompletedDate.date);
    if (!validDate) {
      throw new Error("Valid completion date (YYYY-MM-DD) is required.");
    }
    const set = new Set(nextCompletedDates);
    if (updates.toggleCompletedDate.completed) {
      set.add(validDate);
    } else {
      set.delete(validDate);
    }
    nextCompletedDates = Array.from(set).sort();
  }

  const now = new Date().toISOString();

  db.prepare(
    "UPDATE calendar_tasks SET title = ?, due_date = ?, category = ?, completed = ?, note_id = ?, recurrence = ?, completed_dates = ?, updated_at = ? WHERE id = ?"
  ).run(
    nextTitle,
    nextDueDate,
    nextCategory,
    nextCompleted,
    nextNoteId,
    nextRecurrence,
    JSON.stringify(nextCompletedDates),
    now,
    id
  );

  const row = db
    .prepare(
      "SELECT id, title, due_date, category, completed, note_id, recurrence, completed_dates, created_at, updated_at FROM calendar_tasks WHERE id = ?"
    )
    .get(id) as
    | {
        id: string;
        title: string;
        due_date: string;
        category: string;
        completed: number;
        note_id: string | null;
        recurrence: string | null;
        completed_dates: string | null;
        created_at: string;
        updated_at: string;
      }
    | undefined;
  return row ? mapCalendarTaskRow(row) : null;
}

export function deleteCalendarTask(id: string): boolean {
  const db = getDb();
  const result = db.prepare("DELETE FROM calendar_tasks WHERE id = ?").run(id) as {
    changes?: number;
  };
  return Number(result?.changes ?? 0) > 0;
}

export type LockActionBody = {
  action: "set" | "change" | "remove" | "verify";
  passcode?: string;
  currentPasscode?: string;
};

function manageEntityLock(
  table: "folders" | "notes",
  entityLabel: string,
  id: string,
  body: LockActionBody
): { isLocked: boolean; unlocked?: boolean } | null {
  const db = getDb();
  const row = db
    .prepare(`SELECT id, lock_hash FROM ${table} WHERE id = ? AND deleted_at IS NULL`)
    .get(id) as { id: string; lock_hash: string | null } | undefined;

  if (!row) {
    return null;
  }

  const now = new Date().toISOString();

  if (body.action === "set") {
    if (row.lock_hash) {
      throw new Error(`${entityLabel} already has a passcode.`);
    }
    const clean = validatePasscodeInput(body.passcode ?? "");
    const nextHash = hashPasscode(clean);
    db.prepare(`UPDATE ${table} SET lock_hash = ?, updated_at = ? WHERE id = ?`).run(
      nextHash,
      now,
      id
    );
    maybeAutoSyncExports();
    return { isLocked: true };
  }

  if (body.action === "change") {
    if (!row.lock_hash) {
      throw new Error(`${entityLabel} is not locked.`);
    }
    if (!verifyPasscode(body.currentPasscode ?? "", row.lock_hash)) {
      throw new ForbiddenError("Current passcode is incorrect.");
    }
    const clean = validatePasscodeInput(body.passcode ?? "");
    const nextHash = hashPasscode(clean);
    db.prepare(`UPDATE ${table} SET lock_hash = ?, updated_at = ? WHERE id = ?`).run(
      nextHash,
      now,
      id
    );
    maybeAutoSyncExports();
    return { isLocked: true };
  }

  if (body.action === "remove") {
    if (!row.lock_hash) {
      return { isLocked: false };
    }
    if (!verifyPasscode(body.currentPasscode ?? body.passcode ?? "", row.lock_hash)) {
      throw new ForbiddenError("Current passcode is incorrect.");
    }
    db.prepare(`UPDATE ${table} SET lock_hash = NULL, updated_at = ? WHERE id = ?`).run(
      now,
      id
    );
    maybeAutoSyncExports();
    return { isLocked: false };
  }

  if (body.action === "verify") {
    if (!row.lock_hash) {
      return { isLocked: false, unlocked: true };
    }
    if (!verifyPasscode(body.passcode ?? "", row.lock_hash)) {
      throw new ForbiddenError("Incorrect passcode.");
    }
    return { isLocked: true, unlocked: true };
  }

  throw new Error("Unsupported lock action.");
}

export function manageFolderLock(
  folderId: string,
  body: LockActionBody
): { isLocked: boolean; unlocked?: boolean } | null {
  return manageEntityLock("folders", "Folder", folderId, body);
}

export function manageNoteLock(
  noteId: string,
  body: LockActionBody
): { isLocked: boolean; unlocked?: boolean } | null {
  return manageEntityLock("notes", "Note", noteId, body);
}

const RESERVED_WINDOWS_NAMES = new Set([
  "CON",
  "PRN",
  "AUX",
  "NUL",
  "COM1",
  "COM2",
  "COM3",
  "COM4",
  "COM5",
  "COM6",
  "COM7",
  "COM8",
  "COM9",
  "LPT1",
  "LPT2",
  "LPT3",
  "LPT4",
  "LPT5",
  "LPT6",
  "LPT7",
  "LPT8",
  "LPT9",
]);

function sanitizeExportSegment(raw: string, fallback: string): string {
  let cleaned = raw
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]+/g, "-")
    .replace(/\s+/g, " ")
    .replace(/^\.+|\.+$/g, "")
    .trim();
  if (!cleaned) {
    cleaned = fallback;
  }
  if (RESERVED_WINDOWS_NAMES.has(cleaned.toUpperCase())) {
    cleaned = `_${cleaned}`;
  }
  return cleaned;
}

function resolveFolderPathSegments(
  folderId: string | null,
  folderMap: Map<string, { name: string; parent_id: string | null }>
): string[] {
  const segments: string[] = [];
  const seen = new Set<string>();
  let currentId = folderId;
  while (currentId && !seen.has(currentId)) {
    seen.add(currentId);
    const folder = folderMap.get(currentId);
    if (!folder) break;
    segments.push(sanitizeExportSegment(folder.name, "Folder"));
    currentId = folder.parent_id;
  }
  segments.reverse();
  return segments;
}

function loadActiveFolderMap(
  db: DatabaseSyncInstance
): Map<string, { name: string; parent_id: string | null }> {
  const rows = db
    .prepare("SELECT id, name, parent_id FROM folders WHERE deleted_at IS NULL")
    .all() as Array<{ id: string; name: string; parent_id: string | null }>;
  const map = new Map<string, { name: string; parent_id: string | null }>();
  for (const row of rows) {
    map.set(row.id, { name: row.name, parent_id: row.parent_id });
  }
  return map;
}

export function exportNoteToAppFolder(
  noteId: string
): { path: string; relativePath: string } | null {
  const note = getNoteById(noteId);
  if (!note) {
    return null;
  }
  const db = getDb();
  const folderMap = loadActiveFolderMap(db);
  const segments = resolveFolderPathSegments(note.folderId, folderMap);
  const targetDir = path.join(EXPORTS_DIR, ...segments);
  fs.mkdirSync(targetDir, { recursive: true });

  const cleanTitle = note.title.trim() || "Untitled Note";
  const fileBase = sanitizeExportSegment(cleanTitle, "note");
  const fullPath = path.join(targetDir, `${fileBase}.md`);
  const markdown = `# ${cleanTitle}\n\n${note.content}`;
  fs.writeFileSync(fullPath, markdown, "utf8");

  return {
    path: fullPath,
    relativePath: path.relative(process.cwd(), fullPath).replace(/\\/g, "/"),
  };
}

function pruneEmptyDirs(dirPath: string, rootPath: string): void {
  if (!fs.existsSync(dirPath)) return;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      pruneEmptyDirs(path.join(dirPath, entry.name), rootPath);
    }
  }
  if (dirPath !== rootPath && fs.readdirSync(dirPath).length === 0) {
    fs.rmdirSync(dirPath);
  }
}

function writeExportsTree(cleanStaleManifest: boolean): {
  exportedNotes: number;
  exportedFolders: number;
  exportDir: string;
} {
  fs.mkdirSync(EXPORTS_DIR, { recursive: true });
  const db = getDb();
  const folderMap = loadActiveFolderMap(db);
  const activeLockMap = buildActiveFolderLockMap(db);

  let prevManifest: Record<string, string> = {};
  if (cleanStaleManifest) {
    const manifestRow = db
      .prepare("SELECT value FROM meta WHERE key = 'export_sync_manifest'")
      .get() as { value: string } | undefined;
    if (manifestRow) {
      try {
        const parsed = JSON.parse(manifestRow.value);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          prevManifest = parsed as Record<string, string>;
        }
      } catch {
        prevManifest = {};
      }
    }
  }

  let unlockedFolders = 0;
  for (const folderId of folderMap.keys()) {
    if (findNearestLockedFolderId(folderId, activeLockMap) !== null) {
      continue;
    }
    unlockedFolders += 1;
    const segments = resolveFolderPathSegments(folderId, folderMap);
    fs.mkdirSync(path.join(EXPORTS_DIR, ...segments), { recursive: true });
  }

  const noteRows = db
    .prepare(
      "SELECT id, title, content, folder_id, lock_hash FROM notes WHERE deleted_at IS NULL ORDER BY created_at ASC, id ASC"
    )
    .all() as Array<{
    id: string;
    title: string;
    content: string;
    folder_id: string | null;
    lock_hash: string | null;
  }>;

  const usedNamesByDir = new Map<string, Set<string>>();
  const nextManifest: Record<string, string> = {};
  const nextRelSet = new Set<string>();
  let exportedNotes = 0;

  for (const row of noteRows) {
    if (row.lock_hash || findNearestLockedFolderId(row.folder_id, activeLockMap) !== null) {
      continue;
    }

    const segments = resolveFolderPathSegments(row.folder_id, folderMap);
    const targetDir = path.join(EXPORTS_DIR, ...segments);
    fs.mkdirSync(targetDir, { recursive: true });

    let used = usedNamesByDir.get(targetDir);
    if (!used) {
      used = new Set<string>();
      usedNamesByDir.set(targetDir, used);
    }

    const cleanTitle = row.title.trim() || "Untitled Note";
    const baseName = sanitizeExportSegment(cleanTitle, "note");
    let candidate = `${baseName}.md`;
    let suffix = 2;
    while (used.has(candidate.toLowerCase())) {
      candidate = `${baseName} (${suffix}).md`;
      suffix += 1;
    }
    used.add(candidate.toLowerCase());

    const fullPath = path.join(targetDir, candidate);
    const markdown = `# ${cleanTitle}\n\n${row.content}`;
    fs.writeFileSync(fullPath, markdown, "utf8");

    const relToExports = [...segments, candidate].join("/");
    nextManifest[row.id] = relToExports;
    nextRelSet.add(relToExports.toLowerCase());
    exportedNotes += 1;
  }

  if (cleanStaleManifest) {
    const resolvedRoot = path.resolve(EXPORTS_DIR);
    for (const oldRel of Object.values(prevManifest)) {
      if (typeof oldRel !== "string" || nextRelSet.has(oldRel.toLowerCase())) {
        continue;
      }
      const resolvedOld = path.resolve(resolvedRoot, oldRel);
      if (
        resolvedOld.startsWith(`${resolvedRoot}${path.sep}`) &&
        fs.existsSync(resolvedOld)
      ) {
        try {
          fs.unlinkSync(resolvedOld);
        } catch {
          // Best-effort stale cleanup
        }
      }
    }
    pruneEmptyDirs(EXPORTS_DIR, EXPORTS_DIR);
  }

  db.prepare(
    "INSERT OR REPLACE INTO meta (key, value) VALUES ('export_sync_manifest', ?)"
  ).run(JSON.stringify(nextManifest));

  return {
    exportedNotes,
    exportedFolders: unlockedFolders,
    exportDir: EXPORTS_DIR,
  };
}

export function syncExportsToDisk(): {
  exportedNotes: number;
  exportedFolders: number;
  exportDir: string;
} {
  return writeExportsTree(true);
}

export function maybeAutoSyncExports(): void {
  try {
    if (getAutoSyncExports()) {
      syncExportsToDisk();
    }
  } catch {
    // Auto-sync must not fail SQLite mutations if the export path is temporarily busy
  }
}

export function setAutoSyncExports(enabled: boolean): {
  autoSyncExports: boolean;
  exportedNotes: number;
  exportedFolders: number;
  exportDir: string;
} {
  const db = getDb();
  db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('auto_sync_exports', ?)").run(
    enabled ? "1" : "0"
  );
  if (enabled) {
    const summary = syncExportsToDisk();
    return { autoSyncExports: true, ...summary };
  }
  return {
    autoSyncExports: false,
    exportedNotes: 0,
    exportedFolders: 0,
    exportDir: EXPORTS_DIR,
  };
}

export function exportAllNotesToAppFolder(): {
  exportedNotes: number;
  exportedFolders: number;
  exportDir: string;
} {
  return writeExportsTree(false);
}

const WEEKDAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

function utcTodayKey(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function parseDateKeyToUtcMs(dateKey: string): number {
  const valid = normalizeScheduledDate(dateKey);
  if (!valid) {
    throw new Error("Focus session dateKey must use YYYY-MM-DD format.");
  }
  const [y, m, d] = valid.split("-").map((n) => Number.parseInt(n, 10));
  return Date.UTC(y, m - 1, d);
}

function formatUtcMsToDateKey(ms: number): { dateKey: string; label: string } {
  const dt = new Date(ms);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return {
    dateKey: `${y}-${m}-${d}`,
    label: WEEKDAY_SHORT[dt.getUTCDay()] ?? "Day",
  };
}

export function getFocusStats(todayDateKey?: string): FocusStatsSummary {
  const db = getDb();
  const resolvedToday =
    todayDateKey && todayDateKey.trim().length > 0
      ? normalizeScheduledDate(todayDateKey.trim()) ?? utcTodayKey()
      : utcTodayKey();
  const todayMs = parseDateKeyToUtcMs(resolvedToday);
  const startMs = todayMs - 6 * 86400000;
  const startKey = formatUtcMsToDateKey(startMs).dateKey;

  const bucketRows = db
    .prepare(
      `SELECT date_key, COUNT(*) AS sessions, COALESCE(SUM(duration_minutes), 0) AS minutes
       FROM focus_sessions
       WHERE date_key >= ? AND date_key <= ?
       GROUP BY date_key`
    )
    .all(startKey, resolvedToday) as Array<{
    date_key: string;
    sessions: number;
    minutes: number;
  }>;

  const byDate = new Map<string, { sessions: number; minutes: number }>();
  for (const row of bucketRows) {
    byDate.set(row.date_key, {
      sessions: Number(row.sessions ?? 0),
      minutes: Number(row.minutes ?? 0),
    });
  }

  const last7Days: FocusDayBucket[] = [];
  let weekMinutes = 0;
  for (let offset = 6; offset >= 0; offset -= 1) {
    const { dateKey, label } = formatUtcMsToDateKey(todayMs - offset * 86400000);
    const entry = byDate.get(dateKey) ?? { sessions: 0, minutes: 0 };
    weekMinutes += entry.minutes;
    last7Days.push({
      dateKey,
      label,
      sessions: entry.sessions,
      minutes: entry.minutes,
    });
  }

  const todayEntry = byDate.get(resolvedToday) ?? { sessions: 0, minutes: 0 };

  const activeDateRows = db
    .prepare(
      `SELECT DISTINCT date_key
       FROM focus_sessions
       WHERE date_key <= ?
       ORDER BY date_key DESC
       LIMIT 400`
    )
    .all(resolvedToday) as Array<{ date_key: string }>;
  const activeDates = new Set(activeDateRows.map((r) => r.date_key));

  let streakDays = 0;
  let cursorMs = activeDates.has(resolvedToday)
    ? todayMs
    : todayMs - 86400000;
  while (activeDates.has(formatUtcMsToDateKey(cursorMs).dateKey)) {
    streakDays += 1;
    cursorMs -= 86400000;
  }

  return {
    todaySessions: todayEntry.sessions,
    todayMinutes: todayEntry.minutes,
    weekMinutes,
    streakDays,
    last7Days,
  };
}

export function recordFocusSession(
  dateKey: string,
  durationMinutes: number
): FocusStatsSummary {
  const db = getDb();
  const normalizedDate = normalizeScheduledDate(dateKey);
  if (!normalizedDate) {
    throw new Error("Focus session dateKey is required (YYYY-MM-DD).");
  }
  if (
    !Number.isInteger(durationMinutes) ||
    durationMinutes < 1 ||
    durationMinutes > 240
  ) {
    throw new Error("Duration must be a whole number between 1 and 240 minutes.");
  }

  const id = crypto.randomUUID();
  const completedAt = new Date().toISOString();
  db.prepare(
    "INSERT INTO focus_sessions (id, date_key, duration_minutes, completed_at) VALUES (?, ?, ?, ?)"
  ).run(id, normalizedDate, durationMinutes, completedAt);

  return getFocusStats(normalizedDate);
}
