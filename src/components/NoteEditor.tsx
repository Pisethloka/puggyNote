"use client";

import {
  Suspense,
  lazy,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  CSSProperties,
  DragEvent,
  PointerEvent as ReactPointerEvent,
  ReactNode,
} from "react";
import type {
  AttachmentItem,
  CalendarTaskCategory,
  CalendarTaskItem,
  CalendarTaskRecurrence,
  EditorFontFamily,
  EditorPaperStyle,
  EditorWidthMode,
  FolderItem,
  NoteItem,
  NoteRevisionItem,
  ThemeId,
} from "@/types/notes";
import { extractDatedChecklistTasks } from "@/lib/inline-tasks";
import {
  ATTACHMENT_ACCEPT_ATTR,
  MAX_ATTACHMENT_BYTES,
  formatFileSize,
  getFileBadgeLabel,
  isImageMime,
  isPdfAttachment,
  resolveAllowedAttachment,
} from "@/lib/attachments";
import {
  detectActiveWikiTrigger,
  findBacklinks,
  resolveWikiLinkNote,
} from "@/lib/wiki-links";
import { extractFlashcards } from "@/lib/flashcards";
import { getLoadedKatex, loadKatex } from "@/lib/math-render";
import { openExternalUrl } from "@/lib/external-links";
import { renderStaticNoteHtml } from "@/lib/static-markdown-render";
import { FlashcardStudyModal } from "@/components/FlashcardStudyModal";
import {
  computeEditorStats,
  extractOutline,
  normalizeTag,
} from "@/lib/markdown";
import { spawnClickRipple } from "@/lib/motion";
import {
  loadDesktopPrefs,
  PREFS_CHANGED_EVENT,
  saveDesktopPrefs,
  type DesktopUserPreferences,
} from "@/lib/user-preferences";
import { FolderIcon } from "@/components/icons/FolderIcon";
import { NoteIcon } from "@/components/icons/NoteIcon";
import type { RichDocumentHandle } from "@/components/RichDocumentEditor";
import { isPenNoteContent, parsePenNotePreview } from "@/lib/pen-preview";
import {
  AlertGlyph,
  AllNotesGlyph,
  ArrowLeftGlyph,
  ChevronDownGlyph,
  CloseGlyph,
  DownloadGlyph,
  ExternalLinkGlyph,
  FileDocGlyph,
  FlashcardsGlyph,
  FolderMoveGlyph,
  HistoryGlyph,
  KeyboardGlyph,
  LinkGlyph,
  LockGlyph,
  MoreHorizontalGlyph,
  OutlineGlyph,
  PaperclipGlyph,
  PinGlyph,
  PrintGlyph,
  SearchGlyph,
  SourceCodeGlyph,
  SplitPaneGlyph,
  StarGlyph,
  SyncGlyph,
  TagGlyph,
  TemplateGlyph,
  TrashGlyph,
  TypeGlyph,
  UnlockGlyph,
} from "@/components/icons/UiGlyphs";

interface NoteEditorProps {
  note: NoteItem;
  folders: FolderItem[];
  allNotes: NoteItem[];
  unlockedFolderIds: Set<string>;
  unlockedNoteIds: Set<string>;
  autoSyncExports: boolean;
  onToggleAutoSync: (next: boolean) => Promise<void>;
  onOpenNoteById: (noteId: string) => void;
  onCreateLinkedNote: (title: string) => Promise<void>;
  onNoteLockAction: (
    note: NoteItem,
    action: "set" | "unlock" | "lock-now" | "change" | "remove"
  ) => void;
  onBack: () => void;
  onSaveNote: (
    noteId: string,
    updates: {
      title?: string;
      content?: string;
      isFavorite?: boolean;
      isPinned?: boolean;
      tags?: string[];
    }
  ) => Promise<void>;
  onUploadAttachment: (
    noteId: string,
    file: File,
    dimensions: { width: number | null; height: number | null }
  ) => Promise<AttachmentItem>;
  onDeleteAttachment: (noteId: string, attachmentId: string) => Promise<void>;
  onMoveNote: (note: NoteItem) => void;
  onDeleteNote: (note: NoteItem) => void;
  onSaveAsTemplate: (
    name: string,
    content: string,
    tags: string[]
  ) => Promise<void>;
  onNoteRestored: (restored: NoteItem) => void;
  sidebarToggle?: ReactNode;
  theme?: ThemeId;
  onChangeTheme?: (theme: ThemeId) => void;
  onOpenShortcuts?: () => void;
  onFlashcardDeckComplete?: (cardCount: number) => void;
  calendarTasks?: CalendarTaskItem[];
  onCreateCalendarTask?: (input: {
    title: string;
    dueDate: string;
    category: CalendarTaskCategory;
    noteId?: string | null;
    recurrence?: CalendarTaskRecurrence;
  }) => Promise<void>;
}

type SaveState = "saved" | "saving" | "unsaved" | "error";

const EDITOR_THEMES: Array<{ id: ThemeId; label: string }> = [
  { id: "light", label: "Light" },
  { id: "sepia", label: "Warm Paper" },
  { id: "slate", label: "Slate" },
  { id: "dark", label: "Dark" },
];

const ZOOM_STORAGE_KEY = "personal-notes-editor-zoom";
const FONT_STORAGE_KEY = "personal-notes-editor-font";
const WIDTH_STORAGE_KEY = "personal-notes-editor-width";
const PAPER_STORAGE_KEY = "personal-notes-editor-paper";
const MIN_CONTENT_ZOOM = 0.6;
const MAX_CONTENT_ZOOM = 2.2;
const KEYBOARD_ZOOM_STEP = 0.1;
const BASE_EDITOR_FONT_PX = 15;

function clampZoom(value: number): number {
  return Math.min(MAX_CONTENT_ZOOM, Math.max(MIN_CONTENT_ZOOM, value));
}

function readInitialZoom(): number {
  if (typeof window === "undefined") return 1;
  try {
    const raw = window.localStorage.getItem(ZOOM_STORAGE_KEY);
    if (!raw) return 1;
    const parsed = Number.parseFloat(raw);
    if (!Number.isFinite(parsed)) return 1;
    return clampZoom(parsed);
  } catch {
    return 1;
  }
}

function readInitialFont(): EditorFontFamily {
  if (typeof window === "undefined") return "sans";
  try {
    const raw = window.localStorage.getItem(FONT_STORAGE_KEY);
    return raw === "serif" || raw === "mono" ? raw : "sans";
  } catch {
    return "sans";
  }
}

function readInitialWidth(): EditorWidthMode {
  if (typeof window === "undefined") return "normal";
  try {
    const raw = window.localStorage.getItem(WIDTH_STORAGE_KEY);
    if (raw === "wide" || raw === "page" || raw === "normal") return raw;
    return "normal";
  } catch {
    return "normal";
  }
}

function readInitialPaper(): EditorPaperStyle {
  if (typeof window === "undefined") return "plain";
  try {
    const raw = window.localStorage.getItem(PAPER_STORAGE_KEY);
    if (raw === "ruled" || raw === "plain") return raw;
    return "plain";
  } catch {
    return "plain";
  }
}

function computePlainMatches(
  text: string,
  query: string
): Array<{ start: number; end: number }> {
  const q = query.trim();
  if (!q) return [];
  const lowerText = text.toLowerCase();
  const lowerQuery = q.toLowerCase();
  const matches: Array<{ start: number; end: number }> = [];
  let cursor = 0;
  while (cursor <= lowerText.length - lowerQuery.length) {
    const idx = lowerText.indexOf(lowerQuery, cursor);
    if (idx === -1) break;
    matches.push({ start: idx, end: idx + lowerQuery.length });
    cursor = idx + Math.max(1, lowerQuery.length);
  }
  return matches;
}

function removeMarkdownAttachmentReferences(markdown: string, url: string): string {
  const escaped = url.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`!?\\[[^\\]]*\\]\\(${escaped}(?:\\s+"[^"]*")?\\)`, "g");
  return markdown.replace(pattern, "").replace(/\n{3,}/g, "\n\n").trim();
}

function readImageDimensions(
  file: File
): Promise<{ width: number | null; height: number | null }> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const width = img.naturalWidth || null;
      const height = img.naturalHeight || null;
      URL.revokeObjectURL(objectUrl);
      resolve({ width, height });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve({ width: null, height: null });
    };
    img.src = objectUrl;
  });
}

const MAX_IMAGE_UPLOAD_EDGE = 1920;
const OPTIMIZE_IMAGE_MIN_BYTES = 160 * 1024;

function replaceExtensionWithWebp(name: string): string {
  const clean = name.trim() || "image";
  const dotIdx = clean.lastIndexOf(".");
  const base = dotIdx > 0 ? clean.slice(0, dotIdx) : clean;
  return `${base}.webp`;
}

async function prepareImageUpload(
  file: File
): Promise<{ file: File; width: number | null; height: number | null }> {
  const { width, height } = await readImageDimensions(file);
  const lowerType = file.type.toLowerCase();
  const compressible =
    lowerType === "image/png" ||
    lowerType === "image/jpeg" ||
    lowerType === "image/jpg" ||
    lowerType === "image/bmp";
  if (!compressible || !width || !height) {
    return { file, width, height };
  }

  const maxEdge = Math.max(width, height);
  const needsResize = maxEdge > MAX_IMAGE_UPLOAD_EDGE;
  const needsCompress = file.size > OPTIMIZE_IMAGE_MIN_BYTES || needsResize;
  if (!needsCompress) {
    return { file, width, height };
  }

  const scale = needsResize ? MAX_IMAGE_UPLOAD_EDGE / maxEdge : 1;
  const targetW = Math.max(1, Math.round(width * scale));
  const targetH = Math.max(1, Math.round(height * scale));
  const objectUrl = URL.createObjectURL(file);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("decode failed"));
      el.src = objectUrl;
    });
    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return { file, width, height };
    }
    ctx.drawImage(img, 0, 0, targetW, targetH);
    const webpBlob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((blob) => resolve(blob), "image/webp", 0.85);
    });
    if (webpBlob && (webpBlob.size < file.size || needsResize)) {
      const nextFile = new File([webpBlob], replaceExtensionWithWebp(file.name), {
        type: "image/webp",
        lastModified: file.lastModified,
      });
      return { file: nextFile, width: targetW, height: targetH };
    }
    return { file, width, height };
  } catch {
    return { file, width, height };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

const LazyRichDocumentEditor = lazy(() =>
  import("@/components/RichDocumentEditor").then((m) => ({
    default: m.RichDocumentEditor,
  }))
);

function NoteEditorInner({
  note,
  folders,
  allNotes,
  unlockedFolderIds,
  unlockedNoteIds,
  autoSyncExports,
  onToggleAutoSync,
  onOpenNoteById,
  onCreateLinkedNote,
  onNoteLockAction,
  onBack,
  onSaveNote,
  onUploadAttachment,
  onDeleteAttachment,
  onMoveNote,
  onDeleteNote,
  onSaveAsTemplate,
  onNoteRestored,
  sidebarToggle,
  theme,
  onChangeTheme,
  onOpenShortcuts,
  onFlashcardDeckComplete,
  calendarTasks = [],
  onCreateCalendarTask,
}: NoteEditorProps) {
  const [title, setTitle] = useState(note.title);
  const [content, setContent] = useState(note.content);
  const isPenNote = useMemo(() => isPenNoteContent(note.content), [note.content]);
  const penPreviewDoc = useMemo(
    () => (isPenNote ? parsePenNotePreview(note.content) : null),
    [isPenNote, note.content]
  );
  const isPenNoteRef = useRef(isPenNote);
  const [failedSlideIds, setFailedSlideIds] = useState<Set<string>>(() => new Set());
  const [rawMarkdownMode, setRawMarkdownMode] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [fileDragOver, setFileDragOver] = useState(false);
  const [displayMenuOpen, setDisplayMenuOpen] = useState(false);
  const [contentZoom, setContentZoom] = useState<number>(() => readInitialZoom());
  const [fontFamily, setFontFamily] = useState<EditorFontFamily>(() =>
    readInitialFont()
  );
  const [widthMode, setWidthMode] = useState<EditorWidthMode>(() =>
    readInitialWidth()
  );
  const [paperStyle, setPaperStyle] = useState<EditorPaperStyle>(() =>
    readInitialPaper()
  );
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [replaceOpen, setReplaceOpen] = useState(false);
  const [findQuery, setFindQuery] = useState("");
  const [replaceQuery, setReplaceQuery] = useState("");
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const [docFindMatchCount, setDocFindMatchCount] = useState(0);
  const [tagInput, setTagInput] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [revisions, setRevisions] = useState<NoteRevisionItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [restoringRevId, setRestoringRevId] = useState<string | null>(null);
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [templateNameInput, setTemplateNameInput] = useState(note.title);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [templateError, setTemplateError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportFeedback, setExportFeedback] = useState(false);
  const [exportStatusLabel, setExportStatusLabel] = useState<string | null>(null);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [compactNoteMenuOpen, setCompactNoteMenuOpen] = useState(false);
  const [lightboxAttachment, setLightboxAttachment] = useState<AttachmentItem | null>(
    null
  );
  const [pdfPreviewAttachment, setPdfPreviewAttachment] =
    useState<AttachmentItem | null>(null);
  const [pdfSplitPercent, setPdfSplitPercent] = useState(46);
  const [splitNoteId, setSplitNoteId] = useState<string | null>(null);
  const [splitPickerOpen, setSplitPickerOpen] = useState(false);
  const [splitFilterQuery, setSplitFilterQuery] = useState("");
  const [flashcardsOpen, setFlashcardsOpen] = useState(false);
  const [katexVersion, setKatexVersion] = useState(0);
  const pdfSplitContainerRef = useRef<HTMLDivElement>(null);
  const pdfSplitDragRef = useRef(false);
  const splitPickerRef = useRef<HTMLDivElement>(null);
  const splitTriggerRef = useRef<HTMLButtonElement>(null);
  const splitFilterInputRef = useRef<HTMLInputElement>(null);
  const splitCloseButtonRef = useRef<HTMLButtonElement>(null);
  const [wikiTrigger, setWikiTrigger] = useState<{
    start: number;
    query: string;
  } | null>(null);
  const [wikiIndex, setWikiIndex] = useState(0);
  const [backlinksOpen, setBacklinksOpen] = useState(false);
  const [togglingAutoSync, setTogglingAutoSync] = useState(false);
  const [desktopPrefs, setDesktopPrefs] = useState<DesktopUserPreferences>(() =>
    loadDesktopPrefs()
  );

  useEffect(() => {
    const sync = () => {
      const next = loadDesktopPrefs();
      setDesktopPrefs(next);
      setFontFamily(next.editorFont);
      setWidthMode(next.editorWidth);
      setPaperStyle(next.editorPaper);
      setContentZoom(next.editorZoom / 100);
    };
    window.addEventListener(PREFS_CHANGED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(PREFS_CHANGED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const titleRef = useRef(title);
  const contentRef = useRef(content);
  const contentZoomRef = useRef(contentZoom);
  const onSaveNoteRef = useRef(onSaveNote);
  const noteIdRef = useRef(note.id);
  const lastSavedRef = useRef({ title: note.title, content: note.content });
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveSeqRef = useRef(0);
  const isFlushingRef = useRef(false);
  const skipScheduleDuringFlushRef = useRef(false);
  const mountedRef = useRef(true);
  const editorRootRef = useRef<HTMLDivElement>(null);
  const richEditorRef = useRef<RichDocumentHandle>(null);
  const rawTextareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const displayMenuRef = useRef<HTMLDivElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const exportTriggerRef = useRef<HTMLButtonElement>(null);
  const exportFeedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const compactNoteMenuRef = useRef<HTMLDivElement>(null);
  const compactNoteTriggerRef = useRef<HTMLButtonElement>(null);
  const findInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const pdfCloseButtonRef = useRef<HTMLButtonElement>(null);
  const pdfReturnFocusRef = useRef<HTMLElement | null>(null);
  const pdfUserInteractingRef = useRef(false);
  const pdfIframeRef = useRef<HTMLIFrameElement>(null);
  const touchPinchRef = useRef<{ startDistance: number; startZoom: number } | null>(
    null
  );
  const gesturePinchRef = useRef<{ startZoom: number } | null>(null);

  const rawFindMatches = useMemo(
    () => (rawMarkdownMode ? computePlainMatches(content, findQuery) : []),
    [content, findQuery, rawMarkdownMode]
  );
  const totalMatches = rawMarkdownMode
    ? rawFindMatches.length
    : docFindMatchCount;
  const safeActiveMatchIdx =
    totalMatches === 0 ? 0 : activeMatchIdx % totalMatches;
  const outline = useMemo(
    () => (outlineOpen ? extractOutline(content) : []),
    [content, outlineOpen]
  );
  const stats = useMemo(() => computeEditorStats(content), [content]);

  const folderNameMap = useMemo(
    () => new Map(folders.map((f) => [f.id, f.name])),
    [folders]
  );

  const imageAttachments = useMemo(
    () => note.attachments.filter((att) => isImageMime(att.mimeType)),
    [note.attachments]
  );

  const fileAttachments = useMemo(
    () => note.attachments.filter((att) => !isImageMime(att.mimeType)),
    [note.attachments]
  );

  const wikiCandidates = useMemo(() => {
    if (!wikiTrigger || !rawMarkdownMode) return [];
    const q = wikiTrigger.query.trim().toLowerCase();
    return allNotes
      .filter(
        (n) =>
          !n.deletedAt &&
          n.id !== note.id &&
          (!q || n.title.toLowerCase().includes(q))
      )
      .slice(0, 7);
  }, [allNotes, note.id, rawMarkdownMode, wikiTrigger]);

  const backlinks = useMemo(
    () =>
      findBacklinks(
        { id: note.id, title: note.title } as NoteItem,
        allNotes,
        folders,
        (candidate) => {
          if (candidate.isLocked && !unlockedNoteIds.has(candidate.id)) return true;
          if (candidate.folderId) {
            const parent = folders.find((f) => f.id === candidate.folderId);
            if (parent?.isLocked && !unlockedFolderIds.has(parent.id)) return true;
          }
          return false;
        }
      ),
    [allNotes, folders, note.id, note.title, unlockedFolderIds, unlockedNoteIds]
  );

  const applyContentZoom = useCallback((nextValue: number) => {
    const rounded = Number(clampZoom(nextValue).toFixed(2));
    contentZoomRef.current = rounded;
    setContentZoom(rounded);
    saveDesktopPrefs({ editorZoom: Math.round(rounded * 100) });
  }, []);

  const stepContentZoom = useCallback(
    (delta: number) => {
      applyContentZoom(contentZoomRef.current + delta);
    },
    [applyContentZoom]
  );

  useEffect(() => {
    saveDesktopPrefs({ editorFont: fontFamily });
  }, [fontFamily]);

  useEffect(() => {
    saveDesktopPrefs({ editorWidth: widthMode });
  }, [widthMode]);

  useEffect(() => {
    saveDesktopPrefs({ editorPaper: paperStyle });
  }, [paperStyle]);

  useEffect(() => {
    contentZoomRef.current = contentZoom;
  }, [contentZoom]);

  useEffect(() => {
    noteIdRef.current = note.id;
    onSaveNoteRef.current = onSaveNote;
  }, [note.id, onSaveNote]);

  useEffect(() => {
    titleRef.current = title;
  }, [title]);

  useEffect(() => {
    contentRef.current = content;
  }, [content]);

  useEffect(() => {
    isPenNoteRef.current = isPenNote;
    if (isPenNote) {
      contentRef.current = note.content;
      lastSavedRef.current.content = note.content;
    }
  }, [isPenNote, note.content]);

  const flushSave = useCallback(async () => {
    if (!isPenNote && !rawMarkdownMode && richEditorRef.current) {
      skipScheduleDuringFlushRef.current = true;
      try {
        contentRef.current = richEditorRef.current.flushMarkdown();
      } finally {
        skipScheduleDuringFlushRef.current = false;
      }
    }
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    const nextTitle = titleRef.current.trim() || "Untitled Note";
    const nextContent = isPenNote ? lastSavedRef.current.content : contentRef.current;

    if (
      nextTitle === lastSavedRef.current.title &&
      nextContent === lastSavedRef.current.content
    ) {
      if (!isFlushingRef.current) {
        setSaveState("saved");
      }
      return;
    }

    const seq = ++saveSeqRef.current;
    isFlushingRef.current = true;
    setSaveState("saving");
    setSaveError(null);
    try {
      const payload = isPenNote
        ? { title: nextTitle }
        : { title: nextTitle, content: nextContent };
      await onSaveNote(note.id, payload);
      if (seq === saveSeqRef.current) {
        lastSavedRef.current = { title: nextTitle, content: nextContent };
        if (mountedRef.current) {
          const latestTitle = titleRef.current.trim() || "Untitled Note";
          const latestContent = isPenNote ? lastSavedRef.current.content : contentRef.current;
          if (latestTitle === nextTitle && latestContent === nextContent) {
            setSaveState("saved");
          } else {
            setSaveState("unsaved");
          }
        }
      }
    } catch (err) {
      if (seq === saveSeqRef.current && mountedRef.current) {
        setSaveState("error");
        setSaveError(err instanceof Error ? err.message : "Could not save changes.");
      }
    } finally {
      if (seq === saveSeqRef.current) {
        isFlushingRef.current = false;
      }
    }
  }, [isPenNote, note.id, onSaveNote, rawMarkdownMode]);

  const scheduleSave = useCallback(() => {
    if (skipScheduleDuringFlushRef.current) return;
    setSaveState("unsaved");
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    timerRef.current = setTimeout(() => {
      void flushSave();
    }, 500);
  }, [flushSave]);

  useEffect(() => {
    mountedRef.current = true;
    const handleBeforeUnload = () => {
      if (!isPenNoteRef.current && richEditorRef.current) {
        skipScheduleDuringFlushRef.current = true;
        try {
          contentRef.current = richEditorRef.current.flushMarkdown();
        } finally {
          skipScheduleDuringFlushRef.current = false;
        }
      }
      const nextTitle = titleRef.current.trim() || "Untitled Note";
      const nextContent = isPenNoteRef.current ? lastSavedRef.current.content : contentRef.current;
      if (
        nextTitle !== lastSavedRef.current.title ||
        nextContent !== lastSavedRef.current.content
      ) {
        const body = isPenNoteRef.current
          ? { title: nextTitle }
          : { title: nextTitle, content: nextContent };
        try {
          void fetch(`/api/notes/${encodeURIComponent(noteIdRef.current)}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
            keepalive: true,
          });
        } catch {
          // Best-effort unload save
        }
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      mountedRef.current = false;
      window.removeEventListener("beforeunload", handleBeforeUnload);
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (exportFeedbackTimerRef.current) {
        clearTimeout(exportFeedbackTimerRef.current);
        exportFeedbackTimerRef.current = null;
      }
      const nextTitle = titleRef.current.trim() || "Untitled Note";
      const nextContent = isPenNoteRef.current ? lastSavedRef.current.content : contentRef.current;
      if (
        nextTitle !== lastSavedRef.current.title ||
        nextContent !== lastSavedRef.current.content
      ) {
        lastSavedRef.current = { title: nextTitle, content: nextContent };
        void onSaveNoteRef.current(
          noteIdRef.current,
          isPenNoteRef.current
            ? { title: nextTitle }
            : { title: nextTitle, content: nextContent }
        );
      }
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (flashcardsOpen || historyOpen || templateModalOpen || lightboxAttachment) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const lower = e.key.toLowerCase();
        if (lower === "s" && !e.shiftKey) {
          e.preventDefault();
          void flushSave();
          return;
        }
        if (lower === "f" && !e.shiftKey) {
          e.preventDefault();
          const selected = window.getSelection()?.toString().trim() || "";
          if (selected && !selected.includes("\n") && selected.length <= 80) {
            setFindQuery(selected);
            setActiveMatchIdx(0);
          }
          setFindOpen(true);
          requestAnimationFrame(() => {
            findInputRef.current?.focus({ preventScroll: true });
            findInputRef.current?.select();
          });
          return;
        }
        if (lower === "h" && !e.shiftKey) {
          e.preventDefault();
          setFindOpen(true);
          setReplaceOpen(true);
          requestAnimationFrame(() => {
            if (findQuery.trim()) {
              replaceInputRef.current?.focus({ preventScroll: true });
            } else {
              findInputRef.current?.focus({ preventScroll: true });
            }
          });
          return;
        }
        if (
          e.key === "+" ||
          e.key === "=" ||
          e.code === "Equal" ||
          e.code === "NumpadAdd"
        ) {
          e.preventDefault();
          stepContentZoom(KEYBOARD_ZOOM_STEP);
          return;
        }
        if (
          e.key === "-" ||
          e.key === "_" ||
          e.code === "Minus" ||
          e.code === "NumpadSubtract"
        ) {
          e.preventDefault();
          stepContentZoom(-KEYBOARD_ZOOM_STEP);
          return;
        }
        if (
          e.key === "0" ||
          e.code === "Digit0" ||
          e.code === "Numpad0"
        ) {
          e.preventDefault();
          applyContentZoom(1);
          return;
        }
      }
    };
    const handleBubbleEscape = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (flashcardsOpen) {
        e.preventDefault();
        setFlashcardsOpen(false);
      } else if (pdfPreviewAttachment) {
        e.preventDefault();
        setPdfPreviewAttachment(null);
      } else if (splitPickerOpen) {
        e.preventDefault();
        setSplitPickerOpen(false);
        splitTriggerRef.current?.focus();
      } else if (splitNoteId) {
        e.preventDefault();
        setSplitNoteId(null);
        splitTriggerRef.current?.focus();
      } else if (lightboxAttachment) {
        e.preventDefault();
        setLightboxAttachment(null);
      } else if (wikiTrigger) {
        e.preventDefault();
        setWikiTrigger(null);
      } else if (historyOpen) {
        e.preventDefault();
        setHistoryOpen(false);
      } else if (templateModalOpen) {
        e.preventDefault();
        setTemplateModalOpen(false);
      } else if (displayMenuOpen) {
        e.preventDefault();
        setDisplayMenuOpen(false);
      } else if (compactNoteMenuOpen) {
        e.preventDefault();
        setCompactNoteMenuOpen(false);
        compactNoteTriggerRef.current?.focus();
      } else if (exportMenuOpen) {
        e.preventDefault();
        setExportMenuOpen(false);
        exportTriggerRef.current?.focus();
      } else if (findOpen) {
        e.preventDefault();
        setFindOpen(false);
        if (rawMarkdownMode) rawTextareaRef.current?.focus();
        else richEditorRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("keydown", handleBubbleEscape);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("keydown", handleBubbleEscape);
    };
  }, [
    applyContentZoom,
    compactNoteMenuOpen,
    displayMenuOpen,
    exportMenuOpen,
    findOpen,
    findQuery,
    flashcardsOpen,
    flushSave,
    historyOpen,
    lightboxAttachment,
    pdfPreviewAttachment,
    rawMarkdownMode,
    splitNoteId,
    splitPickerOpen,
    stepContentZoom,
    templateModalOpen,
    wikiTrigger,
  ]);

  const activePdfId = pdfPreviewAttachment?.id ?? null;
  useEffect(() => {
    if (activePdfId) {
      pdfUserInteractingRef.current = false;
      const openedAt = Date.now();
      const active = document.activeElement as HTMLElement | null;
      if (active && !active.closest('[aria-label^="PDF preview drawer"]')) {
        pdfReturnFocusRef.current = active;
      }
      requestAnimationFrame(() => {
        pdfCloseButtonRef.current?.focus({ preventScroll: true });
      });

      const reclaimIfStolen = () => {
        if (
          !pdfUserInteractingRef.current &&
          Date.now() - openedAt < 2500 &&
          document.activeElement === pdfIframeRef.current
        ) {
          window.focus();
          pdfCloseButtonRef.current?.focus({ preventScroll: true });
        }
      };

      const onWindowBlur = () => {
        window.setTimeout(reclaimIfStolen, 0);
      };
      window.addEventListener("blur", onWindowBlur);
      const stopGuardTimer = window.setTimeout(() => {
        window.removeEventListener("blur", onWindowBlur);
      }, 2500);

      return () => {
        window.clearTimeout(stopGuardTimer);
        window.removeEventListener("blur", onWindowBlur);
      };
    }
    const prev = pdfReturnFocusRef.current;
    pdfReturnFocusRef.current = null;
    if (prev && prev.isConnected) {
      requestAnimationFrame(() => {
        prev.focus();
      });
    }
  }, [activePdfId]);

  useEffect(() => {
    const root = editorRootRef.current;
    if (!root) return;

    const getTouchDistance = (t1: Touch, t2: Touch) =>
      Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

    const handleWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      if (e.deltaY === 0) return;
      const clampedDelta = Math.max(-35, Math.min(35, e.deltaY));
      const factor = Math.exp(-clampedDelta * 0.0035);
      applyContentZoom(contentZoomRef.current * factor);
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        const dist = getTouchDistance(e.touches[0], e.touches[1]);
        if (dist > 0) {
          touchPinchRef.current = {
            startDistance: dist,
            startZoom: contentZoomRef.current,
          };
        }
      } else {
        touchPinchRef.current = null;
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && touchPinchRef.current) {
        e.preventDefault();
        const dist = getTouchDistance(e.touches[0], e.touches[1]);
        if (dist > 0) {
          const ratio = dist / touchPinchRef.current.startDistance;
          applyContentZoom(touchPinchRef.current.startZoom * ratio);
        }
      }
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        touchPinchRef.current = null;
      }
    };

    const handleGestureStart = (e: Event) => {
      e.preventDefault();
      gesturePinchRef.current = { startZoom: contentZoomRef.current };
    };

    const handleGestureChange = (e: Event) => {
      e.preventDefault();
      const scale = (e as Event & { scale?: number }).scale;
      if (
        gesturePinchRef.current &&
        typeof scale === "number" &&
        Number.isFinite(scale) &&
        scale > 0
      ) {
        applyContentZoom(gesturePinchRef.current.startZoom * scale);
      }
    };

    const handleGestureEnd = () => {
      gesturePinchRef.current = null;
    };

    root.addEventListener("wheel", handleWheel, { passive: false });
    root.addEventListener("touchstart", handleTouchStart, { passive: true });
    root.addEventListener("touchmove", handleTouchMove, { passive: false });
    root.addEventListener("touchend", handleTouchEnd, { passive: true });
    root.addEventListener("touchcancel", handleTouchEnd, { passive: true });
    root.addEventListener("gesturestart", handleGestureStart);
    root.addEventListener("gesturechange", handleGestureChange);
    root.addEventListener("gestureend", handleGestureEnd);

    return () => {
      root.removeEventListener("wheel", handleWheel);
      root.removeEventListener("touchstart", handleTouchStart);
      root.removeEventListener("touchmove", handleTouchMove);
      root.removeEventListener("touchend", handleTouchEnd);
      root.removeEventListener("touchcancel", handleTouchEnd);
      root.removeEventListener("gesturestart", handleGestureStart);
      root.removeEventListener("gesturechange", handleGestureChange);
      root.removeEventListener("gestureend", handleGestureEnd);
    };
  }, [applyContentZoom]);

  useEffect(() => {
    if (!displayMenuOpen && !exportMenuOpen && !compactNoteMenuOpen && !splitPickerOpen) {
      return;
    }
    const handlePointer = (e: PointerEvent) => {
      if (
        displayMenuOpen &&
        displayMenuRef.current &&
        !displayMenuRef.current.contains(e.target as Node)
      ) {
        setDisplayMenuOpen(false);
      }
      if (
        exportMenuOpen &&
        exportMenuRef.current &&
        !exportMenuRef.current.contains(e.target as Node)
      ) {
        setExportMenuOpen(false);
      }
      if (
        compactNoteMenuOpen &&
        compactNoteMenuRef.current &&
        !compactNoteMenuRef.current.contains(e.target as Node)
      ) {
        setCompactNoteMenuOpen(false);
      }
      if (
        splitPickerOpen &&
        splitPickerRef.current &&
        !splitPickerRef.current.contains(e.target as Node)
      ) {
        setSplitPickerOpen(false);
      }
    };
    window.addEventListener("pointerdown", handlePointer);
    return () => window.removeEventListener("pointerdown", handlePointer);
  }, [compactNoteMenuOpen, displayMenuOpen, exportMenuOpen, splitPickerOpen]);

  const handleFindMetrics = useCallback((matchCount: number, activeIndex: number) => {
    setDocFindMatchCount(matchCount);
    setActiveMatchIdx(activeIndex);
  }, []);

  const handleDocumentMarkdownChange = useCallback(
    (nextMd: string) => {
      contentRef.current = nextMd;
      setContent(nextMd);
      scheduleSave();
    },
    [scheduleSave]
  );

  const handleOpenWikiLink = useCallback(
    (targetTitle: string) => {
      void flushSave();
      const resolved = resolveWikiLinkNote(targetTitle, allNotes);
      if (resolved) {
        onOpenNoteById(resolved.id);
      } else {
        void onCreateLinkedNote(targetTitle);
      }
    },
    [allNotes, flushSave, onCreateLinkedNote, onOpenNoteById]
  );

  const handleOpenAttachmentUrl = useCallback(
    (url: string, filename: string) => {
      const att = note.attachments.find((a) => a.url === url);
      if (att && isPdfAttachment(att)) {
        setPdfPreviewAttachment(att);
        return;
      }
      const link = document.createElement("a");
      link.href = `${url}?download=1`;
      link.download = att?.filename || filename || "attachment";
      document.body.appendChild(link);
      link.click();
      link.remove();
    },
    [note.attachments]
  );

  const handleOpenImageLightbox = useCallback(
    (url: string, alt: string) => {
      const att = note.attachments.find((a) => a.url === url);
      setLightboxAttachment(
        att ?? {
          id: url,
          noteId: note.id,
          filename: alt || "image",
          mimeType: "image/png",
          sizeBytes: 0,
          width: 800,
          height: 600,
          url,
          createdAt: note.updatedAt,
        }
      );
    },
    [note.attachments, note.id, note.updatedAt]
  );

  function insertRawWikiLinkCandidate(targetNote: NoteItem) {
    const ta = rawTextareaRef.current;
    if (!ta || !wikiTrigger) return;
    const caretEnd = ta.selectionStart;
    const nextText =
      contentRef.current.slice(0, wikiTrigger.start) +
      `[[${targetNote.title}]] ` +
      contentRef.current.slice(caretEnd);
    const nextCaret = wikiTrigger.start + targetNote.title.length + 5;
    setContent(nextText);
    contentRef.current = nextText;
    setWikiTrigger(null);
    scheduleSave();
    requestAnimationFrame(() => {
      rawTextareaRef.current?.focus();
      rawTextareaRef.current?.setSelectionRange(nextCaret, nextCaret);
    });
  }

  function jumpToMatch(index: number) {
    if (!rawMarkdownMode) {
      richEditorRef.current?.jumpToMatch(index);
      return;
    }
    if (rawFindMatches.length === 0) return;
    const normalized =
      ((index % rawFindMatches.length) + rawFindMatches.length) %
      rawFindMatches.length;
    setActiveMatchIdx(normalized);
    const match = rawFindMatches[normalized];
    const ta = rawTextareaRef.current;
    if (ta) {
      const prevFocused = document.activeElement as HTMLElement | null;
      const keepFocusInFindBar =
        prevFocused === findInputRef.current ||
        prevFocused === replaceInputRef.current;
      ta.setSelectionRange(match.start, match.end);
      const lineBefore = ta.value.slice(0, match.start).split("\n").length;
      const lineHeight = Number.parseFloat(getComputedStyle(ta).lineHeight) || 24;
      ta.scrollTop = Math.max(0, (lineBefore - 3) * lineHeight);
      if (keepFocusInFindBar && prevFocused) {
        prevFocused.focus({ preventScroll: true });
      } else {
        ta.focus({ preventScroll: true });
      }
    }
  }

  function replaceCurrentMatch() {
    if (!rawMarkdownMode) {
      richEditorRef.current?.replaceCurrentMatch(replaceQuery);
      return;
    }
    if (rawFindMatches.length === 0) return;
    const target = rawFindMatches[safeActiveMatchIdx] ?? rawFindMatches[0];
    const next =
      contentRef.current.slice(0, target.start) +
      replaceQuery +
      contentRef.current.slice(target.end);
    setContent(next);
    contentRef.current = next;
    scheduleSave();
  }

  function replaceAllMatches() {
    if (!rawMarkdownMode) {
      richEditorRef.current?.replaceAllMatches(replaceQuery);
      return;
    }
    const q = findQuery.trim();
    if (!q || rawFindMatches.length === 0) return;
    let out = "";
    let cursor = 0;
    for (const m of rawFindMatches) {
      out += contentRef.current.slice(cursor, m.start) + replaceQuery;
      cursor = m.end;
    }
    out += contentRef.current.slice(cursor);
    setContent(out);
    contentRef.current = out;
    setActiveMatchIdx(0);
    scheduleSave();
  }

  function jumpToHeading(index: number, charOffset: number) {
    if (!rawMarkdownMode) {
      richEditorRef.current?.scrollToHeading(index);
      return;
    }
    const ta = rawTextareaRef.current;
    if (ta) {
      ta.focus();
      ta.setSelectionRange(charOffset, charOffset);
    }
  }

  async function handleAddTag(rawTag: string) {
    const clean = normalizeTag(rawTag);
    setTagInput("");
    if (!clean || note.tags.includes(clean)) return;
    await onSaveNote(note.id, { tags: [...note.tags, clean] });
  }

  async function handleRemoveTag(targetTag: string) {
    const next = note.tags.filter((t) => t !== targetTag);
    await onSaveNote(note.id, { tags: next });
  }

  async function openHistoryModal() {
    await flushSave();
    setHistoryOpen(true);
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const res = await fetch(`/api/notes/${note.id}/revisions`, {
        cache: "no-store",
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(payload.error || "Could not load version history.");
      }
      setRevisions((payload.revisions as NoteRevisionItem[]) ?? []);
    } catch (err) {
      setHistoryError(
        err instanceof Error ? err.message : "Could not load version history."
      );
    } finally {
      setHistoryLoading(false);
    }
  }

  async function handleCreateSnapshot() {
    await flushSave();
    setHistoryError(null);
    try {
      const res = await fetch(`/api/notes/${note.id}/revisions`, {
        method: "POST",
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(payload.error || "Could not save snapshot.");
      }
      setRevisions((payload.revisions as NoteRevisionItem[]) ?? []);
    } catch (err) {
      setHistoryError(
        err instanceof Error ? err.message : "Could not save snapshot."
      );
    }
  }

  async function handleRestoreRevision(revId: string) {
    setRestoringRevId(revId);
    setHistoryError(null);
    try {
      const res = await fetch(
        `/api/notes/${note.id}/revisions/${revId}/restore`,
        { method: "POST" }
      );
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(payload.error || "Could not restore snapshot.");
      }
      const restored = payload as NoteItem;
      setTitle(restored.title);
      titleRef.current = restored.title;
      setContent(restored.content);
      contentRef.current = restored.content;
      lastSavedRef.current = { title: restored.title, content: restored.content };
      if (!rawMarkdownMode) {
        richEditorRef.current?.setMarkdown(restored.content);
      }
      setSaveState("saved");
      onNoteRestored(restored);
      setHistoryOpen(false);
    } catch (err) {
      setHistoryError(
        err instanceof Error ? err.message : "Could not restore snapshot."
      );
    } finally {
      setRestoringRevId(null);
    }
  }

  async function handleConfirmSaveTemplate() {
    const cleanName = templateNameInput.trim();
    if (!cleanName) {
      setTemplateError("Please enter a template name.");
      return;
    }
    setSavingTemplate(true);
    setTemplateError(null);
    try {
      await onSaveAsTemplate(cleanName, contentRef.current, note.tags);
      setTemplateModalOpen(false);
    } catch (err) {
      setTemplateError(
        err instanceof Error ? err.message : "Could not save template."
      );
    } finally {
      setSavingTemplate(false);
    }
  }

  async function handleBackClick() {
    await flushSave();
    onBack();
  }

  const processFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const allowedFiles = Array.from(fileList).filter((f) => {
        if (f.size > MAX_ATTACHMENT_BYTES) return false;
        return resolveAllowedAttachment(f.name, f.type) !== null;
      });
      if (allowedFiles.length === 0) {
        setUploadError(
          "Unsupported or blocked file type. Images, PDFs, office documents, archives, and code files up to 25 MB are supported."
        );
        return;
      }

      if (isPenNoteRef.current) return;
      setUploading(true);
      setUploadError(null);
      try {
        for (const file of allowedFiles) {
          const resolvedMeta = resolveAllowedAttachment(file.name, file.type);
          const treatAsImage =
            resolvedMeta !== null && isImageMime(resolvedMeta.mimeType);
          const prepared = treatAsImage
            ? await prepareImageUpload(file)
            : { file, width: null, height: null };
          const att = await onUploadAttachment(note.id, prepared.file, {
            width: prepared.width,
            height: prepared.height,
          });
          if (rawMarkdownMode) {
            const snippet = isImageMime(att.mimeType)
              ? `\n![${att.filename || "image"}](${att.url})\n`
              : `\n[${att.filename}](${att.url})\n`;
            const nextMd = `${contentRef.current}${snippet}`;
            setContent(nextMd);
            contentRef.current = nextMd;
          } else if (isImageMime(att.mimeType)) {
            richEditorRef.current?.insertImage(att.url, att.filename || "image");
          } else {
            richEditorRef.current?.insertFileLink(att.filename, att.url);
          }
        }
        await flushSave();
      } catch (err) {
        setUploadError(
          err instanceof Error ? err.message : "Could not attach file."
        );
      } finally {
        setUploading(false);
      }
    },
    [flushSave, note.id, onUploadAttachment, rawMarkdownMode]
  );

  async function handleRemoveAttachment(att: AttachmentItem) {
    if (isPenNoteRef.current) return;
    const cleaned = removeMarkdownAttachmentReferences(
      contentRef.current,
      att.url
    );
    if (cleaned !== contentRef.current) {
      setContent(cleaned);
      contentRef.current = cleaned;
      if (!rawMarkdownMode) {
        richEditorRef.current?.setMarkdown(cleaned);
      }
      scheduleSave();
    }
    await onDeleteAttachment(note.id, att.id);
    if (lightboxAttachment?.id === att.id) {
      setLightboxAttachment(null);
    }
    if (pdfPreviewAttachment?.id === att.id) {
      setPdfPreviewAttachment(null);
    }
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setFileDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void processFiles(e.dataTransfer.files);
    }
  }

  function flashExportStatus(label: string) {
    if (exportFeedbackTimerRef.current) {
      clearTimeout(exportFeedbackTimerRef.current);
    }
    setExportStatusLabel(label);
    setExportFeedback(true);
    exportFeedbackTimerRef.current = setTimeout(() => {
      setExportFeedback(false);
      setExportStatusLabel(null);
      exportFeedbackTimerRef.current = null;
    }, 2400);
  }

  async function handleExportSaveAs() {
    if (exporting) return;
    setExportMenuOpen(false);
    setExporting(true);
    try {
      if (!rawMarkdownMode && richEditorRef.current) {
        contentRef.current = richEditorRef.current.flushMarkdown();
      }
      const cleanTitle = titleRef.current.trim() || "Untitled Note";
      const safeName = cleanTitle
        .replace(/[<>:"/\\|?*\x00-\x1f]/g, "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 80);
      const suggestedName = `${safeName || "note"}.md`;

      type SavePickerWindow = Window & {
        showSaveFilePicker?: (options?: {
          suggestedName?: string;
          types?: Array<{
            description?: string;
            accept: Record<string, string[]>;
          }>;
        }) => Promise<{
          createWritable: () => Promise<{
            write: (data: string) => Promise<void>;
            close: () => Promise<void>;
          }>;
        }>;
      };
      const win = window as SavePickerWindow;

      if (typeof win.showSaveFilePicker === "function") {
        try {
          const handle = await win.showSaveFilePicker({
            suggestedName,
            types: [
              {
                description: "Markdown",
                accept: { "text/markdown": [".md"] },
              },
            ],
          });
          const markdown = `# ${cleanTitle}\n\n${contentRef.current}`;
          const writable = await handle.createWritable();
          await writable.write(markdown);
          await writable.close();
          void flushSave();
          flashExportStatus("Exported");
        } catch (err) {
          if (err instanceof DOMException && err.name === "AbortError") {
            return;
          }
          throw err;
        }
        return;
      }

      await flushSave();
      const link = document.createElement("a");
      link.href = `/api/notes/${note.id}/export?t=${Date.now()}`;
      link.download = suggestedName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      flashExportStatus("Exported");
    } finally {
      setExporting(false);
    }
  }

  async function handleExportToAppFolder() {
    if (exporting) return;
    setExportMenuOpen(false);
    setExporting(true);
    try {
      await flushSave();
      const res = await fetch(`/api/notes/${note.id}/export-folder`, {
        method: "POST",
      });
      if (!res.ok) return;
      flashExportStatus("Saved to exports/");
    } finally {
      setExporting(false);
    }
  }

  async function handleExportAllToAppFolder() {
    if (exporting) return;
    setExportMenuOpen(false);
    setExporting(true);
    try {
      await flushSave();
      const res = await fetch("/api/export/folder", {
        method: "POST",
      });
      if (!res.ok) return;
      const data = (await res.json()) as { exportedNotes?: number };
      const count = data.exportedNotes ?? 0;
      flashExportStatus(
        count === 1 ? "Exported 1 note" : `Exported ${count} notes`
      );
    } finally {
      setExporting(false);
    }
  }

  function handlePrint() {
    window.print();
  }

  const editorFontPx = Number((BASE_EDITOR_FONT_PX * contentZoom).toFixed(2));
  const zoomPercent = Math.round(contentZoom * 100);
  const fontClass =
    fontFamily === "serif"
      ? "font-serif"
      : fontFamily === "mono"
        ? "font-mono"
        : "font-sans";

  const parentFolder = note.folderId
    ? folders.find((f) => f.id === note.folderId) ?? null
    : null;

  const updatedLabel = new Date(note.updatedAt).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

  const splitNote = useMemo(() => {
    if (!splitNoteId) return null;
    return allNotes.find((n) => n.id === splitNoteId && n.id !== note.id) ?? null;
  }, [allNotes, note.id, splitNoteId]);

  const splitCandidateNotes = useMemo(() => {
    const q = splitFilterQuery.trim().toLowerCase();
    return allNotes
      .filter((n) => n.id !== note.id)
      .filter((n) => !q || n.title.toLowerCase().includes(q))
      .slice(0, 24);
  }, [allNotes, note.id, splitFilterQuery]);

  const splitNoteIsLocked = useMemo(() => {
    if (!splitNote) return false;
    if (splitNote.isLocked && !unlockedNoteIds.has(splitNote.id)) return true;
    if (
      splitNote.inheritedLockFolderId !== null &&
      !unlockedFolderIds.has(splitNote.inheritedLockFolderId)
    ) {
      return true;
    }
    return false;
  }, [splitNote, unlockedFolderIds, unlockedNoteIds]);

  useEffect(() => {
    const needsMath =
      content.includes("$") || (splitNote?.content.includes("$") ?? false);
    if (!needsMath || getLoadedKatex()) return;
    let active = true;
    void loadKatex()
      .then(() => {
        if (active) setKatexVersion((v) => v + 1);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [content, splitNote]);

  const printHtml = useMemo(() => {
    void katexVersion;
    return renderStaticNoteHtml(content, getLoadedKatex());
  }, [content, katexVersion]);

  const splitNoteHtml = useMemo(() => {
    void katexVersion;
    if (!splitNote || splitNoteIsLocked) return "";
    return renderStaticNoteHtml(splitNote.content, getLoadedKatex());
  }, [katexVersion, splitNote, splitNoteIsLocked]);

  const flashcards = useMemo(() => extractFlashcards(content), [content]);
  const datedChecklistTasks = useMemo(
    () => extractDatedChecklistTasks(content),
    [content]
  );
  const [addingInlineTaskKey, setAddingInlineTaskKey] = useState<string | null>(null);

  const handleInsertSampleFlashcard = useCallback(() => {
    const sampleBlock =
      "Q: What is the core idea of this note?\nA: Summarize the concept in one clear sentence.";
    const currentMd =
      !rawMarkdownMode && richEditorRef.current
        ? richEditorRef.current.flushMarkdown()
        : contentRef.current;
    const trimmed = currentMd.trimEnd();
    const nextMd = trimmed ? `${trimmed}\n\n${sampleBlock}` : sampleBlock;
    contentRef.current = nextMd;
    setContent(nextMd);
    if (!rawMarkdownMode && richEditorRef.current) {
      richEditorRef.current.setMarkdown(nextMd);
    }
    setSaveState("unsaved");
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      void flushSave();
    }, 300);
  }, [flushSave, rawMarkdownMode]);

  const editorUtilityControls = (
    <div className="hidden items-center gap-0.5 sm:flex">
      <button
        type="button"
        aria-pressed={findOpen}
        onClick={() => {
          setFindOpen((prev) => {
            const next = !prev;
            if (next) {
              requestAnimationFrame(() =>
                findInputRef.current?.focus({ preventScroll: true })
              );
            }
            return next;
          });
        }}
        aria-label="Find and replace (Ctrl+F)"
        title="Find & Replace (Ctrl+F)"
        className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded transition-colors hover:bg-[var(--surface-hover)]"
        style={{
          backgroundColor: findOpen ? "var(--surface-selected)" : "transparent",
          color: findOpen ? "var(--accent)" : "var(--text-primary)",
        }}
      >
        <SearchGlyph size={14} />
      </button>

      {desktopPrefs.showOutlineBtn && (
        <button
          type="button"
          aria-pressed={outlineOpen}
          onClick={() => setOutlineOpen((v) => !v)}
          aria-label="Toggle document outline"
          title="Document outline"
          className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded transition-colors hover:bg-[var(--surface-hover)]"
          style={{
            backgroundColor: outlineOpen ? "var(--surface-selected)" : "transparent",
            color: outlineOpen ? "var(--accent)" : "var(--text-primary)",
          }}
        >
          <OutlineGlyph size={14} />
        </button>
      )}

      <div ref={displayMenuRef} className="relative">
        <button
          type="button"
          aria-expanded={displayMenuOpen}
          aria-haspopup="menu"
          aria-label="Typography, width, and raw markdown options"
          title="Font, page width & raw Markdown"
          onClick={() => setDisplayMenuOpen((v) => !v)}
          className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded transition-colors hover:bg-[var(--surface-hover)]"
          style={{
            backgroundColor: displayMenuOpen
              ? "var(--surface-selected)"
              : "transparent",
            color: displayMenuOpen ? "var(--accent)" : "var(--text-primary)",
          }}
        >
          <TypeGlyph size={14} />
        </button>

        {displayMenuOpen && (
          <div
            role="menu"
            aria-label="Editor display settings"
            className="surface-pop absolute right-0 top-full z-40 mt-1 w-60 rounded-lg border p-3 shadow-lg"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
              Font Family
            </p>
            <div className="mb-3 grid grid-cols-3 gap-1">
              {(
                [
                  { id: "sans", label: "Sans" },
                  { id: "serif", label: "Serif" },
                  { id: "mono", label: "Mono" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={fontFamily === opt.id}
                  onClick={() => setFontFamily(opt.id)}
                  className="min-h-[34px] rounded border px-2 text-[12.5px] font-semibold"
                  style={{
                    borderColor:
                      fontFamily === opt.id
                        ? "var(--accent)"
                        : "var(--border-subtle)",
                    backgroundColor:
                      fontFamily === opt.id
                        ? "var(--surface-selected)"
                        : "transparent",
                    color: "var(--text-primary)",
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
              Document Width
            </p>
            <div className="mb-3 grid grid-cols-3 gap-1">
              {(
                [
                  { id: "page", label: "Page" },
                  { id: "normal", label: "Normal" },
                  { id: "wide", label: "Wide" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={widthMode === opt.id}
                  onClick={() => setWidthMode(opt.id)}
                  className="min-h-[34px] rounded border px-1.5 text-[12px] font-semibold"
                  style={{
                    borderColor:
                      widthMode === opt.id
                        ? "var(--accent)"
                        : "var(--border-subtle)",
                    backgroundColor:
                      widthMode === opt.id
                        ? "var(--surface-selected)"
                        : "transparent",
                    color: "var(--text-primary)",
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
              Paper Style
            </p>
            <div className="mb-3 grid grid-cols-2 gap-1">
              {(
                [
                  { id: "plain", label: "Plain" },
                  { id: "ruled", label: "Ruled" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={paperStyle === opt.id}
                  onClick={() => setPaperStyle(opt.id)}
                  className="min-h-[34px] rounded border px-1.5 text-[12px] font-semibold"
                  style={{
                    borderColor:
                      paperStyle === opt.id
                        ? "var(--accent)"
                        : "var(--border-subtle)",
                    backgroundColor:
                      paperStyle === opt.id
                        ? "var(--surface-selected)"
                        : "transparent",
                    color: "var(--text-primary)",
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div
              className="border-t pt-2.5"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <button
                type="button"
                role="switch"
                aria-checked={rawMarkdownMode}
                onClick={() => {
                  if (!rawMarkdownMode && richEditorRef.current) {
                    const flushed = richEditorRef.current.flushMarkdown();
                    contentRef.current = flushed;
                    setContent(flushed);
                  }
                  setRawMarkdownMode((prev) => !prev);
                  setDisplayMenuOpen(false);
                }}
                className="flex min-h-[36px] w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left transition-colors hover:bg-[var(--surface-hover)]"
              >
                <span className="flex items-center gap-2 text-[12.5px] font-medium text-[var(--text-primary)]">
                  <SourceCodeGlyph size={14} className="text-[var(--accent)]" />
                  <span>Raw Markdown (.md)</span>
                </span>
                <span
                  className="rounded px-1.5 py-0.5 text-[11px] font-semibold"
                  style={{
                    backgroundColor: rawMarkdownMode
                      ? "var(--accent)"
                      : "var(--bg-chrome)",
                    color: rawMarkdownMode
                      ? "var(--accent-fg)"
                      : "var(--text-secondary)",
                  }}
                >
                  {rawMarkdownMode ? "On" : "Off"}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div
      ref={editorRootRef}
      className="flex flex-1 flex-col"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setFileDragOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setFileDragOver(false);
      }}
      onDrop={handleDrop}
    >
      {/* Unified Editor Top Bar */}
      <div
        className="no-print flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2 sm:px-6 sm:py-2.5"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
          {sidebarToggle}

          <button
            type="button"
            onClick={() => void handleBackClick()}
            className="ui-press ui-ripple-host flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] sm:px-3"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <ArrowLeftGlyph size={15} />
            <span>Back</span>
          </button>

          <button
            type="button"
            onClick={() => onMoveNote(note)}
            className="ui-press ui-ripple-host hidden min-h-[44px] items-center gap-2 rounded-md px-2.5 text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] sm:flex"
            title="Move note to folder"
          >
            {parentFolder ? (
              <FolderIcon
                size={16}
                empty={
                  parentFolder.noteCount === 0 && parentFolder.subfolderCount === 0
                }
                tabColor={parentFolder.tabColor}
              />
            ) : (
              <AllNotesGlyph size={15} className="text-[var(--accent)]" />
            )}
            <span className="max-w-[160px] truncate">
              {parentFolder ? parentFolder.name : "All Notes"}
            </span>
          </button>

          <span
            role="status"
            aria-live="polite"
            className="truncate px-1.5 text-[12px] font-medium sm:hidden"
            style={{
              color:
                saveState === "error" ? "var(--danger)" : "var(--text-secondary)",
            }}
          >
            {saveState === "saving" && "Saving..."}
            {saveState === "unsaved" && "Unsaved"}
            {saveState === "saved" && "Saved"}
            {saveState === "error" && "Error"}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <span
            role="status"
            aria-live="polite"
            title={saveState === "saved" ? `Last saved ${updatedLabel}` : undefined}
            className="hidden px-2 text-[12.5px] font-medium sm:inline"
            style={{
              color:
                saveState === "error" ? "var(--danger)" : "var(--text-secondary)",
            }}
          >
            {saveState === "saving" && "Saving..."}
            {saveState === "unsaved" && "Unsaved"}
            {saveState === "saved" && "Saved"}
            {saveState === "error" && (saveError || "Save failed")}
          </span>

          {saveState === "error" && (
            <button
              type="button"
              onClick={() => void flushSave()}
              className="min-h-[38px] rounded-md px-2.5 text-[12.5px] font-semibold"
              style={{
                backgroundColor: "var(--accent)",
                color: "var(--accent-fg)",
              }}
            >
              Retry
            </button>
          )}

          <button
            type="button"
            disabled={uploading}
            aria-label="Attach File"
            title="Attach file or image"
            onClick={(e) => {
              spawnClickRipple(e);
              fileInputRef.current?.click();
            }}
            className="ui-press ui-ripple-host hidden h-11 w-11 items-center justify-center gap-1.5 rounded-md border text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-60 sm:flex md:h-auto md:min-h-[44px] md:w-auto md:px-3"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <PaperclipGlyph size={15} />
            <span className="hidden md:inline">
              {uploading ? "Uploading..." : "Attach"}
            </span>
          </button>

          <input
            ref={fileInputRef}
            id="note-attachment-upload-input"
            name="attachmentFiles"
            type="file"
            accept={ATTACHMENT_ACCEPT_ATTR}
            multiple
            className="sr-only"
            aria-label="Upload file or image attachment"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                void processFiles(e.target.files);
                e.target.value = "";
              }
            }}
          />

          {desktopPrefs.showSplitNoteBtn && (
            <div ref={splitPickerRef} className="relative">
              <button
                ref={splitTriggerRef}
              type="button"
              aria-haspopup="menu"
              aria-expanded={splitPickerOpen || Boolean(splitNote)}
              aria-label={splitNote ? "Close or change split note" : "Open side-by-side reference note"}
              title={splitNote ? `Split: ${splitNote.title}` : "Split-Note View"}
              onClick={(e) => {
                spawnClickRipple(e);
                if (splitNote) {
                  setSplitNoteId(null);
                  setSplitPickerOpen(false);
                } else {
                  setSplitPickerOpen((prev) => {
                    const next = !prev;
                    if (next) {
                      setSplitFilterQuery("");
                      requestAnimationFrame(() => splitFilterInputRef.current?.focus());
                    }
                    return next;
                  });
                }
              }}
              className="ui-press ui-ripple-host hidden h-11 w-11 items-center justify-center gap-1.5 rounded-md border text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] sm:flex md:h-auto md:min-h-[44px] md:w-auto md:px-3"
              style={{
                borderColor:
                  splitNote || splitPickerOpen
                    ? "var(--accent)"
                    : "var(--border-subtle)",
                backgroundColor:
                  splitNote || splitPickerOpen
                    ? "var(--surface-selected)"
                    : undefined,
                color:
                  splitNote || splitPickerOpen
                    ? "var(--accent)"
                    : "var(--text-primary)",
              }}
            >
              <SplitPaneGlyph size={15} />
              <span className="hidden md:inline">
                {splitNote ? "Close Split" : "Split"}
              </span>
            </button>

            {splitPickerOpen && (
              <div
                role="menu"
                aria-label="Choose a note to open in Split-Note View"
                className="surface-pop theme-surface absolute right-0 top-[calc(100%+6px)] z-40 w-72 max-w-[calc(100vw-24px)] border p-2"
                style={{
                  borderColor: "var(--border-subtle)",
                  backgroundColor: "var(--bg-elevated)",
                  boxShadow: "0 12px 30px rgba(0,0,0,0.22)",
                }}
              >
                <label htmlFor="split-note-filter" className="sr-only">
                  Filter notes for split view
                </label>
                <input
                  ref={splitFilterInputRef}
                  id="split-note-filter"
                  name="splitNoteFilter"
                  type="search"
                  value={splitFilterQuery}
                  onChange={(e) => setSplitFilterQuery(e.target.value)}
                  placeholder="Pick a note to compare..."
                  className="mb-2 h-9 w-full rounded border px-2.5 text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
                  style={{
                    borderColor: "var(--border-subtle)",
                    backgroundColor: "var(--bg-canvas)",
                  }}
                />
                <div className="smooth-scroll-pane max-h-60 space-y-0.5 overflow-y-auto">
                  {splitCandidateNotes.length === 0 ? (
                    <p className="px-2 py-3 text-center text-[12px] text-[var(--text-secondary)]">
                      No other matching notes.
                    </p>
                  ) : (
                    splitCandidateNotes.map((candidate) => {
                      const folderLabel = candidate.folderId
                        ? folders.find((f) => f.id === candidate.folderId)?.name ?? null
                        : null;
                      return (
                        <button
                          key={candidate.id}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setPdfPreviewAttachment(null);
                            setSplitNoteId(candidate.id);
                            setSplitPickerOpen(false);
                          }}
                          className="flex min-h-[36px] w-full items-center justify-between gap-2 rounded px-2 py-1 text-left transition-colors hover:bg-[var(--surface-hover)]"
                        >
                          <span className="truncate text-[12.5px] font-medium text-[var(--text-primary)]">
                            {candidate.title}
                          </span>
                          <span className="shrink-0 text-[11px] text-[var(--text-secondary)]">
                            {folderLabel ?? "All Notes"}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
          )}

          <button
            type="button"
            aria-pressed={note.isFavorite}
            aria-label={
              note.isFavorite ? "Remove from Favorites" : "Add to Favorites"
            }
            title={
              note.isFavorite ? "Remove from Favorites" : "Add to Favorites"
            }
            onClick={(e) => {
              spawnClickRipple(e);
              void onSaveNote(note.id, { isFavorite: !note.isFavorite });
            }}
            className="ui-press ui-ripple-host flex h-11 w-11 items-center justify-center rounded-md border text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
            style={{
              borderColor: note.isFavorite
                ? "var(--accent)"
                : "var(--border-subtle)",
              backgroundColor: note.isFavorite
                ? "var(--surface-selected)"
                : undefined,
            }}
          >
            <StarGlyph
              key={note.isFavorite ? "fav-on" : "fav-off"}
              size={15}
              filled={note.isFavorite}
              className={`text-[var(--accent)] ${note.isFavorite ? "icon-pop" : ""}`}
            />
          </button>

          <div ref={exportMenuRef} className="relative">
            <button
              ref={exportTriggerRef}
              type="button"
              disabled={exporting}
              aria-haspopup="menu"
              aria-expanded={exportMenuOpen}
              onClick={(e) => {
                spawnClickRipple(e);
                setExportMenuOpen((prev) => !prev);
              }}
              aria-label="Export note as Markdown"
              className="ui-press ui-ripple-host flex h-11 w-11 items-center justify-center gap-1.5 rounded-md border text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-60 md:h-auto md:min-h-[44px] md:w-auto md:px-3"
              style={{
                borderColor: exportFeedback ? "var(--accent)" : "var(--border-subtle)",
                backgroundColor: exportFeedback ? "var(--surface-selected)" : undefined,
                color: exportFeedback ? "var(--accent)" : "var(--text-primary)",
              }}
            >
              <DownloadGlyph size={15} className={exportFeedback ? "icon-pop" : ""} />
              <span className="hidden md:inline">
                {exportFeedback
                  ? (exportStatusLabel ?? "Exported")
                  : exporting
                    ? "Saving..."
                    : "Export .md"}
              </span>
              <ChevronDownGlyph
                size={13}
                className={`hidden md:inline transition-transform duration-150 ${
                  exportMenuOpen ? "rotate-180" : ""
                }`}
              />
            </button>

            {exportMenuOpen && (
              <div
                role="menu"
                aria-label="Export Markdown options"
                className="surface-pop theme-surface absolute right-0 top-[calc(100%+6px)] z-40 w-64 max-w-[calc(100vw-24px)] border p-1.5"
                style={{
                  borderColor: "var(--border-subtle)",
                  backgroundColor: "var(--bg-elevated)",
                  boxShadow: "0 12px 30px rgba(0,0,0,0.22)",
                }}
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void handleExportSaveAs()}
                  className="ui-press flex min-h-[42px] w-full items-start gap-2.5 rounded-md px-2.5 py-2 text-left transition-colors hover:bg-[var(--surface-hover)]"
                >
                  <DownloadGlyph size={15} className="mt-0.5 shrink-0 text-[var(--accent)]" />
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium text-[var(--text-primary)]">
                      Save As...
                    </p>
                    <p className="text-[11.5px] text-[var(--text-secondary)]">
                      Choose any folder
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void handleExportToAppFolder()}
                  className="ui-press flex min-h-[42px] w-full items-start gap-2.5 rounded-md px-2.5 py-2 text-left transition-colors hover:bg-[var(--surface-hover)]"
                >
                  <FolderMoveGlyph size={15} className="mt-0.5 shrink-0 text-[var(--accent)]" />
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium text-[var(--text-primary)]">
                      Save to App Folder
                    </p>
                    <p className="text-[11.5px] text-[var(--text-secondary)]">
                      Mirror in exports/&lt;folder&gt;
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => void handleExportAllToAppFolder()}
                  className="ui-press flex min-h-[42px] w-full items-start gap-2.5 rounded-md px-2.5 py-2 text-left transition-colors hover:bg-[var(--surface-hover)]"
                >
                  <AllNotesGlyph size={15} className="mt-0.5 shrink-0 text-[var(--accent)]" />
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium text-[var(--text-primary)]">
                      Export All Notes
                    </p>
                    <p className="text-[11.5px] text-[var(--text-secondary)]">
                      Mirror all folders in exports/
                    </p>
                  </div>
                </button>

                <div
                  className="mt-1 border-t pt-1"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <button
                    type="button"
                    role="switch"
                    aria-checked={autoSyncExports}
                    disabled={togglingAutoSync}
                    onClick={async () => {
                      setTogglingAutoSync(true);
                      try {
                        await onToggleAutoSync(!autoSyncExports);
                      } finally {
                        setTogglingAutoSync(false);
                      }
                    }}
                    className="ui-press flex min-h-[42px] w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left transition-colors hover:bg-[var(--surface-hover)] disabled:opacity-50"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <SyncGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                      <span className="truncate text-[12.5px] font-medium text-[var(--text-primary)]">
                        Auto-sync exports/
                      </span>
                    </span>
                    <span
                      className="rounded px-1.5 py-0.5 text-[11px] font-semibold"
                      style={{
                        backgroundColor: autoSyncExports
                          ? "var(--accent)"
                          : "var(--bg-chrome)",
                        color: autoSyncExports
                          ? "var(--accent-fg)"
                          : "var(--text-secondary)",
                      }}
                    >
                      {togglingAutoSync ? "..." : autoSyncExports ? "On" : "Off"}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Note & Workspace actions overflow menu (all widths) */}
          <div ref={compactNoteMenuRef} className="relative">
            <button
              ref={compactNoteTriggerRef}
              type="button"
              aria-haspopup="menu"
              aria-expanded={compactNoteMenuOpen}
              aria-label="More note actions"
              title="More note actions"
              onClick={(e) => {
                spawnClickRipple(e);
                setCompactNoteMenuOpen((prev) => !prev);
              }}
              className="ui-press ui-ripple-host flex h-11 w-11 items-center justify-center rounded-md border text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
              style={{
                borderColor: compactNoteMenuOpen
                  ? "var(--accent)"
                  : "var(--border-subtle)",
                backgroundColor: compactNoteMenuOpen
                  ? "var(--surface-selected)"
                  : undefined,
              }}
            >
              <MoreHorizontalGlyph size={17} />
            </button>

            {compactNoteMenuOpen && (
              <div
                role="menu"
                aria-label="More note actions"
                className="surface-pop theme-surface smooth-scroll-pane absolute right-0 top-[calc(100%+6px)] z-40 max-h-[80vh] w-[252px] max-w-[calc(100vw-24px)] overflow-y-auto border p-1.5"
                style={{
                  borderColor: "var(--border-subtle)",
                  backgroundColor: "var(--bg-elevated)",
                  boxShadow: "0 14px 32px rgba(0,0,0,0.28)",
                }}
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setCompactNoteMenuOpen(false);
                    void onSaveNote(note.id, { isPinned: !note.isPinned });
                  }}
                  className="ui-press flex min-h-[42px] w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                >
                  <PinGlyph
                    size={15}
                    filled={note.isPinned}
                    className="shrink-0 text-[var(--accent)]"
                  />
                  <span>{note.isPinned ? "Unpin Note" : "Pin Note"}</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setCompactNoteMenuOpen(false);
                    onMoveNote(note);
                  }}
                  className="ui-press flex min-h-[42px] w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] sm:hidden"
                >
                  <FolderMoveGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                  <span className="truncate">
                    Folder: {parentFolder ? parentFolder.name : "All Notes"}
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  disabled={uploading}
                  onClick={() => {
                    setCompactNoteMenuOpen(false);
                    fileInputRef.current?.click();
                  }}
                  className="ui-press flex min-h-[42px] w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-50 sm:hidden"
                >
                  <PaperclipGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                  <span>{uploading ? "Uploading..." : "Attach File"}</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setCompactNoteMenuOpen(false);
                    void openHistoryModal();
                  }}
                  className="ui-press flex min-h-[42px] w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                >
                  <HistoryGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                  <span>Version History</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setCompactNoteMenuOpen(false);
                    setTemplateNameInput(title.trim() || "Untitled Template");
                    setTemplateError(null);
                    setTemplateModalOpen(true);
                  }}
                  className="ui-press flex min-h-[42px] w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                >
                  <TemplateGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                  <span>Save as Template</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setCompactNoteMenuOpen(false);
                    setFlashcardsOpen(true);
                  }}
                  className="ui-press flex min-h-[42px] w-full items-center justify-between gap-2.5 rounded-md px-2.5 text-left text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                >
                  <span className="flex items-center gap-2.5">
                    <FlashcardsGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                    <span>Study Flashcards</span>
                  </span>
                  {flashcards.length > 0 && (
                    <span className="text-[11px] font-semibold text-[var(--accent)] tabular-nums">
                      {flashcards.length}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setCompactNoteMenuOpen(false);
                    if (splitNote) {
                      setSplitNoteId(null);
                    } else {
                      setSplitPickerOpen(true);
                      setSplitFilterQuery("");
                      requestAnimationFrame(() => splitFilterInputRef.current?.focus());
                    }
                  }}
                  className="ui-press flex min-h-[42px] w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] sm:hidden"
                >
                  <SplitPaneGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                  <span>{splitNote ? "Close Split Note" : "Split-Note View"}</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setCompactNoteMenuOpen(false);
                    handlePrint();
                  }}
                  className="ui-press flex min-h-[42px] w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                >
                  <PrintGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                  <span>Print / Save PDF</span>
                </button>

                {!note.isLocked ? (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setCompactNoteMenuOpen(false);
                      onNoteLockAction(note, "set");
                    }}
                    className="ui-press flex min-h-[42px] w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                  >
                    <LockGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                    <span>Lock with Passcode</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setCompactNoteMenuOpen(false);
                        onNoteLockAction(note, "lock-now");
                      }}
                      className="ui-press flex min-h-[42px] w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                    >
                      <LockGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                      <span>Lock Now</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setCompactNoteMenuOpen(false);
                        onNoteLockAction(note, "change");
                      }}
                      className="ui-press flex min-h-[42px] w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                    >
                      <UnlockGlyph size={15} className="shrink-0 text-[var(--text-secondary)]" />
                      <span>Change Passcode</span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setCompactNoteMenuOpen(false);
                    setFindOpen(true);
                    requestAnimationFrame(() =>
                      findInputRef.current?.focus({ preventScroll: true })
                    );
                  }}
                  className="ui-press flex min-h-[42px] w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] sm:hidden"
                >
                  <SearchGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                  <span>Find &amp; Replace</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setCompactNoteMenuOpen(false);
                    setOutlineOpen((v) => !v);
                  }}
                  className="ui-press flex min-h-[42px] w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] sm:hidden"
                >
                  <OutlineGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                  <span>{outlineOpen ? "Hide Outline" : "Document Outline"}</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setCompactNoteMenuOpen(false);
                    if (!rawMarkdownMode && richEditorRef.current) {
                      const flushed = richEditorRef.current.flushMarkdown();
                      contentRef.current = flushed;
                      setContent(flushed);
                    }
                    setRawMarkdownMode((v) => !v);
                  }}
                  className="ui-press flex min-h-[42px] w-full items-center justify-between gap-2 rounded-md px-2.5 text-left text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] sm:hidden"
                >
                  <span className="flex items-center gap-2.5">
                    <SourceCodeGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                    <span>Raw Markdown</span>
                  </span>
                  <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                    {rawMarkdownMode ? "On" : "Off"}
                  </span>
                </button>

                <div
                  className="my-1 border-y py-1.5 px-1 sm:hidden"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <p className="mb-1 px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                    Font
                  </p>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: "sans", label: "Sans" },
                        { id: "serif", label: "Serif" },
                        { id: "mono", label: "Mono" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={fontFamily === opt.id}
                        onClick={() => setFontFamily(opt.id)}
                        className="min-h-[36px] rounded border px-1.5 text-[12px] font-semibold"
                        style={{
                          borderColor:
                            fontFamily === opt.id
                              ? "var(--accent)"
                              : "var(--border-subtle)",
                          backgroundColor:
                            fontFamily === opt.id
                              ? "var(--surface-selected)"
                              : "transparent",
                          color: "var(--text-primary)",
                        }}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <p className="mb-1 mt-2 px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                    Paper
                  </p>
                  <div className="grid grid-cols-2 gap-1">
                    {(
                      [
                        { id: "plain", label: "Plain" },
                        { id: "ruled", label: "Ruled" },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={paperStyle === opt.id}
                        onClick={() => setPaperStyle(opt.id)}
                        className="min-h-[36px] rounded border px-1.5 text-[12px] font-semibold"
                        style={{
                          borderColor:
                            paperStyle === opt.id
                              ? "var(--accent)"
                              : "var(--border-subtle)",
                          backgroundColor:
                            paperStyle === opt.id
                              ? "var(--surface-selected)"
                              : "transparent",
                          color: "var(--text-primary)",
                        }}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {onOpenShortcuts && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setCompactNoteMenuOpen(false);
                      onOpenShortcuts();
                    }}
                    className="ui-press flex min-h-[42px] w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                  >
                    <KeyboardGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                    <span>Keyboard Shortcuts</span>
                  </button>
                )}

                {theme && onChangeTheme && (
                  <div
                    className="my-1 border-t px-1 pt-2"
                    style={{ borderColor: "var(--border-subtle)" }}
                  >
                    <p className="mb-1.5 px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                      Theme
                    </p>
                    <div className="grid grid-cols-2 gap-1">
                      {EDITOR_THEMES.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={theme === opt.id}
                          onClick={() => onChangeTheme(opt.id)}
                          className="min-h-[36px] truncate rounded border px-2 text-[12px] font-medium"
                          style={{
                            borderColor:
                              theme === opt.id
                                ? "var(--accent)"
                                : "var(--border-subtle)",
                            backgroundColor:
                              theme === opt.id
                                ? "var(--surface-selected)"
                                : "transparent",
                            color:
                              theme === opt.id
                                ? "var(--accent)"
                                : "var(--text-primary)",
                          }}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setCompactNoteMenuOpen(false);
                    onDeleteNote(note);
                  }}
                  className="ui-press mt-1 flex min-h-[42px] w-full items-center gap-2.5 rounded-md border-t px-2.5 pt-1 text-left text-[13px] font-medium hover:bg-[var(--danger-hover-bg)]"
                  style={{
                    borderColor: "var(--border-subtle)",
                    color: "var(--danger)",
                  }}
                >
                  <TrashGlyph size={15} className="shrink-0" />
                  <span>Move to Trash</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Document body + optional Split PDF / Reference Note Drawer */}
      <div
        ref={pdfSplitContainerRef}
        className={`no-print flex w-full flex-1 ${
          pdfPreviewAttachment || splitNote
            ? "flex-col lg:flex-row lg:items-start"
            : "flex-col"
        }`}
      >
        <div
          className={`mx-auto flex w-full min-w-0 flex-1 flex-col px-3.5 py-4 sm:px-8 sm:py-6 ${
            pdfPreviewAttachment || splitNote
              ? "max-w-none"
              : outlineOpen
                ? widthMode === "wide"
                  ? "max-w-7xl"
                  : "max-w-6xl"
                : widthMode === "wide"
                  ? "max-w-6xl"
                  : "max-w-4xl"
          }`}
        >
        {fileDragOver && (
          <div
            className="mb-4 rounded-md border-2 border-dashed px-4 py-3 text-center text-[13.5px] font-medium"
            style={{
              borderColor: "var(--accent)",
              backgroundColor: "var(--surface-selected)",
            }}
          >
            Drop images, PDFs, or files here to attach them to this note.
          </div>
        )}

        {uploadError && (
          <div
            role="alert"
            className="mb-4 flex items-center justify-between gap-3 rounded-md border px-3.5 py-2.5 text-[13px] font-medium"
            style={{
              borderColor: "var(--danger)",
              color: "var(--danger)",
              backgroundColor: "var(--danger-hover-bg)",
            }}
          >
            <span className="flex items-center gap-2">
              <AlertGlyph size={15} />
              {uploadError}
            </span>
            <button
              type="button"
              onClick={() => setUploadError(null)}
              aria-label="Dismiss upload error"
              className="p-1"
            >
              <CloseGlyph size={14} />
            </button>
          </div>
        )}

        <div className="mb-3 flex items-center gap-3">
          <NoteIcon
            size={32}
            hasImages={note.attachmentCount > 0}
            isFavorite={note.isFavorite}
            coverStamp={note.coverStamp}
            className="shrink-0"
          />
          <div className="min-w-0 flex-1">
            <label htmlFor="note-title-input" className="sr-only">
              Note title
            </label>
            <input
              id="note-title-input"
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                titleRef.current = e.target.value;
                scheduleSave();
              }}
              onBlur={() => void flushSave()}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  if (isPenNoteRef.current) return;
                  if (rawMarkdownMode) rawTextareaRef.current?.focus();
                  else richEditorRef.current?.focus();
                }
              }}
              placeholder="Untitled Note"
              className="w-full rounded bg-transparent px-1 py-1 text-[20px] font-bold tracking-tight text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] sm:text-[24px]"
            />
          </div>
        </div>

        {/* Inline note tags */}
        <div
          aria-label="Note tags"
          className="mb-3 flex flex-wrap items-center gap-1.5 pl-1"
        >
          <TagGlyph size={14} className="shrink-0 text-[var(--text-secondary)]" />
          {note.tags.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[12px] font-medium text-[var(--text-primary)]"
              style={{
                borderColor: "var(--border-subtle)",
                backgroundColor: "var(--bg-chrome)",
              }}
            >
              <span>#{tag}</span>
              <button
                type="button"
                aria-label={`Remove tag ${tag}`}
                onClick={() => void handleRemoveTag(tag)}
                className="ml-0.5 flex h-4 w-4 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
              >
                &times;
              </button>
            </span>
          ))}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleAddTag(tagInput);
            }}
            className="inline-flex items-center"
          >
            <label htmlFor="note-tag-input" className="sr-only">
              Add tag
            </label>
            <input
              id="note-tag-input"
              type="text"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === ",") {
                  e.preventDefault();
                  void handleAddTag(tagInput);
                }
              }}
              onBlur={() => {
                if (tagInput.trim()) void handleAddTag(tagInput);
              }}
              placeholder="+ Add tag"
              aria-label="Add tag"
              className="w-24 rounded-full border border-transparent bg-transparent px-2 py-0.5 text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:w-36 focus:border-[var(--border-subtle)] focus:outline-none"
            />
          </form>
        </div>

        {/* Collapsible Find & Replace bar element (pinned inside sticky toolbar) */}
        {(() => {
          const findBarElement = findOpen ? (
            <div
              role="search"
              aria-label="Find and replace inside note"
              className="surface-pop flex flex-wrap items-center gap-2 rounded-md border px-3 py-2"
              style={{
                backgroundColor: "var(--bg-chrome)",
                borderColor: "var(--border-subtle)",
              }}
            >
              <input
                ref={findInputRef}
                id="note-find-query-input"
                name="findQuery"
                type="text"
                value={findQuery}
                onChange={(e) => {
                  setFindQuery(e.target.value);
                  setActiveMatchIdx(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    jumpToMatch(
                      e.shiftKey ? safeActiveMatchIdx - 1 : safeActiveMatchIdx + 1
                    );
                  }
                }}
                placeholder="Find in note..."
                aria-label="Find text"
                className="min-h-[34px] w-44 rounded border px-2.5 text-[13px] text-[var(--text-primary)]"
                style={{
                  backgroundColor: "var(--bg-canvas)",
                  borderColor: "var(--border-control)",
                }}
              />
              <span className="min-w-[64px] text-[12px] font-medium tabular-nums text-[var(--text-secondary)]">
                {findQuery.trim()
                  ? totalMatches > 0
                    ? `${safeActiveMatchIdx + 1} of ${totalMatches}`
                    : "0 matches"
                  : "Type to find"}
              </span>
              <button
                type="button"
                disabled={totalMatches === 0}
                onClick={() => jumpToMatch(safeActiveMatchIdx - 1)}
                aria-label="Previous match"
                className="min-h-[34px] rounded border px-2.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-40"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                Prev
              </button>
              <button
                type="button"
                disabled={totalMatches === 0}
                onClick={() => jumpToMatch(safeActiveMatchIdx + 1)}
                aria-label="Next match"
                className="min-h-[34px] rounded border px-2.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-40"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                Next
              </button>

              <button
                type="button"
                aria-expanded={replaceOpen}
                onClick={() => setReplaceOpen((v) => !v)}
                className="min-h-[34px] rounded border px-2.5 text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                {replaceOpen ? "Hide Replace" : "Replace"}
              </button>

              {replaceOpen && (
                <>
                  <input
                    ref={replaceInputRef}
                    id="note-replace-query-input"
                    name="replaceQuery"
                    type="text"
                    value={replaceQuery}
                    onChange={(e) => setReplaceQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        replaceCurrentMatch();
                      }
                    }}
                    placeholder="Replace with..."
                    aria-label="Replacement text"
                    className="min-h-[34px] w-40 rounded border px-2.5 text-[13px] text-[var(--text-primary)]"
                    style={{
                      backgroundColor: "var(--bg-canvas)",
                      borderColor: "var(--border-control)",
                    }}
                  />
                  <button
                    type="button"
                    disabled={totalMatches === 0}
                    onClick={replaceCurrentMatch}
                    className="min-h-[34px] rounded border px-2.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-40"
                    style={{ borderColor: "var(--border-subtle)" }}
                  >
                    Replace
                  </button>
                  <button
                    type="button"
                    disabled={totalMatches === 0}
                    onClick={replaceAllMatches}
                    className="min-h-[34px] rounded border px-2.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-40"
                    style={{ borderColor: "var(--border-subtle)" }}
                  >
                    All
                  </button>
                </>
              )}

              <button
                type="button"
                aria-label="Close find bar"
                onClick={() => setFindOpen(false)}
                className="ml-auto flex h-8 w-8 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
              >
                <CloseGlyph size={14} />
              </button>
            </div>
          ) : null;

          return (
            /* Outline + unified document editor */
            <div className="flex flex-col gap-4 lg:flex-row">
              {outlineOpen && (
                <aside
                  aria-label="Document outline"
                  className="smooth-scroll-pane w-full shrink-0 overflow-y-auto rounded-md border p-3 lg:sticky lg:top-4 lg:max-h-[70vh] lg:w-56"
                  style={{
                    borderColor: "var(--border-subtle)",
                    backgroundColor: "var(--bg-chrome)",
                  }}
                >
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                    Outline ({outline.length})
                  </p>
                  {outline.length === 0 ? (
                    <p className="text-[12.5px] text-[var(--text-secondary)]">
                      Add a Heading 1-3 block to see an outline.
                    </p>
                  ) : (
                    <ul className="space-y-1">
                      {outline.map((h, idx) => (
                        <li key={h.id}>
                          <button
                            type="button"
                            onClick={() => jumpToHeading(idx, h.charOffset)}
                            className="w-full truncate rounded px-2 py-1 text-left text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                            style={{
                              paddingLeft: `${8 + (h.level - 1) * 10}px`,
                            }}
                            title={h.text}
                          >
                            {h.text}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </aside>
              )}

              <div className="min-w-0 flex-1">
                {isPenNote && penPreviewDoc ? (
                  <div className="space-y-4">
                    <div
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-[12.5px]"
                      style={{
                        borderColor: "var(--accent)",
                        backgroundColor: "var(--surface-selected)",
                        color: "var(--text-primary)",
                      }}
                    >
                      <span role="status" className="font-medium">
                        Handwritten note synced from mobile (read-only on PC). Title, tags, and folder changes save normally.
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          aria-label="Zoom out handwritten note"
                          onClick={() => applyContentZoom(contentZoomRef.current - 0.15)}
                          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded border text-sm font-semibold"
                          style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-canvas)" }}
                        >
                          -
                        </button>
                        <button
                          type="button"
                          onClick={() => applyContentZoom(1)}
                          aria-label="Reset zoom"
                          className="min-h-[36px] cursor-pointer rounded border px-2 text-xs font-semibold tabular-nums"
                          style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-canvas)" }}
                        >
                          {Math.round(contentZoom * 100)}%
                        </button>
                        <button
                          type="button"
                          aria-label="Zoom in handwritten note"
                          onClick={() => applyContentZoom(contentZoomRef.current + 0.15)}
                          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded border text-sm font-semibold"
                          style={{ borderColor: "var(--border-subtle)", backgroundColor: "var(--bg-canvas)" }}
                        >
                          +
                        </button>
                      </div>
                    </div>
                    {penPreviewDoc.pages.length === 0 ? (
                      <p
                        className="rounded-lg border p-6 text-center text-sm"
                        style={{ borderColor: "var(--border-subtle)", color: "var(--text-secondary)" }}
                      >
                        No pages found in this handwritten note.
                      </p>
                    ) : (
                      <div className="flex flex-col items-center gap-5 overflow-x-auto pb-4">
                        {penPreviewDoc.pages.map((pg, pageIdx) => {
                          const scale = Math.max(0.5, Math.min(2, contentZoom));
                          const displayW = Math.round(Math.min(760, pg.width) * scale);
                          const ratio = displayW / pg.width;
                          const displayH = Math.round(pg.height * ratio);
                          const slideFailed = Boolean(pg.pdfBgAttId && failedSlideIds.has(pg.pdfBgAttId));
                          return (
                            <div key={`${pg.id}-${pageIdx}`} className="space-y-1.5">
                              <div className="flex items-center justify-between px-1 text-[11.5px] text-[var(--text-secondary)]">
                                <span>
                                  Page {pageIdx + 1} of {penPreviewDoc.pages.length}
                                  {pg.bookmarkLabel ? ` (${pg.bookmarkLabel})` : ""}
                                </span>
                              </div>
                              <div
                                className="relative overflow-hidden rounded-lg border shadow-md"
                                style={{
                                  width: `${displayW}px`,
                                  height: `${displayH}px`,
                                  backgroundColor: pg.paperColor,
                                  borderColor: "var(--border-subtle)",
                                }}
                              >
                                <div
                                  className="relative origin-top-left"
                                  style={{
                                    width: `${pg.width}px`,
                                    height: `${pg.height}px`,
                                    transform: `scale(${ratio})`,
                                  }}
                                >
                                  {pg.pdfBgAttId && !slideFailed && (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img
                                      src={`/api/attachments/${encodeURIComponent(pg.pdfBgAttId)}`}
                                      alt={`Slide ${pageIdx + 1}`}
                                      onError={() => {
                                        const attId = pg.pdfBgAttId;
                                        if (!attId) return;
                                        setFailedSlideIds((prev) => {
                                          const next = new Set(prev);
                                          next.add(attId);
                                          return next;
                                        });
                                      }}
                                      className="pointer-events-none absolute inset-0 h-full w-full object-contain"
                                    />
                                  )}
                                  {slideFailed && (
                                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6 text-center text-2xl font-medium opacity-55">
                                      Slide image not synced yet
                                    </div>
                                  )}
                                  <svg
                                    viewBox={`0 0 ${pg.width} ${pg.height}`}
                                    className="pointer-events-none absolute inset-0 h-full w-full"
                                    aria-hidden="true"
                                  >
                                    {pg.paths.map((p, sIdx) => (
                                      <path
                                        key={sIdx}
                                        d={p.d}
                                        fill="none"
                                        stroke={p.color}
                                        strokeWidth={p.width}
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                        opacity={p.isHighlighter ? 0.35 : 0.96}
                                      />
                                    ))}
                                  </svg>
                                  {pg.texts.map((t, tIdx) => (
                                    <div
                                      key={`${t.id}-${tIdx}`}
                                      className="pointer-events-none absolute whitespace-pre-wrap break-words"
                                      style={{
                                        left: `${t.x}px`,
                                        top: `${t.y}px`,
                                        width: `${t.w}px`,
                                        fontSize: `${t.fontSize}px`,
                                        lineHeight: 1.35,
                                        color: t.color,
                                        fontWeight: t.bold ? 700 : 400,
                                        fontStyle: t.italic ? "italic" : "normal",
                                        textDecoration: t.underline ? "underline" : "none",
                                        textAlign: t.align,
                                      }}
                                    >
                                      {t.text}
                                    </div>
                                  ))}
                                  {pg.stickies.map((sn, snIdx) => (
                                    <div
                                      key={`${sn.id}-${snIdx}`}
                                      className="pointer-events-none absolute overflow-hidden rounded border p-2 shadow-sm"
                                      style={{
                                        left: `${sn.x}px`,
                                        top: `${sn.y}px`,
                                        width: sn.collapsed ? "auto" : `${sn.w}px`,
                                        height: sn.collapsed ? "auto" : `${sn.h}px`,
                                        backgroundColor: sn.bg,
                                        borderColor: sn.border,
                                        color: sn.ink,
                                        fontSize: "14px",
                                      }}
                                    >
                                      {sn.collapsed ? (
                                        <span className="font-semibold">Sticky note</span>
                                      ) : (
                                        <div className="whitespace-pre-wrap break-words leading-snug">
                                          {sn.text || "Sticky note"}
                                        </div>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : rawMarkdownMode ? (
                  <div className="relative flex flex-col">
                    <div
                      className="sticky top-0 z-30 mb-3 flex flex-col gap-2 py-1.5"
                      style={{ backgroundColor: "var(--bg-canvas)" }}
                    >
                      <div
                        className="flex flex-wrap items-center justify-between gap-2 border-y py-1.5"
                        style={{ borderColor: "var(--border-subtle)" }}
                      >
                        <div className="flex items-center gap-2 text-[12.5px] font-medium text-[var(--text-secondary)]">
                          <SourceCodeGlyph size={14} className="text-[var(--accent)]" />
                          <span>Raw Markdown Source (.md)</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {editorUtilityControls}
                          <button
                            type="button"
                            onClick={() => setRawMarkdownMode(false)}
                            className="min-h-[34px] rounded-md px-2.5 text-[12px] font-semibold"
                            style={{
                              backgroundColor: "var(--accent)",
                              color: "var(--accent-fg)",
                            }}
                          >
                            Done Editing Source
                          </button>
                        </div>
                      </div>
                      {findBarElement}
                    </div>

                {wikiTrigger && (
                  <div
                    role="listbox"
                    aria-label="Link note suggestions"
                    className="surface-pop mb-2 w-72 max-w-full rounded-md border p-1 shadow-xl"
                    style={{
                      backgroundColor: "var(--bg-elevated)",
                      borderColor: "var(--accent)",
                    }}
                  >
                    <p className="px-2 py-1 text-[10.5px] font-semibold uppercase tracking-[0.05em] text-[var(--text-secondary)]">
                      Link Note {wikiTrigger.query ? `"${wikiTrigger.query}"` : ""}
                    </p>
                    {wikiCandidates.map((cand, idx) => {
                      const isActive =
                        idx === Math.min(wikiIndex, wikiCandidates.length - 1);
                      const folderLabel = cand.folderId
                        ? folderNameMap.get(cand.folderId) ?? "Folder"
                        : "All Notes";
                      return (
                        <button
                          key={cand.id}
                          type="button"
                          role="option"
                          aria-selected={isActive}
                          onMouseDown={(e) => {
                            e.preventDefault();
                            insertRawWikiLinkCandidate(cand);
                          }}
                          className="flex min-h-[34px] w-full items-center justify-between gap-2 rounded px-2 text-left text-[12.5px]"
                          style={{
                            backgroundColor: isActive
                              ? "var(--surface-selected)"
                              : "transparent",
                            color: isActive ? "var(--accent)" : "var(--text-primary)",
                          }}
                        >
                          <span className="truncate font-medium">{cand.title}</span>
                          <span className="shrink-0 text-[11px] text-[var(--text-secondary)]">
                            {folderLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                <label htmlFor="note-raw-markdown-textarea" className="sr-only">
                  Raw Markdown content
                </label>
                <textarea
                  id="note-raw-markdown-textarea"
                  ref={rawTextareaRef}
                  value={content}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setContent(nextVal);
                    contentRef.current = nextVal;
                    setWikiTrigger(
                      detectActiveWikiTrigger(nextVal, e.target.selectionStart)
                    );
                    setWikiIndex(0);
                    scheduleSave();
                  }}
                  onKeyDown={(e) => {
                    if (wikiTrigger && wikiCandidates.length > 0) {
                      if (e.key === "ArrowDown") {
                        e.preventDefault();
                        setWikiIndex((prev) => (prev + 1) % wikiCandidates.length);
                      } else if (e.key === "ArrowUp") {
                        e.preventDefault();
                        setWikiIndex(
                          (prev) =>
                            (prev - 1 + wikiCandidates.length) %
                            wikiCandidates.length
                        );
                      } else if (e.key === "Enter" || e.key === "Tab") {
                        e.preventDefault();
                        const cand =
                          wikiCandidates[
                            Math.min(wikiIndex, wikiCandidates.length - 1)
                          ];
                        if (cand) insertRawWikiLinkCandidate(cand);
                      } else if (e.key === "Escape") {
                        e.preventDefault();
                        setWikiTrigger(null);
                      }
                    }
                  }}
                  onBlur={() => void flushSave()}
                  onPaste={(e) => {
                    const files = e.clipboardData?.files;
                    if (files && files.length > 0) {
                      e.preventDefault();
                      void processFiles(files);
                    }
                  }}
                  rows={18}
                  className="smooth-scroll-pane min-h-[460px] w-full resize-y rounded-md border p-4 font-mono leading-[1.6] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  style={{
                    backgroundColor: "var(--bg-canvas)",
                    borderColor: "var(--border-subtle)",
                    fontSize: `${editorFontPx}px`,
                  }}
                  placeholder="# Heading..."
                />
              </div>
            ) : (
              <Suspense
                fallback={
                  <div
                    aria-busy="true"
                    aria-label="Loading document editor"
                    className="flex min-h-[460px] flex-col gap-3 rounded-md border p-6"
                    style={{
                      backgroundColor: "var(--bg-canvas)",
                      borderColor: "var(--border-subtle)",
                    }}
                  >
                    <div
                      className="h-5 w-48 animate-pulse rounded"
                      style={{ backgroundColor: "var(--bg-chrome)" }}
                    />
                    <div
                      className="h-4 w-full animate-pulse rounded"
                      style={{ backgroundColor: "var(--bg-chrome)" }}
                    />
                    <div
                      className="h-4 w-5/6 animate-pulse rounded"
                      style={{ backgroundColor: "var(--bg-chrome)" }}
                    />
                  </div>
                }
              >
                <LazyRichDocumentEditor
                  ref={richEditorRef}
                  initialMarkdown={content}
                  noteTitle={title}
                  noteTags={note.tags}
                  fontClass={fontClass}
                  editorFontPx={editorFontPx}
                  widthMode={widthMode}
                  paperStyle={paperStyle}
                  allNotes={allNotes}
                  currentNoteId={note.id}
                  folders={folders}
                  findOpen={findOpen}
                  findQuery={findQuery}
                  activeMatchIdx={safeActiveMatchIdx}
                  onFindMetrics={handleFindMetrics}
                  onMarkdownChange={handleDocumentMarkdownChange}
                  onBlurSave={() => void flushSave()}
                  onUploadFiles={(files) => void processFiles(files)}
                  onOpenWikiLink={handleOpenWikiLink}
                  onOpenAttachmentUrl={handleOpenAttachmentUrl}
                  onOpenImageLightbox={handleOpenImageLightbox}
                  utilityControls={editorUtilityControls}
                  findBarSlot={findBarElement}
                  saveState={saveState}
                  onScrollToTop={() => {
                    editorRootRef.current
                      ?.closest("#main-content")
                      ?.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                />
              </Suspense>
            )}
          </div>
        </div>
          );
        })()}

        {/* Detected inline dated checklist tasks (@today, @tomorrow, @dec 25, @YYYY-MM-DD) */}
        {onCreateCalendarTask && datedChecklistTasks.length > 0 && (
          <div
            role="region"
            aria-label="Detected dated checklist tasks"
            className="mt-2.5 flex flex-wrap items-center gap-2 rounded-md border px-3 py-2 text-[12px]"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-chrome)",
            }}
          >
            <span className="font-semibold text-[var(--text-secondary)]">
              Calendar dates:
            </span>
            {datedChecklistTasks.map((cand) => {
              const key = `${cand.title.toLowerCase()}|${cand.dueDate}`;
              const alreadyAdded = calendarTasks.some(
                (t) =>
                  t.dueDate === cand.dueDate &&
                  t.title.trim().toLowerCase() === cand.title.toLowerCase()
              );
              const busy = addingInlineTaskKey === key;
              return (
                <div
                  key={key}
                  className="inline-flex items-center gap-1.5 rounded border px-2 py-1"
                  style={{
                    borderColor: alreadyAdded ? "var(--border-subtle)" : "var(--accent)",
                    backgroundColor: "var(--bg-canvas)",
                  }}
                >
                  <span className="max-w-[200px] truncate font-medium text-[var(--text-primary)]">
                    {cand.title}
                  </span>
                  <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                    {cand.dateLabel}
                  </span>
                  {alreadyAdded ? (
                    <span className="rounded px-1.5 py-0.5 text-[10.5px] font-semibold text-[var(--text-secondary)]">
                      Added
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setAddingInlineTaskKey(key);
                        void onCreateCalendarTask({
                          title: cand.title,
                          dueDate: cand.dueDate,
                          category: "important",
                          noteId: note.id,
                          recurrence: "none",
                        }).finally(() => setAddingInlineTaskKey(null));
                      }}
                      className="ui-press cursor-pointer rounded px-2 py-0.5 text-[11px] font-semibold disabled:opacity-60"
                      style={{
                        backgroundColor: "var(--accent)",
                        color: "var(--accent-fg)",
                      }}
                    >
                      {busy ? "Adding..." : "Add to Calendar"}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Status & Zoom footer bar */}
        {desktopPrefs.showWordCountBar && (
          <div
            aria-label="Document statistics"
            className="mt-2.5 flex flex-wrap items-center justify-between gap-2 px-1 text-[12px] text-[var(--text-secondary)]"
          >
            <div className="flex flex-wrap items-center gap-3 tabular-nums">
              <span>{stats.words} words</span>
              <span>{stats.chars} chars</span>
              <span>{stats.readingMinutes} min read</span>
              {desktopPrefs.showFlashcardsBtn && flashcards.length > 0 && (
                <button
                  type="button"
                  onClick={() => setFlashcardsOpen(true)}
                  aria-label={`Study ${flashcards.length} flashcards in this note`}
                  className="ui-press ui-ripple-host inline-flex min-h-[28px] cursor-pointer items-center gap-1.5 rounded border px-2 py-0.5 text-[11.5px] font-semibold hover:bg-[var(--surface-hover)]"
                  style={{
                    borderColor: "var(--accent)",
                    backgroundColor: "var(--surface-selected)",
                    color: "var(--accent)",
                  }}
                >
                  <FlashcardsGlyph size={12} />
                  <span>Study Cards ({flashcards.length})</span>
                </button>
              )}
            </div>

            <div
              role="group"
              aria-label="Content zoom"
              className="flex items-center rounded-md border"
              style={{
                borderColor: "var(--border-subtle)",
                backgroundColor: "var(--bg-chrome)",
              }}
            >
              <button
                type="button"
                aria-label="Zoom out content"
                title="Zoom out (Ctrl+-)"
                disabled={contentZoom <= MIN_CONTENT_ZOOM + 0.001}
                onClick={() => stepContentZoom(-KEYBOARD_ZOOM_STEP)}
                className="ui-press ui-ripple-host flex min-h-[30px] min-w-[28px] items-center justify-center rounded-l-md text-[13.5px] font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] disabled:opacity-40"
              >
                -
              </button>
              <button
                type="button"
                aria-label="Reset content zoom"
                title="Reset zoom to 100% (Ctrl+0)"
                onClick={() => applyContentZoom(1)}
                className="ui-press ui-ripple-host min-h-[30px] px-2 text-[11.5px] font-semibold tabular-nums text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
              >
                {zoomPercent}%
              </button>
              <button
                type="button"
                aria-label="Zoom in content"
                title="Zoom in (Ctrl++)"
                disabled={contentZoom >= MAX_CONTENT_ZOOM - 0.001}
                onClick={() => stepContentZoom(KEYBOARD_ZOOM_STEP)}
                className="ui-press ui-ripple-host flex min-h-[30px] min-w-[28px] items-center justify-center rounded-r-md text-[13.5px] font-semibold text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] disabled:opacity-40"
              >
                +
              </button>
            </div>
          </div>
        )}

        {/* File attachments list (PDFs, documents, code, archives) */}
        {fileAttachments.length > 0 && (
          <section
            aria-label="Attached files"
            className="mt-6 border-t pt-5"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <h2 className="mb-3 text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
              Attached Files ({fileAttachments.length})
            </h2>
            <ul className="space-y-2">
              {fileAttachments.map((att) => {
                const isPdf = isPdfAttachment(att);
                const badge = getFileBadgeLabel(att.filename, att.mimeType);
                return (
                  <li
                    key={att.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2"
                    style={{
                      borderColor: "var(--border-subtle)",
                      backgroundColor: "var(--bg-chrome)",
                    }}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <span
                        className="shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10.5px] font-bold"
                        style={{
                          borderColor: "var(--border-subtle)",
                          backgroundColor: "var(--bg-elevated)",
                          color: isPdf ? "var(--accent)" : "var(--ink-blue)",
                        }}
                      >
                        {badge}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-medium text-[var(--text-primary)]">
                          {att.filename}
                        </p>
                        <p className="text-[11px] text-[var(--text-secondary)] tabular-nums">
                          {formatFileSize(att.sizeBytes)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {isPdf && (
                        <button
                          type="button"
                          onClick={() => setPdfPreviewAttachment(att)}
                          className="min-h-[34px] rounded border px-2.5 text-[12px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                          style={{ borderColor: "var(--border-subtle)" }}
                        >
                          Preview PDF
                        </button>
                      )}
                      <a
                        href={`${att.url}?download=1`}
                        download={att.filename}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded border px-2.5 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                        style={{ borderColor: "var(--border-subtle)" }}
                      >
                        <DownloadGlyph size={13} />
                        <span>Download</span>
                      </a>
                      <button
                        type="button"
                        aria-label={`Remove ${att.filename}`}
                        onClick={() => void handleRemoveAttachment(att)}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded hover:bg-[var(--danger-hover-bg)]"
                        style={{ color: "var(--danger)" }}
                      >
                        <TrashGlyph size={14} />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {/* Image attachments gallery */}
        {imageAttachments.length > 0 && (
          <section
            aria-label="Image attachments"
            className="mt-6 border-t pt-5"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <h2 className="mb-3 text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
              Attached Images ({imageAttachments.length})
            </h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {imageAttachments.map((att) => (
                <div
                  key={att.id}
                  className="overflow-hidden rounded-md border"
                  style={{
                    borderColor: "var(--border-subtle)",
                    backgroundColor: "var(--bg-chrome)",
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setLightboxAttachment(att)}
                    aria-label={`Preview ${att.filename}`}
                    className="block w-full overflow-hidden"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={att.url}
                      alt={att.filename}
                      width={att.width ?? 320}
                      height={att.height ?? 240}
                      className="aspect-[4/3] w-full object-cover"
                    />
                  </button>
                  <div className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                    <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-[var(--text-primary)]">
                      {att.filename}
                    </span>
                    <button
                      type="button"
                      aria-label={`Remove ${att.filename}`}
                      onClick={() => void handleRemoveAttachment(att)}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded hover:bg-[var(--danger-hover-bg)]"
                      style={{ color: "var(--danger)" }}
                    >
                      <TrashGlyph size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Backlinks referencing this note via [[Note Title]] */}
        <section
          aria-label="Backlinks referencing this note"
          className="mt-6 border-t pt-4"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <button
            type="button"
            aria-expanded={backlinksOpen}
            onClick={() => setBacklinksOpen((v) => !v)}
            className="flex w-full items-center justify-between gap-2 rounded py-1 text-left"
          >
            <span className="flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
              <LinkGlyph size={13} className="text-[var(--accent)]" />
              <span>Backlinks ({backlinks.length})</span>
            </span>
            <ChevronDownGlyph
              size={13}
              className={`text-[var(--text-secondary)] transition-transform ${
                backlinksOpen ? "rotate-180" : ""
              }`}
            />
          </button>

          {backlinksOpen && (
            <div className="mt-2">
              {backlinks.length === 0 ? (
                <p className="text-[12.5px] text-[var(--text-secondary)]">
                  No other notes link here yet. Type <code className="font-mono">[[{title || "Note Title"}]]</code> inside a note to link it.
                </p>
              ) : (
                <ul className="space-y-2">
                  {backlinks.map((entry) => (
                    <li key={entry.note.id}>
                      <button
                        type="button"
                        onClick={() => {
                          void flushSave();
                          onOpenNoteById(entry.note.id);
                        }}
                        className="w-full rounded-md border px-3 py-2 text-left transition-colors hover:bg-[var(--surface-hover)]"
                        style={{
                          borderColor: "var(--border-subtle)",
                          backgroundColor: "var(--bg-chrome)",
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex min-w-0 items-center gap-1.5 text-[13px] font-semibold text-[var(--text-primary)]">
                            {entry.isLocked && (
                              <LockGlyph size={12} className="shrink-0 text-[var(--accent)]" />
                            )}
                            <span className="truncate">{entry.note.title}</span>
                          </span>
                          <span className="shrink-0 text-[11px] text-[var(--text-secondary)]">
                            {entry.folderName ?? "All Notes"}
                          </span>
                        </div>
                        {entry.snippet && (
                          <p className="mt-1 truncate text-[12px] text-[var(--text-secondary)]">
                            {entry.snippet}
                          </p>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
        </div>

        {/* In-app Split PDF / Split-Note Drawer (side-by-side on lg+, slide-over on compact) */}
        {(pdfPreviewAttachment || splitNote) && (
          <>
            <div
              className="backdrop-fade fixed inset-0 z-40 bg-black/55 lg:hidden"
              aria-hidden="true"
              onClick={() => {
                setPdfPreviewAttachment(null);
                setSplitNoteId(null);
              }}
            />
            <div
              role="separator"
              tabIndex={0}
              aria-orientation="vertical"
              aria-label="Resize split preview drawer"
              aria-valuemin={32}
              aria-valuemax={62}
              aria-valuenow={pdfSplitPercent}
              title="Drag or use arrow keys to resize split pane"
              onPointerDown={(e: ReactPointerEvent<HTMLDivElement>) => {
                e.preventDefault();
                pdfSplitDragRef.current = true;
                e.currentTarget.setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e: ReactPointerEvent<HTMLDivElement>) => {
                if (!pdfSplitDragRef.current) return;
                const container = pdfSplitContainerRef.current;
                if (!container) return;
                const rect = container.getBoundingClientRect();
                if (rect.width <= 0) return;
                const pct = ((rect.right - e.clientX) / rect.width) * 100;
                setPdfSplitPercent(
                  Math.round(Math.max(32, Math.min(62, pct)))
                );
              }}
              onPointerUp={(e: ReactPointerEvent<HTMLDivElement>) => {
                pdfSplitDragRef.current = false;
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
              }}
              onPointerCancel={(e: ReactPointerEvent<HTMLDivElement>) => {
                pdfSplitDragRef.current = false;
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowLeft") {
                  e.preventDefault();
                  setPdfSplitPercent((p) => Math.min(62, p + 3));
                } else if (e.key === "ArrowRight") {
                  e.preventDefault();
                  setPdfSplitPercent((p) => Math.max(32, p - 3));
                }
              }}
              className="hidden w-2 shrink-0 cursor-col-resize items-center justify-center self-stretch hover:bg-[var(--surface-hover)] focus:outline-none focus-visible:bg-[var(--surface-selected)] lg:flex"
            >
              <span
                aria-hidden="true"
                className="h-10 w-1 rounded-[2px]"
                style={{ backgroundColor: "var(--border-control)" }}
              />
            </div>

            {pdfPreviewAttachment ? (
              <aside
                role="region"
                aria-label={`PDF preview drawer: ${pdfPreviewAttachment.filename}`}
                style={
                  {
                    "--pdf-drawer-width": `${pdfSplitPercent}%`,
                    backgroundColor: "var(--bg-elevated)",
                    borderColor: "var(--border-subtle)",
                  } as CSSProperties
                }
                className="pdf-split-drawer fixed inset-y-0 right-0 z-50 flex w-full max-w-[92vw] flex-col border-l p-3 shadow-2xl lg:sticky lg:inset-auto lg:top-0 lg:z-auto lg:h-[calc(100vh-76px)] lg:max-w-none lg:shrink-0 lg:shadow-none"
              >
                <div
                  className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b pb-2"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <FileDocGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                    {fileAttachments.filter(isPdfAttachment).length > 1 ? (
                      <select
                        id="note-pdf-attachment-select"
                        name="pdfAttachment"
                        aria-label="Select attached PDF"
                        value={pdfPreviewAttachment.id}
                        onChange={(e) => {
                          const found = fileAttachments.find(
                            (a) => a.id === e.target.value
                          );
                          if (found) setPdfPreviewAttachment(found);
                        }}
                        className="min-h-[34px] max-w-full flex-1 truncate rounded border px-2 text-[12.5px] font-semibold text-[var(--text-primary)]"
                        style={{
                          backgroundColor: "var(--bg-canvas)",
                          borderColor: "var(--border-subtle)",
                        }}
                      >
                        {fileAttachments.filter(isPdfAttachment).map((pdf) => (
                          <option key={pdf.id} value={pdf.id}>
                            {pdf.filename}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="truncate text-[13px] font-semibold text-[var(--text-primary)]">
                        {pdfPreviewAttachment.filename}
                      </span>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <a
                      href={pdfPreviewAttachment.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="Open PDF in external tab"
                      title="Open PDF in new tab"
                      className="flex h-8 w-8 items-center justify-center rounded border text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                      style={{ borderColor: "var(--border-subtle)" }}
                    >
                      <ExternalLinkGlyph size={14} />
                    </a>
                    <a
                      href={`${pdfPreviewAttachment.url}?download=1`}
                      download={pdfPreviewAttachment.filename}
                      aria-label={`Download ${pdfPreviewAttachment.filename}`}
                      title="Download PDF"
                      className="flex h-8 w-8 items-center justify-center rounded border text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                      style={{ borderColor: "var(--border-subtle)" }}
                    >
                      <DownloadGlyph size={14} />
                    </a>
                    <button
                      ref={pdfCloseButtonRef}
                      type="button"
                      onClick={() => setPdfPreviewAttachment(null)}
                      aria-label="Close PDF drawer"
                      title="Close PDF drawer (Esc)"
                      className="flex h-8 w-8 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                    >
                      <CloseGlyph size={15} />
                    </button>
                  </div>
                </div>

                <div
                  onPointerEnter={() => {
                    pdfUserInteractingRef.current = true;
                  }}
                  onPointerLeave={() => {
                    pdfUserInteractingRef.current = false;
                  }}
                  onPointerDown={() => {
                    pdfUserInteractingRef.current = true;
                  }}
                  className="flex min-h-0 flex-1"
                >
                  <iframe
                    ref={pdfIframeRef}
                    tabIndex={-1}
                    src={pdfPreviewAttachment.url}
                    title={pdfPreviewAttachment.filename}
                    width="100%"
                    height="680"
                    onLoad={() => {
                      if (!pdfUserInteractingRef.current) {
                        window.focus();
                        pdfCloseButtonRef.current?.focus({ preventScroll: true });
                      }
                    }}
                    className="min-h-0 w-full flex-1 rounded border"
                    style={{
                      borderColor: "var(--border-subtle)",
                      backgroundColor: "#ffffff",
                    }}
                  />
                </div>
              </aside>
            ) : splitNote ? (
              <aside
                role="region"
                aria-label={`Split reference note: ${splitNote.title}`}
                style={
                  {
                    "--pdf-drawer-width": `${pdfSplitPercent}%`,
                    backgroundColor: "var(--bg-elevated)",
                    borderColor: "var(--border-subtle)",
                  } as CSSProperties
                }
                className="pdf-split-drawer fixed inset-y-0 right-0 z-50 flex w-full max-w-[92vw] flex-col border-l p-3 shadow-2xl lg:sticky lg:inset-auto lg:top-0 lg:z-auto lg:h-[calc(100vh-76px)] lg:max-w-none lg:shrink-0 lg:shadow-none"
              >
                <div
                  className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b pb-2"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <SplitPaneGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                    <div className="min-w-0">
                      <p className="truncate text-[13.5px] font-bold text-[var(--text-primary)]">
                        {splitNote.title}
                      </p>
                      <p className="truncate text-[11px] text-[var(--text-secondary)]">
                        {(splitNote.folderId
                          ? folders.find((f) => f.id === splitNote.folderId)?.name
                          : null) ?? "All Notes"}{" "}
                        | Reference
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        void flushSave();
                        const targetId = splitNote.id;
                        setSplitNoteId(null);
                        onOpenNoteById(targetId);
                      }}
                      className="flex min-h-[30px] cursor-pointer items-center gap-1 rounded border px-2 text-[11.5px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                      style={{ borderColor: "var(--border-subtle)" }}
                      title="Switch main editor to this note"
                    >
                      <ExternalLinkGlyph size={12} />
                      <span>Open as Main</span>
                    </button>
                    <button
                      ref={splitCloseButtonRef}
                      type="button"
                      onClick={() => setSplitNoteId(null)}
                      aria-label="Close split note"
                      title="Close split view (Esc)"
                      className="flex h-8 w-8 cursor-pointer items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                    >
                      <CloseGlyph size={15} />
                    </button>
                  </div>
                </div>

                {splitNoteIsLocked ? (
                  <div
                    className="flex flex-1 flex-col items-center justify-center gap-3 rounded-md border p-5 text-center"
                    style={{
                      backgroundColor: "var(--bg-canvas)",
                      borderColor: "var(--border-subtle)",
                    }}
                  >
                    <LockGlyph size={20} className="text-[var(--accent)]" />
                    <p className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                      This reference note is locked.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        void flushSave();
                        const targetId = splitNote.id;
                        setSplitNoteId(null);
                        onOpenNoteById(targetId);
                      }}
                      className="min-h-[34px] cursor-pointer rounded px-3 text-[12.5px] font-semibold"
                      style={{
                        backgroundColor: "var(--accent)",
                        color: "var(--accent-fg)",
                      }}
                    >
                      Unlock & Open
                    </button>
                  </div>
                ) : (
                  <div
                    className="smooth-scroll-pane min-h-0 flex-1 overflow-y-auto rounded-md border p-4"
                    style={{
                      backgroundColor: "var(--bg-canvas)",
                      borderColor: "var(--border-subtle)",
                    }}
                  >
                    <div
                      className={`tiptap-doc ${fontClass}`}
                      onClick={(e) => {
                        const target = e.target as HTMLElement | null;
                        const wikiEl = target?.closest?.(
                          "[data-wiki-link]"
                        ) as HTMLElement | null;
                        if (wikiEl) {
                          const wikiTarget = wikiEl.getAttribute("data-target") || "";
                          if (wikiTarget) {
                            e.preventDefault();
                            handleOpenWikiLink(wikiTarget);
                          }
                          return;
                        }
                        const anchor = target?.closest?.(
                          "a[href]"
                        ) as HTMLAnchorElement | null;
                        if (!anchor) return;
                        const href = anchor.getAttribute("href") || "";
                        if (!href) return;
                        e.preventDefault();
                        if (href.startsWith("/api/attachments/")) {
                          const splitAtt = splitNote.attachments.find(
                            (a) => a.url === href
                          );
                          if (splitAtt && isPdfAttachment(splitAtt)) {
                            setSplitNoteId(null);
                            setPdfPreviewAttachment(splitAtt);
                            return;
                          }
                          handleOpenAttachmentUrl(
                            href,
                            anchor.textContent || "attachment"
                          );
                          return;
                        }
                        void openExternalUrl(href);
                      }}
                      dangerouslySetInnerHTML={{ __html: splitNoteHtml }}
                    />
                  </div>
                )}
              </aside>
            ) : null}
          </>
        )}
      </div>

      {/* Clean print-only formatted document */}
      <article className="print-only mx-auto max-w-3xl space-y-3 p-6 text-[15px] leading-[1.65] text-[#1c1b1a]">
        <header className="border-b border-[#c9c3ba] pb-3">
          <h1 className="text-[24px] font-bold text-[#1c1b1a]">
            {title || "Untitled Note"}
          </h1>
          <p className="mt-1 text-[12px] text-[#57534e]">
            {parentFolder ? parentFolder.name : "All Notes"} | {updatedLabel}
            {note.tags.length > 0
              ? ` | ${note.tags.map((t) => `#${t}`).join(" ")}`
              : ""}
          </p>
        </header>
        <div
          className="tiptap-doc space-y-2"
          dangerouslySetInnerHTML={{ __html: printHtml }}
        />
      </article>

      <FlashcardStudyModal
        open={flashcardsOpen}
        noteTitle={title || note.title}
        cards={flashcards}
        onClose={() => setFlashcardsOpen(false)}
        onInsertSampleCard={handleInsertSampleFlashcard}
        onDeckComplete={(total) => onFlashcardDeckComplete?.(total)}
      />

      {/* Version History modal */}
      {historyOpen && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="backdrop-fade fixed inset-0 bg-black/50"
            aria-hidden="true"
            onClick={() => setHistoryOpen(false)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Note version history"
            className="surface-pop relative z-10 flex max-h-[85vh] w-full max-w-lg flex-col rounded-lg border p-5 shadow-2xl"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-[16px] font-bold text-[var(--text-primary)]">
                Version History
              </h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCreateSnapshot()}
                  className="min-h-[36px] rounded-md px-3 text-[12.5px] font-semibold"
                  style={{
                    backgroundColor: "var(--accent)",
                    color: "var(--accent-fg)",
                  }}
                >
                  Save Snapshot Now
                </button>
                <button
                  type="button"
                  aria-label="Close version history"
                  onClick={() => setHistoryOpen(false)}
                  className="flex h-9 w-9 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                >
                  <CloseGlyph size={16} />
                </button>
              </div>
            </div>

            {historyError && (
              <p role="alert" className="mb-3 text-[13px]" style={{ color: "var(--danger)" }}>
                {historyError}
              </p>
            )}

            {historyLoading ? (
              <p className="py-6 text-center text-[13.5px] text-[var(--text-secondary)]">
                Loading snapshots...
              </p>
            ) : revisions.length === 0 ? (
              <p className="py-6 text-center text-[13.5px] text-[var(--text-secondary)]">
                No snapshots yet. Snapshots save automatically as you edit or when you click Save Snapshot Now.
              </p>
            ) : (
              <ul className="smooth-scroll-pane max-h-[55vh] space-y-2 overflow-y-auto pr-1">
                {revisions.map((rev) => (
                  <li
                    key={rev.id}
                    className="flex items-start justify-between gap-3 rounded-md border p-3"
                    style={{
                      borderColor: "var(--border-subtle)",
                      backgroundColor: "var(--bg-canvas)",
                    }}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13.5px] font-semibold text-[var(--text-primary)]">
                        {rev.title}
                      </p>
                      <p className="text-[11.5px] text-[var(--text-secondary)]">
                        {new Date(rev.createdAt).toLocaleString()} | {rev.content.length} chars
                      </p>
                      <p className="mt-1 line-clamp-2 text-[12px] text-[var(--text-secondary)]">
                        {rev.content.slice(0, 140) || "Empty note"}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={restoringRevId === rev.id}
                      onClick={() => void handleRestoreRevision(rev.id)}
                      className="min-h-[36px] shrink-0 rounded-md border px-3 text-[12.5px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-50"
                      style={{ borderColor: "var(--border-control)" }}
                    >
                      {restoringRevId === rev.id ? "Restoring..." : "Restore"}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* Save note as template modal */}
      {templateModalOpen && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="backdrop-fade fixed inset-0 bg-black/50"
            aria-hidden="true"
            onClick={() => setTemplateModalOpen(false)}
          />
          <form
            role="dialog"
            aria-modal="true"
            aria-label="Save note as template"
            onSubmit={(e) => {
              e.preventDefault();
              void handleConfirmSaveTemplate();
            }}
            className="surface-pop relative z-10 w-full max-w-md rounded-lg border p-5 shadow-2xl"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <h2 className="mb-3 text-[16px] font-bold text-[var(--text-primary)]">
              Save as Template
            </h2>
            <label
              htmlFor="editor-template-name"
              className="mb-1.5 block text-[13px] font-medium text-[var(--text-secondary)]"
            >
              Template name
            </label>
            <input
              id="editor-template-name"
              type="text"
              value={templateNameInput}
              onChange={(e) => setTemplateNameInput(e.target.value)}
              autoFocus
              className="mb-3 min-h-[42px] w-full rounded-md border px-3 text-[14px] text-[var(--text-primary)]"
              style={{
                backgroundColor: "var(--bg-canvas)",
                borderColor: "var(--border-control)",
              }}
            />
            {templateError && (
              <p role="alert" className="mb-3 text-[13px]" style={{ color: "var(--danger)" }}>
                {templateError}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTemplateModalOpen(false)}
                className="min-h-[40px] rounded-md border px-3.5 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingTemplate}
                className="min-h-[40px] rounded-md px-4 text-[13px] font-semibold disabled:opacity-50"
                style={{
                  backgroundColor: "var(--accent)",
                  color: "var(--accent-fg)",
                }}
              >
                {savingTemplate ? "Saving..." : "Save Template"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Image preview lightbox */}
      {lightboxAttachment && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="backdrop-fade fixed inset-0 bg-black/75"
            aria-hidden="true"
            onClick={() => setLightboxAttachment(null)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Image preview: ${lightboxAttachment.filename}`}
            className="surface-pop relative z-10 max-h-[90vh] max-w-4xl overflow-hidden rounded-lg border p-3 shadow-2xl"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <div className="mb-2 flex items-center justify-between gap-4">
              <span className="truncate text-[13.5px] font-semibold text-[var(--text-primary)]">
                {lightboxAttachment.filename}
              </span>
              <button
                type="button"
                onClick={() => setLightboxAttachment(null)}
                aria-label="Close image preview"
                className="flex h-10 w-10 items-center justify-center rounded-md text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
              >
                <CloseGlyph size={16} />
              </button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={lightboxAttachment.url}
              alt={lightboxAttachment.filename}
              width={lightboxAttachment.width ?? 800}
              height={lightboxAttachment.height ?? 600}
              className="max-h-[75vh] w-auto max-w-full rounded object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}

export const NoteEditor = memo(NoteEditorInner);
