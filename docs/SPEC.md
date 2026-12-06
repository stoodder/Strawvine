# Strawvine — Product Spec

> A futuristic training journal. Sleek, calm, dense-but-breathable, quietly gamified.
> Built first for one athlete (the author) who is dogfooding it daily; structured cleanly
> enough to inspire a general-purpose product later.

Everything below describes the **current** program and preferences. They are examples, not
hard-coded behaviour: lifts, rep schemes, cycle length, percentages, progression rules,
weekly layout and targets are all user-editable data.

---

## 1. The athlete & the training

- CrossFit metcon — 6 days/week
- Zone 2 — 30 min, 5 days/week, on the bike or another machine (§3.5)
- Steps — 15,000/day
- Powerbuilding — 5 days/week (main compound lift → bodybuilding accessories → core couplet)
- Knee rehab — a rehab block of its own: 6 weeks, Mon/Wed/Fri (§6.8)
- Nutrition — the current focus; macros + calories logged daily as totals (meals tracked elsewhere)
- Bodyweight — logged every morning

## 2. Design principles

- **Fewer decisions.** Sensible defaults everywhere; prefill; one obvious next action.
- **Low friction.** Most logging is one or two taps; typing is rare.
- **Sleek & cool.** Premium sports-instrument feel, dark only.
- **Futuristic journal.** Breathable but dense; negative space and type hierarchy instead of boxes and
  borders; numbers as the hero; notes live inline with the metrics.
- **Calm colour, contrast where it matters.** Graphite surfaces, one accent for progress/action, a
  warm achievement colour reserved for PRs & milestones — earned: a streak of 0 is neutral, on Today as on Goals.
  Teal marks linked exercises (supersets) and nothing else. Rows are set apart by spacing; a hairline only under the
  rows of a long tap list (Add exercise, a benchmark's history).
- **Adult gamification.** Earned, understated, satisfying. Completing things should feel _good_.
- **Nothing is set in stone.** Every training rule is configuration.

## 3. Daily logging

All fields are optional and can be edited at any time during the day (or later).

| Area             | Fields                                                                                                                                                                                                                     |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Morning check-in | body weight (lb), sleep score, HRV (ms), sleep duration, energy (1–5), soreness (1–5); optional resting HR (bpm) and VO2 max (mL/kg/min) (§3.3)                                                                            |
| Nutrition        | calories, protein, carbs, fat; optional micronutrients; "Also today": alcohol, nicotine, THC, caffeine (tracking only, §3.4)                                                                                               |
| Steps            | daily count                                                                                                                                                                                                                |
| Zone 2           | done + duration (default 30 min) + the machine (Bike, Row, Elliptical, Ski, or a name of the owner's own); optional machine kcal reading — a reading only, never part of intake or the TDEE (§3.5). Logged on Train (§6.7) |
| Metcon           | done, optional notes, optional benchmark name (autocompleted from past ones) + score. Logged on Train (§6.7)                                                                                                               |
| Lifting          | the session (see §6): Strength, logged on Train                                                                                                                                                                            |
| Rehab            | a rehab block's session (§6.8), logged on Train; outside the checklist and the streak                                                                                                                                      |
| Journal          | free-form text for the day itself (sleep, mood, energy, life); a session's cues go in its notes on Train                                                                                                                   |

- The **steps target**, **Zone 2's minutes and days** and the **metcon days** are part of the training plan (§6.4),
  edited on Program › Targets & days: each day is measured by those of the plan in force on it, so a new
  cycle with other targets never changes how an earlier day reads.
- The day log also stores `metconSkipped` and `zone2Skipped` (default false): a metcon or Zone 2 marked "Not today" on
  purpose, on Train (§6.7). They don't close the checklist item, so streaks are unchanged.
- **Today: one place to edit each thing.** Metcon and Zone 2 are logged on Train only, in the day's sections (§6.7).
  On Today's checklist their rows are links, as the Lift row is: the status dot and the day's summary ("Fran · 4:12",
  "CrossFit"; "Rowing · 320 kcal", "Cycling"), the whole row leading to its section on Train — `/train#metcon`,
  `/train#zone2`, `/train#strength`, and `/train/2026-11-02#…` on a past day. Train opens a folded section arrived at
  this way, and its heading takes focus. Today has no Metcon or Zone 2 editor and no check of their own; the
  checklist's items, order, done rules and ring are unchanged. A Metcon or Zone 2 marked Not today on Train (and
  nothing logged: data wins) reads "Not today" on its row too — its line, and its state to a screen reader — and
  stays open: it still counts in "N left". The morning check-in, nutrition and steps keep their editors on Today.
- **The rehab row.** On a day a rehab block plans or holds rehab (as Train shows it, §6.7), a quiet row under the
  checklist reads "REHAB Knee · Week 2 · 2/9 sets ›" — or Done, Not today, Not set up, "… · not done" on a past
  day. Beside the REHAB label the block's name is shown without a "rehab" word at its start or end ("Knee rehab" →
  "Knee"; display only, the name is the owner's), and on a narrow phone the name gives way, never the week or the
  state. It links to its block's section on Train by the block's id (`#rehab-knee`; §6.7). It has the dashed dot of
  the "Next" row, never filled: it is no checklist item, counts toward neither closing the day nor the streak (§7),
  and says so to a screen reader, once (on the first row). A day without rehab reads exactly as before.
- The day ends at **midnight local time**.
- Raw entries are the source of truth; **all derived numbers are recomputed** from them, so editing
  any past day ripples forward correctly.
- Today is shown live, marked _in progress_.
- **A field being typed in stays where it is.** A value is saved the moment its field is left — often for the next
  field, the keyboard still up — and what the app makes of it must not move that next field. So while a field of the day
  is being typed in (a text or number field; not the date picker), what could make the page above it taller or shorter
  holds at what it was when typing began:
  - Signals (how many lines a signal takes depends on what it says), and the Fuel frame: whether there is a target at
    all, the target / TDEE / trend line, the calibration (their text decides their height, and "left" must be left of
    the target shown);
  - in the checklist, only whether a row has its second summary line and the steps bar, and under it whether a rehab
    row is there. Everything a row says is the day as it is — done or not (to a screen reader too), its value, the
    text of the lines it has; a line that is there stays, empty if need be.
  - Train holds the same way (§6.7): whether the rail is there, which chips Add to the day offers, whether the notes
    are there, whether a section or part shows as Not today.
- What is held catches up when no field has focus any more (the keyboard goes down, or focus moves to something that
  isn't a field — then only after that tap has landed), on coming back to the app, and at once for another day. What is
  typed, the editors, what was eaten against the target, the ring and the dots are always live. Inside an editor, what
  comes and goes with a saved value sits under the fields (Nutrition's "Use N from macros" is the last thing in its
  editor; on Train, a metcon's best-so-far and recent names are under its notes), and the range of a refused reading hangs under
  its field without taking room. Nothing is saved later or differently for any of it: view state only.
- **A number typed is not lost with its field.** A number field commits when it is left (or Enter). If the app is
  hidden first (backgrounded, closed), or the field goes away while it has focus (its editor closed, another day
  shown), what is typed is committed then, once — but only a readable number inside the field's range that differs
  from the saved one: never an emptied field, a number out of range, or one that leaving the field would round to a
  limit. A sheet's own numbers (the set editor) are saved by its buttons only: closing it abandons what was typed.
- **A check sets what the finger meant.** The done check of Train's Metcon and Zone 2 sections (§6.7) decides its
  value when the finger lands, from the day as it is live then, and writes it only if the day doesn't say so already: a value saved as its
  field is left (which can tick the row by itself) is never undone by the check that follows. Unticking Zone 2 leaves
  its minutes; ticking it fills the plan's minutes only when none are entered.

### 3.1 Fuel bars (Today)

The calorie bar and each macro bar fill toward the day's target (§4.4). Going over is shown on a colour scale
rather than a switch: **on target** (accent lime) up to a tolerance over, then the bar shades through a
**caution yellow** to the **warn red** as the overage grows, mixed continuously in between. The scale is a 0–1
severity (`overTargetSeverity`, `src/shared/nutrition.ts`): 0 within the tolerance, rising linearly to 1 at "fully
over", and staying there beyond.

| Bar                  | Tolerance (stays lime) | Halfway (yellow) | Fully over (red) |
| -------------------- | ---------------------- | ---------------- | ---------------- |
| Calories, carbs, fat | ≤ 5 % over             | 15 % over        | ≥ 25 % over      |
| Protein              | ≤ 25 % over            | 50 % over        | ≥ 75 % over      |

- Protein is lenient: for an athlete it is a floor more than a ceiling, and its extra calories already show on the
  calorie bar.
- Past the tolerance the bar is labelled "+N kcal over" / "+Ng over" in the same colour (not colour alone); the lime
  glow is kept for an on-target bar.
- **Today reads what is left** (`remainingKcal`, `src/shared/nutrition.ts`): beside the target, the calories still to
  eat — target − eaten, never below 0, the whole target before anything is logged — labelled "left", with "N eaten"
  under the bar. Past the tolerance that number becomes the overage ("+N", labelled "over") in the bar's over-target
  colour, and is said once: no second note under the bar. Within the tolerance the day is at "0 left". A **past day**
  keeps "eaten" beside the target and the "+N kcal over" note under the bar — "left" means nothing in hindsight.
- **Minimum overage**: the note shows the overage rounded to a whole unit, so a bar counts as over only once that
  rounded overage is at least 1 g / 1 kcal (`MIN_OVERAGE`). A 4 g fat target with 4.3 g eaten stays lime with no note,
  never "+0g over"; the note and the tint always appear together (`overTarget`).
- **Colour mapping** (`severityMix` / `severityColor`, `src/web/components/ui.tsx`), monotonic in two legs, mixed in
  OKLCH: severity 0 is pure lime; on (0, 0.5] the colour is lime → caution at **50 % + s** toward caution — it
  starts halfway, so anything past the tolerance is visibly off lime (hue ≈ 117° against lime's 129°) — reaching
  caution yellow at 0.5; on (0.5, 1] it is caution → warn at 2·(s − 0.5), warn red at 1. Where `color-mix()` isn't
  supported (Safari before 16.2) the nearest token is painted instead: caution below 0.75, warn from 0.75 — never lime
  once over. High-contrast mode raises the tokens, and the mix with them.
- The tolerances are display constants (`OVER_TARGET_SCALE`, `PROTEIN_OVER_TARGET_SCALE`), not training rules.
- Yellow is its own colour, never gold: gold stays for PRs and goals.
- Progress's 7-day **intake strip** (calories eaten against each day's own target) uses the same tolerance, minimum
  overage and colours: an over day is neutral up to its target with the excess in that day's over-target colour, so a
  day 6 % over looks the same on Today and on Progress.

### 3.2 Steps trend (Progress)

Progress charts daily steps (a dot per day, a dot per week past ~a year) with a **trend line**: the same descending
weighted 7-day average as bodyweight (§4.1), with days without a count skipped and their weight removed from the
divisor. It is called the trend, not an average, because it isn't the plain 7-day mean on the check-in's "Avg steps"
tile.

- **Today's count is partial** ("so far"): it is drawn as a hollow point (held inside the plot if it falls under the
  scale) and labelled "so far" in the legend and the table, and it is kept out of the trend, the y-scale and its
  labels, the weekly means, and the chart's "from … to" summary. It joins all of them once the day is done.
- The step target is a neutral dashed reference line, named in the legend row ("Target 15,000") rather than on the
  line, where it would sit on the data. It is today's plan's target (§6.4); when the range shown spans plans with
  different targets, the target is drawn instead as a line of its own ("Target") that follows each day's plan.
- The chart follows the same 30 / 90 / All range as the bodyweight and energy charts: one control, at the top of each
  chart view (§4.7).
- It needs counts on at least two complete days.

### 3.3 Recovery metrics

- **Resting HR** (`restingHrBpm`, 20–220 bpm, whole numbers in the editor) and **VO2 max** (`vo2Max`, 10–100
  mL/kg/min, one decimal) sit in the morning editor under sleep, score and HRV. Both are optional: the morning item is
  done by the weigh-in alone, as before, and neither counts toward closing the day.
- The editor rounds every number to the precision it shows before saving it (51.54 saves as 51.5). Resting HR, VO2 max,
  HRV (0–500 ms) and the sleep score (0–100) refuse a value outside their range instead of clamping it — "5" for resting
  HR would otherwise save a believable 20 bpm that then feeds the baseline: the field keeps its previous value, is
  marked invalid and says the range under it ("20–220 bpm", announced politely) until the next accepted entry.
- Today shows everything the morning check-in holds in that row's summary — there is no separate Recovery section. The
  weight is the row's value; under the label, two short lines that each fit a 320 px phone carry what was logged: the
  night's readings ("7h 12m · score 81 · HRV 62 · RHR 49"), then VO2 max and the ratings ("VO2 51.6 · energy 4/5 ·
  soreness 2/5"). Nothing logged: the prompt "Weight · sleep · recovery". Screen readers hear "sleep score" and
  "resting heart rate". A past day (`/day/:date`) shows the same row.
- Energy and soreness are 1–5 scales of numbered buttons (44 px targets), filled up to the chosen one; tapping the
  chosen one again clears it.
- The weekly check-in (§4.6) shows the week's average resting HR and the latest VO2 max with its change over about a
  month (`vo2MaxTrend`, `src/shared/recovery.ts`): latest value on or before the week's last day (none logged in the 90
  days up to it: not shown), compared with the oldest value logged in the 30 days before that latest one ("+1.2 since
  Oct 2"; "as of Oct 30" with nothing to compare). A latest value from before the check-in week is labelled with its
  date instead of a change ("as of Aug 20"), so it never reads as this week's. The shared check-in text carries both when
  present.
- **Recovery insight** (one at most): the last 3 days' mean (today included) against the 28 days before them, for HRV
  and for resting HR, each needing at least 2 readings in the recent window and 7 in the baseline
  (`RECOVERY_MIN_RECENT_READINGS`, `RECOVERY_MIN_BASELINE_READINGS`), so one stray reading can't raise a warning. HRV is
  low under 88 % of its baseline, high over 108 %; resting HR is elevated at +5 bpm or +7 % over its baseline (whichever
  comes first), down at −5 bpm or −7 %. Differences are shown as rounded magnitudes (−3.5 bpm reads "4 bpm below").
  HRV low and resting HR elevated are the same story, so together they make one warning ("HRV is 14% under and resting
  HR 6 bpm above your 4-week baseline. A lighter day may pay off."), never two; either alone is its own warning
  ("Resting HR is 6 bpm above your 4-week baseline. A lighter day may pay off."). A warning wins over good news from
  the other metric; both good is one note ("HRV is up and resting HR is down — primed to push."), either alone its own.
  The thresholds are insight constants (`src/shared/recovery.ts`), not training rules.

### 3.4 Also today (Nutrition)

- Four tracking-only flags in the Nutrition editor — **alcohol, nicotine, THC, caffeine** — as three-state chips in a
  row of four (two by two under ~340 px). Each is null (not recorded) until tapped; a tap cycles
  **not recorded (null) → none (false) → had (true) → not recorded** (`nextSubstanceState`, `src/shared/substances.ts`).
  None comes first: it is the goal and the most common entry; a mistaken tap is undone by cycling on.
- Not recorded is the plain grey chip, label only. None is a lime tint (the accent: the goal met) with the word "none"
  under the label; had is a coral tint (`warn`) with "had". The word carries the state, not colour alone. Each chip
  is a plain button whose name is its label alone ("Alcohol"), so it never changes under focus. Its description is
  the state and what the next tap records — "not recorded · next tap: had none", "had none · next tap: had",
  "had · next tap: not recorded" (spoken "had none", never "none recorded", which is one sound from "not
  recorded") — and a polite status region is the single announcement of each change ("Alcohol: had none"). Taps
  advance from the latest value, so two taps before a re-render still move two steps.
- The Nutrition row's summary on Today lists what was had, then what was recorded as none, on a line of its own:
  "Had caffeine · No alcohol or THC" (`substanceSummary`; a narrow phone truncates the none part first). Nothing when
  no flag is recorded.
- Tracking only: no insight, checklist item, score, streak of the day or celebration reads them. Their one view is
  Progress › Fuel's **Days without** (§4.7): each flag's days in a row logged without it and a strip of the range.

### 3.5 Zone 2: machine and kcal

- The Zone 2 editor — the body of Train's Zone 2 section (§6.7), the one place Zone 2 is edited — takes the machine's
  calorie reading (`zone2Kcal`, whole kcal, 0–3000) beside the duration, captioned
  "Machine reading · not added to intake". Optional; out of range it is refused like the recovery readings (§3.3), the
  range said under the field ("0–3000 kcal").
- It is **a reading only**: it is not the day's calories and is excluded from intake, the TDEE estimate (§4), energy
  balance, calorie and macro targets, the fuel bars (§3.1), adherence, the check-in's intake average and every insight.
  Nothing reads it but the Zone 2 row and section, the check-in's Zone 2 total, the output chart on Progress (below)
  and the machine's rules below (a reading is Zone 2 logged).
- It doesn't close anything: the Zone 2 item is still done by "done" (the section's check, or entering a duration),
  never by the reading alone.
- **The machine.** Zone 2 can be done on any machine. Under the duration and the reading the editor has one line,
  "Machine · Rowing ▾": a native select offering Bike · Row · Elliptical · Ski · the owner's own names · Other….
  The line is a 44 px target and truncates a long name; neither a name nor the options ever change its size. The
  machine the day shows is always among the options.
  - Stored as `zone2Machine` on the day: a key (`bike`, `row`, `elliptical`, `ski`) or the owner's own name (trimmed,
    spaces collapsed, at most 40 characters — a longer one is cut). Any name of a common machine ("Rowing", "SkiErg")
    is stored as its key. Read it through `src/shared/zone2.ts`.
  - Summaries name the activity: Cycling, Rowing, Elliptical, Ski erg, or the owner's name.
- **What a day shows** (`shownZone2Machine`): its own machine. Failing that, a day with Zone 2 logged and no machine
  recorded shows the bike: it was logged before machines existed. Failing that, the last one used
  (`zone2MachineFor`): the machine of the most recent earlier day with Zone 2 logged (done, a duration or a reading),
  or the bike if there is none. A day with a machine chosen and no Zone 2 logged is skipped. Nothing is stored for any
  of this.
- **Writing it.**
  - Choosing a machine writes it to the day at once, even with nothing else logged.
  - "Other…" shows a name field under the line, the last thing in the editor, and changes nothing until a name is
    given. An empty name writes nothing, and a name spelt like an offered one (by case, spacing or punctuation) is
    that one. A name typed and not yet left is saved, once, if the app is hidden or the field goes away while it has
    focus (as a number is, §3).
  - A patch that writes the day's first Zone 2 value without a machine, when the day has none, gets the machine the
    day shows (`fillZone2Machine`). The device does this as it saves, and the server does it for any writer that
    didn't (an older build, another screen). So a day with Zone 2 and no machine is only ever one logged before
    machines; it reads as the bike and is never filled in later.
- **The owner's names** offered (`zone2Machines`) are those used on days with Zone 2 logged within 180 days of the day
  shown, even once. Spellings are folded by case, spacing and punctuation, and the most recent spelling is kept. They
  are ranked by days used, then by most recent.
- **A machine alone is not Zone 2.** It doesn't tick the Zone 2 item, close a day, keep a streak, earn an achievement
  or count in the check-in, and it isn't Zone 2 logged for the rules above.
- **The Zone 2 row** on Today (a link to the section, §3) names the activity, with the reading once logged: "Rowing ·
  320 kcal"; the section's meta line too ("Rowing · 35 min · 320 kcal"). Only the name truncates; the reading always
  shows.
- **The weekly check-in** (§4.6) adds the week's total reading under the Zone 2 count ("940 kcal"). Its shared text
  names the week's activities after the count, each once, most days first, then most recent, over the same days as
  the count's "done", then that total: "Zone 2 3/5 (Rowing, Cycling · 940 kcal on the machines)" — "on the machine"
  when one machine or none is named. Days with no machine recorded name nothing.

#### Output over time (Progress › Activity)

Progress › Activity has a **Zone 2 output** section under the steps (§3.2), over the same 30 / 90 / All range (§4.7;
its All reaches back to the first Zone 2 reading). Everything in it comes from `zone2Output` (`src/shared/zone2.ts`),
recomputed from the day logs; nothing is stored.

- **The measure** is the machine's reading per minute, **kcal/min** (`zone2Rate`: `zone2Kcal / zone2Minutes`), so a
  30-minute session and a 45-minute one at the same effort read the same, and the trend shows a change in fitness
  rather than in session length. A **session** is a day with both a reading above 0 and minutes above 0 (no minutes is
  no rate, never a division by zero; 0 kcal is a machine that didn't count). The day's check and skip don't matter:
  logged data beats a skip, as a reading is Zone 2 logged everywhere else.
- **A plausible band.** The fields take 0–600 minutes and 0–3000 kcal, so a slip reads absurdly: "3" typed for "30"
  makes 100 kcal/min, half a minute with 3000 kcal 6000. One such session would dominate the trend for up to seven
  sessions and flatten the chart's scale. So a session is charted only from **5 minutes** (`ZONE2_MIN_MINUTES`) and up
  to **30 kcal/min** (`ZONE2_MAX_RATE`; Zone 2 on any machine is far below it), both edges included
  (`zone2ChartedRate`). Outside the band it is left off the dots and the trend and counted as not charted, like a
  session without a reading.
- **One machine at a time.** Readings differ between machines, so they are never mixed. A session's machine is the
  day's (`dayZone2Machine`: not recorded is the bike), folded as the editor folds names (`zone2MachineKey`: "Rowing"
  is the row; "Assault bike" is "assault-BIKE", in its most recent spelling in the range). The section calls a machine
  by one label everywhere — the machine choice, the chart's name — Train's machine line's (`zone2Activity`: "Rowing",
  "Cycling", or the owner's own name).
- **The machine sits in the heading's row** (the section's right-hand slot, where Steps has the range), never a row of
  its own. With sessions on more than one machine in the range it is a row of **small text pills**, like the range's
  (a "Machine" group of toggle buttons, `aria-pressed`, with a focus ring), in a stable order: the common machines in
  their order (Bike, Row, Elliptical, Ski, as Train offers them), then the owner's own by first use — never by count,
  so a range never reorders them. More pills than fit beside the heading scroll sideways inside their own box (faded
  at the edge they run past), never wrapping under it. The one shown is the machine with the most sessions in the
  range (ties: the most recent); a choice is view state, remembered for the browser session like the Progress view and
  never saved, and a machine with no session in the range shown falls back to that default. With one machine, its
  name stands there alone, in the same box. So neither switching machines nor a range that adds or drops one moves
  anything under the heading.
- **The chart** is the shared line chart: a dot per session (a dot per week past ~a year of days, the mean of its
  sessions, as bodyweight and steps do) with the **trend** drawn over the dots, and its readout ("Session 10.1 ·
  Trend 10.3 · Latest"). The trend at a session is §4.1's descending weighted average taken over sessions instead of
  days: it and up to six sessions before it on the same machine (weights 5, 5, 5, 4, 3, 2, 1, the latest first), all
  fewer than 28 days before it (`ZONE2_TREND_DAYS`), so a long break starts the trend again rather than averaging in
  readings from months before — and the trend's line breaks there too (`restarts`; the chart's `breakBefore`), rather
  than bridging the gap from the old trend to the new. Sessions before the range feed the trend at its start. Over
  sessions rather than days because Zone 2 is three to five days a week: a 7-day window would hold two to five
  readings, and a gap in the week would swing it. Today's session is a finished reading, drawn like any other.
- **Under the chart**, one quiet summary line for the machine shown: how far the trend moved since the range's first
  session once the range has three ("+0.4 kcal/min since Sep 28"; "level since …" when it rounds to 0.0), the
  sessions' minutes and their count — "+0.4 kcal/min since Sep 28 · 280 min · 8 sessions". The latest trend itself is
  the readout's, said once.
- **The caption** under it says what is drawn — "Kcal per minute as the machine reports it; the trend favours recent
  sessions." — and how many of the shown machine's Zone 2 days in the range (done, minutes or a reading) aren't
  charted, and why: "3 sessions without both kcal and minutes aren't charted", "1 session under 5 minutes or over 30
  kcal/min isn't charted", or both reasons with their counts.
- **Fewer than two sessions** draw no chart: the chart's own empty line, as Steps has — with one, "One more session
  with kcal and minutes and the chart starts."; with none in the range, "Log the machine's kcal with Zone 2 on Train
  to see output over time." No summary and no explaining a chart that isn't there; only the not-charted count, when
  there is one (it says why the chart is missing).

## 4. Energy engine (TDEE)

Units: **lb**, **3,500 kcal per lb**.

A day is **logged** only when it has **both** a weight and a calorie entry. Unlogged days are skipped
everywhere below. "Calories" is always the day's intake: the Zone 2 machine's kcal reading (§3.5) is never part of it.

### 4.1 Descending weighted 7-day average

```
avg(T) = (T0·5 + T1·5 + T2·5 + T3·4 + T4·3 + T5·2 + T6·1) / Σweights
```

`T0` = today, `T1` = yesterday… Applied separately to calories and weight. When a day in the window is
not logged its slot is skipped **and its weight is removed from the divisor** (e.g. T2 missing → ÷20).

### 4.2 Daily TDEE

```
TDEE(d) = avgCalories(d) − (avgWeight(d) − avgWeight(d−1)) × 3500
```

Computed only when day `d` is logged and both weight averages exist.

### 4.3 Smoothed TDEE

The same weighted formula applied to the last 7 daily TDEE values (skipping missing ones).

### 4.4 Recommendation

```
target calories = max(minimum calories, avgTDEE + (goal rate lb/week × 3500) / 7)
```

- The user enters a **goal weight**; the rate is chosen as a pace (% bodyweight/week) within limits:
  lose ≤ **1%**/week, gain ≤ **0.5%**/week.
- The goal's **direction is fixed when it is set** (start weight vs goal). Reaching or overshooting the goal
  settles into maintenance — a cut never flips into a build (or vice versa) because of a scale wobble.
- **Taper:** a week never plans more change than is left to go: rate = min(pace × bodyweight, |remaining|),
  so the deficit/surplus eases out on the approach. Within ±0.5 lb of the goal → maintenance.
- The app projects a **target date range**: date at the chosen pace and date at the actually observed
  trend rate.
- **Target macros** are shown with target calories: protein from g/lb bodyweight, fat from g/lb,
  carbs fill the remaining calories (all ratios editable).

#### Minimum calorie target

Being nourished comes before the pace. The averages smooth the scale, but a wild reading can still drag the TDEE
estimate down for a few days (an 8 lb overnight jump once produced an 870 kcal target), and an aggressive pace on a low
TDEE can ask for too little on its own. So the target has a backstop:

- **`limits.minCalories`** (kcal/day, 800–5,000; default **1,500**), edited in Settings → Nutrition as "Minimum
  calories". The range is written down once (`MIN_CALORIES_RANGE`, `src/shared/schemas.ts`) for the schema, the field
  and its message; there is no "off" — the backstop is always there. The field is optional in the settings document:
  settings stored before it existed (or saved by a build that doesn't know it) read as the default through
  `minCalories()` (`src/shared/defaults.ts`). Nothing is migrated and the default is never written into a document in
  passing.
- `recommend` applies it in **every direction** (cut, maintenance, build): the target is never below the minimum. The
  recommendation says so (`floored`, with `minCalories`) only when the minimum is holding the target up — a plan that
  lands exactly on it stands on its own. **Macros** are built from the held calories.
- Like everything derived, it is recomputed: a past day's target (Today on that day, the intake strip, adherence in
  §4.6) is held by the minimum as it is set now.
- **The rate follows the calories.** A cut held at the minimum is a smaller deficit than the pace asked for, so the
  recommendation's rate (`rateLbPerWeek`, `pacePctPerWeek`) becomes the one the held target is built for:
  `(minimum − TDEE) × 7 / 3500`, never faster than the pace and never a gain. Everything that reads the plan reads that
  rate: Today's "Cut · −0.8 lb/wk", the check-in's "plan −0.8" and its verdict (§4.6: a week at the minimum is "On
  plan" against the held rate, never "Slower than plan" against a pace the app itself held back) and the rate insights
  (§7). A held maintenance or build keeps its own rate: the minimum is above the TDEE estimate there, and the app plans
  no faster gain on it.
- **On hold** is decided once, in `recommend`: a held cut whose rate would print as 0.0 lb/wk — less than 0.05
  (`HOLD_BELOW_LB_PER_WEEK`, a display precision), which covers a minimum at or above the TDEE — has a rate of exactly
  0 (`isOnHold`). Every screen reads that same 0: Today says "Cut · on hold", the check-in's plan is to hold (no "plan"
  beside the trend, the week reads "Maintaining" or "Drifting", §4.6) and Goals says the cut is on hold. A rate is never
  printed as "−0.0".
- **A held week is never fast because of the hold.** While the minimum holds the target up, the plan's rate is small by
  the app's doing, so losing more than 1.5 × that is not "Faster than plan" (§4.6) or "ahead of plan" (§7): the week
  stays "On plan". Only the safety limit calls a held week fast. For the same reason there is **no projected date "at
  pace"** while the target is held (either direction) — the calories aren't the pace's, and what the minimum leaves of
  it would project years out near a hold; the date at the observed trend is unaffected and is then the only one shown.
- Today doesn't say "(capped)" beside the rate of a held target: that word is about the pace, and the target isn't the
  pace's.
- **Said quietly wherever the target is shown**, while it is held and only then: "Held at your 1,500 kcal minimum." —
  under the target on Today's Fuel (today and past days), under next week's target in the check-in (§4.6) and as a line
  of its shared text. On Goals (§5), under the pace slider — which keeps showing the pace that was chosen — it adds
  what that does to the pace: "Your calorie target is held at your 1,500 kcal minimum, so it is built for −0.8 lb/wk
  for now." ("…so the cut is on hold for now." on hold). It is reassurance, not a warning: the page's muted text, no
  warning colour, no icon, no alert.
- The existing safety limits are unchanged: max loss / max gain cap the _pace_; the minimum is a floor under the
  _target_. Protein and fat alone can still add up to more than the target (carbs are then 0): the minimum doesn't
  change that.

### 4.5 Calibration (ramp-up)

The smoothed TDEE needs ~14 logged days. During calibration the app shows what it can (marked
_provisional_), blends a starting estimate with the measured value as data accrues, and turns the ramp-up
into milestones (first weigh-in → averages online → first TDEE → calibrated).

### 4.6 Weekly check-in card

Smoothed TDEE, actual vs target rate, adherence (each day's calories against the target that day showed, within
±10%), averages (intake, protein, steps, sleep, HRV, and resting HR once logged), the latest VO2 max with its change
over ~30 days (§3.3), lifts / metcon / Zone 2 done against planned — each day planned by the plan in force on it, §6.4,
and the steps target under "Avg steps" the week's days' targets averaged — (Zone 2 with the week's total machine kcal once
logged, §3.5), and next week's recommended calories & macros (with "Held at your 1,500 kcal minimum." under them
while the minimum is holding the target up, §4.4). The Zone 2 kcal total covers the same days as the count's
"done": planned days with Zone 2 done; a reading on a day not done, or on an unplanned day, isn't in it.

In a week a rehab block (§6.8) was in force on one of its days, the card also counts **rehab**: the sessions each
block in force planned that week, and those done — done as its section reads it (every set not skipped logged); one
done on another day of the block that week (moved) counts for a planned one, never past them (`rehabWeekCounts`,
`src/shared/rehab.ts`). A block that planned none that week (in force only on days that aren't its weekdays) has
nothing to stand in for: every session of it done on its days counts, as done of 0 ("1/0", as a metcon done on an
unplanned day would read) — never dropped. It shows as a quiet line under the Lifts / Metcon / Zone 2 tiles, not one
of them ("REHAB 2/3 sessions", a check when met, "none planned" when nothing was planned or done), and the shared
text adds "· Rehab 2/3" to their line. In a week no block was in force there is no rehab at all — the check-in,
shared text included, reads
exactly as it did before rehab existed. Rehab stays outside the checklist and the streak.

The card opens with a one-line **verdict**: the week's trend change against the plan (`weeklyRate` / `weeklyVerdict`,
`src/shared/insights.ts`). Said in words with an icon (a check, a dashed circle, a warning triangle), never by colour
alone:

| Verdict             | When                                                                                          | Tone        |
| ------------------- | --------------------------------------------------------------------------------------------- | ----------- |
| Not enough data yet | fewer than 10 logged days, or no trend weight a week apart                                    | info        |
| Maintaining         | the plan is to hold (no goal, at the goal, past it) and the trend is within the safety limits | info        |
| Drifting            | the plan is to hold and the trend is past a safety limit (§4.4)                               | warn        |
| On plan             | 60 % to 150 % of the planned change, the planned way, within the safety limit                 | good        |
| Slower than plan    | the planned way, under 60 %                                                                   | info        |
| Flat this week      | a change that prints as 0.0 lb, or as at most 0.2 lb against the plan: scale noise            | info        |
| Faster than plan    | the planned way: more than 150 % of the plan (a note), or past the safety limit (a warning)   | info / warn |
| Wrong direction     | against the plan by more than 0.2 lb (as printed)                                             | warn        |

e.g. "On plan · −1.3 lb this week against −1.5 lb", "Flat this week · +0.1 lb against −1.5 lb", "Maintaining · trend
+0.2 lb this week"; past a limit it adds ", past your 1% weekly limit" and is always a warning, whatever the verdict
(a change past a limit is never "flat").

While the minimum calorie target holds the plan's target up (§4.4) the 150 % line doesn't apply: such a week is "On
plan" however far past the held rate it went, and only the safety limit makes it "Faster than plan".

- The **plan** is the recommendation's rate (§4.4): the chosen pace after the safety limit and the taper — and, while
  the minimum calorie target holds a cut's target up, the slower rate that target is built for (0, a plan to hold,
  when the cut is on hold). `weeklyRate` carries that the plan is held (`held`).
- `weeklyRate` is the rule, shared with the rate-of-change insights in §7: on plan is at least 60 % of the planned
  change, the planned way, within the limit; past the limit that way is faster; against the plan by anything that
  prints is the wrong way. The insight reads it as is, with one refinement shared with the verdict: on plan by more
  than 1.5× the plan (`FASTER_THAN_PLAN_SHARE`) reads "ahead of plan" as a note rather than "right on plan", so Today's
  signal and the weekly verdict never disagree. Neither applies the 1.5× to a held plan, and a week that prints as 0.0
  gets no rate insight (the verdict calls it flat).
- `weeklyVerdict` words it, and for the reader splits three of its cases further: against the plan by no more than
  0.2 lb as printed (or a week that prints as 0.0, on plan or slower) is **flat**, not a warning; on plan by more than
  1.5 × the plan is **faster**, as a note (not for a held plan); holding past a limit is **drifting**, not a calm
  "Maintaining". These are read at the precision
  the change is shown in, so the title never contradicts the number under it.
- The 10 days, the 60 %, the 0.2 lb and the 1.5 × are insight constants (`RATE_MIN_LOGGED_DAYS`, `ON_PLAN_MIN_SHARE`,
  `FLAT_MAX_LB`, `FASTER_THAN_PLAN_SHARE`), not training rules.

Under the verdict the tiles are grouped: Body (TDEE, trend weight), Fuel (intake, protein), Activity (steps; lifts /
metcon / Zone 2 counts, and Rehab in a week with rehab), Recovery (sleep · HRV, resting HR, VO2 max).

### 4.7 Progress views

Progress is five views behind one segmented control (each its label's width plus an equal share of the room left)
that stays in reach while a view scrolls: **Week** (the check-in,
§4.6, and next week's targets), **Body** (bodyweight: scale dots, trend, goal line), **Fuel** (energy balance, the
7-day intake strip, §3.1, and the Also today flags), **Activity** (steps, §3.2, then Zone 2 output, §3.5) and **Strength** (tracked maxes, §6.1, with each lift's strength
targets as read-only progress; targets are edited on Goals).

- The view is part of the URL (`/progress?view=body`; Week is `/progress`), so a reload, a link and Back land on it.
  Switching views replaces the history entry: Back leaves Progress instead of replaying taps.
- The view last shown is **remembered for the session** (sessionStorage; nothing is remembered where storage is
  unavailable): coming back to Progress from another screen — the tab bar links to the bare path — opens it again, and
  puts it in the URL by replacing the bare entry. An explicit `?view=` always wins (`?view=week` is the week). Only a
  link into the app's Progress restores: a fresh load of the bare path (a typed URL, a reload) and Back / Forward to
  it are the week, as is the first visit. Tapping Progress while on Progress goes to the week.
- Body, Fuel and Activity share one chart range (30 / 90 / All), shown at the top of each. 30 and 90 are the last 30
  or 90 days, through today. All starts at the first weight or calorie log (the last week when there is none before
  today) — except for Zone 2 output (§3.5): Zone 2 readings logged before the first weigh-in would fall outside it, so
  that section's All starts at the earliest charted Zone 2 reading, or at the shared start when that is earlier
  (`zone2AllFrom`, `src/shared/zone2.ts`).
- In those charts the lines (the trend, a target that follows the plans) are drawn over the dots (the daily readings
  or their weekly means), at every range: the dots never break up the trend, and a dot, wider than the line, still
  shows on both sides of it.
- **Energy balance ends yesterday.** Today's intake is still being logged: once the day has a weight and its first
  meal, the engine's value for today (§4.1) averages in the calories _so far_, which would drag the intake line — and
  the TDEE derived from it — down every morning. So both lines, the "Latest" readout and the table stop at the last
  complete day (`energyBalanceSeries`), like the steps trend (§3.2) and the day's targets. The engine itself is
  unchanged; the bodyweight chart includes today (a weigh-in is a finished reading), and the intake strip shows today
  as unfinished: a hollow bar (an outline, like the steps chart's "so far" point) with "so far" under it where a
  finished day shows its difference from the target (read out as "… 450 of 2,390 kcal, 1,940 left").
- **Days without, on Fuel.** A quiet section at the end of Fuel (not on Today, Week, Goals or Activity) for the
  Nutrition "Also today" flags (§3.4), headed "Days without" with the span on its right ("Last 30 days", "Since Sep
  20, 2025") and one caption line under it: "Days in a row without it, counting only logged days." Then two lines per
  flag, in the chips' order — Alcohol, Nicotine, THC, Caffeine — and one quiet legend line (`substanceStreaks`,
  `substanceStripFrom`, `substanceStrips`, `src/shared/substances.ts`; derived from the day logs, memoised on them and
  the range):
  - **The name, and its numbers on the right**: "4 days without · longest 17" — the days logged none since the latest
    day logged had, counted back from the latest logged day. A had breaks the run; a day not logged neither counts nor
    breaks it, so the number is only confirmed "none" days. Today counts once logged none; while it isn't, the count is
    as of the last logged day, and when that is older than yesterday the line says so ("4 days without as of Oct
    31"). A had as the latest log makes it 0, shown like any other number. **Longest** is the longest such run in all
    the data, left out when it is 0 or the run on show. The range's totals aren't shown; they are read out.
  - **A strip of the range**: a cell a day up to six weeks, a week (from Monday) up to a year — 365 days, so never
    more than 53 cells (365 days from a Sunday are that day and 52 full weeks) — and a calendar month beyond
    (`stripUnit`), so it stays one line at 320 px. A cell is as wide as its days; a week or month cut by the range
    (the week in progress, the range's first) is narrower, but never under half a full one, so it doesn't read as a
    glitch. Its shares are of its days in the range: drawing a whole week would show days still to come, or days
    before the range, as not logged. Within a cell the share of days logged none fills lime from the bottom, the
    share had coral above it, the rest — not logged — is the bare track: the chips' meanings. Any had keeps a coral
    band of at least 3 px, so one day in a week or month never thins away. The tints are quiet (lime 55 %, coral
    45 %) so a wall of cells doesn't outweigh Fuel's charts, and differ in lightness, not hue alone: on the track the
    lime is ≈ 2:1 lighter than the coral, the coral ≈ 2.4:1 lighter than the track.
  - **The range**: 30 and 90 days are the shared chart range. Fuel's All starts at the first weight or calories; the
    strip's All starts at the earliest logged flag when that is earlier (`substanceStripFrom`), so it is never shorter
    than the 90 days and the longest run lies within it.
  - **The legend line**: the three states and what a cell is — "■ without ■ with ■ not logged … a cell a week" — one
    line at 320 px, in high contrast too.
  - Each flag is read out as one sentence: "26 days without alcohol, longest 36. Last 30 days: 19 without, 2 with, 3
    not logged." (the longest left out only when 0).
  - The words stay neutral — "without", "with", "not logged"; never "clean", "sober" or "relapse": a had (a coffee,
    often on purpose) is a fact, not a failure. Nothing is gold, celebrated or announced, and none of it is part of
    the checklist, the day's streak or achievements (§7).
  - Nothing at all until one of the flags has been logged (it would be a section about something not used); after
    that, a flag never logged is one quiet line, "Not logged yet", so the rows keep the chips' order and say where the
    data comes from.

## 5. Goals

- Goal weight with projected date range. While the minimum calorie target holds the target up (§4.4) there is no date
  "at pace" (the projection is the observed trend's alone), and a quiet line under the pace slider says what the target
  is built for.
- The **pace slider** sets the calorie targets, so it is hard to nudge by accident and easy to take back: a change is
  saved once per gesture (when the finger, mouse or key lets go — not per tick) and announced with an undoable toast
  ("Pace set to −0.75%/wk · Undo"); further nudges while that toast is up fold into it, and its Undo returns to the pace
  from before the first of them. On touch the thumb moves only for a drag along the track or a tap on it — a touch that
  turns into a vertical scroll changes nothing and scrolls the page.
  - A finger is read from where it is, not from the browser's own slider (Chromium jumps its thumb to the finger at
    once; iOS Safari moves it only when the 18 px thumb itself is grabbed, and never for a tap on the track): nothing
    happens until it has travelled 8 px; along the track the thumb then follows it — from anywhere on the track,
    keeping its offset when the finger landed on the thumb — and the pace is saved when it lifts; a tap on the track
    sets the pace there, a tap on the thumb changes nothing.
  - A second finger, a cancelled touch, or the page scrolling under the finger after all puts the pace back where it
    was; nothing is saved.
  - A change that comes with no gesture at all (a screen reader's increment) is saved at once, each on its own.
- The **consistency heatmap** has a legend under it, in words beside a sample of each shade: nothing logged, partly
  done (brighter the more of the day's list is done), closed, and today's ring.
- Strength targets per lift (e.g. Deadlift 600). A target is hit by a max entry at or above it dated on/after the day
  the target was set — never by a _correction_ alone.
- PR tracking (max increases, AMRAP rep PRs, benchmark metcon bests).
- A **max PR** is a manual or AMRAP max at least **1 lb** above every earlier max of that lift (initial entries only
  set the baseline). Re-entering a lift's max within **10 minutes** of the previous entry is a _correction_: it
  replaces that entry (a typo never becomes a PR or a high-water mark), is compared against the history before it, and
  keeps the corrected entry's achievement so a fix is never celebrated twice.
- Entries are ordered by when they were made on the device: an edit made offline carries its own time (the server
  trusts it within the last 30 days), so a backlog sent in one burst never reads as a string of quick corrections.
- A max can also be recorded explicitly as a **correction** (source `correction`, e.g. fixing a typo days later). It
  becomes the lift's current max like any newer entry, is **never** celebrated as a PR, and _resets_ the high-water mark:
  later PRs are measured against the corrected value, not the mistake it fixes. (A correction entered within 10
  minutes of the previous entry replaces that entry, as above, and stays a correction.)
- An **AMRAP rep PR** is a completed AMRAP set with more reps than every earlier AMRAP set of the same lift at the same
  or a heavier load. The first AMRAP at a load only sets the baseline; one per lift per session (its best set). Shown
  as "Bench press rep PR · 11 @ 200 lb".
- **Benchmark metcons** are matched by name ignoring case and spacing ("fran" = "Fran "). Scores are free text and
  parsed where possible:

  | Score               | Kind                      | Better |
  | ------------------- | ------------------------- | ------ |
  | `3:45`, `1:02:03`   | time                      | lower  |
  | `12+4`, `12 rounds` | rounds + reps             | higher |
  | `225 lb`, `100 kg`  | load (kg converted to lb) | higher |
  | `150`, `150 reps`   | reps                      | higher |

  A finished time beats a rounds or reps score (capped); other mixed kinds aren't compared. Each kind keeps its own
  best, so one oddly scored day (a load logged for Fran) never blocks later PRs. A parseable score that beats every
  comparable earlier best is a **benchmark PR** ("Fran PR · 3:45 · previous 4:02", previous = the best it beat, of its
  own kind when there is one); a result with nothing comparable before it only sets the baseline. The metcon editor
  (Train's Metcon section, §6.7) shows the previous best; a score that beats it says "New best" once — under the notes
  while the section is open, in its folded summary otherwise — in gold only for a metcon done.

## 6. Lifting

### 6.1 Tracked maxes

Back squat, front squat, deadlift, bench press, strict press (front squat tracked only, not currently
programmed). Maxes can be **edited manually at any time**; every change is recorded with date, source and
optional note.

### 6.2 Main lift calculation

- N-rep max = recorded max × rep-max % (editable table):

  | Reps | 1   | 2   | 3   | 4   | 5   | 6   | 8   | 10  | 12  |
  | ---- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
  | %    | 100 | 95  | 93  | 90  | 87  | 85  | 80  | 75  | 70  |

  (gaps are interpolated)

- Working weight for a set of N reps = **90% of the N-rep max**, rounded to the nearest **5 lb**.
- 4 sets, ascending reps / descending weight. Five-week cycle:

  | Week | Reps                                                                    |
  | ---- | ----------------------------------------------------------------------- |
  | 1    | 6 / 8 / 10 / 12                                                         |
  | 2    | 5 / 6 / 8 / 10                                                          |
  | 3    | 4 / 5 / 6 / 8                                                           |
  | 4    | 3 / 4 / 5 / 6                                                           |
  | 5    | Deload: 4×10 @ 90% of the 12-rep max; accessories same reps @ ~80% load |

  Worked example (max 555, week 4): 3 @ 465, 4 @ 450, 5 @ 435, 6+ @ 425.

### 6.3 AMRAP progression (optional rule, on by default)

- The **last set of the main lift** is AMRAP, except on deload weeks and on days with progression off
  (e.g. the carry day).
- Each rep beyond target adds **+1 lb** to the max (6 prescribed, 9 achieved → +3 lb).
- Applies **immediately**, as a one-tap suggestion the user confirms.
- It is the lift's, whatever day it was done on: the AMRAP of a lift **swapped in for one session** (§6.5, "Swap the
  main lift") raises that lift's max and counts in its rep PRs exactly like a session of its own day. Progression is
  per AMRAP set, never per week: a lift done twice in a week (swapped in on Tuesday, then on its own Wednesday)
  progresses from each set it beat — the second session is built on the max the first one raised (a session saved
  before the raise offers "Recalculate from new max", §6.5) — and neither is counted twice.

### 6.4 Weekly layout (current)

| Day | Focus          | Main lift                                              |
| --- | -------------- | ------------------------------------------------------ |
| Mon | Push           | Bench press                                            |
| Tue | Pull           | Deadlift                                               |
| Wed | Legs           | Back squat                                             |
| Thu | Push           | Strict press                                           |
| Fri | Carries & pull | — (sandbag cleans/carries, farmer's carries, pull-ups) |

Rehab blocks are no part of a plan: they run on their own timeline (§6.8).

#### Plans over time

The weekly training plan is a **sequence of plans**, each in force from its Monday until the next one starts. A plan
holds: a **name**, the cycle's **weeks** (§6.2's rep scheme), the **lifting days** (the table above: per weekday a
label, a main lift, AMRAP on/off), the **steps target**, **Zone 2's minutes and days** and the **metcon days** (§3).
The rules — working weight %, rounding, the rep-max table, AMRAP last set, auto progression, deload accessory load,
accessory increment, rest timers — are one global set, not part of a plan.

- Cycles repeat within a plan; **cycle numbers continue across plans** (the first cycle of a plan that follows two
  cycles of another is "Cycle 3"). A plan that ends mid-cycle (the next one was moved earlier into it) ends that cycle
  there: it counts as a cycle (for the numbers), but it never completed, so it is not celebrated (§7).
- **A plan never runs past the Monday it was set up to end on.** Setting up a new plan writes that Monday on the plan
  before it (its `end`, the new plan's start). When the new plan's start is later moved later still (Delay a week in
  its first week, the date field), the days between are a **pause**: no plan is in force, there is no cycle position
  and no lift is planned — exactly like the days before the first plan's week 1 — and the pause reads the next plan's
  targets and training days (as the days before the program read the first plan's). The plan before never runs into
  another cycle nobody trained, so no cycle number moves: the next plan's first cycle keeps its number, and so does
  every later plan's. A session saved in the pause (say on the new plan's Monday, before the delay) is kept as it is
  and reads like one saved before a program's week 1: it is in no cycle (no "Cycle N complete" for it), its day has
  no lift item unless it was moved there, and Train's link says when the cycle starts ("Cycle 3 starts Mon Dec 21").
  A move back (Skip ahead a week) closes the pause again. A document stored before plans had `end` gets it on its
  first move. With one plan nothing of this applies: a single-plan document reads and moves exactly as before.
- **Plans are read in order of their starts** (stable: of two with the same start, the one stored later is in force
  and the other never is). A document whose plans were stored out of order — only an older build or merge could do
  that — still reads every plan in force from its start, and is put in order the next time it is saved.
- **A date is always read under the plan that was in force on that date** — its checklist (lift, steps, metcon, Zone 2),
  streak and heatmap, the weekly check-in's planned counts and step target, cycle numbers and completions, Train's
  label and week, the plan-changed check of a saved session. Starting a new plan never changes how an earlier date
  reads. Before the first plan's start a date reads the first plan's days, targets and schedule (as with one plan).
  One resolver does this (`planAt`, `planInForce`, `cyclePosition`, `scheduledProgramDay`, `planTargets` in
  `src/shared/program.ts`); nothing reads the stored fields directly for a date.
- Editing the plan in force behaves as with one plan: it changes how every date of that plan reads, earlier ones
  included (a steps target changed mid-cycle applies to the plan's earlier days too). Only a new plan protects the
  past.
- **Stored** in the settings document: the latest plan is the document's top level (`program.name`,
  `cycleStartDate`, `weeks`, `days`, `planId`, and `targets`, `schedule`), the plans before it are
  `program.earlierPlans` (oldest first, each with its `id`, `start`, name, weeks, days, targets and schedule, and the
  optional `end` above). Absent =
  one plan: every document stored before plans existed reads exactly as before, and no migration was needed. A build
  that doesn't know plans reads the latest plan (from its start on, as cycle 1) and saves the plans along untouched.
- **Setting up a new plan** (§6.6, §7) adds a copy of the plan in force — everything it holds — as the latest plan,
  starting on the Monday after the current cycle; or on the current cycle's own Monday when today is in that cycle's
  first seven days, nothing has been saved in it yet (the choice made on the new cycle's first days: "Cycle N
  complete") and that isn't the plan's own first day. The end-of-cycle note (§7) always starts it the Monday after the
  cycle. When none can be set up (before the program, in a pause, a next plan already set up) the button says why in a
  toast. Its Undo removes it — while it is still exactly the copy that was made: once it was edited or moved (here or
  on another device) the Undo declines and the edits stay.
- The new plan can be **cancelled** (with Undo) while it is scheduled, and once in force while nothing is saved under
  it (no session for its start or a later day): the plan before it is back exactly as it was. Once something is saved
  under it, the plan before is history (read-only: its labels and cycle numbers are all that show of it).
- **Editing this cycle's weeks while a next plan is set up for the end of this cycle** keeps it there: it moves (with
  every later plan) to the Monday after this cycle as it now runs, so this cycle is neither cut short nor stretched and
  no cycle number moves (refused, saying why, if that Monday wouldn't be after today). A next plan that doesn't start
  at the end of this cycle stays where it is.
- The settings merge (two devices, §8) pairs plans by id: a plan set up on one device and an edit made on another both
  survive, each in the plan it was made in. Merged plans are put in order of their starts, so no plan is ever hidden.
  Of two plans with the same start, the one kept is the latest plan of either device's copy, else one that copy has in
  force, else the later one — never a hidden plan in place of the latest or its edits. Whenever a plan is dropped,
  would have been out of order, or both devices set up new plans, the merge reports a **program cycles** conflict.

### 6.5 Accessories & supersets

- Exercises and their sets can be grouped into **supersets** (covers core couplets and any pairing).
  - A superset's exercises are done in order (A1, A2, …): "Log next round" logs the next open set of each, in that
    order, then the accessory rest starts ("Log next round", a quiet mono action under the members, as "+ set" is).
    Letters follow the page — Accessories, then Core, then Rehab (the first superset is A).
  - **Superset sheet** (from the "Superset A" header, or the exercise options' "Manage Superset A" / "Superset with
    another exercise"): the members in order, each with Move up / Move down and a visible **Remove** (from the
    superset), then **Add from this session** (another accessory of the session moves in at the end, with all its sets,
    logged or not — out of its own block, which disappears, or out of another superset, which a member of two leaves as
    a single exercise) and **Add another exercise** (from the library or created; pre-filled like an exercise added by
    hand). That list doesn't offer what can't join: an exercise already in this superset ("Already in Superset A") or
    the main lift ("Main lift · stays on its own") show disabled. An exercise elsewhere in this session shows "In this
    session · moves here" (or "In Superset B · moves here") and picking it moves it in with its sets, as Add from this
    session does — it's never added a second time. The superset sheet comes back with the new member, announced and
    focused. A full superset says "A superset holds up to 6 exercises" in place of what could join, and Add another
    exercise is disabled.
  - **Remove from superset** keeps the exercise in the session, in a block of its own right after the superset. It can
    be undone: from the exercise's options with the toast's Undo; in the superset sheet with the sheet's own Undo (its
    toast follows once the sheet closes). Undo puts it back at its old position (A1 again), wherever it is by then; if
    it no longer can (the superset filled up or is gone, or the exercise was removed), the toast says so. Removing an
    exercise from the session is separate ("Remove — also from future Mondays" on a Monday); its Undo puts the
    exercise — or its block — back where it was, on the session as it is when tapped.
  - **Reorder** (at Accessories' foot, "Session order") lists the blocks under ACCESSORIES and CORE and moves them — a
    superset as one — up or down; moving the last accessory down crosses to the top of Core, Core's first up to the end
    of Accessories, each move announced ("Rows moved to Core, position 1", "· now Superset B" when a letter changes).
    A rehab section has its own ("Rehab order"), within that block. The main lift always comes first, holds the main
    lift alone and never joins a superset.
  - Moves are buttons (keyboard and screen-reader friendly; each move is announced with the new position), not drag:
    a swipe down closes the sheet (from its handle or title, or from content scrolled to its top; content otherwise
    scrolls by touch both ways) and no gesture is hidden in a set (see set rows, below). Limits as the server's: 6 exercises per superset (nothing
    more can join a full one) and 30 blocks (nothing can be taken out while a session holds 30).
  - Structure and order are part of the session, so next week's pre-fill carries them (supersets, members' order, block
    order).
- Sets measure reps, seconds or distance. Independently, an exercise is **weighted** (tracks a load in lb) or not, so
  every combination exists: reps + load (rows, curls), time + load (weighted dead hang, weighted plank), distance + load
  (farmer's / sandbag carry), and unloaded reps, time or distance (pull-ups, a plank, a run). The flag is chosen when the
  exercise is created (Load: "Weighted" / "Unweighted") and can be changed later (**Edit exercise**, below). Until the athlete
  picks, the default follows the choices above it: weighted for reps (except core and conditioning) and for carries,
  unweighted otherwise. Main lifts (barbell category or tracking a max) are always weighted and offer no choice — the
  rule is applied wherever the flag is read, so a main lift counts as weighted even if its stored flag says otherwise. An
  exercise created without saying (older clients, imports of backups from before the flag) is weighted. Seeds: the main
  lifts and the carries are weighted, pull-ups are not. On upgrade, existing exercises that were never logged or
  planned with a load (and aren't main lifts, max-tracked or strength targets) became unweighted, once.
  - A weighted exercise shows its load on every set (an empty "– lb" while none is set) and offers a load in the set
    editor. An unweighted one shows no load and no load control — except on a set already logged with a load (e.g.
    before the exercise was made unweighted), which keeps showing it and stays editable.
  - Whether an exercise is weighted is read from the exercise, not stored in sessions, so changing it applies at once,
    including to the session in progress. For an unweighted exercise, target loads on sets not yet logged are ignored
    (not shown, not counted; logging such a set records no load) but kept, so making it weighted again brings them
    back; loads already logged stay as data. An unweighted exercise's pre-filled and added sets carry no load.
  - **Set rows:** every set — main lift and accessory — is a row with two explicit controls and no hidden gesture: its
    values (set number, then "170 × 6", "8 × 25 lb", "8 reps", "30 s · 25 lb", "40 m") open the set editor, and a check
    at the right logs or unlogs it. Main-lift rows carry the big numerals, accessory rows are the same row, compact.
    Mid-session, open rows are bright and logged ones recede behind their check, showing what was logged; on a
    finished session or a day that isn't today the logged rows are the page's content and read a step brighter. "+ Set"
    ends each exercise's rows (that row is also the gap to the next exercise). A read-only preview shows the plan, one
    line per exercise (§6.7).
  - The check logs a set at its targets in one tap — except an open AMRAP, which opens its rep counter, and a set of a
    weighted accessory with no load yet (none entered or targeted), which opens the set editor instead (the sheet says
    so: "No load yet — set it to log this set"), so a weighted set is never logged without a load by accident.
  - A check leaves no toast — the same check undoes it — and unlogging the set that started the current rest stops
    that rest. Undo toasts are for edits with no other undo: an editor save that changed a value, deleting a set,
    logging the remaining sets / a round, skip, remove, superset edits.
  - **Finish strength** is at the end of Strength. Once every set is logged it is also offered from the bottom dock
    ("Finish strength · 7/7 sets", in the accent, nearest the nav) while the page's own button is off screen — never
    both at once (but for the moment after a block is folded or opened by hand, see "Done exercises fold"). With sets
    still open the dock is left to the workout (the rest pill, an Undo) and the page's button asks first (below).
  - **Done exercises fold.** A block — the main lift, an exercise, or a superset as a whole — is _done_ when every
    one of its sets is logged, by the counts Finish goes by (`blockComplete`: what is skipped today counts for
    nothing, so a superset with a skipped member is done when the others are; a block with nothing logged, or
    skipped entirely, never is). A done block can show as **one row**: its name, what it came to, and the logged row's
    filled check — gold only when the main lift's AMRAP beat its target, as on that set's own row.
    - **Nothing folds while the page is in use**, so nothing moves under a thumb and no tap is ever ignored. Logging a
      block's last set changes nothing but that set: the block stays as it is, and its header becomes the toggle that
      folds it (the exercise's name with a chevron; for a superset, whose name opens its sheet, a chevron at the end of
      its header). The same goes for a set that arrives from another device.
    - Done blocks fold, **in one step** (no animation), at three moments: when the day is **opened** (the app is
      opened or reloaded, the Train tab is come back to, another date is shown — so a session, today's, a past day's
      or a finished one, opens with its done blocks folded: a finished session reads as a recap, whatever was left
      unlogged open); when the app **comes back to the foreground** (the phone unlocked between sets), unless a sheet
      is open; and **by hand** — a tap on the folded row opens the block with everything it had (its rows, "+ set", the
      options, the superset's sheet), a tap on the open block's header toggle folds it. A preview shows the plan and
      never folds. An exercise skipped today is not done: it stays its own row, "Not today · Bring back".
    - Back in the foreground the page is **held in place**: the first block at or below the top of the screen that
      isn't done — the one being worked on — is where it was (done blocks, folded or open, don't count; past the last
      block, what follows the exercises does). The page scrolls up by what folded away above it, in the same step;
      only at the very top of the page, where there is nothing left to scroll, does what follows come up.
    - A block **opened by hand stays open** through those moments, for the life of the page, until it is folded by
      hand — or stops being done (a set unlogged or added), which makes it an ordinary open block again: done once
      more, it folds at the next of those moments.
    - The row's result is the logged sets in a line (`exerciseSummary`, formatting only): "3 × 8 · 135 lb" when they
      are alike ("3 × 10 reps", "3 × 30 s · 25 lb", "3 × 40 m · 70 lb" — the unit as a set's row has it, sets × amount
      written as everywhere on the screen, e.g. the deload's "4 × 10"); amounts or loads that differ are listed set by
      set ("8/8/6 · 135 lb", "3 × 8 · 125/130/135 lb"), beyond four differing sets as a range ("5 sets · 6–10 reps ·
      40–50 lb"); a single set is just what its row shows ("8 × 25 lb", "30 s"); the main lift reads set by set as its
      rows do, the AMRAP with its tag ("170 × 6 · 160 × 8 · 150 × 10 · 140 × 14 +2 reps · +2 lb"). It never gives a set
      a load or a count it wasn't logged with: a set without one is "–" in a list ("2 × 10 · 25/– lb", "–/10 · 50 lb" —
      the count logged, never the target), and where a range would cover it the line says "up to" ("5 × 20 m · up to
      10 lb"); a set logged at 0 lb has no load. A folded superset is one row too: "Superset A", then each member
      with its result (or "Not today").
    - A main lift stopped part-way (**stop here** in its header, once a set is logged: its open sets leave the session,
      the toast "Bench press stopped after 2 sets · Undo"; the sets it still holds are all logged) is done, and stays open
      with its "2 sets skipped · Restore" notice like any block completed on the page. Folded, its row doesn't read as
      everything logged: it says "2 sets skipped", in the row and in its name; Restore is there once it is opened.
    - The folded row is a button at least 44 px tall (`aria-expanded`), named by what it shows ("Lateral raise (all
      sets logged) 3 × 12 · 20 lb"). Keyboard focus on a toggle follows it to the block's other face.
    - After a fold or an opening by hand the page is a different length, which can put the page's own Finish button
      on screen or take it off. For 2 s the dock keeps offering Finish — or not — as it did, so neither that pill nor
      the rest pill above it changes place under a tap that follows; then the usual rule applies again (see Finish).
    - Folded or open is **the view's state only**: never part of the session, the store, the outbox or the server,
      and no setting. A block opened by hand is remembered per day for the life of the page (another tab and back
      keeps it); a reload — and another device — starts from "done blocks folded".
  - Train's header always links to Program: the week in words ("Week 1 of 5"; on screens under 360 px "Week 1",
    "Deload", "Cycle 2 · Week 1"), or before the first cycle when it starts ("Starts Mon Nov 2"). Before the first
    cycle (and in a pause, §6.4) a day holds no Strength unless a session was saved on it, and one that was says "Your
    program starts Monday, Nov 2" in place of its main lift; once the cycle runs, a lift without a max asks for it.
  - **Exercise options** (⋯) list actions by how often they're used: log as planned, the sets (edit, delete), the
    superset's actions, move to Core / Accessories, skip today, edit exercise, remove ("Remove from this session" in
    rehab).
  - Volume counts weight × reps of rep-measured sets only; time and distance never count. A set's load is the one it
    was logged with (never a target it still holds), so a set logged without a load adds 0.
- **Edit exercise:** every exercise can be edited — from its row in Program → Exercise library, or from its options in a
  session — with the create card's controls: name, category, measure ("Measured in"), load (not offered on a main lift,
  which is always weighted; making an exercise a main lift turns its load on) and max tracking; it can also be
  archived (with Undo; archiving sends only that, so Undo fully reverts it) or restored. Saving sends only the fields
  that changed, as one patch, so edits of different fields from two devices both survive. Closing the sheet with
  unsaved changes (Escape, the backdrop, a swipe down, Close) asks "Discard changes?" first. A lift a program day
  calculates as its main lift keeps its category, measure and max tracking and can't be archived (the sheet says which
  days use it and links to the weekly layout; change that first); only its name is free. "A program day" is one of the
  latest plan, and — only while the latest plan hasn't started yet — of the plan before it (§6.4): a lift picked for a
  scheduled next cycle is locked, and so is this cycle's while the next is scheduled ("Mon's main lift next cycle and
  Wed's this cycle"; the link opens the layout on the cycle that uses it). Once the latest plan has started the plan
  before is history and its lifts are free again. The sheet checks on today; the server, which doesn't know the time
  zone, checks on its own date plus a day, so it never refuses what the sheet allows. Its refusal names the layout to
  change ("Change this cycle's weekly layout on Program first."), always one that can be edited. A lift with a strength target
  keeps tracking its max. The server enforces both locks for every client (a stale device, an older build): a patch
  that would archive such a lift, turn its max tracking off, move it out of the barbell category or change its measure
  — or turn off max tracking on a lift with a strength target — is refused (409 with the reason, nothing written), and
  the change shows as not saved in Settings → Sync.
  - **Changing the measure** saves the exercise only; no session is rewritten. Each session's exercise keeps the
    measure it was saved in, so past sessions, their volume and PRs read as they were done. What follows the change is
    worked out when a session is read, the way the weighted flag is: in a session not yet finished (whatever its
    date), an accessory exercise with **nothing logged** whose saved measure differs from the exercise's current one is
    shown — and logged — in the current measure, every target at that measure's default (10 reps, 30 seconds, 40
    meters; set count and loads kept). Its saved targets stay as they were, so changing the measure back before logging
    brings them back. Logging its first set (or editing, adding or removing a set, or skipping it) writes the shown
    measure and targets into that exercise in the same save; once a set is logged the exercise keeps that measure.
    Elsewhere the exercise's current measure rules too: when next week's pre-fill, an exercise added by hand or a
    skipped exercise carries from a performance in another measure, the set count carries (and the loads, if weighted,
    scaled as usual) but every target resets to the new measure's default; progression hints are read in the measure
    the session's exercise is shown in and pass over performances in another measure.
- Sessions pre-fill from the last session of the **same program day** (exercises, sets, target reps, last weights).
  Within a plan that is the same weekday. Across plans (§6.4) it follows the day, not the weekday: a day's counterpart in
  an earlier plan is the day with **the same main lift**, else **the same name** (among several: the one matching the
  other too, then the same weekday, then the first from Monday); a day without a main lift falls back to **the same
  weekday**. So a rearranged week (Pull moved to Monday) pre-fills Monday from the last Pull day. A day whose main lift
  and name are both new has no counterpart: it starts with its main lift only, and Train says so under Accessories
  ("New in this plan: no earlier session to carry accessories from. Add them below."). The same rule picks "the same
  day" when an added or skipped exercise is carried from its last performance (same day first). Reps
  carry over as **targets** — a missed rep never becomes next week's target (sets added without a target carry what was
  done). On deload weeks accessory loads pre-fill at 80% — for weighted holds and carries too; deload loads never carry
  into a normal week (a normal week pre-fills from the last normal performance, or scales a deload-only one back up).
  An exercise added to a session by hand pre-fills the same way from the last time it was done as an accessory (never
  skipped, a normal week before a deload one, targets not missed reps, loads scaled to the session's week); one never
  done starts at three sets of 10 reps, 30 seconds or 40 meters.
- **Skip today:** an accessory can be marked skipped for one session (its options' "Skip today"; its row, its folded
  row, the superset sheet and the toast "Not today · stays in next Monday's plan · Undo" all say Not today; the main
  lift's toast is "Main lift: not today"). It stays in the session (and in next week's
  pre-fill, un-skipped, with the numbers from the last time it was actually done), but its sets don't count toward
  volume, PRs or hints.
- **Skip the main lift** (e.g. an injury; "skip" in its header, on today while nothing of it is logged — a past day
  offers no Skip, §6.7): the main-lift block is marked skipped for that session. Its sets count toward
  nothing (set counts, volume, AMRAP PRs — not even as a baseline), so the session can be finished without being asked
  about unlogged sets. Skipping isn't a plan change. A main lift that is all the day's Strength holds makes Strength
  Not today when skipped (below): no Finish, and Bring back undoes it.
- **Strength's subsections.** On Train (§6.7) Strength holds **Main lift**, **Accessories** and **Core**, each a label
  row with its state and count ("2/6", DONE, NOT TODAY). Accessories and Core each end in their own **+ Exercise**,
  adding into that subsection (Core's add sheet lists core exercises first, barbell last, and creates new ones as
  core); **Reorder** sits at Accessories' foot (with two blocks or more). Core with nothing in it says "Move core work
  here from ⋯ or Reorder" while there is core work to move — Accessories holds exercises and isn't Not today — naming
  Reorder only while it is there; a finished Strength keeps it until the record's layout (below) takes the empty Core
  away.
  - **The add sheet** (every + Exercise — Accessories, Core, Rehab — and a superset's Add another exercise) opens into
    "Search or create…": the library, filtered as it is typed, comes first, right under the field. Names match with
    case, spacing, punctuation and accents folded away (`foldKey`): "farmer’s carry", typed with iOS's smart
    apostrophe, finds "Farmer's carry", and "pull up" finds "Pull-up". Archived exercises are listed only when the
    query matches them, after the rest and tagged "archived"; picking one restores it (as Edit exercise's Restore
    does) and adds it, so its history stays one exercise. While anything matches (even an exercise that can't be added
    here), creating is one quiet row after the results, `+ Create “Row”`: a disclosure (focus stays on it; Enter
    toggles it) that opens the form (category, measure, load, **Create & add**) below it and brings the form's end into
    view — again once a keyboard going down has given the sheet its room back, with no more scroll than that room needs
    — so "Row" can be created while "Barbell row" matches. It stays open while the query is edited and closes when
    the query is cleared, an exercise is picked or created, or the sheet closes. With nothing matching, the form shows
    at once, and a choice made in it keeps it open when a match comes back (a typo's keystroke doesn't take it away).
    An exact match — the same name folded as above, an archived exercise's included — offers no create; a new name is
    created as typed. Typing never adds anything above the field or the results.
  - **Move to Core / Move to Accessories** (an exercise's options, the superset sheet) moves the block — a superset as a
    whole (`moveToSection`), with an Undo that puts back its place and its stored `section` on the session as it is
    then. A superset never spans subsections: an exercise may join a superset of either, and then belongs to that
    superset's subsection.
  - Superset letters, moves and the rest pill's "next set" follow page order: main lift, Accessories, Core, Rehab.
  - **Pre-fill carries each block's subsection.** From a session saved before subsections existed (no block has a
    `section`), a block made only of core-category exercises lands in Core, with no migration. Core carries forward
    like accessories.
  - **A record** — a day that isn't today, or a finished Strength from the day's next fold moment on (the day opened,
    the app back in the foreground) — offers no + Exercise or Reorder and hides an empty subsection. Finishing on the
    page doesn't take them away under the thumb: they go at that moment, as done blocks fold. Reopen doesn't bring them
    back above the thumb either (they would push Finish down under it): the record's layout stays until the next fold
    moment, and meanwhile one "+ Exercise" (into Accessories) waits under Finish. Progression hints follow the same
    layout. View state only.
- **Not today** is stored as the existing skip flags: every exercise of the part `skipped: true` (Strength whole: the
  main block's `skipped` and every accessory and core exercise's). It is offered as **Skip** on today on Strength, on
  Accessories and on Core while nothing in that part is logged (Strength only while unfinished). A part skipped shows
  one muted line naming what it held and **Bring back**; Strength skipped shows no body and no Finish. Its toast
  ("Core: not today · Undo") and a Bring back while the toast is up restore exactly the earlier flags of that part on
  the live session; after the toast, Bring back clears every flag in the part. On the day a skipped exercise or main
  lift reads "Not today · Bring back". Whether a part shows as Not today holds while a field is typed in (§6.7).
- **Finish strength**: the button and the dock's pill say what they finish ("Finish strength · 10/10 sets"). Finish
  needs a logged strength set — rehab sets never count — unless the main lift was skipped and something else of
  Strength isn't. Once a set is logged the line under it counts what is left ("8 sets to go"; the line is always
  there, so logging never changes the height). With sets left Finish asks first, by part: "11 sets left: Main lift 1,
  Accessories 4, Core 6." with **Finish, skip the rest** / **Keep going** (stacked: neither wraps at 320 px).
  Finish, skip the rest marks every strength exercise with nothing logged Not today (the main lift through its block;
  partly logged ones stay) and finishes, with an Undo toast ("Strength finished · the rest not today") that restores
  the flags and clears `completedAt` if it is still the one it set. Plain Finish when marking would skip nothing; with
  nothing logged there is no marking finish (the question says "Nothing is logged yet — not lifting today? Skip
  Strength instead."). Finished, Strength is its head's lit check, the moved volume and any AMRAP beaten or new max in
  gold in its meta ("9,030 lb moved · AMRAP +2 reps"), and one quiet row, "✓ Strength complete · Reopen", in the room
  the Finish button and its line took — so nothing below moves, and the page doesn't scroll for it unless the dock
  covers the row (finished from the dock's pill). As the record (the day's next fold moment on, until a Reopen) the
  row takes only its own height: the next section follows at the section rhythm. The meta drops the plan's label when
  it is the page's title, and says "N sets" until something is moved.
- **Reset to plan, Discard session, Remove strength** (an extra session's) act on strength only: the day's notes and
  rehab stay (a document left with none of them is deleted). Their toast ("Reset to plan", "Session discarded",
  "Strength removed") offers an Undo that puts back only strength — its blocks, label, plan fields and `completedAt` —
  on the session as it is when tapped, and declines once strength was logged since. They are offered while nothing
  of strength is logged and it isn't finished, and act only if that is still so when tapped (the button is held in
  place while a field is typed in, so a set logged with the focus in the notes leaves it there, inert).
- **Swap the main lift** (equipment, timing, a holiday week): one session's main lift can be another lift while the
  day stays the day. From the main lift's header (**swap**, a word at every width, beside "skip" / "stop here"; under
  400 px these controls drop their icons, and the lift's name gives way — truncated with an ellipsis, its full name
  still in the set rows and read out whole — so even "Safety bar squat", swap and "stop here" keep one line at 320 px)
  a sheet, "Swap the main lift", offers — after "For this session only: Pull keeps its accessories, and the plan
  doesn't change." — the **planned lift back** once swapped ("Back to the planned lift · Deadlift in place of Back
  squat"), then **still to do this week**: the
  program's main lifts whose day came earlier in this cycle week without them (no session of the week did them with a
  set logged, not skipped — on Friday, Thursday's "Strict press · Thu" when Thursday was skipped or missed), the
  latest day first; then **this program's main lifts** (of the plan the session's program day reads, Monday first,
  each with its days: "Back squat · Wed", "Bench press · Mon, Thu"), then the **other lifts** a day could have as its
  main lift (max-tracked, not archived — the weekly layout's choice), by name. The lift the session holds isn't
  listed. Every row is a button that does something:
  - a lift **without a max** reads "Strict press · Thu · set max" ("…no max yet: set it first" to a screen reader):
    it opens that lift's max sheet, its button "Set max and swap"; saving a max there makes the swap at once, from
    that max (one flow, with the swap's Undo — the max stays: it is a max like any). Closing the max sheet without
    one goes back to the swap sheet, nothing changed;
  - at the foot, **"Another exercise"** ("Skip Deadlift and add one, with your own loads") is for a lift that tracks
    no max (a dumbbell or machine press): the main lift is skipped for today (the usual skip, Bring back to undo) and
    "Add exercise" opens, so the lift is done as an exercise of its own with hand-entered loads. Nothing new is
    stored.
  Picking a lift with a max swaps at once (`swapMainLift`, `src/shared/swap.ts`):
  - the main lift's sets are calculated exactly as the plan's would be (§6.2), from **the chosen lift's max** with this
    cycle week's scheme and deload and **this day's AMRAP setting** (`mainLiftBlock`, the function the plan's own
    main lift comes from). It is a new main-lift block (fresh ids; the old one goes, as on a recalculation), and
    `primaryMaxLb` is the chosen lift's max;
  - the day's **label, accessories, notes, week and deload stay** as they are. Under the lift's name a quiet line says
    "In place of Deadlift · this session only";
  - only while **no main-lift set is logged** (and the session isn't finished, the main lift isn't skipped): the
    control stays there, and the sheet says why in place of the list ("A set of Deadlift is logged. Logged sets are
    never thrown away to swap: unlog them first, or add the other lift as an exercise."). Nothing logged is ever
    discarded by a swap;
  - a toast offers **Undo** ("Back squat in place of Deadlift today"). It works on the session as it is when tapped
    (another device may have saved since) and puts back only what the swap changed — the main block, `primaryMaxLb`,
    `planSig` — while the main block is still the swapped one with nothing logged ("Can't undo: a set of Back squat is
    logged" otherwise). A swap that was the only change to an unsaved day leaves the plan's live draft again;
  - **"Back to the planned lift"** calculates the day's planned lift as the plan has it now, and the session follows
    the plan again (its plan signature too). "Reset to plan" rebuilds the whole of strength from the plan.
  - **Stored as nothing new.** A swap is read from the session itself: its main block holds another lift than the one
    its plan signature (`planSig`, written when the session was built from the plan) names — `mainLiftSwap` in
    `src/shared/session.ts`. No field marks it, because the data that tells is data every build already keeps and
    merges: a build that doesn't know swaps (an older cached app) reads and saves the session as an ordinary one — it
    shows the swapped lift with its sets, logs into it, applies its AMRAP to that lift's max (the max of the lift in
    the block), merges it per set, and its plan-changed check, which compares the unchanged signature, sees no plan
    change. (Only a change of the planned lift's max or of the day's plan flags it there, and that build's Recalculate
    — offered only while nothing is logged — goes back to the planned lift: nothing logged is ever lost.) A separate
    flag could come to disagree with the block (such a build rebuilds the block and would carry a stale flag along);
    the block itself can't.
    Sessions saved before signatures existed (or with none: seeded, imported, built before the lift had a max) are
    never read as swapped; old sessions parse, read and save exactly as before.
  - How it reads elsewhere: the **plan-changed check** (below) never takes a swap for a plan change and never rebuilds
    over it; **Recalculate** of a swapped session (a new max of the swapped lift, a change of the day's plan) keeps the
    swapped lift, and so does Restore of skipped main sets; the checklist's **lift** item is planned and done as usual
    (by the day, not by which lift); **PRs, maxes and insights** go by exercise, so the swapped lift's AMRAP is that
    lift's (§6.3); **pre-fill** of the next same program day takes the day's accessories from the swapped session as
    from any, and its main lift from the plan — the swap is one session's only; the weekly check-in, Progress,
    achievements and cycle completions count the session as the day's.
  - **Swapping between days** is offered, never stored: when a day's planned main lift was already done earlier in
    the same cycle week in place of another day's (a swapped session with a set of it logged, not skipped), and the
    day has no session of its own, Train shows one quiet line under the day's title: "Back squat was done Tue. **Do
    Deadlift today?**" (on a past day "…instead?") — the other day's planned lift, unless it was done this week too or
    has no max (`swapSuggestion`). Tapping it saves the day with that lift swapped in (with the same Undo). It is
    derived from the saved sessions on every read and goes once the day has a session — but not while a field has
    focus (a note typed on the unsaved day saves it): the line then stays as it was, the same words with nothing to
    tap (the sheet offers the same lift), and goes once no field has focus, so nothing under it moves while typing.
    A preview of the day shows only "Back squat was done Tue." (a preview never saves); the preview itself shows the
    plan. A day whose lift was displaced by a skip rather than a swap gets no line: its lift is listed first in the
    sheet, under "Still to do this week".
- **Add a main lift** (a lifting day whose plan has none — Friday's "Carries & pull"): with no main lift planned, the
  day shows "Main lift — None planned for Carries & pull. **Add one for this session**", which opens the same sheet as
  "Add a main lift" (the same rows, "Still to do this week" first; "Another exercise" adds one with your own loads).
  Only on a lifting day of a plan in force, in a cycle (the sets need its week), on an open session, never in a
  preview. Picking a lift adds its main-lift block first in the session (`swapMainLift` on a session without one):
  - its sets are calculated as a swap's — the lift's max, this cycle week's scheme and deload — and its AMRAP follows
    **the day's AMRAP switch**, the one rule for every main lift on that day: Friday's is off by default, so an added
    lift there has no AMRAP (and no progression or rep PR) unless Friday's switch is on; deload weeks never have one;
  - under its name "Added for this session"; its header has **swap** (to another lift: still an added one) and,
    while no set of it is logged, **remove** (in place of skip). Both the add
    and the remove offer Undo ("Strict press added for this session", "Strict press removed"), which puts back only
    the main lift, `primaryMaxLb` and `planSig` on the session as it is then, under the swap's rule (nothing of it
    logged, the main lift still the one it put there). An add that was the only change to an unsaved day leaves the
    live draft again;
  - **stored as nothing new**, read like a swap (`mainLiftAdded`, `src/shared/session.ts`): the session holds a main
    lift, the plan of its program day has none, and its plan signature names no lift. The plan decides, never a
    signature alone — seeded and imported sessions have none — and a session built when the day had a main lift (its
    signature names it) is a plan change, not an addition. Its signature stays the plan's (none; a session saved
    before signatures gets that one when a lift is added), so it is no plan change; a new max of the lift offers
    "Recalculate from new max", which keeps the added lift. Should the plan later give the day a main lift, the
    session reads as an ordinary plan change ("Plan changed — recalculate" while nothing is logged);
  - elsewhere it reads as the day's session: the checklist's **lift** item on Friday is planned and done as always
    (by finishing the day's session — an added lift neither adds an item nor changes how it closes); the weekly
    check-in, achievements and cycle completions count the session as Friday's; PRs, maxes and insights go by
    exercise, so its sets are that lift's; pre-fill of the next Friday carries Friday's accessories, never the added
    lift (one session's only).
- **Do this strength session today:** any upcoming day's plan (e.g. tomorrow's, for travel or a rest-day Sunday) can be done
  today: its main lift for that program day and week plus the accessories carried into it, under its own label, saved
  under today's date with `plannedFor` = the source day. Pre-fill, the plan-changed check and recalculation follow the
  source day (a Monday plan done on a Sunday is a Monday session for next Monday's pre-fill), and that day no longer
  shows as the next session. Once the moved session is completed the source day's plan counts as done: its checklist
  lift is ticked ("done Sun"), its streak day can close, the weekly check-in counts it, and the cycle it belongs to is
  credited (by `plannedFor`). The day holding the moved session expects that lift too, even on a rest day. The source
  day can still hold a session of its own.
- **Next session:** the next program day after today (looking 14 days ahead), with its label, main lift and week.
- **Plan changed:** a saved session nothing has been logged in yet is flagged when the program now prescribes something
  different for its main lift than when the session was built (lift, week, deload, reps, AMRAP flags, target weights —
  stored with the session as its plan signature), with a one-tap recalculation. For a session whose main lift was
  swapped, the planned lift's target weights don't count (its max says nothing about the swapped lift's, whose own
  max change is "Recalculate from new max"): only the day's lift, week, deload, reps and AMRAP flags do. The athlete's
  own edits to targets never read as a plan change. (Sessions saved before signatures existed compare their sets with a
  fresh plan instead; added back-off sets are ignored.)
- **Progression hint:** when every logged set of a weighted accessory's last (non-skipped, non-deload) performance with a
  load met that session's target — reps, seconds or meters — with a load, the next session suggests that load + **5 lb**
  (editable; 0 turns hints off): "All reps / Full duration / Full distance at 50 lb on Nov 2 → +5 lb". When a set fell
  short of its target, the hint says **hold** at the same load ("Missed reps at 50 lb on Nov 2 — hold", "Short on
  duration …", "Short on distance …"). A performance logged without any load (while the exercise was unweighted) is
  passed over for the one before it; one where only some sets had a load gives no hint. Unweighted exercises get no hint.
- Rest timer (targets editable: **180 s** after main-lift sets, **90 s** after accessories); plate calculator.
- **Stored** in the session document: each block has a `kind` — `primary` (the main lift), `accessory` or `rehab`
  (§6.8).
  - An accessory block's optional `section` is `"accessories"` or `"core"` (Strength's Accessories or Core). Absent =
    Accessories, as every session saved before Core existed; `"accessories"` is written when a block is moved out of
    Core, so pre-fill's rule for sessions from before Core (a block of core-category exercises only goes to Core) never
    files it there again. A rehab block carries `rehab`, the id of the rehab block it was logged for.
  - Pre-fill and moves between sections store blocks in page order — main lift, Accessories, Core, rehab — but readers
    group them by kind and section (a stable sort), so a document in another order (one an older build reordered, an
    exercise added at the end) still reads right.
  - The 30-block limit includes rehab blocks. The server refuses an unknown kind or section with a 400.
  - The session's optional `rehabCleared` lists rehab blocks (ids, at most 100) it holds nothing of on purpose: every
    exercise of one was removed from it. No live draft is shown for them (§6.8: set up, empty); an id goes once the
    session holds a block of it again, and the field when it is empty. Reset to plan and "Do this strength session today" keep
    it. Absent = none (every session saved before it existed). A build that doesn't know it may drop it: the draft
    comes back, nothing logged is lost.
  - Every Train reads Strength in its subsections and asks pre-fill for them (`{ core: true }`). The domain's default
    without it — Core read as plain accessories (stored order, superset letters, moves), pre-fill neither filing blocks
    under Core nor writing `section` — is what a build from before Core computes; it stays for the merge and the golden
    tests (§8).
  - Train's and Today's lift counts, Finish, Reset to plan and "Do this strength session today" are strength-only (main lift,
    Accessories, Core: `strengthCounts`, `isStrengthStarted`); rehab blocks are kept through Reset to plan, "Back to
    today's plan" and "Do this strength session today". A document of notes only (no block, not finished, not moved, not an
    extra session) holds no Strength.

### 6.6 Program screen

The program has its own screen, **Program** (`/program`), reached from Train's header (Train's tab stays active on
it) and from Settings' "Training program" row. Its back control returns to where it was opened from — a Train day or
Settings, and nothing else (`state.from`; without one, Train) — and is named after it ("Back to Train", "Back to
Settings"). The eyebrow is the program's name. Its sections, in order — every one edits the same settings document as
Settings, through the same save path:

- **Now** — where the program is today ("Cycle 1 · Week 1 of 5", the week's own name and "Deload week" when it is one,
  the week's dates and the cycle's last day; before the first cycle: when it starts), the **cycle start date** (snaps
  to that week's Monday), and two one-tap moves: **Delay a week** (start +7 days) and **Skip ahead a week** (−7 days;
  `shiftCycleStart`, on a Monday) — every week of every cycle moves with it. Each says what it would do, to this week
  and the next, before it is tapped (from `previewCycleShift`): "This week repeats Week 2; next Monday is Week 3 ·
  Push." / "This week becomes Week 3; next Monday is Week 4 · Push."; when the first cycle would start later, "Starts
  Mon Nov 9 instead of Nov 2: this week is before the program; next Monday is Week 1 · Push." (just "Starts … instead
  of …" when that is more than a week away); a deload week whose name doesn't say so is "Easy (deload)", a week of
  another cycle "Week 1 (cycle 2)"; a one-week program only changes its cycle count. The program name is edited here
  too.
  - **With more than one plan** (§6.4) the start date is the start of the plan today reads (in force; before the
    program the first plan's; in a pause the next plan's), and a move — either button or the date field — moves **that
    plan and every later plan** by the same amount, never an earlier plan's start. A move that would put the plan's
    start at or before the start of the plan before it is refused, and says why ("This cycle can't start before the
    plan before it, which began Mon Oct 5."): the button is switched off with that as its line; the date field leaves
    a warning toast and saves nothing. Delaying a plan in its first week leaves this week a pause (§6.4), and the line
    says so ("Starts Mon Dec 21 instead of Dec 14: this week is a pause before cycle 3; next Monday is Week 1 ·
    Push."); in the pause Now reads "Cycle 3 starts next Monday". A move is worked out on the settings as they are
    when it is tapped, so another device's change that arrived since stays. The previews are worked out on the moved
    plans, so they stay true.
  - **The next cycle.** In a cycle's last week Now shows the end-of-cycle note (§7) — and then no other button for it.
    Otherwise **Set up a new plan** sets one up at any time (same start rule, §6.4; its line says from when: "…from
    Mon Dec 14, when cycle 2 ends. Until then nothing changes." or "Applies from today, Mon Nov 30 — nothing's logged
    in cycle 2 yet."; not offered before the program starts, where the plan itself is edited). Once a new plan is set
    up, Now shows **"Next: a new plan from Mon Nov 30 · Review"** (Review opens the plan sections on it), its name
    ("Next cycle's name"; the plan in force's is then "This cycle's name") and **Cancel the new plan** (with Undo; focus
    then goes to Set up a new plan). A new plan already in force with nothing saved under it shows "This cycle follows
    a new plan from Mon Nov 30." with the same Cancel.
  - A move of the start — by either button or the date field — leaves **one Undo toast** ("Program delayed a week",
    "Program moved ahead 2 weeks", "Program starts Mon Nov 9"). Moves made while it is on offer fold into it: its
    Undo goes back to the start before the first of them (a move back there leaves nothing to undo). A double-tap is
    one move (taps within 0.6 s). Undo is relative: it only puts the start back while it is still where the move put
    it; otherwise it says it can't be undone and changes nothing.
- **Weekly layout** (§6.4) — per weekday a **Lift** switch (is it a lifting day), the session's name, its main lift
  and an **AMRAP** switch. The stored program has no entry for a day that is off, so switching one off is made
  harmless another way: it leaves an Undo toast, and while the screen stays open switching it back on restores its
  name, main lift and AMRAP setting.
- **Targets & days** (§3, §6.4) — the steps target, Zone 2's default minutes, and the metcon and Zone 2 days (seven
  day toggles, Monday first — the same weekday picker as a rehab block's days: beside its label, at 320 px too, the
  rows' days lined up; where they don't fit, zoomed in, under it from the gutter).
- **Rehab** (§6.8) — the rehab blocks: the one in force, one scheduled after it, the earlier ones, a new one.
- **Cycle weeks** (§6.2; at least 1, at most 16; removing a week leaves an Undo; numbered 01, 02…, this week's number
  in lime — as Train marks only the section that is now — the others muted), **Rules** (working weight %,
  rounding, AMRAP last set, auto progression and lb per extra rep, deload accessory load, accessory increment, rest
  timers), **Rep-max table** (§6.2) and the **Exercise library** (§6.5).
- The Weekly layout, Targets & days and Cycle weeks edit **a plan**. While a next cycle is set up, **one switch**,
  **This cycle / Next cycle**, sits under Now, above those sections, with a line saying from or until when ("From Mon
  Nov 30. This cycle stays as it is."); nothing above it changes when it is tapped, so it stays under the finger. Each
  of the three sections' headings says which cycle it shows ("Weekly layout · Next cycle"; words, not a control). The
  switch (a segmented control, as Progress's views and a rehab block's "Each session starts from": one look, an edge in
  high contrast) is on **This cycle** — so a steps target or a metcon day changed mid-cycle applies now — unless Program was
  opened to review the next plan (setting one up, the note's or Now's Review). Editing the next cycle changes nothing
  before it starts: no plan-changed flag on this week's sessions, no change to this week's checklist. The Rules then
  say "Same for every cycle." (they, the rep-max table and the library are not part of a plan).

The jump list under Program's title names every section: Now, Layout, Targets, Rehab, Weeks, Rules, Rep-max, Library.

Settings keeps the preferences (nutrition, display, sync, data) and a **Training** section of three rows linking to
Program (the targets and training days are part of the plan): **Steps, Zone 2 & metcon** (to `/program#targets`),
**Rehab** (to `/program#rehab`) and **Training program** (to `/program`). Old links to the sections that moved (`/settings#program`,
`/settings#training`, `/settings#targets`, `/settings#schedule`) redirect to Program (`#training` → `#rules`, `#targets`
and `#schedule` → `#targets`).

**Undo of a settings change** (Program's, and Goals' pace / cleared goal / removed target) works on the settings as
they are when Undo is tapped — the toast outlives the screen, and another device may have saved meanwhile — and puts
back only its own fields; focus then returns to the control that was undone. On Goals, **Clear goal** sends focus to
the goal field that takes its place (Undo: back to Clear goal), and removing a strength target to the next target's
remove (the one before it for the last; **Add strength target** when none is left; Undo: back to its own remove).

Program, Settings, Goals and Progress share one header (`ScreenHeader`): an eyebrow row (with the back control where
there is one), the title in the same size and at the same height as Today's and Train's, an optional tagline.

### 6.7 The training day

Train shows a day as its **sections**, in a fixed order: **Metcon → Strength → Rehab** (one per rehab block, by
start) **→ Zone 2**. They are derived on every read (`daySections`, `src/shared/sections.ts`) from the plan in force
(§6.4), the rehab blocks (§6.8), the day log and the day's session; nothing of it is stored but the existing skip
flags (§6.5) and `metconSkipped` / `zone2Skipped` (§3). Read day sections only through `sections.ts`.

- **Which sections a day has.** One the plan has on the day (Metcon's and Zone 2's days, a lifting day, a rehab block
  planned that day), one the day holds (data wins: a metcon's notes or score, a Zone 2 duration or reading, a saved
  session holding strength, a rehab block of the session that is in force or has a logged set), or one added for the
  day (below). A machine alone doesn't hold Zone 2 (§3.5). A session holding only rehab — or only notes — holds no
  Strength (`holdsStrength`); before the first cycle, and in a pause (§6.4), a day's draft holds no strength. A day's
  own session holding strength beats a plan done early ("Log a session anyway"). An unplanned Metcon or Zone 2 the
  page has shown because of what was in it stays for the life of the page (view state), even if that is cleared;
  its own Remove takes it out.
- **Statuses**: To do, In progress (something logged or entered that isn't done — even with a Not today flag: data
  wins), Done, Not today, Not done (a past day), Planned (a preview), Not set up (rehab with no exercises yet: never
  "Not done", and left out of day complete). Metcon and Zone 2 are done when checked: on a past day one not checked
  shows Not done on the rail and its head, and isn't the day's current section, whatever was entered in it (its meta
  still summarizes it; the day line already says "Not done: Metcon"). Strength is done only when
  finished (`completedAt`: the one meaning it has is "strength finished"), or when its plan was finished on another day
  ("Done Sunday"). Rehab is done when every set of it not skipped is logged.
- **The day is complete** when every section is Done or Not today and at least one is Done (rehab not set up is
  left out). Derived, never stored; no part of the checklist, a streak or an achievement (§7). On today it is
  announced politely, one sweep of light runs along the rail and the title glows; with reduced motion there is no
  sweep. No modal, and nothing moves.
- **The page, top to bottom**: the date bar (‹ date ›, the program link; it is also the way back to today — no
  "← Today" chip); the title (the plan's label when Strength is planned on the day, else the weekday — an extra session
  too); the **day line**; the chips (the swap suggestion, "Planned for …" / Revert, "Plan done … · view", "Do this
  strength session today", the recalculation); the **rail**; the numbered sections; **Add to the day**; the notes.
- **The day line** is one line of fixed height, cut short, never wrapped. It says where the day is, never how far (the
  rail counts): today the section it is at ("Strength in progress", "Next: Metcon"), else what was Not today ("Rehab not
  today"); a past day what wasn't done ("Not done: Metcon, Zone 2"), or "Nothing logged"; DAY COMPLETE (lime) and
  "· Rehab not today"; "Rest day · nothing planned"; "Rest day · Zone 2 added" when only added sections are there;
  PREVIEW · "4 sections planned"; "Rehab · not set up yet" when that is all.
- **The rail** (two or more sections): one node per section, each a link to it (`#metcon`, `#strength`, `#rehab`,
  `#zone2`) that scrolls it in and focuses its heading; a folded Metcon or Zone 2 opens as it is tapped
  (view state). A rehab section's anchor is by its block, never its place: `#rehab` while it is the day's only one,
  else `#rehab-<block id>` (`#rehab-knee`, `#rehab-hip`). Either finds the block's section — Today's rehab rows link
  `#rehab-<block id>` — and a bare `#rehab` is the first. Arriving at `/train#zone2` (Today's rows link there, §3)
  does the same, in the app or loaded cold or reloaded: a URL with a hash lands on its section, never on a scroll
  position saved before (Back and Forward still return where each page was left), and a section that arrives a
  moment after the page (the day's data) is jumped to as it does — unless the page is put to use first. Node
  states: a lit check
  (done), a ring filling with the sets (in progress, "5/16"), an open ring (to do), hatched (Not today), a dash (Not
  done), a dashed ring (Planned); under each, the name and a short status — "Done Sun" for a plan done early, a done
  Zone 2's minutes, a preview's "14 sets" / "30 min", rehab's "Not set up". The words are the link's content ("Strength,
  in progress, 5 of 16 sets"; with two rehab blocks the block's name). The line between two nodes is lit when the first
  is settled and the second has begun. Reduced motion: fills and sweeps change at once.
- **Section heads**: a mono index ("01"; lime on the current section — the first in progress, else the first to do;
  numbering follows what is shown; a day of one section has no index and no glow), the name, one truncated meta line,
  and at the right the state — a count only where there is no progress hairline, a lit check when done, NOT TODAY /
  NOT DONE — then **Skip** (a quiet mono action, "0/9 · Skip") on today while nothing of it is logged. Once skipped the
  section shows one muted line (what it held) and **Bring back**. A past day has no Skip anywhere; a folded section
  and the one after it sit closer (2.25rem).
- **Metcon and Zone 2** sections are their editors (§3.5, §5), the one place they are edited: the check sits in the
  head's check column — decided as the finger lands, on the live day (§3) — and Zone 2's ticks with the plan's minutes
  when none are entered. The meta goes from the plan to the summary ("Fran · 4:12 · New best", "Rowing · 35 min ·
  320 kcal"; only the machine name truncates). A metcon logged without a benchmark is named by the first line of its
  notes in the folded summary only: open, the notes are in their field below and the head says "CrossFit" — said
  once. Not today writes `metconSkipped` / `zone2Skipped` through the day's
  save, with an Undo toast ("Metcon: not today · Undo") that sets only that field back, and only while it is still
  skipped; the muted line says the checklist item is still to do ("CrossFit · still on the list", to a screen
  reader "… still on the Close the day list"; a past day's "… · left on the list"; short enough to sit beside Bring
  back at 320 px), and Today's row says "Not today" (§3). They fold only when
  their day is opened, or by hand — never as the app comes back to the foreground. While the Metcon is written in, celebrations
  wait: while a field of it has focus, and for a short calm (about a second) after its last edit or a field of it is
  left — so a benchmark PR its score earned never pops over the field moved to next. Then they come, the section
  open or not ("Day closed" included): an open Metcon alone holds nothing. A preview shows their heads only.
- **Strength** is §6.5's: Main lift, Accessories and Core, Finish strength. **Rehab** is §6.8's.
- **Add to the day**, after the last section: one quiet chip for each section the day doesn't have, in the day's order —
  Metcon, Strength, Rehab (only while a block is in force), Zone 2 — replacing the old rest-day empty state. Metcon,
  Zone 2 and Rehab are added as **view state** (per device, for the life of the page) until something is logged in
  them: "Added for today" ("Added" on a past day) with **Remove**, which puts focus back on its chip; an added Rehab
  shows the block's live draft. Strength saves the extra session ("Extra session"), and its reset reads "Remove
  strength". Focus goes to the new section's heading. The chips' accessible description says "Logged like a planned
  section. It doesn't change the plan or the streak." (nothing is printed under them).
- **A past day** reads Not done / Not set up, offers no Skip; its Metcon and Zone 2 can still be ticked.
- **A preview** (a future day): Planned heads, no checks, nothing saved, no Add to the day, no notes. Strength and
  Rehab are drawn as the plan, one line per exercise ("Sandbag clean / 5 × 5 · 150 lb"; the main lift "170 × 6 · … ·
  140 × 12 AMRAP"; superset tags A1/A2) with the carry-over note; a rehab section's meta says where it starts from
  ("Knee rehab · Week 2 · from Wed's session").
- **A plan done early** (no session of the day's own holding strength): Strength is Done, "Push · Done Sunday", with
  "View Sunday" and "Log a session anyway" (a session of the day's own, titled by the weekday; its rehab stays).
- **Notes** come at the end whenever the day has a section or holds notes: cues for the next session ("Cues for next
  time — weights, form, setup…"), not how the day felt, which is Today's Journal.
- **Folding**: blocks of Strength and Rehab as in §6.5; Metcon and Zone 2 as above. One `data-fold-end` after the last
  section, so what follows moves as one. Finish strength, Reset and the dock's Finish stay in Strength.
- **Typing stays put** (§3) on Train too: while a field has focus, whether the rail is there, which chips Add to the
  day offers, whether the notes are there and whether a section or part shows as Not today (a skip or Bring back saved
  elsewhere) wait — this device's own taps show at once; the day line never changes height.

### 6.8 Rehab blocks

A rehab block is a protocol on its own timeline ("Knee rehab · 6 weeks · Mon/Wed/Fri"), independent of the strength
plans (§6.4): a pause, a new cycle or a moved start never moves it.

- **Stored** in the settings document as `settings.rehab.programs` (at most 100, ordered by start). Each has an `id`, a
  `name`, a `start` (any weekday), `weeks` (1–52), `days` (seven flags, index 0 = Sun, as the plans' schedules),
  `carry` (`last` | `weekday`: which earlier session a day's rehab starts from) and an optional `end` (its last day,
  inclusive: ended early). Absent = no rehab blocks: settings stored before it existed validate as they are.
- A block is **in force** on d when start ≤ d ≤ min(start + 7·weeks − 1, end), and **planned** on d when it is in force
  and `days` has d's weekday; its week on d is ⌊(d − start)/7⌋ + 1. A session's rehab blocks name the rehab block they
  were logged for (`rehab`, §6.5).
- Read and edit them only through `src/shared/rehab.ts`, never the fields.

**The timeline.** Blocks don't overlap: a block that would is refused, saying why ("Knee rehab runs until Dec 13: end
it or start this one after.", "Hip rehab starts Nov 30."). Edits that would leave a logged session outside the block
are refused too.

- **+ A week** moves the last day a week later (an early end stays early, a week later), and says what it will do
  first; refused against the next block ("Can't add a week: Hip rehab starts Nov 30.") or past 52 weeks.
- **End today**: the last day is today when rehab of it is logged today, else yesterday — so with nothing done its
  section leaves Train at once — and today's unlogged rehab blocks of it go from today's session. On its first day it
  is removed when nothing is logged under it, else ended the day before its start (in force on no day, so the sessions
  still name a block the settings hold); a block with nothing logged at all is removed. Focus then goes to the section's
  "New rehab block" when the card goes; when it stays (today is its last day), to its "+ A week" — or the card, when
  a week can't be added.
- **Cancel** (only while nothing is logged under it) removes the block, and today's unlogged rehab blocks of it.
- End today and Cancel work on the block as the settings hold it when tapped; their Undo puts back the block and, on
  today's session as it is then, only the rehab blocks they took.
- **A new block** starts on the first of its weekdays on or after today that no block holds (`nextRehabStart`): a day a
  block holds moves it to the day after that block ends, a day not among its weekdays to the next that is, and that day
  is checked again until neither moves it — the day after the one in force ends; after End today, the free days before
  the next block; never a day inside a block scheduled later (set up on Tue Oct 27 with Knee rehab from Wed Oct 28 to
  Dec 8: "Starts Wed Dec 9, the day after Knee rehab ends."). While the block in force is the one it follows, the hint
  adds where it could start if that one were ended today — the first of its weekdays then free: "— or today, if you end
  it first", "— or Fri Nov 6, if you end it today" (with rehab logged today, "tomorrow" only when tomorrow is one of
  its days); once it ends today, nothing is added. The start only avoids the blocks' days: a length that runs on into
  the next block is refused like any overlap.

**What a day's rehab starts from (the draft).** A day a block is planned on, whose session holds none of that block's
rehab (and hasn't cleared it, below), shows a **live draft** carried from an earlier session of the block
(`rehabTemplate`, `withRehabDraft`): with carry **last** (the default), the latest session with a logged set of it,
else the latest; with **weekday**, the same weekday first, then as last. It carries as accessories do — reps as
targets, loads as logged, an exercise skipped last time from its last real performance, targets reset on a measure
change — with no deload scaling and no progression hint (rehab progresses by its protocol). A first session starts
empty. The draft follows the sessions it comes from until an edit of its own saves it: other edits of the day (a
strength set, the notes) never save it. Undo of a draft's first edit returns it to a live draft. Removing the last
exercise of a block's rehab leaves it set up, empty: the session lists the block in `rehabCleared` (§6.5) and no draft
is shown for it, until "+ Exercise" or the Undo. An exercise added by hand pre-fills from its last rehab performance,
else its last accessory one, else 3 × the default.

**Outside the strength cycle.** Rehab never completes a session (`completedAt` means "strength finished"), never closes
the lift item, a streak day or a cycle, and has no AMRAP or PR. Rehab blocks are never copied into strength pre-fill, a
rehab-only session is never a strength template, and rehab performances feed neither added exercises nor hints of
strength. Lifetime volume sums every block, rehab included. The weekly check-in counts rehab sessions (§4.6); Today
shows a quiet row (§3).

**Rehab on Train** (§6.7): one numbered section per block in force or planned on the day — "Rehab", its meta "Knee
rehab · Week 2 of 6" (the name links to Program › Rehab) — with the count and hairline once something is logged, and
Skip (Not today, its toast "Rehab: not today · Undo") while nothing is. Its blocks work as accessories (§6.5): set rows,
supersets with "Log next round" starting the accessory rest, folds, "+ set"; no load hints and no load prompt. Its own
"+ Exercise" adds into it, and its Reorder ("Rehab order") moves only that block's blocks. Its remove reads "Remove
from this session". With no exercises it is **not set up**: a line saying so, "+ Exercise", and "Start from <earlier
block>'s last session" when an earlier block has a logged session. After Finish strength the rest pill still names the
next rehab set. A past day's added rehab says "Added".

**Program › Rehab** (§6.6), between Targets & days and Cycle weeks (in the jump list too):

- The block in force: its name (editable), where it is ("Week 2 of 6 · Oct 19 – Nov 29", "4 of 18 sessions logged"), a
  week rail, its **days**, its **length** (− / + and the day it ends; − at the current week says "Ends this week at the
  earliest — End today stops it now."), its **start**, and what each session starts from (**the last session** — on
  Tue/Thu/Fri "Thursday starts from Tuesday's session." — or **the same weekday**, "Tuesday starts from last
  Tuesday's session.": a one-line hint said with the block's own days); **+ A week** with what it would do, **End
  today**, and **Cancel it** while nothing is logged under it.
- A block scheduled after it shows as one row ("Hip rehab · from Mon Nov 30 · 4 wks · Tue/Thu ›") that opens into the
  same card on a tap (view state).
- **Earlier rehab blocks**, read-only: name, dates, sessions logged.
- **New rehab block** (with none at all: an empty state, "Set up a rehab block", that starts a knee protocol — named
  "Knee rehab", Mon / Wed / Fri, six weeks, from today; values in the form, every one the person's to change — and
  once there is a block, a new one starts with the latest one's days, length and carry, and no name — its field
  suggests one, "Hip rehab", as a placeholder): its form saves nothing until **Start it**. A start that is refused
  says why right under the field at fault, which it marks: the name when there is none, the start for a start inside
  another block, the length for a block that runs on into the next one, the days for none (anything else, under the
  buttons). The reason hangs there without taking room (the start keeps room for a two-line one), so nothing under it
  moves, and that field and its reason are brought on screen. Focus goes to the field only when it is a button (the
  first day; the length's −, while it can shorten it): for the name and the start it stays on Start it and the reason
  is announced — on iOS, focusing a text or date field opens the keyboard or the date wheel over the reason.
- Every change leaves an Undo (`components/settings/undo.ts`) that works on the settings as they are when it is tapped,
  puts back only that block's own field, and declines — saying why — when that field changed again since; consecutive
  changes of one field fold into one toast. Settings › Training links here ("Rehab").

## 7. Gamification & feedback

- **Close the day**: today's checklist (morning check-in — done by the weigh-in alone — nutrition, steps target,
  zone 2, metcon, lift as scheduled or moved — see "Do this strength session today"; a session whose main lift was swapped, or
  had one added (Friday's), closes its day's lift like any other) — closing every item extends the streak. The
  checklist is unchanged by the training day (§6.7): its Metcon and Zone 2 rows are links into Train (§3), and a
  Metcon or Zone 2 marked Not today stays open, so it doesn't close the day. Rehab is outside it: a rehab-only session
  neither plans nor completes the lift item, the rehab row under the checklist is no item, and rehab never keeps or
  breaks a streak. The training day being complete (§6.7) is no celebration and closes nothing.
  Every day's checklist is the one of the plan in force on that day (§6.4): its steps target, metcon and Zone 2 days,
  lifting days. A new cycle with other targets or days never changes whether an earlier day closed.
- Today's header places the day in the program in words (`cycleLabel`, `src/shared/program.ts`): "Week 2 of 5",
  "Deload week", and from the second cycle on "Cycle 2 · Week 2 of 5". It sits on a line of its own under what is left
  of the day ("6 left to close the day"), so the pair never runs past two lines; where the header's text column is
  narrow (a 320 px phone) each line drops its tail instead of wrapping: "6 left to close" over the short label
  ("Cycle 2 · Week 1", "Deload").
- Streaks, PR moments, cycle completions, calibration milestones, strength-target hits, goal weight. The Also today
  flags' days without (Progress › Fuel, §4.7) are a view, not one of these: no streak, celebration or achievement
  comes from them. A cycle
  completion is keyed by its number (`cycle-N`), and numbers continue across plans (§6.4), so adding, cancelling or
  starting a plan never re-celebrates or loses a completed cycle. Only a cycle that ran its full length completes ("5
  weeks banked.", "1 week banked."): one a later plan cut short isn't celebrated, and a session in a pause between
  plans is in no cycle.
- **The choice at the end of a cycle.** During a cycle's last seven days, Train's header area (today only) and
  Program › Now show a quiet note: "Cycle 1 ends Sun Nov 29. For cycle 2: **Keep this plan** · **Set up a new plan**".
  Today doesn't show it, and neither does the first week of a new plan that started with this cycle (a one-week
  cycle's first week is its last: the question was just answered). The two actions have these names everywhere: the
  note, "Cycle N complete" and Program › Now.
  - **Keep this plan** is what happens anyway if nothing is chosen: the plan continues. Tapping it only acknowledges:
    it files `repeat-cycle-N` with the seen achievements — a set that only grows and syncs by union — so the note goes
    for that cycle on every device and no merge can lose it or ask again. A toast says so ("Cycle 2 keeps this plan",
    with **Change** to Program › Now); focus goes to the screen's title under the note (Train's, or Now's heading),
    without scrolling.
  - **Set up a new plan** adds the next plan as a copy of the current one — from the note always on the Monday after
    the cycle (§6.4) — and goes to Program (Weekly layout, on Next cycle) to change it, with an Undo toast ("New plan
    set up from Mon Nov 30") that removes the new plan while it is still the copy that was made.
  - Once a new plan is set up, the note says so instead: "Next: a new plan from Mon Nov 30 · Review" (to Program, on
    the next cycle). Where the line has no room, "· Review" moves to the next line whole.
  - **"Cycle N complete"** offers the same two choices (instead of Continue), under "For cycle N+1:", with Keep this
    plan focused, when N is the cycle that ended most recently, today is in the new cycle's first week, nothing has
    been saved in it yet, Keep wasn't chosen and no new plan starts with it; a new plan set up from there starts on the
    new cycle's Monday (and can still be cancelled until something is saved under it). Escape or a tap outside still
    just continues.
- Each achievement is celebrated once. A max gain the screen already showed (applying an AMRAP bump) is filed as seen
  in the same step that saves it, so no full-screen celebration follows it — whether the save is confirmed at once or
  only after the device comes back online.
- Achievements older than three days are filed as seen without a celebration — except **cycle completions**, whose
  date moves with the program (the cycle start, the number of weeks): a cycle is only marked seen by a celebration
  that was shown and dismissed, and while a program change's Undo is on offer cycle completions are neither shown nor
  marked. So a cycle that was "complete" only until a shift was undone or reverted still gets its celebration when
  it really ends.
- Rule-based insights (protein adherence, sleep, recovery trend from HRV and resting HR — one insight at most, §3.3 —
  steps, rate-of-change safety). Today's Signals list warnings first, then notes, then good news (in that order within
  each). They sit directly under Today's header, above Fuel: the first one on its own, the rest behind a quiet
  "+N more" that opens them in place; with none, nothing is rendered. (Today only — not on a past day.)
- Tasteful motion: smooth fills, a satisfying check, a restrained glow for PRs. Haptics where available.
- Optional **high-contrast "outdoor" mode** (brighter secondary text, thicker chart lines) for gym glare.

## 8. Platform

- TypeScript; React + Vite (installable PWA) frontend; Hono API on Node; Drizzle ORM.
- Postgres (Heroku Postgres in production).
- One Docker image (API + static frontend), deployed to Heroku's container stack.
- Single-user password auth with a long-lived signed session cookie that renews while in use. Signing out signs
  every device out (and asks the browser to clear its cache); changing the password does too, and so does restoring an
  export — into any database, fresh or not (the signing key includes a per-database salt that a restore replaces).
  Failed sign-ins are limited per network (/24, /64); under a distributed attack unknown devices are slowed down while
  devices that have signed in before ("known devices") sign in as usual.
- Offline-first: every edit is stored on the device and replayed in order until the server confirms it. Creates carry
  an `Idempotency-Key`, so a retry after a lost response never duplicates a row (keys are kept 7 days). Settings shows
  when the device last synced, what is still unsynced, and "Sync now"; Today marks rows with unsynced edits and ticks
  "saved" when the server confirms one. The data set is never kept in the browser's HTTP cache; the app revalidates its
  own copy with an ETag (304 when nothing changed). Every write answers with the data set's version just before and after
  it — exactly, whatever else is writing at the same time — so a device whose copy was current stays current after its
  own edits (the next revalidation is a 304), and one that missed another write never mistakes it for current. After
  onboarding the app asks the browser for persistent storage so the offline copy isn't evicted.
- Day-log edits are patches of the fields they change (the Zone 2 machine and the Not today flags too, §3, §3.5):
  queued offline they merge field by field, and the server sets only the fields a patch names, so another device's edit
  of another field of the day survives.
- Exercise creates and the `weighted` flag (§6.5), with windows of different app versions sharing one queue: a weighted
  create is sent without the flag (absent = weighted, as servers before it accept), and the flag doesn't count toward a
  create's idempotency check, so one sent by an older window (which drops it) and retried by a newer one replays. When
  that saved an unweighted create as weighted, the next current window patches it back. Exercise edits are patches of
  the changed fields only: edits queued offline merge field by field (the later value of a field wins), and the server
  sets only the fields a patch names, so another device's edit of a different field survives. A patch the exercise
  locks refuse (§6.5: a program day's main lift, a lift with a strength target) is answered 409 with the reason and no
  document — not a version conflict, so it isn't merged or re-sent: it shows as a change not saved (Retry / Discard)
  with that reason. A measure change sends no workout: sessions follow it when read (§6.5). Migration 0006 turned the
  flag off once for existing exercises with no sign of a load (not main lifts or max-tracked, no max entry, strength
  target, program day or logged/planned load).
- **Exports are version 6** (v3: exercises carry `weighted`; v4: days carry resting HR, VO2 max and the four "Also
  today" flags; v5: days carry the Zone 2 machine kcal; v6: days carry `zone2Machine`, `zone2Skipped` and
  `metconSkipped`, and sessions and settings may hold Core, rehab blocks and `settings.rehab`). Older ones restore every
  exercise as weighted, the day fields they lack as null (not recorded) and the two Not today flags as false; a
  restore refuses a version newer than its own. Migration 0009 adds the v6 day fields as columns (`zone2_machine`
  varchar(40), null; the two flags boolean, not null, default false). Rolling back is in the README: past 0009 it is
  safe, but from the release that writes rehab on it is roll forward only.
- Edits the server would reject (limits a person can hit: too many sets, an overlong note…) are refused before they are
  queued; Settings → Sync lists the last 20 with why, until cleared. That includes text with a broken character — half
  of an emoji or of any other character beyond U+FFFF (ill-formed UTF-16, as left by cutting text mid-character). The
  database can't store one (a workout or settings document carrying it was a server error on every retry; a plain text
  field would have held "�" in its place), so the server refuses it in any text with a 400 naming the field, and the
  device says "The text has a broken character (half of an emoji) — delete it and save again." Nothing already saved
  can contain one, so every stored document and export still validates. One already queued by an earlier build isn't
  sent again: it shows as a change not saved (Retry / Discard) with that reason.
- A change the server itself keeps failing on — answered 8 times with a server error (5xx, from the app's own server),
  about a minute of retries — stops being retried on its own and shows as a change not saved (Retry / Discard), with
  "The server keeps failing on this change (error 500). Retry later, or discard it." The changes queued after it are
  then sent; a later edit of the same workout or settings takes its place (as it does for any change not saved), also
  when it was already queued behind it; Discard drops it. A day-log or exercise edit made while it is being retried
  makes it a new change (the count starts over). No answer at all (offline, a timeout), a 408/429, or an error page from
  something in between (a proxy, a gateway — no answer from the app) is retried for as long as it takes, as before.
  After an outage that outlasts the retries, Retry sends what was marked.
- **Version-checked saves.** Workouts and settings are saved as whole documents, each with a server revision. An edit
  carries the revision it was made on; when another device saved the document since, the server answers 409 with its
  copy and the edit is merged onto it and sent once more ("Merged changes from another device"):
  - workouts merge per set (by id; two sessions built separately on two devices are paired up main lift to main lift
    of the same lift, other blocks by their kind, rehab block and exercises, sets in order): a set logged or edited on
    this device wins — except that a set logged on either device beats an edit of the same unlogged set's targets on
    the other; sets and blocks only the other device has are kept; something one device removed stays removed unless
    the other changed it; the workout's own fields (notes, finish, skip) merge like settings;
  - sets in two measures are never mixed: when the two copies of an exercise disagree on its measure, the copy holding
    logged sets decides (its measure and sets; the other's are unlogged targets meant for another measure); with nothing
    logged on either, the measure this device changed (else the server's) with that copy's sets; with logged sets on
    both in different measures, the server's copy stands and this device's logged sets are kept apart, as a second
    entry of the exercise in their own measure right after it — never mixed in or dropped;
  - exercises are matched by the sets they hold (not their position), so splitting or joining a superset — or moving an
    exercise into another one — on one device while the other logs never duplicates an exercise or a set; a set added
    on both devices keeps both. An exercise that had no sets is matched by its lift across its part of the workout —
    strength (main lift, Accessories, Core) or rehab (the same block first, then anywhere in that part, in order) — so
    one moved, split out or skipped on one device while the other skips it, adds and logs a set on it, or moves it
    elsewhere is still one exercise; the same lift twice on purpose stays twice, and so does a lift in strength and in
    rehab;
  - a rehab block never pairs with a strength block, even holding the same exercises. Core or Accessories is not part
    of the pairing — an older build pre-fills the core couplet without `section`, Train with it, and the two
    copies of the day pair up — and `section` merges as a field of the block;
  - order (a superset's members, the workout's blocks) follows the device that reordered: this device's order when it
    changed it, else the server's — so a reorder on one device and logging on the other both survive. Something only one
    device added goes after what precedes it there — or, when it was last there, stays last;
  - a main lift swapped for the session (§6.5) is a new main block under the same plan signature: merged with the other
    device's edits elsewhere it stays swapped; against the planned lift logged on the other device meanwhile (two main
    lifts, both of the same plan) the one with logged sets is kept — the logged work, never the swap, wins. Main lifts
    built independently on each device (no common ancestor) pair up only when they are the same lift: a swap here
    and the other device's own draft of the day stay two main lifts for this rule, never one block holding both
    lifts. With nothing logged in either, this device's is kept (its swap stands, or its plain draft). A swapped lift
    with sets logged is never demoted by a stale device's Recalculate of the planned lift (an unlogged rebuild under
    a newer signature): the logged swap stays the main lift, now read as swapped from that newer plan. The kept main
    lift brings its own `primaryMaxLb` (the max it was calculated from);
  - a session queued offline with a plan signature naming a lift created offline gets the lift's real id in the
    signature too, once the server assigns it — it would otherwise read as swapped;
  - if the merge leaves two main lifts (a session rebuilt on one device), the one matching the session's plan is kept and
    the other's logged sets are folded onto it (same lift) or kept as an accessory block (different lift) — logged work
    is never dropped;
  - a merged workout is brought within the server's limits (30 sets, 6 per superset, 30 blocks): unlogged sets past 30
    are dropped; a superset over 6 (e.g. each device moved an exercise into a superset of 5) keeps 6 — those with logged
    sets first, then in order — and the rest move, with their sets, into a block of their own right after it (of the
    superset's kind, section and rehab block); past 30 blocks, blocks with nothing logged are dropped from the end,
    those overflow blocks first. Whatever unlogged work is dropped is named in the merge toast ("…; 2 unlogged
    exercises were left out (a workout holds at most 30 blocks)"); if logged work alone is over a limit, the edit is
    marked "not saved" with the reason;
  - the main-lift block holds the main lift alone: one holding more (an older build, a merge, an import) keeps its
    first exercise and the others move, with their sets, into an accessory block right after it — in every merge and
    on the server when a workout is saved or restored, so it is never stored (a save that leaves no room for that block
    is refused);
  - settings merge field by field: the fields this device changed, the server's for everything else; strength targets
    merge by id, the weekday schedules and program weeks element by element; for other lists both devices changed, this
    device's wins and the toast names it;
  - rehab blocks (§6.8) merge by id, and their days day by day; a document without them counts as having none, so
    blocks started on two devices both survive. The merged list is ordered by start. Two blocks newly in force on the
    same day (each device started one) are both kept — nothing logged for either is orphaned — and the merge reports a
    **rehab blocks** conflict; afterwards an edit of either is refused only when it adds shared days;
  - an older build (from before Core and rehab) keeps rehab blocks, `section` (when it copies a block whole) and
    `settings.rehab`. A block it rebuilds loses `section` and reads as Accessories, with no set lost. Its merge can
    pair a rehab block with an accessory block of the same exercises (two copies built without a common ancestor) and
    save them as one, so it may not write anything involving rehab (_Outdated builds_, below);
  - edits made while a conflicting save was in flight are re-merged onto the merged copy (never sent over it); every 409
    teaches the device the server's current copy and revision;
  - a save that went out and was never answered (the connection dropped, the request timed out, the app was closed
    mid-request) may be on the server: it is re-sent as it was, and later edits of that document queue behind it
    instead of replacing it. When the retry is answered 409 with that very document, that is its confirmation —
    nothing is merged and no toast is shown — and the edits behind it follow on its revision. So putting something back
    before the retry (an Undo, a set un-logged, a new workout deleted) is never read as "unchanged on this device" and
    lost to the device's own earlier save;
  - an edit queued behind such a save (or behind the save in flight) is based on what that save was based on — the
    screen it was made on shows that save's document — not on the device's copy of the server, which a revalidation
    may have refreshed with another device's change in the meantime. Its check therefore never passes over a change
    its screen didn't show: deleting the workout is refused when another device logged to it since ("…changed on
    another device, so it wasn't deleted"); a workout rebuilt after a delete that never arrived, or an edit behind a
    save that is then refused (4xx) and dropped, is merged with the other device's copy rather than saved over it; and
    deleting a draft whose save never arrived sends nothing, so a workout another device made that day isn't touched.
    The price: when the unanswered save did reach the server and its retry isn't recognised as this device's own — it
    is refused with a 4xx other than 409 (a proxy's 403…), the server stored the document in another shape than it was
    sent (a main-lift block normalized, a key it doesn't know dropped), or a window on an older build handles the retry
    — what is queued behind it meets this device's own save as if it were another device's: a delete is refused (the
    workout stays, with that notice, and has to be deleted again) and a rebuilt workout is merged with it (an exercise
    can show twice). Too much is kept there; nothing a screen never showed is deleted or overwritten;
  - known gap (in every version so far): a save that reached the server on an attempt whose answer was lost, and is
    then refused on its retry with a 4xx other than 409, is taken as not saved. An edit made on top of it is merged
    with the copy from before it, so what that edit put _back_ (an Undo, a set un-logged) is kept as the server has it
    — under a "Merged changes" toast — while what it changed otherwise is merged correctly;
  - a second conflict in a row keeps the merged copy and marks the edit "not saved" (Retry merges again); saves without
    a revision (older app versions) are accepted as before;
  - deleting a workout carries the revision too: when another device changed it since, the delete is refused and that
    device's copy is kept ("…changed on another device, so it wasn't deleted"); a create then delete that never reached
    the server sends nothing; a workout "new" on two devices at once is saved by the first, and the second merges onto it.
- **Outdated builds.** Every API call carries the app's build level (`x-strawvine-build-level`): a whole number in the
  source (`BUILD_LEVEL`), raised by hand when older clients become unsafe for some write — never the build id, which is
  any label and is stamped anew when old code is rebuilt. Builds from before it send none (level 0). A build below the
  server's minimum for rehab (`MIN_REHAB_BUILD_LEVEL`, default 1: the build that brought this rule; from 1 to the
  server's own level, else the release phase and the server refuse to start) may not write anything involving rehab:
  a workout save or delete is refused when the workout sent or the one stored holds a rehab block — checked before the
  revision, so such a build is never handed a stored rehab workout to merge, and again in the write itself, so one
  that another save creates meanwhile is neither overwritten nor deleted by it, nor handed to it as a conflict — and a
  settings save when it would change `settings.rehab` (drop, empty, alter, add or bring back a rehab block); one
  without the key is saved with the stored rehab blocks kept (after the revision check: a stale copy is a conflict
  first). The refusal is a 409 with `code: "upgrade-required"` and no document, which no build merges or re-sends on
  its own: it shows as a change not saved (Retry / Discard) with "This version of the app is out of date. Reopen the
  app to update; the change is kept."; Retry sends it once more. Everything else such a build writes is accepted as
  before. The change stays queued on the device: the first build of a higher level to open there puts it back in the
  queue once (per window and change) and sends it like any save, merged if the document changed since — strength
  only. The old build never showed rehab, so what its copy says of rehab gives way to what its base (the server's copy
  it was made from; the device's own copy when it has none) holds: a workout save gets the base's rehab blocks back,
  matched by id (rehab sets its merge folded into another block are taken out of that block); a delete of a workout
  whose base holds rehab becomes a save of the base with only its rehab blocks (as Discard keeps them); settings carry
  the base's `settings.rehab`. The version check and the merge then keep whatever the server changed since. One that
  can't be based on any copy stays not saved, Retry included. A change an earlier build queued and never sent (it was
  offline, or killed mid-send) is adopted by the build that opens after it: every change a build with levels queues
  carries its level, so one without is an earlier build's (the gate's own build left levels out). Rehab workouts are
  only ever written by builds with levels, so such a workout save carries no rehab change of its own: it goes out
  strength only (made so before anything shows it, when it carries its own base; else just before it is sent, on the
  device's copy — or, with no copy at all, it stays not saved). Its settings saves go as they are: the gate's build
  has Program › Rehab, so what one says of rehab is the owner's edit, and builds before the gate have no rehab UI;
  the version check and the merge keep what the server changed since. Anything else goes as it is. A later edit of
  the same document is queued behind such a change, never merged into it. So an outdated build never removes or
  alters rehab, not even re-sent. A build with this rule that is refused marks the change with its own level (it
  never re-sends it itself) and shows **Update the app** in the dock until the page reloads; it waits for the newest
  build's worker and reloads into it. The rule shipped one release before anything writes rehab workouts; never roll back past it, and
  unset or lower `MIN_REHAB_BUILD_LEVEL` before rolling back below its level.
- **Forget this device** signs only this device out — its session is revoked on the server too, so a copy of the cookie
  stops working — drops its known-device mark (it's treated like any unknown device at sign-in) and wipes everything the
  app stored on it, after sending what it can (it keeps going while changes get through, shows how many remain, and
  reports how many unsynced changes were discarded).
- Pure, unit-tested domain modules for all calculations.
