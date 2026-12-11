import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest, getApiErrorMessage, newIdempotencyKey } from '../lib/api';
import { formatQty, formatUnit, todayIsoDate } from '../lib/format';
import { useToast } from '../lib/toast';
import type { FoodEntry, FoodItem, MealCode, MealSession } from '../lib/types';
import { ErrorState, LoadingState, PageHeader, StatusBadge } from '../components/UiPrimitives';

const MEALS: Array<{ code: MealCode; label: string; tamil: string }> = [
  { code: 'BREAKFAST', label: 'Breakfast', tamil: 'காலை' },
  { code: 'LUNCH', label: 'Lunch', tamil: 'மதியம்' },
  { code: 'DINNER', label: 'Dinner', tamil: 'இரவு' },
];

type QtyField = 'cooked' | 'remaining';
type RowInput = Record<QtyField, string>;

const FIELD_LABELS: Record<QtyField, { en: string; ta: string }> = {
  cooked: { en: 'Cooked', ta: 'சமைத்தது' },
  remaining: { en: 'Remaining', ta: 'மீதம்' },
};

function trimQty(value: number): string {
  return value.toFixed(3).replace(/\.?0+$/, '');
}

/**
 * Mirrors the backend rule: sold = cooked - remaining, and
 * remaining may not exceed cooked.
 */
function computeRow(val: RowInput) {
  if (!val.cooked) return { sold: '—', invalid: false };
  const sold = Number(val.cooked) - Number(val.remaining || 0);
  if (sold < 0) return { sold: '—', invalid: true };
  return { sold: trimQty(sold), invalid: false };
}

export function FoodEntryPage() {
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const [selectedDate, setSelectedDate] = useState(todayIsoDate());
  const [selectedMeal, setSelectedMeal] = useState<MealCode>('BREAKFAST');
  const [draftInputs, setDraftInputs] = useState<Record<string, RowInput>>({});

  const sessionsQuery = useQuery({
    queryKey: ['meal-sessions-by-date', selectedDate],
    queryFn: () => apiRequest<MealSession[]>(`/meal-sessions/by-date/${selectedDate}`),
  });

  const activeSessionSummary = sessionsQuery.data?.data.find(
    (s) => s.mealType.code === selectedMeal,
  );

  const sessionDetailQuery = useQuery({
    queryKey: ['meal-session-detail', activeSessionSummary?.id],
    enabled: Boolean(activeSessionSummary?.id),
    queryFn: () => apiRequest<MealSession>(`/meal-sessions/${activeSessionSummary!.id}`),
  });

  const createSessionMutation = useMutation({
    mutationFn: () =>
      apiRequest<MealSession>('/meal-sessions', {
        method: 'POST',
        idempotencyKey: newIdempotencyKey(),
        body: JSON.stringify({ businessDate: selectedDate, mealCode: selectedMeal }),
      }),
    onSuccess: () => {
      showToast(`${selectedMeal} session started for ${selectedDate}`);
      void queryClient.invalidateQueries({ queryKey: ['meal-sessions-by-date', selectedDate] });
    },
    onError: (err) => {
      showToast(getApiErrorMessage(err, 'Failed to start session'), 'error');
    },
  });

  const saveEntryMutation = useMutation({
    mutationFn: async (params: {
      sessionId: string;
      existingEntry?: FoodEntry;
      foodItemId: string;
      cookedQty: string;
      remainingQty: string;
      wastageQty: string;
    }) => {
      if (params.existingEntry) {
        return apiRequest<FoodEntry>(
          `/meal-sessions/${params.sessionId}/entries/${params.existingEntry.id}`,
          {
            method: 'PATCH',
            body: JSON.stringify({
              cookedQty: params.cookedQty,
              remainingQty: params.remainingQty,
              wastageQty: params.wastageQty,
            }),
          },
        );
      }
      return apiRequest<FoodEntry>(`/meal-sessions/${params.sessionId}/entries`, {
        method: 'POST',
        idempotencyKey: newIdempotencyKey(),
        body: JSON.stringify({
          foodItemId: params.foodItemId,
          cookedQty: params.cookedQty,
          remainingQty: params.remainingQty,
          wastageQty: params.wastageQty,
        }),
      });
    },
    onSuccess: async (_data, params) => {
      showToast('Food entry saved');
      // Refetch first, then drop the local draft so the row shows the saved values
      // (and a second tap cannot POST a duplicate before the refetch lands).
      await queryClient.invalidateQueries({ queryKey: ['meal-session-detail'] });
      setDraftInputs((prev) => {
        const next = { ...prev };
        delete next[params.foodItemId];
        return next;
      });
    },
    onError: (err) => {
      showToast(getApiErrorMessage(err, 'Failed to save entry'), 'error');
    },
  });

  const session = sessionDetailQuery.data?.data;
  const isClosed = session?.status === 'CLOSED';
  const entriesByFoodId = new Map<string, FoodEntry>(
    (session?.entries ?? []).map((e) => [e.foodItemId, e]),
  );

  // Show every assigned item, plus any item that already has a saved entry but has since
  // been deactivated or unassigned — otherwise saved data silently disappears from view.
  const assignedItems: FoodItem[] =
    session?.mealType.foodAssignments?.map((a) => a.foodItem) ?? [];
  const assignedIds = new Set(assignedItems.map((i) => i.id));
  const orphanItems: FoodItem[] = (session?.entries ?? [])
    .filter((e) => !assignedIds.has(e.foodItemId))
    .map((e) => e.foodItem);
  const rowItems = [...assignedItems, ...orphanItems];

  const savedState = (existing?: FoodEntry): RowInput => ({
    cooked: existing ? formatQty(existing.cookedQty) : '',
    remaining: existing ? formatQty(existing.remainingQty) : '0',
  });

  const getInputState = (foodId: string, existing?: FoodEntry): RowInput =>
    draftInputs[foodId] ?? savedState(existing);

  const isDirty = (foodId: string) => foodId in draftInputs;
  const dirtyCount = Object.keys(draftInputs).length;

  const updateInputField = (
    foodId: string,
    field: QtyField,
    value: string,
    existing?: FoodEntry,
  ) => {
    const current = getInputState(foodId, existing);
    setDraftInputs((prev) => ({
      ...prev,
      [foodId]: { ...current, [field]: value },
    }));
  };

  /** Switching day or meal discards drafts, so confirm when there are unsaved rows. */
  const confirmDiscardDrafts = () =>
    dirtyCount === 0 ||
    window.confirm(
      `You have ${dirtyCount} unsaved food ${dirtyCount === 1 ? 'entry' : 'entries'}. Discard them?`,
    );

  const savingFoodId = saveEntryMutation.isPending
    ? saveEntryMutation.variables?.foodItemId
    : undefined;

  const saveRow = (item: FoodItem, val: RowInput, existing?: FoodEntry) => {
    if (!session) return;
    saveEntryMutation.mutate({
      sessionId: session.id,
      existingEntry: existing,
      foodItemId: item.id,
      cookedQty: val.cooked,
      remainingQty: val.remaining || '0',
      wastageQty: '0',
    });
  };

  const rowStatusText = (foodId: string, existing?: FoodEntry) => {
    if (isDirty(foodId)) return 'Needs saving';
    return existing ? 'Saved' : 'Not entered yet';
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      <PageHeader
        title="Food Entry"
        subtitle="தினசரி உணவு பதிவு · Cooked, Remaining & Sold"
        actions={
          <input
            id="food-date"
            aria-label="Business Date"
            type="date"
            value={selectedDate}
            onChange={(e) => {
              if (!confirmDiscardDrafts()) return;
              setSelectedDate(e.target.value);
              setDraftInputs({});
            }}
            className="input-field h-9 w-[138px] shrink-0 py-1 text-xs sm:w-auto sm:text-sm"
          />
        }
      />

      {/* Simple 3-way Meal Selector */}
      <div className="grid grid-cols-3 gap-1 rounded-xl border border-ember-border bg-ember-bg p-1">
        {MEALS.map((m) => (
          <button
            key={m.code}
            type="button"
            onClick={() => {
              if (m.code === selectedMeal || !confirmDiscardDrafts()) return;
              setSelectedMeal(m.code);
              setDraftInputs({});
            }}
            className={`min-h-[40px] rounded-lg px-2 py-2 text-xs font-semibold transition-colors sm:text-sm ${
              selectedMeal === m.code
                ? 'bg-ember-card text-ember-primary shadow-sm'
                : 'text-ember-muted hover:text-ember-text'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {sessionsQuery.isLoading && <LoadingState message="Loading meal session..." />}
      {sessionsQuery.isError && (
        <ErrorState
          message="Could not load meal sessions"
          onRetry={() => void sessionsQuery.refetch()}
        />
      )}

      {/* Never offer "Start" while the session list failed to load — it would create a duplicate. */}
      {sessionsQuery.isSuccess && !activeSessionSummary && (
        <div className="card-surface p-8 text-center">
          <p className="text-base font-semibold text-ember-text">
            No {selectedMeal} session started for {selectedDate}
          </p>
          <p className="mt-1 text-sm text-ember-muted">
            Start a new session to enter food quantities.
          </p>
          <button
            type="button"
            disabled={createSessionMutation.isPending}
            onClick={() => createSessionMutation.mutate()}
            className="btn-primary mt-4 px-6 py-3"
          >
            {createSessionMutation.isPending ? 'Starting...' : `Start ${selectedMeal} Session`}
          </button>
        </div>
      )}

      {sessionDetailQuery.isLoading && activeSessionSummary && (
        <LoadingState message="Loading food items..." />
      )}
      {sessionDetailQuery.isError && (
        <ErrorState
          message="Could not load this meal session"
          onRetry={() => void sessionDetailQuery.refetch()}
        />
      )}

      {session && isClosed && (
        <div className="rounded-xl border border-ember-border/80 bg-ember-cream/30 p-3.5 text-sm text-ember-text">
          This session is <strong>closed</strong>, so entries are locked. To correct a value,
          reopen it from{' '}
          <Link to="/closing" className="font-semibold text-ember-primary underline">
            Daily Closing
          </Link>
          .
        </div>
      )}

      {session && !isClosed && dirtyCount > 0 && (
        <div className="rounded-xl border border-[#C58A36]/30 bg-[#C58A36]/10 p-3 text-xs font-medium text-[#9A6A24]">
          {dirtyCount} {dirtyCount === 1 ? 'item needs' : 'items need'} saving.
        </div>
      )}

      {session && (
        <div className="space-y-4">
          {/* Mobile Card List */}
          <div className="space-y-3.5 md:hidden">
            {rowItems.map((item) => {
              const existing = entriesByFoodId.get(item.id);
              const val = getInputState(item.id, existing);
              const unitConfigured = Boolean(item.unitType);
              const { sold, invalid } = computeRow(val);
              const dirty = isDirty(item.id);

              return (
                <div key={item.id} className="card-surface space-y-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-ember-text">{item.tamilName}</p>
                      {item.englishName && (
                        <p className="text-xs text-ember-muted">{item.englishName}</p>
                      )}
                    </div>
                    {unitConfigured ? (
                      <StatusBadge status={formatUnit(item.unitType, item.customUnitName)} />
                    ) : (
                      <StatusBadge status="Unit Not Set" tone="red" />
                    )}
                  </div>

                  <div className="grid grid-cols-3 items-end gap-2.5">
                    {(['cooked', 'remaining'] as QtyField[]).map((field) => (
                      <div key={field} className="flex flex-col">
                        <label
                          htmlFor={`food-${item.id}-${field}`}
                          className="mb-1 block text-[11px] font-medium leading-tight text-ember-muted"
                        >
                          <span className="block text-ember-text">{FIELD_LABELS[field].en}</span>
                          <span className="block text-[10px]">{FIELD_LABELS[field].ta}</span>
                        </label>
                        <input
                          id={`food-${item.id}-${field}`}
                          type="number"
                          inputMode="decimal"
                          step="0.001"
                          min="0"
                          disabled={isClosed || !unitConfigured}
                          value={val[field]}
                          onChange={(e) =>
                            updateInputField(item.id, field, e.target.value, existing)
                          }
                          aria-invalid={invalid && field !== 'cooked'}
                          className="input-field h-[42px] px-2.5 py-2 text-sm"
                        />
                      </div>
                    ))}
                    <div className="flex flex-col">
                      <span className="mb-1 block text-[11px] font-medium leading-tight text-ember-muted">
                        <span className="block text-ember-text">Sold</span>
                        <span className="block text-[10px]">விற்பனை</span>
                      </span>
                      <div className="num-cell flex h-[42px] items-center rounded-lg border border-ember-border/70 bg-ember-cream/25 px-2.5 py-2 text-sm font-semibold text-ember-text">
                        {sold}
                      </div>
                    </div>
                  </div>

                  {invalid && (
                    <p className="text-xs font-semibold text-[#B9433D]">
                      Remaining cannot be more than cooked.
                    </p>
                  )}

                  <div className="flex items-center justify-between border-t border-ember-border/60 pt-2.5">
                    <div
                      className={`text-xs ${dirty ? 'font-semibold text-[#9A6A24]' : 'text-ember-muted'}`}
                    >
                      {rowStatusText(item.id, existing)}
                    </div>
                    {!isClosed && unitConfigured && (
                      <button
                        type="button"
                        disabled={!val.cooked || invalid || !dirty || savingFoodId === item.id}
                        onClick={() => saveRow(item, val, existing)}
                        className="btn-sm-primary px-4"
                      >
                        {savingFoodId === item.id ? 'Saving…' : existing ? 'Update' : 'Save'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="card-surface hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead className="table-header">
                <tr>
                  <th className="px-4 py-3">Food Item (உணவு)</th>
                  <th className="px-4 py-3">Unit (அலகு)</th>
                  <th className="px-4 py-3">Cooked (சமைத்தது)</th>
                  <th className="px-4 py-3">Remaining (மீதம்)</th>
                  <th className="px-4 py-3">Sold (விற்பனை)</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {rowItems.map((item) => {
                  const existing = entriesByFoodId.get(item.id);
                  const val = getInputState(item.id, existing);
                  const unitConfigured = Boolean(item.unitType);
                  const { sold, invalid } = computeRow(val);
                  const dirty = isDirty(item.id);
                  const name = item.englishName || item.tamilName;

                  return (
                    <tr key={item.id}>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-ember-text">{item.tamilName}</p>
                        {item.englishName && (
                          <p className="text-xs text-ember-muted">{item.englishName}</p>
                        )}
                        {invalid && (
                          <p className="mt-1 text-xs font-semibold text-[#B9433D]">
                            Remaining exceeds cooked
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {unitConfigured ? (
                          <span className="font-medium text-neutral-800">
                            {formatUnit(item.unitType, item.customUnitName)}
                          </span>
                        ) : (
                          <StatusBadge status="Unit Not Set" tone="red" />
                        )}
                      </td>
                      {(['cooked', 'remaining'] as QtyField[]).map((field) => (
                        <td key={field} className="px-4 py-3">
                          <input
                            type="number" inputMode="decimal"
                            step="0.001"
                            min="0"
                            aria-label={`${name} ${FIELD_LABELS[field]}`}
                            disabled={isClosed || !unitConfigured}
                            value={val[field]}
                            onChange={(e) =>
                              updateInputField(item.id, field, e.target.value, existing)
                            }
                            aria-invalid={invalid && field !== 'cooked'}
                            className="w-24 rounded-lg border border-ember-border px-2.5 py-1.5 text-sm disabled:bg-neutral-100"
                          />
                        </td>
                      ))}
                      <td className="num-cell px-4 py-3 font-semibold text-ember-text">{sold}</td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-2.5">
                          <span
                            className={`text-xs ${dirty ? 'font-semibold text-[#9A6A24]' : 'text-ember-muted'}`}
                          >
                            {rowStatusText(item.id, existing)}
                          </span>
                          {!isClosed && unitConfigured && (
                            <button
                              type="button"
                              disabled={
                                !val.cooked || invalid || !dirty || savingFoodId === item.id
                              }
                              onClick={() => saveRow(item, val, existing)}
                              className="rounded-lg bg-ember-primary px-3 py-1.5 text-xs font-semibold text-white hover:bg-ember-primary-hover disabled:opacity-40"
                            >
                              {savingFoodId === item.id
                                ? 'Saving…'
                                : existing
                                  ? 'Update'
                                  : 'Save'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
