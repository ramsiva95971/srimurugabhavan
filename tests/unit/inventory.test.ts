import { UnitType } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { ValidationError } from '../../src/common/errors/app-error';
import { convertQuantityUnit } from '../../src/modules/inventory/unit-conversion';

describe('Inventory Unit Conversion', () => {
  it('converts GRAMS to KILOGRAMS and back accurately', () => {
    expect(convertQuantityUnit('500', UnitType.GRAMS, UnitType.KILOGRAMS).toFixed(3)).toBe('0.500');
    expect(convertQuantityUnit('2.5', UnitType.KILOGRAMS, UnitType.GRAMS).toFixed(3)).toBe(
      '2500.000',
    );
  });

  it('converts MILLILITRES to LITRES and back accurately', () => {
    expect(convertQuantityUnit('250', UnitType.MILLILITRES, UnitType.LITRES).toFixed(3)).toBe(
      '0.250',
    );
    expect(convertQuantityUnit('1.5', UnitType.LITRES, UnitType.MILLILITRES).toFixed(3)).toBe(
      '1500.000',
    );
  });

  it('rejects incompatible unit conversions (e.g. KILOGRAMS to LITRES)', () => {
    expect(() => convertQuantityUnit('10', UnitType.KILOGRAMS, UnitType.LITRES)).toThrow(
      ValidationError,
    );
    expect(() => convertQuantityUnit('5', UnitType.PIECES, UnitType.GRAMS)).toThrow(
      ValidationError,
    );
  });
});
