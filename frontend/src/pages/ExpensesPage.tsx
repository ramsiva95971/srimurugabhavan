import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Plus } from 'lucide-react';
import {
  apiRequest,
  getApiErrorMessage,
  getApiValidationDetails,
  newIdempotencyKey,
} from '../lib/api';
import { firstDayOfMonthIso, formatCurrency, formatDateDisplay, todayIsoDate } from '../lib/format';
import { useToast } from '../lib/toast';
import type { ExpenseCategory, ExpenseRecord, PaymentMethod } from '../lib/types';
import {
  EmptyState,
  ErrorState,
  LoadingState,
  Modal,
  PageHeader,
} from '../components/UiPrimitives';

const PAYMENT_METHODS: PaymentMethod[] = ['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'OTHER'];

function formatLocalIso(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Current Mon–Sun week clamped to the current calendar month.
 * E.g. for Thu 2026-12-03, Mon is 2026-11-30 (last month), so returns 2026-12-01 to 2026-12-06.
 */
function currentWeekInMonthIso(todayIso: string): { fromDate: string; toDate: string } {
  const d = new Date(`${todayIso}T00:00:00`);
  const daySinceMonday = (d.getDay() + 6) % 7;
  const monday = new Date(d);
  monday.setDate(d.getDate() - daySinceMonday);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);

  const monthStart = new Date(d.getFullYear(), d.getMonth(), 1);
  const monthEnd = new Date(d.getFullYear(), d.getMonth() + 1, 0);

  const from = monday < monthStart ? monthStart : monday;
  const to = sunday > monthEnd ? monthEnd : sunday;
  return { fromDate: formatLocalIso(from), toDate: formatLocalIso(to) };
}

export function ExpensesPage() {
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const today = todayIsoDate();
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const weekRange = currentWeekInMonthIso(today);
  const fromDate =
    period === 'daily'
      ? today
      : period === 'weekly'
        ? weekRange.fromDate
        : firstDayOfMonthIso();
  const toDate = period === 'weekly' ? weekRange.toDate : today;

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [showMoreDetails, setShowMoreDetails] = useState(false);

  // Add expense form
  const [categoryId, setCategoryId] = useState('');
  const [expenseDate, setExpenseDate] = useState(todayIsoDate());
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH');
  const [paidTo, setPaidTo] = useState('');
  const [description, setDescription] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const categoriesQuery = useQuery({
    queryKey: ['expense-categories'],
    queryFn: () => apiRequest<ExpenseCategory[]>('/expenses/categories'),
  });

  const expensesQuery = useQuery({
    queryKey: ['expenses', fromDate, toDate],
    queryFn: () => {
      const params = new URLSearchParams({ fromDate, toDate, limit: '100' });
      return apiRequest<ExpenseRecord[]>(
        `/expenses?${params.toString()}`,
      );
    },
  });

  const reportQuery = useQuery({
    queryKey: ['expenses-report', fromDate, toDate],
    queryFn: () => {
      const params = new URLSearchParams({ fromDate, toDate });
      return apiRequest<{
        grandTotal: string;
        totalExpensesCount: number;
      }>(`/expenses/report?${params.toString()}`);
    },
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest<ExpenseRecord>('/expenses', {
        method: 'POST',
        idempotencyKey: newIdempotencyKey(),
        body: JSON.stringify({
          categoryId: categoryId || activeCategories[0]?.id,
          expenseDate,
          amount,
          paymentMethod,
          paidTo: paidTo || null,
          description,
        }),
      }),
    onSuccess: () => {
      showToast('Expense recorded');
      setAddModalOpen(false);
      setAmount('');
      setDescription('');
      setPaidTo('');
      setFieldErrors({});
      void queryClient.invalidateQueries({ queryKey: ['expenses'] });
      void queryClient.invalidateQueries({ queryKey: ['expenses-report'] });
    },
    onError: (err) => {
      const { fieldErrors: mapped } = getApiValidationDetails(err);
      if (Object.keys(mapped).length > 0) {
        setFieldErrors(mapped);
      }
      showToast(getApiErrorMessage(err, 'Failed to save expense'), 'error');
    },
  });

  const activeCategories = (categoriesQuery.data?.data ?? []).filter((c) => c.isActive);
  const expenses = expensesQuery.data?.data ?? [];

  return (
    <div>
      <PageHeader
        title="Expenses"
        subtitle="செலவுகள் · Track daily spending"
        actions={
          <button
            type="button"
            onClick={() => {
              setExpenseDate(todayIsoDate());
              setAddModalOpen(true);
            }}
            className="btn-primary"
          >
            <Plus className="h-4 w-4" />
            <span>Add (செலவு சேர்)</span>
          </button>
        }
      />

      <Modal
        open={addModalOpen}
        title="Add Expense"
        onClose={() => {
          setAddModalOpen(false);
          setFieldErrors({});
        }}
      >
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            const nextErrors: Record<string, string> = {};
            if (!amount.trim() || !/^\d+(\.\d{1,2})?$/.test(amount.trim()) || Number(amount) <= 0) {
              nextErrors.amount = 'Amount must be a positive number with up to 2 decimal places';
            }
            if (!(categoryId || activeCategories[0]?.id)) {
              nextErrors.categoryId = 'Please select an expense category';
            }
            if (!description.trim()) {
              nextErrors.description = 'Description is required';
            }
            if (Object.keys(nextErrors).length > 0) {
              setFieldErrors(nextErrors);
              showToast(Object.values(nextErrors)[0], 'error');
              return;
            }
            setFieldErrors({});
            createMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="exp-amount" className="mb-1 block text-xs font-semibold text-ember-muted">
                Amount (₹) *
              </label>
              <input
                id="exp-amount"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                placeholder="0.00"
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  if (fieldErrors.amount) setFieldErrors((p) => ({ ...p, amount: '' }));
                }}
                className="input-field"
                required
              />
              {fieldErrors.amount && (
                <p role="alert" className="mt-1 text-xs font-medium text-ember-primary">
                  {fieldErrors.amount}
                </p>
              )}
            </div>
            <div>
              <label htmlFor="exp-category" className="mb-1 block text-xs font-semibold text-ember-muted">
                Category *
              </label>
              <select
                id="exp-category"
                value={categoryId || activeCategories[0]?.id || ''}
                onChange={(e) => {
                  setCategoryId(e.target.value);
                  if (fieldErrors.categoryId) setFieldErrors((p) => ({ ...p, categoryId: '' }));
                }}
                className="input-field"
                required
              >
                {activeCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              {fieldErrors.categoryId && (
                <p role="alert" className="mt-1 text-xs font-medium text-ember-primary">
                  {fieldErrors.categoryId}
                </p>
              )}
            </div>
          </div>

          <div>
            <label htmlFor="exp-description" className="mb-1 block text-xs font-semibold text-ember-muted">
              Description *
            </label>
            <input
              id="exp-description"
              type="text"
              placeholder="e.g., Vegetables, Gas cylinder"
              value={description}
              onChange={(e) => {
                setDescription(e.target.value);
                if (fieldErrors.description) setFieldErrors((p) => ({ ...p, description: '' }));
              }}
              className="input-field"
              required
            />
            {fieldErrors.description && (
              <p role="alert" className="mt-1 text-xs font-medium text-ember-primary">
                {fieldErrors.description}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowMoreDetails((v) => !v)}
            className="text-xs font-semibold text-ember-primary hover:underline"
          >
            {showMoreDetails ? 'Hide More Details' : '+ More Details (Date, Payment Method, Paid To)'}
          </button>

          {showMoreDetails && (
            <div className="grid gap-3 rounded-lg border border-ember-border/80 bg-ember-bg p-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-ember-muted">Date</label>
                <input
                  type="date"
                  value={expenseDate}
                  onChange={(e) => setExpenseDate(e.target.value)}
                  className="input-field"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-ember-muted">Method</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                  className="input-field"
                >
                  {PAYMENT_METHODS.map((pm) => (
                    <option key={pm} value={pm}>
                      {pm}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-ember-muted">Paid To</label>
                <input
                  type="text"
                  placeholder="Optional"
                  value={paidTo}
                  onChange={(e) => setPaidTo(e.target.value)}
                  className="input-field"
                />
              </div>
            </div>
          )}

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={() => setAddModalOpen(false)} className="btn-secondary">
              Cancel
            </button>
            <button
              type="submit"
              disabled={createMutation.isPending || activeCategories.length === 0}
              className="btn-primary"
            >
              {createMutation.isPending ? 'Saving...' : 'Save Expense'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Daily / Weekly / Monthly Switcher */}
      <div className="mb-4 grid grid-cols-3 gap-1 rounded-xl border border-ember-border bg-[#FAF7F2] p-1 shadow-xs sm:max-w-sm">
        {(
          [
            { id: 'daily', label: 'Daily (தினசரி)' },
            { id: 'weekly', label: 'Weekly (வாரம்)' },
            { id: 'monthly', label: 'Monthly (மாதம்)' },
          ] as const
        ).map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setPeriod(p.id)}
            className={`min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              period === p.id
                ? 'bg-ember-card text-ember-primary shadow-sm'
                : 'text-ember-muted hover:text-ember-text'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Compact Summary Strip */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-ember-border/60 pb-3 text-sm">
        <span className="text-ember-muted">
          {reportQuery.data?.data.totalExpensesCount ?? 0} entries ({fromDate} to {toDate})
        </span>
        <span className="num-cell font-semibold text-ember-text">
          Total: {formatCurrency(reportQuery.data?.data.grandTotal)}
        </span>
      </div>

      {expensesQuery.isLoading && <LoadingState />}
      {expensesQuery.isError && (
        <ErrorState
          message="Failed to load expenses"
          onRetry={() => void expensesQuery.refetch()}
        />
      )}
      {expensesQuery.isSuccess && expenses.length === 0 && (
        <EmptyState title="No expenses found" description="Try adjusting the date range or add a new expense above." />
      )}

      {expenses.length > 0 && (
        <>
          {/* Mobile Card List */}
          <div className="space-y-2.5 md:hidden">
            {expenses.map((exp) => (
              <div key={exp.id} className="card-surface p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-ember-text">{exp.description}</p>
                    <p className="mt-0.5 text-xs text-ember-muted">
                      {exp.category.name} · {formatDateDisplay(exp.expenseDate)}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="num-cell font-semibold text-ember-text">
                      {formatCurrency(exp.amount)}
                    </p>
                    <p className="mt-0.5 text-[11px] font-medium text-ember-muted">
                      {exp.paymentMethod}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="card-surface hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead className="table-header">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ember-border/60">
                {expenses.map((exp) => (
                  <tr key={exp.id} className="table-row">
                    <td className="px-4 py-3">{formatDateDisplay(exp.expenseDate)}</td>
                    <td className="px-4 py-3 font-medium">{exp.category.name}</td>
                    <td className="px-4 py-3">{exp.description}</td>
                    <td className="px-4 py-3">{exp.paymentMethod}</td>
                    <td className="num-cell px-4 py-3 text-right font-bold">
                      {formatCurrency(exp.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
