import type { Lang } from './prizeLabel';

export const TIME_ZONE = 'Asia/Bangkok';

/** Display a stored ISO-UTC timestamp in Bangkok time (th → Buddhist calendar). */
export function formatDateTime(iso: string | undefined, lang: Lang, withSeconds = false): string {
  if (!iso) return '–';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '–';
  return new Intl.DateTimeFormat(lang === 'th' ? 'th-TH' : 'en-GB', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    ...(withSeconds ? { second: '2-digit' } : {}),
  }).format(d);
}

/** Parts of a date in Bangkok time, Gregorian, zero-padded. */
export function bangkokParts(date: Date): { y: string; m: string; d: string; hh: string; mm: string } {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  return { y: get('year'), m: get('month'), d: get('day'), hh: get('hour'), mm: get('minute') };
}

/** e.g. lucky-draw-winners_2027-01-10_2005 */
export function stampedFileName(prefix: string, date: Date, ext: string): string {
  const p = bangkokParts(date);
  return `${prefix}_${p.y}-${p.m}-${p.d}_${p.hh}${p.mm}.${ext}`;
}
