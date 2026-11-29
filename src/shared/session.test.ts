import { describe, expect, it } from "vitest";
import { defaultSettings } from "./defaults";
import { buildModel } from "./insights";
import { achievements, checklist, streaks, type AppData } from "./gamify";
import { emptyDayLog, type BlockExercise, type Exercise, type MaxEntry, type Session, type SetEntry } from "./schemas";
import {
  accessoryHint,
  allLogged,
  blankSet,
  blockComplete,
  blockCounts,
  buildSession,
  buildSessionFrom,
  isSessionStarted,
  isStrengthStarted,
  resetStrength,
  strengthCounts,
  strengthVolume,
  templateSource,
  defaultTarget,
  effectiveTargetWeight,
  effectiveBlockExercise,
  effectiveMeasure,
  effectiveSession,
  isWeighted,
  logAtTargets,
  loggedWeightFor,
  needsLoadBeforeLogging,
  nextSession,
  nextSetAfter,
  planChanged,
  planMatches,
  planSignature,
  sessionCounts,
  savedAfterEdit,
  sessionVolume,
  setsForAddedExercise,
  shownLoad,
} from "./session";
import { addDays } from "./dates";
import { moveToSection } from "./sessionStructure";

const ids = { bench: 1, deadlift: 2, backSquat: 3, frontSquat: 4, strictPress: 5 };
const settings = { ...defaultSettings(ids, "2026-11-01"), onboarded: true };
const exercises: Exercise[] = [
  { id: 1, name: "Bench press", category: "primary", tracksMax: true, measure: "reps", weighted: true, archived: false },
  { id: 2, name: "Deadlift", category: "primary", tracksMax: true, measure: "reps", weighted: true, archived: false },
  { id: 10, name: "Dumbbell fly", category: "accessory", tracksMax: false, measure: "reps", weighted: true, archived: false },
  { id: 11, name: "Hollow hold", category: "core", tracksMax: false, measure: "seconds", weighted: true, archived: false },
];
const maxEntries: MaxEntry[] = [
  { id: 1, exerciseId: 1, date: "2026-11-01", valueLb: 315, source: "initial", note: null, createdAt: "2026-11-01T00:00:00Z" },
];
/** `accessoryHint`'s option for a weighted exercise. */
const W = { weighted: true };

describe("buildSession", () => {
  it("calculates Monday's bench from the max (week 1)", () => {
    const s = buildSession("2026-11-02", { settings, exercises, maxEntries, sessions: [] });
    expect(s.label).toBe("Push");
    expect([s.cycle, s.week, s.deload]).toEqual([1, 1, false]);
    const sets = s.blocks[0]!.exercises[0]!.sets;
    // 315 × pct × 0.9 rounded to 5
    expect(sets.map((x) => x.targetWeight)).toEqual([240, 225, 215, 200]);
    expect(sets.map((x) => x.amrap)).toEqual([false, false, false, true]);
  });

  it("carries accessories + supersets from the last same-weekday session, deloading at 80%", () => {
    const prior: Session = {
      ...buildSession("2026-11-23", { settings, exercises, maxEntries, sessions: [] }),
      blocks: [
        {
          id: "b",
          kind: "accessory",
          exercises: [
            {
              exerciseId: 10,
              measure: "reps",
              sets: [
                { id: "s1", targetReps: 12, targetWeight: 40, reps: 12, weight: 50, done: true, amrap: false, appliedProgressionLb: null },
              ],
            },
            {
              exerciseId: 11,
              measure: "seconds",
              sets: [
                {
                  id: "s2",
                  targetReps: 30,
                  targetWeight: null,
                  reps: 45,
                  weight: null,
                  done: true,
                  amrap: false,
                  appliedProgressionLb: null,
                },
              ],
            },
          ],
        },
      ],
    };
    const normal = buildSession("2026-12-07", { settings, exercises, maxEntries, sessions: [prior] });
    const acc = normal.blocks.find((b) => b.kind === "accessory")!;
    expect(acc.exercises).toHaveLength(2); // superset preserved
    expect(acc.exercises[0]!.sets[0]!.targetWeight).toBe(50);
    // Targets carry over, not what was done (45 s held against a 30 s target stays a 30 s target).
    expect(acc.exercises[1]!.sets[0]!.targetReps).toBe(30);

    const deload = buildSession("2026-11-30", { settings, exercises, maxEntries, sessions: [prior] });
    expect(deload.deload).toBe(true);
    expect(deload.blocks.find((b) => b.kind === "accessory")!.exercises[0]!.sets[0]!.targetWeight).toBe(40);
    expect(deload.blocks[0]!.exercises[0]!.sets.map((x) => x.targetReps)).toEqual([10, 10, 10, 10]);
  });

  it("makes light accessories lighter on a deload instead of rounding back up", () => {
    const set = (weight: number) => ({
      id: `w${weight}`,
      targetReps: 12,
      targetWeight: weight,
      reps: 12,
      weight,
      done: true,
      amrap: false,
      appliedProgressionLb: null,
    });
    const prior: Session = {
      ...buildSession("2026-11-23", { settings, exercises, maxEntries, sessions: [] }),
      blocks: [{ id: "b", kind: "accessory", exercises: [{ exerciseId: 10, measure: "reps", sets: [50, 10, 5, 4, 3, 2.5, 0].map(set) }] }],
    };
    const deload = buildSession("2026-11-30", { settings, exercises, maxEntries, sessions: [prior] });
    const weights = deload.blocks.find((b) => b.kind === "accessory")!.exercises[0]!.sets.map((s) => s.targetWeight);
    // 80% rounded to 5 lb where that is lighter; otherwise a 2.5 lb increment, then one 2.5 lb step, never below 0.
    expect(weights).toEqual([40, 7.5, 2.5, 2.5, 2.5, 0, 0]);
  });

  it("has no main lift on the carry day", () => {
    const s = buildSession("2026-11-06", { settings, exercises, maxEntries, sessions: [] });
    expect(s.label).toBe("Carries & pull");
    expect(s.blocks).toHaveLength(0);
  });
});

describe("checklist & streaks", () => {
  const full = (date: string) => ({
    ...emptyDayLog(date),
    weightLb: 200,
    calories: 3000,
    steps: 16000,
    metconDone: true,
    zone2Done: true,
  });

  it("schedules items by weekday", () => {
    expect(checklist("2026-11-08", full("2026-11-08"), undefined, settings).map((i) => i.key)).toEqual(["morning", "fuel", "steps"]); // Sunday
    expect(checklist("2026-11-02", full("2026-11-02"), undefined, settings).map((i) => i.key)).toEqual([
      "morning",
      "fuel",
      "steps",
      "lift",
      "metcon",
      "zone2",
    ]);
  });

  it("counts a streak and doesn't break it for an in-progress today", () => {
    // Saturday + Sunday closed (no lifting days).
    const data: AppData = {
      settings,
      days: [full("2026-11-07"), full("2026-11-08"), { ...emptyDayLog("2026-11-09"), weightLb: 200 }],
      exercises,
      maxEntries,
      sessions: [],
    };
    expect(streaks(data, "2026-11-09")).toEqual({ current: 2, best: 2, todayClosed: false });
    expect(achievements(data, "2026-11-09").some((a) => a.key === "close-1")).toBe(true);
  });
});

describe("buildModel", () => {
  it("bases today's targets on yesterday so logging food doesn't move them", () => {
    const days = Array.from({ length: 20 }, (_, i) => ({ ...emptyDayLog(addDays("2026-11-02", i)), weightLb: 200, calories: 3000 }));
    const data: AppData = { settings, days, exercises, maxEntries, sessions: [] };
    const today = "2026-11-21";
    const a = buildModel(data, today).targets.recommendation!.calories;
    const b = buildModel({ ...data, days: [...days, { ...emptyDayLog(today), weightLb: 200, calories: 900 }] }, today).targets
      .recommendation!.calories;
    expect(a).toBe(b);
    expect(a).toBe(3000);
  });
});

describe("skipping an accessory today", () => {
  const set = (weight: number, reps: number, done = true) => ({
    id: `s${weight}-${reps}`,
    targetReps: reps,
    targetWeight: weight,
    reps: done ? reps : null,
    weight: done ? weight : null,
    done,
    amrap: false,
    appliedProgressionLb: null,
  });
  const withAccessories = (date: string, exercises: Session["blocks"][number]["exercises"]): Session => ({
    ...buildSession(date, { settings, exercises: [], maxEntries: [], sessions: [] }),
    blocks: [{ id: `b-${date}`, kind: "accessory", exercises }],
  });

  it("keeps a skipped exercise on next week's plan, prefilled from its last real performance", () => {
    const done = withAccessories("2026-11-09", [
      { exerciseId: 10, measure: "reps", sets: [set(50, 12)] },
      { exerciseId: 11, measure: "seconds", sets: [{ ...set(0, 45), weight: null, targetWeight: null }] },
    ]);
    const skipped = withAccessories("2026-11-16", [
      { exerciseId: 10, measure: "reps", sets: [set(55, 12, false)], skipped: true },
      { exerciseId: 11, measure: "seconds", sets: [{ ...set(0, 50), weight: null, targetWeight: null }] },
    ]);
    const next = buildSession("2026-11-23", { settings, exercises, maxEntries, sessions: [done, skipped] });
    const acc = next.blocks.find((b) => b.kind === "accessory")!;
    expect(acc.exercises.map((e) => e.exerciseId)).toEqual([10, 11]);
    expect(acc.exercises[0]!.skipped).toBeUndefined();
    // From Nov 9 (the last time it was done), not the skipped prefill of 55.
    expect(acc.exercises[0]!.sets.map((s) => [s.targetReps, s.targetWeight])).toEqual([[12, 50]]);
    expect(acc.exercises[1]!.sets[0]!.targetReps).toBe(50);
  });

  it("falls back to the skipped prefill when it was never done", () => {
    const skipped = withAccessories("2026-11-16", [{ exerciseId: 10, measure: "reps", sets: [set(55, 10, false)], skipped: true }]);
    const next = buildSession("2026-11-23", { settings, exercises, maxEntries, sessions: [skipped] });
    const ex = next.blocks.find((b) => b.kind === "accessory")!.exercises[0]!;
    expect([ex.skipped, ex.sets[0]!.targetReps, ex.sets[0]!.targetWeight]).toEqual([undefined, 10, 55]);
  });

  it("deloads the carried load relative to the session it comes from", () => {
    const done = withAccessories("2026-11-16", [{ exerciseId: 10, measure: "reps", sets: [set(50, 12)] }]);
    const skipped = withAccessories("2026-11-23", [{ exerciseId: 10, measure: "reps", sets: [set(50, 12, false)], skipped: true }]);
    const deload = buildSession("2026-11-30", { settings, exercises, maxEntries, sessions: [done, skipped] });
    expect(deload.blocks.find((b) => b.kind === "accessory")!.exercises[0]!.sets[0]!.targetWeight).toBe(40);
  });

  it("carries a skipped exercise's last real load only while it is weighted", () => {
    const done = withAccessories("2026-11-02", [{ exerciseId: 10, measure: "reps", sets: [set(50, 12)] }]);
    const skipped = withAccessories("2026-11-09", [{ exerciseId: 10, measure: "reps", sets: [set(55, 12, false)], skipped: true }]);
    const carried = (weighted: boolean) =>
      buildSession("2026-11-16", {
        settings,
        exercises: exercises.map((e) => (e.id === 10 ? { ...e, weighted } : e)),
        maxEntries,
        sessions: [done, skipped],
      }).blocks.find((b) => b.kind === "accessory")!.exercises[0]!.sets[0]!;
    expect([carried(true).targetReps, carried(true).targetWeight]).toEqual([12, 50]);
    expect([carried(false).targetReps, carried(false).targetWeight]).toEqual([12, null]);
  });

  it("leaves skipped exercises out of the volume", () => {
    const s = withAccessories("2026-11-16", [
      { exerciseId: 10, measure: "reps", sets: [set(50, 10)] },
      { exerciseId: 12, measure: "reps", sets: [set(100, 10)], skipped: true },
    ]);
    expect(sessionVolume(s)).toBe(500);
  });
});

describe("planMatches", () => {
  const ctx = { settings, exercises, maxEntries, sessions: [] as Session[] };

  it("matches a freshly built session, ignoring ids and added back-off sets", () => {
    const s = buildSession("2026-11-02", ctx);
    expect(planMatches(s, ctx)).toBe(true);
    const primary = s.blocks[0]!;
    const withBackoff: Session = {
      ...s,
      blocks: [
        { ...primary, exercises: [{ ...primary.exercises[0]!, sets: [...primary.exercises[0]!.sets, blankSet({ targetReps: 10 })] }] },
      ],
    };
    expect(planMatches(withBackoff, ctx)).toBe(true);
    // No main lift planned (carry day) and none saved.
    expect(planMatches(buildSession("2026-11-06", ctx), ctx)).toBe(true);
  });

  it("notices a new max, an edited program and a missing or extra main lift", () => {
    const s = buildSession("2026-11-02", ctx);
    const newMax: MaxEntry = { ...maxEntries[0]!, id: 2, valueLb: 335, createdAt: "2026-11-01T01:00:00Z" };
    expect(planMatches(s, { ...ctx, maxEntries: [...maxEntries, newMax] })).toBe(false);

    const weeks = settings.program.weeks.map((w, i) => (i === 0 ? { ...w, reps: [5, 5, 5, 5] } : w));
    expect(planMatches(s, { ...ctx, settings: { ...settings, program: { ...settings.program, weeks } } })).toBe(false);
    const noAmrap = { ...settings, program: { ...settings.program, amrapLastSet: false } };
    expect(planMatches(s, { ...ctx, settings: noAmrap })).toBe(false);

    expect(planMatches({ ...s, blocks: [] }, ctx)).toBe(false);
    const days = { ...settings.program.days, "1": { label: "Push", primaryExerciseId: null, progression: true } };
    expect(planMatches(s, { ...ctx, settings: { ...settings, program: { ...settings.program, days } } })).toBe(false);

    const fewer: Session = {
      ...s,
      blocks: [{ ...s.blocks[0]!, exercises: [{ ...s.blocks[0]!.exercises[0]!, sets: s.blocks[0]!.exercises[0]!.sets.slice(0, 3) }] }],
    };
    expect(planMatches(fewer, ctx)).toBe(false);
  });
});

describe("accessoryHint", () => {
  const sess = (
    date: string,
    sets: Array<[reps: number | null, target: number | null, weight: number | null, done: boolean]>,
    skipped?: boolean,
  ): Session => ({
    ...buildSession(date, { settings, exercises: [], maxEntries: [], sessions: [] }),
    blocks: [
      {
        id: `b-${date}`,
        kind: "accessory",
        exercises: [
          {
            exerciseId: 10,
            measure: "reps",
            skipped,
            sets: sets.map(([reps, targetReps, weight, done], i) =>
              blankSet({ id: `${date}-${i}`, reps, targetReps, weight, targetWeight: weight, done }),
            ),
          },
        ],
      },
    ],
  });

  it("suggests +increment when every logged set met its target reps", () => {
    const last = sess("2026-11-09", [
      [12, 12, 50, true],
      [13, 12, 50, true],
      [null, 12, 50, false], // not logged: doesn't count
    ]);
    expect(accessoryHint(10, "2026-11-16", [last], 5, W)).toEqual({
      kind: "increase",
      measure: "reps",
      lastWeight: 50,
      suggestedWeight: 55,
      reason: expect.stringContaining("+5 lb"),
    });
    expect(accessoryHint(10, "2026-11-16", [last], 2.5, W)?.suggestedWeight).toBe(52.5);
  });

  it("holds the load when a set fell short of its target", () => {
    const short = sess("2026-11-09", [
      [12, 12, 50, true],
      [10, 12, 50, true],
    ]);
    expect(accessoryHint(10, "2026-11-16", [short], 5, W)).toEqual({
      kind: "hold",
      measure: "reps",
      lastWeight: 50,
      suggestedWeight: 50,
      reason: "Missed reps at 50 lb on Nov 9 — hold",
    });
    // Hints off: no hold either.
    expect(accessoryHint(10, "2026-11-16", [short], 0, W)).toBeNull();
  });

  it("has no hint when a set had no load or target, or nothing was logged", () => {
    expect(accessoryHint(10, "2026-11-16", [sess("2026-11-09", [[12, null, 50, true]])], 5, W)).toBeNull();
    expect(accessoryHint(10, "2026-11-16", [sess("2026-11-09", [[12, 12, null, true]])], 5, W)).toBeNull();
    expect(accessoryHint(10, "2026-11-16", [], 5, W)).toBeNull();
    expect(accessoryHint(10, "2026-11-16", [sess("2026-11-09", [[12, 12, 50, true]])], 0, W)).toBeNull();
  });

  it("looks at the most recent non-skipped performance before the date", () => {
    const good = sess("2026-11-02", [[12, 12, 40, true]]);
    const short = sess("2026-11-09", [[8, 12, 50, true]]);
    const skipped = sess("2026-11-16", [[12, 12, 60, true]], true);
    const unlogged = sess("2026-11-17", [[null, 12, 60, false]]);
    expect(accessoryHint(10, "2026-11-23", [good, short, skipped, unlogged], 5, W)).toMatchObject({ kind: "hold", lastWeight: 50 }); // Nov 9 fell short
    expect(accessoryHint(10, "2026-11-09", [good, short, skipped, unlogged], 5, W)?.suggestedWeight).toBe(45); // before Nov 9
  });

  it("has no hint for an unweighted exercise, even with old loads logged", () => {
    const last = sess("2026-11-09", [[12, 12, 50, true]]);
    expect(accessoryHint(10, "2026-11-16", [last], 5, { weighted: false })).toBeNull();
    expect(accessoryHint(10, "2026-11-16", [last], 5, { weighted: true })?.kind).toBe("increase");
  });

  it("looks past a performance logged without a load (while unweighted) to the last one with a load", () => {
    const loaded = sess("2026-11-02", [[12, 12, 40, true]]);
    // Logged while unweighted: no load recorded, though the pre-filled target load is still there.
    const unloaded: Session = {
      ...sess("2026-11-09", []),
      blocks: [
        {
          id: "b",
          kind: "accessory",
          exercises: [
            { exerciseId: 10, measure: "reps", sets: [blankSet({ targetReps: 12, reps: 12, targetWeight: 25, weight: null, done: true })] },
          ],
        },
      ],
    };
    expect(accessoryHint(10, "2026-11-16", [loaded, unloaded], 5, W)).toMatchObject({
      kind: "increase",
      lastWeight: 40,
      suggestedWeight: 45,
      reason: "All reps at 40 lb on Nov 2 → +5 lb",
    });
    expect(accessoryHint(10, "2026-11-16", [unloaded], 5, W)).toBeNull();
    // Some sets with a load and some without: no hint (the load progression is unclear).
    expect(
      accessoryHint(
        10,
        "2026-11-16",
        [
          sess("2026-11-09", [
            [12, 12, 40, true],
            [12, 12, null, true],
          ]),
        ],
        5,
        W,
      ),
    ).toBeNull();
  });

  it("takes the measure from the entry that was logged when the exercise appears twice", () => {
    const twice: Session = {
      ...sess("2026-11-09", []),
      blocks: [
        {
          id: "a",
          kind: "accessory",
          exercises: [{ exerciseId: 10, measure: "reps", sets: [blankSet({ targetReps: 12, targetWeight: 25 })] }],
        },
        {
          id: "b",
          kind: "accessory",
          exercises: [
            {
              exerciseId: 10,
              measure: "seconds",
              sets: [blankSet({ targetReps: 30, reps: 30, targetWeight: 25, weight: 25, done: true })],
            },
          ],
        },
      ],
    };
    expect(accessoryHint(10, "2026-11-16", [twice], 5, W)).toMatchObject({
      measure: "seconds",
      reason: "Full duration at 25 lb on Nov 9 → +5 lb",
    });
  });

  describe("weighted time and distance", () => {
    const timed = (date: string, measure: "seconds" | "meters", sets: Array<[done: number, target: number, weight: number]>): Session => ({
      ...buildSession(date, { settings, exercises: [], maxEntries: [], sessions: [] }),
      blocks: [
        {
          id: `b-${date}`,
          kind: "accessory",
          exercises: [
            {
              exerciseId: 10,
              measure,
              sets: sets.map(([reps, targetReps, weight], i) =>
                blankSet({ id: `${date}-${i}`, reps, targetReps, weight, targetWeight: weight, done: true }),
              ),
            },
          ],
        },
      ],
    });

    it("suggests +increment when every hold lasted its target time at a load", () => {
      const hang = timed("2026-11-09", "seconds", [
        [30, 30, 25],
        [35, 30, 25],
      ]);
      expect(accessoryHint(10, "2026-11-16", [hang], 5, W)).toEqual({
        kind: "increase",
        measure: "seconds",
        lastWeight: 25,
        suggestedWeight: 30,
        reason: "Full duration at 25 lb on Nov 9 → +5 lb",
      });
    });

    it("holds when a hold or a carry fell short", () => {
      const hang = timed("2026-11-09", "seconds", [[20, 30, 25]]);
      expect(accessoryHint(10, "2026-11-16", [hang], 5, W)).toMatchObject({
        kind: "hold",
        suggestedWeight: 25,
        reason: "Short on duration at 25 lb on Nov 9 — hold",
      });
      const carry = timed("2026-11-09", "meters", [[30, 40, 70]]);
      expect(accessoryHint(10, "2026-11-16", [carry], 5, W)?.reason).toBe("Short on distance at 70 lb on Nov 9 — hold");
    });

    it("uses the increment from settings for a carry that went the full distance", () => {
      const carry = timed("2026-11-09", "meters", [[40, 40, 70]]);
      expect(accessoryHint(10, "2026-11-16", [carry], 10, W)).toMatchObject({
        kind: "increase",
        measure: "meters",
        suggestedWeight: 80,
        reason: "Full distance at 70 lb on Nov 9 → +10 lb",
      });
    });
  });
});

describe("isWeighted / setsForAddedExercise", () => {
  it("counts an exercise without the flag (or an unknown one) as weighted", () => {
    expect(isWeighted({ weighted: false })).toBe(false);
    expect(isWeighted({ weighted: true })).toBe(true);
    expect(isWeighted({} as Exercise)).toBe(true);
    expect(isWeighted(undefined)).toBe(true);
    expect(isWeighted(null)).toBe(true);
  });

  it("counts a main lift as weighted whatever its stored flag says", () => {
    expect(isWeighted({ weighted: false, tracksMax: true, category: "accessory" })).toBe(true);
    expect(isWeighted({ weighted: false, tracksMax: false, category: "primary" })).toBe(true);
    expect(isWeighted({ weighted: false, tracksMax: false, category: "core" })).toBe(false);
  });

  const plan = (date: string) => buildSession(date, { settings, exercises: [], maxEntries: [], sessions: [] });
  const withBlock = (date: string, exs: BlockExercise[], kind: "accessory" | "primary" = "accessory"): Session => ({
    ...plan(date),
    blocks: [{ id: `b-${date}`, kind, exercises: exs }],
  });
  const targets = (sets: ReadonlyArray<SetEntry>) => sets.map((s) => [s.targetReps, s.targetWeight]);
  const logged = (targetReps: number | null, reps: number, weight: number | null) =>
    blankSet({ targetReps, targetWeight: weight, reps, weight, done: true });
  const hang = { id: 20, measure: "seconds" as const, weighted: true };
  const carry = { id: 21, measure: "meters" as const, weighted: true };

  it("starts a new exercise at three sets of the measure's default target", () => {
    expect(defaultTarget("reps")).toBe(10);
    expect(targets(setsForAddedExercise(hang, plan("2026-11-16"), { settings, sessions: [] }))).toEqual([
      [30, null],
      [30, null],
      [30, null],
    ]);
    const run = { id: 22, measure: "meters" as const, weighted: false };
    expect(setsForAddedExercise(run, plan("2026-11-16"), { settings, sessions: [] }).map((s) => s.targetReps)).toEqual([40, 40, 40]);
  });

  it("pre-fills targets (not missed reps) and the load lifted; an unweighted exercise gets no load", () => {
    const prev = withBlock("2026-11-09", [
      { exerciseId: 20, measure: "seconds", sets: [logged(30, 35, 25), logged(30, 20, 25), logged(null, 40, 25)] },
    ]);
    const ctx = { settings, sessions: [prev] };
    expect(targets(setsForAddedExercise(hang, plan("2026-11-16"), ctx))).toEqual([
      [30, 25],
      [30, 25],
      [40, 25], // added without a target: carries what was done
    ]);
    expect(targets(setsForAddedExercise({ ...hang, weighted: false }, plan("2026-11-16"), ctx))).toEqual([
      [30, null],
      [30, null],
      [40, null],
    ]);
  });

  it("never pre-fills from a skipped performance, a main-lift block or the session itself", () => {
    const done = withBlock("2026-11-02", [{ exerciseId: 20, measure: "seconds", sets: [logged(30, 30, 20)] }]);
    const skipped = withBlock("2026-11-09", [
      { exerciseId: 20, measure: "seconds", sets: [blankSet({ targetReps: 45, targetWeight: 60 })], skipped: true },
    ]);
    const primary = withBlock("2026-11-10", [{ exerciseId: 20, measure: "seconds", sets: [logged(50, 50, 90)] }], "primary");
    const today = withBlock("2026-11-16", [{ exerciseId: 20, measure: "seconds", sets: [logged(60, 60, 99)] }]);
    const sets = setsForAddedExercise(hang, plan("2026-11-16"), { settings, sessions: [done, skipped, primary, today] });
    expect(targets(sets)).toEqual([[30, 20]]);
  });

  it("agrees with the session pre-fill for a carry last done only in a deload week", () => {
    // Default program: week 5 (Nov 30 – Dec 6) is the deload; Dec 4 and Dec 11 are Fridays.
    const deloadFriday = withBlock("2026-12-04", [{ exerciseId: 21, measure: "meters", sets: [logged(40, 30, 80), logged(40, 40, 80)] }]);
    expect(deloadFriday.deload).toBe(true);
    const library: Exercise[] = [
      ...exercises,
      { id: 21, name: "Farmer's carry", category: "carry", tracksMax: false, measure: "meters", weighted: true, archived: false },
    ];
    const next = buildSession("2026-12-11", { settings, exercises: library, maxEntries, sessions: [deloadFriday] });
    expect(next.deload).toBe(false);
    const prefilled = next.blocks.find((b) => b.kind === "accessory")!.exercises[0]!;
    expect(targets(prefilled.sets)).toEqual([
      [40, 100],
      [40, 100],
    ]);
    // Added by hand to the same day instead: the same sets (scaled back up from 80%, targets kept).
    expect(targets(setsForAddedExercise(carry, plan("2026-12-11"), { settings, sessions: [deloadFriday] }))).toEqual(
      targets(prefilled.sets),
    );
  });

  it("deloads into a deload week, and prefers a normal week's performance", () => {
    const normalFriday = withBlock("2026-11-27", [{ exerciseId: 21, measure: "meters", sets: [logged(40, 40, 100)] }]);
    const deloadFriday = withBlock("2026-12-04", [{ exerciseId: 21, measure: "meters", sets: [logged(40, 30, 80), logged(40, 40, 80)] }]);
    expect(plan("2026-12-04").deload).toBe(true);
    expect(targets(setsForAddedExercise(carry, plan("2026-12-04"), { settings, sessions: [normalFriday] }))).toEqual([[40, 80]]);
    expect(targets(setsForAddedExercise(carry, plan("2026-12-11"), { settings, sessions: [normalFriday, deloadFriday] }))).toEqual([
      [40, 100],
    ]);
  });
});

describe("loads of weighted and unweighted exercises", () => {
  const pending = blankSet({ targetReps: 10, targetWeight: 25 });

  it("logs an unweighted exercise's set without the target load it still holds", () => {
    expect(logAtTargets(pending, false)).toMatchObject({ done: true, reps: 10, weight: null, targetWeight: 25 });
    expect(logAtTargets(pending, true)).toMatchObject({ done: true, reps: 10, weight: 25 });
    expect(logAtTargets({ ...pending, weight: 30, reps: 8 }, true)).toMatchObject({ reps: 8, weight: 30 });
    expect(logAtTargets({ ...pending, weight: 30 }, false).weight).toBeNull();
    expect([loggedWeightFor(pending, true), loggedWeightFor(pending, false)]).toEqual([25, null]);
    expect([effectiveTargetWeight(pending, true), effectiveTargetWeight(pending, false)]).toEqual([25, null]);
  });

  it("shows an already-logged load as data, but no pending target load, once unweighted", () => {
    const done = { ...pending, done: true, reps: 10, weight: 30 };
    expect([shownLoad(done, false), shownLoad(done, true)]).toEqual([30, 30]);
    expect([shownLoad(pending, false), shownLoad(pending, true)]).toEqual([null, 25]);
    expect(shownLoad({ ...pending, done: true }, true)).toBeNull(); // logged without a load
  });

  it("counts no volume for a Pull-up pre-filled at 25 lb, made unweighted, then logged", () => {
    const pullups = (weighted: boolean): Session => ({
      ...buildSession("2026-11-16", { settings, exercises: [], maxEntries: [], sessions: [] }),
      blocks: [
        {
          id: "b",
          kind: "accessory",
          exercises: [{ exerciseId: 30, measure: "reps", sets: [logAtTargets(blankSet({ targetReps: 10, targetWeight: 25 }), weighted)] }],
        },
      ],
    });
    expect(sessionVolume(pullups(false))).toBe(0);
    expect(sessionVolume(pullups(true))).toBe(250);
  });

  it("asks for a load before one tap logs a weighted set that has none", () => {
    const none = blankSet({ targetReps: 10 });
    expect(needsLoadBeforeLogging(none, true)).toBe(true);
    expect(needsLoadBeforeLogging({ ...none, targetWeight: 0 }, true)).toBe(true);
    expect(needsLoadBeforeLogging({ ...none, targetWeight: 25 }, true)).toBe(false);
    expect(needsLoadBeforeLogging({ ...none, weight: 25 }, true)).toBe(false);
    expect(needsLoadBeforeLogging({ ...none, done: true }, true)).toBe(false); // unlogging needs nothing
    expect(needsLoadBeforeLogging(none, false)).toBe(false);
  });

  it("adds a set after the last one: its load only for a weighted exercise", () => {
    const legacy = blankSet({ targetReps: 10, targetWeight: 25, reps: 8, weight: 30, done: true });
    expect(nextSetAfter(legacy, false)).toMatchObject({ targetReps: 8, targetWeight: null, weight: null, done: false });
    expect(nextSetAfter(legacy, true)).toMatchObject({ targetReps: 8, targetWeight: 30, done: false });
    expect(nextSetAfter(blankSet({ targetReps: 12, targetWeight: 25 }), true)).toMatchObject({ targetReps: 12, targetWeight: 25 });
    expect(nextSetAfter(undefined, true)).toMatchObject({ targetReps: null, targetWeight: null });
    expect(nextSetAfter(legacy, true).id).not.toBe(legacy.id);
  });
});

describe("carrying numbers across weeks", () => {
  const set = (weight: number, target: number | null, reps: number | null, done = true) =>
    blankSet({ id: `s${weight}-${target}-${reps}`, targetReps: target, targetWeight: weight, reps, weight: done ? weight : null, done });
  const session = (date: string, ex: Session["blocks"][number]["exercises"]): Session => ({
    ...buildSession(date, { settings, exercises: [], maxEntries: [], sessions: [] }),
    blocks: [{ id: `b-${date}`, kind: "accessory", exercises: ex }],
  });
  const fly = (s: Session) => s.blocks.find((b) => b.kind === "accessory")!.exercises.find((e) => e.exerciseId === 10)!;
  // Default program: cycle starts Mon 2026-11-02, week 5 (Nov 30 – Dec 6) is the deload.

  it("keeps a missed rep from becoming next week's target", () => {
    const last = session("2026-11-09", [
      { exerciseId: 10, measure: "reps", sets: [set(50, 12, 10), set(50, null, 8)] }, // 2nd set added by the athlete
    ]);
    const next = buildSession("2026-11-16", { settings, exercises, maxEntries, sessions: [last] });
    expect(fly(next).sets.map((s) => [s.targetReps, s.targetWeight])).toEqual([
      [12, 50],
      [8, 50],
    ]);
  });

  it("never carries a deload load into a normal week after a skip", () => {
    const normal = session("2026-11-23", [{ exerciseId: 10, measure: "reps", sets: [set(50, 12, 12)] }]);
    const deload = session("2026-11-30", [{ exerciseId: 10, measure: "reps", sets: [set(40, 12, 12)] }]);
    expect(deload.deload).toBe(true);
    const skipped = session("2026-12-07", [{ exerciseId: 10, measure: "reps", sets: [set(50, 12, null, false)], skipped: true }]);
    const next = buildSession("2026-12-14", { settings, exercises, maxEntries, sessions: [normal, deload, skipped] });
    expect(fly(next).sets[0]!.targetWeight).toBe(50); // from Nov 23, not the deload's 40

    // Only a deload performance exists: its load is scaled back up (40 / 0.8 = 50).
    const onlyDeload = buildSession("2026-12-14", { settings, exercises, maxEntries, sessions: [deload, skipped] });
    expect(fly(onlyDeload).sets[0]!.targetWeight).toBe(50);
    // …and so is a deload week used as the template itself.
    const fromDeload = buildSession("2026-12-07", { settings, exercises, maxEntries, sessions: [deload] });
    expect(fly(fromDeload).sets[0]!.targetWeight).toBe(50);
  });

  it("pre-fills and deloads the load of a weighted hold and carry like any other accessory", () => {
    const loaded: Exercise[] = [
      ...exercises,
      { id: 20, name: "Weighted hang", category: "accessory", tracksMax: false, measure: "seconds", weighted: true, archived: false },
      { id: 21, name: "Farmer's carry", category: "carry", tracksMax: false, measure: "meters", weighted: true, archived: false },
    ];
    const normal = session("2026-11-23", [
      { exerciseId: 20, measure: "seconds", sets: [set(25, 30, 30)] },
      { exerciseId: 21, measure: "meters", sets: [set(100, 40, 40)] },
    ]);
    const ex = (s: Session, id: number) => s.blocks.find((b) => b.kind === "accessory")!.exercises.find((e) => e.exerciseId === id)!;
    const deload = buildSession("2026-11-30", { settings, exercises: loaded, maxEntries, sessions: [normal] });
    expect(deload.deload).toBe(true);
    expect([ex(deload, 20).sets[0]!.targetReps, ex(deload, 20).sets[0]!.targetWeight]).toEqual([30, 20]);
    expect([ex(deload, 21).sets[0]!.targetReps, ex(deload, 21).sets[0]!.targetWeight]).toEqual([40, 80]);
    const next = buildSession("2026-11-23", {
      settings,
      exercises: loaded,
      maxEntries,
      sessions: [session("2026-11-16", normal.blocks[0]!.exercises)],
    });
    expect(ex(next, 21).sets[0]!.targetWeight).toBe(100);
  });

  it("carries no load for an unweighted exercise (an old load stays in its own session)", () => {
    const bodyweight: Exercise[] = exercises.map((e) => (e.id === 10 ? { ...e, weighted: false } : e));
    const last = session("2026-11-09", [{ exerciseId: 10, measure: "reps", sets: [set(50, 12, 12)] }]);
    const next = buildSession("2026-11-16", { settings, exercises: bodyweight, maxEntries, sessions: [last] });
    expect(fly(next).sets.map((s) => [s.targetReps, s.targetWeight])).toEqual([[12, null]]);
    // Without the flag (an exercise saved before it existed) the load carries, as it always did.
    const legacy = exercises.map((e) => (e.id === 10 ? (({ weighted: _w, ...rest }) => rest)(e) : e)) as Exercise[];
    expect(fly(buildSession("2026-11-16", { settings, exercises: legacy, maxEntries, sessions: [last] })).sets[0]!.targetWeight).toBe(50);
  });

  it("counts only rep-measured sets toward volume, and an unloaded set as 0", () => {
    const s = session("2026-11-16", [
      { exerciseId: 10, measure: "reps", sets: [set(50, 10, 10)] },
      { exerciseId: 20, measure: "seconds", sets: [set(25, 30, 30)] },
      { exerciseId: 21, measure: "meters", sets: [set(100, 40, 40)] },
      { exerciseId: 22, measure: "reps", sets: [blankSet({ targetReps: 8, reps: 8, done: true })] },
    ]);
    expect(sessionVolume(s)).toBe(500);
  });

  it("bases the progression hint on the last normal week, against that session's targets", () => {
    const normal = session("2026-11-23", [{ exerciseId: 10, measure: "reps", sets: [set(50, 12, 12)] }]);
    const deload = session("2026-11-30", [{ exerciseId: 10, measure: "reps", sets: [set(40, 12, 12)] }]);
    expect(accessoryHint(10, "2026-12-07", [normal, deload], 5, W)?.suggestedWeight).toBe(55);
    const short = session("2026-11-23", [{ exerciseId: 10, measure: "reps", sets: [set(50, 12, 11)] }]);
    expect(accessoryHint(10, "2026-12-07", [short, deload], 5, W)).toMatchObject({ kind: "hold", suggestedWeight: 50 });
  });
});

describe("plan signature", () => {
  const ctx = { settings, exercises, maxEntries, sessions: [] as Session[] };

  it("is stored by buildSession and null without a main lift", () => {
    const s = buildSession("2026-11-02", ctx);
    expect(s.planSig).toBe(planSignature("2026-11-02", ctx));
    expect(typeof s.planSig).toBe("string");
    expect(buildSession("2026-11-06", ctx).planSig).toBeNull();
    expect(planSignature("2026-11-06", ctx)).toBeNull();
  });

  it("flags program and max changes, but not the athlete's own edits", () => {
    const s = buildSession("2026-11-02", ctx);
    expect(planChanged(s, ctx)).toBe(false);
    const primary = s.blocks[0]!;
    const edited: Session = {
      ...s,
      blocks: [
        {
          ...primary,
          exercises: [
            { ...primary.exercises[0]!, sets: primary.exercises[0]!.sets.map((x) => ({ ...x, targetWeight: 135, targetReps: 3 })) },
          ],
        },
      ],
    };
    expect(planChanged(edited, ctx)).toBe(false);
    expect(planChanged({ ...edited, blocks: [] }, ctx)).toBe(false);

    const newMax: MaxEntry = { ...maxEntries[0]!, id: 2, valueLb: 335, createdAt: "2026-11-01T01:00:00Z" };
    expect(planChanged(s, { ...ctx, maxEntries: [...maxEntries, newMax] })).toBe(true);
    const noAmrap = { ...settings, program: { ...settings.program, amrapLastSet: false } };
    expect(planChanged(s, { ...ctx, settings: noAmrap })).toBe(true);
    // A day that had no main lift gains one.
    const days = { ...settings.program.days, "5": { label: "Carries", primaryExerciseId: 1, progression: false } };
    expect(
      planChanged(buildSession("2026-11-06", ctx), { ...ctx, settings: { ...settings, program: { ...settings.program, days } } }),
    ).toBe(true);
  });

  it("falls back to comparing sets for sessions saved before the signature existed", () => {
    const { planSig: _sig, ...legacy } = buildSession("2026-11-02", ctx);
    expect(planChanged(legacy, ctx)).toBe(false);
    const newMax: MaxEntry = { ...maxEntries[0]!, id: 2, valueLb: 335, createdAt: "2026-11-01T01:00:00Z" };
    expect(planChanged(legacy, { ...ctx, maxEntries: [...maxEntries, newMax] })).toBe(true);
  });
});

describe("sessionCounts", () => {
  it("counts logged and total sets, leaving out skipped exercises", () => {
    const s: Session = {
      ...buildSession("2026-11-06", { settings, exercises: [], maxEntries: [], sessions: [] }),
      blocks: [
        {
          id: "a",
          kind: "accessory",
          exercises: [
            { exerciseId: 10, measure: "reps", sets: [blankSet({ done: true }), blankSet()] },
            { exerciseId: 11, measure: "seconds", sets: [blankSet({ done: true }), blankSet({ done: true })], skipped: true },
          ],
        },
        { id: "b", kind: "accessory", exercises: [{ exerciseId: 12, measure: "reps", sets: [blankSet({ done: true })] }] },
      ],
    };
    expect(sessionCounts(s)).toEqual({ done: 2, total: 3 });
    // The session's counts are its blocks' counts, added up.
    expect(s.blocks.map(blockCounts)).toEqual([
      { done: 1, total: 2 },
      { done: 1, total: 1 },
    ]);
  });
});

describe("blockComplete", () => {
  const done = () => blankSet({ done: true });
  const block = (
    exs: Array<{ sets: SetEntry[]; skipped?: boolean }>,
    extra: Partial<Session["blocks"][number]> = {},
  ): Session["blocks"][number] => ({
    id: "b",
    kind: "accessory",
    exercises: exs.map((e, i) => ({ exerciseId: 10 + i, measure: "reps" as const, ...e })),
    ...extra,
  });

  it("is every set logged, and at least one — the rule Finish is offered by", () => {
    expect(allLogged({ done: 3, total: 3 })).toBe(true);
    expect(allLogged({ done: 2, total: 3 })).toBe(false);
    expect(allLogged({ done: 0, total: 0 })).toBe(false);
    expect(blockComplete(block([{ sets: [done(), done()] }]))).toBe(true);
    expect(blockComplete(block([{ sets: [done(), blankSet()] }]))).toBe(false);
    // Nothing to log isn't done.
    expect(blockComplete(block([{ sets: [] }]))).toBe(false);
  });

  it("takes a superset as a whole", () => {
    expect(blockComplete(block([{ sets: [done()] }, { sets: [done(), done()] }]))).toBe(true);
    expect(blockComplete(block([{ sets: [done()] }, { sets: [done(), blankSet()] }]))).toBe(false);
  });

  it("counts a skipped member for nothing, and a block skipped entirely isn't complete", () => {
    expect(blockComplete(block([{ sets: [done()] }, { sets: [blankSet()], skipped: true }]))).toBe(true);
    expect(blockComplete(block([{ sets: [done()], skipped: true }]))).toBe(false);
    expect(blockComplete(block([{ sets: [done()] }], { kind: "primary", skipped: true }))).toBe(false);
  });
});

describe("skipping the main lift", () => {
  const ctx = { settings, exercises, maxEntries, sessions: [] as Session[] };
  const skipMain = (s: Session): Session => ({ ...s, blocks: s.blocks.map((b) => (b.kind === "primary" ? { ...b, skipped: true } : b)) });

  it("leaves its sets out of the counts and the volume", () => {
    const s = buildSession("2026-11-02", ctx);
    const withAccessory: Session = {
      ...s,
      blocks: [
        ...s.blocks.map((b) => ({
          ...b,
          exercises: b.exercises.map((e) => ({ ...e, sets: e.sets.map((x) => ({ ...x, done: true, reps: 6 })) })),
        })),
        {
          id: "acc",
          kind: "accessory",
          exercises: [{ exerciseId: 10, measure: "reps", sets: [blankSet({ done: true, reps: 10, weight: 50 }), blankSet()] }],
        },
      ],
    };
    expect(sessionCounts(withAccessory)).toEqual({ done: 5, total: 6 });
    const skipped = skipMain(withAccessory);
    expect(sessionCounts(skipped)).toEqual({ done: 1, total: 2 });
    expect(sessionVolume(skipped)).toBe(500);
    // Nothing else to log: a session with only the skipped main lift has no open sets to finish.
    expect(sessionCounts(skipMain(s))).toEqual({ done: 0, total: 0 });
  });

  it("is not a plan change", () => {
    const s = buildSession("2026-11-02", ctx);
    expect(planChanged(skipMain(s), ctx)).toBe(false);
    const { planSig: _sig, ...legacy } = skipMain(s);
    expect(planChanged(legacy, ctx)).toBe(false);
  });
});

describe("buildSessionFrom (do this session today)", () => {
  const ctx = { settings, exercises, maxEntries, sessions: [] as Session[] };

  it("saves the source day's plan under the target date", () => {
    // Monday's bench, done on Sunday.
    const s = buildSessionFrom("2026-11-09", "2026-11-08", ctx);
    const monday = buildSession("2026-11-09", ctx);
    expect(s.date).toBe("2026-11-08");
    expect(s.plannedFor).toBe("2026-11-09");
    expect(s.label).toBe(monday.label);
    expect([s.cycle, s.week, s.deload, s.primaryMaxLb]).toEqual([monday.cycle, monday.week, monday.deload, monday.primaryMaxLb]);
    expect(s.blocks[0]!.exercises[0]!.sets.map((x) => [x.targetReps, x.targetWeight, x.amrap])).toEqual(
      monday.blocks[0]!.exercises[0]!.sets.map((x) => [x.targetReps, x.targetWeight, x.amrap]),
    );
    expect(s.planSig).toBe(monday.planSig);
    // The plan check follows the source day, not the date it was moved to.
    expect(planChanged(s, ctx)).toBe(false);
    expect(planMatches(s, ctx)).toBe(true);
    // Same day: nothing moved.
    expect(buildSessionFrom("2026-11-09", "2026-11-09", ctx).plannedFor).toBeNull();
  });

  it("carries the source day's accessories, and later counts as a session of that day type", () => {
    const lastMonday: Session = {
      ...buildSession("2026-11-02", ctx),
      blocks: [
        {
          id: "acc",
          kind: "accessory",
          exercises: [{ exerciseId: 10, measure: "reps", sets: [blankSet({ targetReps: 12, weight: 50, reps: 12, done: true })] }],
        },
      ],
    };
    const moved = buildSessionFrom("2026-11-09", "2026-11-08", { ...ctx, sessions: [lastMonday] });
    const acc = moved.blocks.find((b) => b.kind === "accessory")!;
    expect(acc.exercises[0]!.sets.map((x) => [x.targetReps, x.targetWeight])).toEqual([[12, 50]]);
    // The Sunday session (a Monday plan) is the template for the next Monday.
    const done: Session = {
      ...moved,
      blocks: [
        {
          id: "acc2",
          kind: "accessory",
          exercises: [{ exerciseId: 10, measure: "reps", sets: [blankSet({ targetReps: 12, weight: 55, reps: 12, done: true })] }],
        },
      ],
    };
    const next = buildSession("2026-11-16", { ...ctx, sessions: [lastMonday, done] });
    expect(next.blocks.find((b) => b.kind === "accessory")!.exercises[0]!.sets[0]!.targetWeight).toBe(55);
  });
});

describe("nextSession", () => {
  it("is the next program day after today, with its lift and week", () => {
    // Program starts Mon Nov 2; Mon–Thu have main lifts, Fri is carries.
    expect(nextSession("2026-11-01", { settings, exercises })).toEqual({
      date: "2026-11-02",
      label: "Push",
      liftName: "Bench press",
      weekLabel: settings.program.weeks[0]!.label,
    });
    expect(nextSession("2026-11-02", { settings, exercises })).toMatchObject({ date: "2026-11-03", liftName: "Deadlift" });
    // Friday → the carry day has no main lift.
    expect(nextSession("2026-11-05", { settings, exercises })).toMatchObject({ date: "2026-11-06", liftName: null });
    // Weekend → Monday of week 2.
    expect(nextSession("2026-11-07", { settings, exercises })).toMatchObject({
      date: "2026-11-09",
      weekLabel: settings.program.weeks[1]!.label,
    });
  });

  it("passes over a day whose session was done early, and gives up after 14 days", () => {
    const early = { ...buildSessionFrom("2026-11-09", "2026-11-08", { settings, exercises, maxEntries, sessions: [] }) };
    expect(nextSession("2026-11-08", { settings, exercises, sessions: [early] })).toMatchObject({ date: "2026-11-10" });
    const noDays = { ...settings, program: { ...settings.program, days: {} } };
    expect(nextSession("2026-11-08", { settings: noDays, exercises })).toBeNull();
    // Before the first cycle starts, nothing is scheduled.
    const late = { ...settings, program: { ...settings.program, cycleStartDate: "2027-01-04" } };
    expect(nextSession("2026-11-08", { settings: late, exercises })).toBeNull();
  });
});

describe("changing an exercise's measure", () => {
  // Exercise 30 used to be counted in reps; it is now timed (or a distance).
  const library = (measure: "reps" | "seconds" | "meters", weighted = true): Exercise[] => [
    ...exercises,
    { id: 30, name: "Sled push", category: "accessory", tracksMax: false, measure, weighted, archived: false },
  ];
  const logged = (targetReps: number, reps: number, weight: number | null) =>
    blankSet({ targetReps, targetWeight: weight, reps, weight, done: true });
  const withAcc = (date: string, ex: BlockExercise, extra: Partial<Session> = {}): Session => ({
    ...buildSession(date, { settings, exercises: [], maxEntries: [], sessions: [] }),
    blocks: [{ id: `b-${date}`, kind: "accessory", exercises: [ex] }],
    ...extra,
  });
  const repsMonday = withAcc("2026-11-09", {
    exerciseId: 30,
    measure: "reps",
    sets: [logged(12, 12, 90), logged(12, 10, 90), logged(12, 12, 95)],
  });
  const targets = (sets: ReadonlyArray<SetEntry>) => sets.map((s) => [s.targetReps, s.targetWeight]);
  const prefill = (measure: "reps" | "seconds" | "meters", weighted = true, sessions = [repsMonday]) =>
    buildSession("2026-11-16", { settings, exercises: library(measure, weighted), maxEntries, sessions }).blocks.find(
      (b) => b.kind === "accessory",
    )!.exercises[0]!;

  it("pre-fills next week in the new measure: the set count and loads carry, targets reset", () => {
    expect(targets(prefill("reps").sets)).toEqual([
      [12, 90],
      [12, 90],
      [12, 95],
    ]);
    const timed = prefill("seconds");
    expect(timed.measure).toBe("seconds");
    expect(targets(timed.sets)).toEqual([
      [30, 90],
      [30, 90],
      [30, 95],
    ]);
    expect(prefill("meters").sets.map((s) => s.targetReps)).toEqual([40, 40, 40]);
    // Made unweighted along the way: no load either.
    expect(targets(prefill("seconds", false).sets)).toEqual([
      [30, null],
      [30, null],
      [30, null],
    ]);
    // The past session keeps what was done.
    expect(repsMonday.blocks[0]!.exercises[0]!.measure).toBe("reps");
  });

  it("carries targets again once it has been done in the new measure", () => {
    const timedMonday = withAcc("2026-11-16", { exerciseId: 30, measure: "seconds", sets: [logged(45, 45, 90)] });
    const next = buildSession("2026-11-23", { settings, exercises: library("seconds"), maxEntries, sessions: [repsMonday, timedMonday] });
    expect(targets(next.blocks.find((b) => b.kind === "accessory")!.exercises[0]!.sets)).toEqual([[45, 90]]);
  });

  it("resets the targets of a skipped exercise carried from a performance in the old measure", () => {
    const skipped = withAcc("2026-11-16", { exerciseId: 30, measure: "reps", skipped: true, sets: [blankSet({ targetReps: 12 })] });
    const next = buildSession("2026-11-23", { settings, exercises: library("seconds"), maxEntries, sessions: [repsMonday, skipped] });
    const ex = next.blocks.find((b) => b.kind === "accessory")!.exercises[0]!;
    expect(ex.measure).toBe("seconds");
    expect(targets(ex.sets)).toEqual([
      [30, 90],
      [30, 90],
      [30, 95],
    ]);
  });

  it("adds it by hand the same way: set count and loads from last time, the new measure's targets", () => {
    const ctx = { settings, sessions: [repsMonday] };
    const into = buildSession("2026-11-17", { settings, exercises: [], maxEntries: [], sessions: [] });
    expect(targets(setsForAddedExercise({ id: 30, measure: "seconds", weighted: true }, into, ctx))).toEqual([
      [30, 90],
      [30, 90],
      [30, 95],
    ]);
    expect(targets(setsForAddedExercise({ id: 30, measure: "meters", weighted: false }, into, ctx))).toEqual([
      [40, null],
      [40, null],
      [40, null],
    ]);
    expect(targets(setsForAddedExercise({ id: 30, measure: "reps", weighted: true }, into, ctx))[0]).toEqual([12, 90]);
  });

  it("gives no progression hint from a performance in another measure", () => {
    const allMet = withAcc("2026-11-09", { exerciseId: 30, measure: "reps", sets: [logged(12, 12, 90)] });
    expect(accessoryHint(30, "2026-11-16", [allMet], 5, { weighted: true, measure: "reps" })?.suggestedWeight).toBe(95);
    expect(accessoryHint(30, "2026-11-16", [allMet], 5, { weighted: true, measure: "seconds" })).toBeNull();
    // An older performance in the current measure still counts (looks past the other measure).
    const olderTimed = withAcc("2026-11-02", { exerciseId: 30, measure: "seconds", sets: [logged(30, 20, 70)] });
    expect(accessoryHint(30, "2026-11-16", [allMet, olderTimed], 5, { weighted: true, measure: "seconds" })).toMatchObject({
      kind: "hold",
      measure: "seconds",
      lastWeight: 70,
    });
  });

  describe("a saved session (shown in the current measure, never rewritten)", () => {
    const today = "2026-11-16";
    const open = withAcc(today, {
      exerciseId: 30,
      measure: "reps",
      sets: [blankSet({ id: "a", targetReps: 12, targetWeight: 90 }), blankSet({ id: "b", targetReps: 8, targetWeight: 95, reps: 7 })],
    });
    const stored = open.blocks[0]!.exercises[0]!;

    it("shows an exercise with nothing logged in the new measure: default targets, same sets and loads", () => {
      const ex = effectiveBlockExercise(stored, { measure: "seconds" });
      expect(ex.measure).toBe("seconds");
      expect(ex.sets.map((s) => [s.id, s.targetReps, s.targetWeight, s.reps])).toEqual([
        ["a", 30, 90, null],
        ["b", 30, 95, null],
      ]);
      expect(effectiveMeasure(stored, { measure: "meters" })).toBe("meters");
      // The saved block is untouched: flipping back shows its own targets again.
      expect(stored.measure).toBe("reps");
      expect(effectiveBlockExercise(stored, { measure: "reps" })).toBe(stored);
      expect(effectiveBlockExercise(stored, undefined)).toBe(stored);
    });

    it("keeps the measure of an exercise with a logged set, a completed session and the main lift", () => {
      const started: BlockExercise = { exerciseId: 30, measure: "reps", sets: [logged(12, 12, 90), blankSet({ targetReps: 12 })] };
      expect(effectiveBlockExercise(started, { measure: "seconds" })).toBe(started);
      const lib = library("seconds");
      const done = { ...open, completedAt: "2026-11-16T18:00:00Z" };
      expect(effectiveSession(done, lib)).toBe(done);
      const main: Session = { ...open, blocks: [{ ...open.blocks[0]!, kind: "primary" }] };
      expect(effectiveSession(main, lib)).toBe(main);
      expect(effectiveSession(open, library("reps"))).toBe(open);
    });

    it("follows in any session not finished yet — yesterday's too — and only changes the blocks it shows differently", () => {
      const other: BlockExercise = { exerciseId: 10, measure: "reps", sets: [blankSet({ targetReps: 8 })] };
      const yesterday: Session = {
        ...open,
        date: addDays(today, -1),
        blocks: [{ id: "x", kind: "accessory", exercises: [other] }, ...open.blocks],
      };
      const lib = library("meters");
      const view = effectiveSession(yesterday, lib);
      expect(view.blocks[0]).toBe(yesterday.blocks[0]);
      expect(view.blocks[1]!.exercises[0]!.measure).toBe("meters");
      expect(view.blocks[1]!.exercises[0]!.sets.map((s) => s.targetReps)).toEqual([40, 40]);
      // Memoized: the same view for the same session and library.
      expect(effectiveSession(yesterday, lib)).toBe(view);
    });

    it("saves the shown measure and targets only for the exercise an edit touched", () => {
      const other: BlockExercise = { exerciseId: 30, measure: "reps", sets: [blankSet({ id: "c", targetReps: 6 })] };
      const two: Session = { ...open, blocks: [...open.blocks, { id: "y", kind: "accessory", exercises: [other] }] };
      const view = effectiveSession(two, library("seconds"));
      // Untouched (notes, finishing): saved exactly as stored.
      expect(savedAfterEdit({ ...view, notes: "felt good" }, view, two)).toEqual({ ...two, notes: "felt good" });
      // The first set logged: that block now holds the measure and targets it was logged at.
      const first = view.blocks[0]!.exercises[0]!;
      const logged1: Session = {
        ...view,
        blocks: [
          { ...view.blocks[0]!, exercises: [{ ...first, sets: [logAtTargets(first.sets[0]!, true), first.sets[1]!] }] },
          view.blocks[1]!,
        ],
      };
      const saved = savedAfterEdit(logged1, view, two);
      expect(saved.blocks[0]!.exercises[0]!.measure).toBe("seconds");
      expect(saved.blocks[0]!.exercises[0]!.sets.map((s) => [s.targetReps, s.reps, s.done])).toEqual([
        [30, 30, true],
        [30, null, false],
      ]);
      // The other block, untouched, still follows the exercise (stored as it was).
      expect(saved.blocks[1]).toBe(two.blocks[1]);
      // Moved by the edit (split out of a block), still untouched: stored as it was.
      const moved: Session = {
        ...view,
        blocks: [view.blocks[0]!, { id: "z", kind: "accessory", exercises: [view.blocks[1]!.exercises[0]!] }],
      };
      expect(savedAfterEdit(moved, view, two).blocks[1]!.exercises[0]).toBe(other);
      // Nothing shown differently: the edit as made.
      const plain = effectiveSession(two, library("reps"));
      const edit = { ...plain, notes: "x" };
      expect(savedAfterEdit(edit, plain, two)).toBe(edit);
    });
  });
});

describe("Core and rehab in the session (SPEC §6.5, §6.8)", () => {
  const ctx = (sessions: Session[]) => ({ settings, exercises, maxEntries, sessions });
  const logged = (id: string, reps: number, weight: number | null): SetEntry => ({
    id,
    targetReps: reps,
    targetWeight: weight,
    reps,
    weight,
    done: true,
    amrap: false,
    appliedProgressionLb: null,
  });
  const fly = (id = "f"): BlockExercise => ({ exerciseId: 10, measure: "reps", sets: [logged(`${id}1`, 12, 50)] });
  const hollow = (id = "h"): BlockExercise => ({ exerciseId: 11, measure: "seconds", sets: [logged(`${id}1`, 30, 10)] });
  const prior = (blocks: Session["blocks"], o: Partial<Session> = {}): Session => ({
    ...buildSession("2026-11-23", ctx([])),
    blocks,
    completedAt: "2026-11-23T18:00:00Z",
    ...o,
  });
  const shape = (s: Session) =>
    s.blocks.map((b) => `${b.kind}${b.section ? `:${b.section}` : ""}[${b.exercises.map((e) => e.exerciseId).join("|")}]`).join(" ");
  const NEXT_MON = "2026-12-07";
  /** Pre-fill as Train and Today file it: into Strength's subsections, Accessories then Core (SPEC §6.5). */
  const CORE = { core: true };

  it("pre-fill from a session saved before subsections: a block of core exercises only lands in Core (stored last); others stay", () => {
    const old = prior([
      { id: "h", kind: "accessory", exercises: [hollow()] },
      { id: "f", kind: "accessory", exercises: [fly()] },
      { id: "m", kind: "accessory", exercises: [fly("g"), hollow("i")] },
    ]);
    expect(shape(buildSession(NEXT_MON, ctx([old]), CORE))).toBe("primary[1] accessory[10] accessory[10|11] accessory:core[11]");
  });

  it("pre-fill without the subsections (no `core`, the default: the plan comparisons) is exactly as before: the template's order, no section written", () => {
    // The owner's Monday today: a core couplet between two accessories.
    const old = prior([
      { id: "f", kind: "accessory", exercises: [fly()] },
      { id: "c", kind: "accessory", exercises: [hollow(), hollow("j")] },
      { id: "m", kind: "accessory", exercises: [fly("g")] },
    ]);
    const next = buildSession(NEXT_MON, ctx([old]));
    expect(shape(next)).toBe("primary[1] accessory[10] accessory[11|11] accessory[10]");
    expect(next.blocks.every((b) => !("section" in b))).toBe(true);
    expect(shape(buildSession(NEXT_MON, ctx([old]), { core: false }))).toBe(shape(next));
    // A template filed into subsections (Core stored last) reads in its stored order, untagged.
    const tagged = prior([
      { id: "f", kind: "accessory", exercises: [fly()] },
      { id: "c", kind: "accessory", exercises: [hollow()], section: "core" },
      { id: "a", kind: "accessory", exercises: [fly("g")], section: "accessories" },
    ]);
    const fromTagged = buildSession(NEXT_MON, ctx([tagged]));
    expect(shape(fromTagged)).toBe("primary[1] accessory[10] accessory[11] accessory[10]");
    expect(buildSessionFrom(NEXT_MON, "2026-12-01", ctx([old])).blocks.every((b) => !("section" in b))).toBe(true);
  });

  it("pre-fill carries each block's subsection once it has one: the tag decides, not the category", () => {
    const tagged = prior([
      { id: "h", kind: "accessory", exercises: [hollow()] },
      { id: "f", kind: "accessory", exercises: [fly()], section: "core" },
    ]);
    expect(shape(buildSession(NEXT_MON, ctx([tagged]), CORE))).toBe("primary[1] accessory[11] accessory:core[10]");
  });

  it('every core block moved to Accessories by hand stays there: `section: "accessories"` carries, the legacy rule never fires again', () => {
    const legacy = prior([
      { id: "f", kind: "accessory", exercises: [fly()] },
      { id: "c", kind: "accessory", exercises: [hollow()] },
    ]);
    const first = buildSession(NEXT_MON, ctx([legacy]), CORE);
    expect(shape(first)).toBe("primary[1] accessory[10] accessory:core[11]");
    const core = first.blocks.find((b) => b.section === "core")!;
    const back = { ...moveToSection(first, core.id, "accessories"), completedAt: "2026-12-07T18:00:00Z" };
    expect(shape(back)).toBe("primary[1] accessory[10] accessory:accessories[11]");
    const after = buildSession("2026-12-14", ctx([legacy, back]), CORE);
    expect(shape(after)).toBe("primary[1] accessory[10] accessory:accessories[11]");
    expect(shape(buildSession("2026-12-21", ctx([legacy, back, { ...after, date: "2026-12-14", completedAt: "x" }]), CORE))).toBe(
      "primary[1] accessory[10] accessory:accessories[11]",
    );
  });

  it("Core carries forward like accessories: deload loads, a skipped exercise from its last real performance, the hint", () => {
    const normal = prior([{ id: "c", kind: "accessory", exercises: [fly()], section: "core" }]);
    const deload = buildSession("2026-11-30", ctx([normal]), CORE);
    const c = deload.blocks.find((b) => b.section === "core")!;
    expect(c.exercises[0]!.sets[0]!.targetWeight).toBe(40);
    const skipped = {
      ...prior([{ id: "c", kind: "accessory", exercises: [{ ...fly("z"), skipped: true, sets: [] }], section: "core" }]),
      date: "2026-11-30",
    };
    expect(
      buildSession(NEXT_MON, ctx([normal, skipped]), CORE).blocks.find((b) => b.section === "core")!.exercises[0]!.sets[0]!.targetWeight,
    ).toBe(50);
    expect(accessoryHint(10, NEXT_MON, [normal], 5, W)?.suggestedWeight).toBe(55);
  });

  it("rehab is never part of strength pre-fill: not copied, never a template, never a performance or a hint", () => {
    const strength = prior([{ id: "f", kind: "accessory", exercises: [fly()] }], { date: "2026-11-16" });
    const withRehab = prior([
      { id: "f", kind: "accessory", exercises: [fly("x")] },
      { id: "r", kind: "rehab", exercises: [{ ...fly("r"), sets: [logged("r1", 12, 90)] }], rehab: "knee" },
    ]);
    const next = buildSession(NEXT_MON, ctx([strength, withRehab]));
    expect(shape(next)).toBe("primary[1] accessory[10]");
    expect(next.blocks[1]!.exercises[0]!.sets[0]!.targetWeight).toBe(50);
    // A rehab-only session is no template: the strength session before it is.
    const onlyRehab = prior([{ id: "r", kind: "rehab", exercises: [{ ...fly("r"), sets: [logged("r1", 12, 90)] }], rehab: "knee" }]);
    expect(templateSource(NEXT_MON, ctx([strength, onlyRehab]))?.date).toBe("2026-11-16");
    expect(
      setsForAddedExercise(exercises[2]!, { date: NEXT_MON, plannedFor: null, deload: false }, ctx([onlyRehab])).map((s) => s.targetWeight),
    ).toEqual([null, null, null]);
    expect(accessoryHint(10, NEXT_MON, [onlyRehab], 5, W)).toBeNull();
  });

  const withRehabBlocks = (date: string, o: Partial<Session> = {}): Session => ({
    ...buildSession(date, ctx([])),
    blocks: [
      ...buildSession(date, ctx([])).blocks,
      { id: "r", kind: "rehab", exercises: [{ exerciseId: 10, measure: "reps", sets: [logged("r1", 12, 20)] }], rehab: "knee" },
    ],
    ...o,
  });

  it("strength counts, started and volume leave rehab out; the session's own counts and volume don't (as an older build's)", () => {
    const s = withRehabBlocks("2026-11-02");
    expect(sessionCounts(s)).toEqual({ done: 1, total: 5 });
    expect(strengthCounts(s)).toEqual({ done: 0, total: 4 });
    expect(isSessionStarted(s)).toBe(true);
    expect(isStrengthStarted(s)).toBe(false);
    expect(sessionVolume(s)).toBe(240);
    expect(strengthVolume(s)).toBe(0);
  });

  it("an exercise of rehab follows the exercise's current measure while nothing is logged, as accessories do", () => {
    const s = withRehabBlocks("2026-11-02");
    const open = {
      ...s,
      blocks: s.blocks.map((b) =>
        b.kind === "rehab" ? { ...b, exercises: b.exercises.map((e) => ({ ...e, sets: [{ ...e.sets[0]!, done: false }] })) } : b,
      ),
    };
    const lib = exercises.map((e) => (e.id === 10 ? { ...e, measure: "seconds" as const } : e));
    expect(effectiveSession(open, lib).blocks.find((b) => b.kind === "rehab")!.exercises[0]!.measure).toBe("seconds");
  });

  it("Do this session today moves strength only: the target day keeps its own rehab blocks", () => {
    const today = withRehabBlocks("2026-11-03", { notes: "knee ok" });
    const moved = buildSessionFrom("2026-11-09", "2026-11-03", ctx([]), today);
    expect(moved.plannedFor).toBe("2026-11-09");
    expect(moved.blocks.filter((b) => b.kind === "rehab")).toEqual(today.blocks.filter((b) => b.kind === "rehab"));
    expect(moved.blocks.filter((b) => b.kind === "primary")[0]!.exercises[0]!.exerciseId).toBe(
      buildSession("2026-11-09", ctx([])).blocks[0]!.exercises[0]!.exerciseId,
    );
    // Nothing to keep: exactly the move as before.
    const plain = buildSessionFrom("2026-11-09", "2026-11-03", ctx([]), session0("2026-11-03"));
    expect(Object.keys(plain)).toEqual(Object.keys(buildSessionFrom("2026-11-09", "2026-11-03", ctx([]))));
    expect(plain.blocks.map((b) => b.kind)).toEqual(["primary"]);
  });

  it("Reset to plan resets strength only: rebuilt from the day's plan, rehab and notes kept; nothing else left → delete", () => {
    expect(resetStrength(buildSession("2026-11-02", ctx([])), ctx([]))).toBeNull();
    const edited = withRehabBlocks("2026-11-02", { notes: "left knee", plannedFor: "2026-11-09", label: "Legs", completedAt: null });
    const reset = resetStrength(edited, ctx([]))!;
    expect(reset.notes).toBe("left knee");
    expect(reset.plannedFor).toBeUndefined();
    expect(reset.label).toBe("Push");
    expect(reset.blocks.map((b) => b.kind)).toEqual(["primary", "rehab"]);
    expect(reset.blocks[1]).toBe(edited.blocks[1]);
    const notesOnly = resetStrength({ ...buildSession("2026-11-02", ctx([])), notes: "x" }, ctx([]))!;
    expect(notesOnly.blocks.map((b) => b.kind)).toEqual(["primary"]);
  });

  it("rehab a session was cleared of stays cleared through Reset to plan and Do this session today", () => {
    const cleared = { ...buildSession("2026-11-02", ctx([])), rehabCleared: ["knee"] };
    expect(resetStrength(cleared, ctx([]))!.rehabCleared).toEqual(["knee"]);
    expect(buildSessionFrom("2026-11-09", "2026-11-02", ctx([]), cleared).rehabCleared).toEqual(["knee"]);
    expect("rehabCleared" in buildSessionFrom("2026-11-09", "2026-11-02", ctx([]), session0("2026-11-02"))).toBe(false);
  });
});

function session0(date: string): Session {
  return { date, label: "Pull", cycle: 1, week: 1, deload: false, primaryMaxLb: null, blocks: [], notes: "", completedAt: null };
}
