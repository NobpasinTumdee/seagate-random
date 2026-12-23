import type { AdvanceMode, PacingRule, PacingStyle, RevealPresetId } from '../core/types';
import { fillRemaining, pacingTemplate, resolvePacing, validatePacing, type PacingEstimate, type PacingTemplateId } from '../core/reveal/pacing';
import { SPEED_MAX, SPEED_MIN } from '../core/reveal/timing';
import { useT } from '../i18n';
import { Button, Field } from './Button';
import s from './pacing.module.css';

const PRESETS: RevealPresetId[] = ['quick', 'standard', 'epic', 'custom'];
const TEMPLATES: PacingTemplateId[] = ['graduated', 'allQuick', 'allEpic'];

export function SpeedSlider({ value, onChange, disabled, label }: { value: number; onChange: (v: number) => void; disabled?: boolean; label: string }) {
  return <input type="range" aria-label={label} min={SPEED_MIN} max={SPEED_MAX} step={0.25} value={value} disabled={disabled} onChange={(e) => onChange(Number(e.target.value))} />;
}

/** Preset + speed + advance: one rule's look, also used alone for single draws. */
export function PacingStyleFields({ value, onChange, disabled }: { value: PacingStyle; onChange: (v: PacingStyle) => void; disabled?: boolean }) {
  const { t } = useT();
  return (
    <>
      <Field label={t('pacing.preset')}>
        <select value={value.preset} disabled={disabled} onChange={(e) => onChange({ ...value, preset: e.target.value as RevealPresetId })}>
          {PRESETS.map((p) => (
            <option key={p} value={p}>
              {t(`settings.preset.${p}`)}
            </option>
          ))}
        </select>
      </Field>
      <Field label={`${t('pacing.speed')} (${value.speedMultiplier}×)`}>
        <SpeedSlider label={t('pacing.speed')} value={value.speedMultiplier} disabled={disabled} onChange={(speedMultiplier) => onChange({ ...value, speedMultiplier })} />
      </Field>
      <Field label={t('pacing.advance')}>
        <select value={value.advance} disabled={disabled} onChange={(e) => onChange({ ...value, advance: e.target.value as 'inherit' | AdvanceMode })}>
          {(['inherit', 'auto', 'space'] as const).map((a) => (
            <option key={a} value={a}>
              {t(`pacing.advance.${a}`)}
            </option>
          ))}
        </select>
      </Field>
    </>
  );
}

/** Rough duration, e.g. "about 6 min + time waiting for Space (9×)". */
export function EstimateText({ estimate }: { estimate: PacingEstimate }) {
  const { t } = useT();
  const sec = Math.round(estimate.ms / 1000);
  const time = sec < 90 ? t('pacing.sec', { n: sec }) : t('pacing.min', { n: Math.round(sec / 30) / 2 });
  return <span data-estimate>{estimate.waits ? t('pacing.estimateWait', { time, n: estimate.waits }) : t('pacing.estimate', { time })}</span>;
}

/** Short text such as "Epic · 1× · Space". */
export function usePacingLabel() {
  const { t } = useT();
  return (p: PacingStyle) => `${t(`pacing.presetShort.${p.preset}`)} · ${p.speedMultiplier}× · ${t(`pacing.advanceShort.${p.advance}`)}`;
}

/** Names the ranks that stop the rules from being used; null when everything is fine. */
export function PacingProblems({ rules, count }: { rules: PacingRule[]; count: number }) {
  const { t } = useT();
  const v = validatePacing(resolvePacing(rules, count), count);
  if (v.ok) return null;
  const list = (xs: number[]) => (xs.length > 8 ? `${xs.slice(0, 8).join(', ')}…` : xs.join(', '));
  return (
    <div className="danger" role="alert">
      {v.missing.length ? <div>{t('pacing.err.missing', { ranks: list(v.missing) })}</div> : null}
      {v.overlapping.length ? <div>{t('pacing.err.overlap', { ranks: list(v.overlapping) })}</div> : null}
      {v.badRange.length ? <div>{t('pacing.err.range')}</div> : null}
      {v.badSpeed.length ? <div>{t('pacing.err.speed')}</div> : null}
    </div>
  );
}

/**
 * Rule list by rank. `count` = number of prizes, or null when editing a template (the last rule is
 * then open-ended). Rules may be incomplete while editing; the caller checks validatePacing.
 */
export function PacingEditor({ rules, onChange, count, disabled }: { rules: PacingRule[]; onChange: (r: PacingRule[]) => void; count: number | null; disabled?: boolean }) {
  const { t } = useT();
  const set = (i: number, p: Partial<PacingRule>) => onChange(rules.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const checkCount = count ?? templateCheckCount(rules);
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div className="row">
        {TEMPLATES.map((id) => (
          <Button key={id} size="small" disabled={disabled} onClick={() => onChange(pacingTemplate(id))}>
            {t(`pacing.template.${id}`)}
          </Button>
        ))}
      </div>
      {rules.map((r, i) => {
        const unused = count !== null && r.fromRank > count;
        return (
          <div key={i} className={`${s.rule} ${unused ? s.unused : ''}`} data-pacing-rule>
            <Field label={t('pacing.from')}>
              <input type="number" min={1} className={s.rank} value={r.fromRank || ''} disabled={disabled} onChange={(e) => set(i, { fromRank: Math.floor(Number(e.target.value)) || 0 })} />
            </Field>
            <Field label={t('pacing.to')}>
              <input type="number" min={1} className={s.rank} placeholder={count === null ? t('pacing.last') : `${count}`} value={r.toRank ?? ''} disabled={disabled} onChange={(e) => set(i, { toRank: e.target.value === '' ? null : Math.floor(Number(e.target.value)) || 0 })} />
            </Field>
            <PacingStyleFields value={r} disabled={disabled} onChange={(v) => set(i, v)} />
            <Button size="small" variant="ghost" title={t('pacing.remove')} disabled={disabled || rules.length === 1} onClick={() => onChange(rules.filter((_, j) => j !== i))}>
              ×
            </Button>
            {unused ? <span className="muted">{t('pacing.unused')}</span> : null}
          </div>
        );
      })}
      <div className="row">
        <Button size="small" disabled={disabled} onClick={() => onChange([...rules, { fromRank: 0, toRank: null, preset: 'quick', speedMultiplier: 1, advance: 'inherit' }])}>
          + {t('pacing.add')}
        </Button>
        <Button size="small" disabled={disabled || !validatePacing(resolvePacing(rules, checkCount), checkCount).missing.length} onClick={() => onChange(fillRemaining(rules, checkCount))}>
          {t('pacing.fill')}
        </Button>
        <span className="muted">{t('pacing.lastHint')}</span>
      </div>
      <PacingProblems rules={rules} count={checkCount} />
    </div>
  );
}

/** A template has no prize count, so check it one rank past the highest number it mentions. */
export function templateCheckCount(rules: readonly PacingRule[]): number {
  return Math.min(501, Math.max(1, ...rules.flatMap((r) => [r.fromRank, r.toRank ?? 0])) + 1);
}
