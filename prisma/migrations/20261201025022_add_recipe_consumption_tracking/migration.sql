-- CreateEnum
CREATE TYPE "RecipeConsumptionBasis" AS ENUM ('COOKED', 'SOLD');

-- AlterTable
ALTER TABLE "food_recipe_items" ADD COLUMN     "consumption_basis" "RecipeConsumptionBasis" NOT NULL DEFAULT 'COOKED',
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "meal_sessions" ADD COLUMN     "close_sequence" INTEGER NOT NULL DEFAULT 0;
