import { describe, expect, it } from 'vitest';
import { ValidationError } from '../../src/common/errors/app-error';
import { parseUtcDate, todayBusinessDate } from '../../src/common/utils/date';

describe('parseUtcDate', () => {
  it('parses a real calendar date at UTC midnight', () => {
    expect(parseUtcDate('2026-12-01').toISOString()).toBe('2026-12-01T00:00:00.000Z');
    expect(parseUtcDate('2028-02-29').toISOString()).toBe('2028-02-29T00:00:00.000Z');
  });

  it('rejects impossible dates instead of rolling them into the next month', () => {
    expect(() => parseUtcDate('2026-02-31')).toThrow(ValidationError);
    expect(() => parseUtcDate('2026-02-29')).toThrow(ValidationError);
    expect(() => parseUtcDate('2026-13-01')).toThrow(ValidationError);
    expect(() => parseUtcDate('not-a-date')).toThrow(ValidationError);
  });
});

describe('todayBusinessDate', () => {
  it('uses the IST calendar day, not UTC, during early-morning breakfast prep', () => {
    // 00:30 IST on 2 Dec = 19:00 UTC on 1 Dec.
    expect(todayBusinessDate(new Date('2026-12-01T19:00:00.000Z'))).toBe('2026-12-02');
  });

  it('matches UTC once both calendars agree', () => {
    expect(todayBusinessDate(new Date('2026-12-02T10:00:00.000Z'))).toBe('2026-12-02');
  });
});
