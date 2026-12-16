import { describe, expect, it } from 'vitest';
import { mergeExclusions, parseExclusions } from './exclusionParser';

const rosterGids = new Set(['001', '002', '003']);

describe('parseExclusions', () => {
  it('accepts an array of employee objects', () => {
    const r = parseExclusions(JSON.stringify([{ GID: '001', Employee: 'A' }, { gid: '999' }]), rosterGids);
    expect(r).toMatchObject({ ok: true, format: 'employees', gids: ['001', '999'], matched: ['001'], notFound: ['999'] });
  });

  it('accepts an array of GIDs (string or number)', () => {
    const r = parseExclusions('﻿["002", 3, "002", ""]', rosterGids);
    expect(r).toMatchObject({ ok: true, format: 'gids', gids: ['002', '3'], matched: ['002'], notFound: ['3'], skipped: 1 });
  });

  it("accepts this app's winners export", () => {
    const r = parseExclusions(JSON.stringify({ app: 'seagate-lucky-draw', winners: [{ GID: '003', Employee: 'C' }] }), rosterGids);
    expect(r).toMatchObject({ ok: true, format: 'winnersExport', gids: ['003'], matched: ['003'], notFound: [] });
  });

  it('rejects unknown shapes and invalid JSON', () => {
    expect(parseExclusions('{"a":1}', rosterGids)).toMatchObject({ ok: false, error: 'unknownFormat' });
    expect(parseExclusions('nope', rosterGids)).toMatchObject({ ok: false, error: 'invalidJson' });
    expect(parseExclusions('[]', rosterGids)).toMatchObject({ ok: false, error: 'empty' });
  });

  it('merges or replaces', () => {
    expect(mergeExclusions(['1', '2'], ['2', '3'], 'merge')).toEqual(['1', '2', '3']);
    expect(mergeExclusions(['1', '2'], ['2', '3'], 'replace')).toEqual(['2', '3']);
  });
});
