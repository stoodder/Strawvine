import clsx from "clsx";
import { memo, useMemo } from "react";
import { addDays, formatShortDate, type ISODate } from "../../../shared/dates";
import type { DayLog } from "../../../shared/schemas";
import {
  SUBSTANCES,
  substanceStreaks,
  substanceStrips,
  type StripCell,
  type StripTotals,
  type StripUnit,
  type SubstanceStreak,
} from "../../../shared/substances";
import { fmt } from "../../lib/format";
import { Section } from "../ui";

/**
 * Strip colours: the chips' meanings (§3.4) — lime for none, coral (`warn`) for had, the bare track
 * (raised in high contrast) for not recorded. The lime tint is clearly lighter than the coral one
 * (≈ 2.7:1), so none and had differ in lightness, not hue alone.
 */
const NONE = "bg-accent/70";
const HAD = "bg-warn/55";
const TRACK = "bg-[var(--track)]";

const days = (n: number) => `${fmt(n)} ${n === 1 ? "day" : "days"}`;

/**
 * Progress › Fuel's "Also today" (SPEC §4.7): for each of Nutrition's tracking-only flags, the
 * days recorded none since the last day had (counted back from the latest recorded day, so an
 * unrecorded today doesn't reset it; days not recorded neither count nor break it), the longest
 * such run, and a strip of the chart range — a cell per day, or per week / month on longer ranges
 * so it stays one line on a narrow phone — in the chips' colours. Neutral throughout: a had is a
 * fact, not a failure (caffeine is often on purpose), so a 0 is plain text and nothing is gold or
 * celebrated. Nothing at all until one of the flags has been recorded; a flag never recorded is
 * one quiet line. The numbers come from `substanceStreaks` / `substanceStrips`, memoised on the
 * day logs and the range.
 */
export const SubstanceStreaks = memo(function SubstanceStreaks({
  days: logs,
  from,
  today,
  range,
}: {
  days: ReadonlyArray<DayLog>;
  from: ISODate;
  today: ISODate;
  /** The chart range in days (0: All), for how the strip's span is named. */
  range: number;
}) {
  const streaks = useMemo(() => substanceStreaks(logs, today), [logs, today]);
  const strips = useMemo(() => substanceStrips(logs, from, today), [logs, from, today]);
  if (SUBSTANCES.every(([k]) => streaks[k].lastRecorded === null)) return null;

  const span = range ? `Last ${range} days` : `Since ${formatShortDate(from, from.slice(0, 4) !== today.slice(0, 4))}`;
  const yesterday = addDays(today, -1);

  return (
    <Section label="Also today">
      <p className="-mt-1 mb-5 text-caption leading-relaxed text-mute">
        Days recorded none since the last had. A day not recorded neither counts nor breaks the run.
      </p>
      <ul className="space-y-5" aria-label={`Days recorded none, by substance. ${span}.`}>
        {SUBSTANCES.map(([k, label]) => (
          <Row
            key={k}
            k={k}
            label={label}
            streak={streaks[k]}
            cells={strips.cells[k]}
            totals={strips.totals[k]}
            span={span}
            stale={streaks[k].lastRecorded !== null && streaks[k].lastRecorded! < yesterday}
          />
        ))}
      </ul>
      <Legend unit={strips.unit} span={span} />
    </Section>
  );
});

function Row({
  k,
  label,
  streak,
  cells,
  totals,
  span,
  stale,
}: {
  k: string;
  label: string;
  streak: SubstanceStreak;
  cells: ReadonlyArray<StripCell>;
  totals: StripTotals;
  span: string;
  /** The latest record is older than yesterday: say when the count is as of. */
  stale: boolean;
}) {
  if (streak.lastRecorded === null)
    return (
      <li data-substance={k} className="flex items-baseline justify-between gap-3">
        <span className="sr-only">{label}: not recorded yet.</span>
        <span aria-hidden className="text-sm text-fg-2">
          {label}
        </span>
        <span aria-hidden className="text-caption text-mute">
          Not recorded yet
        </span>
      </li>
    );
  const asOf = stale ? formatShortDate(streak.lastRecorded) : null;
  const summary =
    `${label}: ${days(streak.current)} none${asOf ? ` as of ${asOf}` : ""}, longest ${fmt(streak.longest)}. ` +
    `${span}: ${fmt(totals.none)} none, ${fmt(totals.had)} had, ${fmt(totals.notRecorded)} not recorded.`;
  return (
    <li data-substance={k}>
      <span className="sr-only">{summary}</span>
      <div aria-hidden className="flex items-baseline justify-between gap-3">
        <span className="text-sm text-fg">{label}</span>
        <span className="text-caption text-mute" data-current={streak.current}>
          <span className="num text-sm text-fg">{fmt(streak.current)}</span> {streak.current === 1 ? "day" : "days"} none
        </span>
      </div>
      <Strip cells={cells} />
      <div aria-hidden className="mt-1.5 flex items-baseline justify-between gap-3 text-caption text-mute">
        <span className="min-w-0 truncate">
          Longest {fmt(streak.longest)}
          {asOf && ` · last recorded ${asOf}`}
        </span>
        <span className="num shrink-0">
          {fmt(totals.none)} none · {fmt(totals.had)} had
        </span>
      </div>
    </li>
  );
}

/**
 * One line of cells, each as wide as its days (a week or month cut by the range is narrower):
 * none from the bottom in lime, had above it in coral, the rest — not recorded — the bare track.
 * A day cell is one of the three.
 */
function Strip({ cells }: { cells: ReadonlyArray<StripCell> }) {
  return (
    <div aria-hidden className={clsx("mt-2 flex h-4", cells.length > 45 ? "gap-px" : "gap-0.5")} data-strip="">
      {cells.map((c) => (
        <div
          key={c.from}
          className={clsx("flex min-w-0 basis-0 flex-col-reverse overflow-hidden rounded-[2px]", TRACK)}
          style={{ flexGrow: c.days }}
          data-none={c.none}
          data-had={c.had}
        >
          {c.none > 0 && <div className={NONE} style={{ height: `${(c.none / c.days) * 100}%` }} />}
          {c.had > 0 && <div className={HAD} style={{ height: `${(c.had / c.days) * 100}%` }} />}
        </div>
      ))}
    </div>
  );
}

const UNIT: Record<StripUnit, string> = { day: "a day", week: "a week", month: "a month" };

function Legend({ unit, span }: { unit: StripUnit; span: string }) {
  const swatch = (cls: string) => <span className={clsx("inline-block size-2 rounded-[2px]", cls)} />;
  return (
    <div aria-hidden className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-mute">
      <span className="flex items-center gap-1.5">
        {swatch(NONE)}
        none
      </span>
      <span className="flex items-center gap-1.5">
        {swatch(HAD)}
        had
      </span>
      <span className="flex items-center gap-1.5">
        {swatch(TRACK)}
        not recorded
      </span>
      <span className="ml-auto">
        {span}, each cell {UNIT[unit]}
      </span>
    </div>
  );
}
