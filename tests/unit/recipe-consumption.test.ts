import { UnitType } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { toDecimal } from '../../src/common/utils/decimal';
import { convertQuantityUnit } from '../../src/modules/inventory/unit-conversion';

describe('Phase 8 Recipe Consumption Calculations (Chicken Biryani Example)', () => {
  it('computes exact ingredient deductions for 20 plates with unit conversion', () => {
    const plates = toDecimal('20');

    // Rice: 250 grams per plate -> 5000 grams = 5.000 KG
    const riceRaw = plates.mul('250').toDecimalPlaces(3);
    const riceKg = convertQuantityUnit(riceRaw, UnitType.GRAMS, UnitType.KILOGRAMS);
    expect(riceKg.toFixed(3)).toBe('5.000');

    // Chicken: 200 grams per plate -> 4000 grams = 4.000 KG
    const chickenRaw = plates.mul('200').toDecimalPlaces(3);
    const chickenKg = convertQuantityUnit(chickenRaw, UnitType.GRAMS, UnitType.KILOGRAMS);
    expect(chickenKg.toFixed(3)).toBe('4.000');

    // Oil: 20 ML per plate -> 400 ML = 0.400 Litres
    const oilRaw = plates.mul('20').toDecimalPlaces(3);
    expect(oilRaw.toFixed(3)).toBe('400.000');
    const oilLitres = convertQuantityUnit(oilRaw, UnitType.MILLILITRES, UnitType.LITRES);
    expect(oilLitres.toFixed(3)).toBe('0.400');
  });
});
