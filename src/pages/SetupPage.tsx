import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useT } from '../i18n';
import { useAppData } from '../state/AppData';
import { useToast } from '../components/Toast';
import { Button, Segmented } from '../components/Button';
import { FileDrop } from '../components/FileDrop';
import { Modal } from '../components/Modal';
import { parseRoster, type RosterParseOk } from '../core/import/rosterParser';
import { mergeExclusions, parseExclusions, type ExclusionParseOk } from '../core/import/exclusionParser';
import { createEvent, saveExclusions, saveRoster, setRehearsalMode, updateEventSettings } from '../db/repo';
import { downloadBackup } from '../lib/exporters';
import { RepeatPolicyControl } from './RepeatPolicyControl';
import s from './pages.module.css';

export function SetupPage() {
  const i18n = useT();
  const { t, date } = i18n;
  const toast = useToast();
  const { db, ctx, data, refresh, lock } = useAppData();
  const real = ctx.realEvent;
  const viewer = lock === 'viewer';

  const [name, setName] = useState(real.settings.eventTitle);
  const [report, setReport] = useState<{ result: RosterParseOk; file: string } | null>(null);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [exclMode, setExclMode] = useState<'merge' | 'replace'>('merge');
  const [excl, setExcl] = useState<{ result: ExclusionParseOk; file: string } | null>(null);
  const [askNewEvent, setAskNewEvent] = useState(false);
  const [askRehearsalOff, setAskRehearsalOff] = useState(false);

  const rosterGids = new Set(data.roster.map((e) => e.GID));
  const winnersSoFar = data.draws.filter((d) => d.status === 'confirmed' || d.status === 'revealing').length;

  const onRosterText = (text: string, file: string) => {
    const r = parseRoster(text);
    if (!r.ok) {
      toast(t(`report.fail.${r.error}`, { detail: r.detail ?? '' }), 'error');
      return;
    }
    setReport({ result: r, file });
  };

  const loadSample = async (file: string, kind: 'roster' | 'excl') => {
    try {
      const res = await fetch(`sample/${file}`);
      const text = await res.text();
      if (kind === 'roster') onRosterText(text, file);
      else onExclText(text, file);
    } catch (e) {
      toast(t('common.error', { detail: String(e) }), 'error');
    }
  };

  const doImportRoster = async () => {
    if (!report) return;
    await saveRoster(db, real.id, report.result.employees, report.file, report.result.summary);
    toast(t('setup.rosterSaved', { count: report.result.employees.length }));
    setReport(null);
    setConfirmReplace(false);
    await refresh();
  };

  const onExclText = (text: string, file: string) => {
    const r = parseExclusions(text, rosterGids);
    if (!r.ok) {
      toast(t(`setup.exclErr.${r.error}`, { detail: r.detail ?? '' }), 'error');
      return;
    }
    setExcl({ result: r, file });
  };

  const applyExcl = async () => {
    if (!excl) return;
    const merged = mergeExclusions(data.exclusions, excl.result.gids, exclMode);
    await saveExclusions(db, real.id, merged, excl.file, exclMode);
    toast(t('setup.exclSaved', { count: merged.length }));
    setExcl(null);
    await refresh();
  };

  const saveName = async () => {
    await updateEventSettings(db, real.id, { ...real.settings, eventTitle: name.trim() || real.settings.eventTitle });
    toast(t('common.saved'));
    await refresh();
  };

  return (
    <>
      <div className="row">
        <h1 className={s.h1}>{t('setup.title')}</h1>
        <span className="spacer" />
        <Link to="/">
          <Button variant="primary">{t('setup.goStage')}</Button>
        </Link>
      </div>
      {ctx.rehearsal ? <div className={s.rehearsalBanner}>{t('setup.rehearsalActive')}</div> : null}

      <div className={s.grid2}>
        <section className="panel">
          <h2 className={s.h2}>{t('setup.eventName')}</h2>
          <div className="row">
            <input style={{ flex: 1, minWidth: 260 }} value={name} onChange={(e) => setName(e.target.value)} disabled={viewer} />
            <Button onClick={() => void saveName()} disabled={viewer}>
              {t('common.save')}
            </Button>
          </div>
          <div className="row" style={{ marginTop: 16 }}>
            <Button variant="danger" onClick={() => setAskNewEvent(true)} disabled={viewer}>
              {t('setup.newEvent')}
            </Button>
          </div>
        </section>

        <section className="panel">
          <h2 className={s.h2}>{t('setup.rehearsalTitle')}</h2>
          <p className="muted" style={{ marginTop: 0 }}>
            {t('setup.rehearsalDesc')}
          </p>
          {ctx.rehearsal ? (
            <Button variant="danger" onClick={() => setAskRehearsalOff(true)} disabled={viewer}>
              {t('setup.rehearsalOff')}
            </Button>
          ) : (
            <Button
              disabled={viewer}
              onClick={async () => {
                await setRehearsalMode(db, true);
                await refresh();
              }}
            >
              {t('setup.rehearsalOn')}
            </Button>
          )}
        </section>

        <section className="panel">
          <h2 className={s.h2}>{t('setup.rosterTitle')}</h2>
          <p className="muted" style={{ marginTop: 0 }}>
            {data.rosterRecord
              ? t('setup.rosterCurrent', { count: data.roster.length, file: data.rosterRecord.sourceFileName, date: date(data.rosterRecord.importedAt) })
              : t('setup.rosterNone')}
          </p>
          <FileDrop onText={onRosterText} disabled={viewer} />
          <div className="row" style={{ marginTop: 12 }}>
            <Button size="small" onClick={() => void loadSample('employees-300.json', 'roster')} disabled={viewer}>
              {t('setup.loadSample')}
            </Button>
            <Button size="small" onClick={() => void loadSample('employees-with-errors.json', 'roster')} disabled={viewer}>
              {t('setup.loadSampleErrors')}
            </Button>
          </div>
        </section>

        <section className="panel">
          <h2 className={s.h2}>{t('setup.exclTitle')}</h2>
          <p className="muted" style={{ marginTop: 0 }}>
            {t('setup.exclCurrent', { count: data.exclusions.length })}
          </p>
          <div className="row" style={{ marginBottom: 12 }}>
            <span className="muted">{t('setup.exclMode')}</span>
            <Segmented
              value={exclMode}
              onChange={setExclMode}
              options={[
                { value: 'merge', label: t('setup.exclMerge') },
                { value: 'replace', label: t('setup.exclReplace') },
              ]}
            />
          </div>
          <FileDrop onText={onExclText} disabled={viewer} />
          <div className="row" style={{ marginTop: 12 }}>
            <Button size="small" onClick={() => void loadSample('exclusions.json', 'excl')} disabled={viewer}>
              {t('setup.loadSampleExclusions')}
            </Button>
            <Button
              size="small"
              variant="danger"
              disabled={viewer || data.exclusions.length === 0}
              onClick={async () => {
                await saveExclusions(db, real.id, [], null, 'replace');
                await refresh();
              }}
            >
              {t('setup.exclClear')}
            </Button>
          </div>
          {excl ? (
            <div className="stack" style={{ marginTop: 14 }}>
              <div>
                {t('setup.exclResult', {
                  format: t(`setup.exclFormat.${excl.result.format}`),
                  total: excl.result.gids.length,
                  matched: excl.result.matched.length,
                  notFound: excl.result.notFound.length,
                })}
              </div>
              {excl.result.notFound.length ? (
                <details>
                  <summary className="warn">{t('setup.exclNotFoundList')}</summary>
                  <ul className={s.list}>
                    {excl.result.notFound.map((g) => (
                      <li key={g} className="mono">
                        {g}
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
              <div className="row">
                <Button variant="primary" onClick={() => void applyExcl()}>
                  {t('setup.exclApply')}
                </Button>
                <Button onClick={() => setExcl(null)}>{t('common.cancel')}</Button>
              </div>
            </div>
          ) : null}
        </section>

        <section className="panel">
          <h2 className={s.h2}>{t('setup.policyTitle')}</h2>
          <RepeatPolicyControl />
        </section>
      </div>

      {report ? (
        <ImportReportModal
          report={report.result}
          file={report.file}
          onCancel={() => setReport(null)}
          onConfirm={() => (winnersSoFar > 0 ? setConfirmReplace(true) : void doImportRoster())}
        />
      ) : null}

      {confirmReplace ? (
        <Modal
          title={t('setup.rosterChangeTitle')}
          onClose={() => setConfirmReplace(false)}
          footer={
            <>
              <Button onClick={() => setConfirmReplace(false)}>{t('common.cancel')}</Button>
              <Button variant="primary" onClick={() => void doImportRoster()}>
                {t('report.confirm')}
              </Button>
            </>
          }
        >
          {t('setup.rosterChangeBody', { count: winnersSoFar })}
        </Modal>
      ) : null}

      {askNewEvent ? (
        <Modal
          title={t('setup.newEventTitle')}
          onClose={() => setAskNewEvent(false)}
          footer={
            <>
              <Button onClick={() => void downloadBackup(db)}>{t('history.downloadBackup')}</Button>
              <Button onClick={() => setAskNewEvent(false)}>{t('common.cancel')}</Button>
              <Button
                variant="danger"
                onClick={async () => {
                  const ev = await createEvent(db, undefined, real.settings);
                  setName(ev.settings.eventTitle);
                  setAskNewEvent(false);
                  await refresh();
                }}
              >
                {t('setup.newEvent')}
              </Button>
            </>
          }
        >
          {t('setup.newEventBody')}
        </Modal>
      ) : null}

      {askRehearsalOff ? (
        <Modal
          title={t('setup.rehearsalOffTitle')}
          onClose={() => setAskRehearsalOff(false)}
          footer={
            <>
              <Button onClick={() => setAskRehearsalOff(false)}>{t('common.cancel')}</Button>
              <Button
                variant="primary"
                onClick={async () => {
                  await setRehearsalMode(db, false);
                  setAskRehearsalOff(false);
                  await refresh();
                }}
              >
                {t('setup.rehearsalOff')}
              </Button>
            </>
          }
        >
          {t('setup.rehearsalOffBody')}
        </Modal>
      ) : null}
    </>
  );
}

function ImportReportModal({ report, file, onCancel, onConfirm }: { report: RosterParseOk; file: string; onCancel: () => void; onConfirm: () => void }) {
  const { t } = useT();
  const sm = report.summary;
  return (
    <Modal
      wide
      title={t('report.title')}
      onClose={onCancel}
      footer={
        <>
          <Button onClick={onCancel}>{t('common.cancel')}</Button>
          <Button variant="primary" onClick={onConfirm} disabled={report.employees.length === 0}>
            {t('report.confirm')} ({report.employees.length})
          </Button>
        </>
      }
    >
      <div className="stack">
        <div className="muted">{t('report.file', { file })}</div>
        <div className={s.stats}>
          <Stat label={t('report.total')} value={sm.total} />
          <Stat label={t('report.valid')} value={sm.valid} />
          <Stat label={t('report.duplicates')} value={sm.duplicates} />
          <Stat label={t('report.invalid')} value={sm.invalid} />
          <Stat label={t('report.warnings')} value={report.warnings.length} />
        </div>
        {report.errors.length ? (
          <details open>
            <summary className="danger">
              {t('report.errorsTitle')} ({report.errors.length})
            </summary>
            <ul className={s.list}>
              {report.errors.map((e) => (
                <li key={e.row}>
                  {t('report.row', { row: e.row })}: {t(`report.err.${e.code}`)}
                </li>
              ))}
            </ul>
          </details>
        ) : null}
        {report.duplicates.length ? (
          <details open>
            <summary className="warn">
              {t('report.dupTitle')} ({report.duplicates.length})
            </summary>
            <ul className={s.list}>
              {report.duplicates.map((d) => (
                <li key={d.row} className={d.nameMismatch ? 'danger' : ''}>
                  {t('report.dupRow', { row: d.row, gid: d.gid, name: d.name, firstRow: d.firstRow, firstName: d.firstName })}
                  {d.nameMismatch ? <b> — {t('report.dupMismatch')}</b> : null}
                </li>
              ))}
            </ul>
          </details>
        ) : null}
        {report.warnings.length ? (
          <details>
            <summary className="warn">
              {t('report.warnTitle')} ({report.warnings.length})
            </summary>
            <ul className={s.list}>
              {report.warnings.slice(0, 300).map((w, i) => (
                <li key={i}>
                  {t('report.row', { row: w.row })} (GID {w.gid}): {t(`report.warn.${w.code}`)}
                </li>
              ))}
              {report.warnings.length > 300 ? <li>{t('report.moreRows', { count: report.warnings.length - 300 })}</li> : null}
            </ul>
          </details>
        ) : null}
        <div>
          <div className="muted" style={{ marginBottom: 6 }}>
            {t('report.byTeam')}
          </div>
          <div className={s.teamChips}>
            {report.teamCounts.map((tc) => (
              <span key={tc.team} className={s.chip}>
                {tc.team || t('common.dash')} <b>{tc.count}</b>
              </span>
            ))}
          </div>
        </div>
        <div>
          <div className="muted" style={{ marginBottom: 6 }}>
            {t('report.preview')}
          </div>
          <div className={s.tableWrap} style={{ maxHeight: 320 }}>
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>{t('field.gid')}</th>
                  <th>{t('field.employee')}</th>
                  <th>{t('field.team')}</th>
                  <th>{t('field.job')}</th>
                  <th>{t('field.level')}</th>
                </tr>
              </thead>
              <tbody>
                {report.employees.slice(0, 20).map((e, i) => (
                  <tr key={e.GID}>
                    <td>{i + 1}</td>
                    <td className="mono">{e.GID}</td>
                    <td>{e.Employee}</td>
                    <td>{e.Team || t('common.dash')}</td>
                    <td>{e.Job_Name || t('common.dash')}</td>
                    <td>{e.Level || t('common.dash')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </Modal>
  );
}

export function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className={s.stat}>
      <div className={s.statLabel}>{label}</div>
      <div className={s.statValue}>{value}</div>
    </div>
  );
}

