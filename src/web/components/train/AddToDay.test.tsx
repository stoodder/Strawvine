/**
 * The day's pieces on Train (SPEC §6.7): what the day line says (`describeDay`), the rail's nodes
 * (`railNodes`), what Add to the day offers (`addableSections`) and remembers (`useAddedSections`,
 * view state for the life of the page), its chips, the preview's plan lines (`planLine`), and the
 * section head's stable hooks for the screen's focus hand-offs.
 */
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Session } from "../../../shared/schemas";
import { blankSet } from "../../../shared/session";
import type { DaySection as DaySectionInfo } from "../../../shared/sections";
import { AddToDay, addableSections, forgetAddedSections, useAddedSections } from "./AddToDay";
import { DaySection } from "./DaySection";
import { planLine, rehabCarryNote, rehabPreviewMeta } from "./PlanPreview";
import { railNodeName } from "./DayRail";
import { describeDay, railNodes } from "./TrainHeader";

const sec = (key: DaySectionInfo["key"], status: DaySectionInfo["status"], o: Partial<DaySectionInfo> = {}): DaySectionInfo => ({
  key,
  status,
  counts: { done: 0, total: key === "metcon" || key === "zone2" ? 1 : 10 },
  planned: true,
  added: false,
  empty: false,
  ...o,
});
const line = (
  sections: DaySectionInfo[],
  o: { preview?: boolean; complete?: boolean; current?: DaySectionInfo | null; past?: boolean } = {},
) => {
  const v = describeDay(sections, { preview: !!o.preview, complete: !!o.complete, current: o.current ?? null, past: o.past });
  return [v.badge, v.lead, v.text].filter(Boolean).join(" | ");
};

afterEach(() => {
  cleanup();
  forgetAddedSections();
});

describe("describeDay", () => {
  it("a rest day, a preview", () => {
    expect(line([])).toBe("Rest day · nothing planned");
    expect(line([], { preview: true })).toBe("Preview | Rest day · nothing planned");
    expect(line([sec("metcon", "planned"), sec("zone2", "planned")], { preview: true })).toBe("Preview | 2 sections planned");
    expect(line([sec("zone2", "planned")], { preview: true })).toBe("Preview | 1 section planned");
  });

  it("today: the section the day is at — never a count (the rail counts)", () => {
    const strength = sec("strength", "progress", { counts: { done: 5, total: 16 } });
    const four = [sec("metcon", "done"), strength, sec("rehab", "todo"), sec("zone2", "todo")];
    expect(line(four, { current: strength })).toBe("Strength in progress");
    const metcon = sec("metcon", "todo");
    expect(line([metcon, sec("zone2", "todo")], { current: metcon })).toBe("Next: Metcon");
    // Everything left was skipped, nothing done: not complete.
    expect(line([sec("metcon", "skipped"), sec("zone2", "skipped")])).toBe("Metcon and Zone 2 not today");
  });

  it("complete: DAY COMPLETE, and what was not today", () => {
    expect(line([sec("metcon", "done"), sec("strength", "done"), sec("rehab", "skipped"), sec("zone2", "done")], { complete: true })).toBe(
      "Day complete | Rehab not today",
    );
    expect(line([sec("zone2", "done", { added: true, planned: false })], { complete: true })).toBe("Day complete");
  });

  it("a past day: what wasn't done, or nothing logged; rehab not set up isn't counted", () => {
    const past = [sec("metcon", "notDone"), sec("strength", "done"), sec("rehab", "notSetUp", { empty: true }), sec("zone2", "notDone")];
    expect(line(past)).toBe("Not done: Metcon, Zone 2");
    const none = [sec("metcon", "notDone"), sec("strength", "notDone"), sec("rehab", "notSetUp", { empty: true }), sec("zone2", "notDone")];
    expect(line(none)).toBe("Nothing logged");
    // Begun and not finished counts as not done on a past day (said by the screen, or inferred from a Not done).
    const begun = sec("strength", "progress");
    expect(line([sec("metcon", "done"), begun], { past: true, current: begun })).toBe("Not done: Strength");
    expect(line([sec("rehab", "todo", { empty: true })])).toBe("Rehab · not set up yet");
  });

  it("only sections added for the day: a rest day, with what was added", () => {
    const zone2 = sec("zone2", "todo", { added: true, planned: false });
    expect(line([zone2], { current: zone2 })).toBe("Rest day · Zone 2 added");
    const begun = sec("zone2", "progress", { added: true, planned: false });
    expect(line([begun], { current: begun })).toBe("Rest day · Zone 2 added");
    expect(line([sec("metcon", "todo", { added: true, planned: false }), zone2])).toBe("Rest day · Metcon and Zone 2 added");
  });
});

describe("railNodes", () => {
  const anchor = (s: DaySectionInfo) => s.key;
  it("states, counts and words per section", () => {
    const strength = sec("strength", "progress", { counts: { done: 5, total: 16 } });
    const nodes = railNodes(
      [sec("metcon", "done"), strength, sec("rehab", "notSetUp", { empty: true, counts: { done: 0, total: 0 } }), sec("zone2", "done")],
      { anchor, current: strength, zone2: { minutes: 35, planned: 30 } },
    );
    expect(nodes.map((n) => [n.id, n.state, n.status ?? null, n.count ?? null, !!n.current])).toEqual([
      ["metcon", "done", null, null, false],
      ["strength", "active", null, { done: 5, total: 16 }, true],
      ["rehab", "todo", "Not set up", null, false],
      ["zone2", "done", "35 min", null, false],
    ]);
    // Not set up is said as its state, not "to do".
    expect(railNodeName(nodes[2]!)).toBe("Rehab, not set up");
  });

  it("two rehab blocks: each node's name says which", () => {
    const program = (id: string, name: string) => ({
      id,
      name,
      start: "2026-11-02",
      weeks: 6,
      days: [false, true, false, true, false, true, false],
      carry: "last" as const,
    });
    const knee = sec("rehab", "progress", { counts: { done: 2, total: 9 }, rehab: { id: "knee", program: program("knee", "Knee rehab") } });
    const hip = sec("rehab", "todo", { counts: { done: 0, total: 6 }, rehab: { id: "hip", program: program("hip", "Hip rehab") } });
    const nodes = railNodes([knee, hip], { anchor: (s) => s.rehab!.id, current: knee, zone2: { minutes: null, planned: 30 } });
    expect(nodes.map(railNodeName)).toEqual(["Rehab, Knee rehab, in progress, 2 of 9 sets", "Rehab, Hip rehab, to do, 0 of 6 sets"]);
    // One rehab block: just "Rehab".
    expect(railNodeName(railNodes([knee], { anchor: () => "rehab", current: knee, zone2: { minutes: null, planned: 30 } })[0]!)).toBe(
      "Rehab, in progress, 2 of 9 sets",
    );
  });

  it("a preview says what is planned; a plan done early, the day it was", () => {
    const nodes = railNodes(
      [sec("metcon", "planned"), sec("strength", "planned", { counts: { done: 0, total: 14 } }), sec("zone2", "planned")],
      { anchor, current: null, zone2: { minutes: null, planned: 30 } },
    );
    expect(nodes.map((n) => [n.state, n.status ?? null, n.spoken ?? null])).toEqual([
      ["planned", null, null],
      ["planned", "14 sets", "14 sets planned"],
      ["planned", "30 min", "30 minutes planned"],
    ]);
    const [early] = railNodes([sec("strength", "done", { doneOn: "2026-11-15" })], {
      anchor,
      current: null,
      zone2: { minutes: null, planned: 30 },
    });
    expect(early!.status).toBe("Done Sun");
  });
});

describe("Add to the day", () => {
  it("offers what the day hasn't got, in the day's order — Rehab only with a block in force", () => {
    expect(addableSections([], false)).toEqual(["metcon", "strength", "zone2"]);
    expect(addableSections([], true)).toEqual(["metcon", "strength", "rehab", "zone2"]);
    expect(addableSections([sec("strength", "todo"), sec("zone2", "todo")], true)).toEqual(["metcon", "rehab"]);
  });

  it("chips, each named for what it adds; nothing at all when there is nothing to add", () => {
    const onAdd = vi.fn();
    const { container, rerender } = render(<AddToDay keys={["metcon", "zone2"]} onAdd={onAdd} />);
    expect(screen.getByRole("heading", { level: 2, name: "Add to the day" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add Zone 2 to the day" }));
    expect(onAdd).toHaveBeenCalledWith("zone2");
    // No footnote under the chips: the note is each chip's accessible description.
    const chip = screen.getByRole("button", { name: "Add Zone 2 to the day" });
    expect(document.getElementById(chip.getAttribute("aria-describedby")!)!.textContent).toBe(
      "Logged like a planned section. It doesn't change the plan or the streak.",
    );
    expect(screen.queryByText(/don't change the plan or the streak/)).toBeNull();
    rerender(<AddToDay keys={[]} onAdd={onAdd} />);
    expect(container.innerHTML).toBe("");
  });

  it("remembers what was added per day for the life of the page (view state, never saved)", () => {
    const first = renderHook(({ date }) => useAddedSections(date), { initialProps: { date: "2026-11-15" } });
    act(() => first.result.current.add("zone2"));
    act(() => first.result.current.add("zone2"));
    expect(first.result.current.added).toEqual(["zone2"]);
    first.rerender({ date: "2026-11-16" });
    expect(first.result.current.added).toEqual([]);
    first.rerender({ date: "2026-11-15" });
    expect(first.result.current.added).toEqual(["zone2"]);
    first.unmount();
    // Train left and come back to: still there.
    const again = renderHook(() => useAddedSections("2026-11-15"));
    expect(again.result.current.has("zone2")).toBe(true);
    act(() => again.result.current.remove("zone2"));
    expect(again.result.current.added).toEqual([]);
  });
});

describe("the preview's plan lines", () => {
  it("an exercise's sets at their targets, in the folded row's words", () => {
    const sets = [1, 2, 3].map((i) => blankSet({ id: `s${i}`, targetReps: 10, targetWeight: 50 }));
    expect(planLine({ sets, measure: "reps" }, "accessory", true)).toBe("3 × 10 · 50 lb");
    expect(planLine({ sets: sets.map((s) => ({ ...s, targetWeight: null })), measure: "reps" }, "accessory", false)).toBe("3 × 10 reps");
    const main = [
      blankSet({ id: "m1", targetReps: 6, targetWeight: 170 }),
      blankSet({ id: "m2", targetReps: 12, targetWeight: 140, amrap: true }),
    ];
    expect(planLine({ sets: main, measure: "reps" }, "primary", true)).toBe("170 × 6 · 140 × 12 AMRAP");
  });

  it("a previewed rehab session says where it carries from", () => {
    const knee = {
      id: "knee",
      name: "Knee rehab",
      start: "2026-10-19",
      weeks: 6,
      days: [false, true, false, true, false, true, false],
      carry: "last" as const,
    };
    const rehab = (date: string, done: boolean): Session => ({
      date,
      label: "",
      cycle: null,
      week: null,
      deload: false,
      primaryMaxLb: null,
      notes: "",
      completedAt: null,
      blocks: [
        {
          id: `r${date}`,
          kind: "rehab",
          rehab: "knee",
          exercises: [{ exerciseId: 1, measure: "reps", sets: [{ ...blankSet({ id: "s", targetReps: 10, targetWeight: null }), done }] }],
        },
      ],
    });
    // Friday Oct 30 carries Wednesday's logged session (Monday's was only planned).
    const sessions = [rehab("2026-10-26", true), rehab("2026-10-28", true)];
    expect(rehabCarryNote("2026-10-30", knee, sessions)).toBe("from Wed's session");
    expect(rehabPreviewMeta("2026-10-30", knee, sessions)).toBe("Knee rehab · Week 2 · from Wed's session");
    // Further back than a week: its date.
    expect(rehabCarryNote("2026-11-13", knee, sessions)).toBe("from Oct 28's session");
    // A first session carries nothing.
    expect(rehabCarryNote("2026-10-30", knee, [])).toBeNull();
    expect(rehabPreviewMeta("2026-10-30", knee, [])).toBe("Knee rehab · Week 2");
  });
});

describe("a section head's hooks", () => {
  it("Skip and Bring back carry the section's anchor for the screen's focus hand-offs", () => {
    const { rerender } = render(<DaySection id="strength" index={2} title="Strength" state="todo" onSkip={() => {}} />);
    expect(screen.getByRole("button", { name: "Skip Strength" }).getAttribute("data-skip-section")).toBe("strength");
    rerender(<DaySection id="strength" index={2} title="Strength" state="skipped" onBringBack={() => {}} skippedLine="Bench" />);
    expect(screen.getByRole("button", { name: "Bring back Strength" }).getAttribute("data-bring-back-section")).toBe("strength");
  });
});
