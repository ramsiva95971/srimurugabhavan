import { describe, expect, it } from 'vitest';
import { ValidationError } from '../../src/common/errors/app-error';
import {
  addDecimal,
  calculateSoldQuantity,
  formatDecimal,
  subtractDecimal,
} from '../../src/common/utils/decimal';
import { validateAndComputeQuantities } from '../../src/modules/food/food.service';

describe('Decimal precision & food quantity calculations', () => {
  it('avoids IEEE-754 floating-point drift on decimal addition and subtraction', () => {
    // 0.1 + 0.2 in JS float is 0.30000000000000004
    const sum = addDecimal('0.1', '0.2');
    expect(sum.toFixed(3)).toBe('0.300');

    const diff = subtractDecimal('100.3', '0.1');
    expect(diff.toFixed(3)).toBe('100.200');
  });

  it('calculates sold quantity accurately: cooked - remaining - wastage', () => {
    const sold = calculateSoldQuantity(100, 20, 5);
    expect(formatDecimal(sold, 3)).toBe('75.000');

    const decimalSold = calculateSoldQuantity('125.750', '15.250', '2.500');
    expect(decimalSold.toFixed(3)).toBe('108.000');
  });

  it('rejects negative cooked, remaining, or wastage quantities', () => {
    expect(() => validateAndComputeQuantities(-1, 0, 0)).toThrow(ValidationError);
    expect(() => validateAndComputeQuantities(10, -1, 0)).toThrow(ValidationError);
    expect(() => validateAndComputeQuantities(10, 0, -0.5)).toThrow(ValidationError);
  });

  it('rejects remaining quantity exceeding cooked quantity', () => {
    expect(() => validateAndComputeQuantities(50, 51, 0)).toThrow(
      'Remaining quantity cannot exceed cooked quantity',
    );
  });

  it('rejects remaining + wastage exceeding cooked quantity', () => {
    expect(() => validateAndComputeQuantities(100, 80, 25)).toThrow(
      'Remaining plus wastage quantity cannot exceed cooked quantity',
    );
  });

  it('allows exact boundary where remaining + wastage equals cooked quantity (sold = 0)', () => {
    const result = validateAndComputeQuantities('50.000', '40.000', '10.000');
    expect(result.soldQty.toFixed(3)).toBe('0.000');
  });
});
