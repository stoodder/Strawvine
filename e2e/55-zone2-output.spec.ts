/**
 * Progress › Activity charts Zone 2 output under the steps (SPEC §3.5, Output over time): the machine's kcal per
 * minute, a dot per session with the trend drawn over them, over the shared chart range. Sessions without both a
 * reading and minutes are left out and counted in the caption. Readings on different machines are never mixed: with
 * more than one machine in the range a filter picks one (the most sessions first); it is view state for the session,
 * never written anywhere. With no reading in the range, one quiet line says how to get one. Fits a 320 px phone.
 */
import type { Page } from "@playwright/test";
import { expect, MONDAY, onboardedOn, pageOverflow, test } from "./helpers";

const zone2 = (page: Page) => page.locator("section").filter({ has: page.getByRole("heading", { name: "Zone 2 output", exact: true }) });
const chart = (page: Page) => zone2(page).getByRole("img");
const filter = (page: Page) => zone2(page).getByRole("group", { name: "Machine" });
const caption = (page: Page) => zone2(page).locator("[data-zone2-caption]");
const stat = (page: Page, label: string) => zone2(page).getByText(label, { exact: true }).locator("xpath=..");
/** Days are put one at a time through the API, as a phone that logged them before. */
const put = async (page: Page, date: string, body: Record<string, unknown>) =>
  expect((await page.request.put(`/api/days/${date}`, { data: body })).ok(), date).toBe(true);

test("Zone 2 output: empty until a reading, then a dot per session under the trend, one machine at a time", async ({ page }) => {
  await onboardedOn(page, MONDAY);
  await page.setViewportSize({ width: 320, height: 568 });

  // Nothing with a reading yet (a session with minutes only): the one line, and no chart.
  await put(page, "2026-10-20", { zone2Done: true, zone2Minutes: 30, zone2Machine: "row" });
  await page.goto("/progress?view=activity");
  await expect(zone2(page).getByText("Log the machine’s kcal with Zone 2 on Train to see output over time.")).toBeVisible();
  await expect(chart(page)).toHaveCount(0);
  await expect(filter(page)).toHaveCount(0);

  // Four sessions on the row (one of them, Oct 20, still without a reading), two on the bike (one before machines).
  await put(page, "2026-10-06", { zone2Done: true, zone2Minutes: 30, zone2Kcal: 300, zone2Machine: "row" });
  await put(page, "2026-10-13", { zone2Done: true, zone2Minutes: 40, zone2Kcal: 420, zone2Machine: "Rowing" });
  await put(page, "2026-10-22", { zone2Done: true, zone2Minutes: 30, zone2Kcal: 330, zone2Machine: "row" });
  await put(page, "2026-10-08", { zone2Done: true, zone2Minutes: 30, zone2Kcal: 240, zone2Machine: "bike" });
  await put(page, "2026-10-15", { zone2Done: true, zone2Minutes: 45, zone2Kcal: 405, zone2Machine: "bike" });
  await page.reload();

  // The row has the most sessions: shown first. Its kcal per minute: 10.0, 10.5, 11.0.
  await expect(filter(page).getByRole("button")).toHaveText(["Row", "Bike"]);
  await expect(filter(page).getByRole("button", { name: "Row" })).toHaveAttribute("aria-pressed", "true");
  await expect(chart(page)).toHaveAttribute(
    "aria-label",
    /^Zone 2 output, Rowing, kcal per minute, Sep 27 to Oct 26\. Session 10\.0 to 11\.0\./,
  );
  await expect(stat(page, "Minutes")).toHaveText("Minutes1003 sessions");
  await expect(caption(page)).toContainText("1 session without both kcal and minutes isn’t charted.");
  // The trend is drawn over the dots.
  const strokes = await chart(page)
    .locator("path")
    .evaluateAll((ps) => ps.map((p) => p.getAttribute("stroke")));
  expect(strokes.lastIndexOf("var(--color-accent)")).toBeGreaterThan(strokes.lastIndexOf("var(--color-fg-2)"));
  expect(await pageOverflow(page)).toBeNull();

  // The bike: its own sessions only (8.0, 9.0), and nothing is written for the choice.
  const writes: string[] = [];
  page.on("request", (r) => void (r.method() !== "GET" && r.url().includes("/api/") && writes.push(`${r.method()} ${r.url()}`)));
  await filter(page).getByRole("button", { name: "Bike" }).click();
  await expect(filter(page).getByRole("button", { name: "Bike" })).toHaveAttribute("aria-pressed", "true");
  await expect(chart(page)).toHaveAttribute("aria-label", /^Zone 2 output, Cycling, .*Session 8\.0 to 9\.0\. Trend 8\.0 to 8\.5\./);
  await expect(stat(page, "Minutes")).toHaveText("Minutes752 sessions");
  await expect(caption(page)).not.toContainText("charted");

  // Remembered for the session: away to Today and back by the tab bar, still the bike.
  await page.getByRole("link", { name: "Today" }).click();
  await page.getByRole("link", { name: "Progress" }).click();
  await expect(page.getByRole("tab", { name: "Activity" })).toHaveAttribute("aria-selected", "true");
  await expect(filter(page).getByRole("button", { name: "Bike" })).toHaveAttribute("aria-pressed", "true");
  expect(writes).toEqual([]);

  // The bike's readings cleared: one machine with output in the range, so no filter and its name in the caption. What
  // isn't charted is counted for the machine shown (the bike's sessions were never on the row's chart).
  await put(page, "2026-10-08", { zone2Kcal: null });
  await put(page, "2026-10-15", { zone2Kcal: null });
  await page.reload();
  await expect(filter(page)).toHaveCount(0);
  await expect(caption(page)).toHaveText(/^Rowing · /);
  await expect(caption(page)).toContainText("1 session without both kcal and minutes isn’t charted.");
  await expect(stat(page, "Minutes")).toHaveText("Minutes1003 sessions");
  expect(await pageOverflow(page)).toBeNull();
});
