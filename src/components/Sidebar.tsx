"use client";

import { memo, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type {
  FocusStatsSummary,
  FolderItem,
  NoteItem,
  SelectionEntry,
  ThemeId,
  ViewMode,
} from "@/types/notes";
import { FolderIcon } from "@/components/icons/FolderIcon";
import { PuggyBrandMark } from "@/components/icons/PuggyBrandMark";
import { FocusTimer } from "@/components/FocusTimer";
import { SidebarPugRunner } from "@/components/SidebarPugRunner";
import type {
  AmbientSoundId,
  FocusPhase,
  PugCheerEvent,
} from "@/lib/useFocusTimer";
import {
  AllNotesGlyph,
  BackupGlyph,
  CalendarGlyph,
  ChevronRightGlyph,
  ClockGlyph,
  CloseGlyph,
  LockGlyph,
  PlusGlyph,
  SettingsGlyph,
  StarGlyph,
  TrashGlyph,
  UnlockGlyph,
  WifiSyncGlyph,
} from "@/components/icons/UiGlyphs";
import { spawnClickRipple } from "@/lib/motion";
import {
  loadDesktopPrefs,
  PREFS_CHANGED_EVENT,
  saveDesktopPrefs,
  type DesktopUserPreferences,
} from "@/lib/user-preferences";

export interface DragPayload {
  type: "folder" | "note";
  id: string;
  label: string;
  items?: SelectionEntry[];
}

interface SidebarProps {
  folders: FolderItem[];
  notes: NoteItem[];
  pendingTaskCount: number;
  trashedCount: number;
  viewMode: ViewMode;
  currentFolderId: string | null;
  activeNoteId: string | null;
  tags: Array<{ tag: string; count: number }>;
  activeTag: string | null;
  collapsed: boolean;
  mobileOpen: boolean;
  theme: ThemeId;
  unlockedFolderIds: Set<string>;
  focusTimer: {
    phase: FocusPhase;
    secondsLeft: number;
    progress: number;
    running: boolean;
    focusMinutes: number;
    breakMinutes: number;
    soundEnabled: boolean;
    ambientSound: AmbientSoundId;
    ambientVolume: number;
    completedSessions: number;
    focusStats: FocusStatsSummary;
    pugCheer: PugCheerEvent | null;
    onToggle: () => void;
    onReset: () => void;
    onSkip: () => void;
    onUpdateDurations: (focusMins: number, breakMins: number) => void;
    onToggleSound: () => void;
    onChangeAmbientSound: (mode: AmbientSoundId) => void;
    onChangeAmbientVolume: (vol: number) => void;
  };
  draggedItem: DragPayload | null;
  activeDropTarget: string | "root" | null;
  canDropOnFolder: (targetFolderId: string | null, override?: DragPayload | null) => boolean;
  onSelectLibraryView: (mode: ViewMode) => void;
  onSelectFolder: (folderId: string) => void;
  onSelectTag: (tag: string) => void;
  onCreateFolder: (parentId: string | null) => void;
  onOpenSync: () => void;
  onOpenBackup: () => void;
  onStartPointerDrag: (payload: DragPayload, startX: number, startY: number) => void;
  onFolderContextMenu: (folder: FolderItem, x: number, y: number) => void;
  onWorkspaceContextMenu: (x: number, y: number) => void;
  onCloseMobile: () => void;
  triggerRef?: React.RefObject<HTMLButtonElement | null>;
}

const emptySubscribe = () => () => {};

function getIsDesktopClient(): boolean {
  return (
    typeof window !== "undefined" &&
    Boolean(
      (window as Window & { __PERSONAL_NOTES_DESKTOP__?: boolean })
        .__PERSONAL_NOTES_DESKTOP__
    )
  );
}

function SidebarInner({
  folders,
  notes,
  pendingTaskCount,
  trashedCount,
  viewMode,
  currentFolderId,
  activeNoteId,
  tags,
  activeTag,
  collapsed,
  mobileOpen,
  theme,
  unlockedFolderIds,
  focusTimer,
  draggedItem,
  activeDropTarget,
  canDropOnFolder,
  onSelectLibraryView,
  onSelectFolder,
  onSelectTag,
  onCreateFolder,
  onOpenSync,
  onOpenBackup,
  onStartPointerDrag,
  onFolderContextMenu,
  onWorkspaceContextMenu,
  onCloseMobile,
  triggerRef,
}: SidebarProps) {
  const isDesktopRuntime = useSyncExternalStore(
    emptySubscribe,
    getIsDesktopClient,
    () => false
  );
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [showAllTags, setShowAllTags] = useState(false);
  const [desktopPrefs, setDesktopPrefs] = useState<DesktopUserPreferences>(() =>
    loadDesktopPrefs()
  );
  const tagsExpanded = desktopPrefs.sidebarTagsExpanded !== false;
  const tagSort = desktopPrefs.sidebarTagSort === "name" ? "name" : "count";
  const sortedTags = useMemo(() => {
    const copy = [...tags];
    if (tagSort === "count") {
      copy.sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
    } else {
      copy.sort((a, b) => a.tag.localeCompare(b.tag));
    }
    return copy;
  }, [tags, tagSort]);
  const visibleTags = useMemo(() => {
    if (showAllTags || sortedTags.length <= 5) return sortedTags;
    const top = sortedTags.slice(0, 5);
    if (
      viewMode === "tag" &&
      activeTag &&
      !top.some((item) => item.tag === activeTag)
    ) {
      const activeEntry = sortedTags.find((item) => item.tag === activeTag);
      if (activeEntry) return [...top, activeEntry];
    }
    return top;
  }, [activeTag, showAllTags, sortedTags, viewMode]);
  const hiddenTagCount = Math.max(0, sortedTags.length - visibleTags.length);
  const drawerRef = useRef<HTMLDivElement>(null);
  const desktopNavRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const sync = () => setDesktopPrefs(loadDesktopPrefs());
    window.addEventListener(PREFS_CHANGED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(PREFS_CHANGED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const favoriteCount = notes.filter((n) => n.isFavorite).length;
  const totalCount = notes.length;
  const recentCount = Math.min(notes.length, 12);

  const onCloseMobileRef = useRef(onCloseMobile);
  useEffect(() => {
    onCloseMobileRef.current = onCloseMobile;
  }, [onCloseMobile]);

  useEffect(() => {
    if (!mobileOpen) return;
    const drawer = drawerRef.current;
    if (!drawer) return;

    const getFocusables = () =>
      Array.from(
        drawer.querySelectorAll<HTMLElement>(
          'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((el) => el.offsetParent !== null);
    getFocusables()[0]?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCloseMobileRef.current();
        triggerRef?.current?.focus();
        return;
      }
      if (e.key !== "Tab") return;
      const focusables = getFocusables();
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileOpen, triggerRef]);

  function toggleExpand(folderId: string) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(folderId)) {
        next.delete(folderId);
      } else {
        next.add(folderId);
      }
      return next;
    });
  }

  function renderFolderTree(parentId: string | null, depth: number) {
    const children = folders
      .filter((f) => f.parentId === parentId)
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));

    if (children.length === 0) return null;

    return (
      <ul
        className={depth > 0 ? "folder-tree-reveal space-y-0.5" : "space-y-0.5"}
        role="group"
      >
        {children.map((folder) => {
          const hasChildren = folders.some((f) => f.parentId === folder.id);
          const isExpanded = expandedIds.has(folder.id);
          const isSelected =
            viewMode === "browse" &&
            currentFolderId === folder.id &&
            activeNoteId === null;
          const isDropTarget = activeDropTarget === folder.id;
          const isEmpty = folder.noteCount === 0 && folder.subfolderCount === 0;
          const isDraggedSelf =
            draggedItem !== null &&
            (draggedItem.items ?? [{ type: draggedItem.type, id: draggedItem.id }]).some(
              (it) => it.type === "folder" && it.id === folder.id
            );

          return (
            <li key={folder.id}>
              <div
                data-drop-folder-id={viewMode !== "trash" ? folder.id : undefined}
                onPointerDown={(e) => {
                  if (viewMode === "trash" || e.button !== 0 || e.pointerType === "touch") return;
                  if ((e.target as HTMLElement).closest('[data-no-drag="true"]')) return;
                  onStartPointerDrag(
                    {
                      type: "folder",
                      id: folder.id,
                      label: folder.name,
                      items: [{ type: "folder", id: folder.id }],
                    },
                    e.clientX,
                    e.clientY
                  );
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onFolderContextMenu(folder, e.clientX, e.clientY);
                }}
                className={`group relative flex items-center rounded-md transition-colors select-none ${
                  isDraggedSelf ? "opacity-50" : ""
                }`}
                style={{
                  paddingLeft: `${8 + depth * 14}px`,
                  backgroundColor: isDropTarget
                    ? "var(--surface-selected)"
                    : isSelected
                      ? "var(--surface-selected)"
                      : undefined,
                  boxShadow: isDropTarget ? "inset 0 0 0 2px var(--accent)" : undefined,
                }}
              >
                {isSelected && (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r"
                    style={{ backgroundColor: "var(--accent)" }}
                  />
                )}
                {hasChildren ? (
                  <button
                    type="button"
                    data-no-drag="true"
                    aria-label={isExpanded ? `Collapse ${folder.name}` : `Expand ${folder.name}`}
                    aria-expanded={isExpanded}
                    onClick={() => toggleExpand(folder.id)}
                    className="flex h-11 w-6 shrink-0 items-center justify-center rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    <ChevronRightGlyph
                      size={13}
                      className={isExpanded ? "rotate-90 transition-transform" : "transition-transform"}
                    />
                  </button>
                ) : (
                  <span className="w-6 shrink-0" aria-hidden="true" />
                )}

                <button
                  type="button"
                  onClick={(e) => {
                    spawnClickRipple(e);
                    onSelectFolder(folder.id);
                    onCloseMobile();
                  }}
                  aria-current={isSelected ? "page" : undefined}
                  className={`ui-press ui-ripple-host flex min-h-[44px] flex-1 items-center gap-2.5 pr-2.5 text-left text-[13.5px] transition-colors ${
                    isSelected
                      ? "font-semibold text-[var(--text-primary)]"
                      : "font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                  } rounded-md`}
                >
                  <FolderIcon
                    size={18}
                    empty={isEmpty}
                    selected={isSelected}
                    dropTarget={isDropTarget}
                    tabColor={folder.tabColor}
                    coverStamp={folder.coverStamp}
                    className="shrink-0"
                  />
                  <span className="min-w-0 flex-1 truncate">{folder.name}</span>
                  {(folder.isLocked || folder.inheritedLockFolderId) && (
                    <span
                      aria-label={
                        unlockedFolderIds.has(folder.id) ||
                        (folder.inheritedLockFolderId !== null &&
                          unlockedFolderIds.has(folder.inheritedLockFolderId))
                          ? "Unlocked folder"
                          : "Locked folder"
                      }
                      className="shrink-0 text-[var(--accent)]"
                    >
                      {unlockedFolderIds.has(folder.id) ||
                      (folder.inheritedLockFolderId !== null &&
                        unlockedFolderIds.has(folder.inheritedLockFolderId)) ? (
                        <UnlockGlyph size={12} />
                      ) : (
                        <LockGlyph size={12} />
                      )}
                    </span>
                  )}
                  <span className="text-[11.5px] font-medium text-[var(--text-secondary)] tabular-nums">
                    {folder.noteCount}
                  </span>
                </button>
              </div>
              {hasChildren && isExpanded && renderFolderTree(folder.id, depth + 1)}
            </li>
          );
        })}
      </ul>
    );
  }

  const canDropRoot = draggedItem !== null && canDropOnFolder(null);
  const isRootDropActive = activeDropTarget === "root" && canDropRoot;

  function renderNavBody(
    navRef?: React.RefObject<HTMLElement | null>,
    isMobileDrawer = false
  ) {
    const showSidebarBrandHeader = !isDesktopRuntime || isMobileDrawer;
    return (
      <div
        className="theme-sidebar flex h-full flex-col border-r"
        style={{
          borderColor: "var(--border-subtle)",
        }}
      >
        {showSidebarBrandHeader && (
          <div
            className="flex items-center justify-between border-b px-4 py-3"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <div className="flex items-center gap-2.5">
              <PuggyBrandMark size={22} />
              <span className="text-[15.5px] font-bold tracking-tight text-[var(--text-primary)]">
                puggyNote
              </span>
            </div>
            {mobileOpen && (
              <button
                type="button"
                onClick={() => {
                  onCloseMobile();
                  triggerRef?.current?.focus();
                }}
                aria-label="Close sidebar"
                className="flex h-11 w-11 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] lg:hidden"
              >
                <CloseGlyph size={16} />
              </button>
            )}
          </div>
        )}

        <nav
          ref={navRef}
          aria-label="Workspace navigation"
          onContextMenu={(e) => {
            if (viewMode === "trash") return;
            e.preventDefault();
            onWorkspaceContextMenu(e.clientX, e.clientY);
          }}
          className="smooth-scroll-pane flex-1 overflow-y-auto px-2.5 py-3"
        >
          <div className="mb-5">
            <p className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
              Library
            </p>
            <ul className="space-y-0.5">
              <li>
                <div
                  data-drop-folder-id={viewMode !== "trash" ? "__root__" : undefined}
                  className="relative rounded-md"
                >
                  {viewMode === "browse" && currentFolderId === null && activeNoteId === null && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r"
                      style={{ backgroundColor: "var(--accent)" }}
                    />
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      spawnClickRipple(e);
                      onSelectLibraryView("browse");
                      onCloseMobile();
                    }}
                    aria-current={
                      viewMode === "browse" && currentFolderId === null && activeNoteId === null
                        ? "page"
                        : undefined
                    }
                    className="ui-press ui-ripple-host flex min-h-[44px] w-full items-center gap-2.5 rounded-md px-3 text-left text-[13.5px] transition-colors hover:bg-[var(--surface-hover)]"
                    style={{
                      backgroundColor:
                        isRootDropActive ||
                        (viewMode === "browse" && currentFolderId === null && activeNoteId === null)
                          ? "var(--surface-selected)"
                          : undefined,
                      outline: isRootDropActive
                        ? "2px solid var(--accent)"
                        : canDropRoot
                          ? "1px dashed var(--accent)"
                          : undefined,
                      outlineOffset: "-2px",
                      fontWeight:
                        viewMode === "browse" && currentFolderId === null && activeNoteId === null
                          ? 600
                          : 500,
                    }}
                  >
                    <AllNotesGlyph size={16} className="shrink-0 text-[var(--accent)]" />
                    <span className="flex-1 truncate">
                      {canDropRoot ? "All Notes (Move Out)" : "All Notes"}
                    </span>
                    <span className="text-[11.5px] text-[var(--text-secondary)] tabular-nums">
                      {totalCount}
                    </span>
                  </button>
                </div>
              </li>

              <li>
                <div className="relative">
                  {viewMode === "favorites" && activeNoteId === null && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r"
                      style={{ backgroundColor: "var(--accent)" }}
                    />
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      spawnClickRipple(e);
                      onSelectLibraryView("favorites");
                      onCloseMobile();
                    }}
                    aria-current={viewMode === "favorites" && activeNoteId === null ? "page" : undefined}
                    className="ui-press ui-ripple-host flex min-h-[44px] w-full items-center gap-2.5 rounded-md px-3 text-left text-[13.5px] transition-colors hover:bg-[var(--surface-hover)]"
                    style={{
                      backgroundColor:
                        viewMode === "favorites" && activeNoteId === null
                          ? "var(--surface-selected)"
                          : undefined,
                      fontWeight: viewMode === "favorites" && activeNoteId === null ? 600 : 500,
                    }}
                  >
                    <StarGlyph
                      size={16}
                      filled={viewMode === "favorites"}
                      className="shrink-0 text-[var(--accent)]"
                    />
                    <span className="flex-1 truncate">Favorites</span>
                    <span className="text-[11.5px] text-[var(--text-secondary)] tabular-nums">
                      {favoriteCount}
                    </span>
                  </button>
                </div>
              </li>

              <li>
                <div className="relative">
                  {viewMode === "recent" && activeNoteId === null && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r"
                      style={{ backgroundColor: "var(--accent)" }}
                    />
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      spawnClickRipple(e);
                      onSelectLibraryView("recent");
                      onCloseMobile();
                    }}
                    aria-current={viewMode === "recent" && activeNoteId === null ? "page" : undefined}
                    className="ui-press ui-ripple-host flex min-h-[44px] w-full items-center gap-2.5 rounded-md px-3 text-left text-[13.5px] transition-colors hover:bg-[var(--surface-hover)]"
                    style={{
                      backgroundColor:
                        viewMode === "recent" && activeNoteId === null
                          ? "var(--surface-selected)"
                          : undefined,
                      fontWeight: viewMode === "recent" && activeNoteId === null ? 600 : 500,
                    }}
                  >
                    <ClockGlyph size={16} className="shrink-0 text-[var(--accent)]" />
                    <span className="flex-1 truncate">Recent</span>
                    <span className="text-[11.5px] text-[var(--text-secondary)] tabular-nums">
                      {recentCount}
                    </span>
                  </button>
                </div>
              </li>

              <li>
                <div className="relative">
                  {viewMode === "calendar" && activeNoteId === null && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r"
                      style={{ backgroundColor: "var(--accent)" }}
                    />
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      spawnClickRipple(e);
                      onSelectLibraryView("calendar");
                      onCloseMobile();
                    }}
                    aria-current={viewMode === "calendar" && activeNoteId === null ? "page" : undefined}
                    className="ui-press ui-ripple-host flex min-h-[44px] w-full items-center gap-2.5 rounded-md px-3 text-left text-[13.5px] transition-colors hover:bg-[var(--surface-hover)]"
                    style={{
                      backgroundColor:
                        viewMode === "calendar" && activeNoteId === null
                          ? "var(--surface-selected)"
                          : undefined,
                      fontWeight: viewMode === "calendar" && activeNoteId === null ? 600 : 500,
                    }}
                  >
                    <CalendarGlyph size={16} className="shrink-0 text-[var(--accent)]" />
                    <span className="flex-1 truncate">Calendar</span>
                    <span className="text-[11.5px] text-[var(--text-secondary)] tabular-nums">
                      {pendingTaskCount}
                    </span>
                  </button>
                </div>
              </li>

              <li>
                <div className="relative">
                  {viewMode === "trash" && activeNoteId === null && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r"
                      style={{ backgroundColor: "var(--accent)" }}
                    />
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      spawnClickRipple(e);
                      onSelectLibraryView("trash");
                      onCloseMobile();
                    }}
                    aria-current={viewMode === "trash" && activeNoteId === null ? "page" : undefined}
                    className="ui-press ui-ripple-host flex min-h-[44px] w-full items-center gap-2.5 rounded-md px-3 text-left text-[13.5px] transition-colors hover:bg-[var(--surface-hover)]"
                    style={{
                      backgroundColor:
                        viewMode === "trash" && activeNoteId === null
                          ? "var(--surface-selected)"
                          : undefined,
                      fontWeight: viewMode === "trash" && activeNoteId === null ? 600 : 500,
                    }}
                  >
                    <TrashGlyph size={16} className="shrink-0 text-[var(--text-secondary)]" />
                    <span className="flex-1 truncate">Trash</span>
                    <span className="text-[11.5px] text-[var(--text-secondary)] tabular-nums">
                      {trashedCount}
                    </span>
                  </button>
                </div>
              </li>
            </ul>
          </div>

          <div>
            <div
              data-drop-folder-id={viewMode !== "trash" ? "__root__" : undefined}
              className="mb-1 flex items-center justify-between rounded-md px-2.5 py-1.5 transition-colors"
              style={{
                backgroundColor: isRootDropActive ? "var(--surface-selected)" : undefined,
                outline: isRootDropActive
                  ? "2px solid var(--accent)"
                  : canDropRoot
                    ? "1px dashed var(--accent)"
                    : undefined,
                outlineOffset: "-1px",
              }}
            >
              <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                {canDropRoot ? "Drop here for root" : "Folders"}
              </p>
            </div>
            {folders.length === 0 ? (
              <p className="px-3 py-2 text-[12.5px] text-[var(--text-secondary)]">
                No folders yet.
              </p>
            ) : (
              renderFolderTree(null, 0)
            )}
          </div>

          {sortedTags.length > 0 && (
            <div className="mt-5">
              <div className="mb-1 flex items-center justify-between gap-1 px-2">
                <button
                  type="button"
                  aria-expanded={tagsExpanded}
                  onClick={() => {
                    saveDesktopPrefs({ sidebarTagsExpanded: !tagsExpanded });
                  }}
                  className="ui-press flex min-h-[28px] flex-1 cursor-pointer items-center gap-1.5 rounded px-0.5 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
                >
                  <ChevronRightGlyph
                    size={12}
                    className={`shrink-0 transition-transform duration-150 ${
                      tagsExpanded ? "rotate-90" : ""
                    }`}
                  />
                  <span>Tags</span>
                  <span className="ml-0.5 text-[10.5px] font-medium tabular-nums opacity-75">
                    {sortedTags.length}
                  </span>
                </button>
                {tagsExpanded && sortedTags.length > 1 && (
                  <button
                    type="button"
                    aria-label={
                      tagSort === "count"
                        ? "Sort tags alphabetically"
                        : "Sort tags by note count"
                    }
                    title={
                      tagSort === "count"
                        ? "Sorted by count. Click for A-Z."
                        : "Sorted A-Z. Click for count."
                    }
                    onClick={() => {
                      saveDesktopPrefs({
                        sidebarTagSort: tagSort === "count" ? "name" : "count",
                      });
                    }}
                    className="ui-press min-h-[24px] shrink-0 cursor-pointer rounded px-1.5 text-[10.5px] font-semibold text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                  >
                    {tagSort === "count" ? "Top" : "A-Z"}
                  </button>
                )}
              </div>

              {tagsExpanded && (
                <ul className="space-y-0.5" aria-label="Tags">
                  {visibleTags.map(({ tag, count }) => {
                    const selected =
                      viewMode === "tag" &&
                      activeTag === tag &&
                      activeNoteId === null;
                    return (
                      <li key={tag}>
                        <div className="relative">
                          {selected && (
                            <span
                              aria-hidden="true"
                              className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r"
                              style={{ backgroundColor: "var(--accent)" }}
                            />
                          )}
                          <button
                            type="button"
                            aria-current={selected ? "page" : undefined}
                            onClick={(e) => {
                              spawnClickRipple(e);
                              onSelectTag(tag);
                              onCloseMobile();
                            }}
                            className="ui-press ui-ripple-host flex min-h-[34px] w-full cursor-pointer items-center gap-2 rounded-md px-3 text-left text-[13px] transition-colors hover:bg-[var(--surface-hover)]"
                            style={{
                              backgroundColor: selected
                                ? "var(--surface-selected)"
                                : undefined,
                              fontWeight: selected ? 600 : 500,
                              color: selected
                                ? "var(--accent)"
                                : "var(--text-primary)",
                            }}
                          >
                            <span
                              aria-hidden="true"
                              className="w-3 shrink-0 text-center text-[13px] font-medium"
                              style={{
                                color: selected
                                  ? "var(--accent)"
                                  : "var(--text-secondary)",
                              }}
                            >
                              #
                            </span>
                            <span className="flex-1 truncate">{tag}</span>
                            <span className="text-[11.5px] text-[var(--text-secondary)] tabular-nums">
                              {count}
                            </span>
                          </button>
                        </div>
                      </li>
                    );
                  })}

                  {sortedTags.length > 5 && (
                    <li>
                      <button
                        type="button"
                        onClick={() => setShowAllTags((v) => !v)}
                        className="ui-press min-h-[32px] w-full cursor-pointer rounded-md px-3 text-left text-[12px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                      >
                        {showAllTags
                          ? "Show less"
                          : `Show ${hiddenTagCount} more...`}
                      </button>
                    </li>
                  )}
                </ul>
              )}
            </div>
          )}
        </nav>

        {desktopPrefs.showFocusTimer && (
          <FocusTimer
            phase={focusTimer.phase}
            secondsLeft={focusTimer.secondsLeft}
            progress={focusTimer.progress}
            running={focusTimer.running}
            focusMinutes={focusTimer.focusMinutes}
            breakMinutes={focusTimer.breakMinutes}
            soundEnabled={focusTimer.soundEnabled}
            ambientSound={focusTimer.ambientSound}
            ambientVolume={focusTimer.ambientVolume}
            completedSessions={focusTimer.completedSessions}
            focusStats={focusTimer.focusStats}
            onToggle={focusTimer.onToggle}
            onReset={focusTimer.onReset}
            onSkip={focusTimer.onSkip}
            onUpdateDurations={focusTimer.onUpdateDurations}
            onToggleSound={focusTimer.onToggleSound}
            onChangeAmbientSound={focusTimer.onChangeAmbientSound}
            onChangeAmbientVolume={focusTimer.onChangeAmbientVolume}
          />
        )}

        {desktopPrefs.showPugMeadow && (
          <SidebarPugRunner
            externalCheer={focusTimer.pugCheer}
            theme={theme}
            focusPhase={focusTimer.phase}
            focusRunning={focusTimer.running}
            completedSessions={focusTimer.completedSessions}
            ambientSound={focusTimer.ambientSound}
          />
        )}

        <div
          className="flex items-center gap-2 border-t p-2.5"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <button
            type="button"
            onClick={(e) => {
              spawnClickRipple(e);
              onCreateFolder(viewMode === "browse" ? currentFolderId : null);
              onCloseMobile();
            }}
            className="ui-press ui-ripple-host flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-md border px-3 text-[13.5px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-hover)]"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <PlusGlyph size={15} />
            <span>New Folder</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              spawnClickRipple(e);
              onOpenSync();
              onCloseMobile();
            }}
            aria-label="Sync devices"
            title="Sync devices"
            className="ui-press ui-ripple-host flex h-11 w-11 shrink-0 items-center justify-center rounded-md border text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-hover)]"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <WifiSyncGlyph size={16} />
          </button>

          <button
            type="button"
            onClick={(e) => {
              spawnClickRipple(e);
              onOpenBackup();
              onCloseMobile();
            }}
            aria-label="Backup and restore"
            title="Backup and restore"
            className="ui-press ui-ripple-host flex h-11 w-11 shrink-0 items-center justify-center rounded-md border text-[var(--text-primary)] transition-colors hover:bg-[var(--surface-hover)]"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <BackupGlyph size={16} />
          </button>

          <button
            type="button"
            aria-current={viewMode === "settings" && activeNoteId === null ? "page" : undefined}
            onClick={(e) => {
              spawnClickRipple(e);
              onSelectLibraryView("settings");
              onCloseMobile();
            }}
            aria-label="Settings"
            title="Settings"
            className="ui-press ui-ripple-host flex h-11 w-11 shrink-0 items-center justify-center rounded-md border transition-colors hover:bg-[var(--surface-hover)]"
            style={{
              borderColor:
                viewMode === "settings" && activeNoteId === null
                  ? "var(--accent)"
                  : "var(--border-subtle)",
              backgroundColor:
                viewMode === "settings" && activeNoteId === null
                  ? "var(--surface-selected)"
                  : undefined,
              color:
                viewMode === "settings" && activeNoteId === null
                  ? "var(--accent)"
                  : "var(--text-primary)",
            }}
          >
            <SettingsGlyph size={16} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      {!collapsed && (
        <aside className="no-print hidden w-[248px] shrink-0 lg:block">
          {renderNavBody(desktopNavRef)}
        </aside>
      )}

      {mobileOpen && (
        <div className="no-print fixed inset-0 z-[70] flex lg:hidden">
          <div
            className="backdrop-fade fixed inset-0 bg-black/45"
            aria-hidden="true"
            onClick={() => {
              onCloseMobile();
              triggerRef?.current?.focus();
            }}
          />
          <div
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-label="Workspace folders"
            className="drawer-slide relative z-10 h-full w-[272px] max-w-[85vw] shadow-xl"
          >
            {renderNavBody(undefined, true)}
          </div>
        </div>
      )}
    </>
  );
}

export const Sidebar = memo(SidebarInner);
