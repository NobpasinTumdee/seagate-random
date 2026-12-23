# Decisions

Choices made where the spec was unclear. When unsure, I picked the option that is **safest for result correctness**.

## Data & persistence

1. **One DB, events as separate records.** "Start a new event" creates a new `LuckyEvent`; old events stay in History (selectable) and are never deleted unless the user clears that event explicitly.
2. **Rehearsal = child event** (`parentEventId`). It reads the parent's roster and exclusions (so you rehearse with the real list), but its draws and rounds live under its own `eventId`. Real eligibility and History therefore never see rehearsal draws. Settings are edited on the real event and synced to its rehearsal children.
3. **A round is created when the host presses "พร้อม"** in the Prepare dialog. A single draw is a round with 1 slot. `createRound` checks atomically that no other round is in progress and that slots ≤ eligible.
4. **Two-phase draw in `drawService`.** First a read-only snapshot, the RNG pick and the SHA-256 hash (crypto.subtle can't run inside an IDB transaction). Then a single read-write transaction re-reads everything and checks that the pool is *identical* (same GIDs, same rank free). If anything changed it aborts with `stale` and writes nothing. An in-memory per-DB mutex makes concurrent calls return `busy`.
5. **Commit-before-reveal.** The draw is written with status `revealing` and `await tx.done` must succeed before the stage receives the id. On DB error the stage shows an error and no animation.
6. **`confirmDraw` is idempotent** and is retried up to 4 times when the final scene appears. A `revealing` record is never redrawn. On load it shows the Resume screen (play the reveal again with the same seeded plan, or show the result now).
7. **Cancel round voids every draw of that round** (including forfeited ones), with the reason recorded. Records are never deleted individually.
8. **Export/print totals count `confirmed` draws only.** Forfeited and void draws can be included in exports via the toggles, but are never added to totals.
9. **Backup format** `{ schemaVersion: 1, exportedAt, stores: {...} }`. Restore validates every store before replacing anything, all in one transaction.

## Eligibility

10. **The repeat policy applies at draw time.** Each draw stores `eligibilityDecision` (`remove` / `keep` / `pending`) based on the current event policy. Changing the policy later asks whether to re-apply it to previous winners.
11. **`pending` (ask mode) is blocked from the pool** (the conservative choice) until answered. A pending decision blocks the next draw, except within the batch round currently in progress (the batch summary asks for all of them at the end).
12. **Within one round a person can never win twice**, whatever the policy.
13. **Forfeited winners are excluded from the pool.** The forfeit sets the decision to `remove`. A redraw reuses the same round and rank; `replacesDrawId` links back to the forfeited record. If the round was completed it is reopened.
14. **On resume, the pool used for the animation** is mapped from the stored `poolGids` through the current roster (missing GIDs are skipped). The winner always comes from the draw record itself.

## Reveal

15. **The reveal plan is a pure function seeded from the draw id** (mulberry32, visual only). A resumed reveal replays exactly the same scenes. `Math.random` is allowed for purely visual noise outside `src/core/draw/` (enforced by ESLint).
16. **Adaptive GID reveal** stops revealing digits once candidates would drop below `min(3, pool)`, and always keeps at least one digit for the final.
17. **Climax fallback chain** grid → finalists → reel → decode, depending on how many candidates remain.
18. **Everything about pacing comes from the round itself**: `round.pacing` and `round.settingsSnapshot` (stage timings, batch flow, delay). Only effect quality follows the current settings, so it can be lowered live on a slow machine. *(Changed in round 2: batch flow used to follow the current settings.)*
19. **In single ask mode, the corner question appears after the final animation finishes**, so the big reveal moment is never covered.

## UI / environment

20. **The stage lock uses Web Locks**, with a BroadcastChannel fallback. A view-only tab never resumes reveals or answers decisions (it never writes). When the owner tab closes, the viewer is promoted and then picks up an unfinished reveal.
21. **`?debug=1` is accepted before or after the hash** (`/?debug=1#/` or `#/?debug=1`) and stays on until the page is reloaded without it. It only shows the debug overlay (see 30).
22. **Sounds are synthesized with Web Audio** (no external files needed). Optional file overrides come from `public/sounds/manifest.json`.
23. **Phase 8 (presenter mode, PWA) was not implemented.** It is optional, and the core flow was prioritized and verified first.

## Changes after the first QA pass

24. **Choosing the reveal preset.** The custom preset is used only by a mode whose preset is set to "กำหนดเอง" (custom). The custom-preset section in Settings now has "ใช้ preset นี้กับ" (use for single / batch) checkboxes, and the Prepare dialog has "ฉากลุ้นรอบนี้" (this round's reveal), which overrides the preset for that round only. It is stored in `round.settingsSnapshot`, so a resumed reveal uses the same preset.
25. **Auto-shuffle disables manual order.** While "สลับลำดับคำใบ้อัตโนมัติ" is on, the arrow buttons are disabled and a hint is shown, because a shuffle overrides any order you set.
26. *(Replaced by pacing rules, see 34.)* **Dramatic batch ranks use custom too.** When the batch preset is custom, the top (dramatic) ranks use the custom preset instead of epic.
27. **One team left → no spin.** When only one team remains among the candidates, the team step shows the name directly (`display: 'single'`, 3.2 s).
28. **Charge-scene style** (`settings.chargeStyle`: hdd / countdown / random, default hdd). It is visual only; when set to random, the style is chosen by the fx RNG seeded from the draw id. Older round snapshots without this field fall back to countdown.
29. **Audio unlock never blocks the start.** `ctx.resume()` is capped at 400 ms, then retried on the next real key or pointer gesture.

## Round 2: animation bug, navigation and pacing

30. **Why the simulation page seemed to have no nav bar.** The route was already inside the shared layout. The real cause was the `?debug=1` gate: without the flag the nav link was hidden and the page showed only a "needs ?debug=1" message, so there was no way to reach it from the app. The gate is gone; the page is `#/simulate`, and `#/dev/simulate` redirects to it.
31. **The racing idle screen came from the reduced-motion CSS rule**, not from the refresh rate. See `docs/BUGFIX-animation-speed.md`. Reduced motion now switches off only the shaking effects, so the show looks the same on every laptop.
32. **Name-stream speed stays at the speed it had on a normal laptop** (0.034 screen heights per second for the fastest column). The brief gave 0.12 as an example; that is 3.5× faster than the look nobody complained about. Change `STREAM_SPEED` in `src/fx/motion.ts` to adjust it.
33. **Hiding the tab pauses the reveal and the continuous countdown**, and they continue where they stopped. Before, the countdown could draw the next winner while nobody was looking. The stage-call timer still follows the real clock.
34. **Old settings convert to rules that play exactly as before.** Where the brief's formula and the old behaviour differ, the old behaviour wins: with batch preset "custom", the top ranks also stay custom (see 26). The old fields stay in the stored data, are no longer editable, and are ignored once the new ones exist.
35. **No IndexedDB version bump.** The new fields are filled in when data is loaded (`normalizeSettings`, `normalizeRound`), so nothing stored is rewritten and old backups restore unchanged.
36. **Pacing can never stop a draw.** The Prepare dialog blocks incomplete or overlapping rules, but `createRound` also repairs them (`ensurePacing`: first matching rule wins, gaps play quick), because pacing is only presentation.
37. **New events start with the Graduated template**, so rank 1 waits for Space at every stage. Existing events keep their converted settings.
38. **One table of durations** (`src/core/reveal/timing.ts`). Stages whose content varies (number of GID digits, grid waves, fake-out, one team left, countdown instead of disk, grand final) add a fixed amount from the same file. Scenes are written for speed 1 and their clock runs at the stage speed, so picture, text and tick sounds cannot drift apart. CSS animations inside a scene get the same playback rate.
39. **The custom preset keeps its own speed slider**, multiplied on top of stage and rank speed; the result is limited to 0.25–4×.
40. **Preview plays one stage and ends**, following that stage's Auto / Space / hold setting. It uses the plain variant of each stage, so its length matches the time shown in the table (GID can differ with the number of digits). It has no access to the database. A roster too small for a stage is replaced by made-up people.
41. **The Space hint is in the top-right corner**, because the prize rail covers the bottom.
42. **"Draw again, same prize" reuses the pacing** of the round just played.
