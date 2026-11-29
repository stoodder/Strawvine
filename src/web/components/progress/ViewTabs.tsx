import clsx from "clsx";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Segmented } from "../ui";

/** Progress's views, in tab order. The first is the default (`/progress`); the others are `?view=<id>`. */
export const PROGRESS_VIEWS = [
  { id: "week", label: "Week" },
  { id: "body", label: "Body" },
  { id: "fuel", label: "Fuel" },
  { id: "activity", label: "Activity" },
  { id: "strength", label: "Strength" },
] as const;
export type ProgressView = (typeof PROGRESS_VIEWS)[number]["id"];

/** The view a `?view=` value names; anything else (or nothing) is the week. */
export function viewFromParam(value: string | null): ProgressView {
  return PROGRESS_VIEWS.find((v) => v.id === value)?.id ?? "week";
}

const LAST_VIEW_KEY = "strawvine:progress-view";

/**
 * The view last shown, for this browser session (sessionStorage: gone with the tab or the Home
 * Screen app's process). Storage may be unavailable (private mode, blocked): then nothing is
 * remembered, quietly.
 */
export function rememberProgressView(view: ProgressView): void {
  try {
    sessionStorage.setItem(LAST_VIEW_KEY, view);
  } catch {
    // Not remembered: Progress opens on Week.
  }
}

/** The remembered view, or null when there is none (or it names no view any more). */
export function recallProgressView(): ProgressView | null {
  try {
    const stored = sessionStorage.getItem(LAST_VIEW_KEY);
    return PROGRESS_VIEWS.find((v) => v.id === stored)?.id ?? null;
  } catch {
    return null;
  }
}

export const PROGRESS_PANEL_ID = "progress-panel";
export const progressTabId = (view: ProgressView) => `progress-tab-${view}`;

/**
 * The segmented control under Progress's header: a tablist that stays in reach while the view
 * scrolls. It sticks just under the safe area (the notch / status bar of the Home Screen app) and,
 * once stuck, sits on an ink backing that also covers that safe area, so charts never show through
 * the clock. Too narrow for five tabs (a small phone, 200 % zoom), it scrolls sideways inside
 * itself — the page never does — and keeps the selected tab in sight.
 *
 * The tabs are ui.tsx's `Segmented` as a tablist (the ARIA pattern with automatic activation: one
 * tab stop, ← → Home End move and select). The panel (`PROGRESS_PANEL_ID`) is rendered by the
 * screen.
 */
export function ViewTabs({ view, onChange }: { view: ProgressView; onChange: (view: ProgressView) => void }) {
  const mark = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [stuck, setStuck] = useState(false);
  const mounted = useRef(false);

  /** The page scroll at which the bar starts to stick: its place in the flow (the mark above it) less its sticky offset. */
  const stuckAt = () => {
    const m = mark.current;
    const el = bar.current;
    if (!m || !el) return null;
    return m.getBoundingClientRect().top + window.scrollY - (parseFloat(getComputedStyle(el).top) || 0);
  };

  useEffect(() => {
    const measure = () => {
      const at = stuckAt();
      setStuck(at !== null && window.scrollY > at + 0.5);
    };
    measure();
    window.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, []);

  useLayoutEffect(() => {
    // The selected tab, centred when the control scrolls inside itself.
    const l = list.current;
    const tab = l?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (l && tab && l.scrollWidth > l.clientWidth) l.scrollLeft = tab.offsetLeft - (l.clientWidth - tab.offsetWidth) / 2;
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    // A new view starts at its top: when the page was scrolled into the old one (the bar is
    // stuck), go back to where the bar just sticks, the view's top under it. Never scrolls down.
    const at = stuckAt();
    if (at !== null && window.scrollY > at + 1) window.scrollTo(0, at);
  }, [view]);

  return (
    <>
      {/* Marks the bar's place in the flow (once stuck, the bar itself can't tell where it came from). */}
      <div ref={mark} aria-hidden />
      <div ref={bar} data-stuck={stuck ? "" : undefined} className="sticky top-[env(safe-area-inset-top)] z-30 -mx-5 px-5 py-2">
        {/* The backing: only once stuck, reaching up over the safe area, fading out below. */}
        <div
          aria-hidden
          className={clsx(
            "pointer-events-none absolute inset-x-0 -top-[env(safe-area-inset-top)] -bottom-3 bg-gradient-to-b from-ink-950 from-[calc(100%-0.75rem)] to-transparent transition-opacity duration-200 motion-reduce:transition-none",
            stuck ? "opacity-100" : "opacity-0",
          )}
        />
        <Segmented
          label="Progress views"
          options={PROGRESS_VIEWS.map((v) => ({ value: v.id, label: v.label }))}
          value={view}
          onChange={onChange}
          tabs={{ id: progressTabId, panel: PROGRESS_PANEL_ID }}
          wide
          listRef={list}
        />
      </div>
    </>
  );
}
