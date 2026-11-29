/**
 * Today: one place to edit each thing (SPEC §3, DESIGN A.7). The Metcon, Zone 2 and Lift rows are
 * links into the day's sections on Train (`/train#metcon`, `#zone2`, `#strength`), which open and
 * take focus there; Today holds no Metcon or Zone 2 editor, and a Metcon or Zone 2 skipped there
 * reads Not today on Today too (still open). A quiet Rehab row under the checklist links to its
 * block's section (`/train#rehab-knee`) and is no part of closing the day: the day closes without
 * it, and logging it changes nothing of the day's count, the ring or the streak. A hash URL loaded
 * cold or reloaded lands on its section.
 *
 * With E2E_SHOTS_DIR set, the last group saves screenshots at 390 and 320 (deviceScaleFactor 2): Today with the
 * links and the rehab row, Today after a Zone 2 skip, and the Progress check-in with its Rehab line.
 */
import type { Page } from "@playwright/test";
import { APP_HEADERS, expect, expectSynced, MONDAY, MONDAY_ISO, onboardedOn, serverData, test } from "./helpers";

const MWF = [false, true, false, true, false, true, false];
/** Knee rehab from the Monday before the suite's (Oct 19): Mon Oct 26 is in its week 2. */
const KNEE = { id: "knee", name: "Knee rehab", start: "2026-10-19", weeks: 6, days: MWF, carry: "last" };

async function call(page: Page, method: string, path: string, data?: unknown) {
  const res = await page.request.fetch(path, {
    method,
    headers: { "cache-control": "no-cache", ...APP_HEADERS },
    ...(data !== undefined ? { data } : {}),
  });
  expect(res.ok(), `${method} ${path} → ${res.status()}`).toBe(true);
  return res.status() === 204 ? null : res.json();
}

const set = (id: string, reps: number, weight: number | null, done: boolean, amrap = false) => ({
  id,
  targetReps: reps,
  targetWeight: weight,
  reps: done ? reps : null,
  weight: done ? weight : null,
  done,
  amrap,
  appliedProgressionLb: null,
});

/** Knee rehab planned today, and Monday's Push with its main lift (`finished`: every set logged, Finish pressed). */
async function seed(page: Page, { finished = false, rehabLogged = false } = {}) {
  const { settings, exercises } = await serverData(page);
  await call(page, "PUT", "/api/settings", { ...settings, rehab: { programs: [KNEE] } });
  const bench = exercises.find((e) => e.name === "Bench press")!.id;
  const step = (await call(page, "POST", "/api/exercises", { name: "Step-down", category: "accessory", measure: "reps", weighted: false }))
    .id as number;
  await call(page, "PUT", `/api/sessions/${MONDAY_ISO}`, {
    date: MONDAY_ISO,
    label: "Push",
    cycle: 1,
    week: 1,
    deload: false,
    primaryMaxLb: 225,
    blocks: [
      {
        id: "main",
        kind: "primary",
        exercises: [{ exerciseId: bench, measure: "reps", sets: [set("m1", 6, 170, finished), set("m2", 12, 140, finished, true)] }],
      },
      {
        id: "r",
        kind: "rehab",
        rehab: "knee",
        exercises: [{ exerciseId: step, measure: "reps", sets: [set("r1", 10, null, rehabLogged), set("r2", 10, null, rehabLogged)] }],
      },
    ],
    notes: "",
    completedAt: finished ? `${MONDAY_ISO}T17:30:00.000Z` : null,
    planSig: null,
  });
}

const checklist = (page: Page) => page.getByRole("heading", { name: "Close the day" }).locator("xpath=ancestor::section[1]");
const rehabRow = (page: Page) => page.locator("[data-rehab-row]");
const leftToClose = (page: Page) => page.locator("[data-day-sub]");

test("Metcon, Zone 2, Lift and Rehab rows lead into their sections on Train, which open and take focus", async ({ page }) => {
  await onboardedOn(page, MONDAY);
  await seed(page);
  await call(page, "PUT", `/api/days/${MONDAY_ISO}`, { metconDone: true, metconBenchmark: "Fran", metconScore: "4:12" });
  for (const [name, anchor] of [
    [/^Metcon/, "metcon"],
    [/^Zone 2/, "zone2"],
    [/^Lift/, "strength"],
  ] as const) {
    await page.goto("/");
    const row = checklist(page).getByRole("link", { name });
    await expect(row).toHaveAttribute("href", `/train#${anchor}`);
    await row.click();
    await expect(page).toHaveURL(new RegExp(`/train#${anchor}$`));
    const heading = page.locator(`[id="${anchor}"] [data-section-heading]`);
    await expect(heading).toBeFocused();
    await expect(heading).toBeInViewport();
  }
  // A done (folded) Metcon opens as it is arrived at.
  await page.goto("/");
  await checklist(page)
    .getByRole("link", { name: /^Metcon/ })
    .click();
  await expect(page.locator("#metcon").getByRole("textbox", { name: "Metcon notes" })).toBeVisible();

  // The rehab row: under the checklist, "Knee · Week 2" (the REHAB label says the rest), its sets, a link to its section.
  await page.goto("/");
  await expect(rehabRow(page)).toHaveCount(1);
  await expect(rehabRow(page)).toContainText("Knee · Week 2");
  await expect(rehabRow(page)).toContainText("0/2 sets");
  // By the block's id: the day's only rehab section (`#rehab` on Train) is found by it.
  await rehabRow(page).click();
  await expect(page).toHaveURL(/\/train#rehab-knee$/);
  await expect(page.locator('[id="rehab"] [data-section-heading]')).toBeFocused();
  await expect(page.locator('[id="rehab"] [data-section-heading]')).toBeInViewport();
});

test("a hash URL loaded cold, or reloaded, lands on its section — and Back still returns to where Today was left", async ({ page }) => {
  await onboardedOn(page, MONDAY);
  await seed(page);
  /** The section's heading at the top of the page, under any sticky bar, the page scrolled to it. */
  const landed = async (anchor: string) => {
    const heading = page.locator(`[id="${anchor}"] [data-section-heading]`);
    await expect(heading).toBeInViewport();
    // Not only for a moment: the router's scroll restoration comes after the jump, and must not undo it.
    await page.waitForTimeout(1200);
    await expect(heading).toBeInViewport();
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  };
  // Cold (a link from outside, a Home Screen bookmark), after another page of the app was left at its top.
  await page.goto("/");
  await page.goto("/train#zone2");
  await landed("zone2");
  // Reloaded — wherever the page had been scrolled to meanwhile.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.reload();
  await landed("zone2");
  // Cold at the rehab block's own anchor.
  await page.goto("/");
  await page.goto("/train#rehab-knee");
  await landed("rehab");

  // In the app: Today scrolled to its rehab row, the row followed, then Back: Today where it was left.
  await page.goto("/");
  await rehabRow(page).scrollIntoViewIfNeeded();
  const left = await page.evaluate(() => window.scrollY);
  await rehabRow(page).click();
  await expect(page).toHaveURL(/\/train#rehab-knee$/);
  await expect(page.locator('[id="rehab"] [data-section-heading]')).toBeInViewport();
  await page.goBack();
  await expect(rehabRow(page)).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(left);
  // And Forward: back on the section.
  await page.goForward();
  await expect(page.locator('[id="rehab"] [data-section-heading]')).toBeInViewport();
});

test("Today has no Metcon or Zone 2 editor: opening every row there is opens none of their fields", async ({ page }) => {
  await onboardedOn(page, MONDAY);
  await page.goto("/");
  const noneOfTheirs = async () => {
    await expect(page.getByRole("textbox", { name: "Metcon notes" })).toHaveCount(0);
    await expect(page.getByRole("textbox", { name: "Zone 2 minutes" })).toHaveCount(0);
    await expect(page.getByRole("combobox", { name: "Machine" })).toHaveCount(0);
  };
  const rows = await checklist(page).locator("button[aria-expanded]").all();
  // The morning check-in, nutrition and steps: the rows that keep their editors.
  expect(rows).toHaveLength(3);
  for (const button of rows) {
    await button.click();
    await expect(button).toHaveAttribute("aria-expanded", "true");
    await noneOfTheirs();
  }
  await expect(page.getByRole("button", { name: "Metcon complete" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Zone 2 complete" })).toHaveCount(0);
});

test("the rehab row is no part of closing the day: the day closes without it, and logging it changes nothing of the day", async ({
  page,
}) => {
  await onboardedOn(page, MONDAY);
  await seed(page, { finished: true });
  // Everything on the checklist done; the rehab not.
  await call(page, "PUT", `/api/days/${MONDAY_ISO}`, {
    weightLb: 200,
    calories: 2600,
    proteinG: 180,
    carbsG: 250,
    fatG: 80,
    steps: 16000,
    metconDone: true,
    zone2Done: true,
    zone2Minutes: 30,
  });
  await page.goto("/");
  await expect(leftToClose(page)).toContainText("Day closed.");
  await expect(rehabRow(page)).toContainText("0/2 sets");
  /** The ring's count ("6/6") and the streak, as the hero shows them. */
  const hero = () =>
    page.evaluate(() => ({
      ring: [...document.querySelectorAll(".num")].map((el) => el.textContent ?? "").find((t) => /^\d+\/\d+$/.test(t)),
      streak: document.querySelector(".text-gold .num")?.textContent,
    }));
  const before = await hero();
  expect(before.ring).toMatch(/^(\d+)\/\1$/);

  // Rehab logged on Train: the day reads the same — still closed, the same ring and streak; the row says Done.
  await page.goto("/train#rehab");
  for (const n of [1, 2])
    await page
      .locator("#rehab")
      .getByRole("button", { name: new RegExp(`^Step-down set ${n}: `) })
      .click();
  await expectSynced(page);
  await page.goto("/");
  await expect(rehabRow(page)).toContainText("Done");
  await expect(leftToClose(page)).toContainText("Day closed.");
  expect(await hero()).toEqual(before);

  // And the other way round: with Metcon not done, the day is open — whatever the rehab says.
  await call(page, "PUT", `/api/days/${MONDAY_ISO}`, { metconDone: false });
  await page.goto("/");
  await expect(leftToClose(page)).toContainText("1 left to close");
  await expect(rehabRow(page)).toContainText("Done");
});

/** Zone 2 made Not today on today's Train page. */
async function skipZone2(page: Page) {
  await page.goto("/train#zone2");
  await page.locator("#zone2").getByRole("button", { name: "Skip Zone 2" }).click();
  await expect(page.locator("#zone2 [data-skipped-line]")).toHaveText("30 min · still on today's Close the day list");
  await expectSynced(page);
}

test("Zone 2 or Metcon skipped on Train: Today's row says Not today, as Train does — and the day stays open", async ({ page }) => {
  await onboardedOn(page, MONDAY);
  await seed(page);
  await page.goto("/");
  const left = await leftToClose(page).textContent();
  await skipZone2(page);
  await page.goto("/");
  const zone2 = checklist(page).getByRole("link", { name: /^Zone 2/ });
  await expect(zone2).toContainText("Not today");
  await expect(zone2).not.toContainText("Cycling");
  await expect(zone2).toHaveAccessibleName(/^Zone 2 ?, not today$/);
  // A skip closes nothing: the same left to close.
  await expect(leftToClose(page)).toHaveText(left!);
  // Metcon too.
  await page.goto("/train#metcon");
  await page.locator("#metcon").getByRole("button", { name: "Skip Metcon" }).click();
  await expectSynced(page);
  await page.goto("/");
  await expect(checklist(page).getByRole("link", { name: /^Metcon/ })).toHaveAccessibleName(/^Metcon ?, not today$/);
  await expect(leftToClose(page)).toHaveText(left!);
});

const SHOTS = process.env.E2E_SHOTS_DIR;

/** A full Monday: the week before logged (weights, food, knee rehab Mon and Wed), today part-way through. */
async function seedShowcase(page: Page) {
  await seed(page);
  const { exercises } = await serverData(page);
  const step = exercises.find((e) => e.name === "Step-down")!.id;
  for (let i = 7; i >= 1; i--) {
    const date = new Date(Date.UTC(2026, 9, 26 - i)).toISOString().slice(0, 10);
    await call(page, "PUT", `/api/days/${date}`, { weightLb: 201 - i * 0.1, calories: 2450, proteinG: 185, steps: 15400 });
  }
  for (const date of ["2026-10-19", "2026-10-21"])
    await call(page, "PUT", `/api/sessions/${date}`, {
      date,
      label: "Extra session",
      cycle: null,
      week: null,
      deload: false,
      primaryMaxLb: null,
      blocks: [
        {
          id: `r-${date}`,
          kind: "rehab",
          rehab: "knee",
          exercises: [{ exerciseId: step, measure: "reps", sets: [set(`${date}-1`, 10, null, true), set(`${date}-2`, 10, null, true)] }],
        },
      ],
      notes: "",
      completedAt: null,
      planSig: null,
    });
  await call(page, "PUT", `/api/days/${MONDAY_ISO}`, {
    weightLb: 200.2,
    calories: 1650,
    proteinG: 140,
    carbsG: 150,
    fatG: 50,
    steps: 8200,
    metconDone: true,
    metconBenchmark: "Fran",
    metconScore: "4:12",
    zone2Minutes: 25,
    zone2Kcal: 320,
    zone2Machine: "row",
  });
}

for (const width of [390, 320]) {
  test.describe(`screenshots at ${width}`, () => {
    test.skip(!SHOTS, "E2E_SHOTS_DIR not set");
    test.use({ viewport: { width, height: width === 390 ? 844 : 640 }, deviceScaleFactor: 2 });
    const shot = (page: Page, name: string, fullPage = true) =>
      page.screenshot({ path: `${SHOTS}/${name}-${width}.png`, fullPage, animations: "disabled" });

    test("Today with the links and the rehab row; the Progress check-in with Rehab", async ({ page }) => {
      await onboardedOn(page, MONDAY);
      await seedShowcase(page);
      await page.goto("/");
      await expect(rehabRow(page)).toContainText("Knee · Week 2");
      await page.waitForTimeout(1500);
      await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 15_000 });
      await shot(page, "c10-01-today");
      await checklist(page).scrollIntoViewIfNeeded();
      await shot(page, "c10-02-today-checklist", false);
      await page.goto("/progress");
      const checkin = page.locator("section").filter({ has: page.getByRole("heading", { name: "Weekly check-in", exact: true }) });
      await expect(checkin.getByText("Rehab", { exact: true })).toBeVisible();
      await page.waitForTimeout(800);
      await shot(page, "c10-03-progress-checkin");
      // The Activity group from its heading: the tiles, and the quiet Rehab line under them.
      await checkin.getByRole("heading", { name: "Activity", exact: true }).evaluate((h) => h.scrollIntoView({ block: "center" }));
      await shot(page, "c10-04-progress-activity", false);
    });

    test("Today after Zone 2 was skipped on Train", async ({ page }) => {
      await onboardedOn(page, MONDAY);
      await seed(page);
      await skipZone2(page);
      await page.locator("#zone2").evaluate((s) => s.scrollIntoView({ block: "center" }));
      await shot(page, "c10-06-train-zone2-skipped", false);
      await page.goto("/");
      await expect(checklist(page).getByRole("link", { name: /^Zone 2/ })).toContainText("Not today");
      await page.waitForTimeout(1500);
      await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 15_000 });
      await checklist(page).scrollIntoViewIfNeeded();
      await shot(page, "c10-05-today-zone2-not-today", false);
    });
  });
}
