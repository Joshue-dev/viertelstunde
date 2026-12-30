import type { Attribution, AttributionComponentCode, BillingPeriod } from '@viertelstunde/engine';

const LABELS: Record<AttributionComponentCode, string> = {
  usage: 'Usage',
  market_price: 'Market price',
  timing: 'Timing',
  fees: 'Fees',
  taxes: 'Taxes',
};

function signed(displayEur: string | null): string {
  if (displayEur === null) return 'unknown';
  return `${displayEur.startsWith('-') || displayEur === '0.00' ? '' : '+'}${displayEur} EUR`;
}

function name({ first_day, last_day }: BillingPeriod): string {
  return first_day === last_day ? first_day : `${first_day} to ${last_day}`;
}

function reasonSentence(attribution: Extract<Attribution, { status: 'not_attributable' }>): string {
  const periods = attribution.affected_periods.join(' and ');
  return attribution.reason === 'ZERO_USAGE'
    ? `The energy change cannot be split, because usage was zero in the ${periods} period.`
    : `The energy change cannot be split, because there are no readings for the ${periods} period.`;
}

const EVIDENCE = {
  final: 'All readings are final.',
  preliminary: 'Some readings are preliminary and may still change.',
  missing: 'Some readings are missing. The amounts cover only the known part and are incomplete.',
} as const;

/**
 * The fixed template. It only repeats display values from the engine, one sentence
 * each, and always keeps the evidence status, the synthetic label and the disclosure.
 */
export function explainChange(attribution: Attribution): string[] {
  const { earlier_period, later_period, total_change } = attribution;
  const parts =
    attribution.status === 'attributed'
      ? attribution.components.map((part) => `${LABELS[part.code]}: ${signed(part.display_eur)}.`)
      : [
          reasonSentence(attribution),
          `Energy: ${signed(attribution.energy_change.display_eur)}.`,
          `Fees: ${signed(attribution.fees_change.display_eur)}.`,
          `Taxes: ${signed(attribution.taxes_change.display_eur)}.`,
        ];
  return [
    `Bill for ${name(later_period)}, compared with ${name(earlier_period)}: ${signed(total_change.display_eur)}.`,
    ...parts,
    EVIDENCE[attribution.evidence_status],
    ...(attribution.is_synthetic ? ['This result uses synthetic data.'] : []),
    ...(attribution.status === 'attributed' ? [attribution.split_order_disclosure] : []),
  ];
}
