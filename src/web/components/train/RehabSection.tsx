/**
 * The day's rehab on Train (DESIGN A.2, A.4, B.3, B.4, mockup 04): one numbered section per rehab
 * block in force or planned on the day (`daySections`), its head "03 Rehab · Knee rehab · Week 2
 * of 6" (the name links to Program › Rehab) with the count, hairline and — while nothing of it is
 * logged — Not today. Its body is the rehab blocks in an `ExerciseBlockList`: the same list
 * context and actions as Accessories (supersets, "Log next round", folds, the rest timer), with no
 * load hints (rehab follows its protocol), ending in its own "+ Exercise" and Reorder.
 *
 * Until something of it is logged the day shows a live draft (`rehabTemplate`, the screen's);
 * the first edit saves it through the screen's commit. With no exercises yet it is **not set up**:
 * a line saying so, "+ Exercise", and — when an earlier rehab block has sessions — "Start from
 * <its name>'s last session". Not today shows one muted line (what it held) and Bring back, held
 * while a field is typed in (`useHeldSkip`).
 *
 * It holds no state and saves nothing: every control goes through the screen.
 */
import { useId } from "react";
import { Link } from "react-router";
import { ArrowUpDown, Plus } from "lucide-react";
import { rehabWeek } from "../../../shared/rehab";
import type { Block, RehabProgram } from "../../../shared/schemas";
import type { DaySection as DaySectionInfo, ScopeState } from "../../../shared/sections";
import { MAX_BLOCKS } from "../../../shared/sessionStructure";
import { SECTION_STATE } from "../sections/LogSection";
import { DaySection } from "./DaySection";
import { ExerciseBlockList, type BlockActions, type BlockListContext } from "./ExerciseBlockList";
import { useHeldSkip } from "./heldSkip";
import type { SectionProps } from "./sectionProps";
import { heldNames } from "./StrengthSection";

export interface RehabSectionProps extends SectionProps {
  /** The rehab section as the day has it (`daySections`: status, counts, its rehab block). */
  section: DaySectionInfo;
  /** Its blocks in the day's session as shown (the live draft until the first edit saves it). */
  blocks: ReadonlyArray<Block>;
  /** Its state for Not today (`scopeState(session, { rehab: id })`). */
  state: ScopeState;
  /** What every block list on the page reads (letters run through the page). */
  list: BlockListContext;
  blockActions: BlockActions;
  /** "+ Exercise": the add sheet, adding into this rehab block. */
  onAdd: () => void;
  /** The session holds its most blocks. */
  blocksFull: boolean;
  /** "Reorder" (two or more blocks): the workout order sheet for this rehab block. */
  onReorder: () => void;
  onSkip: () => void;
  onBringBack: () => void;
  /** Not set up, an earlier rehab block has sessions: start from its last one (its name). */
  startFrom?: { name: string; onStart: () => void } | null;
  /**
   * Added for the day and nothing of it saved ("Added for today", view state): the head offers
   * Remove in place of Not today.
   */
  onRemove?: () => void;
}

/** "Knee rehab · Week 2 of 6" (a block naming no rehab block in settings: none). */
function rehabMeta(program: RehabProgram | null, date: string) {
  if (!program) return null;
  const week = rehabWeek(program, date);
  return { name: program.name || "Rehab block", week: week !== null ? `Week ${week} of ${program.weeks}` : null };
}

export function RehabSection({
  day,
  index,
  current = false,
  anchor,
  folded = false,
  section,
  blocks,
  state,
  list,
  blockActions,
  onAdd,
  blocksFull,
  onReorder,
  onSkip,
  onBringBack,
  startFrom,
  onRemove,
}: RehabSectionProps) {
  const id = useId();
  const { isPreview, date } = day;
  const rehabId = section.rehab?.id ?? "";
  const held = useHeldSkip(state.status === "skipped", `${date}:rehab:${rehabId}`);
  const status = section.status;
  const shownSkipped = held.shown;
  const headState = shownSkipped ? "skipped" : status === "skipped" ? "todo" : SECTION_STATE[status];
  const c = section.counts;
  const meta = rehabMeta(section.rehab?.program ?? null, date);
  const empty = blocks.length === 0;

  return (
    <div data-rehab-section={rehabId}>
      <DaySection
        id={anchor ?? "rehab"}
        index={index}
        title="Rehab"
        current={current}
        meta={
          meta && (
            <>
              {/* The name opens Program › Rehab (its full block: days, length, carry): underlined, as the jump lists' links
                  are, so it reads as a link in its line without relying on colour. */}
              <Link
                to="/program#rehab"
                className="text-fg-2 underline decoration-white/25 decoration-1 underline-offset-[3px] hover:decoration-accent"
              >
                {meta.name}
              </Link>
              {meta.week && ` · ${meta.week}`}
              {onRemove && (day.isToday ? " · Added for today" : " · Added")}
            </>
          )
        }
        action={
          onRemove && (
            <button
              type="button"
              onClick={onRemove}
              aria-label="Remove Rehab"
              className="label tap inline-flex min-h-11 shrink-0 items-center px-2 text-mute"
            >
              Remove
            </button>
          )
        }
        state={headState}
        count={c.total ? c : undefined}
        progress={!isPreview && c.total && !shownSkipped ? c.done / c.total : undefined}
        onSkip={
          !isPreview && !shownSkipped && state.canSkip && !onRemove
            ? () => {
                held.ask(true);
                onSkip();
              }
            : undefined
        }
        onBringBack={
          shownSkipped && !isPreview
            ? () => {
                held.ask(false);
                onBringBack();
              }
            : undefined
        }
        skippedLine={heldNames(blocks, list.exName)}
        folded={folded && status === "done" && !shownSkipped}
      >
        {empty ? (
          <p className="mb-2 text-sm text-mute" data-rehab-empty="">
            {isPreview
              ? "Nothing set up for this session yet."
              : "Not set up yet: add this session's exercises — the next session starts from them."}
          </p>
        ) : (
          <ExerciseBlockList blocks={blocks} ctx={list} actions={blockActions} />
        )}
        {!isPreview && (
          <div className="flex min-h-11 flex-wrap items-center gap-x-4">
            <button
              type="button"
              aria-haspopup="dialog"
              aria-label="Add exercise to Rehab"
              aria-describedby={blocksFull ? `${id}-full` : undefined}
              disabled={blocksFull}
              data-add-to="rehab"
              className="tap label -ml-2 inline-flex min-h-11 items-center gap-1.5 px-2 whitespace-nowrap text-accent disabled:text-mute disabled:opacity-60"
              onClick={onAdd}
            >
              <Plus size={12} aria-hidden /> Exercise
            </button>
            {empty && startFrom && (
              <button
                type="button"
                data-rehab-start-from=""
                className="tap label inline-flex min-h-11 items-center px-2 text-left text-accent"
                onClick={startFrom.onStart}
              >
                Start from {startFrom.name}'s last session
              </button>
            )}
            {blocksFull && (
              <span id={`${id}-full`} className="text-xs text-mute">
                A session holds up to {MAX_BLOCKS} blocks
              </span>
            )}
            {blocks.length > 1 && (
              <button
                type="button"
                aria-haspopup="dialog"
                aria-label="Reorder rehab"
                className="tap label ml-auto -mr-2 inline-flex min-h-11 items-center gap-1.5 px-2 text-mute"
                onClick={onReorder}
              >
                <ArrowUpDown size={12} aria-hidden /> Reorder
              </button>
            )}
          </div>
        )}
      </DaySection>
    </div>
  );
}
