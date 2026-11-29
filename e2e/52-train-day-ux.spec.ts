/**
 * The day on Train, kept clean (SPEC §6.7): progress said once (the rail counts,
 * the hairline fills, no count beside it, no count in the day line); one skip vocabulary (the
 * action is always "Skip", the state NOT TODAY only once skipped); the Finish guardrail's words
 * ("8 sets left: …", "Finish, skip the rest" / "Keep going", on one line each at 320); finishing
 * Strength turns it into the head's lit check with a quiet "Strength complete · Reopen" row that
 * never pushes the next section down, and finishing moves nothing on the page — what a finished day
 * no longer offers ("+ Exercise", Reorder, an empty Core) goes at the day's next fold moment, and what a
 * Reopen brings back comes at the fold moment after the Reopen ("+ Exercise" waits under Finish meanwhile): it moves nothing above it; a
 * past day offers none of it; a past day says what wasn't done; a rest day says what was added; no "← Today" chip and no
 * footnote under Add to the day; a folded section takes little room.
 *
 * With E2E_SHOTS_DIR set, the last group saves screenshots at 390 and 320 (deviceScaleFactor 2):
 * a full Monday mid-workout, a finished day, a past day, a rest day with Zone 2 added, a preview.
 */
import type { Page } from "@playwright/test";
import { APP_HEADERS, expect, MONDAY, MONDAY_ISO, onboardedOn, pageOverflow, serverData, SUNDAY, test } from "./helpers";

const TUESDAY = new Date(2026, 9, 27, 10, 0, 0);
const THURSDAY = new Date(2026, 9, 29, 10, 0, 0);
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

async function settingsWith(page: Page, fn: (s: Record<string, unknown>) => Record<string, unknown>) {
  const { settings } = await serverData(page);
  await call(page, "PUT", "/api/settings", fn(settings as unknown as Record<string, unknown>));
}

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

/** The knee rehab blocks: a superset, a step-down and a tibialis raise (11 sets). */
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
 * The Monday mid-workout: Fran done, Push with bench 3 of 4 sets in and the incline press 2 of 3,
 * Core untouched, the knee rehab planned and Zone 2 to do.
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

/** Wednesday Oct 28, finished: metcon and Zone 2 done, Legs finished with a beaten AMRAP, rehab Not today. */
async function seedFinishedWednesday(page: Page) {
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
  return WED;
}

/** Last Friday (Oct 23): Carries & pull with the knee rehab, done; Thursday's Zone 2 on the rower. */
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

/**
 * The Monday with every strength set logged and nothing in Core (Core empty: its "+ Exercise" and the
 * empty-state line are all it shows), Fran done, the knee rehab planned and Zone 2 to do.
 */
async function seedMondayAllLogged(page: Page) {
  await settingsWith(page, (s) => ({ ...s, rehab: { programs: [KNEE] } }));
  const { exercises } = await serverData(page);
  const bench = exercises.find((e) => e.name === "Bench press")!.id;
  const incline = await exercise(page, "Incline DB press", "accessory", "reps", true);
  const fly = await exercise(page, "Cable fly", "accessory", "reps", true);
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
            sets: [done(open("m1", 6, 170)), done(open("m2", 8, 160)), done(open("m3", 10, 150)), done(open("m4", 12, 140, true))],
          },
        ],
      },
      { id: "inc", kind: "accessory", exercises: [{ exerciseId: incline, measure: "reps", sets: sets("i", 3, 10, 50, 3) }] },
      { id: "fly", kind: "accessory", exercises: [{ exerciseId: fly, measure: "reps", sets: sets("f", 3, 12, 25, 3) }] },
      ...(await rehabBlocks(page)),
    ],
    notes: "",
    completedAt: null,
    planSig: null,
  });
}

/** Where the Finish area and what is under it sit on the page (not on the screen: the page may scroll). */
const placesOnPage = (page: Page) =>
  page.evaluate(() => {
    const top = (el: Element | null) => (el ? Math.round(el.getBoundingClientRect().top + window.scrollY) : null);
    return {
      finish: top(document.querySelector("#strength [data-finish-button], #strength [data-recap]")),
      rehab: top(document.getElementById("rehab")),
      zone2: top(document.getElementById("zone2")),
      end: top(document.querySelector("[data-fold-end]")),
    };
  });

/** Leave the day and come back: the moment done sections fold. */
async function reopenDay(page: Page) {
  await page.getByRole("button", { name: "Previous day" }).click();
  await page.getByRole("button", { name: "Next day" }).click();
  await page.evaluate(() => window.scrollTo(0, 0));
}

async function noCelebration(page: Page) {
  await page.waitForTimeout(1200);
  await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 15_000 });
}

const rail = (page: Page) => page.getByRole("navigation", { name: "The day's sections" });
const dayLine = (page: Page) => page.locator("[data-day-line]");
const section = (page: Page, id: string) => page.locator(`[id="${id}"]`);
const subsection = (page: Page, name: string) => page.locator(`[data-subsection="${name}"]`);
/** The day line's text fits its one line (nothing cut short). */
const lineFits = (page: Page) => dayLine(page).evaluate((el) => el.scrollWidth <= el.clientWidth);

async function noOverflow(page: Page) {
  expect(await pageOverflow(page), "nothing sticks out sideways at 390").toBeNull();
  await page.setViewportSize({ width: 320, height: 640 });
  expect(await pageOverflow(page), "nothing sticks out sideways at 320").toBeNull();
  await page.setViewportSize({ width: 390, height: 844 });
}

test.describe("the day on Train, kept clean", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("mid-workout: progress said once, one skip vocabulary, Log next round a quiet action", async ({ page }) => {
    await onboardedOn(page, MONDAY);
    await seedFullMonday(page);
    await page.goto("/train");
    await expect(section(page, "metcon")).toHaveAttribute("data-state", "done");
    await noCelebration(page);
    await reopenDay(page);

    // Where the day is, not how far: the rail counts.
    await expect(dayLine(page)).toHaveText("Strength in progress");
    await expect(rail(page).getByRole("link", { name: "Strength, in progress, 5 of 16 sets" })).toContainText("5/16");
    // Strength's head: no count beside its hairline (still said in words), the plan's label not said again.
    const strength = section(page, "strength");
    const head = strength.locator("[data-section-heading]").locator("..");
    await expect(head).not.toContainText("5/16");
    await expect(head.getByText("5 of 16 sets")).toHaveClass(/sr-only/);
    await expect(strength.locator("[data-hairline]")).toHaveCount(1);
    await expect(head.locator("p")).toHaveText("4,800 lb moved");
    // Rehab untouched: "Skip", never a NOT TODAY that isn't so.
    const rehab = section(page, "rehab");
    await expect(rehab.getByRole("button", { name: "Skip Rehab" })).toHaveText("Skip");
    await expect(rehab.getByText("Not today", { exact: true })).toHaveCount(0);
    // Core's label row: "0/6 · Skip".
    const coreRow = subsection(page, "core").locator("h3").locator("..");
    await expect(coreRow).toContainText("0/6");
    await expect(coreRow.getByRole("button", { name: "Skip Core" })).toHaveText("Skip");
    await expect(coreRow.getByText("Not today", { exact: true })).toHaveCount(0);
    // The line under Finish: just what is left, once Strength has begun.
    await expect(strength.getByRole("button", { name: "Finish strength" })).toHaveAccessibleDescription("11 sets to go");
    // Log next round: a mono text action like "+ set", 44 px to the touch.
    const round = rehab.getByRole("button", { name: "Log next round of Superset B" });
    await expect(round).toHaveClass(/label/);
    expect((await round.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    // Skipped: NOT TODAY, then Bring back.
    await coreRow.getByRole("button", { name: "Skip Core" }).click();
    await expect(coreRow.getByText("Not today", { exact: true })).toBeVisible();
    await expect(subsection(page, "core").getByRole("button", { name: "Bring back Core" })).toBeFocused();
    await noOverflow(page);
  });

  test("Finish with sets left: the question and its buttons on one line each at 320; done, Strength is its head's check and the next section doesn't move", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await onboardedOn(page, MONDAY);
    await seedFullMonday(page);
    await page.goto("/train");
    await expect(section(page, "metcon")).toHaveAttribute("data-state", "done");
    await noCelebration(page);
    const strength = section(page, "strength");
    const finish = strength.getByRole("button", { name: "Finish strength" });
    await finish.scrollIntoViewIfNeeded();
    // From where Finish starts to the next section: what finishing itself adds or takes away (marking
    // the rest Not today folds what was skipped above it, which is no part of this).
    // Both read at once (the page may still be scrolling the recap into view).
    const gap = (from: string) =>
      page.evaluate(
        (sel) => document.getElementById("rehab")!.getBoundingClientRect().top - document.querySelector(sel)!.getBoundingClientRect().top,
        from,
      );
    const before = await gap("#strength [data-finish-button]");
    await finish.click();
    const question = page.getByRole("group", { name: "11 sets left: Main lift 1, Accessories 4, Core 6." });
    await expect(question).toBeVisible();
    for (const name of ["Finish, skip the rest", "Keep going"]) {
      const box = (await question.getByRole("button", { name }).boundingBox())!;
      expect(box.height, `"${name}" on one line at 320`).toBeLessThan(50);
    }
    await question.getByRole("button", { name: "Finish, skip the rest" }).click();
    await expect(page.getByRole("heading", { level: 3, name: "Strength complete" })).toBeFocused();
    // The head: a lit check; no ring, no SETS / MOVED; Reopen a quiet text action.
    await expect(strength).toHaveAttribute("data-state", "done");
    await expect(strength.getByText("Sets", { exact: true })).toHaveCount(0);
    await expect(strength.getByText("Moved", { exact: true })).toHaveCount(0);
    await expect(strength.getByRole("button", { name: "Reopen" })).toHaveClass(/label/);
    // Nothing below moves: the row takes the Finish button's room and its line's.
    const after = await gap("#strength [data-recap]");
    expect(Math.abs(after - before), "the next section stays where it was").toBeLessThanOrEqual(1);
    // Finished: nothing more to add, no Reorder — from the day's next fold moment (the app back in the foreground).
    await expect(strength.getByRole("button", { name: "Add exercise to Accessories" })).toHaveCount(1);
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(strength.getByRole("button", { name: /^Add exercise to/ })).toHaveCount(0);
    await expect(strength.getByRole("button", { name: "Reorder session" })).toHaveCount(0);
    expect(await pageOverflow(page)).toBeNull();
  });

  test("Finish strength moves nothing on the page: + Exercise, Reorder and the empty Core go at the next fold moment, Reopen moves nothing above it; past days never show them", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await onboardedOn(page, MONDAY);
    await seedMondayAllLogged(page);
    await page.goto("/train");
    await expect(section(page, "metcon")).toHaveAttribute("data-state", "done");
    await noCelebration(page);
    const strength = section(page, "strength");
    // Mid-day, every set in: Core empty (its "+ Exercise" and the line saying where core work comes from).
    await expect(subsection(page, "core")).toBeVisible();
    await expect(strength.getByRole("button", { name: /^Add exercise to/ })).toHaveCount(2);
    await expect(strength.getByRole("button", { name: "Reorder session" })).toHaveCount(1);
    const finish = strength.getByRole("button", { name: "Finish strength" });
    await finish.scrollIntoViewIfNeeded();
    const before = await placesOnPage(page);
    const scrolled = await page.evaluate(() => window.scrollY);
    await finish.click();
    await expect(page.getByRole("heading", { level: 3, name: "Strength complete" })).toBeFocused();
    await expect(strength).toHaveAttribute("data-state", "done");
    // Nothing on the page moved: not the Finish area, not anything under it (W3 R8: hiding the empty Core and the
    // controls at once moved it all up 188 px), and nothing above it went from under the thumb.
    const after = await placesOnPage(page);
    for (const key of ["finish", "rehab", "zone2", "end"] as const)
      expect(Math.abs(after[key]! - before[key]!), `${key} stays where it was on the page`).toBeLessThanOrEqual(1);
    await expect(subsection(page, "core")).toBeVisible();
    await expect(strength.getByRole("button", { name: /^Add exercise to/ })).toHaveCount(2);
    await expect(strength.getByRole("button", { name: "Reorder session" })).toHaveCount(1);
    // The screen didn't scroll either: the recap, where the button was, is already clear of the dock.
    await page.waitForTimeout(600);
    expect(Math.abs((await page.evaluate(() => window.scrollY)) - scrolled), "finishing doesn't scroll").toBeLessThanOrEqual(1);

    // The app back in the foreground: a fold moment. Now it reads as the record.
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(subsection(page, "core")).toHaveCount(0);
    await expect(strength.getByRole("button", { name: /^Add exercise to/ })).toHaveCount(0);
    await expect(strength.getByRole("button", { name: "Reorder session" })).toHaveCount(0);
    // The record's "Strength complete" row is just itself: the next section follows at the section rhythm.
    const rhythm = await page.evaluate(() => {
      const box = (el: Element | null) => el!.getBoundingClientRect();
      return {
        afterRecap: box(document.getElementById("rehab")).top - box(document.querySelector("#strength [data-recap]")).bottom,
        betweenSections: box(document.getElementById("strength")).top - box(document.getElementById("metcon")).bottom,
      };
    });
    expect(Math.abs(rhythm.afterRecap - rhythm.betweenSections), "no empty room under Strength complete").toBeLessThanOrEqual(1);
    // Reopen moves nothing above it: the record's layout stays until the next fold moment (Finish where Reopen
    // was, on the page and on the screen), and "+ Exercise" waits under Finish.
    const reopenAt = await placesOnPage(page);
    const reopenScroll = await page.evaluate(() => window.scrollY);
    await strength.getByRole("button", { name: "Reopen" }).click();
    await expect(strength.getByRole("button", { name: "Finish strength" })).toBeFocused();
    await page.waitForTimeout(600);
    expect(Math.abs((await placesOnPage(page)).finish! - reopenAt.finish!), "Finish takes Reopen's place on the page").toBeLessThanOrEqual(
      1,
    );
    expect(Math.abs((await page.evaluate(() => window.scrollY)) - reopenScroll), "and on the screen").toBeLessThanOrEqual(1);
    await expect(subsection(page, "core")).toHaveCount(0);
    await expect(strength.getByRole("button", { name: "Reorder session" })).toHaveCount(0);
    const addUnder = strength.locator("[data-reopened-add]").getByRole("button", { name: "Add exercise to Accessories" });
    await expect(addUnder).toBeVisible();
    await expect(strength.getByRole("button", { name: /^Add exercise to/ })).toHaveCount(1);
    expect((await addUnder.boundingBox())!.y).toBeGreaterThan(
      (await strength.getByRole("button", { name: "Finish strength" }).boundingBox())!.y,
    );
    // Finished again before that moment: nothing moves (the recap takes the room Finish took).
    const refinishAt = await placesOnPage(page);
    await strength.getByRole("button", { name: "Finish strength" }).click();
    await expect(page.getByRole("heading", { level: 3, name: "Strength complete" })).toBeFocused();
    const refinished = await placesOnPage(page);
    for (const key of ["finish", "rehab", "zone2", "end"] as const)
      expect(Math.abs(refinished[key]! - refinishAt[key]!), `${key} stays where it was on the page`).toBeLessThanOrEqual(1);
    // Reopened, then the next fold moment: today's work again, every control in its place.
    await strength.getByRole("button", { name: "Reopen" }).click();
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(subsection(page, "core")).toBeVisible();
    await expect(strength.getByRole("button", { name: /^Add exercise to/ })).toHaveCount(2);
    await expect(strength.locator("[data-reopened-add]")).toHaveCount(0);
    // Finished again, the day opened again later: the record from the start.
    await strength.getByRole("button", { name: "Finish strength" }).click();
    await expect(page.getByRole("heading", { level: 3, name: "Strength complete" })).toBeVisible();
    await reopenDay(page);
    await expect(section(page, "strength").getByRole("button", { name: /^Add exercise to/ })).toHaveCount(0);
    await expect(subsection(page, "core")).toHaveCount(0);
    // A past day: never, finished or not.
    await page.clock.setSystemTime(TUESDAY);
    await page.goto(`/train/${MONDAY_ISO}`);
    await expect(section(page, "strength")).toBeVisible();
    await expect(section(page, "strength").getByRole("button", { name: /^Add exercise to/ })).toHaveCount(0);
  });

  test("a finished past day: DAY COMPLETE, the AMRAP in gold in the head, no + Exercise or Reorder, folded sections close together", async ({
    page,
  }) => {
    await onboardedOn(page, THURSDAY);
    const wed = await seedFinishedWednesday(page);
    await page.goto(`/train/${wed}`);
    await expect(dayLine(page)).toHaveText("Day complete · Rehab not today");
    await reopenDay(page);
    // No "← Today" chip: the date bar goes back.
    await expect(page.getByRole("link", { name: "← Today" })).toHaveCount(0);
    const strength = section(page, "strength");
    await expect(strength.getByText("AMRAP +2 reps")).toHaveClass(/text-gold/);
    await expect(page.getByRole("button", { name: /^Add exercise to/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Reorder session" })).toHaveCount(0);
    // A folded Metcon takes little room: from the rail to Strength's head.
    const metcon = (await section(page, "metcon").boundingBox())!;
    const next = (await strength.boundingBox())!;
    expect(next.y - metcon.y, "a folded section and the gap after it").toBeLessThan(140);
    await noOverflow(page);
  });

  test("a past day says what wasn't done, on one line at 320; nothing logged says so", async ({ page }) => {
    await onboardedOn(page, TUESDAY);
    await settingsWith(page, (s) => ({ ...s, rehab: { programs: [KNEE] } }));
    await call(page, "PUT", `/api/days/${MONDAY_ISO}`, { metconDone: true, metconNotes: "AMRAP 20" });
    await page.goto(`/train/${MONDAY_ISO}`);
    await expect(dayLine(page)).toHaveText("Not done: Strength, Zone 2");
    await expect(rail(page).getByRole("link", { name: "Rehab, not set up" })).toBeVisible();
    await page.setViewportSize({ width: 320, height: 640 });
    expect(await lineFits(page)).toBe(true);
    // Nothing logged at all.
    await call(page, "PUT", `/api/days/${MONDAY_ISO}`, { metconDone: false, metconNotes: null });
    await page.reload();
    await expect(dayLine(page)).toHaveText("Nothing logged");
    // An empty Core on a past day isn't there; nothing to add to Strength.
    await expect(subsection(page, "core")).toHaveCount(0);
    await expect(section(page, "strength").getByRole("button", { name: /^Add exercise to/ })).toHaveCount(0);
    expect(await pageOverflow(page)).toBeNull();
  });

  test("a rest day with Zone 2 added: the day line says so; no footnote under the chips", async ({ page }) => {
    await onboardedOn(page, SUNDAY);
    await page.goto("/train");
    await expect(page.getByText(/don't change the plan or the streak/)).toBeHidden();
    await expect(page.getByRole("button", { name: "Add Zone 2 to the day" })).toHaveAccessibleDescription(
      "Logged like a planned section. It doesn't change the plan or the streak.",
    );
    await page.getByRole("button", { name: "Add Zone 2 to the day" }).click();
    await expect(dayLine(page)).toHaveText("Rest day · Zone 2 added");
    await noOverflow(page);
  });

  test("a preview: the rehab says where it carries from; no ← Today chip", async ({ page }) => {
    await onboardedOn(page, MONDAY);
    await seedLastFriday(page);
    await page.goto("/train/2026-10-30");
    await expect(dayLine(page)).toHaveText("Preview4 sections planned");
    await expect(section(page, "rehab")).toContainText("Knee rehab · Week 2 · from Oct 23's session");
    await expect(page.getByRole("link", { name: "← Today" })).toHaveCount(0);
    await noOverflow(page);
  });
});

const SHOTS = process.env.E2E_SHOTS_DIR;

for (const width of [390, 320]) {
  test.describe(`screenshots at ${width}`, () => {
    test.skip(!SHOTS, "E2E_SHOTS_DIR not set");
    test.use({ viewport: { width, height: width === 390 ? 844 : 640 }, deviceScaleFactor: 2 });
    const shot = (page: Page, name: string, fullPage = true) =>
      page.screenshot({ path: `${SHOTS}/${name}-${width}.png`, fullPage, animations: "disabled" });

    test("a full Monday mid-workout", async ({ page }) => {
      await onboardedOn(page, MONDAY);
      await seedFullMonday(page);
      await page.goto("/train");
      await expect(dayLine(page)).toHaveText("Strength in progress");
      await noCelebration(page);
      await reopenDay(page);
      await page.waitForTimeout(800);
      await shot(page, "01-top", false);
      await shot(page, "01-monday-midworkout");
      // Finished, as the page is in use.
      const finish = section(page, "strength").getByRole("button", { name: "Finish strength" });
      await finish.click();
      await page.getByRole("button", { name: "Finish, skip the rest" }).click();
      await expect(page.getByRole("heading", { level: 3, name: "Strength complete" })).toBeFocused();
      await page.waitForTimeout(800);
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await shot(page, "02-monday-strength-finished");
    });

    test("a finished day", async ({ page }) => {
      await onboardedOn(page, THURSDAY);
      const wed = await seedFinishedWednesday(page);
      await page.goto(`/train/${wed}`);
      await expect(dayLine(page)).toContainText("Day complete");
      await reopenDay(page);
      await page.waitForTimeout(800);
      await shot(page, "03-finished-day");
    });

    test("a past day", async ({ page }) => {
      await onboardedOn(page, TUESDAY);
      await settingsWith(page, (s) => ({ ...s, rehab: { programs: [KNEE] } }));
      await call(page, "PUT", `/api/days/${MONDAY_ISO}`, { metconDone: true, metconNotes: "AMRAP 20: 5 pull-ups, 10 push-ups, 15 squats" });
      await page.goto(`/train/${MONDAY_ISO}`);
      await expect(dayLine(page)).toContainText("Not done");
      await reopenDay(page);
      await page.waitForTimeout(800);
      await shot(page, "04-past-day");
    });

    test("a rest day with Zone 2 added", async ({ page }) => {
      await onboardedOn(page, SUNDAY);
      await settingsWith(page, (s) => ({ ...s, rehab: { programs: [KNEE] } }));
      await page.goto("/train");
      await page.getByRole("button", { name: "Add Zone 2 to the day" }).click();
      await page.locator("main").click({ position: { x: 5, y: 5 } });
      await page.waitForTimeout(600);
      await shot(page, "05-rest-day-zone2-added");
    });

    test("a preview", async ({ page }) => {
      await onboardedOn(page, MONDAY);
      await seedLastFriday(page);
      await page.goto("/train/2026-10-30");
      await expect(dayLine(page)).toContainText("4 sections planned");
      await page.waitForTimeout(800);
      await shot(page, "06-preview");
    });
  });
}
