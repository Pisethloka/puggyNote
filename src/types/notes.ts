export type FolderTabColor = "burgundy" | "slate" | "sage" | "ochre" | "plum";

export type CoverStampId =
  | "coffee"
  | "book"
  | "code"
  | "leaf"
  | "music"
  | "bell"
  | "star"
  | "heart";

export type ThemeId = "light" | "sepia" | "slate" | "dark";

export type LayoutMode = "grid" | "list";

export type EditorFontFamily = "sans" | "serif" | "mono";

export type EditorWidthMode = "page" | "normal" | "wide";

export type EditorPaperStyle = "plain" | "ruled";

export type CalendarTaskCategory = "important" | "personal" | "optional" | "exam";

export type CalendarTaskRecurrence = "none" | "daily" | "weekly" | "monthly";

export interface CalendarTaskItem {
  id: string;
  title: string;
  dueDate: string;
  category: CalendarTaskCategory;
  completed: boolean;
  noteId: string | null;
  recurrence: CalendarTaskRecurrence;
  completedDates: string[];
  createdAt: string;
  updatedAt: string;
}

export interface FolderItem {
  id: string;
  name: string;
  parentId: string | null;
  tabColor: FolderTabColor;
  coverStamp: CoverStampId | null;
  noteCount: number;
  subfolderCount: number;
  isLocked: boolean;
  inheritedLockFolderId: string | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AttachmentItem {
  id: string;
  noteId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  url: string;
  createdAt: string;
}

export interface NoteItem {
  id: string;
  title: string;
  content: string;
  folderId: string | null;
  isFavorite: boolean;
  isPinned: boolean;
  tags: string[];
  scheduledDate: string | null;
  coverStamp: CoverStampId | null;
  isLocked: boolean;
  inheritedLockFolderId: string | null;
  attachmentCount: number;
  attachments: AttachmentItem[];
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NoteTemplateItem {
  id: string;
  name: string;
  content: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  builtIn?: boolean;
}

export interface NoteRevisionItem {
  id: string;
  noteId: string;
  title: string;
  content: string;
  createdAt: string;
}

export interface AutoBackupItem {
  filename: string;
  sizeBytes: number;
  createdAt: string;
}

export interface WorkspaceData {
  folders: FolderItem[];
  notes: NoteItem[];
  trashedFolders: FolderItem[];
  trashedNotes: NoteItem[];
  templates: NoteTemplateItem[];
  calendarTasks: CalendarTaskItem[];
  autoSyncExports: boolean;
  hintsDismissed?: boolean;
  companionProfile?: string | null;
}

export type ViewMode =
  | "browse"
  | "favorites"
  | "recent"
  | "calendar"
  | "trash"
  | "tag"
  | "settings";
export type SortMode = "name" | "updated";

export interface SelectionEntry {
  type: "folder" | "note";
  id: string;
}

export interface FocusDayBucket {
  dateKey: string;
  label: string;
  sessions: number;
  minutes: number;
}

export interface FocusStatsSummary {
  todaySessions: number;
  todayMinutes: number;
  weekMinutes: number;
  streakDays: number;
  last7Days: FocusDayBucket[];
}

export type SelectedItem = SelectionEntry | null;
