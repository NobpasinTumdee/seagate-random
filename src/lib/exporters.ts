import type { DrawRecord, DrawStatus, Round } from '../core/types';
import { buildWinnerRows, buildWinnersExport, type ExportScope } from '../core/export/exportJson';
import { buildCsv } from '../core/export/exportCsv';
import { stampedFileName } from '../core/format/datetime';
import { buildBackup } from '../core/export/backup';
import { dumpAll } from '../db/repo';
import type { DB } from '../db/schema';
import type { I18n } from '../i18n';
import { downloadText } from './download';

export interface ExportArgs {
  eventName: string;
  scope: ExportScope;
  draws: readonly DrawRecord[];
  rounds: readonly Round[];
  includeStatuses?: readonly DrawStatus[];
}

export function exportJson(a: ExportArgs): void {
  const now = new Date();
  const data = buildWinnersExport({ ...a, exportedAt: now });
  downloadText(stampedFileName('lucky-draw-winners', now, 'json'), JSON.stringify(data, null, 2));
}

export function exportCsv(a: ExportArgs, i18n: I18n): void {
  const { t } = i18n;
  const now = new Date();
  const rows = buildWinnerRows(a.draws, a.rounds, a.includeStatuses);
  const csv = buildCsv(
    rows,
    {
      rank: t('field.rank'),
      prize: t('field.prize'),
      prizeEn: t('field.prizeEn'),
      name: t('field.employee'),
      gid: t('field.gid'),
      team: t('field.team'),
      job: t('field.job'),
      level: t('field.level'),
      mode: t('field.mode'),
      round: t('field.round'),
      status: t('field.status'),
      drawnAt: t('field.time'),
    },
    {
      mode: (m) => t(m === 'single' ? 'csv.mode.single' : 'csv.mode.batch'),
      status: (s) => t(`history.status.${s}`),
      date: (iso) => i18n.date(iso, true),
    },
  );
  downloadText(stampedFileName('lucky-draw-winners', now, 'csv'), csv, 'text/csv');
}

export async function downloadBackup(db: DB): Promise<void> {
  const now = new Date();
  const b = buildBackup(await dumpAll(db), now);
  downloadText(stampedFileName('lucky-draw-backup', now, 'json'), JSON.stringify(b));
}
