/**
 * Today: one place to edit each thing (SPEC §3, DESIGN A.7). Metcon and Zone 2 are logged on Train
 * only: their checklist rows — like the Lift row — are links to the day's section there, showing
 * its state and summary, and neither editor is ever rendered on Today. Rehab gets a quiet row of
 * its own under the checklist, linking to its section, that is no part of closing the day.
 */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { addDays, dateRange } from "../../shared/dates";
import { defaultSettings } from "../../shared/defaults";
import { emptyDayLog } from "../../shared/empty";
import { dayChecklist, streaks, type AppData } from "../../shared/gamify";
import { buildModel } from "../../shared/insights";
import type { DayLog, RehabProgram, Session, SetEntry } from "../../shared/schemas";
import { TodayScreen } from "./Today";

const TODAY = "2026-11-03"; // a Tuesday: metcon, Zone 2 and lifting planned
const store = vi.hoisted(() => ({ data: null as unknown as AppData, editors: [] as string[] }));
vi.mock("../lib/store", () => ({
  useData: () => ({ data: store.data, today: TODAY, model: buildModel(store.data, TODAY), streak: streaks(store.data, TODAY) }),
  useSaveDay: () => vi.fn(),
  usePendingDates: () => new Set<string>(),
  useSavedPulse: () => 0,
  useSyncInfo: () => ({ pending: 0, online: true }),
  useEditExercise: () => vi.fn(),
  useMarkSeen: () => vi.fn(),
}));
vi.mock("../components/Toast", () => ({ useToast: () => ({ show: vi.fn(() => 1), dismiss: vi.fn() }) }));
// The Metcon and Zone 2 editors are Train's sections' bodies: on Today, neither may ever render.
vi.mock("../components/sections/MetconBody", () => ({
  MetconBody: () => {
    store.editors.push("metcon");
    return null;
  },
}));
vi.mock("../components/sections/Zone2Body", () => ({
  Zone2Body: () => {
    store.editors.push("zone2");
    return null;
  },
}));

const MWTF = [false, true, true, true, false, true, false]; // Mon Tue Wed Fri
const KNEE: RehabProgram = { id: "knee", name: "Knee rehab", start: "2026-10-19", weeks: 6, days: MWTF, carry: "last" };
const settings = {
  ...defaultSettings({ bench: 1, deadlift: 2, backSquat: 3, frontSquat: 4, strictPress: 5 }, "2026-10-01"),
  onboarded: true,
};
const withKnee = { ...settings, rehab: { programs: [KNEE] } };

const set = (id: string, done: boolean): SetEntry => ({
  id,
  targetReps: 10,
  targetWeight: null,
  reps: done ? 10 : null,
  weight: null,
  done,
  amrap: false,
  appliedProgressionLb: null,
});
/** A session of `date` holding only Knee rehab: two exercises (`sets`: which of their sets are logged). */
const rehabOnly = (date: string, sets: [boolean, boolean, boolean], skipped = false): Session => ({
  date,
  label: "Pull",
  cycle: null,
  week: null,
  deload: false,
  primaryMaxLb: null,
  notes: "",
  planSig: null,
  completedAt: null,
  blocks: [
    {
      id: `k-${date}`,
      kind: "rehab",
      rehab: "knee",
      exercises: [
        {
          exerciseId: 40,
          measure: "reps",
          sets: [set(`${date}-1`, sets[0]), set(`${date}-2`, sets[1])],
          ...(skipped && { skipped: true }),
        },
        { exerciseId: 41, measure: "reps", sets: [set(`${date}-3`, sets[2])], ...(skipped && { skipped: true }) },
      ],
    },
  ],
});

const data = (patch: Partial<AppData> = {}, today: Partial<DayLog> = {}): AppData =>
  ({
    settings,
    days: dateRange(addDays(TODAY, -21), TODAY).map((date): DayLog => ({
      ...emptyDayLog(date),
      ...(date === TODAY ? today : { weightLb: 200, calories: 2800, proteinG: 180, carbsG: 300, fatG: 90, steps: 9000 }),
    })),
    exercises: [
      { id: 40, name: "Spanish squat", category: "accessory", tracksMax: false, measure: "reps", weighted: false, archived: false },
      { id: 41, name: "Step-down", category: "accessory", tracksMax: false, measure: "reps", weighted: false, archived: false },
    ],
    maxEntries: [],
    sessions: [],
    seenAchievements: [],
    ...patch,
  }) as AppData;

function renderDay(d: AppData, path = "/") {
  store.data = d;
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/" element={<TodayScreen />} />
        <Route path="/day/:date" element={<TodayScreen />} />
      </Routes>
    </MemoryRouter>,
  );
}
const checklist = () => within(screen.getByRole("heading", { name: /Close the day|The day/ }).closest("section")!);
const rowLink = (name: string) => checklist().getByRole("link", { name: new RegExp(`^${name}`) });
/** What a row says to a screen reader, as text: its text without what is hidden from assistive tech (the visible label, said with its state). */
const said = (el: Element) => {
  const copy = el.cloneNode(true) as Element;
  for (const hidden of copy.querySelectorAll('[aria-hidden="true"]')) hidden.remove();
  return copy.textContent;
};
const rehabRows = () => [...document.querySelectorAll<HTMLAnchorElement>("[data-rehab-row]")];
const leftToClose = () => document.querySelector("[data-day-sub]")!.textContent!.match(/^(\d+) left/)?.[1] ?? "closed";

beforeEach(() => {
  store.editors.length = 0;
});

describe("Today's Metcon, Zone 2 and Lift rows", () => {
  it("are links into the day's Train sections — and no Metcon or Zone 2 editor renders on Today, whatever is opened", () => {
    renderDay(data({}, { metconDone: true, metconBenchmark: "Fran", metconScore: "4:12", zone2Minutes: 25, zone2Kcal: 320 }));
    expect(rowLink("Metcon").getAttribute("href")).toBe("/train#metcon");
    expect(rowLink("Zone 2").getAttribute("href")).toBe("/train#zone2");
    expect(rowLink("Lift").getAttribute("href")).toBe("/train#strength");
    // Their state and summary, as before.
    expect(said(rowLink("Metcon"))).toBe("Metcon, done4:12Fran");
    expect(said(rowLink("Zone 2"))).toBe("Zone 2, not doneCycling · 320 kcal");
    // No check of their own on Today: Train's is the one.
    expect(screen.queryByRole("button", { name: "Metcon complete" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Zone 2 complete" })).toBeNull();
    // Every row there is to open, opened: still no editor of theirs.
    for (const button of checklist()
      .getAllByRole("button")
      .filter((b) => b.hasAttribute("aria-expanded")))
      fireEvent.click(button);
    expect(store.editors).toEqual([]);
    expect(screen.queryByRole("textbox", { name: "Metcon notes" })).toBeNull();
    expect(screen.queryByRole("textbox", { name: "Zone 2 minutes" })).toBeNull();
    expect(screen.queryByRole("combobox", { name: "Machine" })).toBeNull();
    // The editors that stay on Today still open.
    expect(screen.getByRole("textbox", { name: "Morning weight" })).toBeTruthy();
    // (Every editor opened: half a second alone, many times that on a loaded machine — the default 5 s isn't enough there.)
  }, 20_000);

  it("marked Not today on Train: the row says so, as Train does, and stays open — a skip closes nothing", () => {
    const { unmount } = renderDay(data());
    const before = leftToClose();
    unmount();
    renderDay(data({}, { metconSkipped: true, zone2Skipped: true }));
    expect(said(rowLink("Metcon"))).toBe("Metcon, not today");
    expect(rowLink("Metcon").textContent).toContain("Not today");
    expect(said(rowLink("Zone 2"))).toBe("Zone 2, not today");
    expect(rowLink("Zone 2").textContent).toContain("Not today");
    // Still counted in "N left": the day doesn't close on a skip.
    expect(leftToClose()).toBe(before);
    cleanup();
    // Something logged after all (data wins): what was logged, not the skip.
    renderDay(data({}, { zone2Skipped: true, zone2Minutes: 20 }));
    expect(said(rowLink("Zone 2"))).toBe("Zone 2, not doneCycling");
  });

  it("on a past day lead to that day's Train", () => {
    renderDay(data(), "/day/2026-11-02");
    expect(rowLink("Metcon").getAttribute("href")).toBe("/train/2026-11-02#metcon");
    expect(rowLink("Zone 2").getAttribute("href")).toBe("/train/2026-11-02#zone2");
    expect(rowLink("Lift").getAttribute("href")).toBe("/train/2026-11-02#strength");
  });
});

describe("Today's rehab row", () => {
  it("none without a rehab block on the day", () => {
    renderDay(data());
    expect(rehabRows()).toHaveLength(0);
    renderDay(
      data({ settings: { ...withKnee, rehab: { programs: [{ ...KNEE, days: [true, false, false, false, false, false, false] }] } } }),
    );
    expect(rehabRows()).toHaveLength(0);
  });

  it("a block planned today: its name, week and sets, a link to its section — outside the checklist, which it never closes", () => {
    const without = renderDay(data());
    const before = { items: dayChecklist(TODAY, store.data).length, left: leftToClose() };
    without.unmount();

    const { unmount } = renderDay(data({ settings: withKnee, sessions: [rehabOnly(TODAY, [true, false, false])] }));
    const [row] = rehabRows();
    expect(row!.getAttribute("href")).toBe("/train#rehab-knee");
    expect(row!.textContent).toMatch(/^Rehab Knee · Week 3 1\/3 sets/);
    expect(within(row!).getByText("1/3 sets")).toBeTruthy();
    expect(row!.textContent).toContain("Not part of closing the day");
    // Not a checklist row: the checklist, its count and the ring are what they were.
    expect(dayChecklist(TODAY, store.data)).toHaveLength(before.items);
    expect(leftToClose()).toBe(before.left);
    unmount();

    // Done: says so — and still closes nothing.
    renderDay(data({ settings: withKnee, sessions: [rehabOnly(TODAY, [true, true, true])] }));
    expect(within(rehabRows()[0]!).getByText("Done")).toBeTruthy();
    expect(leftToClose()).toBe(before.left);
  });

  it("Not today, Not set up (nothing to start from yet), and a past day's not done", () => {
    const a = renderDay(data({ settings: withKnee, sessions: [rehabOnly(TODAY, [false, false, false], true)] }));
    expect(within(rehabRows()[0]!).getByText("Not today")).toBeTruthy();
    a.unmount();
    const b = renderDay(data({ settings: withKnee }));
    expect(within(rehabRows()[0]!).getByText("Not set up")).toBeTruthy();
    b.unmount();
    // A past day: partly logged reads as it is; nothing logged (its draft from Friday's session), not done.
    const c = renderDay(data({ settings: withKnee, sessions: [rehabOnly("2026-11-02", [true, false, false])] }), "/day/2026-11-02");
    expect(rehabRows()[0]!.getAttribute("href")).toBe("/train/2026-11-02#rehab-knee");
    expect(within(rehabRows()[0]!).getByText("1/3 sets")).toBeTruthy();
    c.unmount();
    renderDay(data({ settings: withKnee, sessions: [rehabOnly("2026-10-30", [true, true, true])] }), "/day/2026-11-02");
    expect(within(rehabRows()[0]!).getByText("0/3 sets · not done")).toBeTruthy();
  });

  it("two blocks: a row each, each linking to its own block's section by its id — whatever their order — said once to be outside closing the day", () => {
    const HIP: RehabProgram = { ...KNEE, id: "hip", name: "Hip rehab", start: "2026-10-26" };
    for (const programs of [
      [KNEE, HIP],
      [HIP, KNEE],
    ]) {
      const { unmount } = renderDay(data({ settings: { ...settings, rehab: { programs } } }));
      const rows = rehabRows();
      expect(rows.map((r) => [r.dataset.rehabRow, r.getAttribute("href")])).toEqual([
        ["knee", "/train#rehab-knee"],
        ["hip", "/train#rehab-hip"],
      ]);
      expect(rows.map((r) => r.textContent!.split(",")[0])).toEqual(["Rehab Knee · Week 3 Not set up", "Rehab Hip · Week 2 Not set up"]);
      // Once, on the first: not on every row.
      expect(rows.map((r) => r.textContent!.includes("Not part of closing the day"))).toEqual([true, false]);
      unmount();
    }
  });

  it("the name beside the REHAB label: without its own word \"rehab\" (display only), and the week always there", () => {
    const named = (name: string) => {
      const { unmount } = renderDay(data({ settings: { ...settings, rehab: { programs: [{ ...KNEE, name }] } } }));
      const text = rehabRows()[0]!.textContent!.split(" Not set up")[0];
      unmount();
      return text;
    };
    expect(named("Knee rehab")).toBe("Rehab Knee · Week 3");
    expect(named("Rehab: shoulder")).toBe("Rehab shoulder · Week 3");
    expect(named("REHAB")).toBe("Rehab Week 3");
    expect(named("Prehab knee")).toBe("Rehab Prehab knee · Week 3");
    // The name gives way on a narrow phone, the week never does.
    renderDay(data({ settings: withKnee }));
    const name = within(rehabRows()[0]!).getByText("Knee");
    expect(name.className).toContain("truncate");
    const week = within(rehabRows()[0]!).getByText("Week 3", { exact: false });
    expect(week.className).toContain("shrink-0");
    expect(week.className).not.toContain("truncate");
  });

  it("whether a row is there holds while a field is typed in (one arriving from a sync would move the journal)", async () => {
    store.data = data();
    const ui = () => (
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route path="/" element={<TodayScreen />} />
        </Routes>
      </MemoryRouter>
    );
    const { rerender } = render(ui());
    expect(rehabRows()).toHaveLength(0);
    const journal = screen.getByRole("textbox", { name: "Journal" });
    act(() => journal.focus());
    // A rehab block arrives (another device) while the journal is typed in: no row yet.
    store.data = data({ settings: withKnee });
    rerender(ui());
    expect(rehabRows()).toHaveLength(0);
    // Left: it shows.
    act(() => journal.blur());
    await waitFor(() => expect(rehabRows()).toHaveLength(1));
  });
});
