/**
 * Progress › Fuel ends with "Days without" (SPEC §3.4, §4.7): per substance, the days in a row logged
 * without it (a day not logged neither counts nor breaks the run; an unlogged today leaves it as of
 * the last logged day) and the longest run on the name's line, then a strip of the shared chart
 * range — a cell a day on 30 days, a week on 90, and on All from the earliest logged flag. Neutral:
 * a 0 is plain text, never in the warn colour. A substance never logged is one quiet line. Logging
 * today in Nutrition's chips moves the count. At 320 px, with a year of daily caffeine and mixed
 * alcohol: one line of legend, a with never thinner than 3 px, this week's cell never a sliver.
 *
 * With E2E_SHOTS_DIR set, the last group saves screenshots of that year at 390×844 and 320×568
 * (deviceScaleFactor 2), in normal and high contrast: the section at 30, 90 and All.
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
 * The 29 days before Monday Oct 26 (Sep 27 – Oct 25), `i` days back, over the seeded history's own flags
 * (whose weights start Oct 5):
 * - alcohol: none, but had 12 and 7 days back and not logged 3 and 4 days back — 4 days without since the last had,
 *   the longest run 17;
 * - caffeine: had, but none every seventh day — and had today, so 0;
 * - THC: none the last 10 days only;
 * - nicotine: never logged.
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

/**
 * A heavy year (Sep 20, 2025 – Oct 26, 2026, weights only for the seeded history's three weeks):
 * caffeine had daily but a none every 23rd day and two unlogged weeks; alcohol mixed (about one had
 * in seven, some days unlogged; today not yet); THC none for the last 40 days, mixed before, unlogged
 * before 120 days back; nicotine never.
 */
async function seedYear(page: Page) {
  await seedHistory(page);
  for (let i = 401; i >= 0; i--) {
    const h = (i * 2654435761) % 97;
    await call(page, "PUT", `/api/days/${addDays(MONDAY_ISO, -i)}`, {
      caffeine: i % 23 === 11 ? false : i > 200 && i < 215 ? null : true,
      alcohol: i === 0 ? null : h < 14 ? true : h < 22 ? null : false,
      thc: i < 40 ? false : i < 120 ? h < 6 : null,
      nicotine: null,
    });
  }
}

const section = (page: Page) => page.locator("section").filter({ has: page.getByRole("heading", { name: "Days without", exact: true }) });
const row = (page: Page, key: string) => section(page).locator(`[data-substance="${key}"]`);
const cells = (page: Page, key: string) => row(page, key).locator("[data-strip] > div");
const counts = (page: Page, key: string) => row(page, key).locator("[data-current]").locator("xpath=..");

test("Fuel's Days without: the run since the last had, the longest run and the range's strip", async ({ page }) => {
  await onboardedOn(page, MONDAY);
  await seedSubstances(page);
  await page.goto("/progress?view=fuel");

  // After the energy balance, one row per substance in the chips' order.
  await expect(page.getByRole("heading", { level: 2 })).toHaveText(["Energy balance", "Days without"]);
  await expect(section(page)).toContainText("Days in a row without it, counting only logged days.");
  await expect(section(page).locator("[data-substance]")).toHaveCount(4);
  expect(
    await section(page)
      .locator("[data-substance]")
      .evaluateAll((rows) => rows.map((r) => (r as HTMLElement).dataset.substance)),
  ).toEqual(["alcohol", "nicotine", "thc", "caffeine"]);

  // Alcohol: today and two days aren't logged — neither counted nor breaking the run.
  const alcohol = row(page, "alcohol");
  await expect(alcohol.locator("[data-current]")).toHaveText("4 days without");
  await expect(counts(page, "alcohol")).toHaveText("4 days without · longest 17");
  // The range's totals are read out, not shown.
  await expect(alcohol.locator(".sr-only")).toHaveText(
    "4 days without alcohol, longest 17. Last 30 days: 25 without, 2 with, 3 not logged.",
  );
  await expect(alcohol.locator("[aria-hidden]").first()).not.toContainText("25");
  await expect(section(page).locator("[data-legend]")).toHaveText("withoutwithnot loggeda cell a day");
  await expect(section(page)).toContainText("Last 30 days");
  await expect(cells(page, "alcohol")).toHaveCount(30);
  // The strip's last four days: Oct 23 and today not logged (bare), Oct 24 and 25 none.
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
  await expect(counts(page, "caffeine")).toHaveText("0 days without · longest 1");
  const colour = (key: string) =>
    row(page, key)
      .locator("[data-current] .num")
      .evaluate((n) => getComputedStyle(n).color);
  expect(await colour("caffeine")).toBe(await colour("alcohol"));
  await expect(caffeine.locator(".sr-only")).toHaveText(
    "0 days without caffeine, longest 1. Last 30 days: 4 without, 26 with, 0 not logged.",
  );

  // THC: logged yesterday, today not yet — the count is as of yesterday, with no "as of"; the longest is
  // this run, so it isn't repeated.
  await expect(counts(page, "thc")).toHaveText("10 days without");
  // Nicotine: never logged.
  await expect(row(page, "nicotine")).toHaveText("Nicotine: not logged yet.NicotineNot logged yet");
  await expect(row(page, "nicotine").locator("[data-strip]")).toHaveCount(0);

  // Nothing celebrates or is gold here, and the words stay neutral.
  expect(await section(page).evaluate((s) => s.innerHTML)).not.toMatch(/gold/);
  await expect(section(page)).not.toContainText(/clean|sober/i);

  // 90 days: a cell a week (Mon Jul 27 … Mon Oct 26 is 14 weeks, the first one cut to Jul 29 – Aug 2).
  await page.getByRole("button", { name: "90 days" }).click();
  await expect(cells(page, "alcohol")).toHaveCount(14);
  await expect(section(page)).toContainText("Last 90 days");
  await expect(section(page).locator("[data-legend]")).toContainText("a cell a week");
  await expect(alcohol.locator(".sr-only")).toHaveText(
    "4 days without alcohol, longest 17. Last 90 days: 25 without, 2 with, 63 not logged.",
  );
  expect(await pageOverflow(page)).toBeNull();

  // All: Fuel's charts start at the first weight (Oct 5); the strip at the first flag logged (Sep 27).
  await page.getByRole("button", { name: "All time" }).click();
  await expect(section(page)).toContainText("Since Sep 27");
  await expect(cells(page, "alcohol")).toHaveCount(30);

  // Today's chips feed it: Alcohol logged none today makes 5.
  await page.goto("/");
  await page.getByRole("button", { name: /^Nutrition/ }).click();
  await page.getByRole("group", { name: "Also today" }).getByRole("button", { name: "Alcohol", exact: true }).click();
  await expectSynced(page);
  expect((await serverData(page)).days.find((d) => d.date === MONDAY_ISO)).toMatchObject({ alcohol: false, caffeine: true });
  await page.goto("/progress?view=fuel");
  await expect(row(page, "alcohol").locator("[data-current]")).toHaveText("5 days without");
});

test("nothing on Fuel before a substance is logged", async ({ page }) => {
  await onboardedOn(page, MONDAY);
  await page.goto("/progress?view=fuel");
  await expect(page.getByRole("heading", { name: "Energy balance", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Days without", exact: true })).toHaveCount(0);
});

for (const contrast of ["normal", "high"] as const)
  test.describe(`a heavy year at 320 px, ${contrast} contrast`, () => {
    test.use({ viewport: { width: 320, height: 568 } });

    test("one line of legend, a with never under 3 px, this week's cell never a sliver, All from the first flag", async ({ page }) => {
      test.setTimeout(120_000);
      await onboardedOn(page, MONDAY);
      await seedYear(page);
      // High contrast's captions are a step larger: the legend must still be one line.
      if (contrast === "high") {
        const { settings } = await serverData(page);
        await call(page, "PUT", "/api/settings", { ...settings, display: { ...settings.display, highContrast: true } });
      }
      await page.goto("/progress?view=fuel");
      if (contrast === "high") await expect(page.locator("html")).toHaveAttribute("data-contrast", "high");
      await expect(row(page, "alcohol").locator("[data-strip]")).toBeVisible();
      const legend = section(page).locator("[data-legend]");

      for (const [button, span, unit] of [
        ["30 days", "Last 30 days", "a cell a day"],
        ["90 days", "Last 90 days", "a cell a week"],
        ["All time", "Since Sep 20, 2025", "a cell a month"],
      ] as const) {
        await page.getByRole("button", { name: button }).click();
        await expect(section(page)).toContainText(span);
        await expect(legend).toHaveText(`withoutwithnot logged${unit}`);
        expect(await pageOverflow(page)).toBeNull();
        // The legend is one line, nothing cut off.
        expect(
          await legend.evaluate((l) => {
            const lines = new Set([...l.children].map((c) => Math.round(c.getBoundingClientRect().top)));
            const clipped = [...l.children].some((c) => (c as HTMLElement).scrollWidth > (c as HTMLElement).clientWidth + 0.5);
            return { lines: lines.size, clipped };
          }),
        ).toEqual({ lines: 1, clipped: false });
        // A with keeps a band of at least 3 px; a cell cut by the range is at least half a full one.
        const strip = await cells(page, "alcohol").evaluateAll((cs) =>
          cs.map((c) => ({
            width: c.getBoundingClientRect().width,
            had: Number((c as HTMLElement).dataset.had),
            band: c.lastElementChild && Number((c as HTMLElement).dataset.had) ? c.lastElementChild.getBoundingClientRect().height : null,
          })),
        );
        for (const c of strip) if (c.had) expect(c.band).toBeGreaterThanOrEqual(2.99);
        const widest = Math.max(...strip.map((c) => c.width));
        expect(Math.min(...strip.map((c) => c.width))).toBeGreaterThanOrEqual(widest / 2 - 1);
      }
      // All runs from the first flag (Sep 20, 2025), not Fuel's first weight (Oct 5), so it is longer than 90 days.
      await expect(cells(page, "alcohol")).toHaveCount(14);
    });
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

      test("Fuel's Days without at 30, 90 and All", async ({ page }) => {
        test.setTimeout(120_000);
        await onboardedOn(page, MONDAY);
        await seedYear(page);
        if (contrast === "high") {
          const { settings } = await serverData(page);
          await call(page, "PUT", "/api/settings", { ...settings, display: { ...settings.display, highContrast: true } });
        }
        await page.goto("/progress?view=fuel");
        await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 15_000 });
        if (contrast === "high") await expect(page.locator("html")).toHaveAttribute("data-contrast", "high");
        await expect(row(page, "alcohol").locator("[data-strip]")).toBeVisible();
        await page.waitForTimeout(800);
        for (const [name, button] of [
          ["30d", "30 days"],
          ["90d", "90 days"],
          ["all", "All time"],
        ] as const) {
          await page.getByRole("button", { name: button }).click();
          expect(await pageOverflow(page)).toBeNull();
          await section(page).evaluate((s) => s.scrollIntoView({ block: "start" }));
          await section(page).screenshot({ path: `${SHOTS}/subst-${name}-${width}-${contrast}.png`, animations: "disabled" });
        }
        await page.screenshot({ path: `${SHOTS}/subst-fuel-full-${width}-${contrast}.png`, fullPage: true, animations: "disabled" });
      });
    });
  }
}
