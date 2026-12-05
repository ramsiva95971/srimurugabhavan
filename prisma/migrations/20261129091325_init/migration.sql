-- CreateEnum
CREATE TYPE "MealCode" AS ENUM ('BREAKFAST', 'LUNCH', 'DINNER');

-- CreateEnum
CREATE TYPE "UnitType" AS ENUM ('PIECES', 'KILOGRAMS', 'GRAMS', 'LITRES', 'MILLILITRES', 'PORTIONS', 'PLATES', 'CUSTOM');

-- CreateEnum
CREATE TYPE "MealSessionStatus" AS ENUM ('DRAFT', 'CLOSED');

-- CreateEnum
CREATE TYPE "AttendanceStatus" AS ENUM ('PRESENT', 'ABSENT', 'HALF_DAY', 'LEAVE');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'OTHER');

-- CreateEnum
CREATE TYPE "AdvanceStatus" AS ENUM ('OPEN', 'PARTIALLY_RECOVERED', 'RECOVERED');

-- CreateEnum
CREATE TYPE "SalaryStatus" AS ENUM ('PENDING', 'PARTIAL', 'PAID');

-- CreateEnum
CREATE TYPE "FunctionEventType" AS ENUM ('WEDDING', 'RECEPTION', 'BIRTHDAY', 'ENGAGEMENT', 'OTHER');

-- CreateEnum
CREATE TYPE "FunctionOrderStatus" AS ENUM ('INQUIRY', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "FunctionPaymentType" AS ENUM ('ADVANCE', 'INSTALLMENT', 'FINAL_SETTLEMENT');

-- CreateTable
CREATE TABLE "owners" (
    "id" UUID NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "password_hash" VARCHAR(255) NOT NULL,
    "full_name" VARCHAR(150) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "owners_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refresh_tokens" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "token_hash" VARCHAR(128) NOT NULL,
    "family_id" UUID NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "revoked_at" TIMESTAMP(3),
    "replaced_by_token_id" UUID,
    "user_agent" VARCHAR(500),
    "ip_address" VARCHAR(64),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "restaurants" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "tamil_name" VARCHAR(200),
    "address" TEXT,
    "phone" VARCHAR(30),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "restaurants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "meal_types" (
    "id" UUID NOT NULL,
    "code" "MealCode" NOT NULL,
    "name" VARCHAR(50) NOT NULL,
    "tamil_name" VARCHAR(100) NOT NULL,
    "sort_order" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "meal_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food_items" (
    "id" UUID NOT NULL,
    "restaurant_id" UUID NOT NULL,
    "tamil_name" VARCHAR(150) NOT NULL,
    "english_name" VARCHAR(150),
    "unit_type" "UnitType",
    "custom_unit_name" VARCHAR(60),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "food_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "meal_food_assignments" (
    "id" UUID NOT NULL,
    "meal_type_id" UUID NOT NULL,
    "food_item_id" UUID NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "meal_food_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "meal_sessions" (
    "id" UUID NOT NULL,
    "restaurant_id" UUID NOT NULL,
    "meal_type_id" UUID NOT NULL,
    "business_date" DATE NOT NULL,
    "status" "MealSessionStatus" NOT NULL DEFAULT 'DRAFT',
    "notes" TEXT,
    "closed_at" TIMESTAMP(3),
    "closed_by_id" UUID,
    "reopened_at" TIMESTAMP(3),
    "reopened_by_id" UUID,
    "reopen_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "meal_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "food_entries" (
    "id" UUID NOT NULL,
    "meal_session_id" UUID NOT NULL,
    "food_item_id" UUID NOT NULL,
    "unit_type" "UnitType" NOT NULL,
    "custom_unit_name" VARCHAR(60),
    "cooked_qty" DECIMAL(12,3) NOT NULL,
    "remaining_qty" DECIMAL(12,3) NOT NULL,
    "wastage_qty" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "sold_qty" DECIMAL(12,3) NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "food_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff" (
    "id" UUID NOT NULL,
    "restaurant_id" UUID NOT NULL,
    "staff_code" VARCHAR(30) NOT NULL,
    "full_name" VARCHAR(150) NOT NULL,
    "phone" VARCHAR(30) NOT NULL,
    "address" TEXT,
    "designation" VARCHAR(100) NOT NULL,
    "joining_date" DATE NOT NULL,
    "monthly_salary" DECIMAL(12,2) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "staff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attendances" (
    "id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "attendance_date" DATE NOT NULL,
    "status" "AttendanceStatus" NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "attendances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff_advances" (
    "id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "remaining_amount" DECIMAL(12,2) NOT NULL,
    "advance_date" DATE NOT NULL,
    "payment_method" "PaymentMethod" NOT NULL,
    "reference_number" VARCHAR(100),
    "status" "AdvanceStatus" NOT NULL DEFAULT 'OPEN',
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "staff_advances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "salary_records" (
    "id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "salary_year" INTEGER NOT NULL,
    "salary_month" INTEGER NOT NULL,
    "base_salary" DECIMAL(12,2) NOT NULL,
    "total_deductions" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "total_advance_allocated" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "net_payable" DECIMAL(12,2) NOT NULL,
    "total_paid" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "outstanding_balance" DECIMAL(12,2) NOT NULL,
    "status" "SalaryStatus" NOT NULL DEFAULT 'PENDING',
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "salary_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "salary_deductions" (
    "id" UUID NOT NULL,
    "salary_record_id" UUID NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "reason" VARCHAR(255) NOT NULL,
    "deduction_date" DATE NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "salary_deductions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "salary_advance_allocations" (
    "id" UUID NOT NULL,
    "salary_record_id" UUID NOT NULL,
    "staff_advance_id" UUID NOT NULL,
    "allocated_amount" DECIMAL(12,2) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "salary_advance_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "salary_payments" (
    "id" UUID NOT NULL,
    "salary_record_id" UUID NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "payment_date" DATE NOT NULL,
    "payment_method" "PaymentMethod" NOT NULL,
    "reference_number" VARCHAR(100),
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "salary_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "function_orders" (
    "id" UUID NOT NULL,
    "restaurant_id" UUID NOT NULL,
    "customer_name" VARCHAR(150) NOT NULL,
    "customer_phone" VARCHAR(30) NOT NULL,
    "event_type" "FunctionEventType" NOT NULL,
    "custom_event_type" VARCHAR(100),
    "event_date" DATE NOT NULL,
    "event_location" TEXT NOT NULL,
    "guest_count" INTEGER NOT NULL,
    "agreed_total" DECIMAL(12,2) NOT NULL,
    "total_paid" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "outstanding_balance" DECIMAL(12,2) NOT NULL,
    "status" "FunctionOrderStatus" NOT NULL DEFAULT 'INQUIRY',
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "function_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "function_items" (
    "id" UUID NOT NULL,
    "function_order_id" UUID NOT NULL,
    "food_item_id" UUID,
    "item_name" VARCHAR(150) NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL,
    "unit_label" VARCHAR(60) NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "function_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "function_payments" (
    "id" UUID NOT NULL,
    "function_order_id" UUID NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "payment_type" "FunctionPaymentType" NOT NULL,
    "payment_date" DATE NOT NULL,
    "payment_method" "PaymentMethod" NOT NULL,
    "reference_number" VARCHAR(100),
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "function_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "actor_id" UUID,
    "actor_email" VARCHAR(255),
    "action" VARCHAR(100) NOT NULL,
    "entity_type" VARCHAR(100) NOT NULL,
    "entity_id" VARCHAR(100) NOT NULL,
    "request_id" VARCHAR(100),
    "before_data" JSONB,
    "after_data" JSONB,
    "ip_address" VARCHAR(64),
    "user_agent" VARCHAR(500),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "idempotency_keys" (
    "id" UUID NOT NULL,
    "key" VARCHAR(128) NOT NULL,
    "method" VARCHAR(10) NOT NULL,
    "path" VARCHAR(255) NOT NULL,
    "request_hash" VARCHAR(64) NOT NULL,
    "response_status" INTEGER NOT NULL,
    "response_body" JSONB NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "idempotency_keys_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "owners_email_key" ON "owners"("email");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_token_hash_key" ON "refresh_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "refresh_tokens_owner_id_idx" ON "refresh_tokens"("owner_id");

-- CreateIndex
CREATE INDEX "refresh_tokens_family_id_idx" ON "refresh_tokens"("family_id");

-- CreateIndex
CREATE INDEX "refresh_tokens_expires_at_idx" ON "refresh_tokens"("expires_at");

-- CreateIndex
CREATE INDEX "restaurants_owner_id_idx" ON "restaurants"("owner_id");

-- CreateIndex
CREATE UNIQUE INDEX "meal_types_code_key" ON "meal_types"("code");

-- CreateIndex
CREATE INDEX "food_items_restaurant_id_is_active_idx" ON "food_items"("restaurant_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "food_items_restaurant_id_tamil_name_key" ON "food_items"("restaurant_id", "tamil_name");

-- CreateIndex
CREATE INDEX "meal_food_assignments_meal_type_id_is_active_idx" ON "meal_food_assignments"("meal_type_id", "is_active");

-- CreateIndex
CREATE INDEX "meal_food_assignments_food_item_id_idx" ON "meal_food_assignments"("food_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "meal_food_assignments_meal_type_id_food_item_id_key" ON "meal_food_assignments"("meal_type_id", "food_item_id");

-- CreateIndex
CREATE INDEX "meal_sessions_business_date_idx" ON "meal_sessions"("business_date");

-- CreateIndex
CREATE INDEX "meal_sessions_status_idx" ON "meal_sessions"("status");

-- CreateIndex
CREATE UNIQUE INDEX "meal_sessions_restaurant_id_meal_type_id_business_date_key" ON "meal_sessions"("restaurant_id", "meal_type_id", "business_date");

-- CreateIndex
CREATE INDEX "food_entries_food_item_id_idx" ON "food_entries"("food_item_id");

-- CreateIndex
CREATE UNIQUE INDEX "food_entries_meal_session_id_food_item_id_key" ON "food_entries"("meal_session_id", "food_item_id");

-- CreateIndex
CREATE INDEX "staff_restaurant_id_is_active_idx" ON "staff"("restaurant_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "staff_restaurant_id_staff_code_key" ON "staff"("restaurant_id", "staff_code");

-- CreateIndex
CREATE INDEX "attendances_attendance_date_idx" ON "attendances"("attendance_date");

-- CreateIndex
CREATE UNIQUE INDEX "attendances_staff_id_attendance_date_key" ON "attendances"("staff_id", "attendance_date");

-- CreateIndex
CREATE INDEX "staff_advances_staff_id_status_idx" ON "staff_advances"("staff_id", "status");

-- CreateIndex
CREATE INDEX "staff_advances_advance_date_idx" ON "staff_advances"("advance_date");

-- CreateIndex
CREATE INDEX "salary_records_salary_year_salary_month_idx" ON "salary_records"("salary_year", "salary_month");

-- CreateIndex
CREATE INDEX "salary_records_status_idx" ON "salary_records"("status");

-- CreateIndex
CREATE UNIQUE INDEX "salary_records_staff_id_salary_year_salary_month_key" ON "salary_records"("staff_id", "salary_year", "salary_month");

-- CreateIndex
CREATE INDEX "salary_deductions_salary_record_id_idx" ON "salary_deductions"("salary_record_id");

-- CreateIndex
CREATE INDEX "salary_advance_allocations_salary_record_id_idx" ON "salary_advance_allocations"("salary_record_id");

-- CreateIndex
CREATE INDEX "salary_advance_allocations_staff_advance_id_idx" ON "salary_advance_allocations"("staff_advance_id");

-- CreateIndex
CREATE INDEX "salary_payments_salary_record_id_idx" ON "salary_payments"("salary_record_id");

-- CreateIndex
CREATE INDEX "salary_payments_payment_date_idx" ON "salary_payments"("payment_date");

-- CreateIndex
CREATE INDEX "function_orders_restaurant_id_event_date_idx" ON "function_orders"("restaurant_id", "event_date");

-- CreateIndex
CREATE INDEX "function_orders_status_idx" ON "function_orders"("status");

-- CreateIndex
CREATE INDEX "function_items_function_order_id_idx" ON "function_items"("function_order_id");

-- CreateIndex
CREATE INDEX "function_items_food_item_id_idx" ON "function_items"("food_item_id");

-- CreateIndex
CREATE INDEX "function_payments_function_order_id_idx" ON "function_payments"("function_order_id");

-- CreateIndex
CREATE INDEX "function_payments_payment_date_idx" ON "function_payments"("payment_date");

-- CreateIndex
CREATE INDEX "audit_logs_entity_type_entity_id_idx" ON "audit_logs"("entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "audit_logs_actor_id_idx" ON "audit_logs"("actor_id");

-- CreateIndex
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "idempotency_keys_key_key" ON "idempotency_keys"("key");

-- CreateIndex
CREATE INDEX "idempotency_keys_expires_at_idx" ON "idempotency_keys"("expires_at");

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "owners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "restaurants" ADD CONSTRAINT "restaurants_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "owners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_items" ADD CONSTRAINT "food_items_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_food_assignments" ADD CONSTRAINT "meal_food_assignments_meal_type_id_fkey" FOREIGN KEY ("meal_type_id") REFERENCES "meal_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_food_assignments" ADD CONSTRAINT "meal_food_assignments_food_item_id_fkey" FOREIGN KEY ("food_item_id") REFERENCES "food_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_sessions" ADD CONSTRAINT "meal_sessions_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_sessions" ADD CONSTRAINT "meal_sessions_meal_type_id_fkey" FOREIGN KEY ("meal_type_id") REFERENCES "meal_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_sessions" ADD CONSTRAINT "meal_sessions_closed_by_id_fkey" FOREIGN KEY ("closed_by_id") REFERENCES "owners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "meal_sessions" ADD CONSTRAINT "meal_sessions_reopened_by_id_fkey" FOREIGN KEY ("reopened_by_id") REFERENCES "owners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_entries" ADD CONSTRAINT "food_entries_meal_session_id_fkey" FOREIGN KEY ("meal_session_id") REFERENCES "meal_sessions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "food_entries" ADD CONSTRAINT "food_entries_food_item_id_fkey" FOREIGN KEY ("food_item_id") REFERENCES "food_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff" ADD CONSTRAINT "staff_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendances" ADD CONSTRAINT "attendances_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_advances" ADD CONSTRAINT "staff_advances_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_records" ADD CONSTRAINT "salary_records_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_deductions" ADD CONSTRAINT "salary_deductions_salary_record_id_fkey" FOREIGN KEY ("salary_record_id") REFERENCES "salary_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_advance_allocations" ADD CONSTRAINT "salary_advance_allocations_salary_record_id_fkey" FOREIGN KEY ("salary_record_id") REFERENCES "salary_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_advance_allocations" ADD CONSTRAINT "salary_advance_allocations_staff_advance_id_fkey" FOREIGN KEY ("staff_advance_id") REFERENCES "staff_advances"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_payments" ADD CONSTRAINT "salary_payments_salary_record_id_fkey" FOREIGN KEY ("salary_record_id") REFERENCES "salary_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "function_orders" ADD CONSTRAINT "function_orders_restaurant_id_fkey" FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "function_items" ADD CONSTRAINT "function_items_function_order_id_fkey" FOREIGN KEY ("function_order_id") REFERENCES "function_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "function_items" ADD CONSTRAINT "function_items_food_item_id_fkey" FOREIGN KEY ("food_item_id") REFERENCES "food_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "function_payments" ADD CONSTRAINT "function_payments_function_order_id_fkey" FOREIGN KEY ("function_order_id") REFERENCES "function_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "owners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
