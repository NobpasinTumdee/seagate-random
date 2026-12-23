import { useState } from 'react';
import type { AdvanceMode, EventSettings, PacingRule, StageKind, StageTiming } from '../core/types';
import { defaultSingleStyle, estimateRound, pacingTemplate, resolvePacing, validatePacing } from '../core/reveal/pacing';
import { defaultStageTimings, getStageDurationMs, HOLD_MAX_MS, STAGE_KINDS } from '../core/reveal/timing';
import { audio } from '../audio/AudioEngine';
import { Button, Segmented } from '../components/Button';
import { EstimateText, PacingEditor, PacingStyleFields, SpeedSlider, templateCheckCount } from '../components/PacingEditor';
import { useT } from '../i18n';
import { useAppData } from '../state/AppData';
import { StagePreview } from './StagePreview';
import ps from '../components/pacing.module.css';
import s from './pages.module.css';

/** Settings → Animation: speed and advance per stage, and the starting pacing of new rounds. */
export function AnimationSettings({ st, patch, viewer }: { st: EventSettings; patch: (p: Partial<EventSettings>) => void; viewer: boolean }) {
  const { t, num } = useT();
  const { eligible } = useAppData();
  const [preview, setPreview] = useState<StageKind | null>(null);
  // Rules being typed may be incomplete; only complete ones are saved.
  const [draft, setDraft] = useState<PacingRule[] | null>(null);
  const rules = draft ?? st.defaultBatchPacing;

  const setStage = (k: StageKind, p: Partial<StageTiming>) => patch({ stageTimings: { ...st.stageTimings, [k]: { ...st.stageTimings[k], ...p } } });
  const allAdvance = (advance: AdvanceMode) => patch({ stageTimings: Object.fromEntries(STAGE_KINDS.map((k) => [k, { ...st.stageTimings[k], advance }])) as EventSettings['stageTimings'] });
  const editRules = (next: PacingRule[]) => {
    const n = templateCheckCount(next);
    const ok = validatePacing(resolvePacing(next, n), n).ok;
    setDraft(ok ? null : next);
    if (ok) patch({ defaultBatchPacing: next });
  };

  return (
    <div className="stack">
      <div className="muted">{t('anim.nextRound')}</div>
      <section className="panel stack">
        <h2 className={s.h2}>{t('anim.perStage')}</h2>
        <div className="row">
          <Button size="small" disabled={viewer} onClick={() => allAdvance('auto')}>
            {t('anim.allAuto')}
          </Button>
          <Button size="small" disabled={viewer} onClick={() => allAdvance('space')}>
            {t('anim.allSpace')}
          </Button>
          <Button size="small" disabled={viewer} onClick={() => patch({ stageTimings: defaultStageTimings() })}>
            {t('anim.reset')}
          </Button>
        </div>
        <div className={s.tableWrap} style={{ maxHeight: 'none' }}>
          <table className={ps.stageTable}>
            <thead>
              <tr>
                <th>{t('anim.stage')}</th>
                <th>{t('anim.speed')}</th>
                <th>{t('anim.advance')}</th>
                <th>{t('anim.hold')}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {STAGE_KINDS.map((k) => {
                const v = st.stageTimings[k];
                const sec = num(Math.round(getStageDurationMs(k, 'standard', v.speed) / 100) / 10);
                return (
                  <tr key={k} data-stage={k}>
                    <td>{t(`anim.stage.${k}`)}</td>
                    <td>
                      <div className="row" style={{ flexWrap: 'nowrap' }}>
                        <SpeedSlider label={`${t('anim.speed')}: ${t(`anim.stage.${k}`)}`} value={v.speed} disabled={viewer} onChange={(speed) => setStage(k, { speed })} />
                        <span style={{ whiteSpace: 'nowrap', minWidth: 170 }}>{t('anim.speedLabel', { speed: v.speed, sec })}</span>
                      </div>
                    </td>
                    {k === 'final' ? (
                      <td colSpan={2} className="muted">
                        {t('anim.finalNote')}
                      </td>
                    ) : (
                      <>
                        <td>
                          <Segmented
                            value={v.advance}
                            disabled={viewer}
                            onChange={(advance) => setStage(k, { advance })}
                            options={[
                              { value: 'auto', label: t('anim.auto') },
                              { value: 'space', label: t('anim.space') },
                            ]}
                          />
                        </td>
                        <td>
                          {v.advance === 'auto' ? (
                            <label className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                              <input type="number" aria-label={t('anim.hold')} min={0} max={HOLD_MAX_MS / 1000} step={0.5} style={{ width: 76 }} value={v.holdAfterMs / 1000} disabled={viewer} onChange={(e) => setStage(k, { holdAfterMs: Math.min(HOLD_MAX_MS, Math.max(0, Number(e.target.value) * 1000 || 0)) })} />
                              {t('anim.sec')}
                            </label>
                          ) : null}
                        </td>
                      </>
                    )}
                    <td>
                      <Button
                        size="small"
                        onClick={() => {
                          void audio.unlock();
                          setPreview(k);
                        }}
                      >
                        ▶ {t('anim.preview')}
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel stack">
        <h2 className={s.h2}>{t('anim.roundDefaults')}</h2>
        <b>{t('prepare.single')}</b>
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <PacingStyleFields value={st.defaultSinglePacing} disabled={viewer} onChange={(defaultSinglePacing) => patch({ defaultSinglePacing })} />
        </div>
        <div className="muted">
          <EstimateText estimate={estimateRound([{ fromRank: 1, toRank: 1, ...st.defaultSinglePacing }], 1, 'single', st)} />
        </div>
        <b>{t('prepare.batch')}</b>
        <PacingEditor rules={rules} count={null} disabled={viewer} onChange={editRules} />
        {draft ? <div className="warn">{t('anim.notSaved')}</div> : null}
        <div className="muted">
          {t('anim.example10')} <EstimateText estimate={estimateRound(rules, 10, 'batch', st)} />
        </div>
        <div>
          <Button
            size="small"
            disabled={viewer}
            onClick={() => {
              setDraft(null);
              patch({ defaultSinglePacing: defaultSingleStyle(), defaultBatchPacing: pacingTemplate('graduated') });
            }}
          >
            {t('anim.resetRounds')}
          </Button>
        </div>
      </section>

      {preview ? <StagePreview key={preview} stage={preview} roster={eligible} settings={st} onClose={() => setPreview(null)} /> : null}
    </div>
  );
}
