import { useEffect, useState, useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import { useT } from '../i18n';
import { useAppData } from '../state/AppData';
import { useToast } from '../components/Toast';
import { Button, Field } from '../components/Button';
import { FileDrop } from '../components/FileDrop';
import { ConfirmModal } from '../components/Dialogs';
import type { ChargeStyle, ClimaxId, EventSettings, RevealPresetId } from '../core/types';
import { restoreAll, updateEventSettings } from '../db/repo';
import { parseBackupText, type BackupFile } from '../core/export/backup';
import { downloadBackup } from '../lib/exporters';
import { audio } from '../audio/AudioEngine';
import { RepeatPolicyControl } from './RepeatPolicyControl';
import s from './pages.module.css';

const PRESETS: RevealPresetId[] = ['quick', 'standard', 'epic', 'custom'];

export function useAudioState() {
  return useSyncExternalStore(
    (cb) => audio.subscribe(cb),
    () => `${audio.volume}|${audio.muted}|${audio.unlocked}|${audio.ambientEnabled}`,
  );
}

export function SettingsPage() {
  const { t, date } = useT();
  const toast = useToast();
  const { db, ctx, refresh, persisted, lock } = useAppData();
  const viewer = lock === 'viewer';
  const [st, setSt] = useState<EventSettings>(ctx.realEvent.settings);
  const [restore, setRestore] = useState<BackupFile | null>(null);
  useAudioState();

  useEffect(() => setSt(ctx.realEvent.settings), [ctx.realEvent.settings]);

  const save = async (next: EventSettings) => {
    setSt(next);
    await updateEventSettings(db, ctx.realEvent.id, next);
    await refresh();
  };
  const patch = (p: Partial<EventSettings>) => void save({ ...st, ...p });
  const cr = st.customReveal;
  const patchCustom = (p: Partial<EventSettings['customReveal']>) => patch({ customReveal: { ...cr, ...p } });
  const moveStage = (i: number, dir: -1 | 1) => {
    const arr = cr.stages.slice();
    const j = i + dir;
    if (j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
    patchCustom({ stages: arr });
  };

  const presetSelect = (value: RevealPresetId, onChange: (v: RevealPresetId) => void) => (
    <select value={value} onChange={(e) => onChange(e.target.value as RevealPresetId)} disabled={viewer}>
      {PRESETS.map((p) => (
        <option key={p} value={p}>
          {t(`settings.preset.${p}`)}
        </option>
      ))}
    </select>
  );

  return (
    <>
      <h1 className={s.h1}>{t('settings.title')}</h1>
      <div className={s.grid2}>
        <section className="panel stack">
          <h2 className={s.h2}>{t('settings.event')}</h2>
          <Field label={t('settings.eventTitle')}>
            <input value={st.eventTitle} disabled={viewer} onChange={(e) => setSt({ ...st, eventTitle: e.target.value })} onBlur={() => void save(st)} />
          </Field>
          <div>
            <div className="muted" style={{ marginBottom: 6 }}>
              {t('settings.repeatPolicy')}
            </div>
            <RepeatPolicyControl />
          </div>
          <label className="row" style={{ gap: 8 }}>
            <input type="checkbox" checked={st.forfeitedCanWinAgain} disabled={viewer} onChange={(e) => patch({ forfeitedCanWinAgain: e.target.checked })} />
            {t('settings.forfeitedCanWinAgain')}
          </label>
          <div className="muted">
            {t('settings.simulateHint')}: <Link to="/simulate">{t('nav.simulate')}</Link>
          </div>
        </section>

        <section className="panel stack">
          <h2 className={s.h2}>{t('settings.reveal')}</h2>
          <div className="row">
            <Field label={t('settings.singlePreset')}>{presetSelect(st.singlePreset, (v) => patch({ singlePreset: v }))}</Field>
            <Field label={t('settings.batchPreset')}>{presetSelect(st.batchPreset, (v) => patch({ batchPreset: v }))}</Field>
            <Field label={t('settings.dramaticTopRanks')}>
              <input type="number" min={0} max={500} style={{ width: 90 }} value={st.dramaticTopRanks} disabled={viewer} onChange={(e) => patch({ dramaticTopRanks: Math.max(0, Math.floor(Number(e.target.value) || 0)) })} />
            </Field>
          </div>
          <div className="row">
            <Field label={t('settings.advanceMode')}>
              <select value={st.advanceMode} disabled={viewer} onChange={(e) => patch({ advanceMode: e.target.value as EventSettings['advanceMode'] })}>
                <option value="auto">{t('settings.advance.auto')}</option>
                <option value="manual">{t('settings.advance.manual')}</option>
              </select>
            </Field>
            <Field label={t('settings.batchFlow')}>
              <select value={st.batchFlow} disabled={viewer} onChange={(e) => patch({ batchFlow: e.target.value as EventSettings['batchFlow'] })}>
                <option value="step">{t('settings.flow.step')}</option>
                <option value="continuous">{t('settings.flow.continuous')}</option>
              </select>
            </Field>
          </div>
          <Field label={t('settings.chargeStyle')}>
            <select value={st.chargeStyle} disabled={viewer} onChange={(e) => patch({ chargeStyle: e.target.value as ChargeStyle })}>
              {(['hdd', 'countdown', 'random'] as const).map((c) => (
                <option key={c} value={c}>
                  {t(`settings.chargeStyle.${c}`)}
                </option>
              ))}
            </select>
          </Field>
          <div className="row">
            <Field label={t('settings.continuousDelaySec')}>
              <input type="number" min={1} max={120} style={{ width: 90 }} value={st.continuousDelaySec} disabled={viewer} onChange={(e) => patch({ continuousDelaySec: Math.max(1, Number(e.target.value) || 6) })} />
            </Field>
            <Field label={t('settings.stageCallTimerSec')}>
              <input type="number" min={5} max={600} style={{ width: 90 }} value={st.stageCallTimerSec} disabled={viewer} onChange={(e) => patch({ stageCallTimerSec: Math.max(5, Number(e.target.value) || 30) })} />
            </Field>
          </div>
        </section>

        <section className="panel stack">
          <h2 className={s.h2}>{t('settings.custom')}</h2>
          <div className="row" style={{ gap: 14 }}>
            <span>{t('settings.custom.useFor')}:</span>
            <label className="row" style={{ gap: 6 }}>
              <input type="checkbox" checked={st.singlePreset === 'custom'} disabled={viewer} onChange={(e) => patch({ singlePreset: e.target.checked ? 'custom' : 'epic' })} />
              {t('prepare.single')}
            </label>
            <label className="row" style={{ gap: 6 }}>
              <input type="checkbox" checked={st.batchPreset === 'custom'} disabled={viewer} onChange={(e) => patch({ batchPreset: e.target.checked ? 'custom' : 'quick' })} />
              {t('prepare.batch')}
            </label>
          </div>
          {st.singlePreset !== 'custom' && st.batchPreset !== 'custom' ? <div className="warn">{t('settings.custom.notUsed')}</div> : null}
          {st.batchPreset === 'custom' && st.dramaticTopRanks > 0 ? <div className="muted">{t('settings.custom.topRanksNote')}</div> : null}
          <div className="muted">{t('settings.custom.stages')}</div>
          {cr.autoShuffle ? <div className="warn">{t('settings.custom.shuffleHint')}</div> : null}
          <div className="stack" style={{ gap: 4 }}>
            {cr.stages.map((stg, i) => (
              <div key={stg.id} className="row" style={{ gap: 8 }}>
                <input
                  type="checkbox"
                  checked={stg.enabled}
                  disabled={viewer}
                  onChange={(e) => patchCustom({ stages: cr.stages.map((x) => (x.id === stg.id ? { ...x, enabled: e.target.checked } : x)) })}
                />
                <span style={{ minWidth: 160 }}>{t(`settings.stage.${stg.id}`)}</span>
                <Button size="small" variant="ghost" disabled={viewer || cr.autoShuffle || i === 0} onClick={() => moveStage(i, -1)}>
                  ▲
                </Button>
                <Button size="small" variant="ghost" disabled={viewer || cr.autoShuffle || i === cr.stages.length - 1} onClick={() => moveStage(i, 1)}>
                  ▼
                </Button>
              </div>
            ))}
          </div>
          <label className="row" style={{ gap: 8 }}>
            <input type="checkbox" checked={cr.autoShuffle} disabled={viewer} onChange={(e) => patchCustom({ autoShuffle: e.target.checked })} />
            {t('settings.custom.autoShuffle')}
          </label>
          <label className="row" style={{ gap: 8 }}>
            <input type="checkbox" checked={cr.fakeOut} disabled={viewer} onChange={(e) => patchCustom({ fakeOut: e.target.checked })} />
            {t('settings.custom.fakeOut')}
          </label>
          <div className="row">
            <Field label={t('settings.custom.climax')}>
              <select value={cr.climax} disabled={viewer} onChange={(e) => patchCustom({ climax: e.target.value as ClimaxId | 'random' })}>
                {(['random', 'reel', 'grid', 'finalists', 'decode'] as const).map((c) => (
                  <option key={c} value={c}>
                    {t(`settings.climax.${c}`)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={`${t('settings.custom.speed')} (${cr.speed.toFixed(2)}×)`}>
              <input type="range" min={0.5} max={2} step={0.25} value={cr.speed} disabled={viewer} onChange={(e) => patchCustom({ speed: Number(e.target.value) })} />
            </Field>
          </div>
        </section>

        <section className="panel stack">
          <h2 className={s.h2}>{t('settings.av')}</h2>
          <Field label={t('settings.effectsQuality')}>
            <select value={st.effectsQuality} disabled={viewer} onChange={(e) => patch({ effectsQuality: e.target.value as EventSettings['effectsQuality'] })}>
              {(['high', 'medium', 'low'] as const).map((q) => (
                <option key={q} value={q}>
                  {t(`settings.quality.${q}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={`${t('settings.volume')} (${Math.round(audio.volume * 100)}%)`}>
            <input type="range" min={0} max={1} step={0.05} value={audio.volume} onChange={(e) => audio.setVolume(Number(e.target.value))} />
          </Field>
          <label className="row" style={{ gap: 8 }}>
            <input type="checkbox" checked={audio.muted} onChange={(e) => audio.setMuted(e.target.checked)} />
            {t('settings.muted')}
          </label>
          <label className="row" style={{ gap: 8 }}>
            <input
              type="checkbox"
              checked={audio.ambientEnabled}
              onChange={(e) => {
                audio.ambientEnabled = e.target.checked;
                if (!e.target.checked) audio.stopAmbient();
                audio.setVolume(audio.volume);
              }}
            />
            {t('settings.ambient')}
          </label>
          <div>
            <Button
              onClick={async () => {
                await audio.unlock();
                audio.play('fanfare');
              }}
            >
              {t('settings.testSound')}
            </Button>
          </div>
        </section>

        <section className="panel stack">
          <h2 className={s.h2}>{t('settings.backup')}</h2>
          <p className="muted" style={{ margin: 0 }}>
            {t('settings.backupDesc')}
          </p>
          <div>
            <Button variant="primary" onClick={() => void downloadBackup(db)}>
              {t('settings.backupDownload')}
            </Button>
          </div>
          <div className="muted">{t('settings.restore')}</div>
          <FileDrop
            disabled={viewer}
            onText={(text) => {
              const v = parseBackupText(text);
              if (!v.ok) {
                toast(t(`settings.restoreErr.${v.error}`, { detail: v.detail ?? '' }), 'error');
                return;
              }
              setRestore(v.backup);
            }}
          />
          <div className={persisted ? 'muted' : 'warn'}>
            {t('settings.storage')}: {persisted ? t('settings.persisted') : t('settings.notPersisted')}
          </div>
        </section>
      </div>

      {restore ? (
        <ConfirmModal
          danger
          title={t('settings.restoreTitle')}
          body={t('settings.restoreBody', { date: date(restore.exportedAt), events: restore.stores.events.length, rounds: restore.stores.rounds.length, draws: restore.stores.draws.length })}
          confirmLabel={t('common.confirm')}
          extra={<Button onClick={() => void downloadBackup(db)}>{t('history.downloadBackup')}</Button>}
          onCancel={() => setRestore(null)}
          onConfirm={async () => {
            await restoreAll(db, restore);
            setRestore(null);
            toast(t('settings.restored'));
            await refresh();
          }}
        />
      ) : null}
    </>
  );
}
