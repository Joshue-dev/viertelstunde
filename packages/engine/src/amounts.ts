import { allocateCents, centsToString, type Decimal, sum, toCents, toExact, ZERO } from './decimal.js';
import type { Amount, EvidenceStatus } from './types.js';

const WEAKNESS: Record<EvidenceStatus, number> = { final: 0, preliminary: 1, missing: 2 };

export function weakest(statuses: readonly EvidenceStatus[]): EvidenceStatus {
  return statuses.reduce((worst, status) => (WEAKNESS[status] > WEAKNESS[worst] ? status : worst), 'final');
}

/** Sums the known values. Null when there are values but none is known. */
export function sumKnown(values: readonly (Decimal | null)[]): Decimal | null {
  const known = values.filter((value) => value !== null);
  return known.length === 0 && values.length > 0 ? null : sum(known);
}

export function minus(later: Decimal | null, earlier: Decimal | null): Decimal | null {
  return later === null || earlier === null ? null : later.minus(earlier);
}

export function amount(value: Decimal | null, cents = value === null ? null : toCents(value)): Amount {
  return {
    amount_eur: value === null ? null : toExact(value),
    display_eur: cents === null ? null : centsToString(cents),
  };
}

/** Amounts whose display values add up to the displayed total. */
export function amountsWithin(
  totalCents: Decimal | null,
  values: readonly (Decimal | null)[],
): { amounts: Amount[]; cents: (Decimal | null)[] } {
  const cents = allocateCents(totalCents ?? ZERO, values);
  return { amounts: values.map((value, index) => amount(value, cents[index] ?? null)), cents };
}
