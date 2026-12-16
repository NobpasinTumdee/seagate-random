/** Collapse whitespace and trim. */
export function cleanText(v: unknown): string {
  if (v === null || v === undefined) return '';
  return String(v).replace(/\s+/g, ' ').trim();
}

/** Key normalization: case-insensitive, ignoring spaces, underscores and hyphens. */
export function normKey(k: string): string {
  return k.toLowerCase().replace(/[\s_-]+/g, '');
}

export function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

export type JsonParse = { ok: true; value: unknown } | { ok: false; detail: string };

export function parseJsonText(text: string): JsonParse {
  try {
    return { ok: true, value: JSON.parse(stripBom(text)) };
  } catch (e) {
    return { ok: false, detail: e instanceof Error ? e.message : String(e) };
  }
}

const FIELD_ALIASES: Record<string, 'Team' | 'GID' | 'Employee' | 'Job_Name' | 'Level'> = {
  team: 'Team',
  gid: 'GID',
  employee: 'Employee',
  employeename: 'Employee',
  jobname: 'Job_Name',
  level: 'Level',
};

/** Pick the five known fields from an object using tolerant key matching. First match wins. */
export function pickFields(obj: Record<string, unknown>): Partial<Record<'Team' | 'GID' | 'Employee' | 'Job_Name' | 'Level', unknown>> {
  const out: Partial<Record<'Team' | 'GID' | 'Employee' | 'Job_Name' | 'Level', unknown>> = {};
  for (const [k, v] of Object.entries(obj)) {
    const f = FIELD_ALIASES[normKey(k)];
    if (f && !(f in out)) out[f] = v;
  }
  return out;
}

export function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
