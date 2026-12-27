"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import type {
  AutoBackupItem,
  FolderItem,
  NoteItem,
  NoteTemplateItem,
  SelectionEntry,
  WorkspaceData,
} from "@/types/notes";
import { BUILT_IN_TEMPLATES } from "@/lib/templates";
import { FolderIcon } from "@/components/icons/FolderIcon";
import { NoteIcon } from "@/components/icons/NoteIcon";
import {
  AllNotesGlyph,
  CheckGlyph,
  CloseGlyph,
  DownloadGlyph,
  EyeGlyph,
  EyeOffGlyph,
  LockGlyph,
  SyncGlyph,
  TrashGlyph,
} from "@/components/icons/UiGlyphs";

interface ModalFrameProps {
  title: string;
  onClose: () => void;
  onBackdropClick?: () => void;
  children: React.ReactNode;
  maxWidthClass?: string;
}

function ModalFrame({
  title,
  onClose,
  onBackdropClick,
  children,
  maxWidthClass = "max-w-md",
}: ModalFrameProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const titleId = useId();

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const container = containerRef.current;

    const getVisibleFocusables = () =>
      Array.from(
        container?.querySelectorAll<HTMLElement>(
          'button:not(:disabled), [href], input:not(:disabled):not(.sr-only), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'
        ) ?? []
      ).filter((el) => el.offsetParent !== null && !el.classList.contains("sr-only"));

    const initialInput = container?.querySelector<HTMLElement>(
      'input:not(:disabled):not(.sr-only):not([type="file"]), textarea:not(:disabled)'
    );
    const focusables = getVisibleFocusables();
    (initialInput ?? focusables[0])?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const currentFocusables = getVisibleFocusables();
      if (currentFocusables.length === 0) return;
      const first = currentFocusables[0];
      const last = currentFocusables[currentFocusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      previousFocus?.focus?.();
    };
  }, []);

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
      <div
        className="backdrop-fade fixed inset-0 bg-black/45"
        aria-hidden="true"
        onClick={onBackdropClick ?? onClose}
      />
      <div
        ref={containerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`surface-pop relative z-10 flex max-h-[calc(100vh-52px)] w-full ${maxWidthClass} flex-col rounded-lg border shadow-xl`}
        style={{
          backgroundColor: "var(--bg-elevated)",
          borderColor: "var(--border-subtle)",
        }}
      >
        <div
          className="flex shrink-0 items-center justify-between border-b px-5 py-3.5"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <h2
            id={titleId}
            className="text-[15.5px] font-semibold text-[var(--text-primary)]"
          >
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="flex h-9 w-9 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          >
            <CloseGlyph size={16} />
          </button>
        </div>
        <div className="smooth-scroll-pane overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}

interface NameDialogProps {
  title: string;
  label: string;
  initialValue: string;
  submitLabel: string;
  placeholder: string;
  onConfirm: (value: string) => Promise<void> | void;
  onClose: () => void;
}

export function NameDialog({
  title,
  label,
  initialValue,
  submitLabel,
  placeholder,
  onConfirm,
  onClose,
}: NameDialogProps) {
  const [value, setValue] = useState(initialValue);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = value.trim();
    if (!trimmed) {
      setError("Please enter a name.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onConfirm(trimmed);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save changes.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalFrame
      title={title}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="space-y-1.5">
          <label
            htmlFor="name-dialog-input"
            className="block text-[13px] font-semibold text-[var(--text-primary)]"
          >
            {label}
          </label>
          <input
            id="name-dialog-input"
            type="text"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              if (error) setError(null);
            }}
            placeholder={placeholder}
            aria-invalid={error ? "true" : undefined}
            aria-describedby={error ? "name-dialog-error" : undefined}
            className="min-h-[44px] w-full rounded-md border px-3 text-[14px] text-[var(--text-primary)]"
            style={{
              backgroundColor: "var(--bg-canvas)",
              borderColor: error ? "var(--danger)" : "var(--border-control)",
            }}
          />
          {error && (
            <p
              id="name-dialog-error"
              role="alert"
              className="text-[12.5px] font-medium"
              style={{ color: "var(--danger)" }}
            >
              {error}
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2.5 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="ui-press ui-ripple-host min-h-[44px] rounded-md border px-4 text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
            style={{ borderColor: "var(--border-control)" }}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="ui-press ui-ripple-host min-h-[44px] rounded-md px-4 text-[13.5px] font-semibold disabled:opacity-60"
            style={{
              backgroundColor: "var(--accent)",
              color: "var(--accent-fg)",
            }}
          >
            {submitting ? "Saving..." : submitLabel}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

interface MoveItemsDialogProps {
  title: string;
  initialFolderId: string | null;
  movingItems: SelectionEntry[];
  folders: FolderItem[];
  onConfirm: (targetFolderId: string | null) => Promise<void> | void;
  onClose: () => void;
}

export function MoveItemsDialog({
  title,
  initialFolderId,
  movingItems,
  folders,
  onConfirm,
  onClose,
}: MoveItemsDialogProps) {
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(
    initialFolderId
  );
  const [submitting, setSubmitting] = useState(false);

  const blockedFolderIds = useMemo(() => {
    const blocked = new Set<string>();
    const movingFolderIds = movingItems
      .filter((it) => it.type === "folder")
      .map((it) => it.id);
    const queue = [...movingFolderIds];
    while (queue.length > 0) {
      const id = queue.shift()!;
      if (blocked.has(id)) continue;
      blocked.add(id);
      for (const f of folders) {
        if (f.parentId === id) {
          queue.push(f.id);
        }
      }
    }
    return blocked;
  }, [folders, movingItems]);

  const orderedFolders: Array<{ folder: FolderItem; depth: number }> = [];
  function walk(parentId: string | null, depth: number) {
    const children = folders
      .filter((f) => f.parentId === parentId)
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
    for (const child of children) {
      orderedFolders.push({ folder: child, depth });
      walk(child.id, depth + 1);
    }
  }
  walk(null, 0);

  async function handleConfirm() {
    setSubmitting(true);
    try {
      await onConfirm(selectedFolderId);
      onClose();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalFrame title={title} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-[13px] text-[var(--text-secondary)]">
          Choose a destination folder.
        </p>

        <div
          role="listbox"
          aria-label="Destination folder"
          className="smooth-scroll-pane max-h-[260px] space-y-1 overflow-y-auto rounded-md border p-1.5"
          style={{
            borderColor: "var(--border-subtle)",
            backgroundColor: "var(--bg-canvas)",
          }}
        >
          <button
            type="button"
            role="option"
            aria-selected={selectedFolderId === null}
            onClick={() => setSelectedFolderId(null)}
            className="flex min-h-[44px] w-full items-center gap-2.5 rounded-md px-3 text-left text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
            style={{
              backgroundColor:
                selectedFolderId === null ? "var(--surface-selected)" : undefined,
            }}
          >
            <AllNotesGlyph size={16} className="shrink-0 text-[var(--accent)]" />
            <span className="flex-1">All Notes (Root)</span>
            {selectedFolderId === null && (
              <CheckGlyph size={15} className="text-[var(--accent)]" />
            )}
          </button>

          {orderedFolders.map(({ folder, depth }) => {
            const isSelected = selectedFolderId === folder.id;
            const disabled = blockedFolderIds.has(folder.id);
            return (
              <button
                key={folder.id}
                type="button"
                role="option"
                disabled={disabled}
                aria-selected={isSelected}
                onClick={() => setSelectedFolderId(folder.id)}
                className="flex min-h-[44px] w-full items-center gap-2.5 rounded-md pr-3 text-left text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-45"
                style={{
                  paddingLeft: `${12 + depth * 18}px`,
                  backgroundColor: isSelected ? "var(--surface-selected)" : undefined,
                }}
              >
                <FolderIcon
                  size={18}
                  empty={folder.noteCount === 0 && folder.subfolderCount === 0}
                  selected={isSelected}
                  tabColor={folder.tabColor}
                  className="shrink-0"
                />
                <span className="flex-1 truncate">{folder.name}</span>
                {isSelected && <CheckGlyph size={15} className="text-[var(--accent)]" />}
              </button>
            );
          })}
        </div>

        <div className="flex justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="ui-press ui-ripple-host min-h-[44px] rounded-md border px-4 text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
            style={{ borderColor: "var(--border-control)" }}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={submitting || (selectedFolderId !== null && blockedFolderIds.has(selectedFolderId))}
            onClick={handleConfirm}
            className="ui-press ui-ripple-host min-h-[44px] rounded-md px-4 text-[13.5px] font-semibold disabled:opacity-60"
            style={{
              backgroundColor: "var(--accent)",
              color: "var(--accent-fg)",
            }}
          >
            {submitting ? "Moving..." : "Move Here"}
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}

interface DeleteConfirmDialogProps {
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => Promise<void> | void;
  onClose: () => void;
}

export function DeleteConfirmDialog({
  title,
  description,
  confirmLabel,
  onConfirm,
  onClose,
}: DeleteConfirmDialogProps) {
  const [submitting, setSubmitting] = useState(false);

  async function handleDelete() {
    setSubmitting(true);
    try {
      await onConfirm();
      onClose();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalFrame title={title} onClose={onClose}>
      <div className="space-y-5">
        <p className="text-[14px] leading-relaxed text-[var(--text-secondary)]">
          {description}
        </p>
        <div className="flex justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-md border px-4 text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
            style={{ borderColor: "var(--border-control)" }}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={handleDelete}
            className="min-h-[44px] rounded-md px-4 text-[13.5px] font-semibold text-white disabled:opacity-60"
            style={{ backgroundColor: "#A8242E" }}
          >
            {submitting ? "Working..." : confirmLabel}
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}

interface QuickSwitcherDialogProps {
  folders: FolderItem[];
  notes: NoteItem[];
  unlockedFolderIds: Set<string>;
  unlockedNoteIds: Set<string>;
  onSelectFolder: (folder: FolderItem) => void;
  onSelectNote: (note: NoteItem) => void;
  onClose: () => void;
}

export function QuickSwitcherDialog({
  folders,
  notes,
  unlockedFolderIds,
  unlockedNoteIds,
  onSelectFolder,
  onSelectNote,
  onClose,
}: QuickSwitcherDialogProps) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const folderMap = useMemo(
    () => new Map(folders.map((f) => [f.id, f])),
    [folders]
  );

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matchedFolders = folders
      .filter((f) => !q || f.name.toLowerCase().includes(q))
      .map((f) => {
        const effectivelyLocked =
          (f.isLocked && !unlockedFolderIds.has(f.id)) ||
          (f.inheritedLockFolderId !== null &&
            !unlockedFolderIds.has(f.inheritedLockFolderId));
        return {
          kind: "folder" as const,
          id: f.id,
          label: f.name,
          subtitle: f.parentId ? folderMap.get(f.parentId)?.name ?? "Folder" : "Workspace",
          effectivelyLocked,
          folder: f,
        };
      });
    const rawTagQuery = q.replace(/^#/, "");
    const matchedNotes = notes
      .filter((n) => {
        if (!q) return true;
        const locked =
          (n.isLocked && !unlockedNoteIds.has(n.id)) ||
          (n.inheritedLockFolderId !== null &&
            !unlockedFolderIds.has(n.inheritedLockFolderId));
        if (n.title.toLowerCase().includes(q)) return true;
        if (!locked && n.content.toLowerCase().includes(q)) return true;
        if (
          rawTagQuery.length > 0 &&
          n.tags.some((t) => t.toLowerCase().includes(rawTagQuery))
        ) {
          return true;
        }
        return false;
      })
      .map((n) => {
        const folderLabel = n.folderId
          ? folderMap.get(n.folderId)?.name ?? "Folder"
          : "All Notes";
        const tagLabel =
          n.tags.length > 0
            ? ` / ${n.tags.slice(0, 2).map((t) => `#${t}`).join(" ")}`
            : "";
        const effectivelyLocked =
          (n.isLocked && !unlockedNoteIds.has(n.id)) ||
          (n.inheritedLockFolderId !== null &&
            !unlockedFolderIds.has(n.inheritedLockFolderId));
        return {
          kind: "note" as const,
          id: n.id,
          label: n.title,
          subtitle: `${folderLabel}${tagLabel}`,
          effectivelyLocked,
          note: n,
        };
      });
    return [...matchedNotes, ...matchedFolders].slice(0, 24);
  }, [folderMap, folders, notes, query, unlockedFolderIds, unlockedNoteIds]);

  const safeIndex = Math.min(activeIndex, Math.max(0, results.length - 1));

  function openEntry(entry: (typeof results)[number]) {
    if (entry.kind === "folder") {
      onSelectFolder(entry.folder);
    } else {
      onSelectNote(entry.note);
    }
    if (!entry.effectivelyLocked) {
      onClose();
    }
  }

  useEffect(() => {
    const activeEl = document.getElementById(`quick-switcher-opt-${safeIndex}`);
    activeEl?.scrollIntoView({ block: "nearest" });
  }, [safeIndex, results.length]);

  return (
    <ModalFrame title="Quick Switcher" onClose={onClose} maxWidthClass="max-w-lg">
      <div className="space-y-3">
        <div>
          <label htmlFor="quick-switcher-input" className="sr-only">
            Jump to note or folder
          </label>
          <input
            id="quick-switcher-input"
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown" && results.length > 0) {
                e.preventDefault();
                setActiveIndex((safeIndex + 1) % results.length);
              } else if (e.key === "ArrowUp" && results.length > 0) {
                e.preventDefault();
                setActiveIndex((safeIndex - 1 + results.length) % results.length);
              } else if (e.key === "Enter" && results[safeIndex]) {
                e.preventDefault();
                openEntry(results[safeIndex]);
              }
            }}
            placeholder="Type a note or folder name..."
            className="min-h-[44px] w-full rounded-md border px-3 text-[14px] text-[var(--text-primary)]"
            style={{
              backgroundColor: "var(--bg-canvas)",
              borderColor: "var(--border-control)",
            }}
          />
        </div>

        <div
          role="listbox"
          aria-label="Quick switcher results"
          className="smooth-scroll-pane max-h-[300px] space-y-1 overflow-y-auto rounded-md border p-1.5"
          style={{
            borderColor: "var(--border-subtle)",
            backgroundColor: "var(--bg-canvas)",
          }}
        >
          {results.length === 0 ? (
            <p className="px-3 py-6 text-center text-[13.5px] text-[var(--text-secondary)]">
              No matching notes or folders.
            </p>
          ) : (
            results.map((entry, idx) => {
              const active = idx === safeIndex;
              return (
                <button
                  key={`${entry.kind}-${entry.id}`}
                  id={`quick-switcher-opt-${idx}`}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => openEntry(entry)}
                  className="flex min-h-[44px] w-full items-center gap-3 rounded-md px-3 text-left transition-colors"
                  style={{
                    backgroundColor: active ? "var(--surface-selected)" : undefined,
                  }}
                >
                  {entry.kind === "folder" ? (
                    <FolderIcon
                      size={18}
                      empty={
                        entry.folder.noteCount === 0 &&
                        entry.folder.subfolderCount === 0
                      }
                      tabColor={entry.folder.tabColor}
                      className="shrink-0"
                    />
                  ) : (
                    <NoteIcon
                      size={18}
                      hasImages={entry.note.attachmentCount > 0}
                      isFavorite={entry.note.isFavorite}
                      className="shrink-0"
                    />
                  )}
                  <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-[var(--text-primary)]">
                    {entry.label}
                  </span>
                  {entry.effectivelyLocked && (
                    <LockGlyph size={13} className="shrink-0 text-[var(--accent)]" />
                  )}
                  <span className="shrink-0 text-[12px] text-[var(--text-secondary)]">
                    {entry.subtitle}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </ModalFrame>
  );
}

interface BackupRestoreDialogProps {
  autoSyncExports: boolean;
  onToggleAutoSync: (next: boolean) => Promise<void>;
  onRestored: (workspace: WorkspaceData) => void;
  onClose: () => void;
}

export function BackupRestoreDialog({
  autoSyncExports,
  onToggleAutoSync,
  onRestored,
  onClose,
}: BackupRestoreDialogProps) {
  const [togglingSync, setTogglingSync] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [autoBackups, setAutoBackups] = useState<AutoBackupItem[]>([]);
  const [autoLoading, setAutoLoading] = useState(true);
  const [creatingAuto, setCreatingAuto] = useState(false);
  const [restoringAutoName, setRestoringAutoName] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pendingRestore, setPendingRestore] = useState<
    | { kind: "file"; file: File }
    | { kind: "auto"; filename: string }
    | null
  >(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/backup/auto", { cache: "no-store" })
      .then(async (res) => {
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(payload.error || "Could not load automatic backups.");
        }
        return (payload.backups as AutoBackupItem[]) ?? [];
      })
      .then((list) => {
        if (!active) return;
        setAutoBackups(list);
        setAutoLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setAutoLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleRestoreFile(file: File) {
    setRestoring(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/backup/restore", {
        method: "POST",
        body: formData,
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(payload.error || "Could not restore backup.");
      }
      onRestored(payload as WorkspaceData);
      setStatusMessage("Backup restored successfully.");
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not restore backup."
      );
    } finally {
      setRestoring(false);
    }
  }

  async function handleCreateAutoBackup() {
    setCreatingAuto(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/backup/auto", { method: "POST" });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(payload.error || "Could not create automatic backup.");
      }
      setAutoBackups((payload.backups as AutoBackupItem[]) ?? []);
      setStatusMessage("Rolling backup created in data/backups.");
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not create automatic backup."
      );
    } finally {
      setCreatingAuto(false);
    }
  }

  async function handleRestoreAuto(filename: string) {
    setRestoringAutoName(filename);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await fetch("/api/backup/auto/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filename }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(payload.error || "Could not restore automatic backup.");
      }
      onRestored(payload as WorkspaceData);
      setStatusMessage(`Restored ${filename} successfully.`);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not restore automatic backup."
      );
    } finally {
      setRestoringAutoName(null);
    }
  }

  return (
    <ModalFrame title="Local Backup & Restore" onClose={onClose} maxWidthClass="max-w-lg">
      <div className="space-y-4">
        <p className="text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
          Export your SQLite database and attached images as a single ZIP archive, or restore from a previous backup.
        </p>

        <div className="flex flex-wrap gap-2.5">
          <a
            href="/api/backup"
            download
            className="flex min-h-[44px] items-center gap-2 rounded-md px-4 text-[13.5px] font-semibold"
            style={{
              backgroundColor: "var(--accent)",
              color: "var(--accent-fg)",
            }}
          >
            <DownloadGlyph size={15} />
            <span>Download Backup (.zip)</span>
          </a>

          <button
            type="button"
            disabled={restoring}
            onClick={() => fileInputRef.current?.click()}
            className="flex min-h-[44px] items-center gap-2 rounded-md border px-4 text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-60"
            style={{ borderColor: "var(--border-control)" }}
          >
            <span>{restoring ? "Restoring..." : "Restore from Backup (.zip)"}</span>
          </button>

          <input
            ref={fileInputRef}
            id="backup-zip-file-input"
            name="backupFile"
            type="file"
            accept=".zip,application/zip"
            className="sr-only"
            aria-label="Choose backup ZIP file"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                setPendingRestore({ kind: "file", file });
                e.target.value = "";
              }
            }}
          />
        </div>

        {pendingRestore && (
          <div
            role="alertdialog"
            aria-label="Confirm backup restore"
            className="space-y-2.5 rounded-md border p-3"
            style={{
              borderColor: "var(--danger)",
              backgroundColor: "var(--danger-hover-bg)",
            }}
          >
            <p className="text-[13px] font-medium text-[var(--text-primary)]">
              Restore{" "}
              <span className="font-mono font-semibold">
                {pendingRestore.kind === "file"
                  ? pendingRestore.file.name
                  : pendingRestore.filename}
              </span>
              ? All current notes, folders, tasks, and attachments will be replaced.
            </p>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                disabled={restoring || Boolean(restoringAutoName)}
                onClick={() => setPendingRestore(null)}
                className="min-h-[34px] rounded-md border px-3 text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                style={{ borderColor: "var(--border-control)" }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={restoring || Boolean(restoringAutoName)}
                onClick={() => {
                  const target = pendingRestore;
                  setPendingRestore(null);
                  if (target.kind === "file") {
                    void handleRestoreFile(target.file);
                  } else {
                    void handleRestoreAuto(target.filename);
                  }
                }}
                className="min-h-[34px] rounded-md px-3 text-[12.5px] font-semibold text-white disabled:opacity-60"
                style={{ backgroundColor: "var(--danger)" }}
              >
                Confirm Restore
              </button>
            </div>
          </div>
        )}

        <div
          className="rounded-md border p-3"
          style={{
            borderColor: "var(--border-subtle)",
            backgroundColor: "var(--bg-canvas)",
          }}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <SyncGlyph size={14} className="shrink-0 text-[var(--accent)]" />
                <span className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                  Auto-sync to exports/ on save
                </span>
              </div>
              <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
                Automatically keeps exports/&lt;Folder&gt;/&lt;Title&gt;.md updated when notes are edited or moved. Locked notes stay excluded.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-label="Auto-sync to exports folder on save"
              aria-checked={autoSyncExports}
              disabled={togglingSync}
              onClick={async () => {
                setTogglingSync(true);
                setErrorMessage(null);
                try {
                  await onToggleAutoSync(!autoSyncExports);
                  setStatusMessage(
                    !autoSyncExports
                      ? "Auto-sync enabled and exports/ updated."
                      : "Auto-sync turned off."
                  );
                } catch (err) {
                  setErrorMessage(
                    err instanceof Error ? err.message : "Could not update auto-sync."
                  );
                } finally {
                  setTogglingSync(false);
                }
              }}
              className="min-h-[36px] shrink-0 rounded-md border px-3 text-[12.5px] font-semibold disabled:opacity-50"
              style={{
                borderColor: autoSyncExports ? "var(--accent)" : "var(--border-control)",
                backgroundColor: autoSyncExports ? "var(--accent)" : "transparent",
                color: autoSyncExports ? "var(--accent-fg)" : "var(--text-primary)",
              }}
            >
              {togglingSync ? "Saving..." : autoSyncExports ? "On" : "Off"}
            </button>
          </div>
        </div>

        <div
          className="border-t pt-4"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                Automatic Rolling Backups (Last 5)
              </h3>
              <p className="text-[12px] text-[var(--text-secondary)]">
                Stored locally in data/backups/
              </p>
            </div>
            <button
              type="button"
              disabled={creatingAuto}
              onClick={() => void handleCreateAutoBackup()}
              className="min-h-[36px] rounded-md border px-3 text-[12.5px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-60"
              style={{ borderColor: "var(--border-control)" }}
            >
              {creatingAuto ? "Creating..." : "Create Backup Now"}
            </button>
          </div>

          {autoLoading ? (
            <p className="py-3 text-[12.5px] text-[var(--text-secondary)]">
              Checking local backups...
            </p>
          ) : autoBackups.length === 0 ? (
            <p className="py-3 text-[12.5px] text-[var(--text-secondary)]">
              No automatic backups created yet.
            </p>
          ) : (
            <ul className="smooth-scroll-pane max-h-44 space-y-1.5 overflow-y-auto pr-1">
              {autoBackups.map((item) => (
                <li
                  key={item.filename}
                  className="flex items-center justify-between gap-3 rounded-md border px-3 py-2"
                  style={{
                    borderColor: "var(--border-subtle)",
                    backgroundColor: "var(--bg-canvas)",
                  }}
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-mono text-[12px] font-medium text-[var(--text-primary)]">
                      {item.filename}
                    </p>
                    <p className="text-[11.5px] text-[var(--text-secondary)]">
                      {new Date(item.createdAt).toLocaleString()} |{" "}
                      {Math.max(1, Math.round(item.sizeBytes / 1024))} KB
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={restoringAutoName === item.filename || restoring}
                    onClick={() =>
                      setPendingRestore({ kind: "auto", filename: item.filename })
                    }
                    className="min-h-[34px] shrink-0 rounded border px-2.5 text-[12px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-50"
                    style={{ borderColor: "var(--border-subtle)" }}
                  >
                    {restoringAutoName === item.filename ? "Restoring..." : "Restore"}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {statusMessage && (
          <p
            role="status"
            className="text-[13px] font-medium text-[var(--accent)]"
          >
            {statusMessage}
          </p>
        )}

        {errorMessage && (
          <p
            role="alert"
            className="text-[13px] font-medium"
            style={{ color: "var(--danger)" }}
          >
            {errorMessage}
          </p>
        )}
      </div>
    </ModalFrame>
  );
}

interface TemplatesDialogProps {
  customTemplates: NoteTemplateItem[];
  onUseTemplate: (template: NoteTemplateItem) => Promise<void>;
  onDeleteTemplate: (id: string) => Promise<void>;
  onClose: () => void;
}

export function TemplatesDialog({
  customTemplates,
  onUseTemplate,
  onDeleteTemplate,
  onClose,
}: TemplatesDialogProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleUse(template: NoteTemplateItem) {
    setBusyId(template.id);
    setErrorMessage(null);
    try {
      await onUseTemplate(template);
      onClose();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not create note from template."
      );
      setBusyId(null);
    }
  }

  async function handleDelete(id: string) {
    setBusyId(id);
    setErrorMessage(null);
    try {
      await onDeleteTemplate(id);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not delete template."
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <ModalFrame title="Note Templates" onClose={onClose} maxWidthClass="max-w-lg">
      <div className="space-y-4">
        <p className="text-[13.5px] text-[var(--text-secondary)]">
          Start a new note from a preset structure or one of your saved templates.
        </p>

        <div>
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
            Built-in Presets
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {BUILT_IN_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                disabled={busyId !== null}
                onClick={() => void handleUse(tpl)}
                className="flex min-h-[58px] flex-col items-start justify-center rounded-md border px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--surface-hover)] disabled:opacity-50"
                style={{
                  borderColor: "var(--border-subtle)",
                  backgroundColor: "var(--bg-canvas)",
                }}
              >
                <span className="text-[13.5px] font-semibold text-[var(--text-primary)]">
                  {tpl.name}
                </span>
                <span className="mt-0.5 text-[11.5px] text-[var(--text-secondary)]">
                  {tpl.tags.length > 0
                    ? tpl.tags.map((t) => `#${t}`).join(" ")
                    : "Empty note"}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div
          className="border-t pt-3"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
            Saved Templates ({customTemplates.length})
          </p>
          {customTemplates.length === 0 ? (
            <p className="text-[12.5px] text-[var(--text-secondary)]">
              Open any note and click Save Template to add your own reusable templates.
            </p>
          ) : (
            <ul className="smooth-scroll-pane max-h-48 space-y-1.5 overflow-y-auto pr-1">
              {customTemplates.map((tpl) => (
                <li
                  key={tpl.id}
                  className="flex items-center justify-between gap-2 rounded-md border px-3 py-2"
                  style={{
                    borderColor: "var(--border-subtle)",
                    backgroundColor: "var(--bg-canvas)",
                  }}
                >
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() => void handleUse(tpl)}
                    className="min-w-0 flex-1 text-left hover:underline"
                  >
                    <p className="truncate text-[13.5px] font-semibold text-[var(--text-primary)]">
                      {tpl.name}
                    </p>
                    <p className="truncate text-[11.5px] text-[var(--text-secondary)]">
                      {tpl.tags.length > 0
                        ? tpl.tags.map((t) => `#${t}`).join(" ")
                        : `${tpl.content.length} chars`}
                    </p>
                  </button>
                  <button
                    type="button"
                    disabled={busyId !== null}
                    aria-label={`Delete template ${tpl.name}`}
                    onClick={() => void handleDelete(tpl.id)}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded hover:bg-[var(--danger-hover-bg)]"
                    style={{ color: "var(--danger)" }}
                  >
                    <TrashGlyph size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {errorMessage && (
          <p role="alert" className="text-[13px] font-medium" style={{ color: "var(--danger)" }}>
            {errorMessage}
          </p>
        )}
      </div>
    </ModalFrame>
  );
}

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const shortcuts = [
    { keys: "Ctrl + P", action: "Open Quick Switcher to jump to any note or folder" },
    { keys: "N", action: "Create a new note in the current view" },
    { keys: "Shift + N", action: "Create a new folder" },
    { keys: "/ or Ctrl + K", action: "Focus the search input" },
    { keys: "Ctrl + Click", action: "Add or remove an item from selection" },
    { keys: "Shift + Click", action: "Select a range of items" },
    { keys: "Ctrl + A", action: "Select all visible items" },
    { keys: "Arrow keys", action: "Move selection across folders and notes" },
    { keys: "Enter", action: "Open the selected folder or note" },
    { keys: "F2", action: "Rename the selected folder or note" },
    { keys: "Delete", action: "Move selected items to Trash" },
    { keys: "Ctrl + S", action: "Save the active note immediately" },
    { keys: "Ctrl + B / I / E", action: "Apply Bold, Italic, or inline Code while writing" },
    { keys: "Ctrl + F / H", action: "Find or Find & Replace inside the active note" },
    { keys: "Tab / Shift + Tab", action: "Indent or outdent lines and lists" },
    { keys: "Ctrl + + / - / 0", action: "Zoom note content in, out, or reset to 100%" },
    { keys: "Pinch gesture", action: "Zoom note content in or out on touchpad or touchscreen" },
    { keys: "Escape", action: "Close menus, dialogs, or clear selection" },
  ];

  return (
    <ModalFrame title="Keyboard Shortcuts" onClose={onClose} maxWidthClass="max-w-lg">
      <div className="smooth-scroll-pane max-h-[65vh] overflow-y-auto pr-1">
        <ul className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
          {shortcuts.map((item) => (
            <li
              key={item.keys}
              className="flex items-center justify-between gap-4 py-2.5"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <span className="text-[13.5px] text-[var(--text-primary)]">
                {item.action}
              </span>
              <kbd className="kbd-cap shrink-0">{item.keys}</kbd>
            </li>
          ))}
        </ul>
      </div>
    </ModalFrame>
  );
}

export type PasscodeDialogMode = "set" | "unlock" | "change" | "remove";

interface PasscodeDialogProps {
  mode: PasscodeDialogMode;
  entityType: "folder" | "note";
  entityName: string;
  onSubmit: (payload: {
    passcode?: string;
    currentPasscode?: string;
  }) => Promise<void>;
  onClose: () => void;
}

export function PasscodeDialog({
  mode,
  entityType,
  entityName,
  onSubmit,
  onClose,
}: PasscodeDialogProps) {
  const [currentPasscode, setCurrentPasscode] = useState("");
  const [passcode, setPasscode] = useState("");
  const [confirmPasscode, setConfirmPasscode] = useState("");
  const [showPasscode, setShowPasscode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const noun = entityType === "folder" ? "Folder" : "Note";
  const title =
    mode === "set"
      ? `Lock ${noun}`
      : mode === "unlock"
        ? `Unlock ${noun}`
        : mode === "change"
          ? `Change ${noun} Passcode`
          : `Remove ${noun} Passcode`;

  const submitLabel =
    mode === "set"
      ? "Set Passcode"
      : mode === "unlock"
        ? "Unlock"
        : mode === "change"
          ? "Update Passcode"
          : "Remove Lock";

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (mode === "change" || mode === "remove") {
      if (!currentPasscode.trim()) {
        setError("Please enter the current passcode.");
        return;
      }
    }

    if (mode === "unlock") {
      if (!passcode.trim()) {
        setError("Please enter the passcode.");
        return;
      }
    }

    if (mode === "set" || mode === "change") {
      if (passcode.trim().length < 4) {
        setError("Passcode must be at least 4 characters.");
        return;
      }
      if (passcode !== confirmPasscode) {
        setError("Passcodes do not match.");
        return;
      }
    }

    setSubmitting(true);
    try {
      await onSubmit({
        passcode: mode === "remove" ? undefined : passcode,
        currentPasscode:
          mode === "change" || mode === "remove" ? currentPasscode : undefined,
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not verify passcode."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalFrame title={title} onClose={onClose} maxWidthClass="max-w-sm">
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">
          {mode === "unlock" ? (
            <>
              Enter the passcode to open &ldquo;{entityName}&rdquo;.
            </>
          ) : mode === "set" ? (
            <>
              Protect &ldquo;{entityName}&rdquo; with a local passcode (at least 4 characters).
            </>
          ) : mode === "change" ? (
            <>
              Update the passcode for &ldquo;{entityName}&rdquo;.
            </>
          ) : (
            <>
              Confirm your current passcode to remove protection from &ldquo;{entityName}&rdquo;.
            </>
          )}
        </p>

        {(mode === "change" || mode === "remove") && (
          <div className="space-y-1">
            <label
              htmlFor="passcode-current-input"
              className="block text-[12.5px] font-semibold text-[var(--text-primary)]"
            >
              Current passcode
            </label>
            <div className="relative flex items-center">
              <input
                id="passcode-current-input"
                type={showPasscode ? "text" : "password"}
                autoComplete="off"
                value={currentPasscode}
                onChange={(e) => {
                  setCurrentPasscode(e.target.value);
                  if (error) setError(null);
                }}
                className="min-h-[44px] w-full rounded-md border py-2 pr-10 pl-3 text-[14px] text-[var(--text-primary)]"
                style={{
                  backgroundColor: "var(--bg-canvas)",
                  borderColor: "var(--border-control)",
                }}
              />
              <button
                type="button"
                aria-label={showPasscode ? "Hide passcode" : "Show passcode"}
                onClick={() => setShowPasscode((v) => !v)}
                className="absolute right-1.5 flex h-8 w-8 items-center justify-center rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                {showPasscode ? <EyeOffGlyph size={15} /> : <EyeGlyph size={15} />}
              </button>
            </div>
          </div>
        )}

        {(mode === "unlock" || mode === "set" || mode === "change") && (
          <div className="space-y-1">
            <label
              htmlFor="passcode-primary-input"
              className="block text-[12.5px] font-semibold text-[var(--text-primary)]"
            >
              {mode === "change" ? "New passcode" : "Passcode"}
            </label>
            <div className="relative flex items-center">
              <input
                id="passcode-primary-input"
                type={showPasscode ? "text" : "password"}
                autoComplete="off"
                value={passcode}
                onChange={(e) => {
                  setPasscode(e.target.value);
                  if (error) setError(null);
                }}
                className="min-h-[44px] w-full rounded-md border py-2 pr-10 pl-3 text-[14px] text-[var(--text-primary)]"
                style={{
                  backgroundColor: "var(--bg-canvas)",
                  borderColor: "var(--border-control)",
                }}
              />
              <button
                type="button"
                aria-label={showPasscode ? "Hide passcode" : "Show passcode"}
                onClick={() => setShowPasscode((v) => !v)}
                className="absolute right-1.5 flex h-8 w-8 items-center justify-center rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                {showPasscode ? <EyeOffGlyph size={15} /> : <EyeGlyph size={15} />}
              </button>
            </div>
          </div>
        )}

        {(mode === "set" || mode === "change") && (
          <div className="space-y-1">
            <label
              htmlFor="passcode-confirm-input"
              className="block text-[12.5px] font-semibold text-[var(--text-primary)]"
            >
              Confirm passcode
            </label>
            <input
              id="passcode-confirm-input"
              type={showPasscode ? "text" : "password"}
              autoComplete="off"
              value={confirmPasscode}
              onChange={(e) => {
                setConfirmPasscode(e.target.value);
                if (error) setError(null);
              }}
              className="min-h-[44px] w-full rounded-md border px-3 text-[14px] text-[var(--text-primary)]"
              style={{
                backgroundColor: "var(--bg-canvas)",
                borderColor: "var(--border-control)",
              }}
            />
          </div>
        )}

        {error && (
          <p
            role="alert"
            className="text-[12.5px] font-medium"
            style={{ color: "var(--danger)" }}
          >
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-md border px-4 text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
            style={{ borderColor: "var(--border-control)" }}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="min-h-[44px] rounded-md px-4 text-[13.5px] font-semibold disabled:opacity-60"
            style={{
              backgroundColor: "var(--accent)",
              color: "var(--accent-fg)",
            }}
          >
            {submitting ? "Checking..." : submitLabel}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}
