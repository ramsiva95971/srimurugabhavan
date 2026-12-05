import type { UnitType } from './types';

export function todayIsoDate(): string {
  const now = new Date();
  const offsetMs = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offsetMs).toISOString().slice(0, 10);
}

export function firstDayOfMonthIso(): string {
  const today = todayIsoDate();
  return `${today.slice(0, 8)}01`;
}

export function formatCurrency(value: string | number | null | undefined): string {
  const num = Number(value ?? 0);
  if (Number.isNaN(num)) return '₹0.00';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatQty(value: string | number | null | undefined): string {
  const num = Number(value ?? 0);
  if (Number.isNaN(num)) return '0';
  return num.toFixed(3).replace(/\.?0+$/, '');
}

export function formatUnit(unitType: UnitType | null, customUnitName: string | null): string {
  if (!unitType) return 'Not Configured';
  if (unitType === 'CUSTOM') return customUnitName || 'Custom';
  return unitType.charAt(0) + unitType.slice(1).toLowerCase();
}

export function formatDateDisplay(iso: string): string {
  return iso.slice(0, 10);
}
