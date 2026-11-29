/**
 * Rehab blocks (SPEC §6.8): a protocol on its own timeline ("Knee rehab · 6 weeks · Mon/Wed/Fri"),
 * independent of the strength plans — a pause, a new cycle or a moved start never moves it. The
 * one resolver: everything reads and edits `settings.rehab` through here, never the fields. Pure.
 *
 * A block is **in force** on `d` when `start ≤ d ≤ min(start + 7·weeks − 1, end)` and **planned**
 * on `d` when it is in force and `days[weekday(d)]` is set; its week is `⌊(d − start)/7⌋ + 1`. A
 * session's rehab blocks (`kind: "rehab"`) name the rehab block they were logged for (`rehab`).
 * Rehab is outside strength: it never completes a session (`completedAt` means "strength
 * finished"), so it never closes the lift, a streak day or a cycle.
 */
import { addDays, daysBetween, formatShortDate, isISODate, weekdayOf, type ISODate } from "./dates";
import type { Block, RehabProgram, Session, Settings } from "./schemas";
import { allLogged, carryOverExercise, countsOf, lastRehabPerformance, newId, type BuildContext, type SetCounts } from "./session";
import { MAX_BLOCKS } from "./sessionStructure";

/** Most rehab blocks settings hold (the schema's limit). */
export const MAX_REHAB_PROGRAMS = 100;

/** The rehab blocks, ordered by start (stable). */
export function rehabPrograms(settings: Pick<Settings, "rehab">): RehabProgram[] {
  return [...(settings.rehab?.programs ?? [])]
    .map((p, i) => ({ p, i }))
    .sort((a, b) => (a.p.start < b.p.start ? -1 : a.p.start > b.p.start ? 1 : a.i - b.i))
    .map((x) => x.p);
}

/** A rehab block by its id. */
export function rehabById(settings: Pick<Settings, "rehab">, id: string): RehabProgram | null {
  return settings.rehab?.programs.find((p) => p.id === id) ?? null;
}

/** Its natural last day: `start + 7·weeks − 1`. */
const naturalEnd = (p: Pick<RehabProgram, "start" | "weeks">): ISODate => addDays(p.start, p.weeks * 7 - 1);

/** A block's last day (inclusive): its natural end, or the day it was ended early (`end`), whichever is first. */
export function rehabLastDay(p: Pick<RehabProgram, "start" | "weeks" | "end">): ISODate {
  const natural = naturalEnd(p);
  return p.end !== undefined && p.end < natural ? p.end : natural;
}

/** Whether the block is in force on `date` (`start ≤ date ≤ rehabLastDay`). */
export function rehabInForce(p: Pick<RehabProgram, "start" | "weeks" | "end">, date: ISODate): boolean {
  return p.start <= date && date <= rehabLastDay(p);
}

/** Whether the block is planned on `date`: in force, and one of its days. */
export function rehabDay(p: RehabProgram, date: ISODate): boolean {
  return rehabInForce(p, date) && !!p.days[weekdayOf(date)];
}

/** The rehab blocks in force on `date`, by start (one, while overlap is refused). */
export function rehabProgramsAt(settings: Pick<Settings, "rehab">, date: ISODate): RehabProgram[] {
  return rehabPrograms(settings).filter((p) => rehabInForce(p, date));
}

/** The rehab blocks planned on `date` (in force, one of their days), by start. */
export function rehabPlanned(settings: Pick<Settings, "rehab">, date: ISODate): RehabProgram[] {
  return rehabPrograms(settings).filter((p) => rehabDay(p, date));
}

/** The block's week on `date` (1-based), or null when it isn't in force then. */
export function rehabWeek(p: Pick<RehabProgram, "start" | "weeks" | "end">, date: ISODate): number | null {
  return rehabInForce(p, date) ? Math.floor(daysBetween(p.start, date) / 7) + 1 : null;
}

/** Every day the block is planned, in order ("of 18 sessions"). */
export function rehabPlannedDates(p: RehabProgram): ISODate[] {
  const out: ISODate[] = [];
  for (let d = p.start, last = rehabLastDay(p); d <= last; d = addDays(d, 1)) if (p.days[weekdayOf(d)]) out.push(d);
  return out;
}

/** A session's rehab blocks — of the rehab block `id` only, when given. */
export function rehabBlocks(session: Pick<Session, "blocks">, id?: string): Block[] {
  return session.blocks.filter((b) => b.kind === "rehab" && (id === undefined || b.rehab === id));
}

/** Logged and total rehab sets of a session (of the rehab block `id`, when given), what is skipped left out. */
export function rehabCounts(session: Pick<Session, "blocks">, id?: string): SetCounts {
  return countsOf(rehabBlocks(session, id));
}

const hasLogged = (blocks: ReadonlyArray<Block>) => blocks.some((b) => b.exercises.some((e) => e.sets.some((s) => s.done)));

/** The sessions holding a logged set of the rehab block, by date ("4 of 18 sessions"). */
export function rehabSessions(p: Pick<RehabProgram, "id">, sessions: ReadonlyArray<Session>): Session[] {
  return sessions.filter((s) => hasLogged(rehabBlocks(s, p.id))).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/**
 * The week's rehab, for the weekly check-in (SPEC §4.6): over `dates`, the sessions each rehab
 * block in force on one of them planned, and those done — a block's session is done when every set
 * of it not skipped is logged, as its section on Train reads. A session done on another day the
 * block is in force that week (moved) counts for a planned one, never past them; a block that
 * planned none that week counts every session done on its days ("1/0"). Undefined when no
 * block was in force on any of the days: a week without rehab reads exactly as before.
 */
export function rehabWeekCounts(
  settings: Pick<Settings, "rehab">,
  sessions: ReadonlyArray<Pick<Session, "date" | "blocks">>,
  dates: ReadonlyArray<ISODate>,
): SetCounts | undefined {
  const inForce = rehabPrograms(settings).filter((p) => dates.some((d) => rehabInForce(p, d)));
  if (!inForce.length) return undefined;
  const byDate = new Map(sessions.map((s) => [s.date, s]));
  let done = 0;
  let total = 0;
  for (const p of inForce) {
    const planned = dates.filter((d) => rehabDay(p, d)).length;
    const doneDays = dates.filter((d) => {
      const s = byDate.get(d);
      return rehabInForce(p, d) && !!s && allLogged(rehabCounts(s, p.id));
    }).length;
    total += planned;
    // A moved session stands in for a planned one, never past them. A block with nothing planned that week (its first
    // or last days only, none of them its weekdays) has no session to stand in for: what was done shows ("1/0", as a
    // metcon done on an unplanned day would), never dropped.
    done += planned > 0 ? Math.min(planned, doneDays) : doneDays;
  }
  return { done, total };
}

// ---------------------------------------------------------------------------
// Carrying forward (B.3)
// ---------------------------------------------------------------------------

/**
 * The session a rehab draft on `date` starts from: the earlier sessions holding rehab blocks of
 * `from` (default: the block itself). By its `carry` — "last": the most recent with a logged set
 * there, else the most recent; "weekday": the same weekday first (logged, then any), then as
 * "last". Null when there is none (a first session starts empty).
 */
export function rehabTemplateSource(
  date: ISODate,
  program: Pick<RehabProgram, "id" | "carry">,
  sessions: ReadonlyArray<Session>,
  from: string = program.id,
): Session | null {
  const prior = sessions
    .filter((s) => s.date < date && rehabBlocks(s, from).length > 0)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const logged = (s: Session) => hasLogged(rehabBlocks(s, from));
  const wd = weekdayOf(date);
  const sameDay = prior.filter((s) => weekdayOf(s.date) === wd);
  const order = program.carry === "weekday" ? [sameDay.find(logged), sameDay[0]] : [];
  return [...order, prior.find(logged), prior[0]].find((s) => s !== undefined) ?? null;
}

/**
 * A rehab draft for `date` (fresh ids, `kind: "rehab"`, `rehab: program.id`): the blocks of
 * `rehabTemplateSource`, exercises and supersets as they were, carried as accessories are — reps
 * as targets, loads as logged, none for an unweighted exercise, targets reset when the measure
 * changed, an archived or unknown exercise dropped, a skipped one from its last real (not
 * skipped) rehab performance. No deload scaling and no progression hint: rehab follows its
 * protocol, not the strength cycle. `opts.from` carries another rehab block's last session (a new
 * block "starting from Knee rehab's last session"). Empty when there is nothing to carry.
 */
export function rehabTemplate(
  date: ISODate,
  program: Pick<RehabProgram, "id" | "carry">,
  ctx: Pick<BuildContext, "sessions" | "exercises">,
  opts: { from?: string } = {},
): Block[] {
  const from = opts.from ?? program.id;
  const source = rehabTemplateSource(date, program, ctx.sessions, from);
  if (!source) return [];
  const out: Block[] = [];
  for (const b of rehabBlocks(source, from)) {
    const exercises = b.exercises.flatMap((e) => {
      const ex = ctx.exercises.find((x) => x.id === e.exerciseId && !x.archived);
      if (!ex) return [];
      const done = e.skipped
        ? (lastRehabPerformance(e.exerciseId, date, ctx.sessions, from) ?? lastRehabPerformance(e.exerciseId, date, ctx.sessions))
        : null;
      // A load factor of 1: never scaled (the rounding is then unused).
      return [carryOverExercise(done?.exercise ?? e, 1, 1, ex)];
    });
    if (exercises.length) out.push({ id: newId(), kind: "rehab", exercises, rehab: program.id });
  }
  return out;
}

/**
 * `session` with the live rehab draft (`rehabTemplate`) of every rehab block planned on its date
 * that it holds no blocks of yet, after its own blocks (as many as `MAX_BLOCKS` leaves room for).
 * The view of a day — saved or the strength plan's draft — before its first rehab edit saves it.
 * None for a rehab block the session was cleared of (`rehabCleared`: set up, empty). The same object
 * when nothing is added (no rehab planned, already saved, nothing to carry).
 */
export function withRehabDraft(session: Session, ctx: Pick<BuildContext, "settings" | "sessions" | "exercises">): Session {
  const add: Block[] = [];
  for (const p of rehabPlanned(ctx.settings, session.date)) {
    if (rehabBlocks(session, p.id).length || rehabCleared(session, p.id)) continue;
    add.push(...rehabTemplate(session.date, p, ctx));
  }
  const room = Math.max(0, MAX_BLOCKS - session.blocks.length);
  return add.length && room ? { ...session, blocks: [...session.blocks, ...add.slice(0, room)] } : session;
}

/** The session was cleared of the rehab block `id` (every exercise of it removed): no draft is shown for it. */
export const rehabCleared = (session: Pick<Session, "rehabCleared">, id: string): boolean => !!session.rehabCleared?.includes(id);

/**
 * `edited` (an edit made on `shown`, the day as shown with its live draft) with `rehabCleared` kept in step: a rehab
 * block `shown` held blocks of and `edited` holds none of (its last exercise removed) is marked cleared, so the day
 * doesn't draft it again; one `edited` holds a block of is not. The field goes when empty. The same object when
 * nothing changes.
 */
export function withClearedRehab(edited: Session, shown: Pick<Session, "blocks">): Session {
  const ids = (s: Pick<Session, "blocks">) => new Set(s.blocks.filter((b) => b.kind === "rehab" && b.rehab).map((b) => b.rehab!));
  const held = ids(edited);
  const was = edited.rehabCleared ?? [];
  const next = [...was.filter((id) => !held.has(id)), ...[...ids(shown)].filter((id) => !held.has(id) && !was.includes(id))];
  if (next.length === was.length && next.every((id, i) => id === was[i])) return edited;
  if (next.length) return { ...edited, rehabCleared: next.slice(0, 100) };
  const { rehabCleared: _gone, ...rest } = edited;
  return rest;
}

// ---------------------------------------------------------------------------
// Editing (Program › Rehab)
// ---------------------------------------------------------------------------

/** The fields a rehab block is set up with. */
export type RehabFields = Pick<RehabProgram, "name" | "start" | "weeks" | "days" | "carry">;

/** An edit's result: the new settings and the block as it now is, or why it can't be made (a sentence). */
export type RehabEdit = { settings: Settings; program: RehabProgram } | { refused: string };

const nameOf = (p: Pick<RehabProgram, "name">) => p.name.trim() || "Rehab";

/** The field of a new block a refusal is about (`startRehab`): where the person fixes it. */
export type RehabField = "start" | "weeks" | "days";

/** Why a block can't be (a sentence), and the field that would fix it (none for too many blocks). */
interface Fault {
  refused: string;
  field?: RehabField;
}

/** Why a block's fields are invalid, or null. */
function invalidField(p: RehabFields & Pick<RehabProgram, "end">): Fault | null {
  if (!isISODate(p.start)) return { refused: "Pick the day it starts.", field: "start" };
  if (!Number.isInteger(p.weeks) || p.weeks < 1 || p.weeks > 52) return { refused: "A rehab block lasts 1 to 52 weeks.", field: "weeks" };
  if (p.days.length !== 7 || !p.days.some(Boolean)) return { refused: "Pick at least one day.", field: "days" };
  if (p.end !== undefined && p.end < p.start) return { refused: "It would end before it starts.", field: "weeks" };
  return null;
}
const invalid = (p: RehabFields & Pick<RehabProgram, "end">): string | null => invalidField(p)?.refused ?? null;

/** How many days two blocks are both in force (0: none; a block ended before its first day has none). */
function sharedDays(a: RehabProgram, b: RehabProgram): number {
  const from = a.start > b.start ? a.start : b.start;
  const aLast = rehabLastDay(a);
  const bLast = rehabLastDay(b);
  const to = aLast < bLast ? aLast : bLast;
  return to < from || aLast < a.start || bLast < b.start ? 0 : daysBetween(from, to) + 1;
}

/**
 * Why `p` can't sit beside the other blocks, or null. Overlap is refused for now — but only what
 * this edit creates or makes longer: `was` (the block before the edit) may already overlap another
 * (two devices each started one, then merged, SPEC §6.8), and an edit that doesn't add a shared
 * day with it (a rename, other weekdays, an earlier end) is let through.
 */
function overlap(p: RehabProgram, others: ReadonlyArray<RehabProgram>, was?: RehabProgram): Fault | null {
  for (const o of rehabPrograms({ rehab: { programs: [...others] } })) {
    if (o.id === p.id) continue;
    const shared = sharedDays(p, o);
    if (shared === 0 || (was && shared <= sharedDays(was, o))) continue;
    // It starts inside the other (its start is at fault), or runs on into it (its length is).
    return o.start <= p.start
      ? { refused: `${nameOf(o)} runs until ${formatShortDate(rehabLastDay(o))}: end it or start this one after.`, field: "start" }
      : { refused: `${nameOf(o)} starts ${formatShortDate(o.start)}.`, field: "weeks" };
  }
  return null;
}

/**
 * Why an edit of `was` into `p` would leave a logged session of it outside the block (a start
 * moved past it, a block shortened before it), or null: those sessions keep their place in it.
 */
function orphans(p: RehabProgram, was: RehabProgram, sessions: ReadonlyArray<Session>): string | null {
  for (const s of rehabSessions(was, sessions)) {
    if (!rehabInForce(was, s.date) || rehabInForce(p, s.date)) continue;
    return s.date < p.start
      ? `${nameOf(was)} has a session logged ${formatShortDate(s.date)}: start it on or before then.`
      : `${nameOf(was)} has a session logged ${formatShortDate(s.date)}: end it on or after then.`;
  }
  return null;
}

/** Settings with `programs` as the rehab blocks (by start). */
function withPrograms(settings: Settings, programs: ReadonlyArray<RehabProgram>): Settings {
  return { ...settings, rehab: { ...settings.rehab, programs: rehabPrograms({ rehab: { programs: [...programs] } }) } };
}

/** Why `p` can't be written beside the other blocks (invalid, an overlap, too many), or null. */
function check(settings: Settings, p: RehabProgram): Fault | null {
  const fault = invalidField(p);
  if (fault) return fault;
  const programs = settings.rehab?.programs ?? [];
  const others = programs.filter((o) => o.id !== p.id);
  const clash = overlap(
    p,
    others,
    programs.find((o) => o.id === p.id),
  );
  if (clash) return clash;
  if (others.length >= MAX_REHAB_PROGRAMS) return { refused: "Settings hold up to 100 rehab blocks." };
  return null;
}

/** `p` checked against the others and written in place of the block of its id (or added). */
function put(settings: Settings, p: RehabProgram): RehabEdit {
  const fault = check(settings, p);
  if (fault) return { refused: fault.refused };
  const programs = settings.rehab?.programs ?? [];
  const at = programs.findIndex((o) => o.id === p.id);
  return { settings: withPrograms(settings, at === -1 ? [...programs, p] : programs.map((o, i) => (i === at ? p : o))), program: p };
}

/** The first of `days` (by weekday) on or after `from`; `from` when none is set. */
function firstWeekdayFrom(from: ISODate, days: ReadonlyArray<boolean>): ISODate {
  if (!days.some(Boolean)) return from;
  let d = from;
  while (!days[weekdayOf(d)]) d = addDays(d, 1);
  return d;
}

/**
 * Where a new rehab block on `days` starts by default: the first of its days on or after `from`
 * (today) that no block holds. A day a block holds moves it on to the day after that block ends
 * (past any that follows on at once); a day that isn't one of `days` moves it on to the next that
 * is — and that one is checked again, until neither moves it. So the day after the block in force
 * ends; after End today, the free days before the next block; never a day inside a block
 * scheduled later (today free, tomorrow a block's first day: after that block). With no day set,
 * the first free day.
 */
export function nextRehabStart(settings: Pick<Settings, "rehab">, from: ISODate, days: ReadonlyArray<boolean>): ISODate {
  const all = rehabPrograms(settings);
  let d = from;
  // Each pass either settles, moves past a block (each at most once: d only grows) or moves to a weekday.
  for (let pass = 0; pass <= 2 * all.length + 1; pass++) {
    const holding = all.filter((p) => rehabInForce(p, d));
    if (holding.length) {
      d = addDays(holding.map(rehabLastDay).sort().at(-1)!, 1);
      continue;
    }
    const on = firstWeekdayFrom(d, days);
    if (on === d) return d;
    d = on;
  }
  return d;
}

/** `startRehab`'s result: refused, it also names the field at fault when there is one (to focus it). */
export type RehabStart = { settings: Settings; program: RehabProgram } | { refused: string; field?: RehabField };

/**
 * A new rehab block `id` with `fields`. Refused when the fields are invalid, it overlaps another, or
 * the id is taken — with the field at fault (`field`): the start for a start inside another block
 * (or none), the length for a block that runs on into the next one (or out of 1–52 weeks), the days
 * for none.
 */
export function startRehab(settings: Settings, fields: RehabFields, id: string): RehabStart {
  if (rehabById(settings, id)) return { refused: "That rehab block already exists." };
  const p: RehabProgram = {
    id,
    name: fields.name.trim(),
    start: fields.start,
    weeks: fields.weeks,
    days: [...fields.days],
    carry: fields.carry,
  };
  return check(settings, p) ?? put(settings, p);
}

/**
 * The block `id` with `patch` applied (name, start, length, days, carry) — refused like
 * `startRehab`, and when it would leave a session logged in it (`sessions`) outside it.
 */
export function editRehab(settings: Settings, id: string, patch: Partial<RehabFields>, sessions: ReadonlyArray<Session>): RehabEdit {
  const p = rehabById(settings, id);
  if (!p) return { refused: "That rehab block is gone." };
  const next: RehabProgram = { ...p, ...patch };
  if (patch.name !== undefined) next.name = patch.name.trim();
  if (patch.days !== undefined) next.days = [...patch.days];
  const lost = invalid(next) ?? orphans(next, p, sessions);
  return lost ? { refused: lost } : put(settings, next);
}

/**
 * The block `id` with its stored length set to `span`: its `weeks`, and `end` — the day it was
 * ended early, or absent (not ended early). What a length change saves, and what its Undo — or the
 * Undo of "+ A week" or End today — puts back. Refused like `editRehab`: 1–52 weeks, an end before
 * its start, an overlap it adds, a logged session (`sessions`) it would leave outside the block.
 */
export function restoreRehabSpan(
  settings: Settings,
  id: string,
  span: { weeks: number; end?: ISODate | undefined },
  sessions: ReadonlyArray<Session>,
): RehabEdit {
  const p = rehabById(settings, id);
  if (!p) return { refused: "That rehab block is gone." };
  const { end: _end, ...rest } = p;
  const next: RehabProgram = span.end === undefined ? { ...rest, weeks: span.weeks } : { ...rest, weeks: span.weeks, end: span.end };
  const lost = invalid(next) ?? orphans(next, p, sessions);
  return lost ? { refused: lost } : put(settings, next);
}

/** `extendRehab`'s result: also the last day before (`was`) and after (`lastDay`), or why it can't. */
export type RehabExtend = { settings: Settings; program: RehabProgram; was: ISODate; lastDay: ISODate } | { refused: string };

/**
 * "+ A week": the block's last day `weeks` weeks later (`was` → `lastDay`, for the preview "ends it
 * Sun Dec 6 instead of Nov 29"). A block ended early stays ended early, a week later. Refused when
 * it would overlap the next block or pass 52 weeks.
 */
export function extendRehab(settings: Settings, id: string, weeks = 1): RehabExtend {
  const p = rehabById(settings, id);
  if (!p) return { refused: "That rehab block is gone." };
  const was = rehabLastDay(p);
  const lastDay = addDays(was, weeks * 7);
  const length = Math.max(p.weeks, Math.ceil((daysBetween(p.start, lastDay) + 1) / 7));
  if (length > 52) return { refused: "A rehab block lasts 1 to 52 weeks." };
  const { end: _end, ...rest } = p;
  const next: RehabProgram = { ...rest, weeks: length };
  if (lastDay < naturalEnd(next)) next.end = lastDay;
  const r = put(settings, next);
  return "refused" in r ? r : { ...r, was, lastDay };
}

/** `endRehab`'s result. */
export interface RehabEnded {
  settings: Settings;
  /** The block as it now is; null when it was removed. */
  program: RehabProgram | null;
  /** Its last day; null when it was removed. */
  lastDay: ISODate | null;
  /**
   * Today's session, when ending changes it: without its rehab blocks of the block (nothing of
   * them logged — a draft the first edit saved), to save; null to delete it (nothing else was left
   * in it). Absent: today's session stays as it is.
   */
  today?: Session | null;
}

/**
 * "End today": the block's last day is `today` when rehab of it is logged today (a set in today's
 * session), otherwise yesterday — so with nothing done, its section leaves Train at once, and
 * today's session loses its rehab blocks of it (`today`; unlogged, they are only the draft). A
 * block that would then have no day at all (it started today) is removed instead
 * (`lastDay: null`) — unless a session holds a logged set of it (`rehabSessions`): then it is
 * ended before its first day (`end` the day before `start`: in force on no day), so the sessions
 * still name a block that settings hold. Refused when it isn't in force today.
 */
export function endRehab(
  settings: Settings,
  id: string,
  today: ISODate,
  sessions: ReadonlyArray<Session>,
): RehabEnded | { refused: string } {
  const p = rehabById(settings, id);
  if (!p) return { refused: "That rehab block is gone." };
  if (p.start > today) return { refused: `${nameOf(p)} hasn't started yet: cancel it instead.` };
  if (!rehabInForce(p, today)) return { refused: `${nameOf(p)} ended ${formatShortDate(rehabLastDay(p))}.` };
  const saved = sessions.findLast((s) => s.date === today);
  const loggedToday = !!saved && hasLogged(rehabBlocks(saved, p.id));
  const last = loggedToday ? today : addDays(today, -1);
  let out: RehabEnded;
  if (last < p.start && !rehabSessions(p, sessions).length)
    out = {
      settings: withPrograms(
        settings,
        settings.rehab!.programs.filter((o) => o.id !== id),
      ),
      program: null,
      lastDay: null,
    };
  else {
    const program: RehabProgram = { ...p, end: last };
    out = {
      settings: withPrograms(
        settings,
        settings.rehab!.programs.map((o) => (o.id === id ? program : o)),
      ),
      program,
      lastDay: last,
    };
  }
  if (saved && !loggedToday && rehabBlocks(saved, p.id).length) {
    const blocks = saved.blocks.filter((b) => !(b.kind === "rehab" && b.rehab === p.id));
    const empty = !blocks.length && !saved.notes && !saved.completedAt && !saved.plannedFor;
    out.today = empty ? null : { ...saved, blocks };
  }
  return out;
}

/** `cancelRehab`'s result. */
export interface RehabCancelled {
  settings: Settings;
  /**
   * Today's session, when cancelling changes it (as `endRehab`'s `today`): without its rehab
   * blocks of the block — nothing of them logged, only the draft the first edit saved — to save;
   * null to delete it (nothing else was left in it). Absent: it stays as it is.
   */
  today?: Session | null;
}

/**
 * Remove a rehab block set up by mistake — only while no session holds a logged set of it (one
 * with logged sessions is ended, `endRehab`, so its history stays). Given `today`, today's
 * session loses its rehab blocks of it, as with End today (`today` in the result): no session
 * keeps blocks naming a rehab block settings no longer hold.
 */
export function cancelRehab(
  settings: Settings,
  id: string,
  sessions: ReadonlyArray<Session>,
  today?: ISODate,
): RehabCancelled | { refused: string } {
  const p = rehabById(settings, id);
  if (!p) return { refused: "That rehab block is gone." };
  if (rehabSessions(p, sessions).length) return { refused: `${nameOf(p)} has logged sessions: end it instead.` };
  const out: RehabCancelled = {
    settings: withPrograms(
      settings,
      settings.rehab!.programs.filter((o) => o.id !== id),
    ),
  };
  // Nothing of it is logged anywhere: its blocks in today's session are only the draft.
  const saved = today === undefined ? undefined : sessions.findLast((s) => s.date === today);
  if (saved && rehabBlocks(saved, p.id).length) {
    const blocks = saved.blocks.filter((b) => !(b.kind === "rehab" && b.rehab === p.id));
    const empty = !blocks.length && !saved.notes && !saved.completedAt && !saved.plannedFor;
    out.today = empty ? null : { ...saved, blocks };
  }
  return out;
}
