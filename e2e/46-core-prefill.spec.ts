/**
 * Pre-fill and Core (SPEC §6.5): a session saved before Strength's subsections existed (no block has
 * a `section`) files a block made only of core-category exercises under Core on the next pre-fill,
 * with no migration — stored after the accessories, its `section` saved with the first edit. (Every
 * Train is core-aware since launch; what an older build reads of a document holding Core is the
 * merge's and the unit tests'.)
 */
import type { Page } from "@playwright/test";
import { expect, expectSynced, MONDAY, MONDAY_ISO, onboardedOn, serverData, test } from "./helpers";

const NEXT_MONDAY = new Date(2026, 10, 2, 10, 0, 0);
const NEXT_MONDAY_ISO = "2026-11-02";

/** The accessories as the page lists them (each exercise's options button, in page order). */
const pageOrder = (page: Page) =>
  page.locator('[data-control="options"]').evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")!.replace(/ options$/, "")));

const done = (id: string, reps: number) => ({
  id,
  targetReps: reps,
  targetWeight: null,
  reps,
  weight: null,
  done: true,
  amrap: false,
  appliedProgressionLb: null,
});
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

async function api(page: Page) {
  const call = async (method: string, path: string, data?: unknown) => {
    const res = await page.request.fetch(path, {
      method,
      headers: { "cache-control": "no-cache" },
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
  const doc = (date: string, blocks: unknown[], completedAt: string | null) => ({
    date,
    label: "Push",
    cycle: 1,
    week: 1,
    deload: false,
    primaryMaxLb: 225,
    notes: "",
    planSig: null,
    completedAt,
    blocks,
  });
  const main = (sets: unknown[]) => ({
    id: `main-${sets.length}`,
    kind: "primary",
    exercises: [{ exerciseId: bench.id, measure: "reps", sets }],
  });
  return { call, ids: { rows: rows.id, plank: plank.id, hollow: hollow.id, dips: dips.id }, doc, main };
}

test("pre-fill files the old core couplet under Core (stored after the accessories)", async ({ page }) => {
  await onboardedOn(page, MONDAY);
  const { call, ids, doc, main } = await api(page);
  await call(
    "PUT",
    `/api/sessions/${MONDAY_ISO}`,
    doc(
      MONDAY_ISO,
      [
        main([done("m1", 6)]),
        { id: "r", kind: "accessory", exercises: [{ exerciseId: ids.rows, measure: "reps", sets: [done("r1", 10)] }] },
        { id: "p", kind: "accessory", exercises: [{ exerciseId: ids.plank, measure: "seconds", sets: [done("p1", 30)] }] },
        { id: "d", kind: "accessory", exercises: [{ exerciseId: ids.dips, measure: "reps", sets: [done("d1", 10)] }] },
      ],
      `${MONDAY_ISO}T18:30:00.000Z`,
    ),
  );
  await page.clock.setSystemTime(NEXT_MONDAY);
  await page.goto("/train");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Push/);
  expect(await pageOrder(page)).toEqual(["Rows", "Dips", "Plank"]);
  // Logging a set saves the draft: the Core block goes with its section.
  await page.getByRole("button", { name: /^Rows set 1: / }).click();
  await expectSynced(page);
  const saved = (await serverData(page)).sessions.find((s) => s.date === NEXT_MONDAY_ISO)!;
  expect(saved.blocks.map((b) => b.section ?? null)).toEqual([null, null, null, "core"]);
});
