import { cleanText, isPlainObject, parseJsonText, pickFields } from './normalize';

export type ExclusionFormat = 'employees' | 'gids' | 'winnersExport';
export type ExclusionErrorCode = 'invalidJson' | 'unknownFormat' | 'empty';

export interface ExclusionParseOk {
  ok: true;
  format: ExclusionFormat;
  gids: string[];
  matched: string[];
  notFound: string[];
  skipped: number;
}

export interface ExclusionParseFail {
  ok: false;
  error: ExclusionErrorCode;
  detail?: string;
}

export type ExclusionParseResult = ExclusionParseOk | ExclusionParseFail;

/**
 * Pure. Accepts:
 *  1) array of Employee-like objects
 *  2) array of GIDs (string | number)
 *  3) this app's winners export ({ winners: [{ GID }] })
 */
export function parseExclusions(text: string, rosterGids: ReadonlySet<string>): ExclusionParseResult {
  const parsed = parseJsonText(text);
  if (!parsed.ok) return { ok: false, error: 'invalidJson', detail: parsed.detail };
  return extractExclusions(parsed.value, rosterGids);
}

export function extractExclusions(value: unknown, rosterGids: ReadonlySet<string>): ExclusionParseResult {
  let format: ExclusionFormat;
  let items: unknown[];
  if (isPlainObject(value) && Array.isArray(value.winners)) {
    format = 'winnersExport';
    items = value.winners;
  } else if (Array.isArray(value)) {
    items = value;
    format = items.some((x) => isPlainObject(x)) ? 'employees' : 'gids';
  } else {
    return { ok: false, error: 'unknownFormat' };
  }

  const out: string[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  for (const it of items) {
    let gid = '';
    if (typeof it === 'string' || typeof it === 'number') gid = cleanText(it);
    else if (isPlainObject(it)) gid = cleanText(pickFields(it).GID);
    if (!gid) {
      skipped++;
      continue;
    }
    if (seen.has(gid)) continue;
    seen.add(gid);
    out.push(gid);
  }
  if (out.length === 0) return { ok: false, error: 'empty' };
  const matched = out.filter((g) => rosterGids.has(g));
  const notFound = out.filter((g) => !rosterGids.has(g));
  return { ok: true, format, gids: out, matched, notFound, skipped };
}

export function mergeExclusions(existing: readonly string[], incoming: readonly string[], mode: 'merge' | 'replace'): string[] {
  if (mode === 'replace') return [...new Set(incoming)];
  return [...new Set([...existing, ...incoming])];
}
