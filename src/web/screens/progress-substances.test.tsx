/**
 * Progress › Fuel ends with "Days without" (SPEC §4.7): the substance streaks follow the shared chart
 * range — on All from the earliest logged flag when that is before Fuel's start — and are only on
 * Fuel, not on Week, Body or Activity.
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { addDays, dateRange } from "../../shared/dates";
import { defaultSettings } from "../../shared/defaults";
import { emptyDayLog } from "../../shared/empty";
import type { AppData } from "../../shared/gamify";
import { buildModel } from "../../shared/insights";
import { ProgressScreen } from "./Progress";

const TODAY = "2026-11-03";
const store = vi.hoisted(() => ({ data: null as unknown as AppData }));
vi.mock("../lib/store", () => ({
  useData: () => ({ data: store.data, today: TODAY, model: buildModel(store.data, TODAY) }),
  useAddMax: () => vi.fn(),
  useDeleteMax: () => vi.fn(),
  useMarkSeen: () => vi.fn(),
}));
vi.mock("../components/Toast", () => ({ useToast: () => ({ show: vi.fn(() => 1), dismiss: vi.fn() }) }));

const settings = {
  ...defaultSettings({ bench: 1, deadlift: 2, backSquat: 3, frontSquat: 4, strictPress: 5 }, "2026-10-01"),
  onboarded: true,
};
// 120 days of weights and calories; coffee every day but Sundays, alcohol none except every tenth
// day. Before them, 200 days of coffee alone: logged before the scale and the food log were.
store.data = {
  settings,
  days: [
    ...dateRange(addDays(TODAY, -319), addDays(TODAY, -120)).map((date) => ({ ...emptyDayLog(date), caffeine: true })),
    ...dateRange(addDays(TODAY, -119), addDays(TODAY, -1)).map((date, i) => ({
      ...emptyDayLog(date),
      weightLb: 200,
      calories: 2800,
      caffeine: i % 7 !== 3,
      alcohol: i % 10 === 9,
    })),
  ],
  exercises: [],
  maxEntries: [],
  sessions: [],
  seenAchievements: [],
} as AppData;

const show = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <ProgressScreen />
    </MemoryRouter>,
  );
const section = () => screen.getByRole("heading", { name: "Days without" }).closest("section")!;
const strip = (k: string) => section().querySelectorAll(`[data-substance="${k}"] [data-strip] > div`);
const legend = () => section().querySelector("[data-legend]")!.textContent;

describe("Progress › Fuel: Days without", () => {
  it("comes after the energy balance and follows the chart range", () => {
    show("/progress?view=fuel");
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Energy balance", "Days without"]);
    expect(strip("alcohol")).toHaveLength(30);
    expect(within(section()).getByText("Last 30 days")).toBeTruthy();
    expect(legend()).toContain("a cell a day");

    fireEvent.click(screen.getByRole("button", { name: "90 days" }));
    expect(strip("alcohol")).toHaveLength(14);
    expect(within(section()).getByText("Last 90 days")).toBeTruthy();
    expect(legend()).toContain("a cell a week");

    // All: Fuel's charts start at the first weight (Jul 7); the strip at the first coffee logged
    // (Fri Dec 19, 2025): 320 days, still by week, and longer than the 90 days.
    fireEvent.click(screen.getByRole("button", { name: "All time" }));
    expect(within(section()).getByText("Since Dec 19, 2025")).toBeTruthy();
    expect(legend()).toContain("a cell a week");
    expect(strip("caffeine")).toHaveLength(47);
    // The streaks are over all the data, whatever the range.
    expect(section().querySelector('[data-substance="alcohol"] [data-current]')!.textContent).toBe("9 days without");
  });

  it("is on Fuel only", () => {
    for (const view of ["", "?view=body", "?view=activity", "?view=strength"]) {
      const { unmount } = show(`/progress${view}`);
      expect(screen.queryByRole("heading", { name: "Days without" })).toBeNull();
      unmount();
    }
  });
});
