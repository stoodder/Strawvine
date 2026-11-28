/**
 * The strength part of a Train day: the main lift (swap / skip / skip rest, plates, AMRAP, its
 * folded row), "add a main lift" on a day whose plan has none, what stands in for a main lift that
 * can't be calculated, and the accessories (`ExerciseBlockList`) with "+ Exercise" and Reorder.
 *
 * On the training day (flag `trainDay`: the screen passes `section`, `core` and `skips`) it is the
 * day's numbered Strength section (DESIGN A.2, A.4, A.10, mockups 01 and 03): a `DaySection` head
 * ("02 Strength · 3,630 lb moved" — the plan's label only when the page's title isn't it — its
 * hairline and Skip; finished, a lit check and any AMRAP beaten or new max in gold), then three
 * subsections — Main lift, Accessories and Core — each label row with its state and count ("2/6",
 * DONE, NOT TODAY) and, while nothing in it is logged, "0/3 · Skip". A subsection or the section
 * skipped shows one muted line (what it held) and Bring back. Accessories and Core each end in
 * their own "+ Exercise" (adding into that subsection), Reorder at Accessories' foot — not on a
 * record (a finished session, a past day), where an empty subsection isn't shown at all. Whether a
 * part shows as Not today holds while a field is typed in (`useHeldSkip`).
 *
 * It holds no state and saves nothing: the screen derives the main lift (`MainLiftView`) and owns
 * the sheets, the commit and focus; the controls here call `mainActions` / `blockActions`.
 */
import clsx from "clsx";
import type { ReactNode } from "react";
import { Fragment, useId } from "react";
import { Link } from "react-router";
import { ArrowLeftRight, ArrowUpDown, Plus, SkipForward, X } from "lucide-react";
import type { Block, BlockExercise, Exercise, MaxEntry, Session, SetEntry } from "../../../shared/schemas";
import type { DaySection as DaySectionInfo, ScopeState } from "../../../shared/sections";
import type { mainLiftSwap, SetCounts } from "../../../shared/session";
import { MAX_BLOCKS, MAX_SETS } from "../../../shared/sessionStructure";
import { fmt } from "../../lib/format";
import { SECTION_STATE } from "../sections/LogSection";
import { Empty, Section } from "../ui";
import { DaySection } from "./DaySection";
import { ExerciseBlockList, foldedItems, type BlockActions, type BlockListContext, type ExerciseHint } from "./ExerciseBlockList";
import { Foldable, FoldedBlock, FoldToggle } from "./FoldedBlock";
import { useHeldSkip } from "./heldSkip";
import { programStartSentence, type MainLiftNotice } from "./programLink";
import type { SectionProps } from "./sectionProps";
import { repScheme, type SetRef } from "./sessionEdit";
import { MainSetRow } from "./SetControls";
import { Plates } from "./SetSheets";

/** "1 set", "3 sets". */
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The main lift as the screen derives it for the day (nothing here is stored apart from the session). */
export interface MainLiftView {
  /** The session's main block, if it has one. */
  block: Block | undefined;
  /** Its exercise, with its sets. */
  ex: BlockExercise | undefined;
  exId: number | undefined;
  name: string;
  /** The lift's max now (none: the max the session was built on is shown). */
  max: MaxEntry | null;
  /** A set of it is logged. */
  started: boolean;
  /** Skipped today: one dimmed row, counting toward nothing. */
  skipped: boolean;
  /** Every set it holds is logged (never in a preview): it can fold. */
  done: boolean;
  /** Sets the program prescribed for this session's week; any beyond are added back-off sets. */
  plannedCount: number;
  /** Prescribed sets it no longer holds ("Skip rest"): its folded row says so. */
  skippedMain: number;
  /** Its sets still open. */
  openMain: number;
  /** Its next open set: the one the plates under the rows are for. */
  nextMain: SetEntry | null;
  /** Prescribed sets the session no longer holds, which "Restore" brings back. */
  missingMain: ReadonlyArray<SetEntry>;
  /** Swapped for this session (`mainLiftSwap`). */
  swap: ReturnType<typeof mainLiftSwap>;
  /** Added for this session to a day whose plan has none (`mainLiftAdded`): the lift, else null. */
  added: number | null;
  /** A main lift can be added for this session (the day's plan has none). */
  canAdd: boolean;
  /** In place of a main lift the day has no sets for (`mainLiftNotice`). */
  notice: MainLiftNotice | null;
}

/** What the main lift's controls do (each through the screen). */
export interface MainLiftActions {
  /** A lift's max sheet. */
  onSetMax: (exerciseId: number) => void;
  /** The swap sheet (or, with no main lift, the add sheet). */
  onSwap: () => void;
  /** Take out the main lift added for this session. */
  onRemoveAdded: () => void;
  /** Skip the main lift for today, or unskip it. */
  onSkip: (skip: boolean) => void;
  /** Stop it part-way: its open sets leave the session. */
  onSkipRest: () => void;
  /** Bring back the prescribed sets skipped. */
  onRestore: () => void;
  /** A back-off set. */
  onAddSet: () => void;
  /** An AMRAP set's values: the rep counter. */
  onAmrap: (ref: SetRef) => void;
}

/** The accessories subsection: its blocks and its foot. */
export interface AccessoriesView {
  blocks: ReadonlyArray<Block>;
  /** A main-lift day of a later plan that nothing carries into: said once, while unsaved. */
  newProgramDay: boolean;
  /** The session holds its most blocks: "+ Exercise" is off. */
  blocksFull: boolean;
  /** "+ Exercise": the add sheet. */
  onAdd: () => void;
  /** "Reorder": the workout order sheet. */
  onReorder: () => void;
}

/** Strength's Core subsection (the training day): its blocks and its own "+ Exercise". */
export interface CoreView {
  blocks: ReadonlyArray<Block>;
  /** "+ Exercise" under Core: the add sheet, adding into Core. */
  onAdd: () => void;
}

/** What "Not today" can apply to in Strength. */
export type StrengthScope = "strength" | "accessories" | "core";

/** Not today / Bring back of Strength and its subsections (`scopeState`, sections.ts), through the screen. */
export interface StrengthSkips {
  strength: ScopeState;
  accessories: ScopeState;
  core: ScopeState;
  onSkip: (scope: StrengthScope) => void;
  onBringBack: (scope: StrengthScope) => void;
}

export interface StrengthSectionProps extends SectionProps {
  /** The session as the screen shows it (`effectiveSession`). */
  session: Session;
  exById: (id: number) => Exercise | undefined;
  /** Program's back control returns to the day it was opened from. */
  toProgram: { from: string };
  main: MainLiftView;
  mainActions: MainLiftActions;
  accessories: AccessoriesView;
  /** What every block list on the page reads (letters run through the page). */
  list: BlockListContext;
  blockActions: BlockActions;
  /** The progression hint to show under an accessory, if any. */
  hintFor?: (e: BlockExercise) => ExerciseHint | null;
  /**
   * Strength as the training day has it (`daySections`): with it the section is the day's own —
   * its head (numbered when given `index`; a day of one section has none), subsections, Core and
   * Not today. Absent: Train as before.
   */
  section?: DaySectionInfo;
  /** The page's title (the h1): the head's meta doesn't repeat it (the plan's label, when it is the title). */
  pageTitle?: string;
  /** Strength's sets logged / to log (`strengthCounts`): the head's count and hairline. */
  counts?: SetCounts;
  /** What Strength moved (`strengthVolume`): the head's meta. */
  volume?: number;
  /** The Core subsection (with `section`). */
  core?: CoreView;
  /** Not today and Bring back (with `section`). */
  skips?: StrengthSkips;
  /** What follows strength's own content (Finish strength, Reset to plan). */
  children?: ReactNode;
  /**
   * Mark where the exercises end (`data-fold-end`, one per page) after strength's lists — default
   * true; false when the screen marks the end of the day's sections itself.
   */
  foldEnd?: boolean;
}

/** A subsection's label row and body inside a day section (an h3 under the section's h2). */
function Subsection({ label, right, children }: { label: string; right?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-10 first:mt-0" data-subsection={label.toLowerCase()}>
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h3 className="label shrink-0">{label}</h3>
        <div className="rule min-w-4 flex-1" />
        {right && <div className="ml-auto flex shrink-0 items-center">{right}</div>}
      </div>
      {children}
    </section>
  );
}

/** "Hanging knee raise · Weighted plank": what a part skipped held, for its one muted line. */
export const heldNames = (blocks: ReadonlyArray<Block>, exName: (id: number) => string): string =>
  blocks.flatMap((b) => b.exercises.map((e) => exName(e.exerciseId))).join(" · ");

/**
 * The highlight of a finished Strength, for the head's meta in gold (the recap's AMRAP or PR line,
 * DESIGN A.6): a new max applied ("New max +5 lb"), else the AMRAP that beat its target by most
 * ("AMRAP +2 reps"). Null when there is none: an AMRAP at its target is no PR. Skipped work counts
 * for nothing.
 */
export function strengthHighlight(session: Pick<Session, "blocks">): string | null {
  let bump = 0;
  let over = 0;
  for (const b of session.blocks) {
    if (b.skipped || (b.kind !== "primary" && b.kind !== "accessory")) continue;
    for (const e of b.exercises) {
      if (e.skipped) continue;
      for (const s of e.sets) {
        if (!s.amrap || !s.done || s.reps === null) continue;
        bump = Math.max(bump, s.appliedProgressionLb ?? 0);
        if (s.targetReps !== null) over = Math.max(over, s.reps - s.targetReps);
      }
    }
  }
  if (bump > 0) return `New max +${fmt(bump)} lb`;
  return over > 0 ? `AMRAP +${plural(over, "rep")}` : null;
}

/**
 * The right of a subsection's label row: its state ("2/6", DONE, NOT TODAY) and, while nothing in
 * it is logged, "Skip" — the quiet mono action of the main lift's SKIP ("0/3 · Skip").
 */
function SubState({
  label,
  state,
  skipped,
  onSkip,
}: {
  label: string;
  state: ScopeState;
  /** Shown as Not today (held while typing). */
  skipped: boolean;
  onSkip?: () => void;
}) {
  if (skipped) return <span className="label">Not today</span>;
  if (!state.exercises) return null;
  const { done, total } = state.counts;
  return (
    <>
      {state.status === "done" ? (
        <span className="label text-accent">Done</span>
      ) : (
        <span className="label num">
          <span aria-hidden>{`${done}/${total}`}</span>
          <span className="sr-only">{`${done} of ${total} sets`}</span>
        </span>
      )}
      {onSkip && (
        <>
          <span className="label px-1.5" aria-hidden>
            ·
          </span>
          <button
            type="button"
            aria-label={`Skip ${label}`}
            data-skip-scope={label.toLowerCase()}
            className="tap label -my-3 -mr-2 inline-flex min-h-11 items-center px-2 whitespace-nowrap text-mute"
            onClick={onSkip}
          >
            Skip
          </button>
        </>
      )}
    </>
  );
}

/** A part skipped today: what it held, on one muted line, and Bring back. */
function SkippedRow({ label, names, onBringBack }: { label: string; names: string; onBringBack?: () => void }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3" data-skipped-row={label.toLowerCase()}>
      <span className="min-w-0 truncate text-[0.9375rem] text-mute">{names}</span>
      {onBringBack && (
        <button
          type="button"
          aria-label={`Bring back ${label}`}
          data-bring-back={label.toLowerCase()}
          className="tap label -mr-2 inline-flex min-h-11 shrink-0 items-center px-2 whitespace-nowrap text-accent"
          onClick={onBringBack}
        >
          Bring back
        </button>
      )}
    </div>
  );
}

/** The foot of a subsection on the training day: "+ Exercise" (into it) on the left, Reorder on the right. */
function SubFoot({
  label,
  onAdd,
  blocksFull,
  fullId,
  onReorder,
}: {
  label: string;
  onAdd: () => void;
  blocksFull: boolean;
  fullId: string;
  onReorder?: () => void;
}) {
  return (
    <div className="flex min-h-11 flex-wrap items-center gap-x-4">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={`Add exercise to ${label}`}
        aria-describedby={blocksFull ? fullId : undefined}
        disabled={blocksFull}
        data-add-to={label.toLowerCase()}
        className="tap label -ml-2 inline-flex min-h-11 items-center gap-1.5 px-2 whitespace-nowrap text-accent disabled:text-mute disabled:opacity-60"
        onClick={onAdd}
      >
        <Plus size={12} aria-hidden /> Exercise
      </button>
      {blocksFull && (
        <span id={fullId} className="text-xs text-mute">
          A session holds up to {MAX_BLOCKS} blocks
        </span>
      )}
      {onReorder && (
        <button
          type="button"
          aria-haspopup="dialog"
          aria-label="Reorder workout"
          data-reorder
          className="tap label ml-auto -mr-2 inline-flex min-h-11 items-center gap-1.5 px-2 text-mute"
          onClick={onReorder}
        >
          <ArrowUpDown size={12} aria-hidden /> Reorder
        </button>
      )}
    </div>
  );
}

export function StrengthSection({
  day,
  session,
  exById,
  toProgram,
  main,
  mainActions,
  accessories,
  list,
  blockActions,
  hintFor,
  section,
  pageTitle,
  counts,
  volume = 0,
  core,
  skips,
  index,
  current,
  anchor,
  folded: sectionFolded,
  children,
  foldEnd: markFoldEnd = true,
}: StrengthSectionProps) {
  const { today, isToday, isPreview, isRecord, weekday } = day;
  const { letters, exName, exWeighted, folded } = list;
  /** What the day's lists read: the training day's words for a skipped exercise. */
  const dayList: BlockListContext = section ? { ...list, dayMode: true } : list;
  const {
    block: primaryBlock,
    ex: primaryEx,
    exId: primaryExId,
    name: primaryName,
    max: primaryMax,
    started: primaryStarted,
    skipped: primarySkipped,
    done: primaryDone,
    plannedCount,
    skippedMain,
    openMain,
    nextMain,
    missingMain,
    swap,
    added,
    canAdd: canAddMain,
    notice: mainNotice,
  } = main;
  const hintId = useId();
  // The training day: whether each part shows as Not today holds while a field is typed in.
  const dayMode = !!section;
  const strengthSkip = useHeldSkip(skips?.strength.status === "skipped", `${day.date}:strength`);
  const accSkip = useHeldSkip(skips?.accessories.status === "skipped", `${day.date}:accessories`);
  const coreSkip = useHeldSkip(skips?.core.status === "skipped", `${day.date}:core`);
  const skipAction = (scope: StrengthScope, held: ReturnType<typeof useHeldSkip>) =>
    skips && !isPreview && skips[scope].canSkip
      ? () => {
          held.ask(true);
          skips.onSkip(scope);
        }
      : undefined;
  const bringBackAction = (scope: StrengthScope, held: ReturnType<typeof useHeldSkip>) =>
    skips && !isPreview
      ? () => {
          held.ask(false);
          skips.onBringBack(scope);
        }
      : undefined;
  /** A subsection's label row: the ui Section as ever, an h3 under the day section's head. */
  const Sub = dayMode ? Subsection : Section;
  /** Where the exercises end: everything after it moves as one when blocks fold (folds.ts `foldInPlace`). One per page. */
  const foldEnd = markFoldEnd ? <div data-fold-end="" /> : null;
  const coreBlocks = core?.blocks ?? [];
  // A record (a finished session, a past day, a preview) adds nothing: an empty subsection has nothing to show.
  const showCore = dayMode && !!core && (!isRecord || coreBlocks.length > 0 || coreSkip.shown);
  const showAccessories = !isRecord || accessories.blocks.length > 0 || accSkip.shown || accessories.newProgramDay;

  const body = (
    <>
      {/* Main lift */}
      {primaryBlock && primaryEx && primaryExId != null && (
        <Sub
          label="Main lift"
          right={
            isPreview ? (
              <span className="label text-mute">
                max <span className="num text-fg-2">{fmt(primaryMax?.valueLb ?? session.primaryMaxLb, 0)}</span>
              </span>
            ) : (
              <button
                type="button"
                aria-haspopup="dialog"
                className="label -mx-2 -my-3.5 px-2 py-3.5 text-mute"
                onClick={() => mainActions.onSetMax(primaryExId)}
              >
                max <span className="num text-fg-2">{fmt(primaryMax?.valueLb ?? session.primaryMaxLb, 0)}</span>
              </button>
            )
          }
        >
          {primarySkipped ? (
            // Skipped today: one dimmed row; its sets count toward nothing until it's unskipped.
            <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3">
              <div className="min-w-0 truncate text-[0.9375rem] text-mute">{primaryName}</div>
              <div className="ml-auto flex shrink-0 flex-wrap items-center justify-end">
                <span className="label">
                  {dayMode ? (
                    "Not today"
                  ) : (
                    <>
                      Skipped<span className="max-[16rem]:hidden"> today</span>
                    </>
                  )}
                </span>
                {!isPreview && (
                  <>
                    <span className="label px-1.5" aria-hidden>
                      ·
                    </span>
                    <button
                      type="button"
                      aria-label={`${dayMode ? "Bring back" : "Unskip"} ${primaryName}`}
                      data-main-control="unskip"
                      className="tap label -mr-2 min-h-11 px-2 whitespace-nowrap text-accent"
                      onClick={() => mainActions.onSkip(false)}
                    >
                      {dayMode ? "Bring back" : "Unskip"}
                    </button>
                  </>
                )}
              </div>
            </div>
          ) : (
            // Done (every set it still holds is logged), the main lift can show as one row: its sets in a
            // line, the AMRAP with its tag. Keyed by the block: another day's main lift is another one.
            <Foldable
              key={primaryBlock.id}
              id={primaryBlock.id}
              done={primaryDone}
              folded={folded(primaryBlock.id)}
              summary={
                <FoldedBlock
                  blockId={primaryBlock.id}
                  items={foldedItems(primaryBlock, letters, exName, exWeighted)}
                  size="main"
                  // Gold as on the AMRAP's own row: it beat its target.
                  tone={
                    foldedItems(primaryBlock, letters, exName, exWeighted).some((it) =>
                      it.summary.parts.some((p) => p.tag?.tone === "gold"),
                    )
                      ? "gold"
                      : "accent"
                  }
                  // Sets skipped ("Skip rest") aren't logged: the row says so in place of "all sets logged".
                  status={skippedMain ? `${plural(skippedMain, "set")} skipped` : undefined}
                  record={isRecord}
                  onOpen={() => blockActions.onFold(primaryBlock.id, false)}
                />
              }
            >
              {/* The name gives way (truncated; its full name stays in the accessible name and the set rows) so
                      "swap" and "skip" / "skip rest" keep one line beside it at 320 px with a long name. */}
              <div className="mb-4 flex items-center justify-between gap-x-3">
                <div className="flex min-w-0 flex-wrap items-baseline gap-x-3">
                  {primaryDone ? (
                    // The name folds it again (the toggle's 44 px reach past the line is cancelled, so the header keeps its height).
                    <FoldToggle
                      blockId={primaryBlock.id}
                      size="main"
                      className="-my-1.5 max-w-full min-w-0"
                      status={skippedMain ? `${plural(skippedMain, "set")} skipped` : undefined}
                      onFold={() => blockActions.onFold(primaryBlock.id, true)}
                    >
                      <span className="block min-w-0 truncate text-2xl font-light">{primaryName}</span>
                    </FoldToggle>
                  ) : (
                    <div data-main-name className="max-w-full min-w-0 truncate text-2xl font-light">
                      {primaryName}
                    </div>
                  )}
                  {session.deload && (
                    <span className="label whitespace-nowrap text-fg-2">
                      deload · {repScheme(primaryEx.sets.slice(0, plannedCount).map((s) => s.targetReps))}
                    </span>
                  )}
                </div>
                {!isPreview && !session.completedAt && (
                  <span className="-my-2 -mr-2 ml-auto flex shrink-0 items-center">
                    {/* Another lift for this session only (equipment, timing): the day keeps its accessories.
                            Always reachable while the session is open; once a set is logged the sheet says why not. */}
                    <button
                      type="button"
                      onClick={mainActions.onSwap}
                      aria-haspopup="dialog"
                      aria-label={`Swap ${primaryName} for another lift`}
                      data-main-control="swap"
                      className="tap label inline-flex min-h-11 items-center justify-center gap-1.5 px-2 whitespace-nowrap text-mute"
                    >
                      <ArrowLeftRight size={12} aria-hidden className="max-[399px]:hidden" />
                      swap
                    </button>
                    {/* A main lift added for this session (the day's plan has none) comes out again, nothing logged in it. */}
                    {added !== null && !primaryStarted && (
                      <button
                        type="button"
                        onClick={mainActions.onRemoveAdded}
                        aria-label={`Remove ${primaryName} from this session`}
                        data-main-control="remove"
                        className="tap label inline-flex min-h-11 items-center gap-1.5 px-2 whitespace-nowrap text-mute"
                      >
                        <X size={12} aria-hidden className="max-[399px]:hidden" /> remove
                      </button>
                    )}
                    {/* Injury or fatigue: skip the main lift for today (nothing logged in it yet), or
                            the rest of it once some sets are in (those still count). */}
                    {added === null && !primaryStarted && (
                      <button
                        type="button"
                        onClick={() => mainActions.onSkip(true)}
                        aria-label={`Skip ${primaryName} today`}
                        data-main-control="skip"
                        className="tap label inline-flex min-h-11 items-center gap-1.5 px-2 whitespace-nowrap text-mute"
                      >
                        <SkipForward size={12} aria-hidden className="max-[399px]:hidden" /> skip
                      </button>
                    )}
                    {primaryStarted && openMain > 0 && (
                      <button
                        type="button"
                        onClick={mainActions.onSkipRest}
                        aria-label={`Skip rest of ${primaryName} today`}
                        data-main-control="skip-rest"
                        className="tap label inline-flex min-h-11 items-center gap-1.5 px-2 whitespace-nowrap text-mute"
                      >
                        <SkipForward size={12} aria-hidden className="max-[399px]:hidden" /> skip rest
                      </button>
                    )}
                  </span>
                )}
              </div>
              {/* Swapped for this session: which lift the plan had (the plan itself doesn't change). */}
              {swap && (
                <p data-swapped className="-mt-3 mb-4 text-xs text-mute">
                  In place of <span className="text-fg-2">{exName(swap.from)}</span> · this session only
                </p>
              )}
              {/* Added for this session: the day's plan has no main lift (the plan itself doesn't change). */}
              {added !== null && (
                <p data-added className="-mt-3 mb-4 text-xs text-mute">
                  Added for this session
                </p>
              )}
              <ul aria-label={`${primaryName} sets`}>
                {primaryEx.sets.map((s, i) => {
                  const ref = { blockId: primaryBlock.id, exIdx: 0, setId: s.id };
                  return (
                    <MainSetRow
                      key={s.id}
                      dataSet={s.id}
                      exerciseName={primaryName}
                      index={i}
                      set={s}
                      extra={i >= plannedCount}
                      preview={isPreview}
                      record={isRecord}
                      onCheck={() => blockActions.onCheck(ref)}
                      // An AMRAP is edited where it's counted (reps, load, the max bump).
                      onEdit={() => (s.amrap ? mainActions.onAmrap(ref) : blockActions.onEditSet(ref))}
                    />
                  );
                })}
              </ul>
              <div className="mt-1 flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1">
                {/* What to load for the next open set — named, so it's clear which row the plates are for.
                        The plates give way (down to 9rem, wrapping among themselves) before "+ set"
                        is pushed onto a line of its own. */}
                <Plates
                  className="min-w-0 flex-1 basis-36"
                  weight={nextMain?.targetWeight ?? null}
                  label={nextMain && !isPreview ? `Set ${primaryEx.sets.indexOf(nextMain) + 1} · per side` : undefined}
                />
                {!isPreview && (
                  <div className="-mr-2 ml-auto flex items-center">
                    {missingMain.length > 0 && (
                      <span className="flex items-center">
                        <span className="label">{plural(missingMain.length, "set")} skipped</span>
                        <span className="label px-1.5" aria-hidden>
                          ·
                        </span>
                        <button
                          type="button"
                          aria-label={`Restore ${plural(missingMain.length, "skipped set")} of ${primaryName}`}
                          data-main-control="restore"
                          className="tap label min-h-11 px-2 text-accent"
                          onClick={mainActions.onRestore}
                        >
                          Restore
                        </button>
                      </span>
                    )}
                    {primaryEx.sets.length < MAX_SETS && (
                      <button
                        type="button"
                        onClick={mainActions.onAddSet}
                        aria-label={`Add a back-off set of ${primaryName}`}
                        className="tap label inline-flex min-h-11 items-center gap-1.5 px-2 whitespace-nowrap text-mute"
                      >
                        <Plus size={12} /> set
                      </button>
                    )}
                  </div>
                )}
              </div>
            </Foldable>
          )}
        </Sub>
      )}

      {canAddMain && (
        // A lifting day whose plan has no main lift (Friday's carries): one can be added for this session.
        <Sub label="Main lift">
          <p className="-mt-1 text-sm text-mute">
            None planned for {session.label}.{" "}
            <button
              type="button"
              aria-haspopup="dialog"
              data-main-control="add"
              className="-mx-1 -my-3 inline px-1 py-3 text-left text-accent"
              onClick={mainActions.onSwap}
            >
              Add one for this session
            </button>
          </p>
        </Sub>
      )}

      {mainNotice && (
        <Sub label="Main lift">
          <Empty>
            {mainNotice.kind === "not-started" ? (
              // Before the first cycle nothing is calculated, whatever maxes exist: say when it starts.
              <>
                {programStartSentence(mainNotice.start, today, mainNotice.cycle)}{" "}
                <Link to="/program" state={toProgram} className="-mx-1 -my-3 inline-block px-1 py-3 whitespace-nowrap text-accent">
                  Open the program →
                </Link>
              </>
            ) : (
              <>
                Set a max for {exById(mainNotice.exerciseId)?.name ?? "this lift"} and the working sets calculate themselves.{" "}
                {!isPreview && exById(mainNotice.exerciseId) && (
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    className="-mx-1 -my-3 px-1 py-3 whitespace-nowrap text-accent"
                    onClick={() => mainActions.onSetMax(mainNotice.exerciseId)}
                  >
                    Set max →
                  </button>
                )}
              </>
            )}
          </Empty>
        </Sub>
      )}

      {/* Accessories */}
      {dayMode ? null : (
        <Section
          label="Accessories"
          right={
            !isPreview && accessories.blocks.length > 1 ? (
              <button
                type="button"
                aria-haspopup="dialog"
                aria-label="Reorder workout"
                data-reorder
                className="tap label -my-3 -mr-2 inline-flex min-h-11 items-center gap-1.5 px-2 text-mute"
                onClick={accessories.onReorder}
              >
                <ArrowUpDown size={12} aria-hidden /> Reorder
              </button>
            ) : undefined
          }
        >
          {accessories.newProgramDay && (
            <p className="mb-4 text-sm text-mute" data-new-day-hint="">
              New in this plan: no earlier session to carry accessories from. Add them below.
            </p>
          )}
          <ExerciseBlockList blocks={accessories.blocks} ctx={list} actions={blockActions} hintFor={hintFor} />
          {foldEnd}
          {!accessories.blocks.length && (
            <p className="mb-6 text-sm text-mute">
              {isPreview
                ? `Nothing to carry over yet — the accessories you log on a ${weekday} show up here.`
                : `Add the accessories and core work for ${isToday ? "today" : weekday} — next ${weekday} they'll be here waiting.`}
            </p>
          )}
          {isPreview ? (
            // Only what's true of this preview: nothing claims a carry-over when nothing was carried.
            (accessories.blocks.length > 0 || primaryBlock) && (
              <p className="text-xs leading-relaxed text-mute">
                {accessories.blocks.length > 0
                  ? `Carried over from your last ${weekday}${primaryBlock ? "; main-lift loads use today's max and move with any AMRAP before then" : ""}.`
                  : "Main-lift loads use today's max and move with any AMRAP before then."}
              </p>
            )
          ) : (
            // The last exercise's "+ set" row already is the gap above.
            <div className={clsx("flex flex-wrap items-center gap-x-4 gap-y-2", accessories.blocks.length > 0 && "mt-2")}>
              <button
                type="button"
                className="btn-ghost"
                disabled={accessories.blocksFull}
                aria-describedby={accessories.blocksFull ? `${hintId}-full` : undefined}
                onClick={accessories.onAdd}
              >
                <Plus size={16} /> Exercise
              </button>
              {accessories.blocksFull && (
                <span id={`${hintId}-full`} className="text-xs text-mute">
                  A session holds up to {MAX_BLOCKS} blocks
                </span>
              )}
            </div>
          )}
        </Section>
      )}
      {dayMode && (
        <>
          {showAccessories && (
            <Sub
              label="Accessories"
              right={
                skips && (
                  <SubState
                    label="Accessories"
                    state={skips.accessories}
                    skipped={accSkip.shown}
                    onSkip={accSkip.shown ? undefined : skipAction("accessories", accSkip)}
                  />
                )
              }
            >
              {accSkip.shown ? (
                <SkippedRow
                  label="Accessories"
                  names={heldNames(accessories.blocks, exName)}
                  onBringBack={bringBackAction("accessories", accSkip)}
                />
              ) : (
                <>
                  {accessories.newProgramDay && (
                    <p className="mb-4 text-sm text-mute" data-new-day-hint="">
                      New in this plan: no earlier session to carry accessories from. Add them below.
                    </p>
                  )}
                  <ExerciseBlockList blocks={accessories.blocks} ctx={dayList} actions={blockActions} hintFor={hintFor} />
                  {!accessories.blocks.length && !isRecord && (
                    <p className="mb-2 text-sm text-mute">
                      {isPreview
                        ? `Nothing to carry over yet — the accessories you log on a ${weekday} show up here.`
                        : `Add the accessories for ${isToday ? "today" : weekday} — next ${weekday} they'll be here waiting.`}
                    </p>
                  )}
                  {!isRecord && (
                    <SubFoot
                      label="Accessories"
                      onAdd={accessories.onAdd}
                      blocksFull={accessories.blocksFull}
                      fullId={`${hintId}-full`}
                      onReorder={accessories.blocks.length + coreBlocks.length > 1 ? accessories.onReorder : undefined}
                    />
                  )}
                </>
              )}
            </Sub>
          )}
          {showCore && core && (
            <Sub
              label="Core"
              right={
                skips && (
                  <SubState
                    label="Core"
                    state={skips.core}
                    skipped={coreSkip.shown}
                    onSkip={coreSkip.shown ? undefined : skipAction("core", coreSkip)}
                  />
                )
              }
            >
              {coreSkip.shown ? (
                <SkippedRow label="Core" names={heldNames(coreBlocks, exName)} onBringBack={bringBackAction("core", coreSkip)} />
              ) : (
                <>
                  <ExerciseBlockList blocks={coreBlocks} ctx={dayList} actions={blockActions} hintFor={hintFor} />
                  {!coreBlocks.length && !isRecord && (
                    // Core work already in Accessories moves here from its options or the order sheet.
                    <p className="mb-2 text-sm text-mute" data-core-empty="">
                      Move core work here from{" "}
                      <span aria-hidden className="text-fg-2">
                        ⋯
                      </span>
                      <span className="sr-only">an exercise's options</span> or Reorder
                    </p>
                  )}
                  {!isRecord && (
                    <SubFoot label="Core" onAdd={core.onAdd} blocksFull={accessories.blocksFull} fullId={`${hintId}-core-full`} />
                  )}
                </>
              )}
            </Sub>
          )}
          {/* After the last strength list: one per page, whatever is skipped (folds.ts `foldInPlace`). */}
          {foldEnd}
          {isPreview && (accessories.blocks.length > 0 || coreBlocks.length > 0 || primaryBlock) && (
            <p className="mt-6 text-xs leading-relaxed text-mute">
              {accessories.blocks.length + coreBlocks.length > 0
                ? `Carried over from your last ${weekday}${primaryBlock ? "; main-lift loads use today's max and move with any AMRAP before then" : ""}.`
                : "Main-lift loads use today's max and move with any AMRAP before then."}
            </p>
          )}
        </>
      )}
      {children}
    </>
  );

  // A day of one section passes no index: the head shows without one.
  if (!dayMode || !section) return body;
  // The training day's numbered Strength section.
  const status = section.status;
  const shownSkipped = strengthSkip.shown;
  const state = shownSkipped ? "skipped" : status === "skipped" ? "todo" : SECTION_STATE[status];
  const c = counts ?? section.counts;
  const strengthBlocks = session.blocks.filter((b) => b.kind === "primary" || b.kind === "accessory");
  // The page's title is the plan's label when Strength is planned: the meta doesn't say it again.
  const label = (pageTitle !== undefined ? session.label === pageTitle : section.planned) ? null : session.label;
  const highlight = session.completedAt ? strengthHighlight(session) : null;
  const metaParts: ReactNode[] = [
    label,
    volume > 0 ? (
      <>
        <span className="num text-fg-2">{fmt(volume)}</span> lb moved
      </>
    ) : c.total && !shownSkipped ? (
      plural(c.total, "set")
    ) : null,
    highlight && <span className="glow-gold text-gold">{highlight}</span>,
  ].filter(Boolean);
  return (
    <DaySection
      id={anchor ?? "strength"}
      index={index}
      title="Strength"
      current={current}
      meta={
        metaParts.length ? (
          <>
            {metaParts.map((part, i) => (
              <Fragment key={i}>
                {i > 0 && " · "}
                {part}
              </Fragment>
            ))}
          </>
        ) : undefined
      }
      state={state}
      count={c.total ? c : undefined}
      progress={!isPreview && c.total && !shownSkipped ? c.done / c.total : undefined}
      onSkip={shownSkipped ? undefined : skipAction("strength", strengthSkip)}
      onBringBack={shownSkipped ? bringBackAction("strength", strengthSkip) : undefined}
      skippedLine={heldNames(strengthBlocks, exName)}
      folded={!!sectionFolded && status === "done" && !shownSkipped}
    >
      {body}
    </DaySection>
  );
}
