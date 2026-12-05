import { type Prisma, UnitType } from '@prisma/client';
import { ValidationError } from '../../common/errors/app-error';
import { toDecimal } from '../../common/utils/decimal';

/**
 * Converts a quantity from `fromUnit` to `toUnit` using exact base-10 Decimal arithmetic.
 * Supports metric mass (GRAMS <-> KILOGRAMS) and metric volume (MILLILITRES <-> LITRES).
 */
export function convertQuantityUnit(
  quantity: Prisma.Decimal | string | number,
  fromUnit: UnitType,
  toUnit: UnitType,
): Prisma.Decimal {
  const qty = toDecimal(quantity);

  if (fromUnit === toUnit) {
    return qty.toDecimalPlaces(3);
  }

  if (fromUnit === UnitType.GRAMS && toUnit === UnitType.KILOGRAMS) {
    return qty.div(1000).toDecimalPlaces(3);
  }
  if (fromUnit === UnitType.KILOGRAMS && toUnit === UnitType.GRAMS) {
    return qty.mul(1000).toDecimalPlaces(3);
  }

  if (fromUnit === UnitType.MILLILITRES && toUnit === UnitType.LITRES) {
    return qty.div(1000).toDecimalPlaces(3);
  }
  if (fromUnit === UnitType.LITRES && toUnit === UnitType.MILLILITRES) {
    return qty.mul(1000).toDecimalPlaces(3);
  }

  throw new ValidationError(`Incompatible units: cannot convert from ${fromUnit} to ${toUnit}`);
}
