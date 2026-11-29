/**
 * Celebrations wait for a calm moment: a benchmark PR earned in the Metcon editor (Train's Metcon
 * section) isn't shown while a field of it has focus, nor in the short calm after its last edit —
 * the next field is a tap away — and then appears with the section still open: Metcon never folds
 * by itself, so an open section alone holds nothing.
 */
import { expect, login, MONDAY, startClockAt, SUNDAY, test } from "./helpers";

test("a benchmark PR celebration waits while the Metcon is written in, then comes with it still open", async ({ page }) => {
  // No automatic dismissing here: the test watches for the overlay itself.
  await startClockAt(page, SUNDAY);
  await login(page);

  // A previous Fran a week ago (filed away quietly: older than the celebration window).
  const res = await page.request.put("/api/days/2026-10-19", {
    data: { metconDone: true, metconBenchmark: "Fran", metconScore: "5:00" },
  });
  expect(res.ok()).toBe(true);
  await page.clock.setSystemTime(MONDAY);
  await page.goto("/");
  // Today's Metcon row leads to the section on Train: the one place it is edited.
  await page.getByRole("link", { name: /^Metcon/ }).click();
  await expect(page).toHaveURL(/\/train#metcon$/);

  const overlay = page.getByRole("dialog").filter({ has: page.getByRole("button", { name: /^Continue/ }) });
  const metcon = page.locator("#metcon");

  // A combobox (it suggests earlier benchmark names).
  const name = metcon.getByLabel("Benchmark name", { exact: true });
  await name.fill("Fran");
  await name.press("Enter");
  const score = metcon.getByRole("textbox", { name: "Benchmark score" });
  await score.fill("4:30");
  await score.press("Enter");
  // "Prev. best 5:00" once the new score beats it.
  await expect(page.getByText(/best\s*5:00/i)).toBeVisible();

  // Typing in the notes, for as long as it takes: no overlay over the field.
  const notes = metcon.getByRole("textbox", { name: "Metcon notes" });
  await notes.click();
  await notes.pressSequentially("Thrusters unbroken");
  await page.waitForTimeout(3_000);
  await expect(overlay).toHaveCount(0);

  // Nothing focused: it comes after a short calm, the section still open (not when it is folded or Train is left).
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.waitForTimeout(500);
  await expect(overlay).toHaveCount(0);
  await expect(overlay).toBeVisible({ timeout: 10_000 });
  await expect(notes).toBeAttached();
  await expect(overlay.getByRole("heading", { level: 2 })).toHaveText("Fran PR");
  await page.waitForTimeout(600); // the overlay ignores taps for its first instant
  await overlay.getByRole("button", { name: /^Continue/ }).click();
  await expect(overlay).toHaveCount(0);
});
