/**
 * Progress › Fuel's "Also today" (SPEC §4.7): per substance, the days recorded none since the last
 * had, the longest run and a strip of the chart range in the chips' colours — neutral words, a 0
 * that is plain text, a quiet line for a flag never recorded, nothing at all before any is.
 */
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { addDays, dateRange } from "../../../shared/dates";
import { emptyDayLog } from "../../../shared/empty";
import type { DayLog } from "../../../shared/schemas";
import type { SubstanceKey } from "../../../shared/substances";
import { SubstanceStreaks } from "./SubstanceStreaks";

const TODAY = "2026-11-03"; // a Tuesday

/** One character per day ending today: "n" none, "h" had, "." not recorded. */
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
const cells = (k: SubstanceKey) => [...row(k).querySelectorAll<HTMLElement>("[data-strip] > div")];

describe("SubstanceStreaks", () => {
  it("renders nothing until one of the flags has been recorded", () => {
    const { container } = show(pattern({}).concat(dateRange(addDays(TODAY, -5), TODAY).map((d) => emptyDayLog(d))));
    expect(container.innerHTML).toBe("");
  });

  it("has a row per substance in the editor's order, a quiet line for one never recorded", () => {
    show(pattern({ alcohol: "nnhnnn.n", caffeine: "hhhh" }));
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Also today");
    const rows = [...document.querySelectorAll<HTMLElement>("[data-substance]")];
    expect(rows.map((r) => r.dataset.substance)).toEqual(["alcohol", "nicotine", "thc", "caffeine"]);
    expect(row("nicotine").textContent).toContain("Not recorded yet");
    expect(row("nicotine").querySelector("[data-strip]")).toBeNull();
    expect(summary("thc")).toBe("THC: not recorded yet.");
  });

  it("shows the current run, the longest and the range's counts, and says it all in one sentence", () => {
    show(pattern({ alcohol: "nnnnnhnn.n." }));
    const r = row("alcohol");
    expect(r.querySelector("[data-current]")!.textContent).toBe("3 days none");
    expect(r.textContent).toContain("Longest 5");
    expect(r.textContent).toContain("8 none · 1 had");
    expect(summary("alcohol")).toBe("Alcohol: 3 days none, longest 5. Last 30 days: 8 none, 1 had, 21 not recorded.");
  });

  it("shows a 0 after a had as plain text, never in the warn colour", () => {
    show(pattern({ caffeine: "nnnh" }));
    const current = row("caffeine").querySelector<HTMLElement>("[data-current]")!;
    expect(current.textContent).toBe("0 days none");
    expect(current.outerHTML).not.toMatch(/warn|gold|accent/);
    expect(row("caffeine").innerHTML).not.toMatch(/text-(warn|gold|accent)/);
    expect(summary("caffeine")).toMatch(/^Caffeine: 0 days none, longest 3\./);
    // Neutral words only.
    expect(document.body.textContent).not.toMatch(/clean|sober|relapse|fail|broke/i);
  });

  it("says when the count is as of, once the latest record is older than yesterday", () => {
    show(pattern({ alcohol: "hnnnn...", thc: "nn." }));
    expect(row("alcohol").textContent).toContain("Longest 4 · last recorded Oct 31");
    expect(summary("alcohol")).toMatch(/^Alcohol: 4 days none as of Oct 31, longest 4\./);
    // Recorded yesterday (today not yet): the morning's normal state, no "as of".
    expect(row("thc").textContent).not.toContain("last recorded");
    expect(row("thc").querySelector("[data-current]")!.textContent).toBe("2 days none");
  });

  it("draws a cell per day of a 30-day range: lime none, coral had, the bare track when not recorded", () => {
    show(pattern({ alcohol: "nh." }));
    const strip = cells("alcohol");
    expect(strip).toHaveLength(30);
    const [none, had, gap] = strip.slice(-3) as [HTMLElement, HTMLElement, HTMLElement];
    expect(none.querySelector(".bg-accent\\/70")).not.toBeNull();
    expect(none.querySelector(".bg-warn\\/55")).toBeNull();
    expect(had.querySelector(".bg-warn\\/55")).not.toBeNull();
    expect(gap.children).toHaveLength(0);
    expect(gap.className).toContain("bg-[var(--track)]");
    // Not recorded at all in the range: every cell empty.
    expect(strip.slice(0, -3).every((c) => c.children.length === 0)).toBe(true);
  });

  it("draws weeks on the 90-day range, each as wide as its days, with its share of none and had", () => {
    const from = addDays(TODAY, -89);
    const days = dateRange(from, TODAY).map((date, i) => ({ ...emptyDayLog(date), alcohol: i % 7 === 3 ? true : false }));
    show(days, 90, from);
    const strip = cells("alcohol");
    expect(strip).toHaveLength(14);
    expect(strip.map((c) => c.style.flexGrow)).toEqual(["4", ...Array(12).fill("7"), "2"]);
    const full = strip[1]!;
    expect([full.dataset.none, full.dataset.had]).toEqual(["6", "1"]);
    expect((full.children[0] as HTMLElement).style.height).toBe(`${(6 / 7) * 100}%`);
    expect(screen.getByText("Last 90 days, each cell a week")).toBeTruthy();
    expect(summary("alcohol")).toMatch(/Last 90 days: 77 none, 13 had, 0 not recorded\.$/);
  });

  it("names an All range by its first day", () => {
    const from = "2025-06-01";
    show(pattern({ caffeine: "n" }), 0, from);
    expect(screen.getByText("Since Jun 1, 2025, each cell a month")).toBeTruthy();
    expect(summary("caffeine")).toMatch(/Since Jun 1, 2025: 1 none, 0 had, 520 not recorded\.$/);
    expect(cells("caffeine")).toHaveLength(18);
  });

  it("is outside the checklist's language: no gold, no celebration, no live announcements", () => {
    const { container } = show(pattern({ alcohol: "n".repeat(30) }));
    expect(container.innerHTML).not.toMatch(/gold|aria-live|role="status"|role="img"/);
  });
});
