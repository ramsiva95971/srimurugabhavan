-- CreateEnum
CREATE TYPE "StockTransactionType" AS ENUM ('OPENING_STOCK', 'PURCHASE_IN', 'PURCHASE_RETURN_OUT', 'CONSUMPTION_OUT', 'WASTAGE_OUT', 'ADJUSTMENT');

-- AlterTable
ALTER TABLE "purchase_items" ADD COLUMN     "ingredient_id" UUID;

-- AlterTable
ALTER TABLE "purchase_returns" ADD COLUMN     "ingredient_id" UUID,
ADD COLUMN     "return_quantity" DECIMAL(12,3);

-- CreateTable
CREATE TABLE "ingredients" (
    "id" UUID NOT NULL,
    "restaurant_id" UUID NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "tamil_name" VARCHAR(150),
    "base_unit" "UnitType" NOT NULL,
    "custom_unit_name" VARCHAR(60),
    "current_stock" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "reorder_level" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "last_unit_cost" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ingredients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_transactions" (
    "id" UUID NOT NULL,
    "restaurant_id" UUID NOT NULL,
    "ingredient_id" UUID NOT NULL,
    "transaction_type" "StockTransactionType" NOT NULL,
    "quantity_delta" DECIMAL(12,3) NOT NULL,
    "input_quantity" DECIMAL(12,3) NOT NULL,
    "input_unit" "UnitType" NOT NULL,
    "unit_cost" DECIMAL(12,2),
    "balance_after" DECIMAL(12,3) NOT NULL,
    "transaction_date" DATE NOT NULL,
    "reference_type" VARCHAR(60),
    "reference_id" VARCHAR(100),
    "reason" VARCHAR(255),
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food_recipe_items" (
    "id" UUID NOT NULL,
    "food_item_id" UUID NOT NULL,
    "ingredient_id" UUID NOT NULL,
    "quantity_per_food_unit" DECIMAL(12,3) NOT NULL,
    "unit_type" "UnitType" NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "food_recipe_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ingredients_restaurant_id_is_active_idx" ON "ingredients"("restaurant_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "ingredients_restaurant_id_name_key" ON "ingredients"("restaurant_id", "name");

-- CreateIndex
CREATE INDEX "stock_transactions_restaurant_id_transaction_date_idx" ON "stock_transactions"("restaurant_id", "transaction_date");

-- CreateIndex
CREATE INDEX "stock_transactions_ingredient_id_created_at_idx" ON "stock_transactions"("ingredient_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "stock_transactions_reference_type_reference_id_ingredient_i_key" ON "stock_transactions"("reference_type", "reference_id", "ingredient_id", "transaction_type");

-- CreateIndex
CREATE INDEX "food_recipe_items_food_item_id_idx" ON "food_recipe_items"("food_item_id");

-- CreateIndex
CREATE INDEX "food_recipe_items_ingredient_id_idx" ON "food_recipe_items"("ingredient_id");

-- CreateIndex
CREATE UNIQUE INDEX "food_recipe_items_food_item_id_ingredient_id_key" ON "food_recipe_items"("food_item_id", "ingredient_id");

-- CreateIndex
CREATE INDEX "purchase_items_ingredient_id_idx" ON "purchase_items"("ingredient_id");

-- AddForeignKey
ALTER TABLE "purchase_items" ADD CONSTRAINT "purchase_items_ingredient_id_fkey" FOREIGN KEY ("ingredient_id") REFERENCES "ingredients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_returns" ADD CONSTRAINT "purchase_returns_ingredient_id_fkey" FOREIGN KEY ("ingredient_id") REFERENCES "ingredients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ingredients" ADD CONSTRAINT "ingredients_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transactions" ADD CONSTRAINT "stock_transactions_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transactions" ADD CONSTRAINT "stock_transactions_ingredient_id_fkey" FOREIGN KEY ("ingredient_id") REFERENCES "ingredients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_recipe_items" ADD CONSTRAINT "food_recipe_items_food_item_id_fkey" FOREIGN KEY ("food_item_id") REFERENCES "food_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_recipe_items" ADD CONSTRAINT "food_recipe_items_ingredient_id_fkey" FOREIGN KEY ("ingredient_id") REFERENCES "ingredients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
