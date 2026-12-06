/**
 * Progress › Activity's Zone 2 output (SPEC §3.5, Output over time): the machine's kcal per minute, a dot per session
 * and the trend over them, on one machine at a time — a filter with more than one in the range, the name in the
 * caption with one, one quiet line with none. What it shows comes from `zone2Output` (src/shared/zone2.ts).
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
const caption = () => document.querySelector("[data-zone2-caption]")!.textContent;
const stat = (label: string) => screen.getByText(label, { exact: true }).parentElement!.textContent;

beforeEach(() => sessionStorage.clear());

describe("Zone2Output", () => {
  it("with no session with a reading in the range: one line on how to get one, and no chart", () => {
    show([session("2026-10-20", null, 30), session("2026-10-21", 300, null), session("2026-09-01", 300, 30)]);
    expect(screen.getByRole("heading", { name: "Zone 2 output" })).toBeTruthy();
    expect(screen.getByText("Log the machine’s kcal with Zone 2 on Train to see output over time.")).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.queryByRole("group", { name: "Machine" })).toBeNull();
    expect(screen.queryByText("Output")).toBeNull();
  });

  it("with one machine: no filter, its name in the caption, the stats, and a dot per session under the trend", () => {
    show([
      session("2026-10-27", 240, 30, null), // not recorded: the bike
      session("2026-10-29", 300, 30, "bike"),
      session("2026-10-31", 330, 30, "Cycling"),
      session("2026-11-01", null, 30, "bike"), // not charted
      session("2026-11-02", 270, 0, "bike"), // not charted (no minutes)
    ]);
    expect(screen.queryByRole("group", { name: "Machine" })).toBeNull();
    expect(caption()).toMatch(/^Cycling · The machine’s kcal per minute.*2 sessions without both kcal and minutes aren’t charted\.$/);
    // Trend at Oct 31: (11·5 + 10·5 + 8·5) / 15 = 9.67; from 8.0 at Oct 27.
    expect(stat("Output")).toBe("Output9.7kcal/min+1.7 since Oct 27");
    expect(stat("Minutes")).toBe("Minutes903 sessions");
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

  it("says the output held level when the trend's change prints as 0.0, and falls with a minus", () => {
    const { unmount } = show([session("2026-10-27", 300, 30), session("2026-10-29", 301, 30), session("2026-10-31", 300, 30)]);
    expect(stat("Output")).toBe("Output10.0kcal/minlevel since Oct 27");
    unmount();
    show([session("2026-10-27", 300, 30), session("2026-10-29", 240, 30), session("2026-10-31", 240, 30)]);
    expect(stat("Output")).toBe("Output8.7kcal/min−1.3 since Oct 27");
  });

  it("says one session isn't charted, in the singular, and needs two sessions for a chart", () => {
    show([session("2026-10-29", 300, 30), session("2026-10-30", null, 30)]);
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByText("One more session with kcal and minutes and the chart starts.")).toBeTruthy();
    expect(stat("Output")).toBe("Output10.0kcal/min");
    expect(stat("Minutes")).toBe("Minutes301 session");
    expect(caption()).toMatch(/1 session without both kcal and minutes isn’t charted\.$/);
  });

  it("with two machines: a filter, defaulting to the one with the most sessions; another shows only its own", () => {
    const days = [
      session("2026-10-20", 300, 30, "row"),
      session("2026-10-22", 330, 30, "Rowing"),
      session("2026-10-24", 360, 30, "rower"),
      session("2026-10-21", 240, 30, "bike"),
      session("2026-10-23", 270, 30, null),
    ];
    const { unmount } = show(days);
    const filter = screen.getByRole("group", { name: "Machine" });
    const [row, bike] = within(filter).getAllByRole("button");
    expect([row!.textContent, bike!.textContent]).toEqual(["Row", "Bike"]);
    expect(row!.getAttribute("aria-pressed")).toBe("true");
    expect(chart().getAttribute("aria-label")).toMatch(/Zone 2 output, Rowing, .*Session 10\.0 to 12\.0\./);
    expect(stat("Minutes")).toBe("Minutes903 sessions");
    // With a filter, the caption doesn't name the machine again.
    expect(caption()).toMatch(/^The machine’s kcal per minute/);

    fireEvent.click(bike!);
    expect(bike!.getAttribute("aria-pressed")).toBe("true");
    expect(chart().getAttribute("aria-label")).toMatch(/Zone 2 output, Cycling, .*Session 8\.0 to 9\.0\. Trend 8\.0 to 8\.5\./);
    expect(stat("Minutes")).toBe("Minutes602 sessions");

    // View state for the session (like the Progress view), never saved: coming back shows the bike again.
    unmount();
    const again = show(days);
    expect(
      within(screen.getByRole("group", { name: "Machine" }))
        .getByRole("button", { name: "Bike" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    // A range without the bike's sessions: the default again.
    again.unmount();
    show(days, "2026-10-24");
    expect(screen.queryByRole("group", { name: "Machine" })).toBeNull();
    expect(caption()).toMatch(/^Rowing · /);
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
