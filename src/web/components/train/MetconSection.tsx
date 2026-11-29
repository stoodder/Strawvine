/**
 * The day's metcon on Train (DESIGN A.2, A.4, mockups 01, 07): a numbered section whose body is the
 * Metcon editor (`sections/MetconBody`: benchmark, score, notes, the best so far, recent names),
 * with its done check in the head's check column, Not today / Bring back (`metconSkipped`, with an
 * Undo toast), and — done — a one-line summary ("Fran · 4:12 · New best") that is all a folded
 * section shows. The frame (skip, undo, fold, typing) is `sections/LogSection`.
 *
 * Before anything is logged the head says "CrossFit" ("Added for today" for a section added for
 * the day, with Remove). A preview shows the head alone.
 *
 * While it is being written in, celebrations wait (`data-celebration-hold`): while a field of it has
 * focus, and for a short calm after its last edit (`EDIT_CALM_MS`) — so a benchmark PR its score
 * earned doesn't pop over the field moved to next. Then they come, the section open or not: Metcon
 * never folds by itself (`openOnly`), so holding while it is open would hold every celebration —
 * "Day closed" included — for as long as Train is up. View state only.
 */
import { useEffect, useRef, useState } from "react";
import type { DayLogPatch } from "../../../shared/schemas";
import { useData } from "../../lib/store";
import { EDIT_CALM_MS } from "../Celebrations";
import { LogSection, skippedLine, type LogSectionInput } from "../sections/LogSection";
import { MetconBody } from "../sections/MetconBody";
import { dotted, METCON_PLAN, metconSummary } from "../sections/summary";

export type MetconSectionProps = LogSectionInput;

/**
 * The short calm after the editor's last edit, or after one of its fields was left (`EDIT_CALM_MS`): `writing` while it
 * lasts. A field with focus holds celebrations by itself (Celebrations' `isBusy`), so nothing here tracks focus — and
 * nothing can hold for longer than the calm: a field removed while focused leaves no hold behind. `edited` is called
 * on every edit; `onBlur` goes on the editor's wrapper.
 */
function useWriting() {
  const [writing, setWriting] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const calm = () => {
    window.clearTimeout(timer.current);
    setWriting(true);
    timer.current = window.setTimeout(() => setWriting(false), EDIT_CALM_MS);
  };
  return { writing, edited: calm, onBlur: calm };
}

export function MetconSection(props: MetconSectionProps) {
  const { data } = useData();
  const { log, patch, section, onRemove } = props;
  const status = section.status;
  const { writing, edited, onBlur } = useWriting();
  /** Shown as its head alone (LogSection folds only a done section). */
  const folded = props.folded === true && status === "done";
  const write = (p: DayLogPatch) => {
    edited();
    patch(p);
  };
  const meta =
    status === "done" || status === "progress"
      ? // "New best" and the notes once each, where they are seen: in the body while the section is open (the best's line,
        // the notes' field), here only when folded.
        metconSummary(log, data.days, { best: folded, notes: folded })
      : onRemove && status === "todo"
        ? "Added for today"
        : status === "notDone"
          ? dotted(["Not done", METCON_PLAN])
          : METCON_PLAN;
  return (
    <LogSection
      {...props}
      title="Metcon"
      kind="metcon"
      skipField="metconSkipped"
      onCheck={(want, live) => !!live.metconDone !== want && patch({ metconDone: want })}
      meta={meta}
      skippedLine={skippedLine(METCON_PLAN, props.day.isToday)}
    >
      <div onBlur={onBlur} data-celebration-hold={writing ? "" : undefined}>
        <MetconBody key={log.date} day={log} patch={write} />
      </div>
    </LogSection>
  );
}
