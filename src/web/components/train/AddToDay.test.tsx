/**
 * The day's pieces on Train (SPEC §6.7): what the day line says (`describeDay`), the rail's nodes
 * (`railNodes`), what Add to the day offers (`addableSections`) and remembers (`useAddedSections`,
 * view state for the life of the page), its chips, the preview's plan lines (`planLine`), and the
 * section head's stable hooks for the screen's focus hand-offs.
 */
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { blankSet } from "../../../shared/session";
import type { DaySection as DaySectionInfo } from "../../../shared/sections";
import { AddToDay, addableSections, forgetAddedSections, useAddedSections } from "./AddToDay";
import { DaySection } from "./DaySection";
import { planLine } from "./PlanPreview";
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
const line = (sections: DaySectionInfo[], o: { preview?: boolean; complete?: boolean; current?: DaySectionInfo | null } = {}) => {
  const v = describeDay(sections, { preview: !!o.preview, complete: !!o.complete, current: o.current ?? null });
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

  it("today: what is done, and the section the day is at", () => {
    const strength = sec("strength", "progress", { counts: { done: 5, total: 16 } });
    const four = [sec("metcon", "done"), strength, sec("rehab", "todo"), sec("zone2", "todo")];
    expect(line(four, { current: strength })).toBe("1 of 4 done · Strength in progress");
    const metcon = sec("metcon", "todo");
    expect(line([metcon, sec("zone2", "todo")], { current: metcon })).toBe("0 of 2 done · Next: Metcon");
    // Everything left was skipped, nothing done: not complete.
    expect(line([sec("metcon", "skipped"), sec("zone2", "skipped")])).toBe("0 of 2 done · Metcon and Zone 2 not today");
  });

  it("complete: how many, and what was not today", () => {
    expect(line([sec("metcon", "done"), sec("strength", "done"), sec("rehab", "skipped"), sec("zone2", "done")], { complete: true })).toBe(
      "Day complete | 3 of 4 · Rehab not today",
    );
    expect(line([sec("zone2", "done", { added: true, planned: false })], { complete: true })).toBe("Day complete | 1 of 1");
  });

  it("a past day: what wasn't done; rehab not set up isn't counted", () => {
    const past = [sec("metcon", "notDone"), sec("strength", "done"), sec("rehab", "notSetUp", { empty: true }), sec("zone2", "notDone")];
    expect(line(past)).toBe("1 of 3 done · Metcon and Zone 2 not done");
    expect(line([sec("rehab", "todo", { empty: true })])).toBe("Rehab · not set up yet");
  });

  it("only sections added for the day: a rest day until one is begun", () => {
    const zone2 = sec("zone2", "todo", { added: true, planned: false });
    expect(line([zone2], { current: zone2 })).toBe("Rest day · nothing planned");
    const begun = sec("zone2", "progress", { added: true, planned: false });
    expect(line([begun], { current: begun })).toBe("0 of 1 done · Zone 2 in progress");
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
    expect(screen.getByText(/don't change the plan or the streak/)).toBeTruthy();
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
});

describe("a section head's hooks", () => {
  it("Skip and Bring back carry the section's anchor for the screen's focus hand-offs", () => {
    const { rerender } = render(<DaySection id="strength" index={2} title="Strength" state="todo" onSkip={() => {}} />);
    expect(screen.getByRole("button", { name: "Skip Strength" }).getAttribute("data-skip-section")).toBe("strength");
    rerender(<DaySection id="strength" index={2} title="Strength" state="skipped" onBringBack={() => {}} skippedLine="Bench" />);
    expect(screen.getByRole("button", { name: "Bring back Strength" }).getAttribute("data-bring-back-section")).toBe("strength");
  });
});
