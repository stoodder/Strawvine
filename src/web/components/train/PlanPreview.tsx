/**
 * A previewed day's Strength or Rehab body (DESIGN A.2 "a preview", mockup 09): what the plan holds,
 * **one line per exercise** — "Sandbag clean" over "5 × 5 · 150 lb", the main lift as its rows read
 * ("170 × 6 · 160 × 8 · 150 × 10 · 140 × 12 AMRAP"), a superset's members with their place ("A1").
 * It stands in for the read-only set rows a preview used to show. Pure, and nothing in it can be
 * pressed: a preview never saves.
 *
 * Each line is what the sets' targets say, in the words of a done exercise's folded row
 * (`exerciseSummary`, given every set at its targets).
 */
import type { ReactNode } from "react";
import { addDays, formatShortDate, weekdayName } from "../../../shared/dates";
import { rehabTemplateSource, rehabWeek } from "../../../shared/rehab";
import type { Block, BlockExercise, RehabProgram, Session } from "../../../shared/schemas";
import { exerciseSummary } from "./exerciseSummary";

/**
 * Where a previewed rehab session starts from (DESIGN A.2 "a preview", mockup 09): "from Wed's
 * session" — the session its carry rule picks (`rehabTemplateSource`), named by its weekday when
 * it is within the last week, else its short date. Null when nothing carries (a first session).
 */
export function rehabCarryNote(date: string, program: Pick<RehabProgram, "id" | "carry">, sessions: ReadonlyArray<Session>): string | null {
  const source = rehabTemplateSource(date, program, sessions);
  if (!source) return null;
  const recent = source.date >= addDays(date, -6);
  return `from ${recent ? weekdayName(source.date, true) : formatShortDate(source.date)}'s session`;
}

/**
 * A previewed rehab section's meta: "Knee rehab · Week 2 · from Wed's session" (the carry
 * note when something carries).
 */
export function rehabPreviewMeta(
  date: string,
  program: Pick<RehabProgram, "id" | "carry" | "name" | "start" | "weeks" | "end">,
  sessions: ReadonlyArray<Session>,
): string {
  const week = rehabWeek(program, date);
  const from = rehabCarryNote(date, program, sessions);
  return [program.name || "Rehab block", week !== null ? `Week ${week}` : null, from].filter(Boolean).join(" · ");
}

/** An exercise's plan in one line ("3 × 10 · 50 lb"): its sets taken at their targets. */
export function planLine(ex: Pick<BlockExercise, "sets" | "measure">, kind: Block["kind"], weighted: boolean): string {
  const sets = ex.sets.map((s) => ({ ...s, done: true, reps: s.targetReps, weight: s.targetWeight }));
  return exerciseSummary({ ...ex, sets }, kind, weighted).text;
}

export interface PlanGroup {
  /** The subsection's label ("Main lift", "Accessories", "Core"); none for a section without subsections. */
  label?: string;
  /** At the right of the label ("max 225"). */
  right?: ReactNode;
  blocks: ReadonlyArray<Block>;
}

export function PlanPreview({
  groups,
  letters,
  exName,
  exWeighted,
  note,
}: {
  groups: ReadonlyArray<PlanGroup>;
  /** Superset letters, page-wide. */
  letters: ReadonlyMap<string, string>;
  exName: (id: number) => string;
  exWeighted: (id: number) => boolean;
  /** A closing line ("Carried over from your last Friday."). */
  note?: ReactNode;
}) {
  const shown = groups.filter((g) => g.blocks.some((b) => b.exercises.length));
  return (
    <div data-plan-preview="">
      {shown.map((g, gi) => (
        <section key={g.label ?? gi} className={gi ? "mt-8" : undefined} data-subsection={g.label?.toLowerCase()}>
          {g.label && (
            <div className="mb-4 flex items-center gap-3">
              <h3 className="label shrink-0">{g.label}</h3>
              <div className="rule min-w-4 flex-1" />
              {g.right && <div className="ml-auto shrink-0">{g.right}</div>}
            </div>
          )}
          <ul className="space-y-3.5">
            {g.blocks.flatMap((b) =>
              b.exercises.map((e, i) => {
                const tag = b.exercises.length > 1 ? `${letters.get(b.id) ?? ""}${i + 1}` : null;
                const line = planLine(e, b.kind, b.kind === "primary" || exWeighted(e.exerciseId));
                return (
                  <li key={`${b.id}:${i}`} className="min-w-0">
                    <div className="truncate text-[0.9375rem] text-fg-2">
                      {tag && <span className="label mr-2 text-glow">{tag}</span>}
                      {exName(e.exerciseId)}
                    </div>
                    {line && <div className="num mt-0.5 text-sm text-mute">{line}</div>}
                  </li>
                );
              }),
            )}
          </ul>
        </section>
      ))}
      {note && <p className="mt-6 text-xs leading-relaxed text-mute">{note}</p>}
    </div>
  );
}
