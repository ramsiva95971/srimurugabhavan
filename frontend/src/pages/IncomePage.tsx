import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../lib/api';
import { formatCurrency, formatDateDisplay, todayIsoDate } from '../lib/format';
import type { FunctionOrder } from '../lib/types';
import { ErrorState, LoadingState, PageHeader, StatusBadge } from '../components/UiPrimitives';

export function IncomePage() {
  const [selectedDate, setSelectedDate] = useState(todayIsoDate());
  const [filterByDate, setFilterByDate] = useState(false);

  const ordersQuery = useQuery({
    queryKey: ['income-function-orders'],
    queryFn: () => apiRequest<FunctionOrder[]>('/functions?limit=100'),
  });

  const orders = ordersQuery.data?.data ?? [];
  const activeOrders = orders.filter((o) => o.status !== 'CANCELLED');
  const totalCollected = activeOrders.reduce((acc, o) => acc + Number(o.totalPaid), 0);
  const totalPending = activeOrders.reduce((acc, o) => acc + Number(o.outstandingBalance), 0);
  const eventOnDate = activeOrders.filter((o) => o.eventDate.slice(0, 10) === selectedDate);
  const visibleOrders = filterByDate ? eventOnDate : activeOrders;

  return (
    <div className="mx-auto max-w-4xl space-y-4 sm:space-y-5">
      <PageHeader
        title="Income & Collections"
        subtitle="Track payments collected and pending balances from function orders"
        actions={
          <Link to="/functions" className="btn-primary">
            Manage Orders
          </Link>
        }
      />

      {ordersQuery.isLoading && <LoadingState />}
      {ordersQuery.isError && <ErrorState message="Failed to load function order income" />}

      {!ordersQuery.isLoading && !ordersQuery.isError && (
        <div className="space-y-4">
          <div className="rounded-xl border border-ember-border/80 bg-ember-cream/25 p-3.5 text-xs text-ember-text">
            <strong>Note:</strong> Daily retail counter sales are recorded in <strong>Nellai Software</strong>. This page tracks function &amp; catering payments.
          </div>

          <div className="card-surface grid grid-cols-2 divide-x divide-ember-border/60 overflow-hidden rounded-2xl text-center">
            <div className="bg-[#3F7658]/5 p-3.5">
              <p className="text-[11px] font-medium text-ember-muted">Total Collected</p>
              <p className="num-cell mt-0.5 text-lg font-semibold text-[#3F7658]">
                {formatCurrency(totalCollected)}
              </p>
            </div>
            <div className="bg-[#D49A53]/10 p-3.5">
              <p className="text-[11px] font-medium text-ember-muted">Pending Balance</p>
              <p className="num-cell mt-0.5 text-lg font-semibold text-ember-primary">
                {formatCurrency(totalPending)}
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <div className="card-surface flex flex-wrap items-center justify-between gap-2.5 p-3">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setFilterByDate(false)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    !filterByDate
                      ? 'bg-ember-primary text-white'
                      : 'border border-ember-border bg-ember-bg text-ember-muted'
                  }`}
                >
                  All ({activeOrders.length})
                </button>
                <button
                  type="button"
                  onClick={() => setFilterByDate(true)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    filterByDate
                      ? 'bg-ember-primary text-white'
                      : 'border border-ember-border bg-ember-bg text-ember-muted'
                  }`}
                >
                  On Date ({eventOnDate.length})
                </button>
              </div>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => {
                  setSelectedDate(e.target.value);
                  setFilterByDate(true);
                }}
                className="input-field h-9 w-auto py-1 text-xs sm:text-sm"
              />
            </div>

            {visibleOrders.length === 0 && (
              <div className="card-surface p-6 text-center text-xs text-ember-muted">
                No function orders found {filterByDate ? `for ${selectedDate}` : ''}.
              </div>
            )}

            {/* Mobile Card List */}
            <div className="space-y-2.5 md:hidden">
              {visibleOrders.map((o) => (
                <div key={o.id} className="card-surface space-y-2.5 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-ember-text">{o.customerName}</p>
                      <p className="text-xs text-ember-muted">
                        {o.eventType} · {formatDateDisplay(o.eventDate)}
                      </p>
                    </div>
                    <StatusBadge status={o.status} />
                  </div>
                  <div className="grid grid-cols-3 gap-2 rounded-xl border border-ember-border/60 bg-ember-bg p-2.5 text-center text-xs">
                    <div>
                      <p className="text-ember-muted">Total</p>
                      <p className="num-cell font-semibold">{formatCurrency(o.agreedTotal)}</p>
                    </div>
                    <div>
                      <p className="text-ember-muted">Paid</p>
                      <p className="num-cell font-semibold text-ember-success">{formatCurrency(o.totalPaid)}</p>
                    </div>
                    <div>
                      <p className="text-ember-muted">Due</p>
                      <p className="num-cell font-semibold text-ember-primary">{formatCurrency(o.outstandingBalance)}</p>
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
                    <th className="px-4 py-3">Event Date</th>
                    <th className="px-4 py-3">Customer</th>
                    <th className="px-4 py-3">Event Type</th>
                    <th className="px-4 py-3 text-right">Agreed Total</th>
                    <th className="px-4 py-3 text-right">Paid</th>
                    <th className="px-4 py-3 text-right">Outstanding</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ember-border/60">
                  {visibleOrders.map((o) => (
                    <tr key={o.id}>
                      <td className="px-4 py-3">{formatDateDisplay(o.eventDate)}</td>
                      <td className="px-4 py-3 font-semibold">{o.customerName}</td>
                      <td className="px-4 py-3">{o.eventType}</td>
                      <td className="px-4 py-3 text-right">{formatCurrency(o.agreedTotal)}</td>
                      <td className="px-4 py-3 text-right font-semibold text-ember-success">
                        {formatCurrency(o.totalPaid)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-ember-warning">
                        {formatCurrency(o.outstandingBalance)}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={o.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
