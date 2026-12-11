import 'dotenv/config';
import bcrypt from 'bcrypt';
import { MealCode, PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const MEAL_TYPES: Array<{
  code: MealCode;
  name: string;
  tamilName: string;
  sortOrder: number;
}> = [
  { code: MealCode.BREAKFAST, name: 'Breakfast', tamilName: 'காலை உணவு', sortOrder: 1 },
  { code: MealCode.LUNCH, name: 'Lunch', tamilName: 'மதிய உணவு', sortOrder: 2 },
  { code: MealCode.DINNER, name: 'Dinner', tamilName: 'இரவு உணவு', sortOrder: 3 },
];

interface SeedFoodItemDef {
  tamilName: string;
  englishName: string;
}

const MASTER_FOOD_ITEMS: SeedFoodItemDef[] = [
  { tamilName: 'சாம்பார்', englishName: 'Sambar' },
  { tamilName: 'கார சட்னி', englishName: 'Kara Chutney' },
  { tamilName: 'புதினா சட்னி', englishName: 'Mint Chutney' },
  { tamilName: 'பொங்கல்', englishName: 'Pongal' },
  { tamilName: 'பூரி மசால்', englishName: 'Poori Masala' },
  { tamilName: 'கேசரி', englishName: 'Kesari' },
  { tamilName: 'பூரி', englishName: 'Poori' },
  { tamilName: 'இட்லி', englishName: 'Idli' },
  { tamilName: 'தேங்காய் சட்னி', englishName: 'Coconut Chutney' },
  { tamilName: 'சாப்பாடு', englishName: 'Meals / Rice' },
  { tamilName: 'ரசம்', englishName: 'Rasam' },
  { tamilName: 'புளி குழம்பு', englishName: 'Puli Kuzhambu' },
  { tamilName: 'கூட்டு', englishName: 'Kootu' },
  { tamilName: 'பொரியல்', englishName: 'Poriyal' },
  { tamilName: 'பச்சடி', englishName: 'Pachadi' },
  { tamilName: 'அப்பளம்', englishName: 'Appalam' },
  { tamilName: 'பாயசம்', englishName: 'Payasam' },
  { tamilName: 'சப்பாத்தி', englishName: 'Chapathi' },
  { tamilName: 'பரோட்டா', englishName: 'Parotta' },
  { tamilName: 'குருமா', englishName: 'Kurma' },
  { tamilName: 'சன்னா குருமா', englishName: 'Channa Kurma' },
];

const MEAL_ASSIGNMENTS: Record<MealCode, string[]> = {
  [MealCode.BREAKFAST]: [
    'சாம்பார்',
    'கார சட்னி',
    'புதினா சட்னி',
    'பொங்கல்',
    'பூரி மசால்',
    'கேசரி',
    'பூரி',
    'இட்லி',
    'தேங்காய் சட்னி',
  ],
  [MealCode.LUNCH]: [
    'சாப்பாடு',
    'சாம்பார்',
    'ரசம்',
    'புளி குழம்பு',
    'கூட்டு',
    'பொரியல்',
    'பச்சடி',
    'அப்பளம்',
    'பாயசம்',
  ],
  [MealCode.DINNER]: [
    'சப்பாத்தி',
    'பரோட்டா',
    'குருமா',
    'சன்னா குருமா',
    'சாம்பார்',
    'கார சட்னி',
    'புதினா சட்னி',
    'பூரி மசால்',
  ],
};

async function main() {
  const ownerEmail = (process.env.SEED_OWNER_EMAIL ?? 'owner@srimurugabhavan.local').toLowerCase();
  const ownerPassword = process.env.SEED_OWNER_PASSWORD ?? 'ChangeMeImmediately!123';
  const ownerName = process.env.SEED_OWNER_NAME ?? 'Restaurant Owner';
  const restaurantName = process.env.SEED_RESTAURANT_NAME ?? 'Sri Murugabhavan';
  const restaurantTamilName = process.env.SEED_RESTAURANT_TAMIL_NAME ?? 'ஸ்ரீ முருகபவன்';

  const passwordHash = await bcrypt.hash(ownerPassword, 12);

  // 1. Seed Owner (do not overwrite password if already exists)
  const owner = await prisma.owner.upsert({
    where: { email: ownerEmail },
    update: { fullName: ownerName },
    create: {
      email: ownerEmail,
      passwordHash,
      fullName: ownerName,
      isActive: true,
    },
  });

  // 2. Seed Restaurant
  let restaurant = await prisma.restaurant.findFirst({
    where: { ownerId: owner.id },
  });

  if (!restaurant) {
    restaurant = await prisma.restaurant.create({
      data: {
        ownerId: owner.id,
        name: restaurantName,
        tamilName: restaurantTamilName,
        isActive: true,
      },
    });
  }

  // 3. Seed MealTypes
  const mealTypeMap = new Map<MealCode, string>();
  for (const mt of MEAL_TYPES) {
    const saved = await prisma.mealType.upsert({
      where: { code: mt.code },
      update: { name: mt.name, tamilName: mt.tamilName, sortOrder: mt.sortOrder },
      create: mt,
    });
    mealTypeMap.set(mt.code, saved.id);
  }

  // 4. Seed Master FoodItems (units intentionally left null until owner configures them)
  const foodItemMap = new Map<string, string>();
  for (const item of MASTER_FOOD_ITEMS) {
    const saved = await prisma.foodItem.upsert({
      where: {
        restaurantId_tamilName: {
          restaurantId: restaurant.id,
          tamilName: item.tamilName,
        },
      },
      update: {
        englishName: item.englishName,
      },
      create: {
        restaurantId: restaurant.id,
        tamilName: item.tamilName,
        englishName: item.englishName,
        unitType: null,
        customUnitName: null,
        isActive: true,
      },
    });
    foodItemMap.set(item.tamilName, saved.id);
  }

  // 5. Seed 26 MealFoodAssignments
  let assignmentCount = 0;
  for (const [mealCode, items] of Object.entries(MEAL_ASSIGNMENTS) as Array<[MealCode, string[]]>) {
    const mealTypeId = mealTypeMap.get(mealCode)!;
    for (let idx = 0; idx < items.length; idx++) {
      const tamilName = items[idx];
      const foodItemId = foodItemMap.get(tamilName)!;
      await prisma.mealFoodAssignment.upsert({
        where: {
          mealTypeId_foodItemId: {
            mealTypeId,
            foodItemId,
          },
        },
        update: {
          sortOrder: idx + 1,
          isActive: true,
        },
        create: {
          mealTypeId,
          foodItemId,
          sortOrder: idx + 1,
          isActive: true,
        },
      });
      assignmentCount += 1;
    }
  }

  // 6. Seed Default Expense Categories (idempotent)
  const defaultExpenseCategories = [
    { name: 'Groceries & Vegetables', description: 'Daily kitchen groceries and vegetables' },
    { name: 'Gas & Fuel', description: 'Cooking gas cylinders and fuel' },
    { name: 'Electricity & Water', description: 'Utility bills' },
    { name: 'Electricity', description: 'Electricity bill and power charges' },
    { name: 'Water', description: 'Water supply and tanker charges' },
    { name: 'Maintenance & Repairs', description: 'Kitchen and dining maintenance' },
    { name: 'Repair & Maintenance', description: 'Equipment repair and maintenance' },
    { name: 'Cleaning', description: 'Cleaning supplies and housekeeping' },
    { name: 'Packaging & Supplies', description: 'Parcel covers, leaves, and disposables' },
    { name: 'Packing Materials', description: 'Parcel boxes, covers, and packing items' },
    { name: 'Overtime Salary', description: 'Staff overtime wages' },
    { name: 'Advertisement', description: 'Promotions, banners, and marketing' },
    { name: 'Miscellaneous', description: 'Other daily operational expenses' },
    { name: 'Others', description: 'Other miscellaneous expenses' },
  ];

  for (const cat of defaultExpenseCategories) {
    await prisma.expenseCategory.upsert({
      where: {
        restaurantId_name: {
          restaurantId: restaurant.id,
          name: cat.name,
        },
      },
      update: { description: cat.description },
      create: {
        restaurantId: restaurant.id,
        name: cat.name,
        description: cat.description,
        isActive: true,
      },
    });
  }

  console.log(
    JSON.stringify({
      seeded: true,
      ownerEmail: owner.email,
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      mealTypes: MEAL_TYPES.length,
      masterFoodItems: MASTER_FOOD_ITEMS.length,
      mealFoodAssignments: assignmentCount,
    }),
  );
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
