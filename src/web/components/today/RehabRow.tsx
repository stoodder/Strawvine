import { ChevronRight } from "lucide-react";
import { Link } from "react-router";
import type { ISODate } from "../../../shared/dates";
import { rehabWeek } from "../../../shared/rehab";
import type { DaySection } from "../../../shared/sections";

/** One rehab block's row on Today: what Train's section for it says, in a line (SPEC §3). */
export interface RehabRowInfo {
  /** The rehab block's id (`""`: rehab blocks naming none). */
  key: string;
  /** "Knee rehab · Week 2". */
  what: string;
  /** "2/9 sets", "Not today", "Done", "Not done", "Not set up". */
  state: string;
  /** "2 of 9 sets": `state` in words, for a screen reader. */
  said: string;
  done: boolean;
  /** Its section on the day's Train page (`/train#rehab`, `/train/2026-11-02#rehab-2`). */
  href: string;
}

/**
 * The day's rehab, one row per rehab block Train shows on the day (planned on it, or held by its
 * session: `daySections`), for the rows under the checklist. `trainPath` is the day on Train; the
 * second rehab block's anchor is `rehab-2`, as Train numbers them.
 */
export function rehabRows(sections: ReadonlyArray<DaySection>, date: ISODate, trainPath: string): RehabRowInfo[] {
  return sections
    .filter((s) => s.key === "rehab")
    .map((s, i) => {
      const program = s.rehab?.program ?? null;
      const week = program ? rehabWeek(program, date) : null;
      const { done, total } = s.counts;
      const sets = `${done}/${total} ${total === 1 ? "set" : "sets"}`;
      const [state, said] =
        s.status === "skipped"
          ? ["Not today", "not today"]
          : s.status === "notSetUp" || (s.empty && s.status !== "done")
            ? ["Not set up", "not set up"]
            : s.status === "done"
              ? ["Done", `done, ${done} of ${total} ${total === 1 ? "set" : "sets"}`]
              : s.status === "notDone"
                ? [`${sets} · not done`, `not done, ${done} of ${total} ${total === 1 ? "set" : "sets"}`]
                : [sets, `${done} of ${total} ${total === 1 ? "set" : "sets"}`];
      return {
        key: s.rehab?.id ?? "",
        what: [program?.name || "Rehab", week !== null && `Week ${week}`].filter(Boolean).join(" · "),
        state,
        said,
        done: s.status === "done",
        href: `${trainPath}#${i === 0 ? "rehab" : `rehab-${i + 1}`}`,
      };
    });
}

/**
 * A rehab block's row under the checklist ("Knee rehab · Week 2 · 2/9 sets ›"), linking to its
 * section on Train. Rehab isn't part of closing the day or of the streak (SPEC §7), and the row
 * says so: the dashed dot of the "Next" row (not a checklist dot, never filled), a quieter line
 * than the checklist's, and in words for a screen reader.
 */
export function RehabRow({ row }: { row: RehabRowInfo }) {
  return (
    <Link to={row.href} data-rehab-row={row.key} className="-mx-1 mt-1 flex min-h-11 items-center gap-4 rounded-lg px-1">
      {/* decor: the dot column, dashed — not a checklist item */}
      <span aria-hidden className="h-[26px] w-[26px] shrink-0 rounded-full border border-dashed border-white/20" />
      <span className="flex min-w-0 flex-1 items-baseline gap-2.5">
        <span className="label shrink-0">Rehab</span>
        {/* The spaces keep the accessible name's words apart (flex drops them visually). */}{" "}
        {/* The name gives way; the state always shows. */}
        <span className="min-w-[6ch] truncate text-sm text-fg-2">{row.what}</span>{" "}
        <span aria-hidden className={row.done ? "label shrink-0 text-accent" : "num shrink-0 text-xs text-mute"}>
          {row.state}
        </span>
        <span className="sr-only">, {row.said}. Not part of closing the day</span>
      </span>
      <ChevronRight aria-hidden size={15} className="shrink-0 text-mute" />
    </Link>
  );
}
