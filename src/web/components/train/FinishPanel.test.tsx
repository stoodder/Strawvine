/**
 * Finish in the dock: when it is offered (`dockFinishShown`), where it sits among the dock's other
 * items (nearest the nav, under a toast and the rest pill) and that it gives way on a very short
 * screen. The Train screen's own test drives it with real sessions.
 */
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Session } from "../../../shared/schemas";
import { DOCK_PRIORITY, DockItem, DockProvider } from "../Dock";
import { ToastProvider, useToast } from "../Toast";
import { DOCK_FINISH_PRIORITY, DOCK_FINISH_SHORT_SCREEN, dockFinishShown, FinishPanel, setsLeftSentence } from "./FinishPanel";

/** Nothing left to finish with: the guardrail as the screen passes it when every set is logged. */
const noneLeft = { left: "", onFinishMarkingRest: null };

const session: Session = {
  date: "2026-11-16",
  label: "Push",
  cycle: 1,
  week: 3,
  deload: false,
  primaryMaxLb: 225,
  notes: "",
  completedAt: null,
  blocks: [],
};

describe("dockFinishShown", () => {
  const all = { dock: true, doneSets: 7, totalSets: 7, confirming: false, inlineOnScreen: false as boolean | null };

  it("every set logged, the page's button off screen: shown", () => {
    expect(dockFinishShown(all)).toBe(true);
  });

  it("not while a set is still open — however many are logged", () => {
    expect(dockFinishShown({ ...all, doneSets: 6 })).toBe(false);
    expect(dockFinishShown({ ...all, doneSets: 1 })).toBe(false);
  });

  it("not with nothing logged, even when nothing counts (a skipped main lift, an empty session)", () => {
    expect(dockFinishShown({ ...all, doneSets: 0, totalSets: 0 })).toBe(false);
    expect(dockFinishShown({ ...all, doneSets: 0 })).toBe(false);
  });

  it("not while the page's button is on screen, nor before that is known", () => {
    expect(dockFinishShown({ ...all, inlineOnScreen: true })).toBe(false);
    expect(dockFinishShown({ ...all, inlineOnScreen: null })).toBe(false);
  });

  it("not while the unlogged-sets question is up, and not unless the screen asks for it", () => {
    expect(dockFinishShown({ ...all, confirming: true })).toBe(false);
    expect(dockFinishShown({ ...all, dock: false })).toBe(false);
  });
});

describe("Finish in the dock", () => {
  const stack = () => document.querySelector<HTMLElement>("[data-dock]")!;
  const order = () => [...stack().querySelectorAll<HTMLElement>("[data-dock-item]")].map((el) => el.dataset.dockItem);
  const finish = () => within(stack()).queryByRole("button", { name: /^Finish strength · / });

  /** Shows a toast on mount, through the real toast layer. */
  function Toaster() {
    const toast = useToast();
    useEffect(() => {
      toast.show({ message: "Pull-up · set 2 deleted", action: { label: "Undo", onAction: () => {} } });
    }, [toast]);
    return null;
  }
  const panel = (o: Partial<Parameters<typeof FinishPanel>[0]> = {}) => (
    <FinishPanel session={session} dock doneSets={7} totalSets={7} guardrail={noneLeft} onFinish={() => {}} onReopen={() => {}} {...o} />
  );

  afterEach(() => vi.unstubAllGlobals());

  it("sits nearest the nav: under a toast, which is under the rest pill — whatever order they mount in", () => {
    render(
      <DockProvider>
        <ToastProvider>
          {panel()}
          <DockItem id="rest-timer" priority={DOCK_PRIORITY.rest}>
            <p>rest</p>
          </DockItem>
          <Toaster />
        </ToastProvider>
      </DockProvider>,
      { container: document.getElementById("root")! },
    );
    expect(screen.getByText("Pull-up · set 2 deleted", { selector: ":not([role=status]) > span" })).toBeTruthy();
    expect(finish()).not.toBeNull();
    expect(order()).toEqual(["rest-timer", "toasts", "finish"]);
    expect(DOCK_FINISH_PRIORITY).toBeGreaterThan(DOCK_PRIORITY.toast);
    expect(DOCK_PRIORITY.toast).toBeGreaterThan(DOCK_PRIORITY.rest);
  });

  it("leaves the dock on a very short screen (under 30rem tall), by a media query on the pill", () => {
    render(<DockProvider>{panel()}</DockProvider>, { container: document.getElementById("root")! });
    expect(DOCK_FINISH_SHORT_SCREEN).toBe("[@media(max-height:30rem)]:hidden");
    expect(finish()!.className.split(" ")).toContain(DOCK_FINISH_SHORT_SCREEN);
    // The page's own button has no such rule: Finish is still at the end of the page.
    expect(screen.getByRole("button", { name: "Finish strength" }).className).not.toContain("max-height");
  });

  it("is the accent pill with the count, and one press finishes", async () => {
    const onFinish = vi.fn();
    render(<DockProvider>{panel({ onFinish })}</DockProvider>, { container: document.getElementById("root")! });
    expect(finish()!.textContent).toBe("Finish strength·7/7 sets");
    expect(finish()!.className).toContain("bg-accent");
    expect(finish()!.className).toContain("min-h-11");
    finish()!.click();
    expect(onFinish).toHaveBeenCalledTimes(1);
  });

  it("isn't rendered while sets are open, with a main lift skipped and nothing logged, or without `dock`", () => {
    for (const props of [
      { doneSets: 6 },
      { doneSets: 0, totalSets: 0, allowEmpty: true },
      { doneSets: 0, allowEmpty: true },
      { dock: false },
    ]) {
      const { unmount } = render(<DockProvider>{panel(props)}</DockProvider>);
      expect(finish(), JSON.stringify(props)).toBeNull();
      unmount();
    }
  });

  it("asks IntersectionObserver about the page's button, above the nav — and waits for its answer", () => {
    const seen: Array<{ el: Element; rootMargin?: string }> = [];
    let answer: ((entries: Array<{ isIntersecting: boolean }>) => void) | null = null;
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(
          cb: (entries: Array<{ isIntersecting: boolean }>) => void,
          private init?: { rootMargin?: string },
        ) {
          answer = cb;
        }
        observe(el: Element) {
          seen.push({ el, rootMargin: this.init?.rootMargin });
        }
        disconnect() {}
      },
    );
    render(<DockProvider>{panel()}</DockProvider>, { container: document.getElementById("root")! });
    expect(seen.map((s) => s.el)).toEqual([screen.getByRole("button", { name: "Finish strength" })]);
    // Only the bottom edge is pulled in (by what the nav covers; nothing in jsdom).
    expect(seen[0]!.rootMargin).toMatch(/^0px 0px -\d+px 0px$/);
    // Not known yet: no pill (it would flash over a button that is on screen).
    expect(finish()).toBeNull();
    expect(answer).not.toBeNull();
  });
});

describe("setsLeftSentence", () => {
  it("the sets left, then by part in order; leaves out what has nothing left", () => {
    expect(
      setsLeftSentence([
        { label: "Main lift", left: 4 },
        { label: "Accessories", left: 4 },
        { label: "Core", left: 0 },
      ]),
    ).toBe("8 sets left: Main lift 4, Accessories 4.");
    expect(setsLeftSentence([{ label: "Accessories", left: 1 }])).toBe("1 set left: Accessories 1.");
    expect(setsLeftSentence([{ label: "Core", left: 0 }])).toBe("");
  });
});

describe("Finish strength", () => {
  const strength = (o: Partial<Parameters<typeof FinishPanel>[0]> = {}) => (
    <DockProvider>
      <FinishPanel
        session={session}
        doneSets={5}
        totalSets={16}
        guardrail={{ left: "11 sets left: Accessories 5, Core 6.", onFinishMarkingRest: null }}
        onFinish={() => {}}
        onReopen={() => {}}
        {...o}
      />
    </DockProvider>
  );

  it("counts what is left once Strength has begun; the question offers to skip the rest, or Keep going", async () => {
    const onFinish = vi.fn();
    const onFinishMarkingRest = vi.fn();
    render(strength({ onFinish, guardrail: { left: "11 sets left: Accessories 5, Core 6.", onFinishMarkingRest } }));
    const button = screen.getByRole("button", { name: "Finish strength" });
    expect(document.getElementById(button.getAttribute("aria-describedby")!)!.textContent).toBe("11 sets to go");
    await userEvent.click(button);
    const question = await screen.findByRole("group", { name: "11 sets left: Accessories 5, Core 6." });
    expect(within(question).queryByRole("button", { name: "Finish" })).toBeNull();
    await userEvent.click(within(question).getByRole("button", { name: "Keep going" }));
    await userEvent.click(await screen.findByRole("button", { name: "Finish strength" }));
    await userEvent.click(await screen.findByRole("button", { name: "Finish, skip the rest" }));
    expect(onFinishMarkingRest).toHaveBeenCalledTimes(1);
    expect(onFinish).not.toHaveBeenCalled();
  });

  it("nothing left to mark (only exercises partly logged): the plain Finish", async () => {
    const onFinish = vi.fn();
    render(strength({ onFinish, guardrail: { left: "Accessories has 2 sets left.", onFinishMarkingRest: null } }));
    await userEvent.click(screen.getByRole("button", { name: "Finish strength" }));
    const question = await screen.findByRole("group", { name: "Accessories has 2 sets left." });
    await userEvent.click(within(question).getByRole("button", { name: "Finish" }));
    expect(onFinish).toHaveBeenCalledTimes(1);
  });

  it("no strength set logged: off, as ever — whatever rehab holds (it isn't counted)", () => {
    render(strength({ doneSets: 0, guardrail: { left: "Core has 6 sets left.", onFinishMarkingRest: vi.fn() } }));
    expect((screen.getByRole("button", { name: "Finish strength" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Log a set to finish.")).toBeTruthy();
  });

  it("not from the first view: nothing logged yet, no count under the button — the line keeps its place", () => {
    render(
      strength({
        doneSets: 0,
        allowEmpty: true,
        guardrail: { left: "16 sets left: Main lift 4, Accessories 12.", onFinishMarkingRest: vi.fn() },
      }),
    );
    const button = screen.getByRole("button", { name: "Finish strength" });
    expect(button.getAttribute("aria-describedby")).toBeNull();
    expect(document.querySelector("[aria-hidden='true'].h-4")!.textContent).toBe("");
  });

  it("finished: one quiet row — the heading and Reopen — no ring, no SETS / MOVED", async () => {
    const onReopen = vi.fn();
    render(strength({ onReopen, session: { ...session, completedAt: "2026-11-16T18:00:00.000Z" }, doneSets: 16 }));
    expect(screen.getByRole("heading", { level: 3, name: "Strength complete" })).toBeTruthy();
    expect(document.querySelector("svg circle")).toBeNull();
    expect(screen.queryByText("Sets")).toBeNull();
    expect(screen.queryByText("Moved")).toBeNull();
    const recap = document.querySelector<HTMLElement>("[data-recap]")!;
    // The room of the Finish button (3.25rem) and its line (0.75rem + 1rem).
    expect(recap.className).toContain("h-13");
    expect(recap.className).toContain("mb-7");
    const reopen = within(recap).getByRole("button", { name: "Reopen" });
    expect(reopen.className).toContain("label");
    await userEvent.click(reopen);
    expect(onReopen).toHaveBeenCalledOnce();
  });

  it("finished as the record (`compact`): the row's own height, none of the Finish button's room", () => {
    render(strength({ compact: true, session: { ...session, completedAt: "2026-11-16T18:00:00.000Z" }, doneSets: 16 }));
    const recap = document.querySelector<HTMLElement>("[data-recap]")!;
    expect(recap.className).toContain("min-h-11");
    expect(recap.className).not.toContain("h-13");
    expect(recap.className).not.toContain("mb-7");
    expect(within(recap).getByRole("button", { name: "Reopen" })).toBeTruthy();
  });

  it("the dock's pill says what it finishes", () => {
    render(strength({ dock: true, doneSets: 16 }), { container: document.getElementById("root")! });
    const pill = within(document.querySelector<HTMLElement>("[data-dock]")!).getByRole("button", { name: "Finish strength · 16/16 sets" });
    expect(pill.textContent).toBe("Finish strength·16/16 sets");
  });
});
