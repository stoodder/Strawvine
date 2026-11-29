/**
 * The day on Train (SPEC §6.7), against a (mocked, reactive) store: the day line
 * and the rail over the numbered sections in the day's order; a rest day holding only Add to the
 * day, where a section added is view state (nothing saved) until something is logged in it, with
 * Remove while it is empty; Strength added as the extra session; a past day with no Skip; a
 * preview, one line per exercise, nothing to press; a plan done early ("Done Sunday"); the notes
 * at the end of the day.
 */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultSettings } from "../../shared/defaults";
import { emptyDayLog } from "../../shared/empty";
import type { DayLog, DayLogPatch, Exercise, MaxEntry, Session, Settings } from "../../shared/schemas";
import { buildSession } from "../../shared/session";
import { DockProvider } from "../components/Dock";
import { forgetAddedSections } from "../components/train/AddToDay";
import { forgetFolds } from "../components/train/folds";
import { TrainScreen } from "./Train";

interface Data {
  settings: Settings;
  exercises: Exercise[];
  sessions: Session[];
  days: DayLog[];
  maxEntries: MaxEntry[];
  seenAchievements: [];
}
const store = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  const s = {
    data: null as unknown as Data,
    listeners,
    toasts: [] as string[],
    dayPatches: [] as Array<{ date: string; patch: unknown }>,
    set(data: Data) {
      s.data = data;
      for (const l of listeners) l();
    },
  };
  return s;
});
vi.mock("../lib/store", async () => {
  const { useSyncExternalStore } = await import("react");
  const subscribe = (l: () => void) => {
    store.listeners.add(l);
    return () => store.listeners.delete(l);
  };
  const others = (date: string) => store.data.sessions.filter((s) => s.date !== date);
  const save = (session: Session) => store.set({ ...store.data, sessions: [...others(session.date), session] });
  const remove = (date: string) => store.set({ ...store.data, sessions: others(date) });
  const saveDay = (date: string, patch: DayLogPatch) => {
    store.dayPatches.push({ date, patch });
    const was = store.data.days.find((d) => d.date === date) ?? emptyDayLog(date);
    store.set({ ...store.data, days: [...store.data.days.filter((d) => d.date !== date), { ...was, ...patch } as DayLog] });
  };
  return {
    useData: () => ({ data: useSyncExternalStore(subscribe, () => store.data), today: TODAY }),
    cachedSession: (date: string) => store.data.sessions.find((s) => s.date === date) ?? null,
    useSaveSession: () => save,
    useSaveDay: () => saveDay,
    useDeleteSession: () => remove,
    useSaveSettings: () => (next: Settings) => Promise.resolve(next),
    useAddMax: () => vi.fn(),
    useDeleteMax: () => vi.fn(),
    useCreateExercise: () => vi.fn(),
    useEditExercise: () => vi.fn(),
    useMarkSeen: () => vi.fn(),
    usePendingDates: () => new Set<string>(),
  };
});
vi.mock("../lib/sync", () => ({ currentData: () => store.data }));
vi.mock("../components/Toast", () => {
  const api = { show: (t: { message: string }) => store.toasts.push(t.message), dismiss: () => {} };
  return { useToast: () => api };
});

/** A Monday in week 3 of the first cycle (the cycle starts Monday 2026-11-02): Push, bench press. */
const TODAY = "2026-11-16";
const SUNDAY = "2026-11-15";
const BENCH = 1;
const settings = {
  ...defaultSettings({ bench: BENCH, deadlift: 2, backSquat: 3, frontSquat: 4, strictPress: 5 }, "2026-11-02"),
  onboarded: true,
};
const exercises: Exercise[] = [
  { id: BENCH, name: "Bench press", category: "primary", tracksMax: true, measure: "reps", weighted: true, archived: false },
  { id: 2, name: "Deadlift", category: "primary", tracksMax: true, measure: "reps", weighted: true, archived: false },
];
const maxEntries: MaxEntry[] = [
  { id: 1, exerciseId: BENCH, date: "2026-11-01", valueLb: 225, source: "manual", note: null, createdAt: "2026-11-01T10:00:00.000Z" },
];
const base = (): Data => ({ settings, exercises, sessions: [], days: [], maxEntries, seenAchievements: [] });

function renderTrain(path = "/train") {
  return render(
    <DockProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/train" element={<TrainScreen />} />
          <Route path="/train/:date" element={<TrainScreen />} />
        </Routes>
      </MemoryRouter>
    </DockProvider>,
    { container: document.getElementById("root")! },
  );
}
const headings = () => screen.queryAllByRole("heading", { level: 2 }).filter((h) => h.hasAttribute("data-section-heading"));
const titles = () => headings().map((h) => h.textContent);
const dayLine = () => document.querySelector("[data-day-line]")!.textContent;
const rail = () => screen.queryByRole("navigation", { name: "The day's sections" });
const chips = () => [...document.querySelectorAll("[data-add-section]")].map((el) => el.textContent);
/** Focus lands on `el` (handed off a frame or more later: waited for, never a fixed time). */
const focusLands = (el: () => Element) => waitFor(() => expect(document.activeElement).toBe(el()));

window.scrollBy = () => {};
Element.prototype.scrollIntoView = () => {};

beforeEach(() => {
  localStorage.clear();
  forgetFolds();
  forgetAddedSections();
  store.toasts.length = 0;
  store.dayPatches.length = 0;
  store.data = base();
});
afterEach(() => {
  cleanup();
  document.body.innerHTML = '<div id="root"></div>';
});

describe("the day on Train", () => {
  it("a lifting day: numbered sections in order, the day line and the rail linking to each", () => {
    renderTrain();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Push");
    expect(titles()).toEqual(["Metcon", "Strength", "Zone 2"]);
    expect([...document.querySelectorAll("[data-index]")].map((el) => el.textContent)).toEqual(["01", "02", "03"]);
    expect(dayLine()).toBe("Next: Metcon");
    const links = within(rail()!).getAllByRole("link");
    expect(links.map((a) => [a.getAttribute("href"), a.querySelector(".sr-only")!.textContent])).toEqual([
      ["#metcon", "Metcon, to do"],
      ["#strength", expect.stringMatching(/^Strength, to do, 0 of \d+ sets$/)],
      ["#zone2", "Zone 2, to do"],
    ]);
    expect(links[0]!.getAttribute("aria-current")).toBe("step");
    // Everything a lifting day could add but Rehab (no rehab block): Add to the day has nothing to offer.
    expect(chips()).toEqual([]);
    // The notes at the end of the day, after the last section; one fold end.
    const notes = screen.getByRole("textbox", { name: "Session notes" });
    expect(document.getElementById("zone2")!.compareDocumentPosition(notes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.querySelectorAll("[data-fold-end]")).toHaveLength(1);
  });

  it("a rest day: only Add to the day; a section added is view state until logged, removable while empty", async () => {
    renderTrain(`/train/${SUNDAY}`);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Sunday");
    expect(dayLine()).toBe("Rest day · nothing planned");
    expect(titles()).toEqual([]);
    expect(rail()).toBeNull();
    expect(chips()).toEqual(["Metcon", "Strength", "Zone 2"]);
    expect(screen.queryByRole("textbox", { name: "Session notes" })).toBeNull();
    expect(screen.queryByText(/Rest from the barbell/)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Add Metcon to the day" }));
    await focusLands(() => within(document.getElementById("metcon")!).getByRole("heading", { level: 2 }));
    expect(titles()).toEqual(["Metcon"]);
    // (Sunday has passed: an added metcon reads Added, never Not done, and can still be ticked or removed.)
    expect(screen.getByRole("button", { name: "Remove Metcon" })).toBeTruthy();
    expect(document.getElementById("metcon")!.querySelector("[data-section-heading] + p")!.textContent).toBe("Added");
    expect(document.getElementById("metcon")!.getAttribute("data-state")).toBe("todo");
    expect(dayLine()).toBe("Rest day · Metcon added");
    expect(chips()).toEqual(["Strength", "Zone 2"]);
    // Nothing saved for it, no Skip (it has Remove).
    expect(store.dayPatches).toEqual([]);
    expect(store.data.sessions).toEqual([]);
    expect(screen.queryByRole("button", { name: "Skip Metcon" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Remove Metcon" }));
    await focusLands(() => screen.getByRole("button", { name: "Add Metcon to the day" }));
    await waitFor(() => expect(titles()).toEqual([]));

    // Zone 2 added and ticked: the day holds it now (data wins), and Remove is gone.
    fireEvent.click(screen.getByRole("button", { name: "Add Zone 2 to the day" }));
    fireEvent.pointerDown(screen.getByRole("button", { name: "Zone 2 complete" }));
    fireEvent.click(screen.getByRole("button", { name: "Zone 2 complete" }));
    expect(store.dayPatches.at(-1)).toEqual({ date: SUNDAY, patch: { zone2Done: true, zone2Minutes: 30 } });
    expect(screen.queryByRole("button", { name: "Remove Zone 2" })).toBeNull();
    expect(dayLine()).toBe("Day complete");
  });

  it("Strength added is the extra session, saved at once", async () => {
    renderTrain(`/train/${SUNDAY}`);
    fireEvent.click(screen.getByRole("button", { name: "Add Strength to the day" }));
    expect(store.data.sessions.map((s) => [s.date, s.label])).toEqual([[SUNDAY, "Extra session"]]);
    await focusLands(() => within(document.getElementById("strength")!).getByRole("heading", { level: 2 }));
    expect(titles()).toEqual(["Strength"]);
    // A rest day still: its title is the weekday; the notes are there now.
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Sunday");
    expect(screen.getByRole("textbox", { name: "Session notes" })).toBeTruthy();
  });

  it("a past day: Not done, no Skip anywhere", () => {
    renderTrain("/train/2026-11-09");
    expect(titles()).toEqual(["Metcon", "Strength", "Zone 2"]);
    expect(dayLine()).toBe("Nothing logged");
    expect(document.getElementById("metcon")!.getAttribute("data-state")).toBe("missed");
    expect(screen.queryAllByRole("button", { name: /^Skip (Metcon|Strength|Zone 2)$/ })).toEqual([]);
    expect(screen.queryAllByRole("button", { name: /^Not today/ })).toEqual([]);
  });

  it("a past day's Metcon with a score but no check reads Not done everywhere: the rail, its head, the day line", () => {
    const MON = "2026-11-09";
    store.data = { ...base(), days: [{ ...emptyDayLog(MON), metconBenchmark: "Fran", metconScore: "4:12" }] };
    renderTrain(`/train/${MON}`);
    expect(dayLine()).toBe("Not done: Metcon, Strength, Zone 2");
    expect(document.getElementById("metcon")!.getAttribute("data-state")).toBe("missed");
    const node = within(rail()!).getByRole("link", { name: /^Metcon,/ });
    expect(node.querySelector(".sr-only")!.textContent).toBe("Metcon, not done");
    // Not the section the day is at either.
    expect(node.getAttribute("aria-current")).toBeNull();
    // It can still be ticked.
    expect(screen.getByRole("button", { name: "Metcon complete" })).toBeTruthy();
  });

  it("an added Metcon on a past day: Remove while untouched, not once a score is entered (Not done all the same)", async () => {
    renderTrain(`/train/${SUNDAY}`);
    fireEvent.click(screen.getByRole("button", { name: "Add Metcon to the day" }));
    await focusLands(() => within(document.getElementById("metcon")!).getByRole("heading", { level: 2 }));
    expect(screen.getByRole("button", { name: "Remove Metcon" })).toBeTruthy();
    act(() => store.set({ ...store.data, days: [{ ...emptyDayLog(SUNDAY), metconScore: "12:30" }] }));
    expect(document.getElementById("metcon")!.getAttribute("data-state")).toBe("missed");
    expect(screen.queryByRole("button", { name: "Remove Metcon" })).toBeNull();
    expect(document.getElementById("metcon")!.querySelector("[data-section-heading] + p")!.textContent).not.toBe("Added");
  });

  it("a preview: Planned heads, the plan one line per exercise, nothing to press or save", () => {
    renderTrain("/train/2026-11-23");
    expect(dayLine()).toBe("Preview3 sections planned");
    for (const id of ["metcon", "strength", "zone2"]) expect(document.getElementById(id)!.getAttribute("data-state")).toBe("planned");
    const plan = document.querySelector("[data-plan-preview]")!;
    expect(plan.textContent).toContain("Bench press");
    expect(plan.textContent).toMatch(/\d+ × \d+/);
    expect(screen.queryAllByRole("button", { name: /complete$|^Skip / })).toEqual([]);
    expect(document.querySelector("[data-add-to-day]")).toBeNull();
    expect(screen.queryByRole("textbox", { name: "Session notes" })).toBeNull();
  });

  it("a plan done early: Strength is done, on the day it was ('Done Sunday'), with a way there", () => {
    const moved = { ...buildSession(TODAY, base()), date: SUNDAY, plannedFor: TODAY, completedAt: `${SUNDAY}T18:00:00.000Z` };
    store.data = { ...base(), sessions: [moved] };
    renderTrain();
    const strength = document.getElementById("strength")!;
    expect(strength.getAttribute("data-state")).toBe("done");
    expect(strength.textContent).toContain("Done Sunday");
    expect(within(strength).getByRole("link", { name: "View Sunday's Push session" }).getAttribute("href")).toBe(`/train/${SUNDAY}`);
    expect(within(rail()!).getByRole("link", { name: "Strength, done, Done Sun" })).toBeTruthy();
    // The rest of the day as ever.
    expect(titles()).toEqual(["Metcon", "Strength", "Zone 2"]);
  });

  it("a folded Metcon opens when its rail node is tapped (view state)", () => {
    store.data = { ...base(), days: [{ ...emptyDayLog(TODAY), metconDone: true, metconBenchmark: "Fran", metconScore: "4:12" }] };
    renderTrain();
    expect(screen.queryByRole("textbox", { name: "Metcon notes" })).toBeNull();
    fireEvent.click(within(rail()!).getByRole("link", { name: "Metcon, done" }));
    expect(screen.getByRole("textbox", { name: "Metcon notes" })).toBeTruthy();
    expect(store.dayPatches).toEqual([]);
  });
});
