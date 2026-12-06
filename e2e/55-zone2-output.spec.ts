/**
 * Progress › Activity charts Zone 2 output under the steps (SPEC §3.5, Output over time): the machine's kcal per
 * minute, a dot per session with the trend drawn over them, over the shared chart range. Sessions without both a
 * reading and minutes, or outside the plausible band (a typo), are left out and counted in the caption. Readings on
 * different machines are never mixed: the machine sits in the heading's row — small pills in a stable order with more
 * than one in the range (the most sessions first shown), its name with one — so switching machines or ranges moves
 * nothing under it. The choice is view state for the session, never written anywhere. Fits a 320 px phone.
 */
import type { Page } from "@playwright/test";
import { expect, MONDAY, onboardedOn, pageOverflow, test } from "./helpers";

const zone2 = (page: Page) => page.locator("section").filter({ has: page.getByRole("heading", { name: "Zone 2 output", exact: true }) });
const heading = (page: Page) => zone2(page).getByRole("heading", { name: "Zone 2 output", exact: true });
const chart = (page: Page) => zone2(page).getByRole("img");
const filter = (page: Page) => zone2(page).getByRole("group", { name: "Machine" });
const caption = (page: Page) => zone2(page).locator("[data-zone2-caption]");
const summary = (page: Page) => zone2(page).locator("[data-zone2-summary]");
/** How far the chart sits under the section's heading: what must not move as the machine or the range changes. */
const chartOffset = (page: Page) =>
  zone2(page).evaluate(
    (s) => s.querySelector("[role=img]")!.getBoundingClientRect().top - s.querySelector("h2")!.getBoundingClientRect().top,
  );
/** Days are put one at a time through the API, as a phone that logged them before. */
const put = async (page: Page, date: string, body: Record<string, unknown>) =>
  expect((await page.request.put(`/api/days/${date}`, { data: body })).ok(), date).toBe(true);

test("Zone 2 output: empty until a reading, then a dot per session under the trend, one machine at a time", async ({ page }) => {
  await onboardedOn(page, MONDAY);
  await page.setViewportSize({ width: 320, height: 568 });

  // Nothing with a reading yet (a session with minutes only): the chart's own empty line, and why.
  await put(page, "2026-10-20", { zone2Done: true, zone2Minutes: 30, zone2Machine: "row" });
  await page.goto("/progress?view=activity");
  await expect(zone2(page).getByText("Log the machine’s kcal with Zone 2 on Train to see output over time.")).toBeVisible();
  await expect(chart(page)).toHaveCount(0);
  await expect(filter(page)).toHaveCount(0);
  await expect(caption(page)).toHaveText("1 session without both kcal and minutes isn’t charted.");

  // Four sessions on the row (one of them, Oct 20, still without a reading, one a typo: "3" minutes for 30), two on
  // the bike, and one on the elliptical seven weeks back (in 90 days only).
  await put(page, "2026-10-06", { zone2Done: true, zone2Minutes: 30, zone2Kcal: 300, zone2Machine: "row" });
  await put(page, "2026-10-13", { zone2Done: true, zone2Minutes: 40, zone2Kcal: 420, zone2Machine: "Rowing" });
  await put(page, "2026-10-22", { zone2Done: true, zone2Minutes: 30, zone2Kcal: 330, zone2Machine: "row" });
  await put(page, "2026-10-24", { zone2Done: true, zone2Minutes: 3, zone2Kcal: 330, zone2Machine: "row" });
  await put(page, "2026-10-08", { zone2Done: true, zone2Minutes: 30, zone2Kcal: 240, zone2Machine: "bike" });
  await put(page, "2026-10-15", { zone2Done: true, zone2Minutes: 45, zone2Kcal: 405, zone2Machine: "bike" });
  await put(page, "2026-09-07", { zone2Done: true, zone2Minutes: 30, zone2Kcal: 210, zone2Machine: "elliptical" });
  await page.reload();

  // The pills sit in the heading's row, in the common machines' order; the row has the most sessions: shown first.
  // Its kcal per minute: 10.0, 10.5, 11.0 — the 110 kcal/min typo is on neither the dots nor the trend.
  await expect(filter(page).getByRole("button")).toHaveText(["Cycling", "Rowing"]);
  await expect(filter(page).getByRole("button", { name: "Rowing" })).toHaveAttribute("aria-pressed", "true");
  expect(await heading(page).evaluate((h) => h.parentElement!.querySelector("[role=group]") !== null)).toBe(true);
  await expect(chart(page)).toHaveAttribute(
    "aria-label",
    /^Zone 2 output, Rowing, kcal per minute, Sep 27 to Oct 26\. Session 10\.0 to 11\.0\. Trend 10\.0 to 10\.5\./,
  );
  await expect(summary(page)).toHaveText("+0.5 kcal/min since Oct 6 · 100 min · 3 sessions");
  await expect(caption(page)).toHaveText(
    "Kcal per minute as the machine reports it; the trend favours recent sessions. 2 sessions aren’t charted: 1 without both kcal and minutes, 1 under 5 minutes or over 30 kcal/min.",
  );
  // The trend is drawn over the dots.
  const strokes = await chart(page)
    .locator("path")
    .evaluateAll((ps) => ps.map((p) => p.getAttribute("stroke")));
  expect(strokes.lastIndexOf("var(--color-accent)")).toBeGreaterThan(strokes.lastIndexOf("var(--color-fg-2)"));
  expect(await pageOverflow(page)).toBeNull();
  const offset = await chartOffset(page);

  // The bike: its own sessions only (8.0, 9.0), nothing written for the choice, and nothing under the heading moved.
  const writes: string[] = [];
  page.on("request", (r) => void (r.method() !== "GET" && r.url().includes("/api/") && writes.push(`${r.method()} ${r.url()}`)));
  await filter(page).getByRole("button", { name: "Cycling" }).click();
  await expect(filter(page).getByRole("button", { name: "Cycling" })).toHaveAttribute("aria-pressed", "true");
  await expect(chart(page)).toHaveAttribute("aria-label", /^Zone 2 output, Cycling, .*Session 8\.0 to 9\.0\. Trend 8\.0 to 8\.5\./);
  await expect(summary(page)).toHaveText("75 min · 2 sessions");
  await expect(caption(page)).not.toContainText("charted");
  await expect(filter(page).getByRole("button")).toHaveText(["Cycling", "Rowing"]);
  expect(await chartOffset(page)).toBe(offset);

  // A keyboard focus ring on a pill, drawn inside it (the pills scroll in their own box when there are many).
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  const focused = filter(page).getByRole("button", { name: "Cycling" });
  await expect(focused).toBeFocused();
  const ring = await focused.evaluate((b) => ({
    visible: b.matches(":focus-visible"),
    style: getComputedStyle(b).outlineStyle,
    offset: getComputedStyle(b).outlineOffset,
  }));
  expect(ring).toEqual({ visible: true, style: "solid", offset: "-2px" });

  // 90 days adds the elliptical, after the row: a pill more, nothing reordered, nothing under the heading moved.
  await page.getByRole("button", { name: "90 days" }).click();
  await expect(filter(page).getByRole("button")).toHaveText(["Cycling", "Rowing", "Elliptical"]);
  await expect(filter(page).getByRole("button", { name: "Cycling" })).toHaveAttribute("aria-pressed", "true");
  expect(await chartOffset(page)).toBe(offset);
  expect(await pageOverflow(page)).toBeNull();
  await page.getByRole("button", { name: "30 days" }).click();

  // Remembered for the session: away to Today and back by the tab bar, still the bike.
  await page.getByRole("link", { name: "Today" }).click();
  await page.getByRole("link", { name: "Progress" }).click();
  await expect(page.getByRole("tab", { name: "Activity" })).toHaveAttribute("aria-selected", "true");
  await expect(filter(page).getByRole("button", { name: "Cycling" })).toHaveAttribute("aria-pressed", "true");
  expect(writes).toEqual([]);

  // The bike's readings cleared: one machine with output in the range, named in the heading's row, and the chart
  // where it was. What isn't charted is counted for the machine shown (the bike's sessions were never on the row's).
  await put(page, "2026-10-08", { zone2Kcal: null });
  await put(page, "2026-10-15", { zone2Kcal: null });
  await page.reload();
  await expect(filter(page)).toHaveCount(0);
  expect(await heading(page).evaluate((h) => h.parentElement!.textContent)).toBe("Zone 2 outputRowing");
  await expect(caption(page)).toContainText("2 sessions aren’t charted");
  await expect(summary(page)).toHaveText("+0.5 kcal/min since Oct 6 · 100 min · 3 sessions");
  expect(await chartOffset(page)).toBe(offset);
  expect(await pageOverflow(page)).toBeNull();
});

test("Zone 2 output: the trend starts again after a long break, and its line breaks with it", async ({ page }) => {
  await onboardedOn(page, MONDAY);
  for (const [date, kcal] of [
    ["2026-08-10", 270],
    ["2026-08-12", 280],
    ["2026-10-15", 300], // 64 days on
    ["2026-10-17", 310],
  ] as const)
    await put(page, date, { zone2Done: true, zone2Minutes: 30, zone2Kcal: kcal, zone2Machine: "bike" });
  await page.goto("/progress?view=activity");
  await page.getByRole("button", { name: "90 days" }).click();
  const trend = chart(page).locator("path[stroke='var(--color-accent)']").last();
  await expect(trend).toHaveAttribute("d", /^M[^M]+M[^M]+$/);
});
