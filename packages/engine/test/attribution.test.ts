import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  allocateCents,
  centsToString,
  fromEngine,
  sum,
  toCents,
  toExact,
} from '../src/decimal.js';
import { attributeChange, type Amount, type Statement } from '../src/index.js';
import { attribution, dayInput, errorCode, NO_CHARGES, statement } from './helpers.js';

const EARLIER = '2026-01-15';
const LATER = '2026-01-16';

function sumOf(amounts: readonly Amount[], key: keyof Amount): string {
  return toExact(
    sum(
      amounts.map((item) => {
        const value = item[key];
        if (value === null) throw new Error('Unknown amount.');
        return fromEngine(value);
      }),
    ),
  );
}

function plain(value: string | null): string {
  if (value === null) throw new Error('Unknown amount.');
  return toExact(fromEngine(value));
}

describe('change attribution', () => {
  /*
   * Hand-worked example C. The earlier day is example A: Q0 = 24, w0 = P0 = 100.
   * Later day: 48 × 0.5 kWh at 90, then 48 × 0.25 kWh at 150.
   *   Q1 = 24 + 12 = 36, P1 = 120, cost = 24 × 0.09 + 12 × 0.15 = 3.96, w1 = 110
   *   usage   (36 − 24) × 0.100                      =  1.20
   *   price   36 × (0.120 − 0.100)                   =  0.72
   *   timing  36 × [(0.110 − 0.120) − 0]             = −0.36
   *   fees    (36 × 0.10 + 0.10) − 2.50              =  1.20
   *   taxes   36 × 0.0205 + 19 % × 8.398 − 1.51648   =  0.81714
   *   total   9.99362 − 6.41648                      =  3.57714
   * Shown: 9.99 − 6.42 = 3.57. The parts round to 3.58, so the leftover −0.01 goes to the
   * largest part. Usage and fees tie at 1.20, and usage comes first.
   */
  it('matches hand-worked example C', () => {
    const result = attribution(
      statement(dayInput(EARLIER, ['0.25'], ['80', '120'])),
      statement(dayInput(LATER, ['0.5', '0.25'], ['90', '150'])),
    );
    expect(result).toMatchObject({
      status: 'attributed',
      is_complete: true,
      energy_change: { amount_eur: '1.56', display_eur: '1.55' },
      total_change: { amount_eur: '3.57714', display_eur: '3.57' },
      components: [
        { code: 'usage', amount_eur: '1.2', display_eur: '1.19' },
        { code: 'market_price', amount_eur: '0.72', display_eur: '0.72' },
        { code: 'timing', amount_eur: '-0.36', display_eur: '-0.36' },
        { code: 'fees', amount_eur: '1.2', display_eur: '1.20' },
        { code: 'taxes', amount_eur: '0.81714', display_eur: '0.82' },
      ],
    });
    expect(result.split_order_disclosure).toContain('by convention');
  });

  it.each([
    ['earlier', '0', '1'],
    ['later', '1', '0'],
  ])('is not attributable when usage is zero in the %s period', (period, usage0, usage1) => {
    const result = attribution(
      statement(dayInput(EARLIER, [usage0], ['100'])),
      statement(dayInput(LATER, [usage1], ['100'])),
    );
    expect(result).toMatchObject({
      status: 'not_attributable',
      reason: 'ZERO_USAGE',
      affected_periods: [period],
    });
    expect(result).not.toHaveProperty('components');
    expect(sumOf([result.energy_change, result.fees_change, result.taxes_change], 'display_eur')).toBe(
      plain(result.total_change.display_eur),
    );
  });

  it('is not attributable without readings, and gives no total change', () => {
    const result = attribution(
      statement(dayInput(EARLIER, ['1'], ['100'], { readings: [] })),
      statement(dayInput(LATER, ['0'], ['100'])),
    );
    expect(result).toMatchObject({
      status: 'not_attributable',
      reason: 'NO_READINGS',
      affected_periods: ['earlier'],
      is_complete: false,
      total_change: { amount_eur: null, display_eur: null },
    });
  });

  it('marks the split incomplete when a reading is missing', () => {
    const later = dayInput(LATER, ['1'], ['100']);
    const result = attribution(
      statement(dayInput(EARLIER, ['1'], ['100'])),
      statement({ ...later, readings: later.readings.slice(1) }),
    );
    expect(result).toMatchObject({
      status: 'attributed',
      is_complete: false,
      evidence_status: 'missing',
      is_synthetic: true,
    });
  });

  it('rejects periods in the wrong order', () => {
    const earlier = statement(dayInput(EARLIER, ['1'], ['100']));
    const later = statement(dayInput(LATER, ['1'], ['100']));
    expect(errorCode(attributeChange(later, earlier))).toBe('PERIODS_NOT_ORDERED');
    expect(errorCode(attributeChange(earlier, earlier))).toBe('PERIODS_NOT_ORDERED');
  });

  it('fails when the timing formula disagrees with the remainder', () => {
    const earlier = statement(dayInput(EARLIER, ['1'], ['100']));
    const later = statement(dayInput(LATER, ['1'], ['110']));
    const tampered: Statement = { ...later, usage_weighted_market_price_eur_per_mwh: '110.001' };
    expect(errorCode(attributeChange(earlier, tampered))).toBe('ATTRIBUTION_CHECK_FAILED');
  });
});

describe('sums hold exactly for any input', () => {
  // Values are generated as whole thousandths and written as decimal strings.
  const decimal = (min: number, max: number) =>
    fc.integer({ min, max }).map((thousandths) => {
      const digits = String(Math.abs(thousandths)).padStart(4, '0');
      return `${thousandths < 0 ? '-' : ''}${digits.slice(0, -3)}.${digits.slice(-3)}`;
    });
  const usage = fc.array(decimal(0, 5_000), { minLength: 1, maxLength: 8 });
  const prices = fc.array(decimal(-500_000, 1_000_000), { minLength: 1, maxLength: 8 });

  it('for statements and attributions, exact and as displayed', async () => {
    let attributed = 0;
    await fc.assert(
      fc.property(usage, prices, usage, prices, fc.boolean(), (u0, p0, u1, p1, withCharges) => {
        const charges = withCharges ? {} : { tariff_schedules: NO_CHARGES };
        const earlier = statement(dayInput(EARLIER, u0, p0, charges));
        const later = statement(dayInput(LATER, u1, p1, charges));
        for (const item of [earlier, later]) {
          for (const key of ['amount_eur', 'display_eur'] as const) {
            const total = plain(item.total[key]);
            expect(sumOf([item.energy, item.fees, item.taxes], key)).toBe(total);
            expect(sumOf(item.lines, key)).toBe(total);
          }
        }

        const result = attribution(earlier, later);
        expect(plain(result.total_change.display_eur)).toBe(
          toExact(
            fromEngine(plain(later.total.display_eur)).minus(
              fromEngine(plain(earlier.total.display_eur)),
            ),
          ),
        );
        if (result.status !== 'attributed') return;
        attributed += 1;
        for (const key of ['amount_eur', 'display_eur'] as const) {
          expect(sumOf(result.components, key)).toBe(plain(result.total_change[key]));
          expect(sumOf(result.components.slice(0, 3), key)).toBe(plain(result.energy_change[key]));
        }
      }),
      { numRuns: 200 },
    );
    expect(attributed).toBeGreaterThan(100);
  });
});

describe('rounding to cents', () => {
  it.each([
    ['0.005', '0.01'],
    ['-0.005', '-0.01'],
    ['0.0049', '0.00'],
    ['-0.0049', '0.00'],
    ['1.115', '1.12'],
    ['0.004999999999999999999999', '0.01'],
  ])('%s → %s', (value, expected) => {
    expect(centsToString(toCents(fromEngine(value)))).toBe(expected);
  });

  const allocate = (target: string, values: (string | null)[]) =>
    allocateCents(
      fromEngine(target),
      values.map((value) => (value === null ? null : fromEngine(value))),
    ).map((value) => (value === null ? null : centsToString(value)));

  it('gives leftover cents to the largest component by absolute value', () => {
    // 1.004 + 2.004 − 5.004 = −1.996 → −2.00, but the parts round to −2.00 already.
    expect(allocate('-2.00', ['1.004', '2.004', '-5.004'])).toEqual(['1.00', '2.00', '-5.00']);
    // 0.333 × 2 + 0.334 = 1.00, but the parts round to 0.99.
    expect(allocate('1.00', ['0.333', '0.333', '0.334'])).toEqual(['0.33', '0.33', '0.34']);
    // 1.004 − 3.004 + 1.004 = −0.996 → −1.00; 1.006 − 3.006 + 1.006 = −0.994 → −0.99.
    expect(allocate('-0.99', ['1.006', '-3.006', '1.006'])).toEqual(['1.01', '-3.01', '1.01']);
    expect(allocate('0.01', ['0.004', '-0.0045', '0.0055'])).toEqual(['0.00', '0.00', '0.01']);
    expect(allocate('3.01', ['1.004', '-0.001', '2.0045'])).toEqual(['1.00', '0.00', '2.01']);
  });

  it('gives a tie to the first component and leaves unknown ones unknown', () => {
    expect(allocate('0.01', [null, '0.004', '-0.004', '0.004'])).toEqual([null, '0.01', '0.00', '0.00']);
  });
});
