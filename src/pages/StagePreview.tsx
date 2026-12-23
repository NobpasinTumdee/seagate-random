import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Employee, EventSettings, StageKind } from '../core/types';
import { mulberry32 } from '../core/reveal/fxRng';
import { buildPreviewPlan } from '../core/reveal/previewPlan';
import { createPressGuard } from '../core/reveal/playerMachine';
import { Button } from '../components/Button';
import { Background } from '../fx/Background';
import { useT } from '../i18n';
import { RevealPlayer, type RevealController } from '../stage/RevealPlayer';
import s from '../components/pacing.module.css';

/** Plays one stage exactly as the Stage would, with a mock winner. Has no access to the DB. */
export function StagePreview({ stage, roster, settings, onClose }: { stage: StageKind; roster: Employee[]; settings: EventSettings; onClose: () => void }) {
  const { t } = useT();
  const [plan] = useState(() => buildPreviewPlan(stage, roster, settings, mulberry32(Date.now())));
  const player = useRef<RevealController>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const guard = createPressGuard();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
      else if ([' ', 'Enter', 'PageDown', 'ArrowRight'].includes(e.key)) {
        if (guard(e.repeat, performance.now())) player.current?.next();
      } else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  return createPortal(
    <div className={s.preview} data-preview={stage}>
      <Background quality={settings.effectsQuality} intensity={0.6} />
      <RevealPlayer ref={player} plan={plan} prize={{ type: 'cash', cashAmount: 5000 }} winner={plan.winner} quality={settings.effectsQuality} startAtFinal={false} onEnd={onClose} />
      <div className={s.previewBar}>
        <span className={s.previewBadge}>{t('anim.previewBadge')}</span>
        <Button size="small" onClick={onClose}>
          {t('common.close')} (Esc)
        </Button>
      </div>
    </div>,
    document.body,
  );
}
