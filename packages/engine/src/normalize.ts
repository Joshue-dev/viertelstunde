import { type Decimal, parseInput, toExact, ZERO } from './decimal.js';
import { EngineError } from './errors.js';
import { billingDayIntervals, daysBetween, parseDay, parseInstant } from './time.js';
import type {
  BillingPeriod,
  Invoice,
  MarketPrice,
  MeterReading,
  StatementInput,
  TariffComponent,
  TariffSchedule,
  TariffVersion,
} from './types.js';

export interface NormalReading {
  usage: Decimal;
  status: MeterReading['status'];
  is_synthetic: boolean;
}

export interface NormalPrice {
  price: Decimal;
  is_synthetic: boolean;
}

export interface NormalComponent {
  code: string;
  category: 'fee' | 'tax';
  basis: TariffComponent['basis'];
  rate: Decimal;
}

export interface NormalVersion {
  tariff_version_id: string;
  source_url: string;
  is_synthetic: boolean;
  components: NormalComponent[];
}

/** A run of consecutive days on which the same tariff versions apply. */
export interface Segment {
  days: string[];
  versions: NormalVersion[];
}

export interface NormalInput {
  period: BillingPeriod;
  as_of: string;
  /** UTC interval starts for each billing day. */
  intervals_by_day: Map<string, string[]>;
  readings: Map<string, NormalReading>;
  prices: Map<string, NormalPrice>;
  segments: Segment[];
  invoice: { invoice_id: string; total: Decimal; is_synthetic: boolean } | null;
}

/** Checked at run time: an unknown status must never pass as final. */
const READING_STATUSES: ReadonlySet<string> = new Set(['final', 'preliminary']);

function byText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function parsePeriod(period: BillingPeriod, field: string): BillingPeriod {
  const first_day = parseDay(period.first_day, `${field}.first_day`);
  const last_day = parseDay(period.last_day, `${field}.last_day`);
  if (last_day < first_day) {
    throw new EngineError('INVALID_INPUT', `${field} ends before it starts.`, { first_day, last_day });
  }
  return { first_day, last_day };
}

function parseIntervalStart(value: string, known: ReadonlySet<string>, field: string): string {
  const start = parseInstant(value, field);
  if (!/:(00|15|30|45):00\.000Z$/.test(start)) {
    throw new EngineError('INVALID_INPUT', `${field} is not on a quarter-hour.`, { interval_start: start });
  }
  if (!known.has(start)) {
    throw new EngineError('INPUT_OUTSIDE_PERIOD', `${field} is outside the billing period.`, {
      interval_start: start,
    });
  }
  return start;
}

/** Picks the latest row per interval recorded at or before `asOf`, in any input order. */
function selectReadings(
  readings: readonly MeterReading[],
  asOf: string,
  known: ReadonlySet<string>,
): Map<string, NormalReading> {
  const latest = new Map<string, { recordedAt: string; candidates: NormalReading[] }>();
  for (const row of readings) {
    const start = parseIntervalStart(row.interval_start, known, 'reading.interval_start');
    const recordedAt = parseInstant(row.recorded_at, 'reading.recorded_at');
    const usage = parseInput(row.usage_kwh, 'reading.usage_kwh');
    if (usage.lessThan(ZERO)) {
      throw new EngineError('INVALID_INPUT', 'Usage cannot be negative.', { interval_start: start });
    }
    if (!READING_STATUSES.has(row.status)) {
      throw new EngineError('INVALID_INPUT', 'A reading must be final or preliminary.', {
        interval_start: start,
        status: row.status,
      });
    }
    if (recordedAt > asOf) {
      continue;
    }
    const candidate = { usage, status: row.status, is_synthetic: row.is_synthetic };
    const current = latest.get(start);
    if (current === undefined || recordedAt > current.recordedAt) {
      latest.set(start, { recordedAt, candidates: [candidate] });
    } else if (recordedAt === current.recordedAt) {
      current.candidates.push(candidate);
    }
  }

  const selected = new Map<string, NormalReading>();
  for (const [start, { recordedAt, candidates }] of latest) {
    const [first, ...others] = candidates;
    if (first === undefined) {
      continue;
    }
    const conflict = others.some(
      (other) =>
        !other.usage.equals(first.usage) ||
        other.status !== first.status ||
        other.is_synthetic !== first.is_synthetic,
    );
    if (conflict) {
      throw new EngineError(
        'CONFLICTING_READINGS',
        'Two different readings for one interval were recorded at the same time.',
        { interval_start: start, recorded_at: recordedAt },
      );
    }
    selected.set(start, first);
  }
  return selected;
}

function selectPrices(
  prices: readonly MarketPrice[],
  known: ReadonlySet<string>,
): Map<string, NormalPrice> {
  const selected = new Map<string, NormalPrice>();
  for (const row of prices) {
    const start = parseIntervalStart(row.interval_start, known, 'market_price.interval_start');
    const price = parseInput(row.eur_per_mwh, 'market_price.eur_per_mwh');
    const existing = selected.get(start);
    if (
      existing !== undefined &&
      (!existing.price.equals(price) || existing.is_synthetic !== row.is_synthetic)
    ) {
      throw new EngineError('CONFLICTING_PRICES', 'One interval has two different market prices.', {
        interval_start: start,
      });
    }
    selected.set(start, { price, is_synthetic: row.is_synthetic });
  }
  // No substitute is ever used, so a gap stops the calculation.
  for (const start of known) {
    if (!selected.has(start)) {
      throw new EngineError('MARKET_PRICE_MISSING', 'An interval has no market price.', {
        interval_start: start,
      });
    }
  }
  return selected;
}

function componentRate(component: TariffComponent): Decimal {
  switch (component.basis) {
    case 'usage':
      return parseInput(component.ct_per_kwh, `${component.code}.ct_per_kwh`);
    case 'month':
      return parseInput(component.eur_per_month, `${component.code}.eur_per_month`);
    case 'year':
      return parseInput(component.eur_per_year, `${component.code}.eur_per_year`);
    case 'net_amount':
      return parseInput(component.percent, `${component.code}.percent`);
  }
}

function normalizeVersion(version: TariffVersion): NormalVersion {
  const codes = new Set(version.components.map(({ code }) => code));
  if (codes.size !== version.components.length) {
    throw new EngineError('INVALID_INPUT', 'A tariff version repeats a component code.', {
      tariff_version_id: version.tariff_version_id,
    });
  }
  return {
    tariff_version_id: version.tariff_version_id,
    source_url: version.source_url,
    is_synthetic: version.is_synthetic,
    components: version.components
      .map((component) => ({
        code: component.code,
        category: component.category,
        basis: component.basis,
        rate: componentRate(component),
      }))
      .sort((a, b) => byText(a.code, b.code)),
  };
}

function versionForDay(schedule: TariffSchedule, day: string): TariffVersion {
  const valid = schedule.versions.filter(
    (version) =>
      parseDay(version.valid_from, 'tariff.valid_from') <= day &&
      (version.valid_to === null || day <= parseDay(version.valid_to, 'tariff.valid_to')),
  );
  const [version] = valid;
  if (version === undefined) {
    throw new EngineError('TARIFF_VERSION_MISSING', 'No tariff version is valid on this day.', {
      schedule_id: schedule.schedule_id,
      day,
    });
  }
  if (valid.length > 1) {
    throw new EngineError('TARIFF_VERSION_AMBIGUOUS', 'Several tariff versions are valid on this day.', {
      schedule_id: schedule.schedule_id,
      day,
    });
  }
  return version;
}

function buildSegments(schedules: readonly TariffSchedule[], days: readonly string[]): Segment[] {
  if (schedules.length === 0) {
    throw new EngineError('TARIFF_VERSION_MISSING', 'No tariff schedule was supplied.');
  }
  const ids = new Set(schedules.map(({ schedule_id }) => schedule_id));
  if (ids.size !== schedules.length) {
    throw new EngineError('INVALID_INPUT', 'A tariff schedule was supplied twice.');
  }
  const ordered = [...schedules].sort((a, b) => byText(a.schedule_id, b.schedule_id));
  const segments: Segment[] = [];
  let previous: TariffVersion[] = [];
  for (const day of days) {
    const versions = ordered.map((schedule) => versionForDay(schedule, day));
    const current = segments.at(-1);
    if (current !== undefined && versions.every((version, index) => version === previous[index])) {
      current.days.push(day);
    } else {
      segments.push({ days: [day], versions: versions.map(normalizeVersion) });
    }
    previous = versions;
  }
  return segments;
}

function normalizeInvoice(invoice: Invoice | null, period: BillingPeriod): NormalInput['invoice'] {
  if (invoice === null) {
    return null;
  }
  const { first_day, last_day } = parsePeriod(invoice, 'invoice');
  if (first_day !== period.first_day || last_day !== period.last_day) {
    throw new EngineError('INVOICE_PERIOD_MISMATCH', 'The invoice covers a different period.', {
      invoice_id: invoice.invoice_id,
    });
  }
  return {
    invoice_id: invoice.invoice_id,
    total: parseInput(invoice.total_eur, 'invoice.total_eur'),
    is_synthetic: invoice.is_synthetic,
  };
}

export function normalize(input: StatementInput): NormalInput {
  const period = parsePeriod(input.period, 'period');
  const as_of = parseInstant(input.as_of, 'as_of');
  const days = daysBetween(period.first_day, period.last_day);
  const intervals_by_day = new Map(days.map((day) => [day, billingDayIntervals(day)]));
  const known = new Set([...intervals_by_day.values()].flat());
  return {
    period,
    as_of,
    intervals_by_day,
    readings: selectReadings(input.readings, as_of, known),
    prices: selectPrices(input.market_prices, known),
    segments: buildSegments(input.tariff_schedules, days),
    invoice: normalizeInvoice(input.invoice, period),
  };
}

/**
 * What `input_hash` covers: everything that can affect the result. Readings recorded
 * after `as_of`, superseded readings and tariff versions outside the period are left
 * out, so replaying an old `as_of` after a correction gives the same hash.
 */
export function hashableInput(input: NormalInput) {
  return {
    period: { ...input.period },
    as_of: input.as_of,
    readings: [...input.readings]
      .sort(([a], [b]) => byText(a, b))
      .map(([start, { usage, status, is_synthetic }]) => [start, toExact(usage), status, is_synthetic]),
    market_prices: [...input.prices]
      .sort(([a], [b]) => byText(a, b))
      .map(([start, { price, is_synthetic }]) => [start, toExact(price), is_synthetic]),
    tariffs: input.segments.map(({ days, versions }) => ({
      days,
      versions: versions.map((version) => ({
        ...version,
        components: version.components.map((component) => ({
          ...component,
          rate: toExact(component.rate),
        })),
      })),
    })),
    invoice:
      input.invoice === null ? null : { ...input.invoice, total: toExact(input.invoice.total) },
  };
}
