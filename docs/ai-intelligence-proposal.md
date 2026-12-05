# Sri Murugabhavan RestaurantOS — AI & Automation Proposal

> Status: proposal only. Nothing here has been built yet.
> Scope rules followed: Staff & Attendance is not touched. Manage Stock is only read from, or written to through its existing endpoints. No existing business rule changes. No new microservices.

---

## 0. What the system already has (checked against the code)

Every idea below starts from data RestaurantOS **already stores**. I checked `prisma/schema.prisma`, `docs/business-rules.md` and the service files to confirm it.

| Data / capability | Where it lives | Already supported? |
|---|---|---|
| Cooked / remaining / wastage / sold quantity per food item, per meal, per day | `FoodEntry`, `MealSession` | ✅ Yes (`soldQty` is calculated by the backend) |
| Session close/reopen with a reason, plus an audit trail | `MealSession.closeSequence`, `reopenReason`, `AuditLog` | ✅ Yes |
| Recipes (ingredient quantity per food unit, COOKED or SOLD basis, version) | `FoodRecipeItem` | ✅ Yes |
| **Closing a session automatically records ingredient consumption** | `food.service.ts → closeMealSession` writes `CONSUMPTION_OUT` | ✅ Yes (this is the theoretical usage) |
| Ingredient stock, reorder level, last unit cost | `Ingredient` | ✅ Yes |
| Full stock ledger (opening, purchase in, return, consumption, wastage, adjustment) | `StockTransaction` | ✅ Yes |
| Purchase bills with line items and unit prices, payments, returns, supplier outstanding | `PurchaseBill`, `PurchaseItem`, `PurchasePayment`, `PurchaseReturn`, `Supplier` | ✅ Yes (`PurchaseItem.ingredientId` is **optional**) |
| Expenses with category, payee, payment method | `Expense`, `ExpenseCategory` | ✅ Yes |
| Function orders: guest count, event date, items, agreed total, payments | `FunctionOrder`, `FunctionItem`, `FunctionPayment` | ✅ Yes (the **only revenue** RestaurantOS records) |
| Monthly payroll totals | `SalaryRecord` | ✅ Yes (read as aggregate totals only) |
| Reports: daily food, history, meal summary, wastage, consumption, stock dashboard, supplier outstanding, expense report | `reports`, `inventory`, `purchases`, `expenses` modules | ✅ Yes |

**Not supported today. Every proposal that needs these says so:**

| Gap | Consequence |
|---|---|
| ❌ No selling prices and no counter sales. Retail billing is in Nellai Software, and business rule §5 says RestaurantOS must not calculate retail revenue | True per-item **profit** cannot be computed today. Proposals use **cost-side intelligence** (₹ wasted, ₹ cost per plate, ₹ leaked) instead. Function orders *do* have revenue, so function margin is possible. |
| ❌ No background jobs or scheduler | A small in-process job runner is needed (§4). |
| ❌ No file/image storage, no OCR | Needed for bill scanning. |
| ❌ No notification channel | Insights appear inside the app. Push/WhatsApp is optional and comes later. |
| ❌ What happens to `remainingQty` (carried over, staff meal, discarded) is not recorded | Leftover intelligence must treat remaining as "unknown fate" unless the owner tags it. |
| ❌ No physical-count workflow besides `ADJUSTMENT` transactions | Shrinkage detection relies on adjustments that are made through the existing Manage Stock screen. |

---

## 1. Twenty-six feature ideas

Legend: **AI** = statistics or learning · **Auto** = rules or traditional automation · **Approval** = whether the owner must approve before anything changes.
Cost = extra monthly running cost on top of what you pay today. "₹0" means it runs on the existing Node server and PostgreSQL.

### A. Business intelligence

#### 1. Rupee Wastage Ledger
- **Problem:** The wastage report shows "4.5 kg sambar". It does not show that this cost ₹310 and that sambar has been the top rupee leak for three weeks.
- **How it works:** wastage quantity × cost per unit (from #2) = ₹ wasted. It is ranked by item, meal and weekday, with a 4-week trend and a "waste % of cooked" figure.
- **Data:** `FoodEntry.wastageQty`, recipes, ingredient costs.
- **Type:** Auto. · **Complexity:** Low · **Cost:** ₹0
- **Value:** Turns waste into money, which is what makes owners act. Expected 10–25% waste reduction once it is visible daily.
- **Approval:** Fully automatic (read-only).

#### 2. Plate Cost Engine (cost per food unit, over time)
- **Problem:** Owners don't know what one idli or one plate of meals costs to make today, or how onion and oil price spikes have changed it.
- **How it works:** For each food item it adds up recipe quantity × ingredient unit cost, using unit conversion from `inventory/unit-conversion.ts`. It computes a **weighted-average purchase price** from `PurchaseItem` (more stable than `lastUnitCost`), saves a daily snapshot, and shows cost drift per item.
- **Data:** `FoodRecipeItem`, `PurchaseItem`, `Ingredient`.
- **Type:** Auto. · **Complexity:** Low–Medium · **Cost:** ₹0
- **Value:** This is the base for #1, #6, #11, #12 and #20. It also flags items whose recipe is missing an ingredient ("Pongal has no ghee in its recipe").
- **Approval:** Automatic.

#### 3. Integrity Monitor (audit-log intelligence)
- **Problem:** Leakage often hides in edits: sessions reopened and quantities lowered, purchases edited after payment, entries backdated.
- **How it works:** Mines `AuditLog.beforeData/afterData`. It flags reopen frequency per day, wastage or remaining raised after a reopen, edits made long after the business date, and edits made outside business hours. These combine into a daily **Integrity Score**.
- **Data:** `AuditLog`, `MealSession.reopenReason`, `closeSequence`.
- **Type:** Auto plus anomaly scoring. · **Complexity:** Medium · **Cost:** ₹0
- **Value:** Deters manipulation. Very few restaurant tools read their own audit trail.
- **Approval:** Automatic alerts. The owner reviews them.

#### 4. Day-Type Learning (owner-tagged calendar)
- **Problem:** Muhurtham days, festivals, school exams, rain and local temple events change demand. Generic software doesn't know this, and we must not assume external data.
- **How it works:** A one-tap tag on any date ("festival", "rain", "local event", "holiday", or custom). The forecasting model (#7) learns how much each tag raises or lowers demand from past days that carried the same tag.
- **Data:** New `day_tags` table plus `FoodEntry` history.
- **Type:** AI (regression on tags). · **Complexity:** Low · **Cost:** ₹0
- **Value:** Captures the owner's local knowledge, which is the best forecasting signal available.
- **Approval:** The owner enters the tags. The learning is automatic.

#### 5. Missing-Data Detector ("close the day properly")
- **Problem:** Insights are wrong when data is incomplete: an unclosed session, purchase lines not linked to ingredients, food items without recipes, an ingredient with a zero cost.
- **How it works:** A nightly checklist with a **data completeness %**. Each gap has a one-tap fix link to the existing screen.
- **Data:** All modules.
- **Type:** Auto. · **Complexity:** Low · **Cost:** ₹0
- **Value:** Every AI feature depends on this. It is cheap and high-leverage.
- **Approval:** Automatic.

### B. Predictive intelligence

#### 6. Ingredient Days-of-Cover
- **Problem:** `reorderLevel` is a fixed number. It doesn't know a 600-guest wedding is on Sunday.
- **How it works:** Days of cover = current stock ÷ forecast daily usage. Forecast usage = predicted cooked quantity (#7) × recipe, plus function-order requirements (#11). It shows "Rice: 2.3 days left, runs out Thursday lunch".
- **Data:** `Ingredient.currentStock` (read-only), recipes, forecasts, `FunctionOrder`/`FunctionItem`.
- **Type:** AI plus Auto. · **Complexity:** Medium · **Cost:** ₹0
- **Value:** Prevents stock-outs mid-service. Manage Stock is not changed: this only reads it and shows a badge.
- **Approval:** Automatic (informational).

#### 7. Prep Quantity Recommender (censored-demand forecast) ⭐
- **Problem:** The cook guesses how much to prepare. Too much becomes waste. Too little means lost customers that **nobody records**.
- **How it works:** For each item and meal it forecasts tomorrow's demand from same-weekday history, recency weighting and day tags. Its key detail: when `remainingQty = 0` and `wastageQty = 0`, the item **sold out**, so true demand was *higher* than sold. These are treated as censored observations, not as demand. The recommendation is a quantile set by an owner-chosen service level (e.g. "don't run out 85% of days").
- **Data:** `FoodEntry`, `MealSession`, `day_tags`.
- **Type:** AI (statistics, no external API). · **Complexity:** Medium · **Cost:** ₹0
- **Value:** Directly cuts waste and lost sales. This is the core daily-use feature.
- **Approval:** Recommendation only. The cook or owner still enters the actual cooked quantity in Food Entry as today.

#### 8. Sell-Out & Lost-Demand Estimator
- **Problem:** "Vada finished at 8:15" is never captured, so the restaurant underproduces its best items forever.
- **How it works:** A by-product of #7. It counts sell-out days per item and estimates unmet demand (forecast − sold on sell-out days). It surfaces items that are chronically under-produced.
- **Data:** `FoodEntry`.
- **Type:** AI. · **Complexity:** Low (once #7 exists) · **Cost:** ₹0
- **Value:** Shows lost opportunity that no report shows today. It is the counterweight to waste reduction, so the system doesn't simply tell you to cook less.
- **Approval:** Automatic.

#### 9. Waste Risk Forecast
- **Problem:** Some days predictably over-produce, such as Monday dinner or the day after a festival.
- **How it works:** If the planned quantity (taken from a draft session or the usual quantity) is more than the forecast high band, it raises an "expected waste ₹X" warning before cooking starts.
- **Data:** forecasts, plate cost, draft `FoodEntry`.
- **Type:** AI. · **Complexity:** Low · **Cost:** ₹0
- **Value:** Prevents waste instead of reporting it afterwards.
- **Approval:** Advisory.

### C. Financial intelligence

#### 10. Supplier Price Watch
- **Problem:** Prices creep up 3–8% at a time and nobody notices. Different suppliers charge different prices for the same ingredient.
- **How it works:** Per ingredient, it tracks unit price per supplier over time (normalised to the base unit). It flags (a) a price more than X% above the 60-day median, (b) "you paid ₹1,840 more this month than your cheapest recent price", and (c) suppliers who raise prices just after their outstanding balance grows.
- **Data:** `PurchaseItem` (needs `ingredientId` linked, see #23), `PurchaseBill.supplierId`.
- **Type:** Auto plus robust statistics. · **Complexity:** Low–Medium · **Cost:** ₹0
- **Value:** Typically recovers 2–5% of purchase spend.
- **Approval:** Automatic alerts.

#### 11. Function Order Planner & True Margin ⭐
- **Problem:** A wedding for 500 is quoted per plate from memory. Nobody checks the ingredient cost against the agreed total until after the event.
- **How it works:** Expands `FunctionItem` quantities through recipes into an ingredient bill of materials. Adds plate cost (#2), any extra expenses linked by date, and compares the result with `agreedTotal`. Shows **projected margin before the event and actual margin after**. It also feeds the purchase plan (#14).
- **Data:** `FunctionOrder`, `FunctionItem.foodItemId`, recipes, purchases.
- **Type:** Auto. · **Complexity:** Medium · **Cost:** ₹0
- **Value:** This is real profit analysis, possible because function orders contain revenue. Prevents loss-making quotes.
- **Approval:** Automatic.

#### 12. Function Quote Assistant
- **Problem:** Inconsistent pricing across enquiries.
- **How it works:** From completed functions it learns cost per guest by event type and menu size, then suggests a price band for a target margin when a new `INQUIRY` is created.
- **Data:** historical functions plus #11.
- **Type:** AI (simple regression). · **Complexity:** Medium · **Cost:** ₹0
- **Value:** Protects margin on the restaurant's largest tickets.
- **Approval:** Suggestion only.

#### 13. Collections & Payables Planner
- **Problem:** Function balances go uncollected after the event. Supplier bills are paid in whatever order people shout loudest.
- **How it works:** **Receivables:** a risk score per function order (days since event, % unpaid, payment pattern) and a "collect today" list. **Payables:** supplier bill ageing plus a proposed weekly pay order that respects supplier importance (purchase share) and avoids bills already paid twice.
- **Data:** `FunctionOrder/FunctionPayment`, `PurchaseBill/PurchasePayment`, `Supplier.outstandingBalance`.
- **Type:** Auto plus scoring. · **Complexity:** Low–Medium · **Cost:** ₹0
- **Value:** Better cash position with no extra revenue needed.
- **Approval:** Plan is automatic. Payments are always made by the owner in the existing Purchases flow.

#### 14. Smart Purchase Planner ⭐
- **Problem:** The daily market list is written from memory.
- **How it works:** Required quantity = forecast consumption over the planning window + function needs − current stock + safety stock. It rounds to typical pack sizes learned from past purchase lines, groups by the cheapest recent supplier (#10), and estimates cost.
- **Data:** #6, #7, #10, #11.
- **Type:** AI plus Auto. · **Complexity:** Medium · **Cost:** ₹0
- **Value:** Fewer emergency purchases and less over-buying. Saves the owner time every day.
- **Approval:** **Owner approval required.** It produces a draft list (printable or shareable). It never creates purchase bills automatically.

#### 15. Expense Anomaly Detector
- **Problem:** Inflated or duplicate cash expenses.
- **How it works:** Per category it compares against the median and spread (robust to outliers). It flags new payees, round-number clusters, the same amount and payee within N days (likely duplicate), category spend running ahead of the month's pace, and the same vendor appearing in both Expenses and Purchases.
- **Data:** `Expense`, `PurchaseBill`, `Supplier`.
- **Type:** AI (statistics) plus rules. · **Complexity:** Low · **Cost:** ₹0
- **Value:** Catches the most common small-restaurant leak: cash expenses.
- **Approval:** Automatic alerts. The owner marks each as valid or wrong.

### D. Food intelligence

#### 16. Shrinkage Radar (theoretical vs actual usage) ⭐
- **Problem:** Ingredients disappear through theft, over-portioning, unrecorded staff meals or recipe drift. Nobody can say how much.
- **How it works:** Per ingredient over a period: **expected closing = opening + purchases − returns − recipe consumption − recorded wastage**. Compare that with the stock after physical counts (the `ADJUSTMENT` transactions already entered through Manage Stock). It reports variance as ₹ and %, ranked. To get regular counts without a new workflow, the system suggests **3 high-value ingredients to spot-count each day**. The count is entered through the existing adjust-stock screen.
- **Data:** `StockTransaction` (all types), `PurchaseItem`, `FoodRecipeItem`.
- **Type:** Auto plus statistics. · **Complexity:** Medium · **Cost:** ₹0
- **Value:** Usually the biggest single source of money found. Industry shrinkage of 2–8% of food cost is common.
- **Approval:** Automatic report. Investigation is up to the owner.

#### 17. Recipe Self-Calibration (recipe drift detector)
- **Problem:** The recipe says 120 g rice per plate. The kitchen actually uses 150 g. Every cost and forecast is then wrong.
- **How it works:** Over 4–8 weeks, it solves *actual ingredient used* (from purchases + stock changes) ≈ Σ(cooked quantity of each food item × unknown per-unit usage) using non-negative least squares. Where the learned usage differs from the recorded recipe by more than X%, it proposes a correction or flags over-portioning.
- **Data:** `StockTransaction`, `FoodEntry`, `FoodRecipeItem`.
- **Type:** AI (regression, built into the backend in TypeScript, no API). · **Complexity:** High · **Cost:** ₹0
- **Value:** Keeps the whole costing model honest over time.
- **Approval:** **Owner approval required.** Recipe changes go through the existing recipe upsert endpoint (which already versions recipes).

#### 18. Production Efficiency Matrix
- **Problem:** Which items are popular, cheap, wasteful or chronically sold out?
- **How it works:** A 2×2 matrix per item: **sell-through %** (sold ÷ cooked) against **₹ waste per day**, with cost per plate as bubble size. Quadrants: Stars, Over-producers, Under-producers, Problem items. Without selling prices this is a cost/volume version of menu engineering. It becomes full menu engineering if prices are ever added (see §8).
- **Data:** `FoodEntry`, plate cost.
- **Type:** Auto. · **Complexity:** Low · **Cost:** ₹0
- **Value:** A clear menu decision tool.
- **Approval:** Automatic.

#### 19. Leftover Re-use Planner
- **Problem:** Remaining quantity is a mystery. Some is reusable (rice into lemon rice, idli batter into dosa next meal).
- **How it works:** The owner defines simple re-use rules (item A leftover can become item B, within X hours). When remaining is recorded, it suggests reducing the next meal's fresh preparation of B and records how often the suggestion is followed.
- **Data:** `FoodEntry.remainingQty`, a new `reuse_rules` table.
- **Type:** Auto. · **Complexity:** Low–Medium · **Cost:** ₹0
- **Value:** Recovers value from leftovers. It also starts recording what happens to remaining quantity, which is a data gap today.
- **Approval:** Suggestion only.

#### 20. What-If Cost Simulator
- **Problem:** "Onion is going to ₹80/kg. What happens to my costs?" or "If I cut idli prep by 10%, what do I save?"
- **How it works:** Change ingredient prices, prep quantities or recipe quantities, and it recalculates plate cost, monthly food cost, waste ₹ and function margins in memory. Nothing is saved.
- **Data:** #2, history.
- **Type:** Auto. · **Complexity:** Medium · **Cost:** ₹0
- **Value:** Helps the owner decide prices and menus during price spikes.
- **Approval:** Not applicable (sandbox).

### E. Autonomous automation

#### 21. Morning Brief + Decision Inbox ⭐
- **Problem:** The owner should open the app and immediately see what happened, where money leaked, and what to decide, without reading reports.
- **How it works:** A nightly job runs all detectors and writes **insight cards**. Each card has severity, ₹ impact, an explanation ("why am I seeing this?"), evidence links and an action (Approve / Dismiss / Snooze / Mark as valid). A templated Tamil + English narrative summarises the day. No LLM is needed.
- **Data:** all of the above.
- **Type:** Auto plus AI. · **Complexity:** Medium · **Cost:** ₹0 (optional LLM wording: see §6)
- **Value:** This is what turns RestaurantOS from a record keeper into an operating system.
- **Approval:** The brief is automatic. Any action in it needs approval.

#### 22. Bill Scanner & Three-Way Match ⭐
- **Problem:** Typing supplier bills is slow and error-prone. Bill totals, entered totals and goods received drift apart without anyone noticing.
- **How it works:** Photograph the bill. OCR extracts supplier, bill number, date, lines and total. Lines are matched to ingredients. It either pre-fills the existing create-purchase-bill form, or, if the bill was already entered, compares **bill image vs entered bill vs stock received** and flags differences (quantity, rate, total, duplicate bill number).
- **Data:** new `documents` table, `PurchaseBill/PurchaseItem`, `StockTransaction(PURCHASE_IN)`.
- **Type:** AI (OCR) plus Auto (matching). · **Complexity:** High · **Cost:** ₹0 with local Tesseract. An optional cloud vision API costs a few paise to about ₹1 per bill (check current pricing).
- **Value:** Saves time and catches billing errors that favour the supplier.
- **Approval:** **Always owner-confirmed.** OCR only pre-fills the form. The existing purchase service saves it.

#### 23. Ingredient Linking Assistant
- **Problem:** `PurchaseItem.ingredientId` is optional. Unlinked lines ("Ulundhu", "Urad dal", "உளுந்து") break price tracking, shrinkage and planning.
- **How it works:** Fuzzy matching (trigram similarity plus Tamil/English transliteration plus learned aliases) suggests a link for unlinked purchase lines. The owner confirms. Each confirmation teaches a new alias.
- **Data:** `PurchaseItem.itemName`, `Ingredient.name/tamilName`.
- **Type:** Auto plus light learning. · **Complexity:** Low–Medium · **Cost:** ₹0 (PostgreSQL `pg_trgm` extension)
- **Value:** Unlocks features #10, #14, #16 and #17.
- **Approval:** Owner confirms each link. Linking writes only to a new alias table plus an optional fill of the existing nullable field.

#### 24. Entry Sanity Guard
- **Problem:** Unit and typing mistakes ("500" instead of "50.0", kg typed as g) silently corrupt reports and stock.
- **How it works:** When an entry is saved, it compares the value with that item's normal range and shows a **non-blocking warning** ("cooked 500 plates, you usually cook 40–60. Continue?"). It covers Food Entry, purchase line rates and expenses.
- **Data:** history per item.
- **Type:** AI (statistics). · **Complexity:** Low · **Cost:** ₹0
- **Value:** Clean data in means trustworthy insights out.
- **Approval:** Warning only. Existing validation rules are unchanged.

### F. New product capabilities

#### 25. 30-Day Cash Outlook
- **Problem:** "Can I pay all suppliers this week and still meet payroll?"
- **How it works:** Projects outflows (supplier dues, average expenses by category, payroll totals) and known inflows (function payments still due). Retail inflow is **excluded** unless the owner opts into the counter-total bridge (§8).
- **Data:** purchases, expenses, functions, `SalaryRecord` totals.
- **Type:** Auto. · **Complexity:** Medium · **Cost:** ₹0
- **Value:** Fewer cash surprises.
- **Approval:** Automatic (informational).

#### 26. Learning Thresholds (feedback loop)
- **Problem:** Alert fatigue. Generic thresholds don't fit every restaurant.
- **How it works:** Every Dismiss or "Mark as valid" on an insight is stored. Over time each detector's threshold adjusts per category or item, and detectors whose alerts the owner always dismisses are muted with a note.
- **Data:** `insight_feedback`.
- **Type:** AI (simple Bayesian update). · **Complexity:** Medium · **Cost:** ₹0
- **Value:** The system tunes itself to this owner and this kitchen.
- **Approval:** Automatic, with a visible "why this changed" log.

---

## 2. The five most distinctive ideas: detailed architecture

All five live in **one new backend module**, `src/modules/insights/`, inside the existing modular monolith. It only **reads** existing tables. Any write to existing data goes through the **existing service methods** after the owner approves, so current business logic, validations and audit logging apply unchanged.

### Shared foundation

```
src/modules/insights/
  insights.routes.ts / controller / schema      ← /api/v1/insights/*
  engine/
    runner.ts          ← runs detectors, dedupes by fingerprint, writes insight rows
    scheduler.ts       ← node-cron (02:00 nightly + after each session close) + catch-up on startup
    detectors/         ← one file per detector, each a pure function (data in, Insight[] out)
  forecasting/         ← demand.ts, censored.ts, quantile.ts
  costing/             ← plateCost.ts, weightedPrice.ts
  ocr/                 ← tesseract worker, parser, matcher
```

**New tables (additive migration only; no existing table is changed):**

| Table | Purpose |
|---|---|
| `insight_runs` | Run log: started, finished, detector versions, errors |
| `insights` | type, severity, title, explanation, `impact_amount`, `entity_refs` JSON, `evidence` JSON, `status` (OPEN/ACCEPTED/DISMISSED/SNOOZED/RESOLVED), `fingerprint` UNIQUE (stops repeat alerts), business_date |
| `insight_feedback` | owner response plus optional reason, used by #26 |
| `demand_forecasts` | business_date, meal_type_id, food_item_id, p50, p80, recommended_qty, model_version, censored_flag |
| `plate_cost_snapshots` | date, food_item_id, unit cost, breakdown JSON |
| `day_tags` | date, tag, note |
| `ingredient_aliases` | alias text → ingredient_id |
| `documents` | uploaded bill image path/hash, OCR text, parsed JSON, match result |

**Scheduling without new infrastructure:** `docs/deployment-windows11.md` shows a single-machine deployment that may be switched off at night. So the runner (a) runs at 02:00 via `node-cron` if the server is up, (b) **catches up on startup** if the last successful run is older than the last business date, and (c) runs a light pass right after `closeMealSession` succeeds. That last pass is triggered by a call *after* the existing transaction commits, never inside it. A PostgreSQL advisory lock stops two runs overlapping. No Redis, no queue service.

### ⭐ 2.1 Morning Brief + Decision Inbox (#21)

```
Nightly runner ──► detectors[] ──► insights (deduped) ──► brief composer ──► GET /insights/brief?date=
                                                         │
Owner taps Approve ──► POST /insights/:id/action ──► calls EXISTING service (e.g. purchases draft export)
                                                 └──► insight_feedback row
```
- **Brief composer:** ranks cards by `impact_amount × severity × confidence`, takes the top 5 as "Needs your decision" and the rest as "For your information". Narrative uses templates with Tamil and English strings ("நேற்று சாம்பார் வீணானது ₹310 — கடந்த 4 வாரங்களில் அதிகம்").
- **Explainability:** every card stores its `evidence` (the rows and numbers used), shown under a "Why?" link. This is how the owner learns to trust it.
- **Effort:** 3–4 developer-weeks including UI. **Cost:** ₹0.

### ⭐ 2.2 Prep Quantity Recommender with censored demand (#7, #8, #9)

- **Algorithm (pure TypeScript, about 300 lines):**
  1. For each (food item, meal), take the last 8–12 same-weekday observations plus the last 14 days.
  2. Mark an observation **censored** if `remaining = 0 AND wastage = 0` (sold out).
  3. Estimate demand with exponentially weighted averages. For censored days, treat sold quantity as a lower bound and use a Tobit-style adjustment (replace with the expected value above the cap, based on the spread of uncensored days).
  4. Apply learned day-tag multipliers (#4).
  5. Recommended quantity = demand quantile at the owner's **service level** (setting: 70–95%). Show p50 and p80 with a plain explanation: "Last 4 Tuesdays: 42, 45, sold out, 44."
- **Cold start:** needs about 4 weeks of closed sessions per item. Before that it shows "learning (n = 9 days)".
- **Accuracy tracking:** after each close it saves the error (MAPE, censored-aware) per item. The UI shows "forecast accuracy 87% this month", which builds trust.
- **Where it appears:** inside the Insights module, plus an optional **read-only hint** next to the cooked field in Food Entry ("Suggested: 45"). Food Entry validation and the `soldQty` formula are unchanged.
- **Effort:** 3 developer-weeks. **Cost:** ₹0 (about 21 items × 3 meals is trivial compute).

### ⭐ 2.3 Shrinkage Radar (#16) plus spot counts

- **Query:** for each ingredient and period, aggregate `StockTransaction.quantityDelta` grouped by `transactionType`. `ADJUSTMENT` deltas are the unexplained variance. Value each one at weighted-average cost.
- **Output:** a ranked table: ingredient · expected usage · recorded usage · unexplained ₹ · % of purchases · trend. Green, amber or red bands (e.g. <2%, 2–5%, >5%).
- **Spot-count picker:** each day it chooses 3 ingredients, weighted by value × volatility × days since last count, and shows "Count these today", which links to the **existing** Manage Stock adjust form. No Manage Stock code changes.
- **Cross-signals:** ties variance spikes to the Integrity Monitor (#3) and the Recipe Drift Detector (#17) to suggest a likely cause: recipe wrong, portioning, or recording gap.
- **Effort:** 2–3 developer-weeks. **Cost:** ₹0.

### ⭐ 2.4 Smart Purchase Planner (#14, using #6 and #11)

```
forecast cooked qty (next N days) × recipes ─┐
function orders in window × recipes ─────────┼─► ingredient requirement ─► − currentStock + safety stock
                                             │                                   │
                       learned pack sizes ◄──┘        cheapest recent supplier ◄─┘
                                                                  ▼
                                       Draft list grouped by supplier, est. ₹, "why" per line
```
- Safety stock = z × forecast spread × √(lead days). Lead time is a per-supplier setting with a default of 1 day.
- Output: an on-screen list plus print/PDF/WhatsApp-share text. **It never creates `PurchaseBill` rows.** Bills are still entered when goods arrive, or pre-filled by the Bill Scanner.
- **Effort:** 2–3 developer-weeks (after forecasting exists). **Cost:** ₹0.

### ⭐ 2.5 Bill Scanner & Three-Way Match (#22)

- **Pipeline:** upload (phone camera) → store the file on local disk (or S3-compatible storage later) with a SHA-256 hash for duplicate detection → `tesseract.js` (eng + tam) in a Node worker thread → layout parser (regex and heuristics for invoice number, date, GSTIN, total, line rows) → line matcher (aliases from #23 + trigram similarity + quantity × rate = amount check) → confidence per field.
- **Modes:** (1) **Pre-fill** the existing create-purchase-bill form, where low-confidence fields are highlighted and the owner edits and saves through the existing service. (2) **Verify** an already-entered bill and produce discrepancy cards: total mismatch, rate changed vs last bill, quantity differs from the `PURCHASE_IN` stock receipt, duplicate bill number or image hash.
- **Honest limitation:** printed and thermal bills OCR well. **Handwritten Tamil kacha bills will not.** For those, offer an optional opt-in cloud vision model per restaurant, sending only the bill image.
- **Effort:** 4–5 developer-weeks. **Cost:** ₹0 local (CPU only). Optional cloud OCR is roughly ₹50–300/month at 5–10 bills a day (verify against the provider's current pricing).

---

## 3. Three ideas competitors would struggle to copy

Typical restaurant software is **POS-first**: it knows what was billed, not what was cooked, left over or wasted. RestaurantOS records **cooked, remaining and wastage per meal session, linked to recipes and a stock ledger**. These three ideas need all of that together:

1. **Censored-demand prep forecasting (#7 + #8).** It needs cooked and remaining quantities per meal to detect sell-outs. A POS only sees sales, so it cannot tell "low demand" from "ran out".
2. **Recipe Self-Calibration (#17).** It needs a closed loop of food production → recipes → automatic consumption → purchases → physical adjustments. RestaurantOS already writes recipe consumption at session close, which is the rare piece. The system improves its own costing model over time.
3. **Unified Leakage Score (#3 + #15 + #16 + #22).** One number, broken down into ₹ by source: kitchen waste, ingredient shrinkage, supplier overcharges, suspicious expenses, and post-close edits. Competitors hold these signals in separate products, if they hold them at all.

---

## 4. Proposed new module: **Insights** (நுண்ணறிவு)

A new sidebar entry placed **above** the existing modules. The existing pages only gain optional read-only hint chips that link to Insights.

```
Insights
├── Today (Morning Brief)
│   ├── Headline strip: Yesterday's ₹ waste · ₹ leakage found · data completeness % · forecast accuracy
│   ├── "Needs your decision" (max 5 cards, sorted by ₹ impact)
│   ├── "For your information" (collapsible)
│   └── Tomorrow plan: prep recommendations per meal + ingredients running low
├── Decisions (Inbox)
│   └── All open cards · filters: type / severity / module · actions: Approve · Dismiss · Snooze · Mark as valid · Why?
├── Leakage
│   ├── Leakage Score (₹, 30 days) broken down by source
│   ├── Shrinkage Radar table + "Count these today"
│   ├── Supplier Price Watch
│   ├── Expense anomalies
│   └── Integrity events (reopens, late edits)
├── Plan
│   ├── Prep Recommender (meal tabs: Breakfast / Lunch / Dinner)
│   ├── Ingredient days-of-cover
│   ├── Purchase draft (by supplier, share/print)
│   └── Upcoming functions: BOM + projected margin
├── Food Costing
│   ├── Plate cost per item + trend
│   ├── Rupee Wastage Ledger
│   ├── Production Efficiency Matrix
│   └── What-If Simulator
├── Bill Scanner
│   └── Upload → review pre-fill → open existing Purchase form | Verify existing bill
└── Insight Settings
    ├── Service level for prep (70–95%)
    ├── Thresholds per detector (with learned values shown)
    ├── Day tags calendar
    ├── Supplier lead times · re-use rules
    └── Data completeness checklist
```

Hint chips inside existing pages (read-only, each can be switched off):
- **Food Entry:** "Suggested 45 · sold out 2 of last 4 Tuesdays"
- **Purchases:** "Rate ₹62/kg is 14% above your 60-day median" (warning, non-blocking)
- **Expenses:** "Possible duplicate of 28 Nov ₹1,200 to the same payee"
- **Manage Stock:** a read-only "2.3 days left" badge only. No workflow change.
- **Function Orders:** "Projected margin 18%"

---

## 5. Implementation roadmap

Estimates assume **one full-stack developer** who knows the codebase. dw = developer-weeks.

### Phase 1: Foundation and quick wins (weeks 1–7, about 7 dw)
| Item | dw |
|---|---|
| Insights module skeleton, additive migration, runner + scheduler + catch-up + advisory lock | 1.5 |
| #5 Missing-Data Detector · #23 Ingredient Linking Assistant | 1.5 |
| #2 Plate Cost Engine · #1 Rupee Wastage Ledger | 1.5 |
| #15 Expense Anomaly · #10 Supplier Price Watch | 1 |
| #21 Morning Brief v1 + Decision Inbox UI (Today, Decisions) | 1.5 |
**Exit criteria:** the owner opens the app and sees yesterday's ₹ waste, price alerts, expense flags and data gaps. Data completeness above 90%.

### Phase 2: Prediction and planning (weeks 8–16, about 9 dw)
| Item | dw |
|---|---|
| #4 Day tags · #7 Prep Recommender · #8 Sell-out · #9 Waste risk + accuracy tracking | 3.5 |
| #6 Days-of-cover · #14 Purchase Planner | 2 |
| #11 Function Planner & Margin · #13 Collections & Payables | 2 |
| #16 Shrinkage Radar + spot counts · #24 Entry Sanity Guard · hint chips | 1.5 |
**Prerequisite:** at least 4–6 weeks of closed sessions with recipes linked. Phase 1's data-completeness work ensures this.

### Phase 3: Autonomy and differentiation (weeks 17–28, about 11 dw)
| Item | dw |
|---|---|
| #22 Bill Scanner & Three-Way Match | 4.5 |
| #17 Recipe Self-Calibration | 2.5 |
| #3 Integrity Monitor · Unified Leakage Score | 1.5 |
| #12 Quote Assistant · #20 What-If · #25 Cash Outlook | 2 |
| #26 Learning Thresholds · #19 Leftover Re-use | 1 |

**Total: about 27 developer-weeks (about 6–7 months for one developer, about 3.5 months for two).** Add about 20% for testing (Vitest unit tests on every detector as pure functions, plus Playwright flows for Today, Decisions and Bill Scanner).

---

## 6. Running costs

| Component | Monthly cost |
|---|---|
| Detectors, forecasting, costing, matching (Node + existing PostgreSQL) | **₹0 extra**. Data volume is tiny (about 21 items × 3 meals × 365 days ≈ 23k food rows a year) |
| `pg_trgm` extension | ₹0 |
| Local OCR (`tesseract.js`) | ₹0. About 2–6 s CPU per bill |
| Bill image storage (about 300 KB × 300 bills a month) | Negligible on local disk. About ₹10–50 if moved to object storage |
| *Optional* cloud OCR or vision for handwritten bills | Roughly ₹50–300 (opt-in, depends on volume and provider) |
| *Optional* LLM to reword the morning brief | Roughly ₹100–400 at one short call a day (opt-in. Templates work without it) |
| **Core total** | **₹0 / month** |

---

## 7. Ideas NOT worth building (and why)

| Idea | Why not |
|---|---|
| General chatbot / natural-language Q&A over data | Small data, a single owner, and fixed questions. A well-designed Today screen answers them faster. High LLM cost and a hallucination risk on financial numbers. |
| Deep-learning forecasting (LSTM, Prophet service, separate ML server) | About 60 item-meal series with a few hundred points each. Simple statistical methods match or beat deep models at this scale, and a separate service breaks the monolith rule. |
| Dynamic or surge pricing | No selling prices in RestaurantOS (Nellai owns billing), and dynamic pricing doesn't suit a neighbourhood tiffin centre's customer relationships. |
| Camera-based waste recognition or smart bins | Hardware cost and kitchen-environment problems. The manual wastage entry already exists and is good enough. |
| Review or social-media sentiment analysis | Requires external data (explicitly excluded) and doesn't help daily operations. |
| Automatic ordering that messages suppliers without approval | One wrong forecast sends a wrong order. The money risk is too high. Keep drafts with owner approval. |
| Staff productivity or attendance analytics | Staff & Attendance is out of scope by instruction. |
| Voice assistant in the kitchen | Noisy environment, Tamil speech accuracy, and little gain over the existing Food Entry. |
| Weather or festival APIs | External data dependency. Owner-tagged day types (#4) capture the same signal more accurately for this location. |
| Blockchain or immutable ledger | `AuditLog` plus the append-only payments design already gives tamper evidence. |
| Automatic recipe or stock corrections without review | Would silently change business data and break trust. Corrections are always suggestions. |

---

## 8. Decisions needed from the owner

1. **Retail revenue bridge (optional).** Real profit and margin for the dine-in business needs counter sales. Option: a manual or CSV entry of the **daily Nellai sales total per meal**, stored in a new table and used only for analytics. This **conflicts with business rule §5** ("does not calculate retail revenue in this phase"), so it must be an explicit owner decision. Everything in this document works without it.
2. **Leftover fate tagging.** Adding an optional "what happened to the remaining quantity" tag (re-used / staff meal / discarded) would sharpen waste and shrinkage figures. It is a new optional field on a new table, not a change to `FoodEntry`.
3. **Cloud OCR or LLM opt-in.** Only if handwritten bills or a reworded brief turn out to matter after Phase 1–2.
