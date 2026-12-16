import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Calculator } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatCurrency, todayIsoDate } from '../lib/format';
import { useToast } from '../lib/toast';
import {
  PageHeader,
  StatusBadge,
} from '../components/UiPrimitives';

interface CashTableState {
  n500: string;
  n200: string;
  n100: string;
  n50: string;
  n20: string;
  n10: string;
  coins: string;
}

const EMPTY_CASH_TABLE: CashTableState = {
  n500: '',
  n200: '',
  n100: '',
  n50: '',
  n20: '',
  n10: '',
  coins: '',
};

const DENOMINATIONS: Array<{ key: keyof Omit<CashTableState, 'coins'>; value: number; label: string }> = [
  { key: 'n500', value: 500, label: '₹500' },
  { key: 'n200', value: 200, label: '₹200' },
  { key: 'n100', value: 100, label: '₹100' },
  { key: 'n50', value: 50, label: '₹50' },
  { key: 'n20', value: 20, label: '₹20' },
  { key: 'n10', value: 10, label: '₹10' },
];

interface DailyCalcRecord {
  date: string;
  previousBalance: number;
  expenses: number;
  cashAmount?: number;
  gpayAmount?: number;
  openingBalance?: number;
  todayBillAmount?: number;
  extraDifference?: number;
  cashTable?: CashTableState;
  todayTotal: number;
  todayRevenue: number;
  netChange: number;
  savedAt: string;
}

const CALC_STORAGE_KEY = 'sm_daily_revenue_calc_v1';

function loadCalcMap(): Record<string, DailyCalcRecord> {
  try {
    const raw = localStorage.getItem(CALC_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, DailyCalcRecord>) : {};
  } catch {
    return {};
  }
}

function blockNonNumericKey(e: React.KeyboardEvent<HTMLInputElement>) {
  if (['e', 'E', '+', '-'].includes(e.key)) e.preventDefault();
}

export function DailyClosingPage() {
  const { showToast } = useToast();
  const [date, setDate] = useState(todayIsoDate());

  const [calcHistory, setCalcHistory] = useState<Record<string, DailyCalcRecord>>(() => loadCalcMap());
  const [gpayInput, setGpayInput] = useState('');
  const [manualCashInput, setManualCashInput] = useState('');
  const [openingBalanceInput, setOpeningBalanceInput] = useState('');
  const [todayBillInput, setTodayBillInput] = useState('');
  const [cashTable, setCashTable] = useState<CashTableState>(EMPTY_CASH_TABLE);

  const expensesQuery = useQuery({
    queryKey: ['closing-expenses', date],
    queryFn: () =>
      apiRequest<{ grandTotal: string; totalExpensesCount: number }>(
        `/expenses/report?fromDate=${date}&toDate=${date}&scope=DAILY`,
      ),
  });

  const expensesAmount = Number(expensesQuery.data?.data.grandTotal ?? 0);

  useEffect(() => {
    const saved = calcHistory[date];
    if (saved) {
      setGpayInput(saved.gpayAmount ? String(saved.gpayAmount) : '');
      const hasSavedTable =
        saved.cashTable && Object.values(saved.cashTable).some((v) => v.trim() !== '' && Number(v) > 0);
      setManualCashInput(!hasSavedTable && saved.cashAmount ? String(saved.cashAmount) : '');
      const ob = saved.openingBalance ?? saved.previousBalance ?? 0;
      setOpeningBalanceInput(ob ? String(ob) : '');
      setTodayBillInput(saved.todayBillAmount ? String(saved.todayBillAmount) : '');
      setCashTable(saved.cashTable ? { ...EMPTY_CASH_TABLE, ...saved.cashTable } : EMPTY_CASH_TABLE);
      return;
    }
    setGpayInput('');
    setManualCashInput('');
    setOpeningBalanceInput('');
    setTodayBillInput('');
    setCashTable(EMPTY_CASH_TABLE);
  }, [date, calcHistory]);

  const hasCashTableInputs = Object.values(cashTable).some((v) => v.trim() !== '' && Number(v) > 0);
  const totalCashFromTable = useMemo(() => {
    const notesSum = DENOMINATIONS.reduce(
      (sum, d) => sum + Number(cashTable[d.key] || 0) * d.value,
      0,
    );
    return notesSum + Number(cashTable.coins || 0);
  }, [cashTable]);

  const gpayNum = Number(gpayInput || 0);
  const cashNum = hasCashTableInputs ? totalCashFromTable : Number(manualCashInput || 0);
  const openingBalanceNum = Number(openingBalanceInput || 0);
  const todayBillNum = Number(todayBillInput || 0);

  const totalGpayCashExpenses = gpayNum + cashNum + expensesAmount;
  const balanceAfterOpening = totalGpayCashExpenses - openingBalanceNum;
  const hasTodayBill = todayBillInput.trim() !== '';
  const extraDifference = hasTodayBill ? balanceAfterOpening - todayBillNum : 0;

  const todaySales = balanceAfterOpening;
  const todayProfit = balanceAfterOpening - expensesAmount;
  const hasAnyInput =
    gpayInput.trim() !== '' ||
    manualCashInput.trim() !== '' ||
    hasCashTableInputs ||
    openingBalanceInput.trim() !== '' ||
    todayBillInput.trim() !== '';

  const recentCalcs = useMemo(
    () =>
      Object.values(calcHistory)
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 7),
    [calcHistory],
  );

  const handleSaveCalculation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasAnyInput) return;
    const record: DailyCalcRecord = {
      date,
      previousBalance: openingBalanceNum,
      expenses: expensesAmount,
      cashAmount: cashNum,
      gpayAmount: gpayNum,
      openingBalance: openingBalanceNum,
      todayBillAmount: todayBillNum,
      extraDifference,
      cashTable,
      todayTotal: todaySales,
      todayRevenue: todaySales,
      netChange: todayProfit,
      savedAt: new Date().toISOString(),
    };
    const next = { ...calcHistory, [date]: record };
    setCalcHistory(next);
    try {
      localStorage.setItem(CALC_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
    showToast(`Saved calculation for ${date}`);
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageHeader
        title="Daily Closing"
        subtitle="Cash · GPay · Expenses · Cash in Table"
        actions={
          <input
            type="date"
            aria-label="Closing date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="input-field h-9 w-auto py-1 text-xs sm:text-sm"
          />
        }
      />

      <form onSubmit={handleSaveCalculation} className="card-surface space-y-3 rounded-2xl p-3.5 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-ember-primary/10 text-ember-primary">
              <Calculator className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-ember-text">Daily Closing Calculation</h2>
              <p className="text-[11px] text-ember-muted">
                GPay + Cash + Expenses · Opening Balance · Today Bill
              </p>
            </div>
          </div>
          {calcHistory[date] && <StatusBadge status="Saved" tone="green" />}
        </div>

        {/* Main Calculation Sheet */}
        <div className="space-y-2">
          {/* Expenses, GPay, Cash, Total */}
          <div className="overflow-hidden rounded-xl border border-ember-border bg-white divide-y divide-ember-border/60">
            <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium text-ember-text">Expenses</span>
                <Link
                  to="/expenses"
                  className="text-[11px] font-medium text-ember-primary hover:underline"
                >
                  View
                </Link>
              </div>
              <span className="num-cell text-sm font-bold text-ember-text sm:text-base">
                {expensesQuery.isError ? 'Unavailable' : formatCurrency(expensesAmount)}
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 px-3.5 py-2">
              <label htmlFor="calc-gpay" className="text-sm font-medium text-ember-text">
                GPay / UPI
              </label>
              <div className="relative w-36 sm:w-44">
                <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-ember-muted">
                  ₹
                </span>
                <input
                  id="calc-gpay"
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  value={gpayInput}
                  onKeyDown={blockNonNumericKey}
                  onChange={(e) => setGpayInput(e.target.value)}
                  className="num-cell w-full rounded-lg border border-ember-border bg-[#FAF7F2]/60 py-1.5 pl-6 pr-2.5 text-right text-sm font-semibold text-ember-text focus:border-ember-primary focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 px-3.5 py-2">
              <div>
                <label htmlFor="calc-cash" className="text-sm font-medium text-ember-text">
                  Cash
                </label>
                {hasCashTableInputs && (
                  <span className="ml-1.5 text-[10px] font-medium text-[#3F7658]">
                    (from table)
                  </span>
                )}
              </div>
              {hasCashTableInputs ? (
                <span className="num-cell text-sm font-bold text-ember-text sm:text-base">
                  {formatCurrency(totalCashFromTable)}
                </span>
              ) : (
                <div className="relative w-36 sm:w-44">
                  <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-ember-muted">
                    ₹
                  </span>
                  <input
                    id="calc-cash"
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={manualCashInput}
                    onKeyDown={blockNonNumericKey}
                    onChange={(e) => setManualCashInput(e.target.value)}
                    className="num-cell w-full rounded-lg border border-ember-border bg-[#FAF7F2]/60 py-1.5 pl-6 pr-2.5 text-right text-sm font-semibold text-ember-text focus:border-ember-primary focus:bg-white focus:outline-none"
                  />
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-3 bg-[#E9F2EC] px-3.5 py-2.5">
              <span className="text-sm font-bold text-ember-text">
                Total (GPay + Cash + Expenses)
              </span>
              <span className="num-cell text-sm font-bold text-[#1B4332] sm:text-base">
                {formatCurrency(totalGpayCashExpenses)}
              </span>
            </div>
          </div>

          {/* Opening Balance & Adjusted Balance */}
          <div className="overflow-hidden rounded-xl border border-ember-border bg-white divide-y divide-ember-border/60">
            <div className="flex items-center justify-between gap-3 px-3.5 py-2">
              <label htmlFor="calc-opening-balance" className="text-sm font-medium text-ember-text">
                Opening Balance
              </label>
              <div className="relative w-36 sm:w-44">
                <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-ember-muted">
                  ₹
                </span>
                <input
                  id="calc-opening-balance"
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  value={openingBalanceInput}
                  onKeyDown={blockNonNumericKey}
                  onChange={(e) => setOpeningBalanceInput(e.target.value)}
                  className="num-cell w-full rounded-lg border border-ember-border bg-[#FAF7F2]/60 py-1.5 pl-6 pr-2.5 text-right text-sm font-semibold text-ember-text focus:border-ember-primary focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 bg-[#E9F2EC] px-3.5 py-2.5">
              <span className="text-xs font-semibold text-ember-text sm:text-sm">
                Balance after opening balance adjustment
              </span>
              <span className="num-cell text-sm font-bold text-[#1B4332] sm:text-base">
                {formatCurrency(balanceAfterOpening)}
              </span>
            </div>
          </div>

          {/* Today Bill Amount & Extra / Difference */}
          <div className="overflow-hidden rounded-xl border border-ember-border bg-white divide-y divide-ember-border/60">
            <div className="flex items-center justify-between gap-3 px-3.5 py-2">
              <label htmlFor="calc-today-bill" className="text-sm font-medium text-ember-text">
                Today Bill Amount
              </label>
              <div className="relative w-36 sm:w-44">
                <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-semibold text-ember-muted">
                  ₹
                </span>
                <input
                  id="calc-today-bill"
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  value={todayBillInput}
                  onKeyDown={blockNonNumericKey}
                  onChange={(e) => setTodayBillInput(e.target.value)}
                  className="num-cell w-full rounded-lg border border-ember-border bg-[#FAF7F2]/60 py-1.5 pl-6 pr-2.5 text-right text-sm font-semibold text-ember-text focus:border-ember-primary focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 bg-[#E9F2EC] px-3.5 py-2.5">
              <span className="text-sm font-bold text-ember-text">Extra / Difference</span>
              <span
                className={`num-cell text-sm font-bold sm:text-base ${
                  !hasTodayBill
                    ? 'text-ember-muted'
                    : extraDifference >= 0
                      ? 'text-[#1B4332]'
                      : 'text-ember-error'
                }`}
              >
                {!hasTodayBill
                  ? '—'
                  : `${extraDifference < 0 ? '− ' : ''}${formatCurrency(Math.abs(extraDifference))}`}
              </span>
            </div>
          </div>
        </div>

        {/* Cash in Table */}
        <div className="overflow-hidden rounded-xl border border-ember-primary/40 bg-white">
          <div className="bg-ember-primary px-4 py-2 text-center text-sm font-bold text-white">
            Cash in Table
          </div>
          <div className="divide-y divide-ember-border/60">
            {DENOMINATIONS.map((d) => {
              const countStr = cashTable[d.key];
              const rowTotal = Number(countStr || 0) * d.value;
              return (
                <div
                  key={d.key}
                  className="grid grid-cols-[1fr_1fr] items-center divide-x divide-ember-border/60 text-sm"
                >
                  <div className="flex items-center justify-center gap-2 px-3 py-1.5">
                    <span className="w-12 text-right font-medium text-ember-text">{d.label} ×</span>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="0"
                      step="1"
                      aria-label={`${d.label} note count`}
                      placeholder="0"
                      value={countStr}
                      onKeyDown={blockNonNumericKey}
                      onChange={(e) =>
                        setCashTable((prev) => ({ ...prev, [d.key]: e.target.value }))
                      }
                      className="num-cell w-16 rounded-md border border-ember-border bg-[#FAF7F2]/70 px-2 py-1 text-center text-sm font-semibold text-ember-text focus:border-ember-primary focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div className="num-cell px-4 py-1.5 text-right font-semibold text-ember-text">
                    {formatCurrency(rowTotal)}
                  </div>
                </div>
              );
            })}

            {/* Coins row */}
            <div className="grid grid-cols-[1fr_1fr] items-center divide-x divide-ember-border/60 text-sm">
              <div className="flex items-center justify-center gap-2 px-3 py-1.5">
                <span className="w-12 text-right font-medium text-ember-text">Coins</span>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  aria-label="Coins amount"
                  placeholder="0"
                  value={cashTable.coins}
                  onKeyDown={blockNonNumericKey}
                  onChange={(e) =>
                    setCashTable((prev) => ({ ...prev, coins: e.target.value }))
                  }
                  className="num-cell w-16 rounded-md border border-ember-border bg-[#FAF7F2]/70 px-2 py-1 text-center text-sm font-semibold text-ember-text focus:border-ember-primary focus:bg-white focus:outline-none"
                />
              </div>
              <div className="num-cell px-4 py-1.5 text-right font-semibold text-ember-text">
                {formatCurrency(Number(cashTable.coins || 0))}
              </div>
            </div>

            {/* Total Cash */}
            <div className="grid grid-cols-[1fr_1fr] items-center divide-x divide-ember-border/60 bg-[#E9F2EC] text-sm font-bold text-[#1B4332]">
              <div className="px-4 py-2 text-center">Total Cash</div>
              <div className="num-cell px-4 py-2 text-right">
                {formatCurrency(totalCashFromTable)}
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <Link
            to="/reports"
            className="text-xs font-semibold text-ember-primary hover:underline"
          >
            View Reports →
          </Link>
          <button type="submit" disabled={!hasAnyInput} className="btn-primary px-5 py-2 text-sm">
            Save Calculation
          </button>
        </div>

        {recentCalcs.length > 0 && (
          <div className="border-t border-ember-border/60 pt-3">
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-ember-muted">
              Recent Saved Days
            </p>
            <div className="divide-y divide-ember-border/50 rounded-xl border border-ember-border/60 bg-white text-xs">
              {recentCalcs.map((rec) => (
                <button
                  key={rec.date}
                  type="button"
                  onClick={() => setDate(rec.date)}
                  className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-[#FAF7F2]"
                >
                  <span className="font-semibold text-ember-text">{rec.date}</span>
                  <span className="text-ember-muted">
                    Sales: {formatCurrency(rec.todayTotal)} · Exp: {formatCurrency(rec.expenses)}
                  </span>
                  <span
                    className={`num-cell font-bold ${
                      (rec.extraDifference ?? 0) >= 0 ? 'text-[#3F7658]' : 'text-ember-error'
                    }`}
                  >
                    {rec.extraDifference !== undefined
                      ? `Diff: ${formatCurrency(rec.extraDifference)}`
                      : `Profit: ${formatCurrency(rec.todayTotal - rec.expenses)}`}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </form>
    </div>
  );
}
