import type { IntervalResult } from '@viertelstunde/engine';
import { describe, expect, it } from 'vitest';
import {
  clockTime,
  decimalText,
  eur,
  lineName,
  periodLabel,
  signedEur,
  zoneName,
} from '../src/lib/format';
import { defaultDay, groupByDay, missingRuns } from '../src/lib/intervals';

describe('amounts', () => {
  it.each([
    ['0.00', '€0.00', '€0.00'],
    ['7.48', '€7.48', '+€7.48'],
    ['-1234567.80', '−€1,234,567.80', '−€1,234,567.80'],
    [null, 'Unknown', 'Unknown'],
  ])('%s', (value, plain, signed) => {
    expect(eur(value)).toBe(plain);
    expect(signedEur(value)).toBe(signed);
  });

  it('shortens long values without passing through a JavaScript number', () => {
    expect(decimalText('9007199254740993.125', 2, 2)).toBe('9,007,199,254,740,993.13');
    expect(decimalText('-0.005', 2, 2)).toBe('−0.01');
    expect(decimalText('-0.001', 2, 2)).toBe('0.00');
    expect(decimalText('0.110', 3, 2)).toBe('0.11');
    expect(decimalText(null, 2)).toBe('Unknown');
  });

  it('keeps an unknown component readable', () => {
    expect(lineName('new_levy')).toBe('New levy');
  });
});

describe('dates', () => {
  it.each([
    ['2026-10-01', '2026-10-31', 'October 2026'],
    ['2026-02-01', '2026-02-28', 'February 2026'],
    ['2026-10-01', '2026-10-30', '1 Oct 2026 to 30 Oct 2026'],
    ['2026-09-01', '2026-10-31', '1 Sept 2026 to 31 Oct 2026'],
    ['2026-10-05', '2026-10-05', '5 Oct 2026'],
  ])('%s to %s', (first_day, last_day, label) => {
    expect(periodLabel({ first_day, last_day })).toBe(label);
  });

  it('tells the repeated hour apart', () => {
    const label = (start: string) => `${clockTime(start)} ${zoneName(start)}`;
    expect(label('2026-10-25T00:00:00Z')).toBe('02:00 CEST');
    expect(label('2026-10-25T01:00:00Z')).toBe('02:00 CET');
  });
});

describe('days', () => {
  const interval = (billing_day: string, start: string, evidence_status: IntervalResult['evidence_status']) => ({
    billing_day,
    interval_start: start,
    evidence_status,
    usage_kwh: null,
    eur_per_mwh: '1',
    energy_cost_eur: null,
    reading_is_synthetic: null,
  });

  it('opens on the weakest evidence', () => {
    const final = interval('d1', 'a', 'final');
    const preliminary = interval('d2', 'b', 'preliminary');
    const missing = interval('d3', 'c', 'missing');
    expect(defaultDay(groupByDay([final, preliminary, missing]))?.day).toBe('d3');
    expect(defaultDay(groupByDay([preliminary, final]))?.day).toBe('d2');
    expect(defaultDay(groupByDay([final]))?.day).toBe('d1');
    expect(defaultDay([])).toBeUndefined();
  });

  it('finds each unbroken run of gaps', () => {
    const statuses = ['missing', 'missing', 'final', 'missing'] as const;
    const rows = statuses.map((status, index) => interval('d', String(index), status));
    expect(missingRuns(rows)).toEqual([{ from: '0', to: '1' }, { from: '3', to: '3' }]);
  });
});
