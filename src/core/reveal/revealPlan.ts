// Builds the full reveal timeline from an already-committed winner.
// Pure: the plan only *presents* the result; it can never change who won.

import type { AdvanceMode, ChargeStyle, ClimaxId, CustomRevealConfig, Employee, RevealPresetId, StageKind, StageTiming } from '../types';
import { climaxStage, effectiveSpeed, getStageDurationMs, type StageVariant } from './timing';
import { fxInt, fxPick, fxShuffle, type FxRng } from './fxRng';

export interface Evidence {
  team: boolean;
  level: boolean;
  job: boolean;
  /** One entry per GID digit of the winner: true when revealed. */
  gid: boolean[];
}

export interface RevealConfig {
  preset: RevealPresetId;
  custom: CustomRevealConfig;
  /** Grand final variant (single mode and rank 1 of a batch). */
  grand: boolean;
  /** Charge scene look (default countdown). */
  chargeStyle?: ChargeStyle;
  /** Speed and advance per stage (default: speed 1, auto, no hold). */
  timing?: (stage: StageKind) => StageTiming;
}

interface StepBase {
  stage: StageKind;
  /** Length at speed 1; scenes are choreographed in this time. */
  baseMs: number;
  speed: number;
  /** Real length: baseMs / speed. */
  durationMs: number;
  advance: AdvanceMode;
  holdAfterMs: number;
  /** Evidence after this step. */
  evidence: Evidence;
  /** Number of candidates consistent with `evidence`. */
  candidates: number;
}

export interface TeamSegment {
  team: string;
  count: number;
}

export type ClimaxPlan =
  | { type: 'reel'; names: Employee[]; fakeOut: Employee | null }
  | { type: 'grid'; tiles: Employee[]; extra: number; waves: string[][] }
  | { type: 'finalists'; cards: Employee[]; decoyOrder: string[] }
  | { type: 'decode' };

export type RevealStep =
  | (StepBase & { kind: 'prize' })
  | (StepBase & { kind: 'charge'; short: boolean; style: 'countdown' | 'hdd' })
  | (StepBase & {
      kind: 'team';
      /** single: only one team left among candidates → show the name, no spin. */
      display: 'single' | 'wheel' | 'reel';
      /** Candidate counts per team before the reveal (segment size ∝ count). */
      segments: TeamSegment[];
      /** Where inside the winner's segment the wheel stops (0..1). */
      stopFraction: number;
      spins: number;
      reelTeams: string[];
    })
  | (StepBase & { kind: 'level'; options: string[] })
  | (StepBase & { kind: 'job' })
  | (StepBase & { kind: 'gid'; positions: number[] })
  | (StepBase & { kind: 'climax'; climax: ClimaxPlan; decoys: string[] })
  | (StepBase & { kind: 'final'; grand: boolean; revealPositions: number[] });

export type RevealStepKind = RevealStep['kind'];

export interface RevealPlan {
  winner: Employee;
  poolSize: number;
  steps: RevealStep[];
  totalMs: number;
}

export const CLIMAX_MIN: Record<ClimaxId, number> = { grid: 4, finalists: 3, reel: 2, decode: 1 };
export const CLIMAX_FALLBACK: readonly ClimaxId[] = ['grid', 'finalists', 'reel', 'decode'];
export const REEL_MAX = 60;
export const GRID_MAX = 120;
export const TEAM_WHEEL_MAX = 16;

/** Resolve a desired climax to the first one in the fallback chain that the candidate count supports. */
export function resolveClimax(desired: ClimaxId, candidates: number): ClimaxId {
  const start = CLIMAX_FALLBACK.indexOf(desired);
  for (let i = Math.max(0, start); i < CLIMAX_FALLBACK.length; i++) {
    const c = CLIMAX_FALLBACK[i]!;
    if (candidates >= CLIMAX_MIN[c]) return c;
  }
  return 'decode';
}

export function matchesEvidence(e: Employee, winner: Employee, ev: Evidence): boolean {
  if (ev.team && e.Team !== winner.Team) return false;
  if (ev.level && e.Level !== winner.Level) return false;
  if (ev.job && e.Job_Name !== winner.Job_Name) return false;
  if (ev.gid.some(Boolean)) {
    if (e.GID.length !== winner.GID.length) return false;
    for (let i = 0; i < ev.gid.length; i++) if (ev.gid[i] && e.GID[i] !== winner.GID[i]) return false;
  }
  return true;
}

export function filterCandidates(pool: readonly Employee[], winner: Employee, ev: Evidence): Employee[] {
  return pool.filter((e) => matchesEvidence(e, winner, ev));
}

/** Masked GID for display, e.g. "_ _ 3 _ _ 7". */
export function maskGid(gid: string, revealed: readonly boolean[]): string[] {
  return gid.split('').map((ch, i) => (revealed[i] ? ch : '_'));
}

function cloneEv(ev: Evidence): Evidence {
  return { team: ev.team, level: ev.level, job: ev.job, gid: ev.gid.slice() };
}

function sampleIncluding(rng: FxRng, arr: readonly Employee[], must: readonly Employee[], k: number): Employee[] {
  const mustSet = new Set(must.map((m) => m.GID));
  const others = fxShuffle(rng, arr.filter((e) => !mustSet.has(e.GID)));
  const take = others.slice(0, Math.max(0, k - must.length));
  return fxShuffle(rng, [...must, ...take]);
}

function splitChunks<T>(arr: readonly T[], k: number): T[][] {
  if (k <= 0 || arr.length === 0) return [];
  const out: T[][] = [];
  let idx = 0;
  for (let i = 0; i < k; i++) {
    const size = Math.ceil((arr.length - idx) / (k - i));
    if (size > 0) out.push(arr.slice(idx, idx + size));
    idx += size;
  }
  return out;
}

type MiddleItem = { kind: 'charge'; short: boolean } | { kind: 'team' } | { kind: 'level' } | { kind: 'job' } | { kind: 'gid'; positions: number[] };

function gidOrder(len: number, mode: 'ltr' | 'rtl' | 'random', rng: FxRng): number[] {
  const ltr = Array.from({ length: len }, (_, i) => i);
  if (mode === 'rtl') return ltr.reverse();
  if (mode === 'random') return fxShuffle(rng, ltr);
  return ltr;
}

function interleave(clues: MiddleItem[], gidChunks: number[][]): MiddleItem[] {
  const out: MiddleItem[] = [];
  const n = Math.max(clues.length, gidChunks.length);
  for (let i = 0; i < n; i++) {
    const g = gidChunks[i];
    if (g && g.length) out.push({ kind: 'gid', positions: g });
    const c = clues[i];
    if (c) out.push(c);
  }
  return out;
}

export function buildRevealPlan(winnerIn: Employee, poolIn: readonly Employee[], config: RevealConfig, fxRng: FxRng): RevealPlan {
  // Normalise the pool: unique GIDs, always containing the winner.
  const seen = new Set<string>();
  const pool: Employee[] = [];
  for (const e of poolIn) {
    if (seen.has(e.GID)) continue;
    seen.add(e.GID);
    pool.push(e.GID === winnerIn.GID ? winnerIn : e);
  }
  if (!seen.has(winnerIn.GID)) pool.push(winnerIn);
  const winner = winnerIn;
  const poolSize = pool.length;
  const L = winner.GID.length;
  // Rule 4: at least one GID digit is always kept for the final.
  const maxGidReveal = Math.max(0, L - 1);

  const timed = (stage: StageKind, variant: StageVariant = {}) => {
    const t = config.timing?.(stage) ?? { speed: 1, advance: 'auto' as const, holdAfterMs: 0 };
    const speed = effectiveSpeed(t.speed, config.preset, config.custom);
    return { stage, speed, baseMs: getStageDurationMs(stage, config.preset, 1, variant), durationMs: getStageDurationMs(stage, config.preset, speed, variant), advance: t.advance, holdAfterMs: t.holdAfterMs };
  };

  // ---- Decide the middle sequence per preset ----
  let middle: MiddleItem[];
  let desiredClimax: ClimaxId;
  let fakeOut = false;

  if (config.preset === 'quick') {
    middle = [{ kind: 'charge', short: true }];
    desiredClimax = 'reel';
  } else if (config.preset === 'standard') {
    const order = gidOrder(L, 'ltr', fxRng).slice(0, Math.min(maxGidReveal, Math.floor(L / 2)));
    middle = [{ kind: 'charge', short: false }, { kind: 'team' }, { kind: 'gid', positions: order }];
    desiredClimax = fxRng() < 0.5 ? 'reel' : 'decode';
  } else if (config.preset === 'epic') {
    const clues = fxShuffle<MiddleItem>(fxRng, [{ kind: 'team' }, { kind: 'level' }, { kind: 'job' }]);
    const mode = fxPick(fxRng, ['ltr', 'rtl', 'random'] as const);
    const digits = gidOrder(L, mode, fxRng).slice(0, maxGidReveal);
    const chunks = splitChunks(digits, Math.min(3, digits.length));
    middle = [{ kind: 'charge', short: false }, ...interleave(clues, chunks)];
    desiredClimax = fxPick(fxRng, ['reel', 'grid', 'finalists'] as const);
    fakeOut = true;
  } else {
    const c = config.custom;
    const enabled = c.stages.filter((s) => s.enabled).map((s) => s.id);
    const hasCharge = enabled.includes('charge');
    const hasGid = enabled.includes('gid');
    if (c.autoShuffle) {
      const clues = fxShuffle<MiddleItem>(
        fxRng,
        enabled.filter((s): s is 'team' | 'level' | 'job' => s === 'team' || s === 'level' || s === 'job').map((k) => ({ kind: k })),
      );
      let chunks: number[][] = [];
      if (hasGid) {
        const mode = fxPick(fxRng, ['ltr', 'rtl', 'random'] as const);
        const digits = gidOrder(L, mode, fxRng).slice(0, maxGidReveal);
        chunks = splitChunks(digits, Math.min(Math.max(1, clues.length), digits.length));
      }
      middle = [...(hasCharge ? [{ kind: 'charge', short: false } as MiddleItem] : []), ...interleave(clues, chunks)];
    } else {
      middle = enabled.map((id): MiddleItem => {
        if (id === 'charge') return { kind: 'charge', short: false };
        if (id === 'gid') return { kind: 'gid', positions: gidOrder(L, 'ltr', fxRng).slice(0, maxGidReveal) };
        return { kind: id };
      });
    }
    desiredClimax = c.climax === 'random' ? fxPick(fxRng, ['reel', 'grid', 'finalists'] as const) : c.climax;
    fakeOut = c.fakeOut;
  }

  // ---- Walk the sequence, applying evidence ----
  const ev: Evidence = { team: false, level: false, job: false, gid: Array.from({ length: L }, () => false) };
  let cands: Employee[] = pool.slice();
  const steps: RevealStep[] = [];
  const gidThreshold = Math.min(3, poolSize);
  let gidStopped = false;

  steps.push({ kind: 'prize', ...timed('prize'), evidence: cloneEv(ev), candidates: cands.length });

  for (const item of middle) {
    switch (item.kind) {
      case 'charge':
        {
          const cs = config.chargeStyle ?? 'countdown';
          const style = cs === 'random' ? (fxRng() < 0.5 ? 'countdown' : 'hdd') : cs;
          steps.push({ kind: 'charge', short: item.short, style, ...timed('charge', { countdown: style === 'countdown' }), evidence: cloneEv(ev), candidates: cands.length });
        }
        break;
      case 'team': {
        const counts = new Map<string, number>();
        for (const c of cands) counts.set(c.Team, (counts.get(c.Team) ?? 0) + 1);
        const segments = fxShuffle(fxRng, [...counts.entries()].map(([team, count]) => ({ team, count })));
        ev.team = true;
        cands = filterCandidates(cands, winner, ev);
        steps.push({
          kind: 'team',
          display: segments.length <= 1 ? 'single' : segments.length > TEAM_WHEEL_MAX ? 'reel' : 'wheel',
          segments,
          stopFraction: 0.2 + fxRng() * 0.6,
          spins: 4 + fxInt(fxRng, 3),
          reelTeams: segments.map((s) => s.team),
          ...timed('team', { singleTeam: segments.length <= 1 }),
          evidence: cloneEv(ev),
          candidates: cands.length,
        });
        break;
      }
      case 'level': {
        const levels = [...new Set(cands.map((c) => c.Level))];
        ev.level = true;
        cands = filterCandidates(cands, winner, ev);
        steps.push({ kind: 'level', options: levels, ...timed('level'), evidence: cloneEv(ev), candidates: cands.length });
        break;
      }
      case 'job':
        ev.job = true;
        cands = filterCandidates(cands, winner, ev);
        steps.push({ kind: 'job', ...timed('job'), evidence: cloneEv(ev), candidates: cands.length });
        break;
      case 'gid': {
        const applied: number[] = [];
        for (const pos of item.positions) {
          if (gidStopped || ev.gid[pos]) continue;
          const trial = cloneEv(ev);
          trial.gid[pos] = true;
          const next = filterCandidates(cands, winner, trial);
          // Adaptive GID: stop before the climax would lose its decoys.
          if (next.length < gidThreshold) {
            gidStopped = true;
            continue;
          }
          ev.gid[pos] = true;
          cands = next;
          applied.push(pos);
        }
        if (applied.length) {
          steps.push({
            kind: 'gid',
            positions: applied,
            ...timed('gid', { gidDigits: applied.length }),
            evidence: cloneEv(ev),
            candidates: cands.length,
          });
        }
        break;
      }
    }
  }

  // ---- Climax ----
  const climaxType = resolveClimax(desiredClimax, cands.length);
  const others = cands.filter((c) => c.GID !== winner.GID);
  let climax: ClimaxPlan;
  let climaxVariant: StageVariant = {};
  let decoys: string[] = [];
  if (climaxType === 'reel') {
    const fake = fakeOut && others.length > 0 ? fxPick(fxRng, others) : null;
    const names = sampleIncluding(fxRng, cands, fake ? [winner, fake] : [winner], REEL_MAX);
    climax = { type: 'reel', names, fakeOut: fake };
    decoys = names.filter((n) => n.GID !== winner.GID).map((n) => n.GID);
    climaxVariant = { fakeOut: fake !== null };
  } else if (climaxType === 'grid') {
    const tiles = sampleIncluding(fxRng, cands, [winner], GRID_MAX);
    const losers = fxShuffle(
      fxRng,
      tiles.filter((t) => t.GID !== winner.GID).map((t) => t.GID),
    );
    const waveCount = Math.min(3 + fxInt(fxRng, 3), losers.length);
    const waves: string[][] = [];
    let remaining = losers.slice();
    for (let i = 0; i < waveCount; i++) {
      const left = waveCount - i - 1;
      const take = left === 0 ? remaining.length : Math.min(remaining.length - left, Math.max(1, Math.round(remaining.length * 0.55)));
      waves.push(remaining.slice(0, take));
      remaining = remaining.slice(take);
    }
    climax = { type: 'grid', tiles, extra: cands.length - tiles.length, waves };
    decoys = losers;
    climaxVariant = { gridWaves: waveCount };
  } else if (climaxType === 'finalists') {
    const two = fxShuffle(fxRng, others).slice(0, 2);
    climax = { type: 'finalists', cards: fxShuffle(fxRng, [winner, ...two]), decoyOrder: two.map((t) => t.GID) };
    decoys = two.map((t) => t.GID);
  } else {
    climax = { type: 'decode' };
  }
  steps.push({ kind: 'climax', climax, decoys, ...timed(climaxStage(climaxType), climaxVariant), evidence: cloneEv(ev), candidates: cands.length });

  // ---- Final ----
  const revealPositions = ev.gid.map((r, i) => (r ? -1 : i)).filter((i) => i >= 0);
  const finalEv: Evidence = { team: true, level: true, job: true, gid: ev.gid.map(() => true) };
  steps.push({
    kind: 'final',
    grand: config.grand,
    revealPositions,
    ...timed('final', { grand: config.grand }),
    evidence: finalEv,
    candidates: filterCandidates(pool, winner, finalEv).length,
  });

  return { winner, poolSize, steps, totalMs: steps.reduce((a, s) => a + s.durationMs, 0) };
}

/** Choose the preset for a slot: single → singlePreset; batch rank ≤ dramaticTopRanks → epic. */
export function presetForSlot(
  mode: 'single' | 'batch',
  rank: number,
  settings: { singlePreset: RevealPresetId; batchPreset: RevealPresetId; dramaticTopRanks: number },
): { preset: RevealPresetId; grand: boolean } {
  if (mode === 'single') return { preset: settings.singlePreset, grand: true };
  // Top ranks get the dramatic treatment: epic, or the custom preset when that is the batch preset.
  if (rank <= settings.dramaticTopRanks) return { preset: settings.batchPreset === 'custom' ? 'custom' : 'epic', grand: rank === 1 };
  return { preset: settings.batchPreset, grand: rank === 1 };
}
