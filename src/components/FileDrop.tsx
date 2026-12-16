import { useRef, useState } from 'react';
import { useT } from '../i18n';
import s from './ui.module.css';

export function FileDrop({ onText, accept = '.json,application/json', disabled }: { onText: (text: string, fileName: string) => void; accept?: string; disabled?: boolean }) {
  const { t } = useT();
  const input = useRef<HTMLInputElement>(null);
  const [active, setActive] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const read = async (f: File | undefined) => {
    if (!f) return;
    try {
      setErr(null);
      onText(await f.text(), f.name);
    } catch {
      setErr(t('common.fileReadError'));
    }
  };

  return (
    <div
      className={`${s.drop} ${active ? s.dropActive : ''}`}
      onClick={() => !disabled && input.current?.click()}
      onDragOver={(e) => {
        e.preventDefault();
        setActive(true);
      }}
      onDragLeave={() => setActive(false)}
      onDrop={(e) => {
        e.preventDefault();
        setActive(false);
        if (!disabled) void read(e.dataTransfer.files[0]);
      }}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') input.current?.click();
      }}
    >
      {t('common.dropHere')}
      {err ? <div className="danger">{err}</div> : null}
      <input
        ref={input}
        type="file"
        accept={accept}
        hidden
        onChange={(e) => {
          void read(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
    </div>
  );
}
