import type { OpenAPIObject } from '@nestjs/swagger';

type Schemas = NonNullable<NonNullable<OpenAPIObject['components']>['schemas']>;
export type SchemaObject = Exclude<Schemas[string], { $ref: string }>;

const string: SchemaObject = { type: 'string' };
const boolean: SchemaObject = { type: 'boolean' };
const integer: SchemaObject = { type: 'integer' };
const day: SchemaObject = { type: 'string', format: 'date', example: '2026-10-25' };
const instant: SchemaObject = { type: 'string', format: 'date-time' };
const uuid: SchemaObject = { type: 'string', format: 'uuid' };
const decimal: SchemaObject = {
  type: 'string',
  pattern: '^-?\\d+(\\.\\d+)?$',
  description: 'An exact decimal, sent as text. Do not parse it into a floating-point number.',
};
const evidenceStatus = oneOf('final', 'preliminary', 'missing');

function oneOf(...values: string[]): SchemaObject {
  return { type: 'string', enum: values };
}

function nullable(schema: SchemaObject): SchemaObject {
  return { ...schema, nullable: true };
}

/** All properties are required, and no others are allowed. */
function object(properties: Record<string, SchemaObject>): SchemaObject {
  return {
    type: 'object',
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  };
}

function list(items: SchemaObject): SchemaObject {
  return { type: 'array', items };
}

const period = object({ first_day: day, last_day: day });
const amount = {
  amount_eur: nullable({ ...decimal, description: 'Exact amount. Null means unknown, not zero.' }),
  display_eur: nullable({ ...decimal, description: 'Rounded to cents. Show this value.' }),
};

const evidenceShare = object({
  interval_count: integer,
  usage_kwh: nullable(decimal),
  energy_cost_eur: nullable(decimal),
});

const statementLine = object({
  code: string,
  category: oneOf('energy', 'fee', 'tax'),
  tariff_version_id: nullable(uuid),
  source_url: nullable(string),
  first_day: day,
  last_day: day,
  quantity: nullable(decimal),
  quantity_unit: oneOf('kwh', 'days', 'eur'),
  rate: nullable(decimal),
  rate_unit: oneOf('eur_per_mwh', 'ct_per_kwh', 'eur_per_month', 'eur_per_year', 'percent'),
  evidence_status: evidenceStatus,
  interval_counts: nullable(object({ final: integer, preliminary: integer, missing: integer })),
  ...amount,
});

const reconciliationStatus = oneOf(
  'reconciled',
  'unexplained_difference',
  'incomplete',
  'no_invoice',
);

export const statementSchema = object({
  statement_id: uuid,
  contract_id: uuid,
  version: integer,
  created_at: instant,
  engine_version: string,
  input_hash: string,
  period,
  as_of: instant,
  is_complete: boolean,
  evidence_status: evidenceStatus,
  evidence: object({ final: evidenceShare, preliminary: evidenceShare, missing: evidenceShare }),
  is_synthetic: boolean,
  synthetic_inputs: list(oneOf('meter_readings', 'market_prices', 'tariffs', 'invoice')),
  usage_kwh: nullable(decimal),
  average_market_price_eur_per_mwh: decimal,
  usage_weighted_market_price_eur_per_mwh: nullable(decimal),
  energy: object(amount),
  fees: object(amount),
  taxes: object(amount),
  total: object(amount),
  lines: list(statementLine),
  reconciliation: object({
    status: reconciliationStatus,
    invoice_id: nullable(uuid),
    invoice_total: object(amount),
    difference: {
      ...object(amount),
      description: 'Invoice total minus recomputed total.',
    },
  }),
});

export const statementListSchema = list(
  object({
    statement_id: uuid,
    version: integer,
    period,
    as_of: instant,
    created_at: instant,
    is_complete: boolean,
    evidence_status: evidenceStatus,
    is_synthetic: boolean,
    usage_kwh: nullable(decimal),
    total: object(amount),
    reconciliation_status: reconciliationStatus,
  }),
);

export const contractListSchema = list(
  object({ contract_id: uuid, reference: string, price_zone: string, is_synthetic: boolean }),
);

export const intervalListSchema = list(
  object({
    interval_start: instant,
    billing_day: day,
    evidence_status: evidenceStatus,
    usage_kwh: nullable(decimal),
    eur_per_mwh: decimal,
    energy_cost_eur: nullable(decimal),
    reading_is_synthetic: nullable(boolean),
  }),
);

const attributionBase = {
  engine_version: string,
  input_hash: string,
  earlier_input_hash: string,
  later_input_hash: string,
  earlier_period: period,
  later_period: period,
  is_complete: boolean,
  evidence_status: evidenceStatus,
  is_synthetic: boolean,
  energy_change: object(amount),
  fees_change: object(amount),
  taxes_change: object(amount),
  total_change: object(amount),
  split_order_disclosure: string,
};

export const changeSchema = object({
  attribution: {
    oneOf: [
      object({
        ...attributionBase,
        status: oneOf('attributed'),
        components: list(
          object({ code: oneOf('usage', 'market_price', 'timing', 'fees', 'taxes'), ...amount }),
        ),
      }),
      object({
        ...attributionBase,
        status: oneOf('not_attributable'),
        reason: oneOf('ZERO_USAGE', 'NO_READINGS'),
        affected_periods: list(oneOf('earlier', 'later')),
      }),
    ],
  },
  explanation: object({ origin: oneOf('template'), sentences: list(string) }),
});

export const metaSchema = object({
  display_name: string,
  disclosures: list(string),
  market_price_credit: string,
});

/** Bill data never travels without its disclosures. */
export function withNotices(data: SchemaObject): SchemaObject {
  return object({ data, disclosures: list(string), market_price_credit: string });
}

export const errorSchema = object({
  error: object({
    code: oneOf('NOT_FOUND', 'INVALID_INPUT', 'STATEMENT_NOT_REPRODUCIBLE', 'RATE_LIMITED', 'INTERNAL_ERROR'),
    message: string,
    request_id: string,
  }),
});
