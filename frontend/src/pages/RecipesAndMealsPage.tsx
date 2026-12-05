import { useEffect, useState } from 'react';
import { ChefHat, UtensilsCrossed } from 'lucide-react';
import { PageHeader } from '../components/UiPrimitives';
import { MealManagementPage } from './MealManagementPage';
import { RecipesPage } from './RecipesPage';

export type RecipesMealsTab = 'recipes' | 'meals';

export function RecipesAndMealsPage({
  initialTab = 'recipes',
}: {
  initialTab?: RecipesMealsTab;
}) {
  const [tab, setTab] = useState<RecipesMealsTab>(initialTab);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <PageHeader
        title="Recipes & Meals"
        subtitle="Set up dish recipes and Breakfast / Lunch / Dinner menu items"
      />

      <div className="grid grid-cols-2 gap-1 rounded-xl border border-ember-border bg-[#FAF7F2] p-1 shadow-xs">
        <button
          type="button"
          onClick={() => setTab('recipes')}
          className={`flex min-h-[42px] items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-colors sm:text-sm ${
            tab === 'recipes'
              ? 'bg-ember-card font-semibold text-ember-primary shadow-sm'
              : 'text-ember-muted hover:text-ember-text'
          }`}
        >
          <ChefHat className="h-4 w-4 shrink-0" />
          <span>Dish Recipes</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('meals')}
          className={`flex min-h-[42px] items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-colors sm:text-sm ${
            tab === 'meals'
              ? 'bg-ember-card font-semibold text-ember-primary shadow-sm'
              : 'text-ember-muted hover:text-ember-text'
          }`}
        >
          <UtensilsCrossed className="h-4 w-4 shrink-0" />
          <span>Meal Menu</span>
        </button>
      </div>

      <div className="rounded-xl border border-ember-border/80 bg-ember-cream/25 px-3.5 py-2.5 text-xs text-ember-text">
        {tab === 'recipes'
          ? 'Link raw ingredients to each dish so stock deducts automatically when meals are closed.'
          : 'Choose which dishes appear in Breakfast, Lunch, and Dinner and set their units.'}
      </div>

      {tab === 'recipes' ? <RecipesPage embedded /> : <MealManagementPage embedded />}
    </div>
  );
}
