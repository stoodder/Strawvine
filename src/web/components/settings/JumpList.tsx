/** A long page's sections as a jump list under the title (Settings, Program). */
import { useEffect } from "react";
import { useLocation, type Location } from "react-router";

/**
 * The section an anchor names: the element of that id. Train's rehab sections are also found by their block
 * (`[data-rehab-section]`) whatever ids the day gives them (`rehab` for a day's only one, else `rehab-<id>`):
 * `rehab-<id>` is that block's section, and a bare `rehab` the first rehab section.
 */
function sectionFor(id: string): HTMLElement | null {
  const el = document.getElementById(id);
  if (el) return el;
  const block = id === "rehab" ? "" : id.startsWith("rehab-") ? `="${CSS.escape(id.slice("rehab-".length))}"` : null;
  return block === null ? null : document.querySelector<HTMLElement>(`[data-rehab-section${block}] section[id]`);
}

/** Scroll a section (`<Section id>`) into view and continue from its heading. */
export function jumpToSection(id: string, opts: { smooth?: boolean } = {}): boolean {
  const section = sectionFor(id);
  if (!section) return false;
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  section.scrollIntoView?.({ behavior: opts.smooth && !reduce ? "smooth" : "auto", block: "start" });
  // Keyboard and screen-reader users continue from the section's heading.
  section.querySelector<HTMLElement>("[data-section-heading]")?.focus({ preventScroll: true });
  return true;
}

/**
 * Arriving at `/program#layout` (a link, a redirect, a reload): bring that section in. The router
 * and the browser look for the anchor before a screen that loads on demand has rendered, so the
 * screen does it itself. A link followed from inside a sheet waits until the sheet has let go of
 * the page — closing, it puts the scroll position and focus back where they were. A section that
 * isn't there yet (a cold load: Train's rehab comes with the day's data, a moment after the page)
 * is jumped to as it arrives — for a few seconds at most, and never once the page is put to use
 * (a touch, a key, the wheel): nothing moves under the person.
 */
export function useJumpToHash() {
  const { hash, key } = useLocation();
  useEffect(() => {
    if (hash.length < 2) return;
    let id: string;
    try {
      id = decodeURIComponent(hash.slice(1));
    } catch {
      return;
    }
    const html = document.documentElement;
    const locked = () => "scrollLocked" in html.dataset;
    if (!locked()) return jumpWhenThere(id);
    let stopWaiting = () => {};
    const unlocked = new MutationObserver(() => {
      if (locked()) return;
      unlocked.disconnect();
      stopWaiting = jumpWhenThere(id);
    });
    unlocked.observe(html, { attributes: true, attributeFilter: ["data-scroll-locked"] });
    return () => {
      unlocked.disconnect();
      stopWaiting();
    };
  }, [hash, key]);
}

/** How long a section that isn't there yet is waited for. */
const ARRIVAL_WAIT_MS = 4000;
/** The page put to use: a section arriving after this is left where it lands. */
const IN_USE = ["pointerdown", "touchstart", "keydown", "wheel"] as const;

/** Jump to the section now, else as it arrives (see `useJumpToHash`). Returns what stops the wait. */
function jumpWhenThere(id: string): () => void {
  if (jumpToSection(id)) return () => {};
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    arrived.disconnect();
    window.clearTimeout(timer);
    for (const t of IN_USE) window.removeEventListener(t, stop, true);
  };
  const arrived = new MutationObserver(() => {
    if (jumpToSection(id)) stop();
  });
  arrived.observe(document.body, { childList: true, subtree: true });
  const timer = window.setTimeout(stop, ARRIVAL_WAIT_MS);
  for (const t of IN_USE) window.addEventListener(t, stop, { capture: true, passive: true });
  return stop;
}

/** This page load: a cold start or a reload is another. */
const LOAD = Date.now().toString(36);

/**
 * The key `<ScrollRestoration>` saves and restores positions by (App.tsx). A location with a hash is this page
 * load's only: a cold load or a reload of `/train#zone2` lands on its section (the hash, then `useJumpToHash`) — not
 * on a position saved by an earlier load, which would win over the hash (the first location of every load has the
 * key "default", so a cold `/train#zone2` was put back where the "/" before it was left). Back and Forward within a
 * load still return each entry to where it was left. Without a hash, the router's own key.
 */
export const scrollRestorationKey = (location: Pick<Location, "key" | "hash">): string =>
  location.hash ? `${location.key}${location.hash}@${LOAD}` : location.key;

export function JumpList({ label, items }: { label: string; items: ReadonlyArray<readonly [id: string, name: string]> }) {
  return (
    <nav aria-label={label} className="mt-4 -ml-1.5">
      {/* On a phone, three tidy columns (six sections: two rows) rather than a ragged wrap; one
          row when there's room, and a plain wrap when zoomed in so far that three don't fit. */}
      <ul className="flex flex-wrap items-center gap-x-3 min-[20rem]:max-[28rem]:grid min-[20rem]:max-[28rem]:grid-cols-3">
        {items.map(([id, name]) => (
          <li key={id}>
            <a
              href={`#${id}`}
              // Underlined (a hairline under the word), so the items read as links, not labels.
              className="label inline-flex min-h-11 items-center px-1.5 text-fg-2 underline decoration-white/25 decoration-1 underline-offset-[5px] hover:decoration-accent"
              onClick={(e) => {
                if (!jumpToSection(id, { smooth: true })) return;
                e.preventDefault();
                history.replaceState(history.state, "", `#${id}`);
              }}
            >
              {name}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
