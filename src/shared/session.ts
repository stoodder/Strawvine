/**
 * Builds a day's training session from the program + history so the athlete never has to
 * plan at the gym: the main lift is calculated, accessories are carried over from the last
 * session of the same day type (deloaded when appropriate).
 */
import { addDays, formatShortDate, weekdayOf, type ISODate } from "./dates";
import { cyclePosition, currentMax, mainLiftSets, planAt, programDayFor, roundTo, scheduledProgramDay, type PlanSpan } from "./program";
import type { Block, BlockExercise, Exercise, Measure, MaxEntry, Program, ProgramDay, Session, SetEntry, Settings } from "./schemas";

export function newId(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === "function") return c.randomUUID().slice(0, 8);
  return Math.random().toString(36).slice(2, 10);
}

export function blankSet(partial: Partial<SetEntry> = {}): SetEntry {
  return {
    id: newId(),
    targetReps: null,
    targetWeight: null,
    reps: null,
    weight: null,
    done: false,
    amrap: false,
    appliedProgressionLb: null,
    ...partial,
  };
}

/**
 * A main lift (tracks a max, or a barbell lift): its sets always carry a load, so whether it is
 * weighted isn't a choice (§6.5).
 */
export const isMainLift = (e: Partial<Pick<Exercise, "tracksMax" | "category">>): boolean =>
  e.tracksMax === true || e.category === "primary";

/**
 * Whether an exercise tracks a load with its sets. A main lift (`isMainLift`) always does, whatever
 * its stored flag says (the rule is applied when read, so a flag saved off elsewhere can't take a
 * main lift's load away). An unknown exercise, or one saved before the flag existed, counts as
 * weighted: a load was shown on everything then.
 */
export const isWeighted = (
  ex: (Pick<Exercise, "weighted"> & Partial<Pick<Exercise, "tracksMax" | "category">>) | null | undefined,
): boolean => !ex || isMainLift(ex) || ex.weighted !== false;

/** Target for a set of an exercise done for the first time: 10 reps, 30 seconds or 40 meters. */
export function defaultTarget(measure: Measure): number {
  return measure === "seconds" ? 30 : measure === "meters" ? 40 : 10;
}

/**
 * The load an open (not yet logged) set is pending at: its target — none for an unweighted
 * exercise. A target load left over from when the exercise was weighted (a session pre-filled
 * then) is ignored, not deleted: making the exercise weighted again brings it back.
 */
export function effectiveTargetWeight(set: Pick<SetEntry, "targetWeight">, weighted: boolean): number | null {
  return weighted ? set.targetWeight : null;
}

/**
 * The load a set shows: once logged, what it was logged with (null: none); before that, its
 * pending target (`effectiveTargetWeight`).
 */
export function shownLoad(set: Pick<SetEntry, "done" | "weight" | "targetWeight">, weighted: boolean): number | null {
  return set.done ? set.weight : effectiveTargetWeight(set, weighted);
}

/**
 * The load a set is logged with when logged at its targets (one tap, "log remaining"): the load
 * entered, else its target — none for an unweighted exercise, whatever load the set still holds.
 */
export function loggedWeightFor(set: Pick<SetEntry, "weight" | "targetWeight">, weighted: boolean): number | null {
  return weighted ? (set.weight ?? set.targetWeight) : null;
}

/** `set` logged at its targets: reps done = the target unless entered, load per `loggedWeightFor`. */
export function logAtTargets(set: SetEntry, weighted: boolean): SetEntry {
  return { ...set, done: true, reps: set.reps ?? set.targetReps, weight: loggedWeightFor(set, weighted) };
}

/**
 * Whether a tap can't log this set as it is: an open set of a weighted exercise with no load yet
 * (neither entered nor targeted). Logging it would record a weighted set without a load, so the
 * set editor opens instead.
 */
export function needsLoadBeforeLogging(set: Pick<SetEntry, "done" | "weight" | "targetWeight">, weighted: boolean): boolean {
  return weighted && !set.done && !((set.weight ?? 0) > 0) && !((set.targetWeight ?? 0) > 0);
}

/**
 * The set added after `last` (the "+" next to an exercise's sets): `last`'s reps — done, else
 * its target — as the target, and its load for a weighted exercise. An unweighted exercise's new
 * set has no load, even next to an old set that has one.
 */
export function nextSetAfter(last: SetEntry | undefined, weighted: boolean): SetEntry {
  return blankSet({
    targetReps: last?.reps ?? last?.targetReps ?? null,
    targetWeight: weighted ? (last?.weight ?? last?.targetWeight ?? null) : null,
  });
}

export interface BuildContext {
  settings: Settings;
  exercises: ReadonlyArray<Exercise>;
  maxEntries: ReadonlyArray<MaxEntry>;
  sessions: ReadonlyArray<Session>;
}

/**
 * The date whose program day a session follows: `plannedFor` when it was moved ("do this session
 * today"), else its own date. A Monday plan done on a Sunday is a Monday session for pre-fill.
 */
export const planDateOf = (s: Pick<Session, "date" | "plannedFor">): ISODate => s.plannedFor ?? s.date;

/** Weekdays Monday first, for picking among several matching days of a plan. */
const MONDAY_FIRST = [1, 2, 3, 4, 5, 6, 0];

/**
 * The weekday of `plan` that is the same program day as `day` (on weekday `wd` of another plan):
 * the day with the same main lift (`primaryExerciseId`), else the one with the same name; among
 * several, the one also matching the other (name, then lift), then the same weekday, then the first
 * from Monday. A day without a main lift (or not a program day) falls back to the same weekday. A
 * day whose main lift and name are both new to `plan` has none (null): it carries nothing from it.
 */
function counterpartWeekday(day: ProgramDay | null, wd: number, plan: PlanSpan): number | null {
  const name = (d: ProgramDay) => d.label.trim().toLowerCase();
  const pick = (cands: number[], prefer?: (d: ProgramDay) => boolean): number | null => {
    if (!cands.length) return null;
    const better = prefer ? cands.filter((w) => prefer(plan.days[String(w)]!)) : [];
    const pool = better.length ? better : cands;
    return pool.includes(wd) ? wd : pool[0]!;
  };
  const days = MONDAY_FIRST.filter((w) => plan.days[String(w)]);
  if (day?.primaryExerciseId != null) {
    const byLift = days.filter((w) => plan.days[String(w)]!.primaryExerciseId === day.primaryExerciseId);
    if (byLift.length) return pick(byLift, (d) => name(d) === name(day));
  }
  if (day) {
    const byName = days.filter((w) => name(plan.days[String(w)]!) === name(day));
    if (byName.length) return pick(byName, (d) => d.primaryExerciseId === day.primaryExerciseId);
    if (day.primaryExerciseId != null) return null;
  }
  return wd;
}

/**
 * Which earlier sessions follow the same program day as `date` (SPEC §6.5, pre-fill): in the plan
 * `date` reads, the same weekday (as with one plan); in an earlier plan, the weekday of that plan's
 * counterpart of the day (`counterpartWeekday`: by main lift, then by name). A session counts by
 * its plan date (`planDateOf`).
 */
export function sameProgramDay(program: Program, date: ISODate): (planDate: ISODate) => boolean {
  const wd = weekdayOf(date);
  if (!program.earlierPlans?.length) return (d) => weekdayOf(d) === wd;
  const plan = planAt(program, date);
  const day = plan.days[String(wd)] ?? null;
  const counterpart = new Map<number, number | null>();
  return (d) => {
    const other = planAt(program, d);
    if (other.index === plan.index) return weekdayOf(d) === wd;
    let w = counterpart.get(other.index);
    if (w === undefined) counterpart.set(other.index, (w = counterpartWeekday(day, wd, other)));
    return w !== null && weekdayOf(d) === w;
  };
}

/**
 * The session `date`'s accessories are pre-filled from: the most recent earlier session of the same
 * program day (`sameProgramDay`) that has accessories, preferring non-deload weeks. Null when there
 * is none — a day new to the program starts with its main lift only.
 */
export function templateSource(date: ISODate, ctx: Pick<BuildContext, "settings" | "sessions">): Session | null {
  const same = sameProgramDay(ctx.settings.program, date);
  const prior = ctx.sessions
    .filter((s) => s.date < date && same(planDateOf(s)) && s.blocks.some((b) => b.kind === "accessory"))
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  return prior.find((s) => !s.deload) ?? prior[0] ?? null;
}

/** Finest plate step used when the program's rounding can't make a light accessory lighter. */
const FINE_STEP_LB = 2.5;

/**
 * `weightLb` scaled by `factor` and rounded to the program increment. A deloaded load must come
 * out lighter without vanishing, but at 5 lb rounding small loads round straight back (10 → 10)
 * or away to nothing (3 → 0). Those use a 2.5 lb increment instead (never coarser than the
 * program's), and failing that drop one such step, never below 0.
 */
function scaleLoad(weightLb: number, factor: number, roundToLb: number): number {
  const target = weightLb * factor;
  const rounded = roundTo(target, roundToLb);
  if (factor >= 1 || (rounded > 0 && rounded < weightLb)) return rounded;
  const step = Math.min(roundToLb, FINE_STEP_LB);
  const fine = roundTo(target, step);
  if (fine > 0 && fine < weightLb) return fine;
  return Math.max(0, weightLb - step);
}

/**
 * The next session's prescription for an exercise, in the exercise's *current* measure and load
 * (`current`). Reps carry over as *targets* — a missed rep must not become next week's target —
 * except for sets the athlete added without one, which carry what was done. Loads carry what was
 * actually lifted, scaled by `loadFactor`, whatever the measure (a weighted hang or carry deloads
 * too); an unweighted exercise carries no load. When the exercise's measure has changed since `ex`
 * was done (reps then, timed now), only the set count and loads carry: every target starts at the
 * new measure's `defaultTarget`.
 */
export function carryOverExercise(
  ex: BlockExercise,
  loadFactor: number,
  roundToLb: number,
  current: Pick<Exercise, "measure" | "weighted">,
): BlockExercise {
  const weighted = isWeighted(current);
  const sameMeasure = ex.measure === current.measure;
  return {
    exerciseId: ex.exerciseId,
    measure: current.measure,
    sets: ex.sets.map((s) => {
      const weight = weighted ? (s.weight ?? s.targetWeight) : null;
      const scaled = weight !== null && weight > 0 && loadFactor !== 1 ? scaleLoad(weight, loadFactor, roundToLb) : weight;
      const targetReps = sameMeasure ? (s.targetReps ?? s.reps) : defaultTarget(current.measure);
      return blankSet({ targetReps, targetWeight: scaled });
    }),
  };
}

const byDateDesc = (a: Session, b: Session) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0);

/**
 * The most recent time `exerciseId` was actually done (not skipped) in an accessory block of a
 * session before `date`. Normal weeks win over deload weeks (a deload's lighter loads must not
 * become the new normal), then the same program day as `planDate` (`sameProgramDay`: with one plan,
 * the same weekday) over others. Used to carry a skipped exercise forward from real numbers, and to
 * pre-fill one added by hand.
 */
function lastPerformance(
  exerciseId: number,
  date: ISODate,
  ctx: Pick<BuildContext, "settings" | "sessions">,
  planDate: ISODate = date,
): { session: Session; exercise: BlockExercise } | null {
  const { sessions } = ctx;
  const same = sameProgramDay(ctx.settings.program, planDate);
  const prior = sessions.filter((s) => s.date < date).sort(byDateDesc);
  const find = (s: Session) =>
    s.blocks.flatMap((b) => (b.kind === "accessory" ? b.exercises : [])).find((e) => e.exerciseId === exerciseId && !e.skipped);
  for (const deload of [false, true])
    for (const sameDay of [true, false])
      for (const s of prior) {
        if (s.deload !== deload || same(planDateOf(s)) !== sameDay) continue;
        const exercise = find(s);
        if (exercise) return { session: s, exercise };
      }
  return null;
}

/**
 * How much a load carried from a session is scaled for the week it's carried into: down into a
 * deload (`deloadAccessoryLoad`), and back up from a deload into a normal week, so deload loads
 * never carry into a normal week.
 */
function loadFactor(program: Settings["program"], toDeload: boolean, fromDeload: boolean): number {
  const factor = (deload: boolean) => (deload ? program.deloadAccessoryLoad : 1);
  return factor(toDeload) / factor(fromDeload);
}

/**
 * Sets for an exercise added by hand to the session `into`: carried over from the last time it was
 * done before that session, exactly as the session's own pre-fill would carry it (`buildSession`:
 * accessory blocks only, never a skipped performance, a normal week before a deload one, targets
 * rather than missed reps, loads scaled between deload and normal weeks, none for an unweighted
 * exercise, targets reset when it was last done in another measure). Never done: three sets at the
 * measure's default target.
 */
export function setsForAddedExercise(
  exercise: Pick<Exercise, "id" | "measure" | "weighted">,
  into: Pick<Session, "date" | "plannedFor" | "deload">,
  ctx: Pick<BuildContext, "settings" | "sessions">,
  opts: { rehab?: boolean } = {},
): SetEntry[] {
  const { program } = ctx.settings;
  // Rehab (SPEC §6.8): its own last rehab performance first, else the accessory one; never scaled
  // (rehab isn't in the strength cycle: a deload week means nothing to it).
  const rehab = opts.rehab ? lastRehabPerformance(exercise.id, into.date, ctx.sessions) : null;
  const done = rehab ?? lastPerformance(exercise.id, into.date, ctx, planDateOf(into));
  const factor = done && !opts.rehab ? loadFactor(program, into.deload, done.session.deload) : 1;
  const carried = done ? carryOverExercise(done.exercise, factor, program.roundToLb, exercise).sets : [];
  return carried.length ? carried : Array.from({ length: 3 }, () => blankSet({ targetReps: defaultTarget(exercise.measure) }));
}

/**
 * The most recent time `exerciseId` was done (not skipped) in a rehab block of a session before
 * `date` — of the rehab block `rehabId` when given (a session's rehab blocks name theirs), else
 * of any.
 */
export function lastRehabPerformance(
  exerciseId: number,
  date: ISODate,
  sessions: ReadonlyArray<Session>,
  rehabId?: string,
): { session: Session; exercise: BlockExercise } | null {
  for (const s of sessions.filter((x) => x.date < date).sort(byDateDesc))
    for (const b of s.blocks) {
      if (b.kind !== "rehab" || (rehabId !== undefined && b.rehab !== rehabId)) continue;
      const exercise = b.exercises.find((e) => e.exerciseId === exerciseId && !e.skipped);
      if (exercise) return { session: s, exercise };
    }
  return null;
}

/**
 * The main-lift block the program prescribes for `date` (fresh ids), the max it was computed
 * from, and the program context — the part of `buildSession` that depends only on settings,
 * exercises and maxes.
 */
function plannedPrimary(date: ISODate, ctx: Omit<BuildContext, "sessions">, liftId?: number) {
  const { program } = ctx.settings;
  const day = programDayFor(program, date);
  const pos = cyclePosition(program, date);
  let block: Block | null = null;
  let primaryMaxLb: number | null = null;
  const lift = day ? (liftId ?? day.primaryExerciseId) : null;
  if (day && lift != null && pos) {
    const ex = ctx.exercises.find((e) => e.id === lift);
    const max = currentMax(ctx.maxEntries, lift);
    if (ex && max) {
      primaryMaxLb = max.valueLb;
      const planned = mainLiftSets(program, max.valueLb, pos.week, { progressionDay: day.progression });
      block = {
        id: newId(),
        kind: "primary",
        exercises: [
          {
            exerciseId: ex.id,
            measure: "reps",
            sets: planned.map((p) => blankSet({ targetReps: p.reps, targetWeight: p.weightLb, amrap: p.amrap })),
          },
        ],
      };
    }
  }
  return { day, pos, block, primaryMaxLb };
}

/**
 * The main-lift block (fresh ids) `date`'s program day prescribes with `liftId` as its main lift —
 * by default the day's own — and the max it was computed from: that lift's current max, this cycle
 * week's scheme and deload, and the day's AMRAP setting (§6.2, §6.3). Null when nothing can be
 * calculated (no program day or cycle position, an unknown lift, no max).
 */
export function mainLiftBlock(
  date: ISODate,
  ctx: Omit<BuildContext, "sessions">,
  liftId?: number,
): { block: Block; primaryMaxLb: number } | null {
  const { block, primaryMaxLb } = plannedPrimary(date, ctx, liftId);
  return block && primaryMaxLb !== null ? { block, primaryMaxLb } : null;
}

/**
 * The lift the program prescribed as a session's main lift when the session was built from the
 * plan — read from its plan signature (`planSig`). Null when it has none (nothing was prescribed,
 * or it was saved before signatures existed).
 */
export function plannedLiftOf(session: Pick<Session, "planSig">): number | null {
  if (!session.planSig) return null;
  try {
    const id = (JSON.parse(session.planSig) as { exerciseId?: unknown } | null)?.exerciseId;
    return typeof id === "number" ? id : null;
  } catch {
    return null;
  }
}

/** A session's main lift swapped for that session only: the lift the plan prescribed, and the one done instead. */
export interface MainLiftSwap {
  from: number;
  to: number;
}

/**
 * Whether a session's main lift was swapped for that session (SPEC §6.5, "Swap the main lift"):
 * its main-lift block holds another lift than the one the plan prescribed when the session was
 * built (`plannedLiftOf`). Nothing else marks a swap — no field is stored — so every build reads
 * the session as it is: the lift in its main block. A session saved before signatures existed is
 * never swapped.
 */
export function mainLiftSwap(session: Pick<Session, "planSig" | "blocks">): MainLiftSwap | null {
  const main = session.blocks.find((b) => b.kind === "primary")?.exercises[0];
  const from = plannedLiftOf(session);
  if (!main || from === null || main.exerciseId === from) return null;
  return { from, to: main.exerciseId };
}

/**
 * Whether the plan has no main lift for a session's program day (`plannedFor ?? date`) though the
 * day is one of its lifting days — say Friday's "Carries & pull": a main lift can be added there
 * for one session (SPEC §6.5, "Add a main lift").
 */
export function planHasNoMainLift(session: Pick<Session, "date" | "plannedFor">, ctx: Pick<BuildContext, "settings">): boolean {
  const day = programDayFor(ctx.settings.program, planDateOf(session));
  return !!day && day.primaryExerciseId == null;
}

/**
 * The main lift added for one session to a day whose plan has none (SPEC §6.5, "Add a main
 * lift"), or null. Read like a swap, from the session and the plan, never stored: the session
 * holds a main lift, the plan of its program day has none, and its plan signature names no lift
 * (one that names a lift was built when the day had one: a plan change, not an addition). A plan
 * signature without a lift alone says nothing — seeded and imported sessions have none.
 */
export function mainLiftAdded(
  session: Pick<Session, "date" | "plannedFor" | "planSig" | "blocks">,
  ctx: Pick<BuildContext, "settings">,
): number | null {
  const main = session.blocks.find((b) => b.kind === "primary")?.exercises[0];
  if (!main || plannedLiftOf(session) !== null || !planHasNoMainLift(session, ctx)) return null;
  return main.exerciseId;
}

/**
 * How a pre-fill files accessory blocks. `core` (what Train asks for): into Strength's
 * subsections (SPEC §6.5). Without it a pre-fill is exactly what it was before subsections existed
 * — the template's accessory blocks in their order, no `section` written — which is what a build
 * from before the subsections computes, and what callers that only read the main lift get.
 */
export interface PrefillOpts {
  core?: boolean;
}

/**
 * A day's strength session from the plan (SPEC §6.5): the main lift calculated and the accessory
 * blocks carried from `templateSource`, in its order. With `opts.core`, each block goes into its
 * own subsection (`section`: Core; "accessories" or absent: Accessories), stored Accessories first,
 * then Core (`normalizeSectionOrder`'s order); a block filed under Accessories by hand
 * (`section: "accessories"`) carries that forward, so the legacy rule below never files it again.
 * A source saved before subsections existed (no block has a `section`) files a block made only of
 * core-category exercises under Core, so the old core couplet lands there on the first pre-fill,
 * with no migration. Rehab is never part of it — the day's rehab draft is added by
 * `withRehabDraft` (rehab.ts) — so this stays exactly the strength plan every caller had.
 */
export function buildSession(date: ISODate, ctx: BuildContext, opts: PrefillOpts = {}): Session {
  const { program } = ctx.settings;
  const { day, pos, block: primary, primaryMaxLb } = plannedPrimary(date, ctx);
  const blocks: Block[] = primary ? [primary] : [];
  const core: Block[] = [];

  const source = templateSource(date, ctx);
  if (source) {
    // Loads are scaled from the week they come from to this one: down into a deload, and back up
    // when only a deload performance exists, so deload loads never carry into a normal week.
    const factorFrom = (from: Session) => loadFactor(program, pos?.week.deload ?? false, from.deload);
    const legacy = !source.blocks.some((b) => b.section !== undefined);
    const isCore = (id: number) => ctx.exercises.find((x) => x.id === id)?.category === "core";
    for (const b of source.blocks) {
      if (b.kind !== "accessory") continue;
      const exercises = b.exercises.flatMap((e) => {
        const ex = ctx.exercises.find((x) => x.id === e.exerciseId && !x.archived);
        if (!ex) return [];
        // Skipped last time: still on the plan, prefilled from the last time it was really done.
        const done = e.skipped ? lastPerformance(e.exerciseId, date, ctx) : null;
        return [
          done
            ? carryOverExercise(done.exercise, factorFrom(done.session), program.roundToLb, ex)
            : carryOverExercise(e, factorFrom(source), program.roundToLb, ex),
        ];
      });
      if (!exercises.length) continue;
      if (!opts.core) blocks.push({ id: newId(), kind: "accessory", exercises });
      else if (b.section === "core" || (legacy && exercises.every((e) => isCore(e.exerciseId))))
        core.push({ id: newId(), kind: "accessory", exercises, section: "core" });
      else
        blocks.push({ id: newId(), kind: "accessory", exercises, ...(b.section === "accessories" && { section: "accessories" as const }) });
    }
  }
  blocks.push(...core);

  return {
    date,
    label: day?.label ?? "Training",
    cycle: pos?.cycle ?? null,
    week: pos ? pos.weekIndex + 1 : null,
    deload: pos?.week.deload ?? false,
    primaryMaxLb,
    blocks,
    notes: "",
    completedAt: null,
    planSig: signatureOf(primary, pos),
  };
}

/**
 * The day's strength plan as Train shows and recalculates it: `buildSession`, holding strength only
 * on a day Strength is scheduled (`scheduledProgramDay`, as `daySections` reads it). Before the
 * first cycle or in a pause (SPEC §6.4) the day has no Strength section: its blocks, max and plan
 * signature are empty (label, cycle, week and deload stay what `buildSession` gives), so notes or
 * rehab saved alone don't save a strength draft that would make one appear above them, and a
 * recalculation there brings no main lift back. `opts` as `buildSession`.
 */
export function plannedSession(date: ISODate, ctx: BuildContext, opts: PrefillOpts = {}): Session {
  const built = buildSession(date, ctx, opts);
  if (scheduledProgramDay(ctx.settings.program, date) || !built.blocks.length) return built;
  return { ...built, blocks: [], primaryMaxLb: null, planSig: null };
}

/**
 * "Do this session today": the plan for `sourceDate` — its main lift for that program day and
 * week, and the accessories carried into it — saved under `targetDate`. Keeps the source day's
 * label, cycle, week and plan signature, and records `plannedFor: sourceDate` so pre-fill, the
 * plan-changed check and recalculation keep following the source day.
 *
 * It moves strength only (SPEC §6.8): the target day keeps its own rehab blocks — those of `keep`
 * (the session saved on `targetDate`, which this replaces), after the moved strength. With none,
 * the target day's rehab stays its live draft (`withRehabDraft`, rehab.ts). `opts` as `buildSession`.
 */
export function buildSessionFrom(
  sourceDate: ISODate,
  targetDate: ISODate,
  ctx: BuildContext,
  keep?: Session | null,
  opts: PrefillOpts = {},
): Session {
  const planned = buildSession(sourceDate, ctx, opts);
  const moved: Session = { ...planned, date: targetDate, plannedFor: sourceDate === targetDate ? null : sourceDate };
  const rehab = keep?.blocks.filter((b) => b.kind === "rehab") ?? [];
  const withRehab = rehab.length ? { ...moved, blocks: [...moved.blocks, ...rehab] } : moved;
  // Rehab the target day was cleared of stays cleared (no draft comes back with the move).
  return keep?.rehabCleared?.length ? { ...withRehab, rehabCleared: keep.rehabCleared } : withRehab;
}

/** A block of Strength (SPEC §6.7): the main lift or an accessory block (Accessories or Core) — never rehab. */
export const isStrengthBlock = (b: Pick<Block, "kind">): boolean => b.kind === "primary" || b.kind === "accessory";

/**
 * "Reset to plan" — and "Back to today's plan" of a moved session — scoped to strength: the
 * session's strength rebuilt from its own date's plan (`buildSession(session.date)`: label, week,
 * main lift, accessories; open, not moved), its rehab blocks, notes and `rehabCleared` kept. Null when nothing else
 * is left in it (no rehab block, no notes): the document is deleted then, as before. Offered while
 * no strength set is logged (`isStrengthStarted`). Notes are kept rather than deleted: on a day
 * whose plan has no strength (a rest day's extra session) that leaves a document of notes only,
 * which holds no Strength (`holdsStrength`, sections.ts), so no Strength section that can never be
 * done appears. `opts` as `buildSession`.
 */
export function resetStrength(session: Session, ctx: BuildContext, opts: PrefillOpts = {}): Session | null {
  const rehab = session.blocks.filter((b) => b.kind === "rehab");
  if (!rehab.length && !session.notes && !session.rehabCleared?.length) return null;
  const plan = buildSession(session.date, ctx, opts);
  return {
    ...plan,
    notes: session.notes,
    blocks: [...plan.blocks, ...rehab],
    ...(session.rehabCleared?.length && { rehabCleared: session.rehabCleared }),
  };
}

/**
 * The session that did `date`'s plan on another day ("do this session today": a session with
 * `plannedFor === date` saved under another date), or null. A completed one wins over one only
 * saved, then the latest. `buildSession(date)` still builds that day's plan; callers decide what
 * to show (Train shows the day as done early, the checklist credits its lift).
 */
export function sessionDoneEarly(date: ISODate, sessions: ReadonlyArray<Session>): Session | null {
  return movedSessionsByPlan(sessions).get(date) ?? null;
}

const movedMemo = new WeakMap<object, Map<ISODate, Session>>();

/** `sessionDoneEarly` for every plan date at once (memoized per sessions array). */
export function movedSessionsByPlan(sessions: ReadonlyArray<Session>): ReadonlyMap<ISODate, Session> {
  let index = movedMemo.get(sessions);
  if (!index) {
    index = new Map();
    for (const s of sessions) {
      if (!s.plannedFor || s.plannedFor === s.date) continue;
      const held = index.get(s.plannedFor);
      // Completed wins over only saved, then the later date.
      if (!held || (!!s.completedAt !== !!held.completedAt ? !!s.completedAt : s.date > held.date)) index.set(s.plannedFor, s);
    }
    movedMemo.set(sessions, index);
  }
  return index;
}

export interface NextSession {
  date: ISODate;
  /** The program day's label ("Push"). */
  label: string;
  /** The day's main lift, or null when it has none (or it's unknown). */
  liftName: string | null;
  /** The program week's label ("Week 3", "Deload"). */
  weekLabel: string;
}

/** How far ahead `nextSession` looks. */
export const NEXT_SESSION_HORIZON_DAYS = 14;

/**
 * The next program day after `today` (within NEXT_SESSION_HORIZON_DAYS), or null. A day whose
 * plan was already done early ("do this session today", a session with `plannedFor` that day
 * dated before it) is passed over.
 */
export function nextSession(
  today: ISODate,
  data: Pick<BuildContext, "settings" | "exercises"> & { sessions?: ReadonlyArray<Session> },
): NextSession | null {
  const { program } = data.settings;
  const pulledForward = new Set(
    (data.sessions ?? []).filter((s) => s.plannedFor && s.date < s.plannedFor && s.plannedFor > today).map((s) => s.plannedFor!),
  );
  for (let i = 1; i <= NEXT_SESSION_HORIZON_DAYS; i++) {
    const date = addDays(today, i);
    const day = scheduledProgramDay(program, date);
    const pos = day ? cyclePosition(program, date) : null;
    if (!day || !pos || pulledForward.has(date)) continue;
    const lift = day.primaryExerciseId != null ? data.exercises.find((e) => e.id === day.primaryExerciseId) : undefined;
    return { date, label: day.label, liftName: lift?.name ?? null, weekLabel: pos.week.label };
  }
  return null;
}

type PlannedPrimary = ReturnType<typeof plannedPrimary>;

function signatureOf(block: Block | null, pos: PlannedPrimary["pos"]): string | null {
  const ex = block?.exercises[0];
  if (!ex || !pos) return null;
  return JSON.stringify({
    exerciseId: ex.exerciseId,
    week: pos.weekIndex,
    deload: pos.week.deload,
    sets: ex.sets.map((s) => [s.targetReps, s.targetWeight, s.amrap]),
  });
}

/**
 * A stable string of what the program prescribes for `date`'s main lift — lift, week, deload
 * flag and each set's reps, target weight and AMRAP flag — or null when no main lift is planned.
 * `buildSession` stores it as `planSig`, so a later program or max change can be told apart from
 * the athlete editing their own targets.
 */
export function planSignature(date: ISODate, ctx: Omit<BuildContext, "sessions">): string | null {
  const { block, pos } = plannedPrimary(date, ctx);
  return signatureOf(block, pos);
}

/**
 * Whether the program now prescribes something different for a saved session's main lift than
 * when the session was built. Sessions saved before `planSig` existed fall back to comparing the
 * saved sets with a fresh plan (`planMatches`).
 */
export function planChanged(session: Session, ctx: Omit<BuildContext, "sessions">): boolean {
  if (session.planSig === undefined) return !planMatches(session, ctx);
  const now = planSignature(planDateOf(session), ctx);
  // A swapped main lift isn't the planned lift's loads: only what the plan says about the day
  // (its lift, week, deload, reps, AMRAP flags) counts. The swapped lift's own max is `maxChanged`'s.
  if (mainLiftSwap(session)) return withoutLoads(now) !== withoutLoads(session.planSig);
  return now !== session.planSig;
}

/** A plan signature without its target weights (null stays null). */
function withoutLoads(sig: string | null): string | null {
  if (sig === null) return null;
  try {
    const v = JSON.parse(sig) as { sets?: unknown[] };
    return JSON.stringify({ ...v, sets: (v.sets ?? []).map((x) => (Array.isArray(x) ? [x[0], x[2]] : x)) });
  } catch {
    return sig;
  }
}

export interface SetCounts {
  done: number;
  total: number;
}

/** Logged and total sets of one block (the main lift, an exercise, a superset), leaving out what was skipped today. */
export function blockCounts(block: Block): SetCounts {
  let done = 0;
  let total = 0;
  if (!block.skipped)
    for (const e of block.exercises) {
      if (e.skipped) continue;
      total += e.sets.length;
      for (const s of e.sets) if (s.done) done++;
    }
  return { done, total };
}

/**
 * Logged and total sets of a session, leaving out exercises (and a main lift) skipped today: the
 * whole session, rehab included (as an older build counts it). Finish, the dock pill, the Lift row
 * and `settled` go by `strengthCounts`.
 */
export function sessionCounts(session: Session): SetCounts {
  return countsOf(session.blocks);
}

/** `blockCounts` summed over the blocks `which` keeps (all by default). */
export function countsOf(blocks: ReadonlyArray<Block>, which: (b: Block) => boolean = () => true): SetCounts {
  let done = 0;
  let total = 0;
  for (const b of blocks) {
    if (!which(b)) continue;
    const c = blockCounts(b);
    done += c.done;
    total += c.total;
  }
  return { done, total };
}

/** Logged and total sets of Strength only (main lift, Accessories, Core): what "finished" is about. */
export function strengthCounts(session: Pick<Session, "blocks">): SetCounts {
  return countsOf(session.blocks, isStrengthBlock);
}

/**
 * Every counted set is logged — and at least one is (what was skipped counts for nothing, so
 * something must be logged). The one rule for "done": the session's counts offer Finish from the
 * dock by it, a block's counts (`blockComplete`) fold that block to its summary on Train.
 */
export const allLogged = ({ done, total }: SetCounts): boolean => done > 0 && done >= total;

/**
 * Whether a block is complete: every set of it is logged (`allLogged` of `blockCounts`). A
 * superset is one block, so it is complete as a whole — a member skipped today doesn't hold it
 * open, as it doesn't hold Finish back. A block skipped entirely (or without sets) isn't complete.
 */
export const blockComplete = (block: Block): boolean => allLogged(blockCounts(block));

const sameNum = (a: number | null, b: number | null) => (a === null || b === null ? a === b : Math.abs(a - b) < 1e-6);

/**
 * Whether a saved session's main lift still matches what the program would plan for its date
 * now: same lift, deload flag, and — for each prescribed set — reps, AMRAP flag and target
 * weight. Ids are ignored, and so are back-off sets added after the prescribed ones. A session
 * with no main lift matches when none is planned either.
 */
export function planMatches(session: Session, ctx: Omit<BuildContext, "sessions">): boolean {
  const { block, pos } = plannedPrimary(planDateOf(session), ctx);
  const deload = pos?.week.deload ?? false;
  const saved = session.blocks.find((b) => b.kind === "primary")?.exercises[0];
  const fresh = block?.exercises[0];
  if (!saved || !fresh) return !saved && !fresh;
  if (saved.exerciseId !== fresh.exerciseId || session.deload !== deload) return false;
  if (saved.sets.length < fresh.sets.length) return false;
  return fresh.sets.every((p, i) => {
    const s = saved.sets[i]!;
    return sameNum(s.targetReps, p.targetReps) && s.amrap === p.amrap && sameNum(s.targetWeight, p.targetWeight);
  });
}

export interface AccessoryHint {
  /**
   * "increase": every logged set met its target → suggest a heavier load. "hold": a set fell
   * short of its target → stay at the same load.
   */
  kind: "increase" | "hold";
  /** What the targets counted (from the performance the hint is based on). */
  measure: Measure;
  /** Heaviest load logged last time. */
  lastWeight: number;
  /** `lastWeight + incrementLb` for "increase", `lastWeight` for "hold". */
  suggestedWeight: number;
  /** Short explanation, e.g. "All reps at 50 lb on Nov 2 → +5 lb" / "Missed reps at 50 lb on Nov 2 — hold". */
  reason: string;
}

/** "all reps" / "full duration" / "full distance": every set met its target, in the measure's words. */
export function targetsMetPhrase(measure: Measure): string {
  return measure === "seconds" ? "full duration" : measure === "meters" ? "full distance" : "all reps";
}

/** "Missed reps" / "Short on duration" / "Short on distance": a set fell short of its target. */
function targetMissedPhrase(measure: Measure): string {
  return measure === "seconds" ? "Short on duration" : measure === "meters" ? "Short on distance" : "Missed reps";
}

/**
 * Progression hint for a weighted accessory, from its most recent (non-skipped, started,
 * non-deload) performance with a load before `beforeDate`. When every logged set met that
 * session's target — reps, seconds or meters — with a load: "increase" to the heaviest of those
 * loads + `incrementLb`. When a set fell short: "hold" at that load. Deload weeks are ignored:
 * their light loads say nothing about progress; so are performances logged without any load (while
 * the exercise was unweighted), and — given the exercise's current `measure` — performances done in
 * another measure (12 reps from before the exercise became a timed hold say nothing about a hold).
 * Null for an unweighted exercise (`weighted: false`), when a logged set of the performance has no
 * target or no load, when nothing was logged with a load, or when the increment is 0 (hints off). A
 * logged set's load is what it was logged with, never its target.
 */
export function accessoryHint(
  exerciseId: number,
  beforeDate: ISODate,
  sessions: ReadonlyArray<Session>,
  incrementLb: number,
  { weighted, measure: current }: { weighted: boolean; measure?: Measure },
): AccessoryHint | null {
  if (!(incrementLb > 0) || !weighted) return null;
  const prior = sessions.filter((s) => s.date < beforeDate && !s.deload).sort(byDateDesc);
  for (const s of prior) {
    const performed = s.blocks
      .filter((b) => b.kind === "accessory")
      .flatMap((b) => b.exercises)
      .filter((e) => e.exerciseId === exerciseId && !e.skipped && (current === undefined || e.measure === current));
    const logged = performed.flatMap((e) => e.sets.filter((x) => x.done));
    // Nothing logged, or nothing logged with a load (done while unweighted): look further back.
    if (!logged.some((x) => (x.weight ?? 0) > 0)) continue;
    const measure = performed.find((e) => e.sets.some((x) => x.done))!.measure;
    let lastWeight = 0;
    let missed = false;
    for (const x of logged) {
      const reps = x.reps ?? x.targetReps;
      const weight = x.weight;
      if (x.targetReps === null || reps === null || weight === null || weight <= 0) return null;
      if (reps < x.targetReps) missed = true;
      lastWeight = Math.max(lastWeight, weight);
    }
    const on = formatShortDate(s.date);
    if (missed)
      return {
        kind: "hold",
        measure,
        lastWeight,
        suggestedWeight: lastWeight,
        reason: `${targetMissedPhrase(measure)} at ${lastWeight} lb on ${on} — hold`,
      };
    const suggestedWeight = Math.round((lastWeight + incrementLb) * 100) / 100;
    const met = targetsMetPhrase(measure);
    return {
      kind: "increase",
      measure,
      lastWeight,
      suggestedWeight,
      reason: `${met[0]!.toUpperCase()}${met.slice(1)} at ${lastWeight} lb on ${on} → +${incrementLb} lb`,
    };
  }
  return null;
}

/**
 * Total load moved (weight × reps) across completed sets of rep-measured, not-skipped exercises
 * (and main lift). Time and distance never count, loaded or not (seconds × lb isn't volume); a set
 * logged without a load (an unweighted exercise) adds 0 — its load is what it was logged with,
 * never a target it still holds.
 */
export function sessionVolume(session: Session): number {
  let total = 0;
  for (const b of session.blocks)
    if (!b.skipped)
      for (const e of b.exercises) {
        if (e.measure !== "reps" || e.skipped) continue;
        for (const s of e.sets) if (s.done) total += (s.weight ?? 0) * (s.reps ?? s.targetReps ?? 0);
      }
  return total;
}

/** `sessionVolume` of Strength only: the Strength section's "lb moved" (lifetime volume sums every block). */
export function strengthVolume(session: Session): number {
  return sessionVolume({ ...session, blocks: session.blocks.filter(isStrengthBlock) });
}

/** A set of the session is logged (any block, rehab included). */
export function isSessionStarted(session: Session): boolean {
  return session.blocks.some((b) => b.exercises.some((e) => e.sets.some((s) => s.done)));
}

/**
 * A set of Strength is logged — what Reset to plan, "Do this session today" ("today already holds
 * logged work") and Strength's Not today look at. Rehab sets don't count.
 */
export function isStrengthStarted(session: Pick<Session, "blocks">): boolean {
  return session.blocks.some((b) => isStrengthBlock(b) && b.exercises.some((e) => e.sets.some((s) => s.done)));
}

/**
 * An accessory exercise of a session as it is shown and logged now (§6.5). The block keeps the
 * measure it was saved in, but while nothing of it is logged it follows the exercise's current
 * `measure` (looked up, like `weighted`): it is presented in that measure with every set's target
 * at the measure's `defaultTarget` (set count, ids and loads kept; reps entered in the old measure
 * dropped). Nothing is rewritten — the saved block keeps its own measure and targets, so changing
 * the measure back brings them back. Once a set is logged the block keeps the measure it was done
 * in. The same object when nothing differs (an unknown exercise, the same measure, a set logged).
 */
export function effectiveBlockExercise(ex: BlockExercise, exercise: Pick<Exercise, "measure"> | null | undefined): BlockExercise {
  if (!exercise || ex.measure === exercise.measure || ex.sets.some((x) => x.done)) return ex;
  const targetReps = defaultTarget(exercise.measure);
  return { ...ex, measure: exercise.measure, sets: ex.sets.map((x) => ({ ...x, targetReps, reps: null })) };
}

/** The measure an accessory exercise of a session is shown and logged in (`effectiveBlockExercise`). */
export function effectiveMeasure(ex: BlockExercise, exercise: Pick<Exercise, "measure"> | null | undefined): Measure {
  return effectiveBlockExercise(ex, exercise).measure;
}

const viewMemo = new WeakMap<Session, { exercises: ReadonlyArray<Pick<Exercise, "id" | "measure">>; view: Session }>();

/**
 * `session` as it is shown and logged: every accessory (and rehab) exercise through `effectiveBlockExercise`.
 * A completed session is history and shows as saved; the main lift is always counted in reps.
 * Blocks and exercises that don't change are the same objects (the whole session when nothing
 * does), so an edit made on the view can be told apart (`savedAfterEdit`). Memoized per session
 * and exercise list.
 */
export function effectiveSession(session: Session, exercises: ReadonlyArray<Pick<Exercise, "id" | "measure">>): Session {
  if (session.completedAt) return session;
  const memo = viewMemo.get(session);
  if (memo && memo.exercises === exercises) return memo.view;
  let changed = false;
  const blocks = session.blocks.map((b) => {
    if (b.kind === "primary") return b;
    const xs = b.exercises.map((e) =>
      effectiveBlockExercise(
        e,
        exercises.find((x) => x.id === e.exerciseId),
      ),
    );
    if (xs.every((e, i) => e === b.exercises[i])) return b;
    changed = true;
    return { ...b, exercises: xs };
  });
  const view = changed ? { ...session, blocks } : session;
  viewMemo.set(session, { exercises, view });
  return view;
}

/**
 * The session to save after an edit made on `view` (`effectiveSession(stored, …)`). An exercise the
 * edit touched (a set logged, edited, added or removed, the exercise skipped) is saved as shown: the
 * effective measure and targets are written into the block in that same save. Every exercise it
 * didn't touch (still the view's own object, wherever the edit moved it) is saved as it was stored,
 * so it keeps following the exercise's measure.
 */
export function savedAfterEdit(edited: Session, view: Session, stored: Session): Session {
  if (view === stored) return edited;
  const blockBack = new Map<Block, Block>();
  const exBack = new Map<BlockExercise, BlockExercise>();
  for (const b of view.blocks) {
    const was = stored.blocks.find((x) => x.id === b.id);
    if (!was || was === b) continue;
    blockBack.set(b, was);
    b.exercises.forEach((e, i) => {
      const s = was.exercises[i];
      if (s && s !== e) exBack.set(e, s);
    });
  }
  let changed = false;
  const blocks = edited.blocks.map((b) => {
    const was = blockBack.get(b);
    if (was) {
      changed = true;
      return was;
    }
    const xs = b.exercises.map((e) => exBack.get(e) ?? e);
    if (xs.every((e, i) => e === b.exercises[i])) return b;
    changed = true;
    return { ...b, exercises: xs };
  });
  return changed ? { ...edited, blocks } : edited;
}
