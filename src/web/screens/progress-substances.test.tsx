/**
 * Progress › Fuel ends with "Also today" (SPEC §4.7): the substance streaks follow the shared chart
 * range, and are only on Fuel — not on Week, Body or Activity.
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
// 120 days of weights and calories; coffee every day but Sundays, alcohol none except every tenth day.
store.data = {
  settings,
  days: dateRange(addDays(TODAY, -119), addDays(TODAY, -1)).map((date, i) => ({
    ...emptyDayLog(date),
    weightLb: 200,
    calories: 2800,
    caffeine: i % 7 !== 3,
    alcohol: i % 10 === 9,
  })),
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
const section = () => screen.getByRole("heading", { name: "Also today" }).closest("section")!;
const strip = (k: string) => section().querySelectorAll(`[data-substance="${k}"] [data-strip] > div`);

describe("Progress › Fuel: Also today", () => {
  it("comes after the energy balance and follows the chart range", () => {
    show("/progress?view=fuel");
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Energy balance", "Also today"]);
    expect(strip("alcohol")).toHaveLength(30);
    expect(within(section()).getByText("Last 30 days, each cell a day")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "90 days" }));
    expect(strip("alcohol")).toHaveLength(14);
    expect(within(section()).getByText("Last 90 days, each cell a week")).toBeTruthy();

    // All: from the first logged day (Jul 7), still by week.
    fireEvent.click(screen.getByRole("button", { name: "All time" }));
    expect(within(section()).getByText("Since Jul 7, each cell a week")).toBeTruthy();
    // The streaks are over all the data, whatever the range.
    expect(section().querySelector('[data-substance="alcohol"] [data-current]')!.textContent).toBe("9 days none");
  });

  it("is on Fuel only", () => {
    for (const view of ["", "?view=body", "?view=activity", "?view=strength"]) {
      const { unmount } = show(`/progress${view}`);
      expect(screen.queryByRole("heading", { name: "Also today" })).toBeNull();
      unmount();
    }
  });
});
