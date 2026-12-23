# Bug: the idle screen animates far too fast on some laptops

## Root cause

**The app raced when the operating system asked for "reduced motion".** `src/styles/global.css` (old lines 183–190) contained:

```css
@media (prefers-reduced-motion: reduce) {
  * { animation-duration: 0.01ms !important; … }
}
```

That snippet is meant to make one-shot animations finish at once. The scrolling names were an **infinite** CSS animation of 22–46 s, so it restarted every 0.01 ms instead: every painted frame showed the names at a different place. All other looping effects (blink, glitch, light ring, heartbeat) were affected too.

**Why only some machines:** the browser reports reduced motion when Windows *Settings → Accessibility → Visual effects → Animation effects* is **off**. "Adjust for best performance", some company policies and remote-desktop sessions can switch it off as well. The same page on a laptop with animation effects on looked normal.

**Status: confirmed in code and reproduced in Chrome** with reduced motion emulated. Whether the affected laptop really has the setting off is still **to be checked on that laptop** (see the checklist: the debug overlay shows it).

## Every suspect

Line numbers refer to the code before the fix (commit `c40a40b`). Cause A = tied to the frame count, B = stacked loops, C = fixed pixels / DPR, D = reduced-motion rule (not in the original list of suspects).

| Where | Cause | Status | Finding and action |
|---|---|---|---|
| `src/styles/global.css:183` + `src/stage/stage.module.css:85` (name stream) | **D** | **Confirmed, reproduced** | Root cause above. Rule removed; the stream now uses the shared loop. |
| `src/stage/StageParts.tsx:26` name stream | A | **Ruled out** | It was a CSS animation, so time-based. 60 / 144 / 240 Hz gave the same speed (table below). |
| `src/stage/StageParts.tsx:26` name stream | C | Confirmed, minor | Speed was tied to font size: 26 % slower relative to the screen at 2560×1440, and a gap appeared at the bottom of tall screens. Now in screen heights per second. |
| `src/stage/scenes/ClueScenes.tsx` scrambled text (job, decode) via `randomGlyph()` | A | Confirmed in code, visual only | A new random letter on every rendered frame: flickered 2.4× faster at 144 Hz. Now depends on time (`scrambleGlyph`). |
| `src/fx/Background.tsx:109` particles, grid | A | Ruled out | Already used dt. Moved to the shared loop. |
| `src/fx/Background.tsx:50` particles | C | Confirmed in code, minor | Fixed px speeds and link distance. Now relative to screen height. DPR was already right (`setTransform`, capped at 2). |
| `src/fx/Background.tsx:115` visibility handler | B | Ruled out | Cancelled the old frame before starting a new one, and cleaned up on unmount. |
| `src/stage/useSceneClock.ts:36`, `src/stage/EvidenceBoard.tsx:19` | A, B | Ruled out | Time-based and cancelled on unmount. Moved to the shared loop. |
| `src/stage/StageParts.tsx:253` stage-call timer, `:320` continuous countdown | B | Ruled out | `setInterval` with cleanup, computed from timestamps. Moved to the shared loop. |
| React StrictMode double mount | B | Ruled out | Development only, and every effect cleaned up. |
| `src/fx/confetti.ts` (canvas-confetti) | A | Ruled out by reading the library | It skips frames that come sooner than ~15 ms, so it does not run faster on fast monitors. |
| `src/components/Print.tsx:23`, `Toast`, `stageLock`, `download`, audio timers | – | Not animations | One-shot timers. Print keeps its two-frame wait with a justified `eslint-disable`. |

## Measurements

Chrome, 1920×1080 unless noted, 200 fake names. "Speed" is the first column in screen heights per second.

| Case | Before | After (`?debug=1` overlay) |
|---|---|---|
| Native refresh rate (~274 Hz on the test machine) | 0.034 | 0.0340 |
| Simulated 60 Hz | 0.034 | same loop, covered by unit test |
| Simulated 144 Hz | 0.034 | 0.0340 |
| Simulated 240 Hz | 0.034 | 0.0340 |
| 1366×768 | 0.035 | 0.0340 |
| 1366×768 at 150 % scaling | 0.035 | 0.0340 |
| 2560×1440 | 0.026 | 0.0340 |
| **Reduced motion on** | **≈ 75,800** (nominal) | **0.0340** |
| Reduced motion on + simulated 144 Hz | not measured | 0.0340 |

- The "before" build had no overlay or simulator, so the same simulator was injected into it. Average movement over all columns was measured on screen (0.025 at every refresh rate); the first-column figures come from its real size and running animation duration.
- The brief expected the unfixed code to run faster at `simulateHz=144`. **It did not**; refresh rate was not the cause.
- 75,800 is the speed the CSS asked for. No screen can show it, so it appears as names jumping at random. In consecutive screenshots of the old build, names moved a steady 5 px normally, but −56, +26, −26, −4 px (best match) with reduced motion.

## What changed

- `src/fx/useFrameLoop.ts`: the only place allowed to call `requestAnimationFrame`; ESLint rejects it and `setInterval` elsewhere. Passes real elapsed seconds, pauses in a hidden tab and resumes without a jump.
- `src/fx/motion.ts`: pure, tested motion maths in screen heights.
- Reduced motion now only switches off the shaking effects. It never shortens a duration.
- `?debug=1` shows FPS, running loops, measured stream speed and **whether the OS asks for reduced motion**.
- `?simulateHz=30..240` replaces the browser's frame clock before the app starts, and shows a badge.

## How to check on the affected laptop

1. Open `…/?debug=1`, click to enter, and look at the box in the top-right corner.
2. The name speed should read about **0.034**, as on any other machine.
3. If "reduced motion" says **ON**, that confirms the cause on that laptop.

## QA checklist (round 2)

Checked in headless Chrome with fake data unless noted.

**Speed bug**
- [verified] Every suspect is listed with file, line and status.
- [verified, with a different result] Stream speed under `simulateHz=144` and `240` matches normal within 5 % after the fix. It also matched **before** the fix: refresh rate was not the cause. The before/after difference shows with reduced motion on.
- [verified] 10 minutes idle with 10 page switches: always 3 loops and 0.0340 screens/s.
- [verified by automated test] A hidden tab pauses all loops and resumes without a jump (simulated visibility change).
- [verified] Same relative speed at 1366×768 and 1920×1080.
- [verified] No `requestAnimationFrame` / `setInterval` outside `useFrameLoop.ts` and the simulator, except the print wait (justified `eslint-disable`).
- **[needs user check on affected laptop]** `?debug=1` shows the real refresh rate and about 0.034 screens/s; note whether it says reduced motion is ON.

**Simulation page**
- [verified] Has the nav bar; linked from the nav, History and Settings; `#/dev/simulate` redirects.
- [verified in code] Linked from the Stage host-bar menu, and disabled there during a reveal.

**Pacing**
- [verified] Preview at 0.5× takes twice as long and at 2× half as long; the riser sound's length follows (4.3 s → 8.4 s / 2.2 s). **[needs user check]** how it sounds on real speakers.
- [verified] Press Space stages wait, holding the key does not skip stages, Auto stages continue after their hold. A continuous batch pauses at a Space stage.
- [verified] 10 prizes with Graduated: rank 10 played by itself in 6.7 s; rank 1 waited 8 times. Rules for all ranks also covered by an automated test.
- [verified] Refresh in the middle of a reveal, after changing the settings: same winner, original pacing.
- [verified] Previews add no rounds or draws.

**Data and checks**
- [verified] Data made by the old build, including an unfinished reveal, is identical in every store after opening the new build, and resumes with the same winner and its old pacing.
- [verified by automated test] An old backup restores in full.
- [verified] New text exists in Thai and English (the types require both).
- [verified] typecheck, lint, 185 tests and build pass; `src/core/draw` is unchanged.
