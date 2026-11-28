/**
 * "Add to the day" (DESIGN A.5, mockups 06 and 06b): after the day's last section, one quiet chip
 * for each section the day doesn't have — `+ Metcon`, `+ Strength`, `+ Rehab` (only while a rehab
 * block is in force), `+ Zone 2` — in the day's order. It stands in for the old rest-day empty
 * state and its "Start a session anyway" buttons. A chip adds its section in its fixed place; the
 * screen moves focus to the new section's heading.
 *
 * What it adds is **view state** until something is logged in it (`useAddedSections`): Metcon,
 * Zone 2 and Rehab show as "Added for today" with Remove, and nothing is stored for them; once
 * something is logged, the day holds the section (data wins) on every device. Strength is the
 * exception: it saves the existing extra session ("Extra session"). An added section never changes
 * the plan, the checklist or a streak — each chip's accessible description says so (nothing is
 * printed under them).
 *
 * Nothing here moves under a finger: with nothing left to add the block isn't there at all, and
 * the screen holds which chips show while a field is typed in.
 */
import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import type { DaySection, SectionKey } from "../../../shared/sections";

/** The day's sections in their fixed order. */
export const SECTION_ORDER: readonly SectionKey[] = ["metcon", "strength", "rehab", "zone2"];

/** What each section is called. */
export const SECTION_TITLE: Record<SectionKey, string> = {
  metcon: "Metcon",
  strength: "Strength",
  rehab: "Rehab",
  zone2: "Zone 2",
};

/**
 * The sections the day can be given: those it has none of, in the day's order — Rehab only while
 * a rehab block is in force (`rehabInForce`); with none, rehab is set up on Program.
 */
export function addableSections(sections: ReadonlyArray<Pick<DaySection, "key">>, rehabInForce: boolean): SectionKey[] {
  const has = new Set(sections.map((s) => s.key));
  return SECTION_ORDER.filter((k) => !has.has(k) && (k !== "rehab" || rehabInForce));
}

// --- Added for the day: view state, remembered for the life of the page ----------------------

const remembered = new Map<string, readonly SectionKey[]>();
/** Forget every day's added sections (tests). */
export const forgetAddedSections = () => remembered.clear();

/**
 * The sections added to `date` on this page (view state: never saved). They are kept for the life
 * of the page — leaving Train for Today and coming back still shows them — and are per device. A
 * section added and then logged in stays here too, harmlessly: the day holds it by then.
 */
export function useAddedSections(date: string) {
  const [state, setState] = useState(() => ({ date, keys: remembered.get(date) ?? [] }));
  const keys = state.date === date ? state.keys : (remembered.get(date) ?? []);
  if (state.date !== date) setState({ date, keys });
  useEffect(() => {
    if (keys.length) remembered.set(date, keys);
    else remembered.delete(date);
  }, [date, keys]);
  const set = (fn: (keys: readonly SectionKey[]) => readonly SectionKey[]) =>
    setState((s) => (s.date === date ? { date, keys: fn(s.keys) } : s));
  return {
    added: keys,
    has: (key: SectionKey) => keys.includes(key),
    add: (key: SectionKey) => set((k) => (k.includes(key) ? k : [...k, key])),
    remove: (key: SectionKey) => set((k) => k.filter((x) => x !== key)),
  };
}

/** A chip's button, found again after the page changed (focus after Remove). */
export const addChip = (key: SectionKey) => document.querySelector<HTMLElement>(`[data-add-section="${key}"]`);

export function AddToDay({
  keys,
  onAdd,
  className,
}: {
  /** The sections offered (`addableSections`), in order. None: nothing is rendered. */
  keys: readonly SectionKey[];
  onAdd: (key: SectionKey) => void;
  className?: string;
}) {
  if (!keys.length) return null;
  return (
    <section aria-labelledby="add-to-the-day" data-add-to-day="" className={className}>
      <div className="mb-4 flex items-center gap-3">
        <h2 id="add-to-the-day" className="label shrink-0">
          Add to the day
        </h2>
        <div className="rule min-w-4 flex-1" />
      </div>
      <ul className="flex flex-wrap gap-2">
        {keys.map((key) => (
          <li key={key}>
            <button
              type="button"
              data-add-section={key}
              aria-label={`Add ${SECTION_TITLE[key]} to the day`}
              aria-describedby="add-to-the-day-note"
              onClick={() => onAdd(key)}
              className="tap inline-flex min-h-11 items-center gap-2 rounded-full py-1.5 pr-3.5 pl-2 text-[0.9375rem] text-fg-2 shadow-[inset_0_0_0_1px_var(--hairline)] active:bg-white/[0.04]"
            >
              <span aria-hidden className="grid h-6 w-6 place-items-center rounded-full border border-dashed border-accent/60 text-accent">
                <Plus size={12} strokeWidth={2.5} />
              </span>
              {SECTION_TITLE[key]}
            </button>
          </li>
        ))}
      </ul>
      {/* Said to a screen reader with each chip, not printed under them: the day stays uncluttered. */}
      <p id="add-to-the-day-note" hidden>
        Logged like a planned section. It doesn't change the plan or the streak.
      </p>
    </section>
  );
}
