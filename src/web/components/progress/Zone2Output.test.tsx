/**
 * Progress › Activity's Zone 2 output (SPEC §3.5, Output over time): the machine's kcal per minute, a dot per session
 * and the trend over them, on one machine at a time — the machine in the heading's row (pills with more than one in
 * the range, the name with one), a summary line and a caption under the chart, the chart's own empty line under two
 * sessions. What it shows comes from `zone2Output` (src/shared/zone2.ts).
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { addDays, dateRange } from "../../../shared/dates";
import { emptyDayLog } from "../../../shared/empty";
import type { DayLog } from "../../../shared/schemas";
import { Zone2Output } from "./Zone2Output";

const TODAY = "2026-11-03";
const FROM = addDays(TODAY, -29);
/** A session: `kcal` over `min` minutes on `machine`. */
const session = (date: string, kcal: number | null, min: number | null, machine: string | null = "bike"): DayLog => ({
  ...emptyDayLog(date),
  zone2Done: true,
  zone2Kcal: kcal,
  zone2Minutes: min,
  zone2Machine: machine,
});
const show = (days: DayLog[], from = FROM) => render(<Zone2Output days={days} from={from} today={TODAY} strong={false} />);
const chart = () => screen.getByRole("img");
const text = (sel: string) => document.querySelector(sel)?.textContent ?? null;
const caption = () => text("[data-zone2-caption]");
const summary = () => text("[data-zone2-summary]");
/** The heading's row: the heading, its rule and the machine. */
const headingRow = () => screen.getByRole("heading", { name: "Zone 2 output" }).parentElement!;
const machineGroup = () => within(headingRow()).queryByRole("group", { name: "Machine" });
const pills = () => within(machineGroup()!).getAllByRole("button");
const readout = () => text("[aria-live=polite]");
const trendPath = () => [...chart().querySelectorAll("path")].filter((p) => p.getAttribute("stroke") === "var(--color-accent)").at(-1)!;

beforeEach(() => sessionStorage.clear());

describe("Zone2Output", () => {
  it("with no session with a reading in the range: the chart's empty line, as Steps has, and what isn't charted", () => {
    show([session("2026-10-20", null, 30), session("2026-10-21", 300, null), session("2026-09-01", 300, 30)]);
    expect(screen.getByRole("heading", { name: "Zone 2 output" })).toBeTruthy();
    expect(screen.getByText("Log the machine’s kcal with Zone 2 on Train to see output over time.")).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
    expect(machineGroup()).toBeNull();
    expect(headingRow().textContent).toBe("Zone 2 output");
    expect(summary()).toBeNull();
    // Only why: nothing explains a chart that isn't there.
    expect(caption()).toBe("2 sessions without both kcal and minutes aren’t charted.");
  });

  it("with one machine: its name in the heading's row, the chart with its readout, one summary line and the caption", () => {
    show([
      session("2026-10-27", 240, 30, null), // not recorded: the bike
      session("2026-10-29", 300, 30, "bike"),
      session("2026-10-31", 330, 30, "Cycling"),
      session("2026-11-01", null, 30, "bike"), // not charted
      session("2026-11-02", 270, 0, "bike"), // not charted (no minutes)
    ]);
    expect(machineGroup()).toBeNull();
    expect(headingRow().textContent).toBe("Zone 2 outputCycling");
    // Trend at Oct 31: (11·5 + 10·5 + 8·5) / 15 = 9.67; from 8.0 at Oct 27. Said once in the readout, once in the summary.
    expect(readout()).toBe("Session11.0Trend9.7Latest");
    expect(summary()).toBe("+1.7 kcal/min since Oct 27 · 90 min · 3 sessions");
    expect(screen.queryByText("Output")).toBeNull();
    expect(caption()).toBe(
      "Kcal per minute as the machine reports it; the trend favours recent sessions. 2 sessions without both kcal and minutes aren’t charted.",
    );
    expect(chart().getAttribute("aria-label")).toMatch(
      /^Zone 2 output, Cycling, kcal per minute, Oct 5 to Nov 3\. Session 8\.0 to 11\.0\. Trend 8\.0 to 9\.7\./,
    );
    // The trend's path is drawn after (over) the dots'.
    const paths = [...chart().querySelectorAll("path")];
    const dots = paths.findIndex((p) => p.getAttribute("stroke") === "var(--color-fg-2)");
    const line = paths.findIndex((p) => p.getAttribute("stroke") === "var(--color-accent)");
    expect(dots).toBeGreaterThanOrEqual(0);
    expect(line).toBeGreaterThan(dots);
    expect(paths[dots]!.getAttribute("d")!.match(/M/g)).toHaveLength(3);
  });

  it("sums up a level output as level, a fall with a minus, and two sessions without a change", () => {
    const view = show([session("2026-10-27", 300, 30), session("2026-10-29", 301, 30), session("2026-10-31", 300, 30)]);
    expect(summary()).toBe("level since Oct 27 · 90 min · 3 sessions");
    view.unmount();
    const fall = show([session("2026-10-27", 300, 30), session("2026-10-29", 240, 30), session("2026-10-31", 240, 30)]);
    expect(summary()).toBe("−1.3 kcal/min since Oct 27 · 90 min · 3 sessions");
    fall.unmount();
    show([session("2026-10-27", 300, 30), session("2026-10-29", 240, 45)]);
    expect(summary()).toBe("75 min · 2 sessions");
    expect(caption()).toBe("Kcal per minute as the machine reports it; the trend favours recent sessions.");
  });

  it("with one session: the chart's empty line and no caption about a chart that isn't there", () => {
    show([session("2026-10-29", 300, 30)]);
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByText("One more session with kcal and minutes and the chart starts.")).toBeTruthy();
    expect(headingRow().textContent).toBe("Zone 2 outputCycling");
    expect(summary()).toBeNull();
    expect(caption()).toBeNull();
  });

  it("says one session isn't charted, in the singular, beside the one-session line", () => {
    show([session("2026-10-29", 300, 30), session("2026-10-30", null, 30)]);
    expect(screen.getByText("One more session with kcal and minutes and the chart starts.")).toBeTruthy();
    expect(caption()).toBe("1 session without both kcal and minutes isn’t charted.");
  });

  it("leaves a typo off the chart and says so: under 5 minutes or over 30 kcal/min", () => {
    const days = [session("2026-10-27", 300, 30), session("2026-10-29", 330, 30), session("2026-10-30", 300, 3)];
    const view = show(days);
    // 300 kcal in "3" minutes would be 100 kcal/min: neither a dot nor in the trend.
    expect(chart().getAttribute("aria-label")).toMatch(/Session 10\.0 to 11\.0\. Trend 10\.0 to 10\.5\./);
    expect(summary()).toBe("60 min · 2 sessions");
    expect(caption()).toMatch(/ 1 session under 5 minutes or over 30 kcal\/min isn’t charted\.$/);
    view.unmount();
    show([...days, session("2026-10-31", 3000, 0.5), session("2026-11-01", null, 30)]);
    expect(caption()).toMatch(/ 3 sessions aren’t charted: 1 without both kcal and minutes, 2 under 5 minutes or over 30 kcal\/min\.$/);
  });

  it("breaks the trend's line where it starts again after a long break, the dots unbroken", () => {
    show(
      [
        session("2026-08-20", 270, 30),
        session("2026-08-22", 270, 30),
        session("2026-10-01", 300, 30), // 40 days on: the trend starts again
        session("2026-10-03", 330, 30),
      ],
      "2026-08-15",
    );
    const d = trendPath().getAttribute("d")!;
    expect(d.match(/M/g)).toHaveLength(2);
    expect(d.match(/L/g)).toHaveLength(2);
  });

  it("with two machines: pills in the heading's row in a stable order, on the one with the most sessions; another shows only its own", () => {
    const days = [
      session("2026-10-20", 300, 30, "row"),
      session("2026-10-22", 330, 30, "Rowing"),
      session("2026-10-24", 360, 30, "rower"),
      session("2026-10-21", 240, 30, "bike"),
      session("2026-10-23", 270, 30, null),
    ];
    const { unmount } = show(days);
    // The section's one label for a machine, as Train says it, and the common machines' order (never by count).
    expect(pills().map((b) => b.textContent)).toEqual(["Cycling", "Rowing"]);
    const [bike, row] = pills();
    expect(row!.getAttribute("aria-pressed")).toBe("true");
    expect(bike!.getAttribute("aria-pressed")).toBe("false");
    expect(chart().getAttribute("aria-label")).toMatch(/Zone 2 output, Rowing, .*Session 10\.0 to 12\.0\./);
    expect(summary()).toBe("+1.0 kcal/min since Oct 20 · 90 min · 3 sessions");

    fireEvent.click(bike!);
    expect(bike!.getAttribute("aria-pressed")).toBe("true");
    expect(row!.getAttribute("aria-pressed")).toBe("false");
    expect(pills().map((b) => b.textContent)).toEqual(["Cycling", "Rowing"]);
    expect(chart().getAttribute("aria-label")).toMatch(/Zone 2 output, Cycling, .*Session 8\.0 to 9\.0\. Trend 8\.0 to 8\.5\./);
    expect(summary()).toBe("60 min · 2 sessions");

    // View state for the session (like the Progress view), never saved: coming back shows the bike again.
    unmount();
    const again = show(days);
    expect(within(machineGroup()!).getByRole("button", { name: "Cycling" }).getAttribute("aria-pressed")).toBe("true");
    // A range without the bike's sessions: the default again, named in the heading's row.
    again.unmount();
    show(days, "2026-10-24");
    expect(machineGroup()).toBeNull();
    expect(headingRow().textContent).toBe("Zone 2 outputRowing");
  });

  it("past ~a year of days, draws a dot per week (the mean of its sessions) and says so", () => {
    const from = addDays(TODAY, -450);
    const days = dateRange(from, TODAY)
      .filter((_, i) => i % 2 === 0)
      .map((d, i) => session(d, 240 + (i % 5) * 10, 30));
    show(days, from);
    expect(chart().getAttribute("aria-label")).toContain("Session drawn as weekly averages.");
    const dots = [...chart().querySelectorAll("path")].filter((p) => p.getAttribute("stroke") === "var(--color-fg-2)").at(-1)!;
    const n = dots.getAttribute("d")!.match(/M/g)!.length;
    expect(n).toBeGreaterThanOrEqual(64);
    expect(n).toBeLessThanOrEqual(66);
  });
});
