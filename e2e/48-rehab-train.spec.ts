/**
 * The Rehab section on Train (the training day, flag `trainDay`; SPEC §6.8): "Knee rehab · 6
 * weeks · M/W/F". Monday's first session is set up from "+ Exercise" (3 × default), and Wednesday
 * starts from it as a live draft that saves with its first edit; a superset logs a round from
 * under its members and starts the rest timer; Not today and Bring back (its Undo while the toast
 * is up); and rehab logged on a day without strength — or alone on a lifting day — never finishes
 * Strength, so it never closes the Lift.
 */
import type { Page } from "@playwright/test";
import {
  APP_HEADERS,
  expect,
  expectSynced,
  MONDAY,
  MONDAY_ISO,
  notifications,
  onboardedOn,
  serverData,
  test,
  toastMessage,
} from "./helpers";

const FLAGS_KEY = "strawvine:flags";
const WEDNESDAY = new Date(2026, 9, 28, 10, 0, 0);
const WEDNESDAY_ISO = "2026-10-28";
const SATURDAY = new Date(2026, 9, 31, 10, 0, 0);
const SATURDAY_ISO = "2026-10-31";
const MWF = [false, true, false, true, false, true, false];
/** Knee rehab from the Monday before the suite's (Oct 19): Mon Oct 26 is in its week 2. */
const KNEE = { id: "knee", name: "Knee rehab", start: "2026-10-19", weeks: 6, days: MWF, carry: "last" };

const rehab = (page: Page) => page.locator("#rehab");
const sessionOn = async (page: Page, date: string) => (await serverData(page)).sessions.find((s) => s.date === date) ?? null;
/** The exercises a part of the page lists, in order (each exercise's options button). */
const names = (scope: ReturnType<Page["locator"]>) =>
  scope.locator('[data-control="options"]').evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")!.replace(/ options$/, "")));

async function call(page: Page, method: string, path: string, data?: unknown) {
  const res = await page.request.fetch(path, {
    method,
    headers: { "cache-control": "no-cache", ...APP_HEADERS },
    ...(data !== undefined ? { data } : {}),
  });
  expect(res.ok(), `${method} ${path} → ${res.status()}`).toBe(true);
  return res.status() === 204 ? null : res.json();
}

/** The rehab block in settings, and the knee exercises in the library. */
async function seedRehab(page: Page, program: object = KNEE) {
  const { settings } = await serverData(page);
  await call(page, "PUT", "/api/settings", { ...settings, rehab: { programs: [program] } });
  const make = (name: string, measure: string, weighted = false) =>
    call(page, "POST", "/api/exercises", { name, category: "accessory", measure, weighted });
  const squat = await make("Spanish squat hold", "seconds");
  const tke = await make("Terminal knee extension", "reps");
  const stepDown = await make("Step-down", "reps", true);
  return { squat: squat.id as number, tke: tke.id as number, stepDown: stepDown.id as number };
}

const open = (id: string, reps: number) => ({
  id,
  targetReps: reps,
  targetWeight: null,
  reps: null,
  weight: null,
  done: false,
  amrap: false,
  appliedProgressionLb: null,
});

/** Last Friday's session (its rehab only): a superset and a single, which Monday carries — or (`single`) the knee extension alone. */
async function seedLastFriday(page: Page, ids: { squat: number; tke: number; stepDown: number }, single = false) {
  const done = (id: string, reps: number) => ({ ...open(id, reps), reps, done: true });
  await call(page, "PUT", "/api/sessions/2026-10-23", {
    date: "2026-10-23",
    label: "Carries & pull",
    cycle: null,
    week: null,
    deload: false,
    primaryMaxLb: null,
    notes: "",
    planSig: null,
    completedAt: null,
    blocks: single
      ? [{ id: "one", kind: "rehab", rehab: "knee", exercises: [{ exerciseId: ids.tke, measure: "reps", sets: [done("t1", 15)] }] }]
      : [
          {
            id: "ss",
            kind: "rehab",
            rehab: "knee",
            exercises: [
              { exerciseId: ids.squat, measure: "seconds", sets: [done("s1", 45), done("s2", 45)] },
              { exerciseId: ids.tke, measure: "reps", sets: [done("t1", 15), done("t2", 15)] },
            ],
          },
          { id: "sd", kind: "rehab", rehab: "knee", exercises: [{ exerciseId: ids.stepDown, measure: "reps", sets: [done("d1", 10)] }] },
        ],
  });
}

test.describe("with the training day", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript((key) => window.localStorage.setItem(key, "trainDay"), FLAGS_KEY);
    await onboardedOn(page, MONDAY);
  });

  test("Monday's first session is set up from + Exercise; Wednesday starts from it", async ({ page }) => {
    await seedRehab(page);
    await page.goto("/train");
    await expect(rehab(page).getByRole("heading", { level: 2, name: "Rehab" })).toBeVisible();
    await expect(rehab(page)).toContainText("Knee rehab · Week 2 of 6");
    // Not set up: nothing to carry yet.
    await expect(rehab(page).locator("[data-rehab-empty]")).toBeVisible();
    await expect(rehab(page).getByRole("button", { name: "Skip Rehab" })).toHaveCount(0);

    await rehab(page).getByRole("button", { name: "Add exercise to Rehab" }).click();
    const sheet = page.getByRole("dialog", { name: "Add to Rehab" });
    await sheet.getByRole("textbox", { name: "Search or create exercise" }).fill("Spanish");
    await sheet.getByRole("button", { name: /^Spanish squat hold/ }).click();
    // Never done: three sets at the measure's default.
    await expect(rehab(page).getByRole("list", { name: "Spanish squat hold sets" }).getByRole("listitem")).toHaveCount(3);
    await rehab(page)
      .getByRole("button", { name: /^Spanish squat hold set 1:/ })
      .click();
    await expect(page.getByRole("group", { name: "Rest timer" })).toBeVisible();
    await expect(rehab(page)).toContainText("1 of 3 sets");
    await expectSynced(page);
    const monday = (await sessionOn(page, MONDAY_ISO))!;
    const kneeBlocks = monday.blocks.filter((b) => b.kind === "rehab");
    expect(kneeBlocks).toHaveLength(1);
    expect(kneeBlocks[0]!.rehab).toBe("knee");
    expect(kneeBlocks[0]!.exercises[0]!.sets.map((s) => s.done)).toEqual([true, false, false]);
    // Rehab doesn't finish strength.
    expect(monday.completedAt).toBeNull();

    // Wednesday: a live draft from Monday's session — nothing saved until its first edit.
    await page.clock.setSystemTime(WEDNESDAY);
    await page.goto("/train");
    await expect(rehab(page)).toContainText("Knee rehab · Week 2 of 6");
    await expect.poll(() => names(rehab(page))).toEqual(["Spanish squat hold"]);
    await expect(rehab(page).getByRole("button", { name: "Skip Rehab" })).toBeVisible();
    expect(await sessionOn(page, WEDNESDAY_ISO)).toBeNull();
    // An edit of something else (the notes) doesn't save the rehab draft with it.
    const notes = page.getByRole("textbox", { name: "Session notes" });
    await notes.scrollIntoViewIfNeeded();
    await notes.tap();
    await page.keyboard.type("knee felt good", { delay: 20 });
    await expect.poll(async () => (await sessionOn(page, WEDNESDAY_ISO))?.notes).toBe("knee felt good");
    expect((await sessionOn(page, WEDNESDAY_ISO))!.blocks.some((b) => b.kind === "rehab")).toBe(false);
    await notes.blur();
    await expect.poll(() => names(rehab(page))).toEqual(["Spanish squat hold"]);
    // Its own first edit saves it.
    await rehab(page)
      .getByRole("button", { name: /^Spanish squat hold set 1:/ })
      .click();
    await expectSynced(page);
    const wednesday = (await sessionOn(page, WEDNESDAY_ISO))!;
    const carried = wednesday.blocks.filter((b) => b.kind === "rehab");
    expect(carried.map((b) => b.rehab)).toEqual(["knee"]);
    expect(carried[0]!.exercises[0]!.sets.map((s) => s.done)).toEqual([true, false, false]);
  });

  test("a superset round from under its members; Not today and Bring back", async ({ page }) => {
    const ids = await seedRehab(page);
    await seedLastFriday(page, ids);
    await page.goto("/train");
    await expect.poll(() => names(rehab(page))).toEqual(["Spanish squat hold", "Terminal knee extension", "Step-down"]);
    await expect(rehab(page).getByRole("button", { name: "Manage Superset A" })).toBeVisible();

    await rehab(page).getByRole("button", { name: "Log next round of Superset A" }).click();
    await expect(toastMessage(page, "Superset A · round logged")).toBeVisible();
    await expect(page.getByRole("group", { name: "Rest timer" })).toBeVisible();
    await expect(rehab(page)).toContainText("2 of 5 sets");
    await expectSynced(page);
    let monday = (await sessionOn(page, MONDAY_ISO))!;
    const superset = monday.blocks.find((b) => b.kind === "rehab" && b.exercises.length === 2)!;
    expect(superset.rehab).toBe("knee");
    expect(superset.exercises.map((e) => e.sets.map((s) => s.done))).toEqual([
      [true, false],
      [true, false],
    ]);

    // A rehab section with something logged has no Not today: take the round back first.
    await expect(rehab(page).getByRole("button", { name: "Skip Rehab" })).toHaveCount(0);
    await notifications(page).getByRole("button", { name: "Undo" }).last().click();
    await expect(rehab(page).getByRole("button", { name: "Skip Rehab" })).toBeVisible();

    await rehab(page).getByRole("button", { name: "Skip Rehab" }).click();
    await expect(toastMessage(page, "Rehab: not today")).toBeVisible();
    await expect(rehab(page).getByText("Spanish squat hold · Terminal knee extension · Step-down", { exact: true })).toBeVisible();
    await expect(rehab(page).getByRole("button", { name: "Bring back Rehab" })).toBeFocused();
    await expectSynced(page);
    monday = (await sessionOn(page, MONDAY_ISO))!;
    expect(monday.blocks.filter((b) => b.kind === "rehab").flatMap((b) => b.exercises.map((e) => !!e.skipped))).toEqual([true, true, true]);
    // Strength untouched.
    expect(monday.blocks.filter((b) => b.kind !== "rehab").some((b) => b.skipped || b.exercises.some((e) => e.skipped))).toBe(false);

    await rehab(page).getByRole("button", { name: "Bring back Rehab" }).click();
    await expect.poll(() => names(rehab(page))).toEqual(["Spanish squat hold", "Terminal knee extension", "Step-down"]);
    await expect(rehab(page).getByRole("button", { name: "Skip Rehab" })).toBeFocused();
    await expectSynced(page);
    // Bring back while its toast is up is the Undo: the day had no session, and has none again (the live draft).
    expect(await sessionOn(page, MONDAY_ISO)).toBeNull();
  });

  test("the live draft and its Undos: only what was undone goes — a main-lift set logged since stays; the day is a draft again", async ({
    page,
  }) => {
    const ids = await seedRehab(page);
    await seedLastFriday(page, ids);
    await page.goto("/train");
    await expect(rehab(page).getByRole("button", { name: "Log next round of Superset A" })).toBeVisible();
    expect(await sessionOn(page, MONDAY_ISO)).toBeNull();
    await rehab(page).getByRole("button", { name: "Log next round of Superset A" }).click();
    await expect(toastMessage(page, "Superset A · round logged")).toBeVisible();
    // A main-lift set logged while that toast is up.
    await page.getByRole("button", { name: /^Bench press set 1:/ }).click();
    await expectSynced(page);
    // Undo the round: only the round goes; the rehab is its live draft again.
    await notifications(page).getByRole("button", { name: "Undo" }).last().click();
    await expectSynced(page);
    let monday = (await sessionOn(page, MONDAY_ISO))!;
    expect(monday, "the session holding the logged main-lift set").not.toBeNull();
    expect(monday.blocks.find((b) => b.kind === "primary")!.exercises[0]!.sets[0]!.done).toBe(true);
    expect(monday.blocks.filter((b) => b.kind === "rehab")).toEqual([]);
    await expect.poll(() => names(rehab(page))).toEqual(["Spanish squat hold", "Terminal knee extension", "Step-down"]);

    // Skip on the draft, then its Undo: nothing of the rehab is left saved.
    await rehab(page).getByRole("button", { name: "Skip Rehab" }).click();
    await expect(toastMessage(page, "Rehab: not today")).toBeVisible();
    await expectSynced(page);
    expect((await sessionOn(page, MONDAY_ISO))!.blocks.filter((b) => b.kind === "rehab")).toHaveLength(2);
    await notifications(page).getByRole("button", { name: "Undo" }).last().click();
    await expect(rehab(page).getByRole("button", { name: "Skip Rehab" })).toBeVisible();
    await expectSynced(page);
    monday = (await sessionOn(page, MONDAY_ISO))!;
    expect(
      monday.blocks.filter((b) => b.kind === "rehab"),
      "rehab stays a live draft",
    ).toEqual([]);
    expect(monday.blocks.find((b) => b.kind === "primary")!.exercises[0]!.sets[0]!.done).toBe(true);
  });

  test("Skip Rehab on a day with no session, then Undo: no session is left", async ({ page }) => {
    const ids = await seedRehab(page);
    await seedLastFriday(page, ids);
    await page.goto("/train");
    await rehab(page).getByRole("button", { name: "Skip Rehab" }).click();
    await expect(toastMessage(page, "Rehab: not today")).toBeVisible();
    await expectSynced(page);
    expect(await sessionOn(page, MONDAY_ISO)).not.toBeNull();
    await notifications(page).getByRole("button", { name: "Undo" }).last().click();
    await expect(rehab(page).getByRole("button", { name: "Skip Rehab" })).toBeFocused();
    await expectSynced(page);
    expect(await sessionOn(page, MONDAY_ISO), "the day is a draft again").toBeNull();
  });

  test("Remove on the draft's only exercise: the rehab is set up, empty — after a reload too; Undo brings the draft back", async ({
    page,
  }) => {
    const ids = await seedRehab(page);
    await seedLastFriday(page, ids, true);
    await page.goto("/train");
    await expect.poll(() => names(rehab(page))).toEqual(["Terminal knee extension"]);
    await rehab(page).getByRole("button", { name: "Terminal knee extension options" }).click();
    const sheet = page.getByRole("dialog", { name: "Terminal knee extension" });
    // Rehab's next session carries from its last one with a set logged, not from a weekday's.
    await expect(sheet.getByRole("button", { name: /^Remove/ })).toHaveText("Remove from this session");
    await sheet.getByRole("button", { name: /^Remove/ }).click();
    await expect(toastMessage(page, "Terminal knee extension removed")).toBeVisible();
    await page.waitForTimeout(500);
    expect(await names(rehab(page)), "the exercise removed is gone").toEqual([]);
    await expect(rehab(page).locator("[data-rehab-empty]")).toBeVisible();
    await expectSynced(page);
    expect((await sessionOn(page, MONDAY_ISO))!.rehabCleared).toEqual(["knee"]);
    await page.reload();
    await expect(rehab(page).locator("[data-rehab-empty]")).toBeVisible();
    expect(await names(rehab(page))).toEqual([]);
    // An exercise added: the rehab holds it, and is no longer cleared.
    await rehab(page).getByRole("button", { name: "Add exercise to Rehab" }).click();
    await page
      .getByRole("dialog", { name: "Add to Rehab" })
      .getByRole("button", { name: /^Spanish squat hold/ })
      .click();
    await expect.poll(() => names(rehab(page))).toEqual(["Spanish squat hold"]);
    await expectSynced(page);
    const monday = (await sessionOn(page, MONDAY_ISO))!;
    expect(monday.rehabCleared).toBeUndefined();
    expect(monday.blocks.filter((b) => b.kind === "rehab").map((b) => b.exercises[0]!.exerciseId)).toEqual([ids.squat]);
  });

  test("a rehab exercise skipped reads as the training day's: Not today · Bring back", async ({ page }) => {
    const ids = await seedRehab(page);
    await seedLastFriday(page, ids);
    await page.goto("/train");
    await rehab(page).getByRole("button", { name: "Step-down options" }).click();
    await page
      .getByRole("dialog", { name: "Step-down" })
      .getByRole("button", { name: /^Skip today/ })
      .click();
    await expect(rehab(page).getByRole("button", { name: "Bring back Step-down" })).toBeVisible();
    await expect(rehab(page).getByRole("button", { name: /^Unskip/ })).toHaveCount(0);
    await rehab(page).getByRole("button", { name: "Bring back Step-down" }).click();
    await expect(rehab(page).getByRole("button", { name: "Step-down options" })).toBeVisible();
    await expectSynced(page);
  });

  test("Undo of Remove on the draft: the draft back, and the day has no session again", async ({ page }) => {
    const ids = await seedRehab(page);
    await seedLastFriday(page, ids, true);
    await page.goto("/train");
    await rehab(page).getByRole("button", { name: "Terminal knee extension options" }).click();
    await page
      .getByRole("dialog", { name: "Terminal knee extension" })
      .getByRole("button", { name: /^Remove/ })
      .click();
    await expect(toastMessage(page, "Terminal knee extension removed")).toBeVisible();
    await notifications(page).getByRole("button", { name: "Undo" }).last().click();
    await expect.poll(() => names(rehab(page))).toEqual(["Terminal knee extension"]);
    await expectSynced(page);
    expect(await sessionOn(page, MONDAY_ISO)).toBeNull();
  });

  test("rehab alone never finishes Strength: a rest day with rehab, and a lifting day with only rehab logged", async ({ page }) => {
    // Saturday is a rest day (no lifting), with the knee planned on it.
    await seedRehab(page, { ...KNEE, days: [false, true, false, true, false, true, true] });

    await page.goto("/train");
    await rehab(page).getByRole("button", { name: "Add exercise to Rehab" }).click();
    await page
      .getByRole("dialog", { name: "Add to Rehab" })
      .getByRole("button", { name: /^Terminal knee extension/ })
      .click();
    await rehab(page)
      .getByRole("button", { name: /^Terminal knee extension set 1:/ })
      .click();
    // Only rehab logged on a lifting day: Finish strength needs a strength set.
    await expect(page.getByRole("button", { name: "Finish strength", exact: true })).toBeDisabled();
    await expectSynced(page);
    expect((await sessionOn(page, MONDAY_ISO))!.completedAt).toBeNull();

    await page.clock.setSystemTime(SATURDAY);
    await page.goto("/train");
    await expect(rehab(page)).toContainText("Knee rehab · Week 2 of 6");
    // No strength on the day: no Strength section, no Finish.
    await expect(page.getByRole("heading", { level: 2, name: "Strength" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Add Strength to the day" })).toBeVisible();
    await expect.poll(() => names(rehab(page))).toEqual(["Terminal knee extension"]);
    for (const n of [1, 2, 3])
      await rehab(page)
        .getByRole("button", { name: new RegExp(`^Terminal knee extension set ${n}:`) })
        .click();
    await expect(rehab(page)).toHaveAttribute("data-state", "done");
    await expect(page.getByRole("button", { name: /^Finish/ })).toHaveCount(0);
    await expectSynced(page);
    const saturday = (await sessionOn(page, SATURDAY_ISO))!;
    expect(saturday.completedAt).toBeNull();
    expect(saturday.blocks.map((b) => b.kind)).toEqual(["rehab"]);
    // After a reload the day still has no Strength (a session holding only rehab doesn't hold it).
    await page.reload();
    await expect(rehab(page).getByRole("heading", { level: 2, name: "Rehab" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "Strength" })).toHaveCount(0);
  });
});
