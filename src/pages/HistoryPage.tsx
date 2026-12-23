import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useT } from '../i18n';
import { useAppData } from '../state/AppData';
import { useToast } from '../components/Toast';
import { usePrint } from '../components/Print';
import { Button } from '../components/Button';
import { Modal } from '../components/Modal';
import { Pager } from '../components/Pager';
import { ConfirmModal, ForfeitModal, TypedConfirmModal } from '../components/Dialogs';
import type { DrawRecord, DrawStatus, EligibilityDecision, LuckyEvent, Round } from '../core/types';
import { clearEventHistory, clearRehearsalData, forfeitDraw, listEvents, loadEventData, RepoError, reopenRound, setDecisions, type EventData } from '../db/repo';
import { sumPrizes, goldSalungLabel } from '../core/format/prizeLabel';
import { verifyDraw, type VerifyResult } from '../core/draw/verify';
import { downloadBackup, exportCsv, exportJson } from '../lib/exporters';
import { Stat } from './SetupPage';
import s from './pages.module.css';

const STATUS_BADGE: Record<DrawStatus, string> = { revealing: 'badge-orange', confirmed: 'badge-green', forfeited: 'badge-red', voided: 'badge-muted' };
const ROUNDS_PER_PAGE = 15;

export function HistoryPage() {
  const i18n = useT();
  const { t, date, prize, num, lang } = i18n;
  const toast = useToast();
  const print = usePrint();
  const nav = useNavigate();
  const app = useAppData();
  const { db, ctx, lock } = app;

  const [events, setEvents] = useState<LuckyEvent[]>([]);
  const [showRehearsal, setShowRehearsal] = useState(ctx.rehearsal);
  const [eventId, setEventId] = useState(ctx.event.id);
  const [ev, setEv] = useState<EventData | null>(null);
  const [mode, setMode] = useState<'' | 'single' | 'batch'>('');
  const [status, setStatus] = useState<'' | DrawStatus>('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [page, setPage] = useState(1);
  const [incForfeited, setIncForfeited] = useState(false);
  const [incVoided, setIncVoided] = useState(false);
  const [audit, setAudit] = useState<DrawRecord | null>(null);
  const [verified, setVerified] = useState<Record<string, VerifyResult>>({});
  const [forfeitTarget, setForfeitTarget] = useState<DrawRecord | null>(null);
  const [redrawTarget, setRedrawTarget] = useState<DrawRecord | null>(null);
  const [clearKind, setClearKind] = useState<'rehearsal' | 'event' | null>(null);

  // Reload whenever the app data changes (another action or tab) or the selection changes.
  useEffect(() => {
    let alive = true;
    void (async () => {
      const all = await listEvents(db);
      if (!alive) return;
      setEvents(all);
      const chosen = all.find((e) => e.id === eventId) ?? all.find((e) => e.id === ctx.realEvent.id);
      if (chosen) {
        const d = await loadEventData(db, chosen);
        if (alive) setEv(d);
      }
    })();
    return () => {
      alive = false;
    };
  }, [db, eventId, app.data, ctx.realEvent.id]);

  const visibleEvents = events.filter((e) => showRehearsal || !e.isRehearsal);
  const isCurrent = ev?.event.id === ctx.event.id;
  const canAct = isCurrent && lock === 'owner';

  const filtered = useMemo(() => {
    if (!ev) return { rounds: [] as Round[], draws: [] as DrawRecord[] };
    const needle = q.trim().toLowerCase();
    const fromT = from ? new Date(from).getTime() : -Infinity;
    const toT = to ? new Date(to).getTime() : Infinity;
    const roundById = new Map(ev.rounds.map((r) => [r.id, r]));
    const draws = ev.draws.filter((d) => {
      const r = roundById.get(d.roundId);
      if (mode && r?.mode !== mode) return false;
      if (status && d.status !== status) return false;
      const tt = new Date(d.drawnAt).getTime();
      if (tt < fromT || tt > toT) return false;
      if (needle && !`${d.winner.Employee} ${d.winner.GID} ${d.winner.Team}`.toLowerCase().includes(needle)) return false;
      return true;
    });
    const roundIds = new Set(draws.map((d) => d.roundId));
    const noFilter = !mode && !status && !from && !to && !needle;
    const rounds = ev.rounds.filter((r) => roundIds.has(r.id) || (noFilter && (!mode || r.mode === mode))).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { rounds, draws };
  }, [ev, mode, status, from, to, q]);

  if (!ev) return <div className="muted">{t('app.loading')}</div>;

  const confirmed = ev.draws.filter((d) => d.status === 'confirmed');
  const totals = sumPrizes(confirmed.map((d) => d.prize));
  const includeStatuses: DrawStatus[] = ['confirmed', ...(incForfeited ? (['forfeited'] as const) : []), ...(incVoided ? (['voided'] as const) : [])];
  const exportArgs = (draws: DrawRecord[], scope: 'event' | 'round' | 'filtered') => ({ eventName: ev.event.name, scope, draws, rounds: ev.rounds, includeStatuses });
  const countExportable = (draws: DrawRecord[]) => draws.filter((d) => includeStatuses.includes(d.status)).length;

  const pages = Math.max(1, Math.ceil(filtered.rounds.length / ROUNDS_PER_PAGE));
  const cur = Math.min(page, pages);

  const doForfeit = async (d: DrawRecord, reason: string) => {
    await forfeitDraw(db, d.id, reason);
    setForfeitTarget(null);
    toast(t('forfeit.done'));
    await app.refresh();
    setRedrawTarget(d);
  };

  const doRedraw = async (d: DrawRecord) => {
    try {
      await reopenRound(db, d.roundId);
      await app.refresh();
      setRedrawTarget(null);
      nav('/');
    } catch (e) {
      setRedrawTarget(null);
      toast(e instanceof RepoError && e.code === 'roundInProgress' ? t('history.cannotReopen') : t('common.error', { detail: String(e) }), 'error');
    }
  };

  return (
    <>
      <div className="row">
        <h1 className={s.h1}>{t('history.title')}</h1>
        <span className="spacer" />
        <label className="row" style={{ gap: 6 }}>
          <input type="checkbox" checked={incForfeited} onChange={(e) => setIncForfeited(e.target.checked)} />
          {t('history.includeForfeited')}
        </label>
        <label className="row" style={{ gap: 6 }}>
          <input type="checkbox" checked={incVoided} onChange={(e) => setIncVoided(e.target.checked)} />
          {t('history.includeVoided')}
        </label>
        <Button disabled={countExportable(ev.draws) === 0} onClick={() => exportJson(exportArgs(ev.draws, 'event'))}>
          {t('history.exportAll')} {t('history.json')}
        </Button>
        <Button disabled={countExportable(ev.draws) === 0} onClick={() => exportCsv(exportArgs(ev.draws, 'event'), i18n)}>
          {t('history.exportAll')} {t('history.csv')}
        </Button>
        <Button disabled={countExportable(filtered.draws) === 0} onClick={() => exportJson(exportArgs(filtered.draws, 'filtered'))}>
          {t('history.exportFiltered')} {t('history.json')}
        </Button>
        <Button disabled={countExportable(filtered.draws) === 0} onClick={() => exportCsv(exportArgs(filtered.draws, 'filtered'), i18n)}>
          {t('history.exportFiltered')} {t('history.csv')}
        </Button>
      </div>

      <div className={s.stats}>
        <Stat label={t('history.stats.rounds')} value={num(ev.rounds.length)} />
        <Stat label={t('history.stats.winners')} value={num(confirmed.length)} />
        <Stat label={t('history.stats.forfeited')} value={num(ev.draws.filter((d) => d.status === 'forfeited').length)} />
        <Stat label={t('prize.totals.cash')} value={`฿${num(totals.cash)}`} />
        <Stat label={t('prize.totals.gold')} value={goldSalungLabel(totals.goldSalung, lang) + (totals.goldGram ? ` + ${num(totals.goldGram)} g` : '')} />
        <Stat label={t('prize.totals.items')} value={num(totals.items)} />
      </div>

      <div className="row">
        <select value={ev.event.id} onChange={(e) => (setEventId(e.target.value), setPage(1))} title={t('history.filter.event')}>
          {visibleEvents.map((e) => (
            <option key={e.id} value={e.id}>
              {e.isRehearsal ? `[${t('common.rehearsalBadge')}] ` : ''}
              {e.name} — {date(e.createdAt)}
            </option>
          ))}
        </select>
        <select value={mode} onChange={(e) => setMode(e.target.value as '' | 'single' | 'batch')}>
          <option value="">{t('history.filter.mode')}</option>
          <option value="single">{t('history.mode.single')}</option>
          <option value="batch">{t('history.mode.batch')}</option>
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value as '' | DrawStatus)}>
          <option value="">{t('history.filter.status')}</option>
          {(['confirmed', 'revealing', 'forfeited', 'voided'] as const).map((st) => (
            <option key={st} value={st}>
              {t(`history.status.${st}`)}
            </option>
          ))}
        </select>
        <label className="row" style={{ gap: 4 }}>
          <span className="muted">{t('history.filter.from')}</span>
          <input type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="row" style={{ gap: 4 }}>
          <span className="muted">{t('history.filter.to')}</span>
          <input type="datetime-local" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
        <input style={{ flex: 1, minWidth: 200 }} placeholder={t('history.filter.search')} value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="row" style={{ gap: 6 }}>
          <input
            type="checkbox"
            checked={showRehearsal}
            onChange={(e) => {
              setShowRehearsal(e.target.checked);
              if (!e.target.checked && ev.event.isRehearsal) setEventId(ctx.realEvent.id);
            }}
          />
          {t('history.filter.showRehearsal')}
        </label>
      </div>

      {filtered.rounds.length === 0 ? <div className="panel muted">{t('history.empty')}</div> : null}

      <div className="stack">
        {filtered.rounds.slice((cur - 1) * ROUNDS_PER_PAGE, cur * ROUNDS_PER_PAGE).map((r) => {
          const rows = filtered.draws.filter((d) => d.roundId === r.id).sort((a, b) => a.rank - b.rank || a.drawnAt.localeCompare(b.drawnAt));
          const all = ev.draws.filter((d) => d.roundId === r.id);
          const isOpen = open[r.id] ?? false;
          const roundTitle = r.title || t('history.untitled');
          return (
            <div key={r.id} className={s.roundCard}>
              <div className={s.roundHead} onClick={() => setOpen({ ...open, [r.id]: !isOpen })}>
                <span>{isOpen ? '▾' : '▸'}</span>
                <b>{roundTitle}</b>
                <span className="muted">{t('history.roundHeader', { time: date(r.createdAt), mode: t(`history.mode.${r.mode}`), count: r.slots.length })}</span>
                <span className={`badge ${r.status === 'completed' ? 'badge-green' : r.status === 'cancelled' ? 'badge-muted' : 'badge-orange'}`}>{t(`history.roundStatus.${r.status}`)}</span>
                {r.cancelReason ? <span className="muted">{t('history.cancelReason', { reason: r.cancelReason })}</span> : null}
                <span className="spacer" />
                <span onClick={(e) => e.stopPropagation()} className="row" style={{ gap: 6 }}>
                  <Button size="small" disabled={countExportable(all) === 0} onClick={() => exportJson(exportArgs(all, 'round'))}>
                    {t('history.json')}
                  </Button>
                  <Button size="small" disabled={countExportable(all) === 0} onClick={() => exportCsv(exportArgs(all, 'round'), i18n)}>
                    {t('history.csv')}
                  </Button>
                  <Button
                    size="small"
                    disabled={!all.some((d) => d.status === 'confirmed')}
                    onClick={() => print({ eventName: ev.event.name, roundTitle, draws: all.filter((d) => d.status === 'confirmed').sort((a, b) => a.rank - b.rank) })}
                  >
                    {t('history.printRound')}
                  </Button>
                </span>
              </div>
              {isOpen ? (
                <div className={s.roundBody}>
                  <div className={s.tableWrap} style={{ maxHeight: 'none' }}>
                    <table>
                      <thead>
                        <tr>
                          <th>{t('field.rank')}</th>
                          <th>{t('field.prize')}</th>
                          <th>{t('field.employee')}</th>
                          <th>{t('field.gid')}</th>
                          <th>{t('field.team')}</th>
                          <th>{t('field.job')}</th>
                          <th>{t('field.level')}</th>
                          <th>{t('field.time')}</th>
                          <th>{t('field.status')}</th>
                          <th>{t('field.decision')}</th>
                          <th />
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((d) => (
                          <tr key={d.id}>
                            <td>{d.rank}</td>
                            <td>{prize(d.prize)}</td>
                            <td>{d.winner.Employee}</td>
                            <td className="mono">{d.winner.GID}</td>
                            <td>{d.winner.Team || t('common.dash')}</td>
                            <td>{d.winner.Job_Name || t('common.dash')}</td>
                            <td>{d.winner.Level || t('common.dash')}</td>
                            <td>{date(d.drawnAt, true)}</td>
                            <td>
                              <span className={`badge ${STATUS_BADGE[d.status]}`} title={d.statusReason}>
                                {t(`history.status.${d.status}`)}
                              </span>
                            </td>
                            <td>
                              {d.status === 'confirmed' || d.status === 'revealing' ? (
                                <select
                                  value={d.eligibilityDecision}
                                  disabled={!canAct}
                                  onChange={async (e) => {
                                    await setDecisions(db, [{ drawId: d.id, decision: e.target.value as EligibilityDecision }]);
                                    await app.refresh();
                                  }}
                                >
                                  {(['pending', 'keep', 'remove'] as const).map((x) => (
                                    <option key={x} value={x}>
                                      {t(`history.decision.${x}`)}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <span className="muted">{t('common.dash')}</span>
                              )}
                            </td>
                            <td>
                              <div className="row" style={{ gap: 4, flexWrap: 'nowrap' }}>
                                <Button
                                  size="small"
                                  onClick={async () => {
                                    const v = await verifyDraw(d);
                                    setVerified((m) => ({ ...m, [d.id]: v }));
                                  }}
                                >
                                  {verified[d.id] ? (verified[d.id]!.ok ? t('history.verifyOk') : t('history.verifyFail')) : t('history.verify')}
                                </Button>
                                <Button size="small" variant="ghost" onClick={() => setAudit(d)}>
                                  {t('history.audit')}
                                </Button>
                                {d.status === 'confirmed' && canAct ? (
                                  <Button size="small" variant="danger" onClick={() => setForfeitTarget(d)}>
                                    {t('history.forfeit')}
                                  </Button>
                                ) : null}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="muted" style={{ marginTop: 8 }}>
                    {t('history.simulateHint')} <Link to="/simulate">{t('nav.simulate')}</Link>
                  </div>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
      <Pager page={cur} pages={pages} onPage={setPage} />

      <div className="row" style={{ marginTop: 24 }}>
        <Button variant="danger" disabled={lock !== 'owner'} onClick={() => setClearKind('rehearsal')}>
          {t('history.clearRehearsal')}
        </Button>
        <Button variant="danger" disabled={lock !== 'owner'} onClick={() => setClearKind('event')}>
          {t('history.clearEvent')}
        </Button>
      </div>

      {audit ? <AuditModal d={audit} onClose={() => setAudit(null)} /> : null}

      {forfeitTarget ? <ForfeitModal name={forfeitTarget.winner.Employee} onCancel={() => setForfeitTarget(null)} onConfirm={(reason) => void doForfeit(forfeitTarget, reason)} /> : null}

      {redrawTarget ? (
        <ConfirmModal
          title={t('forfeit.redrawTitle')}
          body={`${prize(redrawTarget.prize)} — ${t('history.redrawAsk')}`}
          confirmLabel={t('history.redrawGoStage')}
          onCancel={() => setRedrawTarget(null)}
          onConfirm={() => void doRedraw(redrawTarget)}
        />
      ) : null}

      {clearKind ? (
        <TypedConfirmModal
          title={t('history.clearTitle')}
          body={clearKind === 'rehearsal' ? t('history.clearRehearsalBody') : t('history.clearEventBody', { name: ev.event.name })}
          onBackup={() => void downloadBackup(db)}
          onCancel={() => setClearKind(null)}
          onConfirm={async () => {
            if (clearKind === 'rehearsal') await clearRehearsalData(db);
            else await clearEventHistory(db, ev.event.id);
            setClearKind(null);
            toast(t('history.cleared'));
            await app.refresh();
          }}
        />
      ) : null}
    </>
  );
}

function AuditModal({ d, onClose }: { d: DrawRecord; onClose: () => void }) {
  const { t, date } = useT();
  const [v, setV] = useState<VerifyResult | null>(null);
  useEffect(() => {
    void verifyDraw(d).then(setV);
  }, [d]);
  const mark = (ok: boolean | undefined) => (ok === undefined ? '…' : ok ? <span className="badge badge-green">✓</span> : <span className="badge badge-red">✗</span>);
  return (
    <Modal wide title={t('history.auditTitle')} onClose={onClose} footer={<Button onClick={onClose}>{t('common.close')}</Button>}>
      <table>
        <tbody>
          <tr>
            <th>{t('field.employee')}</th>
            <td>
              {d.winner.Employee} (GID <span className="mono">{d.winner.GID}</span>)
            </td>
          </tr>
          <tr>
            <th>{t('history.audit.eligibleCount')}</th>
            <td>{d.eligibleCount}</td>
          </tr>
          <tr>
            <th>{t('history.audit.pickedIndex')}</th>
            <td>{d.pickedIndex}</td>
          </tr>
          <tr>
            <th>{t('history.audit.poolHash')}</th>
            <td className={s.mono}>{d.poolHash}</td>
          </tr>
          <tr>
            <th>{t('history.audit.computedHash')}</th>
            <td className={s.mono}>{v?.computedHash ?? '…'}</td>
          </tr>
          <tr>
            <th>{t('history.audit.rng')}</th>
            <td className="mono">{d.rngMethod}</td>
          </tr>
          <tr>
            <th>{t('history.audit.drawnAt')}</th>
            <td>
              {date(d.drawnAt, true)} <span className="muted mono">({d.drawnAt})</span>
            </td>
          </tr>
          <tr>
            <th>{t('history.audit.revealedAt')}</th>
            <td>{d.revealedAt ? `${date(d.revealedAt, true)} (${d.revealedAt})` : t('common.dash')}</td>
          </tr>
          {d.replacesDrawId ? (
            <tr>
              <th>{t('history.audit.replaces')}</th>
              <td className="mono">{d.replacesDrawId}</td>
            </tr>
          ) : null}
          {d.statusReason ? (
            <tr>
              <th>{t('history.audit.reason')}</th>
              <td>{d.statusReason}</td>
            </tr>
          ) : null}
          <tr>
            <th>{t('history.audit.hashCheck')}</th>
            <td>{mark(v?.hashOk)}</td>
          </tr>
          <tr>
            <th>{t('history.audit.indexCheck')}</th>
            <td>{mark(v?.indexOk)}</td>
          </tr>
          <tr>
            <th>{t('history.audit.countCheck')}</th>
            <td>{mark(v?.countOk)}</td>
          </tr>
        </tbody>
      </table>
    </Modal>
  );
}
