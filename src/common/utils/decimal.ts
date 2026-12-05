import { Prisma } from '@prisma/client';

export type DecimalInput = Prisma.Decimal | number | string;

/**
 * Converts a DecimalInput into a Prisma.Decimal instance.
 * Strings or Prisma.Decimal values preserve exact base-10 representation.
 */
export function toDecimal(value: DecimalInput): Prisma.Decimal {
  if (value instanceof Prisma.Decimal) {
    return value;
  }
  return new Prisma.Decimal(value);
}

/**
 * Adds two decimal values safely without IEEE-754 floating-point drift.
 */
export function addDecimal(a: DecimalInput, b: DecimalInput): Prisma.Decimal {
  return toDecimal(a).plus(toDecimal(b));
}

/**
 * Subtracts b from a safely using Prisma.Decimal.
 */
export function subtractDecimal(a: DecimalInput, b: DecimalInput): Prisma.Decimal {
  return toDecimal(a).minus(toDecimal(b));
}

/**
 * Computes sold quantity: cooked - remaining - wastage.
 */
export function calculateSoldQuantity(
  cookedQty: DecimalInput,
  remainingQty: DecimalInput,
  wastageQty: DecimalInput = 0,
): Prisma.Decimal {
  const cooked = toDecimal(cookedQty);
  const remaining = toDecimal(remainingQty);
  const wastage = toDecimal(wastageQty);
  return cooked.minus(remaining).minus(wastage);
}

/**
 * Formats a Prisma.Decimal as a fixed-scale string for consistent API serialization.
 */
export function formatDecimal(value: DecimalInput, scale = 3): string {
  return toDecimal(value).toFixed(scale);
}
