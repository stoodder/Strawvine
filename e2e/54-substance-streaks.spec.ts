/**
 * Progress › Fuel ends with "Also today" (SPEC §3.4, §4.7): per substance, the days recorded none
 * since the last had (a day not recorded neither counts nor breaks the run; an unrecorded today
 * leaves it as of the last recorded day), the longest run, and a strip of the shared chart range —
 * a cell a day on 30 days, a week on 90. Neutral: a 0 is plain text, never in the warn colour. A
 * substance never recorded is one quiet line. Recording today in Nutrition's chips moves the count.
 *
 * With E2E_SHOTS_DIR set, the last group saves screenshots at 390×844 and 320×568 (deviceScaleFactor
 * 2), in normal and high contrast: Fuel scrolled to the section, at 30 and 90 days.
 */
import type { Page } from "@playwright/test";
import { addDays } from "../src/shared/dates";
import { APP_HEADERS, expect, expectSynced, MONDAY, MONDAY_ISO, onboardedOn, pageOverflow, seedHistory, serverData, test } from "./helpers";

async function call(page: Page, method: string, path: string, data?: unknown) {
  const res = await page.request.fetch(path, {
    method,
    headers: { "cache-control": "no-cache", ...APP_HEADERS },
    ...(data !== undefined ? { data } : {}),
  });
  expect(res.ok(), `${method} ${path} → ${res.status()}`).toBe(true);
  return res.status() === 204 ? null : res.json();
}

/**
 * The 29 days before Monday Oct 26 (Sep 27 – Oct 25), `i` days back, over the seeded history's own flags:
 * - alcohol: none, but had 12 and 7 days back and not recorded 3 and 4 days back — 4 days none since the last had,
 *   the longest run 17;
 * - caffeine: had, but none every seventh day — and had today, so 0;
 * - THC: none the last 10 days only;
 * - nicotine: never recorded.
 */
async function seedSubstances(page: Page) {
  await seedHistory(page);
  for (let i = 29; i >= 1; i--)
    await call(page, "PUT", `/api/days/${addDays(MONDAY_ISO, -i)}`, {
      alcohol: i === 12 || i === 7 ? true : i === 3 || i === 4 ? null : false,
      caffeine: i % 7 !== 0,
      thc: i <= 10 ? false : null,
      nicotine: null,
    });
  await call(page, "PUT", `/api/days/${MONDAY_ISO}`, { caffeine: true });
}

const section = (page: Page) => page.locator("section").filter({ has: page.getByRole("heading", { name: "Also today", exact: true }) });
const row = (page: Page, key: string) => section(page).locator(`[data-substance="${key}"]`);
const cells = (page: Page, key: string) => row(page, key).locator("[data-strip] > div");

test("Fuel's Also today: days none since the last had, the longest run and the range's strip", async ({ page }) => {
  await onboardedOn(page, MONDAY);
  await seedSubstances(page);
  await page.goto("/progress?view=fuel");

  // After the energy balance, one row per substance in the chips' order.
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(["Energy balance", "Also today"]);
  await expect(section(page).locator("[data-substance]")).toHaveCount(4);
  expect(
    await section(page)
      .locator("[data-substance]")
      .evaluateAll((rows) => rows.map((r) => (r as HTMLElement).dataset.substance)),
  ).toEqual(["alcohol", "nicotine", "thc", "caffeine"]);

  // Alcohol: today and two days aren't recorded — neither counted nor breaking the run.
  const alcohol = row(page, "alcohol");
  await expect(alcohol.locator("[data-current]")).toHaveText("4 days none");
  await expect(alcohol).toContainText("Longest 17");
  await expect(alcohol).toContainText("25 none · 2 had");
  await expect(alcohol.locator(".sr-only")).toHaveText("Alcohol: 4 days none, longest 17. Last 30 days: 25 none, 2 had, 3 not recorded.");
  await expect(cells(page, "alcohol")).toHaveCount(30);
  // The strip's last four days: Oct 23 and today not recorded (bare), Oct 24 and 25 none.
  const last = await cells(page, "alcohol").evaluateAll((cs) =>
    cs.slice(-4).map((c) => [(c as HTMLElement).dataset.none, (c as HTMLElement).dataset.had]),
  );
  expect(last).toEqual([
    ["0", "0"],
    ["1", "0"],
    ["1", "0"],
    ["0", "0"],
  ]);

  // Caffeine: had today, so 0 — in the same neutral colour as any other count.
  const caffeine = row(page, "caffeine");
  await expect(caffeine.locator("[data-current]")).toHaveText("0 days none");
  const colour = (key: string) =>
    row(page, key)
      .locator("[data-current] .num")
      .evaluate((n) => getComputedStyle(n).color);
  expect(await colour("caffeine")).toBe(await colour("alcohol"));
  await expect(caffeine).toContainText("4 none · 26 had");

  // THC: recorded yesterday, today not yet — the count is as of yesterday, with no "last recorded".
  await expect(row(page, "thc").locator("[data-current]")).toHaveText("10 days none");
  await expect(row(page, "thc")).not.toContainText("last recorded");
  // Nicotine: never recorded.
  await expect(row(page, "nicotine")).toHaveText("Nicotine: not recorded yet.NicotineNot recorded yet");
  await expect(row(page, "nicotine").locator("[data-strip]")).toHaveCount(0);

  // Nothing celebrates or is gold here.
  expect(await section(page).evaluate((s) => s.innerHTML)).not.toMatch(/gold/);

  // 90 days: a cell a week (Mon Jul 27 … Mon Oct 26 is 14 weeks, the first one cut to Jul 29 – Aug 2).
  await page.getByRole("button", { name: "90 days" }).click();
  await expect(cells(page, "alcohol")).toHaveCount(14);
  await expect(section(page)).toContainText("Last 90 days, each cell a week");
  await expect(alcohol.locator(".sr-only")).toHaveText("Alcohol: 4 days none, longest 17. Last 90 days: 25 none, 2 had, 63 not recorded.");
  expect(await pageOverflow(page)).toBeNull();

  // Today's chips feed it: Alcohol recorded none today makes 5.
  await page.goto("/");
  await page.getByRole("button", { name: /^Nutrition/ }).click();
  await page.getByRole("group", { name: "Also today" }).getByRole("button", { name: "Alcohol", exact: true }).click();
  await expectSynced(page);
  expect((await serverData(page)).days.find((d) => d.date === MONDAY_ISO)).toMatchObject({ alcohol: false, caffeine: true });
  await page.goto("/progress?view=fuel");
  await expect(row(page, "alcohol").locator("[data-current]")).toHaveText("5 days none");
});

test("nothing on Fuel before a substance is recorded", async ({ page }) => {
  await onboardedOn(page, MONDAY);
  await page.goto("/progress?view=fuel");
  await expect(page.getByRole("heading", { name: "Energy balance", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Also today", exact: true })).toHaveCount(0);
});

const SHOTS = process.env.E2E_SHOTS_DIR;

for (const [width, height] of [
  [390, 844],
  [320, 568],
] as const) {
  for (const contrast of ["normal", "high"] as const) {
    test.describe(`screenshots at ${width}, ${contrast} contrast`, () => {
      test.skip(!SHOTS, "E2E_SHOTS_DIR not set");
      test.use({ viewport: { width, height }, deviceScaleFactor: 2 });

      test("Fuel's Also today at 30 and 90 days", async ({ page }) => {
        await onboardedOn(page, MONDAY);
        await seedSubstances(page);
        if (contrast === "high") {
          const { settings } = await serverData(page);
          await call(page, "PUT", "/api/settings", { ...settings, display: { ...settings.display, highContrast: true } });
        }
        await page.goto("/progress?view=fuel");
        await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 15_000 });
        if (contrast === "high") await expect(page.locator("html")).toHaveAttribute("data-contrast", "high");
        await expect(row(page, "alcohol").locator("[data-current]")).toHaveText("4 days none");
        expect(await pageOverflow(page)).toBeNull();
        await page.waitForTimeout(800);
        const shot = (name: string) =>
          page.screenshot({ path: `${SHOTS}/subst-${name}-${width}-${contrast}.png`, fullPage: false, animations: "disabled" });
        await section(page).evaluate((s) => s.scrollIntoView({ block: "start" }));
        await shot("30d");
        await page.getByRole("button", { name: "90 days" }).click();
        await expect(cells(page, "alcohol")).toHaveCount(14);
        await section(page).evaluate((s) => s.scrollIntoView({ block: "start" }));
        await shot("90d");
        await page.screenshot({ path: `${SHOTS}/subst-fuel-full-${width}-${contrast}.png`, fullPage: true, animations: "disabled" });
      });
    });
  }
}
