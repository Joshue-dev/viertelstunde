import { DataError } from './errors.js';
import type { Prisma } from './generated/prisma/client.js';

const UUID_PATTERN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value);
}

/** Plain notation without trailing zeros, the form the engine produces. */
export function plain(value: Prisma.Decimal): string {
  return value.isZero() ? '0' : value.toFixed();
}

export function plainOrNull(value: Prisma.Decimal | null): string | null {
  return value === null ? null : plain(value);
}

export function centsOrNull(value: Prisma.Decimal | null): string | null {
  return value === null ? null : value.toFixed(2);
}

/** A calendar day as PostgreSQL `date`. */
export function toDate(day: string): Date {
  const date = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== day) {
    throw new DataError('INVALID_INPUT', 'A day must be a real calendar day such as 2026-01-31.');
  }
  return date;
}

export function toDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function previousDay(day: string): string {
  return toDay(new Date(toDate(day).getTime() - 24 * 60 * 60 * 1000));
}

/** Requires an explicit UTC instant, so that no local time zone is ever assumed. */
export function toInstant(value: string): Date {
  const date = new Date(value);
  if (!/^\d{4}-\d{2}-\d{2}T.*Z$/.test(value) || Number.isNaN(date.getTime())) {
    throw new DataError('INVALID_INPUT', 'A time must be a UTC instant such as 2026-01-31T23:00:00Z.');
  }
  return date;
}
