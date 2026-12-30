import {
  attributeChange,
  billingDayIntervals,
  computeStatement,
  type Attribution,
  type EngineErrorCode,
  type EngineResult,
  type MarketPrice,
  type MeterReading,
  type Statement,
  type StatementInput,
  type TariffComponent,
  type TariffSchedule,
  type TariffVersion,
} from '../src/index.js';

export const AS_OF = '2027-01-01T00:00:00Z';
export const RECORDED_AT = '2026-12-01T00:00:00Z';

/** Repeats the values across the day in equal blocks: ['1', '2'] is half a day of each. */
function blockValue(values: readonly string[], index: number, count: number): string {
  const value = values[Math.floor((index * values.length) / count)];
  if (value === undefined) throw new Error('Test helper needs at least one value.');
  return value;
}

export function readingsFor(
  day: string,
  usage: readonly string[],
  overrides: Partial<MeterReading> = {},
): MeterReading[] {
  const starts = billingDayIntervals(day);
  return starts.map((interval_start, index) => ({
    interval_start,
    usage_kwh: blockValue(usage, index, starts.length),
    status: 'final',
    recorded_at: RECORDED_AT,
    is_synthetic: true,
    ...overrides,
  }));
}

export function pricesFor(day: string, prices: readonly string[]): MarketPrice[] {
  const starts = billingDayIntervals(day);
  return starts.map((interval_start, index) => ({
    interval_start,
    eur_per_mwh: blockValue(prices, index, starts.length),
    is_synthetic: false,
  }));
}

export function version(
  id: string,
  components: TariffComponent[],
  validity: Partial<Pick<TariffVersion, 'valid_from' | 'valid_to'>> = {},
): TariffVersion {
  return {
    tariff_version_id: id,
    valid_from: '2026-01-01',
    valid_to: null,
    source_url: `https://example.org/${id}`,
    is_synthetic: false,
    components,
    ...validity,
  };
}

export const NO_CHARGES: TariffSchedule[] = [{ schedule_id: 'none', versions: [version('none', [])] }];

export const STANDARD_TARIFFS: TariffSchedule[] = [
  {
    schedule_id: 'grid',
    versions: [
      version('grid-1', [{ code: 'grid_energy', category: 'fee', basis: 'usage', ct_per_kwh: '10' }]),
    ],
  },
  {
    schedule_id: 'supplier',
    versions: [
      version('supplier-1', [
        { code: 'base_fee', category: 'fee', basis: 'month', eur_per_month: '3.10' },
      ]),
    ],
  },
  {
    schedule_id: 'taxes',
    versions: [
      version('taxes-1', [
        { code: 'electricity_tax', category: 'tax', basis: 'usage', ct_per_kwh: '2.05' },
        { code: 'vat', category: 'tax', basis: 'net_amount', percent: '19' },
      ]),
    ],
  },
];

export function dayInput(
  day: string,
  usage: readonly string[],
  prices: readonly string[],
  overrides: Partial<StatementInput> = {},
): StatementInput {
  return {
    period: { first_day: day, last_day: day },
    as_of: AS_OF,
    readings: readingsFor(day, usage),
    market_prices: pricesFor(day, prices),
    tariff_schedules: STANDARD_TARIFFS,
    invoice: null,
    ...overrides,
  };
}

export function unwrap<T>(result: EngineResult<T>): T {
  if (!result.ok) throw new Error(`${result.error.code}: ${JSON.stringify(result.error)}`);
  return result.value;
}

export function statement(input: StatementInput): Statement {
  return unwrap(computeStatement(input));
}

export function attribution(earlier: Statement, later: Statement): Attribution {
  return unwrap(attributeChange(earlier, later));
}

export function errorCode(result: EngineResult<unknown>): EngineErrorCode | 'none' {
  return result.ok ? 'none' : result.error.code;
}
