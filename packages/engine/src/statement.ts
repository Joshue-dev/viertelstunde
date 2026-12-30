import { amount, amountsWithin, minus, sumKnown, weakest } from './amounts.js';
import {
  type Decimal,
  divide,
  fromCount,
  HUNDRED,
  parseInput,
  sum,
  THOUSAND,
  toCents,
  toEurPerKwh,
  toExact,
  ZERO,
} from './decimal.js';
import { type EngineResult, toResult } from './errors.js';
import { hashJson } from './hash.js';
import {
  hashableInput,
  normalize,
  type NormalComponent,
  type NormalInput,
  type NormalVersion,
  type Segment,
} from './normalize.js';
import { daysInMonth, daysInYear } from './time.js';
import type {
  EvidenceShare,
  EvidenceStatus,
  IntervalCounts,
  IntervalResult,
  Reconciliation,
  Statement,
  StatementInput,
  StatementLine,
  SyntheticInput,
} from './types.js';
import { ENGINE_VERSION } from './version.js';

/** A difference of up to this amount counts as reconciled. It is still shown. */
export const RECONCILIATION_TOLERANCE_EUR = '0.01';

interface PricedInterval {
  start: string;
  day: string;
  status: EvidenceStatus;
  usage: Decimal | null;
  price: Decimal;
  cost: Decimal | null;
  readingIsSynthetic: boolean | null;
}

type DraftLine = Omit<StatementLine, 'amount_eur' | 'display_eur'> & { value: Decimal | null };

function priceIntervals(input: NormalInput): PricedInterval[] {
  const priced: PricedInterval[] = [];
  for (const [day, starts] of input.intervals_by_day) {
    for (const start of starts) {
      const price = input.prices.get(start)?.price;
      if (price === undefined) {
        throw new Error(`Unreachable: normalize() accepted a missing price at ${start}.`);
      }
      const reading = input.readings.get(start);
      priced.push({
        start,
        day,
        price,
        status: reading?.status ?? 'missing',
        usage: reading?.usage ?? null,
        cost: reading === undefined ? null : reading.usage.times(toEurPerKwh(price, 'eur_per_mwh')),
        readingIsSynthetic: reading?.is_synthetic ?? null,
      });
    }
  }
  return priced;
}

function countIntervals(intervals: readonly PricedInterval[]): IntervalCounts {
  const counts: IntervalCounts = { final: 0, preliminary: 0, missing: 0 };
  for (const { status } of intervals) {
    counts[status] += 1;
  }
  return counts;
}

function weightedPrice(cost: Decimal | null, usage: Decimal | null): Decimal | null {
  return cost === null || usage === null || usage.isZero()
    ? null
    : divide(cost.times(THOUSAND), usage);
}

/** Charges rate × days ÷ days in the month or year. Dividing last keeps full periods exact. */
function standingCharge(rate: Decimal, days: readonly string[], basis: 'month' | 'year'): Decimal {
  const groups = new Map<string, { count: number; length: number }>();
  for (const day of days) {
    const key = basis === 'month' ? day.slice(0, 7) : day.slice(0, 4);
    const group = groups.get(key) ?? {
      count: 0,
      length: basis === 'month' ? daysInMonth(day) : daysInYear(day),
    };
    group.count += 1;
    groups.set(key, group);
  }
  return sum(
    [...groups.values()].map(({ count, length }) =>
      divide(rate.times(fromCount(count)), fromCount(length)),
    ),
  );
}

const RATE_UNITS = {
  usage: 'ct_per_kwh',
  month: 'eur_per_month',
  year: 'eur_per_year',
  net_amount: 'percent',
} as const;

function segmentLines(segment: Segment, intervals: readonly PricedInterval[]): DraftLine[] {
  const usage = sumKnown(intervals.map((interval) => interval.usage));
  const cost = sumKnown(intervals.map((interval) => interval.cost));
  const span = { first_day: segment.days[0] ?? '', last_day: segment.days.at(-1) ?? '' };
  const measured = {
    evidence_status: weakest(intervals.map(({ status }) => status)),
    interval_counts: countIntervals(intervals),
  };
  const averagePrice = weightedPrice(cost, usage);

  const lines: DraftLine[] = [
    {
      code: 'market_energy',
      category: 'energy',
      tariff_version_id: null,
      source_url: null,
      ...span,
      quantity: usage === null ? null : toExact(usage),
      quantity_unit: 'kwh',
      rate: averagePrice === null ? null : toExact(averagePrice),
      rate_unit: 'eur_per_mwh',
      ...measured,
      value: cost,
    },
  ];

  const describe = (version: NormalVersion, component: NormalComponent) => ({
    code: component.code,
    category: component.category,
    tariff_version_id: version.tariff_version_id,
    source_url: version.source_url,
    ...span,
    rate: toExact(component.rate),
    rate_unit: RATE_UNITS[component.basis],
  });
  const components = segment.versions.flatMap((version) =>
    version.components.map((component) => ({ version, component })),
  );

  for (const { version, component } of components) {
    if (component.basis === 'usage') {
      lines.push({
        ...describe(version, component),
        quantity: usage === null ? null : toExact(usage),
        quantity_unit: 'kwh',
        ...measured,
        value: usage === null ? null : usage.times(toEurPerKwh(component.rate, 'ct_per_kwh')),
      });
    } else if (component.basis !== 'net_amount') {
      lines.push({
        ...describe(version, component),
        quantity: toExact(fromCount(segment.days.length)),
        quantity_unit: 'days',
        evidence_status: 'final',
        interval_counts: null,
        value: standingCharge(component.rate, segment.days, component.basis),
      });
    }
  }

  // Percentages apply to the net sum of the lines above, never to each other.
  const net = sumKnown(lines.map(({ value }) => value));
  for (const { version, component } of components) {
    if (component.basis === 'net_amount') {
      lines.push({
        ...describe(version, component),
        quantity: net === null ? null : toExact(net),
        quantity_unit: 'eur',
        ...measured,
        value: net === null ? null : net.times(component.rate).div(HUNDRED),
      });
    }
  }
  return lines;
}

function evidenceShare(intervals: readonly PricedInterval[], status: EvidenceStatus): EvidenceShare {
  const matching = intervals.filter((interval) => interval.status === status);
  if (status === 'missing') {
    return { interval_count: matching.length, usage_kwh: null, energy_cost_eur: null };
  }
  return {
    interval_count: matching.length,
    usage_kwh: toExact(sumKnown(matching.map(({ usage }) => usage)) ?? ZERO),
    energy_cost_eur: toExact(sumKnown(matching.map(({ cost }) => cost)) ?? ZERO),
  };
}

function reconcile(
  invoice: NormalInput['invoice'],
  recomputed: Decimal | null,
  isComplete: boolean,
): Reconciliation {
  if (invoice === null) {
    return {
      status: 'no_invoice',
      invoice_id: null,
      invoice_total: amount(null),
      difference: amount(null),
    };
  }
  const difference = minus(invoice.total, recomputed);
  const tolerance = parseInput(RECONCILIATION_TOLERANCE_EUR, 'tolerance');
  const isWithin = difference?.abs().lessThanOrEqualTo(tolerance) === true;
  return {
    status: !isComplete ? 'incomplete' : isWithin ? 'reconciled' : 'unexplained_difference',
    invoice_id: invoice.invoice_id,
    invoice_total: amount(invoice.total),
    difference: amount(difference),
  };
}

function findSyntheticInputs(input: NormalInput): SyntheticInput[] {
  const flags: [SyntheticInput, boolean][] = [
    ['meter_readings', [...input.readings.values()].some((reading) => reading.is_synthetic)],
    ['market_prices', [...input.prices.values()].some((price) => price.is_synthetic)],
    [
      'tariffs',
      input.segments.some(({ versions }) => versions.some((version) => version.is_synthetic)),
    ],
    ['invoice', input.invoice?.is_synthetic === true],
  ];
  return flags.filter(([, isSynthetic]) => isSynthetic).map(([name]) => name);
}

function toIntervalResult(interval: PricedInterval): IntervalResult {
  return {
    interval_start: interval.start,
    billing_day: interval.day,
    evidence_status: interval.status,
    usage_kwh: interval.usage === null ? null : toExact(interval.usage),
    eur_per_mwh: toExact(interval.price),
    energy_cost_eur: interval.cost === null ? null : toExact(interval.cost),
    reading_is_synthetic: interval.readingIsSynthetic,
  };
}

function buildStatement(rawInput: StatementInput): Statement {
  const input = normalize(rawInput);
  const intervals = priceIntervals(input);
  const drafts = input.segments.flatMap((segment) => {
    const days = new Set(segment.days);
    return segmentLines(
      segment,
      intervals.filter(({ day }) => days.has(day)),
    );
  });

  const categories = ['energy', 'fee', 'tax'] as const;
  const sums = categories.map((category) =>
    sumKnown(drafts.filter((line) => line.category === category).map(({ value }) => value)),
  );
  // Summed from the lines: an empty category is a known zero and must not hide unknown lines.
  const total = sumKnown(drafts.map(({ value }) => value));
  const { amounts, cents } = amountsWithin(total === null ? null : toCents(total), sums);
  const [energy = amount(null), fees = amount(null), taxes = amount(null)] = amounts;

  // Lines add up to their category, and categories to the total, after rounding too.
  const lines = categories.flatMap((category, index): StatementLine[] => {
    const own = drafts.filter((line) => line.category === category);
    const shown = amountsWithin(
      cents[index] ?? null,
      own.map(({ value }) => value),
    );
    return own.map(({ value, ...line }, position) => ({
      ...line,
      ...(shown.amounts[position] ?? amount(value)),
    }));
  });

  const counts = countIntervals(intervals);
  const isComplete = counts.missing === 0;
  const usage = sumKnown(intervals.map((interval) => interval.usage));
  const cost = sumKnown(intervals.map((interval) => interval.cost));
  const weighted = weightedPrice(cost, usage);
  const synthetic = findSyntheticInputs(input);

  return {
    engine_version: ENGINE_VERSION,
    input_hash: hashJson({ engine_version: ENGINE_VERSION, input: hashableInput(input) }),
    period: input.period,
    as_of: input.as_of,
    is_complete: isComplete,
    evidence_status: weakest(intervals.map(({ status }) => status)),
    evidence: {
      final: evidenceShare(intervals, 'final'),
      preliminary: evidenceShare(intervals, 'preliminary'),
      missing: evidenceShare(intervals, 'missing'),
    },
    is_synthetic: synthetic.length > 0,
    synthetic_inputs: synthetic,
    usage_kwh: usage === null ? null : toExact(usage),
    average_market_price_eur_per_mwh: toExact(
      divide(sum(intervals.map(({ price }) => price)), fromCount(intervals.length)),
    ),
    usage_weighted_market_price_eur_per_mwh: weighted === null ? null : toExact(weighted),
    energy,
    fees,
    taxes,
    total: amount(total),
    lines,
    intervals: intervals.map(toIntervalResult),
    reconciliation: reconcile(input.invoice, total, isComplete),
  };
}

/** Recomputes a bill from its inputs. Input problems come back as typed errors. */
export function computeStatement(input: StatementInput): EngineResult<Statement> {
  return toResult(() => buildStatement(input));
}
