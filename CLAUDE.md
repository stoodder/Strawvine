# Strawvine — notes for Claude

- Product spec: `docs/SPEC.md` (source of truth for formulas and behaviour). The athlete's program is *example data*:
  every training rule must stay configurable via `Settings`, never hard-coded.
- Domain logic is pure and lives in `src/shared` (tested with vitest). UI and API must not reimplement formulas.
- Nothing derived is persisted; everything is recomputed from raw day logs / sessions / max entries.
- Today's calorie targets come from data through *yesterday* (`targetsFor`).
- Units are lb; 3500 kcal/lb default.
- Design language: dark only, graphite + one lime accent (`--color-accent`), gold reserved for PRs/goals, teal
  (`--color-glow`) for linked exercises (supersets) only, hierarchy through type and spacing rather than borders (a long
  tap list may take `hairline-rows`, never a `divide-white/…`). Small information text is `text-caption` (raised in high
  contrast), not `text-[0.6875rem]`. Mobile-first, ≥16px side gutters.
- Checks before committing: `npm run typecheck && npm run check:style && npm test && npm run build`.
  `npm test` runs two vitest projects: `node` (`*.test.ts`) and `web` (jsdom + Testing Library, `src/web/**/*.test.tsx`).
  `npm run e2e` (Playwright, `e2e/`) builds, starts the server on a fresh `E2E_DATABASE_URL` (default
  `postgres://postgres@localhost:5432/strawvine_e2e`, dropped/recreated) and runs the suite; CI runs all of this
  (`.github/workflows/ci.yml`).
- `check:style` fails on `text-faint` for information (mark decoration with a `// decor` comment) and on px font sizes
  (`text-[11px]` → rem); existing violations are ratcheted in `scripts/check-style-baseline.json`
  (`node scripts/check-style.mjs --update-baseline` after fixing some).
- Transient bottom UI (toasts, sync pill, rest timer) renders into the dock: `<DockItem id priority>` from
  `components/Dock.tsx`, never its own `fixed bottom-…` layer. Inline renames use `components/InlineText.tsx`.
- html's `scroll-padding-bottom` (`--dock-clearance`) comes only from `dockClearance` in `components/Dock.tsx`: made of
  heights (nav + dock + gaps) and, with an on-screen keyboard up, the visual viewport's offsets — never rects
  (`innerHeight - rect.top` is suspected of going wrong with iOS's keyboard up). No keyboard: the full clearance
  (WCAG 2.4.11). Keyboard up: 16px above its edge plus only what of the nav and dock sits above it (usually none: it
  covers them), at most half of what is visible — else the caret reveal of a keystroke can scroll the field off the
  screen (e2e/40). The layout viewport's height is `clientHeight`, not `innerHeight` (which pinch zoom shrinks on iOS).
- Screens that aren't a day take their header from `components/ScreenHeader.tsx` (one h1 size and top rhythm).
- An Undo of a settings change goes through `components/settings/undo.ts`: a toast outlives its screen, so Undo patches
  the settings as they are when it is tapped (`liveSettings`), only its own fields — never a remembered document.
- `limits.minCalories` (the floor under the daily target, SPEC §4.4) is optional in stored settings: read it through
  `minCalories()` in `src/shared/defaults.ts`, never directly.
- Plans over time (SPEC §6.4): read a date's plan through `src/shared/program.ts` — `cyclePosition`, `planAt` /
  `planInForce`, `scheduledProgramDay`, `programDayFor`, and `planTargets` for the steps / Zone 2 targets and the
  metcon / Zone 2 days — never `program.days`, `program.weeks`, `cycleStartDate`, `settings.targets` or
  `settings.schedule` directly. Edit plans through `src/shared/plans.ts` (`editPlan`, `startNewCycle`, …) and move
  starts through `program.ts` (`movePlanStart`, …), never by writing `start` / `end` / `cycleStartDate` by hand: an
  earlier plan's `end` is what keeps a delayed plan's gap a pause instead of a phantom cycle.
- Train: which finished exercises show folded is view state (`components/train/folds.ts`), never saved; nothing folds or
  moves while the page is in use, and no tap is ever intercepted. What finishing strength takes off the page waits for
  the same fold moment (`strength:finished`).
- The training day (SPEC §6.7–6.8): read day sections (their presence, status, day complete) only through
  `src/shared/sections.ts` and rehab blocks only through `src/shared/rehab.ts`, never `settings.rehab`. `completedAt`
  means "strength finished" — rehab never completes a session. Rehab is outside the checklist and the streak (and so
  is "day complete"). Skips are the existing per-exercise `skipped` flags plus the day's `metconSkipped` /
  `zone2Skipped`; nothing else is stored for a section. A day's rehab is a live draft, never saved until an edit of
  its own (other edits of the day leave it out); removing its last exercise records `rehabCleared`, not an empty draft.
- Metcon and Zone 2 are edited on Train only; Today's rows link there (`/train#metcon`). Don't add an editor or a
  check for them back to Today.
- Outdated builds: every `/api` request carries `BUILD_LEVEL` (`src/shared/buildLevel.ts`): `send` in `lib/api.ts`
  adds it, and a `fetch` of `/api` outside it (the `/api/auth/me` probes) sets `BUILD_LEVEL_HEADER` itself. Raise it,
  with its minimum (`MIN_REHAB_BUILD_LEVEL` or a new one), in the change that makes older clients unsafe for some write.
- The field being typed in stays put (e2e/40): a keystroke never changes the page's height except by the field's own
  growth (`fitToContent` in `components/TextArea.tsx` measures inside a wrapper that keeps its height) and never
  re-wraps its row (no `flex-wrap` around a field that sizes to its content), and what a saved value changes must not
  move a field the person may be moving to. Inside an editor: put what appears (a chip, a note line) under every
  field, or hang it without taking room (the range hint of `NumberInput`). Around the editors on Today: what would
  change the page's *height* waits while a field has focus (`useTyping` / `useHeldWhile` in
  `components/useHeldWhileTyping.ts`) — hold whether a line or block is there, never what an existing line says (no
  "not done" beside a value that makes it done); view state only, saves are never delayed for it, and nothing writes
  scroll to compensate.
- `NumberInput` commits a typed number when the app is hidden or the field is removed while focused (once; only a
  readable in-range number that differs from the saved one). So an `onCommit` inside a sheet whose own button saves
  must only set the sheet's draft.
- Schema change: edit `src/server/db/schema.ts`, run `npm run db:generate`, commit the migration.
