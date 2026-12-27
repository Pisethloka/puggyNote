"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { spawnClickRipple } from "@/lib/motion";
import { CheckGlyph, ChevronDownGlyph } from "@/components/icons/UiGlyphs";

export interface StyledSelectOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
  swatch?: {
    bg: string;
    accent: string;
  };
}

interface StyledSelectProps<T extends string> {
  id?: string;
  ariaLabel: string;
  value: T;
  options: Array<StyledSelectOption<T>>;
  onChange: (value: T) => void;
  leadingIcon?: ReactNode;
  size?: "md" | "sm";
  align?: "left" | "right";
  className?: string;
  menuMinWidthPx?: number;
}

export function StyledSelect<T extends string>({
  id,
  ariaLabel,
  value,
  options,
  onChange,
  leadingIcon,
  size = "md",
  align = "left",
  className = "",
  menuMinWidthPx = 168,
}: StyledSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [openUpward, setOpenUpward] = useState(false);
  const [resolvedAlign, setResolvedAlign] = useState<"left" | "right">(align);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listboxId = useId();

  const selectedIndex = Math.max(
    0,
    options.findIndex((opt) => opt.value === value)
  );
  const selectedOption = options[selectedIndex] ?? options[0];

  useLayoutEffect(() => {
    if (!open) return;
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const estimatedHeight = options.length * 40 + 16;
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    setOpenUpward(spaceBelow < estimatedHeight && spaceAbove > spaceBelow);

    const container = rootRef.current?.closest("header, main");
    const containerRect = container?.getBoundingClientRect();
    const minLeft = containerRect ? containerRect.left + 8 : 12;
    const maxRight = containerRect ? containerRect.right - 8 : window.innerWidth - 12;

    if (align === "left" && rect.left + menuMinWidthPx > maxRight) {
      setResolvedAlign("right");
    } else if (align === "right" && rect.right - menuMinWidthPx < minLeft) {
      setResolvedAlign("left");
    } else {
      setResolvedAlign(align);
    }
  }, [align, menuMinWidthPx, open, options.length]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    const handleFocusIn = (e: FocusEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };

    const handleOtherOpen = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      if (detail !== listboxId) {
        setOpen(false);
      }
    };

    const handleScrollOrResize = (e: Event) => {
      if (
        e.type === "scroll" &&
        rootRef.current &&
        e.target instanceof Node &&
        rootRef.current.contains(e.target)
      ) {
        return;
      }
      setOpen(false);
    };

    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("focusin", handleFocusIn);
    window.addEventListener("styled-select-open", handleOtherOpen);
    window.addEventListener("resize", handleScrollOrResize);
    window.addEventListener("scroll", handleScrollOrResize, true);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("focusin", handleFocusIn);
      window.removeEventListener("styled-select-open", handleOtherOpen);
      window.removeEventListener("resize", handleScrollOrResize);
      window.removeEventListener("scroll", handleScrollOrResize, true);
    };
  }, [listboxId, open]);

  function openMenu(initialIndex = selectedIndex) {
    window.dispatchEvent(new CustomEvent("styled-select-open", { detail: listboxId }));
    setHighlightedIndex(initialIndex);
    setOpen(true);
  }

  function commitSelection(index: number) {
    const picked = options[index];
    if (picked) {
      onChange(picked.value);
    }
    setOpen(false);
    triggerRef.current?.focus();
  }

  const heightClass = size === "sm" ? "min-h-[38px] px-2.5 text-[12.5px]" : "min-h-[44px] px-3 text-[13px]";

  return (
    <div ref={rootRef} className={`relative inline-flex ${className}`}>
      <button
        id={id}
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        onClick={(e) => {
          spawnClickRipple(e);
          if (open) {
            setOpen(false);
          } else {
            openMenu(selectedIndex);
          }
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            e.stopPropagation();
            if (!open) {
              openMenu((selectedIndex + 1) % options.length);
            } else {
              setHighlightedIndex((i) => (i + 1) % options.length);
            }
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            e.stopPropagation();
            if (!open) {
              openMenu((selectedIndex - 1 + options.length) % options.length);
            } else {
              setHighlightedIndex((i) => (i - 1 + options.length) % options.length);
            }
          } else if (e.key === "Home" && open) {
            e.preventDefault();
            e.stopPropagation();
            setHighlightedIndex(0);
          } else if (e.key === "End" && open) {
            e.preventDefault();
            e.stopPropagation();
            setHighlightedIndex(options.length - 1);
          } else if ((e.key === "Enter" || e.key === " ") && open) {
            e.preventDefault();
            e.stopPropagation();
            commitSelection(highlightedIndex);
          } else if (e.key === "Escape" && open) {
            e.preventDefault();
            e.stopPropagation();
            setOpen(false);
            triggerRef.current?.focus();
          }
        }}
        className={`ui-press ui-ripple-host flex w-full items-center justify-between gap-2 rounded-md border font-medium text-[var(--text-primary)] hover:bg-[var(--surface-hover)] ${heightClass}`}
        style={{
          backgroundColor: "var(--bg-canvas)",
          borderColor: open ? "var(--accent)" : "var(--border-subtle)",
        }}
      >
        <span className="flex min-w-0 items-center gap-2">
          {leadingIcon && <span className="shrink-0">{leadingIcon}</span>}
          {!leadingIcon && selectedOption?.icon && (
            <span className="shrink-0">{selectedOption.icon}</span>
          )}
          {!leadingIcon && !selectedOption?.icon && selectedOption?.swatch && (
            <span
              aria-hidden="true"
              className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3px] border"
              style={{
                backgroundColor: selectedOption.swatch.bg,
                borderColor: selectedOption.swatch.accent,
              }}
            >
              <span
                className="h-2 w-2 rounded-[1px]"
                style={{ backgroundColor: selectedOption.swatch.accent }}
              />
            </span>
          )}
          <span className="truncate">{selectedOption?.label ?? ""}</span>
        </span>
        <ChevronDownGlyph
          size={13}
          className={`shrink-0 text-[var(--text-secondary)] transition-transform duration-150 ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {open && (
        <ul
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel}
          className={`theme-surface surface-pop absolute z-50 max-h-64 overflow-y-auto border p-1 shadow-xl ${
            openUpward ? "bottom-full mb-1.5" : "top-full mt-1.5"
          } ${resolvedAlign === "right" ? "right-0" : "left-0"}`}
          style={{
            minWidth: `${menuMinWidthPx}px`,
            maxWidth: "min(280px, calc(100vw - 24px))",
            backgroundColor: "var(--bg-elevated)",
            borderColor: "var(--border-subtle)",
          }}
        >
          {options.map((opt, idx) => {
            const isSelected = opt.value === value;
            const isHighlighted = idx === highlightedIndex;
            return (
              <li
                key={opt.value}
                role="option"
                aria-selected={isSelected}
              >
                <button
                  type="button"
                  tabIndex={-1}
                  onMouseEnter={() => setHighlightedIndex(idx)}
                  onClick={(e) => {
                    e.stopPropagation();
                    spawnClickRipple(e);
                    commitSelection(idx);
                  }}
                  className="ui-press ui-ripple-host flex min-h-[38px] w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] transition-colors"
                  style={{
                    backgroundColor: isSelected
                      ? "var(--surface-selected)"
                      : isHighlighted
                        ? "var(--surface-hover)"
                        : undefined,
                    color: isSelected ? "var(--accent)" : "var(--text-primary)",
                    fontWeight: isSelected ? 600 : 500,
                  }}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    {opt.icon && <span className="shrink-0">{opt.icon}</span>}
                    {opt.swatch && (
                      <span
                        aria-hidden="true"
                        className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3px] border"
                        style={{
                          backgroundColor: opt.swatch.bg,
                          borderColor: opt.swatch.accent,
                        }}
                      >
                        <span
                          className="h-2 w-2 rounded-[1px]"
                          style={{ backgroundColor: opt.swatch.accent }}
                        />
                      </span>
                    )}
                    <span className="truncate">{opt.label}</span>
                  </span>
                  {isSelected && (
                    <CheckGlyph size={13} className="shrink-0 text-[var(--accent)]" />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
