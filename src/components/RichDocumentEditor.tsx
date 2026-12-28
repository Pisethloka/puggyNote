"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import type { EditorPaperStyle, FolderItem, NoteItem } from "@/types/notes";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import { TextSelection } from "@tiptap/pm/state";
import StarterKit from "@tiptap/starter-kit";
import Highlight from "@tiptap/extension-highlight";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import {
  Table,
  TableCell,
  TableHeader,
  TableRow,
} from "@tiptap/extension-table";
import Placeholder from "@tiptap/extension-placeholder";
import { createLazyLowlight } from "@/lib/code-highlight";
import { markdownToTiptapHtml, tiptapJsonToMarkdown } from "@/lib/markdown-doc";
import { sanitizeLinkHref } from "@/lib/markdown";
import { openExternalUrl } from "@/lib/external-links";
import {
  PREFS_CHANGED_EVENT,
  loadDesktopPrefs,
  type DesktopUserPreferences,
} from "@/lib/user-preferences";
import {
  AI_ACTIONS,
  AI_ACTION_MAP,
  runAiRefineAction,
  runAiStudyAction,
  type AiActionId,
  type AiStudyContext,
} from "@/lib/ai-assistant";
import {
  analyzeUserNoteStyle,
  findRelatedNotes,
  type RelatedNoteMatch,
} from "@/lib/note-style";
import {
  AppCodeBlock,
  Callout,
  DocumentImage,
  FindReplaceExtension,
  InkColor,
  InlineMath,
  MathBlock,
  SmartTypography,
  WikiLink,
  findReplacePluginKey,
  type InkColorId,
} from "@/lib/tiptap-extensions";
import {
  BulletListGlyph,
  CalloutGlyph,
  ChecklistGlyph,
  ChevronDownGlyph,
  CodeBlockGlyph,
  DividerGlyph,
  FlashcardsGlyph,
  HighlightGlyph,
  LinkGlyph,
  MathGlyph,
  OrderedListGlyph,
  PlusGlyph,
  QuoteGlyph,
  SourceCodeGlyph,
  TableGlyph,
  TextColorGlyph,
  UnderlineGlyph,
} from "@/components/icons/UiGlyphs";

const INK_COLORS: Array<{ id: InkColorId; label: string }> = [
  { id: "burgundy", label: "Burgundy" },
  { id: "blue", label: "Blue" },
  { id: "green", label: "Green" },
  { id: "amber", label: "Amber" },
  { id: "plum", label: "Plum" },
  { id: "muted", label: "Muted" },
];

export interface RichDocumentHandle {
  insertImage: (url: string, alt: string) => void;
  insertFileLink: (label: string, url: string) => void;
  setMarkdown: (markdown: string) => void;
  flushMarkdown: () => string;
  scrollToHeading: (index: number) => void;
  jumpToMatch: (index: number) => void;
  replaceCurrentMatch: (replacement: string) => void;
  replaceAllMatches: (replacement: string) => void;
  focus: () => void;
}

interface RichDocumentEditorProps {
  initialMarkdown: string;
  noteTitle?: string;
  noteTags?: string[];
  fontClass: string;
  editorFontPx: number;
  widthMode: "page" | "normal" | "wide";
  paperStyle?: EditorPaperStyle;
  allNotes: NoteItem[];
  currentNoteId: string;
  folders: FolderItem[];
  findOpen: boolean;
  findQuery: string;
  activeMatchIdx: number;
  onFindMetrics: (matchCount: number, activeIndex: number) => void;
  onMarkdownChange: (markdown: string) => void;
  onBlurSave: () => void;
  onUploadFiles: (files: FileList | File[]) => void;
  onOpenWikiLink: (targetTitle: string) => void;
  onOpenAttachmentUrl: (url: string, filename: string) => void;
  onOpenImageLightbox: (url: string, alt: string) => void;
  utilityControls?: React.ReactNode;
  findBarSlot?: React.ReactNode;
  saveState?: "saved" | "saving" | "unsaved" | "error";
  onScrollToTop?: () => void;
}

interface WikiTriggerState {
  from: number;
  to: number;
  query: string;
  left: number;
  top: number;
}

interface SlashTriggerState {
  from: number;
  to: number;
  query: string;
  left: number;
  top: number;
}

interface SelectionBubbleState {
  left: number;
  bottom: number;
}

interface SlashCommandOption {
  id: string;
  label: string;
  keywords: string;
  hint: string;
}

const SLASH_COMMANDS: SlashCommandOption[] = [
  { id: "ai-ask", label: "AI: Ask Anything...", keywords: "ai ask prompt custom write help", hint: "/ai" },
  { id: "h1", label: "Heading 1", keywords: "h1 title large", hint: "#" },
  { id: "h2", label: "Heading 2", keywords: "h2 section subtitle", hint: "##" },
  { id: "h3", label: "Heading 3", keywords: "h3 subheading", hint: "###" },
  { id: "bullet", label: "Bullet List", keywords: "ul list points", hint: "-" },
  { id: "ordered", label: "Numbered List", keywords: "ol numbers steps", hint: "1." },
  { id: "checklist", label: "Task Checklist", keywords: "todo checkbox tasks", hint: "[]" },
  { id: "table", label: "Table (3x3)", keywords: "table grid rows columns", hint: "3x3" },
  { id: "note", label: "Note Callout", keywords: "callout info note box", hint: "[!NOTE]" },
  { id: "tip", label: "Tip Callout", keywords: "callout tip hint box", hint: "[!TIP]" },
  { id: "warning", label: "Warning Callout", keywords: "callout warn alert box", hint: "[!WARNING]" },
  { id: "quote", label: "Quote Block", keywords: "blockquote cite", hint: ">" },
  { id: "code", label: "Code Block", keywords: "code snippet fenced", hint: "```" },
  { id: "math-block", label: "Math Equation Block", keywords: "latex katex formula equation block", hint: "$$" },
  { id: "math-inline", label: "Inline Math", keywords: "latex katex inline math formula", hint: "$x$" },
  { id: "flashcard", label: "Flashcard (Q / A)", keywords: "qa study quiz flashcard deck", hint: "Q:" },
  { id: "divider", label: "Horizontal Divider", keywords: "hr rule line separator", hint: "---" },
  { id: "link", label: "Web Link", keywords: "url link href", hint: "https" },
  { id: "ai-summarize", label: "AI: Summarize Note", keywords: "ai summary bullets tldr", hint: "/ai" },
  { id: "ai-flashcards", label: "AI: Make Flashcards", keywords: "ai flashcard quiz qa study", hint: "Q/A" },
  { id: "ai-explain", label: "AI: Explain Topic", keywords: "ai explain simple tutor", hint: "/ai" },
  { id: "ai-cleanup", label: "AI: Clean Up Note", keywords: "ai fix grammar polish format", hint: "/ai" },
  { id: "ai-table", label: "AI: Make Table", keywords: "ai table compare matrix gfm", hint: "/ai" },
  { id: "ai-continue", label: "AI: Continue Writing", keywords: "ai continue expand draft write", hint: "/ai" },
];

function looksLikeMarkdown(raw: string): boolean {
  const text = raw.trim();
  if (!text) return false;
  if (/^#{1,3}\s+\S/m.test(text)) return true;
  if (/^```/m.test(text)) return true;
  if (/^\$\$/m.test(text)) return true;
  if (/^\s*\|?(?:\s*:?-{3,}:?\s*\|)+\s*(?::?-{3,}:?\s*)?\|?\s*$/m.test(text)) return true;
  if (/(?:^|\n)\s*(?:[-*]|\d+\.)\s+\S/.test(text)) return true;
  if (/^>\s+\S/m.test(text)) return true;
  if (/\*\*[^*\n]+\*\*|\[[^\]\n]+\]\(https?:\/\/[^)\s]+\)/.test(text)) return true;
  return false;
}

function getActiveBlockStyle(
  editor: Editor | null
): "paragraph" | "h1" | "h2" | "h3" {
  if (!editor) return "paragraph";
  if (editor.isActive("heading", { level: 1 })) return "h1";
  if (editor.isActive("heading", { level: 2 })) return "h2";
  if (editor.isActive("heading", { level: 3 })) return "h3";
  return "paragraph";
}

const EMPTY_TAGS: string[] = [];

interface AiPanelState {
  action: AiActionId;
  loading: boolean;
  refining: boolean;
  error: string | null;
  result: string;
  showRaw: boolean;
  copied: boolean;
  promptInput: string;
  refineInput: string;
  includeRelated: boolean;
  relatedNotes: RelatedNoteMatch[];
  cursorPos: number;
  selectionRange: { from: number; to: number } | null;
}

const SELECTION_AI_QUICK_IDS: AiActionId[] = [
  "explain",
  "summarize",
  "flashcards",
  "table",
  "cleanup",
];

function extractDocumentHeadings(editor: Editor): string[] {
  const headings: string[] = [];
  editor.state.doc.descendants((node) => {
    if (node.type.name === "heading") {
      const text = node.textContent.trim();
      if (text) headings.push(text);
    }
  });
  return headings;
}

function buildAiPreviewHtml(markdown: string): string {
  const html = markdownToTiptapHtml(markdown);
  return html.replace(
    /<div data-math-block="true" data-latex="([^"]*)"><\/div>/g,
    '<pre class="ai-math-preview"><code>$$$$&#10;$1&#10;$$$$</code></pre>'
  );
}

export const RichDocumentEditor = forwardRef<
  RichDocumentHandle,
  RichDocumentEditorProps
>(function RichDocumentEditor(
  {
    initialMarkdown,
    noteTitle = "",
    noteTags = EMPTY_TAGS,
    fontClass,
    editorFontPx,
    widthMode,
    paperStyle = "plain",
    allNotes,
    currentNoteId,
    folders,
    findOpen,
    findQuery,
    activeMatchIdx,
    onFindMetrics,
    onMarkdownChange,
    onBlurSave,
    onUploadFiles,
    onOpenWikiLink,
    onOpenAttachmentUrl,
    onOpenImageLightbox,
    utilityControls,
    findBarSlot,
    saveState,
    onScrollToTop,
  },
  ref
) {
  const lowlight = useMemo(() => createLazyLowlight(), []);
  const initialHtml = useMemo(
    () => markdownToTiptapHtml(initialMarkdown),
    // Computed on mount for initial content; later external updates go through setMarkdown()
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const [colorMenuOpen, setColorMenuOpen] = useState(false);
  const [insertMenuOpen, setInsertMenuOpen] = useState(false);
  const [aiMenuOpen, setAiMenuOpen] = useState(false);
  const [linkMenuOpen, setLinkMenuOpen] = useState(false);
  const [linkUrlInput, setLinkUrlInput] = useState("");
  const [wikiTrigger, setWikiTrigger] = useState<WikiTriggerState | null>(null);
  const [wikiIndex, setWikiIndex] = useState(0);
  const [slashTrigger, setSlashTrigger] = useState<SlashTriggerState | null>(null);
  const [slashIndex, setSlashIndex] = useState(0);
  const [modKeyHeld, setModKeyHeld] = useState(false);
  const [toolbarStuck, setToolbarStuck] = useState(false);
  const [selectionBubble, setSelectionBubble] =
    useState<SelectionBubbleState | null>(null);
  const [bubbleColorOpen, setBubbleColorOpen] = useState(false);
  const [bubbleLinkOpen, setBubbleLinkOpen] = useState(false);
  const [bubbleAiOpen, setBubbleAiOpen] = useState(false);
  const [bubbleLinkInput, setBubbleLinkInput] = useState("");
  const [, setSelectionRevision] = useState(0);
  const [editorPrefs, setEditorPrefs] = useState<DesktopUserPreferences>(() =>
    loadDesktopPrefs()
  );
  const [aiPanel, setAiPanel] = useState<AiPanelState | null>(null);
  const [aiPanelOpenRevision, setAiPanelOpenRevision] = useState(0);
  const aiAbortRef = useRef<AbortController | null>(null);
  const aiPanelRef = useRef<HTMLDivElement>(null);
  const aiPromptInputRef = useRef<HTMLInputElement>(null);
  const aiCopyTimerRef = useRef<number | null>(null);
  const smartTypographyRef = useRef(editorPrefs.smartTypography);
  const smartMarkdownPasteRef = useRef(editorPrefs.smartMarkdownPaste);
  const editorPrefsRef = useRef(editorPrefs);
  const allNotesRef = useRef(allNotes);
  const currentNoteIdRef = useRef(currentNoteId);
  const noteTitleRef = useRef(noteTitle);
  const noteTagsRef = useRef(noteTags);

  useEffect(() => {
    smartTypographyRef.current = editorPrefs.smartTypography;
    smartMarkdownPasteRef.current = editorPrefs.smartMarkdownPaste;
    editorPrefsRef.current = editorPrefs;
  }, [editorPrefs]);

  useEffect(() => {
    allNotesRef.current = allNotes;
    currentNoteIdRef.current = currentNoteId;
    noteTitleRef.current = noteTitle;
    noteTagsRef.current = noteTags;
  }, [allNotes, currentNoteId, noteTitle, noteTags]);

  const styleProfile = useMemo(() => {
    if (!aiMenuOpen && !bubbleAiOpen && aiPanel === null) {
      return {
        summaryLines: [] as string[],
        excerpts: [] as string[],
        analyzedCount: 0,
        promptBlock: "",
      };
    }
    return analyzeUserNoteStyle(allNotes, currentNoteId);
  }, [aiMenuOpen, aiPanel, allNotes, bubbleAiOpen, currentNoteId]);
  const getFreshStylePromptBlock = useCallback(() => {
    return analyzeUserNoteStyle(allNotesRef.current, currentNoteIdRef.current)
      .promptBlock;
  }, []);

  useEffect(() => {
    if (aiPanelOpenRevision > 0 && aiPanel) {
      requestAnimationFrame(() => {
        const reduced =
          typeof window !== "undefined" &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        aiPanelRef.current?.scrollIntoView({
          block: "nearest",
          behavior: reduced ? "auto" : "smooth",
        });
        if (aiPanel.action === "ask" && !aiPanel.loading) {
          aiPromptInputRef.current?.focus({ preventScroll: true });
        }
      });
    }
    // Only focus/scroll when the user explicitly opens/re-opens the AI panel
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aiPanelOpenRevision]);

  const aiPreviewHtml = useMemo(
    () => (aiPanel?.result ? buildAiPreviewHtml(aiPanel.result) : ""),
    [aiPanel?.result]
  );

  useEffect(() => {
    const onPrefs = () => setEditorPrefs(loadDesktopPrefs());
    window.addEventListener(PREFS_CHANGED_EVENT, onPrefs);
    window.addEventListener("storage", onPrefs);
    return () => {
      window.removeEventListener(PREFS_CHANGED_EVENT, onPrefs);
      window.removeEventListener("storage", onPrefs);
      aiAbortRef.current?.abort();
      if (aiCopyTimerRef.current !== null) {
        window.clearTimeout(aiCopyTimerRef.current);
      }
    };
  }, []);

  const pendingSyncTimerRef = useRef<number | null>(null);
  const typingRevTimerRef = useRef<number | null>(null);
  const selectionRevRafRef = useRef<number>(0);
  const lastEmittedMarkdownRef = useRef(initialMarkdown);
  const editorRef = useRef<Editor | null>(null);
  const pointerSelectingRef = useRef(false);

  const toolbarSentinelRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const selectionBubbleRef = useRef<SelectionBubbleState | null>(null);
  selectionBubbleRef.current = selectionBubble;
  const bubbleMenuOpenRef = useRef(false);
  bubbleMenuOpenRef.current = bubbleColorOpen || bubbleLinkOpen || bubbleAiOpen;
  const colorMenuRef = useRef<HTMLDivElement>(null);
  const colorTriggerRef = useRef<HTMLButtonElement>(null);
  const insertMenuRef = useRef<HTMLDivElement>(null);
  const insertTriggerRef = useRef<HTMLButtonElement>(null);
  const aiMenuRef = useRef<HTMLDivElement>(null);
  const aiTriggerRef = useRef<HTMLButtonElement>(null);
  const linkMenuRef = useRef<HTMLFormElement>(null);
  const linkTriggerRef = useRef<HTMLButtonElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);

  const onMarkdownChangeRef = useRef(onMarkdownChange);
  const onBlurSaveRef = useRef(onBlurSave);
  const onUploadFilesRef = useRef(onUploadFiles);
  const onOpenWikiLinkRef = useRef(onOpenWikiLink);
  const onOpenAttachmentUrlRef = useRef(onOpenAttachmentUrl);
  const onOpenImageLightboxRef = useRef(onOpenImageLightbox);
  const onFindMetricsRef = useRef(onFindMetrics);

  useEffect(() => {
    onMarkdownChangeRef.current = onMarkdownChange;
    onBlurSaveRef.current = onBlurSave;
    onUploadFilesRef.current = onUploadFiles;
    onOpenWikiLinkRef.current = onOpenWikiLink;
    onOpenAttachmentUrlRef.current = onOpenAttachmentUrl;
    onOpenImageLightboxRef.current = onOpenImageLightbox;
    onFindMetricsRef.current = onFindMetrics;
  });

  useEffect(() => {
    const syncModifier = (event: KeyboardEvent) => {
      setModKeyHeld(event.ctrlKey || event.metaKey);
    };
    const clearModifier = () => setModKeyHeld(false);
    window.addEventListener("keydown", syncModifier);
    window.addEventListener("keyup", syncModifier);
    window.addEventListener("blur", clearModifier);
    return () => {
      window.removeEventListener("keydown", syncModifier);
      window.removeEventListener("keyup", syncModifier);
      window.removeEventListener("blur", clearModifier);
    };
  }, []);

  const folderNameMap = useMemo(
    () => new Map(folders.map((f) => [f.id, f.name])),
    [folders]
  );

  const wikiCandidates = useMemo(() => {
    if (!wikiTrigger) return [];
    const q = wikiTrigger.query.trim().toLowerCase();
    return allNotes
      .filter(
        (n) =>
          !n.deletedAt &&
          n.id !== currentNoteId &&
          (!q || n.title.toLowerCase().includes(q))
      )
      .slice(0, 7);
  }, [allNotes, currentNoteId, wikiTrigger]);

  const slashCandidates = useMemo(() => {
    if (!slashTrigger) return [];
    const available = editorPrefs.aiEnabled
      ? SLASH_COMMANDS
      : SLASH_COMMANDS.filter((cmd) => !cmd.id.startsWith("ai-"));
    const q = slashTrigger.query.trim().toLowerCase();
    if (!q) return available;
    const filtered = available.filter(
      (cmd) =>
        cmd.label.toLowerCase().includes(q) ||
        cmd.keywords.toLowerCase().includes(q) ||
        cmd.id.toLowerCase().includes(q)
    );
    if (q.startsWith("ai")) {
      return [...filtered].sort((a, b) => {
        const aAi = a.id.startsWith("ai-") ? 0 : 1;
        const bAi = b.id.startsWith("ai-") ? 0 : 1;
        return aAi - bAi;
      });
    }
    return filtered;
  }, [editorPrefs.aiEnabled, slashTrigger]);

  useEffect(() => {
    if (!slashTrigger) return;
    document
      .getElementById(
        `slash-opt-${Math.min(slashIndex, Math.max(0, slashCandidates.length - 1))}`
      )
      ?.scrollIntoView({ block: "nearest" });
  }, [slashTrigger, slashIndex, slashCandidates.length]);

  useEffect(() => {
    if (!wikiTrigger) return;
    document
      .getElementById(
        `wiki-opt-${Math.min(wikiIndex, Math.max(0, wikiCandidates.length - 1))}`
      )
      ?.scrollIntoView({ block: "nearest" });
  }, [wikiTrigger, wikiIndex, wikiCandidates.length]);

  const wikiTriggerRef = useRef<WikiTriggerState | null>(null);
  const wikiCandidatesRef = useRef<NoteItem[]>([]);
  const wikiIndexRef = useRef(0);
  const slashTriggerRef = useRef<SlashTriggerState | null>(null);
  const slashCandidatesRef = useRef<SlashCommandOption[]>([]);
  const slashIndexRef = useRef(0);
  useEffect(() => {
    wikiTriggerRef.current = wikiTrigger;
    wikiCandidatesRef.current = wikiCandidates;
    wikiIndexRef.current = wikiIndex;
  }, [wikiTrigger, wikiCandidates, wikiIndex]);
  useEffect(() => {
    slashTriggerRef.current = slashTrigger;
    slashCandidatesRef.current = slashCandidates;
    slashIndexRef.current = slashIndex;
  }, [slashTrigger, slashCandidates, slashIndex]);

  const flushMarkdownNow = useCallback((instance?: Editor | null): string => {
    if (pendingSyncTimerRef.current !== null) {
      window.clearTimeout(pendingSyncTimerRef.current);
      pendingSyncTimerRef.current = null;
    }
    const target = instance ?? editorRef.current;
    if (!target || target.isDestroyed) {
      return lastEmittedMarkdownRef.current;
    }
    const md = tiptapJsonToMarkdown(target.getJSON());
    if (md !== lastEmittedMarkdownRef.current) {
      lastEmittedMarkdownRef.current = md;
      onMarkdownChangeRef.current(md);
    }
    return md;
  }, []);

  const resolveRelatedForEditor = useCallback((instance: Editor): RelatedNoteMatch[] => {
    const contentMd = tiptapJsonToMarkdown(instance.getJSON());
    return findRelatedNotes({
      currentNoteId: currentNoteIdRef.current,
      title: noteTitleRef.current,
      tags: noteTagsRef.current,
      content: contentMd,
      allNotes: allNotesRef.current,
      limit: 2,
    });
  }, []);

  const openAiAskPanel = useCallback(
    (useSelection: boolean) => {
      const instance = editorRef.current;
      if (!instance || instance.isDestroyed) return;
      const { from, to, empty } = instance.state.selection;
      const selectionRange = useSelection && !empty ? { from, to } : null;
      const relatedNotes = resolveRelatedForEditor(instance);

      setBubbleAiOpen(false);
      aiAbortRef.current?.abort();

      setAiPanel((prev) => ({
        action: "ask",
        loading: false,
        refining: false,
        error: null,
        result: prev?.result ?? "",
        showRaw: false,
        copied: false,
        promptInput: prev?.promptInput ?? "",
        refineInput: prev?.refineInput ?? "",
        includeRelated: relatedNotes.length > 0,
        relatedNotes,
        cursorPos: from,
        selectionRange,
      }));
      setAiPanelOpenRevision((v) => v + 1);
    },
    [resolveRelatedForEditor]
  );

  const triggerAiStudy = useCallback(
    async (
      action: AiActionId,
      useSelection: boolean,
      options?: {
        customPrompt?: string;
        overrideIncludeRelated?: boolean;
        preserveCursorPos?: number;
        preserveSelectionRange?: { from: number; to: number } | null;
      }
    ) => {
      const instance = editorRef.current;
      if (!instance || instance.isDestroyed) return;
      const { from, to, empty } = instance.state.selection;
      const selectionRange =
        options?.preserveSelectionRange !== undefined
          ? options.preserveSelectionRange
          : useSelection && !empty
            ? { from, to }
            : null;
      const cursorPos =
        options?.preserveCursorPos !== undefined ? options.preserveCursorPos : from;

      const fullMarkdown = tiptapJsonToMarkdown(instance.getJSON()).trim();
      const sourceText = selectionRange
        ? instance.state.doc
            .textBetween(selectionRange.from, selectionRange.to, "\n\n")
            .trim()
        : fullMarkdown;

      const relatedNotes = resolveRelatedForEditor(instance);
      const includeRelated =
        options?.overrideIncludeRelated !== undefined
          ? options.overrideIncludeRelated && relatedNotes.length > 0
          : relatedNotes.length > 0;
      const noteHeadings = extractDocumentHeadings(instance);

      setBubbleAiOpen(false);
      aiAbortRef.current?.abort();
      const ctrl = new AbortController();
      aiAbortRef.current = ctrl;

      setAiPanel((prev) => ({
        action,
        loading: true,
        refining: false,
        error: null,
        result: "",
        showRaw: false,
        copied: false,
        promptInput:
          options?.customPrompt !== undefined
            ? options.customPrompt
            : (prev?.promptInput ?? ""),
        refineInput: "",
        includeRelated,
        relatedNotes,
        cursorPos,
        selectionRange,
      }));

      const context: AiStudyContext = {
        noteTitle: noteTitleRef.current,
        noteTags: noteTagsRef.current,
        noteHeadings,
        stylePromptBlock: getFreshStylePromptBlock() || undefined,
        relatedNotes: includeRelated ? relatedNotes : undefined,
      };

      try {
        const result = await runAiStudyAction({
          action,
          text: sourceText,
          customPrompt: options?.customPrompt,
          context,
          prefs: editorPrefsRef.current,
          signal: ctrl.signal,
        });
        if (ctrl.signal.aborted) return;
        setAiPanel((prev) =>
          prev
            ? {
                ...prev,
                loading: false,
                refining: false,
                error: null,
                result,
              }
            : null
        );
      } catch (err) {
        if (ctrl.signal.aborted) return;
        setAiPanel((prev) =>
          prev
            ? {
                ...prev,
                loading: false,
                refining: false,
                error:
                  err instanceof Error
                    ? err.message
                    : "Could not run AI assistant. Check Settings > AI Study.",
                result: "",
              }
            : null
        );
      }
    },
    [getFreshStylePromptBlock, resolveRelatedForEditor]
  );

  const handleRefineAiResult = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!aiPanel || aiPanel.loading || aiPanel.refining || !aiPanel.result.trim()) {
        return;
      }
      const instruction = aiPanel.refineInput.trim();
      if (!instruction) return;

      const instance = editorRef.current;
      const noteHeadings =
        instance && !instance.isDestroyed ? extractDocumentHeadings(instance) : [];
      const currentDraft = aiPanel.result;
      const context: AiStudyContext = {
        noteTitle: noteTitleRef.current,
        noteTags: noteTagsRef.current,
        noteHeadings,
        stylePromptBlock: getFreshStylePromptBlock() || undefined,
        relatedNotes: aiPanel.includeRelated ? aiPanel.relatedNotes : undefined,
      };

      aiAbortRef.current?.abort();
      const ctrl = new AbortController();
      aiAbortRef.current = ctrl;

      setAiPanel((prev) =>
        prev ? { ...prev, refining: true, error: null, copied: false } : null
      );

      try {
        const refined = await runAiRefineAction({
          currentDraft,
          instruction,
          action: aiPanel.action,
          context,
          prefs: editorPrefsRef.current,
          signal: ctrl.signal,
        });
        if (ctrl.signal.aborted) return;
        setAiPanel((prev) =>
          prev
            ? {
                ...prev,
                refining: false,
                error: null,
                result: refined,
                refineInput: "",
              }
            : null
        );
      } catch (err) {
        if (ctrl.signal.aborted) return;
        setAiPanel((prev) =>
          prev
            ? {
                ...prev,
                refining: false,
                error:
                  err instanceof Error
                    ? err.message
                    : "Could not refine the draft. Check Settings > AI Study.",
              }
            : null
        );
      }
    },
    [aiPanel, getFreshStylePromptBlock]
  );

  const executeSlashCommand = useCallback(
    (commandId: string, deleteRange?: { from: number; to: number }) => {
      const instance = editorRef.current;
      if (!instance || instance.isDestroyed) return;
      let chain = instance.chain().focus();
      if (deleteRange) {
        chain = chain.deleteRange(deleteRange);
      }
      setSlashTrigger(null);
      setInsertMenuOpen(false);
      setAiMenuOpen(false);

      if (commandId.startsWith("ai-")) {
        if (deleteRange) {
          chain.run();
        }
        const aiAction = commandId.slice(3) as AiActionId;
        if (aiAction === "ask") {
          openAiAskPanel(false);
        } else {
          void triggerAiStudy(aiAction, false);
        }
        return;
      }

      switch (commandId) {
        case "h1":
          chain.setHeading({ level: 1 }).run();
          break;
        case "h2":
          chain.setHeading({ level: 2 }).run();
          break;
        case "h3":
          chain.setHeading({ level: 3 }).run();
          break;
        case "bullet":
          chain.toggleBulletList().run();
          break;
        case "ordered":
          chain.toggleOrderedList().run();
          break;
        case "checklist":
          chain.toggleTaskList().run();
          break;
        case "table":
          chain
            .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
            .run();
          break;
        case "note":
        case "tip":
        case "warning":
          chain.insertCallout(commandId).run();
          break;
        case "quote":
          chain.toggleBlockquote().run();
          break;
        case "code":
          chain.toggleCodeBlock().run();
          break;
        case "math-block":
          chain.insertMathBlock("").run();
          break;
        case "math-inline":
          chain.insertInlineMath("").run();
          break;
        case "flashcard":
          chain
            .insertContent([
              {
                type: "paragraph",
                content: [{ type: "text", text: "Q: Question here" }],
              },
              {
                type: "paragraph",
                content: [{ type: "text", text: "A: Answer here" }],
              },
            ])
            .run();
          break;
        case "divider":
          chain.setHorizontalRule().run();
          break;
        case "link": {
          if (deleteRange) {
            chain.run();
          }
          const existingHref = String(instance.getAttributes("link").href || "");
          setLinkUrlInput(existingHref);
          setColorMenuOpen(false);
          setInsertMenuOpen(false);
          setLinkMenuOpen(true);
          break;
        }
        default:
          break;
      }
    },
    [openAiAskPanel, triggerAiStudy]
  );

  const detectWikiAtSelection = useCallback(
    (instance: NonNullable<ReturnType<typeof useEditor>>) => {
      const { selection } = instance.state;
      if (!selection.empty) {
        setWikiTrigger(null);
        setSlashTrigger(null);
        return;
      }
      const { $from } = selection;
      if ($from.parent.type.name === "codeBlock" || instance.isActive("code")) {
        setWikiTrigger(null);
        setSlashTrigger(null);
        return;
      }
      const textBefore = $from.parent.textBetween(
        0,
        $from.parentOffset,
        "\ufffc",
        "\ufffc"
      );

      // Auto-convert completed inline math $...$ when valid (avoid bare prices like $50$)
      const inlineMathMatch =
        /(^|[^\\$])\$([^\s$\n\ufffc](?:[^$\n\ufffc]*?[^\s$\n\ufffc])?)\$$/.exec(
          textBefore
        );
      if (inlineMathMatch) {
        const latexBody = inlineMathMatch[2].trim();
        if (
          latexBody &&
          !/^\d[\d,.\s]*$/.test(latexBody) &&
          !/^\d[\d,.\s]*[-+/]\s*$/.test(latexBody)
        ) {
          const dollarLen = inlineMathMatch[2].length + 2;
          const from = $from.pos - dollarLen;
          const to = $from.pos;
          setWikiTrigger(null);
          setSlashTrigger(null);
          instance
            .chain()
            .focus()
            .deleteRange({ from, to })
            .insertInlineMath(latexBody)
            .insertContent(" ")
            .run();
          return;
        }
      }

      // Auto-convert completed [[Note Title]] right when closing brackets finish
      const closedMatch = textBefore.match(/\[\[([^\[\]\n\ufffc]+?)\]\]$/);
      if (closedMatch) {
        const cleanTitle = closedMatch[1].trim();
        if (cleanTitle) {
          const from = $from.pos - closedMatch[0].length;
          const to = $from.pos;
          setWikiTrigger(null);
          setSlashTrigger(null);
          instance
            .chain()
            .focus()
            .deleteRange({ from, to })
            .insertWikiLink(cleanTitle)
            .insertContent(" ")
            .run();
          return;
        }
      }

      const openIdx = textBefore.lastIndexOf("[[");
      if (openIdx !== -1) {
        const fragment = textBefore.slice(openIdx + 2);
        if (
          !fragment.includes("]]") &&
          !fragment.includes("[") &&
          !fragment.includes("\ufffc")
        ) {
          const from = $from.pos - (fragment.length + 2);
          const surfRect = surfaceRef.current?.getBoundingClientRect();
          let left = 12;
          let top = 44;
          if (surfRect) {
            try {
              const coords = instance.view.coordsAtPos($from.pos);
              left = Math.max(
                8,
                Math.min(coords.left - surfRect.left, Math.max(8, surfRect.width - 296))
              );
              top = Math.max(12, coords.bottom - surfRect.top + 6);
            } catch {
              // Fallback to default offset when coordinates are unavailable
            }
          }
          setSlashTrigger(null);
          setWikiTrigger({ from, to: $from.pos, query: fragment, left, top });
          setWikiIndex(0);
          return;
        }
      }
      setWikiTrigger(null);

      // Slash command menu (/ or /query at start or after space)
      const slashMatch = /(?:^|\s)(\/([a-zA-Z0-9_-]*))$/.exec(textBefore);
      if (slashMatch) {
        const token = slashMatch[1];
        const query = slashMatch[2] ?? "";
        const from = $from.pos - token.length;
        const surfRect = surfaceRef.current?.getBoundingClientRect();
        let left = 12;
        let top = 44;
        if (surfRect) {
          try {
            const coords = instance.view.coordsAtPos($from.pos);
            left = Math.max(8, Math.min(coords.left - surfRect.left, Math.max(8, surfRect.width - 280)));
            top = Math.max(12, coords.bottom - surfRect.top + 6);
          } catch {
            // Fallback to default offset when coordinates are unavailable
          }
        }
        setSlashTrigger({ from, to: $from.pos, query, left, top });
        setSlashIndex(0);
        return;
      }
      setSlashTrigger(null);
    },
    []
  );

  const editor = useEditor({
    immediatelyRender: false,
    content: initialHtml,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        codeBlock: false,
        link: {
          openOnClick: false,
          autolink: true,
          linkOnPaste: true,
          HTMLAttributes: {
            rel: "noopener noreferrer",
            target: "_blank",
            title: "Ctrl+Click to open link",
          },
        },
      }),
      Highlight.configure({ multicolor: false }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Table.configure({ resizable: false, renderWrapper: true }),
      TableRow,
      TableHeader,
      TableCell,
      InkColor,
      WikiLink,
      Callout,
      InlineMath,
      MathBlock,
      DocumentImage.configure({
        onOpenLightbox: (url: string, alt: string) =>
          onOpenImageLightboxRef.current(url, alt),
      }),
      AppCodeBlock.configure({
        lowlight,
      }),
      Placeholder.configure({
        placeholder: "Type '/' for commands, '[[' to link notes, or drop files...",
      }),
      SmartTypography.configure({
        enabled: () => smartTypographyRef.current,
      }),
      FindReplaceExtension,
    ],
    editorProps: {
      attributes: {
        class: "tiptap-doc focus:outline-none min-h-[420px]",
        "aria-label": "Note document editor",
      },
      handlePaste: (view, event) => {
        const files = event.clipboardData?.files;
        if (files && files.length > 0) {
          event.preventDefault();
          onUploadFilesRef.current(files);
          return true;
        }
        const plain = event.clipboardData?.getData("text/plain") ?? "";
        const html = event.clipboardData?.getData("text/html") ?? "";

        // Smart Link Paste: pasting a URL over selected text turns it into a link
        if (!view.state.selection.empty && /^https?:\/\/\S+$/i.test(plain.trim())) {
          const safeUrl = sanitizeLinkHref(plain.trim());
          if (safeUrl) {
            event.preventDefault();
            editorRef.current?.chain().focus().setLink({ href: safeUrl }).run();
            return true;
          }
        }

        // Smart Markdown Paste: convert plain-text Markdown into structured editor blocks
        const inCodeBlock = view.state.selection.$from.parent.type.name === "codeBlock";
        if (
          smartMarkdownPasteRef.current &&
          !inCodeBlock &&
          !html.trim() &&
          looksLikeMarkdown(plain)
        ) {
          event.preventDefault();
          const converted = markdownToTiptapHtml(plain);
          editorRef.current?.chain().focus().insertContent(converted).run();
          return true;
        }

        return false;
      },
      handleDrop: (_view, event, _slice, moved) => {
        if (!moved && event.dataTransfer?.files && event.dataTransfer.files.length > 0) {
          event.preventDefault();
          onUploadFilesRef.current(event.dataTransfer.files);
          return true;
        }
        return false;
      },
      handleKeyDown: (view, event) => {
        const activeTrigger = wikiTriggerRef.current;
        const candidates = wikiCandidatesRef.current;
        if (activeTrigger && candidates.length > 0) {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setWikiIndex((prev) => (prev + 1) % candidates.length);
            return true;
          }
          if (event.key === "ArrowUp") {
            event.preventDefault();
            setWikiIndex((prev) => (prev - 1 + candidates.length) % candidates.length);
            return true;
          }
          if (event.key === "Enter" || event.key === "Tab") {
            event.preventDefault();
            const chosen = candidates[Math.min(wikiIndexRef.current, candidates.length - 1)];
            if (chosen) {
              const tr = view.state.tr.delete(activeTrigger.from, activeTrigger.to);
              view.dispatch(tr);
              setWikiTrigger(null);
              editor
                ?.chain()
                .focus()
                .insertWikiLink(chosen.title)
                .insertContent(" ")
                .run();
            }
            return true;
          }
          if (event.key === "Escape") {
            event.preventDefault();
            setWikiTrigger(null);
            return true;
          }
        } else if (activeTrigger && event.key === "Escape") {
          event.preventDefault();
          setWikiTrigger(null);
          return true;
        }

        const activeSlash = slashTriggerRef.current;
        const slashList = slashCandidatesRef.current;
        if (activeSlash && slashList.length > 0) {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setSlashIndex((prev) => (prev + 1) % slashList.length);
            return true;
          }
          if (event.key === "ArrowUp") {
            event.preventDefault();
            setSlashIndex((prev) => (prev - 1 + slashList.length) % slashList.length);
            return true;
          }
          if (event.key === "Enter" || event.key === "Tab") {
            event.preventDefault();
            const chosen = slashList[Math.min(slashIndexRef.current, slashList.length - 1)];
            if (chosen) {
              executeSlashCommand(chosen.id, {
                from: activeSlash.from,
                to: activeSlash.to,
              });
            }
            return true;
          }
          if (event.key === "Escape") {
            event.preventDefault();
            setSlashTrigger(null);
            return true;
          }
        } else if (activeSlash && event.key === "Escape") {
          event.preventDefault();
          setSlashTrigger(null);
          return true;
        }

        // Keep Tab / Shift+Tab inside lists so focus does not jump out of the editor
        if (
          event.key === "Tab" &&
          (editor?.isActive("listItem") || editor?.isActive("taskItem"))
        ) {
          event.preventDefault();
          const itemType = editor.isActive("taskItem") ? "taskItem" : "listItem";
          if (event.shiftKey) {
            editor.chain().focus().liftListItem(itemType).run();
          } else {
            editor.chain().focus().sinkListItem(itemType).run();
          }
          return true;
        }

        // Convert "$$" + Enter on a line into a MathBlock node
        if (event.key === "Enter" && !event.shiftKey) {
          const { selection } = view.state;
          if (selection.empty) {
            const { $from } = selection;
            if ($from.parent.type.name === "paragraph" && $from.parent.textContent.trim() === "$$") {
              event.preventDefault();
              const from = $from.start();
              const to = $from.end();
              editor
                ?.chain()
                .focus()
                .deleteRange({ from, to })
                .insertMathBlock("")
                .run();
              return true;
            }
          }
        }
        return false;
      },
    },
    onUpdate: ({ editor: instance }) => {
      editorRef.current = instance;
      detectWikiAtSelection(instance);
      const pluginState = findReplacePluginKey.getState(instance.state);
      if (pluginState) {
        onFindMetricsRef.current(pluginState.matches.length, pluginState.activeIndex);
      }
      if (!instance.state.selection.empty || selectionBubbleRef.current) {
        syncSelectionBubbleRef.current(instance);
      }
      if (typingRevTimerRef.current !== null) {
        window.clearTimeout(typingRevTimerRef.current);
      }
      typingRevTimerRef.current = window.setTimeout(() => {
        typingRevTimerRef.current = null;
        setSelectionRevision((v) => v + 1);
      }, 90);
      if (pendingSyncTimerRef.current !== null) {
        window.clearTimeout(pendingSyncTimerRef.current);
      }
      pendingSyncTimerRef.current = window.setTimeout(() => {
        flushMarkdownNow(instance);
      }, 320);
    },
    onSelectionUpdate: ({ editor: instance }) => {
      editorRef.current = instance;
      detectWikiAtSelection(instance);
      if (selectionRevRafRef.current === 0) {
        selectionRevRafRef.current = requestAnimationFrame(() => {
          selectionRevRafRef.current = 0;
          setSelectionRevision((v) => v + 1);
        });
      }
      syncSelectionBubbleRef.current(instance);
    },
    onBlur: ({ editor: instance }) => {
      flushMarkdownNow(instance);
      onBlurSaveRef.current();
    },
  });

  const dismissSelectionBubble = useCallback(() => {
    if (!selectionBubbleRef.current && !bubbleMenuOpenRef.current) {
      return;
    }
    setSelectionBubble(null);
    setBubbleColorOpen(false);
    setBubbleLinkOpen(false);
    setBubbleAiOpen(false);
  }, []);

  const syncSelectionBubble = useCallback(
    (instance: Editor | null = editorRef.current) => {
      if (
        !instance ||
        instance.isDestroyed ||
        pointerSelectingRef.current
      ) {
        if (!pointerSelectingRef.current) {
          dismissSelectionBubble();
        }
        return;
      }

      const { selection, doc } = instance.state;
      if (
        !(selection instanceof TextSelection) ||
        selection.empty ||
        selection.$from.parent.type.name === "codeBlock"
      ) {
        dismissSelectionBubble();
        return;
      }

      const selectedText = doc
        .textBetween(selection.from, selection.to, " ", " ")
        .trim();
      if (!selectedText) {
        dismissSelectionBubble();
        return;
      }

      let leftEdge = 0;
      let rightEdge = 0;
      let hasRect = false;

      const domSel = window.getSelection();
      if (domSel && domSel.rangeCount > 0 && !domSel.isCollapsed) {
        const range = domSel.getRangeAt(0);
        const container = surfaceRef.current;
        if (container && container.contains(range.commonAncestorContainer)) {
          const rect = range.getBoundingClientRect();
          if (rect.width > 0 || rect.height > 0) {
            leftEdge = rect.left;
            rightEdge = rect.right;
            hasRect = true;
          }
        }
      }

      if (!hasRect) {
        try {
          const fromCoords = instance.view.coordsAtPos(selection.from);
          const toCoords = instance.view.coordsAtPos(selection.to);
          leftEdge = Math.min(fromCoords.left, toCoords.left);
          rightEdge = Math.max(fromCoords.right, toCoords.right);
          hasRect = true;
        } catch {
          hasRect = false;
        }
      }

      if (!hasRect) {
        dismissSelectionBubble();
        return;
      }

      const scrollEl =
        surfaceRef.current?.closest("#main-content") ??
        toolbarRef.current?.closest("#main-content");
      const scrollRect = scrollEl?.getBoundingClientRect();
      const rawCenter = scrollRect
        ? scrollRect.left + scrollRect.width / 2
        : (leftEdge + rightEdge) / 2;

      const estimatedHalfWidth =
        Math.min(
          bubbleRef.current?.offsetWidth || 320,
          Math.max(180, window.innerWidth - 24)
        ) / 2;
      const minCenter = 12 + estimatedHalfWidth;
      const maxCenter = Math.max(
        minCenter,
        window.innerWidth - 12 - estimatedHalfWidth
      );
      const clampedLeft = Math.min(maxCenter, Math.max(minCenter, rawCenter));

      const vv = window.visualViewport;
      const keyboardInset = vv
        ? Math.max(0, window.innerHeight - (vv.offsetTop + vv.height))
        : 0;
      const bottom = Math.round(keyboardInset + 12);
      setSelectionBubble({
        left: clampedLeft,
        bottom,
      });
    },
    [dismissSelectionBubble]
  );

  const syncSelectionBubbleRef = useRef(syncSelectionBubble);
  syncSelectionBubbleRef.current = syncSelectionBubble;

  useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

  // Observe whether the formatting toolbar has pinned at the top of #main-content
  useEffect(() => {
    const sentinel = toolbarSentinelRef.current;
    if (!sentinel || typeof IntersectionObserver === "undefined") return;
    const scrollRoot = sentinel.closest("#main-content");
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        const rootTop = entry.rootBounds?.top ?? 0;
        setToolbarStuck(
          !entry.isIntersecting && entry.boundingClientRect.top <= rootTop + 1
        );
      },
      {
        root: scrollRoot,
        threshold: 0,
      }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, []);

  // Keep floating selection menu responsive during drag, scroll, resize, and Escape
  useEffect(() => {
    const surface = surfaceRef.current;
    const scrollRoot = surface?.closest("#main-content") ?? null;
    let scrollRaf = 0;

    const handleSurfacePointerDown = () => {
      pointerSelectingRef.current = true;
      setSelectionBubble(null);
      setBubbleColorOpen(false);
      setBubbleLinkOpen(false);
      setBubbleAiOpen(false);
    };

    const handleWindowPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (bubbleRef.current?.contains(target)) return;
      if (surface?.contains(target)) return;
      dismissSelectionBubble();
    };

    const handleWindowPointerUp = () => {
      if (!pointerSelectingRef.current) return;
      pointerSelectingRef.current = false;
      requestAnimationFrame(() => {
        syncSelectionBubbleRef.current();
      });
    };

    const handleWindowPointerCancel = () => {
      pointerSelectingRef.current = false;
    };

    const handleViewportUpdate = () => {
      if (
        !selectionBubbleRef.current &&
        (editorRef.current?.state.selection.empty ?? true)
      ) {
        return;
      }
      if (scrollRaf !== 0) return;
      scrollRaf = requestAnimationFrame(() => {
        scrollRaf = 0;
        syncSelectionBubbleRef.current();
      });
    };

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (bubbleColorOpen || bubbleLinkOpen || bubbleAiOpen) {
        e.preventDefault();
        setBubbleColorOpen(false);
        setBubbleLinkOpen(false);
        setBubbleAiOpen(false);
        return;
      }
      if (selectionBubbleRef.current) {
        e.preventDefault();
        dismissSelectionBubble();
      }
    };

    surface?.addEventListener("pointerdown", handleSurfacePointerDown, {
      passive: true,
    });
    window.addEventListener("pointerdown", handleWindowPointerDown, {
      passive: true,
    });
    window.addEventListener("pointerup", handleWindowPointerUp, {
      passive: true,
    });
    window.addEventListener("pointercancel", handleWindowPointerCancel, {
      passive: true,
    });
    window.addEventListener("blur", handleWindowPointerCancel);
    window.addEventListener("resize", handleViewportUpdate, { passive: true });
    window.visualViewport?.addEventListener("resize", handleViewportUpdate);
    window.visualViewport?.addEventListener("scroll", handleViewportUpdate);
    scrollRoot?.addEventListener("scroll", handleViewportUpdate, {
      passive: true,
    });
    window.addEventListener("keydown", handleEscape);

    return () => {
      if (scrollRaf !== 0) {
        cancelAnimationFrame(scrollRaf);
      }
      surface?.removeEventListener("pointerdown", handleSurfacePointerDown);
      window.removeEventListener("pointerdown", handleWindowPointerDown);
      window.removeEventListener("pointerup", handleWindowPointerUp);
      window.removeEventListener("pointercancel", handleWindowPointerCancel);
      window.removeEventListener("blur", handleWindowPointerCancel);
      window.removeEventListener("resize", handleViewportUpdate);
      window.visualViewport?.removeEventListener("resize", handleViewportUpdate);
      window.visualViewport?.removeEventListener("scroll", handleViewportUpdate);
      scrollRoot?.removeEventListener("scroll", handleViewportUpdate);
      window.removeEventListener("keydown", handleEscape);
    };
  }, [bubbleAiOpen, bubbleColorOpen, bubbleLinkOpen, dismissSelectionBubble]);

  const bubbleVisible = Boolean(selectionBubble);

  // Re-clamp horizontal bounds after opening/closing compact bubble sub-panels
  useEffect(() => {
    if (!bubbleVisible || !bubbleRef.current) return;
    const raf = requestAnimationFrame(() => {
      const el = bubbleRef.current;
      if (!el) return;
      const half = Math.min(el.offsetWidth, Math.max(180, window.innerWidth - 24)) / 2;
      const minCenter = 12 + half;
      const maxCenter = Math.max(minCenter, window.innerWidth - 12 - half);
      setSelectionBubble((prev) => {
        if (!prev) return prev;
        const clamped = Math.min(maxCenter, Math.max(minCenter, prev.left));
        return Math.abs(clamped - prev.left) < 0.5
          ? prev
          : { ...prev, left: clamped };
      });
    });
    return () => cancelAnimationFrame(raf);
  }, [bubbleVisible, bubbleAiOpen, bubbleColorOpen, bubbleLinkOpen]);

  useEffect(() => {
    return () => {
      if (typingRevTimerRef.current !== null) {
        window.clearTimeout(typingRevTimerRef.current);
        typingRevTimerRef.current = null;
      }
      if (selectionRevRafRef.current !== 0) {
        cancelAnimationFrame(selectionRevRafRef.current);
        selectionRevRafRef.current = 0;
      }
      if (pendingSyncTimerRef.current !== null) {
        flushMarkdownNow();
      }
    };
  }, [flushMarkdownNow]);

  // Sync find query & active index into ProseMirror decoration plugin
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const effectiveQuery = findOpen ? findQuery : "";
    const tr = editor.state.tr.setMeta(findReplacePluginKey, {
      query: effectiveQuery,
      activeIndex: activeMatchIdx,
    });
    editor.view.dispatch(tr);
    const pluginState = findReplacePluginKey.getState(editor.state);
    if (pluginState) {
      onFindMetricsRef.current(pluginState.matches.length, pluginState.activeIndex);
    }
  }, [editor, findOpen, findQuery, activeMatchIdx]);

  // Close small toolbar popovers on outside click or Escape
  useEffect(() => {
    if (!colorMenuOpen && !insertMenuOpen && !aiMenuOpen && !linkMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (
        colorMenuOpen &&
        colorMenuRef.current &&
        !colorMenuRef.current.contains(e.target as Node) &&
        !colorTriggerRef.current?.contains(e.target as Node)
      ) {
        setColorMenuOpen(false);
      }
      if (
        insertMenuOpen &&
        insertMenuRef.current &&
        !insertMenuRef.current.contains(e.target as Node) &&
        !insertTriggerRef.current?.contains(e.target as Node)
      ) {
        setInsertMenuOpen(false);
      }
      if (
        aiMenuOpen &&
        aiMenuRef.current &&
        !aiMenuRef.current.contains(e.target as Node) &&
        !aiTriggerRef.current?.contains(e.target as Node)
      ) {
        setAiMenuOpen(false);
      }
      if (
        linkMenuOpen &&
        linkMenuRef.current &&
        !linkMenuRef.current.contains(e.target as Node) &&
        !linkTriggerRef.current?.contains(e.target as Node)
      ) {
        setLinkMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (colorMenuOpen) {
          setColorMenuOpen(false);
          colorTriggerRef.current?.focus();
        } else if (insertMenuOpen) {
          setInsertMenuOpen(false);
          insertTriggerRef.current?.focus();
        } else if (aiMenuOpen) {
          setAiMenuOpen(false);
          aiTriggerRef.current?.focus();
        } else if (linkMenuOpen) {
          setLinkMenuOpen(false);
          linkTriggerRef.current?.focus();
        }
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [colorMenuOpen, insertMenuOpen, aiMenuOpen, linkMenuOpen]);

  const scrollRangeIntoView = useCallback(
    (from: number, _to: number) => {
      void _to;
      if (!editor || editor.isDestroyed) return;
      try {
        const coords = editor.view.coordsAtPos(from);
        const scroller = surfaceRef.current?.closest("#main-content") as HTMLElement | null;
        if (!scroller) return;
        const scrollerRect = scroller.getBoundingClientRect();
        const targetOffset = coords.top - scrollerRect.top + scroller.scrollTop - scrollerRect.height * 0.35;
        const reduced =
          typeof window !== "undefined" &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        scroller.scrollTo({
          top: Math.max(0, targetOffset),
          behavior: reduced ? "auto" : "smooth",
        });
      } catch {
        // Ignore out-of-range coordinate queries
      }
    },
    [editor]
  );

  useImperativeHandle(
    ref,
    () => ({
      insertImage: (url: string, alt: string) => {
        if (!editor || editor.isDestroyed) return;
        editor
          .chain()
          .focus()
          .setImage({ src: url, alt: alt || "image" })
          .run();
      },
      insertFileLink: (label: string, url: string) => {
        if (!editor || editor.isDestroyed) return;
        const linkNode = {
          type: "text",
          text: label,
          marks: [{ type: "link", attrs: { href: url } }],
        };
        if (editor.isActive("codeBlock")) {
          const afterPos = editor.state.selection.$from.after();
          editor
            .chain()
            .focus()
            .insertContentAt(afterPos, {
              type: "paragraph",
              content: [linkNode],
            })
            .run();
          return;
        }
        editor
          .chain()
          .focus()
          .insertContent(linkNode)
          .insertContent(" ")
          .run();
      },
      setMarkdown: (markdown: string) => {
        if (pendingSyncTimerRef.current !== null) {
          window.clearTimeout(pendingSyncTimerRef.current);
          pendingSyncTimerRef.current = null;
        }
        lastEmittedMarkdownRef.current = markdown;
        if (!editor || editor.isDestroyed) return;
        editor.commands.setContent(markdownToTiptapHtml(markdown), {
          emitUpdate: false,
        });
      },
      flushMarkdown: () => flushMarkdownNow(editor),
      scrollToHeading: (index: number) => {
        const container = surfaceRef.current;
        if (!container) return;
        const headings = container.querySelectorAll("h1, h2, h3");
        const target = headings[index] as HTMLElement | undefined;
        if (target) {
          const reduced =
            typeof window !== "undefined" &&
            window.matchMedia("(prefers-reduced-motion: reduce)").matches;
          target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
        }
      },
      jumpToMatch: (index: number) => {
        if (!editor || editor.isDestroyed) return;
        const pluginState = findReplacePluginKey.getState(editor.state);
        const matches = pluginState?.matches ?? [];
        if (matches.length === 0) return;
        const normalized = ((index % matches.length) + matches.length) % matches.length;
        const hit = matches[normalized];
        const tr = editor.state.tr.setMeta(findReplacePluginKey, {
          query: findQuery,
          activeIndex: normalized,
        });
        editor.view.dispatch(tr);
        onFindMetricsRef.current(matches.length, normalized);
        if (hit) {
          scrollRangeIntoView(hit.from, hit.to);
        }
      },
      replaceCurrentMatch: (replacement: string) => {
        if (!editor || editor.isDestroyed) return;
        const pluginState = findReplacePluginKey.getState(editor.state);
        const matches = pluginState?.matches ?? [];
        if (matches.length === 0) return;
        const normalized =
          ((pluginState!.activeIndex % matches.length) + matches.length) %
          matches.length;
        const hit = matches[normalized];
        if (!hit) return;
        const tr = editor.state.tr;
        if (replacement) {
          tr.insertText(replacement, hit.from, hit.to);
        } else {
          tr.delete(hit.from, hit.to);
        }
        editor.view.dispatch(tr);
      },
      replaceAllMatches: (replacement: string) => {
        if (!editor || editor.isDestroyed) return;
        const pluginState = findReplacePluginKey.getState(editor.state);
        const matches = pluginState?.matches ?? [];
        if (matches.length === 0) return;
        const tr = editor.state.tr;
        for (let i = matches.length - 1; i >= 0; i -= 1) {
          const hit = matches[i];
          if (replacement) {
            tr.insertText(replacement, hit.from, hit.to);
          } else {
            tr.delete(hit.from, hit.to);
          }
        }
        editor.view.dispatch(tr);
      },
      focus: () => {
        editor?.commands.focus();
      },
    }),
    [editor, findQuery, flushMarkdownNow, scrollRangeIntoView]
  );

  function insertWikiCandidate(cand: NoteItem) {
    if (!editor || !wikiTrigger) return;
    editor
      .chain()
      .focus()
      .deleteRange({ from: wikiTrigger.from, to: wikiTrigger.to })
      .insertWikiLink(cand.title)
      .insertContent(" ")
      .run();
    setWikiTrigger(null);
  }

  function handleApplyBlockStyle(value: string) {
    if (!editor) return;
    const chain = editor.chain().focus();
    if (value === "h1") chain.setHeading({ level: 1 }).run();
    else if (value === "h2") chain.setHeading({ level: 2 }).run();
    else if (value === "h3") chain.setHeading({ level: 3 }).run();
    else chain.setParagraph().run();
  }

  function handleOpenLinkPopover() {
    if (!editor) return;
    const existingHref = String(editor.getAttributes("link").href || "");
    setLinkUrlInput(existingHref);
    setInsertMenuOpen(false);
    setColorMenuOpen(false);
    setLinkMenuOpen(true);
  }

  function handleConfirmLink(e: React.FormEvent) {
    e.preventDefault();
    if (!editor) return;
    const clean = linkUrlInput.trim();
    if (!clean) {
      editor.chain().focus().unsetLink().run();
      setLinkMenuOpen(false);
      return;
    }
    const safe = sanitizeLinkHref(clean) ?? (clean.startsWith("/") ? clean : null);
    if (!safe) return;
    editor.chain().focus().extendMarkRange("link").setLink({ href: safe }).run();
    setLinkMenuOpen(false);
  }

  function handleSurfaceClickCapture(e: React.MouseEvent<HTMLDivElement>) {
    const targetEl = e.target as HTMLElement | null;
    if (!targetEl) return;

    const wikiSpan = targetEl.closest("[data-wiki-link]") as HTMLElement | null;
    if (wikiSpan) {
      e.preventDefault();
      e.stopPropagation();
      const targetTitle = wikiSpan.getAttribute("data-target") || "";
      if (targetTitle.trim()) {
        onOpenWikiLink(targetTitle.trim());
      }
      return;
    }

    const anchor = targetEl.closest("a[href]") as HTMLAnchorElement | null;
    if (anchor) {
      const href = anchor.getAttribute("href") || "";
      if (!href) return;
      e.preventDefault();
      if (href.startsWith("/api/attachments/")) {
        e.stopPropagation();
        onOpenAttachmentUrl(href, anchor.textContent || "attachment");
        return;
      }
      if (e.ctrlKey || e.metaKey) {
        e.stopPropagation();
        void openExternalUrl(href);
      }
    }
  }

  const handleApplyBubbleHeading = (level: 1 | 2 | 3) => {
    if (!editor || editor.isDestroyed) return;
    editor.chain().focus().toggleHeading({ level }).run();
    requestAnimationFrame(() => syncSelectionBubbleRef.current(editor));
  };

  const handleOpenBubbleLink = () => {
    if (!editor || editor.isDestroyed) return;
    const existing = editor.getAttributes("link").href as string | undefined;
    setBubbleLinkInput(existing ?? "https://");
    setBubbleLinkOpen((v) => !v);
    setBubbleColorOpen(false);
    setBubbleAiOpen(false);
  };

  const handleConfirmBubbleLink = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editor || editor.isDestroyed) return;
    const raw = bubbleLinkInput.trim();
    if (!raw || raw === "https://") {
      editor.chain().focus().unsetLink().run();
      setBubbleLinkOpen(false);
      return;
    }
    const normalized = sanitizeLinkHref(raw);
    if (normalized) {
      editor.chain().focus().setLink({ href: normalized }).run();
    }
    setBubbleLinkOpen(false);
    requestAnimationFrame(() => syncSelectionBubbleRef.current(editor));
  };

  const blockStyle = getActiveBlockStyle(editor);

  return (
    <div className="flex flex-col">
      <div ref={toolbarSentinelRef} aria-hidden="true" className="h-px w-full" />
      {/* Unified sticky stack: formatting ribbon + optional Find bar + optional Table bar */}
      <div
        ref={toolbarRef}
        data-stuck={toolbarStuck ? "true" : "false"}
        className={`no-print sticky top-0 z-30 mb-3 flex flex-col transition-shadow duration-150 ${
          toolbarStuck ? "-mx-1 px-1" : ""
        }`}
        style={{
          backgroundColor: "var(--bg-canvas)",
          boxShadow: toolbarStuck
            ? "0 8px 18px -14px rgba(0, 0, 0, 0.55)"
            : undefined,
        }}
      >
      <div
        role="toolbar"
        aria-label="Document formatting toolbar"
        data-stuck={toolbarStuck ? "true" : "false"}
        className="relative flex items-center justify-between gap-2 border-y py-1.5"
        style={{
          borderColor: "var(--border-subtle)",
        }}
      >
        <div className="flex min-w-0 flex-1 flex-nowrap items-center gap-0.5 overflow-x-auto pb-0.5 sm:pb-0">
          <select
            id="editor-paragraph-style-select"
            name="paragraphStyle"
            aria-label="Paragraph style"
            value={blockStyle}
            onChange={(e) => handleApplyBlockStyle(e.target.value)}
            className="mr-1 min-h-[34px] shrink-0 cursor-pointer rounded border px-2 text-[12.5px] font-semibold text-[var(--text-primary)]"
            style={{
              borderColor: "var(--border-subtle)",
              backgroundColor: "var(--bg-chrome)",
            }}
          >
            <option value="paragraph">Normal</option>
            <option value="h1">Heading 1</option>
            <option value="h2">Heading 2</option>
            <option value="h3">Heading 3</option>
          </select>

          <button
            type="button"
            aria-label="Bold (Ctrl+B)"
            title="Bold (Ctrl+B)"
            aria-pressed={editor?.isActive("bold") ?? false}
            onClick={() => editor?.chain().focus().toggleBold().run()}
            className="ui-press ui-ripple-host min-h-[34px] min-w-[32px] shrink-0 rounded px-1.5 text-[13px] font-bold hover:bg-[var(--surface-hover)]"
            style={{
              backgroundColor: editor?.isActive("bold")
                ? "var(--surface-selected)"
                : "transparent",
              color: editor?.isActive("bold")
                ? "var(--accent)"
                : "var(--text-primary)",
            }}
          >
            B
          </button>

          <button
            type="button"
            aria-label="Italic (Ctrl+I)"
            title="Italic (Ctrl+I)"
            aria-pressed={editor?.isActive("italic") ?? false}
            onClick={() => editor?.chain().focus().toggleItalic().run()}
            className="ui-press ui-ripple-host min-h-[34px] min-w-[32px] shrink-0 rounded px-1.5 font-serif text-[13.5px] italic hover:bg-[var(--surface-hover)]"
            style={{
              backgroundColor: editor?.isActive("italic")
                ? "var(--surface-selected)"
                : "transparent",
              color: editor?.isActive("italic")
                ? "var(--accent)"
                : "var(--text-primary)",
            }}
          >
            I
          </button>

          <button
            type="button"
            aria-label="Underline (Ctrl+U)"
            title="Underline (Ctrl+U)"
            aria-pressed={editor?.isActive("underline") ?? false}
            onClick={() => editor?.chain().focus().toggleUnderline().run()}
            className="ui-press ui-ripple-host flex min-h-[34px] min-w-[32px] shrink-0 items-center justify-center rounded px-1.5 hover:bg-[var(--surface-hover)]"
            style={{
              backgroundColor: editor?.isActive("underline")
                ? "var(--surface-selected)"
                : "transparent",
              color: editor?.isActive("underline")
                ? "var(--accent)"
                : "var(--text-primary)",
            }}
          >
            <UnderlineGlyph size={14} />
          </button>

          <button
            type="button"
            aria-label="Highlight"
            title="Highlight"
            aria-pressed={editor?.isActive("highlight") ?? false}
            onClick={() => editor?.chain().focus().toggleHighlight().run()}
            className="ui-press ui-ripple-host flex min-h-[34px] min-w-[32px] shrink-0 items-center justify-center rounded px-1.5 hover:bg-[var(--surface-hover)]"
            style={{
              backgroundColor: editor?.isActive("highlight")
                ? "var(--surface-selected)"
                : "transparent",
              color: editor?.isActive("highlight")
                ? "var(--accent)"
                : "var(--text-primary)",
            }}
          >
            <HighlightGlyph size={14} />
          </button>

          <button
            ref={colorTriggerRef}
            type="button"
            aria-expanded={colorMenuOpen}
            aria-haspopup="menu"
            aria-label="Ink color"
            title="Ink color"
            onClick={() => {
              setColorMenuOpen((v) => !v);
              setInsertMenuOpen(false);
              setAiMenuOpen(false);
              setLinkMenuOpen(false);
            }}
            className="ui-press ui-ripple-host flex min-h-[34px] min-w-[32px] shrink-0 items-center justify-center rounded px-1.5 hover:bg-[var(--surface-hover)]"
            style={{
              backgroundColor: colorMenuOpen
                ? "var(--surface-selected)"
                : "transparent",
              color: colorMenuOpen ? "var(--accent)" : "var(--text-primary)",
            }}
          >
            <TextColorGlyph size={14} />
          </button>

          <span
            aria-hidden="true"
            className="mx-1 h-4 w-px shrink-0"
            style={{ backgroundColor: "var(--border-subtle)" }}
          />

          <button
            type="button"
            aria-label="Bullet list"
            title="Bullet list"
            aria-pressed={editor?.isActive("bulletList") ?? false}
            onClick={() => editor?.chain().focus().toggleBulletList().run()}
            className="ui-press ui-ripple-host flex min-h-[34px] min-w-[32px] shrink-0 items-center justify-center rounded px-1.5 hover:bg-[var(--surface-hover)]"
            style={{
              backgroundColor: editor?.isActive("bulletList")
                ? "var(--surface-selected)"
                : "transparent",
              color: editor?.isActive("bulletList")
                ? "var(--accent)"
                : "var(--text-primary)",
            }}
          >
            <BulletListGlyph size={14} />
          </button>

          <button
            type="button"
            aria-label="Numbered list"
            title="Numbered list"
            aria-pressed={editor?.isActive("orderedList") ?? false}
            onClick={() => editor?.chain().focus().toggleOrderedList().run()}
            className="ui-press ui-ripple-host flex min-h-[34px] min-w-[32px] shrink-0 items-center justify-center rounded px-1.5 hover:bg-[var(--surface-hover)]"
            style={{
              backgroundColor: editor?.isActive("orderedList")
                ? "var(--surface-selected)"
                : "transparent",
              color: editor?.isActive("orderedList")
                ? "var(--accent)"
                : "var(--text-primary)",
            }}
          >
            <OrderedListGlyph size={14} />
          </button>

          <button
            type="button"
            aria-label="Checklist"
            title="Checklist"
            aria-pressed={editor?.isActive("taskList") ?? false}
            onClick={() => editor?.chain().focus().toggleTaskList().run()}
            className="ui-press ui-ripple-host flex min-h-[34px] min-w-[32px] shrink-0 items-center justify-center rounded px-1.5 hover:bg-[var(--surface-hover)]"
            style={{
              backgroundColor: editor?.isActive("taskList")
                ? "var(--surface-selected)"
                : "transparent",
              color: editor?.isActive("taskList")
                ? "var(--accent)"
                : "var(--text-primary)",
            }}
          >
            <ChecklistGlyph size={14} />
          </button>

          <span
            aria-hidden="true"
            className="mx-1 h-4 w-px shrink-0"
            style={{ backgroundColor: "var(--border-subtle)" }}
          />

          <button
            ref={insertTriggerRef}
            type="button"
            aria-expanded={insertMenuOpen}
            aria-haspopup="menu"
            aria-label="Insert block, code, or link"
            title="Insert quote, code, or link"
            onClick={() => {
              setInsertMenuOpen((v) => !v);
              setAiMenuOpen(false);
              setColorMenuOpen(false);
              setLinkMenuOpen(false);
            }}
            className="ui-press ui-ripple-host flex min-h-[34px] shrink-0 items-center gap-1 rounded px-2 text-[12.5px] font-medium hover:bg-[var(--surface-hover)]"
            style={{
              backgroundColor:
                insertMenuOpen ||
                linkMenuOpen ||
                editor?.isActive("blockquote") ||
                editor?.isActive("code") ||
                editor?.isActive("codeBlock") ||
                editor?.isActive("link")
                  ? "var(--surface-selected)"
                  : "transparent",
              color:
                insertMenuOpen ||
                linkMenuOpen ||
                editor?.isActive("blockquote") ||
                editor?.isActive("code") ||
                editor?.isActive("codeBlock") ||
                editor?.isActive("link")
                  ? "var(--accent)"
                  : "var(--text-primary)",
            }}
          >
            <PlusGlyph size={13} />
            <span>Insert</span>
            <ChevronDownGlyph
              size={12}
              className={`transition-transform duration-150 ${
                insertMenuOpen ? "rotate-180" : ""
              }`}
            />
          </button>

          {editorPrefs.aiEnabled && (
            <button
              ref={aiTriggerRef}
              type="button"
              aria-expanded={aiMenuOpen}
              aria-haspopup="menu"
              aria-label="AI study assistant"
              title="AI study assistant (/ai)"
              onClick={() => {
                setAiMenuOpen((v) => !v);
                setInsertMenuOpen(false);
                setColorMenuOpen(false);
                setLinkMenuOpen(false);
              }}
              className="ui-press ui-ripple-host flex min-h-[34px] shrink-0 items-center gap-1 rounded border px-2 text-[12.5px] font-semibold hover:bg-[var(--surface-hover)]"
              style={{
                borderColor: aiMenuOpen ? "var(--accent)" : "var(--border-subtle)",
                backgroundColor: aiMenuOpen
                  ? "var(--surface-selected)"
                  : "transparent",
                color: aiMenuOpen ? "var(--accent)" : "var(--text-primary)",
              }}
            >
              <span>AI</span>
              <ChevronDownGlyph
                size={12}
                className={`transition-transform duration-150 ${
                  aiMenuOpen ? "rotate-180" : ""
                }`}
              />
            </button>
          )}
        </div>

        {(utilityControls || toolbarStuck) && (
          <div className="flex shrink-0 items-center gap-1">
            {toolbarStuck && saveState && (
              <span
                aria-hidden="true"
                className="hidden px-1.5 text-[11px] font-medium sm:inline"
                style={{
                  color:
                    saveState === "error"
                      ? "var(--danger)"
                      : "var(--text-secondary)",
                }}
              >
                {saveState === "saving" && "Saving..."}
                {saveState === "unsaved" && "Unsaved"}
                {saveState === "saved" && "Saved"}
                {saveState === "error" && "Error"}
              </span>
            )}
            {utilityControls}
            {toolbarStuck && (
              <button
                type="button"
                aria-label="Scroll to top"
                title="Back to top"
                onClick={() => {
                  if (onScrollToTop) {
                    onScrollToTop();
                  } else {
                    const scroller =
                      toolbarRef.current?.closest("#main-content");
                    scroller?.scrollTo({ top: 0, behavior: "smooth" });
                  }
                }}
                className="ui-press ui-ripple-host flex min-h-[34px] min-w-[32px] items-center justify-center rounded px-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 14 14"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M7 11.5V3M7 3L3.5 6.5M7 3L10.5 6.5"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            )}
          </div>
        )}

        {aiMenuOpen && editorPrefs.aiEnabled && (
          <div
            ref={aiMenuRef}
            role="menu"
            aria-label="AI study actions"
            className="surface-pop absolute right-0 top-full z-40 mt-1 w-64 max-w-[calc(100%-8px)] rounded-lg border p-1.5 shadow-xl"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setAiMenuOpen(false);
                const hasSelection = Boolean(
                  editor && !editor.isDestroyed && !editor.state.selection.empty
                );
                openAiAskPanel(hasSelection);
              }}
              className="flex min-h-[42px] w-full flex-col items-start justify-center rounded px-2.5 py-1.5 text-left hover:bg-[var(--surface-hover)]"
              style={{ backgroundColor: "var(--surface-selected)" }}
            >
              <span className="flex w-full items-center justify-between gap-2">
                <span
                  className="text-[12.5px] font-semibold"
                  style={{ color: "var(--accent)" }}
                >
                  Ask AI...
                </span>
                <span className="font-mono text-[10.5px] text-[var(--text-secondary)]">
                  /ai
                </span>
              </span>
              <span className="text-[11px] text-[var(--text-secondary)]">
                Write any prompt using this note
              </span>
            </button>
            <div
              className="my-1 border-t"
              style={{ borderColor: "var(--border-subtle)" }}
            />
            {AI_ACTIONS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="menuitem"
                onClick={() => {
                  setAiMenuOpen(false);
                  const hasSelection = Boolean(
                    editor && !editor.isDestroyed && !editor.state.selection.empty
                  );
                  void triggerAiStudy(item.id, hasSelection);
                }}
                className="flex min-h-[40px] w-full flex-col items-start justify-center rounded px-2.5 py-1.5 text-left hover:bg-[var(--surface-hover)]"
              >
                <span className="flex w-full items-center justify-between gap-2">
                  <span className="text-[12.5px] font-semibold text-[var(--text-primary)]">
                    {item.label}
                  </span>
                </span>
                <span className="text-[11px] text-[var(--text-secondary)]">
                  {item.description}
                </span>
              </button>
            ))}
            <div
              className="mt-1 space-y-0.5 border-t px-2.5 pt-1.5 pb-1 text-[11px] text-[var(--text-secondary)]"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <div>
                {editorPrefs.aiModel
                  ? `Model: ${editorPrefs.aiModel}`
                  : "Select model in Settings > AI Study"}
              </div>
              {styleProfile.analyzedCount > 0 && (
                <div>
                  Style learned from {styleProfile.analyzedCount}{" "}
                  {styleProfile.analyzedCount === 1 ? "note" : "notes"}
                </div>
              )}
            </div>
          </div>
        )}

        {insertMenuOpen && (
          <div
            ref={insertMenuRef}
            role="menu"
            aria-label="Insert block or inline element"
            className="surface-pop smooth-scroll-pane absolute right-0 top-full z-40 mt-1 max-h-[70vh] w-56 max-w-[calc(100%-8px)] overflow-y-auto rounded-lg border p-1.5 shadow-xl"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => executeSlashCommand("table")}
              className="flex min-h-[36px] w-full items-center justify-between gap-2 rounded px-2.5 text-left text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
            >
              <span className="flex items-center gap-2">
                <TableGlyph size={14} className="shrink-0 text-[var(--accent)]" />
                <span>Table (3x3)</span>
              </span>
              <span className="font-mono text-[10.5px] text-[var(--text-secondary)]">
                /table
              </span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => executeSlashCommand("note")}
              className="flex min-h-[36px] w-full items-center justify-between gap-2 rounded px-2.5 text-left text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
            >
              <span className="flex items-center gap-2">
                <CalloutGlyph size={14} className="shrink-0 text-[var(--ink-blue)]" />
                <span>Callout: Note</span>
              </span>
              <span className="font-mono text-[10.5px] text-[var(--text-secondary)]">
                /note
              </span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => executeSlashCommand("tip")}
              className="flex min-h-[36px] w-full items-center justify-between gap-2 rounded px-2.5 text-left text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
            >
              <span className="flex items-center gap-2">
                <CalloutGlyph size={14} className="shrink-0 text-[var(--ink-green)]" />
                <span>Callout: Tip</span>
              </span>
              <span className="font-mono text-[10.5px] text-[var(--text-secondary)]">
                /tip
              </span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => executeSlashCommand("warning")}
              className="flex min-h-[36px] w-full items-center justify-between gap-2 rounded px-2.5 text-left text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
            >
              <span className="flex items-center gap-2">
                <CalloutGlyph size={14} className="shrink-0 text-[var(--ink-amber)]" />
                <span>Callout: Warning</span>
              </span>
              <span className="font-mono text-[10.5px] text-[var(--text-secondary)]">
                /warn
              </span>
            </button>

            <div
              className="my-1 border-t"
              style={{ borderColor: "var(--border-subtle)" }}
            />

            <button
              type="button"
              role="menuitem"
              onClick={() => executeSlashCommand("math-block")}
              className="flex min-h-[36px] w-full items-center justify-between gap-2 rounded px-2.5 text-left text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
            >
              <span className="flex items-center gap-2">
                <MathGlyph size={14} className="shrink-0 text-[var(--accent)]" />
                <span>Math Block</span>
              </span>
              <span className="font-mono text-[10.5px] text-[var(--text-secondary)]">
                $$
              </span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => executeSlashCommand("math-inline")}
              className="flex min-h-[36px] w-full items-center justify-between gap-2 rounded px-2.5 text-left text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
            >
              <span className="flex items-center gap-2">
                <MathGlyph size={14} className="shrink-0 text-[var(--accent)]" />
                <span>Inline Math</span>
              </span>
              <span className="font-mono text-[10.5px] text-[var(--text-secondary)]">
                $x$
              </span>
            </button>

            <div
              className="my-1 border-t"
              style={{ borderColor: "var(--border-subtle)" }}
            />

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                editor?.chain().focus().toggleBlockquote().run();
                setInsertMenuOpen(false);
              }}
              className="flex min-h-[36px] w-full items-center justify-between gap-2 rounded px-2.5 text-left text-[12.5px] font-medium hover:bg-[var(--surface-hover)]"
              style={{
                color: editor?.isActive("blockquote")
                  ? "var(--accent)"
                  : "var(--text-primary)",
              }}
            >
              <span className="flex items-center gap-2">
                <QuoteGlyph size={14} className="shrink-0 text-[var(--accent)]" />
                <span>Quote block</span>
              </span>
              {editor?.isActive("blockquote") && (
                <span className="text-[11px] font-semibold">On</span>
              )}
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                editor?.chain().focus().toggleCode().run();
                setInsertMenuOpen(false);
              }}
              className="flex min-h-[36px] w-full items-center justify-between gap-2 rounded px-2.5 text-left text-[12.5px] font-medium hover:bg-[var(--surface-hover)]"
              style={{
                color: editor?.isActive("code")
                  ? "var(--accent)"
                  : "var(--text-primary)",
              }}
            >
              <span className="flex items-center gap-2">
                <SourceCodeGlyph size={14} className="shrink-0 text-[var(--accent)]" />
                <span>Inline code</span>
              </span>
              {editor?.isActive("code") && (
                <span className="text-[11px] font-semibold">On</span>
              )}
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                editor?.chain().focus().toggleCodeBlock().run();
                setInsertMenuOpen(false);
              }}
              className="flex min-h-[36px] w-full items-center justify-between gap-2 rounded px-2.5 text-left text-[12.5px] font-medium hover:bg-[var(--surface-hover)]"
              style={{
                color: editor?.isActive("codeBlock")
                  ? "var(--accent)"
                  : "var(--text-primary)",
              }}
            >
              <span className="flex items-center gap-2">
                <CodeBlockGlyph size={14} className="shrink-0 text-[var(--accent)]" />
                <span>Code block</span>
              </span>
              {editor?.isActive("codeBlock") && (
                <span className="text-[11px] font-semibold">On</span>
              )}
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => executeSlashCommand("flashcard")}
              className="flex min-h-[36px] w-full items-center justify-between gap-2 rounded px-2.5 text-left text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
            >
              <span className="flex items-center gap-2">
                <FlashcardsGlyph size={14} className="shrink-0 text-[var(--accent)]" />
                <span>Flashcard (Q / A)</span>
              </span>
              <span className="font-mono text-[10.5px] text-[var(--text-secondary)]">
                Q:
              </span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => executeSlashCommand("divider")}
              className="flex min-h-[36px] w-full items-center justify-between gap-2 rounded px-2.5 text-left text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
            >
              <span className="flex items-center gap-2">
                <DividerGlyph size={14} className="shrink-0 text-[var(--accent)]" />
                <span>Divider</span>
              </span>
              <span className="font-mono text-[10.5px] text-[var(--text-secondary)]">
                ---
              </span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={handleOpenLinkPopover}
              className="flex min-h-[36px] w-full items-center justify-between gap-2 rounded px-2.5 text-left text-[12.5px] font-medium hover:bg-[var(--surface-hover)]"
              style={{
                color: editor?.isActive("link")
                  ? "var(--accent)"
                  : "var(--text-primary)",
              }}
            >
              <span className="flex items-center gap-2">
                <LinkGlyph size={14} className="shrink-0 text-[var(--accent)]" />
                <span>{editor?.isActive("link") ? "Edit Link..." : "Insert Link..."}</span>
              </span>
            </button>
          </div>
        )}

        {colorMenuOpen && (
          <div
            ref={colorMenuRef}
            role="menu"
            aria-label="Text colors"
            className="surface-pop absolute left-2 top-full z-40 mt-1 w-48 max-w-[calc(100%-16px)] rounded-lg border p-2 shadow-lg"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <div className="grid grid-cols-2 gap-1">
              {INK_COLORS.map((ink) => (
                <button
                  key={ink.id}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    editor?.chain().focus().setInkColor(ink.id).run();
                    setColorMenuOpen(false);
                  }}
                  className="flex min-h-[36px] items-center gap-2 rounded px-2 text-left text-[12.5px] font-semibold hover:bg-[var(--surface-hover)]"
                  style={{ color: `var(--ink-${ink.id})` }}
                >
                  <span
                    aria-hidden="true"
                    className="h-3 w-3 shrink-0 rounded-[3px]"
                    style={{ backgroundColor: `var(--ink-${ink.id})` }}
                  />
                  <span>{ink.label}</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                editor?.chain().focus().unsetInkColor().run();
                setColorMenuOpen(false);
              }}
              className="mt-1.5 flex min-h-[34px] w-full items-center justify-center rounded border-t pt-1 text-[12.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              Reset Color
            </button>
          </div>
        )}

        {linkMenuOpen && (
          <form
            ref={linkMenuRef}
            onSubmit={handleConfirmLink}
            className="surface-pop absolute right-0 top-full z-40 mt-1 flex w-72 max-w-[calc(100vw-24px)] flex-col gap-2 rounded-lg border p-2.5 shadow-xl"
            style={{
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--border-subtle)",
            }}
          >
            <label
              htmlFor="editor-link-url-input"
              className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-secondary)]"
            >
              Link URL
            </label>
            <input
              id="editor-link-url-input"
              name="linkUrl"
              type="url"
              value={linkUrlInput}
              onChange={(e) => setLinkUrlInput(e.target.value)}
              placeholder="https://example.com"
              autoFocus
              className="min-h-[34px] rounded border px-2.5 text-[12.5px] text-[var(--text-primary)]"
              style={{
                backgroundColor: "var(--bg-canvas)",
                borderColor: "var(--border-control)",
              }}
            />
            <div className="flex items-center justify-between gap-2">
              {editor?.isActive("link") ? (
                <button
                  type="button"
                  onClick={() => {
                    editor.chain().focus().unsetLink().run();
                    setLinkMenuOpen(false);
                  }}
                  className="min-h-[32px] rounded px-2 text-[12px] font-medium hover:bg-[var(--danger-hover-bg)]"
                  style={{ color: "var(--danger)" }}
                >
                  Remove
                </button>
              ) : (
                <span className="text-[11px] text-[var(--text-secondary)]">
                  Tip: type [[ for note links
                </span>
              )}
              <button
                type="submit"
                className="min-h-[32px] rounded px-3 text-[12px] font-semibold"
                style={{
                  backgroundColor: "var(--accent)",
                  color: "var(--accent-fg)",
                }}
              >
                Apply
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Sticky Find & Replace bar slot when scrolled */}
      {findBarSlot && <div className="pt-2">{findBarSlot}</div>}

      {/* Contextual Table Bar (only shown while cursor is inside a table) */}
      {editor?.isActive("table") && (
        <div
          role="toolbar"
          aria-label="Table controls"
          className="mt-2 flex flex-wrap items-center gap-1 rounded-md border px-2 py-1 text-[11.5px] font-medium"
          style={{
            backgroundColor: "var(--bg-chrome)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <span className="mr-1 text-[10.5px] font-semibold uppercase tracking-[0.05em] text-[var(--text-secondary)]">
            Table
          </span>
          <button
            type="button"
            onClick={() => editor.chain().focus().addRowAfter().run()}
            className="min-h-[28px] rounded px-2 text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
          >
            + Row
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().deleteRow().run()}
            className="min-h-[28px] rounded px-2 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          >
            - Row
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().addColumnAfter().run()}
            className="min-h-[28px] rounded px-2 text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
          >
            + Col
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().deleteColumn().run()}
            className="min-h-[28px] rounded px-2 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          >
            - Col
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().toggleHeaderRow().run()}
            className="min-h-[28px] rounded px-2 text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          >
            Header Row
          </button>
          <button
            type="button"
            onClick={() => editor.chain().focus().deleteTable().run()}
            className="ml-auto min-h-[28px] rounded px-2 font-semibold hover:bg-[var(--danger-hover-bg)]"
            style={{ color: "var(--danger)" }}
          >
            Delete Table
          </button>
        </div>
      )}
      </div>

      {/* Floating selection menu (quick access when highlighting text anywhere in long notes) */}
      {selectionBubble && !slashTrigger && !wikiTrigger && (
        <div
          ref={bubbleRef}
          role="toolbar"
          aria-label="Selection formatting toolbar"
          data-testid="selection-floating-toolbar"
          data-placement="bottom"
          className="surface-pop no-print fixed z-50 flex max-w-[calc(100vw-24px)] flex-col gap-1.5 rounded-lg border p-1 shadow-xl"
          style={{
            left: `${selectionBubble.left}px`,
            bottom: `${selectionBubble.bottom}px`,
            transform: "translate3d(-50%, 0, 0)",
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--border-control)",
          }}
        >
          {bubbleColorOpen && (
            <div
              className="flex flex-wrap items-center gap-1 border-b pb-1"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              {INK_COLORS.map((ink) => (
                <button
                  key={ink.id}
                  type="button"
                  aria-label={`Color ${ink.label}`}
                  title={ink.label}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    editor?.chain().focus().setInkColor(ink.id).run();
                    setBubbleColorOpen(false);
                  }}
                  className="flex h-7 w-7 items-center justify-center rounded hover:bg-[var(--surface-hover)]"
                >
                  <span
                    aria-hidden="true"
                    className="h-3.5 w-3.5 rounded-[3px]"
                    style={{ backgroundColor: `var(--ink-${ink.id})` }}
                  />
                </button>
              ))}
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  editor?.chain().focus().unsetInkColor().run();
                  setBubbleColorOpen(false);
                }}
                className="ml-auto h-7 rounded px-2 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
              >
                Reset
              </button>
            </div>
          )}

          {bubbleAiOpen && editorPrefs.aiEnabled && (
            <div
              className="flex flex-wrap items-center gap-1 border-b pb-1"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => openAiAskPanel(true)}
                className="ui-press min-h-[28px] rounded px-2 text-[11.5px] font-semibold hover:bg-[var(--surface-hover)]"
                style={{
                  backgroundColor: "var(--surface-selected)",
                  color: "var(--accent)",
                }}
              >
                Ask AI...
              </button>
              {SELECTION_AI_QUICK_IDS.map((actionId) => {
                const item = AI_ACTION_MAP[actionId];
                return (
                  <button
                    key={item.id}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => void triggerAiStudy(item.id, true)}
                    className="ui-press min-h-[28px] rounded px-2 text-[11.5px] font-semibold hover:bg-[var(--surface-hover)]"
                    style={{ color: "var(--accent)" }}
                  >
                    {item.shortLabel}
                  </button>
                );
              })}
            </div>
          )}

          {bubbleLinkOpen && (
            <form
              onSubmit={handleConfirmBubbleLink}
              className="flex items-center gap-1.5 border-b pb-1"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <input
                id="selection-bubble-link-url-input"
                name="selectionLinkUrl"
                type="url"
                aria-label="Selection link URL"
                value={bubbleLinkInput}
                onChange={(e) => setBubbleLinkInput(e.target.value)}
                placeholder="https://example.com"
                autoFocus
                className="min-h-[30px] w-44 min-w-0 flex-1 rounded border px-2 text-[12px] text-[var(--text-primary)]"
                style={{
                  backgroundColor: "var(--bg-canvas)",
                  borderColor: "var(--border-control)",
                }}
              />
              {editor?.isActive("link") && (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    editor.chain().focus().unsetLink().run();
                    setBubbleLinkOpen(false);
                  }}
                  className="min-h-[30px] rounded px-2 text-[11.5px] font-medium hover:bg-[var(--danger-hover-bg)]"
                  style={{ color: "var(--danger)" }}
                >
                  Unlink
                </button>
              )}
              <button
                type="submit"
                className="min-h-[30px] rounded px-2.5 text-[11.5px] font-semibold"
                style={{
                  backgroundColor: "var(--accent)",
                  color: "var(--accent-fg)",
                }}
              >
                Apply
              </button>
            </form>
          )}

          <div className="flex flex-wrap items-center gap-0.5">
            {([1, 2, 3] as const).map((level) => {
              const active = editor?.isActive("heading", { level }) ?? false;
              return (
                <button
                  key={level}
                  type="button"
                  aria-label={`Heading ${level}`}
                  title={`Heading ${level}`}
                  aria-pressed={active}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleApplyBubbleHeading(level)}
                  className="ui-press min-h-[30px] min-w-[28px] rounded px-1.5 text-[11.5px] font-bold hover:bg-[var(--surface-hover)]"
                  style={{
                    backgroundColor: active
                      ? "var(--surface-selected)"
                      : "transparent",
                    color: active ? "var(--accent)" : "var(--text-primary)",
                  }}
                >
                  H{level}
                </button>
              );
            })}

            <span
              aria-hidden="true"
              className="mx-0.5 h-4 w-px shrink-0"
              style={{ backgroundColor: "var(--border-subtle)" }}
            />

            <button
              type="button"
              aria-label="Selection bold"
              title="Bold (Ctrl+B)"
              aria-pressed={editor?.isActive("bold") ?? false}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => editor?.chain().focus().toggleBold().run()}
              className="ui-press min-h-[30px] min-w-[28px] rounded px-1.5 text-[12.5px] font-bold hover:bg-[var(--surface-hover)]"
              style={{
                backgroundColor: editor?.isActive("bold")
                  ? "var(--surface-selected)"
                  : "transparent",
                color: editor?.isActive("bold")
                  ? "var(--accent)"
                  : "var(--text-primary)",
              }}
            >
              B
            </button>

            <button
              type="button"
              aria-label="Selection italic"
              title="Italic (Ctrl+I)"
              aria-pressed={editor?.isActive("italic") ?? false}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => editor?.chain().focus().toggleItalic().run()}
              className="ui-press min-h-[30px] min-w-[28px] rounded px-1.5 font-serif text-[13px] italic hover:bg-[var(--surface-hover)]"
              style={{
                backgroundColor: editor?.isActive("italic")
                  ? "var(--surface-selected)"
                  : "transparent",
                color: editor?.isActive("italic")
                  ? "var(--accent)"
                  : "var(--text-primary)",
              }}
            >
              I
            </button>

            <button
              type="button"
              aria-label="Selection underline"
              title="Underline (Ctrl+U)"
              aria-pressed={editor?.isActive("underline") ?? false}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => editor?.chain().focus().toggleUnderline().run()}
              className="ui-press flex min-h-[30px] min-w-[28px] items-center justify-center rounded px-1 hover:bg-[var(--surface-hover)]"
              style={{
                backgroundColor: editor?.isActive("underline")
                  ? "var(--surface-selected)"
                  : "transparent",
                color: editor?.isActive("underline")
                  ? "var(--accent)"
                  : "var(--text-primary)",
              }}
            >
              <UnderlineGlyph size={13} />
            </button>

            <button
              type="button"
              aria-label="Selection highlight"
              title="Highlight"
              aria-pressed={editor?.isActive("highlight") ?? false}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => editor?.chain().focus().toggleHighlight().run()}
              className="ui-press flex min-h-[30px] min-w-[28px] items-center justify-center rounded px-1 hover:bg-[var(--surface-hover)]"
              style={{
                backgroundColor: editor?.isActive("highlight")
                  ? "var(--surface-selected)"
                  : "transparent",
                color: editor?.isActive("highlight")
                  ? "var(--accent)"
                  : "var(--text-primary)",
              }}
            >
              <HighlightGlyph size={13} />
            </button>

            <button
              type="button"
              aria-label="Selection text color"
              title="Text color"
              aria-expanded={bubbleColorOpen}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setBubbleColorOpen((v) => !v);
                setBubbleLinkOpen(false);
                setBubbleAiOpen(false);
              }}
              className="ui-press flex min-h-[30px] min-w-[28px] items-center justify-center rounded px-1 hover:bg-[var(--surface-hover)]"
              style={{
                backgroundColor: bubbleColorOpen
                  ? "var(--surface-selected)"
                  : "transparent",
                color: bubbleColorOpen ? "var(--accent)" : "var(--text-primary)",
              }}
            >
              <TextColorGlyph size={13} />
            </button>

            <button
              type="button"
              aria-label="Selection inline code"
              title="Inline code"
              aria-pressed={editor?.isActive("code") ?? false}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => editor?.chain().focus().toggleCode().run()}
              className="ui-press flex min-h-[30px] min-w-[28px] items-center justify-center rounded px-1 hover:bg-[var(--surface-hover)]"
              style={{
                backgroundColor: editor?.isActive("code")
                  ? "var(--surface-selected)"
                  : "transparent",
                color: editor?.isActive("code")
                  ? "var(--accent)"
                  : "var(--text-primary)",
              }}
            >
              <SourceCodeGlyph size={13} />
            </button>

            <button
              type="button"
              aria-label="Selection link"
              title={editor?.isActive("link") ? "Edit link" : "Add link"}
              aria-expanded={bubbleLinkOpen}
              onMouseDown={(e) => e.preventDefault()}
              onClick={handleOpenBubbleLink}
              className="ui-press flex min-h-[30px] min-w-[28px] items-center justify-center rounded px-1 hover:bg-[var(--surface-hover)]"
              style={{
                backgroundColor:
                  bubbleLinkOpen || editor?.isActive("link")
                    ? "var(--surface-selected)"
                    : "transparent",
                color:
                  bubbleLinkOpen || editor?.isActive("link")
                    ? "var(--accent)"
                    : "var(--text-primary)",
              }}
            >
              <LinkGlyph size={13} />
            </button>

            {editorPrefs.aiEnabled && (
              <button
                type="button"
                aria-label="AI study actions"
                title="AI study actions"
                aria-expanded={bubbleAiOpen}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setBubbleAiOpen((v) => !v);
                  setBubbleColorOpen(false);
                  setBubbleLinkOpen(false);
                }}
                className="ui-press min-h-[30px] rounded px-2 text-[11.5px] font-bold hover:bg-[var(--surface-hover)]"
                style={{
                  backgroundColor: bubbleAiOpen
                    ? "var(--surface-selected)"
                    : "transparent",
                  color: bubbleAiOpen ? "var(--accent)" : "var(--text-primary)",
                }}
              >
                AI
              </button>
            )}
          </div>
        </div>
      )}

      {aiPanel && (
        <div
          ref={aiPanelRef}
          role="region"
          aria-label="AI study assistant"
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              if (aiPanel.loading || aiPanel.refining) {
                aiAbortRef.current?.abort();
                setAiPanel((prev) =>
                  prev ? { ...prev, loading: false, refining: false } : null
                );
              } else {
                aiAbortRef.current?.abort();
                setAiPanel(null);
              }
            }
          }}
          className="surface-pop mt-2 rounded-lg border p-3"
          style={{
            backgroundColor: "var(--bg-elevated)",
            borderColor: aiPanel.error ? "var(--danger)" : "var(--accent)",
          }}
        >
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[12px] font-bold uppercase tracking-[0.05em] text-[var(--text-primary)]">
                AI: {AI_ACTION_MAP[aiPanel.action].label}
              </span>
              {styleProfile.analyzedCount > 0 && (
                <span
                  className="rounded border px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]"
                  style={{
                    borderColor: "var(--border-subtle)",
                    backgroundColor: "var(--bg-canvas)",
                  }}
                >
                  Matched to your style ({styleProfile.analyzedCount}{" "}
                  {styleProfile.analyzedCount === 1 ? "note" : "notes"})
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              {(aiPanel.loading || aiPanel.refining) && (
                <button
                  type="button"
                  onClick={() => {
                    aiAbortRef.current?.abort();
                    setAiPanel((prev) =>
                      prev ? { ...prev, loading: false, refining: false } : null
                    );
                  }}
                  className="rounded border px-2 py-0.5 text-[11.5px] font-semibold hover:bg-[var(--danger-hover-bg)]"
                  style={{
                    borderColor: "var(--danger)",
                    color: "var(--danger)",
                  }}
                >
                  Stop
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  aiAbortRef.current?.abort();
                  setAiPanel(null);
                }}
                className="min-h-[26px] rounded px-2 py-0.5 text-[11.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
              >
                Dismiss
              </button>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!aiPanel.promptInput.trim() || aiPanel.loading || aiPanel.refining) return;
              void triggerAiStudy("ask", Boolean(aiPanel.selectionRange), {
                customPrompt: aiPanel.promptInput,
                overrideIncludeRelated: aiPanel.includeRelated,
                preserveCursorPos: aiPanel.cursorPos,
                preserveSelectionRange: aiPanel.selectionRange,
              });
            }}
            className="mb-2 flex items-center gap-1.5"
          >
            <input
              ref={aiPromptInputRef}
              type="text"
              aria-label="Ask AI prompt"
              value={aiPanel.promptInput}
              onChange={(e) =>
                setAiPanel((prev) =>
                  prev ? { ...prev, promptInput: e.target.value } : null
                )
              }
              placeholder={
                aiPanel.selectionRange
                  ? "Ask anything about the selected text..."
                  : "Ask anything about this note..."
              }
              className="min-h-[34px] min-w-0 flex-1 rounded border px-2.5 text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
              style={{
                backgroundColor: "var(--bg-canvas)",
                borderColor: "var(--border-control)",
              }}
            />
            <button
              type="submit"
              disabled={aiPanel.loading || !aiPanel.promptInput.trim()}
              className="ui-press min-h-[34px] shrink-0 rounded px-3 text-[12px] font-semibold disabled:opacity-50"
              style={{
                backgroundColor: "var(--accent)",
                color: "var(--accent-fg)",
              }}
            >
              Run
            </button>
          </form>

          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            {AI_ACTIONS.map((item) => {
              const isActive = aiPanel.action === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={aiPanel.loading || aiPanel.refining}
                  onClick={() =>
                    void triggerAiStudy(item.id, Boolean(aiPanel.selectionRange), {
                      overrideIncludeRelated: aiPanel.includeRelated,
                      preserveCursorPos: aiPanel.cursorPos,
                      preserveSelectionRange: aiPanel.selectionRange,
                    })
                  }
                  className="ui-press min-h-[28px] rounded border px-2.5 text-[11.5px] font-medium hover:bg-[var(--surface-hover)] disabled:opacity-50"
                  style={{
                    borderColor: isActive ? "var(--accent)" : "var(--border-subtle)",
                    backgroundColor: isActive
                      ? "var(--surface-selected)"
                      : "var(--bg-canvas)",
                    color: isActive ? "var(--accent)" : "var(--text-primary)",
                  }}
                >
                  {item.shortLabel}
                </button>
              );
            })}
            {aiPanel.relatedNotes.length > 0 && (
              <button
                type="button"
                aria-pressed={aiPanel.includeRelated}
                onClick={() =>
                  setAiPanel((prev) =>
                    prev ? { ...prev, includeRelated: !prev.includeRelated } : null
                  )
                }
                className="ui-press ml-auto min-h-[28px] max-w-full truncate rounded border px-2.5 text-[11px] font-medium hover:bg-[var(--surface-hover)]"
                style={{
                  borderColor: aiPanel.includeRelated
                    ? "var(--accent)"
                    : "var(--border-subtle)",
                  backgroundColor: aiPanel.includeRelated
                    ? "var(--surface-selected)"
                    : "transparent",
                  color: aiPanel.includeRelated
                    ? "var(--accent)"
                    : "var(--text-secondary)",
                }}
              >
                Related notes ({aiPanel.relatedNotes.length}):{" "}
                {aiPanel.relatedNotes.map((r) => r.title).join(", ")}
              </button>
            )}
          </div>

          {aiPanel.loading || aiPanel.refining ? (
            <p role="status" className="py-2 text-[13px] text-[var(--text-secondary)]">
              {aiPanel.refining ? "Refining" : "Thinking"} with{" "}
              {editorPrefs.aiModel || editorPrefs.aiProvider}...
            </p>
          ) : null}

          {aiPanel.error && (
            <p role="alert" className="py-1 text-[13px]" style={{ color: "var(--danger)" }}>
              {aiPanel.error}
            </p>
          )}

          {!aiPanel.loading && aiPanel.result && (
            <div className="space-y-2.5">
              {aiPanel.showRaw ? (
                <pre
                  className="max-h-64 overflow-y-auto rounded border p-2.5 font-mono text-[12px] whitespace-pre-wrap text-[var(--text-primary)]"
                  style={{
                    borderColor: "var(--border-subtle)",
                    backgroundColor: "var(--bg-canvas)",
                  }}
                >
                  {aiPanel.result}
                </pre>
              ) : (
                <div
                  className={`tiptap-doc max-h-64 overflow-y-auto rounded border px-3.5 py-2.5 text-[13.5px] leading-[1.6] text-[var(--text-primary)] ${fontClass}`}
                  style={{
                    borderColor: "var(--border-subtle)",
                    backgroundColor: "var(--bg-canvas)",
                  }}
                  dangerouslySetInnerHTML={{ __html: aiPreviewHtml }}
                />
              )}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const html = markdownToTiptapHtml(aiPanel.result);
                    const instance = editorRef.current;
                    if (!instance || instance.isDestroyed) return;
                    const safePos = Math.min(
                      Math.max(1, aiPanel.cursorPos),
                      instance.state.doc.content.size
                    );
                    instance.chain().focus().insertContentAt(safePos, html).run();
                    setAiPanel(null);
                  }}
                  className="ui-press min-h-[32px] rounded px-3 text-[12px] font-semibold"
                  style={{
                    backgroundColor: "var(--accent)",
                    color: "var(--accent-fg)",
                  }}
                >
                  Insert at Cursor
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const html = markdownToTiptapHtml(aiPanel.result);
                    const instance = editorRef.current;
                    if (!instance || instance.isDestroyed) return;
                    const docSize = instance.state.doc.content.size;
                    const anchor = Math.min(
                      Math.max(1, aiPanel.selectionRange?.to ?? aiPanel.cursorPos),
                      docSize
                    );
                    let insertPos = docSize;
                    try {
                      const $pos = instance.state.doc.resolve(anchor);
                      insertPos = Math.min(
                        $pos.depth >= 1 ? $pos.after(1) : docSize,
                        docSize
                      );
                    } catch {
                      insertPos = docSize;
                    }
                    instance
                      .chain()
                      .focus()
                      .insertContentAt(insertPos, html)
                      .run();
                    setAiPanel(null);
                  }}
                  className="ui-press min-h-[32px] rounded border px-3 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                  style={{ borderColor: "var(--border-control)" }}
                >
                  Insert Below
                </button>
                {aiPanel.selectionRange && (
                  <button
                    type="button"
                    onClick={() => {
                      const html = markdownToTiptapHtml(aiPanel.result);
                      const instance = editorRef.current;
                      if (!instance || instance.isDestroyed || !aiPanel.selectionRange) return;
                      const docSize = instance.state.doc.content.size;
                      const from = Math.min(Math.max(1, aiPanel.selectionRange.from), docSize);
                      const to = Math.min(Math.max(from, aiPanel.selectionRange.to), docSize);
                      instance
                        .chain()
                        .focus()
                        .deleteRange({ from, to })
                        .insertContentAt(from, html)
                        .run();
                      setAiPanel(null);
                    }}
                    className="ui-press min-h-[32px] rounded border px-3 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                    style={{ borderColor: "var(--border-control)" }}
                  >
                    Replace Selection
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(aiPanel.result);
                    if (aiCopyTimerRef.current !== null) {
                      window.clearTimeout(aiCopyTimerRef.current);
                    }
                    setAiPanel((prev) => (prev ? { ...prev, copied: true } : null));
                    aiCopyTimerRef.current = window.setTimeout(() => {
                      setAiPanel((prev) => (prev ? { ...prev, copied: false } : null));
                    }, 1500);
                  }}
                  className="ui-press min-h-[32px] rounded border px-3 text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  {aiPanel.copied ? "Copied" : "Copy"}
                </button>
                <button
                  type="button"
                  aria-pressed={aiPanel.showRaw}
                  onClick={() =>
                    setAiPanel((prev) =>
                      prev ? { ...prev, showRaw: !prev.showRaw } : null
                    )
                  }
                  className="ui-press ml-auto min-h-[32px] rounded border px-3 text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  {aiPanel.showRaw ? "Preview" : "Raw"}
                </button>
              </div>

              <form
                onSubmit={(e) => void handleRefineAiResult(e)}
                className="flex items-center gap-1.5 border-t pt-2"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <input
                  type="text"
                  aria-label="Refine AI output"
                  value={aiPanel.refineInput}
                  onChange={(e) =>
                    setAiPanel((prev) =>
                      prev ? { ...prev, refineInput: e.target.value } : null
                    )
                  }
                  placeholder="Refine... e.g. shorter, simpler, add example"
                  className="min-h-[32px] min-w-0 flex-1 rounded border px-2.5 text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  style={{
                    backgroundColor: "var(--bg-canvas)",
                    borderColor: "var(--border-subtle)",
                  }}
                />
                <button
                  type="submit"
                  disabled={aiPanel.loading || aiPanel.refining || !aiPanel.refineInput.trim()}
                  className="ui-press min-h-[32px] shrink-0 rounded border px-3 text-[12px] font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-hover)] disabled:opacity-50"
                  style={{ borderColor: "var(--border-control)" }}
                >
                  Refine
                </button>
              </form>
            </div>
          )}
        </div>
      )}

      {/* Live document sheet surface */}
      <div className="relative">
        {slashTrigger && (
          <div
            role="listbox"
            aria-label="Slash commands"
            className="surface-pop smooth-scroll-pane absolute z-30 max-h-72 w-64 max-w-[calc(100%-16px)] overflow-y-auto rounded-lg border p-1 shadow-xl"
            style={{
              left: `${slashTrigger.left}px`,
              top: `${slashTrigger.top}px`,
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--accent)",
            }}
          >
            <p className="px-2 py-1 text-[10.5px] font-semibold uppercase tracking-[0.05em] text-[var(--text-secondary)]">
              Insert {slashTrigger.query ? `"/${slashTrigger.query}"` : "Block"}
            </p>
            {slashCandidates.length === 0 ? (
              <p className="px-2 py-2 text-[12px] text-[var(--text-secondary)]">
                No matching command
              </p>
            ) : (
              slashCandidates.map((cmd, idx) => {
                const isActive =
                  idx === Math.min(slashIndex, slashCandidates.length - 1);
                return (
                  <button
                    key={cmd.id}
                    id={`slash-opt-${idx}`}
                    type="button"
                    role="option"
                    aria-selected={isActive}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      executeSlashCommand(cmd.id, {
                        from: slashTrigger.from,
                        to: slashTrigger.to,
                      });
                    }}
                    className="flex min-h-[34px] w-full items-center justify-between gap-2 rounded px-2 text-left text-[12.5px]"
                    style={{
                      backgroundColor: isActive
                        ? "var(--surface-selected)"
                        : "transparent",
                      color: isActive ? "var(--accent)" : "var(--text-primary)",
                    }}
                  >
                    <span className="truncate font-medium">{cmd.label}</span>
                    <span className="shrink-0 font-mono text-[10.5px] text-[var(--text-secondary)]">
                      {cmd.hint}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        )}

        {wikiTrigger && (
          <div
            role="listbox"
            aria-label="Link note suggestions"
            className="surface-pop smooth-scroll-pane absolute z-30 max-h-64 w-72 max-w-[calc(100%-16px)] overflow-y-auto rounded-md border p-1 shadow-xl"
            style={{
              left: `${wikiTrigger.left}px`,
              top: `${wikiTrigger.top}px`,
              backgroundColor: "var(--bg-elevated)",
              borderColor: "var(--accent)",
            }}
          >
            <p className="px-2 py-1 text-[10.5px] font-semibold uppercase tracking-[0.05em] text-[var(--text-secondary)]">
              Link Note {wikiTrigger.query ? `"${wikiTrigger.query}"` : ""}
            </p>
            {wikiCandidates.length === 0 ? (
              <p className="px-2 py-2 text-[12px] text-[var(--text-secondary)]">
                No matching notes yet. Finish with ]] to link or create later.
              </p>
            ) : (
              wikiCandidates.map((cand, idx) => {
                const isActive =
                  idx === Math.min(wikiIndex, wikiCandidates.length - 1);
                const folderLabel = cand.folderId
                  ? folderNameMap.get(cand.folderId) ?? "Folder"
                  : "All Notes";
                return (
                  <button
                    key={cand.id}
                    id={`wiki-opt-${idx}`}
                    type="button"
                    role="option"
                    aria-selected={isActive}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      insertWikiCandidate(cand);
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
              })
            )}
          </div>
        )}

        <div
          ref={surfaceRef}
          onClickCapture={handleSurfaceClickCapture}
          data-mod-key={modKeyHeld ? "true" : "false"}
          data-paper-style={paperStyle}
          className={`smooth-scroll-pane min-h-[460px] rounded-md border px-5 py-5 sm:px-8 sm:py-7 ${fontClass} ${
            widthMode === "page" ? "doc-page-sheet" : ""
          } ${paperStyle === "ruled" ? "doc-paper-ruled" : ""}`}
          style={{
            backgroundColor:
              widthMode === "page" ? undefined : "var(--bg-canvas)",
            borderColor: "var(--border-subtle)",
            fontSize: `${editorFontPx}px`,
          }}
        >
          <EditorContent editor={editor} />
        </div>
      </div>
    </div>
  );
});
