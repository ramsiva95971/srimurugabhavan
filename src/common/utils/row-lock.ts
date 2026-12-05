import type { Prisma } from '@prisma/client';

/**
 * Tables whose rows hold running balances that are read, recomputed and written back.
 * Kept as an explicit whitelist because the table name is interpolated into SQL.
 */
export type LockableTable =
  | 'purchase_bills'
  | 'suppliers'
  | 'ingredients'
  | 'function_orders'
  | 'meal_sessions'
  | 'salary_records'
  | 'staff_advances';

/**
 * Takes a row-level write lock (SELECT ... FOR UPDATE) inside an interactive transaction.
 *
 * Postgres runs Prisma transactions at READ COMMITTED, so a plain read followed by an
 * absolute write lets two concurrent requests overwrite each other's balance change
 * (e.g. two payments against the same bill). Locking the row first serialises those
 * writers; the second waits and then reads the committed value.
 *
 * Call it BEFORE reading the row you are about to recompute.
 */
export async function lockRow(
  tx: Prisma.TransactionClient,
  table: LockableTable,
  id: string,
): Promise<void> {
  await tx.$queryRawUnsafe(`SELECT 1 FROM "${table}" WHERE id = $1::uuid FOR UPDATE`, id);
}

/** Locks several rows of one table in a stable order to avoid deadlocks. */
export async function lockRows(
  tx: Prisma.TransactionClient,
  table: LockableTable,
  ids: string[],
): Promise<void> {
  const unique = Array.from(new Set(ids)).sort();
  for (const id of unique) {
    await lockRow(tx, table, id);
  }
}
