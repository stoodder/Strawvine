/**
 * Program › Rehab (SPEC §6.8, DESIGN A.9): rehab blocks — a protocol on its own timeline ("Knee
 * rehab · 6 weeks · Mon/Wed/Fri"), independent of the strength plans (screens/Program.tsx mounts it,
 * between Targets & days and Cycle weeks).
 *
 * - The block in force: its name, where it is ("Week 2 of 6 · Oct 19 – Nov 29", sessions logged
 *   of planned), a week rail, its days, its length (−/+ and the day it ends; a − that can't go
 *   further says why), its start, what each session starts from (the last session / the same
 *   weekday), "+ A week" with what it would do, End today, and Cancel while nothing is logged
 *   under it. A block scheduled after it shows as one row ("Hip rehab · from Mon Nov 30 · 4 wks ·
 *   Tue/Thu ›") that opens into the same card on a tap (view state).
 * - Earlier blocks, read-only: name, dates, sessions logged.
 * - A new block, starting where `nextRehabStart` says: the first of its days on or after today that
 *   no block holds (the day after the one in force ends; after End today, the free days before the
 *   next one). With none at all, an empty state that sets up the first, named "Knee rehab" until
 *   changed (a later one is the person's to name, a placeholder suggesting one). A start it
 *   refuses says why under the field at fault, which it marks (see `NewBlockForm`).
 *
 * Nothing here calculates or writes a block's fields: every read and edit goes through
 * src/shared/rehab.ts, and an edit it refuses (an overlap, no day left) says why. Every change
 * leaves an Undo (`settings/undo.ts`) that works on the settings as they are when it is tapped
 * and puts back only that block's own field — and declines, saying why, when that field was
 * changed again since or the rest of the settings no longer allow it. Consecutive changes of one
 * field fold into one toast. End today and Cancel work on the block as the settings hold it when
 * tapped, and can change today's session too (its unlogged rehab blocks of the block go,
 * `endRehab` / `cancelRehab`): that is saved through the session outbox, and their Undo puts back,
 * on today's session as it is then, only those blocks. End today on a block with nothing logged in
 * it at all removes it, as Cancel does (its Undo brings it back).
 *
 * Typing stays put: the lines an edit changes keep their height (the status is two lines that
 * never wrap into a third at 320 px, the two one-line carry hints share one box), and what an
 * action adds or removes is below the control that was tapped.
 */
import clsx from "clsx";
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ChevronRight, Plus } from "lucide-react";
import { addDays, daysBetween, formatShortDate, isISODate, weekdayName, WEEKDAY_SHORT, type ISODate } from "../../../shared/dates";
import {
  cancelRehab,
  editRehab,
  endRehab,
  extendRehab,
  rehabById,
  rehabInForce,
  rehabLastDay,
  rehabPlannedDates,
  rehabPrograms,
  rehabSessions,
  nextRehabStart,
  rehabWeek,
  restoreRehabSpan,
  startRehab,
  type RehabEdit,
  type RehabField,
  type RehabFields,
} from "../../../shared/rehab";
import type { Block, RehabProgram, Session, Settings } from "../../../shared/schemas";
import { newId } from "../../../shared/session";
import { MAX_BLOCKS } from "../../../shared/sessionStructure";
import { useDeleteSession, useSaveSession } from "../../lib/store";
import { currentData } from "../../lib/sync";
import { InlineText } from "../InlineText";
import type { SettingsUndo } from "../settings/undo";
import type { useSettingsEditor } from "../settings/useSettingsEditor";
import { useToast } from "../Toast";
import { useFocusAfter } from "../useFocusAfter";
import { Section, Segmented, Stepper, WEEK_ORDER, WeekdayPicker, type SegmentedOption } from "../ui";

type UndoableSettings = ReturnType<typeof useSettingsEditor>["undoableSettings"];
type Carry = RehabProgram["carry"];
type Focus = () => HTMLElement | null;

const dayName = (date: ISODate) => `${weekdayName(date, true)} ${formatShortDate(date)}`;
const nameOf = (p: Pick<RehabProgram, "name">) => p.name.trim() || "Rehab";
const sessionsText = (n: number) => (n === 1 ? "1 session" : `${n} sessions`);
/** "Oct 19 – Nov 29"; a date of another year than `today` says its year. */
const datesText = (from: ISODate, to: ISODate, today: ISODate) =>
  `${formatShortDate(from, from.slice(0, 4) !== today.slice(0, 4))} – ${formatShortDate(to, to.slice(0, 4) !== today.slice(0, 4))}`;
/** The weeks a block spans, from its start to its last day ("of 6"). */
const spanWeeks = (p: RehabProgram) => Math.ceil((daysBetween(p.start, rehabLastDay(p)) + 1) / 7);
const daysKey = (days: ReadonlyArray<boolean>) => days.map((d) => (d ? 1 : 0)).join("");
const daysList = (days: ReadonlyArray<boolean>) =>
  WEEK_ORDER.filter((d) => days[d])
    .map((d) => WEEKDAY_SHORT[d])
    .join(", ");

/** A block's length as stored: its weeks and, when it was ended early, its last day. */
interface Span {
  weeks: number;
  end: ISODate | undefined;
}
const spanOf = (p: RehabProgram): Span => ({ weeks: p.weeks, end: p.end });
/** A span as one comparable value (an Undo checks it is still what the change left). */
const spanKey = (s: Span) => `${s.weeks}:${s.end ?? ""}`;
const parseSpan = (key: string): Span => {
  const [weeks, end] = key.split(":");
  return { weeks: Number(weeks), end: end || undefined };
};

/** The sessions as they are now (an Undo runs from a toast, maybe after the screen is gone). */
const liveSessions = (fallback: ReadonlyArray<Session>): ReadonlyArray<Session> => currentData()?.sessions ?? fallback;

/**
 * The block `id` with its stored length set (`weeks`, and `end` — absent: not ended early): the
 * stepper's −, and every Undo of a length change, "+ A week" or End today — `restoreRehabSpan`,
 * checked like any edit (overlap, 1–52 weeks, a logged session left outside it).
 */
function setSpan(settings: Settings, id: string, span: Span, sessions: ReadonlyArray<Session>): RehabEdit {
  return restoreRehabSpan(settings, id, span, liveSessions(sessions));
}

/** The block's set-up fields (a cancelled block's Undo starts it again with them). */
const fieldsOf = (p: RehabProgram): RehabFields => ({ name: p.name, start: p.start, weeks: p.weeks, days: [...p.days], carry: p.carry });

/**
 * A block put back as it was, after it was removed (an Undo of Cancel, or of End today on a block
 * with nothing logged): started for its first week, then given its span — so an early end it had
 * counts when checking it against the blocks set up since. Refused (why) when it is back already,
 * or another block has its days now.
 */
function restoreBlock(now: Settings, p: RehabProgram, sessions: ReadonlyArray<Session>): Settings | { refused: string } {
  if (rehabById(now, p.id)) return { refused: `${nameOf(p)} was changed again since.` };
  const back = startRehab(now, { ...fieldsOf(p), weeks: 1 }, p.id);
  if ("refused" in back) return back;
  const span = setSpan(back.settings, p.id, spanOf(p), sessions);
  return "refused" in span ? span : span.settings;
}

/** "Mon/Wed/Fri". */
const daysSlashed = (days: ReadonlyArray<boolean>) =>
  WEEK_ORDER.filter((d) => days[d])
    .map((d) => WEEKDAY_SHORT[d])
    .join("/");

/**
 * End today's Undo for today's session: the session as it is now with the rehab blocks End today
 * dropped from it put back where they were — only those, and only the ones it doesn't hold again
 * (as many as `MAX_BLOCKS` leaves room for). With no session that day any more (End today deleted
 * it, nothing else was in it), one holding only them. Null: nothing to put back.
 */
function withDroppedBack(now: Session | null, ended: Session, dropped: ReadonlyArray<{ at: number; block: Block }>): Session | null {
  const base = now ?? { ...ended, blocks: [] };
  const blocks = [...base.blocks];
  let added = 0;
  for (const { at, block } of dropped) {
    if (blocks.length >= MAX_BLOCKS || blocks.some((b) => b.id === block.id)) continue;
    blocks.splice(Math.min(at, blocks.length), 0, block);
    added++;
  }
  return added ? { ...base, blocks } : null;
}

/** Why an Undo can't be: what it would undo isn't there any more. */
const changedSince = (name: string) => ({ refused: `${name} was changed again since.` });

/**
 * An Undo whose `undo` says why it can't be (`{ refused }`): the toast then says "Can't undo:"
 * and that reason — the real one (an overlap, a logged session), not a guess. (`cantUndo` is read
 * when the Undo is declined, right after `undo` ran: a getter hands it the reason.)
 */
function undoSaying<T>(
  name: string,
  u: Omit<SettingsUndo<T>, "undo" | "cantUndo"> & { undo: (now: Settings, from: T) => Settings | { refused: string } },
): SettingsUndo<T> {
  let why = changedSince(name).refused;
  return {
    ...u,
    undo: (now, from) => {
      const r = u.undo(now, from);
      if ("refused" in r) {
        why = r.refused;
        return null;
      }
      return r;
    },
    get cantUndo() {
      return `Can't undo: ${why}`;
    },
  };
}

/** The block `id`'s card (`data-rehab-block`), as a selector. */
const blockSel = (id: string) => `[data-rehab-block="${id.replace(/["\\]/g, "\\$&")}"]`;
/** Where focus goes after an Undo of the block `id`: what `selector` matches in its card. */
const inBlock =
  (id: string, selector: string): Focus =>
  () =>
    document.querySelector<HTMLElement>(`${blockSel(id)} ${selector}`);

const CARRY: Array<[Carry, string]> = [
  ["last", "The last session"],
  ["weekday", "The same weekday"],
];
const CARRY_OPTIONS: Array<SegmentedOption<Carry>> = CARRY.map(([value, label]) => ({ value, label, data: { "data-carry": value } }));

const WEEKDAY_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/**
 * Each choice's one-line hint, said with the block's own days (one line at 320 px: the two share a
 * box, so a choice never moves what's under it). On Tue/Thu/Fri the last session reads "Thursday
 * starts from Tuesday’s session." and the same weekday "Tuesday starts from last Tuesday’s
 * session."; with one day the two are the same; with none, said without a day.
 */
export function carryNotes(days: ReadonlyArray<boolean>): Record<Carry, string> {
  const [first, second] = WEEK_ORDER.filter((d) => days[d]).map((d) => WEEKDAY_LONG[d]!);
  if (!first) return { last: "Each session starts from the one before it.", weekday: "Each session starts from the same day last week." };
  const weekday = `${first} starts from last ${first}’s session.`;
  return { last: second ? `${second} starts from ${first}’s session.` : weekday, weekday };
}

// ---------------------------------------------------------------------------
// Small parts
// ---------------------------------------------------------------------------

/** A heading inside the section ("Earlier rehab blocks"), in the section heading's voice. */
function SubHead({ children }: { children: ReactNode }) {
  return (
    <div className="mt-10 mb-2 flex items-center gap-3">
      <h3 className="label shrink-0">{children}</h3>
      <div className="rule min-w-4 flex-1" />
    </div>
  );
}

/** A row's label, in the card's voice (the weekday picker's label slot takes it too). */
const ROW_LABEL = "text-[0.9375rem] text-fg";

/** A label on the left, its control on the right: the control drops under it when both don't fit (zoomed in). */
function Row({ label, hint, children, labelId }: { label: ReactNode; hint?: ReactNode; children: ReactNode; labelId?: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2">
      <div className="min-w-0 shrink-0">
        <div id={labelId} className={ROW_LABEL}>
          {label}
        </div>
        {hint && <div className="mt-0.5 text-xs whitespace-nowrap text-mute">{hint}</div>}
      </div>
      <div className="ml-auto max-w-full">{children}</div>
    </div>
  );
}

/** The block's days: the shared weekday picker, labelled "Days" in the card's voice. */
function DaysRow(props: Omit<Parameters<typeof WeekdayPicker>[0], "label">) {
  return <WeekdayPicker label={<span className={ROW_LABEL}>Days</span>} data-rehab-days="" {...props} />;
}

/** − 6 weeks + : a length in weeks. */
function WeeksStepper({
  weeks,
  min,
  label,
  describedBy,
  onChange,
}: {
  weeks: number;
  min: number;
  label: string;
  describedBy?: string;
  onChange: (weeks: number) => void;
}) {
  return (
    <Stepper
      value={weeks}
      min={min}
      max={52}
      label={label}
      describedBy={describedBy}
      format={(v) => (
        <>
          {v} <span className="text-sm text-fg-2">{v === 1 ? "week" : "weeks"}</span>
        </>
      )}
      onChange={(v) => v !== weeks && onChange(v)}
    />
  );
}

/** "The last session / The same weekday", and a one-line hint of what the choice means with these `days` (both share one box: a tap never moves what's below). */
function CarryChoice({
  label,
  value,
  days,
  onChange,
}: {
  label: string;
  value: Carry;
  days: ReadonlyArray<boolean>;
  onChange: (v: Carry) => void;
}) {
  const noteId = useId();
  const notes = carryNotes(days);
  return (
    <div className="pt-3">
      <div className="text-[0.9375rem] text-fg">Each session starts from</div>
      <div className="mt-2.5">
        <Segmented label={label} options={CARRY_OPTIONS} value={value} onChange={onChange} wide describedBy={noteId} />
      </div>
      <p id={noteId} className="mt-2 grid text-xs text-mute">
        {CARRY.map(([v]) => (
          <span key={v} className={clsx("[grid-area:1/1]", value !== v && "invisible")} aria-hidden={value !== v || undefined}>
            {notes[v]}
          </span>
        ))}
      </p>
    </div>
  );
}

/** The block's weeks as segments: the weeks gone lit, this one filling, a tick at today. The status line says it in words. */
function WeekRail({ p, today }: { p: RehabProgram; today: ISODate }) {
  const weeks = spanWeeks(p);
  const days = daysBetween(p.start, rehabLastDay(p)) + 1;
  const elapsed = Math.min(days, Math.max(0, daysBetween(p.start, today)));
  const current = rehabWeek(p, today);
  // Every week's name while they fit; past eight, the first, this one and the last.
  const named = (i: number) => weeks <= 8 || i === 0 || i === weeks - 1 || i + 1 === current;
  return (
    <div aria-hidden className="mt-3" data-rehab-rail="">
      <div className="relative flex h-1 gap-0.5">
        {Array.from({ length: weeks }, (_, i) => {
          const from = i * 7;
          const fill = Math.min(1, Math.max(0, (elapsed - from) / Math.min(7, days - from)));
          return (
            <span key={i} className="relative h-1 flex-1 overflow-hidden rounded-sm bg-[var(--track)]">
              {fill > 0 && <span className="glow-line absolute inset-y-0 left-0 rounded-sm" style={{ width: `${fill * 100}%` }} />}
            </span>
          );
        })}
        {current !== null && (
          <span
            className="absolute -top-1.5 h-4 w-0.5 rounded-sm bg-fg"
            style={{ left: `clamp(0px, calc(${(elapsed / days) * 100}% - 1px), calc(100% - 2px))` }}
          />
        )}
      </div>
      <div className="mt-2.5 flex gap-0.5">
        {Array.from({ length: weeks }, (_, i) => (
          <span
            key={i}
            className={clsx("text-2xs min-w-0 flex-1 font-mono whitespace-nowrap", i + 1 === current ? "text-fg-2" : "text-mute")}
          >
            {named(i) ? `W${i + 1}` : ""}
          </span>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// A block in force or scheduled
// ---------------------------------------------------------------------------

/** What a − that can't shorten a block in force any further says. */
const EARLIEST_END = "Ends this week at the earliest — End today stops it now.";
/** "+ A week" refused: "Can't add a week: Hip rehab starts Nov 30." */
const cantExtend = (why: string) => `Can't add a week: ${why}`;

/** An edit through rehab.ts: the new settings, or why it can't be made. */
type Edit = (now: Settings) => { settings: Settings } | { refused: string };

interface BlockContext {
  /**
   * An edit with an Undo toast, worked out on the settings as they are now; a refusal is said in a
   * warning toast and saves nothing. False when nothing was saved.
   */
  run: <T>(edit: Edit, undo: SettingsUndo<T>) => boolean;
  today: ISODate;
  sessions: ReadonlyArray<Session>;
  settings: Settings;
  /** Focus after the block left the list (ended, cancelled): the section's own action. */
  focusAway: () => void;
}

function BlockCard({ p, ctx, heading }: { p: RehabProgram; ctx: BlockContext; heading?: string }) {
  const { run, today, sessions, settings, focusAway } = ctx;
  const toast = useToast();
  const focusAfter = useFocusAfter();
  const saveSession = useSaveSession();
  const deleteSession = useDeleteSession();
  const name = nameOf(p);
  const id = p.id;
  const last = rehabLastDay(p);
  const weeks = spanWeeks(p);
  const week = rehabWeek(p, today);
  const started = p.start <= today;
  const planned = rehabPlannedDates(p).length;
  const logged = rehabSessions(p, sessions).length;
  const extend = extendRehab(settings, id, 1);
  const previewId = useId();
  const startId = useId();
  const dateField = useRef<HTMLInputElement>(null);

  /**
   * One field of this block set to `after`, with its Undo: back to `from` (the first `before` of
   * the folded changes) only while the field still reads `after` — and only if rehab.ts lets it
   * (else the toast says why).
   */
  const editField = <T,>(
    key: string,
    read: (q: RehabProgram) => T,
    before: T,
    after: T,
    set: (now: Settings, to: T) => RehabEdit,
    message: string | ((from: T) => string),
    focus: Focus,
  ) =>
    run<T>(
      (now) => set(now, after),
      undoSaying(name, {
        fold: { key: `rehab-${key}-${id}`, before, after },
        message,
        undo: (now, from) => {
          const q = rehabById(now, id);
          if (!q || read(q) !== after) return changedSince(name);
          const r = set(now, from);
          return "refused" in r ? r : r.settings;
        },
        focus,
      }),
    );

  /** The length set to `to` (one toast for the stepper and "+ A week", however many taps). */
  const setLength = (to: Span, focus: Focus) =>
    editField<string>(
      "length",
      (q) => spanKey(spanOf(q)),
      spanKey(spanOf(p)),
      spanKey(to),
      (now, key) => setSpan(now, id, parseSpan(key), sessions),
      `${name} ends ${dayName(rehabLastDay({ ...p, ...to }))}`,
      focus,
    );
  /** "+ A week" (and the stepper's +): what `extendRehab` makes of it, saved as a length change. */
  const addWeek = (focus: Focus) => {
    if ("refused" in extend) return run(() => ({ refused: cantExtend(extend.refused) }), { message: "", undo: () => null });
    return setLength(spanOf(extend.program), focus);
  };
  // The − never ends it before this week is out: ending it is End today — which a − tapped there says.
  const minWeeks = Math.max(1, week ?? 1);
  const shorter = (to: number) => {
    if (to < minWeeks) {
      toast.show({ message: EARLIEST_END });
      return;
    }
    const natural = addDays(p.start, to * 7 - 1);
    setLength(
      { weeks: to, end: p.end !== undefined && p.end < natural ? p.end : undefined },
      inBlock(id, `[data-rehab-length] button[aria-label^="Decrease"]`),
    );
  };

  /**
   * A change of the block that can change today's session too (End today, Cancel): worked out on
   * the block and the sessions as they are when tapped (`edit` gets the block as settings hold it
   * then); today's session as `edit` says (`today`: what to save, null to delete it) is saved
   * through the session outbox like any session edit. Its Undo puts back the block (`undo`, given
   * the block as it was) and — only once that can be — on today's session as it is then, only the
   * blocks it dropped. Declined, it says why.
   */
  const changeWithToday = <R extends { settings: Settings; today?: Session | null }>(
    edit: (now: Settings, before: RehabProgram, all: ReadonlyArray<Session>) => R | { refused: string },
    u: {
      message: (r: R) => string;
      undo: (now: Settings, before: RehabProgram, r: R) => Settings | { refused: string };
      focus: Focus;
    },
  ): R | null => {
    const date = today;
    const done: {
      r: R | null;
      before: RehabProgram | null;
      /** Today's session when the change touches it: as it was, what to save (null: delete it), the blocks it dropped and where they were. */
      session: { was: Session; next: Session | null; dropped: Array<{ at: number; block: Block }> } | null;
    } = { r: null, before: null, session: null };
    const saved = run<undefined>(
      (now) => {
        const before = rehabById(now, id);
        if (!before) return { refused: "That rehab block is gone." };
        const all = liveSessions(sessions);
        const r = edit(now, before, all);
        if ("refused" in r) return r;
        done.r = r;
        done.before = before;
        const was = all.findLast((x) => x.date === date);
        if (r.today !== undefined && was) {
          const kept = new Set((r.today?.blocks ?? []).map((b) => b.id));
          const dropped = was.blocks.flatMap((block, at) => (kept.has(block.id) ? [] : [{ at, block }]));
          done.session = { was, next: r.today, dropped };
        }
        return r;
      },
      undoSaying(name, {
        message: () => u.message(done.r!),
        undo: (now) => {
          const back = u.undo(now, done.before!, done.r!);
          const x = done.session;
          if (!("refused" in back) && x) {
            const restored = withDroppedBack(liveSessions(sessions).findLast((y) => y.date === date) ?? null, x.was, x.dropped);
            if (restored) saveSession(restored);
          }
          return back;
        },
        focus: u.focus,
      }),
    );
    if (!saved) return null;
    if (done.session) {
      if (done.session.next) saveSession(done.session.next);
      else deleteSession(date);
    }
    return done.r;
  };

  /**
   * End today: its last day is today with rehab of it logged today, else yesterday; today's
   * session loses its unlogged rehab blocks of it (`endRehab`). A block with nothing logged in it at
   * all is removed instead, as Cancel does (no block of no sessions is left in the history). Its
   * Undo puts back the block as it was when tapped.
   */
  const endToday = () => {
    const r = changeWithToday<{ settings: Settings; today?: Session | null; lastDay: ISODate | null }>(
      (now, before, all) => {
        if (rehabSessions(before, all).length) return endRehab(now, id, today, all);
        const c = cancelRehab(now, id, all, today);
        return "refused" in c ? c : { ...c, lastDay: null };
      },
      {
        message: (r) =>
          r.lastDay === null
            ? `${name} removed: nothing was logged in it`
            : r.lastDay === today
              ? `${name} ends today`
              : `${name} ended: its last day was yesterday`,
        undo: (now, before, r) => {
          const q = rehabById(now, id);
          if (!q) return r.lastDay === null ? restoreBlock(now, before, sessions) : changedSince(name);
          if (r.lastDay === null || q.end !== r.lastDay) return changedSince(name);
          const back = setSpan(now, id, spanOf(before), sessions);
          return "refused" in back ? back : back.settings;
        },
        focus: inBlock(id, `[data-rehab-control="end"]`),
      },
    );
    if (!r) return;
    // Ended before today (or removed): its card goes.
    if (r.lastDay !== today) focusAway();
    // Today is its last day: the card stays, without End today — focus goes to "+ A week", else (it can't add one) the card.
    else
      focusAfter(() => {
        const extend = inBlock(id, `[data-rehab-control="extend"]`)();
        return extend && !(extend as HTMLButtonElement).disabled ? extend : document.querySelector<HTMLElement>(blockSel(id));
      });
  };

  /** Cancel (nothing logged in it): the block goes, and its draft in today's session with it (`cancelRehab`). */
  const cancel = () => {
    const r = changeWithToday((now, _before, all) => cancelRehab(now, id, all, today), {
      message: () => `${name} cancelled`,
      undo: (now, before) => restoreBlock(now, before, sessions),
      focus: inBlock(id, `[data-rehab-control="cancel"]`),
    });
    if (r) focusAway();
  };

  return (
    <div data-rehab-block={id} tabIndex={-1} className="outline-none">
      {heading && <SubHead>{heading}</SubHead>}
      <InlineText
        ariaLabel="Rehab block name"
        value={p.name}
        maxLength={60}
        required
        requiredMessage="Name the rehab block."
        onCommit={(to) =>
          editField<string>(
            "name",
            (q) => q.name,
            p.name,
            to,
            (now, v) => editRehab(now, id, { name: v }, liveSessions(sessions)),
            (from) => `Renamed ${from.trim() || "Rehab"} to ${to}`,
            inBlock(id, `input[aria-label="Rehab block name"]`),
          )
        }
        className="w-full"
        inputClassName="text-2xl font-light tracking-tight"
      />
      {/* Two lines, each short enough never to wrap at 320 px: an edit never moves the controls under them. */}
      <div className="mt-2 text-sm text-mute" data-rehab-status="">
        <p>
          <span className="text-fg-2">
            {week !== null ? `Week ${week} of ${weeks}` : `Starts ${daysBetween(today, p.start) === 1 ? "tomorrow" : dayName(p.start)}`}
          </span>{" "}
          · {datesText(p.start, last, today)}
        </p>
        <p>{started ? `${logged} of ${planned} sessions logged` : `${sessionsText(planned)} planned`}</p>
      </div>
      <WeekRail p={p} today={today} />

      <div className="mt-4">
        <DaysRow
          name={`${name} days`}
          value={p.days}
          onChange={(days) =>
            editField<string>(
              "days",
              (q) => daysKey(q.days),
              daysKey(p.days),
              daysKey(days),
              (now, key) => editRehab(now, id, { days: [...key].map((c) => c === "1") }, liveSessions(sessions)),
              `${name} days: ${daysList(days) || "none"}`,
              inBlock(id, "[data-rehab-days] button"),
            )
          }
        />
        <Row label="Length" hint={`Ends ${formatShortDate(last)}`}>
          <div data-rehab-length="">
            <WeeksStepper
              weeks={weeks}
              // Not `minWeeks`: once started, a − there still answers, saying why it can't (`shorter`).
              min={started ? 0 : 1}
              label={`${name} length`}
              onChange={(to) => (to > weeks ? addWeek(inBlock(id, `[data-rehab-length] button[aria-label^="Increase"]`)) : shorter(to))}
            />
          </div>
        </Row>
        <Row label={started ? "Started" : "Starts"} labelId={startId}>
          <input
            ref={dateField}
            type="date"
            aria-labelledby={startId}
            value={p.start}
            onChange={(e) => {
              const to = e.target.value;
              if (!isISODate(to) || to === p.start) return;
              // A start that would put it all in the past would take the card from under the finger.
              if (started && rehabLastDay({ ...p, start: to }) < today) {
                toast.show({ message: `That would end ${name} before today: End today ends it.`, tone: "warn" });
                return;
              }
              editField<ISODate>(
                "start",
                (q) => q.start,
                p.start,
                to,
                (now, v) => editRehab(now, id, { start: v }, liveSessions(sessions)),
                `${name} starts ${dayName(to)}`,
                () => dateField.current,
              );
            }}
            className="field num box-field rounded-xl bg-white/[0.05] px-3 py-2 text-base [color-scheme:dark]"
          />
        </Row>
        <CarryChoice
          label={`${name}: each session starts from`}
          value={p.carry}
          days={p.days}
          onChange={(carry) =>
            editField<Carry>(
              "carry",
              (q) => q.carry,
              p.carry,
              carry,
              (now, v) => editRehab(now, id, { carry: v }, liveSessions(sessions)),
              `${name}: each session starts from ${carry === "last" ? "the last session" : "the same weekday"}`,
              inBlock(id, `[data-carry][aria-pressed="true"]`),
            )
          }
        />
      </div>

      <div className="mt-6 flex flex-wrap gap-2">
        <button
          type="button"
          className="btn-ghost"
          data-rehab-control="extend"
          aria-describedby={previewId}
          disabled={"refused" in extend}
          onClick={() => addWeek(inBlock(id, `[data-rehab-control="extend"]`))}
        >
          <Plus size={14} aria-hidden /> A week
        </button>
        {started && p.end !== today && (
          <button type="button" className="btn-ghost" data-rehab-control="end" onClick={endToday}>
            End today
          </button>
        )}
        {logged === 0 && (
          <button type="button" className="btn-ghost" data-rehab-control="cancel" onClick={cancel}>
            Cancel it
          </button>
        )}
      </div>
      <p id={previewId} className="mt-2 text-xs text-mute" data-rehab-preview="">
        {"refused" in extend
          ? cantExtend(extend.refused)
          : `“+ A week” ends it ${dayName(extend.lastDay)} instead of ${formatShortDate(extend.was)}.`}
      </p>
    </div>
  );
}

/**
 * A block scheduled after the one in force, folded to one row — "Hip rehab · from Mon Nov 30 ·
 * 4 wks · Tue/Thu ›" — that opens into its card on a tap (view state: nothing folds by itself).
 */
function NextBlockRow({ p, onOpen }: { p: RehabProgram; onOpen: () => void }) {
  const weeks = spanWeeks(p);
  return (
    <div data-rehab-block={p.id} data-rehab-folded="">
      <SubHead>Next rehab block</SubHead>
      <button type="button" aria-expanded={false} onClick={onOpen} className="tap flex min-h-11 w-full items-center gap-3 py-2 text-left">
        <span className="min-w-0 flex-1 text-[0.9375rem] text-fg">
          {nameOf(p)}
          {/* Each part keeps together: a narrow phone breaks the line between them, never inside one. */}
          {[`from ${dayName(p.start)}`, `${weeks} ${weeks === 1 ? "wk" : "wks"}`, daysSlashed(p.days)].map((part) => (
            <span key={part} className="text-mute">
              {" "}
              · <span className="whitespace-nowrap">{part}</span>
            </span>
          ))}
        </span>
        <ChevronRight size={14} className="shrink-0 text-mute" aria-hidden />
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// A new block
// ---------------------------------------------------------------------------

/**
 * What a first block is set up with until changed — a knee protocol (SPEC §6.8): only the form's
 * starting values, every one of them the person's to change. Once there is a block, a new one
 * starts with the latest one's days, length and carry, and no name.
 */
const FIRST_NAME = "Knee rehab";
/** A later block's name field suggests one (a placeholder, not a value) that no block has yet. */
const LATER_NAMES = ["Hip rehab", "Shoulder rehab", "Back rehab", "Ankle rehab"];
const namePlaceholder = (blocks: ReadonlyArray<RehabProgram>) => {
  const taken = new Set(blocks.map((p) => p.name.trim().toLowerCase()));
  return LATER_NAMES.find((n) => !taken.has(n.toLowerCase())) ?? LATER_NAMES[0]!;
};
const FIRST_DAYS = [false, true, false, true, false, true, false];
const FIRST_WEEKS = 6;

/** Why a new block can't be started (a sentence), and the field to fix it in ("name": none typed). */
type Refusal = { refused: string; field?: RehabField | "name" };
type FaultField = NonNullable<Refusal["field"]>;

/**
 * Why Start it was refused, right under the field at fault and announced as it appears. It hangs
 * from the bottom of the field's row without taking room (`lift` pulls it up through the row's own
 * bottom padding, to just under the field): nothing under it moves — not the Start it just tapped.
 */
function Reason({ id, children, lift }: { id: string; children: string; lift: string }) {
  return (
    <p
      id={id}
      role="alert"
      data-rehab-reason=""
      className={clsx("pointer-events-none absolute inset-x-0 top-full text-caption leading-tight text-warn", lift)}
    >
      {children}
    </p>
  );
}

/**
 * Setting up a rehab block: nothing is saved until "Start it". Until a start is picked, it starts
 * where `nextRehabStart` says — and follows the days as they are changed.
 *
 * A refusal is said under the field at fault, which it marks invalid and describes (one of no field
 * under the buttons), and the page brings that field and its reason into view. Focus goes to the
 * field only when that is a button (a day; the length's −): for the name and the start it stays on
 * Start it. On iOS, focusing a text or date field opens the keyboard or the date wheel, which would
 * cover the reason under it. The reason is announced instead (it describes Start it too), and a tap
 * on the field edits it.
 */
function NewBlockForm({
  settings,
  today,
  like,
  heading,
  onStart,
  onClose,
}: {
  settings: Settings;
  today: ISODate;
  /** The latest block: a new one starts with its days, length and carry. */
  like: RehabProgram | null;
  /** Its own heading, under others' blocks (with none, the section's heading says it all). */
  heading: boolean;
  /** Saves it; why it can't be, or null. */
  onStart: (fields: RehabFields) => Refusal | null;
  onClose: () => void;
}) {
  const [name, setName] = useState(like ? "" : FIRST_NAME);
  const [days, setDays] = useState<boolean[]>(like ? [...like.days] : FIRST_DAYS);
  const [weeks, setWeeks] = useState(like?.weeks ?? FIRST_WEEKS);
  const [picked, setStart] = useState<ISODate | null>(null);
  const start = picked ?? nextRehabStart(settings, today, days);
  const [carry, setCarry] = useState<Carry>(like?.carry ?? "last");
  /** The refusal said now; `n` counts the taps, so the same reason said again is announced again. */
  const [refused, setRefused] = useState<(Refusal & { n: number }) | null>(null);
  const nameId = useId();
  const startId = useId();
  const errorId = useId();
  const daysGroup = useRef<HTMLDivElement>(null);
  const lengthRow = useRef<HTMLDivElement>(null);
  /** Each field's row: what a refusal of it brings into view, with the reason hung under it. */
  const nameRow = useRef<HTMLDivElement>(null);
  const daysRow = useRef<HTMLDivElement>(null);
  const weeksRow = useRef<HTMLDivElement>(null);
  const startRow = useRef<HTMLDivElement>(null);
  const rows: Record<FaultField, typeof nameRow> = { name: nameRow, days: daysRow, weeks: weeksRow, start: startRow };
  /** The field a refusal is about: marked, and described by it. */
  const at = (field: FaultField) => (refused?.field === field ? { "aria-invalid": true, "aria-describedby": errorId } : {});
  /** The reason under the field at fault (mounted afresh per tap, so it is announced each time). */
  const reason = (field: FaultField, lift: string) =>
    refused?.field === field && (
      <Reason key={refused.n} id={errorId} lift={lift}>
        {refused.refused}
      </Reason>
    );
  useLayoutEffect(() => {
    const field = refused?.field;
    if (!field) return;
    // A button at fault takes focus (no keyboard opens for one): the first day; the −, which shortens it to fit (at
    // one week, only another start can: Start it keeps focus).
    const less = lengthRow.current?.querySelector<HTMLButtonElement>('button[aria-label^="Decrease"]');
    const target =
      field === "days" ? daysGroup.current?.querySelector("button") : field === "weeks" && less && !less.disabled ? less : null;
    target?.focus({ preventScroll: true });
    // The field, then its reason, into view: after a tap on Start it the field can be above the screen.
    rows[field].current?.scrollIntoView?.({ block: "nearest" });
    document.getElementById(errorId)?.scrollIntoView?.({ block: "nearest" });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per refusal
  }, [refused]);
  const submit = () => {
    const r: Refusal | null = name.trim()
      ? onStart({ name, start, weeks, days, carry })
      : { refused: "Name the rehab block.", field: "name" };
    setRefused(r && { ...r, n: (refused?.n ?? 0) + 1 });
  };
  return (
    <div data-rehab-new="">
      {heading && <SubHead>New rehab block</SubHead>}
      {/* Each reason starts 2px under its field: lifted through the row's bottom padding (and a day's tap margin). */}
      <div ref={nameRow} className="relative py-2">
        <label htmlFor={nameId} className={ROW_LABEL}>
          Name
        </label>
        <input
          id={nameId}
          value={name}
          maxLength={60}
          autoComplete="off"
          enterKeyHint="done"
          placeholder={like ? namePlaceholder(rehabPrograms(settings)) : undefined}
          onChange={(e) => setName(e.target.value)}
          {...at("name")}
          className="field mt-1 w-full py-2 text-base"
        />
        {reason("name", "-mt-1.5")}
      </div>
      <div ref={daysRow} className="relative">
        <DaysRow
          name="New rehab block days"
          value={days}
          onChange={setDays}
          groupRef={daysGroup}
          describedBy={refused?.field === "days" ? errorId : undefined}
        />
        {reason("days", "-mt-3")}
      </div>
      <div ref={weeksRow} className="relative">
        <Row label="Length" hint={`Ends ${formatShortDate(addDays(start, weeks * 7 - 1))}`}>
          <div ref={lengthRow}>
            <WeeksStepper
              weeks={weeks}
              min={1}
              label="New rehab block length"
              describedBy={refused?.field === "weeks" ? errorId : undefined}
              onChange={setWeeks}
            />
          </div>
        </Row>
        {reason("weeks", "-mt-1.5")}
      </div>
      {/* Room kept for its reason, always: an overlap's ("Knee rehab runs until Jan 10: end it or start this one
          after.") takes two lines at 320 px, more than the gap above the carry choice. */}
      <div ref={startRow} className="relative mb-4">
        <Row label="Starts" labelId={startId}>
          <input
            type="date"
            aria-labelledby={startId}
            value={start}
            onChange={(e) => isISODate(e.target.value) && setStart(e.target.value)}
            {...at("start")}
            className="field num box-field rounded-xl bg-white/[0.05] px-3 py-2 text-base [color-scheme:dark]"
          />
        </Row>
        {reason("start", "-mt-1.5")}
      </div>
      <CarryChoice label="New rehab block: each session starts from" value={carry} days={days} onChange={setCarry} />
      <div className="mt-6 flex flex-wrap gap-2">
        <button type="button" className="btn-primary" aria-describedby={refused ? errorId : undefined} onClick={submit}>
          Start it
        </button>
        <button type="button" className="btn-ghost" onClick={onClose}>
          Cancel
        </button>
      </div>
      {/* A refusal of no one field: under the buttons, after a tap (it never moves a field being typed in). */}
      {refused && !refused.field && (
        <p key={refused.n} id={errorId} role="alert" className="mt-2 text-sm text-warn">
          {refused.refused}
        </p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// The section
// ---------------------------------------------------------------------------

export function RehabBlockSection({
  id,
  settings,
  sessions,
  today,
  undoableSettings,
}: {
  id?: string;
  settings: Settings;
  sessions: ReadonlyArray<Session>;
  today: ISODate;
  undoableSettings: UndoableSettings;
}) {
  const toast = useToast();
  const focusAfter = useFocusAfter();
  const [adding, setAdding] = useState(false);
  const newButton = useRef<HTMLButtonElement>(null);
  const lineId = useId();
  const all = rehabPrograms(settings);
  // In force today, then any scheduled after it; the rest is history, newest first.
  const ahead = all.filter((p) => rehabLastDay(p) >= today);
  const earlier = all.filter((p) => rehabLastDay(p) < today).reverse();
  const inForce = ahead.find((p) => rehabInForce(p, today)) ?? null;
  const latest = all.at(-1) ?? null;
  // A new block: on the first of its days that no block holds (rehab.ts), after the block it follows.
  const newDays = latest?.days ?? FIRST_DAYS;
  const newStart = nextRehabStart(settings, today, newDays);
  const follows =
    ahead
      .filter((p) => rehabLastDay(p) < newStart)
      .sort((a, b) => (rehabLastDay(a) < rehabLastDay(b) ? -1 : 1))
      .at(-1) ?? null;
  // Where it could start if the block it follows — the one in force — were ended today (End today: its last day is
  // today with rehab of it logged today, else yesterday). Not once it ends today: End today is gone from its card.
  const ended = follows && follows.id === inForce?.id && follows.end !== today ? endRehab(settings, follows.id, today, sessions) : null;
  const ifEnded = ended && !("refused" in ended) ? nextRehabStart(ended.settings, today, newDays) : null;
  const loggedToday = !!inForce && rehabSessions(inForce, sessions).some((x) => x.date === today);
  const any = all.length > 0;
  // Blocks scheduled after the one in force show as one row until opened (view state).
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => new Set());
  const open = (blockId: string) => setOpened((o) => new Set([...o, blockId]));

  const run: BlockContext["run"] = (edit, u) => {
    let refused: string | null = null;
    const saved = undoableSettings((now) => {
      const r = edit(now);
      if ("refused" in r) {
        refused = r.refused;
        return null;
      }
      return r.settings;
    }, u);
    if (!saved && refused) toast.show({ message: refused, tone: "warn" });
    return saved;
  };
  const ctx: BlockContext = { run, today, sessions, settings, focusAway: () => focusAfter(() => newButton.current) };

  const startNew = (fields: RehabFields): Refusal | null => {
    const blockId = newId();
    const set = { ...fields, name: fields.name.trim() };
    let refused: Refusal | null = null;
    const saved = undoableSettings(
      (now) => {
        const r = startRehab(now, set, blockId);
        if ("refused" in r) {
          refused = r;
          return null;
        }
        return r.settings;
      },
      {
        message: `${set.name} set up from ${dayName(set.start)}`,
        // Only while it is still exactly as it was set up, with nothing logged under it.
        undo: (now) => {
          const p = rehabById(now, blockId);
          if (!p || p.end !== undefined || JSON.stringify(fieldsOf(p)) !== JSON.stringify(set)) return null;
          const r = cancelRehab(now, blockId, liveSessions(sessions));
          return "refused" in r ? null : r.settings;
        },
        cantUndo: `Can't undo: ${set.name} was changed or logged since.`,
        focus: () => newButton.current,
      },
    );
    if (!saved) return refused ?? { refused: "Couldn't set it up." };
    setAdding(false);
    open(blockId);
    focusAfter(() => document.querySelector<HTMLElement>(blockSel(blockId)));
    return null;
  };

  const when = (d: ISODate) => (d === today ? "today" : d === addDays(today, 1) ? "tomorrow" : dayName(d));
  const newLine = follows
    ? `Starts ${dayName(newStart)}, ${addDays(rehabLastDay(follows), 1) === newStart ? "the day after" : "after"} ${nameOf(follows)} ends${
        ifEnded && ifEnded < newStart ? ` — or ${when(ifEnded)}, if you end it ${loggedToday ? "today" : "first"}` : ""
      }.`
    : `Starts ${when(newStart)}.`;

  return (
    <Section label="Rehab" id={id}>
      <div data-rehab-section="">
        {ahead.length === 0 && !adding && (
          <div data-rehab-empty="">
            <p className="text-2xl leading-tight font-light tracking-tight">{any ? "No rehab block now" : "No rehab block yet"}</p>
            <p className="mt-1.5 text-sm text-mute">
              A rehab block is a protocol on its own timeline — say knee rehab on Monday, Wednesday and Friday for six weeks. Train adds its
              section on those days, and the lifting plan never moves it.
            </p>
          </div>
        )}
        {ahead.map((p, i) =>
          i > 0 && !rehabInForce(p, today) && !opened.has(p.id) ? (
            <NextBlockRow
              key={p.id}
              p={p}
              onOpen={() => {
                open(p.id);
                focusAfter(() => document.querySelector<HTMLElement>(blockSel(p.id)));
              }}
            />
          ) : (
            <BlockCard key={p.id} p={p} ctx={ctx} heading={i > 0 ? "Next rehab block" : undefined} />
          ),
        )}

        {earlier.length > 0 && (
          <div data-rehab-history="">
            <SubHead>Earlier rehab blocks</SubHead>
            <ul>
              {earlier.map((p) => (
                <li key={p.id} className="flex min-h-11 flex-wrap items-baseline justify-between gap-x-4 py-1.5">
                  <span className="min-w-0 text-[0.9375rem] text-fg">{nameOf(p)}</span>
                  <span className="num ml-auto text-xs text-mute">
                    {datesText(p.start, rehabLastDay(p), today)} · {sessionsText(rehabSessions(p, sessions).length)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {adding ? (
          <NewBlockForm
            settings={settings}
            today={today}
            like={latest}
            heading={any}
            onStart={startNew}
            onClose={() => {
              setAdding(false);
              focusAfter(() => newButton.current);
            }}
          />
        ) : (
          <div className={any ? "mt-8" : "mt-5"}>
            <button ref={newButton} type="button" className="btn-ghost" aria-describedby={lineId} onClick={() => setAdding(true)}>
              <Plus size={14} aria-hidden /> {any ? "New rehab block" : "Set up a rehab block"}
            </button>
            <p id={lineId} className="mt-2 text-xs text-mute">
              {newLine}
            </p>
          </div>
        )}
      </div>
    </Section>
  );
}
