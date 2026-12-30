import { describe, expect, it } from 'vitest';
import { computeStatement, type MeterReading } from '../src/index.js';
import { dayInput, errorCode, NO_CHARGES, statement } from './helpers.js';

const DAY = '2026-01-15';
const input = dayInput(DAY, ['1'], ['100'], { tariff_schedules: NO_CHARGES });

function changeFirst(change: Partial<MeterReading>): MeterReading {
  const [first] = input.readings;
  if (first === undefined) throw new Error('Empty fixture.');
  return { ...first, ...change };
}

describe('evidence status', () => {
  it('reports a gap instead of zero usage', () => {
    const result = statement({ ...input, readings: input.readings.slice(1) });
    expect(result.intervals[0]).toMatchObject({
      evidence_status: 'missing',
      usage_kwh: null,
      energy_cost_eur: null,
      reading_is_synthetic: null,
    });
    expect(result).toMatchObject({ is_complete: false, evidence_status: 'missing', usage_kwh: '95' });
    expect(result.evidence.missing).toEqual({
      interval_count: 1,
      usage_kwh: null,
      energy_cost_eur: null,
    });
  });

  it('distinguishes a reading of zero from a missing one', () => {
    const result = statement({
      ...input,
      readings: [changeFirst({ usage_kwh: '0' }), ...input.readings.slice(1)],
    });
    expect(result.intervals[0]).toMatchObject({ evidence_status: 'final', usage_kwh: '0' });
    expect(result.is_complete).toBe(true);
  });

  it('gives no usage or energy amount when there are no readings at all', () => {
    const result = statement({ ...input, readings: [] });
    expect(result.usage_kwh).toBeNull();
    expect(result.energy).toEqual({ amount_eur: null, display_eur: null });
    expect(result.total).toEqual({ amount_eur: null, display_eur: null });
  });

  it('splits totals by the status they rest on', () => {
    const readings = input.readings.map(
      (reading, index): MeterReading => ({ ...reading, status: index < 24 ? 'preliminary' : 'final' }),
    );
    const result = statement({ ...input, readings });
    expect(result).toMatchObject({ evidence_status: 'preliminary', is_complete: true });
    expect(result.evidence).toMatchObject({
      final: { interval_count: 72, usage_kwh: '72', energy_cost_eur: '7.2' },
      preliminary: { interval_count: 24, usage_kwh: '24', energy_cost_eur: '2.4' },
      missing: { interval_count: 0 },
    });
    expect(result.lines[0]).toMatchObject({
      evidence_status: 'preliminary',
      interval_counts: { final: 72, preliminary: 24, missing: 0 },
    });
  });

  it('carries synthetic flags from the inputs', () => {
    expect(statement(input)).toMatchObject({
      is_synthetic: true,
      synthetic_inputs: ['meter_readings'],
    });
    const real = input.readings.map((reading) => ({ ...reading, is_synthetic: false }));
    expect(statement({ ...input, readings: real })).toMatchObject({
      is_synthetic: false,
      synthetic_inputs: [],
    });
  });
});

describe('corrected readings', () => {
  const correction = changeFirst({ usage_kwh: '3', recorded_at: '2026-12-15T00:00:00Z' });
  const corrected = { ...input, readings: [...input.readings, correction] };

  it('uses the latest reading recorded at or before as_of', () => {
    expect(statement(corrected).usage_kwh).toBe('98');
    expect(statement({ ...corrected, as_of: '2026-12-15T00:00:00Z' }).usage_kwh).toBe('98');
    expect(statement({ ...corrected, as_of: '2026-12-14T23:59:59.999Z' }).usage_kwh).toBe('96');
  });

  it('gives the same statement for repeated and out-of-order rows', () => {
    const shuffled = [correction, ...input.readings].reverse();
    expect(statement({ ...corrected, readings: [...shuffled, correction] })).toEqual(statement(corrected));
  });

  it('rejects different readings recorded at the same time', () => {
    const readings = [...input.readings, changeFirst({ usage_kwh: '2' })];
    expect(errorCode(computeStatement({ ...input, readings }))).toBe('CONFLICTING_READINGS');
  });

  it('ignores a conflict that a later reading has replaced', () => {
    const readings = [...corrected.readings, changeFirst({ usage_kwh: '2' })];
    expect(statement({ ...input, readings }).usage_kwh).toBe('98');
  });
});

describe('input hash', () => {
  const { input_hash } = statement(input);

  it('is stable when an old as_of is replayed after a correction', () => {
    const late = changeFirst({ usage_kwh: '3', recorded_at: '2027-02-01T00:00:00Z' });
    expect(statement({ ...input, readings: [...input.readings, late] })).toEqual(statement(input));
  });

  it('ignores row order and trailing zeros', () => {
    const market_prices = input.market_prices
      .map((price) => ({ ...price, eur_per_mwh: '100.000' }))
      .reverse();
    expect(statement({ ...input, market_prices }).input_hash).toBe(input_hash);
  });

  it.each([
    ['usage', { readings: [changeFirst({ usage_kwh: '1.001' }), ...input.readings.slice(1)] }],
    ['status', { readings: [changeFirst({ status: 'preliminary' }), ...input.readings.slice(1)] }],
    ['a gap', { readings: input.readings.slice(1) }],
    ['as_of', { as_of: '2027-01-02T00:00:00Z' }],
    ['price', { market_prices: input.market_prices.map((p) => ({ ...p, eur_per_mwh: '101' })) }],
    ['tariff', { tariff_schedules: dayInput(DAY, ['1'], ['1']).tariff_schedules }],
    [
      'invoice',
      {
        invoice: {
          invoice_id: 'i',
          first_day: DAY,
          last_day: DAY,
          total_eur: '9.60',
          is_synthetic: true,
        },
      },
    ],
  ])('changes with %s', (_, change) => {
    expect(statement({ ...input, ...change }).input_hash).not.toBe(input_hash);
  });

  it('does not modify its input and always gives the same result', () => {
    const before = structuredClone(input);
    expect(statement(input)).toEqual(statement(input));
    expect(input).toEqual(before);
  });
});
