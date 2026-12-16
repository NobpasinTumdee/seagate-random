import { describe, expect, it } from 'vitest';
import { buildWinnersExport } from './exportJson';
import { buildCsv, csvEscape, CSV_BOM, excelText, type CsvHeaders } from './exportCsv';
import { buildBackup, parseBackupText, validateBackup } from './backup';
import { extractExclusions } from '../import/exclusionParser';
import { draw, emp, round } from '../../test/fixtures';
import { stampedFileName } from '../format/datetime';

const H: CsvHeaders = { rank: 'ลำดับ', prize: 'รางวัล', prizeEn: 'Prize', name: 'ชื่อ', gid: 'GID', team: 'ทีม', job: 'ตำแหน่ง', level: 'Level', mode: 'โหมด', round: 'รอบ', status: 'สถานะ', drawnAt: 'เวลา' };
const fmt = { mode: (m: string) => m, status: (s: string) => s, date: (d: string) => d };

describe('JSON export', () => {
  const r = round({ title: 'ทองรอบใหญ่' });
  const draws = [
    draw({ winner: emp(1, { GID: '012345' }), rank: 1, prize: { type: 'gold', goldQty: 1, goldUnit: 'salung' } }),
    draw({ winner: emp(2), rank: 2, prize: { type: 'cash', cashAmount: 500 } }),
    draw({ winner: emp(3), rank: 3, status: 'forfeited' }),
  ];

  it('has the documented structure and confirmed-only default', () => {
    const out = buildWinnersExport({ eventName: 'EV', scope: 'round', draws, rounds: [r], exportedAt: new Date('2027-01-10T13:05:00Z') });
    expect(out).toMatchObject({ app: 'seagate-lucky-draw', exportedAt: '2027-01-10T13:05:00.000Z', event: 'EV', scope: 'round', totalWinners: 2 });
    expect(out.totals).toEqual({ cash: 500, goldSalung: 1, goldGram: 0, items: 0 });
    expect(out.winners[0]).toMatchObject({
      Team: 'Team 1', GID: '012345', Employee: 'Person 1', Job_Name: 'Job 1', Level: 'P2',
      prize: { type: 'gold', goldQty: 1, goldUnit: 'salung' }, prizeLabelTh: 'ทองคำ 1 สลึง', prizeLabelEn: 'Gold 1 salung',
      mode: 'batch', roundTitle: 'ทองรอบใหญ่', rank: 1, status: 'confirmed',
    });
  });

  it('can include forfeited records (not counted in totals)', () => {
    const out = buildWinnersExport({ eventName: 'EV', scope: 'event', draws, rounds: [r], exportedAt: new Date(), includeStatuses: ['confirmed', 'forfeited'] });
    expect(out.totalWinners).toBe(3);
    expect(out.totals.cash).toBe(500);
  });

  it('round-trips into the exclusion importer', () => {
    const out = buildWinnersExport({ eventName: 'EV', scope: 'event', draws, rounds: [r], exportedAt: new Date() });
    const parsed = extractExclusions(JSON.parse(JSON.stringify(out)), new Set(['012345']));
    expect(parsed).toMatchObject({ ok: true, format: 'winnersExport', matched: ['012345'] });
  });

  it('names files with Bangkok time', () => {
    expect(stampedFileName('lucky-draw-winners', new Date('2027-01-10T13:05:00Z'), 'json')).toBe('lucky-draw-winners_2027-01-10_2005.json');
  });
});

describe('CSV export', () => {
  it('escapes commas, quotes, newlines and keeps Thai', () => {
    expect(csvEscape('a,b')).toBe('"a,b"');
    expect(csvEscape('say "hi"')).toBe('"say ""hi"""');
    expect(csvEscape('line1\nline2')).toBe('"line1\nline2"');
    expect(csvEscape('ภาษาไทย')).toBe('ภาษาไทย');
  });

  it('starts with a BOM and keeps GID as Excel text', () => {
    const r = round();
    const out = buildWinnersExport({ eventName: 'EV', scope: 'event', draws: [draw({ winner: emp(1, { GID: '012345', Employee: 'สมชาย, "ใจดี"', Team: 'ทีม\nA' }) })], rounds: [r], exportedAt: new Date() });
    const csv = buildCsv(out.winners, H, fmt);
    expect(csv.startsWith(CSV_BOM)).toBe(true);
    const lines = csv.slice(1).split('\r\n');
    expect(lines[0]).toBe('ลำดับ,รางวัล,Prize,ชื่อ,GID,ทีม,ตำแหน่ง,Level,โหมด,รอบ,สถานะ,เวลา');
    expect(csv).toContain(`"${excelText('012345').replace(/"/g, '""')}"`);
    expect(excelText('012345')).toBe('="012345"');
    expect(csv).toContain('"สมชาย, ""ใจดี"""');
    expect(csv).toContain('"ทีม\nA"');
  });
});

describe('backup', () => {
  const stores = {
    events: [{ id: 'e1', name: 'EV', createdAt: 'x', isRehearsal: false, settings: round().settingsSnapshot }],
    rosters: [{ eventId: 'e1', employees: [emp(1)], importedAt: 'x', sourceFileName: 'a.json', report: { total: 1, valid: 1, duplicates: 0, invalid: 0 } }],
    exclusions: [{ eventId: 'e1', gids: ['1'], updatedAt: 'x', sources: [] }],
    rounds: [round()],
    draws: [draw({ winner: emp(1) })],
    prizePresets: [],
    meta: [{ key: 'activeEventId', value: 'e1' }],
  };

  it('round-trips through JSON', () => {
    const b = buildBackup(stores, new Date('2027-01-01T00:00:00Z'));
    const v = parseBackupText(JSON.stringify(b));
    expect(v.ok).toBe(true);
    if (v.ok) {
      expect(v.backup.stores).toEqual(stores);
      expect(v.counts.draws).toBe(1);
    }
  });

  it('rejects invalid files', () => {
    expect(parseBackupText('x')).toMatchObject({ ok: false, error: 'invalidJson' });
    expect(validateBackup({ app: 'other' })).toMatchObject({ ok: false, error: 'notBackup' });
    const b = buildBackup(stores, new Date());
    expect(validateBackup({ ...b, schemaVersion: 99 })).toMatchObject({ ok: false, error: 'newerSchema' });
    expect(validateBackup({ ...b, stores: { ...b.stores, draws: [{ nope: 1 }] } })).toMatchObject({ ok: false, error: 'badStore', detail: 'draws' });
  });
});
