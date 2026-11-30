import clsx from "clsx";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Plus, Search } from "lucide-react";
import type { Exercise, ExerciseCategory, Measure } from "../../../shared/schemas";
import { isMainLift } from "../../../shared/session";
import { foldKey } from "../../../shared/text";
import { Sheet } from "../ui";
import { defaultWeighted, ExerciseFields, exerciseTag } from "./ExerciseFields";

/**
 * How the list shows an exercise that this add treats differently (adding to a superset): one
 * that can't be added (`disabled`: already in it, the main lift), or one that moves here from
 * elsewhere in the workout. The note takes the tag's place.
 */
export interface ExerciseMark {
  note: string;
  disabled: boolean;
}

/** Room kept under the form's end when it is brought into view. */
const REVEAL_MARGIN = 16;
/** How long after "+ Create" the form follows the panel's height (a keyboard going down). */
const REVEAL_SETTLE_MS = 1500;

/**
 * Brings the end of `el` (the create form, with Create & add) into view in its sheet's panel,
 * scrolling down no more than needed. A tap on "+ Create" in a phone sheet takes focus from the
 * search field, so the keyboard goes down after it and the panel gets its room back: until that
 * settles, each change of the panel's height reveals it again from the scroll it started at — so
 * the end state is the least scroll for the room the panel ends up with, not what a short panel
 * needed. A touch, wheel or press in the panel hands the scroll back to the person at once.
 * Returns the cleanup.
 */
function revealEnd(el: HTMLElement): () => void {
  const panel = el.closest<HTMLElement>('[role="dialog"]');
  if (!panel) return () => {};
  const from = panel.scrollTop;
  const reveal = () => {
    panel.scrollTop = from;
    const below = el.getBoundingClientRect().bottom + REVEAL_MARGIN - panel.getBoundingClientRect().bottom;
    if (below > 0) panel.scrollTop = from + below;
  };
  reveal();
  if (typeof ResizeObserver === "undefined") return () => {};
  const observer = new ResizeObserver(reveal);
  observer.observe(panel);
  const timer = setTimeout(() => stop(), REVEAL_SETTLE_MS);
  const handBack = ["touchstart", "wheel", "pointerdown"] as const;
  const stop = () => {
    observer.disconnect();
    clearTimeout(timer);
    for (const t of handBack) panel.removeEventListener(t, stop);
  };
  for (const t of handBack) panel.addEventListener(t, stop, { passive: true });
  return stop;
}

export function AddExerciseSheet({
  open,
  onClose,
  title,
  exercises,
  recentIds,
  marks,
  prefer,
  onPick,
  onCreate,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  exercises: ReadonlyArray<Exercise>;
  recentIds: number[];
  /** By exercise id. Marked ones that can be picked are listed first, those that can't last. */
  marks?: ReadonlyMap<number, ExerciseMark>;
  /**
   * Where the exercise goes prefers a category (Core's "+ Exercise": core): those are listed first,
   * then the others, the barbell lifts last (by recent use within each), and a new exercise is
   * created in it unless changed.
   */
  prefer?: ExerciseCategory;
  onPick: (ex: Exercise) => void;
  onCreate: (input: { name: string; category: ExerciseCategory; measure: Measure; weighted: boolean }) => Promise<void>;
}) {
  const [q, setQ] = useState("");
  const [category, setCategory] = useState<ExerciseCategory>(prefer ?? "accessory");
  const [measure, setMeasure] = useState<Measure>("reps");
  // Follows the measure and category (defaultWeighted) until the person picks; null = not picked.
  // A barbell lift is always weighted, like a main lift in the exercise library: no choice shown.
  const [weightedPick, setWeightedPick] = useState<boolean | null>(null);
  const loadChoice = !isMainLift({ tracksMax: false, category });
  const weighted = !loadChoice || (weightedPick ?? defaultWeighted(measure, category));
  const [busy, setBusy] = useState(false);
  // Open: from "+ Create" under the results, or once a choice is made in the form (so a typo that
  // matches nothing for a keystroke doesn't take the choices away with the next one). Kept while
  // the query is edited, gone with it.
  const [expanded, setExpanded] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const revealForm = useRef(false);
  const id = useId();

  const folded = useMemo(() => new Map(exercises.map((e) => [e.id, foldKey(e.name)])), [exercises]);
  const name = q.trim();
  const needle = name ? foldKey(name) : "";
  const list = useMemo(() => {
    // Matched with case, spacing, punctuation (a smart ’ or a straight ') and accents folded
    // away (`foldKey`). An archived exercise is listed only when the query matches it (picking it
    // restores it), so its name is never created a second time.
    const matched = needle ? exercises.filter((e) => folded.get(e.id)!.includes(needle)) : exercises.filter((e) => !e.archived);
    const tier = (e: Exercise) => {
      const m = marks?.get(e.id);
      return m ? (m.disabled ? 2 : 0) : e.archived ? 3 : 1;
    };
    const rank = (e: Exercise) => {
      const r = recentIds.indexOf(e.id);
      // Preferring a category (Core): that category, then the rest, the barbell lifts last.
      const preferred = !prefer || e.category === prefer ? 0 : e.category === "primary" && prefer !== "primary" ? 2e8 : 1e8;
      return tier(e) * 1e9 + preferred + (r === -1 ? 1e6 + e.id : r);
    };
    return [...matched].sort((a, b) => rank(a) - rank(b));
  }, [exercises, folded, needle, recentIds, marks, prefer]);

  // The same name, folded (an archived exercise's too), is never offered to be created.
  const exact = list.some((e) => folded.get(e.id) === needle);
  // Results first: with anything matching (even what can't be added here), creating is one quiet
  // row under the list that opens the form below it; with nothing matching, the form is all there
  // is, so it shows at once. An exact name offers no create.
  const offerCreate = !!name && !exact;
  const matched = list.length > 0;
  const formShown = offerCreate && (!matched || expanded);

  const search = (value: string) => {
    setQ(value);
    if (!value.trim()) setExpanded(false);
  };

  // Opened by a tap: the form comes into view (it can be below a long list); focus stays on the
  // row (a disclosure), which Enter or a tap closes again. Nothing above it moves.
  useLayoutEffect(() => {
    if (!expanded || !revealForm.current || !formRef.current) return;
    revealForm.current = false;
    return revealEnd(formRef.current);
  }, [expanded]);

  /** A choice made in the form keeps it open (see `expanded`). */
  const choose =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v);
      setExpanded(true);
    };

  // A fresh create card each time the sheet opens: Train keeps the sheet mounted, so the last
  // pick would otherwise carry over to the next exercise.
  const reset = () => {
    setQ("");
    setExpanded(false);
    setCategory(prefer ?? "accessory");
    setMeasure("reps");
    setWeightedPick(null);
  };
  useEffect(() => {
    if (!open) reset();
    // Opened for Core: a new exercise is created as core unless changed.
    else setCategory(prefer ?? "accessory");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, prefer]);

  const close = () => {
    reset();
    onClose();
  };

  return (
    // Search first: the field has focus (and a phone's keyboard is up) as the sheet opens. As tall
    // as a sheet gets (its max-h), never taller than the room above a keyboard: whatever the query
    // shows — a long list, two rows, the create form — the panel keeps its height, so the field
    // never moves as it is typed in (a shorter min let the panel shrink with the list).
    <Sheet open={open} onClose={close} title={title} initialFocus={searchRef} className="min-h-[min(88dvh,var(--sheet-room,88dvh))]">
      <div className="box-field flex items-center gap-3 rounded-2xl bg-white/[0.05] px-4 py-3">
        <Search size={16} className="text-mute" aria-hidden />
        <input
          aria-label="Search or create exercise"
          value={q}
          onChange={(e) => search(e.target.value)}
          placeholder="Search or create…"
          className="field field-plain flex-1 text-base"
          ref={searchRef}
        />
      </div>

      {matched && (
        <ul className="hairline-rows mt-4">
          {list.map((e) => {
            const mark = marks?.get(e.id);
            return (
              <li key={e.id}>
                <button
                  type="button"
                  // Can't be added here: aria-disabled (still read, with why) and does nothing.
                  aria-disabled={mark?.disabled || undefined}
                  aria-describedby={mark ? `${id}-mark-${e.id}` : undefined}
                  data-mark={mark ? (mark.disabled ? "disabled" : "moves") : undefined}
                  // The tag drops under the name (right-aligned) when both don't fit on one line.
                  className="tap flex w-full flex-wrap items-center justify-between gap-x-3 gap-y-1 py-3.5 text-left aria-disabled:cursor-default"
                  onClick={
                    mark?.disabled
                      ? undefined
                      : () => {
                          onPick(e);
                          search("");
                        }
                  }
                >
                  <span className={clsx("min-w-0 text-[0.9375rem] wrap-anywhere", mark?.disabled && "text-mute")}>{e.name}</span>
                  {mark ? (
                    <span id={`${id}-mark-${e.id}`} className={clsx("label ml-auto text-right", !mark.disabled && "text-glow")}>
                      {mark.note}
                    </span>
                  ) : (
                    <span className="label ml-auto text-right">
                      {exerciseTag(e)}
                      {e.archived && " · archived"}
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {offerCreate && matched && (
        // A row, not a card: what matches comes first. A disclosure for the form below it.
        <button
          type="button"
          id={`${id}-create-row`}
          aria-expanded={expanded}
          aria-controls={`${id}-create`}
          className="tap flex w-full items-center gap-3 py-3.5 text-left"
          onClick={(e) => {
            // Focus stays here (APG disclosure). A tap on a phone doesn't focus a button: this
            // takes focus from the search field too, so the keyboard goes down for the form.
            e.currentTarget.focus({ preventScroll: true });
            revealForm.current = !expanded;
            setExpanded(!expanded);
          }}
        >
          <Plus size={16} className="shrink-0 text-accent" aria-hidden />
          <span className="min-w-0 flex-1 text-[0.9375rem] wrap-anywhere">
            Create <span className="text-accent">“{name}”</span>
          </span>
          <ChevronDown size={14} aria-hidden className={clsx("shrink-0 text-mute transition-transform", expanded && "rotate-180")} />
        </button>
      )}

      {formShown && (
        <div
          ref={formRef}
          id={`${id}-create`}
          role="group"
          aria-labelledby={matched ? `${id}-create-row` : `${id}-create-title`}
          className={clsx("rounded-2xl bg-accent/[0.06] p-4 ring-1 ring-accent/20", matched ? "mt-1 [&>:first-child]:mt-0" : "mt-5")}
        >
          {!matched && (
            <div id={`${id}-create-title`} className="text-sm wrap-anywhere">
              Create <span className="text-accent">“{name}”</span>
            </div>
          )}
          <ExerciseFields
            idPrefix="new-ex"
            category={category}
            measure={measure}
            weighted={weighted}
            onCategory={choose(setCategory)}
            onMeasure={choose(setMeasure)}
            onWeighted={choose(setWeightedPick)}
          />
          <button
            type="button"
            disabled={busy}
            className="btn-primary mt-4 w-full"
            onClick={async () => {
              setBusy(true);
              try {
                await onCreate({ name, category, measure, weighted });
                reset();
              } finally {
                setBusy(false);
              }
            }}
          >
            <Plus size={16} /> Create & add
          </button>
        </div>
      )}
    </Sheet>
  );
}
