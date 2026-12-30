import type { BillingPeriod, StatementLine } from '@viertelstunde/engine';
import { Decimal } from 'decimal.js';

/**
 * Formatting only. Every figure arrives from the API as text and stays text here;
 * nothing is added, compared or estimated.
 */

const MINUS = '\u2212';
export const UNKNOWN = 'Unknown';

function groupThousands(plain: string): string {
  const [whole = '', fraction] = plain.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+$)/g, ',');
  return fraction === undefined ? grouped : `${grouped}.${fraction}`;
}

/** Shortens a long exact value for display. Halves round away from zero. */
export function decimalText(value: string | null, maxPlaces: number, minPlaces = 0): string {
  if (value === null) return UNKNOWN;
  const rounded = new Decimal(value).toDecimalPlaces(maxPlaces, Decimal.ROUND_HALF_UP);
  const text = rounded.abs().toFixed(Math.max(minPlaces, rounded.decimalPlaces()));
  return `${rounded.isNegative() && !rounded.isZero() ? MINUS : ''}${groupThousands(text)}`;
}

/** Takes `display_eur`, which the engine has already rounded. */
export function eur(display: string | null): string {
  if (display === null) return UNKNOWN;
  return display.startsWith('-')
    ? `${MINUS}€${groupThousands(display.slice(1))}`
    : `€${groupThousands(display)}`;
}

export function signedEur(display: string | null): string {
  return display === null || display.startsWith('-') || display === '0.00'
    ? eur(display)
    : `+${eur(display)}`;
}

export function withoutSign(display: string): string {
  return display.replace(/^-/, '');
}

const day = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
const longDay = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const month = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: 'long', year: 'numeric' });
const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', hourCycle: 'h23', hour: '2-digit', minute: '2-digit' });
const zone = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', timeZoneName: 'short' });
const instant = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', dateStyle: 'medium', timeStyle: 'short' });

const utc = (value: string) => new Date(`${value}T00:00:00Z`);

export function dayLabel(value: string): string {
  return day.format(utc(value));
}

export function longDayLabel(value: string): string {
  return longDay.format(utc(value));
}

/** "October 2026" for a whole calendar month, otherwise both days. */
export function periodLabel({ first_day, last_day }: BillingPeriod): string {
  const next = new Date(utc(last_day).getTime() + 24 * 60 * 60 * 1000);
  const isWholeMonth =
    first_day.endsWith('-01') && next.getUTCDate() === 1 && first_day.slice(0, 7) === last_day.slice(0, 7);
  if (isWholeMonth) return month.format(utc(first_day));
  return first_day === last_day ? dayLabel(first_day) : `${dayLabel(first_day)} to ${dayLabel(last_day)}`;
}

/** Berlin clock time of a UTC interval start. */
export function clockTime(intervalStart: string): string {
  return clock.format(new Date(intervalStart));
}

/** "CET" or "CEST". Tells the repeated hour apart when the clocks go back. */
export function zoneName(intervalStart: string): string {
  const parts = zone.formatToParts(new Date(intervalStart));
  return parts.find(({ type }) => type === 'timeZoneName')?.value ?? '';
}

export function instantLabel(value: string): string {
  return `${instant.format(new Date(value))} ${zoneName(value)}`;
}

const LINE_NAMES: Record<string, string> = {
  market_energy: 'Energy at market price',
  grid_energy: 'Grid usage',
  grid_base: 'Grid base price',
  smart_meter: 'Smart meter',
  concession_fee: 'Concession fee',
  kwkg_levy: 'Combined heat and power levy',
  offshore_levy: 'Offshore grid levy',
  special_grid_use_surcharge: 'Special grid use surcharge',
  supplier_base: 'Supplier base price',
  supplier_markup: 'Supplier markup',
  electricity_tax: 'Electricity tax',
  vat: 'VAT',
};

/** Unknown codes stay readable, so a new tariff component never disappears. */
export function lineName(code: string): string {
  const words = code.replaceAll('_', ' ');
  return LINE_NAMES[code] ?? words.charAt(0).toUpperCase() + words.slice(1);
}

const QUANTITY_UNITS: Record<StatementLine['quantity_unit'], string> = { kwh: 'kWh', days: 'days', eur: 'EUR net' };
const RATE_UNITS: Record<StatementLine['rate_unit'], string> = {
  eur_per_mwh: 'EUR/MWh on average',
  ct_per_kwh: 'ct/kWh',
  eur_per_month: 'EUR a month',
  eur_per_year: 'EUR a year',
  percent: '%',
};

export function quantityText(line: StatementLine): string {
  if (line.quantity === null) return UNKNOWN;
  const isMoney = line.quantity_unit === 'eur';
  return `${decimalText(line.quantity, isMoney ? 2 : 3, isMoney ? 2 : 0)} ${QUANTITY_UNITS[line.quantity_unit]}`;
}

export function rateText(line: StatementLine): string {
  if (line.rate === null) return UNKNOWN;
  const minPlaces = line.rate_unit === 'percent' ? 0 : 2;
  return `${decimalText(line.rate, 3, minPlaces)} ${RATE_UNITS[line.rate_unit]}`;
}
