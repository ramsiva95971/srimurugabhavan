import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { apiRequest, getApiErrorMessage, newIdempotencyKey } from '../lib/api';
import { formatCurrency, formatDateDisplay, todayIsoDate } from '../lib/format';
import { useToast } from '../lib/toast';
import type { PaymentMethod, SalaryRecord, StaffAdvance, StaffMember } from '../lib/types';
import { LoadingState, Modal, PageHeader, StatusBadge } from '../components/UiPrimitives';

const PAYMENT_METHODS: PaymentMethod[] = ['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'OTHER'];

export function PayrollPage() {
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const now = new Date();
  const [payrollTab, setPayrollTab] = useState<'salaries' | 'advances'>('salaries');
  const [salaryYear, setSalaryYear] = useState(now.getFullYear());
  const [salaryMonth, setSalaryMonth] = useState(now.getMonth() + 1);

  const [advModalOpen, setAdvModalOpen] = useState(false);
  const [advStaffId, setAdvStaffId] = useState('');
  const [advAmount, setAdvAmount] = useState('');
  const [advDate, setAdvDate] = useState(todayIsoDate());
  const [advMethod, setAdvMethod] = useState<PaymentMethod>('CASH');

  const [genModalOpen, setGenModalOpen] = useState(false);
  const [genStaffId, setGenStaffId] = useState('');

  const [paySalary, setPaySalary] = useState<SalaryRecord | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(todayIsoDate());
  const [payMethod, setPayMethod] = useState<PaymentMethod>('CASH');

  const [allocSalary, setAllocSalary] = useState<SalaryRecord | null>(null);
  const [allocAdvanceId, setAllocAdvanceId] = useState('');
  const [allocAmount, setAllocAmount] = useState('');

  const [deductSalary, setDeductSalary] = useState<SalaryRecord | null>(null);
  const [deductAmount, setDeductAmount] = useState('');
  const [deductReason, setDeductReason] = useState('');
  const [deductDate, setDeductDate] = useState(todayIsoDate());

  const [detailSalaryId, setDetailSalaryId] = useState<string | null>(null);

  const staffQuery = useQuery({
    queryKey: ['payroll-staff'],
    queryFn: () => apiRequest<StaffMember[]>('/staff?isActive=true&limit=100'),
  });

  const salariesQuery = useQuery({
    queryKey: ['payroll-salaries', salaryYear, salaryMonth],
    queryFn: () =>
      apiRequest<SalaryRecord[]>(
        `/payroll/salaries?salaryYear=${salaryYear}&salaryMonth=${salaryMonth}&limit=100`,
      ),
  });

  const advancesQuery = useQuery({
    queryKey: ['payroll-advances'],
    queryFn: () => apiRequest<StaffAdvance[]>('/payroll/advances?limit=100'),
  });

  const pendingQuery = useQuery({
    queryKey: ['payroll-pending'],
    queryFn: () =>
      apiRequest<{ count: number; totalOutstanding: string }>('/payroll/pending'),
  });

  const createAdvanceMutation = useMutation({
    mutationFn: () =>
      apiRequest('/payroll/advances', {
        method: 'POST',
        idempotencyKey: newIdempotencyKey(),
        body: JSON.stringify({
          staffId: advStaffId || staff[0]?.id,
          amount: advAmount,
          advanceDate: advDate,
          paymentMethod: advMethod,
        }),
      }),
    onSuccess: () => {
      showToast('Advance issued');
      setAdvModalOpen(false);
      setAdvAmount('');
      void queryClient.invalidateQueries({ queryKey: ['payroll-advances'] });
    },
    onError: (err) => {
      showToast(getApiErrorMessage(err, 'Failed to issue advance'), 'error');
    },
  });

  const generateSalaryMutation = useMutation({
    mutationFn: () =>
      apiRequest('/payroll/salaries', {
        method: 'POST',
        idempotencyKey: newIdempotencyKey(),
        body: JSON.stringify({
          staffId: genStaffId || staff[0]?.id,
          salaryYear,
          salaryMonth,
        }),
      }),
    onSuccess: () => {
      showToast('Monthly salary record generated');
      setGenModalOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['payroll-salaries'] });
      void queryClient.invalidateQueries({ queryKey: ['payroll-pending'] });
    },
    onError: (err) => {
      showToast(getApiErrorMessage(err, 'Failed to generate salary'), 'error');
    },
  });

  const payMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/payroll/salaries/${paySalary!.id}/payments`, {
        method: 'POST',
        idempotencyKey: newIdempotencyKey(),
        body: JSON.stringify({
          amount: payAmount,
          paymentDate: payDate,
          paymentMethod: payMethod,
        }),
      }),
    onSuccess: () => {
      showToast('Salary payment recorded');
      setPaySalary(null);
      setPayAmount('');
      void queryClient.invalidateQueries({ queryKey: ['payroll-salaries'] });
      void queryClient.invalidateQueries({ queryKey: ['payroll-pending'] });
    },
    onError: (err) => {
      showToast(getApiErrorMessage(err, 'Payment failed'), 'error');
    },
  });

  const allocateMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/payroll/salaries/${allocSalary!.id}/allocate-advance`, {
        method: 'POST',
        idempotencyKey: newIdempotencyKey(),
        body: JSON.stringify({
          staffAdvanceId: allocAdvanceId,
          allocatedAmount: allocAmount,
        }),
      }),
    onSuccess: () => {
      showToast('Advance deducted from salary');
      setAllocSalary(null);
      setAllocAmount('');
      void queryClient.invalidateQueries({ queryKey: ['payroll-salaries'] });
      void queryClient.invalidateQueries({ queryKey: ['payroll-advances'] });
      void queryClient.invalidateQueries({ queryKey: ['payroll-pending'] });
    },
    onError: (err) => {
      showToast(getApiErrorMessage(err, 'Allocation failed'), 'error');
    },
  });

  const deductMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/payroll/salaries/${deductSalary!.id}/deductions`, {
        method: 'POST',
        idempotencyKey: newIdempotencyKey(),
        body: JSON.stringify({
          amount: deductAmount,
          reason: deductReason.trim(),
          deductionDate: deductDate,
        }),
      }),
    onSuccess: () => {
      showToast('Salary deduction recorded');
      setDeductSalary(null);
      setDeductAmount('');
      setDeductReason('');
      void queryClient.invalidateQueries({ queryKey: ['payroll-salaries'] });
      void queryClient.invalidateQueries({ queryKey: ['payroll-pending'] });
      void queryClient.invalidateQueries({ queryKey: ['payroll-salary-detail'] });
    },
    onError: (err) => {
      showToast(getApiErrorMessage(err, 'Deduction failed'), 'error');
    },
  });

  const detailQuery = useQuery({
    queryKey: ['payroll-salary-detail', detailSalaryId],
    queryFn: () => apiRequest<SalaryRecord>(`/payroll/salaries/${detailSalaryId}`),
    enabled: Boolean(detailSalaryId),
  });

  const staff = staffQuery.data?.data ?? [];
  const salaries = salariesQuery.data?.data ?? [];
  const advances = advancesQuery.data?.data ?? [];

  const openAdvancesForStaff = allocSalary
    ? advances.filter((a) => a.staffId === allocSalary.staffId && a.status !== 'RECOVERED')
    : [];

  return (
    <div className="mx-auto max-w-4xl space-y-4 sm:space-y-5">
      <PageHeader
        title="Payroll"
        subtitle="Generate monthly salaries, deduct advances, and record payouts"
        actions={
          payrollTab === 'salaries' ? (
            <button type="button" onClick={() => setGenModalOpen(true)} className="btn-primary">
              <Plus className="h-4 w-4" />
              <span>Generate Salary</span>
            </button>
          ) : (
            <button type="button" onClick={() => setAdvModalOpen(true)} className="btn-primary">
              <Plus className="h-4 w-4" />
              <span>Issue Advance</span>
            </button>
          )
        }
      />

      {/* Pending Summary Card + Tab Switcher */}
      <div className="space-y-3">
        <div className="card-surface grid grid-cols-2 divide-x divide-ember-border/60 overflow-hidden rounded-2xl text-center">
          <div className="bg-[#FAF7F2] p-3">
            <p className="text-[11px] font-medium text-ember-muted">Unpaid / Partial</p>
            <p className="num-cell mt-0.5 text-lg font-semibold text-ember-text">
              {pendingQuery.data?.data.count ?? 0}
            </p>
          </div>
          <div className="bg-[#D49A53]/10 p-3">
            <p className="text-[11px] font-medium text-ember-muted">Pending Balance</p>
            <p className="num-cell mt-0.5 text-lg font-semibold text-ember-primary">
              {formatCurrency(pendingQuery.data?.data.totalOutstanding)}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1 rounded-xl border border-ember-border bg-[#FAF7F2] p-1 shadow-xs">
          <button
            type="button"
            onClick={() => setPayrollTab('salaries')}
            className={`min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              payrollTab === 'salaries'
                ? 'bg-ember-card text-ember-primary shadow-sm'
                : 'text-ember-muted hover:text-ember-text'
            }`}
          >
            Monthly Salaries
          </button>
          <button
            type="button"
            onClick={() => setPayrollTab('advances')}
            className={`min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
              payrollTab === 'advances'
                ? 'bg-ember-card text-ember-primary shadow-sm'
                : 'text-ember-muted hover:text-ember-text'
            }`}
          >
            Advances ({advances.length})
          </button>
        </div>

        {payrollTab === 'salaries' && (
          <div className="flex flex-wrap items-center gap-3">
            <label className="text-xs font-medium text-ember-muted">Year</label>
            <input
              type="number" inputMode="numeric"
              value={salaryYear}
              onChange={(e) => setSalaryYear(Number(e.target.value))}
              className="input-field w-24"
            />
            <label className="text-xs font-medium text-ember-muted">Month</label>
            <select
              value={salaryMonth}
              onChange={(e) => setSalaryMonth(Number(e.target.value))}
              className="input-field w-24"
            >
              {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {payrollTab === 'salaries' && (
        <>
          {salariesQuery.isLoading && <LoadingState />}

      {/* Mobile Card List */}
      <div className="space-y-3 md:hidden">
        {salaries.map((sr) => (
          <div key={sr.id} className="card-surface space-y-3 p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold text-ember-text">{sr.staff.fullName}</p>
                <p className="text-xs text-ember-muted">
                  Base {formatCurrency(sr.baseSalary)} · Net {formatCurrency(sr.netPayable)}
                </p>
              </div>
              <StatusBadge
                status={sr.status}
                tone={sr.status === 'PAID' ? 'green' : sr.status === 'PARTIAL' ? 'amber' : 'red'}
              />
            </div>

            <div className="grid grid-cols-3 gap-2 rounded-lg bg-ember-bg p-2.5 text-xs">
              <div>
                <p className="text-ember-muted">Deducted</p>
                <p className="num-cell font-semibold">
                  {formatCurrency(Number(sr.totalAdvanceAllocated) + Number(sr.totalDeductions))}
                </p>
              </div>
              <div>
                <p className="text-ember-muted">Paid</p>
                <p className="num-cell font-semibold text-ember-success">{formatCurrency(sr.totalPaid)}</p>
              </div>
              <div>
                <p className="text-ember-muted">Due</p>
                <p className="num-cell font-bold text-ember-error">{formatCurrency(sr.outstandingBalance)}</p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setDetailSalaryId(sr.id)}
                className="btn-sm-secondary flex-1"
              >
                History
              </button>
              {sr.status !== 'PAID' && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setDeductSalary(sr);
                      setDeductAmount('');
                      setDeductReason('');
                      setDeductDate(todayIsoDate());
                    }}
                    className="btn-sm-secondary flex-1"
                  >
                    + Deduct
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAllocSalary(sr);
                      const firstAdv = advances.find(
                        (a) => a.staffId === sr.staffId && a.status !== 'RECOVERED',
                      );
                      setAllocAdvanceId(firstAdv?.id ?? '');
                    }}
                    className="btn-sm-secondary flex-1"
                  >
                    Deduct Adv
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPaySalary(sr);
                      setPayAmount(sr.outstandingBalance);
                    }}
                    className="btn-sm-primary flex-1"
                  >
                    Pay
                  </button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Desktop Table */}
      <div className="card-surface hidden overflow-x-auto md:block">
        <table className="w-full text-left text-sm">
          <thead className="table-header">
            <tr>
              <th className="px-4 py-3">Staff</th>
              <th className="px-4 py-3 text-right">Base</th>
              <th className="px-4 py-3 text-right">Adv Deducted</th>
              <th className="px-4 py-3 text-right">Deductions</th>
              <th className="px-4 py-3 text-right">Net Payable</th>
              <th className="px-4 py-3 text-right">Paid</th>
              <th className="px-4 py-3 text-right">Outstanding</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-ember-border/60">
            {salaries.map((sr) => (
              <tr key={sr.id}>
                <td className="px-4 py-3 font-semibold">{sr.staff.fullName}</td>
                <td className="px-4 py-3 text-right">{formatCurrency(sr.baseSalary)}</td>
                <td className="px-4 py-3 text-right">{formatCurrency(sr.totalAdvanceAllocated)}</td>
                <td className="px-4 py-3 text-right">{formatCurrency(sr.totalDeductions)}</td>
                <td className="px-4 py-3 text-right font-semibold">{formatCurrency(sr.netPayable)}</td>
                <td className="px-4 py-3 text-right text-ember-success">{formatCurrency(sr.totalPaid)}</td>
                <td className="px-4 py-3 text-right font-bold text-ember-error">
                  {formatCurrency(sr.outstandingBalance)}
                </td>
                <td className="px-4 py-3">
                  <StatusBadge
                    status={sr.status}
                    tone={sr.status === 'PAID' ? 'green' : sr.status === 'PARTIAL' ? 'amber' : 'red'}
                  />
                </td>
                <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => setDetailSalaryId(sr.id)}
                    className="rounded-lg border border-ember-border px-2.5 py-1 text-xs font-semibold hover:bg-ember-neutral-soft"
                  >
                    History
                  </button>
                  {sr.status !== 'PAID' && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setDeductSalary(sr);
                          setDeductAmount('');
                          setDeductReason('');
                          setDeductDate(todayIsoDate());
                        }}
                        className="rounded-lg border border-ember-border px-2.5 py-1 text-xs font-semibold hover:bg-ember-neutral-soft"
                      >
                        + Deduct
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAllocSalary(sr);
                          const firstAdv = advances.find(
                            (a) => a.staffId === sr.staffId && a.status !== 'RECOVERED',
                          );
                          setAllocAdvanceId(firstAdv?.id ?? '');
                        }}
                        className="rounded-lg border border-ember-border px-2.5 py-1 text-xs font-semibold hover:bg-ember-neutral-soft"
                      >
                        Deduct Adv
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPaySalary(sr);
                          setPayAmount(sr.outstandingBalance);
                        }}
                        className="rounded-lg bg-ember-primary hover:bg-ember-primary-hover px-2.5 py-1 text-xs font-semibold text-white"
                      >
                        Pay
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
        </>
      )}

      {payrollTab === 'advances' && (
        <>
          {/* Mobile Advances Card List */}
          <div className="space-y-2.5 md:hidden">
            {advances.map((adv) => (
              <div key={adv.id} className="card-surface p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-ember-text">{adv.staff?.fullName ?? '—'}</p>
                    <p className="text-xs text-ember-muted">{formatDateDisplay(adv.advanceDate)}</p>
                  </div>
                  <StatusBadge
                    status={adv.status}
                    tone={adv.status === 'RECOVERED' ? 'green' : 'amber'}
                  />
                </div>
                <div className="mt-2.5 flex items-center justify-between border-t border-ember-border/60 pt-2 text-xs">
                  <span className="text-ember-muted">Amount: {formatCurrency(adv.amount)}</span>
                  <span className="num-cell font-semibold text-ember-text">
                    Remaining: {formatCurrency(adv.remainingAmount)}
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Advances Table */}
          <div className="card-surface hidden overflow-x-auto p-4 sm:p-5 md:block">
            <h2 className="mb-3 text-base font-semibold">Staff Advances</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-ember-border text-xs uppercase text-ember-muted">
                  <tr>
                    <th className="py-2">Date</th>
                    <th className="py-2">Staff</th>
                    <th className="py-2 text-right">Amount</th>
                    <th className="py-2 text-right">Remaining</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ember-border/60">
                  {advances.map((adv) => (
                    <tr key={adv.id}>
                      <td className="py-2">{formatDateDisplay(adv.advanceDate)}</td>
                      <td className="py-2 font-semibold">{adv.staff?.fullName ?? '—'}</td>
                      <td className="py-2 text-right">{formatCurrency(adv.amount)}</td>
                      <td className="py-2 text-right font-bold">{formatCurrency(adv.remainingAmount)}</td>
                      <td className="py-2">
                        <StatusBadge
                          status={adv.status}
                          tone={adv.status === 'RECOVERED' ? 'green' : 'amber'}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      <Modal open={advModalOpen} title="Issue Staff Advance" onClose={() => setAdvModalOpen(false)}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createAdvanceMutation.mutate();
          }}
          className="space-y-4"
        >
          <select
            value={advStaffId || staff[0]?.id || ''}
            onChange={(e) => setAdvStaffId(e.target.value)}
            className="w-full rounded-lg border border-ember-border px-3 py-2 text-sm"
            required
          >
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.fullName} ({s.staffCode})
              </option>
            ))}
          </select>
          <div className="grid gap-3 sm:grid-cols-3">
            <input
              type="number" inputMode="decimal"
              step="0.01"
              placeholder="Amount (₹)"
              value={advAmount}
              onChange={(e) => setAdvAmount(e.target.value)}
              className="rounded-lg border border-ember-border px-3 py-2 text-sm"
              required
            />
            <input
              type="date"
              value={advDate}
              onChange={(e) => setAdvDate(e.target.value)}
              className="rounded-lg border border-ember-border px-3 py-2 text-sm"
              required
            />
            <select
              value={advMethod}
              onChange={(e) => setAdvMethod(e.target.value as PaymentMethod)}
              className="rounded-lg border border-ember-border px-3 py-2 text-sm"
            >
              {PAYMENT_METHODS.map((pm) => (
                <option key={pm} value={pm}>
                  {pm}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAdvModalOpen(false)} className="rounded-lg border px-4 py-2 text-sm font-semibold">
              Cancel
            </button>
            <button type="submit" disabled={createAdvanceMutation.isPending} className="rounded-lg bg-ember-primary hover:bg-ember-primary-hover px-4 py-2 text-sm font-semibold text-white">
              Issue Advance
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={genModalOpen} title={`Generate Salary (${salaryYear}-${String(salaryMonth).padStart(2, '0')})`} onClose={() => setGenModalOpen(false)}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            generateSalaryMutation.mutate();
          }}
          className="space-y-4"
        >
          <select
            value={genStaffId || staff[0]?.id || ''}
            onChange={(e) => setGenStaffId(e.target.value)}
            className="w-full rounded-lg border border-ember-border px-3 py-2 text-sm"
            required
          >
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.fullName} — Base {formatCurrency(s.monthlySalary)}
              </option>
            ))}
          </select>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setGenModalOpen(false)} className="rounded-lg border px-4 py-2 text-sm font-semibold">
              Cancel
            </button>
            <button type="submit" disabled={generateSalaryMutation.isPending} className="rounded-lg bg-ember-primary hover:bg-ember-primary-hover px-4 py-2 text-sm font-semibold text-white">
              Generate
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(paySalary)} title={`Pay Salary: ${paySalary?.staff.fullName ?? ''}`} onClose={() => setPaySalary(null)}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            payMutation.mutate();
          }}
          className="space-y-4"
        >
          <p className="text-sm">
            Outstanding: <strong>{formatCurrency(paySalary?.outstandingBalance)}</strong>
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            <input type="number" inputMode="decimal" step="0.01" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className="rounded-lg border px-3 py-2 text-sm" required />
            <input type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} className="rounded-lg border px-3 py-2 text-sm" required />
            <select value={payMethod} onChange={(e) => setPayMethod(e.target.value as PaymentMethod)} className="rounded-lg border px-3 py-2 text-sm">
              {PAYMENT_METHODS.map((pm) => (
                <option key={pm} value={pm}>{pm}</option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPaySalary(null)} className="rounded-lg border px-4 py-2 text-sm font-semibold">Cancel</button>
            <button type="submit" disabled={payMutation.isPending} className="rounded-lg bg-ember-primary hover:bg-ember-primary-hover px-4 py-2 text-sm font-semibold text-white">Record Payment</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(allocSalary)} title={`Deduct Advance: ${allocSalary?.staff.fullName ?? ''}`} onClose={() => setAllocSalary(null)}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            allocateMutation.mutate();
          }}
          className="space-y-4"
        >
          {openAdvancesForStaff.length === 0 ? (
            <p className="text-sm text-ember-muted">No open advances found for this staff member.</p>
          ) : (
            <>
              <select
                value={allocAdvanceId}
                onChange={(e) => setAllocAdvanceId(e.target.value)}
                className="w-full rounded-lg border px-3 py-2 text-sm"
                required
              >
                {openAdvancesForStaff.map((a) => (
                  <option key={a.id} value={a.id}>
                    {formatDateDisplay(a.advanceDate)} — Remaining {formatCurrency(a.remainingAmount)}
                  </option>
                ))}
              </select>
              <input
                type="number" inputMode="decimal"
                step="0.01"
                placeholder="Deduct Amount (₹)"
                value={allocAmount}
                onChange={(e) => setAllocAmount(e.target.value)}
                className="w-full rounded-lg border px-3 py-2 text-sm"
                required
              />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setAllocSalary(null)} className="rounded-lg border px-4 py-2 text-sm font-semibold">Cancel</button>
                <button type="submit" disabled={allocateMutation.isPending} className="rounded-lg bg-ember-primary hover:bg-ember-primary-hover px-4 py-2 text-sm font-semibold text-white">Deduct Advance</button>
              </div>
            </>
          )}
        </form>
      </Modal>

      <Modal open={Boolean(deductSalary)} title={`Add Salary Deduction: ${deductSalary?.staff.fullName ?? ''}`} onClose={() => setDeductSalary(null)}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            deductMutation.mutate();
          }}
          className="space-y-4"
        >
          <p className="text-sm text-ember-muted">
            Current Outstanding: <strong className="text-ember-text">{formatCurrency(deductSalary?.outstandingBalance)}</strong>
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-ember-muted">Amount (₹)</label>
              <input
                type="number" inputMode="decimal"
                step="0.01"
                min="0.01"
                placeholder="Deduction amount"
                value={deductAmount}
                onChange={(e) => setDeductAmount(e.target.value)}
                className="input-field"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-ember-muted">Deduction Date</label>
              <input
                type="date"
                value={deductDate}
                onChange={(e) => setDeductDate(e.target.value)}
                className="input-field"
                required
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-ember-muted">Reason</label>
            <input
              type="text"
              placeholder="e.g. Absent days, damage, late fine"
              value={deductReason}
              onChange={(e) => setDeductReason(e.target.value)}
              className="input-field"
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setDeductSalary(null)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={deductMutation.isPending} className="btn-primary">
              Record Deduction
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(detailSalaryId)}
        title={`Salary History: ${detailQuery.data?.data.staff.fullName ?? ''}`}
        onClose={() => setDetailSalaryId(null)}
      >
        {detailQuery.isLoading ? (
          <LoadingState />
        ) : detailQuery.data?.data ? (
          (() => {
            const detail = detailQuery.data.data;
            return (
              <div className="space-y-5 text-sm">
                <div className="grid grid-cols-2 gap-3 rounded-lg border border-ember-border bg-ember-neutral-soft/40 p-3 sm:grid-cols-5">
                  <div>
                    <div className="text-xs text-ember-muted">Base</div>
                    <div className="font-semibold">{formatCurrency(detail.baseSalary)}</div>
                  </div>
                  <div>
                    <div className="text-xs text-ember-muted">Adv Deducted</div>
                    <div className="font-semibold">{formatCurrency(detail.totalAdvanceAllocated)}</div>
                  </div>
                  <div>
                    <div className="text-xs text-ember-muted">Deductions</div>
                    <div className="font-semibold">{formatCurrency(detail.totalDeductions)}</div>
                  </div>
                  <div>
                    <div className="text-xs text-ember-muted">Paid</div>
                    <div className="font-semibold text-ember-success">{formatCurrency(detail.totalPaid)}</div>
                  </div>
                  <div>
                    <div className="text-xs text-ember-muted">Outstanding</div>
                    <div className="font-bold text-ember-error">{formatCurrency(detail.outstandingBalance)}</div>
                  </div>
                </div>

                <div>
                  <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-ember-muted">
                    Salary Deductions ({detail.deductions?.length ?? 0})
                  </h4>
                  {!detail.deductions?.length ? (
                    <p className="text-xs text-ember-muted">No deductions recorded.</p>
                  ) : (
                    <div className="divide-y divide-ember-border/60 rounded-lg border border-ember-border">
                      {detail.deductions.map((d) => (
                        <div key={d.id} className="flex items-center justify-between px-3 py-2">
                          <div>
                            <span className="font-medium">{d.reason}</span>
                            <span className="ml-2 text-xs text-ember-muted">{formatDateDisplay(d.deductionDate)}</span>
                          </div>
                          <span className="font-semibold text-ember-error">-{formatCurrency(d.amount)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-ember-muted">
                    Advance Allocations ({detail.advanceAllocations?.length ?? 0})
                  </h4>
                  {!detail.advanceAllocations?.length ? (
                    <p className="text-xs text-ember-muted">No advances allocated to this salary.</p>
                  ) : (
                    <div className="divide-y divide-ember-border/60 rounded-lg border border-ember-border">
                      {detail.advanceAllocations.map((a) => (
                        <div key={a.id} className="flex items-center justify-between px-3 py-2">
                          <span className="text-xs text-ember-muted">Advance ID: {a.staffAdvanceId.slice(0, 8)}</span>
                          <span className="font-semibold text-ember-warning">-{formatCurrency(a.allocatedAmount)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-ember-muted">
                    Payment History ({detail.payments?.length ?? 0})
                  </h4>
                  {!detail.payments?.length ? (
                    <p className="text-xs text-ember-muted">No payments recorded yet.</p>
                  ) : (
                    <div className="divide-y divide-ember-border/60 rounded-lg border border-ember-border">
                      {detail.payments.map((p) => (
                        <div key={p.id} className="flex items-center justify-between px-3 py-2">
                          <div>
                            <span className="font-medium">{formatDateDisplay(p.paymentDate)}</span>
                            <span className="ml-2 rounded bg-ember-neutral-soft px-1.5 py-0.5 text-xs font-semibold">
                              {p.paymentMethod}
                            </span>
                            {p.referenceNumber && (
                              <span className="ml-2 text-xs text-ember-muted">Ref: {p.referenceNumber}</span>
                            )}
                          </div>
                          <span className="font-semibold text-ember-success">{formatCurrency(p.amount)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })()
        ) : null}
      </Modal>
    </div>
  );
}
