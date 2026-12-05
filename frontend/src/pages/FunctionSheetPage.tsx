import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Calendar, MapPin, Phone, Share2, Users, UtensilsCrossed } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { ErrorState, LoadingState, StatusBadge } from '../components/UiPrimitives';
import { apiRequest } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatCurrency, formatDateDisplay, formatQty } from '../lib/format';
import { groupItemsByMeal } from '../lib/functionMeals';
import { generateFunctionInvoicePdf } from '../lib/invoicePdf';
import { useToast } from '../lib/toast';
import type { FunctionOrder } from '../lib/types';

function orderStatusTone(status: string): 'green' | 'amber' | 'red' | 'neutral' {
  if (status === 'COMPLETED' || status === 'CONFIRMED') return 'green';
  if (status === 'IN_PROGRESS' || status === 'INQUIRY') return 'amber';
  if (status === 'CANCELLED') return 'red';
  return 'neutral';
}

export function FunctionSheetPage() {
  const { orderId } = useParams<{ orderId: string }>();
  const { auth } = useAuth();
  const { showToast } = useToast();

  const orderQuery = useQuery({
    queryKey: ['function-order-sheet', orderId],
    enabled: Boolean(orderId),
    queryFn: () => apiRequest<FunctionOrder>(`/functions/${orderId}`),
  });

  const order = orderQuery.data?.data;
  const items = order?.items ?? [];
  const mealGroups = groupItemsByMeal(items);
  const mealSessionsPresent = mealGroups.filter((g) => g.meal !== 'GENERAL');

  const handleShareInvoice = async () => {
    if (!order) return;
    const restaurantName = auth?.restaurant.name ?? 'Sri Murugabhavan';
    try {
      const { blob, fileName } = generateFunctionInvoicePdf(order, restaurantName);
      const pdfFile = new File([blob], fileName, { type: 'application/pdf' });

      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        (!navigator.canShare || navigator.canShare({ files: [pdfFile] }))
      ) {
        try {
          await navigator.share({
            files: [pdfFile],
            title: `${restaurantName} — ${order.customerName} Invoice`,
          });
          return;
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') return;
        }
      }

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast('Invoice PDF downloaded');
    } catch {
      showToast('Could not generate invoice PDF', 'error');
    }
  };

  return (
    <div className="min-h-screen bg-ember-bg px-4 py-5 text-ember-text sm:px-6 sm:py-8">
      <div className="mx-auto max-w-3xl space-y-4">
        {/* Top Action Bar */}
        <div className="no-print flex flex-wrap items-center justify-between gap-2">
          <Link to="/functions" className="btn-sm-secondary">
            <ArrowLeft className="h-4 w-4" />
            <span>All Functions</span>
          </Link>
          {order && (
            <button type="button" onClick={() => void handleShareInvoice()} className="btn-sm-primary">
              <Share2 className="h-4 w-4" />
              <span>Share</span>
            </button>
          )}
        </div>

        {orderQuery.isLoading && <LoadingState message="Loading function order..." />}
        {orderQuery.isError && <ErrorState message="Could not load this function order." />}

        {order && (
          <div className="space-y-4">
            {/* Function Header Card */}
            <div className="card-surface overflow-hidden rounded-2xl">
              <div className="flex flex-wrap items-center justify-between gap-3 bg-ember-primary px-4 py-3.5 text-white sm:px-5">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 shrink-0 overflow-hidden rounded-full bg-ember-primary ring-2 ring-ember-cream/80">
                    <img
                      src="/muruga-emblem.jpg"
                      alt="Sri Murugabhavan"
                      className="h-full w-full scale-[1.26] object-cover"
                    />
                  </div>
                  <div>
                    <p className="text-sm font-semibold tracking-tight">
                      {auth?.restaurant.name ?? 'Sri Murugabhavan'}
                    </p>
                    <p className="text-[11px] text-ember-cream">Function Catering Sheet</p>
                  </div>
                </div>
                <StatusBadge status={order.status} tone={orderStatusTone(order.status)} />
              </div>

              <div className="space-y-4 p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-ember-border/60 pb-3.5">
                  <div>
                    <h1 className="text-xl font-bold text-ember-text">{order.customerName}</h1>
                    <p className="mt-0.5 text-xs font-semibold uppercase tracking-wider text-ember-primary">
                      {order.eventType === 'OTHER' ? order.customEventType : order.eventType}
                    </p>
                  </div>
                  <a
                    href={`tel:${order.customerPhone}`}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-ember-border bg-[#FAF7F2] px-3 py-1.5 text-xs font-semibold text-ember-text hover:bg-ember-cream/50"
                  >
                    <Phone className="h-3.5 w-3.5 text-ember-primary" />
                    <span>{order.customerPhone}</span>
                  </a>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="flex items-center gap-2.5 rounded-xl border border-ember-border/60 bg-[#FAF7F2] p-3">
                    <Calendar className="h-4 w-4 shrink-0 text-ember-primary" />
                    <div>
                      <p className="text-[11px] text-ember-muted">Event Date</p>
                      <p className="text-xs font-semibold text-ember-text">
                        {formatDateDisplay(order.eventDate)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 rounded-xl border border-ember-border/60 bg-[#FAF7F2] p-3">
                    <Users className="h-4 w-4 shrink-0 text-ember-primary" />
                    <div>
                      <p className="text-[11px] text-ember-muted">Members</p>
                      <p className="num-cell text-xs font-semibold text-ember-text">
                        {order.guestCount} Members
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 rounded-xl border border-ember-border/60 bg-[#FAF7F2] p-3">
                    <MapPin className="h-4 w-4 shrink-0 text-ember-primary" />
                    <div className="min-w-0">
                      <p className="text-[11px] text-ember-muted">Location</p>
                      <p className="truncate text-xs font-semibold text-ember-text">
                        {order.eventLocation}
                      </p>
                    </div>
                  </div>
                </div>

                {mealSessionsPresent.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-ember-muted">
                      <UtensilsCrossed className="h-3.5 w-3.5" />
                      <span>Meals:</span>
                    </span>
                    {mealSessionsPresent.map((g) => (
                      <span
                        key={g.meal}
                        className="rounded-full bg-ember-primary/10 px-3 py-1 text-xs font-semibold text-ember-primary"
                      >
                        {g.label}
                      </span>
                    ))}
                  </div>
                )}

                {order.notes && (
                  <div className="rounded-xl border border-ember-border/60 bg-ember-cream/25 px-3.5 py-2.5 text-xs text-ember-text">
                    <strong>Notes:</strong> {order.notes}
                  </div>
                )}
              </div>
            </div>

            {/* Food Menu by Meal Session */}
            <div className="space-y-3">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-ember-muted">
                Food Menu ({items.length} items)
              </h2>

              {mealGroups.length === 0 ? (
                <div className="card-surface p-6 text-center text-xs text-ember-muted">
                  No food items added to this function yet.
                </div>
              ) : (
                mealGroups.map((group) => (
                  <div key={group.meal} className="card-surface overflow-hidden rounded-2xl">
                    <div className="flex items-center justify-between border-b border-ember-border/60 bg-[#FAF7F2] px-4 py-2.5">
                      <span className="text-xs font-bold uppercase tracking-wider text-ember-primary">
                        {group.label}
                      </span>
                      <span className="text-xs font-medium text-ember-muted">
                        {group.items.length} item{group.items.length === 1 ? '' : 's'}
                      </span>
                    </div>
                    <div className="divide-y divide-ember-border/60">
                      {group.items.map((it) => (
                        <div key={it.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                          <div className="min-w-0">
                            <p className="font-semibold text-ember-text">{it.displayName}</p>
                            {it.unitPrice && (
                              <p className="text-xs text-ember-muted">
                                {formatCurrency(it.unitPrice)} / {it.unitLabel}
                              </p>
                            )}
                          </div>
                          <div className="shrink-0 text-right">
                            <p className="num-cell font-semibold text-ember-text">
                              {formatQty(it.quantity)} {it.unitLabel}
                            </p>
                            {it.lineTotal && (
                              <p className="num-cell text-xs font-semibold text-ember-success">
                                {formatCurrency(it.lineTotal)}
                              </p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Financial Summary */}
            <div className="card-surface grid grid-cols-3 divide-x divide-ember-border/60 overflow-hidden rounded-2xl text-center">
              <div className="bg-[#FAF7F2] p-3.5">
                <p className="text-[11px] font-medium text-ember-muted">Agreed Total</p>
                <p className="num-cell mt-0.5 text-base font-semibold text-ember-text">
                  {formatCurrency(order.agreedTotal)}
                </p>
              </div>
              <div className="bg-[#3F7658]/5 p-3.5">
                <p className="text-[11px] font-medium text-ember-muted">Paid</p>
                <p className="num-cell mt-0.5 text-base font-semibold text-[#3F7658]">
                  {formatCurrency(order.totalPaid)}
                </p>
              </div>
              <div className="bg-[#D49A53]/10 p-3.5">
                <p className="text-[11px] font-medium text-ember-muted">Balance Due</p>
                <p className="num-cell mt-0.5 text-base font-semibold text-ember-primary">
                  {formatCurrency(order.outstandingBalance)}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
