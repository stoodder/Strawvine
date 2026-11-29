/**
 * An exercise's options sheet on Train (its row's ⋯): log as planned, its sets, the superset, the
 * subsection, skip — then what changes the exercise everywhere (edit), and last what takes it out
 * (remove). It holds no state and saves nothing: every row closes the sheet and acts through
 * `on` (the screen's commit, sheets and focus).
 */
import { ArrowRightLeft, Check, Link2, ListChecks, Pencil, SkipForward, Trash2, Unlink2 } from "lucide-react";
import type { Block, BlockExercise } from "../../../shared/schemas";
import { shownLoad } from "../../../shared/session";
import { MAX_BLOCKS } from "../../../shared/sessionStructure";
import { Sheet } from "../ui";
import { loggable, roundSize } from "./ExerciseBlockList";
import { describeSet } from "./sessionEdit";
import { measureUnit } from "./SetSheets";

/** What the sheet's rows do; each is called with the sheet still open (the screen closes it). */
export interface ExerciseActions {
  /** Log this exercise's open sets as planned. */
  logRemaining: () => void;
  /** Log the superset's next round as planned. */
  logRound: () => void;
  /** Log every open set of the superset as planned. */
  logSuperset: () => void;
  /** Open the set editor on one of its sets. */
  editSet: (setId: string) => void;
  deleteSet: (setId: string) => void;
  /** The superset sheet: to manage this superset, or to make one with this exercise. */
  manageSuperset: () => void;
  removeFromSuperset: () => void;
  /** Move the block to the other subsection of Strength (`moveTo`). */
  moveSection: () => void;
  skip: () => void;
  editExercise: () => void;
  remove: () => void;
}

export interface ExerciseActionsTarget {
  block: Block;
  exercise: BlockExercise;
  name: string;
  /** Its superset's letter ("" for none). */
  letter: string;
  /** It logs a load. */
  weighted: boolean;
}

export function ExerciseActionsSheet({
  target,
  onClose,
  weekday,
  blocksFull,
  canEdit,
  moveTo,
  on,
}: {
  /** The exercise the sheet is open for; none: closed. */
  target: ExerciseActionsTarget | null;
  onClose: () => void;
  /** The day's weekday, as the skip and remove rows name the plan they keep or change. */
  weekday: string;
  /** The session holds as many blocks as it can: an exercise can't leave its superset. */
  blocksFull: boolean;
  /** The exercise is known (its Edit exercise sheet has something to edit). */
  canEdit: boolean;
  /** The subsection an accessory block can move to; null for a rehab block. */
  moveTo: "Accessories" | "Core" | null;
  on: ExerciseActions;
}) {
  return (
    <Sheet open={!!target} onClose={onClose} title={target ? target.name : ""}>
      {target && <ActionsBody target={target} weekday={weekday} blocksFull={blocksFull} canEdit={canEdit} moveTo={moveTo} on={on} />}
    </Sheet>
  );
}

function ActionsBody({
  target: { block, exercise, letter, weighted },
  weekday,
  blocksFull,
  canEdit,
  moveTo,
  on,
}: {
  target: ExerciseActionsTarget;
  weekday: string;
  blocksFull: boolean;
  canEdit: boolean;
  moveTo: "Accessories" | "Core" | null;
  on: ExerciseActions;
}) {
  return (
    // In order of use mid-session: log as planned, the sets, the superset, skip — then what
    // changes the exercise everywhere (edit), and last what takes it out (remove).
    <div className="pb-2">
      {(() => {
        // "Log as planned": this exercise's open sets, and for a superset the next round / the whole block.
        const exOpen = exercise.sets.filter(loggable).length;
        const isSuperset = block.exercises.length > 1;
        const live = block.exercises.filter((e) => !e.skipped);
        const blockOpen = live.reduce((n, e) => n + e.sets.filter(loggable).length, 0);
        const round = roundSize(block);
        const row =
          "tap flex min-h-12 w-full items-center gap-3 rounded-2xl bg-accent/[0.07] px-4 py-3 text-left text-fg disabled:opacity-40";
        if (!exOpen && !(isSuperset && blockOpen)) return null;
        return (
          <div className="mb-6">
            <h4 className="label mb-2">Log as planned</h4>
            <div className="space-y-2">
              {exOpen > 0 && (
                <button type="button" className={row} onClick={on.logRemaining}>
                  <ListChecks size={16} className="shrink-0 text-accent" />
                  <span className="flex-1">Log remaining sets</span>
                  <span className="num text-sm text-fg-2">{exOpen}</span>
                </button>
              )}
              {isSuperset && round > 1 && (
                <button type="button" className={row} onClick={on.logRound}>
                  <Link2 size={16} className="shrink-0 text-glow" />
                  <span className="flex-1">Log next round of Superset {letter}</span>
                  <span className="num text-sm text-fg-2">{round}</span>
                </button>
              )}
              {isSuperset && blockOpen > exOpen && (
                <button type="button" className={row} onClick={on.logSuperset}>
                  <Link2 size={16} className="shrink-0 text-glow" />
                  <span className="flex-1">Log all of Superset {letter}</span>
                  <span className="num text-sm text-fg-2">{blockOpen}</span>
                </button>
              )}
            </div>
          </div>
        );
      })()}

      <h4 className="label mb-2">Edit sets</h4>
      {exercise.sets.length ? (
        <ul className="space-y-2">
          {exercise.sets.map((s, si) => {
            const unit = measureUnit(exercise.measure);
            const reps = s.done ? s.reps : s.targetReps;
            const weight = shownLoad(s, weighted);
            return (
              <li key={s.id} className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label={`Edit set ${si + 1}: ${describeSet(s, exercise.measure, weighted)}${s.done ? ", logged" : ""}`}
                  className="tap flex min-h-11 min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 rounded-2xl bg-white/[0.04] px-4 py-3 text-left"
                  onClick={() => on.editSet(s.id)}
                >
                  <span className="flex items-center gap-2 text-sm">
                    Set {si + 1}
                    {s.done && <Check size={12} strokeWidth={3} className="text-accent" />}
                  </span>
                  <span className="num text-sm text-fg-2">
                    {reps ?? "—"}
                    {unit || " reps"}
                    {weight ? ` · ${weight} lb` : weighted ? " · — lb" : ""}
                  </span>
                </button>
                <button
                  type="button"
                  aria-label={`Delete set ${si + 1}`}
                  className="tap grid h-11 w-11 shrink-0 place-items-center rounded-2xl text-mute hover:text-warn"
                  onClick={() => on.deleteSet(s.id)}
                >
                  <Trash2 size={15} />
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-mute">No sets.</p>
      )}

      <div className="mt-6 space-y-2">
        {block.exercises.length > 1 ? (
          <>
            <button
              type="button"
              aria-haspopup="dialog"
              className="tap flex w-full items-center gap-3 rounded-2xl bg-white/[0.04] px-4 py-3.5 text-left"
              onClick={on.manageSuperset}
            >
              <Link2 size={16} className="shrink-0 text-glow" />
              <span>
                Manage Superset {letter}
                <span className="block text-xs text-fg-2">Order, add from this workout, remove</span>
              </span>
            </button>
            <button
              type="button"
              aria-disabled={blocksFull || undefined}
              className="tap flex w-full items-center gap-3 rounded-2xl bg-white/[0.04] px-4 py-3.5 text-left aria-disabled:cursor-default aria-disabled:opacity-60"
              onClick={blocksFull ? undefined : on.removeFromSuperset}
            >
              <Unlink2 size={16} className="shrink-0 text-mute" />
              <span>
                Remove from superset
                <span className="block text-xs text-fg-2">
                  {blocksFull ? `A session holds up to ${MAX_BLOCKS} blocks` : "Stays in the workout, on its own after the superset"}
                </span>
              </span>
            </button>
          </>
        ) : (
          <button
            type="button"
            aria-haspopup="dialog"
            className="tap flex w-full items-center gap-3 rounded-2xl bg-white/[0.04] px-4 py-3.5 text-left"
            onClick={on.manageSuperset}
          >
            <Link2 size={16} className="shrink-0 text-glow" />
            <span>
              Superset with another exercise
              <span className="block text-xs text-fg-2">From this workout or a new one</span>
            </span>
          </button>
        )}
        {moveTo && (
          <button
            type="button"
            data-move-section=""
            className="tap flex w-full items-center gap-3 rounded-2xl bg-white/[0.04] px-4 py-3.5 text-left"
            onClick={on.moveSection}
          >
            <ArrowRightLeft size={16} aria-hidden className="shrink-0 text-mute" />
            <span>
              Move to {moveTo}
              <span className="block text-xs text-fg-2">
                {block.exercises.length > 1 ? `The whole Superset ${letter}` : "With its sets"}
              </span>
            </span>
          </button>
        )}
        <button
          type="button"
          className="tap flex w-full items-center gap-3 rounded-2xl bg-white/[0.04] px-4 py-3.5 text-left"
          onClick={on.skip}
        >
          <SkipForward size={16} className="shrink-0 text-mute" />
          <span>
            Skip today
            <span className="block text-xs text-fg-2">Stays in next {weekday}'s plan</span>
          </span>
        </button>
        {canEdit && (
          <button
            type="button"
            aria-haspopup="dialog"
            className="tap flex w-full items-center gap-3 rounded-2xl bg-white/[0.04] px-4 py-3.5 text-left"
            onClick={on.editExercise}
          >
            <Pencil size={16} aria-hidden className="shrink-0 text-mute" />
            <span className="min-w-0">
              Edit exercise
              <span className="block text-xs text-fg-2">Name, category, measure, load, max · every session</span>
            </span>
          </button>
        )}
        <button
          type="button"
          className="tap flex w-full items-center gap-3 rounded-2xl bg-warn/[0.06] px-4 py-3.5 text-left text-warn"
          onClick={on.remove}
        >
          {/* Strength's next same-weekday session carries from this one; rehab's starts from its last session with a set logged. */}
          <Trash2 size={16} /> {block.kind === "rehab" ? "Remove from this session" : `Remove — also from future ${weekday}s`}
        </button>
      </div>
    </div>
  );
}
