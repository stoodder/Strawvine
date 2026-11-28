import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { ArrowRightLeft, Check, Link2, ListChecks, Pencil, Plus, SkipForward, Trash2, Unlink2 } from "lucide-react";
import { addDays, isISODate, WEEKDAY_SHORT, weekdayName } from "../../shared/dates";
import { trainingPrefs } from "../../shared/defaults";
import { amrapPrs } from "../../shared/gamify";
import { currentMax, planAt, planTargets, programDayFor, progressionGain, scheduledProgramDay } from "../../shared/program";
import {
  rehabBlocks,
  rehabCleared,
  rehabPrograms,
  rehabProgramsAt,
  rehabSessions,
  rehabTemplate,
  rehabWeek,
  withClearedRehab,
  withRehabDraft,
} from "../../shared/rehab";
import { emptyDayLog } from "../../shared/empty";
import type { Block, BlockExercise, DayLogPatch, Exercise, Session, SetEntry } from "../../shared/schemas";
import {
  bringBack,
  currentSection,
  dayComplete,
  daySections,
  EXTRA_SESSION_LABEL,
  holdsStrength,
  markRestNotToday,
  restoreSkips,
  scopeState,
  skipSection,
  strengthSkipped,
  type DaySection as DaySectionInfo,
  type SectionKey,
  type SkipScope,
  skipsShownAfter,
  withSkipsAsShown,
} from "../../shared/sections";
import {
  accessoryHint,
  blankSet,
  blockComplete,
  buildSession,
  buildSessionFrom,
  effectiveSession,
  effectiveTargetWeight,
  isSessionStarted,
  isStrengthBlock,
  isStrengthStarted,
  isWeighted,
  logAtTargets,
  mainLiftAdded,
  mainLiftBlock,
  mainLiftSwap,
  newId,
  nextSetAfter,
  planChanged,
  resetStrength,
  sessionDoneEarly,
  setsForAddedExercise,
  shownLoad,
  strengthCounts,
  strengthVolume,
  templateSource,
} from "../../shared/session";
import {
  accessoryBlocks,
  blockGroup,
  groupBlocks,
  MAX_BLOCKS,
  MAX_SETS,
  MAX_SUPERSET,
  movableInto,
  moveBlock,
  moveExerciseToBlock,
  moveToSection,
  normalizeSectionOrder,
  reorderInBlock,
  splitOut,
  supersetLetters,
  type ExPlace,
} from "../../shared/sessionStructure";
import {
  addBlocked,
  removeMainLift,
  swapBlocked,
  swapChoices,
  swapMainLift,
  swapSuggestion,
  undoSwap,
  type SwapRefusal,
} from "../../shared/swap";
import { useDockHeight, useDockTop } from "../components/Dock";
import { Empty, Section, Sheet } from "../components/ui";
import { useToast } from "../components/Toast";
import { addStandings, rejoinSuperset } from "../../shared/sessionStructureUndo";
import { AddExerciseSheet, type ExerciseMark } from "../components/train/AddExerciseSheet";
import { EditExerciseSheet } from "../components/train/EditExerciseSheet";
import { exKey, hintApplies, lb, loggable, type BlockActions, type BlockListContext } from "../components/train/ExerciseBlockList";
import { FinishPanel, setsLeftSentence, type FinishGuardrail } from "../components/train/FinishPanel";
import { useFolds, type BlockState } from "../components/train/folds";
import { AddToDay, addableSections, addChip, useAddedSections } from "../components/train/AddToDay";
import { DayRail } from "../components/train/DayRail";
import { DaySection } from "../components/train/DaySection";
import { PlanPreview } from "../components/train/PlanPreview";
import { MetconSection } from "../components/train/MetconSection";
import { Zone2Section } from "../components/train/Zone2Section";
import { logSectionFold } from "../components/sections/LogSection";
import { useJumpToHash } from "../components/settings/JumpList";
import { RestTimer, useRestTimer } from "../components/train/RestTimer";
import { SupersetSheet, WorkoutOrderSheet } from "../components/train/SupersetSheets";
import { SwapLiftSheet } from "../components/train/SwapLiftSheet";
import { useDismissedHints } from "../components/train/hintDismiss";
import { afterLayout, useRevealAboveDock, whenReady } from "../components/train/reveal";
import { AmrapSheet, measureUnit, SetEditSheet, type AmrapRepPr } from "../components/train/SetSheets";
import { mainLiftNotice, programLinkLabel } from "../components/train/programLink";
import type { TrainDay } from "../components/train/sectionProps";
import { RehabSection } from "../components/train/RehabSection";
import { plural, StrengthSection, type StrengthScope } from "../components/train/StrengthSection";
import { describeDay, railNodes, TrainHeader } from "../components/train/TrainHeader";
import { useSessionCommit, type Commit, type UndoHandle } from "../components/train/useSessionCommit";
import { useCycleChoice } from "../components/program/useCycleChoice";
import {
  checkAction,
  describeSet,
  editorChange,
  findSet,
  mapBlock,
  mapExercise,
  mapSet,
  nextOpenSet,
  planSignature,
  replaceSetAndPropagate,
  resolveExRef,
  resolveSetRef,
  type ExRef,
  type HeldEx,
  type SetRef,
} from "../components/train/sessionEdit";
import { MaxSheet } from "../components/MaxSheet";
import { useHeldWhile, useTyping } from "../components/useHeldWhileTyping";
import { JournalText } from "../components/TextArea";
import { fmt } from "../lib/format";
import { success, tick } from "../lib/haptics";
import { feature } from "../lib/features";
import { currentData } from "../lib/sync";
import {
  cachedSession,
  useAddMax,
  useCreateExercise,
  useData,
  useDeleteSession,
  useMarkSeen,
  usePendingDates,
  useSaveDay,
  useSaveSession,
} from "../lib/store";
import { useFocusAfter } from "../components/useFocusAfter";
import { useTitle } from "../components/useTitle";

/** How far ahead the planned sessions can be previewed (read-only). */
const PREVIEW_DAYS = 14;

/** Mark a set done at its targets (an unweighted exercise's without a load). */
const logAsPlanned = (s: SetEntry, weighted: boolean): SetEntry => (loggable(s) ? logAtTargets(s, weighted) : s);

/** A rehab draft block as its template says it, without ids: the same draft keeps the same blocks (and set ids). */
const draftShape = (b: Block) => ({
  rehab: b.rehab,
  exercises: b.exercises.map((e) => ({ ...e, sets: e.sets.map(({ id: _id, ...rest }) => rest) })),
});

/** Where "+ Exercise" adds: Strength's Accessories or Core, or a rehab block (`""`: rehab blocks naming none). */
type AddInto = "accessories" | "core" | { rehab: string };

/** What a "Not today" toast and its focus name the part. */
const scopeLabel = (scope: SkipScope) =>
  typeof scope === "object"
    ? "Rehab"
    : scope === "strength"
      ? "Strength"
      : scope === "core"
        ? "Core"
        : scope === "main"
          ? "Main lift"
          : "Accessories";
const scopeKey = (scope: SkipScope) => (typeof scope === "object" ? `rehab:${scope.rehab}` : scope);

export function TrainScreen() {
  const params = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { data, today } = useData();
  useTitle("Train");
  // Without a :date, show the day the screen was opened on (re-pinned on each navigation),
  // not a live "today": a session that runs past midnight keeps logging into its own day.
  const [opened, setOpened] = useState({ key: location.key, today });
  if (opened.key !== location.key) setOpened({ key: location.key, today });
  const requested = params.date && isISODate(params.date) ? params.date : opened.key === location.key ? opened.today : today;
  // Future days are a read-only preview of the plan (capped a couple of weeks out); no logging into them.
  const lastPreview = addDays(today, PREVIEW_DAYS);
  const date = requested > lastPreview ? lastPreview : requested;
  const isToday = date === today;
  const isPreview = date > today;
  const saveSession = useSaveSession();
  const saveDay = useSaveDay();
  const deleteSession = useDeleteSession();
  const addMax = useAddMax();
  const createExercise = useCreateExercise();
  const markSeen = useMarkSeen();
  const toast = useToast();
  const rest = useRestTimer();
  const dockHeight = useDockHeight();
  const revealAboveDock = useRevealAboveDock();
  const focusAfter = useFocusAfter();
  /** Focus hand-offs wait for an edit that reaches the screen through the store (a frame or more). */
  const focusWhenReady = (find: () => HTMLElement | null) => focusAfter(find, 20);
  const pending = usePendingDates().has(date);
  const cycleChoice = useCycleChoice();

  const saved = data.sessions.find((s) => s.date === date) ?? null;
  const program = data.settings.program;
  const prefs = trainingPrefs(data.settings);
  /** Default rest after a set: longer after the main lift than after accessories (Program → Rules). */
  const restFor = (kind: Block["kind"]) => (kind === "primary" ? prefs.restSecondsMain : prefs.restSecondsAccessory);
  const programDay = programDayFor(program, date);
  const weekday = weekdayName(date);

  /**
   * How pre-fill files the accessories: into Strength's subsections (Core) only with the new
   * training day (flag `trainDay`); without it exactly as before subsections existed.
   */
  const core = feature("trainDay");
  /** How the structure is read: with Strength's subsections (Core) on the training day. */
  const structure = { core };
  /**
   * Today's plan as the program + history would build it right now. With the training day it holds
   * strength only on a day Strength is scheduled (`scheduledProgramDay`, as `daySections` reads it):
   * before the first cycle or in a pause (SPEC §6.4) the day has no Strength section, and its notes or
   * rehab saved alone must not save a strength draft that would make one appear above them.
   */
  const fresh = useMemo(
    () => {
      const built = buildSession(date, data, { core });
      if (!core || scheduledProgramDay(data.settings.program, date) || !built.blocks.length) return built;
      return { ...built, blocks: [], primaryMaxLb: null, planSig: null };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [date, core, data.settings, data.maxEntries, data.exercises, data.sessions],
  );
  /**
   * An unsaved day is shown as a live draft: it follows plan changes until the first real edit
   * persists it (merely viewing or opening a sheet doesn't). The same plan keeps the same draft
   * object, so set ids held by open sheets stay valid across unrelated data changes.
   */
  const draftCache = useRef<{ sig: string; session: Session } | null>(null);
  const draft = useMemo(() => {
    if (saved) return null;
    const sig = planSignature(fresh);
    if (draftCache.current?.sig === sig) return draftCache.current.session;
    draftCache.current = { sig, session: fresh };
    return fresh;
  }, [saved, fresh]);
  /** The session as saved (or the live draft). */
  const stored = saved ?? draft!;
  /**
   * With the training day, the day's rehab is shown as a live draft (SPEC §6.8, `withRehabDraft`)
   * for every rehab block planned on it that the session holds nothing of yet: it follows the
   * last session until an edit of it saves it. The same template keeps the same blocks (ids), so a
   * sheet open on a draft set stays valid across unrelated data changes.
   */
  const rehabDraft = useRef<{ sig: string; blocks: Block[] } | null>(null);
  /** Sections added for the day (view state until something is logged in them: `AddToDay`). */
  const addedSections = useAddedSections(date);
  /** Rehab added for the day (a block in force, not planned on it): shown as a live draft as well. */
  const rehabAdded = core && !isPreview && addedSections.has("rehab");
  const shown = useMemo(() => {
    if (!core) return stored;
    let withDraft = withRehabDraft(stored, data);
    if (rehabAdded)
      for (const p of rehabProgramsAt(data.settings, date)) {
        if (rehabBlocks(withDraft, p.id).length || rehabCleared(withDraft, p.id)) continue;
        const room = Math.max(0, MAX_BLOCKS - withDraft.blocks.length);
        const carried = rehabTemplate(date, p, data).slice(0, room);
        if (carried.length) withDraft = { ...withDraft, blocks: [...withDraft.blocks, ...carried] };
      }
    if (withDraft === stored) return stored;
    const added = withDraft.blocks.slice(stored.blocks.length);
    const sig = `${date}|${JSON.stringify(added.map(draftShape))}`;
    if (rehabDraft.current?.sig !== sig) rehabDraft.current = { sig, blocks: added };
    return { ...stored, blocks: [...stored.blocks, ...rehabDraft.current.blocks] };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [core, rehabAdded, stored, date, data.settings, data.sessions, data.exercises]);
  /**
   * What the screen shows and logs: an exercise with nothing logged follows the exercise's current
   * measure (`effectiveSession`). Edits are made on it; `commit` saves only what they touched.
   */
  const session = effectiveSession(shown, data.exercises);
  /** The rehab draft's blocks, by id (not saved yet). */
  const draftRehabIds = new Set(shown.blocks.slice(stored.blocks.length).map((b) => b.id));
  /** A field of the page is being typed in: what would change the page's height waits (useHeldWhileTyping). */
  const typing = useTyping();
  /**
   * What Strength and Rehab show of the skip flags (Not today, a skipped exercise, their counts): while a
   * field is typed in, a skip or Bring back saved elsewhere (another device, a merge) waits — flags and
   * counts as last shown (`withSkipsAsShown`) — so nothing above the field changes height. What this
   * page's own edit changed of them shows at once (`commit`: `skipsShownAfter`). View only: edits are
   * made on `session`, and saves are never delayed for it.
   */
  const skipsShown = useRef({ date, session });
  if (!typing || skipsShown.current.date !== date) skipsShown.current = { date, session };
  const view = core ? withSkipsAsShown(session, skipsShown.current.session) : session;
  /**
   * A Metcon or Zone 2 shown on this page without being planned — held by what was logged or typed in
   * it — stays for the page's life (view state, per day), as one added for the day does: it doesn't
   * vanish, moving what is under it, when that is cleared (notes emptied). Its own Remove takes it
   * out. A planned one is the plan's: it goes if the plan drops it.
   */
  const seenSections = useRef({ date, keys: new Set<SectionKey>() });
  if (seenSections.current.date !== date) seenSections.current = { date, keys: new Set() };
  const heldAdded = [...new Set([...addedSections.added, ...seenSections.current.keys])];
  /**
   * The training day's sections (flag `trainDay`; SPEC §6.7, sections.ts) in the day's order —
   * Metcon, Strength, Rehab (one per rehab block), Zone 2 — each with its status. Derived on every
   * render from the data, the session as shown and the sections added for the day.
   */
  const sections = core ? daySections(date, data, { today, session: view, added: heldAdded }) : [];
  for (const x of sections) if ((x.key === "metcon" || x.key === "zone2") && x.added) seenSections.current.keys.add(x.key);
  /** A day with strength: planned, or a saved session holding it (with the training day, rehab alone doesn't). */
  const isPlannedDay = !!programDay || (!!saved && (!core || holdsStrength(saved)));
  /** The page is a record — a finished session, or a day that isn't today: its logged rows are its content. */
  const isRecord = !!session.completedAt || !isToday;
  /**
   * The header's link to the program, always there: the cycle week of the day shown (a moved
   * session's own program day's — it may be another week), or when the first cycle starts.
   */
  const programLink = programLinkLabel(program, session.plannedFor ?? date, today);
  /** Program's back control returns to the day it was opened from. */
  const toProgram = { from: location.pathname };
  /**
   * This day's plan was already done on another day ("Do this session today"): the day shows that
   * instead of the same plan again (and can still hold a session of its own).
   */
  const earlyDone = sessionDoneEarly(date, data.sessions);
  /**
   * The plan done early is what the day shows for Strength while the day holds no session of its own
   * holding strength (with the training day a rehab or notes document doesn't: `holdsStrength`).
   */
  const shownEarly = saved && (!core || holdsStrength(saved)) ? null : earlyDone;

  // What the open sheets hold, re-located in the latest session on every render: a merge with
  // another device's edit (or a revalidation) can move or remove what a sheet points at. A ref
  // whose target is gone closes its sheet instead of pointing at a neighbour.
  const [editingHeld, setEditing] = useState<SetRef | null>(null);
  /** The set whose check opened the editor because it has no load yet (the editor says so), until it closes. */
  const [loadPrompt, setLoadPrompt] = useState<string | null>(null);
  const closeEditor = () => {
    setEditing(null);
    setLoadPrompt(null);
  };
  const [amrapHeld, setAmrap] = useState<SetRef | null>(null);
  /** "pair": opened from the superset sheet, which comes back once the exercise is added (or not). */
  const [adding, setAdding] = useState<{ mode: "new"; into?: AddInto } | { mode: "pair"; blockId: string } | null>(null);
  const [actionsHeld, setActions] = useState<HeldEx | null>(null);
  const editing = resolveSetRef(session, editingHeld);
  const amrap = resolveSetRef(session, amrapHeld);
  const actions = resolveExRef(session, actionsHeld);
  if (editingHeld && editing !== editingHeld) setEditing(editing);
  if (amrapHeld && amrap !== amrapHeld) setAmrap(amrap);
  if (actionsHeld && actions !== actionsHeld) setActions(actions);
  if (adding?.mode === "pair" && !session.blocks.some((b) => b.id === adding.blockId)) setAdding(null);
  /** The block whose superset sheet is open, and whether the workout order sheet is. */
  const [managingId, setManaging] = useState<string | null>(null);
  /** The workout order sheet: Strength's (true), or a rehab block's (its id). */
  const [ordering, setOrdering] = useState<boolean | { rehab: string }>(false);
  /** What the last structure edit did: the open sheet's live region announces it. */
  const [structureStatus, setStructureStatus] = useState("");
  /** The superset sheet's last Remove, undoable from the sheet (its toast waits for the sheet to close). */
  const [sheetUndo, setSheetUndo] = useState<{ blockId: string; label: string; name: string; undo: UndoHandle } | null>(null);
  /** The superset sheet open right now, for an Undo applied later (from the toast or the sheet). */
  const managingNow = useRef<string | null>(null);
  const managed = managingId ? session.blocks.find((b) => b.id === managingId && b.kind !== "primary") : undefined;
  if (managingId && !managed) setManaging(null);
  managingNow.current = managed?.id ?? null;
  const [maxFor, setMaxFor] = useState<Exercise | null>(null);
  /** The exercise in the Edit exercise sheet, and the row whose options opened it (for focus after). */
  const [editingExercise, setEditingExercise] = useState<{ id: number; ref: ExRef } | null>(null);
  /** The "Swap the main lift" sheet is open. */
  const [swapOpen, setSwapOpen] = useState(false);
  /** The set whose logging started the current rest: the rest pill shows the plates for the one after it. */
  const [lastLogged, setLastLogged] = useState<SetRef | null>(null);
  const { isDismissed: hintDismissed, dismiss: dismissHint } = useDismissedHints(date);

  const exById = (id: number) => data.exercises.find((e) => e.id === id);
  const exName = (id: number) => exById(id)?.name ?? "Exercise";
  /** Whether an exercise tracks a load (an unknown one does). */
  const exWeighted = (id: number) => isWeighted(exById(id));
  /** Whether a block's exercise logs a load: the main lift always does. */
  const loadedIn = (block: Pick<Block, "kind">, exerciseId: number) => block.kind === "primary" || exWeighted(exerciseId);

  // --- Saving, Undo toasts (components/train/useSessionCommit) ------------------------------
  // A sheet makes the app (and its toasts) inert and the toast would sit over the sheet's
  // buttons: the hook retires the last undo offer when one opens.
  const sheetOpen = !!(editing || amrap || adding || actions || maxFor || editingExercise || managed || ordering || swapOpen);
  const { commit: commitEdit, offerUndo, retireUndo } = useSessionCommit({ date, isPreview, saved, stored, session, sheetOpen });
  /**
   * Save an edit made on what the screen shows. A rehab draft the edit didn't touch (every block of
   * that rehab block still the shown object) isn't saved with it: it stays a live draft until an
   * edit of its own (SPEC §6.8). Everything goes through the one commit (merge, outbox, Undo).
   */
  const commit: Commit = (input, undo) => {
    // What this page's own edit changed of the skip flags shows at once, typing or not (`view`).
    if (core && typing) skipsShown.current = { date, session: skipsShownAfter(input, session, skipsShown.current.session) };
    // A rehab block the session holds a block of again (+ Exercise, Start from) is no longer cleared.
    const edited = core ? withClearedRehab(input, input) : input;
    if (!draftRehabIds.size) return commitEdit(edited, undo);
    const drafts = new Map<string, Block[]>();
    for (const b of session.blocks) if (draftRehabIds.has(b.id)) drafts.set(b.rehab ?? "", [...(drafts.get(b.rehab ?? "") ?? []), b]);
    const untouched = new Set<string>();
    for (const [id, shownBlocks] of drafts) {
      const now = edited.blocks.filter((b) => b.kind === "rehab" && (b.rehab ?? "") === id);
      if (now.length === shownBlocks.length && now.every((b, i) => b === shownBlocks[i])) untouched.add(id);
    }
    if (!untouched.size) return commitEdit(edited, undo);
    return commitEdit({ ...edited, blocks: edited.blocks.filter((b) => !(draftRehabIds.has(b.id) && untouched.has(b.rehab ?? ""))) }, undo);
  };

  // --- Finished blocks fold to a summary row (view state only: components/train/folds) -------
  // A block is done by the counts Finish goes by (`blockComplete`); a preview shows the plan.
  // Done blocks fold when the day is opened and when the app comes back to the foreground — never
  // while the page is in use (see folds.ts) — and by hand:
  // On the training day Metcon and Zone 2 fold as whole sections, and only when the day is opened
  // (or by hand: `logSectionFold`), never as the app comes back to the foreground.
  const folds = useFolds(date, [
    ...view.blocks.map((b): BlockState => ({ id: b.id, done: !isPreview && blockComplete(b) })),
    ...sections.filter((x) => x.key === "metcon" || x.key === "zone2").map((x) => logSectionFold(x.key as "metcon" | "zone2", x.status)),
  ]);
  /** When a block was last folded or opened by hand: the dock's Finish stays as it is for a moment after (FinishPanel). */
  const [foldedByHandAt, setFoldedByHandAt] = useState(0);
  /** Fold a done block, or open it — in one step; the toggle is where it was, on the block's other face. */
  const setFolded = (blockId: string, fold: boolean) => {
    const hadFocus = !!document.activeElement?.closest(`[data-fold="${blockId}"]`);
    folds.setFolded(blockId, fold);
    setFoldedByHandAt(performance.now());
    if (hadFocus) focusAfter(() => document.querySelector<HTMLElement>(`[data-fold-toggle="${blockId}"]`));
  };

  const setLabel = (ref: SetRef) => {
    const f = findSet(session, ref);
    return f ? `${exName(f.ex.exerciseId)} · set ${f.index + 1}` : "Set";
  };

  /**
   * After logging, bring the next open set (in page order) clear of the dock, where the rest pill
   * just appeared — only if it's covered.
   */
  const revealNextOpen = (afterSetId: string) => {
    const logged = () => document.querySelector(`[data-set="${afterSetId}"]`);
    // Wait for the logged state to reach the screen (a draft's first save goes through the store).
    whenReady(
      () => !!logged() && !logged()!.hasAttribute("data-open"),
      () =>
        afterLayout(() => {
          const el = logged();
          const next =
            el &&
            [...document.querySelectorAll("[data-set][data-open]")].find(
              (x) => el.compareDocumentPosition(x) & Node.DOCUMENT_POSITION_FOLLOWING,
            );
          revealAboveDock(next ?? null);
        }),
    );
  };

  const toggleDone = (ref: SetRef) => {
    const found = findSet(session, ref);
    if (!found || found.block.skipped) return;
    const weighted = loadedIn(found.block, found.ex.exerciseId);
    // An AMRAP needs its real count (the rep counter); a weighted accessory set with no load yet
    // would be logged without one, so the set editor opens to set the load first.
    const action = checkAction(found.set, found.block.kind, weighted);
    if (action === "count") return setAmrap(ref);
    if (action === "load") {
      // The editor says why it opened instead of logging.
      setLoadPrompt(ref.setId);
      return setEditing(ref);
    }
    const logging = !found.set.done;
    const next = mapSet(session, ref, (x) => (x.done ? { ...x, done: false } : logAtTargets(x, weighted)));
    tick();
    // No undo toast for a check, main lift or accessory: the same check undoes it, and a toast
    // would sit in the dock right over the next set (with the rest pill, half a small screen).
    commit(next);
    if (logging) {
      rest.start(restFor(found.block.kind), ref.setId);
      setLastLogged(ref);
      revealNextOpen(ref.setId);
    } else {
      // Unlogged the set that started the current rest: that rest never happened.
      rest.stopIfStartedBy(ref.setId);
      if (lastLogged?.setId === ref.setId) setLastLogged(null);
    }
  };

  const deleteSet = (ref: SetRef) => {
    const label = setLabel(ref);
    commit(
      mapSet(session, ref, () => null),
      { message: `${label} deleted`, scope: ref },
    );
  };

  // --- Main lift ----------------------------------------------------------------------------
  const primaryBlock = session.blocks.find((b) => b.kind === "primary");
  const primaryEx = primaryBlock?.exercises[0];
  const primaryExId = primaryEx?.exerciseId;
  const primaryName = primaryExId != null ? exName(primaryExId) : "";
  const primaryMax = primaryExId != null ? currentMax(data.maxEntries, primaryExId) : null;
  const primaryStarted = primaryEx?.sets.some((s) => s.done) ?? false;
  /** Main lift skipped today (injury, fatigue): collapsed, counts toward nothing, the day can still finish. */
  const primarySkipped = !!primaryBlock?.skipped;
  /** Every set of the main lift is logged (never in a preview, which shows the plan): it can fold. */
  const primaryDone = !isPreview && !!primaryBlock && blockComplete(primaryBlock);
  /** Sets the program prescribed for this session's week; any beyond are added back-off sets. */
  const plannedCount =
    session.week !== null
      ? (planAt(program, session.plannedFor ?? date).weeks[session.week - 1]?.reps.length ?? primaryEx?.sets.length ?? 0)
      : (primaryEx?.sets.length ?? 0);
  /** Prescribed sets the main lift no longer holds ("Skip rest"): its folded row must not read as everything logged. */
  const skippedMain = primaryEx ? Math.max(0, plannedCount - primaryEx.sets.length) : 0;
  /**
   * The plan this session follows: today's, or — for a session moved here from another day
   * ("Do this session today") — that day's, rebuilt for this date.
   */
  const plannedFor = session.plannedFor ?? null;
  const planFresh = useMemo(
    () => (plannedFor ? buildSessionFrom(plannedFor, date, data, null, { core }) : fresh),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [plannedFor, fresh],
  );
  const freshPrimary = planFresh.blocks.find((b) => b.kind === "primary");
  /**
   * The main lift swapped for this session (SPEC §6.5, "Swap the main lift"): read from the session
   * (its main block holds another lift than the plan had for it), never stored apart.
   */
  const swap = mainLiftSwap(session);
  /**
   * The main lift added for this session to a day whose plan has none (Friday's "Carries & pull"),
   * read the same way: from the session and the plan, never stored.
   */
  const added = mainLiftAdded(session, data);
  /** The main lift the session holds that isn't the plan's own: swapped or added. */
  const unplanned = swap?.to ?? added;
  /**
   * The main lift as the plan calculates it for this session: the plan's — or, swapped or added,
   * that lift's, this week's scheme on its max (unless the plan now has that lift itself).
   */
  const swapPlan =
    unplanned !== null && freshPrimary?.exercises[0]?.exerciseId !== unplanned ? mainLiftBlock(plannedFor ?? date, data, unplanned) : null;
  const planPrimary = swapPlan?.block ?? freshPrimary;
  /** In place of a main lift the day has no sets for: the program hasn't started, or the lift has no max. */
  const mainNotice = mainLiftNotice({
    program,
    date: plannedFor ?? date,
    maxEntries: data.maxEntries,
    hasMainLift: !!primaryBlock || !!freshPrimary,
  });

  const maxChanged = !!saved && !!primaryBlock && !!primaryMax && session.primaryMaxLb !== primaryMax.valueLb && !primaryStarted;
  // A saved session nothing has been logged in yet, whose program prescription changed since it
  // was built (the same test Today uses). Editing its own targets isn't a plan change.
  // (`planChanged` follows a moved session's own program day.)
  const programMoved = !!saved && !session.completedAt && !isSessionStarted(session) && planChanged(session, data);
  const missingPrimary = !!saved && !primaryBlock && !!freshPrimary && !session.completedAt;
  // A day whose plan was done early holds an extra session (if any), not the plan: nothing to recalculate.
  const offerRecalc = !isPreview && !earlyDone && (programMoved || maxChanged || missingPrimary);

  const recalcPrimary = () => {
    // A skipped main lift stays skipped through a recalculation; a swapped one stays swapped.
    const nextPrimary = planPrimary && (primarySkipped ? { ...planPrimary, skipped: true } : planPrimary);
    commit(
      {
        ...session,
        label: planFresh.label,
        cycle: planFresh.cycle,
        week: planFresh.week,
        deload: planFresh.deload,
        primaryMaxLb: swapPlan?.primaryMaxLb ?? planFresh.primaryMaxLb ?? session.primaryMaxLb,
        planSig: planFresh.planSig,
        blocks: [...(nextPrimary ? [nextPrimary] : []), ...session.blocks.filter((b) => b.kind !== "primary")],
      },
      { message: "Main lift recalculated" },
    );
  };

  const addMainSet = () => {
    if (!primaryBlock || !primaryEx || primaryEx.sets.length >= MAX_SETS) return;
    const last = primaryEx.sets[primaryEx.sets.length - 1];
    commit(
      mapExercise(session, { blockId: primaryBlock.id, exIdx: 0 }, (e) => ({
        ...e,
        sets: [...e.sets, blankSet({ targetReps: last?.targetReps ?? null, targetWeight: last?.weight ?? last?.targetWeight ?? null })],
      })),
    );
    tick();
  };

  /** The main lift's Skip / Unskip / Skip rest / Restore / Swap control (whichever the row shows now). */
  const mainControl = (which: "skip" | "unskip" | "skip-rest" | "restore" | "swap" | "remove" | "add") => () =>
    document.querySelector<HTMLElement>(`[data-main-control="${which}"]`);

  /**
   * Skip the main lift for today (injury, fatigue): its sets leave the counts, no AMRAP or
   * progression is offered, and the session can still be finished. Undo / Unskip bring it back.
   */
  const setPrimarySkipped = (skip: boolean, focus = true) => {
    if (!primaryBlock) return;
    const id = primaryBlock.id;
    const withFlag = (s: Session, on: boolean) =>
      mapBlock(s, id, (b) => {
        if (on) return { ...b, skipped: true };
        const { skipped: _unskip, ...kept } = b;
        return kept;
      });
    tick();
    commit(
      withFlag(session, skip),
      skip
        ? {
            message: "Main lift skipped today",
            revert: (cur) => withFlag(cur, false),
            onUndone: () => focusWhenReady(mainControl("skip")),
          }
        : undefined,
    );
    if (primaryBlock.id === amrap?.blockId) setAmrap(null);
    if (focus) focusWhenReady(mainControl(skip ? "unskip" : "skip"));
  };

  /**
   * Stop the main lift part-way (a tweak mid-session): its unlogged sets leave the session, the
   * logged ones still count, and the session can finish without asking about them. Undo puts the
   * same sets back; later, "Restore" rebuilds the prescribed ones from the plan.
   */
  const openMain = primaryEx?.sets.filter((s) => !s.done).length ?? 0;
  /** The main lift's next open set: the one the plates under the rows are for. */
  const nextMain = primaryEx?.sets.find((s) => !s.done) ?? null;
  const skipRestOfMain = () => {
    if (!primaryBlock || !primaryEx || !openMain) return;
    const ref = { blockId: primaryBlock.id, exIdx: 0 };
    const removed = primaryEx.sets.map((s, i) => [i, s] as const).filter(([, s]) => !s.done);
    tick();
    commit(
      mapExercise(session, ref, (e) => ({ ...e, sets: e.sets.filter((s) => s.done) })),
      {
        message: `Rest of ${primaryName} skipped`,
        // Put the removed sets back where they were, around whatever was logged since.
        revert: (cur) =>
          mapExercise(cur, ref, (e) => {
            const sets = e.sets.filter((s) => !removed.some(([, r]) => r.id === s.id));
            for (const [i, r] of removed) sets.splice(Math.min(i, sets.length), 0, r);
            return { ...e, sets: sets.slice(0, MAX_SETS) };
          }),
        onUndone: () => focusWhenReady(mainControl("skip-rest")),
      },
    );
    if (primaryBlock.id === amrap?.blockId) setAmrap(null);
    focusWhenReady(mainControl("restore"));
  };
  /** Prescribed sets the session no longer holds (the rest of the main lift was skipped). */
  const missingMain =
    primaryEx && planPrimary && !session.completedAt && primaryEx.sets.length < plannedCount
      ? (planPrimary.exercises[0]?.sets.slice(primaryEx.sets.length, plannedCount) ?? [])
      : [];
  const restoreMain = () => {
    if (!primaryBlock || !missingMain.length) return;
    tick();
    commit(
      mapExercise(session, { blockId: primaryBlock.id, exIdx: 0 }, (e) => ({
        ...e,
        sets: [...e.sets, ...missingMain.map((s) => ({ ...s, id: newId() }))],
      })),
    );
    focusWhenReady(mainControl("skip-rest"));
  };

  // --- Swap the main lift for this session (src/shared/swap) --------------------------------
  /** Why the main lift can't be swapped now, in words (null: it can). */
  const swapRefusal = (why: SwapRefusal | null): string | null => {
    switch (why) {
      case null:
        return null;
      case "logged":
        return `A set of ${primaryName} is logged. Logged sets are never thrown away to swap: unlog them first, or add the other lift as an exercise.`;
      case "skipped":
        return `${primaryName} is skipped today. Unskip it to swap it.`;
      case "finished":
        return "This session is finished. Reopen it to swap its main lift.";
      case "no-max":
        return "That lift has no max yet: set one and its working sets calculate themselves.";
      case "not-planned":
        return "Nothing is calculated for this day: the program isn't running on it.";
      case "unknown":
        return "That lift isn't in the exercise library any more.";
      default:
        return "There's no main lift to swap.";
    }
  };
  /**
   * A main lift can be added for this session: a lifting day whose plan has none (Friday's
   * "Carries & pull"), in a cycle, open — and not a day showing a plan done elsewhere.
   */
  const canAddMain = !primaryBlock && !isPreview && !shownEarly && isPlannedDay && addBlocked(session, data) === null;
  const swapNow = primaryBlock ? swapBlocked(session) : addBlocked(session, data);
  const swapOffer = (primaryBlock || canAddMain) && !isPreview && swapOpen ? swapChoices(session, data) : null;
  /** Undo of a swap, an addition or a removal: only the main lift goes back, on the session as it is then. */
  const undoMain = (before: Session, lift: string, focus: () => HTMLElement | null) => ({
    revert: (cur: Session, saved: Session) => {
      const undone = undoSwap(cur, saved, before);
      if (undone === "logged") return `Can't undo: a set of ${lift} is logged`;
      if (undone === "changed") return "Can't undo: the main lift changed since";
      return undone;
    },
    onUndone: () => focusWhenReady(focus),
  });
  /**
   * Swap the main lift for this session (or put the planned one back) — or, on a day whose plan
   * has none, add one — with an Undo that puts back only what it changed, on the session as it is
   * when Undo is tapped.
   */
  const swapTo = (exerciseId: number, focus: () => HTMLElement | null = mainControl("swap")) => {
    const r = swapMainLift(session, exerciseId, data);
    if ("refused" in r) {
      toast.show({ message: swapRefusal(r.refused) ?? "Can't swap the main lift.", tone: "warn" });
      return;
    }
    const was = primaryExId != null ? exName(primaryExId) : null;
    const now = exName(exerciseId);
    const backToPlan = !mainLiftSwap(r.session);
    tick();
    setSwapOpen(false);
    commit(r.session, {
      message: was === null ? `${now} added for this session` : backToPlan ? `Back to ${now}` : `${now} in place of ${was} today`,
      ...undoMain(session, now, was === null ? mainControl("add") : mainControl("swap")),
    });
    focusWhenReady(focus);
  };
  /** Take out the main lift added for this session (nothing of it logged): the day as planned, with an Undo. */
  const removeAddedMain = () => {
    const r = removeMainLift(session, data);
    if ("refused" in r) {
      toast.show({ message: swapRefusal(r.refused) ?? "Can't remove the main lift.", tone: "warn" });
      return;
    }
    const was = primaryName;
    tick();
    commit(r.session, { message: `${was} removed`, ...undoMain(session, was, mainControl("remove")) });
    focusWhenReady(mainControl("add"));
  };
  /**
   * A lift picked in the swap sheet that has no max yet: its max sheet opens, and once a max is
   * saved there the swap (or addition) is made with it — one flow, the same Undo. Closing the max
   * sheet without one goes back to the swap sheet.
   */
  const [swapAfterMax, setSwapAfterMax] = useState<number | null>(null);
  const pickNoMax = (exerciseId: number) => {
    const ex = exById(exerciseId);
    if (!ex) return;
    setSwapOpen(false);
    setSwapAfterMax(exerciseId);
    setMaxFor(ex);
  };
  useEffect(() => {
    if (swapAfterMax === null || maxFor || !currentMax(data.maxEntries, swapAfterMax)) return;
    setSwapAfterMax(null);
    swapTo(swapAfterMax);
  });
  /**
   * "Another exercise": a lift with no max to calculate from (a dumbbell or machine press) — the
   * main lift is skipped for today (the usual skip: it counts toward nothing) and the add-exercise
   * sheet opens, for an accessory with hand-entered loads. On a day without a main lift, just the add.
   */
  const anotherExercise = () => {
    setSwapOpen(false);
    if (primaryBlock && !primarySkipped && !primaryStarted) setPrimarySkipped(true, false);
    setAdding({ mode: "new" });
  };
  /**
   * Swapping between days (derived, never stored): this day's planned lift was already done this
   * week in place of another day's — offer that day's lift here. Only while the day has no session.
   */
  const liveSuggestion = useMemo(
    () => (saved || earlyDone ? null : swapSuggestion(date, data)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [saved, earlyDone, date, data.settings, data.sessions, data.maxEntries, data.exercises],
  );
  /**
   * The line holds while a field has focus (CLAUDE.md, "the field being typed in stays put"): a note
   * typed on the unsaved day saves it, and the line going then would move every field under it.
   * Held, it is the same line with nothing to tap (the day has a session now: the swap sheet offers
   * the same lift); it goes once no field has focus.
   */
  const suggestion = useHeldWhile(liveSuggestion, typing, date);
  const suggestionLive = !!liveSuggestion && liveSuggestion.suggest === suggestion?.suggest;

  // --- Do this session today ----------------------------------------------------------------
  const todaySaved = data.sessions.find((s) => s.date === today) ?? null;
  /** Today already holds logged strength (or is finished): a previewed day can't replace it. Rehab it holds stays through a Replace. */
  const todayBusy = !!todaySaved && (isStrengthStarted(todaySaved) || !!todaySaved.completedAt);

  /**
   * Save the previewed day's plan under today (travel, a moved rest day) and go there. Notes
   * already written on today's session come along (no strength is logged in it: it isn't busy),
   * and so do its rehab blocks (`keep`).
   */
  const doThisToday = () => {
    if (!isPreview || todayBusy) return;
    const before = todaySaved;
    const moved = buildSessionFrom(date, today, data, todaySaved, { core });
    saveSession(before?.notes ? { ...moved, notes: before.notes } : moved);
    tick();
    navigate("/train");
    offerUndo(`${weekdayName(date, true)}'s ${session.label} moved to today`, () => {
      if (before) saveSession(before);
      else deleteSession(today);
    });
    // The button that was pressed is gone with the preview: land on the moved session's header.
    focusWhenReady(() => document.querySelector<HTMLElement>("[data-train-title]"));
  };

  /** A moved session no strength has been logged in yet can go back to this date's own plan. */
  const canRevert = !!saved && !!plannedFor && !isPreview && !isStrengthStarted(session) && !session.completedAt;
  /** Drop a moved session: today shows its own plan again (Undo restores the moved one). */
  const revertToTodaysPlan = () => {
    const before = stored;
    // Notes written on the moved session (or carried into it by "Replace") stay with the day, and
    // so do its rehab blocks (this page doesn't show them; it moves strength only).
    const rehab = stored.blocks.filter((b) => b.kind === "rehab");
    if (session.notes || rehab.length)
      saveSession({
        ...fresh,
        label: programDay ? fresh.label : "Extra session",
        notes: session.notes,
        blocks: [...fresh.blocks, ...rehab],
        ...(stored.rehabCleared && { rehabCleared: stored.rehabCleared }),
      });
    else deleteSession(date);
    offerUndo("Back to today's plan", () => saveSession(before));
    focusWhenReady(() => document.querySelector<HTMLElement>("[data-train-title]"));
  };

  // --- Accessories --------------------------------------------------------------------------
  const recentIds = useMemo(() => {
    const ids: number[] = [];
    for (const s of [...data.sessions].sort((a, b) => (a.date < b.date ? 1 : -1)))
      for (const b of s.blocks) for (const e of b.exercises) if (!ids.includes(e.exerciseId)) ids.push(e.exerciseId);
    return ids;
  }, [data.sessions]);

  const addExercise = (ex: Exercise) => {
    if (adding?.mode === "pair") return addToSuperset(adding.blockId, ex);
    const into = adding?.into ?? "accessories";
    if (typeof into === "object") {
      // Rehab (SPEC §6.8): from its last rehab performance, else its last accessory one, else 3 × default.
      const sets = setsForAddedExercise(ex, session, data, { rehab: true });
      const block: Block = { id: newId(), kind: "rehab", exercises: [{ exerciseId: ex.id, measure: ex.measure, sets }] };
      if (into.rehab) block.rehab = into.rehab;
      commit({ ...session, blocks: [...session.blocks, block] });
    } else {
      // Pre-filled from the last time it was done, as this session's own pre-fill would carry it.
      const sets = setsForAddedExercise(ex, session, data);
      const block: Block = { id: newId(), kind: "accessory", exercises: [{ exerciseId: ex.id, measure: ex.measure, sets }] };
      if (into === "core") block.section = "core";
      const next = { ...session, blocks: [...session.blocks, block] };
      // Into its subsection: stored main, Accessories, Core, rehab (the page's order).
      commit(core ? normalizeSectionOrder(next, structure) : next);
    }
    tick();
    setAdding(null);
  };

  // --- Superset & workout structure (src/shared/sessionStructure) ---------------------------
  // Without the training day this page shows no subsections: Core is read as accessories —
  // listed, lettered and moved among them in stored order (sessionStructure's default), as an
  // older build reads a document holding Core. With it, Strength holds Accessories and Core, and
  // letters run through the page: Accessories, Core, then Rehab. `section` is kept by every edit.
  const letters = supersetLetters(session, structure);
  const accessories = core ? groupBlocks(view, "accessories", structure) : accessoryBlocks(session);
  const coreBlocks = core ? groupBlocks(view, "core", structure) : [];
  /**
   * A main-lift day of a later plan that nothing carries into (SPEC §6.5, pre-fill: no earlier day
   * had its main lift or its name): it starts with its main lift only — said once, while unsaved.
   */
  const newProgramDay =
    !saved &&
    accessories.length === 0 &&
    programDay?.primaryExerciseId != null &&
    planAt(program, plannedFor ?? date).index > 0 &&
    !templateSource(plannedFor ?? date, data);
  const openManage = (blockId: string, status = "") => {
    setStructureStatus(status);
    setSheetUndo(null);
    setManaging(blockId);
  };
  /** A superset member's control in the open sheet, by the member's key. */
  const memberControl = (key: string, which: "up" | "remove") => () =>
    document.querySelector<HTMLElement>(`[data-member="${key}"] ${which === "up" ? '[data-move="up"]' : "[data-remove]"}`);
  /** Save a structure edit made in an open sheet, and say what it did (the sheet's live region). */
  const restructure = (next: Session, status: string) => {
    if (next === session) return false;
    tick();
    commit(next);
    setStructureStatus(status);
    setSheetUndo(null);
    return true;
  };
  const exAt = (p: ExPlace) => session.blocks.find((b) => b.id === p.blockId)?.exercises[p.exIdx];
  /** The key and announcement of a block's last member, after an edit that added it. */
  const joined = (next: Session, blockId: string, name: string) => {
    const letter = supersetLetters(next).get(blockId) ?? "";
    const list = next.blocks.find((b) => b.id === blockId)?.exercises ?? [];
    const n = list.length;
    return {
      key: list[n - 1] ? exKey(list[n - 1]!, n - 1, blockId) : "",
      status: `${name} added to Superset ${letter} as ${letter}${n}`,
    };
  };
  const moveMember = (blockId: string, exIdx: number, delta: -1 | 1) => {
    const e = exAt({ blockId, exIdx });
    if (!e) return;
    const next = reorderInBlock(session, blockId, exIdx, exIdx + delta);
    const letter = supersetLetters(next).get(blockId) ?? "";
    const n = next.blocks.find((b) => b.id === blockId)?.exercises.length ?? 0;
    restructure(next, `${exName(e.exerciseId)} moved ${delta < 0 ? "up" : "down"} · now ${letter}${exIdx + delta + 1} of ${n}`);
  };

  /**
   * Take an exercise out of its superset into a block of its own right after it, with an Undo
   * that puts it back at its place: from the toast, or — taken out in the superset sheet — from
   * the sheet (its toast is offered once the sheet closes). An Undo that can no longer apply (the
   * superset filled up since, say) says so instead.
   */
  const removeFromSuperset = (from: ExPlace, inSheet: boolean) => {
    const e = exAt(from);
    if (!e) return null;
    const letter = letters.get(from.blockId) ?? "";
    const name = exName(e.exerciseId);
    const ownId = newId();
    const next = splitOut(session, from, ownId);
    if (next === session) return null;
    tick();
    const undo = commit(next, {
      message: `${name} removed from Superset ${letter}`,
      toast: !inSheet,
      revert: (cur, saved) => {
        const r = rejoinSuperset(cur, from, ownId, e.exerciseId, [e, saved.blocks.find((b) => b.id === ownId)?.exercises[0]]);
        if ("session" in r) return r.session;
        return r.cannot === "full"
          ? `Can't undo: Superset ${letter} is full (${MAX_SUPERSET} exercises)`
          : r.cannot === "superset-gone"
            ? `Can't undo: Superset ${letter} is no longer in this workout`
            : `Can't undo: ${name} is no longer in this workout`;
      },
      onUndone: () => {
        setSheetUndo(null);
        if (managingNow.current === from.blockId) {
          setStructureStatus(`${name} back in Superset ${letter} as ${letter}${from.exIdx + 1}`);
          focusWhenReady(memberControl(exKey(e, from.exIdx, from.blockId), "remove"));
        } else focusWhenReady(exControl(from, "options"));
      },
    });
    return { next, ownId, name, letter, undo };
  };
  const removeMember = (blockId: string, exIdx: number) => {
    const r = removeFromSuperset({ blockId, exIdx }, true);
    if (!r) return;
    setStructureStatus(`${r.name} removed from Superset ${r.letter} · now right after it`);
    setSheetUndo(r.undo ? { blockId, label: `${r.name} is on its own now, right after the superset.`, name: r.name, undo: r.undo } : null);
    // Its row is gone (with the button pressed): back to the top of the list.
    focusWhenReady(() => document.querySelector<HTMLElement>("[data-superset-members]"));
  };

  /**
   * An exercise of this workout joins a superset at its end, with all its sets ("Add from this
   * workout", or picked in "Add another exercise": `reopen` brings the superset sheet back). Focus
   * goes to its row's Move up.
   */
  const addExisting = (blockId: string, from: ExPlace, reopen = false) => {
    const e = exAt(from);
    const next = e ? moveExerciseToBlock(session, from, blockId) : session;
    if (!e || next === session) {
      if (reopen) openManage(blockId);
      return;
    }
    const { key, status } = joined(next, blockId, exName(e.exerciseId));
    tick();
    commit(next);
    if (reopen) openManage(blockId, status);
    else {
      setStructureStatus(status);
      setSheetUndo(null);
    }
    focusWhenReady(memberControl(key, "up"));
  };
  /**
   * "Add another exercise" picked one: an exercise elsewhere in this workout moves in (keeping its
   * sets) rather than being added twice; one already in the superset, or the main lift, isn't
   * offered (AddExerciseSheet shows them disabled); anything else is added pre-filled. The
   * superset sheet comes back, announcing it, with focus on the new member.
   */
  const addToSuperset = (blockId: string, ex: Exercise) => {
    const standing = addStandings(session, blockId).get(ex.id);
    if (standing?.kind === "member" || standing?.kind === "main") return;
    setAdding(null);
    if (standing?.kind === "elsewhere") return addExisting(blockId, standing.place, true);
    const dest = session.blocks.find((b) => b.id === blockId);
    if (!dest || dest.exercises.length >= MAX_SUPERSET) return openManage(blockId);
    // Pre-filled like an exercise added by hand.
    const item = { exerciseId: ex.id, measure: ex.measure, sets: setsForAddedExercise(ex, session, data) };
    const next = mapBlock(session, blockId, (b) => ({ ...b, exercises: [...b.exercises, item] }));
    const { key, status } = joined(next, blockId, ex.name);
    tick();
    commit(next);
    openManage(blockId, status);
    focusWhenReady(memberControl(key, "up"));
  };
  /** What "Add another exercise" shows for an exercise of the library (see addToSuperset). */
  const pairMarks = (blockId: string): ReadonlyMap<number, ExerciseMark> => {
    const letter = letters.get(blockId);
    const out = new Map<number, ExerciseMark>();
    for (const [id, st] of addStandings(session, blockId)) {
      if (st.kind === "member")
        out.set(id, { note: letter ? `Already in Superset ${letter}` : "Already in this superset", disabled: true });
      else if (st.kind === "main") out.set(id, { note: "Main lift · stays on its own", disabled: true });
      else {
        const from = letters.get(st.place.blockId);
        out.set(id, { note: `${from ? `In Superset ${from}` : "In this workout"} · moves here`, disabled: false });
      }
    }
    return out;
  };
  /** A block as the order sheet and its announcements name it: "Superset A", or its exercise. */
  const blockTitle = (b: Block, ls: ReadonlyMap<string, string> = letters) =>
    b.exercises.length > 1 ? `Superset ${ls.get(b.id) ?? ""}` : exName(b.exercises[0]!.exerciseId);
  /** The groups the order sheet lists (the training day): Strength's Accessories and Core, or one rehab block's. */
  const orderGroups =
    typeof ordering === "object"
      ? // This rehab block's own blocks only (`""`: those naming none) — the ones `moveBlock` moves among.
        [{ key: "rehab", label: "Rehab", blocks: view.blocks.filter((b) => b.kind === "rehab" && (b.rehab ?? "") === ordering.rehab) }]
      : [
          { key: "accessories", label: "Accessories", blocks: accessories },
          { key: "core", label: "Core", blocks: coreBlocks },
        ];
  /**
   * A move in the grouped order sheet (`index` into its whole list): within a subsection, or —
   * the last accessory moved down, the first of Core moved up — across into the other one.
   */
  const moveInOrder = (index: number, delta: -1 | 1) => {
    const flat = orderGroups.flatMap((g) => g.blocks.map((b, j) => ({ b, g: g.key, j, n: g.blocks.length })));
    const at = flat[index];
    if (!at) return;
    const what = blockTitle(at.b);
    const was = letters.get(at.b.id);
    let next: Session;
    let status: string;
    if (at.g === "accessories" && delta === 1 && at.j === at.n - 1) {
      next = moveToSection(session, at.b.id, "core", 0);
      status = `${what} moved to Core, position 1`;
    } else if (at.g === "core" && delta === -1 && at.j === 0) {
      next = moveToSection(session, at.b.id, "accessories");
      status = `${what} moved to Accessories, position ${accessories.length + 1}`;
    } else {
      next = moveBlock(session, at.b.id, at.j + delta, structure);
      status = `${what} moved ${delta < 0 ? "up" : "down"} · ${at.j + delta + 1} of ${at.n}`;
    }
    const now = supersetLetters(next, structure).get(at.b.id);
    restructure(next, `${status}${was && now !== was ? ` · now Superset ${now}` : ""}`);
  };
  /**
   * Move an accessory block — a superset whole — to Strength's other subsection, with an Undo that
   * puts it back where it was (its place, and its `section` as it was), on the session as it is then.
   * Returns what it did, for the open sheet's live region.
   */
  const moveSection = (blockId: string, to: "accessories" | "core"): string | null => {
    const b = session.blocks.find((x) => x.id === blockId && x.kind === "accessory");
    if (!b) return null;
    const from = blockGroup(b, structure) as "accessories" | "core";
    const fromIdx = groupBlocks(session, from, structure).indexOf(b);
    const wasSection = b.section;
    const next = moveToSection(session, blockId, to);
    if (next === session) return null;
    const what = blockTitle(b);
    const where = to === "core" ? "Core" : "Accessories";
    const pos = groupBlocks(next, to, structure).findIndex((x) => x.id === blockId) + 1;
    const now = supersetLetters(next, structure).get(blockId);
    tick();
    commit(next, {
      message: `${what} moved to ${where}`,
      revert: (cur) =>
        mapBlock(moveToSection(cur, blockId, from, fromIdx), blockId, (x) => {
          const { section: _s, ...rest } = x;
          return wasSection === undefined ? rest : { ...rest, section: wasSection };
        }),
      onUndone: () => focusWhenReady(exControl({ blockId, exIdx: 0 }, "options")),
    });
    return `${what} moved to ${where}, position ${pos}${now && now !== letters.get(blockId) ? ` · now Superset ${now}` : ""}`;
  };
  const moveAccessory = (index: number, delta: -1 | 1) => {
    const b = accessories[index];
    if (!b) return;
    const next = moveBlock(session, b.id, index + delta);
    const was = letters.get(b.id);
    const now = supersetLetters(next).get(b.id);
    const what = was ? `Superset ${was}` : exName(b.exercises[0]!.exerciseId);
    restructure(
      next,
      `${what} moved ${delta < 0 ? "up" : "down"} · ${index + delta + 1} of ${accessories.length}${was && now !== was ? ` · now Superset ${now}` : ""}`,
    );
  };

  /** Log every still-open set of one exercise, or of a whole superset block, at its targets. */
  const logRemaining = (scope: ExRef | { blockId: string }, what: string) => {
    let n = 0;
    const logEx = (e: BlockExercise): BlockExercise => {
      if (e.skipped) return e;
      n += e.sets.filter(loggable).length;
      const weighted = exWeighted(e.exerciseId);
      return { ...e, sets: e.sets.map((x) => logAsPlanned(x, weighted)) };
    };
    const next =
      "exIdx" in scope
        ? mapExercise(session, scope, logEx)
        : mapBlock(session, scope.blockId, (b) => ({ ...b, exercises: b.exercises.map(logEx) }));
    if (!n) return;
    tick();
    commit(next, { message: `${what} · ${plural(n, "set")} logged`, scope });
    rest.start(restFor("accessory"));
    setLastLogged(null);
  };

  /** After a sheet action logged sets: show the next open set below the block, if covered. */
  const revealNextAfterBlock = (blockId: string) =>
    afterLayout(() => {
      const block = document.querySelector(`[data-block="${blockId}"]`);
      const inBlock = block?.querySelector("[data-set][data-open]");
      const after = block
        ? [...document.querySelectorAll("[data-set][data-open]")].find(
            (el) => block.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING,
          )
        : null;
      revealAboveDock(inBlock ?? after ?? null);
    });

  /** Log the next open set of each exercise in a superset: one round (A1, A2, …). */
  const logRound = (blockId: string, what: string) => {
    let n = 0;
    /** The round's first set: on the training day the rest pill's "next" follows it (A1's next set). */
    let first: SetRef | null = null;
    const next = mapBlock(session, blockId, (b) => ({
      ...b,
      exercises: b.exercises.map((e, exIdx) => {
        const i = e.skipped ? -1 : e.sets.findIndex(loggable);
        if (i === -1) return e;
        n++;
        first ??= { blockId, exIdx, setId: e.sets[i]!.id };
        const weighted = exWeighted(e.exerciseId);
        return { ...e, sets: e.sets.map((x, j) => (j === i ? logAsPlanned(x, weighted) : x)) };
      }),
    }));
    if (!n) return;
    tick();
    commit(next, { message: `${what} · round logged`, scope: { blockId } });
    rest.start(restFor("accessory"));
    setLastLogged(core ? first : null);
  };

  /**
   * Skip an accessory for today only: the next session of this day type still carries it.
   * Skipping offers an Undo; the skipped row's own "Unskip" reverses it any time later.
   */
  const setSkipped = (ref: ExRef, skipped: boolean) =>
    commit(
      mapExercise(session, ref, (e) => {
        if (skipped) return { ...e, skipped: true };
        const { skipped: _unskip, ...kept } = e;
        return kept;
      }),
      // The exercise is named by the row that just changed; keep the toast short.
      skipped
        ? {
            message: `Skipped today · stays in next ${weekday}'s plan`,
            scope: ref,
            onUndone: () => focusWhenReady(exControl(ref, "options")),
          }
        : undefined,
    );
  /**
   * Take an exercise out of the session (its block goes with its last exercise), with an Undo that
   * puts it back where it was on the session as it is when tapped, nothing else changed. A rehab
   * block left with nothing of it is marked cleared (`withClearedRehab`): the day doesn't draft it
   * again (set up, empty) — until the Undo, or an exercise added to it.
   */
  const removeExercise = (ref: ExRef) => {
    const block = session.blocks.find((b) => b.id === ref.blockId);
    const ex = block?.exercises[ref.exIdx];
    if (!block || !ex) return;
    const at = session.blocks.indexOf(block);
    const removed = mapBlock(session, block.id, (b) => {
      const exercises = b.exercises.filter((_, i) => i !== ref.exIdx);
      return exercises.length ? { ...b, exercises } : null;
    });
    const setIds = new Set(ex.sets.map((s) => s.id));
    commit(block.kind === "rehab" ? withClearedRehab(removed, session) : removed, {
      message: `${exName(ex.exerciseId)} removed`,
      revert: (cur) => {
        // Back in this workout already (another device, a merge): nothing to put back.
        if (cur.blocks.some((b) => b.exercises.some((e) => e.exerciseId === ex.exerciseId && e.sets.some((s) => setIds.has(s.id)))))
          return cur;
        const own = cur.blocks.find((b) => b.id === block.id);
        let out: Session;
        if (own) {
          if (own.exercises.length >= MAX_SUPERSET) return `Can't undo: the superset is full (${MAX_SUPERSET} exercises)`;
          out = mapBlock(cur, block.id, (b) => ({
            ...b,
            exercises: [...b.exercises.slice(0, ref.exIdx), ex, ...b.exercises.slice(ref.exIdx)],
          }));
        } else {
          if (cur.blocks.length >= MAX_BLOCKS) return `Can't undo: a session holds up to ${MAX_BLOCKS} blocks`;
          const blocks = [...cur.blocks];
          blocks.splice(Math.min(at, blocks.length), 0, block);
          out = core ? normalizeSectionOrder({ ...cur, blocks }, structure) : { ...cur, blocks };
        }
        // A rehab block it cleared holds it again: no longer cleared.
        return block.kind === "rehab" ? withClearedRehab(out, out) : out;
      },
      onUndone: () => focusWhenReady(exControl(ref, "options")),
    });
  };
  /** The skipped row's Unskip button, or (once unskipped) that exercise's options button. */
  const exControl = (ref: ExRef, which: "unskip" | "options") => () =>
    document.querySelector<HTMLElement>(`[data-ex="${ref.blockId}:${ref.exIdx}"][data-control="${which}"]`);

  // --- Not today / Bring back (SPEC §6.5, sections.ts) -----------------------------------------
  // Stored as the existing skip flags. Undo — and Bring back while that Undo is still offered —
  // put back exactly the flags there were (`restoreSkips`), on the session as it is then, and only
  // in that part; after the toast has gone, Bring back clears them all (`bringBack`).
  const skipUndos = useRef(new Map<string, UndoHandle>());
  /** A part's Not today / Bring back control, wherever it is on the page now. */
  const skipControl = (scope: SkipScope, which: "skip" | "back") => () => {
    if (typeof scope === "object") {
      const root = document.querySelector(`[data-rehab-section="${scope.rehab}"]`);
      return root?.querySelector<HTMLElement>(which === "skip" ? "[data-skip-section]" : "[data-bring-back-section]") ?? null;
    }
    // A section head's own controls (DaySection), by its anchor.
    if (scope === "strength")
      return document.querySelector<HTMLElement>(
        which === "skip" ? '[data-skip-section="strength"]' : '[data-bring-back-section="strength"]',
      );
    return document.querySelector<HTMLElement>(which === "skip" ? `[data-skip-scope="${scope}"]` : `[data-bring-back="${scope}"]`);
  };
  const skipPart = (scope: SkipScope) => {
    const before = session;
    const next = skipSection(session, scope);
    if (next === session) return;
    tick();
    const handle = commit(next, {
      message: `${scopeLabel(scope)}: not today`,
      revert: (cur) => restoreSkips(cur, before, scope),
      onUndone: () => focusWhenReady(skipControl(scope, "skip")),
    });
    if (handle) skipUndos.current.set(scopeKey(scope), handle);
    focusWhenReady(skipControl(scope, "back"));
  };
  const bringBackPart = (scope: SkipScope) => {
    const key = scopeKey(scope);
    const offered = skipUndos.current.get(key);
    skipUndos.current.delete(key);
    tick();
    if (offered?.isOffered()) offered.run();
    else {
      const before = session;
      const next = bringBack(session, scope);
      if (next === session) return;
      commit(next, {
        message: `${scopeLabel(scope)} brought back`,
        revert: (cur) => restoreSkips(cur, before, scope),
        onUndone: () => focusWhenReady(skipControl(scope, "back")),
      });
    }
    focusWhenReady(skipControl(scope, "skip"));
  };

  /** Move the open sets of an accessory to the suggested load (never automatic). */
  const applyHint = (ref: ExRef, weight: number, name: string) => {
    tick();
    commit(
      mapExercise(session, ref, (e) => ({ ...e, sets: e.sets.map((x) => (loggable(x) ? { ...x, targetWeight: weight } : x)) })),
      { message: `${name} → ${lb(weight)} lb`, scope: ref },
    );
  };

  const addAccessorySet = (ref: ExRef) =>
    commit(
      mapExercise(session, ref, (x) => {
        if (x.sets.length >= MAX_SETS) return x;
        return { ...x, sets: [...x.sets, nextSetAfter(x.sets[x.sets.length - 1], exWeighted(x.exerciseId))] };
      }),
    );

  const editingFound = findSet(session, editing);
  const amrapFound = findSet(session, amrap);
  const actionsBlock = actions ? session.blocks.find((b) => b.id === actions.blockId) : undefined;
  const actionsEx = actions ? actionsBlock?.exercises[actions.exIdx] : undefined;
  // What this page's strength moved (rehab, not shown here, apart; lifetime volume sums every block).
  const volume = strengthVolume(session);
  // Exercises skipped today count toward nothing (the same counts Today shows); rehab, which this
  // page doesn't show, counts toward nothing either: Finish is about strength (SPEC §6.7).
  const { done: doneSets, total: totalSets } = strengthCounts(session);
  /** The same counts as Strength shows them (`view`: skip flags held while a field is typed in). */
  const shownCounts = strengthCounts(view);
  const blocksFull = session.blocks.length >= MAX_BLOCKS;
  /** A previewed day with planned work can be done today instead (not once today holds logged work). */
  const canMove = isPreview && !earlyDone && !todayBusy && totalSets > 0 && todaySaved?.plannedFor !== date;

  // The rest pill's "next 225 · 45 45": the set after the one that started the rest (without one —
  // a rest restored after a reload — the first open set of a session in progress). Barbell lifts
  // show their plates; anything else with a load just the load ("next 50 lb").
  const [restDate, setRestDate] = useState(date);
  if (restDate !== date) {
    setRestDate(date);
    setLastLogged(null);
  }
  // Strength finished, rehab still goes on (the training day): what comes next is rehab's.
  const nextUp =
    isPreview || (!lastLogged && !isStrengthStarted(session))
      ? null
      : !session.completedAt
        ? nextOpenSet(session, lastLogged, structure)
        : core && lastLogged && session.blocks.find((b) => b.id === lastLogged.blockId)?.kind === "rehab"
          ? nextOpenSet({ ...session, blocks: session.blocks.filter((b) => b.kind === "rehab") }, lastLogged, structure)
          : null;
  const nextIsBarbell =
    !!nextUp && nextUp.ex.measure === "reps" && (nextUp.block.kind === "primary" || exById(nextUp.ex.exerciseId)?.category === "primary");
  // An unweighted exercise's next set has no load to show, whatever target it still holds.
  const nextWeightLb = nextUp ? effectiveTargetWeight(nextUp.set, loadedIn(nextUp.block, nextUp.ex.exerciseId)) : null;

  /**
   * While resting, the next set stays clear of the dock: when the dock grows over it after the
   * first reveal (a toast arrives — merged changes, sync — or the pill grows), bring it back up.
   * Only a set the growth covered (it was on screen above the old dock edge); one the athlete
   * scrolled away from is left alone.
   */
  const dockTop = useDockTop();
  const lastDockTop = useRef(dockTop);
  const resting = rest.from !== null;
  const nextUpId = nextUp?.set.id ?? null;
  useEffect(() => {
    const was = lastDockTop.current;
    lastDockTop.current = dockTop;
    if (!resting || !nextUpId || dockTop >= was) return;
    afterLayout(() => {
      const el = document.querySelector(`[data-set="${nextUpId}"][data-open]`);
      const r = el?.getBoundingClientRect();
      if (el && r && r.top >= 0 && r.top < was && r.bottom > dockTop - 16) revealAboveDock(el);
    });
  }, [dockTop, resting, nextUpId, revealAboveDock]);

  /** Edited set can be deleted: any accessory set, or a main-lift set added beyond the plan. */
  const canDelete = (f: NonNullable<ReturnType<typeof findSet>>) => f.block.kind !== "primary" || (!f.set.amrap && f.index >= plannedCount);

  const go = (d: string) => navigate(d === today ? "/train" : `/train/${d}`);

  /** The day every part of the page reads. */
  const day: TrainDay = { date, today, isToday, isPreview, isRecord, weekday };
  /** What every block list on the page reads (superset letters run through the page). */
  const list: BlockListContext = { isPreview, isRecord, letters, exName, exWeighted, folded: folds.folded };
  /** Rehab's lists: finishing strength doesn't make rehab a record (only another day does). */
  const rehabList: BlockListContext = { ...list, isRecord: !isToday };
  /** What a block list's controls do: the same for every list on the page. */
  const blockActions: BlockActions = {
    onFold: setFolded,
    onCheck: toggleDone,
    onEditSet: (ref) => setEditing(ref),
    onOptions: (ref) => setActions(ref),
    onUnskip: (ref) => {
      setSkipped(ref, false);
      focusWhenReady(exControl(ref, "options"));
    },
    onAddSet: (ref) => {
      addAccessorySet(ref);
      tick();
    },
    onManage: (blockId) => openManage(blockId),
    onApplyHint: (ref, weight, name) => {
      applyHint(ref, weight, name);
      // The hint row goes once the sets are at the suggestion.
      focusWhenReady(exControl(ref, "options"));
    },
    onDismissHint: (ref, exerciseId) => {
      dismissHint(exerciseId);
      focusAfter(exControl(ref, "options"));
    },
    // The training day: a superset's next round from under its members (mockups 01, 04).
    onLogRound: core
      ? (blockId) => {
          logRound(blockId, `Superset ${letters.get(blockId) ?? ""}`);
          revealNextAfterBlock(blockId);
        }
      : undefined,
  };
  /** An accessory's progression hint, while it still says something and isn't dismissed for the day. */
  const hintFor = (e: BlockExercise) => {
    const hint =
      isPreview || session.deload || session.completedAt
        ? null
        : accessoryHint(e.exerciseId, date, data.sessions, prefs.accessoryIncrementLb, {
            weighted: exWeighted(e.exerciseId),
            // Only performances in the measure this block is shown and logged in:
            // the exercise's current one, or the one its logged sets were done in.
            measure: e.measure,
          });
    return !!hint && hintApplies(hint, e.sets) && !hintDismissed(e.exerciseId) ? hint : null;
  };

  // --- The training day's sections (flag `trainDay`; SPEC §6.7, sections.ts) -------------------
  // Numbered in the day's order (`sections`, above): Metcon, Strength, each rehab block, Zone 2.
  const strengthInfo = sections.find((x) => x.key === "strength") ?? null;
  const rehabInfos = sections.filter((x) => x.key === "rehab");
  const currentKey = core ? currentSection(sections) : null;
  /** The day has Strength: with the training day as `daySections` says; without it, a planned day or one with a session. */
  const hasStrength = core ? !!strengthInfo : isPlannedDay || !!saved;
  /** A section's number and whether it is the current one — neither with a single section on the day (nothing to count or point at). */
  const sectionPlace = (info: DaySectionInfo) =>
    sections.length > 1 ? { index: sections.indexOf(info) + 1, current: currentKey === info } : { index: undefined, current: false };
  /** `sectionPlace` for a head that always shows a number (DaySection's `index` is required). */
  const numberedPlace = (info: DaySectionInfo) => {
    const p = sectionPlace(info);
    return { ...p, index: p.index ?? 1 };
  };
  /** A section's anchor (the rail's links, `/train#zone2`): its key; the second rehab block's is `rehab-2`. */
  const anchorOf = (info: DaySectionInfo) => {
    if (info.key !== "rehab") return info.key;
    const n = rehabInfos.indexOf(info);
    return n <= 0 ? "rehab" : `rehab-${n + 1}`;
  };
  /** Not today is offered on the day being trained only: a past day was done or it wasn't. */
  const skippable = (st: ReturnType<typeof scopeState>) => (isToday ? st : { ...st, canSkip: false });
  /** The Strength section's Finish button (FinishPanel's), for focus after an Undo. */
  const finishButton = () =>
    [...document.querySelectorAll<HTMLElement>("#strength button")].find((b) => b.textContent?.trim() === "Finish strength") ?? null;
  const setsLeft = setsLeftSentence(
    (["main", "accessories", "core"] as const).map((sub) => {
      const c = scopeState(session, sub).counts;
      return { label: sub === "main" ? "Main lift" : sub === "core" ? "Core" : "Accessories", left: c.total - c.done };
    }),
  );
  /** The Finish guardrail: what is left by subsection, and finishing with the untouched exercises marked Not today. */
  const finishGuardrail: FinishGuardrail | null = core
    ? {
        // Nothing of Strength logged (its main lift skipped): finishing would record a Strength done with nothing
        // in it — Skip Strength is the way to say it isn't happening today.
        left:
          doneSets === 0 && setsLeft && skippable(scopeState(session, "strength")).canSkip
            ? `${setsLeft} Nothing is logged yet — not lifting today? Skip Strength instead.`
            : setsLeft,
        // Marking needs something of Strength logged: with nothing logged it would finish a Strength all Not today.
        onFinishMarkingRest:
          doneSets > 0 && markRestNotToday(session) !== session
            ? () => {
                const before = session;
                const finishedAt = new Date().toISOString();
                success();
                retireUndo();
                commit(
                  { ...markRestNotToday(session), completedAt: finishedAt },
                  {
                    message: "Strength finished · the rest not today",
                    // On the session as it is then: the flags of Strength as they were, and open again if still finished so.
                    revert: (cur) => {
                      const flags = restoreSkips(cur, before, "strength");
                      return cur.completedAt === finishedAt ? { ...flags, completedAt: before.completedAt } : flags;
                    },
                    onUndone: () => focusWhenReady(finishButton),
                  },
                );
                rest.stop();
              }
            : null,
      }
    : null;
  /**
   * Finishing needs no logged set when the main lift was skipped today (the day can still close) —
   * on the training day only while something of Strength isn't skipped: Strength all Not today
   * offers no Finish, and rehab never finishes it.
   */
  const allowEmptyFinish = primarySkipped && (!core || !strengthSkipped(session));

  /** Without the training day: Reset to plan / Discard session as before (a session without rehab is deleted). */
  const legacyReset = () => {
    const before = stored;
    const rehab = stored.blocks.filter((b) => b.kind === "rehab");
    const kept = !rehab.length ? null : earlyDone ? { ...stored, blocks: rehab } : resetStrength(stored, data, { core });
    if (kept) saveSession(kept);
    else deleteSession(date);
    offerUndo(earlyDone ? "Session discarded" : "Reset to plan", () => saveSession(before));
  };
  /** An extra session's strength on a day whose plan has none: the control reads "Remove strength". */
  const removesStrength = core && !!strengthInfo && !strengthInfo.planned;
  /**
   * The training day's Reset to plan / Discard session / Remove strength — strength only: the day's
   * notes, rehab and cleared rehab stay. Reset rebuilds strength from the plan (`resetStrength`); Discard
   * (a plan done early) and Remove leave a document that holds no Strength (`holdsStrength`: the plan's
   * label, never the extra session's), or none when nothing else is left. The Undo puts back only
   * strength — its blocks, label and plan fields — on the session as it is when tapped.
   */
  const resetOrRemoveStrength = () => {
    const before = stored;
    const removing = removesStrength;
    const rehab = stored.blocks.filter((b) => b.kind === "rehab");
    const others = { notes: stored.notes, blocks: rehab, ...(stored.rehabCleared && { rehabCleared: stored.rehabCleared }) };
    const anyOther = rehab.length > 0 || !!stored.notes || !!stored.rehabCleared?.length;
    const kept =
      earlyDone || removing ? (anyOther ? { ...fresh, ...others, completedAt: null } : null) : resetStrength(stored, data, { core });
    if (kept) saveSession(kept);
    else deleteSession(date);
    offerUndo(earlyDone ? "Session discarded" : removing ? "Strength removed" : "Reset to plan", () => {
      const cur = cachedSession(date);
      if (!cur) return saveSession(before);
      if (isStrengthStarted(cur)) return void toast.show({ message: "Can't undo: strength was logged since", tone: "warn" });
      saveSession({
        ...cur,
        label: before.label,
        cycle: before.cycle,
        week: before.week,
        deload: before.deload,
        primaryMaxLb: before.primaryMaxLb,
        planSig: before.planSig,
        blocks: [...before.blocks.filter(isStrengthBlock), ...cur.blocks.filter((b) => !isStrengthBlock(b))],
      });
    });
    // The control is gone with Strength: back to its chip in Add to the day.
    if (removing) focusWhenReady(() => addChip("strength"));
  };

  const finishAndReset = (
    <div className="mt-10 flex flex-col items-center gap-4">
      <FinishPanel
        session={session}
        dock
        layoutChangedAt={foldedByHandAt}
        allowEmpty={allowEmptyFinish}
        doneSets={shownCounts.done}
        totalSets={shownCounts.total}
        volume={volume}
        exName={exName}
        noun={core ? "strength" : "session"}
        guardrail={finishGuardrail}
        onFinish={() => {
          // Strength finished only with something of it logged (or its main lift skipped): rehab never finishes it.
          if (core && doneSets === 0 && !allowEmptyFinish) return;
          success();
          // A leftover Undo (a set logged a moment ago) would undo into a finished session.
          retireUndo();
          commit({ ...session, completedAt: new Date().toISOString() });
          rest.stop();
        }}
        onReopen={() => commit({ ...session, completedAt: null })}
      />
      {saved && !plannedFor && !isStrengthStarted(session) && !session.completedAt && (
        <button type="button" className="label min-h-11 px-3 text-mute" onClick={() => (core ? resetOrRemoveStrength() : legacyReset())}>
          {earlyDone ? "Discard session" : removesStrength ? "Remove strength" : "Reset to plan"}
        </button>
      )}
    </div>
  );

  const notes = (
    <Section label="Notes">
      <JournalText
        key={date}
        ariaLabel="Session notes"
        value={session.notes || null}
        onSave={(v) => commit({ ...(cachedSession(date) ?? session), notes: v ?? "" })}
        placeholder="Cues, feel, what to change next time…"
        minRows={2}
      />
    </Section>
  );

  /** The Strength part of the day (`info`: the training day's section, else Train as before). */
  const strengthSection = (info: DaySectionInfo | null) => (
    <StrengthSection
      day={day}
      session={view}
      exById={exById}
      toProgram={toProgram}
      main={{
        block: view.blocks.find((b) => b.kind === "primary"),
        ex: primaryEx,
        exId: primaryExId,
        name: primaryName,
        max: primaryMax,
        started: primaryStarted,
        skipped: !!view.blocks.find((b) => b.kind === "primary")?.skipped,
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
      }}
      mainActions={{
        onSetMax: (exerciseId) => setMaxFor(exById(exerciseId) ?? null),
        onSwap: () => setSwapOpen(true),
        onRemoveAdded: removeAddedMain,
        onSkip: (skip) => setPrimarySkipped(skip),
        onSkipRest: skipRestOfMain,
        onRestore: restoreMain,
        onAddSet: addMainSet,
        onAmrap: (ref) => setAmrap(ref),
      }}
      accessories={{
        blocks: accessories,
        newProgramDay,
        blocksFull,
        onAdd: () => setAdding({ mode: "new", into: "accessories" }),
        onReorder: () => {
          setStructureStatus("");
          setOrdering(true);
        },
      }}
      list={list}
      blockActions={blockActions}
      hintFor={hintFor}
      {...(info && {
        // The day's one fold end is the screen's, after the last section.
        foldEnd: false,
        section: info,
        ...numberedPlace(info),
        anchor: "strength",
        counts: shownCounts,
        volume,
        core: { blocks: coreBlocks, onAdd: () => setAdding({ mode: "new", into: "core" }) },
        skips: {
          strength: skippable(scopeState(view, "strength")),
          accessories: skippable(scopeState(view, "accessories")),
          core: skippable(scopeState(view, "core")),
          onSkip: (scope: StrengthScope) => skipPart(scope),
          onBringBack: (scope: StrengthScope) => bringBackPart(scope),
        },
      })}
    >
      {info && !isPreview ? finishAndReset : null}
    </StrengthSection>
  );

  /** One rehab block's section of the day (the training day). */
  const rehabSection = (info: DaySectionInfo) => {
    const id = info.rehab?.id ?? "";
    const scope = { rehab: id };
    const program = info.rehab?.program ?? null;
    const blocks = view.blocks.filter((b) => b.kind === "rehab" && (b.rehab ?? "") === id);
    // Not set up, an earlier rehab block with sessions: one tap starts from its last session.
    const earlier =
      program && !blocks.length
        ? rehabPrograms(data.settings)
            .filter((p) => p.id !== program.id && p.start < program.start && rehabSessions(p, data.sessions).length > 0)
            .at(-1)
        : undefined;
    return (
      <RehabSection
        key={id || "-"}
        day={day}
        {...sectionPlace(info)}
        anchor={anchorOf(info)}
        section={info}
        blocks={blocks}
        state={skippable(scopeState(view, scope))}
        list={rehabList}
        blockActions={blockActions}
        onAdd={() => setAdding({ mode: "new", into: scope })}
        blocksFull={blocksFull}
        onReorder={() => {
          setStructureStatus("");
          setOrdering(scope);
        }}
        onSkip={() => skipPart(scope)}
        onBringBack={() => bringBackPart(scope)}
        onRemove={
          // Added for the day and still a draft (nothing of it saved): it goes as it came, view state.
          addedSections.has("rehab") && info.added && !isPreview && blocks.every((b) => draftRehabIds.has(b.id))
            ? () => removeSection("rehab")
            : undefined
        }
        startFrom={
          earlier && program
            ? {
                name: earlier.name || "the last block",
                onStart: () => {
                  const room = Math.max(0, MAX_BLOCKS - session.blocks.length);
                  const carried = rehabTemplate(date, program, data, { from: earlier.id }).slice(0, room);
                  if (!carried.length) return;
                  tick();
                  commit(
                    { ...session, blocks: [...session.blocks, ...carried] },
                    { message: `Started from ${earlier.name || "the last block"}` },
                  );
                },
              }
            : null
        }
      />
    );
  };

  // --- The day on Train (flag `trainDay`; SPEC §6.7) ----------------------------------------------
  // The day line and the rail over the numbered sections, Add to the day, the notes at the end.
  /** The day's log (Metcon, Zone 2), and its save: a per-field patch, as Today saves it (`fillZone2Machine` applies). */
  const dayLog = core ? (data.days.find((d) => d.date === date) ?? emptyDayLog(date)) : null;
  const patchDay = (p: DayLogPatch) => saveDay(date, p);
  const complete = core && !isPreview && dayComplete(sections);
  const dayLine = core ? describeDay(sections, { preview: isPreview, complete, current: currentKey }) : undefined;
  const nodes = core
    ? railNodes(sections, {
        anchor: anchorOf,
        current: currentKey,
        zone2: { minutes: dayLog?.zone2Minutes ?? null, planned: planTargets(data.settings, date).zone2Minutes },
      })
    : [];
  /** Whether the rail is there (two or more sections) — held while a field is typed in: it would move everything under it. */
  const railShown = useHeldWhile(nodes.length > 1, typing, date);
  /** What the chips offer — held while a field is typed in, so the block under the sections keeps its height. */
  const addKeys = useHeldWhile(
    core && !isPreview ? addableSections(sections, rehabProgramsAt(data.settings, date).length > 0).join(" ") : "",
    typing,
    date,
  );
  /** Whether the notes are there: on a day with a section, or holding notes (held while typing, as they are typed in). */
  const showNotes = useHeldWhile(core && !isPreview && (sections.length > 0 || !!session.notes), typing, date);
  const headingOf = (anchor: string) => () => document.querySelector<HTMLElement>(`[id="${anchor}"] [data-section-heading]`);
  /** Add a section to the day, in its fixed place; focus goes to its heading. Strength saves the extra session. */
  const addSection = (key: SectionKey) => {
    tick();
    if (key === "strength") commit({ ...session, label: EXTRA_SESSION_LABEL });
    else addedSections.add(key);
    if (key !== "rehab") return focusWhenReady(headingOf(key));
    // Rehab: the heading of the section the add brings (with one there already it is `#rehab-2`, not `#rehab`).
    const there = new Set(rehabInfos.map((x) => x.rehab?.id ?? ""));
    const brought = rehabProgramsAt(data.settings, date).find((p) => !there.has(p.id));
    focusWhenReady(
      () =>
        (brought && document.querySelector<HTMLElement>(`[data-rehab-section="${CSS.escape(brought.id)}"] [data-section-heading]`)) ||
        headingOf("rehab")(),
    );
  };
  /** Take out a section added for the day, nothing logged in it: focus goes back to its chip. */
  const removeSection = (key: SectionKey) => {
    addedSections.remove(key);
    seenSections.current.keys.delete(key);
    focusWhenReady(() => addChip(key));
  };
  /** A section added and untouched shows Remove (Metcon and Zone 2: To do, or a past day's Not done). */
  const removable = (info: DaySectionInfo) =>
    addedSections.has(info.key) && info.added && !isPreview && (info.status === "todo" || info.status === "notDone")
      ? () => removeSection(info.key)
      : undefined;

  /** A rail node folded open as it is tapped: the section it leads to shows its body (view state). */
  const openFromRail = (e: MouseEvent) => {
    const id = (e.target as Element).closest("a")?.getAttribute("href")?.slice(1);
    if ((id === "metcon" || id === "zone2") && folds.folded(id)) folds.setFolded(id, false);
  };
  // Arriving at `/train#zone2` (Today's rows link here): that section opens, and the page goes to it.
  useJumpToHash();
  const hash = location.hash.slice(1);
  const [openedHash, setOpenedHash] = useState("");
  const hashKey = `${location.key}|${hash}`;
  if (core && openedHash !== hashKey && sections.length) {
    setOpenedHash(hashKey);
    if ((hash === "metcon" || hash === "zone2") && folds.folded(hash)) folds.setFolded(hash, false);
  }

  /**
   * The day becoming complete on today, while the page is in use: one sweep of light along the rail
   * (the rail leaves it out with reduced motion). Nothing else moves; there is no modal.
   */
  const [sweep, setSweep] = useState<{ date: string } | null>(null);
  const completeWas = useRef({ date, complete });
  useEffect(() => {
    const was = completeWas.current;
    completeWas.current = { date, complete };
    if (was.date === date && !was.complete && complete && isToday) setSweep({ date });
  }, [date, complete, isToday]);
  useEffect(() => {
    if (!sweep) return;
    const t = window.setTimeout(() => setSweep(null), 1600);
    return () => window.clearTimeout(t);
  }, [sweep]);

  /**
   * The page's title: the plan's label when Strength is planned on the day; else — and for a session of
   * the day's own beside a plan done early or on a day without one ("Extra session") — the weekday.
   */
  const title = core && (!strengthInfo?.planned || session.label === EXTRA_SESSION_LABEL) ? weekday : session.label;

  /** A plan done on another day ("Do this session today"), the day holding no session of its own: Strength is done there. */
  const doneEarlySection = (info: DaySectionInfo, early: NonNullable<typeof shownEarly>) => (
    <DaySection
      key="strength"
      id="strength"
      {...numberedPlace(info)}
      title="Strength"
      state="done"
      meta={
        <>
          {early.label} · Done <span className="text-fg-2">{weekdayName(early.date)}</span>
        </>
      }
    >
      <div className="flex flex-wrap items-center gap-3">
        <Link
          to={early.date === today ? "/train" : `/train/${early.date}`}
          aria-label={`View ${weekdayName(early.date)}'s ${early.label} session`}
          className="btn-ghost whitespace-nowrap"
        >
          View {weekdayName(early.date)}
        </Link>
        {!isPreview && (
          <button
            type="button"
            className="btn-ghost whitespace-nowrap"
            onClick={() => {
              tick();
              // A session of the day's own, empty: the plan stays done where it was. Its rehab stays (a draft stays a draft).
              commit({ ...session, label: EXTRA_SESSION_LABEL, blocks: session.blocks.filter((b) => b.kind === "rehab") });
              // The button goes with this view: on to the new Strength's heading.
              focusWhenReady(headingOf("strength"));
            }}
          >
            <Plus size={16} /> Log a session anyway
          </button>
        )}
      </div>
    </DaySection>
  );

  /** A preview's Strength: the plan, one line per exercise (mockup 09) — unless a main lift can't be calculated yet. */
  const strengthPreview = (info: DaySectionInfo) => {
    const carried = accessories.length + coreBlocks.length > 0;
    return (
      <DaySection
        key="strength"
        id="strength"
        {...numberedPlace(info)}
        title="Strength"
        state="planned"
        meta={session.label !== title ? session.label : undefined}
      >
        <PlanPreview
          groups={[
            {
              label: "Main lift",
              right: (
                <span className="label">
                  max <span className="num text-fg-2">{fmt(primaryMax?.valueLb ?? session.primaryMaxLb, 0)}</span>
                </span>
              ),
              blocks: primaryBlock ? [primaryBlock] : [],
            },
            { label: "Accessories", blocks: accessories },
            { label: "Core", blocks: coreBlocks },
          ]}
          letters={letters}
          exName={exName}
          exWeighted={exWeighted}
          note={
            carried
              ? `Carried over from your last ${weekday}${primaryBlock ? "; main-lift loads use today's max and move with any AMRAP before then" : ""}.`
              : primaryBlock
                ? "Main-lift loads use today's max and move with any AMRAP before then."
                : `Nothing to carry over yet — the accessories you log on a ${weekday} show up here.`
          }
        />
      </DaySection>
    );
  };
  /** A preview's rehab block: what its session will start from, one line per exercise. */
  const rehabPreview = (info: DaySectionInfo) => {
    const id = info.rehab?.id ?? "";
    const program = info.rehab?.program ?? null;
    const blocks = session.blocks.filter((b) => b.kind === "rehab" && (b.rehab ?? "") === id);
    const week = program ? rehabWeek(program, date) : null;
    return (
      <div key={`rehab:${id}`} data-rehab-section={id}>
        <DaySection
          id={anchorOf(info)}
          {...numberedPlace(info)}
          title="Rehab"
          state="planned"
          meta={program ? `${program.name || "Rehab block"}${week !== null ? ` · Week ${week} of ${program.weeks}` : ""}` : undefined}
        >
          {blocks.length ? (
            <PlanPreview groups={[{ blocks }]} letters={letters} exName={exName} exWeighted={exWeighted} />
          ) : (
            <p className="text-sm text-mute">Nothing set up for this session yet.</p>
          )}
        </DaySection>
      </div>
    );
  };

  /** One section of the day, in its place. */
  const daySection = (info: DaySectionInfo) => {
    if (info.key === "strength")
      return shownEarly ? (
        doneEarlySection(info, shownEarly)
      ) : isPreview && !mainNotice ? (
        strengthPreview(info)
      ) : (
        <div key="strength">{strengthSection(info)}</div>
      );
    if (info.key === "rehab") return isPreview ? rehabPreview(info) : rehabSection(info);
    const Log = info.key === "metcon" ? MetconSection : Zone2Section;
    return (
      <Log
        key={info.key}
        day={day}
        {...sectionPlace(info)}
        anchor={info.key}
        log={dayLog!}
        patch={patchDay}
        section={info}
        folded={folds.folded(info.key)}
        onFold={(fold) => setFolded(info.key, fold)}
        onRemove={removable(info)}
      />
    );
  };

  return (
    <div>
      <TrainHeader
        day={day}
        lastPreview={lastPreview}
        pending={pending}
        onGo={go}
        programLink={programLink}
        from={location.pathname}
        cycleChoice={cycleChoice}
        title={title}
        shownEarly={shownEarly}
        planDoneEarly={shownEarly ? null : earlyDone}
        doneSets={doneSets}
        totalSets={totalSets}
        volume={volume}
        isPlannedDay={isPlannedDay}
        suggestion={suggestion}
        suggestionLive={suggestionLive}
        onSuggestion={() => suggestion && swapTo(suggestion.suggest, () => document.querySelector<HTMLElement>("[data-train-title]"))}
        exName={exName}
        plannedFor={plannedFor}
        canRevert={canRevert}
        onRevert={revertToTodaysPlan}
        canMove={canMove}
        todayHasSession={!!todaySaved}
        todayNotes={!!todaySaved?.notes}
        onDoThisToday={doThisToday}
        recalc={
          offerRecalc
            ? {
                // planMatches also compares loads, so a new max reads as its own reason.
                label:
                  maxChanged && !missingPrimary ? `Recalculate from new max (${fmt(primaryMax!.valueLb)})` : "Plan changed — recalculate",
                onRecalc: recalcPrimary,
              }
            : null
        }
        focusAfter={focusAfter}
        dayLine={dayLine}
        complete={complete}
        moveLabel={core ? "Do this strength session today" : undefined}
        rail={
          railShown && nodes.length > 0 ? (
            // A tap on a node also opens the section it leads to when folded (view state); the link does the rest.
            <div onClickCapture={(e) => openFromRail(e.nativeEvent)}>
              <DayRail nodes={nodes} sweep={!!sweep && sweep.date === date && complete} />
            </div>
          ) : undefined
        }
      />

      {core ? (
        <>
          {sections.map(daySection)}
          {/* Where the day's sections end: what follows moves as one when blocks fold (folds.ts `foldInPlace`). One per page. */}
          {sections.length > 0 && <div data-fold-end="" />}
          <AddToDay keys={addKeys ? (addKeys.split(" ") as SectionKey[]) : []} onAdd={addSection} className="mt-(--section-gap)" />
          {showNotes && notes}
        </>
      ) : shownEarly ? (
        <div className="mt-10">
          <Empty>
            {`${weekday}'s ${shownEarly.label} was done on ${weekdayName(shownEarly.date)}.`}
            {isPreview ? " Nothing else is planned for the day." : ""}
          </Empty>
          {!isPreview && (
            <button
              type="button"
              className="btn-ghost whitespace-nowrap"
              onClick={() => commit({ ...session, label: "Extra session", blocks: [] })}
            >
              <Plus size={16} /> Log a session anyway
            </button>
          )}
        </div>
      ) : !hasStrength ? (
        <div className="mt-10">
          <Empty>
            {isToday
              ? "Rest from the barbell today. Metcon, zone 2 and steps still count toward closing the day."
              : isPreview
                ? `No lifting scheduled for ${weekday}.`
                : `No lifting was scheduled for ${weekday}.`}
          </Empty>
          {!isPreview && (
            <div className="flex flex-wrap gap-3">
              <button type="button" className="btn-ghost whitespace-nowrap" onClick={() => commit({ ...session, label: "Extra session" })}>
                <Plus size={16} /> {isToday ? "Start a session anyway" : "Log a session anyway"}
              </button>
              {isToday && (
                <Link to="/" className="btn-ghost whitespace-nowrap">
                  Back to today
                </Link>
              )}
            </div>
          )}
        </div>
      ) : (
        <>
          {strengthSection(strengthInfo)}
          {!isPreview && (
            <>
              {notes}
              {finishAndReset}
            </>
          )}
        </>
      )}

      {/* Room for whatever the bottom dock holds (rest pill, toasts, sync), so it never covers the last controls. */}
      <div aria-hidden style={{ height: dockHeight }} />
      <RestTimer
        from={rest.from}
        target={rest.target}
        base={rest.base}
        onTarget={rest.setTarget}
        onDismiss={rest.stop}
        nextWeightLb={nextWeightLb}
        nextPlates={nextIsBarbell}
      />

      <SetEditSheet
        open={!!editingFound}
        onClose={closeEditor}
        title={editingFound ? `${exName(editingFound.ex.exerciseId)} · set ${editingFound.index + 1}` : ""}
        set={editingFound?.set ?? null}
        measure={editingFound?.ex.measure ?? "reps"}
        weighted={!!editingFound && loadedIn(editingFound.block, editingFound.ex.exerciseId)}
        showPlates={
          !!editingFound &&
          editingFound.ex.measure === "reps" &&
          (editingFound.block.kind === "primary" || exById(editingFound.ex.exerciseId)?.category === "primary")
        }
        hint={editingFound && loadPrompt === editingFound.set.id ? "No load yet — set it to log this set" : undefined}
        onSave={(s) => {
          if (!editing || !editingFound) return;
          const prev = editingFound.set;
          const logged = s.done && !prev.done;
          const change = editorChange(prev, s, loadedIn(editingFound.block, editingFound.ex.exerciseId));
          commit(
            mapExercise(session, editing, (e) => replaceSetAndPropagate(e, prev, s)),
            // A save that changed a value has no other undo. One that only did what the row's
            // check does (logged the set as it stood) — or changed nothing — needs none.
            change === "values"
              ? { message: `${setLabel(editing)} ${logged ? "logged" : "updated"}`, scope: editing, duration: 4000 }
              : undefined,
          );
          if (logged) {
            rest.start(restFor(editingFound.block.kind), editing.setId);
            setLastLogged(editing);
          }
          closeEditor();
        }}
        onDelete={
          editingFound && canDelete(editingFound)
            ? () => {
                if (!editing) return;
                deleteSet(editing);
                closeEditor();
              }
            : undefined
        }
      />

      <AmrapSheet
        open={!!amrapFound}
        onClose={() => setAmrap(null)}
        set={amrapFound?.set ?? null}
        exerciseName={amrapFound ? exName(amrapFound.ex.exerciseId) : ""}
        currentMaxLb={primaryMax?.valueLb ?? null}
        lbPerExtraRep={program.progression.lbPerExtraRep}
        progressionEnabled={program.progression.enabled}
        onLog={(reps, weight): AmrapRepPr | null => {
          if (!amrap || !amrapFound) return null;
          // No undo toast here: it would sit over the sheet's Apply step. Tap the set to unlog.
          const next = mapSet(session, amrap, (x) => ({ ...x, done: true, reps, weight: weight ?? x.targetWeight }));
          // A rep PR shows on the sheet's result screen; mark it seen first (same tick as the save)
          // so the full-screen celebration doesn't follow it.
          const key = `amrap-${date}-${amrapFound.ex.exerciseId}`;
          const pr = amrapPrs([...data.sessions.filter((x) => x.date !== date), next], date).find((p) => p.key === key) ?? null;
          if (pr) markSeen([key]);
          commit(next);
          rest.start(restFor("primary"), amrap.setId);
          setLastLogged(amrap);
          return pr && { reps: pr.reps, weightLb: pr.weightLb, previousReps: pr.previousReps };
        }}
        onApply={async (gain, reps) => {
          if (!amrap || !amrapFound || !primaryMax) return;
          const g = progressionGain(program, amrapFound.set.targetReps ?? 0, reps) || gain;
          const fromSession = cachedSession(date) ?? stored;
          if (findSet(fromSession, amrap)?.set.appliedProgressionLb) return; // already applied
          const loggedWeight = findSet(fromSession, amrap)?.set.weight ?? amrapFound.set.targetWeight;
          // Queue the max and record the bump on the set in the same step (no waiting for the
          // server's row in between), so the set can never show the AMRAP as unapplied while the
          // max is already raised — which would offer the bump twice.
          const exerciseId = amrapFound.ex.exerciseId;
          const valueLb = primaryMax.valueLb + g;
          // The sheet just showed the bump (and any rep PR): no full-screen celebration may follow
          // it. The store marks the server's entry seen as it is acknowledged; the local entry's
          // temporary key is marked now, in the same step as the write, so the celebrations never
          // see it unseen (the outbox swaps the temp id in the key for the real one).
          const entry = addMax(
            { exerciseId, valueLb, date, source: "amrap", note: `${reps} reps vs ${amrapFound.set.targetReps} @ ${loggedWeight} lb` },
            { markSeenOnAck: true },
          );
          const applied = mapSet(fromSession, amrap, (x) => ({ ...x, done: true, reps, appliedProgressionLb: g }));
          const temp = currentData()?.maxEntries.find(
            (e) => e.id < 0 && e.exerciseId === exerciseId && e.source === "amrap" && e.date === date && e.valueLb === valueLb,
          );
          const repKey = `amrap-${date}-${exerciseId}`;
          const repPr = amrapPrs([...data.sessions.filter((x) => x.date !== date), applied], date).some((p) => p.key === repKey);
          markSeen([...(temp ? [`max-${temp.id}`] : []), ...(repPr ? [repKey] : [])]);
          saveSession(applied);
          markSeen([`max-${(await entry).id}`]);
        }}
      />

      <AddExerciseSheet
        open={!!adding}
        onClose={() => {
          if (adding?.mode === "pair") {
            // Back to the superset sheet, on the button that opened this one.
            openManage(adding.blockId);
            focusWhenReady(() => document.querySelector<HTMLElement>("[data-add-new]"));
          }
          setAdding(null);
        }}
        title={
          adding?.mode === "pair"
            ? letters.get(adding.blockId)
              ? `Add to Superset ${letters.get(adding.blockId)}`
              : "Add to superset"
            : adding?.into === "core"
              ? "Add to Core"
              : typeof adding?.into === "object"
                ? "Add to Rehab"
                : "Add exercise"
        }
        prefer={adding?.mode === "new" && adding.into === "core" ? "core" : undefined}
        exercises={data.exercises}
        recentIds={recentIds}
        marks={adding?.mode === "pair" ? pairMarks(adding.blockId) : undefined}
        onPick={addExercise}
        onCreate={async (input) => addExercise(await createExercise(input))}
      />

      <SupersetSheet
        open={!!managed}
        onClose={() => {
          const id = managingId;
          setManaging(null);
          // A Remove still undoable here: its Undo moves to a toast.
          if (sheetUndo?.blockId === id) sheetUndo.undo.offer();
          setSheetUndo(null);
          // Opened from the superset's header, the sheet gives focus back to it. Opened from a
          // control that's gone (the exercise options, or it came back after "Add another
          // exercise"), focus would stay in the closing sheet: land on the superset's header, or
          // its first row once it's no longer a superset.
          focusWhenReady(() => {
            const a = document.activeElement;
            if (a && a !== document.body && !a.closest('[role="dialog"]')) return null;
            return (
              document.querySelector<HTMLElement>(`[data-manage="${id}"]`) ??
              document.querySelector<HTMLElement>(`[data-ex="${id}:0"][data-control="options"]`)
            );
          });
        }}
        letter={managed ? (letters.get(managed.id) ?? null) : null}
        members={(managed?.exercises ?? []).map((e, i) => {
          const done = e.sets.filter((x) => x.done).length;
          return {
            key: exKey(e, i, managed!.id),
            name: exName(e.exerciseId),
            detail: e.skipped ? "Skipped today" : `${plural(e.sets.length, "set")}${done ? ` · ${done} logged` : ""}`,
          };
        })}
        candidates={(managed ? movableInto(session, managed.id) : []).map((c) => ({
          key: exKey(c.exercise, c.exIdx, c.blockId),
          name: exName(c.exercise.exerciseId),
          from: c.fromSuperset ? `Superset ${letters.get(c.blockId)}` : null,
        }))}
        full={!!managed && managed.exercises.length >= MAX_SUPERSET}
        blocksFull={blocksFull}
        status={structureStatus}
        undo={
          sheetUndo && managed && sheetUndo.blockId === managed.id
            ? { label: sheetUndo.label, name: sheetUndo.name, onUndo: () => sheetUndo.undo.run() }
            : null
        }
        limitNote={{ superset: `A superset holds up to ${MAX_SUPERSET} exercises`, blocks: `A session holds up to ${MAX_BLOCKS} blocks` }}
        onMove={(i, d) => managed && moveMember(managed.id, i, d)}
        onRemove={(i) => managed && removeMember(managed.id, i)}
        onAddExisting={(key) => {
          if (!managed) return;
          const c = movableInto(session, managed.id).find((x) => exKey(x.exercise, x.exIdx, x.blockId) === key);
          if (c) addExisting(managed.id, c);
        }}
        moveTo={
          core && managed?.kind === "accessory"
            ? {
                to: blockGroup(managed, structure) === "core" ? "Accessories" : "Core",
                onMove: () => {
                  const status = moveSection(managed.id, blockGroup(managed, structure) === "core" ? "accessories" : "core");
                  if (status) setStructureStatus(status);
                },
              }
            : null
        }
        onAddNew={() => {
          if (!managed || managed.exercises.length >= MAX_SUPERSET) return;
          setAdding({ mode: "pair", blockId: managed.id });
          setManaging(null);
          setSheetUndo(null);
        }}
      />

      <WorkoutOrderSheet
        open={!!ordering}
        onClose={() => setOrdering(false)}
        title={typeof ordering === "object" ? "Rehab order" : "Workout order"}
        mainLift={typeof ordering !== "object" && primaryBlock && primaryExId != null ? primaryName : null}
        blocks={accessories.map((b) => ({
          key: b.id,
          title: b.exercises.length > 1 ? `Superset ${letters.get(b.id)}` : exName(b.exercises[0]!.exerciseId),
          members: b.exercises.length > 1 ? b.exercises.map((e) => exName(e.exerciseId)) : [],
        }))}
        // The training day: grouped under ACCESSORIES and CORE (or one rehab block's), moves crossing between them.
        groups={
          core
            ? orderGroups.map((g) => ({
                key: g.key,
                label: g.label,
                blocks: g.blocks.map((b) => ({
                  key: b.id,
                  title: blockTitle(b),
                  members: b.exercises.length > 1 ? b.exercises.map((e) => exName(e.exerciseId)) : [],
                })),
              }))
            : undefined
        }
        status={structureStatus}
        onMove={core ? moveInOrder : moveAccessory}
      />

      <Sheet open={!!actionsEx} onClose={() => setActions(null)} title={actionsEx ? exName(actionsEx.exerciseId) : ""}>
        {actions && actionsBlock && actionsEx && (
          // In order of use mid-session: log as planned, the sets, the superset, skip — then what
          // changes the exercise everywhere (edit), and last what takes it out (remove).
          <div className="pb-2">
            {(() => {
              // "Log as planned": this exercise's open sets, and for a superset the next round / the whole block.
              const exOpen = actionsEx.sets.filter(loggable).length;
              const isSuperset = actionsBlock.exercises.length > 1;
              const live = actionsBlock.exercises.filter((e) => !e.skipped);
              const blockOpen = live.reduce((n, e) => n + e.sets.filter(loggable).length, 0);
              const roundSize = live.filter((e) => e.sets.some(loggable)).length;
              const letter = letters.get(actionsBlock.id) ?? "";
              const name = exName(actionsEx.exerciseId);
              const row =
                "tap flex min-h-12 w-full items-center gap-3 rounded-2xl bg-accent/[0.07] px-4 py-3 text-left text-fg disabled:opacity-40";
              if (!exOpen && !(isSuperset && blockOpen)) return null;
              return (
                <div className="mb-6">
                  <h4 className="label mb-2">Log as planned</h4>
                  <div className="space-y-2">
                    {exOpen > 0 && (
                      <button
                        type="button"
                        className={row}
                        onClick={() => {
                          setActions(null);
                          logRemaining(actions, name);
                          revealNextAfterBlock(actions.blockId);
                        }}
                      >
                        <ListChecks size={16} className="shrink-0 text-accent" />
                        <span className="flex-1">Log remaining sets</span>
                        <span className="num text-sm text-fg-2">{exOpen}</span>
                      </button>
                    )}
                    {isSuperset && roundSize > 1 && (
                      <button
                        type="button"
                        className={row}
                        onClick={() => {
                          setActions(null);
                          logRound(actionsBlock.id, `Superset ${letter}`);
                          revealNextAfterBlock(actionsBlock.id);
                        }}
                      >
                        <Link2 size={16} className="shrink-0 text-glow" />
                        <span className="flex-1">Log next round of Superset {letter}</span>
                        <span className="num text-sm text-fg-2">{roundSize}</span>
                      </button>
                    )}
                    {isSuperset && blockOpen > exOpen && (
                      <button
                        type="button"
                        className={row}
                        onClick={() => {
                          setActions(null);
                          logRemaining({ blockId: actionsBlock.id }, `Superset ${letter}`);
                          revealNextAfterBlock(actionsBlock.id);
                        }}
                      >
                        <Link2 size={16} className="shrink-0 text-glow" />
                        <span className="flex-1">Log all of Superset {letter}</span>
                        <span className="num text-sm text-fg-2">{blockOpen}</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })()}

            <h4 className="label mb-2">Edit sets</h4>
            {actionsEx.sets.length ? (
              <ul className="space-y-2">
                {actionsEx.sets.map((s, si) => {
                  const ref = { ...actions, setId: s.id };
                  const unit = measureUnit(actionsEx.measure);
                  const weighted = exWeighted(actionsEx.exerciseId);
                  const reps = s.done ? s.reps : s.targetReps;
                  const weight = shownLoad(s, weighted);
                  return (
                    <li key={s.id} className="flex items-center gap-2">
                      <button
                        type="button"
                        aria-label={`Edit set ${si + 1}: ${describeSet(s, actionsEx.measure, weighted)}${s.done ? ", logged" : ""}`}
                        className="tap flex min-h-11 min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 rounded-2xl bg-white/[0.04] px-4 py-3 text-left"
                        onClick={() => {
                          setActions(null);
                          setEditing(ref);
                        }}
                      >
                        <span className="flex items-center gap-2 text-sm">
                          Set {si + 1}
                          {s.done && <Check size={12} strokeWidth={3} className="text-accent" />}
                        </span>
                        <span className="num text-sm text-fg-2">
                          {reps ?? "—"}
                          {unit || " reps"}
                          {weight ? ` · ${weight} lb` : weighted ? " · — lb" : ""}
                        </span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete set ${si + 1}`}
                        className="tap grid h-11 w-11 shrink-0 place-items-center rounded-2xl text-mute hover:text-warn"
                        onClick={() => {
                          // Close so the Undo toast is reachable (the app behind a sheet is inert).
                          setActions(null);
                          deleteSet(ref);
                        }}
                      >
                        <Trash2 size={15} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-mute">No sets.</p>
            )}

            <div className="mt-6 space-y-2">
              {actionsBlock.exercises.length > 1 ? (
                <>
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    className="tap flex w-full items-center gap-3 rounded-2xl bg-white/[0.04] px-4 py-3.5 text-left"
                    onClick={() => {
                      openManage(actionsBlock.id);
                      setActions(null);
                    }}
                  >
                    <Link2 size={16} className="shrink-0 text-glow" />
                    <span>
                      Manage Superset {letters.get(actionsBlock.id)}
                      <span className="block text-xs text-fg-2">Order, add from this workout, remove</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-disabled={blocksFull || undefined}
                    className="tap flex w-full items-center gap-3 rounded-2xl bg-white/[0.04] px-4 py-3.5 text-left aria-disabled:cursor-default aria-disabled:opacity-60"
                    onClick={
                      blocksFull
                        ? undefined
                        : () => {
                            setActions(null);
                            const r = removeFromSuperset({ blockId: actionsBlock.id, exIdx: actions.exIdx }, false);
                            // Its row (and the options button that opened this sheet) moved to a block of its own.
                            if (r) focusWhenReady(exControl({ blockId: r.ownId, exIdx: 0 }, "options"));
                          }
                    }
                  >
                    <Unlink2 size={16} className="shrink-0 text-mute" />
                    <span>
                      Remove from superset
                      <span className="block text-xs text-fg-2">
                        {blocksFull ? `A session holds up to ${MAX_BLOCKS} blocks` : "Stays in the workout, on its own after the superset"}
                      </span>
                    </span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  aria-haspopup="dialog"
                  className="tap flex w-full items-center gap-3 rounded-2xl bg-white/[0.04] px-4 py-3.5 text-left"
                  onClick={() => {
                    openManage(actionsBlock.id);
                    setActions(null);
                  }}
                >
                  <Link2 size={16} className="shrink-0 text-glow" />
                  <span>
                    Superset with another exercise
                    <span className="block text-xs text-fg-2">From this workout or a new one</span>
                  </span>
                </button>
              )}
              {core && actionsBlock.kind === "accessory" && (
                <button
                  type="button"
                  data-move-section=""
                  className="tap flex w-full items-center gap-3 rounded-2xl bg-white/[0.04] px-4 py-3.5 text-left"
                  onClick={() => {
                    setActions(null);
                    moveSection(actionsBlock.id, blockGroup(actionsBlock, structure) === "core" ? "accessories" : "core");
                    // Its options button moved with the block (the same ids, in the other subsection).
                    focusWhenReady(exControl(actions, "options"));
                  }}
                >
                  <ArrowRightLeft size={16} aria-hidden className="shrink-0 text-mute" />
                  <span>
                    Move to {blockGroup(actionsBlock, structure) === "core" ? "Accessories" : "Core"}
                    <span className="block text-xs text-fg-2">
                      {actionsBlock.exercises.length > 1 ? `The whole Superset ${letters.get(actionsBlock.id) ?? ""}` : "With its sets"}
                    </span>
                  </span>
                </button>
              )}
              <button
                type="button"
                className="tap flex w-full items-center gap-3 rounded-2xl bg-white/[0.04] px-4 py-3.5 text-left"
                onClick={() => {
                  setSkipped(actions, true);
                  setActions(null);
                  // The options button that opened this sheet is gone with the row it was on.
                  focusWhenReady(exControl(actions, "unskip"));
                }}
              >
                <SkipForward size={16} className="shrink-0 text-mute" />
                <span>
                  Skip today
                  <span className="block text-xs text-fg-2">Stays in next {weekday}'s plan</span>
                </span>
              </button>
              {exById(actionsEx.exerciseId) && (
                <button
                  type="button"
                  aria-haspopup="dialog"
                  className="tap flex w-full items-center gap-3 rounded-2xl bg-white/[0.04] px-4 py-3.5 text-left"
                  onClick={() => {
                    setEditingExercise({ id: actionsEx.exerciseId, ref: actions });
                    setActions(null);
                  }}
                >
                  <Pencil size={16} aria-hidden className="shrink-0 text-mute" />
                  <span className="min-w-0">
                    Edit exercise
                    <span className="block text-xs text-fg-2">Name, category, measure, load, max · every session</span>
                  </span>
                </button>
              )}
              <button
                type="button"
                className="tap flex w-full items-center gap-3 rounded-2xl bg-warn/[0.06] px-4 py-3.5 text-left text-warn"
                onClick={() => {
                  removeExercise(actions);
                  setActions(null);
                }}
              >
                {/* Strength's next same-weekday session carries from this one; rehab's starts from its last session with a set logged. */}
                <Trash2 size={16} /> {actionsBlock.kind === "rehab" ? "Remove from this session" : `Remove — also from future ${weekday}s`}
              </button>
            </div>
          </div>
        )}
      </Sheet>

      <MaxSheet
        key={maxFor?.id ?? "none"}
        exercise={maxFor}
        open={!!maxFor}
        // Opened from the swap sheet for a lift with no max: saving one makes the swap (see swapAfterMax).
        submitLabel={
          swapAfterMax !== null && maxFor?.id === swapAfterMax ? (primaryBlock ? "Set max and swap" : "Set max and add") : undefined
        }
        onSaved={() => {
          if (swapAfterMax !== null && maxFor?.id === swapAfterMax) setMaxFor(null);
        }}
        onClose={() => {
          setMaxFor(null);
          if (swapAfterMax !== null) {
            // No max saved: back to the swap sheet.
            setSwapAfterMax(null);
            setSwapOpen(true);
          }
        }}
      />

      <SwapLiftSheet
        open={swapOpen && (!!primaryBlock || canAddMain) && !isPreview}
        onClose={() => {
          setSwapOpen(false);
          focusWhenReady(mainControl(primaryBlock ? "swap" : "add"));
        }}
        mode={primaryBlock ? "swap" : "add"}
        current={primaryName}
        dayLabel={session.label}
        back={swapOffer?.back != null ? { id: swapOffer.back, name: exName(swapOffer.back) } : null}
        options={(swapOffer?.choices ?? []).map((c) => ({
          id: c.exerciseId,
          name: exName(c.exerciseId),
          days: c.days.map((d) => WEEKDAY_SHORT[d]).join(", "),
          noMax: !c.hasMax,
          missed: c.missed,
        }))}
        blocked={swapRefusal(swapNow)}
        onPick={(id) => swapTo(id)}
        onSetMax={pickNoMax}
        onAnother={anotherExercise}
      />

      <EditExerciseSheet
        exercise={editingExercise ? (exById(editingExercise.id) ?? null) : null}
        open={!!editingExercise}
        onClose={() => {
          const ref = editingExercise?.ref;
          setEditingExercise(null);
          // The options button that opened the options sheet (gone with it) gets focus back.
          if (ref) focusWhenReady(exControl(ref, "options"));
        }}
      />
    </div>
  );
}
