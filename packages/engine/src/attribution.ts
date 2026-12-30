import { amount, amountsWithin, minus, weakest } from './amounts.js';
import { type Decimal, fromEngine, toEurPerKwh } from './decimal.js';
import { EngineError, type EngineResult, toResult } from './errors.js';
import { hashJson } from './hash.js';
import type { Attribution, AttributionComponentCode, StatementSummary } from './types.js';
import { ENGINE_VERSION } from './version.js';

export const SPLIT_ORDER_DISCLOSURE =
  'The split between usage, market price and timing depends on the order in which they are ' +
  'compared. Viertelstunde uses a fixed order by convention: usage first, at the earlier ' +
  "period's weighted price, then market price and timing at the later period's usage.";

/** Allowed gap between timing as the remainder and timing from its formula. */
export const TIMING_CHECK_TOLERANCE_EUR = '0.000000001';

function parse(value: string | null): Decimal | null {
  return value === null ? null : fromEngine(value);
}

function splitEnergyChange(
  energyChange: Decimal,
  [q0, w0, p0]: readonly [Decimal, Decimal, Decimal],
  [q1, w1, p1]: readonly [Decimal, Decimal, Decimal],
): [usage: Decimal, marketPrice: Decimal, timing: Decimal] {
  const usage = toEurPerKwh(q1.minus(q0).times(w0), 'eur_per_mwh');
  const marketPrice = toEurPerKwh(q1.times(p1.minus(p0)), 'eur_per_mwh');
  const timing = energyChange.minus(usage).minus(marketPrice);

  const timingFromFormula = toEurPerKwh(
    q1.times(w1.minus(p1).minus(w0.minus(p0))),
    'eur_per_mwh',
  );
  const gap = timing.minus(timingFromFormula).abs();
  if (gap.greaterThan(fromEngine(TIMING_CHECK_TOLERANCE_EUR))) {
    throw new EngineError('ATTRIBUTION_CHECK_FAILED', 'The two timing calculations disagree.', {
      gap_eur: gap.toFixed(),
    });
  }
  return [usage, marketPrice, timing];
}

function buildAttribution(earlier: StatementSummary, later: StatementSummary): Attribution {
  if (later.period.first_day <= earlier.period.last_day) {
    throw new EngineError('PERIODS_NOT_ORDERED', 'The later period must start after the earlier one ends.', {
      earlier_last_day: earlier.period.last_day,
      later_first_day: later.period.first_day,
    });
  }

  const change = (key: 'energy' | 'fees' | 'taxes' | 'total') =>
    minus(parse(later[key].amount_eur), parse(earlier[key].amount_eur));
  const energyChange = change('energy');
  const feesChange = change('fees');
  const taxesChange = change('taxes');
  // Without readings on one side the totals cover different things, so no total is given.
  const totalChange =
    energyChange === null || feesChange === null || taxesChange === null ? null : change('total');
  // The displayed change is the difference between the two displayed totals, so a reader
  // who subtracts one bill from the other gets the same figure.
  const totalCents =
    totalChange === null
      ? null
      : minus(parse(later.total.display_eur), parse(earlier.total.display_eur));

  const base = {
    engine_version: ENGINE_VERSION,
    input_hash: hashJson({
      engine_version: ENGINE_VERSION,
      earlier: earlier.input_hash,
      later: later.input_hash,
    }),
    earlier_input_hash: earlier.input_hash,
    later_input_hash: later.input_hash,
    earlier_period: earlier.period,
    later_period: later.period,
    is_complete: earlier.is_complete && later.is_complete,
    evidence_status: weakest([earlier.evidence_status, later.evidence_status]),
    is_synthetic: earlier.is_synthetic || later.is_synthetic,
    total_change: amount(totalChange, totalCents),
    split_order_disclosure: SPLIT_ORDER_DISCLOSURE,
  };

  const read = (statement: StatementSummary) => ({
    usage: parse(statement.usage_kwh),
    weighted: parse(statement.usage_weighted_market_price_eur_per_mwh),
    average: fromEngine(statement.average_market_price_eur_per_mwh),
  });
  const before = read(earlier);
  const after = read(later);

  if (
    before.usage === null ||
    after.usage === null ||
    before.weighted === null ||
    after.weighted === null ||
    energyChange === null ||
    feesChange === null ||
    taxesChange === null
  ) {
    const noReadings = before.usage === null || after.usage === null;
    const isAffected = ({ usage, weighted }: typeof before) =>
      noReadings ? usage === null : weighted === null;
    const { amounts } =
      totalCents === null
        ? { amounts: [energyChange, feesChange, taxesChange].map((value) => amount(value)) }
        : amountsWithin(totalCents, [energyChange, feesChange, taxesChange]);
    const [energy = amount(null), fees = amount(null), taxes = amount(null)] = amounts;
    return {
      ...base,
      status: 'not_attributable',
      reason: noReadings ? 'NO_READINGS' : 'ZERO_USAGE',
      affected_periods: [
        ...(isAffected(before) ? (['earlier'] as const) : []),
        ...(isAffected(after) ? (['later'] as const) : []),
      ],
      energy_change: energy,
      fees_change: fees,
      taxes_change: taxes,
    };
  }

  const split = splitEnergyChange(
    energyChange,
    [before.usage, before.weighted, before.average],
    [after.usage, after.weighted, after.average],
  );
  const codes: AttributionComponentCode[] = ['usage', 'market_price', 'timing', 'fees', 'taxes'];
  const { amounts, cents } = amountsWithin(totalCents, [...split, feesChange, taxesChange]);
  const components = codes.map((code, index) => ({ code, ...(amounts[index] ?? amount(null)) }));

  // The energy subtotal is shown as the sum of its three displayed parts.
  const energyCents = cents
    .slice(0, 3)
    .reduce((total, value) => (total === null || value === null ? null : total.plus(value)));
  return {
    ...base,
    status: 'attributed',
    components,
    energy_change: amount(energyChange, energyCents),
    fees_change: amount(feesChange, cents[3] ?? null),
    taxes_change: amount(taxesChange, cents[4] ?? null),
  };
}

/** Explains the change in the bill between two periods. */
export function attributeChange(earlier: StatementSummary, later: StatementSummary): EngineResult<Attribution> {
  return toResult(() => buildAttribution(earlier, later));
}
