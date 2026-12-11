import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Download, Plus, Printer, Trash2 } from 'lucide-react';
import { apiRequest, ApiClientError, getApiErrorMessage, newIdempotencyKey } from '../lib/api';
import { exportToExcelCsv, printToPdf } from '../lib/export';
import { firstDayOfMonthIso, formatQty, formatUnit, todayIsoDate } from '../lib/format';
import { useToast } from '../lib/toast';
import type { FoodItem, IngredientSummary, UnitType } from '../lib/types';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  Modal,
  PageHeader,
  StatusBadge,
} from '../components/UiPrimitives';

type ConsumptionBasis = 'COOKED' | 'SOLD';

interface RecipeRecord {
  id: string;
  foodItemId: string;
  ingredientId: string;
  quantityPerFoodUnit: string;
  unitType: UnitType;
  consumptionBasis: ConsumptionBasis;
  version: number;
  updatedAt: string;
  foodItem: { id: string; tamilName: string; englishName: string | null };
  ingredient: {
    id: string;
    name: string;
    baseUnit: UnitType;
    currentStock?: string;
    reorderLevel?: string;
  };
}

interface ConsumptionReportResponse {
  fromDate: string | null;
  toDate: string | null;
  byDay: Array<{
    date: string;
    ingredientId: string;
    ingredientName: string;
    baseUnit: UnitType;
    quantity: string;
  }>;
  byMeal: Array<{
    mealCode: string;
    mealName: string;
    ingredientId: string;
    ingredientName: string;
    baseUnit: UnitType;
    quantity: string;
  }>;
  byFoodItem: Array<{
    foodItemId: string;
    tamilName: string;
    ingredientId: string;
    ingredientName: string;
    baseUnit: UnitType;
    quantity: string;
  }>;
  expectedVsActual: Array<{
    ingredientId: string;
    ingredientName: string;
    baseUnit: UnitType;
    expectedQty: string;
    actualQty: string;
    varianceQty: string;
  }>;
  stockShortageWarnings: Array<{
    ingredientId: string;
    name: string;
    baseUnit: UnitType;
    currentStock: string;
    reorderLevel: string;
  }>;
}

interface RecipeRowDraft {
  key: string;
  existingId?: string;
  ingredientId: string;
  quantityPerFoodUnit: string;
  unitType: UnitType;
  consumptionBasis: ConsumptionBasis;
}

function compatibleUnitsFor(baseUnit: UnitType): UnitType[] {
  if (baseUnit === 'KILOGRAMS' || baseUnit === 'GRAMS') return ['GRAMS', 'KILOGRAMS'];
  if (baseUnit === 'LITRES' || baseUnit === 'MILLILITRES') return ['MILLILITRES', 'LITRES'];
  return [baseUnit];
}

export function RecipesPage({ embedded = false }: { embedded?: boolean }) {
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<'recipes' | 'consumption'>('recipes');
  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState(firstDayOfMonthIso());
  const [toDate, setToDate] = useState(todayIsoDate());

  const [editingFood, setEditingFood] = useState<FoodItem | null>(null);
  const [draftRows, setDraftRows] = useState<RecipeRowDraft[]>([]);
  const [removedIds, setRemovedIds] = useState<string[]>([]);
  const [formError, setFormError] = useState<string | null>(null);

  const foodItemsQuery = useQuery({
    queryKey: ['recipes-food-items'],
    queryFn: () => apiRequest<FoodItem[]>('/food-items?limit=100'),
  });

  const ingredientsQuery = useQuery({
    queryKey: ['recipes-ingredients'],
    queryFn: () => apiRequest<IngredientSummary[]>('/inventory/ingredients?isActive=true&limit=100'),
  });

  const recipesQuery = useQuery({
    queryKey: ['inventory-recipes'],
    queryFn: () => apiRequest<RecipeRecord[]>('/inventory/recipes'),
  });

  const reportQuery = useQuery({
    queryKey: ['inventory-consumption-report', fromDate, toDate],
    enabled: tab === 'consumption',
    queryFn: () =>
      apiRequest<ConsumptionReportResponse>(
        `/inventory/reports/consumption?fromDate=${fromDate}&toDate=${toDate}`,
      ),
  });

  const saveRecipeMutation = useMutation({
    mutationFn: async (params: {
      foodItemId: string;
      rows: RecipeRowDraft[];
      deletes: string[];
    }) => {
      for (const delId of params.deletes) {
        try {
          await apiRequest(`/inventory/recipes/${delId}`, { method: 'DELETE' });
        } catch (err) {
          // Already deleted by an earlier, partially failed save: retrying must not get stuck.
          if (!(err instanceof ApiClientError && err.status === 404)) throw err;
        }
        setRemovedIds((prev) => prev.filter((id) => id !== delId));
      }
      for (const row of params.rows) {
        await apiRequest('/inventory/recipes', {
          method: 'POST',
          idempotencyKey: newIdempotencyKey(),
          body: JSON.stringify({
            foodItemId: params.foodItemId,
            ingredientId: row.ingredientId,
            quantityPerFoodUnit: row.quantityPerFoodUnit,
            unitType: row.unitType,
            consumptionBasis: row.consumptionBasis,
          }),
        });
      }
    },
    onSuccess: () => {
      showToast('Recipe saved successfully');
      setEditingFood(null);
      setDraftRows([]);
      setRemovedIds([]);
      setFormError(null);
      void queryClient.invalidateQueries({ queryKey: ['inventory-recipes'] });
      void queryClient.invalidateQueries({ queryKey: ['inventory-consumption-report'] });
    },
    onError: (err) => {
      const msg = getApiErrorMessage(err, 'Failed to save recipe');
      setFormError(msg);
      showToast(msg, 'error');
    },
  });

  const foodItems = foodItemsQuery.data?.data ?? [];
  const ingredients = ingredientsQuery.data?.data ?? [];
  const ingredientMap = new Map(ingredients.map((i) => [i.id, i]));
  const recipes = recipesQuery.data?.data ?? [];

  const recipesByFoodId = new Map<string, RecipeRecord[]>();
  for (const r of recipes) {
    const list = recipesByFoodId.get(r.foodItemId) ?? [];
    list.push(r);
    recipesByFoodId.set(r.foodItemId, list);
  }

  const filteredFoodItems = foodItems.filter((fi) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      fi.tamilName.toLowerCase().includes(q) ||
      (fi.englishName?.toLowerCase().includes(q) ?? false)
    );
  });

  const openRecipeModal = (food: FoodItem) => {
    const existing = recipesByFoodId.get(food.id) ?? [];
    setEditingFood(food);
    setRemovedIds([]);
    setFormError(null);
    if (existing.length > 0) {
      setDraftRows(
        existing.map((r) => ({
          key: r.id,
          existingId: r.id,
          ingredientId: r.ingredientId,
          quantityPerFoodUnit: formatQty(r.quantityPerFoodUnit),
          unitType: r.unitType,
          consumptionBasis: r.consumptionBasis,
        })),
      );
    } else {
      const firstIng = ingredients[0];
      setDraftRows(
        firstIng
          ? [
              {
                key: crypto.randomUUID(),
                ingredientId: firstIng.id,
                quantityPerFoodUnit: '',
                unitType: firstIng.baseUnit,
                consumptionBasis: 'COOKED',
              },
            ]
          : [],
      );
    }
  };

  const addDraftRow = () => {
    const usedIds = new Set(draftRows.map((r) => r.ingredientId));
    const nextIng = ingredients.find((i) => !usedIds.has(i.id));
    if (!nextIng) {
      setFormError('All active ingredients are already added to this recipe.');
      return;
    }
    setFormError(null);
    setDraftRows((prev) => [
      ...prev,
      {
        key: crypto.randomUUID(),
        ingredientId: nextIng.id,
        quantityPerFoodUnit: '',
        unitType: nextIng.baseUnit,
        consumptionBasis: 'COOKED',
      },
    ]);
  };

  const removeDraftRow = (row: RecipeRowDraft) => {
    if (row.existingId) {
      setRemovedIds((prev) => [...prev, row.existingId!]);
    }
    setDraftRows((prev) => prev.filter((r) => r.key !== row.key));
  };

  const handleSaveRecipe = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!editingFood) return;

    const seen = new Set<string>();
    for (const row of draftRows) {
      if (!row.ingredientId) {
        setFormError('Select an ingredient for every row.');
        return;
      }
      if (seen.has(row.ingredientId)) {
        setFormError('Duplicate ingredients are not allowed in the same recipe.');
        return;
      }
      seen.add(row.ingredientId);
      if (!row.quantityPerFoodUnit || Number(row.quantityPerFoodUnit) <= 0) {
        setFormError('Quantity per serving must be greater than 0.');
        return;
      }
    }

    saveRecipeMutation.mutate({
      foodItemId: editingFood.id,
      rows: draftRows,
      deletes: removedIds,
    });
  };

  const report = reportQuery.data?.data;

  const handleExportConsumption = () => {
    if (!report) return;
    exportToExcelCsv(
      `ingredient-consumption-${fromDate}-to-${toDate}.csv`,
      ['Ingredient', 'Base Unit', 'Expected Qty', 'Actual Qty', 'Variance'],
      report.expectedVsActual.map((r) => [
        r.ingredientName,
        r.baseUnit,
        r.expectedQty,
        r.actualQty,
        r.varianceQty,
      ]),
    );
  };

  return (
    <div className="space-y-5">
      {!embedded && (
        <PageHeader
          title="Recipes"
          subtitle="Ingredients per food item and usage report"
          actions={
            <>
              <Link to="/stock" className="btn-secondary">
                Stock &amp; Ingredients
              </Link>
              <Link to="/meals" className="btn-secondary">
                Meal Management
              </Link>
            </>
          }
        />
      )}

      <div className="rounded-xl border border-ember-border bg-ember-cream/35 p-3.5 text-xs text-ember-text sm:text-sm">
        <strong className="text-ember-primary">Automatic Stock Rule:</strong> Recipe ingredients are
        deducted <strong>only when a meal session is CLOSED</strong>.
      </div>

      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setTab(tab === 'recipes' ? 'consumption' : 'recipes')}
          className="text-xs font-semibold text-ember-primary hover:underline sm:text-sm"
        >
          {tab === 'recipes' ? 'View Consumption Report →' : '← Back to Recipes'}
        </button>

        {tab === 'recipes' ? (
          <input
            type="text"
            placeholder="Search Tamil or English food name..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="input-field w-full sm:w-72"
          />
        ) : (
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="input-field w-full sm:w-auto"
            />
            <span className="text-sm text-ember-muted">to</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="input-field w-full sm:w-auto"
            />
            <button type="button" onClick={handleExportConsumption} className="btn-secondary py-2">
              <Download className="h-4 w-4 text-ember-secondary" />
              <span>Export Excel</span>
            </button>
            <button type="button" onClick={printToPdf} className="btn-secondary py-2">
              <Printer className="h-4 w-4 text-ember-secondary" />
              <span>Print / PDF</span>
            </button>
          </div>
        )}
      </div>

      {tab === 'recipes' && (
        <>
          {(foodItemsQuery.isLoading || recipesQuery.isLoading) && <LoadingState />}
          {foodItemsQuery.isError && <ErrorState message="Failed to load food items" />}

          {!foodItemsQuery.isLoading && filteredFoodItems.length === 0 && (
            <EmptyState title="No food items match your search" />
          )}

          {filteredFoodItems.length > 0 && (
            <>
              {/* Mobile Card List */}
              <div className="space-y-3 md:hidden">
                {filteredFoodItems.map((fi) => {
                  const itemRecipes = recipesByFoodId.get(fi.id) ?? [];
                  return (
                    <div key={fi.id} className="card-surface space-y-2.5 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-ember-text">{fi.tamilName}</p>
                          <p className="text-xs text-ember-muted">
                            {fi.englishName ? `${fi.englishName} · ` : ''}
                            Unit: {formatUnit(fi.unitType, fi.customUnitName)}
                          </p>
                        </div>
                        {itemRecipes.length > 0 ? (
                          <StatusBadge
                            status={`${itemRecipes.length} ing.`}
                            tone="green"
                          />
                        ) : (
                          <StatusBadge status="No Recipe" tone="amber" />
                        )}
                      </div>
                      {itemRecipes.length > 0 && (
                        <p className="text-xs text-ember-muted">
                          {itemRecipes
                            .map(
                              (r) =>
                                `${r.ingredient.name} (${formatQty(r.quantityPerFoodUnit)} ${r.unitType})`,
                            )
                            .join(', ')}
                        </p>
                      )}
                      <button
                        type="button"
                        onClick={() => openRecipeModal(fi)}
                        className="btn-sm-primary w-full"
                      >
                        {itemRecipes.length > 0 ? 'Edit Recipe' : 'Configure Recipe'}
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table */}
              <div className="card-surface hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead className="table-header">
                  <tr>
                    <th className="px-4 py-3">Food Item</th>
                    <th className="px-4 py-3">Serving Unit</th>
                    <th className="px-4 py-3">Recipe Status</th>
                    <th className="px-4 py-3">Ingredients</th>
                    <th className="px-4 py-3">Version / Updated</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ember-border/60">
                  {filteredFoodItems.map((fi) => {
                    const itemRecipes = recipesByFoodId.get(fi.id) ?? [];
                    const maxVer = itemRecipes.reduce((m, r) => Math.max(m, r.version), 0);
                    const latestUpdate = itemRecipes
                      .map((r) => r.updatedAt)
                      .sort()
                      .reverse()[0];

                    return (
                      <tr key={fi.id} className="table-row">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-ember-text">{fi.tamilName}</p>
                          {fi.englishName && (
                            <p className="text-xs text-ember-muted">{fi.englishName}</p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {formatUnit(fi.unitType, fi.customUnitName)}
                        </td>
                        <td className="px-4 py-3">
                          {itemRecipes.length > 0 ? (
                            <StatusBadge
                              status={`Configured (${itemRecipes.length})`}
                              tone="green"
                            />
                          ) : (
                            <StatusBadge status="No Recipe" tone="amber" />
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-ember-muted">
                          {itemRecipes.length === 0
                            ? '—'
                            : itemRecipes
                                .map(
                                  (r) =>
                                    `${r.ingredient.name} (${formatQty(r.quantityPerFoodUnit)} ${r.unitType} / ${r.consumptionBasis})`,
                                )
                                .join(', ')}
                        </td>
                        <td className="px-4 py-3 text-xs text-ember-muted">
                          {maxVer > 0 ? `v${maxVer} · ${latestUpdate?.slice(0, 10)}` : '—'}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => openRecipeModal(fi)}
                            className="btn-sm-primary"
                          >
                            {itemRecipes.length > 0 ? 'Edit Recipe' : 'Configure Recipe'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            </>
          )}
        </>
      )}

      {tab === 'consumption' && (
        <div className="space-y-6">
          {reportQuery.isLoading && <LoadingState />}
          {reportQuery.isError && <ErrorState message="Failed to load consumption report" />}

          {report && (
            <>
              {report.stockShortageWarnings.length > 0 && (
                <div className="rounded-xl border border-ember-accent bg-ember-primary/10 p-4">
                  <div className="flex items-center gap-2 font-bold text-ember-primary">
                    <AlertTriangle className="h-5 w-5" />
                    <span>
                      Stock Shortage Warnings ({report.stockShortageWarnings.length} ingredients)
                    </span>
                  </div>
                  <div className="mt-2 grid gap-2 sm:grid-cols-3 text-xs">
                    {report.stockShortageWarnings.map((w) => (
                      <div
                        key={w.ingredientId}
                        className="rounded-lg border border-ember-accent bg-white px-3 py-2"
                      >
                        <p className="font-bold text-ember-text">{w.name}</p>
                        <p className="text-ember-primary">
                          Available: {formatQty(w.currentStock)} {w.baseUnit} (Reorder:{' '}
                          {formatQty(w.reorderLevel)})
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="card-surface p-5">
                <h2 className="mb-3 text-base font-bold text-ember-text">
                  Expected vs Actual Consumption
                </h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="table-header">
                      <tr>
                        <th className="px-3 py-2">Ingredient</th>
                        <th className="px-3 py-2">Unit</th>
                        <th className="px-3 py-2 text-right">Expected (Recipes)</th>
                        <th className="px-3 py-2 text-right">Actual (Ledger)</th>
                        <th className="px-3 py-2 text-right">Variance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-ember-border/60">
                      {report.expectedVsActual.map((row) => (
                        <tr key={row.ingredientId} className="table-row">
                          <td className="px-3 py-2 font-semibold">{row.ingredientName}</td>
                          <td className="px-3 py-2">{row.baseUnit}</td>
                          <td className="num-cell px-3 py-2 text-right">
                            {formatQty(row.expectedQty)}
                          </td>
                          <td className="num-cell px-3 py-2 text-right font-bold">
                            {formatQty(row.actualQty)}
                          </td>
                          <td className="num-cell px-3 py-2 text-right font-semibold text-ember-primary">
                            {formatQty(row.varianceQty)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="grid gap-6 lg:grid-cols-2">
                <div className="card-surface p-5">
                  <h2 className="mb-3 text-base font-bold text-ember-text">Meal-Wise Usage</h2>
                  {report.byMeal.length === 0 ? (
                    <p className="text-sm text-ember-muted">No closed meal recipe consumption.</p>
                  ) : (
                    <table className="w-full text-left text-sm">
                      <thead className="table-header">
                        <tr>
                          <th className="px-2 py-2">Meal</th>
                          <th className="px-2 py-2">Ingredient</th>
                          <th className="px-2 py-2 text-right">Used</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-ember-border/60">
                        {report.byMeal.map((m) => (
                          <tr key={`${m.mealCode}-${m.ingredientId}`} className="table-row">
                            <td className="px-2 py-2 font-semibold">{m.mealName}</td>
                            <td className="px-2 py-2">{m.ingredientName}</td>
                            <td className="num-cell px-2 py-2 text-right font-bold">
                              {formatQty(m.quantity)} {m.baseUnit}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>

                <div className="card-surface p-5">
                  <h2 className="mb-3 text-base font-bold text-ember-text">
                    Food-Item-Wise Usage
                  </h2>
                  {report.byFoodItem.length === 0 ? (
                    <p className="text-sm text-ember-muted">No food-item recipe usage recorded.</p>
                  ) : (
                    <table className="w-full text-left text-sm">
                      <thead className="table-header">
                        <tr>
                          <th className="px-2 py-2">Food Item</th>
                          <th className="px-2 py-2">Ingredient</th>
                          <th className="px-2 py-2 text-right">Used</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-ember-border/60">
                        {report.byFoodItem.map((f) => (
                          <tr key={`${f.foodItemId}-${f.ingredientId}`} className="table-row">
                            <td className="px-2 py-2 font-semibold">{f.tamilName}</td>
                            <td className="px-2 py-2">{f.ingredientName}</td>
                            <td className="num-cell px-2 py-2 text-right font-bold">
                              {formatQty(f.quantity)} {f.baseUnit}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>

              <div className="card-surface p-5">
                <h2 className="mb-3 text-base font-bold text-ember-text">
                  Daily Ingredient Consumption
                </h2>
                {report.byDay.length === 0 ? (
                  <p className="text-sm text-ember-muted">
                    No ingredient consumption transactions in this date range.
                  </p>
                ) : (
                  <table className="w-full text-left text-sm">
                    <thead className="table-header">
                      <tr>
                        <th className="px-3 py-2">Date</th>
                        <th className="px-3 py-2">Ingredient</th>
                        <th className="px-3 py-2 text-right">Consumed</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-ember-border/60">
                      {report.byDay.map((d) => (
                        <tr key={`${d.date}-${d.ingredientId}`} className="table-row">
                          <td className="px-3 py-2">{d.date}</td>
                          <td className="px-3 py-2 font-semibold">{d.ingredientName}</td>
                          <td className="num-cell px-3 py-2 text-right font-bold">
                            {formatQty(d.quantity)} {d.baseUnit}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* Recipe Editor Modal */}
      <Modal
        open={Boolean(editingFood)}
        title={`Configure Recipe: ${editingFood?.tamilName ?? ''}`}
        onClose={() => setEditingFood(null)}
      >
        <form onSubmit={handleSaveRecipe} className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-ember-accent bg-ember-primary/10 px-3 py-2 text-xs font-semibold text-ember-primary">
              {formError}
            </div>
          )}

          {ingredients.length === 0 ? (
            <div className="rounded-lg border border-ember-border bg-ember-cream/30 p-4 text-sm">
              No active ingredients found.{' '}
              <Link to="/stock" className="font-bold text-ember-primary underline">
                Add ingredients in Stock &amp; Inventory first.
              </Link>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between">
                <p className="text-xs text-ember-muted">
                  Serving unit:{' '}
                  <strong>
                    {formatUnit(editingFood?.unitType ?? null, editingFood?.customUnitName ?? null)}
                  </strong>
                </p>
                <button type="button" onClick={addDraftRow} className="btn-sm-secondary">
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Ingredient</span>
                </button>
              </div>

              <div className="space-y-3">
                {draftRows.map((row) => {
                  const ing = ingredientMap.get(row.ingredientId);
                  const unitOpts = ing ? compatibleUnitsFor(ing.baseUnit) : ['KILOGRAMS' as UnitType];
                  const usedInOtherRows = new Set(
                    draftRows.filter((r) => r.key !== row.key).map((r) => r.ingredientId),
                  );

                  return (
                    <div
                      key={row.key}
                      className="rounded-xl border border-ember-border bg-ember-bg p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex-1">
                          <label className="block text-[11px] font-semibold text-ember-muted">
                            Ingredient *
                          </label>
                          <select
                            value={row.ingredientId}
                            onChange={(e) => {
                              const nextIng = ingredientMap.get(e.target.value);
                              // Recipe rows are keyed by (food, ingredient) on the server, so
                              // swapping the ingredient of a saved row must delete the old row;
                              // otherwise the save upserts the new one and keeps both.
                              if (row.existingId) {
                                setRemovedIds((prev) => [...prev, row.existingId!]);
                              }
                              setDraftRows((prev) =>
                                prev.map((r) =>
                                  r.key === row.key
                                    ? {
                                        ...r,
                                        existingId: undefined,
                                        ingredientId: e.target.value,
                                        unitType: nextIng?.baseUnit ?? r.unitType,
                                      }
                                    : r,
                                ),
                              );
                            }}
                            className="input-field mt-1 w-full"
                          >
                            {ingredients.map((i) => (
                              <option
                                key={i.id}
                                value={i.id}
                                disabled={usedInOtherRows.has(i.id)}
                              >
                                {i.name} (Stock: {formatQty(i.currentStock)} {i.baseUnit})
                              </option>
                            ))}
                          </select>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeDraftRow(row)}
                          className="mt-5 rounded-lg p-2 text-ember-primary hover:bg-ember-cream/50"
                          aria-label="Remove ingredient"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="grid gap-2 sm:grid-cols-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-ember-muted">
                            Qty Per Serving *
                          </label>
                          <input
                            type="number" inputMode="decimal"
                            step="0.001"
                            min="0.001"
                            value={row.quantityPerFoodUnit}
                            onChange={(e) =>
                              setDraftRows((prev) =>
                                prev.map((r) =>
                                  r.key === row.key
                                    ? { ...r, quantityPerFoodUnit: e.target.value }
                                    : r,
                                ),
                              )
                            }
                            className="input-field mt-1 w-full"
                            required
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-ember-muted">
                            Unit *
                          </label>
                          <select
                            value={row.unitType}
                            onChange={(e) =>
                              setDraftRows((prev) =>
                                prev.map((r) =>
                                  r.key === row.key
                                    ? { ...r, unitType: e.target.value as UnitType }
                                    : r,
                                ),
                              )
                            }
                            className="input-field mt-1 w-full"
                          >
                            {unitOpts.map((u) => (
                              <option key={u} value={u}>
                                {u}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-ember-muted">
                            Basis *
                          </label>
                          <select
                            value={row.consumptionBasis}
                            onChange={(e) =>
                              setDraftRows((prev) =>
                                prev.map((r) =>
                                  r.key === row.key
                                    ? {
                                        ...r,
                                        consumptionBasis: e.target.value as ConsumptionBasis,
                                      }
                                    : r,
                                ),
                              )
                            }
                            className="input-field mt-1 w-full"
                          >
                            <option value="COOKED">COOKED (Kitchen Prep)</option>
                            <option value="SOLD">SOLD (Sold Plates)</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingFood(null)}
                  className="btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saveRecipeMutation.isPending}
                  className="btn-primary"
                >
                  {saveRecipeMutation.isPending ? 'Saving...' : 'Save Recipe'}
                </button>
              </div>
            </>
          )}
        </form>
      </Modal>
    </div>
  );
}
