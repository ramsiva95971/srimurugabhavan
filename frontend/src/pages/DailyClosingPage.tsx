import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Calculator, Lock, LockOpen } from 'lucide-react';
import { apiRequest, ApiClientError, getApiErrorMessage } from '../lib/api';
import { formatCurrency, formatQty, todayIsoDate } from '../lib/format';
import { useToast } from '../lib/toast';
import type { MealSession } from '../lib/types';
import {
  ConfirmDialog,
  ErrorState,
  LoadingState,
  Modal,
  PageHeader,
  StatCard,
  StatusBadge,
} from '../components/UiPrimitives';

interface DailyCalcRecord {
  date: string;
  previousBalance: number;
  expenses: number;
  cashAmount?: number;
  gpayAmount?: number;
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

function prevIsoDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() - 1);
  const offsetMs = d.getTimezoneOffset() * 60_000;
  return new Date(d.getTime() - offsetMs).toISOString().slice(0, 10);
}

export function DailyClosingPage() {
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const [date, setDate] = useState(todayIsoDate());
  const [stockShortageMsg, setStockShortageMsg] = useState<string | null>(null);
  const [sessionToClose, setSessionToClose] = useState<MealSession | null>(null);
  const [sessionToReopen, setSessionToReopen] = useState<MealSession | null>(null);
  const [reopenReason, setReopenReason] = useState('');

  const [calcHistory, setCalcHistory] = useState<Record<string, DailyCalcRecord>>(() => loadCalcMap());
  const [prevBalanceInput, setPrevBalanceInput] = useState('');
  const [cashInput, setCashInput] = useState('');
  const [gpayInput, setGpayInput] = useState('');

  /** Closing/reopening changes entries, stock and reports shown on other pages too. */
  const invalidateAfterSessionChange = () => {
    for (const key of [
      'closing-sessions',
      'closing-daily-food',
      'meal-sessions-by-date',
      'meal-session-detail',
    ]) {
      void queryClient.invalidateQueries({ queryKey: [key] });
    }
  };

  const sessionsQuery = useQuery({
    queryKey: ['closing-sessions', date],
    queryFn: () => apiRequest<MealSession[]>(`/meal-sessions/by-date/${date}`),
  });

  const dailyFoodQuery = useQuery({
    queryKey: ['closing-daily-food', date],
    queryFn: () =>
      apiRequest<{
        dailyTotalsByUnit: Array<{ unitLabel: string; soldQty: string; wastageQty: string }>;
      }>(`/reports/food/daily?date=${date}`),
  });

  const expensesQuery = useQuery({
    queryKey: ['closing-expenses', date],
    queryFn: () =>
      apiRequest<{ grandTotal: string; totalExpensesCount: number }>(
        `/expenses/report?fromDate=${date}&toDate=${date}`,
      ),
  });

  const closeMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/meal-sessions/${id}/close`, {
        method: 'POST',
        body: JSON.stringify({ notes: 'Closed via Daily Closing' }),
      }),
    onSuccess: () => {
      setStockShortageMsg(null);
      setSessionToClose(null);
      showToast('Meal session closed');
      invalidateAfterSessionChange();
    },
    onError: (err) => {
      setSessionToClose(null);
      if (err instanceof ApiClientError && err.code === 'INSUFFICIENT_STOCK') {
        setStockShortageMsg(err.message);
      }
      showToast(getApiErrorMessage(err, 'Failed to close session'), 'error');
    },
  });

  const reopenMutation = useMutation({
    mutationFn: (params: { id: string; reason: string }) =>
      apiRequest(`/meal-sessions/${params.id}/reopen`, {
        method: 'POST',
        body: JSON.stringify({ reason: params.reason }),
      }),
    onSuccess: () => {
      setSessionToReopen(null);
      setReopenReason('');
      showToast('Session reopened. Recipe stock deductions were reversed.');
      invalidateAfterSessionChange();
    },
    onError: (err) => {
      showToast(getApiErrorMessage(err, 'Failed to reopen session'), 'error');
    },
  });

  const sessions = sessionsQuery.data?.data ?? [];
  const expensesAmount = Number(expensesQuery.data?.data.grandTotal ?? 0);

  useEffect(() => {
    const saved = calcHistory[date];
    if (saved) {
      setPrevBalanceInput(String(saved.previousBalance));
      if (saved.cashAmount !== undefined || saved.gpayAmount !== undefined) {
        setCashInput(saved.cashAmount ? String(saved.cashAmount) : '');
        setGpayInput(saved.gpayAmount ? String(saved.gpayAmount) : '');
      } else {
        setCashInput(saved.todayTotal ? String(saved.todayTotal) : '');
        setGpayInput('');
      }
      return;
    }
    const yesterdaySaved = calcHistory[prevIsoDate(date)];
    setPrevBalanceInput(yesterdaySaved ? String(yesterdaySaved.todayTotal) : '');
    setCashInput('');
    setGpayInput('');
  }, [date, calcHistory]);

  const prevBalNum = Number(prevBalanceInput || 0);
  const cashNum = Number(cashInput || 0);
  const gpayNum = Number(gpayInput || 0);
  const todaySales = cashNum + gpayNum;
  const hasCalcInputs = cashInput.trim() !== '' || gpayInput.trim() !== '';
  const todayProfit = todaySales - expensesAmount;

  const recentCalcs = useMemo(
    () =>
      Object.values(calcHistory)
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 7),
    [calcHistory],
  );

  const handleSaveCalculation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasCalcInputs) return;
    const record: DailyCalcRecord = {
      date,
      previousBalance: prevBalNum,
      expenses: expensesAmount,
      cashAmount: cashNum,
      gpayAmount: gpayNum,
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
    <div className="mx-auto max-w-3xl space-y-4 sm:space-y-5">
      <PageHeader
        title="Daily Closing"
        subtitle="தினசரி கணக்கு & மூடல் · Lock sessions & calculate revenue"
        actions={
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="input-field h-9 w-auto py-1 text-xs sm:text-sm"
          />
        }
      />

      {sessionsQuery.isLoading && <LoadingState />}
      {sessionsQuery.isError && (
        <ErrorState
          message="Could not load meal sessions for this date"
          onRetry={() => void sessionsQuery.refetch()}
        />
      )}

      {stockShortageMsg && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ember-accent bg-ember-primary/10 p-4 text-sm text-ember-primary"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <p className="font-bold">Cannot close session — Insufficient Ingredient Stock</p>
              <p className="mt-0.5">{stockShortageMsg}</p>
            </div>
          </div>
          <Link to="/stock" className="btn-sm-primary">
            Go to Stock &amp; Inventory
          </Link>
        </div>
      )}

      {/* Daily Hotel Revenue Calculation */}
      <form onSubmit={handleSaveCalculation} className="card-surface space-y-3 rounded-2xl p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-ember-primary/10 text-ember-primary">
              <Calculator className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-ember-text sm:text-base">
                Daily Revenue Calculation (தினசரி விற்பனை &amp; லாப கணக்கு)
              </h2>
              <p className="text-[11px] text-ember-muted">
                Cash + GPay = Today Hotel Total · Total Sales − Expenses = Today Profit
              </p>
            </div>
          </div>
          {calcHistory[date] && (
            <StatusBadge status="Saved" tone="green" />
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="calc-prev-balance" className="block text-xs font-semibold text-ember-text">
              Previous Balance (நேற்றைய இருப்பு) (₹)
            </label>
            <input
              id="calc-prev-balance"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              placeholder="e.g. 40000"
              value={prevBalanceInput}
              onKeyDown={(e) => {
                if (['e', 'E', '+', '-'].includes(e.key)) e.preventDefault();
              }}
              onChange={(e) => setPrevBalanceInput(e.target.value)}
              className="input-field mt-1 w-full"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ember-text">
              Expenses (செலவு) on {date}
            </label>
            <div className="mt-1 flex h-10 items-center justify-between rounded-xl border border-ember-border bg-[#FAF7F2] px-3 text-sm font-semibold text-ember-error">
              <span>− {formatCurrency(expensesAmount)}</span>
              <Link to="/expenses" className="text-[11px] font-medium text-ember-primary hover:underline">
                View
              </Link>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-ember-border/80 bg-[#FAF7F2]/60 p-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-ember-text">
              Today Hotel Total (இன்றைய மொத்தம்)
            </span>
            <span className="num-cell text-xs font-bold text-ember-primary">
              {hasCalcInputs ? formatCurrency(todaySales) : '₹0.00'}
            </span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="calc-cash" className="block text-xs font-semibold text-ember-text">
                Cash (ரொக்கம்) (₹)
              </label>
              <input
                id="calc-cash"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                placeholder="e.g. 35000"
                value={cashInput}
                onKeyDown={(e) => {
                  if (['e', 'E', '+', '-'].includes(e.key)) e.preventDefault();
                }}
                onChange={(e) => setCashInput(e.target.value)}
                className="input-field mt-1 w-full bg-white"
              />
            </div>
            <div>
              <label htmlFor="calc-gpay" className="block text-xs font-semibold text-ember-text">
                GPay / UPI (ஜிபே) (₹)
              </label>
              <input
                id="calc-gpay"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                placeholder="e.g. 23000"
                value={gpayInput}
                onKeyDown={(e) => {
                  if (['e', 'E', '+', '-'].includes(e.key)) e.preventDefault();
                }}
                onChange={(e) => setGpayInput(e.target.value)}
                className="input-field mt-1 w-full bg-white"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 divide-x divide-ember-border/60 overflow-hidden rounded-xl border border-ember-border/80 bg-[#FAF7F2] text-center">
          <div className="px-1.5 py-2">
            <p className="text-[10px] font-medium leading-tight text-ember-muted sm:text-[11px]">
              Total Sales
              <span className="block text-[9px] sm:text-[10px]">மொத்த விற்பனை</span>
            </p>
            <p className="num-cell mt-0.5 text-xs font-bold text-ember-primary sm:text-sm">
              {hasCalcInputs ? formatCurrency(todaySales) : '—'}
            </p>
          </div>
          <div className="px-1.5 py-2">
            <p className="text-[10px] font-medium leading-tight text-ember-muted sm:text-[11px]">
              Expenses
              <span className="block text-[9px] sm:text-[10px]">செலவு</span>
            </p>
            <p className="num-cell mt-0.5 text-xs font-bold text-ember-error sm:text-sm">
              − {formatCurrency(expensesAmount)}
            </p>
          </div>
          <div className="px-1.5 py-2">
            <p className="text-[10px] font-medium leading-tight text-ember-muted sm:text-[11px]">
              Today Profit
              <span className="block text-[9px] sm:text-[10px]">இன்றைய லாபம்</span>
            </p>
            <p
              className={`num-cell mt-0.5 text-xs font-bold sm:text-sm ${
                !hasCalcInputs
                  ? 'text-ember-muted'
                  : todayProfit >= 0
                    ? 'text-[#3F7658]'
                    : 'text-ember-error'
              }`}
            >
              {hasCalcInputs
                ? `${todayProfit < 0 ? '−' : ''}${formatCurrency(Math.abs(todayProfit))}`
                : '—'}
            </p>
          </div>
        </div>

        <div className="flex justify-end">
          <button type="submit" disabled={!hasCalcInputs} className="btn-primary px-3.5 py-1.5 text-xs">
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
                  className="flex w-full items-center justify-between px-3 py-2 text-left hover:bg-[#FAF7F2]"
                >
                  <span className="font-semibold text-ember-text">{rec.date}</span>
                  <span className="text-ember-muted">
                    Sales: {formatCurrency(rec.todayTotal)} · Exp: {formatCurrency(rec.expenses)}
                  </span>
                  <span
                    className={`num-cell font-bold ${
                      rec.todayTotal - rec.expenses >= 0 ? 'text-[#3F7658]' : 'text-ember-error'
                    }`}
                  >
                    Profit: {formatCurrency(rec.todayTotal - rec.expenses)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </form>

      <div className="grid gap-4 sm:grid-cols-2">
        <StatCard
          label={`Expenses on ${date}`}
          value={
            expensesQuery.isError
              ? 'Unavailable'
              : formatCurrency(expensesQuery.data?.data.grandTotal)
          }
          hint={
            expensesQuery.isError
              ? 'Could not load expenses'
              : `${expensesQuery.data?.data.totalExpensesCount ?? 0} expense entries`
          }
          accent="amber"
        />
        <StatCard
          label="Meal Sessions Recorded"
          value={`${sessions.filter((s) => s.status === 'CLOSED').length} / ${sessions.length} Closed`}
          hint="All active sessions should be closed at end of day"
          accent="emerald"
        />
      </div>

      <div className="card-surface p-4 sm:p-5">
        <h2 className="mb-4 text-base font-semibold">Meal Session Closing Checklist</h2>
        {sessionsQuery.isError ? (
          <p className="text-sm text-ember-muted">Session list unavailable.</p>
        ) : sessionsQuery.isLoading ? null : sessions.length === 0 ? (
          <p className="text-sm text-ember-muted">No meal sessions created for {date}.</p>
        ) : (
          <div className="space-y-3">
            {sessions.map((s) => (
              <div
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-ember-border px-4 py-3"
              >
                <div>
                  <p className="font-semibold text-ember-text">
                    {s.mealType.name} ({s.mealType.tamilName})
                  </p>
                  <p className="text-xs text-ember-muted">
                    {s.entries?.length ?? 0} food items recorded
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <StatusBadge
                    status={s.status}
                    tone={s.status === 'CLOSED' ? 'green' : 'amber'}
                  />
                  {s.status === 'DRAFT' && (
                    <button
                      type="button"
                      disabled={closeMutation.isPending}
                      onClick={() => setSessionToClose(s)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-ember-primary px-3 py-1.5 text-xs font-semibold text-white hover:bg-ember-primary-hover"
                    >
                      <Lock className="h-3.5 w-3.5" />
                      <span>Close Session</span>
                    </button>
                  )}
                  {s.status === 'CLOSED' && (
                    <button
                      type="button"
                      disabled={reopenMutation.isPending}
                      onClick={() => {
                        setReopenReason('');
                        setSessionToReopen(s);
                      }}
                      className="btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
                    >
                      <LockOpen className="h-3.5 w-3.5" />
                      <span>Reopen</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {(dailyFoodQuery.data?.data.dailyTotalsByUnit.length ?? 0) > 0 && (
        <div className="rounded-xl border border-ember-border bg-white p-5">
          <h2 className="mb-3 text-base font-bold">Food Sold Totals by Unit ({date})</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            {dailyFoodQuery.data?.data.dailyTotalsByUnit.map((u) => (
              <div key={u.unitLabel} className="rounded-lg border border-ember-border p-3">
                <p className="text-xs font-bold uppercase text-ember-muted">{u.unitLabel}</p>
                <p className="mt-1 text-lg font-bold">Sold: {formatQty(u.soldQty)}</p>
                <p className="text-xs text-ember-error">Wastage: {formatQty(u.wastageQty)}</p>
              </div>
            ))}
          </div>
        </div>
      )}
      <ConfirmDialog
        open={sessionToClose !== null}
        title={`Close ${sessionToClose?.mealType.name ?? ''} session?`}
        message={`This locks ${sessionToClose?.entries?.length ?? 0} food entries for ${date} and deducts recipe ingredients from stock. You can reopen it later with a reason.`}
        confirmLabel="Close Session"
        loading={closeMutation.isPending}
        onConfirm={() => sessionToClose && closeMutation.mutate(sessionToClose.id)}
        onCancel={() => setSessionToClose(null)}
      />

      <Modal
        open={sessionToReopen !== null}
        title={`Reopen ${sessionToReopen?.mealType.name ?? ''} session`}
        onClose={() => {
          if (!reopenMutation.isPending) setSessionToReopen(null);
        }}
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const reason = reopenReason.trim();
            if (sessionToReopen && reason.length >= 3) {
              reopenMutation.mutate({ id: sessionToReopen.id, reason });
            }
          }}
        >
          <p className="text-sm text-ember-muted">
            Reopening unlocks the entries and puts back the ingredients deducted when it was
            closed. The reason is saved in the audit log.
          </p>
          <div>
            <label
              htmlFor="reopen-reason"
              className="block text-xs font-bold uppercase tracking-wide text-ember-muted"
            >
              Reason <span className="text-ember-primary">*</span>
            </label>
            <textarea
              id="reopen-reason"
              required
              maxLength={500}
              rows={3}
              value={reopenReason}
              onChange={(e) => setReopenReason(e.target.value)}
              placeholder="e.g. Wrong remaining quantity entered for Idli"
              className="input-field mt-1"
            />
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
            <button
              type="button"
              disabled={reopenMutation.isPending}
              onClick={() => setSessionToReopen(null)}
              className="btn-secondary"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={reopenMutation.isPending || reopenReason.trim().length < 3}
              className="btn-primary"
            >
              {reopenMutation.isPending ? 'Reopening…' : 'Reopen Session'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
