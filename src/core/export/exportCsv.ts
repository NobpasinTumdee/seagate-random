import type { WinnerExportRow } from './exportJson';

export const CSV_BOM = '﻿';

export interface CsvHeaders {
  rank: string;
  prize: string;
  prizeEn: string;
  name: string;
  gid: string;
  team: string;
  job: string;
  level: string;
  mode: string;
  round: string;
  status: string;
  drawnAt: string;
}

/** RFC 4180 escaping: quote when the value contains comma, quote, CR or LF. */
export function csvEscape(value: string): string {
  if (/[",\r\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

/** Force Excel to keep the GID as text (preserves leading zeros). */
export function excelText(value: string): string {
  return `="${value.replace(/"/g, '""')}"`;
}

export function buildCsv(
  rows: readonly WinnerExportRow[],
  headers: CsvHeaders,
  format: { mode: (m: WinnerExportRow['mode']) => string; status: (s: WinnerExportRow['status']) => string; date: (iso: string) => string },
): string {
  const head = [headers.rank, headers.prize, headers.prizeEn, headers.name, headers.gid, headers.team, headers.job, headers.level, headers.mode, headers.round, headers.status, headers.drawnAt];
  const lines = [head.map(csvEscape).join(',')];
  for (const r of rows) {
    const cells = [
      String(r.rank),
      r.prizeLabelTh,
      r.prizeLabelEn,
      r.Employee,
      excelText(r.GID),
      r.Team,
      r.Job_Name,
      r.Level,
      format.mode(r.mode),
      r.roundTitle,
      format.status(r.status),
      format.date(r.drawnAt),
    ];
    lines.push(cells.map(csvEscape).join(','));
  }
  return CSV_BOM + lines.join('\r\n') + '\r\n';
}
