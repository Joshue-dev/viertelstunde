/**
 * Engine inputs and outputs. All money, energy and price values are decimal strings,
 * and both sides are plain JSON, so a statement can be stored and compared as it is.
 */

export type EvidenceStatus = 'final' | 'preliminary' | 'missing';

/** Billing days in Europe/Berlin. Both days are included. */
export interface BillingPeriod {
  first_day: string;
  last_day: string;
}

/** One append-only row. An interval without any row by `as_of` is `missing`. */
export interface MeterReading {
  interval_start: string;
  usage_kwh: string;
  status: Exclude<EvidenceStatus, 'missing'>;
  recorded_at: string;
  is_synthetic: boolean;
}

export interface MarketPrice {
  interval_start: string;
  eur_per_mwh: string;
  is_synthetic: boolean;
}

interface ComponentBase {
  /** Stable identifier, unique within its tariff version, such as `grid_energy`. */
  code: string;
}

export type TariffComponent =
  | (ComponentBase & { category: 'fee' | 'tax'; basis: 'usage'; ct_per_kwh: string })
  | (ComponentBase & { category: 'fee' | 'tax'; basis: 'month'; eur_per_month: string })
  | (ComponentBase & { category: 'fee' | 'tax'; basis: 'year'; eur_per_year: string })
  /** Applied to the sum of all non-percentage lines, as VAT is. */
  | (ComponentBase & { category: 'tax'; basis: 'net_amount'; percent: string });

export interface TariffVersion {
  tariff_version_id: string;
  valid_from: string;
  /** Last valid day, or null while the version is open-ended. */
  valid_to: string | null;
  source_url: string;
  is_synthetic: boolean;
  components: TariffComponent[];
}

/**
 * A price sheet with its own validity dates, such as the supplier's, the grid
 * operator's or the statutory taxes. Each needs exactly one valid version per day.
 */
export interface TariffSchedule {
  schedule_id: string;
  versions: TariffVersion[];
}

export interface Invoice {
  invoice_id: string;
  first_day: string;
  last_day: string;
  total_eur: string;
  is_synthetic: boolean;
}

export interface StatementInput {
  period: BillingPeriod;
  as_of: string;
  readings: MeterReading[];
  market_prices: MarketPrice[];
  tariff_schedules: TariffSchedule[];
  invoice: Invoice | null;
}

/** Exact amount plus its display form. Null means unknown, which is not zero. */
export interface Amount {
  amount_eur: string | null;
  display_eur: string | null;
}

export type SyntheticInput = 'meter_readings' | 'market_prices' | 'tariffs' | 'invoice';

export interface IntervalResult {
  interval_start: string;
  billing_day: string;
  evidence_status: EvidenceStatus;
  usage_kwh: string | null;
  eur_per_mwh: string;
  energy_cost_eur: string | null;
  /** Null when there is no reading. */
  reading_is_synthetic: boolean | null;
}

export type IntervalCounts = Record<EvidenceStatus, number>;

export interface StatementLine extends Amount {
  code: string;
  category: 'energy' | 'fee' | 'tax';
  /** Null for the energy line, which is priced from the market price. */
  tariff_version_id: string | null;
  source_url: string | null;
  first_day: string;
  last_day: string;
  quantity: string | null;
  quantity_unit: 'kwh' | 'days' | 'eur';
  rate: string | null;
  rate_unit: 'eur_per_mwh' | 'ct_per_kwh' | 'eur_per_month' | 'eur_per_year' | 'percent';
  /** The weakest status this line rests on. */
  evidence_status: EvidenceStatus;
  /** Null when the line does not depend on readings. */
  interval_counts: IntervalCounts | null;
}

export interface EvidenceShare {
  interval_count: number;
  /** Null for missing intervals: their usage is unknown, not zero. */
  usage_kwh: string | null;
  energy_cost_eur: string | null;
}

export interface Reconciliation {
  status: 'reconciled' | 'unexplained_difference' | 'incomplete' | 'no_invoice';
  invoice_id: string | null;
  invoice_total: Amount;
  /** Invoice total − recomputed total. */
  difference: Amount;
}

export interface Statement {
  engine_version: string;
  input_hash: string;
  period: BillingPeriod;
  as_of: string;
  /** False when any reading is missing. The amounts then cover the known part only. */
  is_complete: boolean;
  evidence_status: EvidenceStatus;
  evidence: Record<EvidenceStatus, EvidenceShare>;
  is_synthetic: boolean;
  synthetic_inputs: SyntheticInput[];
  usage_kwh: string | null;
  /** Plain average over every interval in the period. */
  average_market_price_eur_per_mwh: string;
  /** Null when usage is zero or unknown. */
  usage_weighted_market_price_eur_per_mwh: string | null;
  energy: Amount;
  fees: Amount;
  taxes: Amount;
  total: Amount;
  lines: StatementLine[];
  intervals: IntervalResult[];
  reconciliation: Reconciliation;
}

/** A statement without its intervals, which is the part that is stored. */
export type StatementSummary = Omit<Statement, 'intervals'>;

export type AttributionComponentCode = 'usage' | 'market_price' | 'timing' | 'fees' | 'taxes';

export interface AttributionComponent extends Amount {
  code: AttributionComponentCode;
}

interface AttributionBase {
  engine_version: string;
  input_hash: string;
  earlier_input_hash: string;
  later_input_hash: string;
  earlier_period: BillingPeriod;
  later_period: BillingPeriod;
  /** False when either statement has missing readings. */
  is_complete: boolean;
  evidence_status: EvidenceStatus;
  is_synthetic: boolean;
  energy_change: Amount;
  fees_change: Amount;
  taxes_change: Amount;
  total_change: Amount;
  /** Must accompany every presentation of the split. */
  split_order_disclosure: string;
}

export type Attribution =
  | (AttributionBase & { status: 'attributed'; components: AttributionComponent[] })
  | (AttributionBase & {
      status: 'not_attributable';
      reason: 'ZERO_USAGE' | 'NO_READINGS';
      affected_periods: ('earlier' | 'later')[];
    });
