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
 * Once it is written in on this page, celebrations wait while it stays open (`data-celebration-hold`,
 * as Today's open editor held them): a benchmark PR earned in it shows once the section is folded or
 * the page is left — not mid-entry, the next field a tap away. View state only.
 */
import { useState } from "react";
import type { DayLogPatch } from "../../../shared/schemas";
import { useData } from "../../lib/store";
import { LogSection, skippedLine, type LogSectionInput } from "../sections/LogSection";
import { MetconBody } from "../sections/MetconBody";
import { dotted, METCON_PLAN, metconSummary } from "../sections/summary";

export type MetconSectionProps = LogSectionInput;

export function MetconSection(props: MetconSectionProps) {
  const { data } = useData();
  const { log, patch, section, onRemove } = props;
  const status = section.status;
  /** The day it was written in on this page (its editor in use, as an open editor on Today was). */
  const [writtenOn, setWrittenOn] = useState<string | null>(null);
  const written = writtenOn === log.date;
  const write = (p: DayLogPatch) => {
    setWrittenOn(log.date);
    patch(p);
  };
  const meta =
    status === "done" || status === "progress"
      ? // "New best" once, where it is seen: in the body's line while the section is open, here only when folded.
        metconSummary(log, data.days, { best: props.folded === true && status === "done" })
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
      <div data-celebration-hold={written && !props.folded ? "" : undefined}>
        <MetconBody key={log.date} day={log} patch={write} />
      </div>
    </LogSection>
  );
}
