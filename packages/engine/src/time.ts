import { EngineError } from './errors.js';

export const INTERVAL_MS = 15 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

const INSTANT_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const berlinFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Berlin',
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

/** Parses a UTC instant and returns it in canonical form with milliseconds. */
export function parseInstant(value: unknown, field: string): string {
  if (typeof value === 'string' && INSTANT_PATTERN.test(value)) {
    const date = new Date(value);
    // The comparison rejects dates that JavaScript rolls over, such as 30 February.
    if (!Number.isNaN(date.getTime()) && date.toISOString().slice(0, 19) === value.slice(0, 19)) {
      return date.toISOString();
    }
  }
  throw new EngineError('INVALID_INPUT', `${field} must be a UTC instant such as 2026-01-31T23:00:00Z.`, {
    field,
    value: String(value),
  });
}

export function parseDay(value: unknown, field: string): string {
  if (typeof value === 'string' && DAY_PATTERN.test(value)) {
    const date = new Date(`${value}T00:00:00Z`);
    if (!Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value) {
      return value;
    }
  }
  throw new EngineError('INVALID_INPUT', `${field} must be a calendar day such as 2026-01-31.`, {
    field,
    value: String(value),
  });
}

function nextDay(day: string): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + DAY_MS).toISOString().slice(0, 10);
}

/** Every calendar day from `firstDay` to `lastDay`, both included. */
export function daysBetween(firstDay: string, lastDay: string): string[] {
  const days: string[] = [];
  for (let day = firstDay; day <= lastDay; day = nextDay(day)) {
    days.push(day);
  }
  return days;
}

export function daysInMonth(day: string): number {
  const date = new Date(`${day}T00:00:00Z`);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
}

export function daysInYear(day: string): number {
  const year = new Date(`${day}T00:00:00Z`).getUTCFullYear();
  return (Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1)) / DAY_MS;
}

/** The UTC time at which a calendar day starts in Berlin. */
function berlinMidnight(day: string): number {
  const utcMidnight = Date.parse(`${day}T00:00:00Z`);
  for (const offsetHours of [1, 2]) {
    const candidate = utcMidnight - offsetHours * HOUR_MS;
    const parts = Object.fromEntries(
      berlinFormat.formatToParts(candidate).map(({ type, value }) => [type, value]),
    );
    const local = `${parts['year']}-${parts['month']}-${parts['day']}T${parts['hour']}:${parts['minute']}`;
    if (local === `${day}T00:00`) {
      return candidate;
    }
  }
  throw new EngineError('INVALID_INPUT', 'No Berlin midnight found for this day.', { day });
}

/** UTC starts of the 92, 96 or 100 quarter-hours in one Berlin billing day. */
export function billingDayIntervals(day: string): string[] {
  const starts: string[] = [];
  const end = berlinMidnight(nextDay(day));
  for (let start = berlinMidnight(day); start < end; start += INTERVAL_MS) {
    starts.push(new Date(start).toISOString());
  }
  return starts;
}
