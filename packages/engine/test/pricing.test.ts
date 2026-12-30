import { describe, expect, it } from 'vitest';
import { billingDayIntervals, computeStatement } from '../src/index.js';
import {
  dayInput,
  errorCode,
  NO_CHARGES,
  pricesFor,
  readingsFor,
  STANDARD_TARIFFS,
  statement,
  version,
} from './helpers.js';

describe('billing days', () => {
  it.each([
    ['2026-01-15', 96, '2026-01-14T23:00:00.000Z'],
    ['2026-07-15', 96, '2026-07-14T22:00:00.000Z'],
    ['2026-03-29', 92, '2026-03-28T23:00:00.000Z'],
    ['2026-10-25', 100, '2026-10-24T22:00:00.000Z'],
  ])('%s has %i intervals', (day, count, firstStart) => {
    const starts = billingDayIntervals(day);
    expect(starts).toHaveLength(count);
    expect(new Set(starts).size).toBe(count);
    expect(starts[0]).toBe(firstStart);
  });
});

describe('interval pricing', () => {
  /*
   * Hand-worked example A. 0.25 kWh in each of 96 intervals = 24 kWh.
   *   energy    12 kWh × 0.08 + 12 kWh × 0.12        = 2.40
   *   fees      24 × 0.10 + 3.10 × 1 ÷ 31            = 2.50
   *   taxes     24 × 0.0205                          = 0.492
   *             19 % of (2.40 + 2.50 + 0.492)        = 1.02448
   *   total                                          = 6.41648
   */
  it('matches hand-worked example A', () => {
    const result = statement(dayInput('2026-01-15', ['0.25'], ['80', '120']));
    expect(result.usage_kwh).toBe('24');
    expect(result.average_market_price_eur_per_mwh).toBe('100');
    expect(result.usage_weighted_market_price_eur_per_mwh).toBe('100');
    expect(result.energy).toEqual({ amount_eur: '2.4', display_eur: '2.40' });
    expect(result.fees).toEqual({ amount_eur: '2.5', display_eur: '2.50' });
    expect(result.taxes).toEqual({ amount_eur: '1.51648', display_eur: '1.52' });
    expect(result.total).toEqual({ amount_eur: '6.41648', display_eur: '6.42' });
    expect(result.lines.map(({ code, amount_eur }) => [code, amount_eur])).toEqual([
      ['market_energy', '2.4'],
      ['grid_energy', '2.4'],
      ['base_fee', '0.1'],
      ['electricity_tax', '0.492'],
      ['vat', '1.02448'],
    ]);
  });

  it('prices each interval at its own market price', () => {
    const { intervals } = statement(dayInput('2026-01-15', ['0.25'], ['80', '120']));
    expect(intervals[47]).toMatchObject({ eur_per_mwh: '80', energy_cost_eur: '0.02' });
    expect(intervals[48]).toMatchObject({ eur_per_mwh: '120', energy_cost_eur: '0.03' });
  });

  it('accepts negative prices: 96 kWh × −0.05 = −4.80', () => {
    const result = statement(
      dayInput('2026-01-15', ['1'], ['-50'], { tariff_schedules: NO_CHARGES }),
    );
    expect(result.total).toEqual({ amount_eur: '-4.8', display_eur: '-4.80' });
  });

  it.each([
    ['2026-03-29', '9.2'],
    ['2026-10-25', '10'],
  ])('prices the clock-change day %s: 1 kWh per interval at 0.10', (day, total) => {
    const result = statement(dayInput(day, ['1'], ['100'], { tariff_schedules: NO_CHARGES }));
    expect(result.total.amount_eur).toBe(total);
  });

  /*
   * Hand-worked example B. 24 kWh on each of 31 January and 1 February.
   *   grid 24 × 0.10 + 24 × 0.20 = 7.20
   *   VAT  19 % of 2.40 + 20 % of 4.80 = 0.456 + 0.96 = 1.416
   */
  it('switches tariff versions mid-period, by Berlin day', () => {
    const days = ['2026-01-31', '2026-02-01'];
    const result = statement({
      ...dayInput('2026-01-31', ['0.25'], ['0']),
      period: { first_day: '2026-01-31', last_day: '2026-02-01' },
      readings: days.flatMap((day) => readingsFor(day, ['0.25'])),
      market_prices: days.flatMap((day) => pricesFor(day, ['0'])),
      tariff_schedules: [
        {
          schedule_id: 'grid',
          versions: [
            version('old', [
              { code: 'grid_energy', category: 'fee', basis: 'usage', ct_per_kwh: '10' },
              { code: 'vat', category: 'tax', basis: 'net_amount', percent: '19' },
            ], { valid_to: '2026-01-31' }),
            version('new', [
              { code: 'grid_energy', category: 'fee', basis: 'usage', ct_per_kwh: '20' },
              { code: 'vat', category: 'tax', basis: 'net_amount', percent: '20' },
            ], { valid_from: '2026-02-01' }),
          ],
        },
      ],
    });
    expect(result.fees.amount_eur).toBe('7.2');
    expect(result.taxes.amount_eur).toBe('1.416');
    expect(
      result.lines
        .filter(({ code }) => code === 'grid_energy')
        .map((line) => [line.tariff_version_id, line.first_day, line.last_day, line.amount_eur]),
    ).toEqual([
      ['old', '2026-01-31', '2026-01-31', '2.4'],
      ['new', '2026-02-01', '2026-02-01', '4.8'],
    ]);
  });

  it('charges exactly one monthly fee for a full month, and days ÷ 365 of a yearly one', () => {
    const days = Array.from({ length: 28 }, (_, index) => `2026-02-${String(index + 1).padStart(2, '0')}`);
    const result = statement({
      ...dayInput('2026-02-01', ['0'], ['100']),
      period: { first_day: '2026-02-01', last_day: '2026-02-28' },
      readings: days.flatMap((day) => readingsFor(day, ['0'])),
      market_prices: days.flatMap((day) => pricesFor(day, ['100'])),
      tariff_schedules: [
        {
          schedule_id: 'supplier',
          versions: [
            version('s', [
              { code: 'monthly', category: 'fee', basis: 'month', eur_per_month: '9.995' },
              { code: 'yearly', category: 'fee', basis: 'year', eur_per_year: '73' },
            ]),
          ],
        },
      ],
    });
    // 73 × 28 ÷ 365 = 5.60
    expect(result.lines.map(({ amount_eur }) => amount_eur)).toEqual(['0', '9.995', '5.6']);
  });

  it('charges days ÷ 366 of a yearly fee in a leap year: 73.20 ÷ 366 = 0.20', () => {
    const result = statement(
      dayInput('2028-02-29', ['0'], ['100'], {
        tariff_schedules: [
          {
            schedule_id: 's',
            versions: [
              version('s', [{ code: 'y', category: 'fee', basis: 'year', eur_per_year: '73.20' }]),
            ],
          },
        ],
      }),
    );
    expect(result.fees.amount_eur).toBe('0.2');
  });
});

describe('typed input errors', () => {
  const input = dayInput('2026-01-15', ['0.25'], ['100']);
  const [firstReading] = input.readings;
  const [firstPrice] = input.market_prices;
  if (firstReading === undefined || firstPrice === undefined) throw new Error('Empty fixture.');

  it('never substitutes a missing price', () => {
    const result = computeStatement({ ...input, market_prices: input.market_prices.slice(1) });
    expect(result).toMatchObject({
      ok: false,
      error: {
        code: 'MARKET_PRICE_MISSING',
        details: { interval_start: '2026-01-14T23:00:00.000Z' },
      },
    });
  });

  it('never substitutes a missing tariff version', () => {
    const expired = version('x', [], { valid_to: '2026-01-14' });
    const gap = [...STANDARD_TARIFFS, { schedule_id: 'levies', versions: [expired] }];
    expect(errorCode(computeStatement({ ...input, tariff_schedules: gap }))).toBe('TARIFF_VERSION_MISSING');
    expect(errorCode(computeStatement({ ...input, tariff_schedules: [] }))).toBe('TARIFF_VERSION_MISSING');
  });

  it('rejects overlapping tariff versions', () => {
    const overlap = [{ schedule_id: 'g', versions: [version('a', []), version('b', [])] }];
    expect(errorCode(computeStatement({ ...input, tariff_schedules: overlap }))).toBe(
      'TARIFF_VERSION_AMBIGUOUS',
    );
  });

  it('rejects two different prices for one interval but accepts an exact repeat', () => {
    const repeat = [...input.market_prices, { ...firstPrice, eur_per_mwh: '100.00' }];
    const conflict = [...input.market_prices, { ...firstPrice, eur_per_mwh: '101' }];
    expect(errorCode(computeStatement({ ...input, market_prices: repeat }))).toBe('none');
    expect(errorCode(computeStatement({ ...input, market_prices: conflict }))).toBe('CONFLICTING_PRICES');
  });

  it.each([
    ['a JavaScript number', { usage_kwh: JSON.parse('0.25') as string }],
    ['exponent notation', { usage_kwh: '1e3' }],
    ['NaN', { usage_kwh: 'NaN' }],
    ['an empty string', { usage_kwh: '' }],
    ['negative usage', { usage_kwh: '-1' }],
    ['an unknown status', { status: 'estimated' as 'final' }],
    ['a time off the quarter-hour', { interval_start: '2026-01-15T10:07:00Z' }],
    ['a local time', { interval_start: '2026-01-15T10:00:00+01:00' }],
    ['an impossible date', { recorded_at: '2026-02-30T00:00:00Z' }],
  ])('rejects %s', (_, change) => {
    const readings = [{ ...firstReading, ...change }];
    expect(errorCode(computeStatement({ ...input, readings }))).toBe('INVALID_INPUT');
  });

  it('rejects a reading outside the period', () => {
    const readings = [{ ...firstReading, interval_start: '2026-01-15T23:00:00Z' }];
    expect(errorCode(computeStatement({ ...input, readings }))).toBe('INPUT_OUTSIDE_PERIOD');
  });
});
