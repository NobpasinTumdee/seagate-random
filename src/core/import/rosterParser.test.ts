import { describe, expect, it } from 'vitest';
import { parseRoster } from './rosterParser';

const row = (o: Record<string, unknown>) => ({ Team: 'A', GID: '000123', Employee: 'John Doe', Job_Name: 'Engineer II', Level: 'P2', ...o });

describe('parseRoster', () => {
  it('strips a UTF-8 BOM', () => {
    const r = parseRoster('﻿' + JSON.stringify([row({})]));
    expect(r.ok).toBe(true);
  });

  it('reports invalid JSON readably', () => {
    const r = parseRoster('[{"GID": }');
    expect(r).toMatchObject({ ok: false, error: 'invalidJson' });
    if (!r.ok) expect(r.detail).toBeTruthy();
  });

  it('rejects non-arrays and empty arrays', () => {
    expect(parseRoster('{"a":1}')).toMatchObject({ ok: false, error: 'notArray' });
    expect(parseRoster('[]')).toMatchObject({ ok: false, error: 'empty' });
  });

  it('keeps leading zeros in string GIDs', () => {
    const r = parseRoster(JSON.stringify([row({ GID: ' 012345 ' })]));
    if (!r.ok) throw new Error();
    expect(r.employees[0]!.GID).toBe('012345');
    expect(r.warnings.filter((w) => w.code === 'gidNumber')).toHaveLength(0);
  });

  it('converts numeric GIDs to strings with a warning', () => {
    const r = parseRoster(JSON.stringify([row({ GID: 12345 })]));
    if (!r.ok) throw new Error();
    expect(r.employees[0]!.GID).toBe('12345');
    expect(r.warnings).toContainEqual({ row: 1, gid: '12345', code: 'gidNumber' });
  });

  it('matches keys case/space/underscore-insensitively and drops unknown fields', () => {
    const r = parseRoster(JSON.stringify([{ team: 'X', gid: '1', 'EMPLOYEE ': 'A  B', 'Job Name': 'Dev', LEVEL: 'P1', extra: 'zzz' }, { TEAM: 'Y', Gid: '2', employee: 'C', job_name: 'QA', level: 'M1' }]));
    if (!r.ok) throw new Error();
    expect(r.employees).toEqual([
      { Team: 'X', GID: '1', Employee: 'A B', Job_Name: 'Dev', Level: 'P1' },
      { Team: 'Y', GID: '2', Employee: 'C', Job_Name: 'QA', Level: 'M1' },
    ]);
  });

  it('treats missing GID or name as invalid rows, empty optional fields as warnings', () => {
    const r = parseRoster(JSON.stringify([row({ GID: '' }), row({ GID: '2', Employee: '  ' }), { GID: '3', Employee: 'Z' }, 'oops']));
    if (!r.ok) throw new Error();
    expect(r.errors).toEqual([
      { row: 1, code: 'missingGid' },
      { row: 2, code: 'missingName' },
      { row: 4, code: 'notObject' },
    ]);
    expect(r.employees).toHaveLength(1);
    expect(r.warnings.map((w) => w.code).sort()).toEqual(['emptyJob', 'emptyLevel', 'emptyTeam']);
    expect(r.summary).toEqual({ total: 4, valid: 1, duplicates: 0, invalid: 3 });
  });

  it('keeps the first of duplicate GIDs and flags name mismatches', () => {
    const r = parseRoster(JSON.stringify([row({ GID: '1', Employee: 'A' }), row({ GID: '1', Employee: 'A' }), row({ GID: '1', Employee: 'B' })]));
    if (!r.ok) throw new Error();
    expect(r.employees).toHaveLength(1);
    expect(r.employees[0]!.Employee).toBe('A');
    expect(r.duplicates).toEqual([
      { row: 2, gid: '1', name: 'A', firstRow: 1, firstName: 'A', nameMismatch: false },
      { row: 3, gid: '1', name: 'B', firstRow: 1, firstName: 'A', nameMismatch: true },
    ]);
    expect(r.summary.duplicates).toBe(2);
  });

  it('counts people per team', () => {
    const r = parseRoster(JSON.stringify([row({ GID: '1', Team: 'A' }), row({ GID: '2', Team: 'B' }), row({ GID: '3', Team: 'A' })]));
    if (!r.ok) throw new Error();
    expect(r.teamCounts).toEqual([
      { team: 'A', count: 2 },
      { team: 'B', count: 1 },
    ]);
  });
});
