import { describe, expect, it } from "vitest";
import { emptyDayLog } from "./empty";
import type { DayLog } from "./schemas";
import {
  normalizeZone2Machine,
  sameZone2Machine,
  fillZone2Machine,
  shownZone2Machine,
  zone2Activities,
  zone2Activity,
  zone2Logged,
  zone2MachineFor,
  zone2MachineLabel,
  zone2Machines,
  ZONE2_CHANGE_MIN_SESSIONS,
  ZONE2_MAX_RATE,
  ZONE2_MIN_MINUTES,
  ZONE2_TREND_DAYS,
  ZONE2_TREND_SESSIONS,
  zone2AllFrom,
  zone2ChartedRate,
  zone2MachineKey,
  zone2Output,
  zone2Rate,
} from "./zone2";

const day = (date: string, p: Partial<DayLog> = {}): DayLog => ({ ...emptyDayLog(date), ...p });
const rode = (date: string, zone2Machine: string | null = null, p: Partial<DayLog> = {}) =>
  day(date, { zone2Done: true, zone2Minutes: 30, zone2Machine, ...p });
/** A day as an older build cached it: no machine (nor reading) at all. */
const legacy = (date: string) => {
  const { zone2Machine: _m, zone2Kcal: _k, ...d } = rode(date);
  return d as DayLog;
};

describe("machine names", () => {
  it("stores the common machines by key, whatever they're called, and the owner's own as typed", () => {
    expect(normalizeZone2Machine("Row")).toBe("row");
    expect(normalizeZone2Machine("  rowing ")).toBe("row");
    expect(normalizeZone2Machine("Cycling")).toBe("bike");
    expect(normalizeZone2Machine("SkiErg")).toBe("ski");
    expect(normalizeZone2Machine("ELLIPTICAL")).toBe("elliptical");
    expect(normalizeZone2Machine("  Assault   bike ")).toBe("Assault bike");
    expect(normalizeZone2Machine("   ")).toBeNull();
    expect(normalizeZone2Machine("\uD83D")).toBeNull(); // half an emoji: the server would refuse it
    // Cut to 40, never through a character.
    const long = normalizeZone2Machine(`${"x".repeat(39)}🚴 bike`)!;
    expect(long).toBe("x".repeat(39));
    expect(normalizeZone2Machine("y".repeat(60))).toHaveLength(40);
  });

  it("compares the owner's names loosely, and names the activity", () => {
    expect(sameZone2Machine("Assault bike", "assault  BIKE")).toBe(true);
    expect(sameZone2Machine("row", "Rowing")).toBe(true);
    expect(sameZone2Machine("row", "ski")).toBe(false);
    expect(zone2MachineLabel("row")).toBe("Row");
    expect(zone2MachineLabel("Assault bike")).toBe("Assault bike");
    expect([null, undefined, "bike", "row", "elliptical", "ski", "Assault bike"].map(zone2Activity)).toEqual([
      "Cycling",
      "Cycling",
      "Cycling",
      "Rowing",
      "Elliptical",
      "Ski erg",
      "Assault bike",
    ]);
  });
});

describe("zone2Logged", () => {
  it("is the check, a duration or a reading", () => {
    expect(zone2Logged(day("2026-11-03"))).toBe(false);
    expect(zone2Logged(day("2026-11-03", { zone2Done: true }))).toBe(true);
    expect(zone2Logged(day("2026-11-03", { zone2Minutes: 0 }))).toBe(true);
    expect(zone2Logged(day("2026-11-03", { zone2Kcal: 320 }))).toBe(true);
    // A machine alone is not Zone 2 logged.
    expect(zone2Logged(day("2026-11-03", { zone2Machine: "row" }))).toBe(false);
  });
});

describe("zone2MachineFor (the machine a day starts on)", () => {
  it("is the machine of the most recent earlier day with Zone 2 logged", () => {
    const days = [
      rode("2026-10-29", "row"),
      rode("2026-10-27", "ski"),
      day("2026-10-31", { zone2Machine: "elliptical" }),
      rode("2026-11-04", "bike"),
    ];
    expect(zone2MachineFor("2026-11-03", days)).toEqual({ machine: "row", from: "2026-10-29" });
    // Only earlier days: not the day itself, nor a later one.
    expect(zone2MachineFor("2026-10-29", days)).toEqual({ machine: "ski", from: "2026-10-27" });
  });

  it("reads a day logged before machines were (null, or no field at all) as the bike", () => {
    expect(zone2MachineFor("2026-11-03", [rode("2026-11-01")])).toEqual({ machine: "bike", from: "2026-11-01" });
    expect(zone2MachineFor("2026-11-03", [legacy("2026-11-02"), rode("2026-10-30", "row")])).toEqual({
      machine: "bike",
      from: "2026-11-02",
    });
  });

  it("is the bike when there is nothing earlier", () => {
    expect(zone2MachineFor("2026-11-03", [])).toEqual({ machine: "bike", from: null });
    expect(zone2MachineFor("2026-11-03", [day("2026-11-01", { zone2Machine: "row" })])).toEqual({ machine: "bike", from: null });
  });
});

describe("zone2Machines (the options)", () => {
  it("offers the common machines, then the owner's own names: the most days used first, then the most recent", () => {
    const days = [
      rode("2026-10-20", "Assault bike"),
      rode("2026-10-22", "Stair climber"),
      rode("2026-10-25", "assault-BIKE"),
      rode("2026-10-26", "row"),
      rode("2026-10-28", "Rowing machine"), // a common one by another name
      day("2026-10-27", { zone2Machine: "Not logged" }), // chosen, never logged
      rode("2026-11-03", "Today's own"),
    ];
    expect(zone2Machines(days, "2026-11-03")).toEqual(["bike", "row", "elliptical", "ski", "assault-BIKE", "Today's own", "Stair climber"]);
  });

  it("folds spellings by case, spacing and punctuation, keeping the most recent one", () => {
    const days = [rode("2026-10-20", "Assault bike"), rode("2026-10-21", "ASSAULT  BIKE"), rode("2026-10-22", "Assault-Bike.")];
    expect(zone2Machines(days, "2026-11-03").slice(4)).toEqual(["Assault-Bike."]);
    expect(sameZone2Machine("AssaultBike", "assault bike")).toBe(true);
    expect(sameZone2Machine("Ski-Erg", "ski")).toBe(true);
  });

  it("offers every name used in the last 180 days, even once; not older ones", () => {
    const days = ["A", "B", "C", "D", "E"].map((n, i) => rode(`2026-10-2${i}`, n));
    expect(zone2Machines(days, "2026-11-03").slice(4)).toEqual(["E", "D", "C", "B", "A"]);
    const old = [rode("2026-05-07", "Old"), rode("2026-05-08", "Recent enough")];
    // The last 180 days are 2026-11-03 and the 179 before it.
    expect(zone2Machines(old, "2026-11-03").slice(4)).toEqual(["Recent enough"]);
    expect(zone2Machines(old, "2026-11-02").slice(4)).toEqual(["Recent enough", "Old"]);
  });
});

describe("shownZone2Machine", () => {
  const last = { machine: "row", from: "2026-11-01" };
  it("is the day's own; with Zone 2 logged and none recorded, the bike; else the last one", () => {
    expect(shownZone2Machine(rode("2026-11-03", "ski"), last)).toBe("ski");
    expect(shownZone2Machine(rode("2026-11-03"), last)).toBe("bike");
    expect(shownZone2Machine(legacy("2026-11-03"), last)).toBe("bike");
    expect(shownZone2Machine(day("2026-11-03"), last)).toBe("row");
    // Chosen with nothing logged, or recorded and its Zone 2 cleared: the one it recorded.
    expect(shownZone2Machine(day("2026-11-03", { zone2Machine: "ski" }), last)).toBe("ski");
  });
});

describe("fillZone2Machine (the day's first Zone 2 value carries a machine)", () => {
  const empty = day("2026-11-03");
  it("adds the machine to the patch that logs the day's first Zone 2 value: the check, a duration or a reading", () => {
    expect(fillZone2Machine(empty, { zone2Done: true, zone2Minutes: 30 }, "row")).toEqual({
      zone2Done: true,
      zone2Minutes: 30,
      zone2Machine: "row",
    });
    expect(fillZone2Machine(empty, { zone2Minutes: 25, zone2Done: true }, "Assault bike")).toMatchObject({ zone2Machine: "Assault bike" });
    expect(fillZone2Machine(empty, { zone2Kcal: 320 }, "ski")).toEqual({ zone2Kcal: 320, zone2Machine: "ski" });
    // No day yet (nothing logged on it at all), or one cached by an older build.
    expect(fillZone2Machine(undefined, { zone2Done: true }, "row")).toEqual({ zone2Done: true, zone2Machine: "row" });
    const { zone2Machine: _m, zone2Kcal: _k, ...old } = empty;
    expect(fillZone2Machine(old as DayLog, { zone2Minutes: 30 }, "row")).toEqual({ zone2Minutes: 30, zone2Machine: "row" });
  });

  it("leaves every other patch alone", () => {
    const p = { zone2Kcal: 300 };
    // Already logged without a machine: logged before machines were, it stays the bike.
    expect(fillZone2Machine(rode("2026-11-03"), p, "row")).toBe(p);
    // The day has its own (chosen with nothing logged yet): that one stands.
    const minutes = { zone2Minutes: 30, zone2Done: true };
    expect(fillZone2Machine(day("2026-11-03", { zone2Machine: "ski" }), minutes, "row")).toBe(minutes);
    // Nothing logged by it (a cleared field, an unchecked dot).
    const cleared = { zone2Minutes: null };
    expect(fillZone2Machine(empty, cleared, "row")).toBe(cleared);
    expect(fillZone2Machine(empty, { zone2Done: false }, "row")).toEqual({ zone2Done: false });
    // Not about Zone 2 at all; a skip is not Zone 2 logged.
    expect(fillZone2Machine(empty, { steps: 9000 }, "row")).toEqual({ steps: 9000 });
    expect(fillZone2Machine(empty, { zone2Skipped: true }, "row")).toEqual({ zone2Skipped: true });
    // A machine of its own (or one cleared on purpose).
    expect(fillZone2Machine(empty, { zone2Done: true, zone2Machine: "ski" }, "row")).toEqual({ zone2Done: true, zone2Machine: "ski" });
    expect(fillZone2Machine(empty, { zone2Done: true, zone2Machine: null }, "row")).toEqual({ zone2Done: true, zone2Machine: null });
  });
});

describe("zone2Activities (the check-in)", () => {
  it("names each activity once, the most days first, then the most recent", () => {
    const days = [
      rode("2026-10-27", "row"),
      rode("2026-10-29", "Row"),
      rode("2026-10-30", "ski"),
      rode("2026-10-31", "row"),
      rode("2026-11-01", "bike"),
    ];
    expect(zone2Activities(days)).toEqual(["Rowing", "Cycling", "Ski erg"]);
    expect(zone2Activities([rode("2026-10-27", "ski"), rode("2026-10-28", "Assault bike")])).toEqual(["Assault bike", "Ski erg"]);
    expect(zone2Activities([rode("2026-10-27", "Assault bike"), rode("2026-10-28", "assault-bike")])).toEqual(["assault-bike"]);
    expect(zone2Activities([])).toEqual([]);
  });

  it("names nothing for a day with no machine recorded (logged before machines were)", () => {
    expect(zone2Activities([rode("2026-10-27", "row"), legacy("2026-10-28"), rode("2026-10-29")])).toEqual(["Rowing"]);
    // A week of such days names no activity at all.
    expect(zone2Activities([legacy("2026-10-28"), rode("2026-10-29")])).toEqual([]);
  });
});

describe("zone2Rate (output per minute)", () => {
  it("is the machine's reading over the minutes", () => {
    expect(zone2Rate({ zone2Kcal: 300, zone2Minutes: 30 })).toBe(10);
    expect(zone2Rate({ zone2Kcal: 320, zone2Minutes: 45 })).toBeCloseTo(7.111, 3);
  });

  it("needs both, above zero: no minutes is no rate (never a division by zero), and 0 kcal is a machine that didn't count", () => {
    expect(zone2Rate({ zone2Kcal: null, zone2Minutes: 30 })).toBeNull();
    expect(zone2Rate({ zone2Kcal: 300, zone2Minutes: null })).toBeNull();
    expect(zone2Rate({ zone2Kcal: 300, zone2Minutes: 0 })).toBeNull();
    expect(zone2Rate({ zone2Kcal: 0, zone2Minutes: 30 })).toBeNull();
    expect(zone2Rate({ zone2Kcal: 0, zone2Minutes: 0 })).toBeNull();
    // A day cached by an older build has no reading at all.
    expect(zone2Rate(legacy("2026-10-28"))).toBeNull();
  });
});

describe("zone2MachineKey (machines folded)", () => {
  it("folds a common machine's names to its key and the owner's own by case, spacing and punctuation", () => {
    expect(["row", "Row", "Rowing", "rower", "Rowing machine"].map(zone2MachineKey)).toEqual(Array(5).fill("row"));
    expect(zone2MachineKey("SkiErg")).toBe("ski");
    expect(zone2MachineKey("Assault bike")).toBe(zone2MachineKey("assault-BIKE"));
    expect(zone2MachineKey("Assault bike")).not.toBe(zone2MachineKey("bike"));
  });

  it("reads a machine not recorded as the bike", () => {
    expect(zone2MachineKey(null)).toBe("bike");
    expect(zone2MachineKey(undefined)).toBe("bike");
    expect(zone2MachineKey("Cycling")).toBe("bike");
  });
});

describe("zone2Output (Progress › Activity)", () => {
  /** A session: `kcal` over `min` minutes on `machine` (null: not recorded). */
  const read = (date: string, kcal: number | null, min: number | null, machine: string | null = "bike", p: Partial<DayLog> = {}) =>
    day(date, { zone2Done: true, zone2Kcal: kcal, zone2Minutes: min, zone2Machine: machine, ...p });
  const FROM = "2026-10-01";
  const TO = "2026-10-31";
  const rates = (o: ReturnType<typeof zone2Output>) => o.points.filter((p) => p.rate !== null).map((p) => [p.date, p.rate]);

  it("has a point for every date of the range, a session's rate on its day and nothing on the others", () => {
    const o = zone2Output([read("2026-10-05", 300, 30), read("2026-10-07", 330, 30)], FROM, TO);
    expect(o.points).toHaveLength(31);
    expect(o.points[0]).toEqual({ date: FROM, rate: null, trend: null });
    expect(o.points[30]!.date).toBe(TO);
    expect(rates(o)).toEqual([
      ["2026-10-05", 10],
      ["2026-10-07", 11],
    ]);
    expect(zone2Output([], TO, FROM).points).toEqual([]);
  });

  it("leaves out a session without both kcal and minutes, and counts it as not charted", () => {
    const o = zone2Output(
      [
        read("2026-10-05", 300, 30),
        read("2026-10-06", null, 30),
        read("2026-10-07", 300, null),
        read("2026-10-08", 300, 0), // no division by zero
        read("2026-10-09", 0, 30),
        read("2026-10-10", 330, 30),
        day("2026-10-11", { zone2Done: true }), // ticked done, nothing entered
      ],
      FROM,
      TO,
    );
    expect(rates(o)).toEqual([
      ["2026-10-05", 10],
      ["2026-10-10", 11],
    ]);
    expect(o.points.every((p) => p.rate === null || Number.isFinite(p.rate))).toBe(true);
    expect(o.sessions).toBe(2);
    expect(o.minutes).toBe(60);
    expect(o.unread).toBe(5);
  });

  it("counts a reading whether the day was ticked done or skipped: logged data beats a skip", () => {
    const o = zone2Output(
      [
        read("2026-10-05", 300, 30, "bike", { zone2Done: false }),
        read("2026-10-06", 330, 30, "bike", { zone2Skipped: true }),
        // A skip with nothing logged is no session, charted or not.
        day("2026-10-07", { zone2Skipped: true }),
        // A machine alone is not Zone 2.
        day("2026-10-08", { zone2Machine: "row" }),
      ],
      FROM,
      TO,
    );
    expect(rates(o)).toEqual([
      ["2026-10-05", 10],
      ["2026-10-06", 11],
    ]);
    expect(o.unread).toBe(0);
    expect(o.machines.map((m) => m.key)).toEqual(["bike"]);
  });

  it("keeps to the range: inclusive bounds, nothing after its end, and earlier sessions only feed the trend", () => {
    const days = [
      read("2026-09-29", 240, 30), // 8, before the range
      read("2026-10-01", 300, 30), // 10, its first day
      read("2026-10-31", 330, 30), // 11, its last day
      read("2026-11-01", 600, 30), // after it
      read("2026-09-30", null, 30), // not charted, before the range: not counted
    ];
    const o = zone2Output(days, FROM, TO);
    expect(rates(o)).toEqual([
      ["2026-10-01", 10],
      ["2026-10-31", 11],
    ]);
    expect(o.sessions).toBe(2);
    expect(o.minutes).toBe(60);
    expect(o.unread).toBe(0);
    expect(o.machines).toEqual([{ key: "bike", label: "Cycling", sessions: 2, last: "2026-10-31" }]);
    // Oct 1 weighs Sep 29 in: (10·5 + 8·5) / 10. Oct 31 is 30 days on from both: on its own again.
    expect(o.points[0]!.trend).toBe(9);
    expect(o.points[30]!.trend).toBe(11);
  });

  it("trends by §4.1's weights over the last seven sessions, the latest first, within 28 days", () => {
    // Eight sessions, every other day: 6, 7, … 13 kcal/min.
    const days = Array.from({ length: 8 }, (_, i) => read(`2026-10-${String(2 + 2 * i).padStart(2, "0")}`, (6 + i) * 30, 30));
    const o = zone2Output(days, FROM, TO);
    const trends = o.points.filter((p) => p.trend !== null).map((p) => p.trend);
    expect(trends[0]).toBe(6);
    expect(trends[1]).toBe((7 * 5 + 6 * 5) / 10);
    expect(trends[2]).toBe((8 * 5 + 7 * 5 + 6 * 5) / 15);
    // The eighth weighs the seven latest (13 … 7) by 5, 5, 5, 4, 3, 2, 1; the first (6) is out.
    expect(trends[7]).toBeCloseTo((13 * 5 + 12 * 5 + 11 * 5 + 10 * 4 + 9 * 3 + 8 * 2 + 7 * 1) / 25, 10);
    expect(ZONE2_TREND_SESSIONS).toBe(7);

    // A session fewer than 28 days before is in the window, however few came between; 28 days before is out.
    const gap = zone2Output([read("2026-10-01", 240, 30), read("2026-10-28", 300, 30), read("2026-10-29", 330, 30)], FROM, TO);
    expect(ZONE2_TREND_DAYS).toBe(28);
    expect(gap.points.find((p) => p.date === "2026-10-28")!.trend).toBe(9); // Oct 1 is 27 days before: in
    expect(gap.points.find((p) => p.date === "2026-10-29")!.trend).toBe(10.5); // 28 days before: out
  });

  it("names the sessions where the trend starts again: the machine's previous session 28 days or more before", () => {
    const o = zone2Output(
      [
        read("2026-08-20", 210, 30), // before the range, and 28 days before Sep 17: out of its window
        read("2026-09-17", 240, 30),
        read("2026-09-19", 270, 30),
        read("2026-10-16", 300, 30), // 27 days on: still in the window, no restart
        read("2026-11-20", 330, 30), // 35 days on: a restart
        read("2026-11-22", 360, 30),
      ],
      "2026-09-01",
      "2026-11-30",
    );
    expect(o.restarts).toEqual(["2026-09-17", "2026-11-20"]);
    const trend = (d: string) => o.points.find((p) => p.date === d)!.trend;
    expect(trend("2026-09-17")).toBe(8);
    expect(trend("2026-10-16")).toBe((10 * 5 + 9 * 5) / 10); // Sep 17 is 29 days before: out
    expect(trend("2026-11-20")).toBe(11);
    expect(trend("2026-11-22")).toBe(11.5);
    // The first session ever is no restart, and neither machine's sessions restart the other's.
    expect(zone2Output([read("2026-10-02", 300, 30)], FROM, TO).restarts).toEqual([]);
    const two = [read("2026-09-01", 300, 30, "row"), read("2026-10-10", 240, 30, "bike"), read("2026-10-12", 270, 30, "bike")];
    expect(zone2Output(two, FROM, TO, "bike").restarts).toEqual([]);
    expect(zone2Output(two, "2026-08-01", TO, "row").restarts).toEqual([]);
  });

  it("charts a session only inside the plausible band: 5 minutes or more, 30 kcal/min at most", () => {
    expect([ZONE2_MIN_MINUTES, ZONE2_MAX_RATE]).toEqual([5, 30]);
    expect(zone2ChartedRate({ zone2Kcal: 300, zone2Minutes: 30 })).toBe(10);
    expect(zone2ChartedRate({ zone2Kcal: 300, zone2Minutes: 3 })).toBeNull(); // "3" typed for "30": 100 kcal/min
    expect(zone2ChartedRate({ zone2Kcal: 3000, zone2Minutes: 0.5 })).toBeNull(); // 6000 kcal/min
    expect(zone2ChartedRate({ zone2Kcal: 40, zone2Minutes: 4 })).toBeNull(); // a plausible rate, too short to read
    expect(zone2ChartedRate({ zone2Kcal: 150, zone2Minutes: 5 })).toBe(30); // both edges are in
    expect(zone2ChartedRate({ zone2Kcal: 155, zone2Minutes: 5 })).toBeNull();
    expect(zone2ChartedRate({ zone2Kcal: null, zone2Minutes: 30 })).toBeNull();

    const o = zone2Output(
      [
        read("2026-10-05", 300, 30),
        read("2026-10-06", 300, 3),
        read("2026-10-07", 3000, 0.5),
        read("2026-10-08", 155, 5),
        read("2026-10-09", 330, 30),
        read("2026-10-10", null, 30), // without a reading
      ],
      FROM,
      TO,
    );
    // The typos are on neither the dots nor the trend: it is the plausible sessions' alone.
    expect(rates(o)).toEqual([
      ["2026-10-05", 10],
      ["2026-10-09", 11],
    ]);
    expect(o).toMatchObject({ sessions: 2, minutes: 60, trend: 10.5, unread: 4, implausible: 3 });
    // A machine whose only sessions are out of the band has no output: it is counted, never shown.
    const typo = zone2Output([read("2026-10-05", 300, 3, "row"), read("2026-10-07", 300, 30, "bike")], FROM, TO, "row");
    expect(typo.machines.map((m) => m.key)).toEqual(["bike"]);
    expect(typo).toMatchObject({ unread: 0, implausible: 0 });
    expect(zone2Output([read("2026-10-05", 300, 3, "row")], FROM, TO)).toMatchObject({ machine: null, unread: 1, implausible: 1 });
  });

  it("has headline stats: sessions, minutes, the latest trend, and its change across the range from three sessions", () => {
    const two = zone2Output([read("2026-10-05", 240, 30), read("2026-10-07", 300, 30)], FROM, TO);
    expect(two).toMatchObject({ sessions: 2, minutes: 60, trend: 9, change: null });
    expect(ZONE2_CHANGE_MIN_SESSIONS).toBe(3);
    const three = zone2Output([read("2026-10-05", 240, 30), read("2026-10-07", 300, 30), read("2026-10-09", 450, 45)], FROM, TO);
    expect(three.sessions).toBe(3);
    expect(three.minutes).toBe(105);
    expect(three.trend).toBe((10 * 5 + 10 * 5 + 8 * 5) / 15);
    expect(three.change).toEqual({ delta: (10 * 5 + 10 * 5 + 8 * 5) / 15 - 8, since: "2026-10-05" });
  });

  it("never mixes machines: one machine's sessions, defaulting to the most in the range, then the most recent", () => {
    const days = [
      read("2026-10-02", 300, 30, "row"),
      read("2026-10-03", 240, 30, "bike"),
      read("2026-10-04", 330, 30, "Rowing"),
      read("2026-10-05", 270, 30, null), // not recorded: the bike
      read("2026-10-06", 360, 30, "rower"),
      read("2026-10-07", 200, 20, "elliptical"),
      read("2026-10-08", null, 30, "row"), // not charted, on the row
    ];
    const o = zone2Output(days, FROM, TO);
    expect(o.machines.map((m) => [m.key, m.label, m.sessions])).toEqual([
      ["bike", "Cycling", 2],
      ["row", "Rowing", 3],
      ["elliptical", "Elliptical", 1],
    ]);
    expect(o.machine!.key).toBe("row");
    expect(rates(o)).toEqual([
      ["2026-10-02", 10],
      ["2026-10-04", 11],
      ["2026-10-06", 12],
    ]);
    expect(o.unread).toBe(1);

    // Another machine asked for, by key or any name of it: its own sessions and trend, nothing of the row's.
    const bike = zone2Output(days, FROM, TO, "Cycling");
    expect(bike.machine!.key).toBe("bike");
    expect(rates(bike)).toEqual([
      ["2026-10-03", 8],
      ["2026-10-05", 9],
    ]);
    expect(bike.points.find((p) => p.date === "2026-10-05")!.trend).toBe(8.5);
    expect(bike).toMatchObject({ sessions: 2, minutes: 60, unread: 0 });
    // One with no output in the range: the default again.
    expect(zone2Output(days, FROM, TO, "ski").machine!.key).toBe("row");
    expect(zone2Output(days, "2026-10-07", TO, "row").machine!.key).toBe("elliptical");

    // A tie goes to the most recent; the list keeps its order.
    const tie = zone2Output([read("2026-10-02", 300, 30, "row"), read("2026-10-03", 240, 30, "ski")], FROM, TO);
    expect(tie.machine!.key).toBe("ski");
    expect(tie.machines.map((m) => m.key)).toEqual(["row", "ski"]);
  });

  it("lists the machines in a stable order, the common ones' then the owner's own by first use, never by count", () => {
    const days = [
      read("2026-09-15", 300, 30, "Assault bike"), // its first use, before the range
      ...["2026-10-02", "2026-10-04", "2026-10-06", "2026-10-08"].map((d) => read(d, 200, 20, "elliptical")),
      read("2026-10-03", 300, 30, "Air runner"),
      read("2026-10-05", 300, 30, "row"),
      read("2026-10-07", 300, 30, "Air runner"),
      read("2026-10-09", 300, 30, "row"),
      read("2026-10-10", 240, 30, "bike"),
      read("2026-10-11", 360, 30, "Assault bike"),
    ];
    const labels = (o: ReturnType<typeof zone2Output>) => o.machines.map((m) => m.label);
    const all = zone2Output(days, FROM, TO);
    expect(labels(all)).toEqual(["Cycling", "Rowing", "Elliptical", "Assault bike", "Air runner"]);
    expect(all.machine!.key).toBe("elliptical"); // the most sessions in the range, wherever it is listed
    // A shorter range drops what it doesn't hold and reorders nothing.
    expect(labels(zone2Output(days, "2026-10-06", TO))).toEqual(["Cycling", "Rowing", "Elliptical", "Assault bike", "Air runner"]);
    expect(labels(zone2Output(days, "2026-10-09", TO))).toEqual(["Cycling", "Rowing", "Assault bike"]);
  });

  it("folds the owner's own machine names, labelled by the most recent spelling in the range", () => {
    const days = [
      read("2026-10-02", 300, 30, "Assault bike"),
      read("2026-10-04", 330, 30, "assault-BIKE"),
      read("2026-10-06", 360, 30, "bike"),
    ];
    const o = zone2Output(days, FROM, TO);
    expect(o.machines.map((m) => [m.label, m.sessions])).toEqual([
      ["Cycling", 1],
      ["assault-BIKE", 2],
    ]);
    expect(rates(o)).toEqual([
      ["2026-10-02", 10],
      ["2026-10-04", 11],
    ]);
  });

  it("reads days with no machine recorded (logged before machines) as the bike, together with the bike's own", () => {
    const o = zone2Output([read("2026-10-02", 300, 30, null), read("2026-10-04", 330, 30, "bike")], FROM, TO);
    expect(o.machines).toEqual([{ key: "bike", label: "Cycling", sessions: 2, last: "2026-10-04" }]);
    expect(o.trend).toBe(10.5);
  });

  it("with no output in the range shows no machine and counts every session not charted", () => {
    const o = zone2Output(
      [read("2026-10-02", null, 30, "row"), read("2026-10-04", 300, null, "bike"), read("2026-09-20", 300, 30)],
      FROM,
      TO,
    );
    expect(o).toMatchObject({ machines: [], machine: null, restarts: [], sessions: 0, minutes: 0, unread: 2, implausible: 0 });
    expect(o).toMatchObject({ trend: null, change: null });
    expect(o.points.every((p) => p.rate === null && p.trend === null)).toBe(true);
  });
});

describe("zone2AllFrom (where Zone 2 output's All starts)", () => {
  const read = (date: string, kcal: number | null, min: number | null) =>
    day(date, { zone2Done: true, zone2Kcal: kcal, zone2Minutes: min });
  const TO = "2026-10-31";

  it("reaches back to the earliest charted reading before the shared start", () => {
    const days = [read("2026-09-20", 300, 30), read("2026-08-10", 300, 30), day("2026-09-01", { weightLb: 200 })];
    expect(zone2AllFrom(days, "2026-09-01", TO)).toBe("2026-08-10");
  });

  it("keeps the shared start when it is earlier, or when nothing earlier is charted", () => {
    expect(zone2AllFrom([read("2026-09-20", 300, 30)], "2026-09-01", TO)).toBe("2026-09-01");
    // Minutes without a reading, a reading out of the band and anything after `to` don't move it.
    const days = [read("2026-07-01", null, 30), read("2026-07-02", 300, 3), read("2026-11-02", 300, 30)];
    expect(zone2AllFrom(days, "2026-09-01", TO)).toBe("2026-09-01");
    expect(zone2AllFrom([], "2026-09-01", TO)).toBe("2026-09-01");
  });
});
