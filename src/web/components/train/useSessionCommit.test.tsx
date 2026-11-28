import { describe, expect, it } from "vitest";
import type { Block, Session } from "../../../shared/schemas";
import { backToDraft, settled } from "./useSessionCommit";

const set = (id: string, done = false) => ({
  id,
  targetReps: 10,
  targetWeight: null,
  reps: done ? 10 : null,
  weight: null,
  done,
  amrap: false,
  appliedProgressionLb: null,
});
const rehab = (id: string, rehabId = "knee", done = false): Block => ({
  id,
  kind: "rehab",
  rehab: rehabId,
  exercises: [{ exerciseId: 9, measure: "reps", sets: [set(`${id}1`, done)] }],
});
const main: Block = { id: "m", kind: "primary", exercises: [{ exerciseId: 1, measure: "reps", sets: [set("m1", true)] }] };
const doc = (blocks: Block[]): Session => ({
  date: "2026-10-26",
  label: "Push",
  cycle: 1,
  week: 1,
  deload: false,
  primaryMaxLb: 225,
  blocks,
  notes: "",
  completedAt: null,
});

describe("backToDraft (an Undo back to the live rehab draft)", () => {
  const shown = doc([main, rehab("a"), rehab("b")]);
  const draftIds = new Set(["a", "b"]);

  it("takes a rehab block's draft back out when all its blocks are as they were shown — the rest stays as it is now", () => {
    const restored = doc([
      { ...main, exercises: [{ ...main.exercises[0]!, sets: [set("m1", true), set("m2", true)] }] },
      rehab("a"),
      rehab("b"),
    ]);
    const back = backToDraft(restored, shown, draftIds);
    expect(back.blocks.map((b) => b.id)).toEqual(["m"]);
    expect(back.blocks[0]!.exercises[0]!.sets).toHaveLength(2);
  });

  it("keeps a rehab block one of whose blocks changed since (a set logged), and blocks of other rehab blocks", () => {
    const logged = doc([main, rehab("a"), rehab("b", "knee", true)]);
    expect(backToDraft(logged, shown, draftIds)).toBe(logged);
    const other = doc([main, rehab("a"), rehab("b"), rehab("c", "hip")]);
    expect(backToDraft(other, shown, draftIds).blocks.map((b) => b.id)).toEqual(["m", "c"]);
    // One of them gone (removed since): what is left is the day's rehab now.
    const one = doc([main, rehab("a")]);
    expect(backToDraft(one, shown, draftIds)).toBe(one);
  });

  it("is the same object without a draft", () => {
    const s = doc([main]);
    expect(backToDraft(s, shown, new Set())).toBe(s);
  });
});

describe("settled", () => {
  it("a finished session with no strength set logged opens again — rehab sets don't finish strength", () => {
    const s = {
      ...doc([{ ...main, exercises: [{ ...main.exercises[0]!, sets: [set("m1")] }] }, rehab("a", "knee", true)]),
      completedAt: "x",
    };
    expect(settled(s).completedAt).toBeNull();
  });
});
