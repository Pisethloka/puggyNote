import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from "react";

const recentRipples = new WeakMap<HTMLElement, number>();

interface RippleCoords {
  clientX: number;
  clientY: number;
}

function triggerRippleOnHost(host: HTMLElement, coords: RippleCoords): void {
  if (typeof window === "undefined") return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  if (host.hasAttribute("disabled") || host.dataset.noRipple === "true") return;

  const now = performance.now();
  const prev = recentRipples.get(host) ?? 0;
  if (now - prev < 220) return;
  recentRipples.set(host, now);

  const rect = host.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;

  const isPointerCoordValid = coords.clientX !== 0 || coords.clientY !== 0;
  const x = isPointerCoordValid ? coords.clientX - rect.left : rect.width / 2;
  const y = isPointerCoordValid ? coords.clientY - rect.top : rect.height / 2;
  const diameter = Math.max(rect.width, rect.height) * 1.45;

  const wave = document.createElement("span");
  wave.className = "ui-ripple-wave";
  wave.setAttribute("aria-hidden", "true");
  wave.style.width = `${diameter}px`;
  wave.style.height = `${diameter}px`;
  wave.style.left = `${x - diameter / 2}px`;
  wave.style.top = `${y - diameter / 2}px`;

  host.appendChild(wave);
  const cleanup = () => {
    wave.remove();
  };
  wave.addEventListener("animationend", cleanup, { once: true });
  window.setTimeout(cleanup, 480);
}

/**
 * Spawns a single-shot silky ink ripple inside a `.ui-ripple-host` button
 * or row at the pointer position (falling back to element center for keyboard
 * activation). Deduplicates pointerdown + click and skips under reduced motion.
 */
export function spawnClickRipple(
  event: ReactMouseEvent<HTMLElement> | ReactPointerEvent<HTMLElement>
): void {
  const host = event.currentTarget;
  if (!host) return;
  triggerRippleOnHost(host, { clientX: event.clientX, clientY: event.clientY });
}

/**
 * Installs a passive document-level pointerdown listener so every `.ui-ripple-host`
 * responds immediately on press without waiting for mouseup/click.
 */
export function installGlobalClickMotion(): () => void {
  if (typeof document === "undefined") return () => {};
  const handlePointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    const target = event.target as HTMLElement | null;
    const host = target?.closest?.(".ui-ripple-host") as HTMLElement | null;
    if (!host) return;
    triggerRippleOnHost(host, { clientX: event.clientX, clientY: event.clientY });
  };
  document.addEventListener("pointerdown", handlePointerDown, { passive: true });
  return () => {
    document.removeEventListener("pointerdown", handlePointerDown);
  };
}
