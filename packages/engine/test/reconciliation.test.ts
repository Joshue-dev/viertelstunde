import { describe, expect, it } from 'vitest';
import { computeStatement } from '../src/index.js';
import { dayInput, errorCode, NO_CHARGES, statement } from './helpers.js';

const DAY = '2026-01-15';
// 96 kWh × 0.10 = 9.60
const input = dayInput(DAY, ['1'], ['100'], { tariff_schedules: NO_CHARGES });
const invoice = (total_eur: string, last_day = DAY) => ({
  invoice_id: 'invoice-1',
  first_day: DAY,
  last_day,
  total_eur,
  is_synthetic: true,
});

describe('reconciliation: invoice − recomputed', () => {
  it.each([
    ['exact match', '9.60', 'reconciled', '0', '0.00'],
    ['difference at the tolerance', '9.61', 'reconciled', '0.01', '0.01'],
    ['negative difference at the tolerance', '9.59', 'reconciled', '-0.01', '-0.01'],
    ['positive difference', '10.35', 'unexplained_difference', '0.75', '0.75'],
    ['negative difference', '9.10', 'unexplained_difference', '-0.5', '-0.50'],
  ])('%s', (_, total, status, amount_eur, display_eur) => {
    const result = statement({ ...input, invoice: invoice(total) });
    expect(result.reconciliation).toMatchObject({ status, difference: { amount_eur, display_eur } });
    expect(result.total.amount_eur).toBe('9.6');
  });

  it('is incomplete with missing readings, even if the amounts happen to match', () => {
    const result = statement({
      ...input,
      readings: input.readings.slice(1),
      invoice: invoice('9.50'),
    });
    expect(result.reconciliation).toMatchObject({
      status: 'incomplete',
      difference: { amount_eur: '0' },
    });
  });

  it('says so when there is no invoice', () => {
    expect(statement(input).reconciliation).toMatchObject({
      status: 'no_invoice',
      difference: { amount_eur: null },
    });
  });

  it('rejects an invoice for another period', () => {
    const result = computeStatement({ ...input, invoice: invoice('9.60', '2026-01-16') });
    expect(errorCode(result)).toBe('INVOICE_PERIOD_MISMATCH');
  });
});
