import type { DrawRecord, DrawStatus, Prize, Round } from '../types';
import { prizeLabel, sumPrizes, type PrizeTotals } from '../format/prizeLabel';

export type ExportScope = 'event' | 'round' | 'filtered';

export interface WinnerExportRow {
  Team: string;
  GID: string;
  Employee: string;
  Job_Name: string;
  Level: string;
  prize: Prize;
  prizeLabelTh: string;
  prizeLabelEn: string;
  mode: Round['mode'];
  roundTitle: string;
  rank: number;
  status: DrawStatus;
  drawnAt: string;
  revealedAt?: string;
  statusReason?: string;
  replacesDrawId?: string;
  drawId: string;
  roundId: string;
  isRehearsal: boolean;
}

export interface WinnersExport {
  app: 'seagate-lucky-draw';
  exportedAt: string;
  event: string;
  scope: ExportScope;
  totalWinners: number;
  totals: PrizeTotals;
  winners: WinnerExportRow[];
}

export interface ExportInput {
  eventName: string;
  scope: ExportScope;
  draws: readonly DrawRecord[];
  rounds: readonly Round[];
  exportedAt: Date;
  includeStatuses?: readonly DrawStatus[];
}

/** Rows ordered by round creation, then reveal order within the round, then draw time. */
export function buildWinnerRows(draws: readonly DrawRecord[], rounds: readonly Round[], includeStatuses: readonly DrawStatus[] = ['confirmed']): WinnerExportRow[] {
  const roundById = new Map(rounds.map((r) => [r.id, r]));
  const roundOrder = new Map([...rounds].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((r, i) => [r.id, i]));
  const inc = new Set(includeStatuses);
  return draws
    .filter((d) => inc.has(d.status))
    .slice()
    .sort((a, b) => {
      const ra = roundOrder.get(a.roundId) ?? 0;
      const rb = roundOrder.get(b.roundId) ?? 0;
      if (ra !== rb) return ra - rb;
      return a.drawnAt.localeCompare(b.drawnAt);
    })
    .map((d) => {
      const r = roundById.get(d.roundId);
      return {
        Team: d.winner.Team,
        GID: d.winner.GID,
        Employee: d.winner.Employee,
        Job_Name: d.winner.Job_Name,
        Level: d.winner.Level,
        prize: d.prize,
        prizeLabelTh: prizeLabel(d.prize, 'th'),
        prizeLabelEn: prizeLabel(d.prize, 'en'),
        mode: r?.mode ?? 'single',
        roundTitle: r?.title ?? '',
        rank: d.rank,
        status: d.status,
        drawnAt: d.drawnAt,
        ...(d.revealedAt ? { revealedAt: d.revealedAt } : {}),
        ...(d.statusReason ? { statusReason: d.statusReason } : {}),
        ...(d.replacesDrawId ? { replacesDrawId: d.replacesDrawId } : {}),
        drawId: d.id,
        roundId: d.roundId,
        isRehearsal: d.isRehearsal,
      };
    });
}

export function buildWinnersExport(input: ExportInput): WinnersExport {
  const winners = buildWinnerRows(input.draws, input.rounds, input.includeStatuses);
  return {
    app: 'seagate-lucky-draw',
    exportedAt: input.exportedAt.toISOString(),
    event: input.eventName,
    scope: input.scope,
    totalWinners: winners.length,
    // Totals count only confirmed prizes (forfeited/voided prizes were not handed out).
    totals: sumPrizes(winners.filter((w) => w.status === 'confirmed').map((w) => w.prize)),
    winners,
  };
}
