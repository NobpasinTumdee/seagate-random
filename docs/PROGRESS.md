# Progress

Every phase passes `npm run typecheck && npm run lint && npm test && npm run build`. Latest run: 12 test files, 133 tests passed.

## Phase 1 — Scaffold ✅
- [x] Vite + React 18 + TS strict (`noUncheckedIndexedAccess`), ESLint flat config
- [x] ESLint: `Math.random` banned in `src/core/draw/**` (verified with a probe file); alert/confirm/prompt banned
- [x] Folder structure, tokens.css, fonts bundled via @fontsource (no CDN), i18n skeleton, HashRouter
- [x] `.gitignore` covers `data/`, `*.real.json`, `employees*.json` (except `public/sample/`)
- [x] docs/SPEC.md, PROGRESS.md, DECISIONS.md

## Phase 2 — Core logic + tests ✅
- [x] rng (crypto + rejection sampling, SHA-256 pool hash, chi-square)
- [x] roster / exclusion parsers with an import report
- [x] eligibility (full policy matrix), prizePlan, roundEngine, revealPlan (property test on a 1,000-person roster), prizeLabel, export JSON/CSV, backup

## Phase 3 — Persistence ✅
- [x] idb schema, repositories, transactions, `storage.persist()`
- [x] drawService (commit-before-reveal, re-validation, mutex), Web Locks stage lock, resume detection
- [x] Tests with fake-indexeddb (concurrency, failed write, forfeit/redraw, cancel, ask, rehearsal, backup/restore)

## Phase 4 — Setup / Roster / Settings / History ✅
- [x] Import report, exclusions merge/replace, sample-data buttons
- [x] Roster filters and status badges; Settings with a custom reveal editor and backup/restore
- [x] History: timeline, filters, audit verify, decisions, forfeit → redraw, exports, print, typed-confirm clear

## Phase 5 — Stage logic ✅
- [x] State machine + synchronous ref, Host Bar (auto-hide, H), shortcuts
- [x] Single / batch (step + continuous), ask flow, forfeit & redraw, cancel round, summary, resume

## Phase 6 — Reveal engine ✅
- [x] Prize / charge / team wheel / level split-flap / job decrypt / GID digits / climax (reel+fake-out, grid, finalists, decode) / final
- [x] Evidence board, presets quick/standard/epic/custom, adaptive GID, grand final
- [x] AudioEngine (synth), particle background, confetti, effect quality levels

## Phase 7 — Polish ✅
- [x] i18n TH/EN (`en` is typed as `typeof th`, so missing keys fail typecheck); no hard-coded UI strings outside i18n
- [x] print.css, rehearsal mode, simulate page, FitText (fixed the centering bug when text overflows)
- [x] Checked at 2560×1295 and 1366×768 (the final card fits a long Thai prize name)
- [x] README (run, Netlify, origin caveat, JSON prep), netlify.toml
- [x] QA checklist below

## Round 2 of changes (user feedback) ✅
- [x] Custom preset usable: "use for" options in Settings, per-round preset in Prepare, top batch ranks follow custom
- [x] Custom order verified in the browser: Level → Team → Charge played in exactly that order
- [x] Team scene: HDD platter with data zones; the read/write head marks the result; a single team shows its name without spinning
- [x] Charge scene: choose 3-2-1 countdown, HDD data extraction (spin-up → seek/read hex dump → verify → found), or random
- [x] Fixed: splash could hang when audio could not resume; hex lines were invisible (opacity animation)
- [x] Tests added: custom order, disabled stages, single team, charge style, per-round preset snapshot

## Round 2: animation bug, navigation and pacing ✅
- [x] Racing idle screen: cause found, reproduced and fixed (`docs/BUGFIX-animation-speed.md`); needs a final look on the affected laptop
- [x] One shared frame loop, enforced by ESLint; `?debug=1` overlay; `?simulateHz=30..240`
- [x] Simulation page in the nav bar, host menu, History and Settings; no debug flag needed
- [x] Settings → Animation: speed, Auto / Space and hold per stage, with Preview; defaults for new rounds
- [x] Pacing by prize rank in the Prepare dialog: templates, per-rank badges, fill remaining, time estimate, validation
- [x] Rounds keep their own pacing through refreshes and settings changes; old settings, rounds and backups convert on load

## Phase 8 — Optional ⏸
- [ ] Presenter mode (`#/control` + `#/display`)
- [ ] PWA

---

## QA checklist (section 24): results

Legend: ✅ verified in the browser · 🧪 verified by an automated test · ⚠️ needs a manual check on the real machine

- ✅ Sample with 300 people: report shows 300/300/0/0/0. Error file shows 9 rows, 4 usable, 2 duplicates (one with a name mismatch), 3 invalid, 3 warnings, each with a reason per row
- ✅ Exclusions (5 in roster + 1 unknown) → simulation of 100,000 draws: excluded people drawn **0 times**, χ² ≈ 267–286 against a critical value of 362 (df 283)
- 🧪 Single + `exclude`: unique winners, eligible count drops by 1 each draw
- ✅ `ask`: the question appears after every single draw; "ให้สิทธิ์ต่อ" (keep eligibility) does not reduce the count; an unanswered question blocks the next draw (modal on load and on draw); the question returns after a refresh
- ✅ Batch of 10, equal prizes, step mode: no duplicates, rail and summary correct. 🧪 tiered and continuous logic
- ✅ Refresh mid-reveal (a real reload, not just a hash change) → Resume screen → same winner (GID matched the DB), no new draw. Space on the Resume screen does nothing
- 🧪 Refresh mid-batch → continues at the correct next slot (roundEngine.getNextRank / findResumeState)
- ✅ 10 rapid Space presses plus 10 key-repeat events → exactly **1** draw
- ✅ Forfeit → redraw: same round and rank, `replacesDrawId` set, both records kept, forfeited person removed from the pool
- 🧪 Cancel round → its winners become eligible again
- ✅ N (400) > eligible (290) → "พร้อม" is disabled with a clear message
- 🧪 Evidence board: candidate count matches every clue (property test, 1,000 people); ✅ visually counts down to 1
- ⚠️ Language is saved to localStorage (`luckydraw.lang`) but not yet checked by toggling and reloading; also give the EN text a final read-through
- ⚠️ Sound after the splash: mute and volume are wired up; needs a listen on the real speakers
- ✅ Second tab → view-only banner, cannot draw (fixed: a view-only tab no longer offers Resume or writes to the DB)
- 🧪 Rehearsal data never appears in real eligibility or history
- 🧪 CSV: UTF-8 BOM + `="012345"` keeps leading zeros; ⚠️ open it once in Excel to confirm
- ⚠️ Print the prize-receipt sheet (has a signature column): check the printout on paper
- 🧪 Backup → clear → restore gives identical data
- ✅ Export buttons are disabled when there are no exportable draws
- ✅ Long names, teams and prizes do not overflow (FitText); ⚠️ check smoothness in `low` quality on the real stage laptop
- ✅ `npm run typecheck && npm run lint && npm test && npm run build` all pass
- ✅ No `Math.random` call in `src/core/draw/` (only a comment), and ESLint rejects one
