import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { DrawRecord } from '../core/types';
import { useT } from '../i18n';

export interface PrintJob {
  eventName: string;
  roundTitle: string;
  draws: DrawRecord[];
}

const Ctx = createContext<(job: PrintJob) => void>(() => undefined);

/** Renders a white receipt sheet into .print-area and calls window.print(). */
export function PrintProvider({ children }: { children: ReactNode }) {
  const [job, setJob] = useState<PrintJob | null>(null);
  const { t, date, prize } = useT();

  useEffect(() => {
    if (!job) return;
    const after = () => setJob(null);
    window.addEventListener('afterprint', after);
    // One-shot wait for the print layout to paint, not an animation.
    // eslint-disable-next-line no-restricted-globals
    const id = requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener('afterprint', after);
    };
  }, [job]);

  const print = useCallback((j: PrintJob) => setJob(j), []);

  return (
    <Ctx.Provider value={print}>
      {children}
      {job
        ? createPortal(
            <div className="print-area print-only">
              <h1>
                {job.eventName} — {t('print.title')}
              </h1>
              <div className="print-meta">
                {t('print.round', { title: job.roundTitle })} &nbsp;•&nbsp; {t('print.printedAt', { date: date(new Date().toISOString()) })}
              </div>
              <table>
                <thead>
                  <tr>
                    <th>{t('field.rank')}</th>
                    <th>{t('field.prize')}</th>
                    <th>{t('field.employee')}</th>
                    <th>{t('field.gid')}</th>
                    <th>{t('field.team')}</th>
                    <th>{t('field.signature')}</th>
                    <th>{t('field.receivedDate')}</th>
                  </tr>
                </thead>
                <tbody>
                  {job.draws.map((d) => (
                    <tr key={d.id}>
                      <td>{d.rank}</td>
                      <td>{prize(d.prize)}</td>
                      <td>{d.winner.Employee}</td>
                      <td>{d.winner.GID}</td>
                      <td>{d.winner.Team || '–'}</td>
                      <td className="sign" />
                      <td style={{ width: '14%' }} />
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>,
            document.body,
          )
        : null}
    </Ctx.Provider>
  );
}

export function usePrint() {
  return useContext(Ctx);
}
