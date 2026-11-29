/**
 * Program › Rehab: the empty state sets up the first rehab block; a
 * block in force reads its week, dates and sessions and edits its days, length, start and carry;
 * "+ A week" says what it will do; End today / Cancel; earlier blocks; a new block starts where
 * `nextRehabStart` says (never on a day a block holds) and a refusal says its reason under the field
 * at fault, which it marks (focusing it only when that is a button). Every change has an Undo on the
 * settings as they are when it is tapped, putting back only its own field. Settings links to it.
 */
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultSettings } from "../../shared/defaults";
import type { Exercise, RehabProgram, Session, Settings } from "../../shared/schemas";
import { carryNotes } from "../components/program/RehabBlockSection";
import { ProgramScreen } from "./Program";
import { SettingsScreen } from "./Settings";

// A Wednesday: Knee rehab (from Mon Oct 19) is in its week 3.
const TODAY = "2026-11-04";

type Toast = { message: string; tone?: string; action?: { label: string; onAction: () => void } };

const store = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  type S = import("../../shared/schemas").Settings;
  type E = import("../../shared/schemas").Exercise;
  type Se = import("../../shared/schemas").Session;
  const state = {
    data: null as unknown as { settings: S; exercises: E[]; sessions: Se[]; seenAchievements: string[] },
    today: "",
    listeners,
    saved: [] as S[],
    toasts: [] as Array<{ message: string; tone?: string; action?: { label: string; onAction: () => void } }>,
    dismissed: [] as number[],
    reset(settings: S, exercises: E[], sessions: Se[], today: string) {
      state.saved = [];
      state.sessionWrites = [];
      state.toasts = [];
      state.dismissed = [];
      state.today = today;
      state.data = { settings, exercises, sessions, seenAchievements: [] };
    },
    remote(next: S) {
      state.data = { ...state.data, settings: next };
      for (const l of listeners) l();
    },
    save(next: S) {
      state.saved.push(next);
      state.remote(next);
      return Promise.resolve(next);
    },
    /** Session writes, in order, as the outbox gets them (`doc: null`: deleted). */
    sessionWrites: [] as Array<{ date: string; doc: Se | null }>,
    writeSession(date: string, doc: Se | null) {
      state.sessionWrites.push({ date, doc });
      const others = state.data.sessions.filter((s) => s.date !== date);
      state.data = { ...state.data, sessions: doc ? [...others, doc] : others };
      for (const l of listeners) l();
    },
  };
  return state;
});
vi.mock("../lib/store", async () => {
  const { useSyncExternalStore } = await import("react");
  const subscribe = (l: () => void) => {
    store.listeners.add(l);
    return () => store.listeners.delete(l);
  };
  return {
    useData: () => ({ data: useSyncExternalStore(subscribe, () => store.data), today: store.today }),
    useSaveSettings: () => store.save,
    useSaveSession: () => (s: import("../../shared/schemas").Session) => store.writeSession(s.date, s),
    useDeleteSession: () => (date: string) => store.writeSession(date, null),
    useCreateExercise: () => vi.fn(),
    useEditExercise: () => vi.fn(),
    useMarkSeen: () => vi.fn(),
    useSyncInfo: () => ({
      online: true,
      pending: 0,
      failed: 0,
      unsynced: 0,
      lastSyncedAt: null,
      items: [],
      refused: [],
      syncNow: vi.fn(),
      retryFailed: vi.fn(),
      discardFailed: vi.fn(),
      clearRefused: vi.fn(),
    }),
    signOut: vi.fn(),
    forgetDevice: vi.fn(),
  };
});
vi.mock("../lib/sync", () => ({ currentData: () => store.data }));
vi.mock("../components/Toast", () => ({
  useToast: () => ({
    show: (t: Toast) => store.toasts.push(t),
    dismiss: (id: number) => void store.dismissed.push(id),
  }),
}));

const EXERCISES: Exercise[] = [
  { id: 1, name: "Bench press", category: "primary", tracksMax: true, measure: "reps", weighted: true, archived: false },
  { id: 20, name: "Spanish squat", category: "accessory", tracksMax: false, measure: "seconds", weighted: false, archived: false },
];
const base = (): Settings => ({
  ...defaultSettings({ bench: 1, deadlift: 1, backSquat: 1, frontSquat: 1, strictPress: 1 }, "2026-11-02"),
  onboarded: true,
});
const MWF = [false, true, false, true, false, true, false];
const knee = (o: Partial<RehabProgram> = {}): RehabProgram => ({
  id: "knee",
  name: "Knee rehab",
  start: "2026-10-19",
  weeks: 6,
  days: [...MWF],
  carry: "last",
  ...o,
});
const shoulder = knee({ id: "shoulder", name: "Shoulder rehab", start: "2026-07-06", weeks: 6, end: undefined });
const withRehab = (...programs: RehabProgram[]): Settings => ({ ...base(), rehab: { programs } });
/** A session on `date` with a logged rehab set of the block `rehab`. */
const rehabSession = (date: string, rehab = "knee"): Session => ({
  date,
  label: "Push",
  cycle: 1,
  week: 1,
  deload: false,
  primaryMaxLb: null,
  blocks: [
    {
      id: `r-${date}`,
      kind: "rehab",
      rehab,
      exercises: [
        {
          exerciseId: 20,
          measure: "seconds",
          sets: [
            { id: "s1", targetReps: 45, targetWeight: null, reps: 45, weight: null, done: true, amrap: false, appliedProgressionLb: null },
          ],
        },
      ],
    },
  ],
  notes: "",
  completedAt: null,
});
/** `date`'s session as the first rehab edit saves it: the knee draft, nothing logged. */
const draftOf = (date: string): Session => {
  const s = rehabSession(date);
  const b = s.blocks[0]!;
  return {
    ...s,
    blocks: [
      { ...b, id: "draft", exercises: b.exercises.map((e) => ({ ...e, sets: e.sets.map((x) => ({ ...x, reps: null, done: false })) })) },
    ],
  };
};
/** A strength block, before the rehab draft. */
const STRENGTH: Session["blocks"][number] = {
  id: "main",
  kind: "primary",
  exercises: [
    {
      exerciseId: 1,
      measure: "reps",
      sets: [
        { id: "p1", targetReps: 5, targetWeight: 185, reps: null, weight: null, done: false, amrap: false, appliedProgressionLb: null },
      ],
    },
  ],
};
const withStrength = (s: Session): Session => ({ ...s, blocks: [STRENGTH, ...s.blocks] });
const reset = (settings: Settings = base(), sessions: Session[] = []) => store.reset(settings, EXERCISES, sessions, TODAY);

let clock = 0;
beforeEach(() => {
  // A device that previewed Rehab before launch still holds the flag: it means nothing now.
  window.localStorage.setItem("strawvine:flags", "rehab");
  reset();
  clock = Date.parse("2026-11-04T10:00:00Z");
  vi.spyOn(Date, "now").mockImplementation(() => clock);
});
afterEach(() => {
  window.localStorage.clear();
  vi.restoreAllMocks();
});

const show = (at = "/program") =>
  render(
    <MemoryRouter initialEntries={[at]}>
      <Routes>
        <Route path="/program" element={<ProgramScreen />} />
        <Route path="/settings" element={<SettingsScreen />} />
      </Routes>
    </MemoryRouter>,
  );
const rehab = () => document.getElementById("rehab")!;
const programs = () => store.data.settings.rehab?.programs ?? [];
const block = (id = "knee") => programs().find((p) => p.id === id);
const lastToast = () => store.toasts.at(-1)!;
const undo = (toast: Toast = lastToast()) => act(() => toast.action!.onAction());
const sectionHeadings = () => screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
const jumpNames = () =>
  within(screen.getByRole("navigation", { name: "Program sections" }))
    .getAllByRole("link")
    .map((a) => a.textContent);
const described = (el: HTMLElement) => document.getElementById(el.getAttribute("aria-describedby")!)!.textContent;
const day = (group: string, name: string) => within(screen.getByRole("group", { name: group })).getByRole("button", { name });

describe("Rehab on Program and Settings", () => {
  it("Rehab sits between Targets & days and Cycle weeks, in the jump list too; Settings links to it — whatever a stale flag says", () => {
    const { unmount } = show();
    expect(sectionHeadings()).toEqual([
      "Now",
      "Weekly layout",
      "Targets & days",
      "Rehab",
      "Cycle weeks",
      "Rules",
      "Rep-max table",
      "Exercise library",
    ]);
    expect(jumpNames()).toEqual(["Now", "Layout", "Targets", "Rehab", "Weeks", "Rules", "Rep-max", "Library"]);
    unmount();
    show("/settings");
    const row = screen.getByRole("link", { name: /^Rehab/ });
    expect(row.getAttribute("href")).toBe("/program#rehab");
    expect(document.querySelectorAll("[data-program-link]")).toHaveLength(3);
    // No Previews any more.
    expect(document.getElementById("previews")).toBeNull();
    cleanup();
    // A device that never previewed it: the same.
    window.localStorage.clear();
    show();
    expect(jumpNames()).toEqual(["Now", "Layout", "Targets", "Rehab", "Weeks", "Rules", "Rep-max", "Library"]);
  });
});

describe("Program › Rehab", () => {
  it("with no block yet: an empty state that sets up the first — Knee rehab, 6 weeks, M/W/F from today, named until changed — with an Undo", async () => {
    const user = userEvent.setup();
    show();
    expect(within(rehab()).getByText("No rehab block yet")).toBeTruthy();
    const setUp = within(rehab()).getByRole("button", { name: "Set up a rehab block" });
    expect(described(setUp)).toBe("Starts today.");
    await user.click(setUp);

    // One heading: the section's (no "New rehab block" under "Rehab" with nothing between).
    expect(within(rehab()).queryByRole("heading", { level: 3 })).toBeNull();
    // The form starts as a knee protocol would: Mon / Wed / Fri, six weeks, from today.
    for (const d of ["Mon", "Wed", "Fri"]) expect(day("New rehab block days", d).getAttribute("aria-pressed")).toBe("true");
    expect(day("New rehab block days", "Tue").getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByRole("group", { name: "New rehab block length" }).textContent).toContain("6 weeks");
    expect(within(rehab()).getByText("Ends Dec 15")).toBeTruthy();

    // Named "Knee rehab" — a value, not a placeholder: Start it starts it as it reads.
    const nameField = screen.getByRole<HTMLInputElement>("textbox", { name: "Name" });
    expect(nameField.value).toBe("Knee rehab");
    expect(nameField.placeholder).toBe("");

    // A name is needed; nothing is saved without one. The reason is under the name, which it marks; focus stays on
    // Start it (focusing a text field would open the keyboard over the reason).
    await user.clear(nameField);
    const startIt = screen.getByRole("button", { name: "Start it" });
    await user.click(startIt);
    expect(screen.getByRole("alert").textContent).toBe("Name the rehab block.");
    expect(store.saved).toHaveLength(0);
    expect(document.activeElement).toBe(startIt);
    expect(nameField.getAttribute("aria-invalid")).toBe("true");
    expect(described(nameField)).toBe("Name the rehab block.");
    expect(described(startIt)).toBe("Name the rehab block.");
    expect(nameField.parentElement!.contains(screen.getByRole("alert"))).toBe(true);

    await user.type(nameField, "Knee rehab");
    await user.click(screen.getByRole("button", { name: "Start it" }));
    expect(programs()).toHaveLength(1);
    const p = programs()[0]!;
    expect({ ...p, id: "x" }).toEqual({ id: "x", name: "Knee rehab", start: TODAY, weeks: 6, days: MWF, carry: "last" });
    expect(lastToast().message).toBe("Knee rehab set up from Wed Nov 4");
    // The card: week 1, its dates, and nothing logged yet.
    expect(within(rehab()).getByRole("textbox", { name: "Rehab block name" })).toHaveProperty("value", "Knee rehab");
    expect(rehab().querySelector("[data-rehab-status]")!.textContent).toBe("Week 1 of 6 · Nov 4 – Dec 150 of 18 sessions logged");

    // Undo takes it away again; the rest of the settings is as it was.
    undo();
    expect(programs()).toHaveLength(0);
    expect(within(rehab()).getByText("No rehab block yet")).toBeTruthy();
  });

  it("a block in force: its week, dates and sessions, the week rail, and what + A week would do", () => {
    reset(withRehab(knee(), shoulder), [rehabSession("2026-10-19"), rehabSession("2026-10-21"), rehabSession("2026-07-08", "shoulder")]);
    show();
    const card = rehab().querySelector<HTMLElement>('[data-rehab-block="knee"]')!;
    expect(card.querySelector("[data-rehab-status]")!.textContent).toBe("Week 3 of 6 · Oct 19 – Nov 292 of 18 sessions logged");
    expect(card.querySelector("[data-rehab-rail]")!.textContent).toBe("W1W2W3W4W5W6");
    for (const d of ["Mon", "Wed", "Fri"]) expect(day("Knee rehab days", d).getAttribute("aria-pressed")).toBe("true");
    expect(within(card).getByText("Ends Nov 29")).toBeTruthy();
    expect(within(card).getByLabelText<HTMLInputElement>("Started").value).toBe("2026-10-19");
    expect(within(card).getByRole("button", { name: "The last session" }).getAttribute("aria-pressed")).toBe("true");
    const extend = within(card).getByRole("button", { name: "A week" });
    expect(described(extend)).toBe("“+ A week” ends it Sun Dec 6 instead of Nov 29.");
    expect(within(card).getByRole("button", { name: "End today" })).toBeTruthy();
    // Logged sessions: it is ended, not cancelled.
    expect(within(card).queryByRole("button", { name: "Cancel it" })).toBeNull();

    // Earlier blocks, read-only.
    const history = rehab().querySelector<HTMLElement>("[data-rehab-history]")!;
    expect(within(history).getByRole("heading", { level: 3 }).textContent).toBe("Earlier rehab blocks");
    expect(within(history).getByRole("listitem").textContent).toBe("Shoulder rehabJul 6 – Aug 16 · 1 session");
    expect(within(history).queryByRole("button")).toBeNull();
  });

  it("+ A week and the length stepper fold into one Undo that puts back the length only", async () => {
    const user = userEvent.setup({ advanceTimers: () => {} });
    reset(withRehab(knee()));
    show();
    await user.click(screen.getByRole("button", { name: "A week" }));
    expect(block()!.weeks).toBe(7);
    expect(lastToast().message).toBe("Knee rehab ends Sun Dec 6");
    expect(described(screen.getByRole("button", { name: "A week" }))).toBe("“+ A week” ends it Sun Dec 13 instead of Dec 6.");
    clock += 1000;
    await user.click(screen.getByRole("button", { name: "Increase Knee rehab length" }));
    expect(block()!.weeks).toBe(8);
    expect(store.dismissed).toHaveLength(1); // the first toast made way for the folded one
    expect(lastToast().message).toBe("Knee rehab ends Sun Dec 13");
    // Another device renames it meanwhile, and changes a preference.
    const other = structuredClone(store.data.settings);
    other.rehab!.programs[0]!.name = "Left knee rehab";
    other.nutrition.kcalPerLb = 3600;
    act(() => store.remote(other));
    undo();
    expect(block()).toEqual(knee({ name: "Left knee rehab" }));
    expect(store.data.settings.nutrition.kcalPerLb).toBe(3600);
  });

  it("the − never shortens it past this week; shortened, its Undo goes back", async () => {
    const user = userEvent.setup();
    reset(withRehab(knee()));
    show();
    await user.click(screen.getByRole("button", { name: "Decrease Knee rehab length" }));
    expect(block()!.weeks).toBe(5);
    expect(lastToast().message).toBe("Knee rehab ends Sun Nov 22");
    // Week 3 of 5 → 4 → 3, and no further.
    await user.click(screen.getByRole("button", { name: "Decrease Knee rehab length" }));
    await user.click(screen.getByRole("button", { name: "Decrease Knee rehab length" }));
    expect(block()!.weeks).toBe(3);
    const saves = store.saved.length;
    await user.click(screen.getByRole("button", { name: "Decrease Knee rehab length" }));
    expect(block()!.weeks).toBe(3);
    expect(store.saved).toHaveLength(saves);
    // A − that can't go further says why, and what does.
    expect(lastToast().message).toBe("Ends this week at the earliest — End today stops it now.");
    undo(store.toasts.at(-2));
    expect(block()).toEqual(knee());
  });

  it("days: a toggle saves with an Undo that declines once the days were changed again elsewhere; the last day can't go", async () => {
    const user = userEvent.setup();
    reset(withRehab(knee()));
    show();
    await user.click(day("Knee rehab days", "Tue"));
    expect(block()!.days).toEqual([false, true, true, true, false, true, false]);
    expect(lastToast().message).toBe("Knee rehab days: Mon, Tue, Wed, Fri");
    const toast = lastToast();
    // Another device changes the days again: this Undo would undo theirs too, so it declines.
    const other = structuredClone(store.data.settings);
    other.rehab!.programs[0]!.days = [false, false, true, false, true, false, false];
    act(() => store.remote(other));
    const saves = store.saved.length;
    undo(toast);
    expect(store.saved).toHaveLength(saves);
    expect(lastToast()).toMatchObject({ message: "Can't undo: Knee rehab was changed again since.", tone: "warn" });

    // Down to one day: switching it off is refused, saying why.
    await user.click(day("Knee rehab days", "Tue"));
    expect(block()!.days).toEqual([false, false, false, false, true, false, false]);
    await user.click(day("Knee rehab days", "Thu"));
    expect(block()!.days).toEqual([false, false, false, false, true, false, false]);
    expect(lastToast()).toMatchObject({ message: "Pick at least one day.", tone: "warn" });
  });

  it("the carry hint is said with the block's days: the last session, the same weekday, one day, none", () => {
    const days = (...picked: number[]) => [0, 1, 2, 3, 4, 5, 6].map((d) => picked.includes(d));
    // Tue / Thu / Fri.
    expect(carryNotes(days(2, 4, 5))).toEqual({
      last: "Thursday starts from Tuesday’s session.",
      weekday: "Tuesday starts from last Tuesday’s session.",
    });
    // Monday first, Sunday last.
    expect(carryNotes(days(0, 1)).last).toBe("Sunday starts from Monday’s session.");
    // One day: the two are the same.
    expect(carryNotes(days(3))).toEqual({
      last: "Wednesday starts from last Wednesday’s session.",
      weekday: "Wednesday starts from last Wednesday’s session.",
    });
    expect(carryNotes(days())).toEqual({
      last: "Each session starts from the one before it.",
      weekday: "Each session starts from the same day last week.",
    });
    // On a card: its own days.
    reset(withRehab(knee({ days: days(2, 4, 5) })));
    show();
    expect(described(screen.getByRole("group", { name: "Knee rehab: each session starts from" }))).toContain(
      "Thursday starts from Tuesday’s session.",
    );
  });

  it("carry and start: each saves its own field with an Undo; the carry note keeps its box", async () => {
    const user = userEvent.setup();
    reset(withRehab(knee()));
    show();
    const note = screen.getByRole("group", { name: "Knee rehab: each session starts from" });
    // A one-line hint (each card has its own; the long explanation is gone).
    expect(described(note)).toContain("Wednesday starts from Monday’s session.");
    await user.click(screen.getByRole("button", { name: "The same weekday" }));
    expect(block()!.carry).toBe("weekday");
    expect(lastToast().message).toBe("Knee rehab: each session starts from the same weekday");
    // Both explanations stay laid out (one shown): the choice never moves what is under it.
    expect(document.getElementById(note.getAttribute("aria-describedby")!)!.children).toHaveLength(2);
    undo();
    expect(block()!.carry).toBe("last");

    const started = screen.getByLabelText<HTMLInputElement>("Started");
    fireEvent.change(started, { target: { value: "2026-10-26" } });
    expect(block()!.start).toBe("2026-10-26");
    expect(lastToast().message).toBe("Knee rehab starts Mon Oct 26");
    undo();
    expect(block()).toEqual(knee());
    // A start that would leave it all in the past isn't saved: the card would leave from under the finger.
    const saves = store.saved.length;
    fireEvent.change(started, { target: { value: "2026-09-01" } });
    expect(store.saved).toHaveLength(saves);
    expect(lastToast()).toMatchObject({ message: "That would end Knee rehab before today: End today ends it.", tone: "warn" });
    expect(started.value).toBe("2026-10-19");
  });

  it("End today with nothing logged today: it ended yesterday, goes to the earlier blocks, and Undo brings it back as it was", async () => {
    const user = userEvent.setup();
    reset(withRehab(knee()), [rehabSession("2026-10-19")]);
    show();
    await user.click(screen.getByRole("button", { name: "End today" }));
    expect(block()!.end).toBe("2026-11-03");
    expect(lastToast().message).toBe("Knee rehab ended: its last day was yesterday");
    expect(rehab().querySelector('[data-rehab-block="knee"]')).toBeNull();
    expect(rehab().querySelector("[data-rehab-history] li")!.textContent).toBe("Knee rehabOct 19 – Nov 3 · 1 session");
    // A new block can start today now.
    expect(described(screen.getByRole("button", { name: "New rehab block" }))).toBe("Starts today.");
    // No rehab of it saved today: today's session is left alone.
    expect(store.sessionWrites).toEqual([]);
    undo();
    expect(block()).toEqual(knee());
    expect(store.sessionWrites).toEqual([]);
    expect(rehab().querySelector('[data-rehab-block="knee"]')).not.toBeNull();
  });

  it("End today with rehab logged today: today is its last day, and the card stays (without End today), focus on + A week", async () => {
    const user = userEvent.setup();
    reset(withRehab(knee()), [rehabSession(TODAY)]);
    show();
    await user.click(screen.getByRole("button", { name: "End today" }));
    expect(block()!.end).toBe(TODAY);
    expect(lastToast().message).toBe("Knee rehab ends today");
    expect(rehab().querySelector("[data-rehab-status]")!.textContent).toBe("Week 3 of 3 · Oct 19 – Nov 41 of 8 sessions logged");
    expect(screen.queryByRole("button", { name: "End today" })).toBeNull();
    // Focus doesn't drop to the page: the tapped button is gone, "+ A week" is there.
    await vi.waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "A week" })));
    // It has ended: the next block starts on the first of its days after today — no "or …, if you end it".
    expect(described(screen.getByRole("button", { name: "New rehab block" }))).toBe("Starts Fri Nov 6, after Knee rehab ends.");
    // Logged today: today's session keeps its rehab and isn't written.
    expect(store.sessionWrites).toEqual([]);
    undo();
    expect(block()).toEqual(knee());
  });

  it("End today with today's rehab draft saved: the session loses it through the session save; Undo puts back only it, on the session as it is then", async () => {
    const user = userEvent.setup();
    const today = withStrength(draftOf(TODAY));
    reset(withRehab(knee()), [rehabSession("2026-10-19"), today]);
    show();
    await user.click(screen.getByRole("button", { name: "End today" }));
    expect(block()!.end).toBe("2026-11-03");
    expect(store.sessionWrites).toEqual([{ date: TODAY, doc: { ...today, blocks: [STRENGTH] } }]);
    // Meanwhile today's session changes on Train (a note): Undo keeps that.
    act(() => store.writeSession(TODAY, { ...store.data.sessions.find((s) => s.date === TODAY)!, notes: "sore" }));
    undo();
    expect(block()).toEqual(knee());
    expect(store.sessionWrites.at(-1)).toEqual({ date: TODAY, doc: { ...today, notes: "sore" } });
  });

  it("End today when today's session held only its rehab draft: the session is deleted; Undo saves it again", async () => {
    const user = userEvent.setup();
    const today = draftOf(TODAY);
    reset(withRehab(knee()), [rehabSession("2026-10-19"), today]);
    show();
    await user.click(screen.getByRole("button", { name: "End today" }));
    expect(store.sessionWrites).toEqual([{ date: TODAY, doc: null }]);
    expect(store.data.sessions.map((s) => s.date)).toEqual(["2026-10-19"]);
    undo();
    expect(block()).toEqual(knee());
    expect(store.sessionWrites.at(-1)).toEqual({ date: TODAY, doc: today });
  });

  it("End today's Undo, declined once the block was changed again since, leaves today's session too", async () => {
    const user = userEvent.setup();
    reset(withRehab(knee()), [rehabSession("2026-10-19"), withStrength(draftOf(TODAY))]);
    show();
    await user.click(screen.getByRole("button", { name: "End today" }));
    const other = structuredClone(store.data.settings);
    other.rehab!.programs[0]!.end = "2026-11-02";
    act(() => store.remote(other));
    undo();
    expect(lastToast()).toMatchObject({ message: "Can't undo: Knee rehab was changed again since.", tone: "warn" });
    expect(block()!.end).toBe("2026-11-02");
    expect(store.sessionWrites).toHaveLength(1);
  });

  it("Cancel while nothing is logged: the block goes; Undo puts it back", async () => {
    const user = userEvent.setup();
    reset(withRehab(knee()));
    show();
    await user.click(screen.getByRole("button", { name: "Cancel it" }));
    expect(programs()).toHaveLength(0);
    expect(lastToast().message).toBe("Knee rehab cancelled");
    undo();
    expect(block()).toEqual(knee());
  });

  it("a new block starts the day after the current one ends; an overlap is refused with its reason, saving nothing", async () => {
    const user = userEvent.setup();
    reset(withRehab(knee()));
    show();
    const add = screen.getByRole("button", { name: "New rehab block" });
    expect(described(add)).toBe("Starts Mon Nov 30, the day after Knee rehab ends — or today, if you end it first.");
    await user.click(add);
    const starts = screen.getByLabelText<HTMLInputElement>("Starts");
    expect(starts.value).toBe("2026-11-30");
    // It starts with the latest block's days and length, and no name — a placeholder suggests one.
    expect(day("New rehab block days", "Wed").getAttribute("aria-pressed")).toBe("true");
    const nameField = screen.getByRole<HTMLInputElement>("textbox", { name: "Name" });
    expect(nameField.value).toBe("");
    expect(nameField.placeholder).toBe("Hip rehab");
    // Its carry hint follows the days as they are picked.
    const carry = screen.getByRole("group", { name: "New rehab block: each session starts from" });
    expect(described(carry)).toContain("Wednesday starts from Monday’s session.");
    await user.click(day("New rehab block days", "Mon"));
    expect(described(carry)).toContain("Friday starts from Wednesday’s session.");
    await user.click(day("New rehab block days", "Mon"));
    await user.type(nameField, "Hip rehab");
    fireEvent.change(starts, { target: { value: TODAY } });
    await user.click(screen.getByRole("button", { name: "Start it" }));
    expect(screen.getByRole("alert").textContent).toBe("Knee rehab runs until Nov 29: end it or start this one after.");
    expect(store.saved).toHaveLength(0);

    fireEvent.change(starts, { target: { value: "2026-11-30" } });
    await user.click(screen.getByRole("button", { name: "Start it" }));
    expect(programs().map((p) => [p.name, p.start])).toEqual([
      ["Knee rehab", "2026-10-19"],
      ["Hip rehab", "2026-11-30"],
    ]);
    // Scheduled after the one in force: its own card, under "Next rehab block".
    expect(within(rehab()).getByRole("heading", { level: 3, name: "Next rehab block" })).toBeTruthy();
    const next = rehab().querySelectorAll<HTMLElement>("[data-rehab-block]")[1]!;
    expect(next.querySelector("[data-rehab-status]")!.textContent).toBe("Starts Mon Nov 30 · Nov 30 – Jan 10, 202718 sessions planned");
    expect(within(next).queryByRole("button", { name: "End today" })).toBeNull();
    // The one in force can't run into it any more.
    expect(described(screen.getAllByRole("button", { name: "A week" })[0]!)).toBe("Can't add a week: Hip rehab starts Nov 30.");
    expect(screen.getAllByRole("button", { name: "A week" })[0]!.hasAttribute("disabled")).toBe(true);
    // The stepper's + says the same.
    await user.click(screen.getByRole("button", { name: "Increase Knee rehab length" }));
    expect(lastToast()).toMatchObject({ message: "Can't add a week: Hip rehab starts Nov 30.", tone: "warn" });
  });

  it("renaming it leaves an Undo that only puts the name back", async () => {
    const user = userEvent.setup();
    reset(withRehab(knee()));
    show();
    const name = screen.getByRole("textbox", { name: "Rehab block name" });
    await user.clear(name);
    await user.type(name, "Left knee{Enter}");
    expect(block()!.name).toBe("Left knee");
    expect(lastToast().message).toBe("Renamed Knee rehab to Left knee");
    const other = structuredClone(store.data.settings);
    other.rehab!.programs[0]!.weeks = 8;
    act(() => store.remote(other));
    undo();
    expect(block()).toEqual(knee({ weeks: 8 }));
  });

  it("rehab logged today: the new-block line says where it could start if it ended today — the first of its days after today", () => {
    reset(withRehab(knee()), [rehabSession("2026-10-19"), rehabSession(TODAY)]);
    const { unmount } = show();
    // Wednesday: ended today, Thursday is free but not one of its days — Friday is.
    expect(described(screen.getByRole("button", { name: "New rehab block" }))).toBe(
      "Starts Mon Nov 30, the day after Knee rehab ends — or Fri Nov 6, if you end it today.",
    );
    unmount();
    // On Thu/Sat days, tomorrow is one.
    reset(withRehab(knee({ days: [false, false, false, false, true, false, true] })), [rehabSession("2026-10-19"), rehabSession(TODAY)]);
    show();
    expect(described(screen.getByRole("button", { name: "New rehab block" }))).toBe(
      "Starts Thu Dec 3, after Knee rehab ends — or tomorrow, if you end it today.",
    );
  });

  it("set up the day before a block's first day, a new block starts after it — never on a day it holds — and Start it saves it", async () => {
    const user = userEvent.setup();
    // Tue Oct 27: Knee rehab is set up from Wed Oct 28 (to Tue Dec 8); no block holds today.
    store.reset(withRehab(knee({ start: "2026-10-28" })), EXERCISES, [], "2026-10-27");
    show();
    const add = screen.getByRole("button", { name: "New rehab block" });
    expect(described(add)).toBe("Starts Wed Dec 9, the day after Knee rehab ends.");
    await user.click(add);
    expect(within(rehab().querySelector<HTMLElement>("[data-rehab-new]")!).getByLabelText<HTMLInputElement>("Starts").value).toBe(
      "2026-12-09",
    );
    await user.type(screen.getByRole("textbox", { name: "Name" }), "Hip rehab");
    await user.click(screen.getByRole("button", { name: "Start it" }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(programs().map((p) => [p.name, p.start])).toEqual([
      ["Knee rehab", "2026-10-28"],
      ["Hip rehab", "2026-12-09"],
    ]);
  });

  it("a refusal is said under the field at fault: the start inside another block, the length that runs into one, no day", async () => {
    const user = userEvent.setup();
    const hip = knee({ id: "hip", name: "Hip rehab", start: "2026-12-07", weeks: 4 });
    reset(withRehab(knee(), hip));
    show();
    await user.click(screen.getByRole("button", { name: "New rehab block" }));
    await user.type(screen.getByRole("textbox", { name: "Name" }), "Back rehab");
    const starts = screen.getByLabelText<HTMLInputElement>("Starts");
    // In the gap after Knee (Nov 30 – Dec 6): its 4 weeks run on into Hip — the length.
    expect(starts.value).toBe("2026-11-30");
    const startIt = screen.getByRole("button", { name: "Start it" });
    /** The row of the form the reason is said in (hung under its field), by what it holds. */
    const reasonRow = () => screen.getByRole("alert").parentElement!;
    await user.click(startIt);
    expect(screen.getByRole("alert").textContent).toBe("Hip rehab starts Dec 7.");
    // A button at fault takes focus: the −, which shortens it to fit.
    const less = screen.getByRole("button", { name: "Decrease New rehab block length" });
    expect(document.activeElement).toBe(less);
    expect(described(screen.getByRole("group", { name: "New rehab block length" }))).toBe("Hip rehab starts Dec 7.");
    expect(reasonRow().contains(less)).toBe(true);
    // Inside Knee: the start, marked invalid and described by why; focus stays on Start it (a date field would open
    // its wheel over the reason).
    fireEvent.change(starts, { target: { value: TODAY } });
    await user.click(startIt);
    expect(screen.getByRole("alert").textContent).toBe("Knee rehab runs until Nov 29: end it or start this one after.");
    expect(document.activeElement).toBe(startIt);
    expect(starts.getAttribute("aria-invalid")).toBe("true");
    expect(described(starts)).toBe("Knee rehab runs until Nov 29: end it or start this one after.");
    expect(reasonRow().contains(starts)).toBe(true);
    // Said again, it is announced again: a new alert, not the one already read.
    const said = screen.getByRole("alert");
    await user.click(startIt);
    expect(screen.getByRole("alert")).not.toBe(said);
    // No day: the days.
    fireEvent.change(starts, { target: { value: "2027-01-04" } });
    for (const d of ["Mon", "Wed", "Fri"]) await user.click(day("New rehab block days", d));
    await user.click(startIt);
    expect(screen.getByRole("alert").textContent).toBe("Pick at least one day.");
    expect(document.activeElement).toBe(day("New rehab block days", "Mon"));
    expect(described(screen.getByRole("group", { name: "New rehab block days" }))).toBe("Pick at least one day.");
    expect(reasonRow().contains(day("New rehab block days", "Mon"))).toBe(true);
    expect(starts.hasAttribute("aria-invalid")).toBe(false);
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    expect(store.saved).toHaveLength(0);
  });

  it("a block scheduled after the one in force is one row — name, start, weeks, days — that opens into its card on a tap", async () => {
    const user = userEvent.setup();
    const hip = knee({
      id: "hip",
      name: "Hip rehab",
      start: "2026-11-30",
      weeks: 4,
      days: [false, false, true, false, true, false, false],
      carry: "weekday",
    });
    reset(withRehab(knee(), hip));
    show();
    const folded = rehab().querySelector<HTMLElement>('[data-rehab-block="hip"]')!;
    expect(folded.hasAttribute("data-rehab-folded")).toBe(true);
    expect(within(folded).getByRole("heading", { level: 3 }).textContent).toBe("Next rehab block");
    const row = within(folded).getByRole("button");
    expect(row.textContent).toBe("Hip rehab · from Mon Nov 30 · 4 wks · Tue/Thu");
    expect(row.getAttribute("aria-expanded")).toBe("false");
    expect(within(folded).queryByRole("textbox")).toBeNull();
    // The carry hint shows once on the page (the card in force), not per card.
    expect(within(rehab()).getAllByText("Wednesday starts from Monday’s session.")).toHaveLength(1);
    await user.click(row);
    const card = rehab().querySelector<HTMLElement>('[data-rehab-block="hip"]')!;
    expect(card.hasAttribute("data-rehab-folded")).toBe(false);
    expect(card.querySelector("[data-rehab-status]")!.textContent).toBe("Starts Mon Nov 30 · Nov 30 – Dec 278 sessions planned");
    await vi.waitFor(() => expect(document.activeElement).toBe(card));
  });

  it("a new block starts on the first of its days on or after the first free day, and follows the days until a start is picked", async () => {
    const user = userEvent.setup();
    // Knee on Tue/Thu, ending Sun Nov 29: the next free day is Mon Nov 30, its first Tuesday Dec 1.
    reset(withRehab(knee({ days: [false, false, true, false, true, false, false] })));
    show();
    const add = screen.getByRole("button", { name: "New rehab block" });
    // Ended (yesterday: nothing logged today), it could start on its first Tue/Thu from today — tomorrow.
    expect(described(add)).toBe("Starts Tue Dec 1, after Knee rehab ends — or tomorrow, if you end it first.");
    await user.click(add);
    const starts = screen.getByLabelText<HTMLInputElement>("Starts");
    expect(starts.value).toBe("2026-12-01");
    await user.click(day("New rehab block days", "Mon"));
    expect(starts.value).toBe("2026-11-30");
    fireEvent.change(starts, { target: { value: "2026-12-03" } });
    await user.click(day("New rehab block days", "Wed"));
    expect(starts.value).toBe("2026-12-03");
  });

  it("after End today, a new block can start in the free days before the next one", async () => {
    const user = userEvent.setup();
    const hip = knee({ id: "hip", name: "Hip rehab", start: "2026-11-30", weeks: 4 });
    reset(withRehab(knee(), hip), [rehabSession("2026-10-19")]);
    show();
    expect(described(screen.getByRole("button", { name: "New rehab block" }))).toBe("Starts Mon Dec 28, the day after Hip rehab ends.");
    await user.click(screen.getByRole("button", { name: "End today" }));
    expect(block()!.end).toBe("2026-11-03");
    expect(described(screen.getByRole("button", { name: "New rehab block" }))).toBe("Starts today.");
  });

  it("End today on a block with nothing logged at all removes it (no empty block in the history), with today's draft; Undo brings both back", async () => {
    const user = userEvent.setup();
    const today = withStrength(draftOf(TODAY));
    reset(withRehab(knee()), [today]);
    show();
    await user.click(screen.getByRole("button", { name: "End today" }));
    expect(programs()).toEqual([]);
    expect(lastToast().message).toBe("Knee rehab removed: nothing was logged in it");
    expect(rehab().querySelector("[data-rehab-history]")).toBeNull();
    expect(store.sessionWrites).toEqual([{ date: TODAY, doc: { ...today, blocks: [STRENGTH] } }]);
    undo();
    expect(block()).toEqual(knee());
    expect(store.sessionWrites.at(-1)).toEqual({ date: TODAY, doc: today });
  });

  it("Cancel drops today's unlogged draft of the block, as End today does; Undo puts back the block and, on today's session as it is then, only the draft", async () => {
    const user = userEvent.setup();
    const today = withStrength(draftOf(TODAY));
    reset(withRehab(knee({ start: "2026-11-02" })), [today]);
    show();
    await user.click(screen.getByRole("button", { name: "Cancel it" }));
    expect(block()).toBeUndefined();
    expect(store.data.sessions.find((s) => s.date === TODAY)!.blocks.map((b) => b.id)).toEqual(["main"]);
    expect(store.sessionWrites).toEqual([{ date: TODAY, doc: { ...today, blocks: [STRENGTH] } }]);
    act(() => store.writeSession(TODAY, { ...store.data.sessions.find((s) => s.date === TODAY)!, notes: "sore" }));
    undo();
    expect(block()).toEqual(knee({ start: "2026-11-02" }));
    expect(store.sessionWrites.at(-1)).toEqual({ date: TODAY, doc: { ...today, notes: "sore" } });
    // Only its draft there: the session goes, and comes back with Undo.
    store.sessionWrites.length = 0;
    const only = draftOf(TODAY);
    reset(withRehab(knee({ start: "2026-11-02" })), [only]);
    await user.click(screen.getByRole("button", { name: "Cancel it" }));
    expect(store.sessionWrites).toEqual([{ date: TODAY, doc: null }]);
  });

  it("End today and Cancel work on the block as settings hold it when tapped — their Undo brings back that, not the card's last render", async () => {
    const user = userEvent.setup();
    reset(withRehab(knee()), [rehabSession("2026-10-19")]);
    show();
    // Another device makes it 8 weeks; this card hasn't rendered it yet (the live copy has it).
    const other = structuredClone(store.data.settings);
    other.rehab!.programs[0]!.weeks = 8;
    store.data = { ...store.data, settings: other };
    await user.click(screen.getByRole("button", { name: "End today" }));
    expect(block()).toEqual(knee({ weeks: 8, end: "2026-11-03" }));
    undo();
    expect(block()).toEqual(knee({ weeks: 8 }));

    cleanup();
    reset(withRehab(knee({ start: "2026-11-02" })));
    show();
    const renamed = structuredClone(store.data.settings);
    renamed.rehab!.programs[0]!.name = "Left knee";
    store.data = { ...store.data, settings: renamed };
    await user.click(screen.getByRole("button", { name: "Cancel it" }));
    expect(programs()).toEqual([]);
    undo();
    expect(block()).toEqual(knee({ start: "2026-11-02", name: "Left knee" }));
  });

  it("an Undo that can't be says the real reason", async () => {
    const user = userEvent.setup();
    reset(withRehab(knee()), [rehabSession("2026-10-19")]);
    show();
    await user.click(screen.getByRole("button", { name: "End today" }));
    // A new block set up from today meanwhile: Knee can't run on into it.
    const other = structuredClone(store.data.settings);
    other.rehab!.programs.push(knee({ id: "hip", name: "Hip rehab", start: TODAY }));
    act(() => store.remote(other));
    undo(store.toasts.find((t) => t.message.startsWith("Knee rehab ended")));
    expect(lastToast()).toMatchObject({ message: "Can't undo: Hip rehab starts Nov 4.", tone: "warn" });
    expect(block()!.end).toBe("2026-11-03");
    expect(store.sessionWrites).toEqual([]);
  });
});
