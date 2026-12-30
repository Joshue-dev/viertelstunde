import type { Amount, IntervalCounts, StatementSummary, SyntheticInput } from '@viertelstunde/engine';
import type { Prisma } from './generated/prisma/client.js';
import { centsOrNull, plain, plainOrNull, toDate, toDay } from './values.js';

export interface StoredStatement extends StatementSummary {
  statement_id: string;
  contract_id: string;
  version: number;
  created_at: string;
}

type StatementRow = Prisma.StatementGetPayload<{ include: { lines: true } }>;
type StatementColumns = Omit<
  Prisma.StatementUncheckedCreateInput,
  'tenant_id' | 'contract_id' | 'invoice_id' | 'version'
>;
type LineColumns = Omit<Prisma.StatementLineCreateManyInput, 'tenant_id' | 'statement_id'>;

export function toStatementColumns(statement: StatementSummary): StatementColumns {
  const { evidence, reconciliation } = statement;
  return {
    first_day: toDate(statement.period.first_day),
    last_day: toDate(statement.period.last_day),
    as_of: statement.as_of,
    engine_version: statement.engine_version,
    input_hash: statement.input_hash,
    is_complete: statement.is_complete,
    evidence_status: statement.evidence_status,
    is_synthetic: statement.is_synthetic,
    synthetic_inputs: statement.synthetic_inputs,
    final_interval_count: evidence.final.interval_count,
    final_usage_kwh: evidence.final.usage_kwh ?? '0',
    final_energy_cost_eur: evidence.final.energy_cost_eur ?? '0',
    preliminary_interval_count: evidence.preliminary.interval_count,
    preliminary_usage_kwh: evidence.preliminary.usage_kwh ?? '0',
    preliminary_energy_cost_eur: evidence.preliminary.energy_cost_eur ?? '0',
    missing_interval_count: evidence.missing.interval_count,
    usage_kwh: statement.usage_kwh,
    average_market_price_eur_per_mwh: statement.average_market_price_eur_per_mwh,
    usage_weighted_market_price_eur_per_mwh: statement.usage_weighted_market_price_eur_per_mwh,
    energy_eur: statement.energy.amount_eur,
    energy_display_eur: statement.energy.display_eur,
    fees_eur: statement.fees.amount_eur,
    fees_display_eur: statement.fees.display_eur,
    taxes_eur: statement.taxes.amount_eur,
    taxes_display_eur: statement.taxes.display_eur,
    total_eur: statement.total.amount_eur,
    total_display_eur: statement.total.display_eur,
    reconciliation_status: reconciliation.status,
    invoice_total_eur: reconciliation.invoice_total.amount_eur,
    invoice_total_display_eur: reconciliation.invoice_total.display_eur,
    difference_eur: reconciliation.difference.amount_eur,
    difference_display_eur: reconciliation.difference.display_eur,
  };
}

export function toLineColumns(statement: StatementSummary): LineColumns[] {
  return statement.lines.map(({ interval_counts, ...line }, position) => ({
    ...line,
    position,
    first_day: toDate(line.first_day),
    last_day: toDate(line.last_day),
    final_interval_count: interval_counts?.final ?? null,
    preliminary_interval_count: interval_counts?.preliminary ?? null,
    missing_interval_count: interval_counts?.missing ?? null,
  }));
}

function toAmount(exact: Prisma.Decimal | null, display: Prisma.Decimal | null): Amount {
  return { amount_eur: plainOrNull(exact), display_eur: centsOrNull(display) };
}

function toCounts(line: StatementRow['lines'][number]): IntervalCounts | null {
  const { final_interval_count, preliminary_interval_count, missing_interval_count } = line;
  return final_interval_count === null ||
    preliminary_interval_count === null ||
    missing_interval_count === null
    ? null
    : {
        final: final_interval_count,
        preliminary: preliminary_interval_count,
        missing: missing_interval_count,
      };
}

/** Rebuilds exactly what the engine returned, without the intervals. */
export function fromStatementRow(row: StatementRow): StoredStatement {
  return {
    statement_id: row.id,
    contract_id: row.contract_id,
    version: row.version,
    created_at: row.created_at.toISOString(),
    engine_version: row.engine_version,
    input_hash: row.input_hash,
    period: { first_day: toDay(row.first_day), last_day: toDay(row.last_day) },
    as_of: row.as_of.toISOString(),
    is_complete: row.is_complete,
    evidence_status: row.evidence_status,
    evidence: {
      final: {
        interval_count: row.final_interval_count,
        usage_kwh: plain(row.final_usage_kwh),
        energy_cost_eur: plain(row.final_energy_cost_eur),
      },
      preliminary: {
        interval_count: row.preliminary_interval_count,
        usage_kwh: plain(row.preliminary_usage_kwh),
        energy_cost_eur: plain(row.preliminary_energy_cost_eur),
      },
      missing: { interval_count: row.missing_interval_count, usage_kwh: null, energy_cost_eur: null },
    },
    is_synthetic: row.is_synthetic,
    synthetic_inputs: row.synthetic_inputs as SyntheticInput[],
    usage_kwh: plainOrNull(row.usage_kwh),
    average_market_price_eur_per_mwh: plain(row.average_market_price_eur_per_mwh),
    usage_weighted_market_price_eur_per_mwh: plainOrNull(row.usage_weighted_market_price_eur_per_mwh),
    energy: toAmount(row.energy_eur, row.energy_display_eur),
    fees: toAmount(row.fees_eur, row.fees_display_eur),
    taxes: toAmount(row.taxes_eur, row.taxes_display_eur),
    total: toAmount(row.total_eur, row.total_display_eur),
    lines: [...row.lines]
      .sort((a, b) => a.position - b.position)
      .map((line) => ({
        code: line.code,
        category: line.category,
        tariff_version_id: line.tariff_version_id,
        source_url: line.source_url,
        first_day: toDay(line.first_day),
        last_day: toDay(line.last_day),
        quantity: plainOrNull(line.quantity),
        quantity_unit: line.quantity_unit as StatementSummary['lines'][number]['quantity_unit'],
        rate: plainOrNull(line.rate),
        rate_unit: line.rate_unit as StatementSummary['lines'][number]['rate_unit'],
        evidence_status: line.evidence_status,
        interval_counts: toCounts(line),
        ...toAmount(line.amount_eur, line.display_eur),
      })),
    reconciliation: {
      status: row.reconciliation_status,
      invoice_id: row.invoice_id,
      invoice_total: toAmount(row.invoice_total_eur, row.invoice_total_display_eur),
      difference: toAmount(row.difference_eur, row.difference_display_eur),
    },
  };
}
