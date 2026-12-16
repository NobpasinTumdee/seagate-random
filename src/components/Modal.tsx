import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import s from './ui.module.css';

let openCount = 0;
/** True while any in-app modal is open — stage shortcuts are suspended. */
export function isModalOpen(): boolean {
  return openCount > 0;
}

export interface ModalProps {
  title?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  onClose?: () => void;
  /** Esc / backdrop closes only when true. */
  dismissable?: boolean;
  wide?: boolean;
  corner?: boolean;
}

export function Modal({ title, children, footer, onClose, dismissable = true, wide, corner }: ModalProps) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    openCount++;
    const prev = document.activeElement as HTMLElement | null;
    const first = ref.current?.querySelector<HTMLElement>('input, select, textarea, button');
    first?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dismissable) {
        e.stopPropagation();
        closeRef.current?.();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      openCount--;
      window.removeEventListener('keydown', onKey, true);
      prev?.focus?.();
    };
  }, [dismissable]);

  return createPortal(
    <div
      className={`${s.overlay} ${corner ? s.overlayCorner : ''}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && dismissable) onClose?.();
      }}
    >
      <div className={`${s.modal} ${wide ? s.wide : ''}`} ref={ref} role="dialog" aria-modal="true">
        {title ? <h2 className={s.modalTitle}>{title}</h2> : null}
        {children}
        {footer ? <div className={s.modalFooter}>{footer}</div> : null}
      </div>
    </div>,
    document.body,
  );
}
