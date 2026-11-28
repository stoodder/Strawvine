/**
 * A rehab block's section on Train (the training day): "Rehab · Knee rehab · Week 2 of 6" (the
 * name links to Program › Rehab), its count once started; the blocks with supersets and "Log next
 * round", no load hints; its own "+ Exercise" and Reorder; Not today while nothing is logged, then
 * one muted line and Bring back; not set up: a line saying so, "+ Exercise", and "Start from …'s
 * last session" when an earlier block has one. It saves nothing: every control goes through its props.
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import type { Block, BlockExercise, RehabProgram, Session, SetEntry } from "../../../shared/schemas";
import { scopeState, skipSection, type DaySection as DaySectionInfo } from "../../../shared/sections";
import { blankSet, countsOf } from "../../../shared/session";
import type { BlockActions, BlockListContext } from "./ExerciseBlockList";
import { RehabSection, type RehabSectionProps } from "./RehabSection";

const KNEE: RehabProgram = {
  id: "knee",
  name: "Knee rehab",
  start: "2026-10-19",
  weeks: 6,
  days: [false, true, false, true, false, true, false],
  carry: "last",
};
const names: Record<number, string> = { 30: "Spanish squat hold", 31: "Terminal knee extension", 32: "Step-down" };
const sets = (id: string, n = 3, o: Partial<SetEntry> = {}) =>
  Array.from({ length: n }, (_, i) => ({ ...blankSet({ id: `${id}-${i}`, targetReps: 15, targetWeight: null }), ...o }));
const ex = (exerciseId: number, o: Partial<BlockExercise> = {}): BlockExercise => ({
  exerciseId,
  measure: "reps",
  sets: sets(String(exerciseId)),
  ...o,
});
const superset: Block = { id: "ss", kind: "rehab", rehab: "knee", exercises: [ex(30, { measure: "seconds" }), ex(31)] };
const single: Block = { id: "sd", kind: "rehab", rehab: "knee", exercises: [ex(32)] };
const session = (blocks: Block[]): Session => ({
  date: "2026-10-26",
  label: "Push",
  cycle: 1,
  week: 1,
  deload: false,
  primaryMaxLb: 225,
  notes: "",
  completedAt: null,
  blocks,
});
const day = { date: "2026-10-26", today: "2026-10-26", isToday: true, isPreview: false, isRecord: false, weekday: "Monday" };
const ctx: BlockListContext = {
  isPreview: false,
  isRecord: false,
  letters: new Map([["ss", "B"]]),
  exName: (id) => names[id] ?? "Exercise",
  exWeighted: () => false,
  folded: () => false,
};
const blockActions = (o: Partial<BlockActions> = {}): BlockActions => ({
  onFold: vi.fn(),
  onCheck: vi.fn(),
  onEditSet: vi.fn(),
  onOptions: vi.fn(),
  onUnskip: vi.fn(),
  onAddSet: vi.fn(),
  onManage: vi.fn(),
  onApplyHint: vi.fn(),
  onDismissHint: vi.fn(),
  ...o,
});

function setup(blocks: Block[], o: Partial<RehabSectionProps> = {}) {
  const s = session(blocks);
  const counts = countsOf(blocks);
  const status: DaySectionInfo["status"] =
    blocks.length && blocks.every((b) => b.exercises.every((e) => e.skipped)) ? "skipped" : counts.done > 0 ? "progress" : "todo";
  const p: RehabSectionProps = {
    day,
    index: 3,
    anchor: "rehab",
    section: {
      key: "rehab",
      status,
      counts,
      planned: true,
      added: false,
      empty: blocks.length === 0,
      rehab: { id: "knee", program: KNEE },
    },
    blocks,
    state: scopeState(s, { rehab: "knee" }),
    list: ctx,
    blockActions: blockActions(),
    onAdd: vi.fn(),
    blocksFull: false,
    onReorder: vi.fn(),
    onSkip: vi.fn(),
    onBringBack: vi.fn(),
    ...o,
  };
  render(
    <MemoryRouter>
      <RehabSection {...p} />
    </MemoryRouter>,
  );
  return p;
}
const region = () => screen.getByRole("region", { name: "Rehab" });
const listed = () =>
  [...region().querySelectorAll('[data-control="options"]')].map((b) => b.getAttribute("aria-label")!.replace(/ options$/, ""));

describe("RehabSection", () => {
  it("is the day's numbered Rehab section: its block and week, the name a link to Program › Rehab", () => {
    setup([superset, single]);
    const section = region();
    expect(section.id).toBe("rehab");
    expect(section.querySelector("[data-index]")!.textContent).toBe("03");
    expect(within(section).getByRole("link", { name: "Knee rehab" }).getAttribute("href")).toBe("/program#rehab");
    expect(section.textContent).toContain("Knee rehab · Week 2 of 6");
    expect(listed()).toEqual(["Spanish squat hold", "Terminal knee extension", "Step-down"]);
    expect(within(section).getByRole("button", { name: "Manage Superset B" })).toBeTruthy();
  });

  it("no load hints, its own + Exercise and Reorder", () => {
    const p = setup([superset, single]);
    expect(region().textContent).not.toMatch(/Last time|try/);
    fireEvent.click(screen.getByRole("button", { name: "Add exercise to Rehab" }));
    fireEvent.click(screen.getByRole("button", { name: "Reorder rehab" }));
    expect(p.onAdd).toHaveBeenCalledTimes(1);
    expect(p.onReorder).toHaveBeenCalledTimes(1);
  });

  it("a superset logs its next round from under its members (with the screen's action)", () => {
    const onLogRound = vi.fn();
    setup([superset], { blockActions: blockActions({ onLogRound }) });
    fireEvent.click(screen.getByRole("button", { name: "Log next round of Superset B" }));
    expect(onLogRound).toHaveBeenCalledWith("ss");
  });

  it("Not today while nothing is logged", () => {
    const p = setup([superset, single]);
    fireEvent.click(screen.getByRole("button", { name: "Not today: Rehab" }));
    expect(p.onSkip).toHaveBeenCalledTimes(1);
  });

  it("started: no Not today, the count", () => {
    const logged: Block = { ...single, exercises: [ex(32, { sets: sets("32", 3, { done: true, reps: 15 }) })] };
    setup([superset, logged]);
    expect(screen.queryByRole("button", { name: "Not today: Rehab" })).toBeNull();
    expect(within(region()).getByText("3 of 9 sets")).toBeTruthy();
  });

  it("Not today: one muted line of what it held, and Bring back", () => {
    const skipped = skipSection(session([superset, single]), { rehab: "knee" }).blocks;
    const p = setup(skipped);
    expect(region().dataset.state).toBe("skipped");
    expect(within(region()).getByText("Spanish squat hold · Terminal knee extension · Step-down")).toBeTruthy();
    expect(listed()).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Bring back Rehab" }));
    expect(p.onBringBack).toHaveBeenCalledTimes(1);
  });

  it("not set up: says so, + Exercise, and starts from an earlier block's last session in one tap", () => {
    const onStart = vi.fn();
    const p = setup([], { startFrom: { name: "Ankle rehab", onStart } });
    expect(region().querySelector("[data-rehab-empty]")).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Not today: Rehab" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Start from Ankle rehab's last session" }));
    fireEvent.click(screen.getByRole("button", { name: "Add exercise to Rehab" }));
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(p.onAdd).toHaveBeenCalledTimes(1);
  });

  it("a preview: the plan, no controls", () => {
    setup([superset, single], { day: { ...day, isPreview: true }, list: { ...ctx, isPreview: true } });
    expect(screen.queryByRole("button", { name: "Add exercise to Rehab" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Not today/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Log next round/ })).toBeNull();
  });
});
