/**
 * The Train screen's set rows, end to end against a (mocked, reactive) store: the check logs and
 * unlogs at the targets (no toast: the check is its own undo), the values open the editor, an
 * AMRAP's check opens its rep counter and a weighted set without a load opens the editor instead
 * of logging — no long press anywhere. Plus what sits around the rows: the rest a check starts
 * (and ends, unlogged), Finish in the dock once everything is logged, the program link in the
 * header in every cycle state (and the way back from Program), what stands in for a main lift
 * before the program starts, and the order of the exercise options. And done exercises folding to a
 * summary row — when the day is opened, the app comes back to the foreground, or by hand; never
 * while the page is in use (view state only).
 */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultSettings } from "../../shared/defaults";
import type { DayLog, Exercise, MaxEntry, Session, Settings } from "../../shared/schemas";
import { blankSet, buildSession } from "../../shared/session";
import { DockProvider } from "../components/Dock";
import { forgetFolds } from "../components/train/folds";
import { ProgramScreen } from "./Program";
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
  return {
    useData: () => ({ data: useSyncExternalStore(subscribe, () => store.data), today: TODAY }),
    cachedSession: (date: string) => store.data.sessions.find((s) => s.date === date) ?? null,
    useSaveSession: () => save,
    useSaveDay: () => () => {},
    useDeleteSession: () => remove,
    useSaveSettings: () => (next: Settings) => {
      store.set({ ...store.data, settings: next });
      return Promise.resolve(next);
    },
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

/** A Monday in week 3 of the first cycle (the cycle starts Monday 2026-11-02): bench press, AMRAP last set. */
const TODAY = "2026-11-16";
const BENCH = 1;
const DEADLIFT = 2;
const PULL_UP = 20;
const CURL = 21;
const HANG = 22;
const settings = {
  ...defaultSettings({ bench: BENCH, deadlift: DEADLIFT, backSquat: 3, frontSquat: 4, strictPress: 5 }, "2026-11-02"),
  onboarded: true,
};
const ex = (o: Partial<Exercise> & Pick<Exercise, "id" | "name">): Exercise => ({
  category: "accessory",
  tracksMax: false,
  measure: "reps",
  weighted: true,
  archived: false,
  ...o,
});
const exercises = [
  ex({ id: BENCH, name: "Bench press", category: "primary", tracksMax: true }),
  ex({ id: DEADLIFT, name: "Deadlift", category: "primary", tracksMax: true }),
  ex({ id: PULL_UP, name: "Pull-up", weighted: false }),
  ex({ id: CURL, name: "Curl" }),
  ex({ id: HANG, name: "Hang", measure: "seconds" }),
];
const maxEntries: MaxEntry[] = [
  { id: 1, exerciseId: BENCH, date: "2026-11-01", valueLb: 225, source: "manual", note: null, createdAt: "2026-11-01T10:00:00.000Z" },
];
const base = (): Data => ({ settings, exercises, sessions: [], days: [], maxEntries, seenAchievements: [] });
/** Today's session as planned, plus accessories: unweighted reps, weighted reps with no load yet, weighted time. */
const planned = (date = TODAY): Session => ({
  ...buildSession(date, { ...base(), sessions: [] }),
  blocks: [
    ...buildSession(date, { ...base(), sessions: [] }).blocks.map((b) => ({
      ...b,
      exercises: b.exercises.map((e) => ({ ...e, sets: e.sets.map((s, i) => ({ ...s, id: `m${i + 1}` })) })),
    })),
    {
      id: "pull",
      kind: "accessory",
      exercises: [
        { exerciseId: PULL_UP, measure: "reps", sets: [blankSet({ id: "p1", targetReps: 8 }), blankSet({ id: "p2", targetReps: 8 })] },
      ],
    },
    { id: "curl", kind: "accessory", exercises: [{ exerciseId: CURL, measure: "reps", sets: [blankSet({ id: "c1", targetReps: 10 })] }] },
    {
      id: "hang",
      kind: "accessory",
      exercises: [{ exerciseId: HANG, measure: "seconds", sets: [blankSet({ id: "h1", targetReps: 30, targetWeight: 25 })] }],
    },
  ],
});

/** Where the router is, and the state the last navigation carried. */
function Where() {
  const { pathname, hash, state } = useLocation();
  return (
    <output data-testid="where" data-state={JSON.stringify(state)}>
      {pathname + hash}
    </output>
  );
}
const where = () => screen.getByTestId("where").textContent;
const navState = () => JSON.parse(screen.getByTestId("where").getAttribute("data-state")!) as unknown;

/** Train, with the real Program screen behind its header link when `program` says so. */
function renderTrain(path = "/train", { program = false }: { program?: boolean } = {}) {
  return render(
    <DockProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/train" element={<TrainScreen />} />
          <Route path="/train/:date" element={<TrainScreen />} />
          <Route path="/program" element={program ? <ProgramScreen /> : <h1>Program</h1>} />
        </Routes>
        <Where />
      </MemoryRouter>
    </DockProvider>,
    { container: document.getElementById("root")! },
  );
}
/** The app closed (unmounted, the page gone): the next `renderTrain` is a fresh load. localStorage stays. */
const reload = () => {
  cleanup();
  document.body.innerHTML = '<div id="root"></div>';
};
const today = () => store.data.sessions.find((s) => s.date === TODAY)!;
const setById = (id: string) =>
  today()
    .blocks.flatMap((b) => b.exercises)
    .flatMap((e) => e.sets)
    .find((s) => s.id === id)!;
const check = (name: RegExp) => screen.getByRole("button", { name });
/**
 * A done block's toggle, by the name it leads with: its folded row (not expanded), or the one in
 * its open header. `status`: what the name says after it ("all sets logged").
 */
const foldToggle = (name: string, expanded: boolean, status = "all sets logged") =>
  screen.queryByRole("button", { name: new RegExp(`^${name}\\s*\\(${status}\\)`), expanded });
const folded = (name: string, status?: string) => {
  const row = foldToggle(name, false, status);
  if (!row) throw new Error(`No folded row for ${name}`);
  return row;
};
const queryFolded = (name: string) => foldToggle(name, false);
const openToggle = (name: string) => foldToggle(name, true);
const dock = () => within(screen.getByRole("region", { name: "Notifications" }));
const finishInDock = () => dock().queryByRole("button", { name: /^Finish strength · / });
const restPill = () => dock().queryByRole("group", { name: "Rest timer" });
/** Every set of a session logged at its targets (`except`: set ids left open). */
const allLogged = (s: Session, except: string[] = []): Session => ({
  ...s,
  blocks: s.blocks.map((b) => ({
    ...b,
    exercises: b.exercises.map((e) => ({
      ...e,
      sets: e.sets.map((x) => (except.includes(x.id) ? x : { ...x, done: true, reps: x.targetReps, weight: x.targetWeight })),
    })),
  })),
});

/**
 * A stand-in IntersectionObserver (jsdom has none): reports `onScreen` for whatever is observed,
 * at once and again whenever `scrollPage` changes it — the page's own Finish button coming on and
 * going off screen.
 */
const viewport = { onScreen: false, observers: new Set<{ report: () => void }>() };
class FakeIntersectionObserver {
  private targets: Element[] = [];
  constructor(private callback: (entries: Array<{ isIntersecting: boolean; target: Element }>) => void) {
    viewport.observers.add(this);
  }
  report() {
    if (this.targets.length) this.callback(this.targets.map((target) => ({ isIntersecting: viewport.onScreen, target })));
  }
  observe(el: Element) {
    this.targets.push(el);
    this.report();
  }
  unobserve() {}
  disconnect() {
    viewport.observers.delete(this);
  }
}
const watchViewport = (onScreen: boolean) => {
  viewport.onScreen = onScreen;
  vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
};
const scrollPage = (onScreen: boolean) =>
  act(() => {
    viewport.onScreen = onScreen;
    for (const o of viewport.observers) o.report();
  });

// jsdom has no scrolling: revealing the next open set above the dock is a no-op here.
window.scrollBy = () => {};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  // Which blocks were opened by hand lives in the page's memory: every test is a fresh page.
  forgetFolds();
  store.toasts.length = 0;
  store.data = { ...base(), sessions: [planned()] };
});
afterEach(() => {
  vi.unstubAllGlobals();
  viewport.observers.clear();
});

describe("set rows on Train", () => {
  it("lists every set as a row with its two controls; nothing explains a hidden gesture", () => {
    renderTrain();
    const bench = within(screen.getByRole("list", { name: "Bench press sets" }));
    expect(bench.getAllByRole("listitem")).toHaveLength(4);
    expect(bench.getAllByRole("button", { name: /^Bench press set \d: / })).toHaveLength(4);
    expect(bench.getAllByRole("button", { name: /^Edit Bench press set \d: / })).toHaveLength(4);
    const pull = within(screen.getByRole("list", { name: "Pull-up sets" }));
    expect(pull.getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual([
      "Edit Pull-up set 1: 8 reps",
      "Pull-up set 1: 8 reps",
      "Edit Pull-up set 2: 8 reps",
      "Pull-up set 2: 8 reps",
    ]);
    expect(screen.queryByText(/hold to edit/i)).toBeNull();
    expect(document.body.textContent).not.toMatch(/Shift\+F10|context-menu/i);
    // "+ Set" ends each exercise's rows.
    expect(screen.getByRole("button", { name: "Add Pull-up set" }).textContent).toBe(" set");
    expect(screen.getByRole("button", { name: "Add a back-off set of Bench press" }).textContent).toBe(" set");
  });

  it("the check logs a main-lift set at its targets, and unlogs it again — no toast either way", async () => {
    const user = userEvent.setup();
    renderTrain();
    const before = setById("m1");
    await user.click(check(/^Bench press set 1: /));
    expect(setById("m1")).toMatchObject({ done: true, reps: before.targetReps, weight: before.targetWeight });
    expect(check(/^Bench press set 1: /).getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(store.toasts).toEqual([]);
    await user.click(check(/^Bench press set 1: /));
    expect(setById("m1").done).toBe(false);
    expect(check(/^Bench press set 1: /).getAttribute("aria-pressed")).toBe("false");
    expect(store.toasts).toEqual([]);
  });

  it("the check logs an accessory set and unlogs it — no toast: the check is its own undo", async () => {
    const user = userEvent.setup();
    renderTrain();
    await user.click(check(/^Pull-up set 1: 8 reps$/));
    expect(setById("p1")).toMatchObject({ done: true, reps: 8, weight: null });
    expect(setById("p2").done).toBe(false);
    expect(store.toasts).toEqual([]);
    await user.click(check(/^Pull-up set 1: 8 reps$/));
    expect(setById("p1").done).toBe(false);
    // A weighted set with its load, too.
    await user.click(check(/^Hang set 1: /));
    await user.click(check(/^Hang set 1: /));
    expect(store.toasts).toEqual([]);
  });

  it("the values open the set editor and log nothing; saving a target there changes the row (with an Undo toast)", async () => {
    const user = userEvent.setup();
    renderTrain();
    await user.click(screen.getByRole("button", { name: "Edit Pull-up set 1: 8 reps" }));
    const editor = within(screen.getByRole("dialog", { name: "Pull-up · set 1" }));
    expect(setById("p1").done).toBe(false);
    // Opened by its values, the editor has nothing to explain.
    expect(document.querySelector("[data-editor-hint]")).toBeNull();
    await user.click(editor.getByRole("button", { name: "Decrease reps" }));
    await user.click(editor.getByRole("button", { name: "Save target" }));
    expect(setById("p1")).toMatchObject({ done: false, targetReps: 7 });
    // The target carries to the open set after it.
    expect(setById("p2").targetReps).toBe(7);
    expect(await screen.findByRole("button", { name: "Edit Pull-up set 1: 7 reps" })).toBeTruthy();
    // A changed value has no other undo.
    expect(store.toasts).toEqual(["Pull-up · set 1 updated"]);
  });

  it("the editor's toasts: only for a save that changed a value", async () => {
    const user = userEvent.setup();
    renderTrain();
    const openEditor = async () => {
      await user.click(await screen.findByRole("button", { name: /^Edit Pull-up set 1: / }));
      return within(screen.getByRole("dialog", { name: "Pull-up · set 1" }));
    };
    // Saved as it was: nothing to undo.
    await user.click((await openEditor()).getByRole("button", { name: "Save target" }));
    expect(store.toasts).toEqual([]);
    // Logged as it stood — what the row's check does, and undoes.
    await user.click((await openEditor()).getByRole("button", { name: "Log set" }));
    expect(setById("p1")).toMatchObject({ done: true, reps: 8 });
    expect(store.toasts).toEqual([]);
    // Updated to what was really done.
    const editor = await openEditor();
    await user.click(editor.getByRole("button", { name: "Increase reps" }));
    await user.click(editor.getByRole("button", { name: "Update" }));
    expect(setById("p1")).toMatchObject({ done: true, reps: 9 });
    expect(store.toasts).toEqual(["Pull-up · set 1 updated"]);
    // Logged with a different amount than planned.
    await user.click(await screen.findByRole("button", { name: /^Edit Pull-up set 2: / }));
    const second = within(screen.getByRole("dialog", { name: "Pull-up · set 2" }));
    await user.click(second.getByRole("button", { name: "Decrease reps" }));
    await user.click(second.getByRole("button", { name: "Log set" }));
    expect(store.toasts).toEqual(["Pull-up · set 1 updated", "Pull-up · set 2 logged"]);
  });

  it("the other edits keep their Undo toast: delete a set, log the remaining sets, skip, remove", async () => {
    const user = userEvent.setup();
    renderTrain();
    const options = async () => {
      await user.click(await screen.findByRole("button", { name: "Pull-up options" }));
      return within(screen.getByRole("dialog", { name: "Pull-up" }));
    };
    await user.click((await options()).getByRole("button", { name: "Delete set 2" }));
    expect(store.toasts.at(-1)).toBe("Pull-up · set 2 deleted");
    await user.click((await options()).getByRole("button", { name: /^Log remaining sets/ }));
    expect(store.toasts.at(-1)).toBe("Pull-up · 1 set logged");
    await user.click((await options()).getByRole("button", { name: /^Skip today/ }));
    expect(store.toasts.at(-1)).toBe("Skipped today · stays in next Monday's plan");
    await user.click(await screen.findByRole("button", { name: "Curl options" }));
    await user.click(within(screen.getByRole("dialog", { name: "Curl" })).getByRole("button", { name: /^Remove —/ }));
    expect(store.toasts.at(-1)).toBe("Curl removed");
    expect(store.toasts).toHaveLength(4);
  });

  it("an open AMRAP's check opens the rep counter instead of logging; so do its values", async () => {
    const user = userEvent.setup();
    renderTrain();
    const amrap = check(/^Bench press set 4: .*AMRAP$/);
    expect(amrap.getAttribute("aria-haspopup")).toBe("dialog");
    await user.click(amrap);
    expect(screen.getByRole("dialog", { name: /AMRAP/ })).toBeTruthy();
    expect(setById("m4").done).toBe(false);
    await user.click(screen.getByRole("button", { name: "Close" }));
    await user.click(await screen.findByRole("button", { name: /^Edit Bench press set 4: .*AMRAP$/ }));
    expect(screen.getByRole("dialog", { name: /AMRAP/ })).toBeTruthy();
    expect(setById("m4").done).toBe(false);
  });

  it("a weighted set with no load: the check opens the editor (to set the load) instead of logging", async () => {
    const user = userEvent.setup();
    renderTrain();
    const curl = check(/^Curl set 1: 10 reps \(no load\)$/);
    expect(curl.getAttribute("aria-haspopup")).toBe("dialog");
    await user.click(curl);
    const editor = within(screen.getByRole("dialog", { name: "Curl · set 1" }));
    expect(setById("c1").done).toBe(false);
    // The sheet says why it opened instead of logging — as the description of Log set.
    expect(editor.getByText("No load yet — set it to log this set")).toBeTruthy();
    expect(editor.getByRole("button", { name: "Log set", description: "No load yet — set it to log this set" })).toBeTruthy();
    for (let i = 0; i < 4; i++) await user.click(editor.getByRole("button", { name: "Increase load" }));
    await user.click(editor.getByRole("button", { name: "Log set" }));
    expect(setById("c1")).toMatchObject({ done: true, reps: 10, weight: 20 });
    expect((await screen.findByRole("button", { name: "Curl set 1: 10 reps at 20 lb" })).getAttribute("aria-pressed")).toBe("true");
    // The load was set there: that save keeps its Undo.
    expect(store.toasts).toEqual(["Curl · set 1 logged"]);
  });

  it("the no-load hint is for the check's detour only: closed and reopened by the values, the editor has none", async () => {
    const user = userEvent.setup();
    renderTrain();
    await user.click(check(/^Curl set 1: 10 reps \(no load\)$/));
    expect(document.querySelector("[data-editor-hint]")!.textContent).toBe("No load yet — set it to log this set");
    await user.click(within(screen.getByRole("dialog", { name: "Curl · set 1" })).getByRole("button", { name: "Close" }));
    await user.click(await screen.findByRole("button", { name: /^Edit Curl set 1: / }));
    const editor = within(screen.getByRole("dialog", { name: "Curl · set 1" }));
    expect(document.querySelector("[data-editor-hint]")).toBeNull();
    expect(editor.getByRole("button", { name: "Log set" }).hasAttribute("aria-describedby")).toBe(false);
  });

  it("a weighted set that has its load is logged by the check, load and all", async () => {
    const user = userEvent.setup();
    renderTrain();
    await user.click(check(/^Hang set 1: 30s at 25 lb$/));
    expect(setById("h1")).toMatchObject({ done: true, reps: 30, weight: 25 });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("“+ Set” adds a row like the last one", async () => {
    const user = userEvent.setup();
    renderTrain();
    await user.click(screen.getByRole("button", { name: "Add Pull-up set" }));
    expect(within(screen.getByRole("list", { name: "Pull-up sets" })).getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getByRole("button", { name: "Pull-up set 3: 8 reps" })).toBeTruthy();
  });

  it("a preview shows the plan one line per exercise, with nothing to press", () => {
    store.data = { ...base(), sessions: [{ ...planned("2026-11-09"), completedAt: "2026-11-09T18:00:00.000Z" }] };
    renderTrain("/train/2026-11-23");
    const strength = document.getElementById("strength")!;
    expect(strength.textContent).toContain("Pull-up");
    expect(screen.queryByRole("list", { name: "Pull-up sets" })).toBeNull();
    expect(within(strength).queryByRole("button")).toBeNull();
    expect(screen.queryByRole("button", { name: "Add Pull-up set" })).toBeNull();
  });
});

describe("the rest a check starts", () => {
  it("logging a set starts the rest; unlogging that set stops it", async () => {
    const user = userEvent.setup();
    renderTrain();
    expect(restPill()).toBeNull();
    await user.click(check(/^Pull-up set 1: /));
    expect(restPill()).not.toBeNull();
    await user.click(check(/^Pull-up set 1: /));
    expect(restPill()).toBeNull();
    // The main lift alike.
    await user.click(check(/^Bench press set 1: /));
    expect(restPill()).not.toBeNull();
    await user.click(check(/^Bench press set 1: /));
    expect(restPill()).toBeNull();
  });

  it("unlogging an earlier set leaves the rest the latest set started", async () => {
    const user = userEvent.setup();
    renderTrain();
    await user.click(check(/^Pull-up set 1: /));
    await user.click(check(/^Pull-up set 2: /));
    await user.click(check(/^Pull-up set 1: /));
    expect(setById("p1").done).toBe(false);
    expect(restPill()).not.toBeNull();
    // …and unlogging the one that did start it stops it.
    await user.click(check(/^Pull-up set 2: /));
    expect(restPill()).toBeNull();
  });

  it("still knows which set started the rest after a reload", async () => {
    const user = userEvent.setup();
    renderTrain();
    await user.click(check(/^Pull-up set 1: /));
    expect(restPill()).not.toBeNull();
    reload();
    renderTrain();
    expect(restPill()).not.toBeNull();
    await user.click(check(/^Pull-up set 1: /));
    expect(setById("p1").done).toBe(false);
    expect(restPill()).toBeNull();
  });

  it("a rest several sets started at once (log remaining) isn't any one set's to stop", async () => {
    const user = userEvent.setup();
    renderTrain();
    await user.click(screen.getByRole("button", { name: "Pull-up options" }));
    await user.click(within(screen.getByRole("dialog", { name: "Pull-up" })).getByRole("button", { name: /^Log remaining sets/ }));
    expect(restPill()).not.toBeNull();
    await user.click(await screen.findByRole("button", { name: /^Pull-up set 2: / }));
    expect(setById("p2").done).toBe(false);
    expect(restPill()).not.toBeNull();
  });

  it("a rest started in the set editor is stopped by unlogging that set", async () => {
    const user = userEvent.setup();
    renderTrain();
    await user.click(check(/^Curl set 1: /));
    const editor = within(screen.getByRole("dialog", { name: "Curl · set 1" }));
    await user.click(editor.getByRole("button", { name: "Increase load" }));
    await user.click(editor.getByRole("button", { name: "Log set" }));
    expect(restPill()).not.toBeNull();
    await user.click(await screen.findByRole("button", { name: /^Curl set 1: / }));
    expect(setById("c1").done).toBe(false);
    expect(restPill()).toBeNull();
  });
});

describe("the main lift's plates", () => {
  const plates = () => screen.queryByRole("img", { name: /^Plates/ });

  it("name the next open set — not the first one — and move on as sets are logged", async () => {
    const user = userEvent.setup();
    renderTrain();
    // 225 max, week 3: every set is over an empty bar.
    expect(plates()!.getAttribute("aria-label")).toMatch(/^Plates, Set 1, per side: /);
    expect(plates()!.textContent).toMatch(/^Set 1 · per side/);
    await user.click(check(/^Bench press set 1: /));
    expect(plates()!.getAttribute("aria-label")).toMatch(/^Plates, Set 2, per side: /);
    // Logged out of order: the plates are for the first set still open.
    await user.click(check(/^Bench press set 3: /));
    expect(plates()!.getAttribute("aria-label")).toMatch(/^Plates, Set 2, per side: /);
    await user.click(check(/^Bench press set 2: /));
    expect(plates()!.getAttribute("aria-label")).toMatch(/^Plates, Set 4, per side: /);
    await user.click(check(/^Bench press set 1: /));
    expect(plates()!.getAttribute("aria-label")).toMatch(/^Plates, Set 1, per side: /);
  });

  it("go once every main-lift set is logged", () => {
    store.data = { ...base(), sessions: [allLogged(planned())] };
    renderTrain();
    expect(plates()).toBeNull();
  });

  it("a preview names no set to load: it is the plan, one line per exercise", () => {
    store.data = { ...base(), sessions: [] };
    renderTrain("/train/2026-11-23");
    expect(document.querySelector("[data-day-line]")!.textContent).toMatch(/^Preview/);
    expect(plates()).toBeNull();
  });
});

describe("Finish in the dock", () => {
  it("stays out of the dock while sets are open: Finish is the page's own button", async () => {
    const user = userEvent.setup();
    renderTrain();
    expect(finishInDock()).toBeNull();
    expect(screen.getByRole("button", { name: "Finish strength" })).toHaveProperty("disabled", true);
    await user.click(check(/^Pull-up set 1: /));
    expect(finishInDock()).toBeNull();
    expect(screen.getByRole("button", { name: "Finish strength" })).toHaveProperty("disabled", false);
  });

  it("the page's button asks about unlogged sets, then finishes — the dock stays clear throughout", async () => {
    const user = userEvent.setup();
    renderTrain();
    await user.click(check(/^Pull-up set 1: /));
    await user.click(screen.getByRole("button", { name: "Finish strength" }));
    const question = await screen.findByRole("group", { name: "7 sets left: Main lift 4, Accessories 3." });
    expect(finishInDock()).toBeNull();
    expect(today().completedAt).toBeNull();
    await user.click(within(question).getByRole("button", { name: "Keep going" }));
    await user.click(await screen.findByRole("button", { name: "Finish strength" }));
    await user.click(
      within(await screen.findByRole("group", { name: /sets left/ })).getByRole("button", { name: "Finish, skip the rest" }),
    );
    expect(today().completedAt).not.toBeNull();
    expect(await screen.findByRole("heading", { name: "Strength complete" })).toBeTruthy();
    expect(finishInDock()).toBeNull();
  });

  it("appears with the last set logged, in the accent, and goes when one is unlogged", async () => {
    const user = userEvent.setup();
    store.data = { ...base(), sessions: [allLogged(planned(), ["p2"])] };
    renderTrain();
    expect(finishInDock()).toBeNull();
    await user.click(check(/^Pull-up set 2: /));
    expect(finishInDock()!.textContent).toBe("Finish strength·8/8 sets");
    expect(finishInDock()!.getAttribute("aria-label")).toBe("Finish strength · 8/8 sets");
    expect(finishInDock()!.className).toContain("bg-accent");
    await user.click(check(/^Pull-up set 2: /));
    expect(finishInDock()).toBeNull();
  });

  it("finishes straight away when pressed: nothing is unlogged, so nothing is asked", async () => {
    const user = userEvent.setup();
    store.data = { ...base(), sessions: [allLogged(planned())] };
    renderTrain();
    expect(finishInDock()!.getAttribute("aria-label")).toBe("Finish strength · 8/8 sets");
    await user.click(finishInDock()!);
    expect(screen.queryByText(/unlogged\?/)).toBeNull();
    expect(today().completedAt).not.toBeNull();
    expect(finishInDock()).toBeNull();
    // Focus lands on the recap that replaced it.
    expect(document.activeElement).toBe(await screen.findByRole("heading", { name: "Strength complete" }));
  });

  it("only while the page's own Finish button is off screen", async () => {
    watchViewport(true);
    store.data = { ...base(), sessions: [allLogged(planned())] };
    renderTrain();
    // The button is on screen: one Finish, not two on top of each other.
    expect(finishInDock()).toBeNull();
    await scrollPage(false);
    expect(finishInDock()).not.toBeNull();
    await scrollPage(true);
    expect(finishInDock()).toBeNull();
  });

  it("with the button on screen, logging the last set doesn't bring it up either", async () => {
    const user = userEvent.setup();
    watchViewport(true);
    store.data = { ...base(), sessions: [allLogged(planned(), ["p2"])] };
    renderTrain();
    await user.click(check(/^Pull-up set 2: /));
    expect(finishInDock()).toBeNull();
    await scrollPage(false);
    expect(finishInDock()!.getAttribute("aria-label")).toBe("Finish strength · 8/8 sets");
  });

  it("a skipped main lift counts for nothing: no dock Finish with nothing logged, one once the rest is", async () => {
    const user = userEvent.setup();
    const s = planned();
    const skipped: Session = { ...s, blocks: s.blocks.map((b) => (b.kind === "primary" ? { ...b, skipped: true } : b)) };
    store.data = { ...base(), sessions: [skipped] };
    renderTrain();
    // The day can be finished empty — from the page, not the dock.
    expect(screen.getByRole("button", { name: "Finish strength" })).toHaveProperty("disabled", false);
    expect(finishInDock()).toBeNull();
    for (const name of [/^Pull-up set 1: /, /^Pull-up set 2: /, /^Hang set 1: /]) await user.click(check(name));
    // Curl's set is still open (it needs a load).
    expect(finishInDock()).toBeNull();
    await user.click(check(/^Curl set 1: /));
    const editor = within(screen.getByRole("dialog", { name: "Curl · set 1" }));
    await user.click(editor.getByRole("button", { name: "Increase load" }));
    await user.click(editor.getByRole("button", { name: "Log set" }));
    await screen.findByRole("button", { name: "Curl set 1: 10 reps at 5 lb" });
    expect(finishInDock()!.getAttribute("aria-label")).toBe("Finish strength · 4/4 sets");
  });

  it("a session with only a skipped main lift is Strength all Not today: no Finish, on the page or in the dock", () => {
    const s = planned();
    store.data = {
      ...base(),
      sessions: [{ ...s, blocks: s.blocks.filter((b) => b.kind === "primary").map((b) => ({ ...b, skipped: true })) }],
    };
    renderTrain();
    expect(screen.queryByRole("button", { name: "Finish strength" })).toBeNull();
    expect(finishInDock()).toBeNull();
  });

  it("an accessory skipped today doesn't hold it back", () => {
    const s = allLogged(planned(), ["c1"]);
    store.data = {
      ...base(),
      sessions: [
        {
          ...s,
          blocks: s.blocks.map((b) => (b.id === "curl" ? { ...b, exercises: b.exercises.map((e) => ({ ...e, skipped: true })) } : b)),
        },
      ],
    };
    renderTrain();
    expect(finishInDock()!.getAttribute("aria-label")).toBe("Finish strength · 7/7 sets");
  });

  it("is not offered on a finished session", () => {
    store.data = { ...base(), sessions: [{ ...allLogged(planned()), completedAt: `${TODAY}T18:00:00.000Z` }] };
    renderTrain();
    expect(screen.getByRole("heading", { name: "Strength complete" })).toBeTruthy();
    expect(finishInDock()).toBeNull();
  });

  it("is not offered on a preview", () => {
    // Next Monday's preview carries the accessories over; nothing is logged or finished there.
    renderTrain("/train/2026-11-23");
    expect(screen.getByText("Preview")).toBeTruthy();
    expect(finishInDock()).toBeNull();
    expect(screen.queryByRole("button", { name: "Finish strength" })).toBeNull();
  });
});

describe("rehab blocks on this Train (saved by a device with the training day; not shown here)", () => {
  const rehabBlock = (done: boolean): Session["blocks"][number] => ({
    id: "knee",
    kind: "rehab",
    rehab: "knee",
    exercises: [
      {
        exerciseId: CURL,
        measure: "reps",
        sets: [blankSet({ id: "r1", targetReps: 12, targetWeight: 20, ...(done && { done: true, reps: 12, weight: 20 }) })],
      },
    ],
  });
  const withRehab = (s: Session, done: boolean): Session => ({ ...s, blocks: [...s.blocks, rehabBlock(done)] });

  it("rehab logged, strength not: nothing to finish — Finish waits for a strength set, the counts are strength's", () => {
    store.data = { ...base(), sessions: [withRehab(planned(), true)] };
    renderTrain();
    expect(screen.getByRole("button", { name: "Finish strength" })).toHaveProperty("disabled", true);
    expect(screen.getByText("Log a set to finish.")).toBeTruthy();
    expect(finishInDock()).toBeNull();
  });

  it("every strength set logged, rehab not: Finish in the dock says strength's count and asks nothing", async () => {
    const user = userEvent.setup();
    store.data = { ...base(), sessions: [withRehab(allLogged(planned()), false)] };
    renderTrain();
    expect(finishInDock()!.getAttribute("aria-label")).toBe("Finish strength · 8/8 sets");
    await user.click(finishInDock()!);
    expect(screen.queryByText(/unlogged\?/)).toBeNull();
    expect(today().completedAt).not.toBeNull();
    // Unlogging every strength set reopens it, whatever rehab holds.
    store.set({ ...store.data, sessions: [{ ...withRehab(planned(), true), completedAt: today().completedAt }] });
    expect(await screen.findByRole("heading", { name: "Strength complete" })).toBeTruthy();
  });

  it("Reset to plan resets strength only: the rehab blocks stay (rehab logged doesn't hold it back)", async () => {
    const user = userEvent.setup();
    const s = withRehab(planned(), true);
    store.data = { ...base(), sessions: [{ ...s, notes: "knee ok" }] };
    renderTrain();
    await user.click(screen.getByRole("button", { name: "Reset to plan" }));
    expect(today().blocks.filter((b) => b.kind === "rehab")).toEqual([rehabBlock(true)]);
    expect(today().blocks.filter((b) => b.kind === "accessory")).toEqual([]);
    expect(today().notes).toBe("knee ok");
    // Without rehab, the document goes, as it always did.
    reload();
    store.data = { ...base(), sessions: [planned()] };
    renderTrain();
    await user.click(screen.getByRole("button", { name: "Reset to plan" }));
    expect(store.data.sessions.find((x) => x.date === TODAY)).toBeUndefined();
  });

  it("Do this session today, replacing today's session with logged rehab: today keeps its rehab blocks", async () => {
    const user = userEvent.setup();
    const deadliftMax: MaxEntry = { ...maxEntries[0]!, id: 2, exerciseId: DEADLIFT, valueLb: 315 };
    store.data = { ...base(), maxEntries: [...maxEntries, deadliftMax], sessions: [withRehab(planned(), true)] };
    renderTrain("/train/2026-11-17");
    await user.click(screen.getByRole("button", { name: /Do this strength session today/ }));
    await user.click(screen.getByRole("button", { name: "Replace" }));
    expect(today().plannedFor).toBe("2026-11-17");
    expect(today().blocks.filter((b) => b.kind === "rehab")).toEqual([rehabBlock(true)]);
    expect(today().blocks.filter((b) => b.kind === "primary")[0]!.exercises[0]!.exerciseId).toBe(DEADLIFT);
  });
});

describe("Reset to plan, held while a field is typed in", () => {
  it("a set logged with the focus still in the notes (iOS): Reset stays in its place but does nothing — the set survives", async () => {
    store.data = { ...base(), sessions: [planned()] };
    renderTrain();
    expect(screen.getByRole("button", { name: "Reset to plan" }).getAttribute("aria-disabled")).toBeNull();
    const notes = screen.getByRole("textbox", { name: "Session notes" });
    act(() => notes.focus());
    // A tap on the check that leaves the focus in the field, as iOS does for a button: a click alone.
    act(() => void fireEvent.click(check(/^Bench press set 1: /)));
    await act(async () => void (await new Promise((r) => setTimeout(r, 20))));
    expect(document.activeElement).toBe(notes);
    expect(setById("m1").done).toBe(true);
    // Held while typing, so nothing above the notes moves — but no longer offered: inert.
    const reset = screen.getByRole("button", { name: "Reset to plan" });
    expect(reset.getAttribute("aria-disabled")).toBe("true");
    act(() => void fireEvent.click(reset));
    expect(store.data.sessions.find((x) => x.date === TODAY)).toBeDefined();
    expect(setById("m1").done).toBe(true);
    expect(store.toasts).not.toContain("Reset to plan");
    // The focus leaves the field: the button goes.
    act(() => notes.blur());
    await waitFor(() => expect(screen.queryByRole("button", { name: "Reset to plan" })).toBeNull());
  });

  it("the action itself goes by the session as it is when tapped, not as the screen last showed it", () => {
    store.data = { ...base(), sessions: [planned()] };
    renderTrain();
    const reset = screen.getByRole("button", { name: "Reset to plan" });
    // A set logged that the store holds and the screen hasn't shown yet (no re-render: listeners not told).
    store.data = { ...store.data, sessions: [allLogged(planned(), ["m2", "m3", "m4", "p1", "p2", "c1", "h1"])] };
    act(() => void fireEvent.click(reset));
    expect(setById("m1").done).toBe(true);
    expect(store.toasts).not.toContain("Reset to plan");
  });

  it("finished (another device) while still offered here: Reset does nothing", () => {
    store.data = { ...base(), sessions: [planned()] };
    renderTrain();
    const reset = screen.getByRole("button", { name: "Reset to plan" });
    store.data = { ...store.data, sessions: [{ ...planned(), completedAt: `${TODAY}T18:00:00.000Z` }] };
    act(() => void fireEvent.click(reset));
    expect(today().completedAt).toBe(`${TODAY}T18:00:00.000Z`);
    expect(store.toasts).not.toContain("Reset to plan");
  });
});

describe("logged rows: mid-session they recede, on a record they are the content", () => {
  const numeral = (name: RegExp) => screen.getByRole("button", { name }).querySelector(".num")!;
  const logged = () => allLogged(planned(), ["m2", "p2"]);

  it("today, in progress: logged rows are subdued, open ones bright", () => {
    store.data = { ...base(), sessions: [logged()] };
    renderTrain();
    expect(numeral(/^Edit Bench press set 1: /).className).toContain("text-mute");
    expect(numeral(/^Edit Bench press set 2: /).className).toContain("text-fg");
    expect(numeral(/^Edit Bench press set 2: /).className).not.toContain("text-fg-2");
    expect(numeral(/^Edit Pull-up set 1: /).className).toContain("text-mute");
    expect(numeral(/^Edit Pull-up set 2: /).className).toMatch(/text-fg(?!-)/);
  });

  it("today, finished: logged rows read a step brighter", () => {
    store.data = { ...base(), sessions: [{ ...logged(), completedAt: `${TODAY}T18:00:00.000Z` }] };
    renderTrain();
    expect(numeral(/^Edit Bench press set 1: /).className).toContain("text-fg-2");
    expect(numeral(/^Edit Bench press set 1: /).className).not.toContain("text-mute");
    expect(numeral(/^Edit Pull-up set 1: /).className).toContain("text-fg-2");
    // A set left open is still the bright one.
    expect(numeral(/^Edit Pull-up set 2: /).className).toMatch(/text-fg(?!-)/);
  });

  it("a past day, finished or not: the same", async () => {
    const user = userEvent.setup();
    const past = "2026-11-09";
    store.data = { ...base(), sessions: [allLogged(planned(past), ["p2"])] };
    renderTrain(`/train/${past}`);
    // The main lift is done, so it opens folded: its rows are a tap away.
    await user.click(folded("Bench press"));
    expect(numeral(/^Edit Bench press set 1: /).className).toContain("text-fg-2");
    expect(numeral(/^Edit Pull-up set 1: /).className).toContain("text-fg-2");
    expect(numeral(/^Edit Pull-up set 1: /).className).not.toContain("text-mute");
  });
});

describe("Train's header", () => {
  const link = () => screen.getByRole("link", { name: /^Program/ });
  /** What the link shows at a width: the full label from 360 px, the short one below. */
  const shown = (form: "wide" | "narrow") =>
    [...link().querySelectorAll("span")].find((el) => el.className.includes(form === "wide" ? "max-[359px]:hidden" : "min-[360px]:hidden"))
      ?.textContent ?? link().textContent;

  it("says where the week sits in plain words, as a link to the program", () => {
    renderTrain();
    expect(link().getAttribute("aria-label")).toBe("Program: Week 3 of 5");
    expect(link().getAttribute("href")).toBe("/program");
    expect(shown("wide")).toBe("Week 3 of 5");
    expect(document.body.textContent).not.toMatch(/C1 · W3\/5/);
  });

  it("on a narrow screen it shows the short form, each form hidden at the other width", () => {
    renderTrain();
    expect(shown("narrow")).toBe("Week 3");
    expect([...link().querySelectorAll("span")].map((el) => [el.textContent, el.className])).toEqual([
      ["Week 3 of 5", "max-[359px]:hidden"],
      ["Week 3", "min-[360px]:hidden"],
    ]);
  });

  it("names the deload week (narrow: Deload)", () => {
    store.data = { ...base(), sessions: [] };
    renderTrain("/train/2026-11-30");
    expect(link().getAttribute("aria-label")).toBe("Program: Deload week");
    expect([shown("wide"), shown("narrow")]).toEqual(["Deload week", "Deload"]);
  });

  it("leads with the cycle from the second one on (narrow: without the cycle's length)", () => {
    store.data = { ...base(), settings: { ...settings, program: { ...settings.program, cycleStartDate: "2026-10-05" } }, sessions: [] };
    renderTrain();
    expect(link().getAttribute("aria-label")).toBe("Program: Cycle 2 · Week 2 of 5");
    expect([shown("wide"), shown("narrow")]).toEqual(["Cycle 2 · Week 2 of 5", "Cycle 2 · Week 2"]);
  });

  it("is there before the first cycle starts too, saying when it does", () => {
    // The plan was pushed back a week: the cycle starts next Monday.
    store.data = { ...base(), settings: { ...settings, program: { ...settings.program, cycleStartDate: "2026-11-23" } }, sessions: [] };
    renderTrain();
    expect(link().getAttribute("aria-label")).toBe("Program: starts Mon Nov 23");
    expect(link().getAttribute("href")).toBe("/program");
    expect([shown("wide"), shown("narrow")]).toEqual(["Starts Mon Nov 23", "Starts Mon"]);
  });

  it("is there on a rest day and on a day from before the program", () => {
    store.data = { ...base(), sessions: [] };
    renderTrain("/train/2026-11-15");
    expect(document.getElementById("strength")).toBeNull();
    expect(link().getAttribute("aria-label")).toBe("Program: Week 2 of 5");
    reload();
    renderTrain("/train/2026-10-27"); // before the cycle start, seen after it
    expect(link().getAttribute("aria-label")).toBe("Program: started Mon Nov 2");
  });

  it("tells Program where it came from", async () => {
    const user = userEvent.setup();
    store.data = { ...base(), sessions: [] };
    renderTrain("/train/2026-11-10");
    await user.click(link());
    expect(where()).toBe("/program");
    expect(navState()).toEqual({ from: "/train/2026-11-10" });
  });

  it("from today's Train the way back is /train", async () => {
    const user = userEvent.setup();
    renderTrain();
    await user.click(link());
    expect(navState()).toEqual({ from: "/train" });
  });
});

describe("Train and Program, together", () => {
  it("the header link opens Program, and Program's back control returns to the day it was opened from", async () => {
    const user = userEvent.setup();
    store.data = { ...base(), sessions: [] };
    renderTrain("/train/2026-11-10", { program: true });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Pull");
    await user.click(screen.getByRole("link", { name: "Program: Week 2 of 5" }));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Program");
    const back = screen.getByRole("link", { name: /Back/ });
    expect(back.getAttribute("href")).toBe("/train/2026-11-10");
    await user.click(back);
    expect(where()).toBe("/train/2026-11-10");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Pull");
  });

  it("pushed back a week from Program in week 1, Train still links to Program and says when the program starts", async () => {
    const user = userEvent.setup();
    // Monday of week 1: the cycle starts today.
    store.data = { ...base(), settings: { ...settings, program: { ...settings.program, cycleStartDate: TODAY } }, sessions: [] };
    renderTrain("/train", { program: true });
    expect(screen.getByRole("list", { name: "Bench press sets" })).toBeTruthy();
    await user.click(screen.getByRole("link", { name: "Program: Week 1 of 5" }));
    await user.click(screen.getByRole("button", { name: "Delay a week" }));
    expect(store.data.settings.program.cycleStartDate).toBe("2026-11-23");
    await user.click(screen.getByRole("link", { name: /Back/ }));
    expect(where()).toBe("/train");
    // No main lift is calculated before the start — and it isn't for want of a max: before the first
    // cycle the day holds no Strength (SPEC §6.4), and the header's link says when it starts.
    expect(screen.queryByRole("list", { name: "Bench press sets" })).toBeNull();
    expect(document.getElementById("strength")).toBeNull();
    expect(screen.getByRole("link", { name: "Program: starts Mon Nov 23" })).toBeTruthy();
    expect(screen.queryByText(/Set a max/)).toBeNull();
    expect(screen.queryByRole("button", { name: /Set max/ })).toBeNull();
  });
});

describe("in place of a main lift", () => {
  const TUE = "2026-11-10"; // last Tuesday — Pull: deadlift
  const mainLift = () => within(screen.getByRole("heading", { level: 3, name: "Main lift" }).closest("section")!);

  it("before the program starts: no Strength on the day, and no max prompt (the lift has one) — the header says when it starts", async () => {
    const user = userEvent.setup();
    store.data = {
      ...base(),
      settings: { ...settings, program: { ...settings.program, cycleStartDate: "2026-11-23" } },
      maxEntries: [...maxEntries, { ...maxEntries[0]!, id: 2, exerciseId: DEADLIFT, valueLb: 405 }],
      sessions: [],
    };
    renderTrain(`/train/${TUE}`);
    expect(document.getElementById("strength")).toBeNull();
    expect(screen.queryByText(/Set a max/)).toBeNull();
    const open = screen.getByRole("link", { name: "Program: starts Mon Nov 23" });
    expect(open.getAttribute("href")).toBe("/program");
    await user.click(open);
    expect(where()).toBe("/program");
    expect(navState()).toEqual({ from: `/train/${TUE}` });
  });

  it("before the program starts, a session saved on the day keeps its Strength and says when the program starts in place of its main lift", async () => {
    const user = userEvent.setup();
    // Saved before the first cycle was pushed back: accessories, no main lift (none is calculated before the start).
    const saved: Session = { ...planned(), blocks: planned().blocks.filter((b) => b.kind !== "primary") };
    store.data = {
      ...base(),
      settings: { ...settings, program: { ...settings.program, cycleStartDate: "2026-11-23" } },
      sessions: [saved],
    };
    renderTrain();
    expect(document.getElementById("strength")).not.toBeNull();
    expect(screen.queryByRole("list", { name: "Bench press sets" })).toBeNull();
    const notice = mainLift().getByText(/^Your program starts/);
    expect(notice.textContent).toContain("Your program starts Monday, Nov 23.");
    expect(screen.queryByText(/Set a max/)).toBeNull();
    // Its link goes to Program, and back to this day.
    await user.click(mainLift().getByRole("link", { name: /Open the program/ }));
    expect(where()).toBe("/program");
    expect(navState()).toEqual({ from: "/train" });
  });

  it("before the program starts, without a max: still no max prompt", () => {
    store.data = { ...base(), settings: { ...settings, program: { ...settings.program, cycleStartDate: "2026-11-23" } }, sessions: [] };
    renderTrain(`/train/${TUE}`);
    expect(document.getElementById("strength")).toBeNull();
    expect(screen.queryByText(/Set a max/)).toBeNull();
  });

  it("the cycle is running and the day's lift has no max: the max prompt names that lift and opens its sheet", async () => {
    const user = userEvent.setup();
    store.data = { ...base(), sessions: [] };
    renderTrain(`/train/${TUE}`);
    expect(mainLift().getByText(/Set a max for Deadlift and the working sets calculate themselves\./)).toBeTruthy();
    expect(screen.queryByText(/Your program start/)).toBeNull();
    await user.click(mainLift().getByRole("button", { name: "Set max →" }));
    expect(screen.getByRole("dialog", { name: /Deadlift/ })).toBeTruthy();
  });

  it("a lift with its max just shows its sets", () => {
    store.data = { ...base(), maxEntries: [...maxEntries, { ...maxEntries[0]!, id: 2, exerciseId: DEADLIFT, valueLb: 405 }], sessions: [] };
    renderTrain(`/train/${TUE}`);
    expect(screen.getByRole("list", { name: "Deadlift sets" })).toBeTruthy();
    expect(screen.queryByText(/Set a max|Your program start/)).toBeNull();
  });
});

describe("a preview's footnote says only what's true", () => {
  it("accessories carried over and a main lift: both", () => {
    store.data = { ...base(), sessions: [{ ...planned("2026-11-09"), completedAt: "2026-11-09T18:00:00.000Z" }] };
    renderTrain("/train/2026-11-23");
    expect(
      screen.getByText("Carried over from your last Monday; main-lift loads use today's max and move with any AMRAP before then."),
    ).toBeTruthy();
    expect(screen.queryByText(/Nothing to carry over yet/)).toBeNull();
  });

  it("nothing carried over: nothing claims a carry-over", () => {
    store.data = { ...base(), sessions: [] };
    renderTrain("/train/2026-11-23");
    expect(screen.queryByText(/Carried over from your last/)).toBeNull();
    // The main lift's note stands on its own.
    expect(screen.getByText("Main-lift loads use today's max and move with any AMRAP before then.")).toBeTruthy();
  });

  it("nothing carried over and no main lift: just that", () => {
    store.data = { ...base(), sessions: [] };
    renderTrain("/train/2026-11-20"); // Friday: carries, no main lift
    expect(screen.getByText(/Nothing to carry over yet/)).toBeTruthy();
    expect(screen.queryByText(/Carried over from your last|Main-lift loads/)).toBeNull();
  });
});

describe("exercise options", () => {
  it("lists actions by how often they're used: log, sets, superset, skip, edit exercise, remove", async () => {
    const user = userEvent.setup();
    renderTrain();
    await user.click(screen.getByRole("button", { name: "Pull-up options" }));
    const sheet = within(screen.getByRole("dialog", { name: "Pull-up" }));
    const names = sheet
      .getAllByRole("button")
      .map((b) => (b.getAttribute("aria-label") ?? b.textContent ?? "").trim())
      .filter((n) => n !== "Close");
    expect(names.map((n) => n.replace(/(Log remaining sets)\d+$/, "$1"))).toEqual([
      "Log remaining sets",
      "Edit set 1: 8 reps",
      "Delete set 1",
      "Edit set 2: 8 reps",
      "Delete set 2",
      expect.stringMatching(/^Superset with another exercise/),
      expect.stringMatching(/^Move to Core/),
      expect.stringMatching(/^Skip today/),
      expect.stringMatching(/^Edit exercise/),
      expect.stringMatching(/^Remove — also from future Mondays/),
    ]);
  });
});

describe("done exercises fold to a summary row", () => {
  const queryFolded = (name: string) => foldToggle(name, false);
  /** The toggle in an open, done block's header. */
  const openToggle = (name: string) => foldToggle(name, true);
  const rows = (name: string) => screen.queryByRole("list", { name: `${name} sets` });
  const wait = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));
  /** The app comes back to the foreground (the phone unlocked between sets). */
  const foreground = () => act(() => void document.dispatchEvent(new Event("visibilitychange")));
  /** Train goes (another tab) and comes back: the screen is new, the page — and its memory — the same. */
  const leaveAndReturn = (path?: string) => {
    cleanup();
    document.body.innerHTML = '<div id="root"></div>';
    renderTrain(path);
  };
  /** A superset (Pull-up, Curl with a load) after the main lift. */
  const withSuperset = (): Session => {
    const s = planned();
    return {
      ...s,
      blocks: [
        s.blocks[0]!,
        {
          id: "ss",
          kind: "accessory",
          exercises: [
            { exerciseId: PULL_UP, measure: "reps", sets: [blankSet({ id: "p1", targetReps: 8 }), blankSet({ id: "p2", targetReps: 8 })] },
            { exerciseId: CURL, measure: "reps", sets: [blankSet({ id: "c1", targetReps: 10, targetWeight: 30 })] },
          ],
        },
      ],
    };
  };
  /** The colour of a folded row's check. */
  const checkTone = (row: HTMLElement) => row.querySelector("[data-tone]")?.getAttribute("data-tone");

  it("a session opens with its done exercises folded, each saying what it came to", () => {
    store.data = { ...base(), sessions: [allLogged(planned(), ["p2"])] };
    renderTrain();
    // Week 3: 4 / 5 / 6 / 8+ at the calculated loads, the AMRAP logged at its target.
    const main = today().blocks[0]!.exercises[0]!.sets;
    expect(folded("Bench press").textContent).toContain(main.map((x) => `${x.weight} × ${x.reps}`).join(" · "));
    expect(folded("Bench press").textContent).toContain("AMRAP");
    expect(rows("Bench press")).toBeNull();
    // One set each: just what their rows show.
    expect(folded("Curl").textContent).toMatch(/Curl.*10 × – lb \(no load\)$/);
    expect(folded("Hang").textContent).toMatch(/Hang.*30 s · 25 lb$/);
    // One with a set still open is open, without a toggle.
    expect(rows("Pull-up")).not.toBeNull();
    expect(queryFolded("Pull-up")).toBeNull();
    expect(openToggle("Pull-up")).toBeNull();
    // The counts are the session's, folded or not.
    expect(document.getElementById("strength")!.textContent).toContain("7 of 8 sets");
    // Each folded row is a full touch target (52 px; the main lift's 60).
    expect(folded("Curl").className).toContain("min-h-[3.25rem]");
    expect(folded("Bench press").className).toContain("min-h-[3.75rem]");
  });

  it("the folded main lift's check is gold only when its AMRAP beat the target — the tag with it", () => {
    const s = allLogged(planned());
    store.data = { ...base(), sessions: [s] };
    renderTrain();
    // Logged at its target: the accent, as every other row.
    expect(checkTone(folded("Bench press"))).toBe("accent");
    expect(within(folded("Bench press")).getByText("AMRAP").className).toContain("text-accent");
    expect(checkTone(folded("Hang"))).toBe("accent");

    const beaten: Session = {
      ...s,
      blocks: s.blocks.map((b) =>
        b.kind === "primary"
          ? {
              ...b,
              exercises: b.exercises.map((e) => ({ ...e, sets: e.sets.map((x) => (x.amrap ? { ...x, reps: x.targetReps! + 3 } : x)) })),
            }
          : b,
      ),
    };
    act(() => store.set({ ...base(), sessions: [beaten] }));
    expect(within(folded("Bench press")).getByText("+3 reps").className).toContain("text-gold");
    expect(checkTone(folded("Bench press"))).toBe("gold");
    expect(checkTone(folded("Hang"))).toBe("accent");
  });

  it("a tap opens it — rows, options and all — its name in the header folds it again, and the very next tap on a set lands", async () => {
    const user = userEvent.setup();
    store.data = { ...base(), sessions: [allLogged(planned())] };
    renderTrain();
    expect(screen.queryByRole("button", { name: "Hang options" })).toBeNull();
    await user.click(folded("Hang"));
    expect(rows("Hang")).not.toBeNull();
    expect(queryFolded("Hang")).toBeNull();
    expect(screen.getByRole("button", { name: "Hang options" })).toBeTruthy();
    // Straight away — nothing is ever swallowed: the check unlogs, and logs again.
    await user.click(check(/^Hang set 1: /));
    expect(setById("h1").done).toBe(false);
    await user.click(check(/^Hang set 1: /));
    expect(setById("h1").done).toBe(true);
    // The others stay folded.
    expect(folded("Curl")).toBeTruthy();
    await user.click(openToggle("Hang")!);
    expect(rows("Hang")).toBeNull();
    expect(folded("Hang")).toBeTruthy();
    // The main lift, too.
    await user.click(folded("Bench press"));
    expect(rows("Bench press")).not.toBeNull();
    await user.click(screen.getByRole("button", { name: "Add a back-off set of Bench press" }));
    expect(today().blocks[0]!.exercises[0]!.sets).toHaveLength(5);
  });

  it("is operable by keyboard, and focus follows the toggle instead of dropping to the page", async () => {
    const user = userEvent.setup();
    store.data = { ...base(), sessions: [allLogged(planned())] };
    renderTrain();
    folded("Curl").focus();
    await user.keyboard("{Enter}");
    expect(rows("Curl")).not.toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(openToggle("Curl")));
    await user.keyboard(" ");
    expect(rows("Curl")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(folded("Curl")));
  });

  it("logging an exercise's last set folds nothing — it stays as it is, with a toggle to fold it by hand", async () => {
    const user = userEvent.setup();
    store.data = { ...base(), sessions: [allLogged(planned(), ["p2", "h1"])] };
    renderTrain();
    await user.click(check(/^Pull-up set 2: /));
    expect(check(/^Pull-up set 2: /).getAttribute("aria-pressed")).toBe("true");
    await wait(1200);
    expect(rows("Pull-up")).not.toBeNull();
    expect(queryFolded("Pull-up")).toBeNull();
    // Done and open: its name is the toggle now.
    expect(openToggle("Pull-up")).not.toBeNull();
    // The next exercise's set, tapped right after, is logged.
    await user.click(check(/^Hang set 1: /));
    expect(setById("h1").done).toBe(true);
    await user.click(openToggle("Pull-up")!);
    expect(folded("Pull-up").textContent).toMatch(/2 × 8 reps$/);
    expect(rows("Hang")).not.toBeNull();
  });

  it("back in the foreground, the exercises done meanwhile fold; one opened by hand stays open", async () => {
    const user = userEvent.setup();
    store.data = { ...base(), sessions: [allLogged(planned(), ["p2", "h1"])] };
    renderTrain();
    // Bench press and Curl opened folded; open Curl by hand, finish the pull-ups.
    await user.click(folded("Curl"));
    await user.click(check(/^Pull-up set 2: /));
    expect(rows("Pull-up")).not.toBeNull();
    foreground();
    expect(rows("Pull-up")).toBeNull();
    expect(folded("Pull-up")).toBeTruthy();
    expect(folded("Bench press")).toBeTruthy();
    // Opened by hand: still open. Not done: open as ever.
    expect(rows("Curl")).not.toBeNull();
    expect(rows("Hang")).not.toBeNull();
    // Folded by hand, it folds with the others from then on.
    await user.click(openToggle("Curl")!);
    foreground();
    expect(folded("Curl")).toBeTruthy();
  });

  it("going to the background folds nothing", async () => {
    const user = userEvent.setup();
    store.data = { ...base(), sessions: [allLogged(planned(), ["p2"])] };
    renderTrain();
    await user.click(check(/^Pull-up set 2: /));
    const state = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    foreground();
    expect(rows("Pull-up")).not.toBeNull();
    state.mockRestore();
    foreground();
    expect(rows("Pull-up")).toBeNull();
  });

  it("a set that arrives from another device folds nothing while the page is in use — only at the next of those moments", () => {
    store.data = { ...base(), sessions: [allLogged(planned(), ["p2"])] };
    renderTrain();
    act(() => store.set({ ...store.data, sessions: [allLogged(planned())] }));
    expect(check(/^Pull-up set 2: /).getAttribute("aria-pressed")).toBe("true");
    expect(rows("Pull-up")).not.toBeNull();
    expect(queryFolded("Pull-up")).toBeNull();
    foreground();
    expect(folded("Pull-up")).toBeTruthy();
  });

  it("unlogging a set of an opened exercise leaves it open (and stops the rest it started); done again it stays — and folds at the next moment", async () => {
    const user = userEvent.setup();
    store.data = { ...base(), sessions: [allLogged(planned(), ["p2"])] };
    renderTrain();
    await user.click(check(/^Pull-up set 2: /));
    expect(restPill()).not.toBeNull();
    await user.click(check(/^Pull-up set 2: /));
    expect(setById("p2").done).toBe(false);
    expect(restPill()).toBeNull();
    expect(rows("Pull-up")).not.toBeNull();
    expect(openToggle("Pull-up")).toBeNull();
    // An exercise opened by hand, a set unlogged and logged again: it is an ordinary done block again.
    await user.click(folded("Hang"));
    await user.click(check(/^Hang set 1: /));
    await user.click(check(/^Hang set 1: /));
    expect(rows("Hang")).not.toBeNull();
    foreground();
    expect(folded("Hang")).toBeTruthy();
    // The pull-ups, still a set short, are open.
    expect(rows("Pull-up")).not.toBeNull();
  });

  it("an exercise opened by hand stays open through edits that keep it done", async () => {
    const user = userEvent.setup();
    store.data = { ...base(), sessions: [allLogged(planned())] };
    renderTrain();
    await user.click(folded("Hang"));
    await user.click(screen.getByRole("button", { name: /^Edit Hang set 1: / }));
    const editor = within(screen.getByRole("dialog", { name: "Hang · set 1" }));
    await user.click(editor.getByRole("button", { name: "Increase load" }));
    await user.click(editor.getByRole("button", { name: "Update" }));
    expect(setById("h1").weight).toBeGreaterThan(25);
    foreground();
    expect(rows("Hang")).not.toBeNull();
    expect(openToggle("Hang")).not.toBeNull();
  });

  it("a superset folds as one, when every member is done — and opens and folds from its header", async () => {
    const user = userEvent.setup();
    store.data = { ...base(), sessions: [allLogged(withSuperset(), ["c1"])] };
    renderTrain();
    // Pull-up is done, Curl isn't: the superset is open, no member folds by itself.
    expect(rows("Pull-up")).not.toBeNull();
    expect(queryFolded("Pull-up")).toBeNull();
    expect(queryFolded("Superset A")).toBeNull();
    expect(openToggle("Superset A")).toBeNull();
    await user.click(check(/^Curl set 1: /));
    // Done now, and still open: its header offers the fold.
    expect(rows("Curl")).not.toBeNull();
    await user.click(openToggle("Superset A")!);
    expect(rows("Pull-up")).toBeNull();
    expect(rows("Curl")).toBeNull();
    expect(folded("Superset A").textContent).toMatch(/A1Pull-up2 × 8 reps.*A2Curl10 × 30 lb/);
    expect(screen.queryByRole("button", { name: "Manage Superset A" })).toBeNull();
    await user.click(folded("Superset A"));
    expect(screen.getByRole("button", { name: "Manage Superset A" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Curl options" })).toBeTruthy();
    // Opened again elsewhere (the tab left and come back to), it is still open: it was opened by hand.
    leaveAndReturn();
    expect(rows("Curl")).not.toBeNull();
  });

  it("a member skipped today doesn't hold its superset open, and shows as skipped on the folded row", () => {
    const s = allLogged(withSuperset(), ["c1"]);
    const skipped: Session = {
      ...s,
      blocks: s.blocks.map((b) =>
        b.id === "ss" ? { ...b, exercises: b.exercises.map((e) => (e.exerciseId === CURL ? { ...e, skipped: true } : e)) } : b,
      ),
    };
    store.data = { ...base(), sessions: [skipped] };
    renderTrain();
    expect(folded("Superset A").textContent).toMatch(/A2Curl.*Skipped today/);
    expect(folded("Superset A").textContent).not.toMatch(/Curl.*10 ×/);
  });

  it("an exercise skipped today stays its own row: not done, nothing to fold", () => {
    const s = allLogged(planned());
    const skipped: Session = {
      ...s,
      blocks: s.blocks.map((b) => (b.id === "hang" ? { ...b, exercises: b.exercises.map((e) => ({ ...e, skipped: true })) } : b)),
    };
    store.data = { ...base(), sessions: [skipped] };
    renderTrain();
    expect(screen.getByRole("button", { name: "Bring back Hang" })).toBeTruthy();
    expect(queryFolded("Hang")).toBeNull();
  });

  it("a main lift stopped part-way (stop here): open, the notice and Restore as before; folded, the row says the sets were skipped", async () => {
    const user = userEvent.setup();
    store.data = { ...base(), sessions: [allLogged(planned(), ["m3", "m4", "p1", "p2", "c1", "h1"])] };
    renderTrain();
    await user.click(screen.getByRole("button", { name: "Stop here with Bench press" }));
    expect(today().blocks[0]!.exercises[0]!.sets).toHaveLength(2);
    // Not "skip rest", beside the rest timer's pill: what it does to the lift, in its toast.
    expect(store.toasts.at(-1)).toBe("Bench press stopped after 2 sets");
    // Every set it still holds is logged, but nothing folds: the notice is right there.
    expect(rows("Bench press")).not.toBeNull();
    expect(screen.getByText("2 sets skipped")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Restore 2 skipped sets of Bench press" })).toBeTruthy();
    // Its header toggle doesn't call it "all sets logged" either.
    expect(openToggle("Bench press")).toBeNull();
    expect(foldToggle("Bench press", true, "2 sets skipped")).not.toBeNull();

    // The day opened again: folded — and the row doesn't read as everything logged.
    leaveAndReturn();
    expect(queryFolded("Bench press")).toBeNull();
    const row = folded("Bench press", "2 sets skipped");
    const main = today().blocks[0]!.exercises[0]!.sets;
    expect(row.textContent).toContain(main.map((x) => `${x.weight} × ${x.reps}`).join(" · "));
    expect(within(row).getByText("2 sets skipped")).toBeTruthy();
    expect(row.textContent).not.toContain("all sets logged");
    // Restore is one tap further: open it.
    await user.click(row);
    await user.click(screen.getByRole("button", { name: "Restore 2 skipped sets of Bench press" }));
    expect(today().blocks[0]!.exercises[0]!.sets).toHaveLength(4);
    expect(foldToggle("Bench press", true, "2 sets skipped")).toBeNull();
  });

  it("is view state only: nothing is saved, in the session or on the device", async () => {
    const user = userEvent.setup();
    store.data = { ...base(), sessions: [allLogged(planned())] };
    renderTrain();
    const before = today();
    const snapshot = JSON.stringify(before);
    await user.click(folded("Hang"));
    await user.click(openToggle("Hang")!);
    await user.click(folded("Bench press"));
    foreground();
    // Not one save: the stored session is the very same object.
    expect(today()).toBe(before);
    expect(JSON.stringify(today())).toBe(snapshot);
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it("coming back to Train folds what was done meanwhile and keeps what was opened by hand; a reload starts folded", async () => {
    const user = userEvent.setup();
    store.data = { ...base(), sessions: [allLogged(planned(), ["p2"])] };
    renderTrain();
    await user.click(folded("Hang"));
    await user.click(check(/^Pull-up set 2: /));
    leaveAndReturn();
    expect(rows("Hang")).not.toBeNull();
    expect(folded("Pull-up")).toBeTruthy();
    expect(folded("Curl")).toBeTruthy();
    // A reload: the page's memory is gone with it.
    reload();
    forgetFolds();
    renderTrain();
    expect(rows("Hang")).toBeNull();
    expect(folded("Hang")).toBeTruthy();
  });

  it("another day is another day: what was opened by hand here isn't open there, same block or not", async () => {
    const user = userEvent.setup();
    const lastMonday = "2026-11-09";
    // Two days whose main-lift blocks have the very same id.
    const sameIds = (s: Session): Session => ({ ...s, blocks: s.blocks.map((b, i) => ({ ...b, id: i === 0 ? "main" : b.id })) });
    store.data = { ...base(), sessions: [sameIds(allLogged(planned())), sameIds(allLogged(planned(lastMonday)))] };
    renderTrain(`/train/${lastMonday}`);
    await user.click(folded("Bench press"));
    await user.click(folded("Hang"));
    expect(rows("Bench press")).not.toBeNull();
    // On to today, in the same screen: it opens folded, whatever is open on the other day.
    for (let i = 0; i < 7; i++) await user.click(screen.getByRole("button", { name: "Next day" }));
    expect(where()).toBe("/train");
    expect(rows("Bench press")).toBeNull();
    expect(folded("Bench press")).toBeTruthy();
    expect(folded("Hang")).toBeTruthy();
    // And back, a day at a time: last Monday's are as they were left.
    for (let i = 0; i < 7; i++) await user.click(screen.getByRole("button", { name: "Previous day" }));
    expect(where()).toBe(`/train/${lastMonday}`);
    expect(rows("Bench press")).not.toBeNull();
    expect(rows("Hang")).not.toBeNull();
    expect(folded("Curl")).toBeTruthy();
  });

  it("a finished session opens as a recap: every done exercise folded, one left open still open", () => {
    store.data = { ...base(), sessions: [{ ...allLogged(planned(), ["p2"]), completedAt: `${TODAY}T18:00:00.000Z` }] };
    renderTrain();
    for (const name of ["Bench press", "Curl", "Hang"]) expect(folded(name)).toBeTruthy();
    expect(rows("Pull-up")).not.toBeNull();
    // On a record the folded rows read a step brighter, as logged rows do.
    expect(folded("Curl").querySelector(".num")!.className).toContain("text-fg-2");
  });

  it("a preview never folds: it shows the plan, whatever the day holds", () => {
    // A session saved (and logged) on a day that is still ahead.
    const ahead = "2026-11-23";
    store.data = { ...base(), sessions: [allLogged(planned(ahead))] };
    renderTrain(`/train/${ahead}`);
    expect(document.querySelector("[data-day-line]")!.textContent).toMatch(/^Preview/);
    expect(screen.queryByRole("button", { name: /all sets logged/ })).toBeNull();
    expect(document.querySelector("#strength [data-folded]")).toBeNull();
    foreground();
    expect(document.querySelector("#strength [data-folded]")).toBeNull();
    expect(document.getElementById("strength")!.textContent).toContain("Bench press");
  });

  it("the dock's Finish doesn't come or go in the moment after a fold by hand — the page's own button coming on screen waits", async () => {
    const user = userEvent.setup();
    watchViewport(false);
    store.data = { ...base(), sessions: [allLogged(planned(), ["h1"])] };
    renderTrain();
    await user.click(check(/^Hang set 1: /));
    expect(finishInDock()).not.toBeNull();
    expect(restPill()).not.toBeNull();
    // Folding the block by hand makes the page shorter: its own Finish button comes on screen.
    await user.click(openToggle("Hang")!);
    scrollPage(true);
    // The dock keeps Finish where it is (the rest pill above it doesn't drop into its place) …
    expect(finishInDock()).not.toBeNull();
    await wait(1000);
    expect(finishInDock()).not.toBeNull();
    // … and steps aside once the moment has passed.
    await waitFor(() => expect(finishInDock()).toBeNull(), { timeout: 3000 });
    // Without a fold, the page's button coming on screen takes it out of the dock at once (as ever).
    scrollPage(false);
    await waitFor(() => expect(finishInDock()).not.toBeNull(), { timeout: 3000 });
    await wait(1200);
    scrollPage(true);
    expect(finishInDock()).toBeNull();
  });
});

describe("finishing strength moves nothing under it", () => {
  const foreground = () => act(() => void document.dispatchEvent(new Event("visibilitychange")));
  const addTo = (sub: string) => screen.queryByRole("button", { name: `Add exercise to ${sub}` });
  const core = () => document.querySelector('[data-subsection="core"]');

  it("+ Exercise, Reorder and the empty Core stay until the day's next fold moment — then go; reopened, they come back at the next one", async () => {
    const user = userEvent.setup();
    watchViewport(true);
    store.data = { ...base(), sessions: [allLogged(planned())] };
    renderTrain();
    expect(addTo("Accessories")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Reorder workout" })).toBeTruthy();
    expect(core()).not.toBeNull();
    await user.click(screen.getByRole("button", { name: "Finish strength" }));
    expect(today().completedAt).not.toBeNull();
    expect(await screen.findByRole("heading", { name: "Strength complete" })).toBeTruthy();
    // Finished on the page: nothing under the Finish area goes from under the thumb.
    expect(addTo("Accessories")).not.toBeNull();
    expect(addTo("Core")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Reorder workout" })).toBeTruthy();
    expect(core()).not.toBeNull();
    // Back in the foreground (a fold moment): the record it is.
    foreground();
    expect(addTo("Accessories")).toBeNull();
    expect(screen.queryByRole("button", { name: "Reorder workout" })).toBeNull();
    expect(core()).toBeNull();
    // The record's recap: its own row, the next section at the section rhythm.
    const recap = () => document.querySelector<HTMLElement>("[data-recap]")!;
    expect(recap().className).not.toContain("mb-7");
    // Reopened: the record's layout stays until the next moment (what came back would push Finish down
    // under the thumb); "+ Exercise" waits under Finish, where it moves nothing above it.
    await user.click(screen.getByRole("button", { name: "Reopen" }));
    expect(today().completedAt).toBeNull();
    expect(core()).toBeNull();
    expect(screen.queryByRole("button", { name: "Reorder workout" })).toBeNull();
    expect(addTo("Core")).toBeNull();
    expect(addTo("Accessories")!.closest("[data-reopened-add]")).not.toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("button", { name: "Finish strength" })));
    // Finished again before that moment: the recap takes the room Finish took, "+ Exercise" stays — nothing moves.
    await user.click(screen.getByRole("button", { name: "Finish strength" }));
    expect(await screen.findByRole("heading", { name: "Strength complete" })).toBeTruthy();
    expect(recap().className).toContain("mb-7");
    expect(addTo("Accessories")!.closest("[data-reopened-add]")).not.toBeNull();
    // The next moment: the record again, compact, nothing under it.
    foreground();
    expect(recap().className).not.toContain("mb-7");
    expect(addTo("Accessories")).toBeNull();
    // Reopened, and the moment after: today's work again — every control in its place.
    await user.click(screen.getByRole("button", { name: "Reopen" }));
    foreground();
    expect(addTo("Accessories")!.closest("[data-reopened-add]")).toBeNull();
    expect(addTo("Core")).not.toBeNull();
    expect(core()).not.toBeNull();
    expect(screen.getByRole("button", { name: "Reorder workout" })).toBeTruthy();
  });

  it("a day opened finished reads as a record from the start, and so does a past day, finished or not", () => {
    store.data = { ...base(), sessions: [{ ...allLogged(planned()), completedAt: `${TODAY}T18:00:00.000Z` }] };
    renderTrain();
    expect(addTo("Accessories")).toBeNull();
    expect(core()).toBeNull();
    reload();
    const lastMonday = "2026-11-09";
    store.data = { ...base(), sessions: [planned(lastMonday)] };
    renderTrain(`/train/${lastMonday}`);
    expect(addTo("Accessories")).toBeNull();
    expect(core()).toBeNull();
  });
});
