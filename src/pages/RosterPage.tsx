import { useMemo, useState } from 'react';
import { useT } from '../i18n';
import { useAppData } from '../state/AppData';
import { rosterStatusMap, type RosterStatus } from '../core/draw/eligibility';
import { countByTeam } from '../core/import/rosterParser';
import { compareGid } from '../core/types';
import { toggleExclusion } from '../db/repo';
import { Button } from '../components/Button';
import { Pager } from '../components/Pager';
import s from './pages.module.css';

const PAGE = 100;
const BADGE: Record<RosterStatus, string> = { eligible: 'badge-green', excluded: 'badge-muted', won: 'badge-gold', forfeited: 'badge-red' };

export function RosterPage() {
  const { t } = useT();
  const { db, ctx, data, refresh, lock } = useAppData();
  const [q, setQ] = useState('');
  const [team, setTeam] = useState('');
  const [level, setLevel] = useState('');
  const [status, setStatus] = useState<RosterStatus | ''>('');
  const [page, setPage] = useState(1);

  const exclSet = useMemo(() => new Set(data.exclusions), [data.exclusions]);
  const statusMap = useMemo(() => rosterStatusMap(data.roster, exclSet, data.draws, ctx.event.settings), [data.roster, exclSet, data.draws, ctx.event.settings]);
  const teams = useMemo(() => countByTeam(data.roster), [data.roster]);
  const levels = useMemo(() => [...new Set(data.roster.map((e) => e.Level))].sort(), [data.roster]);
  const eligibleCount = useMemo(() => [...statusMap.values()].filter((v) => v.eligible).length, [statusMap]);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return data.roster
      .filter((e) => {
        if (team && e.Team !== team) return false;
        if (level && e.Level !== level) return false;
        if (status && statusMap.get(e.GID)?.status !== status) return false;
        if (needle) {
          const hay = `${e.Employee} ${e.GID} ${e.Team} ${e.Job_Name}`.toLowerCase();
          if (!hay.includes(needle)) return false;
        }
        return true;
      })
      .sort((a, b) => compareGid(a.GID, b.GID));
  }, [data.roster, q, team, level, status, statusMap]);

  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const cur = Math.min(page, pages);

  if (data.roster.length === 0) {
    return (
      <>
        <h1 className={s.h1}>{t('roster.title')}</h1>
        <div className="panel muted">{t('roster.empty')}</div>
      </>
    );
  }

  return (
    <>
      <div className="row">
        <h1 className={s.h1}>{t('roster.title')}</h1>
        <span className="badge badge-green">{t('roster.eligibleCount', { count: eligibleCount })}</span>
        <span className="spacer" />
        <span className="muted">{t('roster.count', { shown: rows.length, total: data.roster.length })}</span>
      </div>
      <div className="panel">
        <div className="muted" style={{ marginBottom: 8 }}>
          {t('roster.teams')}
        </div>
        <div className={s.teamChips}>
          {teams.map((tc) => (
            <span key={tc.team} className={s.chip} style={{ cursor: 'pointer' }} onClick={() => setTeam(team === tc.team ? '' : tc.team)}>
              {tc.team || t('common.dash')} <b>{tc.count}</b>
            </span>
          ))}
        </div>
      </div>
      <div className="row">
        <input
          style={{ flex: 1, minWidth: 240 }}
          placeholder={t('roster.search')}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
        />
        <select value={team} onChange={(e) => (setTeam(e.target.value), setPage(1))}>
          <option value="">{t('roster.filterTeam')}</option>
          {teams.map((tc) => (
            <option key={tc.team} value={tc.team}>
              {tc.team || t('common.dash')}
            </option>
          ))}
        </select>
        <select value={level} onChange={(e) => (setLevel(e.target.value), setPage(1))}>
          <option value="">{t('roster.filterLevel')}</option>
          {levels.map((l) => (
            <option key={l} value={l}>
              {l || t('common.dash')}
            </option>
          ))}
        </select>
        <select value={status} onChange={(e) => (setStatus(e.target.value as RosterStatus | ''), setPage(1))}>
          <option value="">{t('roster.filterStatus')}</option>
          {(['eligible', 'excluded', 'won', 'forfeited'] as const).map((st) => (
            <option key={st} value={st}>
              {t(`roster.status.${st}`)}
            </option>
          ))}
        </select>
      </div>
      <div className={s.tableWrap}>
        <table>
          <thead>
            <tr>
              <th>{t('field.gid')}</th>
              <th>{t('field.employee')}</th>
              <th>{t('field.team')}</th>
              <th>{t('field.job')}</th>
              <th>{t('field.level')}</th>
              <th>{t('field.status')}</th>
              <th>{t('roster.action')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice((cur - 1) * PAGE, cur * PAGE).map((e) => {
              const st = statusMap.get(e.GID);
              const excluded = exclSet.has(e.GID);
              const label = st?.status === 'won' && st.eligible ? t('roster.status.keep') : t(`roster.status.${st?.status ?? 'eligible'}`);
              return (
                <tr key={e.GID}>
                  <td className="mono">{e.GID}</td>
                  <td>{e.Employee}</td>
                  <td>{e.Team || t('common.dash')}</td>
                  <td>{e.Job_Name || t('common.dash')}</td>
                  <td>{e.Level || t('common.dash')}</td>
                  <td>
                    <span className={`badge ${BADGE[st?.status ?? 'eligible']}`}>{label}</span>
                  </td>
                  <td>
                    <Button
                      size="small"
                      variant={excluded ? 'default' : 'ghost'}
                      disabled={lock === 'viewer'}
                      onClick={async () => {
                        await toggleExclusion(db, ctx.realEvent.id, e.GID, !excluded);
                        await refresh();
                      }}
                    >
                      {excluded ? t('roster.unexclude') : t('roster.exclude')}
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Pager page={cur} pages={pages} onPage={setPage} />
    </>
  );
}
