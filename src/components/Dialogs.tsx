import { useState } from 'react';
import { useT } from '../i18n';
import { Button } from './Button';
import { Modal } from './Modal';
import type { DrawRecord, EligibilityDecision } from '../core/types';

export function ForfeitModal({ name, onConfirm, onCancel }: { name: string; onConfirm: (reason: string) => void; onCancel: () => void }) {
  const { t } = useT();
  const [kind, setKind] = useState<'absent' | 'declined' | 'other'>('absent');
  const [other, setOther] = useState('');
  const reason = kind === 'other' ? other.trim() : t(`forfeit.reason.${kind}`);
  return (
    <Modal
      title={t('forfeit.title', { name })}
      onClose={onCancel}
      footer={
        <>
          <Button onClick={onCancel}>{t('common.cancel')}</Button>
          <Button variant="danger" disabled={!reason} onClick={() => onConfirm(reason)}>
            {t('forfeit.confirm')}
          </Button>
        </>
      }
    >
      <div className="stack" style={{ gap: 8 }}>
        {(['absent', 'declined', 'other'] as const).map((k) => (
          <label key={k} className="row" style={{ gap: 8, cursor: 'pointer' }}>
            <input type="radio" checked={kind === k} onChange={() => setKind(k)} />
            {t(`forfeit.reason.${k}`)}
          </label>
        ))}
        {kind === 'other' ? <input autoFocus placeholder={t('forfeit.otherPlaceholder')} value={other} onChange={(e) => setOther(e.target.value)} /> : null}
      </div>
    </Modal>
  );
}

export function ConfirmModal({ title, body, confirmLabel, danger, onConfirm, onCancel, extra }: { title: string; body: React.ReactNode; confirmLabel: string; danger?: boolean; onConfirm: () => void; onCancel: () => void; extra?: React.ReactNode }) {
  const { t } = useT();
  return (
    <Modal
      title={title}
      onClose={onCancel}
      footer={
        <>
          {extra}
          <Button onClick={onCancel}>{t('common.cancel')}</Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {body}
    </Modal>
  );
}

/** Requires typing ยืนยัน or CONFIRM; offers a backup download first. */
export function TypedConfirmModal({ title, body, onConfirm, onCancel, onBackup }: { title: string; body: React.ReactNode; onConfirm: () => void; onCancel: () => void; onBackup: () => void }) {
  const { t } = useT();
  const [text, setText] = useState('');
  const ok = ['ยืนยัน', 'CONFIRM'].includes(text.trim()) || text.trim().toUpperCase() === 'CONFIRM';
  return (
    <Modal
      title={title}
      onClose={onCancel}
      footer={
        <>
          <Button onClick={onBackup}>{t('history.downloadBackup')}</Button>
          <Button onClick={onCancel}>{t('common.cancel')}</Button>
          <Button variant="danger" disabled={!ok} onClick={onConfirm}>
            {t('common.confirm')}
          </Button>
        </>
      }
    >
      <div className="stack">
        <div>{body}</div>
        <div className="warn">{t('history.backupFirst')}</div>
        <label className="stack" style={{ gap: 4 }}>
          <span className="muted">{t('common.typeToConfirm', { word: t('common.confirmWord') })}</span>
          <input value={text} onChange={(e) => setText(e.target.value)} />
        </label>
      </div>
    </Modal>
  );
}

export function ReasonModal({ title, body, placeholder, confirmLabel, onConfirm, onCancel }: { title: string; body: React.ReactNode; placeholder: string; confirmLabel: string; onConfirm: (reason: string) => void; onCancel: () => void }) {
  const { t } = useT();
  const [reason, setReason] = useState('');
  return (
    <Modal
      title={title}
      onClose={onCancel}
      footer={
        <>
          <Button onClick={onCancel}>{t('common.cancel')}</Button>
          <Button variant="danger" disabled={!reason.trim()} onClick={() => onConfirm(reason.trim())}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="stack">
        <div>{body}</div>
        <input autoFocus placeholder={placeholder} value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
    </Modal>
  );
}

/**
 * Ask-mode decisions for one or more winners. With one winner shows the single question;
 * with several, a checklist. "Apply to everyone" switches the event's repeat policy.
 */
export function PendingDecisionsModal({
  draws,
  onSave,
  corner,
}: {
  draws: DrawRecord[];
  onSave: (decisions: { drawId: string; decision: EligibilityDecision }[], applyAll: 'keep' | 'remove' | null) => void;
  corner?: boolean;
}) {
  const { t, prize } = useT();
  const [applyAll, setApplyAll] = useState(false);
  const [keep, setKeep] = useState<Record<string, boolean>>({});
  const single = draws.length === 1 ? draws[0]! : null;

  if (single) {
    const answer = (k: boolean) => onSave([{ drawId: single.id, decision: k ? 'keep' : 'remove' }], applyAll ? (k ? 'keep' : 'remove') : null);
    return (
      <Modal corner={corner} dismissable={false} title={t('pending.title')}>
        <div className="stack">
          <div>{t('pending.question', { name: single.winner.Employee })}</div>
          <div className="muted" style={{ fontSize: 'var(--fs-xs)' }}>
            {prize(single.prize)} • GID {single.winner.GID}
          </div>
          <label className="row" style={{ gap: 8, fontSize: 'var(--fs-sm)' }}>
            <input type="checkbox" checked={applyAll} onChange={(e) => setApplyAll(e.target.checked)} />
            {t('pending.applyAll')}
          </label>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <Button variant="danger" onClick={() => answer(false)}>
              {t('pending.no')}
            </Button>
            <Button variant="primary" onClick={() => answer(true)}>
              {t('pending.yes')}
            </Button>
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      dismissable={false}
      title={t('pending.title')}
      footer={
        <Button variant="primary" onClick={() => onSave(draws.map((d) => ({ drawId: d.id, decision: keep[d.id] ? 'keep' : 'remove' })), null)}>
          {t('summary.saveDecisions')}
        </Button>
      }
    >
      <div className="stack">
        <div>{t('pending.multi', { count: draws.length })}</div>
        <div className="muted">{t('summary.decisionsHint')}</div>
        <div className="row">
          <Button size="small" onClick={() => setKeep(Object.fromEntries(draws.map((d) => [d.id, true])))}>
            {t('summary.selectAll')}
          </Button>
          <Button size="small" onClick={() => setKeep({})}>
            {t('summary.selectNone')}
          </Button>
        </div>
        <div style={{ maxHeight: 340, overflow: 'auto' }}>
          {draws.map((d) => (
            <label key={d.id} className="row" style={{ gap: 8, padding: '4px 0' }}>
              <input type="checkbox" checked={!!keep[d.id]} onChange={(e) => setKeep({ ...keep, [d.id]: e.target.checked })} />
              <span>{d.winner.Employee}</span>
              <span className="muted mono">{d.winner.GID}</span>
              <span className="muted">• {prize(d.prize)}</span>
            </label>
          ))}
        </div>
      </div>
    </Modal>
  );
}
