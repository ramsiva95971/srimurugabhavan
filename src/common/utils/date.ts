import { ValidationError } from '../errors/app-error';

/** The restaurant operates in India; business dates are calendar days in IST. */
export const BUSINESS_TIME_ZONE = 'Asia/Kolkata';

/**
 * Parses a YYYY-MM-DD business date into a UTC-midnight Date.
 *
 * Rejects impossible calendar dates. `new Date('2026-02-31T00:00:00Z')` silently rolls
 * over to 3 March, which would store an expense or bill on the wrong day.
 */
export function parseUtcDate(dateStr: string, fieldName = 'date'): Date {
  const date = new Date(`${dateStr}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== dateStr) {
    throw new ValidationError(`Invalid ${fieldName}: ${dateStr} is not a real calendar date`);
  }
  return date;
}

/**
 * Today's business date (YYYY-MM-DD) in the restaurant's time zone.
 * `new Date().toISOString()` is UTC, which reports "yesterday" until 05:30 IST —
 * right across breakfast preparation.
 */
export function todayBusinessDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: BUSINESS_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export const isoDateSchemaMessage = 'Date must be in YYYY-MM-DD format';
export const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;
