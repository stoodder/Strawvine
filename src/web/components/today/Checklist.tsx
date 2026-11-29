import clsx from "clsx";
import { AnimatePresence, motion } from "motion/react";
import { Fragment, useId, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { weekdayName } from "../../../shared/dates";
import type { ChecklistItem } from "../../../shared/gamify";
import type { DayLog, DayLogPatch } from "../../../shared/schemas";
import { substanceSummary } from "../../../shared/substances";
import { DEFAULT_ZONE2_MACHINE, shownZone2Machine, zone2Activity, type LastZone2Machine } from "../../../shared/zone2";
import { compactSteps, fmt, minutesToHM } from "../../lib/format";
import { Bar, CheckDot } from "../ui";
import { useHeldWhile } from "../useHeldWhileTyping";
import { FuelEditor, MorningEditor, StepsEditor } from "./editors";
import { SavedTick, type SavedFlash } from "./saved";

export interface LiftSummary {
  /** Where the row leads: the day's Strength on Train (`/train#strength`). */
  href: string;
  label: string | undefined;
  primaryName: string | null | undefined;
  setsDone: number;
  setsTotal: number;
  /** The session was planned for another day and moved to this one ("Do this session today"). */
  plannedFor?: string | null;
  /** The session is finished. */
  completed?: boolean;
  /** The main lift was skipped. */
  mainSkipped?: boolean;
  /**
   * This day's plan was moved to that date (done there when `completed`); the sets shown are
   * that session's.
   */
  elsewhere?: string | null;
  /** The day the checklist is for (a moved session reads "done today" when it's today). */
  date?: string;
  today?: string;
}

const NO_LAST_MACHINE: LastZone2Machine = { machine: DEFAULT_ZONE2_MACHINE, from: null };

/** The rows logged on Train that can be Not today (`metconSkipped` / `zone2Skipped`). */
export type NotTodayKey = "metcon" | "zone2";

/** The rows logged on Train, by item: where each leads on the day's Train page (SPEC §3, §6.7). */
const ON_TRAIN = { lift: "strength", metcon: "metcon", zone2: "zone2" } as const;

/**
 * "Close the day": one row per checklist item. Render it with `key={date}` so the expanded
 * editor (and every field in it) belongs to exactly one day.
 *
 * Row anatomy — the morning check-in, nutrition and steps are done by entering their value: the
 * row (and its dot, which is status) opens its editor. The lift, metcon and Zone 2 are logged on
 * Train, the one place each is edited: their row is a link to its section there (`/train#metcon`,
 * `/train/2026-11-02#zone2` on a past day), its dot status, its lines the day's summary. A Metcon
 * or Zone 2 marked Not today on Train says so ("Not today", in words for a screen reader too) and
 * stays open: a skip closes nothing (SPEC §3, §7).
 */
export function DayChecklist({
  items,
  day,
  patch,
  stepTarget,
  lift,
  trainPath = "/train",
  zone2Last = NO_LAST_MACHINE,
  notToday = [],
  holding = false,
  saved,
}: {
  items: ChecklistItem[];
  day: DayLog;
  patch: (p: DayLogPatch) => void;
  stepTarget: number;
  lift: LiftSummary;
  /** The day on Train (`/train`, `/train/2026-11-02`): the metcon and Zone 2 rows lead to their sections there. */
  trainPath?: string;
  /** `zone2MachineFor(date, days)`: the last Zone 2 machine used (absent: none used before), for the row's activity. */
  zone2Last?: LastZone2Machine;
  /**
   * The rows whose section is Not today, as the day's sections read it (`daySections`: skipped, nothing logged — data
   * wins). Such a row says "Not today" and is still open.
   */
  notToday?: ReadonlyArray<NotTodayKey>;
  /**
   * A field is being typed in (`useTyping`): no row gains or loses a line meanwhile — its note
   * line, the steps bar — so that a value saved as its field is left can't move the field moved to.
   * Only whether those lines are there waits; what every row says is always the day as it is.
   */
  holding?: boolean;
  /** Shows a brief "saved" on the row whose edit the server just acknowledged. */
  saved?: SavedFlash;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const toggle = (k: string) => setOpen((o) => (o === k ? null : k));
  // The day's machine, else the one its first Zone 2 value will be saved with (the day's save fills it in).
  const zone2Machine = shownZone2Machine(day, zone2Last);
  const skipped = (item: ChecklistItem) => !item.done && (notToday as ReadonlyArray<string>).includes(item.key);
  const summaries = new Map(
    items.map((item) => [item.key, skipped(item) ? NOT_TODAY : summaryFor(item, day, stepTarget, lift, zone2Machine)]),
  );
  // The lines each row has now, and — while typing — the lines it had when typing began.
  const now = new Map(items.map((item) => [item.key, rowLines(item, summaries.get(item.key)!)]));
  const lines = useHeldWhile(now, holding);

  return (
    <div className="-mx-1">
      <span role="status" className="sr-only">
        {saved?.shown ? "Saved" : ""}
      </span>
      {items.map((item) => {
        const summary = summaries.get(item.key)!;
        // A row that wasn't there when typing began (it arrived meanwhile) shows as it is.
        const has = lines.get(item.key) ?? now.get(item.key)!;
        if (item.key === "lift" || item.key === "metcon" || item.key === "zone2") {
          const href = item.key === "lift" ? lift.href : `${trainPath}#${ON_TRAIN[item.key]}`;
          return <TrainRow key={item.key} item={item} summary={summary} lines={has} href={href} notToday={skipped(item)} />;
        }
        const rowPatch = (p: DayLogPatch) => {
          saved?.mark(item.key);
          patch(p);
        };
        return (
          <ChecklistRow
            key={item.key}
            item={item}
            lines={has}
            open={open === item.key}
            onToggleOpen={() => toggle(item.key)}
            summary={summary}
            saved={saved?.shown === item.key}
          >
            {item.key === "morning" && <MorningEditor day={day} patch={rowPatch} />}
            {item.key === "fuel" && <FuelEditor day={day} patch={rowPatch} />}
            {item.key === "steps" && <StepsEditor day={day} patch={rowPatch} target={stepTarget} />}
          </ChecklistRow>
        );
      })}
    </div>
  );
}

/**
 * `sub` and `note` are one line each under the label, the full width of the row (the value sits
 * up beside the label): the Nutrition row's macros and "Also today" flags, the morning check-in's
 * readings and ratings.
 */
type Summary = { value: ReactNode; sub?: ReactNode; note?: ReactNode };

/**
 * A Metcon or Zone 2 marked Not today on Train: what its section there says, and nothing else (it is still open). A
 * screen reader hears it once, as the row's state (", not today").
 */
const NOT_TODAY: Summary = { value: null, sub: <span aria-hidden="true">Not today</span> };

/**
 * What of a row decides its height beyond the label and the first line under it: whether it has a
 * note line, and the steps bar. (Every row has its first line; the value sits in the label's line,
 * which is as tall without it.)
 */
interface RowLines {
  note: boolean;
  bar: boolean;
}
const rowLines = (item: ChecklistItem, summary: Summary): RowLines => ({
  note: !!summary.note,
  bar: item.key === "steps" && !item.done && item.progress > 0,
});

/** Value column: light numerals, unit in mute — the same for every row. */
function Value({ n, unit }: { n: ReactNode; unit?: string }) {
  return (
    <>
      {n}
      {unit && <span className="text-mute"> {unit}</span>}
    </>
  );
}

const dotted = (parts: ReactNode[]): ReactNode =>
  parts.map((p, i) => (
    <Fragment key={i}>
      {i > 0 && " · "}
      {p}
    </Fragment>
  ));

/**
 * Everything the morning check-in holds besides the weight (the row's value), in two short lines
 * that each fit a 320 px phone: the night's readings — "7h 30m · score 81 · HRV 55 · RHR 48" —
 * then the slower and the felt ones — "VO2 51.6 · energy 4/5 · soreness 2/5". Only what was logged
 * (`!= null`: a day cached by an older build lacks the newer fields); nothing logged, the prompt.
 * "RHR" is read out as "resting heart rate" and "score" as "sleep score" (VoiceOver spells letters).
 */
function morningSummary(day: DayLog): { sub: ReactNode; note?: ReactNode } {
  const night: ReactNode[] = [];
  if (day.sleepMinutes != null) night.push(minutesToHM(day.sleepMinutes));
  if (day.sleepScore != null)
    night.push(
      <>
        <span className="sr-only">sleep</span> score {fmt(day.sleepScore)}
      </>,
    );
  if (day.hrvMs != null) night.push(`HRV ${fmt(day.hrvMs)}`);
  if (day.restingHrBpm != null)
    night.push(
      <>
        <span aria-hidden>RHR</span>
        <span className="sr-only">resting heart rate</span> {fmt(day.restingHrBpm)}
      </>,
    );
  const felt: ReactNode[] = [];
  if (day.vo2Max != null) felt.push(`VO2 ${fmt(day.vo2Max, 1)}`);
  if (day.energy != null) felt.push(`energy ${day.energy}/5`);
  if (day.soreness != null) felt.push(`soreness ${day.soreness}/5`);
  const lines = [night, felt].filter((l) => l.length > 0).map(dotted);
  if (lines.length === 0) return { sub: "Weight · sleep · recovery" };
  return { sub: lines[0], note: lines[1] };
}

function summaryFor(item: ChecklistItem, day: DayLog, stepTarget: number, lift: LiftSummary, zone2Machine: string): Summary {
  switch (item.key) {
    case "morning":
      return {
        value: day.weightLb !== null ? <Value n={fmt(day.weightLb, 1)} unit="lb" /> : null,
        ...morningSummary(day),
      };
    case "fuel":
      return {
        value: day.calories !== null ? <Value n={fmt(day.calories)} unit="kcal" /> : null,
        sub:
          day.proteinG !== null ? (
            <>
              <span className="whitespace-nowrap">P {fmt(day.proteinG)}</span> ·{" "}
              <span className="whitespace-nowrap">C {fmt(day.carbsG)}</span> · <span className="whitespace-nowrap">F {fmt(day.fatG)}</span>
            </>
          ) : (
            "Daily totals"
          ),
        note: substanceSummary(day) || undefined,
      };
    case "steps":
      return {
        value: day.steps !== null ? <Value n={fmt(day.steps)} /> : null,
        sub: `Target ${compactSteps(stepTarget)}`,
      };
    case "zone2":
      return {
        value: day.zone2Done ? <Value n={fmt(day.zone2Minutes)} unit="min" /> : null,
        // The activity of the machine shown ("Rowing"; not recorded: "Cycling"), and the machine's reading once logged
        // (`!= null`: absent on a day cached by an older build). One line, whatever it says: a long name of the owner's
        // own is what gives way, never the reading.
        sub:
          day.zone2Kcal != null ? (
            <span className="flex min-w-0">
              <span className="min-w-0 truncate">{zone2Activity(zone2Machine)}</span>
              <span className="shrink-0 whitespace-pre"> · {fmt(day.zone2Kcal)} kcal</span>
            </span>
          ) : (
            zone2Activity(zone2Machine)
          ),
      };
    case "metcon":
      return {
        value: day.metconScore ? <span className="block max-w-[8.5rem] truncate">{day.metconScore}</span> : null,
        sub: day.metconBenchmark ?? (day.metconNotes ? day.metconNotes.slice(0, 40) : "CrossFit"),
      };
    case "lift":
      return {
        value: lift.setsTotal ? <Value n={`${lift.setsDone}/${lift.setsTotal}`} unit="sets" /> : null,
        sub: liftSub(lift),
      };
  }
}

/**
 * The lift row's second line. The main lift's state leads when the session moved, so a narrow
 * screen truncates the "moved" part, not the lift:
 *   "Legs · Back squat"                         (as planned)
 *   "Back squat · Wed's Legs, moved here"       (moved to this day, not finished yet)
 *   "Back squat · Wed's Legs, done today"       (moved here and finished)
 *   "Back squat skipped · Legs"                 (main lift skipped)
 *   "Done Sun · Push · Back squat"              (this day's plan, done early on Sunday)
 *   "Moved to Sun · Push · Back squat"          (…moved there, not finished yet)
 */
export function liftSub(lift: LiftSummary): string {
  const main = lift.primaryName ? (lift.mainSkipped ? `${lift.primaryName} skipped` : lift.primaryName) : null;
  if (lift.elsewhere && lift.date && lift.elsewhere !== lift.date)
    return [`${lift.completed ? "Done" : "Moved to"} ${weekdayName(lift.elsewhere, true)}`, lift.label, main].filter(Boolean).join(" · ");
  const moved = movedLabel(lift);
  if (moved) return [main, moved].filter(Boolean).join(" · ");
  if (lift.mainSkipped && main) return [main, lift.label].filter(Boolean).join(" · ");
  return [lift.label, main].filter(Boolean).join(" · ") || "Session";
}

/** "Wed's Legs, moved here" (then "…, done today" once finished) for a session moved from another day; null otherwise. */
function movedLabel(lift: LiftSummary): string | null {
  const from = lift.plannedFor;
  if (!from || !lift.date || from === lift.date) return null;
  const name = lift.label ? `${weekdayName(from, true)}'s ${lift.label}` : `${weekdayName(from, true)}'s session`;
  if (!lift.completed) return `${name}, moved here`;
  return `${name}, done ${lift.date === lift.today ? "today" : weekdayName(lift.date, true)}`;
}

/** Status-only dot: hidden from assistive tech (the row says done / not done), tap forwards to the row. */
function StatusDot({ done, onActivate }: { done: boolean; onActivate?: () => void }) {
  return (
    <div className="-m-[9px] shrink-0 cursor-pointer p-[9px]" onClick={onActivate} aria-hidden="true">
      <div inert>
        <CheckDot done={done} />
      </div>
    </div>
  );
}

function RowText({
  item,
  summary,
  lines,
  srState,
  notToday = false,
  saved = false,
}: {
  item: ChecklistItem;
  summary: Summary;
  /** The lines the row has (see `RowLines`): the note line and the steps bar are there, or not, by this — whatever is in them is live. */
  lines: RowLines;
  srState: boolean;
  /** Marked Not today on Train: said in place of "not done" (it is still open). */
  notToday?: boolean;
  saved?: boolean;
}) {
  return (
    <span className="block min-w-0 flex-1">
      {/* The value sits beside the label, so the lines under them have the row's whole width. The line has the
          height of its tallest content from the start: the value and the "saved" tick come and go while the row's
          editor is in use, and each by itself would make the line a pixel or two taller. */}
      <span className="flex min-h-[1.5625rem] items-baseline gap-4">
        {/* A container: where the label's column is narrow (a 320 px phone, a value beside it) the tick is its
            check alone — with its word it would wrap the label onto a second line, for as long as it shows. */}
        <span className={clsx("@container block min-w-0 flex-1 text-[0.9375rem]", item.done ? "text-fg" : "text-fg-2")}>
          {/* The name and its state are said as one text ("Steps, not done"): a hidden suffix of its own after the
              visible label would be its own box to a browser, and be read with a space before its comma. */}
          {srState ? (
            <>
              <span aria-hidden="true">{item.label}</span>
              <span className="sr-only">{`${item.label}, ${item.done ? "done" : notToday ? "not today" : "not done"}`}</span>
            </>
          ) : (
            item.label
          )}
          {/* Announced once by the checklist's status region, not from inside the button. */}
          <SavedTick show={saved} live={false} className="ml-2.5 align-[1px]" wordClassName="@max-[12rem]:hidden" />
        </span>
        {summary.value && <span className="num shrink-0 text-right text-lg leading-6 font-light">{summary.value}</span>}
      </span>
      {summary.sub && <span className="mt-0.5 block truncate text-xs text-mute">{summary.sub}</span>}
      {/* A line that is there keeps its height when it has nothing to say for a moment (min-h-4: one line of text-xs). */}
      {lines.note && <span className="mt-0.5 block min-h-4 truncate text-xs text-mute">{summary.note}</span>}
      {lines.bar && <Bar className="mt-2 w-32" value={item.progress} />}
    </span>
  );
}

function ChecklistRow({
  item,
  lines,
  open,
  onToggleOpen,
  summary,
  saved = false,
  children,
}: {
  item: ChecklistItem;
  lines: RowLines;
  open: boolean;
  onToggleOpen: () => void;
  summary: Summary;
  /** The server just acknowledged an edit made in this row. */
  saved?: boolean;
  children: ReactNode;
}) {
  const panelId = useId();
  return (
    <div
      className="rounded-2xl transition-colors"
      style={{ background: open ? "rgba(255,255,255,0.025)" : undefined }}
      // While an editor is open, celebrations wait (see Celebrations).
      data-celebration-hold={open ? "" : undefined}
    >
      <div className="flex items-center gap-4 px-1">
        <StatusDot done={item.done} onActivate={onToggleOpen} />
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={onToggleOpen}
          className="flex min-w-0 flex-1 items-center gap-4 rounded-lg py-3.5 text-left"
        >
          <RowText item={item} summary={summary} lines={lines} srState saved={saved} />
        </button>
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={panelId}
            role="group"
            aria-label={`${item.label} details`}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div className="px-1 pt-1 pb-4 pl-[46px]">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Logged on Train (the lift, metcon, Zone 2): the whole row is a link to its section there; the dot shows completion. */
function TrainRow({
  item,
  summary,
  lines,
  href,
  notToday,
}: {
  item: ChecklistItem;
  summary: Summary;
  lines: RowLines;
  href: string;
  /** Marked Not today on Train (and still open). */
  notToday: boolean;
}) {
  const navigate = useNavigate();
  return (
    <div className="flex items-center gap-4 px-1">
      <StatusDot done={item.done} onActivate={() => navigate(href)} />
      <Link to={href} data-train-row={item.key} className="flex min-w-0 flex-1 items-center gap-4 rounded-lg py-3.5">
        <RowText item={item} summary={summary} lines={lines} srState notToday={notToday} />
      </Link>
    </div>
  );
}
