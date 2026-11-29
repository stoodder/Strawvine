/**
 * Ten years of daily use must stay cheap to derive: the client recomputes the model, streaks
 * and achievements after every write. Budgets are generous (CI machines vary); they catch
 * accidental quadratic work, not micro-regressions. Each budget holds the fastest of `RUNS` runs,
 * so one sample slowed by a loaded machine doesn't fail it.
 */
import { describe, expect, it } from "vitest";
import { addDays, dateRange } from "./dates";
import { defaultSettings } from "./defaults";
import { achievements, amrapPrs, closedDates, streaks, type AppData } from "./gamify";
import { buildModel } from "./insights";
import { emptyDayLog, type DayLog, type Exercise, type MaxEntry, type Session } from "./schemas";
import { startNewCycle } from "./plans";
import { blankSet, buildSession, buildSessionFrom } from "./session";

const ids = { bench: 1, deadlift: 2, backSquat: 3, frontSquat: 4, strictPress: 5 };
const start = "2016-11-07";
const today = "2026-11-01";
const settings = { ...defaultSettings(ids, start), onboarded: true };
const exercises: Exercise[] = [
  { id: 1, name: "Bench press", category: "primary", tracksMax: true, measure: "reps", weighted: true, archived: false },
  { id: 2, name: "Deadlift", category: "primary", tracksMax: true, measure: "reps", weighted: true, archived: false },
  { id: 3, name: "Back squat", category: "primary", tracksMax: true, measure: "reps", weighted: true, archived: false },
  { id: 5, name: "Strict press", category: "primary", tracksMax: true, measure: "reps", weighted: true, archived: false },
  { id: 10, name: "Dumbbell fly", category: "accessory", tracksMax: false, measure: "reps", weighted: true, archived: false },
  { id: 11, name: "Row", category: "accessory", tracksMax: false, measure: "reps", weighted: true, archived: false },
];

function fixture(): AppData {
  const dates = dateRange(start, today);
  const days: DayLog[] = dates.map((date, i) => ({
    ...emptyDayLog(date),
    weightLb: 200 + Math.sin(i / 30) * 5,
    calories: 2800 + (i % 7) * 50,
    proteinG: 190,
    steps: 14000 + (i % 5) * 600,
    sleepMinutes: 420,
    hrvMs: 55 + (i % 9),
    zone2Done: i % 7 !== 0,
    metconDone: i % 7 !== 6,
    metconBenchmark: i % 30 === 0 ? "Fran" : null,
    metconScore: i % 30 === 0 ? `${4 + (i % 4)}:${String(10 + (i % 40)).padStart(2, "0")}` : null,
  }));
  const maxEntries: MaxEntry[] = [];
  let id = 1;
  for (const exerciseId of [1, 2, 3, 5])
    for (let w = 0; w < dates.length; w += 35)
      maxEntries.push({
        id: id++,
        exerciseId,
        date: dates[w]!,
        valueLb: 200 + exerciseId * 50 + w / 35,
        source: w === 0 ? "initial" : "amrap",
        note: null,
        createdAt: `${dates[w]}T12:00:00.000Z`,
      });
  const sessions: Session[] = [];
  for (const date of dates) {
    const s = buildSession(date, { settings, exercises, maxEntries, sessions: [] });
    if (s.label === "Training") continue; // not a program day
    s.blocks.push({
      id: `acc-${date}`,
      kind: "accessory",
      exercises: [10, 11].map((exerciseId) => ({
        exerciseId,
        measure: "reps" as const,
        sets: [1, 2, 3].map((n) =>
          blankSet({ id: `${date}-${exerciseId}-${n}`, targetReps: 12, targetWeight: 50, reps: 12, weight: 50, done: true }),
        ),
      })),
    });
    for (const b of s.blocks)
      for (const e of b.exercises)
        for (const set of e.sets) {
          set.done = true;
          set.reps = (set.targetReps ?? 0) + (set.amrap ? date.charCodeAt(9) % 4 : 0);
        }
    s.completedAt = `${date}T20:00:00.000Z`;
    sessions.push(s);
  }
  return { settings, days, exercises, maxEntries, sessions };
}

const time = (fn: () => unknown) => {
  const t = performance.now();
  fn();
  return performance.now() - t;
};

const RUNS = 5;

/**
 * The fastest of `RUNS` timings of `fn`, each on a fresh `make()`: the derives memoize by object
 * identity, so a second run on the same objects would time the memo, not the work.
 */
const best = <T>(make: () => T, fn: (x: T) => unknown): number => {
  let min = Infinity;
  for (let i = 0; i < RUNS; i++) {
    const x = make();
    min = Math.min(min, time(() => fn(x)));
  }
  return min;
};

/** `data` as new objects throughout: a cold derive, with nothing of it memoized. */
const fresh = (data: AppData) => () => structuredClone(data);

describe("ten years of data", () => {
  const data = fixture();

  it("is a realistic size", () => {
    expect(data.days.length).toBeGreaterThan(3600);
    expect(data.sessions.length).toBeGreaterThan(2500);
  });

  it("derives the model, streaks and achievements within budget", () => {
    // Warm up the JIT on a different (equal) data set, so the memo doesn't hide the cold cost.
    const warm = fixture();
    buildModel(warm, today);
    streaks(warm, today);
    achievements(warm, today);

    expect(best(fresh(data), (d) => buildModel(d, today))).toBeLessThan(50);
    expect(best(fresh(data), (d) => streaks(d, today))).toBeLessThan(50);
    expect(best(fresh(data), (d) => achievements(d, today))).toBeLessThan(50);
  });

  it("only recomputes what a write touched", () => {
    achievements(data, today);
    // A new day log: sessions and maxes keep their identity, so their PRs come from the memo.
    const withDay = () => ({ ...data, days: [...data.days, { ...emptyDayLog(addDays(today, 1)), steps: 100 }] });
    expect(best(withDay, (next) => achievements(next, today))).toBeLessThan(25);
    expect(achievements(withDay(), today)).toEqual(achievements(data, today));
  });

  it("re-derives closed days after a one-day edit from each day's memoized checklist", () => {
    // Some plans done a day early (the Sunday before), so the moved-session rule is exercised.
    const sessions = data.sessions.map((s, i) =>
      i % 40 === 0 && s.label === "Push"
        ? { ...s, ...buildSessionFrom(s.date, addDays(s.date, -1), { ...data, sessions: [] }), completedAt: s.completedAt }
        : s,
    );
    const base: AppData = { ...data, sessions };
    streaks(base, today);
    const edit = (): AppData => {
      const days = [...base.days];
      days[days.length - 3] = { ...days[days.length - 3]!, steps: 0 };
      return { ...base, days };
    };
    expect(best(edit, (next) => streaks(next, today))).toBeLessThan(10);
    const next = edit();
    const edited = next.days;
    // Same answer as a cold derive over fresh copies of every object.
    const cold: AppData = { ...next, days: next.days.map((d) => ({ ...d })), sessions: next.sessions.map((s) => ({ ...s })) };
    expect([...closedDates(next, today)].sort()).toEqual([...closedDates(cold, today)].sort());
    expect(streaks(next, today)).toEqual(streaks(cold, today));
    expect(closedDates(next, today).has(edited[edited.length - 3]!.date)).toBe(false);
  });

  it("finds AMRAP PRs in a single pass with the same results", () => {
    const prs = amrapPrs(data.sessions);
    expect(prs.length).toBeGreaterThan(0);
    expect(amrapPrs(data.sessions, "2020-01-01").every((p) => p.date <= "2020-01-01")).toBe(true);
    expect(best(() => [...data.sessions], (sessions) => amrapPrs(sessions))).toBeLessThan(25);
  });
});

describe("ten years of data with a new plan every 15 weeks (SPEC §6.4)", () => {
  /** The same history read under ~35 plans: every date resolves its plan. */
  const withPlans = (): AppData => {
    const data = fixture();
    let s = data.settings;
    for (let d = addDays(start, 105), i = 0; d < today; d = addDays(d, 105), i++)
      s = startNewCycle(s, [{ ...data.sessions[0]!, date: addDays(d, -1), plannedFor: null }], addDays(d, -3), `p${i}`)?.settings ?? s;
    return { ...data, settings: s };
  };
  const data = withPlans();

  it("derives the model, streaks and achievements within the same budget", () => {
    expect(data.settings.program.earlierPlans!.length).toBeGreaterThan(30);
    const warm = withPlans();
    buildModel(warm, today);
    streaks(warm, today);
    achievements(warm, today);
    expect(best(fresh(data), (d) => buildModel(d, today))).toBeLessThan(50);
    expect(best(fresh(data), (d) => streaks(d, today))).toBeLessThan(50);
    expect(best(fresh(data), (d) => achievements(d, today))).toBeLessThan(50);
    expect(best(fresh(data), (d) => buildSession(today, d))).toBeLessThan(25);
  });
});
