import { useMemo, useState } from "react";
import { formatShortDate, type ISODate } from "../../../shared/dates";
import type { DayLog } from "../../../shared/schemas";
import { zone2Output } from "../../../shared/zone2";
import { fmt, signed } from "../../lib/format";
import { LineChart, type Series } from "../charts";
import { Section, Segmented, Stat } from "../ui";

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

/**
 * Progress › Activity, under the steps: Zone 2 output over the shared chart range (SPEC §3.5, Output over time) — the
 * machine's kcal per minute, a dot per session and the trend over them, on one machine at a time (`zone2Output`;
 * nothing here recomputes it). A filter appears when the range holds sessions on more than one machine; with one,
 * the caption names it. No session with a reading in the range: one line on how to get one, no chart.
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
            },
          ],
    [out],
  );

  if (!shown)
    return (
      <Section label="Zone 2 output">
        <p className="text-sm leading-relaxed text-mute">Log the machine&rsquo;s kcal with Zone 2 on Train to see output over time.</p>
      </Section>
    );

  const machines = out.machines;
  // A short set sits at its own width; a long one spans the row and scrolls inside itself (never the page).
  const compact = machines.length <= 3 && machines.reduce((n, m) => n + m.label.length, 0) <= 18;
  const change = out.change;
  // What prints as 0.0 is no change: "level since …", not "0.0 since …".
  const delta = change ? signed(change.delta, 1) : "";
  const changeText = /^[+−]/.test(delta) ? delta : "level";

  return (
    <Section label="Zone 2 output">
      {machines.length > 1 && (
        <div className="mb-5">
          <Segmented
            label="Machine"
            options={machines.map((m) => ({ value: m.key, label: m.label }))}
            value={shown.key}
            wide={!compact}
            onChange={(key) => {
              setAsked(key);
              rememberMachine(key);
            }}
          />
        </div>
      )}
      {/* Two columns, so "10.6 kcal/min" and "+1.1 since Sep 28" each keep to one line on a 320 px phone, high contrast too. */}
      <div className="mb-5 grid grid-cols-2 gap-4">
        <Stat
          size="sm"
          label="Output"
          value={rate(out.trend!)}
          unit="kcal/min"
          sub={change ? `${changeText} since ${formatShortDate(change.since)}` : undefined}
        />
        <Stat size="sm" label="Minutes" value={fmt(out.minutes)} sub={plural(out.sessions, "session")} />
      </div>
      {series.length > 0 ? (
        <LineChart series={series} title={`Zone 2 output, ${shown.activity}, kcal per minute`} strong={strong} />
      ) : (
        <p className="text-sm leading-relaxed text-mute">One more session with kcal and minutes and the chart starts.</p>
      )}
      <p className="mt-3 text-caption leading-relaxed text-mute" data-zone2-caption="">
        {machines.length === 1 && <span className="text-fg-2">{shown.activity} · </span>}
        The machine&rsquo;s kcal per minute, a dot per session; the trend favours the latest sessions.
        {out.unread > 0 &&
          ` ${plural(out.unread, "session")} without both kcal and minutes ${out.unread === 1 ? "isn’t" : "aren’t"} charted.`}
      </p>
    </Section>
  );
}
