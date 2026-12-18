"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type {
  CoverStampId,
  FolderItem,
  FolderTabColor,
  NoteItem,
} from "@/types/notes";
import {
  ArrowLeftGlyph,
  CheckGlyph,
  CloseGlyph,
  CopyGlyph,
  FolderMoveGlyph,
  LockGlyph,
  PencilGlyph,
  PinGlyph,
  PlusGlyph,
  RestoreGlyph,
  StarGlyph,
  StylusPenGlyph,
  TemplateGlyph,
  TrashGlyph,
  UnlockGlyph,
  UploadGlyph,
} from "@/components/icons/UiGlyphs";
import {
  COVER_STAMP_OPTIONS,
  CoverStampGlyph,
} from "@/components/icons/CoverStampGlyph";
import { FolderIcon } from "@/components/icons/FolderIcon";
import { NoteIcon } from "@/components/icons/NoteIcon";

export type ContextTarget =
  | { type: "folder"; folder: FolderItem; x: number; y: number }
  | { type: "note"; note: NoteItem; x: number; y: number }
  | { type: "workspace"; x: number; y: number }
  | null;

const TAB_COLOR_OPTIONS: Array<{ id: FolderTabColor; label: string }> = [
  { id: "burgundy", label: "Burgundy" },
  { id: "slate", label: "Slate" },
  { id: "sage", label: "Sage" },
  { id: "ochre", label: "Ochre" },
  { id: "plum", label: "Plum" },
];

interface ContextMenuProps {
  target: ContextTarget;
  isTrashView: boolean;
  unlockedFolderIds: Set<string>;
  unlockedNoteIds: Set<string>;
  currentFolder: FolderItem | null;
  foldersInView: FolderItem[];
  onClose: () => void;
  onNewFolderHere: () => void;
  onNewSubfolder: (folder: FolderItem) => void;
  onNewNoteHere: () => void;
  onNewPenNoteHere?: () => void;
  onOpenTemplates: () => void;
  onImportMarkdown: () => void;
  onOpenFolder: (folder: FolderItem) => void;
  onRenameFolder: (folder: FolderItem) => void;
  onMoveFolder: (folder: FolderItem) => void;
  onMoveOutFolder: (folder: FolderItem) => void;
  onNewNoteInFolder: (folder: FolderItem) => void;
  onNewPenNoteInFolder?: (folder: FolderItem) => void;
  onChangeFolderTabColor: (folder: FolderItem, color: FolderTabColor) => void;
  onChangeFolderCoverStamp: (folder: FolderItem, stamp: CoverStampId | null) => void;
  onFolderLockAction: (folder: FolderItem, action: "set" | "unlock" | "lock-now" | "change" | "remove") => void;
  onDeleteFolder: (folder: FolderItem) => void;
  onOpenNote: (note: NoteItem) => void;
  onRenameNote: (note: NoteItem) => void;
  onDuplicateNote: (note: NoteItem) => void;
  onSaveNoteAsTemplate: (note: NoteItem) => void;
  onMoveNote: (note: NoteItem) => void;
  onMoveOutNote: (note: NoteItem) => void;
  onTogglePin: (note: NoteItem) => void;
  onToggleFavorite: (note: NoteItem) => void;
  onChangeNoteCoverStamp: (note: NoteItem, stamp: CoverStampId | null) => void;
  onNoteLockAction: (note: NoteItem, action: "set" | "unlock" | "lock-now" | "change" | "remove") => void;
  onDeleteNote: (note: NoteItem) => void;
  onRestoreTarget: (target: NonNullable<ContextTarget>) => void;
  onPermanentDeleteTarget: (target: NonNullable<ContextTarget>) => void;
}

export function ContextMenu({
  target,
  isTrashView,
  unlockedFolderIds,
  unlockedNoteIds,
  currentFolder,
  foldersInView,
  onClose,
  onNewFolderHere,
  onNewSubfolder,
  onNewNoteHere,
  onNewPenNoteHere,
  onOpenTemplates,
  onImportMarkdown,
  onOpenFolder,
  onRenameFolder,
  onMoveFolder,
  onMoveOutFolder,
  onNewNoteInFolder,
  onNewPenNoteInFolder,
  onChangeFolderTabColor,
  onChangeFolderCoverStamp,
  onFolderLockAction,
  onDeleteFolder,
  onOpenNote,
  onRenameNote,
  onDuplicateNote,
  onSaveNoteAsTemplate,
  onMoveNote,
  onMoveOutNote,
  onTogglePin,
  onToggleFavorite,
  onChangeNoteCoverStamp,
  onNoteLockAction,
  onDeleteNote,
  onRestoreTarget,
  onPermanentDeleteTarget,
}: ContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ left: number; top: number }>({
    left: target?.x ?? 0,
    top: target?.y ?? 0,
  });

  useLayoutEffect(() => {
    if (!target) return;
    const menu = menuRef.current;
    if (!menu) return;

    const width = menu.offsetWidth || menu.getBoundingClientRect().width;
    const height = menu.offsetHeight || menu.getBoundingClientRect().height;
    const pad = 8;
    const left = Math.max(
      pad,
      Math.min(target.x, window.innerWidth - width - pad)
    );
    const top = Math.max(
      pad,
      Math.min(target.y, window.innerHeight - height - pad)
    );
    setPosition({ left, top });

    const firstItem = menu.querySelector<HTMLButtonElement>('[role="menuitem"]');
    firstItem?.focus();
  }, [target]);

  useEffect(() => {
    if (!target) return;

    const handlePointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }

      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        const items = Array.from(
          menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []
        );
        if (items.length === 0) return;
        e.preventDefault();
        const currentIndex = items.indexOf(
          document.activeElement as HTMLButtonElement
        );
        const delta = e.key === "ArrowDown" ? 1 : -1;
        const nextIndex =
          currentIndex === -1
            ? 0
            : (currentIndex + delta + items.length) % items.length;
        items[nextIndex]?.focus();
      }
    };

    const handleResize = () => onClose();
    const handleScroll = (e: Event) => {
      if (
        menuRef.current &&
        e.target instanceof Node &&
        menuRef.current.contains(e.target)
      ) {
        return;
      }
      onClose();
    };

    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleResize);
    window.addEventListener("scroll", handleScroll, true);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("scroll", handleScroll, true);
    };
  }, [target, onClose]);

  if (!target) return null;

  const ariaLabel =
    target.type === "folder"
      ? `Actions for folder ${target.folder.name}`
      : target.type === "note"
        ? `Actions for note ${target.note.title}`
        : currentFolder
          ? `Actions for ${currentFolder.name}`
          : "Workspace folder actions";

  const targetLabel =
    target.type === "folder"
      ? target.folder.name
      : target.type === "note"
        ? target.note.title
        : currentFolder
          ? currentFolder.name
          : "Workspace";

  return (
    <>
      <div
        className="backdrop-fade fixed inset-0 z-40 bg-black/45 sm:hidden"
        aria-hidden="true"
        onClick={onClose}
      />
      <div
        ref={menuRef}
        role="menu"
        aria-label={ariaLabel}
        className={`context-menu-floating surface-pop smooth-scroll-pane fixed inset-x-3 bottom-3 z-50 max-h-[75dvh] overflow-y-auto rounded-xl border py-2 shadow-2xl sm:inset-auto sm:max-h-[calc(100dvh-20px)] sm:overflow-y-auto sm:rounded-lg sm:py-1.5 sm:shadow-lg ${
          target.type === "workspace" ? "sm:w-[252px]" : "sm:w-[228px]"
        }`}
        style={
          {
            "--cm-left": `${position.left}px`,
            "--cm-top": `${position.top}px`,
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--border-subtle)",
          } as React.CSSProperties
        }
      >
        <div
          className="mb-1.5 flex items-center justify-between border-b px-3 pb-2 sm:hidden"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <span className="min-w-0 truncate text-[13px] font-semibold text-[var(--text-primary)]">
            {targetLabel}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close actions menu"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          >
            <CloseGlyph size={15} />
          </button>
        </div>
      {isTrashView && target.type !== "workspace" ? (
        <>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onRestoreTarget(target);
              onClose();
            }}
            className="flex min-h-[40px] w-full items-center gap-2.5 px-3 text-left text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
          >
            <RestoreGlyph size={15} className="shrink-0 text-[var(--accent)]" />
            <span>Restore</span>
          </button>

          <div
            role="separator"
            className="my-1 border-t"
            style={{ borderColor: "var(--border-subtle)" }}
          />

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onPermanentDeleteTarget(target);
              onClose();
            }}
            className="flex min-h-[40px] w-full items-center gap-2.5 px-3 text-left text-[13.5px] font-medium hover:bg-[var(--danger-hover-bg)]"
            style={{ color: "var(--danger)" }}
          >
            <TrashGlyph size={15} className="shrink-0" />
            <span>Delete Permanently</span>
          </button>
        </>
      ) : target.type === "workspace" ? (
        <>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onNewFolderHere();
              onClose();
            }}
            className="flex min-h-[40px] w-full items-center gap-2.5 px-3 text-left text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
          >
            <PlusGlyph size={15} className="shrink-0 text-[var(--accent)]" />
            <span>{currentFolder ? "New Subfolder" : "New Folder"}</span>
          </button>

          {onNewPenNoteHere && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onNewPenNoteHere();
                onClose();
              }}
              className="flex min-h-[40px] w-full items-center gap-2.5 px-3 text-left text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
            >
              <StylusPenGlyph size={15} className="shrink-0 text-[var(--accent)]" />
              <span>New Pen Note</span>
            </button>
          )}

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onNewNoteHere();
              onClose();
            }}
            className="flex min-h-[40px] w-full items-center gap-2.5 px-3 text-left text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
          >
            <PlusGlyph size={15} className="shrink-0 text-[var(--text-secondary)]" />
            <span>New Text Note</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onOpenTemplates();
              onClose();
            }}
            className="flex min-h-[40px] w-full items-center gap-2.5 px-3 text-left text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
          >
            <TemplateGlyph size={15} className="shrink-0 text-[var(--text-secondary)]" />
            <span>New from Template...</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onImportMarkdown();
              onClose();
            }}
            className="flex min-h-[40px] w-full items-center gap-2.5 px-3 text-left text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
          >
            <UploadGlyph size={15} className="shrink-0 text-[var(--text-secondary)]" />
            <span>Import .md File...</span>
          </button>

          {currentFolder && (
            <>
              <div
                role="separator"
                className="my-1 border-t"
                style={{ borderColor: "var(--border-subtle)" }}
              />

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onRenameFolder(currentFolder);
                  onClose();
                }}
                className="flex min-h-[40px] w-full items-center gap-2.5 px-3 text-left text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
              >
                <PencilGlyph size={15} className="shrink-0 text-[var(--text-secondary)]" />
                <span className="truncate">Rename &ldquo;{currentFolder.name}&rdquo;</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onDeleteFolder(currentFolder);
                  onClose();
                }}
                className="flex min-h-[40px] w-full items-center gap-2.5 px-3 text-left text-[13.5px] font-medium hover:bg-[var(--danger-hover-bg)]"
                style={{ color: "var(--danger)" }}
              >
                <TrashGlyph size={15} className="shrink-0" />
                <span className="truncate">Delete &ldquo;{currentFolder.name}&rdquo;</span>
              </button>
            </>
          )}

          <div
            role="separator"
            className="my-1 border-t"
            style={{ borderColor: "var(--border-subtle)" }}
          />

          <div className="px-3 pt-1 pb-1">
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-secondary)]">
              {currentFolder ? `Subfolders (${foldersInView.length})` : `Folders (${foldersInView.length})`}
            </p>
            {foldersInView.length === 0 ? (
              <p className="py-1.5 text-[12.5px] text-[var(--text-secondary)]">
                No folders in this view.
              </p>
            ) : (
              <div className="max-h-[168px] space-y-0.5 overflow-y-auto pr-0.5">
                {foldersInView.map((folder) => (
                  <div
                    key={folder.id}
                    className="flex items-center gap-1 rounded hover:bg-[var(--surface-hover)]"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        onOpenFolder(folder);
                        onClose();
                      }}
                      className="flex min-h-[34px] min-w-0 flex-1 items-center gap-2 px-1.5 text-left text-[13px] font-medium text-[var(--text-primary)]"
                    >
                      <FolderIcon
                        size={15}
                        empty={folder.noteCount === 0 && folder.subfolderCount === 0}
                        tabColor={folder.tabColor}
                        className="shrink-0"
                      />
                      <span className="truncate">{folder.name}</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      aria-label={`Delete folder ${folder.name}`}
                      title={`Delete ${folder.name}`}
                      onClick={() => {
                        onDeleteFolder(folder);
                        onClose();
                      }}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded hover:bg-[var(--danger-hover-bg)]"
                      style={{ color: "var(--danger)" }}
                    >
                      <TrashGlyph size={14} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      ) : target.type === "folder" ? (
        <>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onOpenFolder(target.folder);
              onClose();
            }}
            className="flex min-h-[40px] w-full items-center gap-2.5 px-3 text-left text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
          >
            <FolderIcon
              size={16}
              empty={target.folder.noteCount === 0 && target.folder.subfolderCount === 0}
              tabColor={target.folder.tabColor}
              className="shrink-0"
            />
            <span>Open</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onRenameFolder(target.folder);
              onClose();
            }}
            className="flex min-h-[40px] w-full items-center gap-2.5 px-3 text-left text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
          >
            <PencilGlyph size={15} className="shrink-0 text-[var(--text-secondary)]" />
            <span>Rename</span>
          </button>

          {onNewPenNoteInFolder && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onNewPenNoteInFolder(target.folder);
                onClose();
              }}
              className="flex min-h-[40px] w-full items-center gap-2.5 px-3 text-left text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
            >
              <StylusPenGlyph size={15} className="shrink-0 text-[var(--accent)]" />
              <span>New Pen Note</span>
            </button>
          )}

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onNewNoteInFolder(target.folder);
              onClose();
            }}
            className="flex min-h-[40px] w-full items-center gap-2.5 px-3 text-left text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
          >
            <PlusGlyph size={15} className="shrink-0 text-[var(--text-secondary)]" />
            <span>New Text Note</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onNewSubfolder(target.folder);
              onClose();
            }}
            className="flex min-h-[40px] w-full items-center gap-2.5 px-3 text-left text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
          >
            <PlusGlyph size={15} className="shrink-0 text-[var(--text-secondary)]" />
            <span>New Subfolder</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onMoveFolder(target.folder);
              onClose();
            }}
            className="flex min-h-[40px] w-full items-center gap-2.5 px-3 text-left text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
          >
            <FolderMoveGlyph size={15} className="shrink-0 text-[var(--text-secondary)]" />
            <span>Move to Folder</span>
          </button>

          {target.folder.parentId !== null && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onMoveOutFolder(target.folder);
                onClose();
              }}
              className="flex min-h-[40px] w-full items-center gap-2.5 px-3 text-left text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
            >
              <ArrowLeftGlyph size={15} className="shrink-0 text-[var(--text-secondary)]" />
              <span>Move out of Folder</span>
            </button>
          )}

          <div
            role="separator"
            className="my-1 border-t"
            style={{ borderColor: "var(--border-subtle)" }}
          />

          <div className="px-3 py-1.5">
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-secondary)]">
              Tab Color
            </p>
            <div className="flex items-center gap-2">
              {TAB_COLOR_OPTIONS.map((opt) => {
                const active = target.folder.tabColor === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="menuitem"
                    aria-label={`Set folder tab color to ${opt.label}`}
                    title={opt.label}
                    onClick={() => {
                      onChangeFolderTabColor(target.folder, opt.id);
                      onClose();
                    }}
                    className="flex h-7 w-7 items-center justify-center rounded-[5px] border transition-transform hover:scale-105"
                    style={{
                      backgroundColor: `var(--tab-${opt.id}-top)`,
                      borderColor: active ? "var(--text-primary)" : "transparent",
                      color: "#ffffff",
                    }}
                  >
                    {active && <CheckGlyph size={12} />}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="px-3 py-1.5">
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-secondary)]">
              Cover Stamp
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                role="menuitem"
                aria-label="Clear folder cover stamp"
                title="No stamp"
                onClick={() => {
                  onChangeFolderCoverStamp(target.folder, null);
                  onClose();
                }}
                className="flex h-7 w-7 items-center justify-center rounded-md border text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-hover)]"
                style={{
                  borderColor:
                    target.folder.coverStamp === null
                      ? "var(--accent)"
                      : "var(--border-subtle)",
                  backgroundColor:
                    target.folder.coverStamp === null
                      ? "var(--surface-selected)"
                      : "transparent",
                }}
              >
                <CloseGlyph size={11} />
              </button>
              {COVER_STAMP_OPTIONS.map((opt) => {
                const active = target.folder.coverStamp === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="menuitem"
                    aria-label={`Set folder cover stamp to ${opt.label}`}
                    title={opt.label}
                    onClick={() => {
                      onChangeFolderCoverStamp(
                        target.folder,
                        active ? null : opt.id
                      );
                      onClose();
                    }}
                    className="flex h-7 w-7 items-center justify-center rounded-md border transition-transform hover:scale-105"
                    style={{
                      borderColor: active
                        ? "var(--accent)"
                        : "var(--border-subtle)",
                      backgroundColor: active
                        ? "var(--surface-selected)"
                        : "transparent",
                    }}
                  >
                    <CoverStampGlyph stamp={opt.id} size={15} />
                  </button>
                );
              })}
            </div>
          </div>

          <div
            role="separator"
            className="my-1 border-t"
            style={{ borderColor: "var(--border-subtle)" }}
          />

          {!target.folder.isLocked ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onFolderLockAction(target.folder, "set");
                onClose();
              }}
              className="flex min-h-[40px] w-full items-center gap-2.5 px-3 text-left text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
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
                  onFolderLockAction(
                    target.folder,
                    unlockedFolderIds.has(target.folder.id) ? "lock-now" : "unlock"
                  );
                  onClose();
                }}
                className="flex min-h-[40px] w-full items-center gap-2.5 px-3 text-left text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
              >
                {unlockedFolderIds.has(target.folder.id) ? (
                  <>
                    <LockGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                    <span>Lock Now</span>
                  </>
                ) : (
                  <>
                    <UnlockGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                    <span>Unlock Folder</span>
                  </>
                )}
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onFolderLockAction(target.folder, "change");
                  onClose();
                }}
                className="flex min-h-[40px] w-full items-center gap-2.5 px-3 text-left text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
              >
                <LockGlyph size={15} className="shrink-0 text-[var(--text-secondary)]" />
                <span>Change Passcode</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onFolderLockAction(target.folder, "remove");
                  onClose();
                }}
                className="flex min-h-[40px] w-full items-center gap-2.5 px-3 text-left text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
              >
                <UnlockGlyph size={15} className="shrink-0 text-[var(--text-secondary)]" />
                <span>Remove Passcode</span>
              </button>
            </>
          )}

          <div
            role="separator"
            className="my-1 border-t"
            style={{ borderColor: "var(--border-subtle)" }}
          />

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onDeleteFolder(target.folder);
              onClose();
            }}
            className="flex min-h-[40px] w-full items-center gap-2.5 px-3 text-left text-[13.5px] font-medium hover:bg-[var(--danger-hover-bg)]"
            style={{ color: "var(--danger)" }}
          >
            <TrashGlyph size={15} className="shrink-0" />
            <span>Delete</span>
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onOpenNote(target.note);
              onClose();
            }}
            className="flex min-h-[40px] w-full items-center gap-2.5 px-3 text-left text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
          >
            <NoteIcon
              size={16}
              hasImages={target.note.attachmentCount > 0}
              isFavorite={target.note.isFavorite}
              className="shrink-0"
            />
            <span>Open</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onRenameNote(target.note);
              onClose();
            }}
            className="flex min-h-[40px] w-full items-center gap-2.5 px-3 text-left text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
          >
            <PencilGlyph size={15} className="shrink-0 text-[var(--text-secondary)]" />
            <span>Rename</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onDuplicateNote(target.note);
              onClose();
            }}
            className="flex min-h-[40px] w-full items-center gap-2.5 px-3 text-left text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
          >
            <CopyGlyph size={15} className="shrink-0 text-[var(--text-secondary)]" />
            <span>Duplicate</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onSaveNoteAsTemplate(target.note);
              onClose();
            }}
            className="flex min-h-[40px] w-full items-center gap-2.5 px-3 text-left text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
          >
            <TemplateGlyph size={15} className="shrink-0 text-[var(--text-secondary)]" />
            <span>Save as Template</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onMoveNote(target.note);
              onClose();
            }}
            className="flex min-h-[40px] w-full items-center gap-2.5 px-3 text-left text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
          >
            <FolderMoveGlyph size={15} className="shrink-0 text-[var(--text-secondary)]" />
            <span>Move to Folder</span>
          </button>

          {target.note.folderId !== null && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onMoveOutNote(target.note);
                onClose();
              }}
              className="flex min-h-[40px] w-full items-center gap-2.5 px-3 text-left text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
            >
              <ArrowLeftGlyph size={15} className="shrink-0 text-[var(--text-secondary)]" />
              <span>Move out of Folder</span>
            </button>
          )}

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onTogglePin(target.note);
              onClose();
            }}
            className="flex min-h-[40px] w-full items-center gap-2.5 px-3 text-left text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
          >
            <PinGlyph
              size={15}
              filled={target.note.isPinned}
              className="shrink-0 text-[var(--accent)]"
            />
            <span>{target.note.isPinned ? "Unpin Note" : "Pin to Top"}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onToggleFavorite(target.note);
              onClose();
            }}
            className="flex min-h-[40px] w-full items-center gap-2.5 px-3 text-left text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
          >
            <StarGlyph
              size={15}
              filled={target.note.isFavorite}
              className="shrink-0 text-[var(--accent)]"
            />
            <span>
              {target.note.isFavorite ? "Remove from Favorites" : "Add to Favorites"}
            </span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onNewFolderHere();
              onClose();
            }}
            className="flex min-h-[40px] w-full items-center gap-2.5 px-3 text-left text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
          >
            <PlusGlyph size={15} className="shrink-0 text-[var(--text-secondary)]" />
            <span>New Folder</span>
          </button>

          <div
            role="separator"
            className="my-1 border-t"
            style={{ borderColor: "var(--border-subtle)" }}
          />

          <div className="px-3 py-1.5">
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-secondary)]">
              Cover Stamp
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                role="menuitem"
                aria-label="Clear note cover stamp"
                title="No stamp"
                onClick={() => {
                  onChangeNoteCoverStamp(target.note, null);
                  onClose();
                }}
                className="flex h-7 w-7 items-center justify-center rounded-md border text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-hover)]"
                style={{
                  borderColor:
                    target.note.coverStamp === null
                      ? "var(--accent)"
                      : "var(--border-subtle)",
                  backgroundColor:
                    target.note.coverStamp === null
                      ? "var(--surface-selected)"
                      : "transparent",
                }}
              >
                <CloseGlyph size={11} />
              </button>
              {COVER_STAMP_OPTIONS.map((opt) => {
                const active = target.note.coverStamp === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="menuitem"
                    aria-label={`Set note cover stamp to ${opt.label}`}
                    title={opt.label}
                    onClick={() => {
                      onChangeNoteCoverStamp(
                        target.note,
                        active ? null : opt.id
                      );
                      onClose();
                    }}
                    className="flex h-7 w-7 items-center justify-center rounded-md border transition-transform hover:scale-105"
                    style={{
                      borderColor: active
                        ? "var(--accent)"
                        : "var(--border-subtle)",
                      backgroundColor: active
                        ? "var(--surface-selected)"
                        : "transparent",
                    }}
                  >
                    <CoverStampGlyph stamp={opt.id} size={15} />
                  </button>
                );
              })}
            </div>
          </div>

          <div
            role="separator"
            className="my-1 border-t"
            style={{ borderColor: "var(--border-subtle)" }}
          />

          {!target.note.isLocked ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onNoteLockAction(target.note, "set");
                onClose();
              }}
              className="flex min-h-[40px] w-full items-center gap-2.5 px-3 text-left text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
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
                  onNoteLockAction(
                    target.note,
                    unlockedNoteIds.has(target.note.id) ? "lock-now" : "unlock"
                  );
                  onClose();
                }}
                className="flex min-h-[40px] w-full items-center gap-2.5 px-3 text-left text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
              >
                {unlockedNoteIds.has(target.note.id) ? (
                  <>
                    <LockGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                    <span>Lock Now</span>
                  </>
                ) : (
                  <>
                    <UnlockGlyph size={15} className="shrink-0 text-[var(--accent)]" />
                    <span>Unlock Note</span>
                  </>
                )}
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onNoteLockAction(target.note, "change");
                  onClose();
                }}
                className="flex min-h-[40px] w-full items-center gap-2.5 px-3 text-left text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
              >
                <LockGlyph size={15} className="shrink-0 text-[var(--text-secondary)]" />
                <span>Change Passcode</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onNoteLockAction(target.note, "remove");
                  onClose();
                }}
                className="flex min-h-[40px] w-full items-center gap-2.5 px-3 text-left text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
              >
                <UnlockGlyph size={15} className="shrink-0 text-[var(--text-secondary)]" />
                <span>Remove Passcode</span>
              </button>
            </>
          )}

          <div
            role="separator"
            className="my-1 border-t"
            style={{ borderColor: "var(--border-subtle)" }}
          />

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onDeleteNote(target.note);
              onClose();
            }}
            className="flex min-h-[40px] w-full items-center gap-2.5 px-3 text-left text-[13.5px] font-medium hover:bg-[var(--danger-hover-bg)]"
            style={{ color: "var(--danger)" }}
          >
            <TrashGlyph size={15} className="shrink-0" />
            <span>Delete</span>
          </button>
        </>
      )}
      </div>
    </>
  );
}
