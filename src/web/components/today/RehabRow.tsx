import { ChevronRight } from "lucide-react";
import { Link } from "react-router";
import type { ISODate } from "../../../shared/dates";
import { rehabWeek } from "../../../shared/rehab";
import type { DaySection } from "../../../shared/sections";

/** One rehab block's row on Today: what Train's section for it says, in a line (SPEC §3). */
export interface RehabRowInfo {
  /** The rehab block's id (`""`: rehab blocks naming none). */
  key: string;
  /** The block's name as it reads under the REHAB label ("Knee" for "Knee rehab": `rehabShownName`); may be empty. */
  name: string;
  /** Its week on the day (1-based), or null. */
  week: number | null;
  /** "2/9 sets", "Not today", "Done", "Not done", "Not set up". */
  state: string;
  /** "2 of 9 sets": `state` in words, for a screen reader. */
  said: string;
  done: boolean;
  /** Its section on the day's Train page, by the block's id (`/train#rehab-knee`, `/train/2026-11-02#rehab-knee`). */
  href: string;
}

/** A "rehab" word at either end of a block's name, with what separates it from the rest ("Knee rehab", "Rehab: knee"). */
const REHAB_WORD = /^\s*rehab(?:ilitation)?\b[\s:·,–—-]*|[\s:·,–—-]*\brehab(?:ilitation)?\s*$/gi;

/**
 * A rehab block's name as it reads beside the REHAB label: without a "rehab" word at its start or end, which the
 * label already says ("Knee rehab" → "Knee"; "Rehab" alone → ""). For display only — the name is the owner's.
 */
export function rehabShownName(name: string): string {
  return name.replace(REHAB_WORD, "").trim();
}

/**
 * The anchor of a rehab block's section on Train, by its id (`rehab-knee`; `rehab` for rehab blocks naming none). Train
 * gives its sections these ids once a day has two or more rehab blocks, and `rehab` to a day's only one; arriving at
 * either finds the block's section (`jumpToSection`).
 */
export const rehabAnchor = (id: string): string => (id ? `rehab-${id}` : "rehab");

/**
 * The day's rehab, one row per rehab block Train shows on the day (planned on it, or held by its
 * session: `daySections`), for the rows under the checklist. `trainPath` is the day on Train; each
 * row links to its block's section there by the block's id, whatever its place on the page.
 */
export function rehabRows(sections: ReadonlyArray<DaySection>, date: ISODate, trainPath: string): RehabRowInfo[] {
  return sections
    .filter((s) => s.key === "rehab")
    .map((s) => {
      const program = s.rehab?.program ?? null;
      const id = s.rehab?.id ?? "";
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
        key: id,
        name: rehabShownName(program?.name ?? ""),
        week: program ? rehabWeek(program, date) : null,
        state,
        said,
        done: s.status === "done",
        href: `${trainPath}#${encodeURIComponent(rehabAnchor(id))}`,
      };
    });
}

/**
 * A rehab block's row under the checklist ("REHAB Knee · Week 2 · 2/9 sets ›"), linking to its
 * section on Train. Rehab isn't part of closing the day or of the streak (SPEC §7), and the row
 * says so: the dashed dot of the "Next" row (not a checklist dot, never filled), a quieter line
 * than the checklist's, and in words for a screen reader — on the first row (`first`), said once.
 * On a narrow phone the name gives way first; the week and the state always show.
 */
export function RehabRow({ row, first = true }: { row: RehabRowInfo; first?: boolean }) {
  const week = row.week !== null ? `Week ${row.week}` : null;
  return (
    <Link to={row.href} data-rehab-row={row.key} className="-mx-1 mt-1 flex min-h-11 items-center gap-4 rounded-lg px-1">
      {/* decor: the dot column, dashed — not a checklist item */}
      <span aria-hidden className="h-[26px] w-[26px] shrink-0 rounded-full border border-dashed border-white/20" />
      <span className="flex min-w-0 flex-1 items-baseline gap-2.5">
        <span className="label shrink-0">Rehab</span>
        {/* The spaces keep the accessible name's words apart (flex drops them visually). */}{" "}
        {(row.name || week) && (
          <span className="flex min-w-0 items-baseline text-sm text-fg-2">
            {row.name && <span className="min-w-[3ch] truncate">{row.name}</span>}
            {week && (
              <span className="shrink-0 whitespace-pre">
                {row.name && " · "}
                {week}
              </span>
            )}
          </span>
        )}{" "}
        <span aria-hidden className={row.done ? "label shrink-0 text-accent" : "num shrink-0 text-xs text-mute"}>
          {row.state}
        </span>
        <span className="sr-only">
          , {row.said}.{first && " Not part of closing the day"}
        </span>
      </span>
      <ChevronRight aria-hidden size={15} className="shrink-0 text-mute" />
    </Link>
  );
}
