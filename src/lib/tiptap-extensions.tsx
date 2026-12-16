"use client";

import { useEffect, useId, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Extension, Mark, Node, findChildren, mergeAttributes } from "@tiptap/core";
import CodeBlockLowlight from "@tiptap/extension-code-block-lowlight";
import Image, { type ImageOptions } from "@tiptap/extension-image";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type NodeViewProps,
} from "@tiptap/react";
import { CODE_LANGUAGE_OPTIONS, normalizeCodeLanguage } from "@/lib/code-languages";
import { ensureLowlightLanguage, type AppLowlight } from "@/lib/code-highlight";
import {
  getLoadedKatex,
  loadKatex,
  renderLatexToHtml,
} from "@/lib/math-render";
import { CopyGlyph, TrashGlyph } from "@/components/icons/UiGlyphs";
import { SketchCanvas } from "@/components/SketchCanvas";
import { serializeSketchPayload, createEmptySketchDocument } from "@/lib/sketch";

export type InkColorId =
  | "burgundy"
  | "blue"
  | "green"
  | "amber"
  | "plum"
  | "muted";

export type CalloutVariant = "note" | "tip" | "warning";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    inkColor: {
      setInkColor: (color: InkColorId) => ReturnType;
      unsetInkColor: () => ReturnType;
    };
    wikiLink: {
      insertWikiLink: (target: string) => ReturnType;
    };
    callout: {
      insertCallout: (variant?: CalloutVariant) => ReturnType;
      setCalloutVariant: (variant: CalloutVariant) => ReturnType;
    };
    inlineMath: {
      insertInlineMath: (latex?: string) => ReturnType;
    };
    mathBlock: {
      insertMathBlock: (latex?: string) => ReturnType;
    };
    sketchBlock: {
      insertSketchBlock: (data?: string) => ReturnType;
    };
  }
}

export const InkColor = Mark.create({
  name: "inkColor",

  addAttributes() {
    return {
      color: {
        default: "burgundy",
        parseHTML: (element) => element.getAttribute("data-ink-color") || "burgundy",
        renderHTML: (attributes) => {
          const color = String(attributes.color || "burgundy");
          return {
            "data-ink-color": color,
            style: `color: var(--ink-${color}); font-weight: 500;`,
          };
        },
      },
    };
  },

  parseHTML() {
    return [{ tag: "span[data-ink-color]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["span", mergeAttributes(HTMLAttributes), 0];
  },

  addCommands() {
    return {
      setInkColor:
        (color: InkColorId) =>
        ({ commands }) =>
          commands.setMark(this.name, { color }),
      unsetInkColor:
        () =>
        ({ commands }) =>
          commands.unsetMark(this.name),
    };
  },
});

export const WikiLink = Node.create({
  name: "wikiLink",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      target: {
        default: "",
        parseHTML: (element) =>
          element.getAttribute("data-target") ||
          element.textContent?.replace(/^\[\[|\]\]$/g, "").trim() ||
          "",
        renderHTML: (attributes) => ({
          "data-wiki-link": "true",
          "data-target": String(attributes.target || ""),
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: "span[data-wiki-link]" }];
  },

  renderHTML({ node, HTMLAttributes }) {
    const target = String(node.attrs.target || "");
    return [
      "span",
      mergeAttributes(HTMLAttributes, {
        class: "tiptap-wiki-chip",
        role: "link",
        tabindex: "0",
        title: `Open or create note: ${target}`,
      }),
      target,
    ];
  },

  renderText({ node }) {
    return `[[${String(node.attrs.target || "")}]]`;
  },

  addCommands() {
    return {
      insertWikiLink:
        (target: string) =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs: { target: target.trim() },
          }),
    };
  },
});

const CALLOUT_LABELS: Record<CalloutVariant, string> = {
  note: "Note",
  tip: "Tip",
  warning: "Warning",
};

function normalizeCalloutVariant(raw: unknown): CalloutVariant {
  const s = String(raw || "").toLowerCase();
  if (s === "tip" || s === "warning") return s;
  return "note";
}

function CalloutNodeView({
  node,
  updateAttributes,
  deleteNode,
}: NodeViewProps) {
  const variant = normalizeCalloutVariant(node.attrs.variant);

  return (
    <NodeViewWrapper
      as="div"
      data-callout={variant}
      className={`tiptap-callout tiptap-callout-${variant}`}
    >
      <div
        contentEditable={false}
        className="tiptap-callout-header"
      >
        <div className="flex items-center gap-1.5">
          {(["note", "tip", "warning"] as const).map((v) => {
            const active = variant === v;
            return (
              <button
                key={v}
                type="button"
                aria-pressed={active}
                onClick={() => updateAttributes({ variant: v })}
                className="rounded px-1.5 py-0.5 text-[10.5px] font-bold uppercase tracking-[0.06em] transition-colors"
                style={{
                  backgroundColor: active
                    ? "var(--surface-selected)"
                    : "transparent",
                  color: active
                    ? "var(--text-primary)"
                    : "var(--text-secondary)",
                }}
              >
                {CALLOUT_LABELS[v]}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => deleteNode()}
          aria-label="Remove callout block"
          title="Remove callout"
          className="flex h-6 w-6 items-center justify-center rounded opacity-65 transition-opacity hover:bg-[var(--danger-hover-bg)] hover:opacity-100"
          style={{ color: "var(--danger)" }}
        >
          <TrashGlyph size={12} />
        </button>
      </div>
      <NodeViewContent className="tiptap-callout-body" />
    </NodeViewWrapper>
  );
}

export const Callout = Node.create({
  name: "callout",
  group: "block",
  content: "block+",
  defining: true,

  addAttributes() {
    return {
      variant: {
        default: "note",
        parseHTML: (element) =>
          normalizeCalloutVariant(element.getAttribute("data-callout")),
        renderHTML: (attributes) => ({
          "data-callout": normalizeCalloutVariant(attributes.variant),
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: "div[data-callout]" }];
  },

  renderHTML({ HTMLAttributes }) {
    const variant = normalizeCalloutVariant(HTMLAttributes["data-callout"]);
    return [
      "div",
      mergeAttributes(HTMLAttributes, {
        class: `tiptap-callout tiptap-callout-${variant}`,
      }),
      0,
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(CalloutNodeView);
  },

  addCommands() {
    return {
      insertCallout:
        (variant: CalloutVariant = "note") =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs: { variant: normalizeCalloutVariant(variant) },
            content: [{ type: "paragraph" }],
          }),
      setCalloutVariant:
        (variant: CalloutVariant) =>
        ({ commands }) =>
          commands.updateAttributes(this.name, {
            variant: normalizeCalloutVariant(variant),
          }),
    };
  },
});

function useRenderedKatex(latex: string, displayMode: boolean) {
  const [katexReady, setKatexReady] = useState<boolean>(() =>
    Boolean(getLoadedKatex())
  );

  useEffect(() => {
    let cancelled = false;
    if (getLoadedKatex()) {
      return;
    }
    void loadKatex().then(() => {
      if (!cancelled) setKatexReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const katexApi = katexReady ? getLoadedKatex() : null;
  if (!katexApi || !latex.trim()) {
    return { html: "", ready: Boolean(katexApi) };
  }
  return {
    html: renderLatexToHtml(katexApi, latex, displayMode),
    ready: true,
  };
}

function InlineMathView({
  node,
  selected,
  updateAttributes,
  deleteNode,
}: NodeViewProps) {
  const latex = String(node.attrs.latex || "");
  const [editing, setEditing] = useState(() => latex.trim() === "");
  const [draft, setDraft] = useState(latex);
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const { html } = useRenderedKatex(editing ? draft : latex, false);

  useEffect(() => {
    if (editing) {
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [editing]);

  function openEditor() {
    setDraft(latex);
    setEditing(true);
  }

  function commit() {
    const trimmed = draft.trim();
    if (!trimmed) {
      deleteNode();
      return;
    }
    updateAttributes({ latex: trimmed });
    setEditing(false);
  }

  return (
    <NodeViewWrapper as="span" className="relative inline-block align-baseline">
      <button
        type="button"
        contentEditable={false}
        onClick={openEditor}
        aria-label={latex ? `Edit math equation ${latex}` : "Edit math equation"}
        title="Click to edit LaTeX math"
        className="tiptap-inline-math"
        style={{
          outline: selected || editing ? "1.5px solid var(--accent)" : undefined,
        }}
      >
        {html ? (
          <span dangerouslySetInnerHTML={{ __html: html }} />
        ) : (
          <span className="font-mono text-[0.88em]">
            {latex.trim() ? `$${latex}$` : "$math$"}
          </span>
        )}
      </button>

      {editing && (
        <span
          contentEditable={false}
          className="surface-pop absolute left-0 top-full z-40 mt-1 flex w-64 flex-col gap-1.5 rounded-lg border p-2 shadow-xl"
          style={{
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--accent)",
          }}
        >
          <input
            ref={inputRef}
            id={inputId}
            name="inlineMathLatex"
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                commit();
              } else if (e.key === "Escape") {
                e.preventDefault();
                if (!latex.trim()) {
                  deleteNode();
                } else {
                  setEditing(false);
                }
              }
            }}
            placeholder="e.g. E = mc^2"
            aria-label="Inline LaTeX expression"
            className="min-h-[32px] w-full rounded border px-2 font-mono text-[12px] text-[var(--text-primary)]"
            style={{
              backgroundColor: "var(--bg-canvas)",
              borderColor: "var(--border-control)",
            }}
          />
          {draft.trim() && html && (
            <span
              className="block overflow-x-auto rounded border px-2 py-1 text-center text-[13px]"
              style={{
                borderColor: "var(--border-subtle)",
                backgroundColor: "var(--bg-chrome)",
              }}
              dangerouslySetInnerHTML={{ __html: html }}
            />
          )}
          <span className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => deleteNode()}
              className="rounded px-2 py-1 text-[11px] font-medium hover:bg-[var(--danger-hover-bg)]"
              style={{ color: "var(--danger)" }}
            >
              Remove
            </button>
            <button
              type="button"
              onClick={commit}
              className="rounded px-2.5 py-1 text-[11px] font-semibold"
              style={{
                backgroundColor: "var(--accent)",
                color: "var(--accent-fg)",
              }}
            >
              Apply
            </button>
          </span>
        </span>
      )}
    </NodeViewWrapper>
  );
}

export const InlineMath = Node.create({
  name: "inlineMath",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      latex: {
        default: "",
        parseHTML: (element) =>
          element.getAttribute("data-latex") ||
          element.textContent?.replace(/^\$|\$$/g, "").trim() ||
          "",
        renderHTML: (attributes) => ({
          "data-inline-math": "true",
          "data-latex": String(attributes.latex || ""),
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: "span[data-inline-math]" }];
  },

  renderHTML({ node, HTMLAttributes }) {
    const latex = String(node.attrs.latex || "");
    return [
      "span",
      mergeAttributes(HTMLAttributes, { class: "tiptap-inline-math" }),
      `$${latex}$`,
    ];
  },

  renderText({ node }) {
    return `$${String(node.attrs.latex || "")}$`;
  },

  addNodeView() {
    return ReactNodeViewRenderer(InlineMathView);
  },

  addCommands() {
    return {
      insertInlineMath:
        (latex = "") =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs: { latex: latex.trim() },
          }),
    };
  },
});

function MathBlockView({
  node,
  selected,
  updateAttributes,
  deleteNode,
}: NodeViewProps) {
  const latex = String(node.attrs.latex || "");
  const [editing, setEditing] = useState(() => latex.trim() === "");
  const [draft, setDraft] = useState(latex);
  const textareaId = useId();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const { html } = useRenderedKatex(editing ? draft : latex, true);

  useEffect(() => {
    if (editing) {
      requestAnimationFrame(() => textareaRef.current?.focus());
    }
  }, [editing]);

  function openEditor() {
    setDraft(latex);
    setEditing(true);
  }

  function commit() {
    const trimmed = draft.trim();
    if (!trimmed) {
      deleteNode();
      return;
    }
    updateAttributes({ latex: trimmed });
    setEditing(false);
  }

  return (
    <NodeViewWrapper
      as="div"
      data-math-block="true"
      className="tiptap-math-block group relative my-3 rounded-md border"
      style={{
        borderColor:
          selected || editing ? "var(--accent)" : "var(--border-subtle)",
        backgroundColor: "var(--bg-chrome)",
      }}
    >
      {editing ? (
        <div contentEditable={false} className="space-y-2 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-secondary)]">
              LaTeX Math Block ($$)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => deleteNode()}
                className="rounded px-2 py-1 text-[11px] font-medium hover:bg-[var(--danger-hover-bg)]"
                style={{ color: "var(--danger)" }}
              >
                Delete
              </button>
              <button
                type="button"
                onClick={commit}
                className="rounded px-2.5 py-1 text-[11px] font-semibold"
                style={{
                  backgroundColor: "var(--accent)",
                  color: "var(--accent-fg)",
                }}
              >
                Done
              </button>
            </div>
          </div>
          <textarea
            ref={textareaRef}
            id={textareaId}
            name="mathBlockLatex"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                e.preventDefault();
                commit();
              } else if (e.key === "Escape") {
                e.preventDefault();
                if (!latex.trim()) {
                  deleteNode();
                } else {
                  setEditing(false);
                }
              }
            }}
            rows={3}
            placeholder="e.g. \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}"
            aria-label="Block LaTeX equation"
            className="w-full resize-y rounded border p-2 font-mono text-[13px] text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            style={{
              backgroundColor: "var(--bg-canvas)",
              borderColor: "var(--border-control)",
            }}
          />
          {draft.trim() && html && (
            <div
              className="overflow-x-auto rounded border px-3 py-2 text-center"
              style={{
                borderColor: "var(--border-subtle)",
                backgroundColor: "var(--bg-canvas)",
              }}
              dangerouslySetInnerHTML={{ __html: html }}
            />
          )}
        </div>
      ) : (
        <div
          contentEditable={false}
          onClick={openEditor}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              openEditor();
            }
          }}
          aria-label="Edit math equation block"
          className="cursor-pointer px-4 py-3 text-center"
        >
          {html ? (
            <div
              className="overflow-x-auto"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          ) : (
            <pre className="overflow-x-auto font-mono text-[13px] text-[var(--text-secondary)]">
              {latex}
            </pre>
          )}
          <div
            className={`no-print absolute top-2 right-2 flex items-center gap-1 transition-opacity ${
              selected
                ? "opacity-100"
                : "opacity-0 group-hover:opacity-100 focus-within:opacity-100"
            }`}
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openEditor();
              }}
              className="rounded border px-2 py-0.5 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-subtle)",
              }}
            >
              Edit
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                deleteNode();
              }}
              aria-label="Remove math block"
              className="flex h-6 w-6 items-center justify-center rounded border hover:bg-[var(--danger-hover-bg)]"
              style={{
                backgroundColor: "var(--bg-elevated)",
                borderColor: "var(--border-subtle)",
                color: "var(--danger)",
              }}
            >
              <TrashGlyph size={12} />
            </button>
          </div>
        </div>
      )}
    </NodeViewWrapper>
  );
}

export const MathBlock = Node.create({
  name: "mathBlock",
  group: "block",
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      latex: {
        default: "",
        parseHTML: (element) =>
          element.getAttribute("data-latex") || element.textContent?.trim() || "",
        renderHTML: (attributes) => ({
          "data-math-block": "true",
          "data-latex": String(attributes.latex || ""),
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: "div[data-math-block]" }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(HTMLAttributes, { class: "tiptap-math-block" }),
      String(node.attrs.latex || ""),
    ];
  },

  renderText({ node }) {
    return `$$\n${String(node.attrs.latex || "")}\n$$`;
  },

  addNodeView() {
    return ReactNodeViewRenderer(MathBlockView);
  },

  addCommands() {
    return {
      insertMathBlock:
        (latex = "") =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs: { latex: latex.trim() },
          }),
    };
  },
});

function DocumentImageView({
  node,
  selected,
  updateAttributes,
  deleteNode,
  extension,
}: NodeViewProps) {
  const src = String(node.attrs.src || "");
  const alt = String(node.attrs.alt || "Attached image");
  const savedWidth =
    typeof node.attrs.width === "number" && node.attrs.width >= 120
      ? node.attrs.width
      : null;
  const onOpenLightbox = extension.options.onOpenLightbox as
    | ((url: string, alt: string) => void)
    | undefined;

  const wrapperRef = useRef<HTMLElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const [draftWidth, setDraftWidth] = useState<number | null>(null);
  const dragSessionRef = useRef<{
    startX: number;
    startWidth: number;
    maxWidth: number;
    latestWidth: number;
  } | null>(null);

  const displayedWidth = draftWidth ?? savedWidth;

  function clampWidth(raw: number, maxLimit: number): number {
    return Math.round(Math.max(120, Math.min(maxLimit, Math.min(1400, raw))));
  }

  function handleResizePointerDown(e: ReactPointerEvent<HTMLButtonElement>) {
    e.preventDefault();
    e.stopPropagation();
    const imgEl = imgRef.current;
    if (!imgEl) return;
    const rect = imgEl.getBoundingClientRect();
    const hostEl = wrapperRef.current?.parentElement;
    const maxWidth = hostEl
      ? Math.max(240, hostEl.clientWidth - 8)
      : 1200;
    const initialWidth = clampWidth(rect.width || 320, maxWidth);
    dragSessionRef.current = {
      startX: e.clientX,
      startWidth: initialWidth,
      maxWidth,
      latestWidth: initialWidth,
    };
    setDraftWidth(initialWidth);
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function handleResizePointerMove(e: ReactPointerEvent<HTMLButtonElement>) {
    const sess = dragSessionRef.current;
    if (!sess) return;
    const nextW = clampWidth(sess.startWidth + (e.clientX - sess.startX), sess.maxWidth);
    sess.latestWidth = nextW;
    setDraftWidth(nextW);
  }

  function finishResizeDrag(e: ReactPointerEvent<HTMLButtonElement>) {
    const sess = dragSessionRef.current;
    if (!sess) return;
    dragSessionRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const committed = sess.latestWidth;
    setDraftWidth(null);
    updateAttributes({ width: committed });
  }

  return (
    <NodeViewWrapper
      ref={wrapperRef}
      as="figure"
      className="group relative my-3 inline-block max-w-full select-none"
      data-drag-handle=""
      style={{
        width: displayedWidth ? `${displayedWidth}px` : undefined,
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        width={displayedWidth ?? undefined}
        onDoubleClick={() => onOpenLightbox?.(src, alt)}
        className="max-h-[560px] max-w-full rounded-md border object-contain transition-shadow"
        style={{
          width: displayedWidth ? `${displayedWidth}px` : undefined,
          height: displayedWidth ? "auto" : undefined,
          borderColor:
            selected || draftWidth !== null
              ? "var(--accent)"
              : "var(--border-subtle)",
          boxShadow: selected ? "0 0 0 2px var(--accent)" : undefined,
        }}
      />

      {draftWidth !== null && (
        <span
          contentEditable={false}
          className="no-print pointer-events-none absolute bottom-2 left-2 rounded px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums shadow"
          style={{
            backgroundColor: "var(--bg-elevated)",
            color: "var(--text-primary)",
            border: "1px solid var(--border-subtle)",
          }}
        >
          {draftWidth}px
        </span>
      )}

      <button
        type="button"
        contentEditable={false}
        role="slider"
        aria-label={`Resize image ${alt}`}
        aria-valuemin={120}
        aria-valuemax={1400}
        aria-valuenow={displayedWidth ?? undefined}
        title="Drag or use arrow keys to resize (0 to reset)"
        onPointerDown={handleResizePointerDown}
        onPointerMove={handleResizePointerMove}
        onPointerUp={finishResizeDrag}
        onPointerCancel={finishResizeDrag}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
            e.preventDefault();
            const cur =
              displayedWidth ??
              Math.round(imgRef.current?.getBoundingClientRect().width || 360);
            const delta = e.key === "ArrowRight" ? 24 : -24;
            updateAttributes({ width: clampWidth(cur + delta, 1200) });
          } else if (e.key === "0" || e.key === "Backspace") {
            e.preventDefault();
            updateAttributes({ width: null });
          }
        }}
        className="tiptap-image-resize-handle no-print"
        style={{
          opacity: selected || draftWidth !== null ? 1 : undefined,
        }}
      />

      <div
        contentEditable={false}
        className={`no-print absolute top-2 right-2 flex items-center gap-1 rounded-md border p-1 shadow-md transition-opacity ${
          selected
            ? "opacity-100"
            : "opacity-0 group-hover:opacity-100 focus-within:opacity-100"
        }`}
        style={{
          backgroundColor: "var(--bg-elevated)",
          borderColor: "var(--border-subtle)",
        }}
      >
        {savedWidth !== null && (
          <button
            type="button"
            onClick={() => updateAttributes({ width: null })}
            className="rounded px-2 py-1 text-[11.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]"
          >
            Reset
          </button>
        )}
        {onOpenLightbox && (
          <button
            type="button"
            onClick={() => onOpenLightbox(src, alt)}
            className="rounded px-2 py-1 text-[11.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
          >
            Zoom
          </button>
        )}
        <button
          type="button"
          onClick={() => deleteNode()}
          aria-label={`Remove image ${alt}`}
          title="Remove image"
          className="flex h-6 w-6 items-center justify-center rounded hover:bg-[var(--danger-hover-bg)]"
          style={{ color: "var(--danger)" }}
        >
          <TrashGlyph size={12} />
        </button>
      </div>
    </NodeViewWrapper>
  );
}

export interface DocumentImageOptions extends ImageOptions {
  onOpenLightbox?: (url: string, alt: string) => void;
}

export const DocumentImage = Image.extend<DocumentImageOptions>({
  addOptions() {
    return {
      ...(this.parent?.() as ImageOptions),
      inline: false,
      allowBase64: false,
      HTMLAttributes: {},
      resize: false,
      onOpenLightbox: undefined,
    };
  },

  addAttributes() {
    return {
      ...this.parent?.(),
      width: {
        default: null,
        parseHTML: (element) => {
          const raw =
            element.getAttribute("data-width") || element.getAttribute("width");
          if (!raw) return null;
          const num = Number.parseInt(raw, 10);
          return Number.isFinite(num) && num >= 120 && num <= 1400 ? num : null;
        },
        renderHTML: (attributes) => {
          const w = Number(attributes.width);
          if (!Number.isFinite(w) || w < 120 || w > 1400) return {};
          const rounded = Math.round(w);
          return {
            "data-width": String(rounded),
            width: String(rounded),
          };
        },
      },
    };
  },

  addNodeView() {
    return ReactNodeViewRenderer(DocumentImageView);
  },
});

export const lazyLowlightPluginKey = new PluginKey("lazyLowlight");

interface HastLikeNode {
  type?: string;
  value?: string;
  properties?: { className?: string[] };
  children?: HastLikeNode[];
}

function flattenHastNodes(
  nodes: HastLikeNode[],
  className: string[] = []
): Array<{ text: string; classes: string[] }> {
  const out: Array<{ text: string; classes: string[] }> = [];
  for (const node of nodes) {
    const nextClasses = node.properties?.className
      ? [...className, ...node.properties.className]
      : className;
    if (node.children) {
      out.push(...flattenHastNodes(node.children, nextClasses));
    } else if (typeof node.value === "string") {
      out.push({ text: node.value, classes: nextClasses });
    }
  }
  return out;
}

function buildLazyLowlightDecorations(
  doc: ProseMirrorNode,
  name: string,
  lowlight: AppLowlight
): DecorationSet {
  const decorations: Decoration[] = [];
  findChildren(doc, (n) => n.type.name === name).forEach((block) => {
    const rawLang = String(block.node.attrs.language || "");
    const lang = normalizeCodeLanguage(rawLang);
    if (!lang || !lowlight.registered(lang)) {
      return;
    }
    const result = lowlight.highlight(lang, block.node.textContent);
    const children = (result.children ?? []) as unknown as HastLikeNode[];
    let from = block.pos + 1;
    for (const leaf of flattenHastNodes(children)) {
      const to = from + leaf.text.length;
      if (leaf.classes.length > 0 && to > from) {
        decorations.push(
          Decoration.inline(from, to, { class: leaf.classes.join(" ") })
        );
      }
      from = to;
    }
  });
  return DecorationSet.create(doc, decorations);
}

function createLazyLowlightPlugin(name: string, lowlight: AppLowlight) {
  return new Plugin({
    key: lazyLowlightPluginKey,
    state: {
      init: (_, { doc }) => buildLazyLowlightDecorations(doc, name, lowlight),
      apply: (tr, decorationSet, oldState, newState) => {
        const meta = tr.getMeta(lazyLowlightPluginKey) as
          | { refresh?: boolean }
          | undefined;
        if (meta?.refresh) {
          return buildLazyLowlightDecorations(newState.doc, name, lowlight);
        }
        if (!tr.docChanged) {
          return decorationSet;
        }
        const oldName = oldState.selection.$head.parent.type.name;
        const newName = newState.selection.$head.parent.type.name;
        const oldNodes = findChildren(oldState.doc, (n) => n.type.name === name);
        const newNodes = findChildren(newState.doc, (n) => n.type.name === name);
        if (
          [oldName, newName].includes(name) ||
          newNodes.length !== oldNodes.length
        ) {
          return buildLazyLowlightDecorations(tr.doc, name, lowlight);
        }
        return decorationSet.map(tr.mapping, tr.doc);
      },
    },
    props: {
      decorations(state) {
        return lazyLowlightPluginKey.getState(state);
      },
    },
  });
}

function AppCodeBlockView({
  node,
  updateAttributes,
  extension,
  editor,
}: NodeViewProps) {
  const [copied, setCopied] = useState(false);
  const selectId = useId();
  const language = String(node.attrs.language || "");
  const lowlight = extension.options.lowlight as AppLowlight | undefined;

  useEffect(() => {
    if (!lowlight || !language) return;
    let cancelled = false;
    void ensureLowlightLanguage(lowlight, language).then((newlyRegistered) => {
      if (!cancelled && newlyRegistered && editor && !editor.isDestroyed) {
        editor.view.dispatch(
          editor.state.tr.setMeta(lazyLowlightPluginKey, { refresh: true })
        );
      }
    });
    return () => {
      cancelled = true;
    };
  }, [editor, language, lowlight]);

  function handleCopy() {
    const text = node.textContent || "";
    if (!navigator.clipboard?.writeText) return;
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    });
  }

  return (
    <NodeViewWrapper
      as="div"
      className="tiptap-code-block my-3 overflow-hidden rounded-md border"
      style={{
        borderColor: "var(--border-subtle)",
        backgroundColor: "var(--bg-chrome)",
      }}
    >
      <div
        contentEditable={false}
        className="flex items-center justify-between border-b px-3 py-1.5 text-[11.5px] font-medium text-[var(--text-secondary)]"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <select
          id={selectId}
          name="codeBlockLanguage"
          aria-label="Code block language"
          value={language}
          onChange={(e) => updateAttributes({ language: e.target.value })}
          className="cursor-pointer rounded border px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-primary)]"
          style={{
            borderColor: "var(--border-subtle)",
            backgroundColor: "var(--bg-canvas)",
          }}
        >
          {CODE_LANGUAGE_OPTIONS.map((opt) => (
            <option key={opt.id || "plain"} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={handleCopy}
          aria-label="Copy code block"
          className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
        >
          <CopyGlyph size={12} />
          <span>{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>
      <pre className="overflow-x-auto p-3.5 text-[0.87em] leading-relaxed">
        <NodeViewContent as="div" className="hljs font-mono outline-none" />
      </pre>
    </NodeViewWrapper>
  );
}

export const AppCodeBlock = CodeBlockLowlight.extend({
  addNodeView() {
    return ReactNodeViewRenderer(AppCodeBlockView);
  },

  addProseMirrorPlugins() {
    const lowlight = this.options.lowlight as AppLowlight | undefined;
    if (!lowlight) return [];
    return [createLazyLowlightPlugin(this.name, lowlight)];
  },
});

export interface FindMatchRange {
  from: number;
  to: number;
}

export const findReplacePluginKey = new PluginKey<{
  query: string;
  activeIndex: number;
  matches: FindMatchRange[];
  decorations: DecorationSet;
}>("docFindReplace");

export function computeDocFindMatches(
  doc: Parameters<typeof DecorationSet.create>[0],
  query: string
): FindMatchRange[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const matches: FindMatchRange[] = [];

  doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return;
    const hay = node.text.toLowerCase();
    let idx = 0;
    while (idx <= hay.length - needle.length) {
      const hit = hay.indexOf(needle, idx);
      if (hit === -1) break;
      matches.push({
        from: pos + hit,
        to: pos + hit + needle.length,
      });
      idx = hit + Math.max(1, needle.length);
    }
  });

  return matches;
}

export const FindReplaceExtension = Extension.create<{
  query: string;
  activeIndex: number;
}>({
  name: "docFindReplace",

  addOptions() {
    return {
      query: "",
      activeIndex: 0,
    };
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: findReplacePluginKey,
        state: {
          init: () => ({
            query: "",
            activeIndex: 0,
            matches: [] as FindMatchRange[],
            decorations: DecorationSet.empty,
          }),
          apply: (tr, prev, _, newState) => {
            const meta = tr.getMeta(findReplacePluginKey) as
              | { query?: string; activeIndex?: number }
              | undefined;
            const query = meta?.query !== undefined ? meta.query : prev.query;
            const activeIndex =
              meta?.activeIndex !== undefined ? meta.activeIndex : prev.activeIndex;

            if (!meta && !tr.docChanged) {
              return prev;
            }
            if (!query.trim()) {
              return {
                query,
                activeIndex: 0,
                matches: [],
                decorations: DecorationSet.empty,
              };
            }

            const matches = computeDocFindMatches(newState.doc, query);
            const safeIdx =
              matches.length === 0
                ? 0
                : ((activeIndex % matches.length) + matches.length) % matches.length;
            const decorations = DecorationSet.create(
              newState.doc,
              matches.map((m, idx) =>
                Decoration.inline(m.from, m.to, {
                  class:
                    idx === safeIdx
                      ? "doc-find-match-active"
                      : "doc-find-match",
                })
              )
            );
            return { query, activeIndex: safeIdx, matches, decorations };
          },
        },
        props: {
          decorations(state) {
            return findReplacePluginKey.getState(state)?.decorations ?? null;
          },
        },
      }),
    ];
  },
});

function SketchBlockView({
  node,
  selected,
  updateAttributes,
  deleteNode,
}: NodeViewProps) {
  const rawPayload = String(node.attrs.data || "");

  return (
    <NodeViewWrapper>
      <SketchCanvas
        rawPayload={rawPayload}
        selected={selected}
        onChangePayload={(nextJson) => updateAttributes({ data: nextJson })}
        onDeleteBlock={() => deleteNode()}
      />
    </NodeViewWrapper>
  );
}

export const SketchBlock = Node.create({
  name: "sketchBlock",
  group: "block",
  atom: true,
  selectable: true,
  draggable: false,

  addAttributes() {
    return {
      data: {
        default: serializeSketchPayload(createEmptySketchDocument()),
        parseHTML: (element) => element.getAttribute("data-sketch") || "",
        renderHTML: (attributes) => ({
          "data-sketch-block": "true",
          "data-sketch": String(attributes.data || ""),
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-sketch-block="true"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes)];
  },

  addNodeView() {
    return ReactNodeViewRenderer(SketchBlockView);
  },

  addCommands() {
    return {
      insertSketchBlock:
        (data = serializeSketchPayload(createEmptySketchDocument())) =>
        ({ commands }) => {
          return commands.insertContent([
            {
              type: this.name,
              attrs: { data },
            },
            {
              type: "paragraph",
            },
          ]);
        },
    };
  },
});
