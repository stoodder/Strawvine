/**
 * The "Also today" flags (docs/SPEC.md §3.4): alcohol, nicotine, THC and caffeine, each
 * `boolean | null` on a day log — null not recorded, false none, true had. Tracking only:
 * nothing reads them for an insight, checklist item, score or celebration; Progress › Fuel's
 * "Days without" shows each one's run of days logged none and a strip of the range
 * (`substanceStreaks`, `substanceStripFrom`, `substanceStrips`).
 */
import { daysBetween, fromDayNumber, startOfWeek, toDayNumber, type ISODate } from "./dates";
import type { DayLog } from "./schemas";

export type SubstanceKey = "alcohol" | "nicotine" | "thc" | "caffeine";

/** In display order: key, chip label, and the word used inside a sentence ("Had caffeine"). */
export const SUBSTANCES: ReadonlyArray<readonly [key: SubstanceKey, label: string, noun: string]> = [
  ["alcohol", "Alcohol", "alcohol"],
  ["nicotine", "Nicotine", "nicotine"],
  ["thc", "THC", "THC"],
  ["caffeine", "Caffeine", "caffeine"],
];

/**
 * What one tap records: not recorded → none → had → not recorded. None comes first: it is the
 * goal and the most common entry. `undefined` (a day cached by a build without the flags) counts
 * as not recorded.
 */
export function nextSubstanceState(v: boolean | null | undefined): boolean | null {
  if (v == null) return false;
  return v ? null : true;
}

/** "a", "a and b", "a, b and c" (or with "or"). */
function list(words: string[], last: "and" | "or"): string {
  return words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} ${last} ${words.at(-1)}`;
}

/**
 * The Nutrition row's line on Today: what was had first (it survives truncation on a narrow
 * phone), then what was recorded as none — "Had caffeine · No alcohol or THC". Empty when none
 * of them is recorded.
 */
export function substanceSummary(day: Pick<DayLog, SubstanceKey>): string {
  const had = SUBSTANCES.filter(([k]) => day[k] === true).map(([, , noun]) => noun);
  const none = SUBSTANCES.filter(([k]) => day[k] === false).map(([, , noun]) => noun);
  return [had.length ? `Had ${list(had, "and")}` : "", none.length ? `No ${list(none, "or")}` : ""].filter(Boolean).join(" · ");
}

// ---------------------------------------------------------------------------
// Streaks and strips (Progress › Fuel, SPEC §4.7). A day recorded none counts, a day recorded
// had breaks the run, and a day not recorded neither counts nor breaks it: the number is only
// ever confirmed "none" days, and the strip shows the gaps. Derived on every render from the day
// logs; nothing is stored.
// ---------------------------------------------------------------------------

export interface SubstanceStreak {
  /**
   * Days recorded none since the latest day recorded had (or since the first record), counted
   * back from the latest recorded day: today once it is recorded, else the last day that was.
   * 0 when that latest record is a had.
   */
  current: number;
  /** The longest such run anywhere in the data. */
  longest: number;
  /** The latest recorded day (none or had), up to today; null when it was never recorded. */
  lastRecorded: ISODate | null;
}

type Flags = Pick<DayLog, "date" | SubstanceKey>;

/** The days in date order, up to `today` (a copy only when they aren't already in order). */
function inOrder<T extends { date: ISODate }>(days: ReadonlyArray<T>, today: ISODate): ReadonlyArray<T> {
  let sorted = true;
  for (let i = 1; i < days.length && sorted; i++) if (days[i - 1]!.date > days[i]!.date) sorted = false;
  const ordered = sorted ? days : [...days].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return ordered.length && ordered.at(-1)!.date > today ? ordered.filter((d) => d.date <= today) : ordered;
}

/** Each substance's current and longest run of days recorded none, in one pass over the days. */
export function substanceStreaks(days: ReadonlyArray<Flags>, today: ISODate): Record<SubstanceKey, SubstanceStreak> {
  const out = {} as Record<SubstanceKey, SubstanceStreak>;
  for (const [k] of SUBSTANCES) out[k] = { current: 0, longest: 0, lastRecorded: null };
  for (const d of inOrder(days, today)) {
    for (const [k] of SUBSTANCES) {
      const v = d[k];
      if (v == null) continue; // not recorded (or a day cached before the flags existed)
      const s = out[k];
      s.lastRecorded = d.date;
      if (v) s.current = 0;
      else if (++s.current > s.longest) s.longest = s.current;
    }
  }
  return out;
}

/** One cell of a strip: a day, or a week / month of days within the range. */
export interface StripCell {
  /** First and last day of the cell inside the range (a week or month cut by the range is partial). */
  from: ISODate;
  to: ISODate;
  /** Days in the cell; the rest after `none` and `had` were not recorded. */
  days: number;
  none: number;
  had: number;
}

export type StripUnit = "day" | "week" | "month";

/** Totals over a strip's range. */
export interface StripTotals {
  days: number;
  none: number;
  had: number;
  notRecorded: number;
}

export interface SubstanceStrips {
  unit: StripUnit;
  cells: Record<SubstanceKey, StripCell[]>;
  totals: Record<SubstanceKey, StripTotals>;
}

/**
 * Day cells up to six weeks, week cells up to a year, month cells beyond: one line at 320 px. Weeks
 * run from Monday, so the cells are at most 53: 365 days from a Sunday are that Sunday and 52 full
 * weeks, and one more day would start a 54th (371 days from a Sunday make 54).
 */
export function stripUnit(from: ISODate, to: ISODate): StripUnit {
  const span = daysBetween(from, to) + 1;
  return span <= 42 ? "day" : span <= 365 ? "week" : "month";
}

/**
 * Where the strip starts (SPEC §4.7). On 30 and 90 days it is the chart range's start, shared with
 * Fuel's charts. On All, Fuel's charts start at the first weight or calories (`chartFrom`); the strip
 * starts at the earliest day with a flag logged when that is earlier, so All is never shorter than
 * the 90 days and the longest run (over all the data) lies within it.
 */
export function substanceStripFrom(days: ReadonlyArray<Flags>, chartFrom: ISODate, all: boolean): ISODate {
  if (!all) return chartFrom;
  let from = chartFrom;
  for (const d of days) if (d.date < from && SUBSTANCES.some(([k]) => d[k] != null)) from = d.date;
  return from;
}

/** Months since year 0 (Jan 2026 → 2026 × 12), and back to the month's first day. */
const monthIndex = (date: ISODate) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;
const monthStart = (m: number): ISODate => `${String(Math.floor(m / 12)).padStart(4, "0")}-${String((m % 12) + 1).padStart(2, "0")}-01`;

/**
 * Each substance's days from `from` to `to` (inclusive) in cells of `unit` (by default
 * `stripUnit`): days; weeks from Monday (`startOfWeek`); or calendar months — the first and last
 * cut by the range. Date maths on day numbers (`shared/dates`), so it is calendar-exact and
 * DST-proof. Days outside the range are ignored.
 */
export function substanceStrips(
  days: ReadonlyArray<Flags>,
  from: ISODate,
  to: ISODate,
  unit: StripUnit = stripUnit(from, to),
): SubstanceStrips {
  const cells = {} as Record<SubstanceKey, StripCell[]>;
  const totals = {} as Record<SubstanceKey, StripTotals>;
  for (const [k] of SUBSTANCES) {
    cells[k] = [];
    totals[k] = { days: 0, none: 0, had: 0, notRecorded: 0 };
  }
  if (from > to) return { unit, cells, totals };

  // The cells' bounds, shared by the four substances.
  const bounds: Array<[ISODate, ISODate]> = [];
  const start = toDayNumber(from);
  const end = toDayNumber(to);
  if (unit === "day") for (let n = start; n <= end; n++) bounds.push([fromDayNumber(n), fromDayNumber(n)]);
  else if (unit === "week") {
    for (let n = toDayNumber(startOfWeek(from)); n <= end; n += 7)
      bounds.push([fromDayNumber(Math.max(n, start)), fromDayNumber(Math.min(n + 6, end))]);
  } else {
    for (let m = monthIndex(from); m <= monthIndex(to); m++) {
      const first = monthStart(m);
      bounds.push([first < from ? from : first, fromDayNumber(Math.min(toDayNumber(monthStart(m + 1)) - 1, end))]);
    }
  }
  for (const [k] of SUBSTANCES) cells[k] = bounds.map(([a, b]) => ({ from: a, to: b, days: daysBetween(a, b) + 1, none: 0, had: 0 }));

  const weekStart = toDayNumber(startOfWeek(from));
  const firstMonth = monthIndex(from);
  for (const d of days) {
    if (d.date < from || d.date > to) continue;
    const i =
      unit === "day"
        ? toDayNumber(d.date) - start
        : unit === "week"
          ? Math.floor((toDayNumber(d.date) - weekStart) / 7)
          : monthIndex(d.date) - firstMonth;
    for (const [k] of SUBSTANCES) {
      const v = d[k];
      if (v == null) continue;
      const cell = cells[k][i]!;
      if (v) cell.had++;
      else cell.none++;
    }
  }
  const span = end - start + 1;
  for (const [k] of SUBSTANCES) {
    const t = totals[k];
    t.days = span;
    for (const c of cells[k]) {
      t.none += c.none;
      t.had += c.had;
    }
    t.notRecorded = span - t.none - t.had;
  }
  return { unit, cells, totals };
}
