"use client";

import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type {
  AttachmentItem,
  CalendarTaskCategory,
  CalendarTaskItem,
  CalendarTaskRecurrence,
  FolderItem,
  FolderTabColor,
  LayoutMode,
  NoteItem,
  NoteTemplateItem,
  SelectionEntry,
  SortMode,
  ThemeId,
  ViewMode,
  WorkspaceData,
} from "@/types/notes";
import { extractTitleFromMarkdown } from "@/lib/markdown";
import {
  createEmptyPenNoteDocument,
  extractPenNotePlainText,
  findFirstMatchingPenPage,
  isPenNoteContent,
  serializePenNoteContent,
} from "@/lib/sketch";
import {
  PREFS_CHANGED_EVENT,
  SORT_MODE_STORAGE_KEY,
  loadMobilePrefs,
  saveMobilePrefs,
} from "@/lib/user-preferences";
import {
  INITIAL_MOBILE_UPDATE_PROGRESS,
  MOBILE_APP_VERSION,
  MOBILE_RELEASES_URL,
  cancelInAppMobileUpdate,
  checkForMobileUpdate,
  installPendingMobileUpdate,
  shouldRunAutoMobileCheck,
  startInAppMobileUpdate,
  subscribeMobileUpdateProgress,
  supportsInAppMobileUpdate,
  type MobileUpdateCheckResult,
  type MobileUpdateProgress,
} from "@/lib/mobile-updater";
import { openExternalUrl } from "@/lib/external-links";
import { UpdateModal } from "@/components/UpdateModal";
import { loadCloudSyncConfig, runCloudSyncNow } from "@/lib/cloud-sync";

const PEN_PLAIN_TEXT_CACHE_MAX = 300;
const PEN_PLAIN_TEXT_CACHE = new Map<string, string>();

function getCachedPenPlainText(note: NoteItem): string {
  const key = `${note.id}:${note.updatedAt}:${note.content.length}`;
  const hit = PEN_PLAIN_TEXT_CACHE.get(key);
  if (hit !== undefined) {
    PEN_PLAIN_TEXT_CACHE.delete(key);
    PEN_PLAIN_TEXT_CACHE.set(key, hit);
    return hit;
  }
  const text = extractPenNotePlainText(note.content).toLowerCase();
  PEN_PLAIN_TEXT_CACHE.set(key, text);
  if (PEN_PLAIN_TEXT_CACHE.size > PEN_PLAIN_TEXT_CACHE_MAX) {
    const oldest = PEN_PLAIN_TEXT_CACHE.keys().next().value;
    if (oldest !== undefined) PEN_PLAIN_TEXT_CACHE.delete(oldest);
  }
  return text;
}
import { formatShortDateLabel, toLocalDateKey } from "@/lib/calendar";
import { isTaskCompletedOnDate } from "@/lib/calendar-tasks";
import { formatTimerClock, useFocusTimer } from "@/lib/useFocusTimer";
import { installGlobalClickMotion, spawnClickRipple } from "@/lib/motion";
import {
  COMPANION_CHANGED_EVENT,
  DEFAULT_COMPANION_PROFILE,
  canClaimDailyCheckIn,
  claimDailyCheckIn,
  getNextCheckInPreview,
  hydrateCompanionProfileFromServer,
  loadCompanionProfile,
  saveCompanionProfile,
  type CompanionProfileState,
} from "@/lib/companion";
import { CoinAmount, CompanionSprite } from "@/components/CompanionArt";
import type { SettingsTab } from "@/components/SettingsView";
import { StyledSelect, type StyledSelectOption } from "@/components/StyledSelect";
import { Sidebar, type DragPayload } from "@/components/Sidebar";
import { WorkspaceCompanionBanner } from "@/components/WorkspaceCompanionBanner";
import { AppWaterDropEntrance } from "@/components/AppWaterDropEntrance";
import { FileGrid } from "@/components/FileGrid";
import { ContextMenu, type ContextTarget } from "@/components/ContextMenu";
import { SyncDialog } from "@/components/SyncDialog";

const LazyCalendarView = lazy(() =>
  import("@/components/CalendarView").then((m) => ({
    default: m.CalendarView,
  }))
);

const LazySettingsView = lazy(() =>
  import("@/components/SettingsView").then((m) => ({
    default: m.SettingsView,
  }))
);

const LazyNoteEditor = lazy(() =>
  import("@/components/NoteEditor").then((m) => ({
    default: m.NoteEditor,
  }))
);

const LazyPenNoteEditor = lazy(() =>
  import("@/components/PenNoteEditor").then((m) => ({
    default: m.PenNoteEditor,
  }))
);
import {
  BackupRestoreDialog,
  DeleteConfirmDialog,
  MoveItemsDialog,
  NameDialog,
  PasscodeDialog,
  TemplatesDialog,
  type PasscodeDialogMode,
} from "@/components/Dialogs";
import { FolderIcon } from "@/components/icons/FolderIcon";
import { NoteIcon } from "@/components/icons/NoteIcon";
import {
  ArrowLeftGlyph,
  ChevronLeftGlyph,
  ChevronRightGlyph,
  CloseGlyph,
  CopyGlyph,
  FileDocGlyph,
  FolderMoveGlyph,
  GridViewGlyph,
  ListViewGlyph,
  LockGlyph,
  MenuGlyph,
  MoreHorizontalGlyph,
  PauseGlyph,
  PencilGlyph,
  PinGlyph,
  PlayGlyph,
  PlusGlyph,
  RestoreGlyph,
  SearchGlyph,
  SettingsGlyph,
  SidebarGlyph,
  StarGlyph,
  StylusPenGlyph,
  TemplateGlyph,
  TimerGlyph,
  TrashGlyph,
  UploadGlyph,
  WifiSyncGlyph,
} from "@/components/icons/UiGlyphs";

type DialogState =
  | { kind: "create-folder"; parentId: string | null }
  | { kind: "rename-folder"; folder: FolderItem }
  | { kind: "rename-note"; note: NoteItem }
  | { kind: "move-items"; title: string; items: SelectionEntry[]; initialFolderId: string | null }
  | { kind: "trash-folder"; folder: FolderItem }
  | { kind: "trash-note"; note: NoteItem }
  | { kind: "permanent-delete"; items: SelectionEntry[]; label: string }
  | { kind: "empty-trash" }
  | { kind: "templates" }
  | { kind: "save-template"; note: NoteItem }
  | { kind: "backup" }
  | { kind: "sync" }
  | {
      kind: "passcode";
      mode: PasscodeDialogMode;
      entityType: "folder" | "note";
      entityId: string;
      entityName: string;
      onVerified?: (justUnlocked: {
        entityType: "folder" | "note";
        entityId: string;
      }) => void;
    }
  | null;

const THEME_OPTIONS: Array<StyledSelectOption<ThemeId>> = [
  { id: "light", label: "Theme: Light", bg: "#ffffff", accent: "#833f4d" },
  { id: "sepia", label: "Theme: Warm Paper", bg: "#f7f3ea", accent: "#7d3947" },
  { id: "slate", label: "Theme: Slate", bg: "#131922", accent: "#e29aa8" },
  { id: "dark", label: "Theme: Dark", bg: "#161618", accent: "#d48a98" },
].map((t) => ({
  value: t.id as ThemeId,
  label: t.label,
  swatch: { bg: t.bg, accent: t.accent },
}));

const SORT_OPTIONS: Array<StyledSelectOption<SortMode>> = [
  { value: "name", label: "Sort: Name" },
  { value: "updated", label: "Sort: Updated" },
];

const TAB_SWATCHES: Array<{ id: FolderTabColor; label: string }> = [
  { id: "burgundy", label: "Burgundy" },
  { id: "slate", label: "Slate" },
  { id: "sage", label: "Sage" },
  { id: "ochre", label: "Ochre" },
  { id: "plum", label: "Plum" },
];

function isValidTheme(val: string | undefined): val is ThemeId {
  return val === "light" || val === "sepia" || val === "slate" || val === "dark";
}

export function NotesWorkspace() {
  const [folders, setFolders] = useState<FolderItem[]>([]);
  const [notes, setNotes] = useState<NoteItem[]>([]);
  const [trashedFolders, setTrashedFolders] = useState<FolderItem[]>([]);
  const [trashedNotes, setTrashedNotes] = useState<NoteItem[]>([]);
  const [templates, setTemplates] = useState<NoteTemplateItem[]>([]);
  const [calendarTasks, setCalendarTasks] = useState<CalendarTaskItem[]>([]);
  const [unlockedFolderIds, setUnlockedFolderIds] = useState<Set<string>>(
    () => new Set()
  );
  const [unlockedNoteIds, setUnlockedNoteIds] = useState<Set<string>>(
    () => new Set()
  );
  const [dismissedCheerId, setDismissedCheerId] = useState(0);
  const focusTimer = useFocusTimer();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");

  const [viewMode, setViewMode] = useState<ViewMode>("browse");
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTab>("companion");
  const [companionProfile, setCompanionProfile] = useState<CompanionProfileState>(
    DEFAULT_COMPANION_PROFILE
  );
  const [companionHydrated, setCompanionHydrated] = useState(false);

  useEffect(() => {
    const sync = () => {
      setCompanionProfile(loadCompanionProfile());
      setCompanionHydrated(true);
    };
    const timer = window.setTimeout(sync, 0);
    window.addEventListener(COMPANION_CHANGED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(COMPANION_CHANGED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [openTabIds, setOpenTabIds] = useState<string[]>([]);
  const [noteHistory, setNoteHistory] = useState<{ stack: string[]; index: number }>({
    stack: [],
    index: -1,
  });
  const [inMultiWindow, setInMultiWindow] = useState<boolean>(() =>
    typeof window !== "undefined"
      ? Boolean(
          (
            window as unknown as {
              PuggyAndroid?: { isInMultiWindow?: () => boolean };
            }
          ).PuggyAndroid?.isInMultiWindow?.()
        )
      : false
  );
  const [splitFocusOverride, setSplitFocusOverride] = useState<boolean | null>(null);
  const [selectedItems, setSelectedItems] = useState<SelectionEntry[]>([]);
  const [anchorKey, setAnchorKey] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortMode, setSortMode] = useState<SortMode>(() => {
    if (typeof window === "undefined") return "name";
    try {
      return window.localStorage.getItem(SORT_MODE_STORAGE_KEY) === "updated"
        ? "updated"
        : "name";
    } catch {
      return "name";
    }
  });
  const changeSortMode = useCallback((next: SortMode) => {
    setSortMode(next);
    try {
      window.localStorage.setItem(SORT_MODE_STORAGE_KEY, next);
    } catch {
      // Ignore
    }
  }, []);

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [compactSearchOpen, setCompactSearchOpen] = useState(false);
  const [compactMoreOpen, setCompactMoreOpen] = useState(false);
  const [backExitToastVisible, setBackExitToastVisible] = useState(false);
  const [mobileUpdate, setMobileUpdate] = useState<MobileUpdateCheckResult>({
    status: "idle",
    currentVersion: MOBILE_APP_VERSION,
    availableVersion: null,
    notes: [],
    pubDate: null,
    downloadUrl: null,
    sha256: null,
    releaseUrl: MOBILE_RELEASES_URL,
    error: null,
    checkedAt: null,
  });
  const [mobileUpdateProgress, setMobileUpdateProgress] =
    useState<MobileUpdateProgress>(INITIAL_MOBILE_UPDATE_PROGRESS);
  const [updateModalForcedOpen, setUpdateModalForcedOpen] = useState(false);
  const inAppUpdateSupported = supportsInAppMobileUpdate();
  const [skippedUpdateVersion, setSkippedUpdateVersion] = useState<string | null>(
    () => loadMobilePrefs().skippedUpdateVersion
  );
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState(false);
  const [entranceActive, setEntranceActive] = useState(true);
  const handleEntranceComplete = useCallback(() => {
    setEntranceActive(false);
  }, []);

  const lastBgSyncRef = useRef<number>(0);
  const bgSyncRunningRef = useRef<boolean>(false);
  const saveBgSyncTimerRef = useRef<number | null>(null);
  const applyWorkspaceRef = useRef<(ws: WorkspaceData) => void>(() => {});
  const createNoteForIntentRef = useRef<(title?: string) => Promise<void>>(async () => {});

  const triggerBackgroundSync = useCallback(async () => {
    if (bgSyncRunningRef.current) return;
    const now = Date.now();
    if (now - lastBgSyncRef.current < 20_000) return;
    const cfg = loadCloudSyncConfig();
    if (!cfg.enabled) return;
    if (cfg.mode === "webdav" && !cfg.webdavUrl.trim()) return;
    if (cfg.mode === "peer" && (!cfg.peerUrl.trim() || !/^\d{6}$/.test(cfg.peerPin.trim()))) {
      return;
    }
    bgSyncRunningRef.current = true;
    lastBgSyncRef.current = now;
    try {
      const res = await runCloudSyncNow(cfg);
      if (res.workspace) {
        applyWorkspaceRef.current(res.workspace);
      }
    } catch {
      // Silent retry on next save or resume
    } finally {
      bgSyncRunningRef.current = false;
    }
  }, []);

  const handleCheckForMobileUpdates = useCallback(async () => {
    setMobileUpdate((prev) => ({ ...prev, status: "checking", error: null }));
    const res = await checkForMobileUpdate();
    setMobileUpdate(res);
    saveMobilePrefs({ lastUpdateCheckAt: Date.now() });
    if (res.status === "available") {
      setUpdateBannerDismissed(false);
    }
  }, []);

  const handleDownloadMobileUpdate = useCallback(
    (url: string) => {
      if (supportsInAppMobileUpdate()) {
        setUpdateBannerDismissed(false);
        setUpdateModalForcedOpen(true);
        const started = startInAppMobileUpdate(
          url,
          mobileUpdate.sha256,
          mobileUpdate.availableVersion
        );
        if (!started) {
          void openExternalUrl(url);
        }
        return;
      }
      void openExternalUrl(url);
    },
    [mobileUpdate.availableVersion, mobileUpdate.sha256]
  );

  const handleCancelMobileUpdate = useCallback(() => {
    cancelInAppMobileUpdate();
    setMobileUpdateProgress(INITIAL_MOBILE_UPDATE_PROGRESS);
  }, []);

  const handleInstallPendingMobileUpdate = useCallback(() => {
    installPendingMobileUpdate();
  }, []);

  useEffect(() => {
    return subscribeMobileUpdateProgress((next) => {
      setMobileUpdateProgress(next);
    });
  }, []);

  useEffect(() => {
    const syncSkipped = () => {
      setSkippedUpdateVersion(loadMobilePrefs().skippedUpdateVersion);
    };
    window.addEventListener(PREFS_CHANGED_EVENT, syncSkipped);
    return () => window.removeEventListener(PREFS_CHANGED_EVENT, syncSkipped);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const t = window.setTimeout(() => {
      const prefs = loadMobilePrefs();
      if (!prefs.autoCheckUpdates || !shouldRunAutoMobileCheck(prefs.lastUpdateCheckAt)) {
        return;
      }
      void checkForMobileUpdate().then((res) => {
        if (cancelled) return;
        saveMobilePrefs({ lastUpdateCheckAt: Date.now() });
        if (res.status !== "error") {
          setMobileUpdate(res);
          if (res.status === "available") {
            setUpdateBannerDismissed(false);
          }
        }
      });
    }, 4000);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, []);

  useEffect(() => {
    const onMultiWindow = (ev: Event) => {
      const detail = (ev as CustomEvent<{ active?: boolean }>).detail;
      setInMultiWindow(Boolean(detail?.active));
      setSplitFocusOverride(null);
    };
    window.addEventListener("puggy:multiwindow", onMultiWindow);
    return () => window.removeEventListener("puggy:multiwindow", onMultiWindow);
  }, []);

  useEffect(() => {
    const onVis = () => {
      if (!document.hidden && loadCloudSyncConfig().autoOnResume) {
        void triggerBackgroundSync();
      }
    };
    const t = window.setTimeout(() => {
      if (loadCloudSyncConfig().autoOnResume) {
        void triggerBackgroundSync();
      }
    }, 3500);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("visibilitychange", onVis);
      if (saveBgSyncTimerRef.current !== null) {
        window.clearTimeout(saveBgSyncTimerRef.current);
      }
    };
  }, [triggerBackgroundSync]);

  // Handle Android Launcher Shortcuts (new_note / search / focus) and Share Intents
  useEffect(() => {
    const processPendingIntent = async () => {
      const bridge = (window as unknown as {
        PuggyAndroid?: { consumePendingAndroidIntent?: () => string };
      }).PuggyAndroid;
      if (!bridge?.consumePendingAndroidIntent) return;
      let raw = "";
      try {
        raw = bridge.consumePendingAndroidIntent();
      } catch {
        return;
      }
      if (!raw) return;
      try {
        const payload = JSON.parse(raw) as {
          action?: string;
          filename?: string;
          mimeType?: string;
          base64?: string;
          text?: string;
        };
        if (payload.action === "new_note") {
          await createNoteForIntentRef.current();
          return;
        }
        if (payload.action === "search") {
          setActiveNoteId(null);
          setCompactSearchOpen(true);
          window.setTimeout(() => {
            const input = document.querySelector<HTMLInputElement>('input[type="search"]');
            input?.focus();
          }, 120);
          return;
        }
        if (payload.action === "focus") {
          setActiveNoteId(null);
          setViewMode("browse");
          try {
            localStorage.setItem("puggy-companion-collapsed", "0");
            window.dispatchEvent(new Event("puggy-companion-collapse-change"));
          } catch {
            // Ignore
          }
          if (!focusTimer.running) focusTimer.toggle();
          return;
        }
        if (
          payload.action === "share_image" ||
          payload.action === "share_pdf" ||
          payload.action === "share_text"
        ) {
          const kind =
            payload.action === "share_pdf"
              ? "pdf"
              : payload.action === "share_image"
                ? "image"
                : "text";
          const currentOpen = activeNoteId ? notes.find((n) => n.id === activeNoteId) : null;
          if (!currentOpen || !isPenNoteContent(currentOpen.content)) {
            await createNoteForIntentRef.current(
              payload.filename?.replace(/\.[^.]+$/, "") || "Shared Note"
            );
          }
          window.setTimeout(() => {
            window.dispatchEvent(
              new CustomEvent("puggy:insert-shared-media", {
                detail: {
                  kind,
                  filename: payload.filename,
                  mimeType: payload.mimeType,
                  base64: payload.base64,
                  text: payload.text,
                },
              })
            );
          }, 420);
        }
      } catch {
        // Ignore malformed intent payload
      }
    };
    const onIntent = () => void processPendingIntent();
    const timer = window.setTimeout(() => void processPendingIntent(), 500);
    window.addEventListener("puggy:android-intent", onIntent);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("puggy:android-intent", onIntent);
    };
  }, [activeNoteId, focusTimer, notes]);

  useEffect(() => {
    return installGlobalClickMotion();
  }, []);

  useEffect(() => {
    const syncVisibility = () => {
      document.documentElement.dataset.appHidden = document.hidden
        ? "true"
        : "false";
    };
    syncVisibility();
    document.addEventListener("visibilitychange", syncVisibility);
    return () => {
      document.removeEventListener("visibilitychange", syncVisibility);
      delete document.documentElement.dataset.appHidden;
    };
  }, []);

  const [contextTarget, setContextTarget] = useState<ContextTarget>(null);
  const [dialogState, setDialogState] = useState<DialogState>(null);
  const [draggedItem, setDraggedItem] = useState<DragPayload | null>(null);
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null);
  const [activeDropTarget, setActiveDropTarget] = useState<string | "root" | null>(
    null
  );
  const [importFileDragOver, setImportFileDragOver] = useState(false);

  const pendingDragRef = useRef<{
    payload: DragPayload;
    startX: number;
    startY: number;
  } | null>(null);
  const draggedItemRef = useRef<DragPayload | null>(null);
  const activeDropTargetRef = useRef<string | "root" | null>(null);
  const justDraggedRef = useRef(false);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const compactSearchInputRef = useRef<HTMLInputElement>(null);
  const compactMoreRef = useRef<HTMLDivElement>(null);
  const compactMoreTriggerRef = useRef<HTMLButtonElement>(null);
  const mobileMenuTriggerRef = useRef<HTMLButtonElement>(null);
  const mainScrollRef = useRef<HTMLElement>(null);
  const importMdInputRef = useRef<HTMLInputElement>(null);

  const theme = useSyncExternalStore<ThemeId>(
    useCallback((onStoreChange) => {
      const observer = new MutationObserver(onStoreChange);
      observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["data-theme"],
      });
      return () => observer.disconnect();
    }, []),
    () => {
      const val = document.documentElement.dataset.theme;
      return isValidTheme(val) ? val : "light";
    },
    () => "light"
  );

  const themeTransitionTimerRef = useRef<number | null>(null);
  const backPressAtRef = useRef(0);
  const backToastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (themeTransitionTimerRef.current !== null) {
        window.clearTimeout(themeTransitionTimerRef.current);
      }
      if (backToastTimerRef.current !== null) {
        window.clearTimeout(backToastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const barPalette: Record<ThemeId, { bg: string; isLight: boolean }> = {
      light: { bg: "#ffffff", isLight: true },
      sepia: { bg: "#f7f3ea", isLight: true },
      slate: { bg: "#131922", isLight: false },
      dark: { bg: "#161618", isLight: false },
    };
    const cfg = barPalette[theme];
    const win = window as Window & {
      PuggyAndroid?: { setSystemBarStyle?: (bg: string, isLight: boolean) => void };
    };
    win.PuggyAndroid?.setSystemBarStyle?.(cfg.bg, cfg.isLight);
  }, [theme]);

  const applyTheme = useCallback((next: ThemeId) => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!prefersReduced) {
      document.documentElement.classList.add("theme-transitioning");
      if (themeTransitionTimerRef.current !== null) {
        window.clearTimeout(themeTransitionTimerRef.current);
      }
      themeTransitionTimerRef.current = window.setTimeout(() => {
        document.documentElement.classList.remove("theme-transitioning");
      }, 240);
    }
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("notes-theme", next);
    } catch {
      // Ignore storage write errors in restricted browsing contexts
    }
  }, []);

  const layoutMode = useSyncExternalStore<LayoutMode>(
    useCallback((onStoreChange) => {
      const handleStorage = (event: StorageEvent) => {
        if (event.key === "notes-layout") onStoreChange();
      };
      window.addEventListener("storage", handleStorage);
      window.addEventListener("notes-layout-change", onStoreChange);
      return () => {
        window.removeEventListener("storage", handleStorage);
        window.removeEventListener("notes-layout-change", onStoreChange);
      };
    }, []),
    () => {
      try {
        const saved = localStorage.getItem("notes-layout");
        return saved === "list" ? "list" : "grid";
      } catch {
        return "grid";
      }
    },
    () => "grid"
  );

  const changeLayoutMode = useCallback((next: LayoutMode) => {
    try {
      localStorage.setItem("notes-layout", next);
    } catch {
      // Ignore storage write errors
    }
    window.dispatchEvent(new Event("notes-layout-change"));
  }, []);

  const applyWorkspace = useCallback((data: WorkspaceData) => {
    setFolders(data.folders);
    setNotes(data.notes);
    setTrashedFolders(data.trashedFolders ?? []);
    setTrashedNotes(data.trashedNotes ?? []);
    setTemplates(data.templates ?? []);
    setCalendarTasks(data.calendarTasks ?? []);
    if (data.companionProfile) {
      setCompanionProfile(hydrateCompanionProfileFromServer(data.companionProfile));
    }
  }, []);

  const announce = useCallback((message: string) => {
    setAnnouncement("");
    requestAnimationFrame(() => {
      setAnnouncement(message);
    });
  }, []);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch("/api/workspace", { cache: "no-store" });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || "Failed to load notes workspace.");
      }
      const data = (await res.json()) as WorkspaceData;
      applyWorkspace(data);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Could not connect to workspace."
      );
    } finally {
      setLoading(false);
    }
  }, [applyWorkspace]);

  useEffect(() => {
    let active = true;
    fetch("/api/workspace", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) {
          const errBody = await res.json().catch(() => ({}));
          throw new Error(errBody.error || "Failed to load notes workspace.");
        }
        return (await res.json()) as WorkspaceData;
      })
      .then((data) => {
        if (!active) return;
        applyWorkspace(data);
        setLoadError(null);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(
          err instanceof Error ? err.message : "Could not connect to workspace."
        );
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [applyWorkspace]);

  const refreshWorkspaceSilent = useCallback(async () => {
    const res = await fetch("/api/workspace", { cache: "no-store" });
    if (!res.ok) return;
    const data = (await res.json()) as WorkspaceData;
    applyWorkspace(data);
  }, [applyWorkspace]);

  useEffect(() => {
    if ((window as { __PERSONAL_NOTES_DESKTOP__?: boolean }).__PERSONAL_NOTES_DESKTOP__) {
      return;
    }
    fetch("/api/backup/auto?ensure=1", { cache: "no-store" }).catch(() => {});
  }, []);

  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const n of notes) {
      for (const tag of n.tags ?? []) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => a.tag.localeCompare(b.tag));
  }, [notes]);

  const folderMap = useMemo(
    () => new Map(folders.map((f) => [f.id, f])),
    [folders]
  );

  const currentFolder = currentFolderId
    ? folderMap.get(currentFolderId) ?? null
    : null;

  const parentFolder = currentFolder?.parentId
    ? folderMap.get(currentFolder.parentId) ?? null
    : null;

  const openNoteInTab = useCallback((noteId: string, pushHistory = true) => {
    setActiveNoteId(noteId);
    setSidebarCollapsed(true);
    setMobileMenuOpen(false);
    setOpenTabIds((prev) => {
      if (prev.includes(noteId)) return prev;
      return [...prev, noteId].slice(-6);
    });
    if (!pushHistory) return;
    setNoteHistory((prev) => {
      if (prev.index >= 0 && prev.stack[prev.index] === noteId) return prev;
      const nextStack = [...prev.stack.slice(0, prev.index + 1), noteId];
      if (nextStack.length > 40) {
        const trimmed = nextStack.slice(-40);
        return { stack: trimmed, index: trimmed.length - 1 };
      }
      return { stack: nextStack, index: nextStack.length - 1 };
    });
  }, []);

  const activeNote = useMemo(
    () => (activeNoteId ? notes.find((n) => n.id === activeNoteId) ?? null : null),
    [activeNoteId, notes]
  );
  const activeIsPenNote = Boolean(activeNote && isPenNoteContent(activeNote.content));
  const splitFocusActive = splitFocusOverride ?? inMultiWindow;

  const isTabUnlocked = useCallback(
    (n: NoteItem) =>
      !(
        (n.isLocked && !unlockedNoteIds.has(n.id)) ||
        (n.inheritedLockFolderId !== null &&
          !unlockedFolderIds.has(n.inheritedLockFolderId))
      ),
    [unlockedFolderIds, unlockedNoteIds]
  );

  const noteById = useMemo(
    () => new Map(notes.map((n) => [n.id, n])),
    [notes]
  );

  const openTabNotes = useMemo(() => {
    const visible: NoteItem[] = [];
    const seen = new Set<string>();

    for (const id of openTabIds) {
      if (seen.has(id)) continue;
      const found = noteById.get(id);
      if (found && !found.deletedAt && isTabUnlocked(found)) {
        seen.add(id);
        visible.push(found);
      }
    }
    if (activeNote && !seen.has(activeNote.id) && isTabUnlocked(activeNote)) {
      visible.push(activeNote);
    }
    return visible.slice(-6);
  }, [activeNote, isTabUnlocked, noteById, openTabIds]);

  const canGoBackNote = useMemo(() => {
    for (let i = noteHistory.index - 1; i >= 0; i -= 1) {
      const candidate = noteById.get(noteHistory.stack[i]);
      if (candidate && !candidate.deletedAt && isTabUnlocked(candidate)) {
        return true;
      }
    }
    return false;
  }, [isTabUnlocked, noteById, noteHistory]);

  const canGoForwardNote = useMemo(() => {
    for (let i = noteHistory.index + 1; i < noteHistory.stack.length; i += 1) {
      const candidate = noteById.get(noteHistory.stack[i]);
      if (candidate && !candidate.deletedAt && isTabUnlocked(candidate)) {
        return true;
      }
    }
    return false;
  }, [isTabUnlocked, noteById, noteHistory]);

  const goBackNote = useCallback(() => {
    for (let i = noteHistory.index - 1; i >= 0; i -= 1) {
      const target = noteById.get(noteHistory.stack[i]);
      if (target && !target.deletedAt && isTabUnlocked(target)) {
        setNoteHistory((prev) => ({ ...prev, index: i }));
        openNoteInTab(target.id, false);
        return;
      }
    }
  }, [isTabUnlocked, noteById, noteHistory, openNoteInTab]);

  const goForwardNote = useCallback(() => {
    for (let i = noteHistory.index + 1; i < noteHistory.stack.length; i += 1) {
      const target = noteById.get(noteHistory.stack[i]);
      if (target && !target.deletedAt && isTabUnlocked(target)) {
        setNoteHistory((prev) => ({ ...prev, index: i }));
        openNoteInTab(target.id, false);
        return;
      }
    }
  }, [isTabUnlocked, noteById, noteHistory, openNoteInTab]);

  const closeNoteTab = useCallback(
    (noteId: string) => {
      const visibleIds = openTabNotes.map((n) => n.id);
      const idx = visibleIds.indexOf(noteId);
      const remainingVisible = visibleIds.filter((id) => id !== noteId);
      setOpenTabIds((prev) => prev.filter((id) => id !== noteId));
      if (activeNoteId === noteId) {
        const fallback =
          remainingVisible.length > 0
            ? remainingVisible[Math.min(Math.max(0, idx - 1), remainingVisible.length - 1)]
            : null;
        if (fallback) {
          openNoteInTab(fallback, true);
        } else {
          setActiveNoteId(null);
          setSidebarCollapsed(false);
        }
      }
    },
    [activeNoteId, openNoteInTab, openTabNotes]
  );

  const breadcrumbs = useMemo(() => {
    const trail: FolderItem[] = [];
    let cursor = currentFolder;
    const seen = new Set<string>();
    while (cursor && !seen.has(cursor.id)) {
      seen.add(cursor.id);
      trail.unshift(cursor);
      cursor = cursor.parentId ? folderMap.get(cursor.parentId) ?? null : null;
    }
    return trail;
  }, [currentFolder, folderMap]);

  const isDescendantFolder = useCallback(
    (candidateParentId: string | null, folderId: string): boolean => {
      let cursor = candidateParentId;
      const seen = new Set<string>();
      while (cursor !== null) {
        if (cursor === folderId) return true;
        if (seen.has(cursor)) return true;
        seen.add(cursor);
        cursor = folderMap.get(cursor)?.parentId ?? null;
      }
      return false;
    },
    [folderMap]
  );

  const canDropOnFolder = useCallback(
    (targetFolderId: string | null, overrideItem?: DragPayload | null): boolean => {
      if (viewMode === "trash") return false;
      const currentDrag = overrideItem ?? draggedItem;
      if (!currentDrag) return false;
      const items = currentDrag.items ?? [
        { type: currentDrag.type, id: currentDrag.id },
      ];

      for (const it of items) {
        if (it.type === "note") {
          const note = notes.find((n) => n.id === it.id);
          if (!note || note.folderId === targetFolderId) {
            if (items.length === 1) return false;
          }
        } else {
          const folder = folderMap.get(it.id);
          if (!folder) return false;
          if (targetFolderId === folder.id) return false;
          if (isDescendantFolder(targetFolderId, folder.id)) return false;
          if (items.length === 1 && folder.parentId === targetFolderId) return false;
        }
      }
      return true;
    },
    [draggedItem, folderMap, isDescendantFolder, notes, viewMode]
  );

  const { visibleFolders, visibleNotes } = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const rawTagQuery = query.replace(/^#/, "");

    let nextFolders: FolderItem[] = [];
    let nextNotes: NoteItem[] = [];

    const isNoteUnlocked = (n: NoteItem) =>
      !(
        (n.isLocked && !unlockedNoteIds.has(n.id)) ||
        (n.inheritedLockFolderId !== null &&
          !unlockedFolderIds.has(n.inheritedLockFolderId))
      );

    const noteMatchesQuery = (n: NoteItem) =>
      n.title.toLowerCase().includes(query) ||
      (isNoteUnlocked(n) &&
        (isPenNoteContent(n.content)
          ? getCachedPenPlainText(n).includes(query)
          : n.content.toLowerCase().includes(query))) ||
      (rawTagQuery.length > 0 &&
        (n.tags ?? []).some((t) => t.toLowerCase().includes(rawTagQuery)));

    if (viewMode === "trash") {
      nextFolders = query
        ? trashedFolders.filter((f) => f.name.toLowerCase().includes(query))
        : trashedFolders;
      nextNotes = query ? trashedNotes.filter(noteMatchesQuery) : trashedNotes;
    } else if (query) {
      nextFolders = folders.filter((f) => f.name.toLowerCase().includes(query));
      nextNotes = notes.filter(noteMatchesQuery);
    } else if (viewMode === "favorites") {
      nextFolders = [];
      nextNotes = notes.filter((n) => n.isFavorite);
    } else if (viewMode === "recent") {
      nextFolders = [];
      nextNotes = [...notes]
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, 12);
    } else if (viewMode === "tag") {
      nextFolders = [];
      nextNotes = activeTag
        ? notes.filter((n) => (n.tags ?? []).includes(activeTag))
        : [];
    } else {
      nextFolders = folders.filter((f) => f.parentId === currentFolderId);
      nextNotes = notes.filter((n) => n.folderId === currentFolderId);
    }

    if (sortMode === "name") {
      nextFolders = [...nextFolders].sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { sensitivity: "base" })
      );
      nextNotes = [...nextNotes].sort((a, b) => {
        if (viewMode !== "trash" && a.isPinned !== b.isPinned) {
          return Number(b.isPinned) - Number(a.isPinned);
        }
        return a.title.localeCompare(b.title, undefined, { sensitivity: "base" });
      });
    } else {
      nextFolders = [...nextFolders].sort((a, b) =>
        (b.deletedAt ?? b.updatedAt).localeCompare(a.deletedAt ?? a.updatedAt)
      );
      nextNotes = [...nextNotes].sort((a, b) => {
        if (viewMode !== "trash" && a.isPinned !== b.isPinned) {
          return Number(b.isPinned) - Number(a.isPinned);
        }
        return (b.deletedAt ?? b.updatedAt).localeCompare(a.deletedAt ?? a.updatedAt);
      });
    }

    return { visibleFolders: nextFolders, visibleNotes: nextNotes };
  }, [
    activeTag,
    currentFolderId,
    folders,
    notes,
    searchQuery,
    sortMode,
    trashedFolders,
    trashedNotes,
    unlockedFolderIds,
    unlockedNoteIds,
    viewMode,
  ]);

  const orderedGridItems = useMemo(() => {
    const list: SelectionEntry[] = [];
    for (const f of visibleFolders) list.push({ type: "folder", id: f.id });
    for (const n of visibleNotes) list.push({ type: "note", id: n.id });
    return list;
  }, [visibleFolders, visibleNotes]);

  const selectedFolderObj =
    selectedItems.length === 1 && selectedItems[0].type === "folder"
      ? (viewMode === "trash" ? trashedFolders : folders).find(
          (f) => f.id === selectedItems[0].id
        ) ?? null
      : null;

  const selectedNoteObj =
    selectedItems.length === 1 && selectedItems[0].type === "note"
      ? (viewMode === "trash" ? trashedNotes : notes).find(
          (n) => n.id === selectedItems[0].id
        ) ?? null
      : null;

  const handleSelectItem = useCallback(
    (
      item: SelectionEntry | null,
      modifiers?: { ctrlKey: boolean; shiftKey: boolean }
    ) => {
      if (justDraggedRef.current) return;
      if (!item) {
        setSelectedItems([]);
        setAnchorKey(null);
        return;
      }

      const keyOf = (e: SelectionEntry) => `${e.type}:${e.id}`;
      const clickedKey = keyOf(item);

      if (modifiers?.shiftKey && anchorKey) {
        const startIdx = orderedGridItems.findIndex(
          (it) => keyOf(it) === anchorKey
        );
        const endIdx = orderedGridItems.findIndex(
          (it) => keyOf(it) === clickedKey
        );
        if (startIdx !== -1 && endIdx !== -1) {
          const low = Math.min(startIdx, endIdx);
          const high = Math.max(startIdx, endIdx);
          setSelectedItems(orderedGridItems.slice(low, high + 1));
          return;
        }
      }

      if (modifiers?.ctrlKey) {
        setSelectedItems((prev) => {
          const exists = prev.some(
            (p) => p.type === item.type && p.id === item.id
          );
          if (exists) {
            return prev.filter(
              (p) => !(p.type === item.type && p.id === item.id)
            );
          }
          return [...prev, item];
        });
        setAnchorKey(clickedKey);
        return;
      }

      setSelectedItems([item]);
      setAnchorKey(clickedKey);
    },
    [anchorKey, orderedGridItems]
  );

  // Pointer drag handlers
  const handleStartPointerDrag = useCallback(
    (payload: DragPayload, startX: number, startY: number) => {
      if (viewMode === "trash") return;
      pendingDragRef.current = { payload, startX, startY };
    },
    [viewMode]
  );

  const handleDragEndItem = useCallback(() => {
    pendingDragRef.current = null;
    draggedItemRef.current = null;
    activeDropTargetRef.current = null;
    setDraggedItem(null);
    setDragPos(null);
    setActiveDropTarget(null);
    document.body.style.userSelect = "";
    document.body.style.cursor = "";
  }, []);

  // API mutations
  const handleCreateFolder = useCallback(
    async (name: string, parentId: string | null) => {
      setActionError(null);
      const res = await fetch("/api/folders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, parentId }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(payload.error || "Could not create folder.");
      }
      await refreshWorkspaceSilent();
      setSelectedItems([{ type: "folder", id: payload.id }]);
      setAnchorKey(`folder:${payload.id}`);
      announce(`Created folder ${payload.name}`);
    },
    [announce, refreshWorkspaceSilent]
  );

  const handleUpdateFolder = useCallback(
    async (
      folderId: string,
      updates: {
        name?: string;
        parentId?: string | null;
        tabColor?: FolderTabColor;
      }
    ) => {
      setActionError(null);
      const res = await fetch(`/api/folders/${folderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(payload.error || "Could not update folder.");
      }
      await refreshWorkspaceSilent();
      if (updates.name) {
        announce(`Renamed folder to ${payload.name}`);
      } else if (updates.tabColor) {
        announce(`Changed folder tab color to ${updates.tabColor}`);
      } else if (updates.parentId !== undefined) {
        announce("Moved folder");
      }
    },
    [announce, refreshWorkspaceSilent]
  );

  const handleMoveOutFolder = useCallback(
    async (folder: FolderItem) => {
      if (folder.parentId === null) return;
      const currentParent = folderMap.get(folder.parentId) ?? null;
      const targetParentId = currentParent?.parentId ?? null;
      try {
        await handleUpdateFolder(folder.id, { parentId: targetParentId });
        announce(`Moved folder ${folder.name} out`);
      } catch (err) {
        setActionError(
          err instanceof Error ? err.message : "Could not move folder."
        );
      }
    },
    [announce, folderMap, handleUpdateFolder]
  );

  const handleTrashFolder = useCallback(
    async (folder: FolderItem) => {
      setActionError(null);
      const res = await fetch(`/api/folders/${folder.id}`, { method: "DELETE" });
      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        setActionError(payload.error || "Could not move folder to Trash.");
        return;
      }
      if (
        currentFolderId === folder.id ||
        isDescendantFolder(currentFolderId, folder.id)
      ) {
        setCurrentFolderId(folder.parentId);
      }
      setSelectedItems([]);
      setAnchorKey(null);
      await refreshWorkspaceSilent();
      announce(`Moved folder ${folder.name} to Trash`);
    },
    [announce, currentFolderId, isDescendantFolder, refreshWorkspaceSilent]
  );

  const handleCreateNote = useCallback(
    async (
      folderId: string | null,
      seed?: {
        title?: string;
        content?: string;
        tags?: string[];
        scheduledDate?: string | null;
      }
    ) => {
      setActionError(null);
      try {
        const res = await fetch("/api/notes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: seed?.title || "Untitled Note",
            content:
              seed?.content !== undefined
                ? seed.content
                : (() => {
                    const prefs = loadMobilePrefs();
                    const doc = createEmptyPenNoteDocument(prefs.defaultPaperBg);
                    doc.pageOrientation = prefs.defaultOrientation;
                    if (prefs.defaultOrientation === "landscape") {
                      doc.w = 1358;
                      doc.h = 960;
                      doc.pages[0].w = 1358;
                      doc.pages[0].h = 960;
                    }
                    if (prefs.defaultPaperColor) {
                      doc.paperColor = prefs.defaultPaperColor;
                      doc.pages[0].paperColor = prefs.defaultPaperColor;
                    }
                    if (prefs.defaultInvertPdfDark) {
                      doc.invertPdfDark = true;
                    }
                    doc.scrollDirection = prefs.defaultScrollDirection;
                    return serializePenNoteContent(doc);
                  })(),
            folderId,
            isFavorite: viewMode === "favorites",
            tags: seed?.tags ?? [],
            scheduledDate: seed?.scheduledDate ?? null,
          }),
        });
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(payload.error || "Could not create note.");
        }
        await refreshWorkspaceSilent();
        setSelectedItems([{ type: "note", id: payload.id }]);
        setAnchorKey(`note:${payload.id}`);
        if (viewMode === "trash") {
          setViewMode("browse");
        }
        openNoteInTab(payload.id);
        announce("Created new note");
      } catch (err) {
        setActionError(
          err instanceof Error ? err.message : "Could not create note."
        );
      }
    },
    [announce, openNoteInTab, refreshWorkspaceSilent, viewMode]
  );

  const handleCreateNoteWithFallback = useCallback(
    (folderId: string | null) => handleCreateNote(folderId),
    [handleCreateNote]
  );

  const handleSaveNote = useCallback(
    async (
      noteId: string,
      updates: {
        title?: string;
        content?: string;
        folderId?: string | null;
        isFavorite?: boolean;
        isPinned?: boolean;
        tags?: string[];
        scheduledDate?: string | null;
      }
    ) => {
      const res = await fetch(`/api/notes/${noteId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(payload.error || "Could not save note.");
      }
      setNotes((prev) =>
        prev.map((item) => (item.id === noteId ? (payload as NoteItem) : item))
      );
      if (updates.folderId !== undefined) {
        await refreshWorkspaceSilent();
      }
      const syncCfg = loadCloudSyncConfig();
      if (syncCfg.enabled && syncCfg.autoOnSave) {
        if (saveBgSyncTimerRef.current !== null) {
          window.clearTimeout(saveBgSyncTimerRef.current);
        }
        saveBgSyncTimerRef.current = window.setTimeout(() => {
          saveBgSyncTimerRef.current = null;
          void triggerBackgroundSync();
        }, 30_000);
      }
    },
    [refreshWorkspaceSilent, triggerBackgroundSync]
  );

  useEffect(() => {
    applyWorkspaceRef.current = applyWorkspace;
    createNoteForIntentRef.current = async (title?: string) => {
      const prefs = loadMobilePrefs();
      const doc = createEmptyPenNoteDocument(prefs.defaultPaperBg);
      doc.pageOrientation = prefs.defaultOrientation;
      if (prefs.defaultOrientation === "landscape") {
        doc.w = 1358;
        doc.h = 960;
        doc.pages[0].w = 1358;
        doc.pages[0].h = 960;
      }
      if (prefs.defaultPaperColor) {
        doc.paperColor = prefs.defaultPaperColor;
        doc.pages[0].paperColor = prefs.defaultPaperColor;
      }
      if (prefs.defaultInvertPdfDark) {
        doc.invertPdfDark = true;
      }
      doc.scrollDirection = prefs.defaultScrollDirection;
      await handleCreateNote(viewMode === "browse" ? currentFolderId : null, {
        ...(title ? { title } : {}),
        content: serializePenNoteContent(doc),
      });
    };
  }, [applyWorkspace, currentFolderId, handleCreateNote, viewMode]);

  const handleCreateCalendarTask = useCallback(
    async (input: {
      title: string;
      dueDate: string;
      category: CalendarTaskCategory;
      noteId?: string | null;
      recurrence?: CalendarTaskRecurrence;
    }) => {
      setActionError(null);
      try {
        const res = await fetch("/api/calendar-tasks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        });
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(payload.error || "Could not create task.");
        }
        setCalendarTasks((prev) => [...prev, payload as CalendarTaskItem]);
        announce(`Added task ${input.title} for ${formatShortDateLabel(input.dueDate)}`);
      } catch (err) {
        setActionError(err instanceof Error ? err.message : "Could not create task.");
      }
    },
    [announce]
  );

  const handleUpdateCalendarTask = useCallback(
    async (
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
    ) => {
      setActionError(null);
      try {
        const res = await fetch(`/api/calendar-tasks/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(updates),
        });
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(payload.error || "Could not update task.");
        }
        setCalendarTasks((prev) =>
          prev.map((item) => (item.id === id ? (payload as CalendarTaskItem) : item))
        );
      } catch (err) {
        setActionError(err instanceof Error ? err.message : "Could not update task.");
      }
    },
    []
  );

  const handleDeleteCalendarTask = useCallback(
    async (id: string) => {
      setActionError(null);
      try {
        const res = await fetch(`/api/calendar-tasks/${id}`, {
          method: "DELETE",
        });
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(payload.error || "Could not delete task.");
        }
        setCalendarTasks((prev) => prev.filter((item) => item.id !== id));
        announce("Deleted task");
      } catch (err) {
        setActionError(err instanceof Error ? err.message : "Could not delete task.");
      }
    },
    [announce]
  );

  const handleDuplicateNote = useCallback(
    async (note: NoteItem) => {
      setActionError(null);
      try {
        const res = await fetch(`/api/notes/${note.id}/duplicate`, {
          method: "POST",
        });
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(payload.error || "Could not duplicate note.");
        }
        await refreshWorkspaceSilent();
        setSelectedItems([{ type: "note", id: payload.id }]);
        setAnchorKey(`note:${payload.id}`);
        announce(`Duplicated note ${note.title}`);
      } catch (err) {
        setActionError(
          err instanceof Error ? err.message : "Could not duplicate note."
        );
      }
    },
    [announce, refreshWorkspaceSilent]
  );

  const handleCreateFromTemplate = useCallback(
    async (tpl: NoteTemplateItem) => {
      const folderId = viewMode === "browse" ? currentFolderId : null;
      await handleCreateNote(folderId, {
        title: tpl.id === "builtin-blank" ? "Untitled Note" : tpl.name,
        content: tpl.content,
        tags: tpl.tags,
      });
    },
    [currentFolderId, handleCreateNote, viewMode]
  );

  const handleSaveAsTemplate = useCallback(
    async (name: string, content: string, tags: string[]) => {
      setActionError(null);
      const res = await fetch("/api/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, content, tags }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(payload.error || "Could not save template.");
      }
      await refreshWorkspaceSilent();
      announce(`Saved template ${payload.name}`);
    },
    [announce, refreshWorkspaceSilent]
  );

  const handleDeleteTemplate = useCallback(
    async (templateId: string) => {
      const res = await fetch(`/api/templates/${templateId}`, {
        method: "DELETE",
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(payload.error || "Could not delete template.");
      }
      await refreshWorkspaceSilent();
      announce("Deleted template");
    },
    [announce, refreshWorkspaceSilent]
  );

  const handleImportMarkdownFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList).filter((f) =>
        /\.(md|markdown|txt)$/i.test(f.name)
      );
      if (files.length === 0) {
        setActionError("Select .md, .markdown, or .txt files to import.");
        return;
      }
      setActionError(null);
      const targetFolderId = viewMode === "browse" ? currentFolderId : null;
      let importedCount = 0;
      let lastCreatedId: string | null = null;
      try {
        for (const file of files) {
          const text = await file.text();
          const title = extractTitleFromMarkdown(file.name, text);
          const res = await fetch("/api/notes", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              title,
              content: text,
              folderId: targetFolderId,
              isFavorite: false,
            }),
          });
          const payload = await res.json().catch(() => ({}));
          if (!res.ok) {
            throw new Error(payload.error || `Could not import ${file.name}.`);
          }
          importedCount += 1;
          lastCreatedId = payload.id;
        }
        await refreshWorkspaceSilent();
        if (lastCreatedId && importedCount === 1) {
          setSelectedItems([{ type: "note", id: lastCreatedId }]);
          setAnchorKey(`note:${lastCreatedId}`);
        }
        announce(
          `Imported ${importedCount} note${importedCount > 1 ? "s" : ""}`
        );
      } catch (err) {
        setActionError(
          err instanceof Error ? err.message : "Could not import Markdown file."
        );
      }
    },
    [announce, currentFolderId, refreshWorkspaceSilent, viewMode]
  );

  const handleMoveOutNote = useCallback(
    async (note: NoteItem) => {
      if (note.folderId === null) return;
      const currentParent = folderMap.get(note.folderId) ?? null;
      const targetFolderId = currentParent?.parentId ?? null;
      try {
        await handleSaveNote(note.id, { folderId: targetFolderId });
        announce(`Moved note ${note.title} out of folder`);
      } catch (err) {
        setActionError(
          err instanceof Error ? err.message : "Could not move note."
        );
      }
    },
    [announce, folderMap, handleSaveNote]
  );

  const handleTrashNote = useCallback(
    async (note: NoteItem) => {
      setActionError(null);
      const res = await fetch(`/api/notes/${note.id}`, { method: "DELETE" });
      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        setActionError(payload.error || "Could not move note to Trash.");
        return;
      }
      if (activeNoteId === note.id) {
        setActiveNoteId(null);
      }
      setOpenTabIds((prev) => prev.filter((id) => id !== note.id));
      setSelectedItems([]);
      setAnchorKey(null);
      await refreshWorkspaceSilent();
      announce(`Moved note ${note.title} to Trash`);
    },
    [activeNoteId, announce, refreshWorkspaceSilent]
  );

  const handleBulkAction = useCallback(
    async (
      body:
        | { action: "move"; items: SelectionEntry[]; targetFolderId: string | null }
        | { action: "favorite"; items: SelectionEntry[]; isFavorite: boolean }
        | { action: "trash"; items: SelectionEntry[] }
    ) => {
      setActionError(null);
      const res = await fetch("/api/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionError(payload.error || "Bulk action failed.");
        return;
      }
      applyWorkspace(payload as WorkspaceData);
      if (body.action === "trash") {
        const trashedNoteIds = new Set(
          body.items.filter((it) => it.type === "note").map((it) => it.id)
        );
        if (trashedNoteIds.size > 0) {
          setOpenTabIds((prev) => prev.filter((id) => !trashedNoteIds.has(id)));
          if (activeNoteId && trashedNoteIds.has(activeNoteId)) {
            setActiveNoteId(null);
          }
        }
      }
      if (body.action === "trash" || body.action === "move") {
        setSelectedItems([]);
        setAnchorKey(null);
      }
      announce(`Updated ${body.items.length} items`);
    },
    [activeNoteId, announce, applyWorkspace]
  );

  const handleRestoreItems = useCallback(
    async (items: SelectionEntry[]) => {
      setActionError(null);
      const res = await fetch("/api/trash/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionError(payload.error || "Could not restore items.");
        return;
      }
      applyWorkspace(payload as WorkspaceData);
      setSelectedItems([]);
      setAnchorKey(null);
      announce(`Restored ${items.length} item${items.length > 1 ? "s" : ""}`);
    },
    [announce, applyWorkspace]
  );

  const handlePermanentlyDeleteItems = useCallback(
    async (items: SelectionEntry[]) => {
      setActionError(null);
      const res = await fetch("/api/trash/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setActionError(payload.error || "Could not permanently delete items.");
        return;
      }
      applyWorkspace(payload as WorkspaceData);
      setSelectedItems([]);
      setAnchorKey(null);
      announce("Deleted permanently");
    },
    [announce, applyWorkspace]
  );

  const handleEmptyTrash = useCallback(async () => {
    setActionError(null);
    const res = await fetch("/api/trash/empty", { method: "POST" });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      setActionError(payload.error || "Could not empty Trash.");
      return;
    }
    applyWorkspace(payload as WorkspaceData);
    setSelectedItems([]);
    setAnchorKey(null);
    announce("Emptied Trash");
  }, [announce, applyWorkspace]);

  const handleUploadAttachment = useCallback(
    async (
      noteId: string,
      file: File,
      dimensions: { width: number | null; height: number | null }
    ): Promise<AttachmentItem> => {
      const formData = new FormData();
      formData.append("file", file);
      if (dimensions.width) formData.append("width", String(dimensions.width));
      if (dimensions.height) formData.append("height", String(dimensions.height));

      const res = await fetch(`/api/notes/${noteId}/attachments`, {
        method: "POST",
        body: formData,
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(payload.error || "Could not attach file.");
      }
      await refreshWorkspaceSilent();
      announce(`Attached ${payload.filename}`);
      return payload as AttachmentItem;
    },
    [announce, refreshWorkspaceSilent]
  );

  const handleDeleteAttachment = useCallback(
    async (_noteId: string, attachmentId: string) => {
      setActionError(null);
      const res = await fetch(`/api/attachments/${attachmentId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        setActionError(payload.error || "Could not remove attachment.");
        return;
      }
      await refreshWorkspaceSilent();
      announce("Removed attachment from note");
    },
    [announce, refreshWorkspaceSilent]
  );

  const handleDropOnFolder = useCallback(
    async (targetFolderId: string | null, overrideItem?: DragPayload | null) => {
      const item = overrideItem ?? draggedItem;
      if (!item || !canDropOnFolder(targetFolderId, item)) {
        handleDragEndItem();
        return;
      }
      handleDragEndItem();

      const itemsToMove = item.items ?? [{ type: item.type, id: item.id }];
      if (itemsToMove.length > 1) {
        await handleBulkAction({
          action: "move",
          items: itemsToMove,
          targetFolderId,
        });
        return;
      }

      const single = itemsToMove[0];
      try {
        if (single.type === "note") {
          await handleSaveNote(single.id, { folderId: targetFolderId });
          announce("Moved note to folder");
        } else {
          const res = await fetch(`/api/folders/${single.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ parentId: targetFolderId }),
          });
          const payload = await res.json().catch(() => ({}));
          if (!res.ok) {
            throw new Error(payload.error || "Could not move folder.");
          }
          await refreshWorkspaceSilent();
          announce("Moved folder");
        }
      } catch (err) {
        setActionError(
          err instanceof Error ? err.message : "Could not move item."
        );
      }
    },
    [
      announce,
      canDropOnFolder,
      draggedItem,
      handleBulkAction,
      handleDragEndItem,
      handleSaveNote,
      refreshWorkspaceSilent,
    ]
  );

  const isFolderEffectivelyLocked = useCallback(
    (
      folder: FolderItem,
      nextUnlockedFolders: Set<string> = unlockedFolderIds
    ): boolean => {
      if (folder.isLocked && !nextUnlockedFolders.has(folder.id)) return true;
      if (
        folder.inheritedLockFolderId !== null &&
        !nextUnlockedFolders.has(folder.inheritedLockFolderId)
      ) {
        return true;
      }
      return false;
    },
    [unlockedFolderIds]
  );

  const isNoteEffectivelyLocked = useCallback(
    (
      note: NoteItem,
      nextUnlockedFolders: Set<string> = unlockedFolderIds,
      nextUnlockedNotes: Set<string> = unlockedNoteIds
    ): boolean => {
      if (note.isLocked && !nextUnlockedNotes.has(note.id)) return true;
      if (
        note.inheritedLockFolderId !== null &&
        !nextUnlockedFolders.has(note.inheritedLockFolderId)
      ) {
        return true;
      }
      return false;
    },
    [unlockedFolderIds, unlockedNoteIds]
  );

  const getLockGateForFolder = useCallback(
    (
      folder: FolderItem,
      nextUnlockedFolders: Set<string> = unlockedFolderIds
    ): { entityType: "folder"; entityId: string; entityName: string } | null => {
      if (
        folder.inheritedLockFolderId !== null &&
        !nextUnlockedFolders.has(folder.inheritedLockFolderId)
      ) {
        const ancestor = folderMap.get(folder.inheritedLockFolderId);
        return {
          entityType: "folder",
          entityId: folder.inheritedLockFolderId,
          entityName: ancestor?.name ?? folder.name,
        };
      }
      if (folder.isLocked && !nextUnlockedFolders.has(folder.id)) {
        return {
          entityType: "folder",
          entityId: folder.id,
          entityName: folder.name,
        };
      }
      return null;
    },
    [folderMap, unlockedFolderIds]
  );

  const getLockGateForNote = useCallback(
    (
      note: NoteItem,
      nextUnlockedFolders: Set<string> = unlockedFolderIds,
      nextUnlockedNotes: Set<string> = unlockedNoteIds
    ): { entityType: "folder" | "note"; entityId: string; entityName: string } | null => {
      if (
        note.inheritedLockFolderId !== null &&
        !nextUnlockedFolders.has(note.inheritedLockFolderId)
      ) {
        const ancestor = folderMap.get(note.inheritedLockFolderId);
        return {
          entityType: "folder",
          entityId: note.inheritedLockFolderId,
          entityName: ancestor?.name ?? "Protected folder",
        };
      }
      if (note.isLocked && !nextUnlockedNotes.has(note.id)) {
        return {
          entityType: "note",
          entityId: note.id,
          entityName: note.title,
        };
      }
      return null;
    },
    [folderMap, unlockedFolderIds, unlockedNoteIds]
  );

  const openFolder = useCallback((folder: FolderItem) => {
    setViewMode("browse");
    setSearchQuery("");
    setCurrentFolderId(folder.id);
    setActiveNoteId(null);
    setSelectedItems([]);
    setAnchorKey(null);
  }, []);

  const attemptOpenFolder = useCallback(
    (folder: FolderItem) => {
      const gate = getLockGateForFolder(folder, unlockedFolderIds);
      if (gate) {
        setDialogState({
          kind: "passcode",
          mode: "unlock",
          entityType: "folder",
          entityId: gate.entityId,
          entityName: gate.entityName,
          onVerified: (justUnlocked) => {
            if (
              justUnlocked.entityId !== folder.id &&
              folder.isLocked &&
              !unlockedFolderIds.has(folder.id)
            ) {
              setDialogState({
                kind: "passcode",
                mode: "unlock",
                entityType: "folder",
                entityId: folder.id,
                entityName: folder.name,
                onVerified: () => openFolder(folder),
              });
              return;
            }
            openFolder(folder);
          },
        });
        return;
      }
      openFolder(folder);
    },
    [getLockGateForFolder, openFolder, unlockedFolderIds]
  );

  const attemptOpenNote = useCallback(
    (note: NoteItem) => {
      const gate = getLockGateForNote(note, unlockedFolderIds, unlockedNoteIds);
      if (gate) {
        setDialogState({
          kind: "passcode",
          mode: "unlock",
          entityType: gate.entityType,
          entityId: gate.entityId,
          entityName: gate.entityName,
          onVerified: (justUnlocked) => {
            if (
              justUnlocked.entityType === "folder" &&
              note.isLocked &&
              !unlockedNoteIds.has(note.id)
            ) {
              setDialogState({
                kind: "passcode",
                mode: "unlock",
                entityType: "note",
                entityId: note.id,
                entityName: note.title,
                onVerified: () => openNoteInTab(note.id),
              });
              return;
            }
            openNoteInTab(note.id);
          },
        });
        return;
      }
      openNoteInTab(note.id);
    },
    [getLockGateForNote, openNoteInTab, unlockedFolderIds, unlockedNoteIds]
  );

  const attemptOpenNoteById = useCallback(
    (noteId: string) => {
      const found = notes.find((n) => n.id === noteId);
      if (!found) return;
      attemptOpenNote(found);
    },
    [attemptOpenNote, notes]
  );

  const handleFolderLockAction = useCallback(
    (
      folder: FolderItem,
      action: "set" | "unlock" | "lock-now" | "change" | "remove"
    ) => {
      if (action === "lock-now") {
        const nextFolders = new Set(unlockedFolderIds);
        nextFolders.delete(folder.id);
        setUnlockedFolderIds(nextFolders);
        if (currentFolder && isFolderEffectivelyLocked(currentFolder, nextFolders)) {
          setCurrentFolderId(null);
        }
        if (activeNote && isNoteEffectivelyLocked(activeNote, nextFolders, unlockedNoteIds)) {
          setActiveNoteId(null);
        }
        setOpenTabIds((prev) =>
          prev.filter((id) => {
            const n = notes.find((item) => item.id === id);
            return n ? !isNoteEffectivelyLocked(n, nextFolders, unlockedNoteIds) : false;
          })
        );
        announce(`Locked folder ${folder.name}`);
        return;
      }
      setDialogState({
        kind: "passcode",
        mode: action,
        entityType: "folder",
        entityId: folder.id,
        entityName: folder.name,
      });
    },
    [
      activeNote,
      announce,
      currentFolder,
      isFolderEffectivelyLocked,
      isNoteEffectivelyLocked,
      notes,
      unlockedFolderIds,
      unlockedNoteIds,
    ]
  );

  const handleNoteLockAction = useCallback(
    (
      note: NoteItem,
      action: "set" | "unlock" | "lock-now" | "change" | "remove"
    ) => {
      if (action === "lock-now") {
        const nextNotes = new Set(unlockedNoteIds);
        nextNotes.delete(note.id);
        setUnlockedNoteIds(nextNotes);
        if (activeNoteId === note.id) {
          setActiveNoteId(null);
        }
        setOpenTabIds((prev) => prev.filter((id) => id !== note.id));
        announce(`Locked note ${note.title}`);
        return;
      }
      setDialogState({
        kind: "passcode",
        mode: action,
        entityType: "note",
        entityId: note.id,
        entityName: note.title,
      });
    },
    [activeNoteId, announce, unlockedNoteIds]
  );

  const handlePasscodeSubmit = useCallback(
    async (
      dialog: Extract<DialogState, { kind: "passcode" }>,
      payload: { passcode?: string; currentPasscode?: string }
    ) => {
      const endpoint =
        dialog.entityType === "folder"
          ? `/api/folders/${dialog.entityId}/lock`
          : `/api/notes/${dialog.entityId}/lock`;
      const apiAction = dialog.mode === "unlock" ? "verify" : dialog.mode;
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: apiAction,
          passcode: payload.passcode,
          currentPasscode: payload.currentPasscode,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Incorrect passcode.");
      }

      if (dialog.mode === "unlock") {
        if (dialog.entityType === "folder") {
          setUnlockedFolderIds((prev) => {
            const next = new Set(prev);
            next.add(dialog.entityId);
            return next;
          });
        } else {
          setUnlockedNoteIds((prev) => {
            const next = new Set(prev);
            next.add(dialog.entityId);
            return next;
          });
        }
        announce(`Unlocked ${dialog.entityName}`);
        dialog.onVerified?.({
          entityType: dialog.entityType,
          entityId: dialog.entityId,
        });
        return;
      }

      await refreshWorkspaceSilent();
      if (dialog.mode === "set") {
        if (dialog.entityType === "folder") {
          setUnlockedFolderIds((prev) => {
            const next = new Set(prev);
            next.delete(dialog.entityId);
            return next;
          });
          if (currentFolderId === dialog.entityId) {
            setCurrentFolderId(null);
          }
          if (activeNote && activeNote.folderId === dialog.entityId) {
            setActiveNoteId(null);
          }
          setOpenTabIds((prev) =>
            prev.filter((id) => {
              const n = notes.find((item) => item.id === id);
              return n ? n.folderId !== dialog.entityId : false;
            })
          );
        } else {
          setUnlockedNoteIds((prev) => {
            const next = new Set(prev);
            next.delete(dialog.entityId);
            return next;
          });
          if (activeNoteId === dialog.entityId) {
            setActiveNoteId(null);
          }
          setOpenTabIds((prev) => prev.filter((id) => id !== dialog.entityId));
        }
        announce(`Protected ${dialog.entityName} with passcode`);
      } else if (dialog.mode === "change") {
        announce(`Updated passcode for ${dialog.entityName}`);
      } else {
        if (dialog.entityType === "folder") {
          setUnlockedFolderIds((prev) => {
            const next = new Set(prev);
            next.delete(dialog.entityId);
            return next;
          });
        } else {
          setUnlockedNoteIds((prev) => {
            const next = new Set(prev);
            next.delete(dialog.entityId);
            return next;
          });
        }
        announce(`Removed passcode from ${dialog.entityName}`);
      }
    },
    [activeNote, activeNoteId, announce, currentFolderId, notes, refreshWorkspaceSilent]
  );

  const handleLockAll = useCallback(() => {
    setUnlockedFolderIds(new Set());
    setUnlockedNoteIds(new Set());
    if (activeNote && (activeNote.isLocked || activeNote.inheritedLockFolderId !== null)) {
      setActiveNoteId(null);
    }
    setOpenTabIds((prev) =>
      prev.filter((id) => {
        const n = notes.find((item) => item.id === id);
        return Boolean(n && !n.isLocked && n.inheritedLockFolderId === null);
      })
    );
    if (
      currentFolder &&
      (currentFolder.isLocked || currentFolder.inheritedLockFolderId !== null)
    ) {
      setCurrentFolderId(null);
    }
    announce("Locked all protected items");
  }, [activeNote, announce, currentFolder, notes]);

  const handleCreateLinkedNote = useCallback(
    async (title: string) => {
      setActionError(null);
      const res = await fetch("/api/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          content: "",
          folderId: activeNote?.folderId ?? (viewMode === "browse" ? currentFolderId : null),
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(payload.error || "Could not create linked note.");
      }
      const created = payload as NoteItem;
      await refreshWorkspaceSilent();
      openNoteInTab(created.id);
      announce(`Created linked note ${created.title}`);
    },
    [activeNote?.folderId, announce, currentFolderId, openNoteInTab, refreshWorkspaceSilent, viewMode]
  );

  const updateModalBusy =
    mobileUpdateProgress.state === "downloading" ||
    mobileUpdateProgress.state === "verifying";

  const showUpdateModal = Boolean(
    mobileUpdate.status === "available" &&
      mobileUpdate.availableVersion &&
      mobileUpdate.downloadUrl &&
      (updateModalForcedOpen ||
        updateModalBusy ||
        mobileUpdateProgress.state === "needs-permission" ||
        (mobileUpdate.availableVersion !== skippedUpdateVersion &&
          !updateBannerDismissed &&
          viewMode !== "settings" &&
          activeNoteId === null))
  );

  useEffect(() => {
    const win = window as Window & {
      __puggyHandleBack?: () => boolean;
      __puggyEditorHandleBack?: () => boolean;
      __puggyEditorFlushSave?: () => void;
    };
    win.__puggyHandleBack = () => {
      if (activeNoteId !== null && win.__puggyEditorHandleBack?.()) {
        return true;
      }
      if (showUpdateModal) {
        if (!updateModalBusy) {
          setUpdateBannerDismissed(true);
          setUpdateModalForcedOpen(false);
        }
        return true;
      }
      if (dialogState) {
        setDialogState(null);
        return true;
      }
      if (contextTarget) {
        setContextTarget(null);
        return true;
      }
      if (compactMoreOpen) {
        setCompactMoreOpen(false);
        return true;
      }
      if (mobileMenuOpen) {
        setMobileMenuOpen(false);
        return true;
      }
      if (activeNoteId !== null) {
        win.__puggyEditorFlushSave?.();
        setActiveNoteId(null);
        setSidebarCollapsed(false);
        setSelectedItems([]);
        setAnchorKey(null);
        return true;
      }
      if (compactSearchOpen || searchQuery.trim().length > 0) {
        setSearchQuery("");
        setCompactSearchOpen(false);
        return true;
      }
      if (selectedItems.length > 0) {
        setSelectedItems([]);
        setAnchorKey(null);
        return true;
      }
      if (viewMode === "browse" && currentFolderId !== null) {
        setCurrentFolderId(currentFolder?.parentId ?? null);
        setSelectedItems([]);
        setAnchorKey(null);
        return true;
      }
      if (viewMode !== "browse") {
        setViewMode("browse");
        setCurrentFolderId(null);
        setActiveTag(null);
        setSelectedItems([]);
        setAnchorKey(null);
        return true;
      }

      const now = Date.now();
      if (now - backPressAtRef.current < 2000) {
        backPressAtRef.current = 0;
        setBackExitToastVisible(false);
        if (backToastTimerRef.current !== null) {
          window.clearTimeout(backToastTimerRef.current);
          backToastTimerRef.current = null;
        }
        return false;
      }
      backPressAtRef.current = now;
      setBackExitToastVisible(true);
      if (backToastTimerRef.current !== null) {
        window.clearTimeout(backToastTimerRef.current);
      }
      backToastTimerRef.current = window.setTimeout(() => {
        backToastTimerRef.current = null;
        setBackExitToastVisible(false);
      }, 2000);
      return true;
    };
    return () => {
      delete win.__puggyHandleBack;
    };
  }, [
    activeNoteId,
    compactMoreOpen,
    compactSearchOpen,
    contextTarget,
    currentFolder,
    currentFolderId,
    dialogState,
    mobileMenuOpen,
    searchQuery,
    selectedItems.length,
    showUpdateModal,
    updateModalBusy,
    viewMode,
  ]);

  useEffect(() => {
    const resolveDropTarget = (
      x: number,
      y: number,
      payload: DragPayload
    ): string | "root" | null => {
      const elements = document.elementsFromPoint(x, y);
      for (const el of elements) {
        const dropEl = el.closest<HTMLElement>("[data-drop-folder-id]");
        if (!dropEl) continue;
        const raw = dropEl.getAttribute("data-drop-folder-id");
        if (!raw) continue;
        const targetId = raw === "__root__" ? null : raw;
        if (canDropOnFolder(targetId, payload)) {
          return targetId ?? "root";
        }
      }
      return null;
    };

    const handlePointerMove = (e: PointerEvent) => {
      const activePayload = draggedItemRef.current;
      if (!activePayload) {
        const pending = pendingDragRef.current;
        if (!pending) return;
        const distance = Math.hypot(
          e.clientX - pending.startX,
          e.clientY - pending.startY
        );
        if (distance < 6) return;

        pendingDragRef.current = null;
        draggedItemRef.current = pending.payload;
        setContextTarget(null);
        setDraggedItem(pending.payload);
        setDragPos({ x: e.clientX, y: e.clientY });
        document.body.style.userSelect = "none";
        document.body.style.cursor = "grabbing";
        const initialTarget = resolveDropTarget(
          e.clientX,
          e.clientY,
          pending.payload
        );
        activeDropTargetRef.current = initialTarget;
        setActiveDropTarget(initialTarget);
        return;
      }

      setDragPos({ x: e.clientX, y: e.clientY });
      const nextTarget = resolveDropTarget(e.clientX, e.clientY, activePayload);
      if (nextTarget !== activeDropTargetRef.current) {
        activeDropTargetRef.current = nextTarget;
        setActiveDropTarget(nextTarget);
      }
    };

    const finishDrag = (commit: boolean) => {
      const payload = draggedItemRef.current;
      const target = activeDropTargetRef.current;
      pendingDragRef.current = null;

      if (!payload) return;

      draggedItemRef.current = null;
      activeDropTargetRef.current = null;
      setDraggedItem(null);
      setDragPos(null);
      setActiveDropTarget(null);
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
      justDraggedRef.current = true;
      setTimeout(() => {
        justDraggedRef.current = false;
      }, 0);

      if (commit && target !== null) {
        void handleDropOnFolder(target === "root" ? null : target, payload);
      }
    };

    const handlePointerUp = () => finishDrag(true);
    const handlePointerCancel = () => finishDrag(false);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && draggedItemRef.current) {
        e.preventDefault();
        finishDrag(false);
      }
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerCancel);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerCancel);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [canDropOnFolder, handleDropOnFolder]);

  useEffect(() => {
    if (!compactMoreOpen) return;
    const handlePointer = (e: PointerEvent) => {
      if (
        compactMoreRef.current &&
        !compactMoreRef.current.contains(e.target as Node)
      ) {
        setCompactMoreOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setCompactMoreOpen(false);
        compactMoreTriggerRef.current?.focus();
      }
    };
    window.addEventListener("pointerdown", handlePointer);
    window.addEventListener("keydown", handleKey);
    return () => {
      window.removeEventListener("pointerdown", handlePointer);
      window.removeEventListener("keydown", handleKey);
    };
  }, [compactMoreOpen]);

  useEffect(() => {
    const handleHistoryKey = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (dialogState || contextTarget) return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      const t = e.target as HTMLElement | null;
      const isEditing =
        t instanceof HTMLInputElement ||
        t instanceof HTMLTextAreaElement ||
        t instanceof HTMLSelectElement ||
        Boolean(t?.isContentEditable);
      if (isEditing) return;
      if (e.key === "ArrowLeft" && canGoBackNote) {
        e.preventDefault();
        goBackNote();
      } else if (e.key === "ArrowRight" && canGoForwardNote) {
        e.preventDefault();
        goForwardNote();
      }
    };
    window.addEventListener("keydown", handleHistoryKey);
    return () => window.removeEventListener("keydown", handleHistoryKey);
  }, [canGoBackNote, canGoForwardNote, contextTarget, dialogState, goBackNote, goForwardNote]);

  const trashedCount = trashedFolders.length + trashedNotes.length;
  const selectedNoteIds = selectedItems
    .filter((i) => i.type === "note")
    .map((i) => i.id);
  const todayDateKey = toLocalDateKey(new Date());
  const pendingTaskCount = calendarTasks.filter((t) =>
    t.recurrence === "none" ? !t.completed : !isTaskCompletedOnDate(t, todayDateKey)
  ).length;
  const hasUnlockedItems =
    unlockedFolderIds.size > 0 || unlockedNoteIds.size > 0;
  const showCompactCheer =
    focusTimer.pugCheer !== null && focusTimer.pugCheer.id !== dismissedCheerId;

  const sidebarToggleControl = (
    <>
      <button
        ref={mobileMenuTriggerRef}
        type="button"
        onClick={(e) => {
          spawnClickRipple(e);
          setMobileMenuOpen(true);
        }}
        aria-label="Open folders menu"
        className="ui-press ui-ripple-host flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] sm:px-3 lg:hidden"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <MenuGlyph size={16} />
        <span>Menu</span>
      </button>

      <button
        type="button"
        onClick={(e) => {
          spawnClickRipple(e);
          setSidebarCollapsed((c) => !c);
        }}
        aria-expanded={!sidebarCollapsed}
        aria-label={sidebarCollapsed ? "Show sidebar" : "Hide sidebar"}
        className="ui-press ui-ripple-host hidden h-11 w-11 shrink-0 items-center justify-center rounded-md border text-[var(--text-primary)] hover:bg-[var(--surface-hover)] lg:inline-flex"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <SidebarGlyph size={16} />
      </button>
    </>
  );

  return (
    <>
      <AppWaterDropEntrance
        active={entranceActive}
        onComplete={handleEntranceComplete}
      />
      <div
        className={`app-shell-root theme-canvas flex h-full w-full flex-col overflow-hidden${entranceActive ? " water-drop-workspace-reveal" : ""}`}
      >
      <div className="app-shell-body flex min-h-0 flex-1 overflow-hidden">
      <Sidebar
        folders={folders}
        notes={notes}
        pendingTaskCount={pendingTaskCount}
        trashedCount={trashedCount}
        viewMode={viewMode}
        currentFolderId={currentFolderId}
        activeNoteId={activeNoteId}
        tags={allTags}
        activeTag={activeTag}
        collapsed={sidebarCollapsed}
        mobileOpen={mobileMenuOpen}
        unlockedFolderIds={unlockedFolderIds}
        draggedItem={draggedItem}
        activeDropTarget={activeDropTarget}
        canDropOnFolder={(targetId, override) => canDropOnFolder(targetId, override)}
        onSelectLibraryView={(mode) => {
          if (justDraggedRef.current) return;
          setViewMode(mode);
          setCurrentFolderId(null);
          setActiveTag(null);
          setActiveNoteId(null);
          setSelectedItems([]);
          setAnchorKey(null);
        }}
        onSelectFolder={(folderId) => {
          if (justDraggedRef.current) return;
          const folder = folderMap.get(folderId);
          if (folder) {
            attemptOpenFolder(folder);
          }
        }}
        onSelectTag={(tag) => {
          if (justDraggedRef.current) return;
          setViewMode("tag");
          setCurrentFolderId(null);
          setActiveTag(tag);
          setActiveNoteId(null);
          setSelectedItems([]);
          setAnchorKey(null);
        }}
        onCreateFolder={(parentId) =>
          setDialogState({ kind: "create-folder", parentId })
        }
        onOpenBackup={() => setDialogState({ kind: "backup" })}
        onOpenSettings={() => {
          setActiveNoteId(null);
          setViewMode("settings");
        }}
        onStartPointerDrag={handleStartPointerDrag}
        onFolderContextMenu={(folder, x, y) =>
          setContextTarget({ type: "folder", folder, x, y })
        }
        onWorkspaceContextMenu={(x, y) => {
          if (viewMode !== "trash") {
            setContextTarget({ type: "workspace", x, y });
          }
        }}
        onCloseMobile={() => setMobileMenuOpen(false)}
        triggerRef={mobileMenuTriggerRef}
      />

      <div className="app-shell-column flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <input
          ref={importMdInputRef}
          id="workspace-import-markdown-input"
          name="importMarkdownFiles"
          type="file"
          accept=".md,.markdown,.txt,text/markdown,text/plain"
          multiple
          className="sr-only"
          aria-label="Import Markdown files"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              void handleImportMarkdownFiles(e.target.files);
              e.target.value = "";
            }
          }}
        />

        {/* Workspace top bar (hidden when editing a note so NoteEditor owns the single top bar) */}
        {!activeNote && (
          <header
            className="theme-header no-print relative shrink-0 z-40 flex flex-col gap-2 border-b px-3 py-2 sm:px-6 sm:py-2.5"
            style={{
              backgroundColor: "var(--bg-canvas)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <div className="flex w-full flex-nowrap items-center justify-between gap-2 sm:flex-wrap sm:gap-2.5">
              <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:flex-initial sm:gap-2">
                {viewMode === "browse" && currentFolder ? (
                  <>
                    <button
                      type="button"
                      onClick={(e) => {
                        spawnClickRipple(e);
                        setCurrentFolderId(parentFolder ? parentFolder.id : null);
                        setSelectedItems([]);
                        setAnchorKey(null);
                      }}
                      aria-label={parentFolder ? `Back to ${parentFolder.name}` : "Back to All Notes"}
                      className="ui-press ui-ripple-host flex h-11 w-11 shrink-0 items-center justify-center rounded-md border text-[var(--text-primary)] hover:bg-[var(--surface-hover)] sm:hidden"
                      style={{ borderColor: "var(--border-subtle)" }}
                    >
                      <ArrowLeftGlyph size={16} />
                    </button>
                    <button
                      ref={mobileMenuTriggerRef}
                      type="button"
                      onClick={(e) => {
                        spawnClickRipple(e);
                        setMobileMenuOpen(true);
                      }}
                      aria-label="Open folders menu"
                      className="ui-press ui-ripple-host flex h-11 w-11 shrink-0 items-center justify-center rounded-md border text-[var(--text-primary)] hover:bg-[var(--surface-hover)] sm:hidden"
                      style={{ borderColor: "var(--border-subtle)" }}
                    >
                      <MenuGlyph size={16} />
                    </button>
                    <span className="hidden sm:contents">{sidebarToggleControl}</span>
                  </>
                ) : (
                  sidebarToggleControl
                )}

                {viewMode === "browse" && currentFolder && (
                  <span className="min-w-0 flex-1 truncate px-1 text-[15px] font-semibold text-[var(--text-primary)] sm:hidden">
                    {currentFolder.name}
                  </span>
                )}

                {/* Breadcrumb navigation (full trail on sm+, root label on phone when not inside a subfolder) */}
                <nav
                  aria-label="Folder path"
                  className={`${
                    viewMode === "browse" && currentFolder ? "hidden sm:flex" : "flex"
                  } min-w-0 flex-1 items-center gap-1 overflow-hidden`}
                >
                  <button
                    type="button"
                    data-drop-folder-id={viewMode !== "trash" ? "__root__" : undefined}
                    onClick={(e) => {
                      if (justDraggedRef.current) return;
                      spawnClickRipple(e);
                      if (viewMode === "trash") {
                        setViewMode("trash");
                      } else if (viewMode === "calendar") {
                        setViewMode("calendar");
                      } else {
                        setViewMode("browse");
                      }
                      setCurrentFolderId(null);
                      setActiveNoteId(null);
                      setSelectedItems([]);
                      setAnchorKey(null);
                    }}
                    className="ui-press ui-ripple-host flex min-h-[40px] min-w-0 items-center truncate rounded-md px-2 text-[14.5px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)] sm:text-[14px]"
                    style={{
                      backgroundColor:
                        activeDropTarget === "root" && draggedItem && canDropOnFolder(null)
                          ? "var(--surface-selected)"
                          : undefined,
                      outline:
                        activeDropTarget === "root" && draggedItem && canDropOnFolder(null)
                          ? "2px solid var(--accent)"
                          : draggedItem && canDropOnFolder(null)
                            ? "1px dashed var(--accent)"
                            : undefined,
                    }}
                  >
                    <span className="truncate">
                      {viewMode === "favorites"
                        ? "Favorites"
                        : viewMode === "recent"
                          ? "Recent"
                          : viewMode === "calendar"
                            ? "Calendar"
                            : viewMode === "trash"
                              ? "Trash"
                              : viewMode === "tag" && activeTag
                                ? `#${activeTag}`
                                : "All Notes"}
                    </span>
                  </button>

                  {viewMode === "browse" &&
                    breadcrumbs.map((crumb) => (
                      <div key={crumb.id} className="flex min-w-0 items-center gap-1">
                        <ChevronRightGlyph
                          size={14}
                          className="shrink-0 text-[var(--text-secondary)]"
                        />
                        <button
                          type="button"
                          data-drop-folder-id={crumb.id}
                          onClick={() => attemptOpenFolder(crumb)}
                          className="flex min-h-[40px] max-w-[120px] items-center truncate rounded-md px-2 text-[14px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)] sm:max-w-[160px]"
                          style={{
                            backgroundColor:
                              activeDropTarget === crumb.id &&
                              draggedItem &&
                              canDropOnFolder(crumb.id)
                                ? "var(--surface-selected)"
                                : undefined,
                            outline:
                              activeDropTarget === crumb.id &&
                              draggedItem &&
                              canDropOnFolder(crumb.id)
                                ? "2px solid var(--accent)"
                                : draggedItem && canDropOnFolder(crumb.id)
                                  ? "1px dashed var(--accent)"
                                  : undefined,
                          }}
                        >
                          <span className="truncate">{crumb.name}</span>
                        </button>
                      </div>
                    ))}
                </nav>
              </div>

              <div className="flex shrink-0 items-center justify-end gap-1.5 sm:justify-start sm:gap-2">
            {focusTimer.isMidSession && (
              <button
                type="button"
                onClick={() => focusTimer.toggle()}
                aria-label={`${focusTimer.phase === "focus" ? "Focus" : "Break"} timer ${formatTimerClock(focusTimer.secondsLeft)}. ${focusTimer.running ? "Pause" : "Resume"}`}
                title="Focus timer"
                className="ui-press flex min-h-[40px] items-center gap-1.5 rounded-md border px-2.5 text-[12.5px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)] lg:hidden"
                style={{
                  borderColor: "var(--accent)",
                  backgroundColor: "var(--surface-selected)",
                }}
              >
                <TimerGlyph
                  size={12}
                  style={{
                    color:
                      focusTimer.phase === "focus"
                        ? "var(--accent)"
                        : "var(--ink-green)",
                  }}
                />
                <span className="tabular-nums">
                  {formatTimerClock(focusTimer.secondsLeft)}
                </span>
                {focusTimer.running ? <PauseGlyph size={12} /> : <PlayGlyph size={12} />}
              </button>
            )}
            {!activeNote && (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    spawnClickRipple(e);
                    setCompactSearchOpen((prev) => {
                      const next = !prev;
                      if (next) {
                        requestAnimationFrame(() =>
                          compactSearchInputRef.current?.focus()
                        );
                      }
                      return next;
                    });
                  }}
                  aria-expanded={compactSearchOpen || searchQuery.trim().length > 0}
                  aria-label="Toggle search"
                  title="Search"
                  className="ui-press ui-ripple-host flex h-11 w-11 items-center justify-center rounded-md border hover:bg-[var(--surface-hover)] sm:hidden"
                  style={{
                    borderColor:
                      compactSearchOpen || searchQuery.trim().length > 0
                        ? "var(--accent)"
                        : "var(--border-subtle)",
                    backgroundColor:
                      compactSearchOpen || searchQuery.trim().length > 0
                        ? "var(--surface-selected)"
                        : undefined,
                    color:
                      compactSearchOpen || searchQuery.trim().length > 0
                        ? "var(--accent)"
                        : "var(--text-primary)",
                  }}
                >
                  <SearchGlyph size={16} />
                </button>

                <div className="relative hidden items-center sm:flex">
                  <label htmlFor="workspace-search" className="sr-only">
                    {viewMode === "calendar"
                      ? "Search calendar tasks"
                      : "Search folders and notes"}
                  </label>
                  <SearchGlyph
                    size={15}
                    className="pointer-events-none absolute left-3 text-[var(--text-secondary)]"
                  />
                  <input
                    id="workspace-search"
                    ref={searchInputRef}
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      viewMode === "calendar" ? "Search tasks..." : "Search notes..."
                    }
                    className="min-h-[44px] w-[160px] rounded-md border py-2 pr-8 pl-9 text-[13.5px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] lg:w-[200px]"
                    style={{
                      backgroundColor: "var(--bg-canvas)",
                      borderColor: "var(--border-control)",
                    }}
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      aria-label="Clear search"
                      className="absolute right-1.5 flex h-8 w-8 items-center justify-center rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      <CloseGlyph size={14} />
                    </button>
                  )}
                </div>
              </>
            )}

            {viewMode !== "calendar" && (
              <div className="hidden items-center gap-1.5 sm:flex">
                <button
                  type="button"
                  onClick={(e) => {
                    spawnClickRipple(e);
                    void handleCreateNoteWithFallback(
                      viewMode === "browse" ? currentFolderId : null
                    );
                  }}
                  aria-label="New Note"
                  title="New Note"
                  className="ui-press ui-ripple-host flex min-h-[44px] items-center gap-1.5 rounded-md px-3 text-[13.5px] font-semibold transition-colors sm:px-3.5"
                  style={{
                    backgroundColor: "var(--accent)",
                    color: "var(--accent-fg)",
                  }}
                >
                  <PlusGlyph size={15} />
                  <span>New Note</span>
                </button>
              </div>
            )}

            {hasUnlockedItems && (
              <button
                type="button"
                onClick={handleLockAll}
                aria-label="Lock all unlocked folders and notes"
                title="Lock all protected items"
                className="ui-press ui-ripple-host hidden min-h-[44px] items-center gap-1.5 rounded-md border px-3 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] lg:flex"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <LockGlyph size={14} className="text-[var(--accent)]" />
                <span className="hidden xl:inline">Lock All</span>
              </button>
            )}

            {/* Workspace options overflow menu (all widths) */}
            <div ref={compactMoreRef} className="relative">
              <button
                ref={compactMoreTriggerRef}
                type="button"
                aria-haspopup="menu"
                aria-expanded={compactMoreOpen}
                aria-label="Workspace options"
                title="Workspace options"
                onClick={(e) => {
                  spawnClickRipple(e);
                  setCompactMoreOpen((prev) => !prev);
                }}
                className="ui-press ui-ripple-host flex h-11 w-11 items-center justify-center rounded-md border text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                style={{
                  borderColor: compactMoreOpen ? "var(--accent)" : "var(--border-subtle)",
                  backgroundColor: compactMoreOpen ? "var(--surface-selected)" : undefined,
                }}
              >
                <MoreHorizontalGlyph size={17} />
              </button>

              {compactMoreOpen && (
                <>
                  <div
                    className="backdrop-fade fixed inset-0 z-40 bg-black/45 sm:bg-transparent"
                    aria-hidden="true"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setCompactMoreOpen(false);
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setCompactMoreOpen(false);
                    }}
                  />
                  <div
                    role="menu"
                    aria-label="Workspace options"
                    className="surface-pop theme-surface smooth-scroll-pane fixed inset-x-3 bottom-3 z-50 max-h-[78dvh] overflow-y-auto rounded-xl border p-2.5 sm:absolute sm:inset-auto sm:right-0 sm:top-[calc(100%+6px)] sm:z-50 sm:max-h-[82vh] sm:w-[264px] sm:max-w-[calc(100vw-24px)] sm:p-2"
                    style={{
                      borderColor: "var(--border-subtle)",
                      backgroundColor: "var(--bg-elevated)",
                      boxShadow: "0 14px 32px rgba(0,0,0,0.28)",
                    }}
                  >
                    <div
                      className="mb-2 flex items-center justify-between border-b px-1 pb-1.5 sm:hidden"
                      style={{ borderColor: "var(--border-subtle)" }}
                    >
                      <span className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                        Workspace Options
                      </span>
                      <button
                        type="button"
                        onClick={() => setCompactMoreOpen(false)}
                        aria-label="Close workspace options"
                        className="flex h-9 w-9 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                      >
                        <CloseGlyph size={15} />
                      </button>
                    </div>
                  {viewMode !== "calendar" && (
                    <div
                      className="mb-2 space-y-2 border-b pb-2 md:hidden"
                      style={{ borderColor: "var(--border-subtle)" }}
                    >
                      <div>
                        <p className="mb-1 px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                          View
                        </p>
                        <div className="grid grid-cols-2 gap-1">
                          {(
                            [
                              { id: "grid", label: "Grid" },
                              { id: "list", label: "List" },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              aria-pressed={layoutMode === opt.id}
                              onClick={() => changeLayoutMode(opt.id)}
                              className="min-h-[40px] rounded border px-2 text-[12.5px] font-medium"
                              style={{
                                borderColor:
                                  layoutMode === opt.id
                                    ? "var(--accent)"
                                    : "var(--border-subtle)",
                                backgroundColor:
                                  layoutMode === opt.id
                                    ? "var(--surface-selected)"
                                    : "transparent",
                                color:
                                  layoutMode === opt.id
                                    ? "var(--accent)"
                                    : "var(--text-primary)",
                              }}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <p className="mb-1 px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                          Sort By
                        </p>
                        <div className="grid grid-cols-2 gap-1">
                          {SORT_OPTIONS.map((opt) => (
                            <button
                              key={opt.value}
                              type="button"
                              aria-pressed={sortMode === opt.value}
                              onClick={() => changeSortMode(opt.value)}
                              className="min-h-[38px] rounded border px-1.5 text-[12px] font-medium"
                              style={{
                                borderColor:
                                  sortMode === opt.value
                                    ? "var(--accent)"
                                    : "var(--border-subtle)",
                                backgroundColor:
                                  sortMode === opt.value
                                    ? "var(--surface-selected)"
                                    : "transparent",
                                color:
                                  sortMode === opt.value
                                    ? "var(--accent)"
                                    : "var(--text-primary)",
                              }}
                            >
                              {opt.value === "name" ? "Name" : "Updated"}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {viewMode !== "trash" && viewMode !== "calendar" && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setCompactMoreOpen(false);
                        setDialogState({
                          kind: "create-folder",
                          parentId: viewMode === "browse" ? currentFolderId : null,
                        });
                      }}
                      className="ui-press flex min-h-[42px] w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                    >
                      <PlusGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                      <span>New Folder</span>
                    </button>
                  )}

                  {viewMode !== "calendar" && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setCompactMoreOpen(false);
                        setDialogState({ kind: "templates" });
                      }}
                      className="ui-press flex min-h-[42px] w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                    >
                      <TemplateGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                      <span>New from Template</span>
                    </button>
                  )}

                  {viewMode !== "trash" && viewMode !== "calendar" && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setCompactMoreOpen(false);
                        importMdInputRef.current?.click();
                      }}
                      className="ui-press flex min-h-[42px] w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                    >
                      <UploadGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                      <span>Import Markdown (.md)</span>
                    </button>
                  )}

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setCompactMoreOpen(false);
                      setDialogState({ kind: "sync" });
                    }}
                    className="ui-press flex min-h-[42px] w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                  >
                    <WifiSyncGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                    <span>Wi-Fi Sync</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setCompactMoreOpen(false);
                      setActiveNoteId(null);
                      setViewMode("settings");
                    }}
                    className="ui-press flex min-h-[42px] w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                  >
                    <SettingsGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                    <span>Settings</span>
                  </button>

                  {hasUnlockedItems && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setCompactMoreOpen(false);
                        handleLockAll();
                      }}
                      className="ui-press flex min-h-[42px] w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                    >
                      <LockGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                      <span>Lock All Protected</span>
                    </button>
                  )}

                  <div
                    className="mt-1.5 border-t pt-2"
                    style={{ borderColor: "var(--border-subtle)" }}
                  >
                    <p className="mb-1.5 px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                      Theme
                    </p>
                    <div className="grid grid-cols-2 gap-1">
                      {THEME_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          aria-pressed={theme === opt.value}
                          onClick={() => applyTheme(opt.value)}
                          className="min-h-[38px] truncate rounded border px-2 text-[12px] font-medium"
                          style={{
                            borderColor:
                              theme === opt.value
                                ? "var(--accent)"
                                : "var(--border-subtle)",
                            backgroundColor:
                              theme === opt.value
                                ? "var(--surface-selected)"
                                : "transparent",
                            color:
                              theme === opt.value
                                ? "var(--accent)"
                                : "var(--text-primary)",
                          }}
                        >
                          {opt.label.replace("Theme: ", "")}
                        </button>
                      ))}
                    </div>
                  </div>
                  </div>
                </>
              )}
            </div>
          </div>
          </div>

          {(compactSearchOpen || searchQuery.trim().length > 0) && (
            <div className="flex w-full items-center gap-1.5 pt-1 sm:hidden">
              <div className="relative flex min-w-0 flex-1 items-center">
                <label htmlFor="workspace-search-compact" className="sr-only">
                  {viewMode === "calendar"
                    ? "Search calendar tasks"
                    : "Search folders and notes"}
                </label>
                <SearchGlyph
                  size={15}
                  className="pointer-events-none absolute left-3 text-[var(--text-secondary)]"
                />
                <input
                  id="workspace-search-compact"
                  ref={compactSearchInputRef}
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    viewMode === "calendar" ? "Search tasks..." : "Search notes..."
                  }
                  className="min-h-[44px] w-full rounded-md border py-2 pr-9 pl-9 text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
                  style={{
                    backgroundColor: "var(--bg-canvas)",
                    borderColor: "var(--border-control)",
                  }}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Clear search"
                    className="absolute right-1.5 flex h-8 w-8 items-center justify-center rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    <CloseGlyph size={14} />
                  </button>
                )}
              </div>
              <button
                type="button"
                aria-label="Close search bar"
                onClick={() => {
                  setSearchQuery("");
                  setCompactSearchOpen(false);
                }}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <CloseGlyph size={15} />
              </button>
            </div>
          )}
        </header>
        )}

        {showCompactCheer && focusTimer.pugCheer && (
          <div
            role="status"
            aria-live="polite"
            className="no-print mx-3 mt-2 flex shrink-0 items-center justify-between gap-2 rounded-md border px-3 py-2 text-[13px] font-medium lg:hidden"
            style={{
              borderColor: "var(--accent)",
              backgroundColor: "var(--surface-selected)",
              color: "var(--text-primary)",
            }}
          >
            <span className="flex items-center gap-2">
              <TimerGlyph size={14} className="shrink-0 text-[var(--accent)]" />
              <span>{focusTimer.pugCheer.message}</span>
            </span>
            <button
              type="button"
              onClick={() => setDismissedCheerId(focusTimer.pugCheer?.id ?? 0)}
              aria-label="Dismiss timer message"
              className="rounded p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <CloseGlyph size={14} />
            </button>
          </div>
        )}

        {actionError && (
          <div
            role="alert"
            className="no-print mx-4 mt-3 flex items-center justify-between gap-3 rounded-md border px-3.5 py-2.5 text-[13.5px] font-medium sm:mx-6"
            style={{
              borderColor: "var(--danger)",
              color: "var(--danger)",
              backgroundColor: "var(--danger-hover-bg)",
            }}
          >
            <span>{actionError}</span>
            <button
              type="button"
              onClick={() => setActionError(null)}
              aria-label="Dismiss error message"
              className="p-1"
            >
              <CloseGlyph size={14} />
            </button>
          </div>
        )}

        {/* Selection action bar (only shown when items are selected) */}
        {!activeNote && selectedItems.length > 0 && (
          <div
            role="region"
            aria-label="Selected item actions"
            className="no-print flex min-h-[52px] shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-2 sm:px-6"
            style={{
              backgroundColor: "var(--bg-chrome)",
              borderColor: "var(--border-subtle)",
            }}
          >
                <div className="flex w-full min-w-0 items-center justify-between gap-2 sm:w-auto sm:justify-start sm:gap-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    {selectedItems.length > 1 ? (
                      <span className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                        {selectedItems.length} items selected
                      </span>
                    ) : selectedFolderObj ? (
                      <>
                        <FolderIcon
                          size={18}
                          empty={
                            selectedFolderObj.noteCount === 0 &&
                            selectedFolderObj.subfolderCount === 0
                          }
                          tabColor={selectedFolderObj.tabColor}
                          selected
                        />
                        <span className="truncate text-[13.5px] font-semibold text-[var(--text-primary)]">
                          {selectedFolderObj.name}
                        </span>
                      </>
                    ) : selectedNoteObj ? (
                      <>
                        <NoteIcon
                          size={18}
                          hasImages={selectedNoteObj.attachmentCount > 0}
                          isFavorite={selectedNoteObj.isFavorite}
                          selected
                        />
                        <span className="truncate text-[13.5px] font-semibold text-[var(--text-primary)]">
                          {selectedNoteObj.title}
                        </span>
                      </>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedItems([]);
                      setAnchorKey(null);
                    }}
                    aria-label="Clear selection"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] sm:hidden"
                  >
                    <CloseGlyph size={15} />
                  </button>
                </div>

                <div className="flex w-full flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5 sm:w-auto sm:flex-wrap sm:overflow-visible sm:pb-0 [&>button]:shrink-0 [&>button]:whitespace-nowrap [&>div]:shrink-0">
                  {viewMode === "trash" ? (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleRestoreItems(selectedItems)}
                        className="flex min-h-[38px] items-center gap-1.5 rounded-md px-3 text-[13px] font-semibold"
                        style={{
                          backgroundColor: "var(--accent)",
                          color: "var(--accent-fg)",
                        }}
                      >
                        <RestoreGlyph size={14} />
                        <span>Restore</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDialogState({
                            kind: "permanent-delete",
                            items: selectedItems,
                            label:
                              selectedItems.length === 1
                                ? selectedFolderObj?.name ??
                                  selectedNoteObj?.title ??
                                  "this item"
                                : `${selectedItems.length} items`,
                          })
                        }
                        className="flex min-h-[38px] items-center gap-1.5 rounded-md border px-2.5 text-[13px] font-medium hover:bg-[var(--danger-hover-bg)]"
                        style={{
                          borderColor: "var(--border-subtle)",
                          color: "var(--danger)",
                        }}
                      >
                        <TrashGlyph size={14} />
                        <span>Delete Permanently</span>
                      </button>
                    </>
                  ) : selectedItems.length > 1 ? (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setDialogState({
                            kind: "move-items",
                            title: `Move ${selectedItems.length} items`,
                            items: selectedItems,
                            initialFolderId: currentFolderId,
                          })
                        }
                        className="flex min-h-[38px] items-center gap-1.5 rounded-md border px-2.5 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                        style={{ borderColor: "var(--border-subtle)" }}
                      >
                        <FolderMoveGlyph size={14} />
                        <span>Move</span>
                      </button>

                      {selectedNoteIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleBulkAction({
                              action: "favorite",
                              items: selectedItems,
                              isFavorite: true,
                            })
                          }
                          className="flex min-h-[38px] items-center gap-1.5 rounded-md border px-2.5 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                          style={{ borderColor: "var(--border-subtle)" }}
                        >
                          <StarGlyph size={14} filled className="text-[var(--accent)]" />
                          <span>Favorite</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          void handleBulkAction({
                            action: "trash",
                            items: selectedItems,
                          })
                        }
                        className="flex min-h-[38px] items-center gap-1.5 rounded-md border px-2.5 text-[13px] font-medium hover:bg-[var(--danger-hover-bg)]"
                        style={{
                          borderColor: "var(--border-subtle)",
                          color: "var(--danger)",
                        }}
                      >
                        <TrashGlyph size={14} />
                        <span>Move to Trash</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setSelectedItems([]);
                          setAnchorKey(null);
                        }}
                        className="min-h-[38px] rounded-md px-2.5 text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
                      >
                        Clear
                      </button>
                    </>
                  ) : selectedFolderObj ? (
                    <>
                      <button
                        type="button"
                        onClick={() => attemptOpenFolder(selectedFolderObj)}
                        className="min-h-[38px] rounded-md px-3 text-[13px] font-semibold"
                        style={{
                          backgroundColor: "var(--accent)",
                          color: "var(--accent-fg)",
                        }}
                      >
                        Open
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDialogState({
                            kind: "rename-folder",
                            folder: selectedFolderObj,
                          })
                        }
                        className="flex min-h-[38px] items-center gap-1.5 rounded-md border px-2.5 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                        style={{ borderColor: "var(--border-subtle)" }}
                      >
                        <PencilGlyph size={14} />
                        <span>Rename</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCreateNote(selectedFolderObj.id)}
                        className="flex min-h-[38px] items-center gap-1.5 rounded-md border px-2.5 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                        style={{ borderColor: "var(--border-subtle)" }}
                      >
                        <PlusGlyph size={14} />
                        <span>New Note</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDialogState({
                            kind: "move-items",
                            title: `Move "${selectedFolderObj.name}"`,
                            items: [{ type: "folder", id: selectedFolderObj.id }],
                            initialFolderId: selectedFolderObj.parentId,
                          })
                        }
                        className="flex min-h-[38px] items-center gap-1.5 rounded-md border px-2.5 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                        style={{ borderColor: "var(--border-subtle)" }}
                      >
                        <FolderMoveGlyph size={14} />
                        <span>Move</span>
                      </button>
                      {selectedFolderObj.parentId !== null && (
                        <button
                          type="button"
                          onClick={() => void handleMoveOutFolder(selectedFolderObj)}
                          className="flex min-h-[38px] items-center gap-1.5 rounded-md border px-2.5 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                          style={{ borderColor: "var(--border-subtle)" }}
                        >
                          <ArrowLeftGlyph size={14} />
                          <span>Move Out</span>
                        </button>
                      )}

                      <div
                        role="group"
                        aria-label="Folder tab color"
                        className="flex items-center gap-1 px-1"
                      >
                        {TAB_SWATCHES.map((sw) => {
                          const active = selectedFolderObj.tabColor === sw.id;
                          return (
                            <button
                              key={sw.id}
                              type="button"
                              aria-label={`Set ${selectedFolderObj.name} tab color to ${sw.label}`}
                              title={`Tab color: ${sw.label}`}
                              onClick={() =>
                                void handleUpdateFolder(selectedFolderObj.id, {
                                  tabColor: sw.id,
                                })
                              }
                              className="h-6 w-6 rounded-[4px] border transition-transform hover:scale-110"
                              style={{
                                backgroundColor: `var(--tab-${sw.id}-top)`,
                                borderColor: active
                                  ? "var(--text-primary)"
                                  : "transparent",
                              }}
                            />
                          );
                        })}
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setDialogState({
                            kind: "trash-folder",
                            folder: selectedFolderObj,
                          })
                        }
                        className="flex min-h-[38px] items-center gap-1.5 rounded-md border px-2.5 text-[13px] font-medium hover:bg-[var(--danger-hover-bg)]"
                        style={{
                          borderColor: "var(--border-subtle)",
                          color: "var(--danger)",
                        }}
                      >
                        <TrashGlyph size={14} />
                        <span>Delete</span>
                      </button>
                    </>
                  ) : selectedNoteObj ? (
                    <>
                      <button
                        type="button"
                        onClick={() => attemptOpenNote(selectedNoteObj)}
                        className="min-h-[38px] rounded-md px-3 text-[13px] font-semibold"
                        style={{
                          backgroundColor: "var(--accent)",
                          color: "var(--accent-fg)",
                        }}
                      >
                        Open
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDialogState({
                            kind: "rename-note",
                            note: selectedNoteObj,
                          })
                        }
                        className="flex min-h-[38px] items-center gap-1.5 rounded-md border px-2.5 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                        style={{ borderColor: "var(--border-subtle)" }}
                      >
                        <PencilGlyph size={14} />
                        <span>Rename</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDialogState({
                            kind: "move-items",
                            title: `Move "${selectedNoteObj.title}"`,
                            items: [{ type: "note", id: selectedNoteObj.id }],
                            initialFolderId: selectedNoteObj.folderId,
                          })
                        }
                        className="flex min-h-[38px] items-center gap-1.5 rounded-md border px-2.5 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                        style={{ borderColor: "var(--border-subtle)" }}
                      >
                        <FolderMoveGlyph size={14} />
                        <span>Move</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDuplicateNote(selectedNoteObj)}
                        className="flex min-h-[38px] items-center gap-1.5 rounded-md border px-2.5 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                        style={{ borderColor: "var(--border-subtle)" }}
                      >
                        <CopyGlyph size={14} />
                        <span>Duplicate</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void handleSaveNote(selectedNoteObj.id, {
                            isPinned: !selectedNoteObj.isPinned,
                          })
                        }
                        className="flex min-h-[38px] items-center gap-1.5 rounded-md border px-2.5 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                        style={{ borderColor: "var(--border-subtle)" }}
                      >
                        <PinGlyph
                          size={14}
                          filled={selectedNoteObj.isPinned}
                          className="text-[var(--accent)]"
                        />
                        <span>
                          {selectedNoteObj.isPinned ? "Unpin" : "Pin"}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void handleSaveNote(selectedNoteObj.id, {
                            isFavorite: !selectedNoteObj.isFavorite,
                          })
                        }
                        className="flex min-h-[38px] items-center gap-1.5 rounded-md border px-2.5 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                        style={{ borderColor: "var(--border-subtle)" }}
                      >
                        <StarGlyph
                          size={14}
                          filled={selectedNoteObj.isFavorite}
                          className="text-[var(--accent)]"
                        />
                        <span>
                          {selectedNoteObj.isFavorite ? "Unfavorite" : "Favorite"}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDialogState({
                            kind: "trash-note",
                            note: selectedNoteObj,
                          })
                        }
                        className="flex min-h-[38px] items-center gap-1.5 rounded-md border px-2.5 text-[13px] font-medium hover:bg-[var(--danger-hover-bg)]"
                        style={{
                          borderColor: "var(--border-subtle)",
                          color: "var(--danger)",
                        }}
                      >
                        <TrashGlyph size={14} />
                        <span>Delete</span>
                      </button>
                    </>
                  ) : null}
                </div>
          </div>
        )}

        <main
          id="main-content"
          ref={mainScrollRef}
          tabIndex={-1}
          onDragOver={(e) => {
            if (activeNote || viewMode === "trash") return;
            if (e.dataTransfer.types.includes("Files")) {
              e.preventDefault();
              setImportFileDragOver(true);
            }
          }}
          onDragLeave={(e) => {
            if (e.currentTarget.contains(e.relatedTarget as Node)) return;
            setImportFileDragOver(false);
          }}
          onDrop={(e) => {
            if (activeNote || viewMode === "trash") return;
            if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
              e.preventDefault();
              setImportFileDragOver(false);
              void handleImportMarkdownFiles(e.dataTransfer.files);
            }
          }}
          onContextMenu={(e) => {
            if (activeNote || viewMode === "trash") return;
            e.preventDefault();
            setContextTarget({ type: "workspace", x: e.clientX, y: e.clientY });
          }}
          className={`smooth-scroll-pane flex min-h-0 flex-1 flex-col ${
            activeIsPenNote ? "overflow-hidden" : "overflow-y-auto overflow-x-hidden"
          } focus:outline-none`}
        >
          {activeNote ? (
            <>
              {(openTabNotes.length > 0 || canGoBackNote || canGoForwardNote) && !(activeIsPenNote && splitFocusActive) && (
                <div
                  className="flex h-11 shrink-0 items-center gap-1 border-b px-2 sm:px-3"
                  style={{
                    borderColor: "var(--border-subtle)",
                    backgroundColor: "var(--bg-chrome)",
                  }}
                >
                  <button
                    type="button"
                    disabled={!canGoBackNote}
                    onClick={goBackNote}
                    aria-label="Previous note"
                    title="Previous note (Alt+Left)"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-35 sm:h-9 sm:w-9"
                  >
                    <ChevronLeftGlyph size={15} />
                  </button>
                  <button
                    type="button"
                    disabled={!canGoForwardNote}
                    onClick={goForwardNote}
                    aria-label="Next note"
                    title="Next note (Alt+Right)"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-35 sm:h-9 sm:w-9"
                  >
                    <ChevronRightGlyph size={15} />
                  </button>
                  <div
                    role="tablist"
                    aria-label="Open notes"
                    className="no-scrollbar flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto pl-0.5"
                  >
                  {openTabNotes.map((tabNote) => {
                    const isSelected = tabNote.id === activeNote.id;
                    const isPen = isPenNoteContent(tabNote.content);
                    return (
                      <div
                        key={tabNote.id}
                        role="presentation"
                        className="flex h-11 max-w-[184px] shrink-0 items-center gap-1 rounded-md border pl-2.5 pr-1 text-[12px] font-medium transition-colors sm:h-9 sm:max-w-[176px]"
                        style={{
                          borderColor: isSelected ? "var(--accent)" : "var(--border-subtle)",
                          backgroundColor: isSelected ? "var(--bg-canvas)" : "var(--bg-chrome)",
                          color: isSelected ? "var(--text-primary)" : "var(--text-secondary)",
                        }}
                      >
                        <button
                          type="button"
                          role="tab"
                          aria-selected={isSelected}
                          onClick={(e) => {
                            spawnClickRipple(e);
                            attemptOpenNote(tabNote);
                          }}
                          className="flex min-w-0 flex-1 items-center gap-1.5 py-1 text-left"
                          title={tabNote.title || "Untitled Note"}
                        >
                          {isPen ? (
                            <StylusPenGlyph
                              size={13}
                              className={
                                isSelected ? "shrink-0 text-[var(--accent)]" : "shrink-0 opacity-75"
                              }
                            />
                          ) : (
                            <FileDocGlyph
                              size={13}
                              className={
                                isSelected ? "shrink-0 text-[var(--accent)]" : "shrink-0 opacity-75"
                              }
                            />
                          )}
                          <span className="truncate">{tabNote.title || "Untitled Note"}</span>
                        </button>
                        <button
                          type="button"
                          aria-label={`Close ${tabNote.title || "Untitled Note"} tab`}
                          onClick={(e) => {
                            e.stopPropagation();
                            closeNoteTab(tabNote.id);
                          }}
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] sm:h-7 sm:w-7"
                        >
                          <CloseGlyph size={11} />
                        </button>
                      </div>
                    );
                  })}
                  </div>
                  <button
                    type="button"
                    aria-label="New note in tab"
                    title="New note tab"
                    onClick={(e) => {
                      spawnClickRipple(e);
                      void handleCreateNote(activeNote.folderId);
                    }}
                    className="ui-press flex h-11 w-11 shrink-0 items-center justify-center rounded-md border text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] sm:h-9 sm:w-9"
                    style={{
                      borderColor: "var(--border-subtle)",
                      backgroundColor: "var(--bg-chrome)",
                    }}
                  >
                    <PlusGlyph size={13} />
                  </button>
                </div>
              )}
              <Suspense
                fallback={
                  <div
                    aria-busy="true"
                    aria-label="Loading note editor"
                    className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-4 px-4 py-6 sm:px-8"
                  >
                    <div
                      className="h-9 w-56 animate-pulse rounded"
                      style={{ backgroundColor: "var(--bg-chrome)" }}
                    />
                    <div
                      className="h-[460px] w-full animate-pulse rounded-md border"
                      style={{
                        backgroundColor: "var(--bg-canvas)",
                        borderColor: "var(--border-subtle)",
                      }}
                    />
                  </div>
                }
              >
                {activeIsPenNote ? (
                  <LazyPenNoteEditor
                    key={activeNote.id}
                    note={activeNote}
                    allNotes={notes}
                    folders={folders}
                    initialPageIndex={
                      searchQuery.trim()
                        ? findFirstMatchingPenPage(activeNote.content, searchQuery.trim())
                        : 0
                    }
                    initialSearchQuery={searchQuery.trim()}
                    compactFocusMode={splitFocusActive}
                    onToggleCompactFocus={() =>
                      setSplitFocusOverride((prev) => !(prev ?? inMultiWindow))
                    }
                  onNoteLockAction={handleNoteLockAction}
                  onBack={() => {
                    setActiveNoteId(null);
                    setSidebarCollapsed(false);
                    setSelectedItems([]);
                    setAnchorKey(null);
                  }}
                  onSaveNote={handleSaveNote}
                  onMoveNote={(note) =>
                    setDialogState({
                      kind: "move-items",
                      title: `Move "${note.title}"`,
                      items: [{ type: "note", id: note.id }],
                      initialFolderId: note.folderId,
                    })
                  }
                  onDeleteNote={(note) =>
                    setDialogState({ kind: "trash-note", note })
                  }
                  onUploadAttachment={(noteId, file, dims) =>
                    handleUploadAttachment(noteId, file, dims ?? { width: null, height: null })
                  }
                  sidebarToggle={sidebarToggleControl}
                  theme={theme}
                  onChangeTheme={applyTheme}
                />
              ) : (
                <LazyNoteEditor
                  key={activeNote.id}
                  note={activeNote}
                  folders={folders}
                  allNotes={notes}
                  unlockedFolderIds={unlockedFolderIds}
                  unlockedNoteIds={unlockedNoteIds}
                  onOpenNoteById={attemptOpenNoteById}
                  onCreateLinkedNote={handleCreateLinkedNote}
                  onNoteLockAction={handleNoteLockAction}
                  onBack={() => {
                    setActiveNoteId(null);
                    setSidebarCollapsed(false);
                    setSelectedItems([]);
                    setAnchorKey(null);
                  }}
                  onOpenMobileMenu={() => setMobileMenuOpen(true)}
                  onSaveNote={handleSaveNote}
                  onUploadAttachment={handleUploadAttachment}
                  onDeleteAttachment={handleDeleteAttachment}
                  onMoveNote={(note) =>
                    setDialogState({
                      kind: "move-items",
                      title: `Move "${note.title}"`,
                      items: [{ type: "note", id: note.id }],
                      initialFolderId: note.folderId,
                    })
                  }
                  onDeleteNote={(note) =>
                    setDialogState({ kind: "trash-note", note })
                  }
                  onSaveAsTemplate={handleSaveAsTemplate}
                  onNoteRestored={(restored) => {
                    setNotes((prev) =>
                      prev.map((n) => (n.id === restored.id ? restored : n))
                    );
                    announce(`Restored version of ${restored.title}`);
                  }}
                  sidebarToggle={sidebarToggleControl}
                  theme={theme}
                  onChangeTheme={applyTheme}
                  onFlashcardDeckComplete={(count) =>
                    focusTimer.triggerCustomCheer(
                      `Reviewed ${count} card${count === 1 ? "" : "s"}!`
                    )
                  }
                />
              )}
              </Suspense>
            </>
          ) : viewMode === "calendar" ? (
            <div className="flex-1 px-3.5 py-4 sm:px-7 sm:py-6">
              <Suspense
                fallback={
                  <div
                    aria-busy="true"
                    aria-label="Loading calendar"
                    className="h-96 w-full animate-pulse rounded-md border"
                    style={{
                      backgroundColor: "var(--bg-chrome)",
                      borderColor: "var(--border-subtle)",
                    }}
                  />
                }
              >
                <LazyCalendarView
                  tasks={calendarTasks}
                  notes={notes}
                  focusStats={focusTimer.focusStats}
                  searchQuery={searchQuery}
                  onOpenNoteById={attemptOpenNoteById}
                  onCreateTask={handleCreateCalendarTask}
                  onUpdateTask={handleUpdateCalendarTask}
                  onDeleteTask={handleDeleteCalendarTask}
                />
              </Suspense>
            </div>
          ) : viewMode === "settings" ? (
            <div className="flex-1">
              <Suspense
                fallback={
                  <div
                    aria-busy="true"
                    aria-label="Loading settings"
                    className="mx-auto my-6 h-96 max-w-4xl animate-pulse rounded-2xl border"
                    style={{
                      backgroundColor: "var(--bg-chrome)",
                      borderColor: "var(--border-subtle)",
                    }}
                  />
                }
              >
                <LazySettingsView
                  key={settingsInitialTab}
                  initialTab={settingsInitialTab}
                  notesCount={notes.length}
                  foldersCount={folders.length}
                  weeklyFocusMinutes={focusTimer.focusStats.weekMinutes}
                  completedTasksCount={
                    calendarTasks.filter((t) => t.completed).length
                  }
                  theme={theme}
                  layoutMode={layoutMode}
                  sortMode={sortMode}
                  focusMinutes={focusTimer.focusMinutes}
                  breakMinutes={focusTimer.breakMinutes}
                  ambientSound={focusTimer.ambientSound}
                  soundEnabled={focusTimer.soundEnabled}
                  onClaimedBonus={(rewardXp, streakDays) => {
                    focusTimer.triggerCustomCheer(`Day ${streakDays} streak! +${rewardXp} XP!`);
                    announce(`Claimed Day ${streakDays} bonus: +${rewardXp} XP`);
                  }}
                  onChangeTheme={applyTheme}
                  onChangeLayout={changeLayoutMode}
                  onChangeSort={changeSortMode}
                  onUpdateTimerDurations={focusTimer.updateDurations}
                  onChangeAmbient={focusTimer.updateAmbientSound}
                  onToggleSound={focusTimer.toggleSound}
                  onOpenSync={() => setDialogState({ kind: "sync" })}
                  onOpenBackup={() => setDialogState({ kind: "backup" })}
                  mobileUpdate={mobileUpdate}
                  mobileUpdateProgress={mobileUpdateProgress}
                  onCheckForUpdates={handleCheckForMobileUpdates}
                  onDownloadUpdate={handleDownloadMobileUpdate}
                  onBack={() => setViewMode("browse")}
                />
              </Suspense>
            </div>
          ) : (
            <div
              key={`${viewMode}:${currentFolderId ?? "root"}:${activeTag ?? ""}`}
              className="view-enter flex-1 px-3.5 pt-4 pb-24 sm:px-7 sm:py-6"
              onClick={(e) => {
                if (e.target === e.currentTarget) {
                  setSelectedItems([]);
                  setAnchorKey(null);
                }
              }}
              onContextMenu={(e) => {
                if (viewMode === "trash") return;
                e.preventDefault();
                setContextTarget({ type: "workspace", x: e.clientX, y: e.clientY });
              }}
            >
              {viewMode !== "trash" && (
                <WorkspaceCompanionBanner
                  theme={theme}
                  paused={Boolean(dialogState) || Boolean(activeNote)}
                  focusTimer={{
                    phase: focusTimer.phase,
                    secondsLeft: focusTimer.secondsLeft,
                    progress: focusTimer.progress,
                    running: focusTimer.running,
                    focusMinutes: focusTimer.focusMinutes,
                    breakMinutes: focusTimer.breakMinutes,
                    soundEnabled: focusTimer.soundEnabled,
                    ambientSound: focusTimer.ambientSound,
                    ambientVolume: focusTimer.ambientVolume,
                    completedSessions: focusTimer.completedSessions,
                    focusStats: focusTimer.focusStats,
                    pugCheer: focusTimer.pugCheer,
                    onToggle: focusTimer.toggle,
                    onReset: focusTimer.reset,
                    onSkip: focusTimer.skipPhase,
                    onUpdateDurations: focusTimer.updateDurations,
                    onToggleSound: focusTimer.toggleSound,
                    onChangeAmbientSound: focusTimer.updateAmbientSound,
                    onChangeAmbientVolume: focusTimer.updateAmbientVolume,
                  }}
                />
              )}

              {companionHydrated && viewMode !== "trash" && canClaimDailyCheckIn(companionProfile) && (() => {
                const preview = getNextCheckInPreview(companionProfile);
                return (
                  <div
                    role="region"
                    aria-label="Daily login bonus"
                    className="no-print mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5"
                    style={{
                      backgroundColor: "var(--bg-elevated)",
                      borderColor: "var(--accent)",
                    }}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <CompanionSprite
                        animal={companionProfile.equippedAnimal}
                        hat={companionProfile.equippedHat}
                        pose="sit"
                        width={36}
                        height={38}
                      />
                      <div className="min-w-0">
                        <p className="text-[13.5px] font-bold text-[var(--text-primary)]">
                          Daily Login Bonus
                        </p>
                        <p className="flex flex-wrap items-center gap-1 text-[12px] text-[var(--text-secondary)]">
                          <span>Day {preview.dayInCycle}: +{preview.rewardXp} XP &amp;</span>
                          <CoinAmount
                            amount={preview.rewardXp}
                            prefix="+"
                            size={14}
                            className="font-semibold text-[var(--accent)]"
                          />
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveNoteId(null);
                          setSettingsInitialTab("companion");
                          setViewMode("settings");
                        }}
                        className="ui-press min-h-[38px] cursor-pointer rounded-lg border px-3 text-[12.5px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                        style={{ borderColor: "var(--border-subtle)" }}
                      >
                        Wardrobe
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          spawnClickRipple(e);
                          const res = claimDailyCheckIn(companionProfile);
                          if (!res.alreadyClaimed) {
                            const saved = saveCompanionProfile(res.nextProfile);
                            setCompanionProfile(saved);
                            focusTimer.triggerCustomCheer(
                              `Day ${res.streakDays} streak! +${res.rewardXp} XP!`
                            );
                            announce(
                              `Claimed Day ${res.streakDays} login bonus: +${res.rewardXp} XP`
                            );
                          }
                        }}
                        className="ui-press ui-ripple-host min-h-[38px] cursor-pointer rounded-lg px-3.5 text-[12.5px] font-semibold"
                        style={{
                          backgroundColor: "var(--accent)",
                          color: "var(--accent-fg)",
                        }}
                      >
                        Claim +{preview.rewardXp} XP
                      </button>
                    </div>
                  </div>
                );
              })()}

              {importFileDragOver && (
                <div
                  className="mb-4 rounded-md border-2 border-dashed px-4 py-3 text-center text-[13.5px] font-medium"
                  style={{
                    borderColor: "var(--accent)",
                    backgroundColor: "var(--surface-selected)",
                  }}
                >
                  Drop .md Markdown files here to import them into this folder.
                </div>
              )}

              <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
                <h1 className="theme-heading text-[20px] font-bold tracking-tight text-[var(--text-primary)]">
                  {searchQuery.trim()
                    ? `Search: "${searchQuery.trim()}"`
                    : viewMode === "favorites"
                      ? "Favorite Notes"
                      : viewMode === "recent"
                        ? "Recent Notes"
                        : viewMode === "trash"
                          ? "Trash"
                          : viewMode === "tag" && activeTag
                            ? `#${activeTag}`
                            : currentFolder
                              ? currentFolder.name
                              : "Workspace"}
                </h1>

                <div className="flex items-center gap-2">
                  <div className="hidden items-center gap-2 md:flex">
                    <StyledSelect
                      id="workspace-sort"
                      ariaLabel="Sort items"
                      value={sortMode}
                      options={SORT_OPTIONS}
                      onChange={changeSortMode}
                      size="sm"
                      align="right"
                      menuMinWidthPx={156}
                    />

                    <div
                      role="group"
                      aria-label="Layout view"
                      className="flex items-center overflow-hidden rounded-md border"
                      style={{ borderColor: "var(--border-subtle)" }}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          spawnClickRipple(e);
                          changeLayoutMode("grid");
                        }}
                        aria-pressed={layoutMode === "grid"}
                        aria-label="Icon grid view"
                        title="Icon grid view"
                        className="ui-press ui-ripple-host flex h-9 w-9 items-center justify-center transition-colors"
                        style={{
                          backgroundColor:
                            layoutMode === "grid"
                              ? "var(--surface-selected)"
                              : undefined,
                          color:
                            layoutMode === "grid"
                              ? "var(--accent)"
                              : "var(--text-secondary)",
                        }}
                      >
                        <GridViewGlyph size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          spawnClickRipple(e);
                          changeLayoutMode("list");
                        }}
                        aria-pressed={layoutMode === "list"}
                        aria-label="Compact list view"
                        title="Compact list view"
                        className="ui-press ui-ripple-host flex h-9 w-9 items-center justify-center border-l transition-colors"
                        style={{
                          borderColor: "var(--border-subtle)",
                          backgroundColor:
                            layoutMode === "list"
                              ? "var(--surface-selected)"
                              : undefined,
                          color:
                            layoutMode === "list"
                              ? "var(--accent)"
                              : "var(--text-secondary)",
                        }}
                      >
                        <ListViewGlyph size={15} />
                      </button>
                    </div>
                  </div>

                  {viewMode === "trash" && trashedCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setDialogState({ kind: "empty-trash" })}
                      className="min-h-[38px] rounded-md border px-3.5 text-[13px] font-semibold hover:bg-[var(--danger-hover-bg)]"
                      style={{
                        borderColor: "var(--danger)",
                        color: "var(--danger)",
                      }}
                    >
                      Empty Trash
                    </button>
                  )}
                </div>
              </div>

              <FileGrid
                folders={visibleFolders}
                notes={visibleNotes}
                loading={loading}
                error={loadError}
                viewMode={viewMode}
                layoutMode={layoutMode}
                unlockedFolderIds={unlockedFolderIds}
                unlockedNoteIds={unlockedNoteIds}
                currentFolder={currentFolder}
                parentFolder={parentFolder}
                searchQuery={searchQuery}
                selectedItems={selectedItems}
                draggedItem={draggedItem}
                activeDropTarget={activeDropTarget}
                canDropOnFolder={(targetId, override) =>
                  canDropOnFolder(targetId, override)
                }
                onRetryLoad={() => void loadWorkspace()}
                onSelectItem={handleSelectItem}
                onNavigateParent={() => {
                  if (justDraggedRef.current) return;
                  if (parentFolder) {
                    attemptOpenFolder(parentFolder);
                  } else {
                    setViewMode("browse");
                    setCurrentFolderId(null);
                    setSelectedItems([]);
                    setAnchorKey(null);
                  }
                }}
                onOpenFolder={(folder) => {
                  if (justDraggedRef.current) return;
                  attemptOpenFolder(folder);
                }}
                onOpenNote={(note) => {
                  if (justDraggedRef.current) return;
                  attemptOpenNote(note);
                }}
                onContextMenuFolder={(folder, x, y) =>
                  setContextTarget({ type: "folder", folder, x, y })
                }
                onContextMenuNote={(note, x, y) =>
                  setContextTarget({ type: "note", note, x, y })
                }
                onContextMenuWorkspace={(x, y) => {
                  if (viewMode !== "trash") {
                    setContextTarget({ type: "workspace", x, y });
                  }
                }}
                onStartPointerDrag={handleStartPointerDrag}
                onCreateNote={() =>
                  void handleCreateNote(
                    viewMode === "browse" ? currentFolderId : null
                  )
                }
                onCreateFolder={() =>
                  setDialogState({
                    kind: "create-folder",
                    parentId: viewMode === "browse" ? currentFolderId : null,
                  })
                }
                onClearSearch={() => setSearchQuery("")}
              />
            </div>
          )}
        </main>
      </div>

      <ContextMenu
        target={contextTarget}
        isTrashView={viewMode === "trash"}
        unlockedFolderIds={unlockedFolderIds}
        unlockedNoteIds={unlockedNoteIds}
        currentFolder={viewMode === "browse" ? currentFolder : null}
        foldersInView={visibleFolders.length > 0 ? visibleFolders : folders.filter((f) => f.parentId === (viewMode === "browse" ? currentFolderId : null))}
        onClose={() => setContextTarget(null)}
        onNewFolderHere={() =>
          setDialogState({
            kind: "create-folder",
            parentId: viewMode === "browse" ? currentFolderId : null,
          })
        }
        onNewSubfolder={(folder) =>
          setDialogState({ kind: "create-folder", parentId: folder.id })
        }
        onNewNoteHere={() =>
          void handleCreateNote(viewMode === "browse" ? currentFolderId : null)
        }
        onOpenTemplates={() => setDialogState({ kind: "templates" })}
        onImportMarkdown={() => importMdInputRef.current?.click()}
        onOpenFolder={attemptOpenFolder}
        onRenameFolder={(folder) =>
          setDialogState({ kind: "rename-folder", folder })
        }
        onMoveFolder={(folder) =>
          setDialogState({
            kind: "move-items",
            title: `Move "${folder.name}"`,
            items: [{ type: "folder", id: folder.id }],
            initialFolderId: folder.parentId,
          })
        }
        onMoveOutFolder={(folder) => void handleMoveOutFolder(folder)}
        onNewNoteInFolder={(folder) => void handleCreateNote(folder.id)}
        onChangeFolderTabColor={(folder, tabColor) =>
          void handleUpdateFolder(folder.id, { tabColor })
        }
        onFolderLockAction={handleFolderLockAction}
        onDeleteFolder={(folder) =>
          setDialogState({ kind: "trash-folder", folder })
        }
        onOpenNote={(note) => attemptOpenNote(note)}
        onRenameNote={(note) => setDialogState({ kind: "rename-note", note })}
        onDuplicateNote={(note) => void handleDuplicateNote(note)}
        onSaveNoteAsTemplate={(note) =>
          setDialogState({ kind: "save-template", note })
        }
        onMoveNote={(note) =>
          setDialogState({
            kind: "move-items",
            title: `Move "${note.title}"`,
            items: [{ type: "note", id: note.id }],
            initialFolderId: note.folderId,
          })
        }
        onMoveOutNote={(note) => void handleMoveOutNote(note)}
        onTogglePin={(note) =>
          void handleSaveNote(note.id, { isPinned: !note.isPinned })
        }
        onToggleFavorite={(note) =>
          void handleSaveNote(note.id, { isFavorite: !note.isFavorite })
        }
        onNoteLockAction={handleNoteLockAction}
        onDeleteNote={(note) => setDialogState({ kind: "trash-note", note })}
        onRestoreTarget={(target) => {
          if (target.type === "workspace") return;
          const item: SelectionEntry =
            target.type === "folder"
              ? { type: "folder", id: target.folder.id }
              : { type: "note", id: target.note.id };
          void handleRestoreItems([item]);
        }}
        onPermanentDeleteTarget={(target) => {
          if (target.type === "workspace") return;
          const item: SelectionEntry =
            target.type === "folder"
              ? { type: "folder", id: target.folder.id }
              : { type: "note", id: target.note.id };
          setDialogState({
            kind: "permanent-delete",
            items: [item],
            label:
              target.type === "folder" ? target.folder.name : target.note.title,
          });
        }}
      />

      {dialogState?.kind === "create-folder" && (
        <NameDialog
          title="New Folder"
          label="Folder name"
          initialValue=""
          placeholder="e.g. Research"
          submitLabel="Create Folder"
          onConfirm={(name) => handleCreateFolder(name, dialogState.parentId)}
          onClose={() => setDialogState(null)}
        />
      )}

      {dialogState?.kind === "rename-folder" && (
        <NameDialog
          title="Rename Folder"
          label="Folder name"
          initialValue={dialogState.folder.name}
          placeholder="Folder name"
          submitLabel="Save Name"
          onConfirm={(name) =>
            handleUpdateFolder(dialogState.folder.id, { name })
          }
          onClose={() => setDialogState(null)}
        />
      )}

      {dialogState?.kind === "rename-note" && (
        <NameDialog
          title="Rename Note"
          label="Note title"
          initialValue={dialogState.note.title}
          placeholder="Note title"
          submitLabel="Save Title"
          onConfirm={(title) =>
            handleSaveNote(dialogState.note.id, { title })
          }
          onClose={() => setDialogState(null)}
        />
      )}

      {dialogState?.kind === "move-items" && (
        <MoveItemsDialog
          title={dialogState.title}
          initialFolderId={dialogState.initialFolderId}
          movingItems={dialogState.items}
          folders={folders}
          onConfirm={async (targetFolderId) => {
            if (
              dialogState.items.length === 1 &&
              dialogState.items[0].type === "note"
            ) {
              await handleSaveNote(dialogState.items[0].id, {
                folderId: targetFolderId,
              });
            } else {
              await handleBulkAction({
                action: "move",
                items: dialogState.items,
                targetFolderId,
              });
            }
          }}
          onClose={() => setDialogState(null)}
        />
      )}

      {dialogState?.kind === "trash-folder" && (
        <DeleteConfirmDialog
          title={`Move "${dialogState.folder.name}" to Trash?`}
          description={
            dialogState.folder.noteCount > 0 ||
            dialogState.folder.subfolderCount > 0
              ? `"${dialogState.folder.name}" and its contents (${dialogState.folder.subfolderCount} subfolders, ${dialogState.folder.noteCount} direct notes) will be moved to Trash.`
              : `The empty folder "${dialogState.folder.name}" will be moved to Trash.`
          }
          confirmLabel="Move to Trash"
          onConfirm={() => handleTrashFolder(dialogState.folder)}
          onClose={() => setDialogState(null)}
        />
      )}

      {dialogState?.kind === "trash-note" && (
        <DeleteConfirmDialog
          title={`Move "${dialogState.note.title}" to Trash?`}
          description={`"${dialogState.note.title}" will be moved to Trash where you can restore it later.`}
          confirmLabel="Move to Trash"
          onConfirm={() => handleTrashNote(dialogState.note)}
          onClose={() => setDialogState(null)}
        />
      )}

      {dialogState?.kind === "permanent-delete" && (
        <DeleteConfirmDialog
          title={`Permanently delete ${dialogState.label}?`}
          description="This action cannot be undone. Any attached images inside deleted notes will also be removed from disk."
          confirmLabel="Delete Permanently"
          onConfirm={() => handlePermanentlyDeleteItems(dialogState.items)}
          onClose={() => setDialogState(null)}
        />
      )}

      {dialogState?.kind === "empty-trash" && (
        <DeleteConfirmDialog
          title="Empty Trash?"
          description={`Permanently delete all ${trashedCount} trashed items and their attached images? This cannot be undone.`}
          confirmLabel="Empty Trash"
          onConfirm={() => handleEmptyTrash()}
          onClose={() => setDialogState(null)}
        />
      )}

      {dialogState?.kind === "templates" && (
        <TemplatesDialog
          customTemplates={templates}
          onUseTemplate={handleCreateFromTemplate}
          onDeleteTemplate={handleDeleteTemplate}
          onClose={() => setDialogState(null)}
        />
      )}

      {dialogState?.kind === "save-template" && (
        <NameDialog
          title="Save as Template"
          label="Template name"
          initialValue={dialogState.note.title}
          placeholder="Template name"
          submitLabel="Save Template"
          onConfirm={(name) =>
            handleSaveAsTemplate(
              name,
              dialogState.note.content,
              dialogState.note.tags
            )
          }
          onClose={() => setDialogState(null)}
        />
      )}

      {dialogState?.kind === "backup" && (
        <BackupRestoreDialog
          onRestored={(ws) => {
            applyWorkspace(ws);
            setUnlockedFolderIds(new Set());
            setUnlockedNoteIds(new Set());
            setCurrentFolderId(null);
            setActiveNoteId(null);
            setSelectedItems([]);
            setAnchorKey(null);
          }}
          onClose={() => setDialogState(null)}
        />
      )}

      {dialogState?.kind === "sync" && (
        <SyncDialog
          onMerged={(ws) => {
            applyWorkspace(ws);
            announce("Synchronized workspace over Wi-Fi");
          }}
          onClose={() => setDialogState(null)}
        />
      )}

      {dialogState?.kind === "passcode" && (() => {
        const activePasscodeDialog = dialogState;
        return (
          <PasscodeDialog
            key={`${activePasscodeDialog.entityType}:${activePasscodeDialog.entityId}:${activePasscodeDialog.mode}`}
            mode={activePasscodeDialog.mode}
            entityType={activePasscodeDialog.entityType}
            entityName={activePasscodeDialog.entityName}
            onSubmit={(payload) =>
              handlePasscodeSubmit(activePasscodeDialog, payload)
            }
            onClose={() =>
              setDialogState((prev) =>
                prev === activePasscodeDialog ? null : prev
              )
            }
          />
        );
      })()}

      {draggedItem && dragPos && (
        <div
          data-drag-preview="true"
          aria-hidden="true"
          className="pointer-events-none fixed top-0 left-0 z-[100] flex items-center gap-2 rounded-lg border px-3 py-2 shadow-xl"
          style={{
            transform: `translate3d(${dragPos.x + 14}px, ${dragPos.y + 14}px, 0)`,
            backgroundColor: "var(--bg-elevated)",
            borderColor:
              activeDropTarget !== null ? "var(--accent)" : "var(--border-subtle)",
          }}
        >
          {draggedItem.type === "folder" ? (
            <FolderIcon size={18} />
          ) : (
            <NoteIcon size={18} />
          )}
          <div className="min-w-0">
            <p className="max-w-[180px] truncate text-[13px] font-semibold text-[var(--text-primary)]">
              {draggedItem.items && draggedItem.items.length > 1
                ? `${draggedItem.items.length} items`
                : draggedItem.label}
            </p>
            {activeDropTarget !== null && (
              <p className="max-w-[180px] truncate text-[11px] font-medium text-[var(--accent)]">
                {activeDropTarget === "root"
                  ? "Move to All Notes"
                  : `Move into ${folderMap.get(activeDropTarget)?.name ?? "folder"}`}
              </p>
            )}
          </div>
        </div>
      )}

      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </div>
      </div>
      </div>

      {!activeNote && viewMode !== "calendar" && viewMode !== "trash" && viewMode !== "settings" && (
        <div className="no-print fixed right-4 bottom-4 z-30 flex items-center gap-2 sm:hidden">
          <button
            type="button"
            onClick={(e) => {
              spawnClickRipple(e);
              void handleCreateNote(
                viewMode === "browse" ? currentFolderId : null
              );
            }}
            aria-label="New Note"
            className="ui-press ui-ripple-host flex h-14 items-center gap-1.5 rounded-full px-5 text-[14px] font-semibold shadow-lg"
            style={{
              backgroundColor: "var(--accent)",
              color: "var(--accent-fg)",
              boxShadow: "0 8px 24px rgba(0, 0, 0, 0.28)",
            }}
          >
            <PlusGlyph size={17} />
            <span>New Note</span>
          </button>
        </div>
      )}

      <UpdateModal
        open={showUpdateModal}
        theme={theme}
        update={mobileUpdate}
        progress={mobileUpdateProgress}
        inAppSupported={inAppUpdateSupported}
        onDownload={handleDownloadMobileUpdate}
        onCancelDownload={handleCancelMobileUpdate}
        onInstallPending={handleInstallPendingMobileUpdate}
        onOpenBrowserFallback={(url) => void openExternalUrl(url)}
        onLater={() => {
          setUpdateBannerDismissed(true);
          setUpdateModalForcedOpen(false);
        }}
        onSkip={(version) => {
          saveMobilePrefs({ skippedUpdateVersion: version });
          setSkippedUpdateVersion(version);
          setUpdateBannerDismissed(true);
          setUpdateModalForcedOpen(false);
        }}
      />

      {backExitToastVisible && (
        <div
          role="status"
          aria-live="polite"
          className="surface-pop no-print fixed bottom-6 left-1/2 z-[110] -translate-x-1/2 whitespace-nowrap rounded-full border px-4 py-2 text-[13px] font-medium shadow-xl"
          style={{
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--border-subtle)",
            color: "var(--text-primary)",
          }}
        >
          Press back again to exit
        </div>
      )}
    </>
  );
}
