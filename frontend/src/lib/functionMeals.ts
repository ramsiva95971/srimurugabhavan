export type FunctionMealSession = 'TIFFIN' | 'LUNCH' | 'DINNER';

export const FUNCTION_MEAL_SESSIONS: Array<{
  code: FunctionMealSession;
  label: string;
  shortLabel: string;
}> = [
  { code: 'TIFFIN', label: 'Tiffin (Breakfast)', shortLabel: 'Tiffin' },
  { code: 'LUNCH', label: 'Lunch', shortLabel: 'Lunch' },
  { code: 'DINNER', label: 'Dinner', shortLabel: 'Dinner' },
];

export const FUNCTION_UNIT_OPTIONS = ['PLATES', 'KG', 'LITRES', 'NOS', 'PACKS', 'BOXES'] as const;

export const FUNCTION_PRESET_ITEMS: Record<
  FunctionMealSession,
  Array<{ name: string; unit: (typeof FUNCTION_UNIT_OPTIONS)[number] }>
> = {
  TIFFIN: [
    { name: 'Idli', unit: 'PLATES' },
    { name: 'Dosa', unit: 'PLATES' },
    { name: 'Pongal', unit: 'PLATES' },
    { name: 'Poori', unit: 'PLATES' },
    { name: 'Vada', unit: 'NOS' },
    { name: 'Sambar', unit: 'LITRES' },
    { name: 'Coconut Chutney', unit: 'LITRES' },
    { name: 'Kara Chutney', unit: 'LITRES' },
    { name: 'Kesari', unit: 'KG' },
    { name: 'Filter Coffee', unit: 'LITRES' },
  ],
  LUNCH: [
    { name: 'Full Veg Meals', unit: 'PLATES' },
    { name: 'White Rice', unit: 'KG' },
    { name: 'Sambar', unit: 'LITRES' },
    { name: 'Rasam', unit: 'LITRES' },
    { name: 'Kootu', unit: 'KG' },
    { name: 'Poriyal', unit: 'KG' },
    { name: 'Appalam', unit: 'NOS' },
    { name: 'Curd', unit: 'LITRES' },
    { name: 'Payasam', unit: 'LITRES' },
    { name: 'Veg Biryani', unit: 'PLATES' },
  ],
  DINNER: [
    { name: 'Chapati', unit: 'NOS' },
    { name: 'Parotta', unit: 'NOS' },
    { name: 'Idiyappam', unit: 'PLATES' },
    { name: 'Dosa', unit: 'PLATES' },
    { name: 'Veg Kurma', unit: 'LITRES' },
    { name: 'Salna', unit: 'LITRES' },
    { name: 'Fried Rice', unit: 'PLATES' },
    { name: 'Gobi Manchurian', unit: 'KG' },
  ],
};

const MEAL_PREFIX_RE = /^\[(TIFFIN|LUNCH|DINNER)\]\s*/i;

export function encodeFunctionItemName(meal: FunctionMealSession, itemName: string): string {
  const clean = itemName.trim().replace(MEAL_PREFIX_RE, '');
  return `[${meal}] ${clean}`;
}

export function parseFunctionItemName(rawName: string): {
  meal: FunctionMealSession | 'GENERAL';
  name: string;
} {
  const match = rawName.match(MEAL_PREFIX_RE);
  if (!match) {
    return { meal: 'GENERAL', name: rawName };
  }
  const meal = match[1].toUpperCase() as FunctionMealSession;
  return {
    meal,
    name: rawName.slice(match[0].length).trim() || rawName,
  };
}

export function getMealLabel(meal: FunctionMealSession | 'GENERAL'): string {
  if (meal === 'TIFFIN') return 'Tiffin (Breakfast)';
  if (meal === 'LUNCH') return 'Lunch';
  if (meal === 'DINNER') return 'Dinner';
  return 'Menu Items';
}

export function groupItemsByMeal<T extends { itemName: string }>(
  items: T[],
): Array<{
  meal: FunctionMealSession | 'GENERAL';
  label: string;
  items: Array<T & { displayName: string }>;
}> {
  const buckets = new Map<FunctionMealSession | 'GENERAL', Array<T & { displayName: string }>>();
  for (const item of items) {
    const parsed = parseFunctionItemName(item.itemName);
    const list = buckets.get(parsed.meal) ?? [];
    list.push({ ...item, displayName: parsed.name });
    buckets.set(parsed.meal, list);
  }

  const order: Array<FunctionMealSession | 'GENERAL'> = ['TIFFIN', 'LUNCH', 'DINNER', 'GENERAL'];
  return order
    .filter((m) => (buckets.get(m)?.length ?? 0) > 0)
    .map((m) => ({
      meal: m,
      label: getMealLabel(m),
      items: buckets.get(m)!,
    }));
}
