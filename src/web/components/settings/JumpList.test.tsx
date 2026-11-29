/**
 * Jumping to a section by its anchor (`jumpToSection`), Train's rehab sections found by their block
 * whatever ids the day gives them, and the key scroll positions are kept by (`scrollRestorationKey`):
 * a hash URL loaded cold or reloaded lands on its section.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { jumpToSection, scrollRestorationKey } from "./JumpList";

const scrolled: string[] = [];
Element.prototype.scrollIntoView = function (this: Element) {
  scrolled.push(this.id);
};

/** Train's rehab sections as it renders them: a wrapper naming the block, its section with the day's anchor. */
function train(...blocks: Array<[block: string, anchor: string]>) {
  document.body.innerHTML = blocks
    .map(([block, anchor]) => `<div data-rehab-section="${block}"><section id="${anchor}"><h2 data-section-heading tabindex="-1">Rehab</h2></section></div>`)
    .join("");
}

afterEach(() => {
  scrolled.length = 0;
  document.body.innerHTML = "";
});

describe("jumpToSection and Train's rehab sections", () => {
  it("a day's only rehab section (`#rehab`) is found by its block's anchor too", () => {
    train(["knee", "rehab"]);
    expect(jumpToSection("rehab-knee")).toBe(true);
    expect(scrolled).toEqual(["rehab"]);
    expect(document.activeElement?.textContent).toBe("Rehab");
    expect(jumpToSection("rehab")).toBe(true);
    expect(scrolled).toEqual(["rehab", "rehab"]);
  });

  it("with two, each by its block's id, wherever it sits — and a bare `#rehab` is the first", () => {
    train(["hip", "rehab-hip"], ["knee", "rehab-knee"]);
    expect(jumpToSection("rehab-knee")).toBe(true);
    expect(jumpToSection("rehab-hip")).toBe(true);
    expect(jumpToSection("rehab")).toBe(true);
    expect(scrolled).toEqual(["rehab-knee", "rehab-hip", "rehab-hip"]);
  });

  it("an anchor naming nothing there: no jump", () => {
    train(["knee", "rehab"]);
    expect(jumpToSection("rehab-hip")).toBe(false);
    expect(jumpToSection("zone2")).toBe(false);
    expect(scrolled).toEqual([]);
  });
});

describe("scrollRestorationKey", () => {
  it("without a hash: the router's key, so Back and Forward restore where each entry was left", () => {
    expect(scrollRestorationKey({ key: "abc", hash: "" })).toBe("abc");
  });

  it("with a hash: this page load's own — a position saved by an earlier load (the first location's key is always \"default\") is never restored over it", async () => {
    const key = scrollRestorationKey({ key: "default", hash: "#zone2" });
    expect(key).not.toBe("default");
    expect(key).toContain("#zone2");
    // The same within the load (Back and Forward to it still find its position)…
    expect(scrollRestorationKey({ key: "default", hash: "#zone2" })).toBe(key);
    // …and another in the next load.
    vi.resetModules();
    vi.useFakeTimers({ now: Date.now() + 60_000 });
    const next = (await import("./JumpList")).scrollRestorationKey({ key: "default", hash: "#zone2" });
    vi.useRealTimers();
    expect(next).not.toBe(key);
  });
});
