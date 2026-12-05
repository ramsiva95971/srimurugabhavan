# RestaurantOS — Backend Architecture & Database Design

## 1. Architectural Style
RestaurantOS is built as a **Modular Monolith** using Node.js, TypeScript (strict mode), Express.js, PostgreSQL, and Prisma ORM.

### Why a Modular Monolith?
- **Single-restaurant initial scope**: Avoids distributed-systems overhead (network hops, eventual consistency, cross-service transactions) while maintaining strict domain boundaries.
- **ACID transactions**: Financial, payroll, function-order, and food-session operations require atomic multi-table updates (e.g., recording a payment and updating outstanding balance, or closing a meal session and writing an audit log).
- **Clean extraction path**: Each domain (`auth`, `restaurant`, `food`, `reports`, `audit`, `staff`, `attendance`, `payroll`, `functions`) lives in its own module with encapsulated services, schemas, and routes.

## 2. Layering & Request Lifecycle
1. **Routes (`*.routes.ts`)**: Define `/api/v1/...` endpoints, attach authentication, rate-limiting, idempotency, and Zod validation middleware.
2. **Controllers (`*.controller.ts`)**: Thin HTTP adapters. Extract validated `req.body`, `req.params`, `req.query`, and `req.auth`, invoke the service, and return a standardized JSON envelope (`{ success: true, data, meta?, requestId }`).
3. **Services (`*.service.ts`)**: Pure business logic, Prisma transactions, `Decimal` arithmetic, domain validation, and audit logging.
4. **Database (`src/database/prisma.ts`)**: Shared PrismaClient instance with graceful shutdown support.

## 3. Database Relationships Summary
- **Owner (1) ── (N) RefreshToken**: Hashed refresh tokens with `familyId` for rotation and reuse detection.
- **Owner (1) ── (N) Restaurant**: Initially 1 owner and 1 restaurant (`Sri Murugabhavan`).
- **Restaurant (1) ── (N) FoodItem**: Master food catalog with Tamil primary name, optional English name, and configurable unit (`unitType` + optional `customUnitName`).
- **MealType (1) ── (N) MealFoodAssignment ── (N) FoodItem**: 3 meal types (`BREAKFAST`, `LUNCH`, `DINNER`) mapped to 26 meal-specific food assignments referencing 21 unique master `FoodItem` records.
- **Restaurant (1) & MealType (1) ── (N) MealSession**: Unique per `(restaurantId, mealTypeId, businessDate)`. Supports `DRAFT` and `CLOSED` states.
- **MealSession (1) ── (N) FoodEntry ── (1) FoodItem**: Unique per `(mealSessionId, foodItemId)`. Snapshots the item's unit at entry time and stores `Decimal(12, 3)` quantities (`cookedQty`, `remainingQty`, `wastageQty`, `soldQty`).
- **Restaurant (1) ── (N) Staff ── (N) Attendance**: Unique per `(staffId, attendanceDate)`.
- **Staff (1) ── (N) SalaryRecord**: Unique per `(staffId, salaryYear, salaryMonth)`. Linked to `SalaryDeduction`, `SalaryAdvanceAllocation` (from `StaffAdvance`), and `SalaryPayment`.
- **Restaurant (1) ── (N) FunctionOrder**: Linked to `FunctionItem` (optionally referencing `FoodItem`) and `FunctionPayment` (immutable payment ledger).
- **Owner (1) ── (N) AuditLog**: Tracks security-relevant and business-critical mutations with `requestId` and safe before/after snapshots.

## 4. Mobile-First & Intermittent Connectivity Readiness
- **Compact JSON responses** and offset pagination (`page`, `limit`, `total`, `totalPages`).
- **Idempotency-Key header** support (`IdempotencyKey` table) for safe retries on `POST` operations such as meal session creation.
- **Server-authoritative calculations**: `soldQty`, `outstandingBalance`, and `netPayable` are always computed on the backend using `Prisma.Decimal`.
