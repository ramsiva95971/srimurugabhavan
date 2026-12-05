# RestaurantOS — Domain Business Rules

## 1. Food Tracking Module (Implemented)
- **Three Meal Sessions**: `BREAKFAST`, `LUNCH`, `DINNER`.
- **Master Menu & Assignments**:
  - 21 unique master `FoodItem` records (Tamil primary name, optional English name).
  - 26 `MealFoodAssignment` records (9 Breakfast, 9 Lunch, 8 Dinner).
  - Shared items (`சாம்பார்`, `கார சட்னி`, `புதினா சட்னி`, `பூரி மசால்`) reference the same `FoodItem` ID across meals.
- **Units**:
  - Supported `UnitType` values: `PIECES`, `KILOGRAMS`, `GRAMS`, `LITRES`, `MILLILITRES`, `PORTIONS`, `PLATES`, `CUSTOM`.
  - Units are **not** defaulted on seed; the owner must explicitly configure a unit before entering quantities for an item.
  - Reports group quantities by `(foodItem, unitType, customUnitName)` and **never** sum incompatible units together.
- **Quantity Formula & Validation**:
  - `soldQty = cookedQty - remainingQty - wastageQty` (computed exclusively by backend using `Prisma.Decimal`).
  - `cookedQty >= 0`, `remainingQty >= 0`, `wastageQty >= 0`.
  - `remainingQty <= cookedQty`.
  - `remainingQty + wastageQty <= cookedQty` (ensuring `soldQty >= 0`).
  - Food item must be `isActive = true`, have a configured `unitType`, and have an active `MealFoodAssignment` for the session's `MealType`.
- **Session Lifecycle**:
  - Sessions start as `DRAFT`.
  - Closing a session transitions it to `CLOSED`, records `closedAt` / `closedById`, and writes an `AuditLog`.
  - `CLOSED` sessions are immutable: creating or updating `FoodEntry` records is rejected with `409 Conflict`.
  - Only an explicit owner-authorized `POST /api/v1/meal-sessions/:id/reopen` (with a required `reason`) transitions a `CLOSED` session back to `DRAFT` and writes an `AuditLog`.

## 2. Staff & Attendance (Database Foundation)
- One attendance record per `(staffId, attendanceDate)` enforced at database level.
- Statuses: `PRESENT`, `ABSENT`, `HALF_DAY`, `LEAVE`.
- Soft deactivation (`isActive = false`) preferred over physical deletion.

## 3. Payroll (Database Foundation)
- One `SalaryRecord` per `(staffId, salaryYear, salaryMonth)`.
- `netPayable = baseSalary - totalDeductions - totalAdvanceAllocated`.
- `outstandingBalance = netPayable - totalPaid`.
- Advances (`StaffAdvance`) are tracked separately; `SalaryAdvanceAllocation` links advance recovery to a monthly `SalaryRecord` without mutating historical advance records.
- Partial payments are recorded as append-only `SalaryPayment` rows; payment history is never overwritten.
- All monetary fields use `Decimal(12, 2)`.

## 4. Function & Catering Orders (Database Foundation)
- Event types: `WEDDING`, `RECEPTION`, `BIRTHDAY`, `ENGAGEMENT`, `OTHER`.
- `outstandingBalance = agreedTotal - SUM(FunctionPayment.amount)`.
- Payments are append-only `FunctionPayment` rows (`ADVANCE`, `INSTALLMENT`, `FINAL_SETTLEMENT`).
- Payments cannot be negative, and cumulative payments cannot exceed `agreedTotal` unless an explicit adjustment/discount rule is added in a future phase.
- An order that has any payment cannot be deleted (`409 ORDER_HAS_PAYMENTS`); it must be set to `CANCELLED`. Only orders without payments may be deleted.
- Linked `FunctionItem.foodItemId` values must belong to the same restaurant.
- All monetary fields use `Decimal(12, 2)`.

## 5. Data Integrity (cross-module)
- **Concurrent writes:** every operation that recomputes a running balance (bill/supplier outstanding, function order balance, ingredient `currentStock`, meal session status) takes a row lock (`SELECT ... FOR UPDATE`, see `src/common/utils/row-lock.ts`) inside its transaction before reading. Lock order is bill → supplier → ingredient (ingredients in id order). Entry saves re-check the session status under the lock, so a closed session can never receive an entry.
- **Stock valuation:** `Ingredient.lastUnitCost` and `PURCHASE_IN.unitCost` are per **base unit** (`lineTotal ÷ quantity in base unit`). Buying 5 kg at ₹60/kg for a GRAMS ingredient records ₹0.06/g.
- **Dates:** business dates must be real calendar dates (`2026-02-31` is rejected, not rolled into March). The server's "today" is the IST calendar date (`Asia/Kolkata`).
- **Number limits:** money accepts up to 10 integer digits and 2 decimals; quantities up to 9 integer digits and 3 decimals (matching `Decimal(12,2)` / `Decimal(12,3)`).
- **Idempotency:** an `Idempotency-Key` is reserved before the handler runs. A concurrent retry with the same key gets `409 IDEMPOTENCY_IN_PROGRESS` (or the stored response once finished); failed requests release the key.

## 6. Nellai Software Separation
- Retail billing and purchase data remain in Nellai Software.
- RestaurantOS does **not** calculate or fabricate retail revenue or profit in this phase.
