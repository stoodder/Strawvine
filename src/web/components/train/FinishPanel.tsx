import clsx from "clsx";
import { AnimatePresence, motion } from "motion/react";
import { Check } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { Session } from "../../../shared/schemas";
import { allLogged } from "../../../shared/session";
import { fmt } from "../../lib/format";
import { DOCK_PRIORITY, DockItem, useDockHeight } from "../Dock";
import { afterLayout, useOnScreenAboveNav, useRevealAboveDock } from "./reveal";

const EASE = [0.22, 1, 0.36, 1] as const;

/** Finish sits nearest the nav in the dock: under toasts, which are under the rest pill. */
export const DOCK_FINISH_PRIORITY = DOCK_PRIORITY.toast + 10;
/**
 * After a block was folded or opened by hand the page is a different length, which can put the
 * page's own Finish button on screen or take it off: for this long the dock keeps offering (or
 * not offering) Finish as it did, so the pill never comes or goes — and the rest pill above it
 * never takes its place — under a tap that follows the fold.
 */
export const DOCK_FINISH_HOLD_MS = 2000;

/**
 * `value`, except that for `ms` after `since` (a `performance.now()` time; 0: never) it stays what
 * it was at `since` — then takes the current value again.
 */
export function useHeldSince<T>(value: T, since: number, ms: number): T {
  const held = useRef(value);
  const [, rerender] = useState(0);
  const until = since ? since + ms : 0;
  const holding = performance.now() < until;
  if (!holding) held.current = value;
  useEffect(() => {
    if (!holding) return;
    const timer = window.setTimeout(() => rerender((n) => n + 1), Math.max(0, until - performance.now()) + 20);
    return () => window.clearTimeout(timer);
  }, [holding, until]);
  return held.current;
}

/** On a very short screen (under 30rem tall) Finish leaves the dock to the rest pill and toasts. */
export const DOCK_FINISH_SHORT_SCREEN = "[@media(max-height:30rem)]:hidden";

/**
 * Whether Finish is offered from the dock: once every counted set is logged (a skipped main lift
 * or exercise counts for nothing, so at least one set must be logged — an empty session finishes
 * from the page), not while the unlogged-sets question is up, and only while the page's own
 * button is known to be off screen (`inlineOnScreen` false; null — not measured yet — waits).
 */
export function dockFinishShown({
  dock,
  doneSets,
  totalSets,
  confirming,
  inlineOnScreen,
}: {
  dock: boolean;
  doneSets: number;
  totalSets: number;
  confirming: boolean;
  inlineOnScreen: boolean | null;
}): boolean {
  return dock && allLogged({ done: doneSets, total: totalSets }) && !confirming && inlineOnScreen === false;
}

export interface RecapLine {
  text: string;
  gold: boolean;
}

/**
 * AMRAP results and applied max bumps, for the recap (exercises skipped today don't count; a
 * skipped main lift gets a quiet line of its own).
 */
export function recapLines(session: Session, exName: (id: number) => string): RecapLine[] {
  const out: RecapLine[] = [];
  for (const b of session.blocks) {
    if (b.skipped) {
      const main = b.exercises[0];
      if (b.kind === "primary" && main) out.push({ text: `${exName(main.exerciseId)} skipped today`, gold: false });
      continue;
    }
    for (const e of b.exercises) {
      if (e.skipped) continue;
      for (const s of e.sets) {
        if (!s.amrap || !s.done || s.reps === null) continue;
        const over = s.targetReps !== null ? s.reps - s.targetReps : 0;
        const w = s.weight ?? s.targetWeight;
        out.push({
          text: `${exName(e.exerciseId)} AMRAP · ${s.reps}${w ? ` × ${w}` : ""}${over > 0 ? ` · +${over} over target` : ""}`,
          gold: over > 0,
        });
        if (s.appliedProgressionLb) out.push({ text: `New max · +${s.appliedProgressionLb} lb`, gold: true });
      }
    }
  }
  return out;
}

/** A ring that fills to `value`, then draws a check. Plays once on mount. */
function DoneMark({ value }: { value: number }) {
  const size = 72;
  const stroke = 3;
  const r = (size - stroke) / 2;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden className="overflow-visible">
      <circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,0.07)" strokeWidth={stroke} fill="none" />
      <motion.circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        stroke="var(--color-accent)"
        strokeWidth={stroke}
        strokeLinecap="round"
        fill="none"
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
        initial={{ pathLength: 0 }}
        animate={{ pathLength: Math.max(0.02, Math.min(1, value)) }}
        transition={{ duration: 0.9, ease: EASE }}
        style={{ filter: "drop-shadow(0 0 6px var(--color-accent))" }}
      />
      <motion.path
        d="M24 37 l8 8 l16 -18"
        stroke="var(--color-accent)"
        strokeWidth={3}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
        initial={{ pathLength: 0, opacity: 0 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ delay: 0.75, duration: 0.35, ease: EASE }}
      />
    </svg>
  );
}

/**
 * The Finish guardrail of the training day (DESIGN A.4): with sets left, Finish asks first ("8 sets
 * left: Main lift 4, Accessories 4." — "Finish, skip the rest" / "Keep going"); once Strength has
 * begun, the line under the button counts what is left ("8 sets to go").
 */
export interface FinishGuardrail {
  /** What is left, by subsection: "8 sets left: Main lift 4, Accessories 4." */
  left: string;
  /**
   * Finish, every strength exercise with nothing logged marked Not today (`markRestNotToday`).
   * Null when that would mark nothing (only exercises partly logged are left): plain Finish then.
   */
  onFinishMarkingRest: (() => void) | null;
}

/**
 * "8 sets left: Main lift 4, Accessories 4.": the sets still to log, then by part in the order
 * given (a part with nothing left is left out). Empty when nothing is left.
 */
export function setsLeftSentence(parts: ReadonlyArray<{ label: string; left: number }>): string {
  const xs = parts.filter((p) => p.left > 0);
  if (!xs.length) return "";
  const total = xs.reduce((n, p) => n + p.left, 0);
  return `${total} ${total === 1 ? "set" : "sets"} left: ${xs.map((p) => `${p.label} ${p.left}`).join(", ")}.`;
}

/**
 * Strength finished, on the training day (DESIGN A.6): the section's head already carries the lit
 * check, what was moved and any AMRAP or new max (gold, in its meta), so all that stays here is one
 * quiet row — "✓ Strength complete" and Reopen — taking the room of the Finish button and its
 * line, so finishing moves nothing that follows.
 */
function StrengthDone({ headingRef, onReopen }: { headingRef: (el: HTMLHeadingElement | null) => void; onReopen: () => void }) {
  return (
    <motion.div
      data-recap=""
      // The Finish button and the line under it (3.25rem + 0.75rem + 1rem): finishing moves nothing below.
      className="mb-7 flex h-13 w-full items-center justify-between gap-3"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.3, ease: EASE }}
    >
      <h3 ref={headingRef} tabIndex={-1} className="label inline-flex min-w-0 items-center gap-2 text-accent">
        <Check size={12} strokeWidth={3} aria-hidden className="shrink-0" />
        <span className="truncate">Strength complete</span>
      </h3>
      <button
        type="button"
        data-reopen=""
        className="tap label -mr-2 inline-flex min-h-11 shrink-0 items-center px-2 text-mute"
        onClick={onReopen}
      >
        Reopen
      </button>
    </motion.div>
  );
}

export function FinishPanel({
  session,
  doneSets,
  totalSets,
  volume,
  exName,
  onFinish,
  onReopen,
  allowEmpty = false,
  dock = false,
  layoutChangedAt = 0,
  noun = "session",
  guardrail = null,
}: {
  session: Session;
  doneSets: number;
  totalSets: number;
  volume: number;
  exName: (id: number) => string;
  onFinish: () => void;
  onReopen: () => void;
  /** Finishing needs no logged set (the main lift was skipped today: the day can still close). */
  allowEmpty?: boolean;
  /**
   * Also offer Finish from the bottom dock ("Finish · 7/7 sets") once every set is logged — the
   * moment it's the next thing to do — and only while the button here is off screen, so the two
   * never sit on top of each other. Until then the dock is left to the workout (the rest pill,
   * an Undo): Finish is at the end of the page. Same press as the button here.
   */
  dock?: boolean;
  /** When a block was last folded or opened by hand (`performance.now()`; 0: never): see DOCK_FINISH_HOLD_MS. */
  layoutChangedAt?: number;
  /** What Finish finishes: "Finish session" — or on the training day, "Finish strength". */
  noun?: "session" | "strength";
  /** The training day's guardrail (sets left: mark the rest not today). Null: the plain question. */
  guardrail?: FinishGuardrail | null;
}) {
  const Noun = noun === "strength" ? "Strength" : "Session";
  const RecapHeading = noun === "strength" ? "h3" : "h2";
  const [confirming, setConfirming] = useState(false);
  const hintId = useId();
  const unlogged = totalSets - doneSets;
  const dockHeight = useDockHeight();
  const revealAboveDock = useRevealAboveDock();
  /** The page's own Finish button, and whether any of it shows above the nav (null: not known yet). */
  const [inlineFinish, setInlineFinish] = useState<HTMLButtonElement | null>(null);
  const inlineOnScreen = useOnScreenAboveNav(inlineFinish);
  // Where the page's button is decides between dock and page — but not in the moment after a fold by hand.
  const inlineHeld = useHeldSince(inlineOnScreen, layoutChangedAt, DOCK_FINISH_HOLD_MS);
  const inDock = dockFinishShown({ dock, doneSets, totalSets, confirming, inlineOnScreen: inlineHeld });
  /**
   * Where focus goes once the next view mounts: the control that was pressed (Finish, Keep
   * logging, Reopen) is replaced, so without this focus would drop to <body>. Only set by a
   * press here — opening an already finished session doesn't steal focus or scroll.
   */
  const focusNext = useRef<"recap" | "finish" | null>(null);
  /**
   * The question card, as it mounts (after the Finish button's exit): bring it clear of the dock
   * (rest timer, toasts).
   */
  const confirmCard = useCallback(
    (el: HTMLDivElement | null) => {
      if (el) afterLayout(() => revealAboveDock(el, { center: true }));
    },
    [revealAboveDock],
  );

  const finish = () => {
    focusNext.current = "recap";
    onFinish();
  };
  /** Finish pressed (here or in the dock): ask first while sets are unlogged. */
  const press = () => (unlogged > 0 ? setConfirming(true) : finish());
  /** The recap's heading: take focus and centre the recap above the dock after a finish. */
  const recapHeading = (el: HTMLHeadingElement | null) => {
    if (!el || focusNext.current !== "recap") return;
    focusNext.current = null;
    el.focus({ preventScroll: true });
    afterLayout(() => revealAboveDock(el.closest("[data-recap]"), { center: true }));
  };
  const finishButton = useCallback(
    (el: HTMLButtonElement | null) => {
      setInlineFinish(el);
      if (!el || focusNext.current !== "finish") return;
      focusNext.current = null;
      el.focus({ preventScroll: true });
      afterLayout(() => revealAboveDock(el));
    },
    [revealAboveDock],
  );

  // The training day: what is left, said once Strength has begun ("8 sets to go"), on a line that is
  // always there (blank before), so logging never changes the height under the button.
  const dayMode = noun === "strength";
  const aheadLine = dayMode && unlogged > 0 && doneSets > 0;

  if (session.completedAt) {
    if (dayMode)
      return (
        <StrengthDone
          headingRef={recapHeading}
          onReopen={() => {
            focusNext.current = "finish";
            onReopen();
          }}
        />
      );
    const lines = recapLines(session, exName);
    return (
      <motion.div
        data-recap=""
        className="flex flex-col items-center text-center"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: EASE }}
      >
        <DoneMark value={totalSets ? doneSets / totalSets : 1} />
        {/* Inside the day's Strength section (its own h2), the recap is a subsection's heading. */}
        <RecapHeading ref={recapHeading} tabIndex={-1} className="label mt-4 text-accent">
          {Noun} complete
        </RecapHeading>
        <dl className="mt-4 flex flex-wrap justify-center gap-x-8 gap-y-3">
          <div>
            <dt className="label">Sets</dt>
            <dd className="num mt-1 text-2xl font-light">
              {doneSets}
              <span className="text-sm text-mute">/{totalSets}</span>
            </dd>
          </div>
          {volume > 0 && (
            <div>
              <dt className="label">Moved</dt>
              <dd className="num mt-1 text-2xl font-light whitespace-nowrap">
                {fmt(volume)}
                <span className="ml-1 text-sm text-mute">lb</span>
              </dd>
            </div>
          )}
        </dl>
        {lines.length > 0 && (
          <ul className="mt-4 space-y-1 text-sm text-balance wrap-anywhere">
            {lines.map((l, i) => (
              <motion.li
                key={i}
                className={clsx(l.gold ? "glow-gold text-gold" : "text-fg-2")}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 1 + i * 0.12, duration: 0.3 }}
              >
                {l.text}
              </motion.li>
            ))}
          </ul>
        )}
        <button
          type="button"
          className="btn-ghost mt-6"
          onClick={() => {
            focusNext.current = "finish";
            onReopen();
          }}
        >
          Reopen
        </button>
      </motion.div>
    );
  }

  if (doneSets === 0 && !allowEmpty)
    return (
      <div className={clsx("flex w-full flex-col items-center", dayMode ? "gap-3" : "gap-2")}>
        <button type="button" disabled aria-describedby={hintId} className="btn-ghost w-full py-3.5 text-base">
          Finish {noun}
        </button>
        <p
          id={hintId}
          // A disabled Finish can't take focus: drop a pending hand-off rather than firing it later.
          ref={(el) => {
            if (el && focusNext.current === "finish") focusNext.current = null;
          }}
          className={clsx("text-xs text-mute", dayMode && "h-4 leading-4")}
        >
          Log a set to finish.
        </p>
      </div>
    );

  return (
    <div className="w-full">
      <AnimatePresence mode="wait" initial={false}>
        {confirming ? (
          <motion.div
            key="confirm"
            ref={confirmCard}
            role="group"
            aria-labelledby={hintId}
            className="rounded-2xl bg-white/[0.04] p-4"
            style={{ scrollMarginBottom: dockHeight + 16 }}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            {guardrail?.left ? (
              <p id={hintId} className="text-sm text-fg-2">
                {guardrail.left}
              </p>
            ) : (
              <p id={hintId} className="text-sm text-fg-2">
                Finish with <span className="num text-fg">{unlogged}</span> {unlogged === 1 ? "set" : "sets"} unlogged?
              </p>
            )}
            {guardrail?.onFinishMarkingRest ? (
              // One button a line: the long label never squeezes into half the width (320 px).
              <div className="mt-3 flex flex-col gap-3">
                <button
                  type="button"
                  data-finish-mark-rest=""
                  className="btn-primary w-full"
                  onClick={() => {
                    setConfirming(false);
                    focusNext.current = "recap";
                    guardrail.onFinishMarkingRest?.();
                  }}
                >
                  Finish, skip the rest
                </button>
                <button
                  type="button"
                  className="btn-ghost w-full"
                  onClick={() => {
                    focusNext.current = "finish";
                    setConfirming(false);
                  }}
                  autoFocus
                >
                  Keep going
                </button>
              </div>
            ) : (
              <div className="mt-3 flex flex-wrap gap-3">
                <button
                  type="button"
                  className="btn-ghost flex-1 whitespace-nowrap"
                  onClick={() => {
                    focusNext.current = "finish";
                    setConfirming(false);
                  }}
                  autoFocus
                >
                  {guardrail ? "Keep going" : "Keep logging"}
                </button>
                <button
                  type="button"
                  className="btn-primary flex-1 whitespace-nowrap"
                  onClick={() => {
                    setConfirming(false);
                    finish();
                  }}
                >
                  Finish
                </button>
              </div>
            )}
          </motion.div>
        ) : (
          <motion.div key="finish" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
            <button
              ref={finishButton}
              data-finish-button=""
              type="button"
              className="btn-primary w-full py-3.5 text-base"
              onClick={press}
              aria-describedby={aheadLine ? `${hintId}-ahead` : undefined}
            >
              Finish {noun}
            </button>
            {dayMode && (
              // What is left, once Strength has begun (not from the first view). The line is always there.
              <p id={`${hintId}-ahead`} aria-hidden={!aheadLine || undefined} className="mt-3 h-4 text-center text-xs leading-4 text-mute">
                {aheadLine && (
                  <>
                    <span className="num text-fg-2">{unlogged}</span> {unlogged === 1 ? "set" : "sets"} to go
                  </>
                )}
              </p>
            )}
          </motion.div>
        )}
      </AnimatePresence>
      {/* Nearest the nav, below toasts and the rest pill: it never moves when those come and go,
          so a tap meant for a leaving toast's Undo can't land on Finish. Every set is logged when
          it shows, so it's the accent: the next thing to do. */}
      {inDock && (
        <DockItem id="finish" priority={DOCK_FINISH_PRIORITY}>
          <motion.button
            type="button"
            // The visible text, spelled out with its spaces (the parts are separate flex items).
            aria-label={`Finish${noun === "strength" ? " strength" : ""} · ${doneSets}/${totalSets} sets`}
            onClick={press}
            className={clsx(
              // A very short screen (a phone at 200% zoom, landscape) keeps the dock for what can't
              // wait — the rest pill, toasts — which Finish would otherwise squeeze out (the dock
              // is capped at 40% of the height). Finish is still at the end of the page.
              DOCK_FINISH_SHORT_SCREEN,
              "tap hc-edge pointer-events-auto inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-full px-5 text-sm font-medium whitespace-nowrap shadow-lg",
              "bg-accent text-accent-ink shadow-[0_0_32px_-8px_rgb(183_243_106/0.6)]",
            )}
            initial={{ y: 12, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ type: "spring", stiffness: 420, damping: 34 }}
          >
            <span>{noun === "strength" ? "Finish strength" : "Finish"}</span>
            <span aria-hidden className="opacity-60">
              ·
            </span>
            <span>
              <span className="num">{`${doneSets}/${totalSets}`}</span>
              {/* On the very narrowest screens (200% zoom) the count alone has to do. */}
              <span className="max-[259px]:hidden"> sets</span>
            </span>
          </motion.button>
        </DockItem>
      )}
    </div>
  );
}
