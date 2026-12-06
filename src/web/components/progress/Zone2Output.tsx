import clsx from "clsx";
import { Fragment, useLayoutEffect, useMemo, useRef, useState } from "react";
import { formatShortDate, type ISODate } from "../../../shared/dates";
import type { DayLog } from "../../../shared/schemas";
import { ZONE2_MAX_RATE, ZONE2_MIN_MINUTES, zone2Output, type Zone2Output as Output, type Zone2OutputMachine } from "../../../shared/zone2";
import { fmt, signed } from "../../lib/format";
import { LineChart, type Series } from "../charts";
import { Section } from "../ui";

const MACHINE_KEY = "strawvine:zone2-output-machine";

/**
 * The machine last picked in the filter, for this browser session (like the Progress view, `ViewTabs`): view state,
 * never saved. Storage may be unavailable (private mode, blocked): then nothing is remembered, quietly.
 */
function rememberMachine(key: string): void {
  try {
    sessionStorage.setItem(MACHINE_KEY, key);
  } catch {
    // Not remembered: the machine with the most sessions shows.
  }
}
function recallMachine(): string | null {
  try {
    return sessionStorage.getItem(MACHINE_KEY);
  } catch {
    return null;
  }
}

const rate = (v: number) => v.toFixed(1);
const plural = (n: number, one: string, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`;
const isAre = (n: number) => (n === 1 ? "isn’t" : "aren’t");
// One box for a pill and for the lone machine's name, so the heading's row is as tall with one machine as with several.
const PILL = "relative inline-flex min-w-11 justify-center rounded-full px-2.5 py-0.5 text-xs font-medium";

/**
 * The machine, in the section heading's right-hand slot: small text pills (a labelled group of `aria-pressed`
 * buttons, like the chart range) with more than one machine in the range, the name alone with one. No row of its own,
 * so switching machines, or a range that adds or drops one, moves nothing under the heading.
 */
function MachineChoice({
  machines,
  shown,
  onChange,
}: {
  machines: ReadonlyArray<Zone2OutputMachine>;
  shown: Zone2OutputMachine;
  onChange: (key: string) => void;
}) {
  if (machines.length === 1) return <span className={clsx(PILL, "text-mute")}>{shown.label}</span>;
  return <MachinePills machines={machines} shown={shown} onChange={onChange} />;
}

/** A fade at each edge the pills run past, so a machine scrolled out of sight is seen to be there. */
const FADE = {
  none: "",
  end: "[mask-image:linear-gradient(to_right,black_calc(100%-1.5rem),transparent)]",
  start: "[mask-image:linear-gradient(to_left,black_calc(100%-1.5rem),transparent)]",
  both: "[mask-image:linear-gradient(to_right,transparent,black_1.5rem,black_calc(100%-1.5rem),transparent)]",
} as const;

function MachinePills({
  machines,
  shown,
  onChange,
}: {
  machines: ReadonlyArray<Zone2OutputMachine>;
  shown: Zone2OutputMachine;
  onChange: (key: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [fade, setFade] = useState<keyof typeof FADE>("none");
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const start = el.scrollLeft > 1;
      const end = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
      setFade(start && end ? "both" : start ? "start" : end ? "end" : "none");
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    const resized = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    resized?.observe(el);
    return () => {
      el.removeEventListener("scroll", update);
      resized?.disconnect();
    };
  }, [machines]);
  // The machine shown is always in sight, scrolled to within the group (never the page).
  useLayoutEffect(() => {
    const el = ref.current;
    const pill = el?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (!el || !pill) return;
    if (pill.offsetLeft < el.scrollLeft) el.scrollLeft = pill.offsetLeft;
    else if (pill.offsetLeft + pill.offsetWidth > el.scrollLeft + el.clientWidth)
      el.scrollLeft = pill.offsetLeft + pill.offsetWidth - el.clientWidth;
  }, [shown.key, machines]);
  return (
    <div
      ref={ref}
      role="group"
      aria-label="Machine"
      className={clsx(
        // Never wider than what the heading's row has left (the page's width, its gutters, the 13-character heading,
        // the gaps and the rule's least): more machines than fit scroll inside it rather than wrapping under the heading.
        "scrollbar-none relative flex max-w-[calc(min(100vw,32rem)-5rem-var(--label-size)*10)] overflow-x-auto overscroll-x-contain",
        // Room inside it for the 44px targets, without growing the row.
        "-my-3 py-3",
        FADE[fade],
      )}
    >
      {machines.map((m) => (
        <button
          key={m.key}
          type="button"
          aria-pressed={m.key === shown.key}
          onClick={() => onChange(m.key)}
          className={clsx(
            // A 44px-tall target (invisibly) without growing the heading's row; the focus ring drawn inside, where the
            // scrolling group can't clip it.
            PILL,
            "tap shrink-0 after:absolute after:inset-x-0 after:-inset-y-3 after:content-[''] focus-visible:-outline-offset-2",
            m.key === shown.key ? "bg-white/[0.08] text-fg" : "text-mute",
          )}
        >
          <span className="max-w-32 truncate">{m.label}</span>
        </button>
      ))}
    </div>
  );
}

/** "+0.4 kcal/min since Sep 28 · 280 min · 8 sessions" ("level since …" when the change prints as 0.0). */
function summary(out: Output): string[] {
  const parts = [`${fmt(out.minutes)} min`, plural(out.sessions, "session")];
  if (out.change) {
    const delta = signed(out.change.delta, 1);
    const moved = /^[+−]/.test(delta) ? `${delta} kcal/min` : "level";
    parts.unshift(`${moved} since ${formatShortDate(out.change.since)}`);
  }
  return parts;
}

/** Why some of the range's Zone 2 days aren't on the chart; empty when all are. */
function notCharted({ unread, implausible }: Pick<Output, "unread" | "implausible">): string {
  if (unread === 0) return "";
  const missing = unread - implausible;
  const band = `under ${ZONE2_MIN_MINUTES} minutes or over ${ZONE2_MAX_RATE} kcal/min`;
  if (implausible === 0) return `${plural(unread, "session")} without both kcal and minutes ${isAre(unread)} charted.`;
  if (missing === 0) return `${plural(unread, "session")} ${band} ${isAre(unread)} charted.`;
  return `${plural(unread, "session")} ${isAre(unread)} charted: ${fmt(missing)} without both kcal and minutes, ${fmt(implausible)} ${band}.`;
}

/**
 * Progress › Activity, under the steps: Zone 2 output over the chart range (SPEC §3.5, Output over time) — the
 * machine's kcal per minute, a dot per session and the trend over them, on one machine at a time (`zone2Output`;
 * nothing here recomputes it). The machine sits in the heading's row; under the chart, one line sums it up and a
 * caption says what is drawn. Fewer than two sessions: the chart's own empty line, as Steps has.
 */
export function Zone2Output({
  days,
  from,
  today,
  strong,
}: {
  days: ReadonlyArray<DayLog>;
  from: ISODate;
  today: ISODate;
  strong: boolean;
}) {
  // The machine asked for (a folded key); `zone2Output` falls back to the one with the most sessions when the range has none on it.
  const [asked, setAsked] = useState<string | null>(recallMachine);
  const out = useMemo(() => zone2Output(days, from, today, asked), [days, from, today, asked]);
  const shown = out.machine;

  const series = useMemo<Series[]>(
    () =>
      out.sessions < 2
        ? []
        : [
            {
              key: "rate",
              label: "Session",
              kind: "dots",
              color: "var(--color-fg-2)",
              points: out.points.map((p) => ({ x: p.date, y: p.rate })),
              format: rate,
              // Past ~a year of days, a dot per week (the mean of its sessions), as bodyweight and steps do.
              weeklyOver: 400,
            },
            {
              key: "trend",
              label: "Trend",
              kind: "line",
              color: "var(--color-accent)",
              points: out.points.map((p) => ({ x: p.date, y: p.trend })),
              format: rate,
              // After a long break the trend starts again: its line does too, rather than bridging the gap.
              breakBefore: out.restarts,
            },
          ],
    [out],
  );
  const drawn = series.length > 0;
  const uncharted = notCharted(out);

  return (
    <Section
      label="Zone 2 output"
      right={
        shown && (
          <MachineChoice
            machines={out.machines}
            shown={shown}
            onChange={(key) => {
              setAsked(key);
              rememberMachine(key);
            }}
          />
        )
      }
    >
      <LineChart
        series={series}
        title={`Zone 2 output, ${shown?.label ?? ""}, kcal per minute`}
        strong={strong}
        emptyText={
          shown
            ? "One more session with kcal and minutes and the chart starts."
            : "Log the machine’s kcal with Zone 2 on Train to see output over time."
        }
      />
      {drawn && (
        <p className="num mt-3 text-caption leading-relaxed text-fg-2" data-zone2-summary="">
          {/* A narrow phone breaks the line between its parts, never inside one. */}
          {summary(out).map((part, i) => (
            <Fragment key={i}>
              {i > 0 && " · "}
              <span className="whitespace-nowrap">{part}</span>
            </Fragment>
          ))}
        </p>
      )}
      {(drawn || uncharted) && (
        <p className={clsx("text-caption leading-relaxed text-mute", drawn ? "mt-1" : "mt-3")} data-zone2-caption="">
          {drawn && "Kcal per minute as the machine reports it; the trend favours recent sessions."}
          {drawn && uncharted && " "}
          {uncharted}
        </p>
      )}
    </Section>
  );
}
