import type { Employee } from '../types';
import { cleanText, isPlainObject, parseJsonText, pickFields } from './normalize';

export type RosterErrorCode = 'invalidJson' | 'notArray' | 'empty';
export type RowErrorCode = 'notObject' | 'missingGid' | 'missingName';
export type RowWarningCode = 'gidNumber' | 'emptyTeam' | 'emptyJob' | 'emptyLevel';

export interface RowError {
  row: number; // 1-based position in the source array
  code: RowErrorCode;
}

export interface RowWarning {
  row: number;
  gid: string;
  code: RowWarningCode;
}

export interface DuplicateRow {
  row: number;
  gid: string;
  name: string;
  firstRow: number;
  firstName: string;
  nameMismatch: boolean;
}

export interface RosterParseOk {
  ok: true;
  employees: Employee[];
  errors: RowError[];
  warnings: RowWarning[];
  duplicates: DuplicateRow[];
  summary: { total: number; valid: number; duplicates: number; invalid: number };
  teamCounts: { team: string; count: number }[];
}

export interface RosterParseFail {
  ok: false;
  error: RosterErrorCode;
  detail?: string;
}

export type RosterParseResult = RosterParseOk | RosterParseFail;

/** Pure: parse and validate a roster JSON file's text. */
export function parseRoster(text: string): RosterParseResult {
  const parsed = parseJsonText(text);
  if (!parsed.ok) return { ok: false, error: 'invalidJson', detail: parsed.detail };
  return validateRoster(parsed.value);
}

export function validateRoster(value: unknown): RosterParseResult {
  if (!Array.isArray(value)) return { ok: false, error: 'notArray' };
  if (value.length === 0) return { ok: false, error: 'empty' };

  const employees: Employee[] = [];
  const errors: RowError[] = [];
  const warnings: RowWarning[] = [];
  const duplicates: DuplicateRow[] = [];
  const firstByGid = new Map<string, { row: number; name: string }>();

  value.forEach((raw: unknown, i: number) => {
    const row = i + 1;
    if (!isPlainObject(raw)) {
      errors.push({ row, code: 'notObject' });
      return;
    }
    const f = pickFields(raw);
    const gid = cleanText(f.GID);
    const name = cleanText(f.Employee);
    if (!gid) {
      errors.push({ row, code: 'missingGid' });
      return;
    }
    if (!name) {
      errors.push({ row, code: 'missingName' });
      return;
    }
    const first = firstByGid.get(gid);
    if (first) {
      duplicates.push({ row, gid, name, firstRow: first.row, firstName: first.name, nameMismatch: first.name !== name });
      return;
    }
    firstByGid.set(gid, { row, name });
    if (typeof f.GID === 'number') warnings.push({ row, gid, code: 'gidNumber' });
    const emp: Employee = {
      Team: cleanText(f.Team),
      GID: gid,
      Employee: name,
      Job_Name: cleanText(f.Job_Name),
      Level: cleanText(f.Level),
    };
    if (!emp.Team) warnings.push({ row, gid, code: 'emptyTeam' });
    if (!emp.Job_Name) warnings.push({ row, gid, code: 'emptyJob' });
    if (!emp.Level) warnings.push({ row, gid, code: 'emptyLevel' });
    employees.push(emp);
  });

  return {
    ok: true,
    employees,
    errors,
    warnings,
    duplicates,
    summary: { total: value.length, valid: employees.length, duplicates: duplicates.length, invalid: errors.length },
    teamCounts: countByTeam(employees),
  };
}

export function countByTeam(employees: readonly Employee[]): { team: string; count: number }[] {
  const m = new Map<string, number>();
  for (const e of employees) m.set(e.Team, (m.get(e.Team) ?? 0) + 1);
  return [...m.entries()]
    .map(([team, count]) => ({ team, count }))
    .sort((a, b) => b.count - a.count || a.team.localeCompare(b.team));
}
