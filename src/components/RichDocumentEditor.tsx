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
  AppCodeBlock,
  Callout,
  DocumentImage,
  FindReplaceExtension,
  InkColor,
  InlineMath,
  MathBlock,
  SketchBlock,
  WikiLink,
  findReplacePluginKey,
  type InkColorId,
} from "@/lib/tiptap-extensions";
import {
  BulletListGlyph,
  CalloutGlyph,
  ChecklistGlyph,
  ChevronDownGlyph,
  CloseGlyph,
  CodeBlockGlyph,
  DividerGlyph,
  ExternalLinkGlyph,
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
  undo: () => void;
  redo: () => void;
  toggleBold: () => void;
  toggleHighlight: () => void;
  toggleTaskList: () => void;
  cycleHeading: () => void;
  openInsertMenu: () => void;
}

interface RichDocumentEditorProps {
  initialMarkdown: string;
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
  onHistoryStateChange?: (state: { canUndo: boolean; canRedo: boolean }) => void;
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
  top: number;
  placement: "above" | "below";
}

interface SlashCommandOption {
  id: string;
  label: string;
  keywords: string;
  hint: string;
}

const SLASH_COMMANDS: SlashCommandOption[] = [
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
];

function getActiveBlockStyle(
  editor: Editor | null
): "paragraph" | "h1" | "h2" | "h3" {
  if (!editor) return "paragraph";
  if (editor.isActive("heading", { level: 1 })) return "h1";
  if (editor.isActive("heading", { level: 2 })) return "h2";
  if (editor.isActive("heading", { level: 3 })) return "h3";
  return "paragraph";
}

export const RichDocumentEditor = forwardRef<
  RichDocumentHandle,
  RichDocumentEditorProps
>(function RichDocumentEditor(
  {
    initialMarkdown,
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
    onHistoryStateChange,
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
  const [bubbleLinkInput, setBubbleLinkInput] = useState("");
  const [tappedLink, setTappedLink] = useState<{
    href: string;
    left: number;
    top: number;
  } | null>(null);
  const [, setSelectionRevision] = useState(0);

  const pendingSyncTimerRef = useRef<number | null>(null);
  const lastEmittedMarkdownRef = useRef(initialMarkdown);
  const editorRef = useRef<Editor | null>(null);
  const pointerSelectingRef = useRef(false);

  const toolbarSentinelRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);
  const selectionBubbleRef = useRef<SelectionBubbleState | null>(null);
  selectionBubbleRef.current = selectionBubble;
  const colorMenuRef = useRef<HTMLDivElement>(null);
  const colorTriggerRef = useRef<HTMLButtonElement>(null);
  const insertMenuRef = useRef<HTMLDivElement>(null);
  const insertTriggerRef = useRef<HTMLButtonElement>(null);
  const linkMenuRef = useRef<HTMLFormElement>(null);
  const linkTriggerRef = useRef<HTMLButtonElement>(null);
  const tappedLinkRef = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);

  const onMarkdownChangeRef = useRef(onMarkdownChange);
  const onBlurSaveRef = useRef(onBlurSave);
  const onUploadFilesRef = useRef(onUploadFiles);
  const onOpenWikiLinkRef = useRef(onOpenWikiLink);
  const onOpenAttachmentUrlRef = useRef(onOpenAttachmentUrl);
  const onOpenImageLightboxRef = useRef(onOpenImageLightbox);
  const onFindMetricsRef = useRef(onFindMetrics);
  const onHistoryStateChangeRef = useRef(onHistoryStateChange);
  const lastHistoryRef = useRef<{ canUndo: boolean; canRedo: boolean }>({
    canUndo: false,
    canRedo: false,
  });

  useEffect(() => {
    onMarkdownChangeRef.current = onMarkdownChange;
    onBlurSaveRef.current = onBlurSave;
    onUploadFilesRef.current = onUploadFiles;
    onOpenWikiLinkRef.current = onOpenWikiLink;
    onOpenAttachmentUrlRef.current = onOpenAttachmentUrl;
    onOpenImageLightboxRef.current = onOpenImageLightbox;
    onFindMetricsRef.current = onFindMetrics;
    onHistoryStateChangeRef.current = onHistoryStateChange;
  });

  const syncHistoryState = useCallback((instance: Editor | null) => {
    if (!instance || instance.isDestroyed) return;
    const canUndo = instance.can().undo();
    const canRedo = instance.can().redo();
    if (
      canUndo !== lastHistoryRef.current.canUndo ||
      canRedo !== lastHistoryRef.current.canRedo
    ) {
      lastHistoryRef.current = { canUndo, canRedo };
      onHistoryStateChangeRef.current?.({ canUndo, canRedo });
    }
  }, []);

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
    const q = slashTrigger.query.trim().toLowerCase();
    if (!q) return SLASH_COMMANDS;
    return SLASH_COMMANDS.filter(
      (cmd) =>
        cmd.label.toLowerCase().includes(q) ||
        cmd.keywords.toLowerCase().includes(q) ||
        cmd.id.toLowerCase().includes(q)
    );
  }, [slashTrigger]);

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
    []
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
        if (latexBody && !/^\d[\d,.\s]*$/.test(latexBody)) {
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
      SketchBlock,
      DocumentImage.configure({
        onOpenLightbox: (url: string, alt: string) =>
          onOpenImageLightboxRef.current(url, alt),
      }),
      AppCodeBlock.configure({
        lowlight,
      }),
      Placeholder.configure({
        placeholder: "Start writing, type '/' to insert, or '[[' to link notes...",
      }),
      FindReplaceExtension,
    ],
    editorProps: {
      attributes: {
        class: "tiptap-doc focus:outline-none min-h-[420px]",
        "aria-label": "Note document editor",
      },
      handlePaste: (_view, event) => {
        const files = event.clipboardData?.files;
        if (files && files.length > 0) {
          event.preventDefault();
          onUploadFilesRef.current(files);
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
    onCreate: ({ editor: instance }) => {
      editorRef.current = instance;
      syncHistoryState(instance);
    },
    onUpdate: ({ editor: instance }) => {
      editorRef.current = instance;
      detectWikiAtSelection(instance);
      syncHistoryState(instance);
      const pluginState = findReplacePluginKey.getState(instance.state);
      if (pluginState) {
        onFindMetricsRef.current(pluginState.matches.length, pluginState.activeIndex);
      }
      setSelectionRevision((v) => v + 1);
      syncSelectionBubbleRef.current(instance);
      if (pendingSyncTimerRef.current !== null) {
        window.clearTimeout(pendingSyncTimerRef.current);
      }
      pendingSyncTimerRef.current = window.setTimeout(() => {
        flushMarkdownNow(instance);
      }, 160);
    },
    onTransaction: ({ editor: instance }) => {
      syncHistoryState(instance);
    },
    onSelectionUpdate: ({ editor: instance }) => {
      editorRef.current = instance;
      detectWikiAtSelection(instance);
      setSelectionRevision((v) => v + 1);
      syncSelectionBubbleRef.current(instance);
    },
    onBlur: ({ editor: instance }) => {
      flushMarkdownNow(instance);
      onBlurSaveRef.current();
    },
  });

  const dismissSelectionBubble = useCallback(() => {
    setSelectionBubble(null);
    setBubbleColorOpen(false);
    setBubbleLinkOpen(false);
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
      let topEdge = 0;
      let bottomEdge = 0;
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
            topEdge = rect.top;
            bottomEdge = rect.bottom;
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
          topEdge = Math.min(fromCoords.top, toCoords.top);
          bottomEdge = Math.max(fromCoords.bottom, toCoords.bottom);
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
      const toolbarRect = toolbarRef.current?.getBoundingClientRect();
      const visibleTop = Math.max(
        scrollRect ? scrollRect.top : 0,
        toolbarRect ? toolbarRect.bottom : 0
      );
      const visibleBottom = scrollRect
        ? scrollRect.bottom
        : window.innerHeight;

      if (bottomEdge < visibleTop + 2 || topEdge > visibleBottom - 2) {
        setSelectionBubble(null);
        return;
      }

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
      const rawCenter = (leftEdge + rightEdge) / 2;
      const clampedLeft = Math.min(maxCenter, Math.max(minCenter, rawCenter));

      const preferAbove = topEdge >= visibleTop + 54;
      setSelectionBubble({
        left: clampedLeft,
        top: preferAbove ? topEdge - 10 : bottomEdge + 10,
        placement: preferAbove ? "above" : "below",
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
    };

    const handleWindowPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (bubbleRef.current?.contains(target)) return;
      if (!tappedLinkRef.current?.contains(target)) {
        setTappedLink(null);
      }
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

    const handleViewportUpdate = () => {
      if (scrollRaf !== 0) return;
      scrollRaf = requestAnimationFrame(() => {
        scrollRaf = 0;
        syncSelectionBubbleRef.current();
      });
    };

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setTappedLink(null);
      if (bubbleColorOpen || bubbleLinkOpen) {
        e.preventDefault();
        setBubbleColorOpen(false);
        setBubbleLinkOpen(false);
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
    window.addEventListener("resize", handleViewportUpdate, { passive: true });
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
      window.removeEventListener("resize", handleViewportUpdate);
      scrollRoot?.removeEventListener("scroll", handleViewportUpdate);
      window.removeEventListener("keydown", handleEscape);
    };
  }, [bubbleColorOpen, bubbleLinkOpen, dismissSelectionBubble]);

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
  }, [bubbleVisible, bubbleColorOpen, bubbleLinkOpen]);

  useEffect(() => {
    return () => {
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
    if (!colorMenuOpen && !insertMenuOpen && !linkMenuOpen) return;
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
        setColorMenuOpen(false);
        setInsertMenuOpen(false);
        setLinkMenuOpen(false);
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [colorMenuOpen, insertMenuOpen, linkMenuOpen]);

  const scrollRangeIntoView = useCallback(
    (from: number, to: number) => {
      if (!editor || editor.isDestroyed) return;
      editor
        .chain()
        .focus()
        .setTextSelection({ from, to })
        .scrollIntoView()
        .run();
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
          target.scrollIntoView({ behavior: "smooth", block: "center" });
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
        editor
          .chain()
          .focus()
          .insertContentAt({ from: hit.from, to: hit.to }, replacement)
          .run();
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
      undo: () => {
        editor?.chain().focus().undo().run();
      },
      redo: () => {
        editor?.chain().focus().redo().run();
      },
      toggleBold: () => {
        editor?.chain().focus().toggleBold().run();
      },
      toggleHighlight: () => {
        editor?.chain().focus().toggleHighlight().run();
      },
      toggleTaskList: () => {
        editor?.chain().focus().toggleTaskList().run();
      },
      cycleHeading: () => {
        if (!editor || editor.isDestroyed) return;
        const chain = editor.chain().focus();
        if (editor.isActive("heading", { level: 1 })) {
          chain.setHeading({ level: 2 }).run();
        } else if (editor.isActive("heading", { level: 2 })) {
          chain.setHeading({ level: 3 }).run();
        } else if (editor.isActive("heading", { level: 3 })) {
          chain.setParagraph().run();
        } else {
          chain.setHeading({ level: 1 }).run();
        }
      },
      openInsertMenu: () => {
        setColorMenuOpen(false);
        setLinkMenuOpen(false);
        setInsertMenuOpen((prev) => !prev);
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
        setTappedLink(null);
        return;
      }
      e.stopPropagation();
      const rect = anchor.getBoundingClientRect();
      const left = Math.max(12, Math.min(window.innerWidth - 260, rect.left));
      const top = rect.top > 76 ? rect.top - 8 : rect.bottom + 8;
      setTappedLink({ href, left, top });
      return;
    }
    if (tappedLink) {
      setTappedLink(null);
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
        className={`no-print static z-30 mb-3 flex flex-col transition-shadow duration-150 md:sticky md:top-0 ${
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
            className="mr-1 min-h-[40px] shrink-0 cursor-pointer rounded border px-2 text-[12.5px] font-semibold text-[var(--text-primary)] sm:min-h-[34px]"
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
            ref={insertTriggerRef}
            type="button"
            aria-expanded={insertMenuOpen}
            aria-haspopup="menu"
            aria-label="Insert block, code, or link"
            title="Insert quote, code, or link"
            onClick={() => {
              setInsertMenuOpen((v) => !v);
              setColorMenuOpen(false);
              setLinkMenuOpen(false);
            }}
            className="ui-press ui-ripple-host flex min-h-[40px] shrink-0 items-center gap-1 rounded px-2 text-[12.5px] font-medium hover:bg-[var(--surface-hover)] sm:min-h-[34px]"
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

          <span
            aria-hidden="true"
            className="mx-1 h-4 w-px shrink-0"
            style={{ backgroundColor: "var(--border-subtle)" }}
          />

          <button
            type="button"
            aria-label="Bold"
            title="Bold"
            aria-pressed={editor?.isActive("bold") ?? false}
            onClick={() => editor?.chain().focus().toggleBold().run()}
            className="ui-press ui-ripple-host min-h-[40px] min-w-[38px] shrink-0 rounded px-1.5 text-[13px] font-bold hover:bg-[var(--surface-hover)] sm:min-h-[34px] sm:min-w-[32px]"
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
            aria-label="Italic"
            title="Italic"
            aria-pressed={editor?.isActive("italic") ?? false}
            onClick={() => editor?.chain().focus().toggleItalic().run()}
            className="ui-press ui-ripple-host min-h-[40px] min-w-[38px] shrink-0 rounded px-1.5 font-serif text-[13.5px] italic hover:bg-[var(--surface-hover)] sm:min-h-[34px] sm:min-w-[32px]"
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
            aria-label="Underline"
            title="Underline"
            aria-pressed={editor?.isActive("underline") ?? false}
            onClick={() => editor?.chain().focus().toggleUnderline().run()}
            className="ui-press ui-ripple-host flex min-h-[40px] min-w-[38px] shrink-0 items-center justify-center rounded px-1.5 hover:bg-[var(--surface-hover)] sm:min-h-[34px] sm:min-w-[32px]"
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
            className="ui-press ui-ripple-host flex min-h-[40px] min-w-[38px] shrink-0 items-center justify-center rounded px-1.5 hover:bg-[var(--surface-hover)] sm:min-h-[34px] sm:min-w-[32px]"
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
              setLinkMenuOpen(false);
            }}
            className="ui-press ui-ripple-host flex min-h-[40px] min-w-[38px] shrink-0 items-center justify-center rounded px-1.5 hover:bg-[var(--surface-hover)] sm:min-h-[34px] sm:min-w-[32px]"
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
            className="ui-press ui-ripple-host flex min-h-[40px] min-w-[38px] shrink-0 items-center justify-center rounded px-1.5 hover:bg-[var(--surface-hover)] sm:min-h-[34px] sm:min-w-[32px]"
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
            className="ui-press ui-ripple-host flex min-h-[40px] min-w-[38px] shrink-0 items-center justify-center rounded px-1.5 hover:bg-[var(--surface-hover)] sm:min-h-[34px] sm:min-w-[32px]"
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
            className="ui-press ui-ripple-host flex min-h-[40px] min-w-[38px] shrink-0 items-center justify-center rounded px-1.5 hover:bg-[var(--surface-hover)] sm:min-h-[34px] sm:min-w-[32px]"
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

        {insertMenuOpen && (
          <>
            <div
              className="backdrop-fade fixed inset-0 z-40 bg-black/45 sm:hidden"
              aria-hidden="true"
              onClick={() => setInsertMenuOpen(false)}
            />
            <div
              ref={insertMenuRef}
              role="menu"
              aria-label="Insert block or inline element"
              className="surface-pop smooth-scroll-pane fixed inset-x-3 bottom-3 z-50 max-h-[75dvh] overflow-y-auto rounded-xl border p-2 shadow-xl sm:absolute sm:inset-auto sm:left-16 sm:top-full sm:z-40 sm:mt-1 sm:max-h-[70vh] sm:w-56 sm:rounded-lg sm:p-1.5"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-subtle)",
              }}
            >
              <div
                className="mb-1.5 flex items-center justify-between border-b px-1.5 pb-1.5 sm:hidden"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <span className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                  Insert
                </span>
                <button
                  type="button"
                  onClick={() => setInsertMenuOpen(false)}
                  aria-label="Close insert menu"
                  className="flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                >
                  <CloseGlyph size={14} />
                </button>
              </div>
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
          </>
        )}

        {colorMenuOpen && (
          <>
            <div
              className="backdrop-fade fixed inset-0 z-40 bg-black/45 sm:hidden"
              aria-hidden="true"
              onClick={() => setColorMenuOpen(false)}
            />
            <div
              ref={colorMenuRef}
              role="menu"
              aria-label="Text colors"
              className="surface-pop fixed inset-x-3 bottom-3 z-50 rounded-xl border p-2.5 shadow-lg sm:absolute sm:inset-auto sm:left-32 sm:top-full sm:z-40 sm:mt-1 sm:w-48 sm:rounded-lg sm:p-2"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-subtle)",
              }}
            >
              <div
                className="mb-2 flex items-center justify-between border-b px-1 pb-1.5 sm:hidden"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <span className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                  Ink Color
                </span>
                <button
                  type="button"
                  onClick={() => setColorMenuOpen(false)}
                  aria-label="Close ink color menu"
                  className="flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
                >
                  <CloseGlyph size={14} />
                </button>
              </div>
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
          </>
        )}

        {linkMenuOpen && (
          <>
            <div
              className="backdrop-fade fixed inset-0 z-40 bg-black/45 sm:hidden"
              aria-hidden="true"
              onClick={() => setLinkMenuOpen(false)}
            />
            <form
              ref={linkMenuRef}
              onSubmit={handleConfirmLink}
              className="surface-pop fixed inset-x-3 bottom-3 z-50 flex flex-col gap-2 rounded-xl border p-3 shadow-xl sm:absolute sm:inset-auto sm:right-0 sm:top-full sm:z-40 sm:mt-1 sm:w-72 sm:max-w-[calc(100vw-24px)] sm:rounded-lg sm:p-2.5"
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
          </>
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
      {tappedLink && (
        <div
          ref={tappedLinkRef}
          role="dialog"
          aria-label="Open web link"
          className="surface-pop no-print fixed z-50 flex max-w-[calc(100vw-24px)] items-center gap-2 rounded-lg border px-2.5 py-1.5 shadow-xl"
          style={{
            left: `${tappedLink.left}px`,
            top: `${tappedLink.top}px`,
            transform: tappedLink.top < 120 ? "none" : "translateY(-100%)",
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--border-control)",
          }}
        >
          <span className="max-w-[160px] truncate text-[12px] text-[var(--text-secondary)]">
            {tappedLink.href.replace(/^https?:\/\//i, "")}
          </span>
          <button
            type="button"
            onClick={() => {
              const targetUrl = tappedLink.href;
              setTappedLink(null);
              void openExternalUrl(targetUrl);
            }}
            className="flex min-h-[34px] shrink-0 items-center gap-1 rounded px-2.5 text-[12px] font-semibold"
            style={{
              backgroundColor: "var(--accent)",
              color: "var(--accent-fg)",
            }}
          >
            <ExternalLinkGlyph size={12} />
            <span>Open</span>
          </button>
          <button
            type="button"
            onClick={() => setTappedLink(null)}
            aria-label="Dismiss link popup"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]"
          >
            <CloseGlyph size={13} />
          </button>
        </div>
      )}

      {selectionBubble && !slashTrigger && !wikiTrigger && (
        <div
          ref={bubbleRef}
          role="toolbar"
          aria-label="Selection formatting toolbar"
          data-testid="selection-floating-toolbar"
          data-placement={selectionBubble.placement}
          className="surface-pop no-print fixed z-50 flex max-w-[calc(100vw-24px)] flex-col gap-1.5 rounded-lg border p-1 shadow-xl"
          style={{
            left: `${selectionBubble.left}px`,
            top: `${selectionBubble.top}px`,
            transform:
              selectionBubble.placement === "above"
                ? "translate3d(-50%, -100%, 0)"
                : "translate3d(-50%, 0, 0)",
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--border-control)",
          }}
        >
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
              title="Bold"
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
              title="Italic"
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
              title="Underline"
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
          </div>

          {bubbleColorOpen && (
            <div
              className="flex flex-wrap items-center gap-1 border-t pt-1"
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

          {bubbleLinkOpen && (
            <form
              onSubmit={handleConfirmBubbleLink}
              className="flex items-center gap-1.5 border-t pt-1"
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
