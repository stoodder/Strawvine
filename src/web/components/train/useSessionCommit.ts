/**
 * How the Train screen saves a session edit, and offers to undo it: `commit` (the first edit
 * persists a live draft; an Undo reverts only what the edit touched, on the session as it is when
 * Undo is tapped), `offerUndo` (an Undo toast for anything else) and the one Undo toast standing
 * (`retireUndo`). Every section of the day saves through the same `commit`.
 */
import { useEffect, useRef } from "react";
import type { Block, Session } from "../../../shared/schemas";
import { savedAfterEdit, strengthCounts } from "../../../shared/session";
import { deepEqual } from "../../lib/merge";
import { cachedSession, useDeleteSession, useSaveSession } from "../../lib/store";
import { useToast } from "../Toast";
import { mapBlock, mapExercise, type ExRef } from "./sessionEdit";

/**
 * A finished session stays consistent with its sets: once no strength set is logged in it any
 * more (an Undo or unlog after Finish; rehab sets don't finish strength), it's open again — unless
 * the main lift was skipped, which may finish with nothing logged.
 */
export const settled = (s: Session): Session =>
  s.completedAt && strengthCounts(s).done === 0 && !s.blocks.some((b) => b.kind === "primary" && b.skipped)
    ? { ...s, completedAt: null }
    : s;

/** An edit's Undo (see `commit`): apply it now, or offer it in a toast. */
export interface UndoHandle {
  run: () => void;
  offer: () => void;
  /** Its toast is up (offered, not yet closed or used): "Bring back" can do what its Undo does. */
  isOffered: () => boolean;
}

/** How an edit can be undone (see `commit`). */
export interface CommitUndo {
  message: string;
  scope?: ExRef | { blockId: string };
  /**
   * Custom revert on top of the latest saved session (instead of `scope`); `saved` is what
   * this edit saved. A string instead says why it can't be undone any more (shown as a toast).
   */
  revert?: (cur: Session, saved: Session) => Session | string;
  duration?: number;
  /** After the Undo is applied: where focus should go (the toast's button is gone). */
  onUndone?: () => void;
  /** false: no toast now (an open sheet offers the undo itself; `offer` shows it later). */
  toast?: boolean;
}

/**
 * `restored` (an Undo's result) with the live rehab draft given back: the blocks `shown` held that the session
 * didn't store (`draftIds`: the draft the undone edit saved) are taken out again for each rehab block whose blocks
 * are all back as they were shown — the same ids, nothing else of that rehab block — so the day shows its live
 * draft as before the edit (SPEC §6.8). A rehab block edited since (a set logged in another of its blocks) keeps
 * what it holds, the undone block back as shown. The same object when there is nothing to give back.
 */
export function backToDraft(restored: Session, shown: Session, draftIds: ReadonlySet<string>): Session {
  if (!draftIds.size) return restored;
  const groups = new Map<string, Block[]>();
  for (const b of shown.blocks) if (draftIds.has(b.id)) groups.set(b.rehab ?? "", [...(groups.get(b.rehab ?? "") ?? []), b]);
  const drop = new Set<string>();
  for (const [id, drafted] of groups) {
    const now = restored.blocks.filter((b) => b.kind === "rehab" && (b.rehab ?? "") === id);
    const asShown =
      now.length > 0 &&
      now.length === drafted.length &&
      now.every((b) =>
        deepEqual(
          b,
          drafted.find((d) => d.id === b.id),
        ),
      );
    if (asShown) for (const b of now) drop.add(b.id);
  }
  return drop.size ? { ...restored, blocks: restored.blocks.filter((b) => !drop.has(b.id)) } : restored;
}

/** Save a session edit (see `useSessionCommit`). */
export type Commit = (edited: Session, undo?: CommitUndo) => UndoHandle | undefined;

export interface SessionCommitInput {
  date: string;
  /** A preview never saves. */
  isPreview: boolean;
  /** The session as saved for the day (null: none yet, the draft is shown). */
  saved: Session | null;
  /** The session as saved, or the live draft. */
  stored: Session;
  /** What the screen shows and edits (`effectiveSession` of `stored`). */
  session: Session;
  /**
   * A sheet is open: it makes the app (and its toasts) inert and the toast would sit over the
   * sheet's buttons, so the last undo offer is retired when one opens.
   */
  sheetOpen: boolean;
}

export function useSessionCommit({ date, isPreview, saved, stored, session, sheetOpen }: SessionCommitInput) {
  const saveSession = useSaveSession();
  const deleteSession = useDeleteSession();
  const toast = useToast();

  // --- Undo toasts --------------------------------------------------------------------------
  const lastToast = useRef<number | null>(null);
  const offerUndo = (message: string, onUndo: () => void, duration = 7000, onClose?: () => void) => {
    if (lastToast.current !== null) toast.dismiss(lastToast.current);
    lastToast.current = toast.show({ message, duration, action: { label: "Undo", onAction: onUndo }, onClose });
    return lastToast.current;
  };
  /** Take down the Undo toast standing, if any (it would undo into what comes next). */
  const retireUndo = () => {
    if (lastToast.current !== null) {
      toast.dismiss(lastToast.current);
      lastToast.current = null;
    }
  };

  // A sheet makes the app (and its toasts) inert and the toast would sit over the sheet's
  // buttons: retire the last undo offer when one opens.
  useEffect(() => {
    if (sheetOpen && lastToast.current !== null) {
      toast.dismiss(lastToast.current);
      lastToast.current = null;
    }
  }, [sheetOpen, toast]);

  /**
   * Save a change (the first one persists a draft). With `undo`, offer to revert it: just the
   * touched exercise (or block) when `scope` is given (later edits elsewhere survive), else the
   * whole session. Undoing the only change to a draft drops it back to the live plan.
   * A preview never saves. Returns the undo (it applies once): `run` applies it from elsewhere (an
   * open sheet's own Undo; the toast goes), `offer` shows the toast later (with `toast: false`).
   */
  const commit: Commit = (edited, undo) => {
    if (isPreview) return;
    const before = stored;
    /** What the screen showed as the edit was made: the stored session and any live rehab draft (Train's). */
    const shown = session;
    const draftIds = new Set(session.blocks.filter((b) => !stored.blocks.some((x) => x.id === b.id)).map((b) => b.id));
    const wasDraft = !saved;
    // Exercises the edit didn't touch are saved as stored: they keep following their exercise.
    const next = settled(savedAfterEdit(edited, session, stored));
    saveSession(next);
    if (!undo) return;
    let used = false;
    let toastId: number | null = null;
    let offered = false;
    const apply = () => {
      if (used) return;
      used = true;
      const cur = cachedSession(date) ?? next;
      let restored = before;
      const scope = undo.scope;
      if (undo.revert) {
        const r = undo.revert(cur, next);
        if (typeof r === "string") {
          toast.show({ message: r, tone: "warn" });
          return;
        }
        restored = r;
      } else if (scope) {
        // A block of the live draft that this edit saved was, before it, as shown — never the whole session stored
        // then, which would take later edits elsewhere with it (a main-lift set logged since).
        const prevBlock =
          before.blocks.find((b) => b.id === scope.blockId) ??
          (draftIds.has(scope.blockId) ? shown.blocks.find((b) => b.id === scope.blockId) : undefined);
        const curBlock = cur.blocks.find((b) => b.id === scope.blockId);
        const same = (i: number) => {
          const p = prevBlock?.exercises[i];
          return p && curBlock?.exercises[i]?.exerciseId === p.exerciseId ? p : null;
        };
        if ("exIdx" in scope) {
          const prevEx = same(scope.exIdx);
          if (prevEx) restored = mapExercise(cur, scope, () => prevEx);
        } else if (prevBlock && curBlock)
          restored = mapBlock(cur, scope.blockId, (b) => ({ ...b, exercises: b.exercises.map((e, i) => same(i) ?? e) }));
      }
      // Undone back to the live draft: a rehab draft the edit saved is a draft again, and a day that had no session
      // before has none again.
      restored = backToDraft(restored, shown, draftIds);
      if (wasDraft && deepEqual(restored, before)) deleteSession(date);
      else saveSession(settled(restored));
      undo.onUndone?.();
    };
    const offer = () => {
      if (used) return;
      offered = true;
      const id = offerUndo(undo.message, apply, undo.duration, () => {
        if (toastId === id) offered = false;
      });
      toastId = id;
    };
    if (undo.toast !== false) offer();
    return {
      run: () => {
        if (toastId !== null) {
          toast.dismiss(toastId);
          if (lastToast.current === toastId) lastToast.current = null;
        }
        apply();
      },
      offer,
      isOffered: () => offered && !used,
    };
  };

  return { commit, offerUndo, retireUndo };
}
