import { describe, expect, it } from 'vitest';
import {
  firstDayOfMonthIso,
  formatCurrency,
  formatDateDisplay,
  formatQty,
  formatUnit,
  todayIsoDate,
} from './format';

describe('format utilities', () => {
  it('formats INR currency accurately for numbers, strings, null, and invalid inputs', () => {
    expect(formatCurrency(0)).toBe('₹0.00');
    expect(formatCurrency(1250.5)).toBe('₹1,250.50');
    expect(formatCurrency('100000')).toBe('₹1,00,000.00');
    expect(formatCurrency(null)).toBe('₹0.00');
    expect(formatCurrency(undefined)).toBe('₹0.00');
    expect(formatCurrency('not-a-number')).toBe('₹0.00');
  });

  it('formats quantities without trailing zeroes', () => {
    expect(formatQty(10)).toBe('10');
    expect(formatQty('12.500')).toBe('12.5');
    expect(formatQty('3.125')).toBe('3.125');
    expect(formatQty(null)).toBe('0');
    expect(formatQty('invalid')).toBe('0');
  });

  it('formats unit labels including custom units and unconfigured state', () => {
    expect(formatUnit(null, null)).toBe('Not Configured');
    expect(formatUnit('LITRES', null)).toBe('Litres');
    expect(formatUnit('PIECES', null)).toBe('Pieces');
    expect(formatUnit('CUSTOM', 'Packets')).toBe('Packets');
    expect(formatUnit('CUSTOM', null)).toBe('Custom');
  });

  it('formats ISO date strings and computes today/month-start ISO dates', () => {
    expect(formatDateDisplay('2026-12-01T10:20:30.000Z')).toBe('2026-12-01');
    expect(todayIsoDate()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(firstDayOfMonthIso()).toMatch(/^\d{4}-\d{2}-01$/);
  });
});
