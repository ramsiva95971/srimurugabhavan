import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { apiRequest, ApiClientError, newIdempotencyKey } from '../lib/api';
import { formatDateDisplay, formatQty, formatUnit, todayIsoDate } from '../lib/format';
import { useToast } from '../lib/toast';
import type { UnitType } from '../lib/types';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  Modal,
  PageHeader,
  StatusBadge,
} from '../components/UiPrimitives';

interface StockDashboardItem {
  id: string;
  name: string;
  tamilName: string | null;
  baseUnit: UnitType;
  customUnitName: string | null;
  openingQty: string;
  purchasedQty: string;
  returnedQty: string;
  consumedQty: string;
  wastageQty: string;
  currentStock: string;
  reorderLevel: string;
  lastUnitCost: string;
  stockValuation: string;
  isLowStock: boolean;
}

interface StockDashboardResponse {
  ingredientCount: number;
  lowStockCount: number;
  totalValuation: string;
  items: StockDashboardItem[];
}

interface StockTxn {
  id: string;
  transactionType: string;
  quantityDelta: string;
  inputQuantity: string;
  inputUnit: UnitType;
  balanceAfter: string;
  transactionDate: string;
  reason: string | null;
  ingredient: { name: string; baseUnit: UnitType; customUnitName: string | null };
}

const UNITS: UnitType[] = ['KILOGRAMS', 'GRAMS', 'LITRES', 'MILLILITRES', 'PIECES', 'CUSTOM'];

export function StockPage() {
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<'inventory' | 'ledger'>('inventory');
  const [addOpen, setAddOpen] = useState(false);
  const [ingName, setIngName] = useState('');
  const [ingTamil, setIngTamil] = useState('');
  const [ingUnit, setIngUnit] = useState<UnitType>('KILOGRAMS');
  const [ingCustomUnit, setIngCustomUnit] = useState('');
  const [reorderLevel, setReorderLevel] = useState('5');
  const [unitCost, setUnitCost] = useState('0');

  const [moveModal, setMoveModal] = useState<{
    kind: 'opening-stock' | 'consumption' | 'wastage';
    item: StockDashboardItem;
  } | null>(null);
  const [moveQty, setMoveQty] = useState('');
  const [moveUnit, setMoveUnit] = useState<UnitType>('KILOGRAMS');
  const [moveDate, setMoveDate] = useState(todayIsoDate());
  const [moveReason, setMoveReason] = useState('');

  const dashboardQuery = useQuery({
    queryKey: ['inventory-dashboard'],
    queryFn: () => apiRequest<StockDashboardResponse>('/inventory/dashboard'),
  });

  const txnsQuery = useQuery({
    queryKey: ['inventory-transactions'],
    enabled: tab === 'ledger',
    queryFn: () => apiRequest<StockTxn[]>('/inventory/transactions?limit=50'),
  });

  const createIngMutation = useMutation({
    mutationFn: () =>
      apiRequest('/inventory/ingredients', {
        method: 'POST',
        idempotencyKey: newIdempotencyKey(),
        body: JSON.stringify({
          name: ingName,
          tamilName: ingTamil || null,
          baseUnit: ingUnit,
          customUnitName: ingUnit === 'CUSTOM' ? ingCustomUnit : null,
          reorderLevel,
          lastUnitCost: unitCost,
        }),
      }),
    onSuccess: () => {
      showToast('Ingredient created');
      setAddOpen(false);
      setIngName('');
      setIngTamil('');
      void queryClient.invalidateQueries({ queryKey: ['inventory-dashboard'] });
    },
    onError: (err) => {
      showToast(err instanceof ApiClientError ? err.message : 'Failed to create ingredient', 'error');
    },
  });

  const moveMutation = useMutation({
    mutationFn: () => {
      const m = moveModal!;
      return apiRequest(`/inventory/${m.kind}`, {
        method: 'POST',
        idempotencyKey: newIdempotencyKey(),
        body: JSON.stringify({
          ingredientId: m.item.id,
          quantity: moveQty,
          unit: moveUnit,
          transactionDate: moveDate,
          ...(m.kind === 'wastage' || m.kind === 'consumption' ? { reason: moveReason || undefined } : {}),
        }),
      });
    },
    onSuccess: () => {
      showToast('Stock movement recorded');
      setMoveModal(null);
      setMoveQty('');
      setMoveReason('');
      void queryClient.invalidateQueries({ queryKey: ['inventory-dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['inventory-transactions'] });
    },
    onError: (err) => {
      showToast(err instanceof ApiClientError ? err.message : 'Stock update failed', 'error');
    },
  });

  const dash = dashboardQuery.data?.data;
  const items = dash?.items ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Stock & Inventory"
        subtitle="சரக்கு & இருப்பு · Manage raw ingredients"
        actions={
          <button type="button" onClick={() => setAddOpen(true)} className="btn-primary">
            <Plus className="h-4 w-4" />
            <span>Add (சேர்)</span>
          </button>
        }
      />

      {/* Compact Summary & Clean Tabs */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ember-muted">
          <span>
            {dash?.ingredientCount ?? 0} ingredients (பொருட்கள்) ·{' '}
            <strong className={(dash?.lowStockCount ?? 0) > 0 ? 'text-ember-primary' : 'text-ember-text'}>
              {dash?.lowStockCount ?? 0} low stock (குறைவு)
            </strong>
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1 rounded-xl border border-ember-border bg-ember-bg p-1">
          <button
            type="button"
            onClick={() => setTab('inventory')}
            className={`min-h-[38px] rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors ${
              tab === 'inventory' ? 'bg-ember-card text-ember-primary shadow-sm' : 'text-ember-muted hover:text-ember-text'
            }`}
          >
            Ingredients (பொருட்கள்)
          </button>
          <button
            type="button"
            onClick={() => setTab('ledger')}
            className={`min-h-[38px] rounded-lg px-2 py-1.5 text-xs font-semibold transition-colors ${
              tab === 'ledger' ? 'bg-ember-card text-ember-primary shadow-sm' : 'text-ember-muted hover:text-ember-text'
            }`}
          >
            History (வரலாறு)
          </button>
        </div>
      </div>

      {tab === 'inventory' && (
        <>
          {dashboardQuery.isLoading && <LoadingState />}
          {dashboardQuery.isError && <ErrorState message="Failed to load stock dashboard" />}
          {!dashboardQuery.isLoading && items.length === 0 && (
            <EmptyState
              title="No ingredients configured yet"
              description="Add raw ingredients (e.g., Ponni Rice, Toor Dal, Cooking Oil) to track opening stock, purchases, consumption, and wastage."
            />
          )}

          {items.length > 0 && (
            <>
              {/* Mobile Card List */}
              <div className="space-y-3 md:hidden">
                {items.map((ing) => (
                  <div key={ing.id} className="card-surface space-y-3 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-ember-text">{ing.name}</p>
                        <p className="text-xs text-ember-muted">
                          {ing.tamilName ? `${ing.tamilName} · ` : ''}
                          {formatUnit(ing.baseUnit, ing.customUnitName)}
                        </p>
                      </div>
                      <StatusBadge
                        status={
                          Number(ing.currentStock) <= 0
                            ? 'Out of Stock'
                            : ing.isLowStock
                              ? 'Low Stock'
                              : 'OK'
                        }
                        tone={
                          Number(ing.currentStock) <= 0
                            ? 'red'
                            : ing.isLowStock
                              ? 'amber'
                              : 'green'
                        }
                      />
                    </div>

                    <div className="flex items-center justify-between rounded-lg bg-ember-bg px-3 py-2 text-xs">
                      <span className="text-ember-muted">Available (இருப்பு)</span>
                      <span className="num-cell text-sm font-bold text-ember-text">
                        {formatQty(ing.currentStock)} {formatUnit(ing.baseUnit, ing.customUnitName)}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setMoveModal({ kind: 'opening-stock', item: ing });
                          setMoveUnit(ing.baseUnit);
                        }}
                        className="btn-sm-secondary flex-1"
                      >
                        + Stock (சேர்)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMoveModal({ kind: 'consumption', item: ing });
                          setMoveUnit(ing.baseUnit);
                        }}
                        className="btn-sm-secondary flex-1"
                      >
                        Used (பயன்)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMoveModal({ kind: 'wastage', item: ing });
                          setMoveUnit(ing.baseUnit);
                        }}
                        className="btn-sm-secondary flex-1"
                      >
                        Waste (வீண்)
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Table */}
              <div className="card-surface hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead className="table-header">
                  <tr>
                    <th className="px-4 py-3">Ingredient</th>
                    <th className="px-4 py-3">Unit</th>
                    <th className="px-4 py-3 text-right">Opening</th>
                    <th className="px-4 py-3 text-right">Purchased</th>
                    <th className="px-4 py-3 text-right">Consumed</th>
                    <th className="px-4 py-3 text-right">Wastage</th>
                    <th className="px-4 py-3 text-right">Available</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ember-border/60">
                  {items.map((ing) => (
                    <tr key={ing.id} className="table-row">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-ember-text">{ing.name}</p>
                        {ing.tamilName && <p className="text-xs text-ember-muted">{ing.tamilName}</p>}
                      </td>
                      <td className="px-4 py-3">{formatUnit(ing.baseUnit, ing.customUnitName)}</td>
                      <td className="num-cell px-4 py-3 text-right">{formatQty(ing.openingQty)}</td>
                      <td className="num-cell px-4 py-3 text-right text-emerald-700">{formatQty(ing.purchasedQty)}</td>
                      <td className="num-cell px-4 py-3 text-right">{formatQty(ing.consumedQty)}</td>
                      <td className="num-cell px-4 py-3 text-right text-ember-primary">{formatQty(ing.wastageQty)}</td>
                      <td className="num-cell px-4 py-3 text-right font-bold">{formatQty(ing.currentStock)}</td>
                      <td className="px-4 py-3">
                        <StatusBadge
                          status={
                            Number(ing.currentStock) <= 0
                              ? 'Out of Stock'
                              : ing.isLowStock
                                ? 'Low Stock'
                                : 'OK'
                          }
                          tone={
                            Number(ing.currentStock) <= 0
                              ? 'red'
                              : ing.isLowStock
                                ? 'amber'
                                : 'green'
                          }
                        />
                      </td>
                      <td className="px-4 py-3 text-right space-x-1">
                        <button
                          type="button"
                          onClick={() => {
                            setMoveModal({ kind: 'opening-stock', item: ing });
                            setMoveUnit(ing.baseUnit);
                          }}
                          className="btn-sm-secondary"
                        >
                          + Stock (சேர்)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMoveModal({ kind: 'consumption', item: ing });
                            setMoveUnit(ing.baseUnit);
                          }}
                          className="btn-sm-secondary"
                        >
                          Used (பயன்)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMoveModal({ kind: 'wastage', item: ing });
                            setMoveUnit(ing.baseUnit);
                          }}
                          className="btn-sm-secondary"
                        >
                          Waste (வீண்)
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            </>
          )}
        </>
      )}

      {tab === 'ledger' && (
        <div className="card-surface overflow-x-auto">
          {txnsQuery.isLoading ? (
            <LoadingState />
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="table-header">
                <tr>
                  <th className="px-4 py-3">Date (தேதி)</th>
                  <th className="px-4 py-3">Ingredient (பொருள்)</th>
                  <th className="px-4 py-3">Type (வகை)</th>
                  <th className="px-4 py-3 text-right">Qty (அளவு)</th>
                  <th className="px-4 py-3 text-right">Balance (இருப்பு)</th>
                  <th className="px-4 py-3">Reason (காரணம்)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ember-border/60">
                {(txnsQuery.data?.data ?? []).map((t) => (
                  <tr key={t.id} className="table-row">
                    <td className="px-4 py-3">{formatDateDisplay(t.transactionDate)}</td>
                    <td className="px-4 py-3 font-semibold">{t.ingredient.name}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={t.transactionType} />
                    </td>
                    <td className="num-cell px-4 py-3 text-right font-bold">
                      {Number(t.quantityDelta) > 0 ? `+${formatQty(t.quantityDelta)}` : formatQty(t.quantityDelta)}
                    </td>
                    <td className="num-cell px-4 py-3 text-right">{formatQty(t.balanceAfter)}</td>
                    <td className="px-4 py-3 text-ember-muted">{t.reason ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      <Modal open={addOpen} title="Add Ingredient (புதிய பொருள் சேர்)" onClose={() => setAddOpen(false)}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createIngMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <input type="text" placeholder="Ingredient Name * (பொருள் பெயர்)" value={ingName} onChange={(e) => setIngName(e.target.value)} className="input-field" required />
            <input type="text" placeholder="Tamil Name (தமிழ் பெயர்)" value={ingTamil} onChange={(e) => setIngTamil(e.target.value)} className="input-field" />
            <select value={ingUnit} onChange={(e) => setIngUnit(e.target.value as UnitType)} className="input-field">
              {UNITS.map((u) => (
                <option key={u} value={u}>{u}</option>
              ))}
            </select>
            {ingUnit === 'CUSTOM' && (
              <input type="text" placeholder="Custom Unit (e.g., Packet)" value={ingCustomUnit} onChange={(e) => setIngCustomUnit(e.target.value)} className="input-field" required />
            )}
            <input type="number" inputMode="decimal" step="0.001" placeholder="Reorder Level" value={reorderLevel} onChange={(e) => setReorderLevel(e.target.value)} className="input-field" />
            <input type="number" inputMode="decimal" step="0.01" placeholder="Last Unit Cost (₹)" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} className="input-field" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAddOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={createIngMutation.isPending} className="btn-primary">Save Ingredient</button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(moveModal)}
        title={`${moveModal?.kind.replace('-', ' ').toUpperCase() ?? ''}: ${moveModal?.item.name ?? ''}`}
        onClose={() => setMoveModal(null)}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            moveMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <input type="number" inputMode="decimal" step="0.001" min="0.001" placeholder="Quantity *" value={moveQty} onChange={(e) => setMoveQty(e.target.value)} className="input-field" required />
            <select value={moveUnit} onChange={(e) => setMoveUnit(e.target.value as UnitType)} className="input-field">
              {UNITS.map((u) => (
                <option key={u} value={u}>{u}</option>
              ))}
            </select>
            <input type="date" value={moveDate} onChange={(e) => setMoveDate(e.target.value)} className="input-field" required />
          </div>
          {(moveModal?.kind === 'wastage' || moveModal?.kind === 'consumption') && (
            <input
              type="text"
              placeholder={moveModal.kind === 'wastage' ? 'Wastage Reason *' : 'Reason (optional)'}
              value={moveReason}
              onChange={(e) => setMoveReason(e.target.value)}
              className="input-field w-full"
              required={moveModal.kind === 'wastage'}
            />
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setMoveModal(null)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={moveMutation.isPending} className="btn-primary">Record</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
