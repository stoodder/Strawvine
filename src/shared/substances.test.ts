import { describe, expect, it } from "vitest";
import { addDays, dateRange } from "./dates";
import { emptyDayLog } from "./empty";
import type { DayLog } from "./schemas";
import {
  nextSubstanceState,
  stripUnit,
  substanceStreaks,
  substanceStripFrom,
  substanceStrips,
  substanceSummary,
  type SubstanceKey,
} from "./substances";

describe("nextSubstanceState", () => {
  it("cycles not recorded → none → had → not recorded", () => {
    expect(nextSubstanceState(null)).toBe(false);
    expect(nextSubstanceState(false)).toBe(true);
    expect(nextSubstanceState(true)).toBe(null);
  });

  it("treats a missing flag (a day cached by an older build) as not recorded", () => {
    expect(nextSubstanceState(undefined)).toBe(false);
  });
});

describe("substanceSummary", () => {
  const day = emptyDayLog("2026-11-03");

  it("is empty when nothing is recorded", () => {
    expect(substanceSummary(day)).toBe("");
  });

  it("lists what was had, then what was recorded as none, in display order", () => {
    expect(substanceSummary({ ...day, caffeine: true })).toBe("Had caffeine");
    expect(substanceSummary({ ...day, caffeine: true, alcohol: true })).toBe("Had alcohol and caffeine");
    expect(substanceSummary({ ...day, alcohol: false })).toBe("No alcohol");
    expect(substanceSummary({ ...day, thc: false, alcohol: false })).toBe("No alcohol or THC");
    expect(substanceSummary({ ...day, caffeine: true, alcohol: false, thc: false })).toBe("Had caffeine · No alcohol or THC");
    expect(substanceSummary({ ...day, alcohol: false, nicotine: false, thc: false, caffeine: false })).toBe(
      "No alcohol, nicotine, THC or caffeine",
    );
    expect(substanceSummary({ ...day, alcohol: true, nicotine: true, thc: true, caffeine: false })).toBe(
      "Had alcohol, nicotine and THC · No caffeine",
    );
  });

  it("ignores flags missing from a day cached by an older build", () => {
    const { alcohol: _a, nicotine: _n, ...rest } = { ...day, caffeine: false };
    expect(substanceSummary(rest as typeof day)).toBe("No caffeine");
  });
});

/**
 * Days from a compact pattern, one character per day ending on `last`: "n" none, "h" had, "." not
 * recorded — for `key` (the other flags not recorded).
 */
function days(pattern: string, last: string, key: SubstanceKey = "alcohol"): DayLog[] {
  return [...pattern].map((c, i) => ({
    ...emptyDayLog(addDays(last, i - pattern.length + 1)),
    [key]: c === "n" ? false : c === "h" ? true : null,
  }));
}
const TODAY = "2026-11-03"; // a Tuesday

describe("substanceStreaks", () => {
  const alcohol = (pattern: string, last = TODAY) => substanceStreaks(days(pattern, last), TODAY).alcohol;

  it("is nothing for a substance never recorded", () => {
    expect(substanceStreaks([], TODAY)).toEqual({
      alcohol: { current: 0, longest: 0, lastRecorded: null },
      nicotine: { current: 0, longest: 0, lastRecorded: null },
      thc: { current: 0, longest: 0, lastRecorded: null },
      caffeine: { current: 0, longest: 0, lastRecorded: null },
    });
    expect(alcohol(".....")).toEqual({ current: 0, longest: 0, lastRecorded: null });
  });

  it("counts the days recorded none since the last had, and the longest such run", () => {
    expect(alcohol("nnnhnnnnnhnn")).toEqual({ current: 2, longest: 5, lastRecorded: TODAY });
    expect(alcohol("nnnn")).toEqual({ current: 4, longest: 4, lastRecorded: TODAY });
  });

  it("neither counts nor breaks the run on a day not recorded", () => {
    // 3 none, a gap, 2 none: one run of 5 confirmed none days, not 6 calendar days.
    expect(alcohol("hnnn.nn")).toEqual({ current: 5, longest: 5, lastRecorded: TODAY });
    expect(alcohol("nn...h...nnn..n").longest).toBe(4);
  });

  it("while today isn't recorded, is as of the last recorded day", () => {
    expect(alcohol("hnnnn..")).toEqual({ current: 4, longest: 4, lastRecorded: addDays(TODAY, -2) });
    // Recording today as none extends it; as had ends it.
    expect(alcohol("hnnnn.n").current).toBe(5);
    expect(alcohol("hnnnn.h").current).toBe(0);
  });

  it("is 0 when the latest record is a had — today's, or an earlier one with nothing since", () => {
    expect(alcohol("nnnnh")).toEqual({ current: 0, longest: 4, lastRecorded: TODAY });
    expect(alcohol("nnnh...")).toEqual({ current: 0, longest: 3, lastRecorded: addDays(TODAY, -3) });
  });

  it("is 0 throughout when every record is a had", () => {
    expect(alcohol("hh.h")).toEqual({ current: 0, longest: 0, lastRecorded: TODAY });
  });

  it("keeps each substance apart", () => {
    const d = [
      { ...emptyDayLog("2026-11-01"), alcohol: false, caffeine: true, thc: false },
      { ...emptyDayLog("2026-11-02"), alcohol: false, caffeine: false },
      { ...emptyDayLog("2026-11-03"), alcohol: true, caffeine: false, nicotine: false },
    ];
    const s = substanceStreaks(d, TODAY);
    expect(s.alcohol).toEqual({ current: 0, longest: 2, lastRecorded: "2026-11-03" });
    expect(s.caffeine).toEqual({ current: 2, longest: 2, lastRecorded: "2026-11-03" });
    expect(s.thc).toEqual({ current: 1, longest: 1, lastRecorded: "2026-11-01" });
    expect(s.nicotine).toEqual({ current: 1, longest: 1, lastRecorded: "2026-11-03" });
  });

  it("reads the days in date order whatever order they come in, and ignores days after today", () => {
    const d = days("nnhnn", TODAY);
    expect(substanceStreaks([...d].reverse(), TODAY).alcohol).toEqual({ current: 2, longest: 2, lastRecorded: TODAY });
    const future = { ...emptyDayLog(addDays(TODAY, 1)), alcohol: true };
    expect(substanceStreaks([...d, future], TODAY).alcohol.current).toBe(2);
  });

  it("treats a missing flag (a day cached by an older build) as not recorded", () => {
    const old = { date: TODAY } as unknown as DayLog;
    expect(substanceStreaks([...days("hn", addDays(TODAY, -1)), old], TODAY).alcohol).toEqual({
      current: 1,
      longest: 1,
      lastRecorded: addDays(TODAY, -1),
    });
  });

  it("counts by calendar day across months, a year end and the DST changes", () => {
    // Every day none from Oct 2025 to Mar 2027 (DST changes both ways, twice): one run of 547 days.
    const to = "2027-03-31";
    const all = dateRange("2025-10-01", to).map((date) => ({ ...emptyDayLog(date), caffeine: false }));
    expect(all).toHaveLength(547);
    expect(substanceStreaks(all, to).caffeine).toEqual({ current: 547, longest: 547, lastRecorded: to });
  });
});

describe("stripUnit", () => {
  it("is days up to six weeks, weeks up to a year, months beyond", () => {
    expect(stripUnit(addDays(TODAY, -29), TODAY)).toBe("day");
    expect(stripUnit(addDays(TODAY, -41), TODAY)).toBe("day");
    expect(stripUnit(addDays(TODAY, -42), TODAY)).toBe("week");
    expect(stripUnit(addDays(TODAY, -89), TODAY)).toBe("week");
    expect(stripUnit(addDays(TODAY, -364), TODAY)).toBe("week");
    expect(stripUnit(addDays(TODAY, -365), TODAY)).toBe("month");
  });

  it("never makes more than 53 week cells, wherever the year starts", () => {
    // Every weekday a year can start on, Sunday (a cell of its own) among them.
    for (let i = 0; i < 7; i++) {
      const from = addDays(TODAY, -364 - i);
      const to = addDays(from, 364);
      expect(stripUnit(from, to)).toBe("week");
      expect(substanceStrips([], from, to).cells.alcohol.length).toBeLessThanOrEqual(53);
    }
    // A Sunday and the 52 weeks after it: 53. One day more would be a 54th, so it is months.
    expect(substanceStrips([], "2026-11-01", "2027-10-31").cells.alcohol).toHaveLength(53);
    expect(stripUnit("2026-11-01", "2027-11-01")).toBe("month");
  });
});

describe("substanceStripFrom", () => {
  const flags = (date: string, k: SubstanceKey = "caffeine", v: boolean | null = true) => ({ ...emptyDayLog(date), [k]: v });

  it("is the chart range's start on 30 and 90 days, whatever was logged before it", () => {
    const d = [flags("2026-01-05"), flags("2026-10-01")];
    expect(substanceStripFrom(d, addDays(TODAY, -29), false)).toBe(addDays(TODAY, -29));
    expect(substanceStripFrom(d, addDays(TODAY, -89), false)).toBe(addDays(TODAY, -89));
  });

  it("on All, starts at the earliest logged flag when that is before Fuel's start", () => {
    // Weights from Oct 5; caffeine logged since Jan 5.
    const d = [emptyDayLog("2026-01-04"), flags("2026-01-05"), flags("2026-03-01", "alcohol", false), flags("2026-10-05")];
    expect(substanceStripFrom(d, "2026-10-05", true)).toBe("2026-01-05");
    // In any order, any of the four flags; a none counts as much as a had.
    expect(substanceStripFrom([flags("2026-03-01", "thc", false), flags("2026-02-01", "nicotine", false)], "2026-10-05", true)).toBe(
      "2026-02-01",
    );
  });

  it("on All, keeps Fuel's start when that is earlier, or nothing was logged", () => {
    expect(substanceStripFrom([flags("2026-06-01")], "2026-05-01", true)).toBe("2026-05-01");
    expect(substanceStripFrom([emptyDayLog("2026-01-01")], "2026-05-01", true)).toBe("2026-05-01");
    expect(substanceStripFrom([], "2026-05-01", true)).toBe("2026-05-01");
  });
});

describe("substanceStrips", () => {
  it("has a cell per day of the range: none, had or neither", () => {
    const { unit, cells, totals } = substanceStrips(days("hn.nh", TODAY), addDays(TODAY, -4), TODAY);
    expect(unit).toBe("day");
    expect(cells.alcohol.map((c) => [c.from, c.to, c.days, c.none, c.had])).toEqual([
      ["2026-10-30", "2026-10-30", 1, 0, 1],
      ["2026-10-31", "2026-10-31", 1, 1, 0],
      ["2026-11-01", "2026-11-01", 1, 0, 0],
      ["2026-11-02", "2026-11-02", 1, 1, 0],
      ["2026-11-03", "2026-11-03", 1, 0, 1],
    ]);
    expect(totals.alcohol).toEqual({ days: 5, none: 2, had: 2, notRecorded: 1 });
    // The other flags: the same cells, nothing recorded.
    expect(cells.caffeine.every((c) => c.none === 0 && c.had === 0)).toBe(true);
    expect(totals.caffeine).toEqual({ days: 5, none: 0, had: 0, notRecorded: 5 });
  });

  it("leaves out days outside the range, and covers range days without a log", () => {
    // Logs from Oct 30 to Nov 1; the range is Oct 31 – Nov 3.
    const { cells, totals } = substanceStrips(days("hhn", addDays(TODAY, -2)), addDays(TODAY, -3), TODAY);
    expect(cells.alcohol.map((c) => [c.none, c.had])).toEqual([
      [0, 1],
      [1, 0],
      [0, 0],
      [0, 0],
    ]);
    expect(totals.alcohol).toEqual({ days: 4, none: 1, had: 1, notRecorded: 2 });
  });

  it("has empty cells when nothing is recorded, and none for an empty range", () => {
    const { cells, totals } = substanceStrips([], addDays(TODAY, -29), TODAY);
    expect(cells.thc).toHaveLength(30);
    expect(totals.thc).toEqual({ days: 30, none: 0, had: 0, notRecorded: 30 });
    expect(substanceStrips([], TODAY, addDays(TODAY, -1)).cells.thc).toEqual([]);
  });

  it("takes weeks from Monday, the first and last cut by the range", () => {
    // 90 days to Tue Nov 3: Thu Aug 6 … Tue Nov 3 — a partial first week (Thu–Sun) and last (Mon–Tue).
    const from = addDays(TODAY, -89);
    const d = dateRange(from, TODAY).map((date, i) => ({
      ...emptyDayLog(date),
      alcohol: i % 7 === 0 ? true : i % 7 === 1 ? null : false,
    }));
    const { unit, cells, totals } = substanceStrips(d, from, TODAY);
    expect(unit).toBe("week");
    const weeks = cells.alcohol;
    expect(weeks).toHaveLength(14);
    expect(weeks[0]).toEqual({ from: "2026-08-06", to: "2026-08-09", days: 4, none: 2, had: 1 });
    expect(weeks[1]).toMatchObject({ from: "2026-08-10", to: "2026-08-16", days: 7 });
    expect(weeks.at(-1)).toMatchObject({ from: "2026-11-02", to: "2026-11-03", days: 2 });
    expect(weeks.reduce((n, w) => n + w.days, 0)).toBe(90);
    expect(totals.alcohol).toEqual({ days: 90, none: 64, had: 13, notRecorded: 13 });
    expect(weeks.reduce((n, w) => n + w.none, 0)).toBe(64);
  });

  it("keeps a week across a DST change at seven days", () => {
    // US clocks go back on Sun Nov 1, 2026; Europe's on Sun Oct 25. Mon Oct 26 – Sun Nov 1 is one week.
    const { cells } = substanceStrips(days("n".repeat(34), TODAY), "2026-10-01", TODAY, "week");
    expect(cells.alcohol.map((c) => c.from)).toEqual(["2026-10-01", "2026-10-05", "2026-10-12", "2026-10-19", "2026-10-26", "2026-11-02"]);
    expect(cells.alcohol[4]).toEqual({ from: "2026-10-26", to: "2026-11-01", days: 7, none: 7, had: 0 });
  });

  it("takes calendar months beyond a year, February with its leap day", () => {
    const from = "2027-12-15";
    const to = "2029-01-10";
    const d = dateRange(from, to).map((date) => ({ ...emptyDayLog(date), caffeine: date.endsWith("-01") }));
    const { unit, cells, totals } = substanceStrips(d, from, to);
    expect(unit).toBe("month");
    const months = cells.caffeine;
    expect(months).toHaveLength(14);
    expect(months[0]).toEqual({ from: "2027-12-15", to: "2027-12-31", days: 17, none: 17, had: 0 });
    expect(months[1]).toEqual({ from: "2028-01-01", to: "2028-01-31", days: 31, none: 30, had: 1 });
    expect(months[2]).toMatchObject({ from: "2028-02-01", to: "2028-02-29", days: 29 });
    expect(months.at(-1)).toEqual({ from: "2029-01-01", to: "2029-01-10", days: 10, none: 9, had: 1 });
    expect(totals.caffeine).toEqual({ days: 393, none: 380, had: 13, notRecorded: 0 });
  });

  it("derives ten years of days well within a frame's budget (Progress recomputes it once per change)", () => {
    const from = "2016-11-07";
    const d = dateRange(from, TODAY).map((date, i) => ({ ...emptyDayLog(date), alcohol: i % 9 === 0, caffeine: i % 4 ? false : null }));
    let best = Infinity;
    for (let run = 0; run < 3; run++) {
      const t = performance.now();
      substanceStreaks(d, TODAY);
      substanceStrips(d, substanceStripFrom(d, TODAY, true), TODAY);
      substanceStrips(d, addDays(TODAY, -89), TODAY);
      best = Math.min(best, performance.now() - t);
    }
    expect(best).toBeLessThan(100);
  });
});
