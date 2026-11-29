/**
 * The Zone 2 editor (Train's Zone 2 section's body) and Today's Zone 2 row, a link to it (SPEC §3, §3.5): the machine
 * (one line with a native select, the last one used shown, written at once when chosen), and the machine kcal reading
 * — a reading only: it doesn't tick the session off, and nothing but the row, the section and the check-in reads it. (The machine a first Zone 2 value is saved with when none was chosen
 * is the day's save's: lib/store.test.tsx.)
 */
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { emptyDayLog } from "../../../shared/empty";
import type { ChecklistItem } from "../../../shared/gamify";
import type { DayLog, DayLogPatch } from "../../../shared/schemas";
import type { LastZone2Machine } from "../../../shared/zone2";
import { DayChecklist } from "./Checklist";
import { Zone2Body as Zone2Editor } from "../sections/Zone2Body";

const DATE = "2026-11-03"; // a Tuesday
const ROWED_THU: LastZone2Machine = { machine: "row", from: "2026-10-29" };
const PRESETS = ["bike", "row", "elliptical", "ski"];

/** Renders the editor over a day that takes its own patches, recording each one. */
function harness(initial: Partial<DayLog> = {}, machines: { last?: LastZone2Machine; machines?: string[] } = {}) {
  const patches: DayLogPatch[] = [];
  function Harness() {
    const [day, setDay] = useState<DayLog>({ ...emptyDayLog(DATE), ...initial });
    return (
      <Zone2Editor
        day={day}
        patch={(p) => {
          patches.push(p);
          setDay((d) => ({ ...d, ...p }));
        }}
        {...machines}
      />
    );
  }
  const view = render(<Harness />);
  return { patches, ...view };
}

const select = () => screen.getByRole("combobox", { name: "Machine" }) as HTMLSelectElement;
/** What the machine's line says, as drawn ("Machine · Rowing"). */
const line = () => [...select().parentElement!.querySelectorAll("span[aria-hidden]")].map((s) => s.textContent).join(" ");
const options = () =>
  within(select())
    .getAllByRole("option")
    .map((o) => o.textContent);
const nameField = () => screen.queryByRole("textbox", { name: "Machine name" });
const hide = () => {
  Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
  Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
};

describe("Zone2Editor", () => {
  it("commits the machine kcal as a whole number, on its own (the session isn't ticked off by it)", async () => {
    const user = userEvent.setup();
    const { patches } = harness();
    const kcal = screen.getByRole("textbox", { name: "Zone 2 machine calories" });
    expect(kcal.parentElement!.parentElement!.parentElement!.textContent).toContain("kcal");
    await user.type(kcal, "320.4{Enter}");
    expect(patches.at(-1)).toEqual({ zone2Kcal: 320 });
    expect(kcal).toHaveProperty("value", "320");

    // Minutes still tick it off, as before.
    await user.type(screen.getByRole("textbox", { name: "Zone 2 minutes" }), "30{Enter}");
    expect(patches.at(-1)).toEqual({ zone2Minutes: 30, zone2Done: true });

    // Cleared back to not logged.
    await user.clear(kcal);
    await user.type(kcal, "{Enter}");
    expect(patches.at(-1)).toEqual({ zone2Kcal: null });
    expect(screen.getByText("Machine reading · not added to intake")).toBeTruthy();
  });

  it("refuses a reading out of range instead of clamping it, and says the range", async () => {
    const user = userEvent.setup();
    const { patches } = harness({ zone2Done: true, zone2Minutes: 30, zone2Kcal: 320 });
    const kcal = screen.getByRole("textbox", { name: "Zone 2 machine calories" });
    expect(kcal).toHaveProperty("value", "320");
    for (const typed of ["4000", "-5"]) {
      await user.clear(kcal);
      await user.type(kcal, `${typed}{Enter}`);
      expect(kcal, typed).toHaveProperty("value", "320");
      expect(kcal.getAttribute("aria-invalid")).toBe("true");
      const hint = document.getElementById(kcal.getAttribute("aria-describedby")!)!;
      expect(hint.textContent).toBe("Zone 2 machine calories not saved: use 0–3000 kcal");
      expect(hint.getAttribute("aria-live")).toBe("polite");
    }
    expect(patches).toEqual([]);
    // The next accepted entry clears it.
    await user.clear(kcal);
    await user.type(kcal, "3000{Enter}");
    expect(patches.at(-1)).toEqual({ zone2Kcal: 3000 });
    expect(kcal.getAttribute("aria-invalid")).toBeNull();
    expect(screen.queryByText(/0–3000 kcal/)).toBeNull();
  });

  it("shows a blank reading for a day cached by an older build (no such field)", () => {
    const { zone2Kcal: _z, zone2Machine: _m, ...legacy } = { ...emptyDayLog(DATE), zone2Done: true, zone2Minutes: 30 };
    render(<Zone2Editor day={legacy as DayLog} patch={vi.fn()} last={ROWED_THU} />);
    expect(screen.getByRole("textbox", { name: "Zone 2 machine calories" })).toHaveProperty("value", "");
    expect(screen.getByRole("textbox", { name: "Zone 2 minutes" })).toHaveProperty("value", "30");
    // Logged before machines were: the bike, whatever was used last.
    expect(select().value).toBe("bike");
    expect(line()).toBe("Machine · Cycling");
  });
});

describe("Zone2Editor: the machine", () => {
  it("is one line under the minutes and the reading: a select, the last one used shown", () => {
    harness({}, { last: ROWED_THU, machines: [...PRESETS, "Assault bike"] });
    // The minutes are the editor's first field; the machine comes after the reading.
    const fields = screen.getAllByRole("textbox").concat(select());
    expect(fields[0]).toBe(screen.getByRole("textbox", { name: "Zone 2 minutes" }));
    const caption = screen.getByText("Machine reading · not added to intake");
    expect(caption.compareDocumentPosition(select()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(options()).toEqual(["Bike", "Row", "Elliptical", "Ski", "Assault bike", "Other…"]);
    expect(select().value).toBe("row");
    expect(line()).toBe("Machine · Rowing");
    // Nothing earlier: the bike.
    cleanup();
    harness();
    expect(line()).toBe("Machine · Cycling");
    expect(options()).toEqual(["Bike", "Row", "Elliptical", "Ski", "Other…"]);
  });

  it("a choice is written at once, even on a day with nothing else logged", async () => {
    const user = userEvent.setup();
    const { patches } = harness({}, { last: ROWED_THU });
    await user.selectOptions(select(), "Ski");
    expect(patches).toEqual([{ zone2Machine: "ski" }]);
    expect(line()).toBe("Machine · Ski erg");
    // The last one again: chosen, so written too (the day's own from now on).
    await user.selectOptions(select(), "Row");
    expect(patches.at(-1)).toEqual({ zone2Machine: "row" });
    // A later value is a value only: the day has its machine.
    await user.type(screen.getByRole("textbox", { name: "Zone 2 minutes" }), "40{Enter}");
    expect(patches.at(-1)).toEqual({ zone2Minutes: 40, zone2Done: true });
    expect(line()).toBe("Machine · Rowing");
  });

  it("on a day logged before machines were, a choice writes the machine (it read as the bike)", async () => {
    const user = userEvent.setup();
    const { patches } = harness({ zone2Done: true, zone2Minutes: 30 }, { last: ROWED_THU });
    expect(select().value).toBe("bike");
    await user.selectOptions(select(), "Row");
    expect(patches).toEqual([{ zone2Machine: "row" }]);
  });

  it("Other… shows a name field under the line, the last thing in the editor, and changes nothing until a name is given", async () => {
    const user = userEvent.setup();
    const { patches, container } = harness({}, { last: ROWED_THU });
    expect(nameField()).toBeNull();
    await user.selectOptions(select(), "Other…");
    const name = nameField()!;
    expect(document.activeElement).toBe(name);
    // Under everything: the last field of the editor.
    expect(container.querySelectorAll("input, select")[container.querySelectorAll("input, select").length - 1]).toBe(name);
    // The line still says the machine in force; nothing is written.
    expect(select().value).toBe("row");
    expect(line()).toBe("Machine · Rowing");
    expect(patches).toEqual([]);
    // An empty name, or one of spaces: nothing.
    await user.type(name, "   {Enter}");
    expect(patches).toEqual([]);
    // Named: written at once, the line and the options say it; the field stays (leaving it moves nothing below).
    await user.type(name, "  Assault   bike {Enter}");
    expect(patches).toEqual([{ zone2Machine: "Assault bike" }]);
    expect(line()).toBe("Machine · Assault bike");
    expect(options()).toEqual(["Bike", "Row", "Elliptical", "Ski", "Assault bike", "Other…"]);
    expect(select().value).toBe("Assault bike");
    expect(nameField()).toBeTruthy();
    // A common machine's name is that machine.
    await user.clear(name);
    await user.type(name, "Rowing{Enter}");
    expect(patches.at(-1)).toEqual({ zone2Machine: "row" });
    // A machine chosen in the select takes the name field away.
    await user.selectOptions(select(), "Ski");
    expect(nameField()).toBeNull();
    expect(patches.at(-1)).toEqual({ zone2Machine: "ski" });
  });

  it("a name spelt like one offered is that one", async () => {
    const user = userEvent.setup();
    const { patches } = harness({}, { machines: [...PRESETS, "Assault bike"] });
    await user.selectOptions(select(), "Other…");
    await user.type(nameField()!, "assault-BIKE{Enter}");
    expect(patches).toEqual([{ zone2Machine: "Assault bike" }]);
    expect(options()).toEqual(["Bike", "Row", "Elliptical", "Ski", "Assault bike", "Other…"]);
  });

  it("a name typed is saved when the app is hidden, or the editor closes, before it is left — once", async () => {
    const user = userEvent.setup();
    const { patches, unmount } = harness({}, { last: ROWED_THU });
    await user.selectOptions(select(), "Other…");
    await user.type(nameField()!, "Stair climber");
    hide();
    expect(patches).toEqual([{ zone2Machine: "Stair climber" }]);
    act(() => nameField()!.blur());
    expect(patches).toHaveLength(1);
    // Typed again and the editor closed with it focused.
    await user.clear(nameField()!);
    await user.type(nameField()!, "Air bike");
    unmount();
    expect(patches.at(-1)).toEqual({ zone2Machine: "Air bike" });
    expect(patches).toHaveLength(2);
  });

  it("a day's own name older than the names offered is offered still, and shown", () => {
    harness({ zone2Done: true, zone2Machine: "Stair climber" }, { last: ROWED_THU });
    expect(options()).toEqual(["Bike", "Row", "Elliptical", "Ski", "Stair climber", "Other…"]);
    expect(select().value).toBe("Stair climber");
    expect(line()).toBe("Machine · Stair climber");
    expect(nameField()).toBeNull();
  });

  it("a machine another device writes meanwhile is said in the line, and brings no field", () => {
    const logged = { ...emptyDayLog(DATE), zone2Done: true, zone2Minutes: 30, zone2Machine: "row" };
    const { rerender } = render(<Zone2Editor day={logged} patch={vi.fn()} last={ROWED_THU} />);
    rerender(<Zone2Editor day={{ ...logged, zone2Machine: "Stair climber" }} patch={vi.fn()} last={ROWED_THU} />);
    expect(line()).toBe("Machine · Stair climber");
    expect(nameField()).toBeNull();
  });
});

/** What a row says to a screen reader, as text: its text without what is hidden from assistive tech (the visible label, said with its state). */
const said = (el: Element) => {
  const copy = el.cloneNode(true) as Element;
  for (const hidden of copy.querySelectorAll('[aria-hidden="true"]')) hidden.remove();
  return copy.textContent;
};

describe("Zone 2 row", () => {
  const items: ChecklistItem[] = [{ key: "zone2", label: "Zone 2", done: false, progress: 0 }];
  const done = [{ ...items[0]!, done: true, progress: 1 }];
  const lift = { href: "/train#strength", label: undefined, primaryName: null, setsDone: 0, setsTotal: 0 };
  const props = { patch: vi.fn(), stepTarget: 15000, lift };
  /** The row: a link to Zone 2 on Train (logged there, the one place it is edited). */
  const row = () => screen.getByRole("link", { name: /^Zone 2/ });
  const show = (ui: React.ReactElement) => render(ui, { wrapper: MemoryRouter });

  it("is a link to its section on Train — today's, or the day's own — with no editor and no check of its own", () => {
    const { unmount } = show(<DayChecklist {...props} items={items} day={emptyDayLog(DATE)} />);
    expect(row().getAttribute("href")).toBe("/train#zone2");
    expect(screen.queryByRole("button", { name: "Zone 2 complete" })).toBeNull();
    expect(screen.queryByRole("combobox", { name: "Machine" })).toBeNull();
    expect(screen.queryByRole("textbox", { name: "Zone 2 minutes" })).toBeNull();
    unmount();
    show(<DayChecklist {...props} items={items} day={emptyDayLog(DATE)} trainPath={`/train/${DATE}`} />);
    expect(row().getAttribute("href")).toBe(`/train/${DATE}#zone2`);
  });

  it("summarises the machine kcal once logged, beside the minutes", () => {
    const { rerender } = show(<DayChecklist {...props} items={items} day={emptyDayLog(DATE)} />);
    expect(said(row())).toBe("Zone 2, not doneCycling");

    rerender(<DayChecklist {...props} items={done} day={{ ...emptyDayLog(DATE), zone2Done: true, zone2Minutes: 30, zone2Kcal: 1320 }} />);
    // The minutes sit beside the label (read first), the summary line under both.
    expect(said(row())).toBe("Zone 2, done30 minCycling · 1,320 kcal");

    // Without a reading (or a day cached by an older build): as before.
    const { zone2Kcal: _z, zone2Machine: _m, ...legacy } = { ...emptyDayLog(DATE), zone2Done: true, zone2Minutes: 30 };
    rerender(<DayChecklist {...props} items={done} day={legacy as DayLog} />);
    expect(said(row())).toBe("Zone 2, done30 minCycling");
    expect(said(row())).not.toContain("kcal");
  });

  it("names the day's machine: its own (none recorded with Zone 2 logged: cycling), else the last one used", () => {
    const { rerender } = show(<DayChecklist {...props} items={items} day={emptyDayLog(DATE)} zone2Last={ROWED_THU} />);
    expect(said(row())).toBe("Zone 2, not doneRowing");
    // Chosen, nothing logged yet.
    rerender(<DayChecklist {...props} items={items} day={{ ...emptyDayLog(DATE), zone2Machine: "ski" }} zone2Last={ROWED_THU} />);
    expect(said(row())).toBe("Zone 2, not doneSki erg");
    const logged = { ...emptyDayLog(DATE), zone2Done: true, zone2Minutes: 30, zone2Kcal: 320 };
    rerender(<DayChecklist {...props} items={done} day={{ ...logged, zone2Machine: "row" }} zone2Last={ROWED_THU} />);
    expect(said(row())).toBe("Zone 2, done30 minRowing · 320 kcal");
    rerender(<DayChecklist {...props} items={done} day={{ ...logged, zone2Machine: "Assault bike" }} zone2Last={ROWED_THU} />);
    expect(said(row())).toBe("Zone 2, done30 minAssault bike · 320 kcal");
    rerender(<DayChecklist {...props} items={done} day={{ ...logged, zone2Machine: null }} zone2Last={ROWED_THU} />);
    expect(said(row())).toBe("Zone 2, done30 minCycling · 320 kcal");
  });

  it("marked Not today on Train: says so, as Train does — in words to a screen reader too — and stays open", () => {
    const day = { ...emptyDayLog(DATE), zone2Skipped: true };
    const { rerender } = show(<DayChecklist {...props} items={items} day={day} zone2Last={ROWED_THU} notToday={["zone2"]} />);
    // Said once; "Not today" is the line the eye reads.
    expect(said(row())).toBe("Zone 2, not today");
    expect(row().textContent).toContain("Not today");
    expect(said(row())).not.toContain("Rowing");
    // Done after all (data wins): what was done, not the skip.
    rerender(
      <DayChecklist {...props} items={done} day={{ ...day, zone2Done: true, zone2Minutes: 30 }} zone2Last={ROWED_THU} notToday={["zone2"]} />,
    );
    expect(said(row())).toBe("Zone 2, done30 minCycling");
  });

  it("a long name gives way, never the reading", () => {
    const name = "A very long machine name, longer than it";
    show(
      <DayChecklist
        {...props}
        items={done}
        day={{ ...emptyDayLog(DATE), zone2Done: true, zone2Minutes: 30, zone2Kcal: 320, zone2Machine: name }}
      />,
    );
    const activity = within(row()).getByText(name);
    expect(activity.className).toContain("truncate");
    const reading = within(row()).getByText("· 320 kcal", { exact: false });
    expect(reading.className).toContain("shrink-0");
    expect(reading.className).not.toContain("truncate");
  });

  it("shows the reading on a day not ticked off (a reading doesn't depend on done), with no minutes", () => {
    show(<DayChecklist {...props} items={items} day={{ ...emptyDayLog(DATE), zone2Done: false, zone2Kcal: 320 }} />);
    expect(said(row())).toBe("Zone 2, not doneCycling · 320 kcal");
  });
});
