/**
 * Strength's subsections on the training day (flag `trainDay`, set on this device): Main lift,
 * Accessories and Core (SPEC §6.5). Last Monday — saved before subsections existed — carries into
 * next Monday with its core couplet in Core (the legacy pre-fill rule); a block moves to Core from
 * its options and back through the grouped Reorder sheet; Core "Not today" collapses it to one
 * line, its Undo (and Bring back) put back exactly the flags there were; and Finish strength with
 * sets left offers "Finish — mark the rest not today", which skips only what is untouched.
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
const NEXT_MONDAY = new Date(2026, 10, 2, 10, 0, 0);
const NEXT_MONDAY_ISO = "2026-11-02";

const sub = (page: Page, name: "accessories" | "core" | "main lift") => page.locator(`[data-subsection="${name}"]`);
/** The exercises a part of the page lists, in order (each exercise's options button). */
const names = (scope: { locator: Page["locator"] }) =>
  scope.locator('[data-control="options"]').evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")!.replace(/ options$/, "")));
const nextMonday = async (page: Page) => (await serverData(page)).sessions.find((s) => s.date === NEXT_MONDAY_ISO) ?? null;

const set = (id: string, reps: number, done: boolean) => ({
  id,
  targetReps: reps,
  targetWeight: null,
  reps: done ? reps : null,
  weight: null,
  done,
  amrap: false,
  appliedProgressionLb: null,
});

/** Last Monday as the owner saved it before subsections existed: Rows, the core couplet, Dips. */
async function seedLastMonday(page: Page) {
  const call = async (method: string, path: string, data?: unknown) => {
    const res = await page.request.fetch(path, {
      method,
      headers: { "cache-control": "no-cache", ...APP_HEADERS },
      ...(data !== undefined ? { data } : {}),
    });
    expect(res.ok(), `${method} ${path} → ${res.status()}`).toBe(true);
    return res.json();
  };
  const boot = await call("GET", "/api/bootstrap");
  const bench = boot.exercises.find((e: { name: string }) => e.name === "Bench press");
  const make = (name: string, category: string, measure: string) =>
    call("POST", "/api/exercises", { name, category, measure, weighted: false });
  const rows = await make("Rows", "accessory", "reps");
  const plank = await make("Plank", "core", "seconds");
  const hollow = await make("Hollow hold", "core", "seconds");
  const dips = await make("Dips", "accessory", "reps");
  await call("PUT", `/api/sessions/${MONDAY_ISO}`, {
    date: MONDAY_ISO,
    label: "Push",
    cycle: 1,
    week: 1,
    deload: false,
    primaryMaxLb: 225,
    notes: "",
    planSig: null,
    completedAt: `${MONDAY_ISO}T18:30:00.000Z`,
    blocks: [
      { id: "main", kind: "primary", exercises: [{ exerciseId: bench.id, measure: "reps", sets: [set("m1", 6, true)] }] },
      {
        id: "r",
        kind: "accessory",
        exercises: [{ exerciseId: rows.id, measure: "reps", sets: [set("r1", 10, true), set("r2", 10, true)] }],
      },
      {
        id: "c",
        kind: "accessory",
        exercises: [
          { exerciseId: plank.id, measure: "seconds", sets: [set("p1", 30, true)] },
          { exerciseId: hollow.id, measure: "seconds", sets: [set("h1", 20, true)] },
        ],
      },
      { id: "d", kind: "accessory", exercises: [{ exerciseId: dips.id, measure: "reps", sets: [set("d1", 10, true)] }] },
    ],
  });
  return { rows: rows.id as number, plank: plank.id as number, hollow: hollow.id as number, dips: dips.id as number };
}

async function openNextMonday(page: Page) {
  await page.clock.setSystemTime(NEXT_MONDAY);
  await page.goto("/train");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Push/);
  await expect(page.getByRole("heading", { level: 2, name: "Strength" })).toBeVisible();
}

test.describe("with the training day", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript((key) => window.localStorage.setItem(key, "trainDay"), FLAGS_KEY);
    await onboardedOn(page, MONDAY);
  });

  test("a Monday saved before subsections carries its core couplet into Core; a move to Core and back through the grouped Reorder", async ({
    page,
  }) => {
    const ids = await seedLastMonday(page);
    await openNextMonday(page);

    // The legacy rule: the block made only of core exercises lands in Core; the others stay in order.
    await expect.poll(() => names(sub(page, "accessories"))).toEqual(["Rows", "Dips"]);
    await expect.poll(() => names(sub(page, "core"))).toEqual(["Plank", "Hollow hold"]);
    await expect(sub(page, "core").getByRole("button", { name: "Manage Superset A" })).toBeVisible();
    await expect(sub(page, "core").getByRole("heading", { level: 3, name: "Core" })).toBeVisible();

    // Move to Core, from the exercise's options: it goes with its sets, after the superset.
    await sub(page, "accessories").getByRole("button", { name: "Dips options" }).click();
    await page
      .getByRole("dialog", { name: "Dips" })
      .getByRole("button", { name: /^Move to Core/ })
      .click();
    await expect(toastMessage(page, "Dips moved to Core")).toBeVisible();
    await expect.poll(() => names(sub(page, "accessories"))).toEqual(["Rows"]);
    await expect.poll(() => names(sub(page, "core"))).toEqual(["Plank", "Hollow hold", "Dips"]);
    await expect(page.getByRole("button", { name: "Dips options" })).toBeFocused();
    await expectSynced(page);
    let saved = (await nextMonday(page))!;
    expect(saved.blocks.find((b) => b.exercises[0]?.exerciseId === ids.dips)?.section).toBe("core");

    // The Reorder sheet lists the blocks under ACCESSORIES and CORE; the first of Core moved up crosses back.
    await page.getByRole("button", { name: "Reorder workout" }).click();
    const order = page.getByRole("dialog", { name: "Workout order" });
    await expect(order.locator("[data-order-group=accessories] li")).toHaveText(["Rows"]);
    await expect(order.locator("[data-order-group=core] li")).toHaveText([/^Superset A: Plank.*Hollow hold/, "Dips"]);
    await order.getByRole("button", { name: "Move Superset A up in workout" }).click();
    await expect(order.getByRole("status")).toHaveText("Superset A moved to Accessories, position 2");
    await expect(order.locator("[data-order-group=accessories] li")).toHaveText(["Rows", /^Superset A: Plank.*Hollow hold/]);
    // And the last accessory moved down crosses into Core, at its top.
    await order.getByRole("button", { name: "Move Superset A down in workout" }).click();
    await expect(order.getByRole("status")).toHaveText("Superset A moved to Core, position 1");
    await order.getByRole("button", { name: "Move Rows down in workout" }).click();
    await expect(order.getByRole("status")).toHaveText("Rows moved to Core, position 1");
    await expect(order.locator("[data-order-group=accessories]")).toContainText("Nothing here yet.");
    await page.keyboard.press("Escape");
    await expect.poll(() => names(sub(page, "core"))).toEqual(["Rows", "Plank", "Hollow hold", "Dips"]);
    await expectSynced(page);
    saved = (await nextMonday(page))!;
    // Stored in page order: the main lift, then Core.
    expect(saved.blocks.map((b) => [b.kind, b.section ?? null])).toEqual([
      ["primary", null],
      ["accessory", "core"],
      ["accessory", "core"],
      ["accessory", "core"],
    ]);
  });

  test("Core: Not today and its Undo put back exactly the flags there were; Bring back after the toast clears them", async ({ page }) => {
    await seedLastMonday(page);
    await openNextMonday(page);
    const core = sub(page, "core");
    await expect(core).toContainText("0/2");
    const coreFlags = async () => {
      const saved = await nextMonday(page);
      return saved?.blocks.find((b) => b.section === "core")?.exercises.map((e) => !!e.skipped) ?? null;
    };

    // Hollow hold skipped on its own first (its own ⋯ → Skip today).
    await core.getByRole("button", { name: "Hollow hold options" }).click();
    await page
      .getByRole("dialog", { name: "Hollow hold" })
      .getByRole("button", { name: /^Skip today/ })
      .click();
    await expect(core.getByRole("button", { name: "Unskip Hollow hold" })).toBeVisible();
    await expect.poll(coreFlags).toEqual([false, true]);

    // Core: Not today — one muted line of what it held, Bring back focused.
    await core.getByRole("button", { name: "Not today: Core" }).click();
    await expect(toastMessage(page, "Core: not today")).toBeVisible();
    await expect(core.locator("[data-skipped-row]")).toHaveText(/Plank · Hollow hold/);
    await expect(core.getByRole("button", { name: "Bring back Core" })).toBeFocused();
    await expect(core.locator('[data-control="options"]')).toHaveCount(0);
    await expect.poll(coreFlags).toEqual([true, true]);
    // The rest of Strength is untouched.
    const all = (await nextMonday(page))!;
    expect(
      all.blocks.filter((b) => b.section !== "core").flatMap((b) => [!!b.skipped, ...b.exercises.map((e) => !!e.skipped)]),
    ).not.toContain(true);

    // Undo: exactly what there was — Hollow hold still skipped on its own.
    await notifications(page).getByRole("button", { name: "Undo" }).last().click();
    await expect(core.getByRole("button", { name: "Not today: Core" })).toBeFocused();
    await expect(core.getByRole("button", { name: "Unskip Hollow hold" })).toBeVisible();
    await expect.poll(coreFlags).toEqual([false, true]);

    // Not today again; Bring back while its toast is up does what Undo does.
    await core.getByRole("button", { name: "Not today: Core" }).click();
    await expect.poll(coreFlags).toEqual([true, true]);
    await core.getByRole("button", { name: "Bring back Core" }).click();
    await expect(core.getByRole("button", { name: "Unskip Hollow hold" })).toBeVisible();
    await expect.poll(coreFlags).toEqual([false, true]);

    // Once the toast has gone, Bring back clears every flag of Core.
    await core.getByRole("button", { name: "Not today: Core" }).click();
    await expect(core.locator("[data-skipped-row]")).toBeVisible();
    await page.clock.fastForward(8000);
    await expect(toastMessage(page, "Core: not today")).toHaveCount(0);
    await core.getByRole("button", { name: "Bring back Core" }).click();
    await expect.poll(() => names(core)).toEqual(["Plank", "Hollow hold"]);
    await expect.poll(coreFlags).toEqual([false, false]);
    await expectSynced(page);
  });

  test("Finish strength with sets left: mark the rest not today — only what is untouched is skipped", async ({ page }) => {
    const ids = await seedLastMonday(page);
    await openNextMonday(page);
    // One set of Rows logged; the main lift, Dips and Core untouched.
    await page.getByRole("button", { name: /^Rows set 1:/ }).click();
    await expect(page.locator("#strength")).toContainText("1/");

    const finish = page.getByRole("button", { name: "Finish strength", exact: true });
    await expect(finish).toHaveAccessibleDescription(/sets to go — or finish now and mark the rest not today\./);
    await finish.click();
    const question = page.getByRole("group", { name: /^Main lift has \d+ sets left, Accessories 2, Core 2\.$/ });
    await expect(question).toBeVisible();
    await question.getByRole("button", { name: "Finish — mark the rest not today" }).click();
    await expect(page.getByRole("heading", { name: "Strength complete" })).toBeFocused();
    await expectSynced(page);

    const saved = (await nextMonday(page))!;
    expect(saved.completedAt).not.toBeNull();
    expect(saved.blocks.find((b) => b.kind === "primary")?.skipped).toBe(true);
    const skippedOf = (id: number) => saved.blocks.flatMap((b) => b.exercises).find((e) => e.exerciseId === id)?.skipped ?? false;
    expect(skippedOf(ids.rows)).toBe(false);
    expect(skippedOf(ids.dips)).toBe(true);
    expect(skippedOf(ids.plank)).toBe(true);
    expect(skippedOf(ids.hollow)).toBe(true);
  });
  test("Finish — mark the rest not today has an Undo: the flags and the finish back, on the session as it is", async ({ page }) => {
    const ids = await seedLastMonday(page);
    await openNextMonday(page);
    await page.getByRole("button", { name: /^Rows set 1:/ }).click();
    await page.getByRole("button", { name: "Finish strength", exact: true }).click();
    await page.getByRole("button", { name: "Finish — mark the rest not today" }).click();
    await expect(page.getByRole("heading", { name: "Strength complete" })).toBeVisible();
    await expect(toastMessage(page, "Strength finished · the rest not today")).toBeVisible();
    await expectSynced(page);
    await notifications(page).getByRole("button", { name: "Undo" }).last().click();
    await expect(page.getByRole("button", { name: "Finish strength", exact: true })).toBeFocused();
    await expectSynced(page);
    const saved = (await nextMonday(page))!;
    expect(saved.completedAt).toBeNull();
    expect(saved.blocks.find((b) => b.kind === "primary")?.skipped).toBeUndefined();
    expect(saved.blocks.flatMap((b) => b.exercises).some((e) => e.skipped)).toBe(false);
    // What was logged stays.
    expect(saved.blocks.flatMap((b) => b.exercises).find((e) => e.exerciseId === ids.rows)!.sets[0]!.done).toBe(true);
  });

  test("main lift skipped, nothing logged: Finish offers no marking the rest — that would be a Strength done with nothing in it", async ({
    page,
  }) => {
    await seedLastMonday(page);
    await openNextMonday(page);
    await page
      .getByRole("button", { name: /^Skip .* today$/ })
      .first()
      .click();
    const finish = page.getByRole("button", { name: "Finish strength", exact: true });
    await expect(finish).toBeEnabled();
    await finish.click();
    await expect(page.getByText(/Nothing is logged yet — not lifting today\? Skip Strength instead\./)).toBeVisible();
    await expect(page.getByRole("button", { name: "Finish — mark the rest not today" })).toHaveCount(0);
    await page.getByRole("button", { name: /^Keep (going|logging)$/ }).click();
    await expectSynced(page);
    const saved = (await nextMonday(page))!;
    expect(saved.completedAt).toBeNull();
    expect(
      saved.blocks
        .filter((b) => b.kind === "accessory")
        .flatMap((b) => b.exercises)
        .some((e) => e.skipped),
    ).toBe(false);
  });

  test("Core skipped on another tab while the notes are typed in: the page's height holds until the field is left", async ({
    page,
    context,
  }) => {
    await seedLastMonday(page);
    await openNextMonday(page);
    const notes = page.getByRole("textbox", { name: "Session notes" });
    await notes.scrollIntoViewIfNeeded();
    await notes.click();
    await page.keyboard.type("a", { delay: 20 });
    await notes.blur();
    await expectSynced(page);
    await expect.poll(async () => (await nextMonday(page))?.notes).toBe("a");

    const other = await context.newPage();
    await other.clock.setSystemTime(NEXT_MONDAY);
    await other.goto("/train");
    const skipCore = other.locator('[data-subsection="core"] [data-skip-scope="core"]');
    await expect(skipCore).toBeVisible();

    await notes.click();
    await page.keyboard.type("b", { delay: 20 });
    const coreBefore = await sub(page, "core").evaluate((el) => el.getBoundingClientRect().height);
    const pageBefore = await page.evaluate(() => document.documentElement.scrollHeight);

    await skipCore.click();
    await expect(other.locator('[data-skipped-row="core"]')).toBeVisible();
    await expectSynced(other);
    // This tab takes the other's edit in (the shared outbox) — and types on, past its own debounced save.
    await expect
      .poll(async () => (await nextMonday(page))?.blocks.some((b) => b.section === "core" && b.exercises.every((e) => e.skipped)))
      .toBe(true);
    await page.waitForTimeout(1200);
    await page.keyboard.type("c", { delay: 20 });
    await page.waitForTimeout(1200);
    await expect(notes).toBeFocused();
    expect(
      await sub(page, "core").evaluate((el) => el.getBoundingClientRect().height),
      "Core's height while the notes are typed in",
    ).toBeCloseTo(coreBefore, 0);
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(pageBefore);
    await expect(sub(page, "core").locator("[data-skipped-row]")).toHaveCount(0);

    // Left: the page catches up.
    await page.getByRole("heading", { level: 1 }).click();
    await expect(sub(page, "core").locator("[data-skipped-row]")).toBeVisible();
    await expectSynced(page);
    expect((await nextMonday(page))!.notes).toBe("abc");
    await other.close();
  });
});
