import { useState } from 'react';
import type { RepeatPolicy } from '../core/types';
import { changeRepeatPolicy } from '../db/repo';
import { useT } from '../i18n';
import { useAppData } from '../state/AppData';
import { Button } from '../components/Button';
import { Modal } from '../components/Modal';

/** Repeat-winner policy selector. Asks whether to apply a change to earlier winners. */
export function RepeatPolicyControl() {
  const { t } = useT();
  const { db, ctx, data, refresh, lock } = useAppData();
  const [pendingPolicy, setPendingPolicy] = useState<RepeatPolicy | null>(null);
  const current = ctx.realEvent.settings.repeatPolicy;
  const hasWinners = data.draws.some((d) => d.status === 'confirmed' || d.status === 'revealing');

  const apply = async (p: RepeatPolicy, toPrevious: boolean) => {
    await changeRepeatPolicy(db, ctx.realEvent.id, ctx.event.id, p, toPrevious);
    setPendingPolicy(null);
    await refresh();
  };

  return (
    <div className="stack" style={{ gap: 8 }}>
      {(['ask', 'exclude', 'include'] as const).map((p) => (
        <label key={p} className="row" style={{ gap: 8, cursor: 'pointer' }}>
          <input
            type="radio"
            name="repeatPolicy"
            checked={current === p}
            disabled={lock === 'viewer'}
            onChange={() => {
              if (hasWinners && p !== 'ask') setPendingPolicy(p);
              else void apply(p, false);
            }}
          />
          {t(`settings.policy.${p}`)}
        </label>
      ))}
      {pendingPolicy ? (
        <Modal
          title={t('settings.policyApplyTitle')}
          onClose={() => setPendingPolicy(null)}
          footer={
            <>
              <Button onClick={() => setPendingPolicy(null)}>{t('common.cancel')}</Button>
              <Button onClick={() => void apply(pendingPolicy, false)}>{t('settings.policyApplyNo')}</Button>
              <Button variant="primary" onClick={() => void apply(pendingPolicy, true)}>
                {t('settings.policyApplyYes')}
              </Button>
            </>
          }
        >
          <p>{t(`settings.policy.${pendingPolicy}`)}</p>
          <p>{t('settings.policyApplyBody')}</p>
        </Modal>
      ) : null}
    </div>
  );
}
