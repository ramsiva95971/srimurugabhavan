import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { apiRequest, getApiErrorMessage, newIdempotencyKey } from '../lib/api';
import { formatUnit } from '../lib/format';
import { useToast } from '../lib/toast';
import type { FoodItem, MealCode, MealTypeWithItems, UnitType } from '../lib/types';
import {
  ErrorState,
  LoadingState,
  Modal,
  PageHeader,
  StatusBadge,
} from '../components/UiPrimitives';

const UNIT_OPTIONS: UnitType[] = [
  'PIECES',
  'KILOGRAMS',
  'GRAMS',
  'LITRES',
  'MILLILITRES',
  'PORTIONS',
  'PLATES',
  'CUSTOM',
];

export function MealManagementPage({ embedded = false }: { embedded?: boolean }) {
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const [selectedMeal, setSelectedMeal] = useState<MealCode>('BREAKFAST');
  const [statusFilter, setStatusFilter] = useState<'active' | 'inactive'>('active');
  const [unitModalItem, setUnitModalItem] = useState<FoodItem | null>(null);
  const [unitType, setUnitType] = useState<UnitType>('PIECES');
  const [customUnitName, setCustomUnitName] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [tamilName, setTamilName] = useState('');
  const [englishName, setEnglishName] = useState('');
  const [newMealCodes, setNewMealCodes] = useState<MealCode[]>(['BREAKFAST']);

  const mealTypesQuery = useQuery({
    queryKey: ['meal-types'],
    queryFn: () => apiRequest<MealTypeWithItems[]>('/meal-types'),
  });

  const inactiveItemsQuery = useQuery({
    queryKey: ['food-items-inactive', selectedMeal],
    enabled: statusFilter === 'inactive',
    queryFn: () =>
      apiRequest<FoodItem[]>(`/food-items?mealCode=${selectedMeal}&isActive=false&limit=100`),
  });

  const updateUnitMutation = useMutation({
    mutationFn: ({ id, unitType: ut, customUnitName: cu }: { id: string; unitType: UnitType; customUnitName?: string }) =>
      apiRequest<FoodItem>(`/food-items/${id}/unit`, {
        method: 'PATCH',
        body: JSON.stringify({ unitType: ut, customUnitName: ut === 'CUSTOM' ? cu : null }),
      }),
    onSuccess: () => {
      showToast('Measurement unit updated');
      setUnitModalItem(null);
      void queryClient.invalidateQueries({ queryKey: ['meal-types'] });
    },
    onError: (err) => {
      showToast(getApiErrorMessage(err, 'Failed to update unit'), 'error');
    },
  });

  const createItemMutation = useMutation({
    mutationFn: () =>
      apiRequest<FoodItem>('/food-items', {
        method: 'POST',
        idempotencyKey: newIdempotencyKey(),
        body: JSON.stringify({
          tamilName,
          englishName: englishName || null,
          mealCodes: newMealCodes,
        }),
      }),
    onSuccess: () => {
      showToast('Food item created');
      setCreateOpen(false);
      setTamilName('');
      setEnglishName('');
      void queryClient.invalidateQueries({ queryKey: ['meal-types'] });
    },
    onError: (err) => {
      showToast(getApiErrorMessage(err, 'Failed to create item'), 'error');
    },
  });

  const toggleActiveMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      apiRequest<FoodItem>(`/food-items/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive }),
      }),
    onSuccess: () => {
      showToast('Food item status updated');
      void queryClient.invalidateQueries({ queryKey: ['meal-types'] });
      void queryClient.invalidateQueries({ queryKey: ['food-items-inactive'] });
    },
  });

  const mealTypes = mealTypesQuery.data?.data ?? [];
  const activeMeal = mealTypes.find((m) => m.code === selectedMeal);
  const displayedItems: FoodItem[] =
    statusFilter === 'active'
      ? (activeMeal?.foodAssignments.map((a) => a.foodItem) ?? [])
      : (inactiveItemsQuery.data?.data ?? []);

  const addFoodButton = (
    <button type="button" onClick={() => setCreateOpen(true)} className="btn-primary">
      <Plus className="h-4 w-4" />
      <span>Add Food Item</span>
    </button>
  );

  return (
    <div>
      {!embedded ? (
        <PageHeader
          title="Meal Management"
          subtitle="Menu items and units"
          actions={addFoodButton}
        />
      ) : (
        <div className="mb-4 flex justify-end">{addFoodButton}</div>
      )}

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {mealTypes.map((m) => (
            <button
              key={m.code}
              type="button"
              onClick={() => setSelectedMeal(m.code)}
              className={selectedMeal === m.code ? 'btn-primary' : 'btn-secondary'}
            >
              {m.name} ({m.tamilName}) — {m.foodAssignments.length}
            </button>
          ))}
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setStatusFilter('active')}
            className={statusFilter === 'active' ? 'btn-sm-primary' : 'btn-sm-secondary'}
          >
            Show Active
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('inactive')}
            className={statusFilter === 'inactive' ? 'btn-sm-primary' : 'btn-sm-secondary'}
          >
            Show Inactive
          </button>
        </div>
      </div>

      {(mealTypesQuery.isLoading || (statusFilter === 'inactive' && inactiveItemsQuery.isLoading)) && (
        <LoadingState />
      )}
      {mealTypesQuery.isError && <ErrorState message="Failed to load meal menus" />}

      {activeMeal && (
        <>
          {/* Mobile Card List */}
          <div className="space-y-3 md:hidden">
            {displayedItems.length === 0 ? (
              <div className="card-surface px-4 py-8 text-center text-sm text-ember-muted">
                No {statusFilter} food items in {activeMeal.name}.
              </div>
            ) : (
              displayedItems.map((foodItem) => (
                <div key={foodItem.id} className="card-surface space-y-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-ember-text">{foodItem.tamilName}</p>
                      {foodItem.englishName && (
                        <p className="text-xs text-ember-muted">{foodItem.englishName}</p>
                      )}
                    </div>
                    <StatusBadge
                      status={foodItem.isActive ? 'Active' : 'Inactive'}
                      tone={foodItem.isActive ? 'green' : 'neutral'}
                    />
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-ember-muted">Unit</span>
                    {foodItem.unitType ? (
                      <StatusBadge
                        status={formatUnit(foodItem.unitType, foodItem.customUnitName)}
                        tone="green"
                      />
                    ) : (
                      <StatusBadge status="Unconfigured" tone="red" />
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setUnitModalItem(foodItem);
                        setUnitType(foodItem.unitType ?? 'PIECES');
                        setCustomUnitName(foodItem.customUnitName ?? '');
                      }}
                      className="btn-sm-secondary flex-1"
                    >
                      Configure Unit
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        toggleActiveMutation.mutate({
                          id: foodItem.id,
                          isActive: !foodItem.isActive,
                        })
                      }
                      className={`${foodItem.isActive ? 'btn-sm-secondary' : 'btn-sm-primary'} flex-1`}
                    >
                      {foodItem.isActive ? 'Deactivate' : 'Reactivate'}
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Desktop Table */}
          <div className="card-surface hidden overflow-x-auto md:block">
          <table className="w-full text-left text-sm">
            <thead className="table-header">
              <tr>
                <th className="px-4 py-3">#</th>
                <th className="px-4 py-3">Tamil Name</th>
                <th className="px-4 py-3">English Name</th>
                <th className="px-4 py-3">Configured Unit</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {displayedItems.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-sm text-ember-muted">
                    No {statusFilter} food items in {activeMeal.name}.
                  </td>
                </tr>
              ) : (
                displayedItems.map((foodItem, idx) => (
                  <tr key={foodItem.id} className="table-row">
                    <td className="px-4 py-3 text-ember-muted">{idx + 1}</td>
                    <td className="px-4 py-3 font-semibold text-ember-text">
                      {foodItem.tamilName}
                    </td>
                    <td className="px-4 py-3 text-neutral-700">{foodItem.englishName ?? '—'}</td>
                    <td className="px-4 py-3">
                      {foodItem.unitType ? (
                        <StatusBadge
                          status={formatUnit(foodItem.unitType, foodItem.customUnitName)}
                          tone="green"
                        />
                      ) : (
                        <StatusBadge status="Unconfigured" tone="red" />
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge
                        status={foodItem.isActive ? 'Active' : 'Inactive'}
                        tone={foodItem.isActive ? 'green' : 'neutral'}
                      />
                    </td>
                    <td className="px-4 py-3 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => {
                          setUnitModalItem(foodItem);
                          setUnitType(foodItem.unitType ?? 'PIECES');
                          setCustomUnitName(foodItem.customUnitName ?? '');
                        }}
                        className="btn-sm-secondary"
                      >
                        Configure Unit
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          toggleActiveMutation.mutate({
                            id: foodItem.id,
                            isActive: !foodItem.isActive,
                          })
                        }
                        className={foodItem.isActive ? 'btn-sm-secondary' : 'btn-sm-primary'}
                      >
                        {foodItem.isActive ? 'Deactivate' : 'Reactivate'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        </>
      )}

      <Modal
        open={Boolean(unitModalItem)}
        title={`Configure Unit: ${unitModalItem?.tamilName ?? ''}`}
        onClose={() => setUnitModalItem(null)}
      >
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-semibold">Measurement Unit</label>
            <select
              value={unitType}
              onChange={(e) => setUnitType(e.target.value as UnitType)}
              className="mt-1 w-full rounded-lg border border-ember-border px-3 py-2.5 text-sm"
            >
              {UNIT_OPTIONS.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>
          {unitType === 'CUSTOM' && (
            <div>
              <label className="block text-sm font-semibold">Custom Unit Name</label>
              <input
                type="text"
                value={customUnitName}
                onChange={(e) => setCustomUnitName(e.target.value)}
                placeholder="e.g., Buckets, Trays"
                className="mt-1 w-full rounded-lg border border-ember-border px-3 py-2.5 text-sm"
              />
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setUnitModalItem(null)}
              className="rounded-lg border border-ember-border px-4 py-2 text-sm font-semibold"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={updateUnitMutation.isPending}
              onClick={() =>
                unitModalItem &&
                updateUnitMutation.mutate({
                  id: unitModalItem.id,
                  unitType,
                  customUnitName,
                })
              }
              className="rounded-lg bg-ember-primary hover:bg-ember-primary-hover px-4 py-2 text-sm font-semibold text-white"
            >
              Save Unit
            </button>
          </div>
        </div>
      </Modal>

      <Modal open={createOpen} title="Add Master Food Item" onClose={() => setCreateOpen(false)}>
        <div className="space-y-4">
          <div>
            <label className="block text-sm font-semibold">Tamil Name *</label>
            <input
              type="text"
              value={tamilName}
              onChange={(e) => setTamilName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-ember-border px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold">English Name</label>
            <input
              type="text"
              value={englishName}
              onChange={(e) => setEnglishName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-ember-border px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-semibold">Assign to Meals *</label>
            <div className="mt-2 flex gap-3">
              {(['BREAKFAST', 'LUNCH', 'DINNER'] as MealCode[]).map((code) => (
                <label key={code} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={newMealCodes.includes(code)}
                    onChange={(e) =>
                      setNewMealCodes((prev) =>
                        e.target.checked ? [...prev, code] : prev.filter((c) => c !== code),
                      )
                    }
                  />
                  <span>{code}</span>
                </label>
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-ember-border px-4 py-2 text-sm font-semibold"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!tamilName.trim() || newMealCodes.length === 0 || createItemMutation.isPending}
              onClick={() => createItemMutation.mutate()}
              className="rounded-lg bg-ember-primary hover:bg-ember-primary-hover px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              Create Item
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
