/**
 * The machine Zone 2 is done on (SPEC §3.5): a key for the common ones or a name of the owner's
 * own, stored on the day log as `zone2Machine`. Everything else about it is derived from the day
 * logs: the machine a new day starts on (the last one used), the machines offered (the common ones
 * and the names the owner used lately), and the word a summary says ("Rowing").
 *
 * A machine chosen is written to the day at once. A day's first Zone 2 value written without one
 * (the row's dot, an older build, any other writer) gets the one it would have shown
 * (`fillZone2Machine`, on the device and again on the server), so a day with Zone 2 logged and no
 * machine recorded is one logged before machines existed: it was on the bike.
 *
 * A machine alone is not Zone 2: it doesn't log, start or hold anything (`zone2Logged`).
 */
import { dateRange, daysBetween, type ISODate } from "./dates";
import { AVG_WEIGHTS, weightedAverage } from "./energy";
import type { DayLog, DayLogPatch } from "./schemas";
import { foldKey, isWellFormed } from "./text";

/** The common machines, in the order they're offered: an option's label and the activity a summary names. */
export const ZONE2_PRESETS = [
  { key: "bike", label: "Bike", activity: "Cycling", aliases: ["bike", "cycling", "cycle", "bicycle", "spin bike"] },
  { key: "row", label: "Row", activity: "Rowing", aliases: ["row", "rowing", "rower", "rowing machine"] },
  { key: "elliptical", label: "Elliptical", activity: "Elliptical", aliases: ["elliptical"] },
  { key: "ski", label: "Ski", activity: "Ski erg", aliases: ["ski", "ski erg", "skierg"] },
] as const;
export type Zone2PresetKey = (typeof ZONE2_PRESETS)[number]["key"];

/** What a day with Zone 2 logged and no machine recorded was on (every day logged before machines were). */
export const DEFAULT_ZONE2_MACHINE: Zone2PresetKey = "bike";
/** The longest name of the owner's own (the column holds 40). */
export const ZONE2_MACHINE_MAX = 40;
/** The owner's own names are offered when used on a day with Zone 2 within this many days of the day shown. */
export const ZONE2_OWN_NAMES_DAYS = 180;

const tidy = (s: string) => s.trim().replace(/\s+/g, " ");
const PRESET_KEYS = ZONE2_PRESETS.map((p) => ({ preset: p, keys: [p.key, ...p.aliases].map(foldKey) }));
/** The common machine a stored machine is, by its key or any name of it ("Row", "rowing", "Ski-Erg"). */
const presetOf = (machine: string) => {
  const k = foldKey(machine);
  return PRESET_KEYS.find((p) => p.keys.includes(k))?.preset;
};

/**
 * A machine as it is stored, from what was typed or picked: a common one by its key (whatever
 * name it was given — "rowing", "Row"), anything else as typed (trimmed, inner spaces collapsed,
 * cut to 40 characters without splitting one). Nothing usable → null.
 */
export function normalizeZone2Machine(name: string): string | null {
  let t = tidy(name);
  if (!t || !isWellFormed(t)) return null;
  const preset = presetOf(t);
  if (preset) return preset.key;
  if (t.length > ZONE2_MACHINE_MAX) {
    const chars = Array.from(t);
    while (chars.join("").length > ZONE2_MACHINE_MAX) chars.pop();
    t = chars.join("").trim();
  }
  return t || null;
}

/** Whether two machines are the same one (by case, spacing and punctuation folded: "Assault bike" is "assault-BIKE"). */
export function sameZone2Machine(a: string, b: string): boolean {
  const [x, y] = [normalizeZone2Machine(a), normalizeZone2Machine(b)];
  return x !== null && y !== null && foldKey(x) === foldKey(y);
}

/** Whether a machine is one of the common ones (else a name of the owner's own). */
export const isZone2Preset = (machine: string): machine is Zone2PresetKey => !!presetOf(machine);

/** The machine a day's Zone 2 was on: as recorded, or the bike (not recorded; absent on a day cached by an older build). */
export const dayZone2Machine = (day: Pick<DayLog, "zone2Machine">): string => day.zone2Machine ?? DEFAULT_ZONE2_MACHINE;

/** A machine's option label: "Row", or the owner's own name. */
export const zone2MachineLabel = (machine: string): string => presetOf(machine)?.label ?? machine;

/**
 * The activity a summary names: "Cycling", "Rowing", "Elliptical", "Ski erg", or the owner's own
 * name ("Assault bike"). Not recorded (null / absent) reads "Cycling", as every such day was.
 */
export const zone2Activity = (machine: string | null | undefined): string =>
  presetOf(machine ?? DEFAULT_ZONE2_MACHINE)?.activity ?? (machine as string);

/**
 * Whether a day has Zone 2 logged: done, or a duration or machine reading entered (`!= null`: a day cached by an older
 * build lacks the reading). A machine alone is not: it logs, starts and holds nothing.
 */
export function zone2Logged(day: Pick<DayLog, "zone2Done" | "zone2Minutes" | "zone2Kcal">): boolean {
  return day.zone2Done || day.zone2Minutes != null || day.zone2Kcal != null;
}

export interface LastZone2Machine {
  /** The machine of the most recent earlier day with Zone 2 logged; the bike when there is none. */
  machine: string;
  /** That day; null when no earlier day has Zone 2 logged. */
  from: ISODate | null;
}

/**
 * The machine a day starts on: the one of the most recent earlier day with Zone 2 logged (SPEC §3.5). Nothing is
 * stored for it. A day with a machine chosen and no Zone 2 logged is skipped: Zone 2 wasn't done on it, so it says
 * nothing of what the owner trains on — and a choice left on a day never trained can't steer the days after it.
 */
export function zone2MachineFor(date: ISODate, days: ReadonlyArray<DayLog>): LastZone2Machine {
  let last: DayLog | null = null;
  for (const d of days) if (d.date < date && zone2Logged(d) && (!last || d.date > last.date)) last = d;
  return last ? { machine: dayZone2Machine(last), from: last.date } : { machine: DEFAULT_ZONE2_MACHINE, from: null };
}

/**
 * The machines offered on `date`: the common ones, then the names of the owner's own used on days with Zone 2 logged
 * within `ZONE2_OWN_NAMES_DAYS` of it — each once (spellings folded by case, spacing and punctuation, the most recent
 * spelling kept), the most days used first, then the most recently used. A name used once is offered too: the list
 * is a menu, closed until it is opened.
 */
export function zone2Machines(days: ReadonlyArray<DayLog>, date: ISODate): string[] {
  const own = new Map<string, { name: string; n: number; last: ISODate }>();
  for (const d of days) {
    const m = d.zone2Machine ?? null;
    if (m === null || isZone2Preset(m) || !zone2Logged(d) || daysBetween(d.date, date) >= ZONE2_OWN_NAMES_DAYS) continue;
    const k = foldKey(m);
    const seen = own.get(k);
    if (!seen) own.set(k, { name: m, n: 1, last: d.date });
    else {
      seen.n++;
      if (d.date > seen.last) Object.assign(seen, { name: m, last: d.date });
    }
  }
  const ranked = [...own.values()].sort((a, b) => b.n - a.n || (a.last < b.last ? 1 : a.last > b.last ? -1 : 0));
  return [...ZONE2_PRESETS.map((p) => p.key), ...ranked.map((o) => o.name)];
}

/**
 * The machine a day shows: the one it recorded; else, with Zone 2 logged (before machines were), the bike; else the
 * last one used — the one its first Zone 2 value will be written with (`fillZone2Machine`).
 */
export function shownZone2Machine(
  day: Pick<DayLog, "zone2Machine" | "zone2Done" | "zone2Minutes" | "zone2Kcal">,
  last: LastZone2Machine,
): string {
  if (day.zone2Machine != null) return day.zone2Machine;
  return zone2Logged(day) ? DEFAULT_ZONE2_MACHINE : last.machine;
}

/**
 * A day patch with the machine added when it writes the day's first Zone 2 value (the check, a duration or a reading)
 * and neither the day nor the patch has a machine: `machine` is the day's default, `zone2MachineFor(date, days)`.
 * Any other patch is returned as it is — so a day logged before machines (no machine, Zone 2 logged) stays the bike.
 * Every writer of a day goes through it: the device as it saves, and the server for a writer that didn't (an older
 * build, another screen).
 */
export function fillZone2Machine(
  day: Pick<DayLog, "zone2Machine" | "zone2Done" | "zone2Minutes" | "zone2Kcal"> | null | undefined,
  patch: DayLogPatch,
  machine: string,
): DayLogPatch {
  if (patch.zone2Machine !== undefined || day?.zone2Machine != null) return patch;
  if (patch.zone2Done === undefined && patch.zone2Minutes === undefined && patch.zone2Kcal === undefined) return patch;
  const before = { zone2Done: day?.zone2Done ?? false, zone2Minutes: day?.zone2Minutes ?? null, zone2Kcal: day?.zone2Kcal ?? null };
  if (zone2Logged(before) || !zone2Logged({ ...before, ...patch })) return patch;
  return { ...patch, zone2Machine: machine };
}

/**
 * The activities of the given days' Zone 2, for the weekly check-in: each named once, the most days first (ties: the
 * most recent first). A day with no machine recorded (logged before machines were) names none; so a week of such days
 * names nothing.
 */
export function zone2Activities(days: ReadonlyArray<DayLog>): string[] {
  const counts = new Map<string, { name: string; n: number; last: ISODate }>();
  for (const d of days) {
    if (d.zone2Machine == null) continue;
    const name = zone2Activity(d.zone2Machine);
    const k = foldKey(name);
    const c = counts.get(k);
    if (!c) counts.set(k, { name, n: 1, last: d.date });
    else {
      c.n++;
      if (d.date > c.last) Object.assign(c, { name, last: d.date });
    }
  }
  return [...counts.values()].sort((a, b) => b.n - a.n || (a.last < b.last ? 1 : a.last > b.last ? -1 : 0)).map((c) => c.name);
}

/*
 * Zone 2 output over time (SPEC §3.5, Progress › Activity): the machine's calorie reading per minute, a session at a
 * time. Recomputed from the day logs on every change; nothing here is stored.
 */

/** The trend at a session weighs up to this many sessions on its machine, it first (`AVG_WEIGHTS`, SPEC §4.1). */
export const ZONE2_TREND_SESSIONS = AVG_WEIGHTS.length;
/** …all fewer than this many days before it: after a long break the trend starts again from the new readings. */
export const ZONE2_TREND_DAYS = 28;
/** Sessions in the range before its summary says how far the trend moved across it. */
export const ZONE2_CHANGE_MIN_SESSIONS = 3;
/**
 * A session is charted from this many minutes… The fields take 0–600 minutes and 0–3000 kcal, so a slip ("3" typed
 * for "30", half a minute) would read 100 kcal/min or more and take over both the trend and the scale.
 */
export const ZONE2_MIN_MINUTES = 5;
/** …up to this many kcal per minute (Zone 2 on any machine is far below it). */
export const ZONE2_MAX_RATE = 30;

/**
 * A machine folded to one key: a common one by its key, whatever it was called ("Rowing", "rower" → "row"), the
 * owner's own by case, spacing and punctuation ("Assault bike" is "assault-BIKE"). Not recorded is the bike.
 */
export const zone2MachineKey = (machine: string | null | undefined): string => {
  const m = machine ?? DEFAULT_ZONE2_MACHINE;
  return presetOf(m)?.key ?? foldKey(m);
};

/**
 * A day's Zone 2 output in kcal per minute: the machine's reading over the duration. Null unless both are logged and
 * above zero — no minutes is no rate (never a division by zero), and a reading of 0 kcal is a machine that didn't
 * count, not an effort of nothing. Whether the day was ticked done or skipped doesn't matter: logged data beats a skip.
 */
export function zone2Rate(day: Pick<DayLog, "zone2Minutes" | "zone2Kcal">): number | null {
  const minutes = day.zone2Minutes ?? null;
  const kcal = day.zone2Kcal ?? null;
  if (minutes === null || kcal === null || !(minutes > 0) || !(kcal > 0)) return null;
  return kcal / minutes;
}

/**
 * A day's charted output: its rate (`zone2Rate`) when it lies in the plausible band — `ZONE2_MIN_MINUTES` or more, at
 * most `ZONE2_MAX_RATE` kcal/min — else null. Outside the band it is most likely a typo, and one would dominate the
 * trend for up to seven sessions and flatten the scale; it is counted as not charted instead.
 */
export function zone2ChartedRate(day: Pick<DayLog, "zone2Minutes" | "zone2Kcal">): number | null {
  const rate = zone2Rate(day);
  return rate !== null && day.zone2Minutes! >= ZONE2_MIN_MINUTES && rate <= ZONE2_MAX_RATE ? rate : null;
}

/**
 * Where Zone 2 output's "All" starts (SPEC §4.7): Progress's shared start (`sharedFrom`, the first weight or calorie
 * log), or the earliest charted Zone 2 reading on or before `to` when that is earlier — so readings logged before the
 * first weigh-in aren't left out. The 30- and 90-day ranges are the shared ones as they are.
 */
export function zone2AllFrom(
  days: ReadonlyArray<Pick<DayLog, "date" | "zone2Minutes" | "zone2Kcal">>,
  sharedFrom: ISODate,
  to: ISODate,
): ISODate {
  let from = sharedFrom;
  for (const d of days) if (d.date < from && d.date <= to && zone2ChartedRate(d) !== null) from = d.date;
  return from;
}

/** A machine with output in the range: its sessions there, and the last of them. */
export interface Zone2OutputMachine {
  /** Folded (`zone2MachineKey`): the filter's value. */
  key: string;
  /**
   * Its one label in the section — the filter, the chart's name — as Train's machine line says it (`zone2Activity`):
   * "Rowing", or the owner's own name in its most recent spelling in the range.
   */
  label: string;
  sessions: number;
  last: ISODate;
}

export interface Zone2OutputPoint {
  date: ISODate;
  /** The session's kcal per minute; null on a day without one (on the machine shown). */
  rate: number | null;
  /** The trend at the session; null on a day without one. */
  trend: number | null;
}

export interface Zone2Output {
  /**
   * The machines with output in the range, in a stable order: the common ones in their order (`ZONE2_PRESETS`, as
   * `zone2Machines` offers them), then the owner's own by first use — never by count, so a range never reorders them.
   */
  machines: Zone2OutputMachine[];
  /** The machine shown: the one asked for when it has output in the range, else the one with the most sessions there; null with none. */
  machine: Zone2OutputMachine | null;
  /** Every date of the range, oldest first, with the shown machine's session and trend (if any) on it. */
  points: Zone2OutputPoint[];
  /** The range's sessions whose trend starts again: the machine's previous session is `ZONE2_TREND_DAYS` or more before. */
  restarts: ISODate[];
  /** Sessions charted in the range, on the machine shown. */
  sessions: number;
  /** Their minutes, summed. */
  minutes: number;
  /** Days in the range with Zone 2 logged on the machine shown (on any, with none shown) that aren't charted. */
  unread: number;
  /** Of those, the ones with both kcal and minutes but outside the plausible band (`zone2ChartedRate`). */
  implausible: number;
  /** The trend at the range's last session; null with none. */
  trend: number | null;
  /** How far the trend moved from the range's first session to its last; null under `ZONE2_CHANGE_MIN_SESSIONS`. */
  change: { delta: number; since: ISODate } | null;
}

const PRESET_RANK = new Map<string, number>(ZONE2_PRESETS.map((p, i) => [p.key, i]));
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Zone 2 output in [from, to] on one machine (SPEC §3.5, Output over time). A session is a day with a charted rate
 * (`zone2ChartedRate`: both readings, inside the plausible band) on its machine (`dayZone2Machine`: not recorded is the
 * bike), folded (`zone2MachineKey`), so readings on different machines are never mixed. A day with Zone 2 logged and
 * no such rate isn't charted, and is counted. `machine` (a key or any name of it) picks the machine; one without
 * output in the range, or none, falls back to the one with the most sessions there (ties: the most recent).
 *
 * The trend at a session is §4.1's descending weighted average taken over sessions instead of days: that session and
 * up to six before it on the same machine (`weightedAverage`, the most recent weighing most), all fewer than
 * `ZONE2_TREND_DAYS` before it. Sessions before the range feed the trend at its start, as days do the steps trend's.
 */
export function zone2Output(
  days: ReadonlyArray<Pick<DayLog, "date" | "zone2Done" | "zone2Minutes" | "zone2Kcal" | "zone2Machine">>,
  from: ISODate,
  to: ISODate,
  machine: string | null = null,
): Zone2Output {
  const sessions: Array<{ date: ISODate; key: string; name: string; rate: number; minutes: number }> = [];
  const unread = new Map<string, { n: number; implausible: number }>();
  // Each machine's first day with Zone 2 logged: the owner's own machines are listed in that order.
  const firstUse = new Map<string, ISODate>();
  for (const d of days) {
    if (d.date > to || !zone2Logged(d)) continue;
    const key = zone2MachineKey(d.zone2Machine);
    const used = firstUse.get(key);
    if (used === undefined || d.date < used) firstUse.set(key, d.date);
    const rate = zone2ChartedRate(d);
    if (rate !== null) {
      sessions.push({ date: d.date, key, name: dayZone2Machine(d), rate, minutes: d.zone2Minutes! });
      continue;
    }
    if (d.date < from) continue;
    const u = unread.get(key) ?? { n: 0, implausible: 0 };
    unread.set(key, { n: u.n + 1, implausible: u.implausible + (zone2Rate(d) === null ? 0 : 1) });
  }
  sessions.sort((a, b) => cmp(a.date, b.date));

  const counts = new Map<string, Zone2OutputMachine>();
  for (const s of sessions) {
    if (s.date < from) continue;
    const named = { label: zone2Activity(s.name), last: s.date };
    const m = counts.get(s.key);
    if (!m) counts.set(s.key, { key: s.key, sessions: 1, ...named });
    else Object.assign(m, { sessions: m.sessions + 1 }, named); // sorted: this one is the most recent
  }
  const rank = (m: Zone2OutputMachine) => PRESET_RANK.get(m.key) ?? PRESET_RANK.size;
  const machines = [...counts.values()].sort(
    (a, b) => rank(a) - rank(b) || cmp(firstUse.get(a.key)!, firstUse.get(b.key)!) || cmp(a.key, b.key),
  );
  const busiest = machines.reduce<Zone2OutputMachine | null>(
    (best, m) => (!best || m.sessions > best.sessions || (m.sessions === best.sessions && m.last > best.last) ? m : best),
    null,
  );
  const wanted = machine === null ? null : zone2MachineKey(machine);
  const shown = machines.find((m) => m.key === wanted) ?? busiest;

  const none = { n: 0, implausible: 0 };
  const notCharted = shown
    ? (unread.get(shown.key) ?? none)
    : [...unread.values()].reduce((a, b) => ({ n: a.n + b.n, implausible: a.implausible + b.implausible }), none);
  const points: Zone2OutputPoint[] = to < from ? [] : dateRange(from, to).map((date) => ({ date, rate: null, trend: null }));
  const base = { machines, points, unread: notCharted.n, implausible: notCharted.implausible };
  if (!shown) return { ...base, machine: null, restarts: [], sessions: 0, minutes: 0, trend: null, change: null };

  const mine = sessions.filter((s) => s.key === shown.key);
  const at = new Map(points.map((p) => [p.date, p]));
  const charted: Zone2OutputPoint[] = [];
  const restarts: ISODate[] = [];
  let minutes = 0;
  mine.forEach((s, i) => {
    const p = at.get(s.date);
    if (!p) return; // before the range: it only feeds the trend
    const window: number[] = [];
    for (let j = i; j >= 0 && window.length < ZONE2_TREND_SESSIONS; j--) {
      if (daysBetween(mine[j]!.date, s.date) >= ZONE2_TREND_DAYS) break;
      window.push(mine[j]!.rate);
    }
    // The previous session is out of the window: the trend starts again here (the chart breaks its line).
    if (i > 0 && daysBetween(mine[i - 1]!.date, s.date) >= ZONE2_TREND_DAYS) restarts.push(s.date);
    p.rate = s.rate;
    p.trend = weightedAverage(window);
    minutes += s.minutes;
    charted.push(p);
  });
  const first = charted[0];
  const last = charted[charted.length - 1];
  const change =
    first && last && charted.length >= ZONE2_CHANGE_MIN_SESSIONS ? { delta: last.trend! - first.trend!, since: first.date } : null;
  return { ...base, machine: shown, restarts, sessions: charted.length, minutes, trend: last?.trend ?? null, change };
}
