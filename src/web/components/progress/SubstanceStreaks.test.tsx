/**
 * Progress › Fuel's "Days without" (SPEC §4.7): per substance, the days in a row logged without it,
 * the longest run (only when it says something) and a strip of the chart range in the chips'
 * colours — neutral words, a 0 that is plain text, a quiet line for a flag never logged, nothing at
 * all before any is; the range's totals are read out, not shown.
 */
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { addDays, dateRange } from "../../../shared/dates";
import { emptyDayLog } from "../../../shared/empty";
import type { DayLog } from "../../../shared/schemas";
import type { SubstanceKey } from "../../../shared/substances";
import { SubstanceStreaks } from "./SubstanceStreaks";

const TODAY = "2026-11-03"; // a Tuesday

/** One character per day ending today: "n" none, "h" had, "." not logged. */
function pattern(p: Partial<Record<SubstanceKey, string>>, last = TODAY): DayLog[] {
  const len = Math.max(0, ...Object.values(p).map((s) => s!.length));
  return Array.from({ length: len }, (_, i) => {
    const day = emptyDayLog(addDays(last, i - len + 1));
    for (const [k, s] of Object.entries(p) as Array<[SubstanceKey, string]>) {
      const c = s[i - (len - s.length)];
      day[k] = c === "n" ? false : c === "h" ? true : null;
    }
    return day;
  });
}
const show = (days: DayLog[], range = 30, from = addDays(TODAY, -(range || 30) + 1)) =>
  render(<SubstanceStreaks days={days} from={from} today={TODAY} range={range} />);
const row = (k: SubstanceKey) => document.querySelector<HTMLElement>(`[data-substance="${k}"]`)!;
const summary = (k: SubstanceKey) => row(k).querySelector(".sr-only")!.textContent;
const counts = (k: SubstanceKey) => row(k).querySelector("[data-current]")!.parentElement!.textContent;
const cells = (k: SubstanceKey) => [...row(k).querySelectorAll<HTMLElement>("[data-strip] > div")];
const legend = () => document.querySelector<HTMLElement>("[data-legend]")!.textContent;

describe("SubstanceStreaks", () => {
  it("renders nothing until one of the flags has been logged", () => {
    const { container } = show(pattern({}).concat(dateRange(addDays(TODAY, -5), TODAY).map((d) => emptyDayLog(d))));
    expect(container.innerHTML).toBe("");
  });

  it("has a row per substance in the editor's order, a quiet line for one never logged", () => {
    show(pattern({ alcohol: "nnhnnn.n", caffeine: "hhhh" }));
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Days without");
    expect(screen.getByText("Days in a row without it, counting only logged days.")).toBeTruthy();
    const rows = [...document.querySelectorAll<HTMLElement>("[data-substance]")];
    expect(rows.map((r) => r.dataset.substance)).toEqual(["alcohol", "nicotine", "thc", "caffeine"]);
    expect(row("nicotine").textContent).toContain("Not logged yet");
    expect(row("nicotine").querySelector("[data-strip]")).toBeNull();
    expect(summary("thc")).toBe("THC: not logged yet.");
  });

  it("shows the current run and the longest on the name's line; the range's totals only in the sentence read out", () => {
    show(pattern({ alcohol: "nnnnnhnn.n." }));
    const r = row("alcohol");
    expect(r.querySelector("[data-current]")!.textContent).toBe("3 days without");
    expect(counts("alcohol")).toBe("3 days without · longest 5");
    // Two lines: the name with its numbers, then the strip. No totals line.
    expect(r.querySelector("[aria-hidden]")!.textContent).toBe("Alcohol3 days without · longest 5");
    const shown = [...r.querySelectorAll("[aria-hidden]")].map((e) => e.textContent).join(" ");
    expect(shown).not.toMatch(/8 without|1 with|8 none|1 had/);
    expect(summary("alcohol")).toBe("3 days without alcohol, longest 5. Last 30 days: 8 without, 1 with, 21 not logged.");
  });

  it("leaves the longest out when it is 0 or the run on show", () => {
    show(pattern({ alcohol: "hnnnn", thc: "hhh", caffeine: "nnhnnnn" }));
    expect(counts("alcohol")).toBe("4 days without");
    expect(counts("thc")).toBe("0 days without");
    expect(counts("caffeine")).toBe("4 days without");
    expect(row("alcohol").querySelector("[data-longest]")).toBeNull();
    // The sentence read out keeps any longest above 0.
    expect(summary("alcohol")).toMatch(/^4 days without alcohol, longest 4\./);
    expect(summary("thc")).toMatch(/^0 days without THC\. Last 30 days/);
  });

  it("shows a 0 after a had as plain text, never in the warn colour", () => {
    show(pattern({ caffeine: "nnnh" }));
    const current = row("caffeine").querySelector<HTMLElement>("[data-current]")!;
    expect(current.textContent).toBe("0 days without");
    expect(current.outerHTML).not.toMatch(/warn|gold|accent/);
    expect(row("caffeine").innerHTML).not.toMatch(/text-(warn|gold|accent)/);
    expect(summary("caffeine")).toMatch(/^0 days without caffeine, longest 3\./);
    // Neutral words only.
    expect(document.body.textContent).not.toMatch(/clean|sober|relapse|fail|broke/i);
  });

  it("says when the count is as of, once the latest log is older than yesterday", () => {
    show(pattern({ alcohol: "hnnnn...", thc: "nn." }));
    expect(counts("alcohol")).toBe("4 days without as of Oct 31");
    expect(summary("alcohol")).toMatch(/^4 days without alcohol as of Oct 31, longest 4\./);
    // Logged yesterday (today not yet): the morning's normal state, no "as of".
    expect(counts("thc")).toBe("2 days without");
  });

  it("draws a cell per day of a 30-day range: lime without, coral with, the bare track when not logged", () => {
    show(pattern({ alcohol: "nh." }));
    const strip = cells("alcohol");
    expect(strip).toHaveLength(30);
    const [none, had, gap] = strip.slice(-3) as [HTMLElement, HTMLElement, HTMLElement];
    expect(none.querySelector(".bg-accent\\/55")).not.toBeNull();
    expect(none.querySelector(".bg-warn\\/45")).toBeNull();
    expect(had.querySelector(".bg-warn\\/45")).not.toBeNull();
    expect(gap.children).toHaveLength(0);
    expect(gap.className).toContain("bg-[var(--track)]");
    // Not logged at all in the range: every cell empty.
    expect(strip.slice(0, -3).every((c) => c.children.length === 0)).toBe(true);
    expect(legend()).toBe("withoutwithnot loggeda cell a day");
    expect(screen.getByText("Last 30 days")).toBeTruthy();
  });

  it("draws weeks on the 90-day range, each as wide as its days but a cut one never under half a week", () => {
    const from = addDays(TODAY, -89);
    const days = dateRange(from, TODAY).map((date, i) => ({ ...emptyDayLog(date), alcohol: i % 7 === 3 ? true : false }));
    show(days, 90, from);
    const strip = cells("alcohol");
    expect(strip).toHaveLength(14);
    // Thu–Sun first, then 12 full weeks, then this week's Monday and Tuesday at half a week.
    expect(strip.map((c) => c.style.flexGrow)).toEqual(["4", ...Array(12).fill("7"), "3.5"]);
    const full = strip[1]!;
    expect([full.dataset.none, full.dataset.had]).toEqual(["6", "1"]);
    expect((full.children[0] as HTMLElement).style.height).toBe(`${(6 / 7) * 100}%`);
    expect(screen.getByText("Last 90 days")).toBeTruthy();
    expect(legend()).toContain("a cell a week");
    expect(summary("alcohol")).toMatch(/Last 90 days: 77 without, 13 with, 0 not logged\.$/);
  });

  it("keeps a with at least 3 px tall, however few of its cell's days it is", () => {
    const from = "2025-06-01";
    // One had a month: a 1-in-30 share would be a sliver.
    const days = dateRange(from, TODAY).map((date) => ({ ...emptyDayLog(date), alcohol: date.endsWith("-15") }));
    show(days, 0, from);
    const month = cells("alcohol")[0]!; // June 2025: 30 days
    expect([month.dataset.none, month.dataset.had]).toEqual(["29", "1"]);
    const [none, had] = [...month.children] as [HTMLElement, HTMLElement];
    expect(had.className).toMatch(/\bmin-h-\[3px\]/);
    expect(had.className).toMatch(/\bshrink-0\b/);
    expect(had.style.height).toBe(`${(1 / 30) * 100}%`);
    // The without share gives way to it instead of pushing it out of the cell.
    expect(none.className).not.toMatch(/shrink-0/);
  });

  it("names an All range by its first day", () => {
    const from = "2025-06-01";
    show(pattern({ caffeine: "n" }), 0, from);
    expect(screen.getByText("Since Jun 1, 2025")).toBeTruthy();
    expect(legend()).toContain("a cell a month");
    expect(summary("caffeine")).toMatch(/Since Jun 1, 2025: 1 without, 0 with, 520 not logged\.$/);
    expect(cells("caffeine")).toHaveLength(18);
    // The last month (Nov 1–3) is cut by today: drawn at half a month, not three days' width.
    expect(cells("caffeine").at(-1)!.style.flexGrow).toBe("15");
  });

  it("on All, starts at the earliest logged flag when that is before Fuel's start", () => {
    // Fuel's All starts Oct 5 (its first weight); caffeine has been logged since Jan 5.
    const days = dateRange("2026-01-05", TODAY).map((date) => ({ ...emptyDayLog(date), caffeine: true }));
    show(days, 0, "2026-10-05");
    expect(screen.getByText("Since Jan 5")).toBeTruthy();
    expect(summary("caffeine")).toMatch(/Since Jan 5: 0 without, 303 with, 0 not logged\.$/);
  });

  it("is outside the checklist's language: no gold, no celebration, no live announcements", () => {
    const { container } = show(pattern({ alcohol: "n".repeat(30) }));
    expect(container.innerHTML).not.toMatch(/gold|aria-live|role="status"|role="img"/);
  });
});
