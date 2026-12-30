import { Decimal as BaseDecimal } from 'decimal.js';
import { EngineError } from './errors.js';

/**
 * A private constructor, so nothing outside can change its settings.
 *
 * Inputs have at most 9 integer and 10 decimal digits. Addition, subtraction and
 * multiplication in the engine therefore stay well under 100 significant digits
 * and are exact. Only division is inexact; `divide` fixes its result to
 * DIVISION_SCALE decimals so that every later sum is exact again.
 */
const EngineDecimal = BaseDecimal.clone({
  defaults: true,
  precision: 100,
  rounding: BaseDecimal.ROUND_HALF_UP,
});

export type Decimal = BaseDecimal;

const DIVISION_SCALE = 24;
/** Removes division residue, so that 0.00499…9 from a division is seen as 0.005. */
const RESIDUE_SCALE = 20;
const INPUT_PATTERN = /^-?\d{1,9}(\.\d{1,10})?$/;

export const ZERO: Decimal = new EngineDecimal('0');

/** Parses an external value. Rejects JavaScript numbers even if types are bypassed. */
export function parseInput(value: unknown, field: string): Decimal {
  if (typeof value !== 'string' || !INPUT_PATTERN.test(value)) {
    throw new EngineError(
      'INVALID_INPUT',
      `${field} must be a decimal string with at most 9 integer and 10 decimal digits.`,
      { field, value: String(value) },
    );
  }
  return new EngineDecimal(value);
}

/** Parses a value that the engine itself produced. */
export function fromEngine(value: string): Decimal {
  return new EngineDecimal(value);
}

export function fromCount(count: number): Decimal {
  return new EngineDecimal(String(count));
}

export function sum(values: readonly Decimal[]): Decimal {
  return values.reduce((total, value) => total.plus(value), ZERO);
}

export function divide(numerator: Decimal, denominator: Decimal): Decimal {
  return numerator.div(denominator).toDecimalPlaces(DIVISION_SCALE);
}

/** Exact plain notation, never exponential and never "-0". */
export function toExact(value: Decimal): string {
  return value.isZero() ? '0' : value.toFixed();
}

/** Half-up to cents. Halves move away from zero: 0.005 → 0.01 and −0.005 → −0.01. */
export function toCents(value: Decimal): Decimal {
  return value.toDecimalPlaces(RESIDUE_SCALE).toDecimalPlaces(2);
}

export function centsToString(value: Decimal): string {
  return value.isZero() ? '0.00' : value.toFixed(2);
}

/**
 * Rounds components to cents so that they add up to `targetCents`. Leftover cents go
 * to the largest component by absolute value; the earliest one wins a tie. Unknown
 * components stay unknown.
 */
export function allocateCents(
  targetCents: Decimal,
  components: readonly (Decimal | null)[],
): (Decimal | null)[] {
  const rounded = components.map((component) => (component === null ? null : toCents(component)));
  let largestIndex = -1;
  let largest = fromCount(-1);
  components.forEach((component, index) => {
    if (component?.abs().greaterThan(largest) === true) {
      largest = component.abs();
      largestIndex = index;
    }
  });
  const leftover = targetCents.minus(sum(rounded.filter((value) => value !== null)));
  return rounded.map((value, index) =>
    index === largestIndex && value !== null ? value.plus(leftover) : value,
  );
}

const EUR_PER_KWH_DIVISOR = {
  eur_per_mwh: new EngineDecimal('1000'),
  ct_per_kwh: new EngineDecimal('100'),
} as const;

/** The only unit conversion in the engine. Division by a power of ten is exact. */
export function toEurPerKwh(value: Decimal, unit: keyof typeof EUR_PER_KWH_DIVISOR): Decimal {
  return value.div(EUR_PER_KWH_DIVISOR[unit]);
}

export const HUNDRED: Decimal = new EngineDecimal('100');
export const THOUSAND: Decimal = new EngineDecimal('1000');
