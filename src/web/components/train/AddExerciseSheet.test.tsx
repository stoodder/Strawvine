/**
 * The add sheet's search: what matches comes first; creating is a quiet row under the results that
 * opens the form, and the form shows at once only when nothing matches. (Creating's own controls:
 * weighted.test.tsx.)
 */
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import type { Exercise } from "../../../shared/schemas";
import { AddExerciseSheet, type ExerciseMark } from "./AddExerciseSheet";

const root = () => document.getElementById("root")!;
const exercise = (o: Partial<Exercise> & Pick<Exercise, "id" | "name">): Exercise => ({
  category: "accessory",
  tracksMax: false,
  measure: "reps",
  weighted: true,
  archived: false,
  ...o,
});
const library = [
  exercise({ id: 1, name: "Barbell row" }),
  exercise({ id: 2, name: "Cable row" }),
  exercise({ id: 3, name: "Pull-up", weighted: false }),
  exercise({ id: 4, name: "Plank", category: "core", measure: "seconds", weighted: false }),
  exercise({ id: 5, name: "Bench press", category: "primary", tracksMax: true }),
];

type OnCreate = (input: { name: string; category: string; measure: string; weighted: boolean }) => Promise<void>;

function setup(marks?: ReadonlyMap<number, ExerciseMark>) {
  const onCreate = vi.fn<OnCreate>(async () => {});
  const onPick = vi.fn();
  function Harness() {
    const [open, setOpen] = useState(true);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          reopen
        </button>
        <AddExerciseSheet
          open={open}
          onClose={() => setOpen(false)}
          title="Add exercise"
          exercises={library}
          recentIds={[]}
          marks={marks}
          onPick={onPick}
          onCreate={onCreate}
        />
      </>
    );
  }
  render(<Harness />, { container: root() });
  return { onCreate, onPick, user: userEvent.setup() };
}

const search = () => screen.getByRole("textbox", { name: "Search or create exercise" });
const results = () =>
  within(screen.getByRole("list"))
    .getAllByRole("button")
    .map((b) => b.firstChild!.textContent);
/** The create row (a disclosure): only there while something matches. */
const createRow = () => screen.queryByRole("button", { expanded: false }) ?? screen.queryByRole("button", { expanded: true });
const form = () => screen.queryByRole("group", { name: /^Create “/ });
const follows = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

describe("the add sheet's search or create", () => {
  it("lists what matches first, then one create row, and no form", async () => {
    const { user } = setup();
    await user.type(search(), "Row");
    expect(results()).toEqual(["Barbell row", "Cable row"]);
    const row = screen.getByRole("button", { name: "Create “Row”" });
    expect(row.getAttribute("aria-expanded")).toBe("false");
    expect(row.getAttribute("aria-controls")).toBeTruthy();
    expect(follows(screen.getByRole("list"), row)).toBe(true);
    expect(form()).toBeNull();
    expect(screen.queryByRole("group", { name: "Category" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Create & add/ })).toBeNull();
  });

  it("the create row opens the form under the list and moves focus into it", async () => {
    const { user } = setup();
    await user.type(search(), "Row");
    const row = screen.getByRole("button", { name: "Create “Row”" });
    await user.click(row);
    expect(row.getAttribute("aria-expanded")).toBe("true");
    const opened = form()!;
    expect(opened).toBeTruthy();
    expect(opened.id).toBe(row.getAttribute("aria-controls"));
    expect(screen.getByRole("group", { name: "Create “Row”" })).toBe(opened);
    expect(follows(row, opened)).toBe(true);
    // Focus is in the form, on its first control (the category's first chip).
    expect(document.activeElement).toBe(within(screen.getByRole("group", { name: "Category" })).getByRole("button", { name: "Accessory" }));
    expect(opened.contains(document.activeElement)).toBe(true);
    // The results are still there, above it.
    expect(results()).toEqual(["Barbell row", "Cable row"]);
    // Tapped again, it closes.
    await user.click(row);
    expect(row.getAttribute("aria-expanded")).toBe("false");
    expect(form()).toBeNull();
  });

  it("creates from the opened form: the name as typed, with the chosen controls", async () => {
    const { user, onCreate } = setup();
    await user.type(search(), "Row");
    await user.click(screen.getByRole("button", { name: "Create “Row”" }));
    await user.click(screen.getByRole("button", { name: "Core" }));
    await user.click(screen.getByRole("button", { name: "Time" }));
    await user.click(screen.getByRole("button", { name: /Create & add/ }));
    expect(onCreate).toHaveBeenCalledWith({ name: "Row", category: "core", measure: "seconds", weighted: false });
    // Starts over: no query, no form.
    expect((search() as HTMLInputElement).value).toBe("");
    expect(form()).toBeNull();
    await user.type(search(), "Row");
    expect(screen.getByRole("button", { name: "Create “Row”" }).getAttribute("aria-expanded")).toBe("false");
  });

  it("with nothing matching, shows the form at once (no create row)", async () => {
    const { user, onCreate } = setup();
    await user.type(search(), "Hammer curl");
    expect(screen.queryByRole("list")).toBeNull();
    expect(createRow()).toBeNull();
    expect(form()).toBeTruthy();
    expect(screen.getByRole("group", { name: "Create “Hammer curl”" })).toBe(form());
    expect(screen.getByRole("group", { name: "Category" })).toBeTruthy();
    // Typing never takes focus from the field.
    expect(document.activeElement).toBe(search());
    await user.click(screen.getByRole("button", { name: /Create & add/ }));
    expect(onCreate).toHaveBeenCalledWith({ name: "Hammer curl", category: "accessory", measure: "reps", weighted: true });
  });

  it("an exact name offers no create", async () => {
    const { user } = setup();
    await user.type(search(), "cable row");
    expect(results()).toEqual(["Cable row"]);
    expect(createRow()).toBeNull();
    expect(form()).toBeNull();
  });

  it("counts a match that can't be added here (a superset's marks) as a match", async () => {
    const { user } = setup(new Map([[1, { note: "Already in Superset A", disabled: true }]]));
    await user.type(search(), "Barbell");
    expect(results()).toEqual(["Barbell row"]);
    expect(screen.getByRole("button", { name: "Create “Barbell”" }).getAttribute("aria-expanded")).toBe("false");
    expect(form()).toBeNull();
  });

  it("stays open while the query is edited; closes when it is cleared, on a pick and on reopening", async () => {
    const { user, onPick } = setup();
    await user.type(search(), "Row");
    await user.click(screen.getByRole("button", { name: "Create “Row”" }));
    // Edited (back in the field): still open, through a stretch with nothing matching too.
    await user.click(search());
    await user.type(search(), "{Backspace}");
    expect(screen.getByRole("button", { name: "Create “Ro”" }).getAttribute("aria-expanded")).toBe("true");
    await user.type(search(), "z");
    expect(createRow()).toBeNull();
    expect(screen.getByRole("group", { name: "Create “Roz”" })).toBeTruthy();
    await user.type(search(), "{Backspace}w");
    expect(screen.getByRole("button", { name: "Create “Row”" }).getAttribute("aria-expanded")).toBe("true");
    expect(form()).toBeTruthy();
    expect(document.activeElement).toBe(search());

    // Cleared: closed.
    await user.clear(search());
    expect(form()).toBeNull();
    await user.type(search(), "Row");
    expect(screen.getByRole("button", { name: "Create “Row”" }).getAttribute("aria-expanded")).toBe("false");
    expect(form()).toBeNull();

    // A pick clears the query: closed.
    await user.click(screen.getByRole("button", { name: "Create “Row”" }));
    await user.click(screen.getByRole("button", { name: /^Cable row/ }));
    expect(onPick).toHaveBeenCalledWith(library[1]);
    await user.type(search(), "Row");
    expect(screen.getByRole("button", { name: "Create “Row”" }).getAttribute("aria-expanded")).toBe("false");

    // Closed and opened again: a fresh sheet.
    await user.click(screen.getByRole("button", { name: "Create “Row”" }));
    expect(form()).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Close" }));
    await user.click(await screen.findByRole("button", { name: "reopen" }));
    expect((search() as HTMLInputElement).value).toBe("");
    await user.type(search(), "Row");
    expect(screen.getByRole("button", { name: "Create “Row”" }).getAttribute("aria-expanded")).toBe("false");
    expect(form()).toBeNull();
  });
});
