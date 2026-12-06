import clsx from "clsx";
import { memo, useMemo } from "react";
import { addDays, formatShortDate, type ISODate } from "../../../shared/dates";
import type { DayLog } from "../../../shared/schemas";
import {
  SUBSTANCES,
  substanceStreaks,
  substanceStripFrom,
  substanceStrips,
  type StripCell,
  type StripTotals,
  type StripUnit,
  type SubstanceStreak,
} from "../../../shared/substances";
import { fmt } from "../../lib/format";
import { Section } from "../ui";

/**
 * Strip colours: the chips' meanings (§3.4) — lime for without, coral (`warn`) for with, the bare
 * track (raised in high contrast) for not logged. Quiet, so a wall of cells doesn't outweigh Fuel's
 * charts, and apart in lightness, not hue alone: on the track the lime tint is ≈ 2:1 lighter than
 * the coral, the coral ≈ 2.4:1 lighter than the track.
 */
const NONE = "bg-accent/55";
const HAD = "bg-warn/45";
const TRACK = "bg-[var(--track)]";

/** A cell's days at full length: a week or month cut by the range is never under half that wide. */
const FULL: Record<StripUnit, number> = { day: 1, week: 7, month: 30 };

const days = (n: number) => `${fmt(n)} ${n === 1 ? "day" : "days"}`;

/**
 * Progress › Fuel's "Days without" (SPEC §4.7): for each of Nutrition's tracking-only flags, the
 * days in a row logged without it (counted back from the latest logged day, so an unlogged today
 * doesn't reset it; a day not logged neither counts nor breaks the run), the longest such run, and
 * a strip of the chart range — a cell per day, or per week / month on longer ranges so it stays one
 * line on a narrow phone — in the chips' colours. Two lines a flag: the name with its numbers, then
 * the strip. Neutral throughout: a had is a fact, not a failure (caffeine is often on purpose), so
 * a 0 is plain text and nothing is gold or celebrated. Nothing at all until one of the flags has
 * been logged; a flag never logged is one quiet line. The numbers come from `substanceStreaks`,
 * `substanceStripFrom` and `substanceStrips`, memoised on the day logs and the range.
 */
export const SubstanceStreaks = memo(function SubstanceStreaks({
  days: logs,
  from: chartFrom,
  today,
  range,
}: {
  days: ReadonlyArray<DayLog>;
  /** The chart range's first day (on All, Fuel's: the first weight or calories). */
  from: ISODate;
  today: ISODate;
  /** The chart range in days (0: All): names the span; on All the strip may start earlier, at the first flag logged. */
  range: number;
}) {
  const streaks = useMemo(() => substanceStreaks(logs, today), [logs, today]);
  const from = useMemo(() => substanceStripFrom(logs, chartFrom, range === 0), [logs, chartFrom, range]);
  const strips = useMemo(() => substanceStrips(logs, from, today), [logs, from, today]);
  if (SUBSTANCES.every(([k]) => streaks[k].lastRecorded === null)) return null;

  const span = range ? `Last ${range} days` : `Since ${formatShortDate(from, from.slice(0, 4) !== today.slice(0, 4))}`;
  const yesterday = addDays(today, -1);

  return (
    <Section label="Days without" right={<span className="text-caption text-mute">{span}</span>}>
      <p className="-mt-1 mb-3 text-caption leading-relaxed text-mute">Days in a row without it, counting only logged days.</p>
      <ul className="space-y-2.5" aria-label={`Days without, by substance. ${span}.`}>
        {SUBSTANCES.map(([k, label, noun]) => (
          <Row
            key={k}
            k={k}
            label={label}
            noun={noun}
            streak={streaks[k]}
            cells={strips.cells[k]}
            unit={strips.unit}
            totals={strips.totals[k]}
            span={span}
            stale={streaks[k].lastRecorded !== null && streaks[k].lastRecorded! < yesterday}
          />
        ))}
      </ul>
      <Legend unit={strips.unit} />
    </Section>
  );
});

function Row({
  k,
  label,
  noun,
  streak,
  cells,
  unit,
  totals,
  span,
  stale,
}: {
  k: string;
  label: string;
  /** The name inside a sentence ("26 days without alcohol"). */
  noun: string;
  streak: SubstanceStreak;
  cells: ReadonlyArray<StripCell>;
  unit: StripUnit;
  totals: StripTotals;
  span: string;
  /** The latest log is older than yesterday: say when the count is as of. */
  stale: boolean;
}) {
  if (streak.lastRecorded === null)
    return (
      <li data-substance={k} className="flex items-baseline justify-between gap-3">
        <span className="sr-only">{label}: not logged yet.</span>
        <span aria-hidden className="text-sm text-fg-2">
          {label}
        </span>
        <span aria-hidden className="text-caption text-mute">
          Not logged yet
        </span>
      </li>
    );
  const asOf = stale ? formatShortDate(streak.lastRecorded) : null;
  // The longest only says something when it isn't the run on show (or nothing at all).
  const longest = streak.longest > 0 && streak.longest !== streak.current;
  const summary =
    `${days(streak.current)} without ${noun}${asOf ? ` as of ${asOf}` : ""}` +
    `${streak.longest > 0 ? `, longest ${fmt(streak.longest)}` : ""}. ` +
    `${span}: ${fmt(totals.none)} without, ${fmt(totals.had)} with, ${fmt(totals.notRecorded)} not logged.`;
  return (
    <li data-substance={k}>
      <span className="sr-only">{summary}</span>
      <div aria-hidden className="flex items-baseline justify-between gap-3">
        <span className="shrink-0 text-sm text-fg">{label}</span>
        <span className="min-w-0 truncate text-caption text-mute">
          <span data-current={streak.current}>
            <span className="num text-sm text-fg">{fmt(streak.current)}</span> {streak.current === 1 ? "day" : "days"} without
          </span>
          {asOf && ` as of ${asOf}`}
          {longest && (
            <span data-longest={streak.longest}>
              {" · longest "}
              <span className="num">{fmt(streak.longest)}</span>
            </span>
          )}
        </span>
      </div>
      <Strip cells={cells} unit={unit} />
    </li>
  );
}

/**
 * One line of cells, each as wide as its days — a week or month cut by the range is narrower, but
 * never under half a full one, so the week in progress doesn't read as a glitch: without from the
 * bottom in lime, with above it in coral, the rest — not logged — the bare track. Any with keeps
 * a band of at least 3 px, so one day in a week or month never thins away. A day cell is one of
 * the three.
 */
function Strip({ cells, unit }: { cells: ReadonlyArray<StripCell>; unit: StripUnit }) {
  const least = FULL[unit] / 2;
  return (
    <div aria-hidden className={clsx("mt-1 flex h-3", cells.length > 45 ? "gap-px" : "gap-0.5")} data-strip="">
      {cells.map((c) => (
        <div
          key={c.from}
          className={clsx("flex min-w-0 basis-0 flex-col-reverse overflow-hidden rounded-[2px]", TRACK)}
          style={{ flexGrow: Math.max(c.days, least) }}
          data-none={c.none}
          data-had={c.had}
        >
          {c.none > 0 && <div className={NONE} style={{ height: `${(c.none / c.days) * 100}%` }} />}
          {c.had > 0 && <div className={clsx("min-h-[3px] shrink-0", HAD)} style={{ height: `${(c.had / c.days) * 100}%` }} />}
        </div>
      ))}
    </div>
  );
}

const UNIT: Record<StripUnit, string> = { day: "a cell a day", week: "a cell a week", month: "a cell a month" };

/** One quiet line under the rows: the three states, and what a cell is (the span is in the header). */
function Legend({ unit }: { unit: StripUnit }) {
  const swatch = (cls: string) => <span className={clsx("inline-block size-2 shrink-0 rounded-[2px]", cls)} />;
  return (
    <div aria-hidden className="mt-3 flex items-center gap-2.5 whitespace-nowrap text-caption text-mute" data-legend="">
      <span className="flex items-center gap-1">
        {swatch(NONE)}
        without
      </span>
      <span className="flex items-center gap-1">
        {swatch(HAD)}
        with
      </span>
      <span className="flex items-center gap-1">
        {swatch(TRACK)}
        not logged
      </span>
      <span className="ml-auto min-w-0 truncate">{UNIT[unit]}</span>
    </div>
  );
}
