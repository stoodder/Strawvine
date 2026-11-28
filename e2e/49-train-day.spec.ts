/**
 * The day on Train (the training day, flag `trainDay`; SPEC §6.7): the day line and the rail over
 * numbered sections in the day's order — Metcon, Strength (Main lift, Accessories, Core), Rehab,
 * Zone 2 — then Add to the day and the notes. Skip and Bring back a metcon; add Zone 2 on a rest
 * day (view state until something is logged); the day becoming complete (one sweep along the
 * rail, nothing moved under the finger, none with reduced motion); a past day's Not done with no
 * Skip offered; a preview's Planned head; a rehab-only day; a rail node jumping to its section,
 * focusing its heading and opening it when folded. Nothing sticks out sideways at 390 or 320.
 *
 * With E2E_SHOTS_DIR set, the last group also saves screenshots of the design's mockups (01, 02,
 * 06, 06b, 07, 09) reproduced in the app at 390 and 320 px.
 */
import type { Page } from "@playwright/test";
import {
  APP_HEADERS,
  expect,
  expectSynced,
  MONDAY,
  MONDAY_ISO,
  onboardedOn,
  pageOverflow,
  serverData,
  SUNDAY,
  test,
  toastMessage,
} from "./helpers";

const FLAGS_KEY = "strawvine:flags";
const TUESDAY = new Date(2026, 9, 27, 10, 0, 0);
const THURSDAY = new Date(2026, 9, 29, 10, 0, 0);
const SATURDAY = new Date(2026, 9, 31, 10, 0, 0);
const SATURDAY_ISO = "2026-10-31";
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

/** Settings as the server holds them, changed by `fn`. */
async function settingsWith(page: Page, fn: (s: Record<string, unknown>) => Record<string, unknown>) {
  const { settings } = await serverData(page);
  await call(page, "PUT", "/api/settings", fn(settings as unknown as Record<string, unknown>));
}

/** An exercise of the library by name, made if it isn't there. */
async function exercise(page: Page, name: string, category: string, measure: string, weighted: boolean): Promise<number> {
  const { exercises } = await serverData(page);
  const found = exercises.find((e) => e.name === name);
  if (found) return found.id;
  return (await call(page, "POST", "/api/exercises", { name, category, measure, weighted })).id as number;
}

type SetDoc = ReturnType<typeof open>;
const open = (id: string, reps: number, weight: number | null = null, amrap = false) => ({
  id,
  targetReps: reps,
  targetWeight: weight,
  reps: null as number | null,
  weight: null as number | null,
  done: false,
  amrap,
  appliedProgressionLb: null,
});
const done = (s: SetDoc, reps = s.targetReps): SetDoc => ({ ...s, done: true, reps, weight: s.targetWeight });
const sets = (prefix: string, n: number, reps: number, weight: number | null = null, logged = 0) =>
  Array.from({ length: n }, (_, i) => (i < logged ? done(open(`${prefix}${i}`, reps, weight)) : open(`${prefix}${i}`, reps, weight)));

/** The rehab exercises (in the library) and blocks: a superset, a step-down and a tibialis raise (11 sets). */
async function rehabBlocks(page: Page, logged = false) {
  const squat = await exercise(page, "Spanish squat hold", "accessory", "seconds", false);
  const tke = await exercise(page, "Terminal knee ext., band", "accessory", "reps", false);
  const step = await exercise(page, "Step-down, 6 in box", "accessory", "reps", true);
  const tib = await exercise(page, "Tibialis raise", "accessory", "reps", false);
  const n = (k: number) => (logged ? k : 0);
  return [
    {
      id: "r-ss",
      kind: "rehab",
      rehab: "knee",
      exercises: [
        { exerciseId: squat, measure: "seconds", sets: sets("rs", 3, 45, null, n(3)) },
        { exerciseId: tke, measure: "reps", sets: sets("rt", 3, 15, null, n(3)) },
      ],
    },
    { id: "r-sd", kind: "rehab", rehab: "knee", exercises: [{ exerciseId: step, measure: "reps", sets: sets("rd", 3, 10, 10, n(3)) }] },
    { id: "r-tb", kind: "rehab", rehab: "knee", exercises: [{ exerciseId: tib, measure: "reps", sets: sets("rb", 2, 20, null, n(2)) }] },
  ];
}

/**
 * Mockup 01's Monday, mid-workout: Fran done in 4:12 (a best: 4:30 the Friday before), Push with
 * bench 3 of 4 sets in and the incline press 2 of 3 (5 of 16 strength sets), Core's superset
 * untouched, the knee rehab block planned (Mon/Wed/Fri) and Zone 2 to do.
 */
async function seedFullMonday(page: Page) {
  await settingsWith(page, (s) => ({ ...s, rehab: { programs: [KNEE] } }));
  const { exercises } = await serverData(page);
  const bench = exercises.find((e) => e.name === "Bench press")!.id;
  const incline = await exercise(page, "Incline DB press", "accessory", "reps", true);
  const fly = await exercise(page, "Cable fly", "accessory", "reps", true);
  const knee = await exercise(page, "Hanging knee raise", "core", "reps", false);
  const plank = await exercise(page, "Weighted plank", "core", "seconds", true);
  await call(page, "PUT", "/api/days/2026-10-23", { metconDone: true, metconBenchmark: "Fran", metconScore: "4:30" });
  await call(page, "PUT", `/api/days/${MONDAY_ISO}`, { metconDone: true, metconBenchmark: "Fran", metconScore: "4:12" });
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
        exercises: [
          {
            exerciseId: bench,
            measure: "reps",
            sets: [done(open("m1", 6, 170)), done(open("m2", 8, 160)), done(open("m3", 10, 150)), open("m4", 12, 140, true)],
          },
        ],
      },
      { id: "inc", kind: "accessory", exercises: [{ exerciseId: incline, measure: "reps", sets: sets("i", 3, 10, 50, 2) }] },
      { id: "fly", kind: "accessory", exercises: [{ exerciseId: fly, measure: "reps", sets: sets("f", 3, 12, 25) }] },
      {
        id: "core",
        kind: "accessory",
        section: "core",
        exercises: [
          { exerciseId: knee, measure: "reps", sets: sets("k", 3, 12) },
          { exerciseId: plank, measure: "seconds", sets: sets("p", 3, 45, 25) },
        ],
      },
      ...(await rehabBlocks(page)),
    ],
    notes: "",
    completedAt: null,
    planSig: null,
  });
}

/**
 * Open the day again, as the athlete does: the app may have shown the device's copy first and the
 * server's data a moment later (a section that becomes done while the page is in use never folds),
 * so the day is left and come back to — the moment done sections fold.
 */
async function reopenDay(page: Page) {
  await page.getByRole("button", { name: "Previous day" }).click();
  await page.getByRole("button", { name: "Next day" }).click();
  await page.evaluate(() => window.scrollTo(0, 0));
}

/** Celebrations the seeded data earned (a benchmark PR), passed through (`onboardedOn`'s handler presses Continue). */
async function noCelebration(page: Page) {
  await page.waitForTimeout(1200);
  await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 15_000 });
}

const flagOn = (page: Page) => page.addInitScript((key) => window.localStorage.setItem(key, "trainDay"), FLAGS_KEY);

/** The day's section headings, in page order. */
const headings = (page: Page) =>
  page.locator("main [data-section-heading]").evaluateAll((els) => els.filter((el) => el.tagName === "H2").map((el) => el.textContent));
const rail = (page: Page) => page.getByRole("navigation", { name: "The day's sections" });
const dayLine = (page: Page) => page.locator("[data-day-line]");
const section = (page: Page, id: string) => page.locator(`[id="${id}"]`);

async function noOverflow(page: Page) {
  expect(await pageOverflow(page), "nothing sticks out sideways at 390").toBeNull();
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await pageOverflow(page), "nothing sticks out sideways at 320").toBeNull();
  await page.setViewportSize({ width: 390, height: 844 });
}

test.describe("the day on Train", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test.beforeEach(async ({ page }) => flagOn(page));

  test("a full Monday: Metcon, Strength with its subsections, Rehab and Zone 2 in order, under the day line and the rail", async ({
    page,
  }) => {
    await onboardedOn(page, MONDAY);
    await seedFullMonday(page);
    await page.goto("/train");
    await expect(section(page, "metcon")).toHaveAttribute("data-state", "done");
    await noCelebration(page);
    await reopenDay(page);
    await expect(page.getByRole("heading", { level: 1, name: "Push" })).toBeVisible();
    await expect.poll(() => headings(page)).toEqual(["Metcon", "Strength", "Rehab", "Zone 2"]);
    // Numbered as shown; Strength, in progress, is the section the day is at.
    expect(await page.locator("[data-index]").allTextContents()).toEqual(["01", "02", "03", "04"]);
    await expect(section(page, "strength").locator("[data-index]")).toHaveClass(/text-accent/);
    await expect(dayLine(page)).toHaveText("1 of 4 done · Strength in progress");
    // The rail: one node per section, linking to it, its state in words.
    const links = rail(page).getByRole("link");
    expect(await links.evaluateAll((els) => els.map((el) => [el.getAttribute("href"), el.getAttribute("aria-label")]))).toEqual([
      ["#metcon", "Metcon, done"],
      ["#strength", "Strength, in progress, 5 of 16 sets"],
      ["#rehab", "Rehab, to do, 0 of 11 sets"],
      ["#zone2", "Zone 2, to do"],
    ]);
    await expect(rail(page).getByRole("link", { name: /^Strength/ })).toHaveAttribute("aria-current", "step");
    // Strength holds Main lift, Accessories and Core, with Finish strength in it.
    expect(
      await section(page, "strength")
        .locator("[data-subsection]")
        .evaluateAll((els) => els.map((el) => el.getAttribute("data-subsection"))),
    ).toEqual(["main lift", "accessories", "core"]);
    await expect(section(page, "strength").getByRole("button", { name: /^Finish strength/ })).toBeVisible();
    // Metcon, done, opened folded: its summary says the new best.
    await expect(section(page, "metcon")).toContainText("Fran · 4:12 · New best");
    await expect(page.getByRole("textbox", { name: "Metcon notes" })).toHaveCount(0);
    await expect(section(page, "rehab")).toContainText("Knee rehab · Week 2 of 6");
    // Everything planned is here: nothing to add. The notes come last.
    await expect(page.locator("[data-add-to-day]")).toHaveCount(0);
    const notes = page.getByRole("textbox", { name: "Session notes" });
    const zone2Bottom = (await section(page, "zone2").boundingBox())!;
    expect((await notes.boundingBox())!.y).toBeGreaterThan(zone2Bottom.y + zone2Bottom.height);
    // One end of the day's sections for the folds.
    await expect(page.locator("[data-fold-end]")).toHaveCount(1);
    await noOverflow(page);
  });

  test("skip a metcon and bring it back", async ({ page }) => {
    await onboardedOn(page, MONDAY);
    await page.goto("/train");
    const metcon = section(page, "metcon");
    await expect(dayLine(page)).toHaveText("0 of 3 done · Next: Metcon");
    await metcon.getByRole("button", { name: "Skip Metcon" }).click();
    await expect(toastMessage(page, "Metcon: not today")).toBeVisible();
    await expect(metcon).toHaveAttribute("data-state", "skipped");
    await expect(metcon.getByRole("button", { name: "Bring back Metcon" })).toBeFocused();
    await expect(rail(page).getByRole("link", { name: "Metcon, not today" })).toBeVisible();
    await expect(dayLine(page)).toHaveText("0 of 3 done · Next: Strength");
    await expectSynced(page);
    expect((await serverData(page)).days.find((d) => d.date === MONDAY_ISO)?.metconSkipped).toBe(true);

    await metcon.getByRole("button", { name: "Bring back Metcon" }).click();
    await expect(metcon.getByRole("heading", { level: 2, name: "Metcon" })).toBeFocused();
    await expect(metcon.getByRole("button", { name: "Skip Metcon" })).toBeVisible();
    await expect(metcon).toHaveAttribute("data-state", "todo");
    await expect(rail(page).getByRole("link", { name: "Metcon, to do" })).toBeVisible();
    await expectSynced(page);
    expect((await serverData(page)).days.find((d) => d.date === MONDAY_ISO)?.metconSkipped).toBe(false);
  });

  test("a rest day: only Add to the day; Zone 2 added is view state until it is logged", async ({ page }) => {
    await onboardedOn(page, SUNDAY);
    await page.goto("/train");
    await expect(page.getByRole("heading", { level: 1, name: "Sunday" })).toBeVisible();
    await expect(dayLine(page)).toHaveText("Rest day · nothing planned");
    await expect(rail(page)).toHaveCount(0);
    expect(await headings(page)).toEqual([]);
    // No rehab block in force: no Rehab chip. No old empty state, no notes on an empty rest day.
    const chips = page.locator("[data-add-section]");
    expect(await chips.allTextContents()).toEqual(["Metcon", "Strength", "Zone 2"]);
    await expect(page.getByText(/Rest from the barbell/)).toHaveCount(0);
    await expect(page.getByRole("textbox", { name: "Session notes" })).toHaveCount(0);
    await noOverflow(page);

    await page.getByRole("button", { name: "Add Zone 2 to the day" }).click();
    const zone2 = section(page, "zone2");
    await expect(zone2.getByRole("heading", { level: 2, name: "Zone 2" })).toBeFocused();
    await expect(zone2).toContainText("Added for today");
    expect(await chips.allTextContents()).toEqual(["Metcon", "Strength"]);
    // Nothing planned: still a rest day until something of it is logged.
    await expect(dayLine(page)).toHaveText("Rest day · nothing planned");
    // Nothing is stored for it.
    await page.waitForTimeout(300);
    expect((await serverData(page)).days.find((d) => d.date === "2026-10-25")?.zone2Minutes ?? null).toBeNull();

    // Removed while empty: gone, and focus back on its chip.
    await zone2.getByRole("button", { name: "Remove Zone 2" }).click();
    await expect(page.getByRole("button", { name: "Add Zone 2 to the day" })).toBeFocused();
    expect(await headings(page)).toEqual([]);

    // Added again and logged: the day holds it now, on every load.
    await page.getByRole("button", { name: "Add Zone 2 to the day" }).click();
    await zone2.getByRole("button", { name: "Zone 2 complete" }).click();
    await expect(zone2).toHaveAttribute("data-state", "done");
    await expectSynced(page);
    const sunday = (await serverData(page)).days.find((d) => d.date === "2026-10-25")!;
    expect([sunday.zone2Done, sunday.zone2Minutes]).toEqual([true, 30]);
    await page.reload();
    await expect(section(page, "zone2")).toHaveAttribute("data-state", "done");
    await expect(section(page, "zone2").getByRole("button", { name: "Remove Zone 2" })).toHaveCount(0);
    await expect(dayLine(page)).toHaveText("Day complete · 1 of 1");
  });

  test("a light day completes: one sweep along the rail, nothing moved under the finger; none with reduced motion", async ({ page }) => {
    await onboardedOn(page, SATURDAY);
    // Saturday: a metcon, and Zone 2 on it too — no lifting.
    await settingsWith(page, (s) => {
      const schedule = s.schedule as { metcon: boolean[]; zone2: boolean[] };
      return { ...s, schedule: { ...schedule, zone2: schedule.zone2.map((v, i) => (i === 6 ? true : v)) } };
    });
    await page.goto("/train");
    await expect(page.getByRole("heading", { level: 1, name: "Saturday" })).toBeVisible();
    await expect.poll(() => headings(page)).toEqual(["Metcon", "Zone 2"]);
    expect(await page.locator("[data-add-section]").allTextContents()).toEqual(["Strength"]);
    await expect(rail(page).getByRole("link")).toHaveCount(2);

    await expect(dayLine(page)).toHaveText("0 of 2 done · Next: Metcon");
    await section(page, "metcon").getByRole("button", { name: "Skip Metcon" }).click();
    await expect(dayLine(page)).toHaveText("0 of 2 done · Next: Zone 2");
    const check = section(page, "zone2").getByRole("button", { name: "Zone 2 complete" });
    const before = await check.boundingBox();
    const y = await page.evaluate(() => window.scrollY);
    await check.click();
    await expect(dayLine(page)).toHaveText("Day complete · 1 of 2 · Metcon not today");
    await expect(page.getByRole("heading", { level: 1 })).toHaveAttribute("data-complete", "");
    await expect(rail(page).locator("[data-sweep]")).toHaveCount(1);
    expect(await check.boundingBox(), "the check is where the finger was").toEqual(before);
    expect(await page.evaluate(() => window.scrollY)).toBe(y);
    // One sweep: it goes.
    await expect(rail(page).locator("[data-sweep]")).toHaveCount(0, { timeout: 4000 });
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expectSynced(page);
    const saturday = (await serverData(page)).days.find((d) => d.date === SATURDAY_ISO)!;
    expect([saturday.metconSkipped, saturday.zone2Done]).toEqual([true, true]);

    // Reduced motion: the day completes again with no sweep.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await check.click();
    // Unticked, Zone 2 keeps its minutes: in progress.
    await expect(dayLine(page)).toHaveText("0 of 2 done · Zone 2 in progress");
    await check.click();
    await expect(dayLine(page)).toHaveText("Day complete · 1 of 2 · Metcon not today");
    await page.waitForTimeout(200);
    await expect(rail(page).locator("[data-sweep]")).toHaveCount(0);
  });

  test("a past day reads Not done and Not set up, and offers no Skip", async ({ page }) => {
    await onboardedOn(page, TUESDAY);
    await settingsWith(page, (s) => ({ ...s, rehab: { programs: [KNEE] } }));
    await page.goto(`/train/${MONDAY_ISO}`);
    await expect.poll(() => headings(page)).toEqual(["Metcon", "Strength", "Rehab", "Zone 2"]);
    expect(
      await rail(page)
        .getByRole("link")
        .evaluateAll((els) => els.map((el) => el.getAttribute("aria-label"))),
    ).toEqual(["Metcon, not done", expect.stringMatching(/^Strength, not done/), "Rehab, to do, Not set up", "Zone 2, not done"]);
    await expect(section(page, "metcon")).toHaveAttribute("data-state", "missed");
    await expect(section(page, "metcon")).toContainText("Not done");
    await expect(section(page, "strength")).toContainText("Not done");
    await expect(page.getByRole("button", { name: /^Skip (Metcon|Strength|Rehab|Zone 2)$/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Not today/ })).toHaveCount(0);
    await expect(dayLine(page)).toHaveText("0 of 3 done · Metcon, Strength and Zone 2 not done");
    // Still loggable after the fact: Zone 2's check is there.
    await expect(section(page, "zone2").getByRole("button", { name: "Zone 2 complete" })).toBeVisible();
    await noOverflow(page);
  });

  test("a preview: Planned heads, nothing to save, the strength session movable to today", async ({ page }) => {
    await onboardedOn(page, MONDAY);
    await seedLastFriday(page);
    await page.goto("/train/2026-10-30");
    await expect(page.getByRole("heading", { level: 1, name: "Carries & pull" })).toBeVisible();
    await expect(dayLine(page)).toHaveText("Preview4 sections planned");
    await expect.poll(() => headings(page)).toEqual(["Metcon", "Strength", "Rehab", "Zone 2"]);
    const labels = await rail(page)
      .getByRole("link")
      .evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")));
    expect(labels[0]).toBe("Metcon, planned");
    expect(labels[3]).toBe("Zone 2, planned, 30 minutes planned");
    for (const id of ["metcon", "strength", "rehab", "zone2"]) await expect(section(page, id)).toHaveAttribute("data-state", "planned");
    await expect(page.getByRole("button", { name: /complete$/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Skip / })).toHaveCount(0);
    await expect(page.locator("[data-add-to-day]")).toHaveCount(0);
    await expect(page.getByRole("textbox", { name: "Session notes" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Do this strength session today" })).toBeVisible();
    await noOverflow(page);
  });

  test("a rehab-only day: the Rehab section alone, no rail, and the rest to add", async ({ page }) => {
    await onboardedOn(page, SATURDAY);
    // Saturday: knee rehab, no metcon, no Zone 2, no lifting. Wednesday's session to carry from.
    await settingsWith(page, (s) => {
      const schedule = s.schedule as { metcon: boolean[]; zone2: boolean[] };
      return {
        ...s,
        schedule: { ...schedule, metcon: schedule.metcon.map((v, i) => (i === 6 ? false : v)) },
        rehab: { programs: [{ ...KNEE, days: [false, true, false, true, false, true, true] }] },
      };
    });
    await call(page, "PUT", "/api/sessions/2026-10-28", {
      date: "2026-10-28",
      label: "Legs",
      cycle: null,
      week: null,
      deload: false,
      primaryMaxLb: null,
      blocks: await rehabBlocks(page, true),
      notes: "",
      completedAt: null,
      planSig: null,
    });
    await page.goto("/train");
    await expect(page.getByRole("heading", { level: 1, name: "Saturday" })).toBeVisible();
    await expect.poll(() => headings(page)).toEqual(["Rehab"]);
    await expect(rail(page)).toHaveCount(0);
    await expect(dayLine(page)).toHaveText("0 of 1 done · Next: Rehab");
    await expect(section(page, "rehab")).toContainText("Knee rehab · Week 2 of 6");
    expect(await page.locator("[data-add-section]").allTextContents()).toEqual(["Metcon", "Strength", "Zone 2"]);
    await expect(page.getByRole("heading", { level: 2, name: "Strength" })).toHaveCount(0);
    // The notes are there, at the end.
    await expect(page.getByRole("textbox", { name: "Session notes" })).toBeVisible();
    await noOverflow(page);
  });

  test("a rail node jumps to its section and focuses its heading; a folded one opens", async ({ page }) => {
    await onboardedOn(page, MONDAY);
    await seedFullMonday(page);
    await page.goto("/train");
    await expect(section(page, "metcon")).toHaveAttribute("data-state", "done");
    await noCelebration(page);
    await reopenDay(page);
    await expect(page.getByRole("textbox", { name: "Metcon notes" })).toHaveCount(0);

    await rail(page)
      .getByRole("link", { name: /^Zone 2/ })
      .click();
    const zone2Heading = section(page, "zone2").getByRole("heading", { level: 2 });
    await expect(zone2Heading).toBeFocused();
    await expect(zone2Heading).toBeInViewport();
    expect(new URL(page.url()).hash).toBe("#zone2");

    // Back up: Metcon, folded since the day was opened, opens as its node is tapped.
    await page.evaluate(() => window.scrollTo(0, 0));
    await rail(page)
      .getByRole("link", { name: /^Metcon/ })
      .click();
    await expect(section(page, "metcon").getByRole("heading", { level: 2 })).toBeFocused();
    await expect(page.getByRole("textbox", { name: "Metcon notes" })).toBeVisible();

    // Arriving by a link to the section does the same (Today's rows link here).
    await page.goto("/");
    await page.goto("/train#zone2");
    await expect(section(page, "zone2").getByRole("heading", { level: 2 })).toBeFocused();
  });
});

const WEDNESDAY = new Date(2026, 9, 28, 10, 0, 0);
const WEDNESDAY_ISO = "2026-10-28";
const SUNDAY_ISO = "2026-10-25";
const sessionOn = async (page: Page, date: string) => (await serverData(page)).sessions.find((s) => s.date === date) ?? null;

test.describe("the day on Train: what a section is, kept straight", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test.beforeEach(async ({ page }) => flagOn(page));

  test("Log a session anyway beside a plan done early: a session of the day's own, to do — titled by the weekday", async ({ page }) => {
    await onboardedOn(page, WEDNESDAY);
    const { exercises } = await serverData(page);
    const curl = exercises.find((e) => e.category === "accessory")!.id;
    // Wednesday's plan done on Monday ("Do this session today"), finished.
    await call(page, "PUT", `/api/sessions/${MONDAY_ISO}`, {
      date: MONDAY_ISO,
      label: "Wed plan",
      cycle: 1,
      week: 1,
      deload: false,
      primaryMaxLb: null,
      plannedFor: WEDNESDAY_ISO,
      blocks: [{ id: "a", kind: "accessory", exercises: [{ exerciseId: curl, measure: "reps", sets: sets("s", 1, 10, 50, 1) }] }],
      notes: "",
      completedAt: `${MONDAY_ISO}T18:00:00.000Z`,
      planSig: null,
    });
    await page.goto("/train");
    await expect(section(page, "strength")).toHaveAttribute("data-state", "done");
    await section(page, "strength").getByRole("button", { name: "Log a session anyway" }).click();
    // Focus goes on to the new Strength's heading (the button is gone).
    await expect(section(page, "strength").getByRole("heading", { level: 2, name: "Strength" })).toBeFocused();
    await expectSynced(page);
    expect((await sessionOn(page, WEDNESDAY_ISO))?.label).toBe("Extra session");
    await expect(section(page, "strength")).not.toHaveAttribute("data-state", "done");
    await expect(rail(page).getByRole("link", { name: /^Strength/ })).not.toHaveAttribute("aria-label", /^Strength, done/);
    await expect(page.getByRole("heading", { level: 1, name: "Wednesday" })).toBeVisible();
  });

  test("Remove strength keeps the day's notes; its Undo puts strength back; focus goes to the Strength chip", async ({ page }) => {
    await onboardedOn(page, SUNDAY);
    await page.goto("/train");
    await page.getByRole("button", { name: "Add Strength to the day" }).click();
    await expect(section(page, "strength")).toBeVisible();
    const notes = page.getByRole("textbox", { name: "Session notes" });
    await notes.fill("Shoulder felt off — stopped.");
    await page.getByRole("heading", { level: 1 }).click();
    await expectSynced(page);
    await page.getByRole("button", { name: "Remove strength" }).click();
    await expect(toastMessage(page, "Strength removed")).toBeVisible();
    await expect(page.getByRole("button", { name: "Add Strength to the day" })).toBeFocused();
    await expect(section(page, "strength")).toHaveCount(0);
    await expectSynced(page);
    // The notes are the day's, not strength's: a document of notes only, which holds no Strength.
    const kept = (await sessionOn(page, SUNDAY_ISO))!;
    expect(kept.notes).toBe("Shoulder felt off — stopped.");
    expect(kept.label).not.toBe("Extra session");
    await page.reload();
    await expect(section(page, "strength")).toHaveCount(0);
    await expect(page.getByRole("textbox", { name: "Session notes" })).toHaveValue("Shoulder felt off — stopped.");

    // Undo: strength back (the extra session), the notes as they are now.
    await page.getByRole("button", { name: "Add Strength to the day" }).click();
    await page.getByRole("button", { name: "Remove strength" }).click();
    await notes.fill("Shoulder felt off — stopped. Iced it.");
    await page.getByRole("heading", { level: 1 }).click();
    await page.getByRole("region", { name: "Notifications" }).getByRole("button", { name: "Undo" }).last().click();
    await expect(section(page, "strength")).toBeVisible();
    await expectSynced(page);
    const back = (await sessionOn(page, SUNDAY_ISO))!;
    expect(back.label).toBe("Extra session");
    expect(back.notes).toBe("Shoulder felt off — stopped. Iced it.");
  });

  test("a section held only by what was typed in it stays for the life of the page when that is cleared", async ({ page }) => {
    await onboardedOn(page, SUNDAY);
    // Sunday: no metcon planned; notes logged earlier (on Today, or before a reload).
    await call(page, "PUT", `/api/days/${SUNDAY_ISO}`, { metconNotes: "AMRAP 12" });
    await page.goto("/train");
    const metcon = section(page, "metcon");
    await expect(metcon).toBeVisible();
    const chip = page.getByRole("button", { name: "Add Strength to the day" });
    const before = (await chip.boundingBox())!;
    await page.getByRole("textbox", { name: "Metcon notes" }).fill("");
    await page.getByRole("heading", { level: 1 }).click();
    await expectSynced(page);
    await page.waitForTimeout(500);
    await expect(metcon).toBeVisible();
    expect((await chip.boundingBox())!.y, "what's under the field stays put").toBeCloseTo(before.y, 0);
    // A new visit reads the day as it is: nothing holds it any more.
    await page.reload();
    await expect(page.getByRole("button", { name: "Add Strength to the day" })).toBeVisible();
    await expect(section(page, "metcon")).toHaveCount(0);
  });

  test("before the first cycle, notes typed and saved add no Strength section above them", async ({ page }) => {
    await onboardedOn(page, WEDNESDAY);
    const { exercises } = await serverData(page);
    // The program starts next Monday; last Wednesday's accessories are there to carry.
    await settingsWith(page, (s) => ({ ...s, program: { ...(s.program as object), cycleStartDate: "2026-11-02" } }));
    const acc = exercises.find((e) => e.category === "accessory")!.id;
    await call(page, "PUT", "/api/sessions/2026-10-21", {
      date: "2026-10-21",
      label: "Legs",
      cycle: null,
      week: null,
      deload: false,
      primaryMaxLb: null,
      blocks: [{ id: "a", kind: "accessory", exercises: [{ exerciseId: acc, measure: "reps", sets: sets("s", 1, 10, 50, 1) }] }],
      notes: "",
      completedAt: null,
      planSig: null,
    });
    await page.goto("/train");
    // No Strength before the cycle (once the server's copy is in: the device's may still have the old start).
    await expect.poll(() => headings(page)).toEqual(["Metcon", "Zone 2"]);
    const before = await headings(page);
    const notes = page.getByRole("textbox", { name: "Session notes" });
    await notes.scrollIntoViewIfNeeded();
    await notes.click();
    const y0 = (await notes.boundingBox())!.y;
    await page.keyboard.type("Deload week, easy.");
    // Past the notes' save while typing (debounced).
    await page.waitForTimeout(1500);
    expect((await notes.boundingBox())!.y, "the notes stay put while typed in").toBeCloseTo(y0, 0);
    await page.getByRole("heading", { level: 1 }).click();
    await expectSynced(page);
    const saved = (await sessionOn(page, WEDNESDAY_ISO))!;
    expect(saved.notes).toBe("Deload week, easy.");
    expect(saved.blocks).toEqual([]);
    expect(await headings(page), "saving notes adds no Strength section").toEqual(before);
    await page.reload();
    await expect(notes).toHaveValue("Deload week, easy.");
    expect(await headings(page)).toEqual(before);
  });

  test("a past day's added Rehab says Added, not Added for today", async ({ page }) => {
    await onboardedOn(page, MONDAY);
    await settingsWith(page, (s) => ({ ...s, rehab: { programs: [{ ...KNEE, days: [false, false, false, true, false, false, false] }] } }));
    await page.goto("/train/2026-10-22");
    await page.getByRole("button", { name: "Add Rehab to the day" }).click();
    await expect(section(page, "rehab")).toContainText("Knee rehab · Week 1 of 6 · Added");
    await expect(section(page, "rehab")).not.toContainText("Added for today");
  });
});

const SHOTS = process.env.E2E_SHOTS_DIR;

for (const width of [390, 320]) {
  test.describe(`screenshots at ${width}`, () => {
    test.skip(!SHOTS, "E2E_SHOTS_DIR not set");
    test.use({ viewport: { width, height: width === 390 ? 844 : 640 }, deviceScaleFactor: 2 });
    test.beforeEach(async ({ page }) => flagOn(page));
    const shot = (page: Page, name: string, fullPage = true) =>
      page.screenshot({ path: `${SHOTS}/${name}-${width}.png`, fullPage, animations: "disabled" });

    test("01 and 02: a full Monday mid-workout", async ({ page }) => {
      await onboardedOn(page, MONDAY);
      await seedFullMonday(page);
      await page.goto("/train");
      await expect(page.locator("[data-day-line]")).toHaveText("1 of 4 done · Strength in progress");
      await noCelebration(page);
      await reopenDay(page);
      await page.waitForTimeout(800);
      await shot(page, "02-day-top-and-rail", false);
      await shot(page, "01-full-day-midworkout");
    });

    test("06b and 06: a rest day, then Zone 2 added", async ({ page }) => {
      await onboardedOn(page, SUNDAY);
      await settingsWith(page, (s) => ({ ...s, rehab: { programs: [KNEE] } }));
      await page.goto("/train");
      await expect(page.locator("[data-add-section]")).toHaveCount(4);
      await page.waitForTimeout(500);
      await shot(page, "06b-rest-day", false);
      await page.getByRole("button", { name: "Add Zone 2 to the day" }).click();
      await page.locator("main").click({ position: { x: 5, y: 5 } });
      await page.waitForTimeout(500);
      await shot(page, "06-add-a-section", false);
    });

    test("07: a finished past day", async ({ page }) => {
      await onboardedOn(page, THURSDAY);
      await settingsWith(page, (s) => ({ ...s, rehab: { programs: [KNEE] } }));
      const { exercises } = await serverData(page);
      const squat = exercises.find((e) => e.name === "Back squat")!.id;
      const bss = await exercise(page, "Bulgarian split squat", "accessory", "reps", true);
      const curl = await exercise(page, "Leg curl", "accessory", "reps", true);
      const wheel = await exercise(page, "Ab wheel", "core", "reps", false);
      const side = await exercise(page, "Side plank", "core", "seconds", false);
      const WED = "2026-10-28";
      await call(page, "PUT", `/api/days/${WED}`, {
        metconDone: true,
        metconNotes: "EMOM 12: 10 burpees + 12 KB swings",
        zone2Done: true,
        zone2Minutes: 35,
        zone2Kcal: 312,
        zone2Machine: "row",
      });
      const rehab = (await rehabBlocks(page)).map((b) => ({ ...b, exercises: b.exercises.map((e) => ({ ...e, skipped: true })) }));
      await call(page, "PUT", `/api/sessions/${WED}`, {
        date: WED,
        label: "Legs",
        cycle: 1,
        week: 1,
        deload: false,
        primaryMaxLb: 300,
        blocks: [
          {
            id: "main",
            kind: "primary",
            exercises: [
              {
                exerciseId: squat,
                measure: "reps",
                sets: [done(open("m1", 5, 270)), done(open("m2", 5, 270)), done(open("m3", 5, 270, true), 7)],
              },
            ],
          },
          { id: "bss", kind: "accessory", exercises: [{ exerciseId: bss, measure: "reps", sets: sets("b", 3, 10, 40, 3) }] },
          { id: "curl", kind: "accessory", exercises: [{ exerciseId: curl, measure: "reps", sets: sets("c", 3, 12, 90, 3) }] },
          {
            id: "core",
            kind: "accessory",
            section: "core",
            exercises: [
              { exerciseId: wheel, measure: "reps", sets: sets("w", 3, 10, null, 3) },
              { exerciseId: side, measure: "seconds", sets: sets("s", 3, 30, null, 3) },
            ],
          },
          ...rehab,
        ],
        notes: "Knee felt tight after squats; skipped rehab, will double up Friday.",
        completedAt: `${WED}T18:30:00.000Z`,
        planSig: null,
      });
      await page.goto(`/train/${WED}`);
      await expect(page.locator("[data-day-line]")).toContainText("Day complete");
      await reopenDay(page);
      await page.waitForTimeout(800);
      await shot(page, "07-finished-day");
    });

    test("09: a preview of a future day", async ({ page }) => {
      await onboardedOn(page, MONDAY);
      await seedLastFriday(page);
      await page.goto("/train/2026-10-30");
      await expect(page.locator("[data-day-line]")).toContainText("4 sections planned");
      await page.waitForTimeout(800);
      await shot(page, "09-preview-future-day");
    });
  });
}

/** Last Friday (Oct 23): Carries & pull's accessories and the knee rehab, done; Thursday's Zone 2 on the rower. */
async function seedLastFriday(page: Page) {
  await settingsWith(page, (s) => ({ ...s, rehab: { programs: [KNEE] } }));
  const clean = await exercise(page, "Sandbag clean", "accessory", "reps", true);
  const carry = await exercise(page, "Farmer's carry", "accessory", "reps", true);
  const { exercises } = await serverData(page);
  const pull = exercises.find((e) => e.name === "Pull-up")!.id;
  await call(page, "PUT", "/api/sessions/2026-10-23", {
    date: "2026-10-23",
    label: "Carries & pull",
    cycle: null,
    week: null,
    deload: false,
    primaryMaxLb: null,
    blocks: [
      { id: "sb", kind: "accessory", exercises: [{ exerciseId: clean, measure: "reps", sets: sets("a", 5, 5, 150, 5) }] },
      { id: "fc", kind: "accessory", exercises: [{ exerciseId: carry, measure: "reps", sets: sets("b", 4, 40, 100, 4) }] },
      { id: "pu", kind: "accessory", exercises: [{ exerciseId: pull, measure: "reps", sets: sets("c", 3, 8, null, 3) }] },
      ...(await rehabBlocks(page, true)),
    ],
    notes: "",
    completedAt: "2026-10-23T18:30:00.000Z",
    planSig: null,
  });
  await call(page, "PUT", "/api/days/2026-10-22", { zone2Done: true, zone2Minutes: 30, zone2Machine: "row" });
}
