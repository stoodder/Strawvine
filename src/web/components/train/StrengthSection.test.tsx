/**
 * Strength on the training day: the numbered section with Main lift, Accessories
 * and Core as subsections (h3 under its h2), each label row with its state and Not today while
 * nothing in it is logged, a part skipped shown as one muted line with Bring back, "+ Exercise"
 * per subsection, Reorder at Accessories' foot, and the one `data-fold-end` after the last
 * strength list. Without `section` it is Train as before. Whether a part shows as Not today holds
 * while a field is typed in. It saves nothing: every control goes through its props.
 */
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import type { Block, BlockExercise, Session, SetEntry } from "../../../shared/schemas";
import { scopeState, skipSection, type DaySection as DaySectionInfo } from "../../../shared/sections";
import { blankSet, strengthCounts } from "../../../shared/session";
import type { BlockActions, BlockListContext } from "./ExerciseBlockList";
import { StrengthSection, strengthHighlight, type StrengthSectionProps, type StrengthSkips } from "./StrengthSection";

const names: Record<number, string> = { 1: "Bench press", 10: "Rows", 11: "Dips", 20: "Plank", 21: "Hollow hold" };
const sets = (id: string, n = 2, o: Partial<SetEntry> = {}) =>
  Array.from({ length: n }, (_, i) => ({ ...blankSet({ id: `${id}-${i}`, targetReps: 10, targetWeight: null }), ...o }));
const ex = (exerciseId: number, o: Partial<BlockExercise> = {}): BlockExercise => ({
  exerciseId,
  measure: "reps",
  sets: sets(String(exerciseId)),
  ...o,
});
const main: Block = { id: "main", kind: "primary", exercises: [ex(1, { sets: sets("m", 4, { targetWeight: 150 }) })] };
const rows: Block = { id: "rows", kind: "accessory", exercises: [ex(10)] };
const dips: Block = { id: "dips", kind: "accessory", exercises: [ex(11)] };
const couplet: Block = { id: "core", kind: "accessory", section: "core", exercises: [ex(20), ex(21)] };
const session = (blocks: Block[] = [main, rows, dips, couplet]): Session => ({
  date: "2026-11-02",
  label: "Push",
  cycle: 1,
  week: 2,
  deload: false,
  primaryMaxLb: 225,
  notes: "",
  completedAt: null,
  blocks,
});
const day = { date: "2026-11-02", today: "2026-11-02", isToday: true, isPreview: false, isRecord: false, weekday: "Monday" };
const info = (s: Session, o: Partial<DaySectionInfo> = {}): DaySectionInfo => ({
  key: "strength",
  status: "todo",
  counts: strengthCounts(s),
  planned: true,
  added: false,
  empty: false,
  ...o,
});
const ctx: BlockListContext = {
  isPreview: false,
  isRecord: false,
  letters: new Map([["core", "A"]]),
  exName: (id) => names[id] ?? "Exercise",
  exWeighted: () => false,
  folded: () => false,
};
const blockActions = (): BlockActions => ({
  onFold: vi.fn(),
  onCheck: vi.fn(),
  onEditSet: vi.fn(),
  onOptions: vi.fn(),
  onUnskip: vi.fn(),
  onAddSet: vi.fn(),
  onManage: vi.fn(),
  onApplyHint: vi.fn(),
  onDismissHint: vi.fn(),
});

function props(s: Session, o: Partial<StrengthSectionProps> & { skips?: Partial<StrengthSkips> } = {}) {
  const onAdd = vi.fn();
  const onAddCore = vi.fn();
  const onReorder = vi.fn();
  const onSkip = vi.fn();
  const onBringBack = vi.fn();
  const p: StrengthSectionProps = {
    day,
    session: s,
    exById: () => undefined,
    toProgram: { from: "/train" },
    main: {
      block: s.blocks.find((b) => b.kind === "primary"),
      ex: s.blocks.find((b) => b.kind === "primary")?.exercises[0],
      exId: 1,
      name: "Bench press",
      max: null,
      started: false,
      skipped: !!s.blocks.find((b) => b.kind === "primary")?.skipped,
      done: false,
      plannedCount: 4,
      skippedMain: 0,
      openMain: 4,
      nextMain: null,
      missingMain: [],
      swap: null,
      added: null,
      canAdd: false,
      notice: null,
    },
    mainActions: {
      onSetMax: vi.fn(),
      onSwap: vi.fn(),
      onRemoveAdded: vi.fn(),
      onSkip: vi.fn(),
      onSkipRest: vi.fn(),
      onRestore: vi.fn(),
      onAddSet: vi.fn(),
      onAmrap: vi.fn(),
    },
    accessories: {
      blocks: s.blocks.filter((b) => b.kind === "accessory" && b.section !== "core"),
      newProgramDay: false,
      blocksFull: false,
      onAdd,
      onReorder,
    },
    list: ctx,
    blockActions: blockActions(),
    section: info(s),
    index: 2,
    anchor: "strength",
    counts: strengthCounts(s),
    volume: 0,
    core: { blocks: s.blocks.filter((b) => b.section === "core"), onAdd: onAddCore },
    ...o,
    skips: {
      strength: scopeState(s, "strength"),
      accessories: scopeState(s, "accessories"),
      core: scopeState(s, "core"),
      onSkip,
      onBringBack,
      ...o.skips,
    },
  };
  return { p, onAdd, onAddCore, onReorder, onSkip, onBringBack };
}

const show = (p: StrengthSectionProps) =>
  render(
    <MemoryRouter>
      <StrengthSection {...p} />
    </MemoryRouter>,
  );
const subsection = (name: string) => document.querySelector<HTMLElement>(`[data-subsection="${name}"]`)!;
const listed = (el: HTMLElement) =>
  [...el.querySelectorAll('[data-control="options"]')].map((b) => b.getAttribute("aria-label")!.replace(/ options$/, ""));

describe("StrengthSection on the training day", () => {
  it("is the numbered Strength section: Main lift, Accessories and Core as h3s, each list its own blocks", () => {
    const { p } = props(session());
    show(p);
    const section = screen.getByRole("region", { name: "Strength" });
    expect(section.id).toBe("strength");
    expect(
      within(section)
        .getAllByRole("heading", { level: 3 })
        .map((h) => h.textContent),
    ).toEqual(["Main lift", "Accessories", "Core"]);
    expect(listed(subsection("accessories"))).toEqual(["Rows", "Dips"]);
    expect(listed(subsection("core"))).toEqual(["Plank", "Hollow hold"]);
    // Their state in words, at the right of the label row.
    expect(within(subsection("accessories")).getByText("0 of 4 sets")).toBeTruthy();
    expect(within(subsection("core")).getByText("0 of 4 sets")).toBeTruthy();
    // One place where the exercises end, after the last strength list.
    const ends = document.querySelectorAll("[data-fold-end]");
    expect(ends).toHaveLength(1);
    expect(subsection("core").compareDocumentPosition(ends[0]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("each subsection's + Exercise adds into it; Reorder sits at Accessories' foot", () => {
    const { p, onAdd, onAddCore, onReorder } = props(session());
    show(p);
    fireEvent.click(within(subsection("accessories")).getByRole("button", { name: "Add exercise to Accessories" }));
    fireEvent.click(within(subsection("core")).getByRole("button", { name: "Add exercise to Core" }));
    fireEvent.click(within(subsection("accessories")).getByRole("button", { name: "Reorder workout" }));
    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(onAddCore).toHaveBeenCalledTimes(1);
    expect(onReorder).toHaveBeenCalledTimes(1);
  });

  it("Skip on Accessories, Core and Strength while nothing in it is logged — not once something is", () => {
    const { p, onSkip } = props(session());
    show(p);
    fireEvent.click(screen.getByRole("button", { name: "Skip Core" }));
    fireEvent.click(screen.getByRole("button", { name: "Skip Accessories" }));
    fireEvent.click(screen.getByRole("button", { name: "Skip Strength" }));
    expect(onSkip.mock.calls.map((c) => c[0])).toEqual(["core", "accessories", "strength"]);
  });

  it("a set logged in Accessories: its Skip and Strength's go; Core's stays", () => {
    const logged: Block = { ...rows, exercises: [ex(10, { sets: sets("10", 2, { done: true, reps: 10 }) })] };
    const s = session([main, logged, dips, couplet]);
    const { p } = props(s, { section: info(s, { status: "progress" }) });
    show(p);
    expect(screen.queryByRole("button", { name: "Skip Accessories" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Skip Strength" })).toBeNull();
    expect(screen.getByRole("button", { name: "Skip Core" })).toBeTruthy();
    expect(within(subsection("accessories")).getByText("2 of 4 sets")).toBeTruthy();
  });

  it("Core skipped: one muted line of what it held and Bring back, no list", () => {
    const s = skipSection(session(), "core");
    const { p, onBringBack } = props(s);
    show(p);
    const core = subsection("core");
    expect(within(core).getByText("Not today")).toBeTruthy();
    expect(core.querySelector("[data-skipped-row]")!.textContent).toContain("Plank · Hollow hold");
    expect(listed(core)).toEqual([]);
    fireEvent.click(within(core).getByRole("button", { name: "Bring back Core" }));
    expect(onBringBack).toHaveBeenCalledWith("core");
    // Accessories still have their list.
    expect(listed(subsection("accessories"))).toEqual(["Rows", "Dips"]);
  });

  it("Strength skipped whole: the head's Bring back and what it held, and no body (no Finish)", () => {
    const s = skipSection(session(), "strength");
    const { p, onBringBack } = props(s, { section: info(s, { status: "skipped" }) });
    render(
      <MemoryRouter>
        <StrengthSection {...p}>
          <button type="button">Finish strength</button>
        </StrengthSection>
      </MemoryRouter>,
    );
    const section = screen.getByRole("region", { name: "Strength" });
    expect(section.getAttribute("data-state")).toBe("skipped");
    expect(within(section).getByText("Bench press · Rows · Dips · Plank · Hollow hold")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Finish strength" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Bring back Strength" }));
    expect(onBringBack).toHaveBeenCalledWith("strength");
  });

  it("a skip saved elsewhere waits for its one line while a field is typed in, then catches up", async () => {
    const { p } = props(session());
    const field = document.createElement("textarea");
    document.body.append(field);
    const { rerender } = show(p);
    await userEvent.setup().click(field);
    const skipped = skipSection(session(), "core");
    const next = props(skipped).p;
    rerender(
      <MemoryRouter>
        <StrengthSection {...next} />
      </MemoryRouter>,
    );
    // Held: Core is still its list (each exercise as skipped, as ever), not the one line that replaces it.
    expect(subsection("core").querySelector("[data-skipped-row]")).toBeNull();
    expect(within(subsection("core")).getByRole("button", { name: "Bring back Plank" })).toBeTruthy();
    act(() => field.blur());
    await waitFor(() => expect(subsection("core").querySelector("[data-skipped-row]")).not.toBeNull());
    field.remove();
  });

  it("the subsection label row reads 0/4 · Skip until skipped; NOT TODAY only once skipped", () => {
    const { p } = props(session());
    show(p);
    const row = subsection("core").querySelector("h3")!.parentElement!;
    expect(row.textContent).toContain("0/4");
    expect(within(row).getByRole("button", { name: "Skip Core" }).textContent).toBe("Skip");
    expect(within(row).queryByText("Not today")).toBeNull();
  });

  it("the head: no count beside the hairline, the plan's label not repeated (the title is it), sets until something moved", () => {
    const { p } = props(session());
    show(p);
    const section = screen.getByRole("region", { name: "Strength" });
    const head = section.querySelector("[data-section-heading]")!.parentElement!;
    expect(head.textContent).not.toContain("0/12");
    expect(section.querySelector("[data-hairline]")).not.toBeNull();
    expect(head.querySelector("p")!.textContent).toBe("12 sets");
  });

  it("an extra session's head names it; what was moved follows", () => {
    const s = { ...session(), label: "Extra session" };
    const { p } = props(s, { section: info(s, { planned: false, added: true }), volume: 3630 });
    show(p);
    const head = screen.getByRole("region", { name: "Strength" }).querySelector("[data-section-heading]")!.parentElement!;
    expect(head.querySelector("p")!.textContent).toBe("Extra session · 3,630 lb moved");
  });

  it("given the page's title, the meta drops the label only when it is that title", () => {
    const { p } = props(session(), { pageTitle: "Push", volume: 3630 });
    const { unmount } = show(p);
    const head = () => screen.getByRole("region", { name: "Strength" }).querySelector("[data-section-heading]")!.parentElement!;
    expect(head().querySelector("p")!.textContent).toBe("3,630 lb moved");
    unmount();
    // A planned day whose title is the weekday (an extra session beside a plan done early): its label is said.
    const s = { ...session(), label: "Extra session" };
    show(props(s, { pageTitle: "Monday", volume: 3630 }).p);
    expect(head().querySelector("p")!.textContent).toBe("Extra session · 3,630 lb moved");
  });

  it("the day's only section: the head and its subsections, without an index", () => {
    const { p } = props(session(), { index: undefined });
    show(p);
    const section = screen.getByRole("region", { name: "Strength" });
    expect(section.querySelector("[data-index]")).toBeNull();
    expect(screen.getByRole("heading", { level: 3, name: "Accessories" })).toBeTruthy();
  });

  it("finished: the AMRAP beaten goes in gold in the head's meta", () => {
    const amrap: Block = {
      ...main,
      exercises: [
        ex(1, { sets: [{ ...blankSet({ id: "a", targetReps: 10, targetWeight: 150 }), amrap: true, done: true, reps: 12, weight: 150 }] }),
      ],
    };
    const s = { ...session([amrap, rows]), completedAt: "2026-11-02T18:00:00.000Z" };
    const { p } = props(s, { section: info(s, { status: "done" }), volume: 1800 });
    show(p);
    const gold = screen.getByText("AMRAP +2 reps");
    expect(gold.className).toContain("text-gold");
    expect(gold.closest("p")!.textContent).toBe("1,800 lb moved · AMRAP +2 reps");
  });

  it("strengthHighlight: a new max first, else the AMRAP beaten by most; none at target", () => {
    const set = (o: Partial<SetEntry>) => ({ ...blankSet({ id: "x", targetReps: 10, targetWeight: 150 }), amrap: true, done: true, ...o });
    const one = (o: Partial<SetEntry>) => ({ blocks: [{ ...main, exercises: [ex(1, { sets: [set(o)] })] }] });
    expect(strengthHighlight(one({ reps: 10 }))).toBeNull();
    expect(strengthHighlight(one({ reps: 11 }))).toBe("AMRAP +1 rep");
    expect(strengthHighlight(one({ reps: 13, appliedProgressionLb: 5 }))).toBe("New max +5 lb");
    expect(strengthHighlight({ blocks: [{ ...main, skipped: true, exercises: [ex(1, { sets: [set({ reps: 13 })] })] }] })).toBeNull();
  });

  it("a record (finished, a past day): no + Exercise, no Reorder; an empty Core isn't there", () => {
    const s = { ...session([main, rows, dips]), completedAt: "2026-11-02T18:00:00.000Z" };
    const { p } = props(s, { section: info(s, { status: "done" }), day: { ...day, isRecord: true } });
    show(p);
    expect(screen.queryByRole("button", { name: /^Add exercise to/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Reorder workout" })).toBeNull();
    expect(subsection("core")).toBeNull();
    expect(listed(subsection("accessories"))).toEqual(["Rows", "Dips"]);
  });

  it("a past day offers no skip on the main lift's header either, as on the section heads (SPEC §6.7); swap stays", () => {
    const { p } = props(session());
    const { unmount } = show(p);
    expect(screen.getByRole("button", { name: "Skip Bench press today" })).toBeTruthy();
    unmount();
    const past = { ...day, date: "2026-11-02", today: "2026-11-03", isToday: false, isRecord: true };
    show(props(session(), { day: past }).p);
    expect(screen.queryByRole("button", { name: "Skip Bench press today" })).toBeNull();
    expect(document.querySelector('[data-main-control="skip"]')).toBeNull();
    expect(screen.getByRole("button", { name: "Swap Bench press for another lift" })).toBeTruthy();
  });

  it("an empty Core says where core work comes from, and keeps its + Exercise", () => {
    const s = session([main, rows, dips]);
    const { p } = props(s);
    show(p);
    const core = subsection("core");
    expect(core.querySelector("[data-core-empty]")!.textContent).toBe("Move core work here from ⋯an exercise's options or Reorder");
    expect(within(core).getByRole("button", { name: "Add exercise to Core" })).toBeTruthy();
  });

  it("the empty Core's hint names only controls that are there, and only while there is core work to move", () => {
    const hint = () => document.querySelector("[data-core-empty]")?.textContent ?? null;
    // One accessory block: no Reorder at Accessories' foot, so the hint doesn't name it.
    const one = session([main, rows]);
    let r = show(props(one).p);
    expect(screen.queryByRole("button", { name: "Reorder workout" })).toBeNull();
    expect(hint()).toBe("Move core work here from ⋯an exercise's options");
    r.unmount();
    // No accessories: nothing to move.
    r = show(props(session([main])).p);
    expect(subsection("core")).not.toBeNull();
    expect(hint()).toBeNull();
    r.unmount();
    // Accessories Not today: nothing open to move.
    const skipped = skipSection(session([main, rows, dips]), "accessories");
    r = show(props(skipped).p);
    expect(document.querySelector('[data-skipped-row="accessories"]')).not.toBeNull();
    expect(hint()).toBeNull();
    r.unmount();
    // Finished on the page: it stays until the record's layout comes, at the day's next fold moment, with the empty
    // Core it is in — finishing takes nothing off the page under the thumb.
    const finished = { ...session([main, rows, dips]), completedAt: "2026-11-02T18:00:00.000Z" };
    r = show(props(finished, { section: info(finished, { status: "done" }), recordLayout: false }).p);
    expect(hint()).toBe("Move core work here from ⋯an exercise's options or Reorder");
    r.unmount();
    show(props(finished, { section: info(finished, { status: "done" }), recordLayout: true }).p);
    expect(subsection("core")).toBeNull();
    expect(hint()).toBeNull();
  });

  it("a day of one section (no index): the head still shows, without a number", () => {
    const { p } = props(session());
    show({ ...p, index: undefined });
    const section = screen.getByRole("region", { name: "Strength" });
    expect(section.querySelector("[data-index]")).toBeNull();
  });
});
