import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  BarChart3,
  Calendar,
  CalendarHeart,
  ExternalLink,
  Eye,
  FileText,
  Home,
  Pencil,
  Plus,
  Printer,
  Trash2,
} from 'lucide-react';
import { z } from 'zod';
import {
  apiRequest,
  ApiClientError,
  getApiErrorMessage,
  getApiValidationDetails,
  newIdempotencyKey,
} from '../lib/api';
import { printToPdf } from '../lib/export';
import { useAuth } from '../lib/auth';
import { formatCurrency, formatDateDisplay, formatQty, todayIsoDate } from '../lib/format';
import {
  FUNCTION_MEAL_SESSIONS,
  FUNCTION_PRESET_ITEMS,
  FUNCTION_UNIT_OPTIONS,
  encodeFunctionItemName,
  groupItemsByMeal,
  type FunctionMealSession,
} from '../lib/functionMeals';
import { useToast } from '../lib/toast';
import type {
  FunctionEventType,
  FunctionOrder,
  FunctionOrderStatus,
  FunctionPaymentType,
  PaymentMethod,
} from '../lib/types';
import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  LoadingState,
  Modal,
  StatusBadge,
} from '../components/UiPrimitives';
import { TamilCalendarModal } from '../components/TamilCalendarModal';

const EVENT_TYPES: FunctionEventType[] = ['WEDDING', 'RECEPTION', 'BIRTHDAY', 'ENGAGEMENT', 'OTHER'];

const createOrderFormSchema = z
  .object({
    customerName: z.string().trim().min(1, 'Customer name is required').max(150),
    customerPhone: z
      .string()
      .trim()
      .min(5, 'Enter a valid phone number (at least 5 characters)')
      .max(30, 'Phone number must be at most 30 characters')
      .regex(/^[0-9+\-\s()]+$/, 'Phone number can only contain digits, spaces, +, -, or ()'),
    eventType: z.enum(['WEDDING', 'RECEPTION', 'BIRTHDAY', 'ENGAGEMENT', 'OTHER']),
    customEventType: z.string().trim().max(100).optional(),
    eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Select a valid event date'),
    eventLocation: z.string().trim().min(1, 'Event location is required').max(500),
    guestCount: z.coerce.number().int().positive('Guest count must be a positive whole number'),
    agreedTotal: z
      .string()
      .trim()
      .optional()
      .refine((val) => !val || (/^\d+(\.\d{1,2})?$/.test(val) && Number(val) >= 0), {
        message: 'Agreed total must be a valid non-negative amount (up to 2 decimals)',
      }),
    advanceAmount: z
      .string()
      .trim()
      .optional()
      .refine((val) => !val || (/^\d+(\.\d{1,2})?$/.test(val) && Number(val) >= 0), {
        message: 'Advance amount must be a valid non-negative amount (up to 2 decimals)',
      }),
    hasPricedItems: z.boolean(),
  })
  .refine((data) => data.eventType !== 'OTHER' || Boolean(data.customEventType?.trim()), {
    message: 'Custom event type is required when Event Type is OTHER',
    path: ['customEventType'],
  });

const updateOrderFormSchema = z.object({
  eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Select a valid event date'),
  eventLocation: z.string().trim().min(1, 'Event location is required').max(500),
  guestCount: z.coerce.number().int().positive('Guest count must be a positive whole number'),
  agreedTotal: z
    .string()
    .trim()
    .refine((val) => /^\d+(\.\d{1,2})?$/.test(val) && Number(val) >= 0, {
      message: 'Agreed total must be a valid non-negative amount (up to 2 decimals)',
    }),
  notes: z.string().trim().max(1000, 'Notes must be at most 1000 characters').optional(),
});
const PAYMENT_TYPES: FunctionPaymentType[] = ['ADVANCE', 'INSTALLMENT', 'FINAL_SETTLEMENT'];
const PAYMENT_METHODS: PaymentMethod[] = ['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'OTHER'];

interface OrderItemDraft {
  key: string;
  meal: FunctionMealSession;
  itemName: string;
  quantity: string;
  unitLabel: string;
  unitPrice: string;
}

function emptyOrderItem(meal: FunctionMealSession = 'LUNCH', defaultQty = '100'): OrderItemDraft {
  return {
    key: crypto.randomUUID(),
    meal,
    itemName: '',
    quantity: defaultQty,
    unitLabel: 'NOS',
    unitPrice: '',
  };
}

export function FunctionsPage() {
  const { auth } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();
  const [workspaceTab, setWorkspaceTab] = useState<'home' | 'reports'>('home');
  const [calendarOpen, setCalendarOpen] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [orderIdemKey, setOrderIdemKey] = useState(() => newIdempotencyKey());
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [eventType, setEventType] = useState<FunctionEventType>('WEDDING');
  const [customEventType, setCustomEventType] = useState('');
  const [eventDate, setEventDate] = useState(todayIsoDate());
  const [eventLocation, setEventLocation] = useState('');
  const [guestCount, setGuestCount] = useState('100');
  const [selectedMeals, setSelectedMeals] = useState<FunctionMealSession[]>(['LUNCH']);
  const [agreedTotal, setAgreedTotal] = useState('');
  const [advanceAmount, setAdvanceAmount] = useState('');
  const [advancePaymentMethod, setAdvancePaymentMethod] = useState<PaymentMethod>('CASH');
  const [draftItems, setDraftItems] = useState<OrderItemDraft[]>([]);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const [detailOrderId, setDetailOrderId] = useState<string | null>(null);
  const [editOrderOpen, setEditOrderOpen] = useState(false);
  const [editEventDate, setEditEventDate] = useState('');
  const [editEventLocation, setEditEventLocation] = useState('');
  const [editGuestCount, setEditGuestCount] = useState('');
  const [editAgreedTotal, setEditAgreedTotal] = useState('');
  const [editExtraAdvance, setEditExtraAdvance] = useState('');
  const [editAdvanceMethod, setEditAdvanceMethod] = useState<PaymentMethod>('CASH');
  const [editNewItems, setEditNewItems] = useState<OrderItemDraft[]>([]);
  const [editNotes, setEditNotes] = useState('');
  const [editFieldErrors, setEditFieldErrors] = useState<Record<string, string>>({});
  const [cancelConfirmOrder, setCancelConfirmOrder] = useState<FunctionOrder | null>(null);
  const [deleteConfirmOrder, setDeleteConfirmOrder] = useState<FunctionOrder | null>(null);

  const [payOrder, setPayOrder] = useState<FunctionOrder | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payType, setPayType] = useState<FunctionPaymentType>('ADVANCE');
  const [payDate, setPayDate] = useState(todayIsoDate());
  const [payMethod, setPayMethod] = useState<PaymentMethod>('CASH');

  const ordersQuery = useQuery({
    queryKey: ['function-orders'],
    queryFn: () => apiRequest<FunctionOrder[]>('/functions?limit=100'),
  });

  const detailQuery = useQuery({
    queryKey: ['function-order-detail', detailOrderId],
    enabled: Boolean(detailOrderId),
    queryFn: () => apiRequest<FunctionOrder>(`/functions/${detailOrderId}`),
  });

  const itemsEstimatedTotal = draftItems.reduce(
    (s, r) => s + (Number(r.quantity) || 0) * (Number(r.unitPrice) || 0),
    0,
  );

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest<FunctionOrder>('/functions', {
        method: 'POST',
        idempotencyKey: orderIdemKey,
        body: JSON.stringify({
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          eventType,
          customEventType: eventType === 'OTHER' ? customEventType.trim() : null,
          eventDate,
          eventLocation: eventLocation.trim(),
          guestCount: Number(guestCount),
          ...(agreedTotal.trim() ? { agreedTotal: agreedTotal.trim() } : {}),
          ...(advanceAmount.trim() && Number(advanceAmount) > 0
            ? {
                advanceAmount: advanceAmount.trim(),
                advancePaymentMethod,
              }
            : {}),
          ...(draftItems.length > 0
            ? {
                items: draftItems.map((d) => ({
                  itemName: encodeFunctionItemName(d.meal, d.itemName),
                  quantity: d.quantity,
                  unitLabel: d.unitLabel.trim(),
                  unitPrice: d.unitPrice || null,
                })),
              }
            : {}),
        }),
      }),
    onSuccess: () => {
      showToast('Function order created');
      setCreateOpen(false);
      setOrderIdemKey(newIdempotencyKey());
      setCustomerName('');
      setCustomerPhone('');
      setEventLocation('');
      setAgreedTotal('');
      setAdvanceAmount('');
      setAdvancePaymentMethod('CASH');
      setDraftItems([]);
      setFieldErrors({});
      void queryClient.invalidateQueries({ queryKey: ['function-orders'] });
    },
    onError: (err) => {
      const { fieldErrors: mapped, summaryMessage } = getApiValidationDetails(err);
      if (Object.keys(mapped).length > 0) {
        setFieldErrors(mapped);
      }
      showToast(getApiErrorMessage(err, 'Failed to create order'), 'error');
      void summaryMessage;
    },
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: FunctionOrderStatus }) =>
      apiRequest<FunctionOrder>(`/functions/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => {
      setCancelConfirmOrder(null);
      showToast('Order status updated');
      void queryClient.invalidateQueries({ queryKey: ['function-orders'] });
      void queryClient.invalidateQueries({ queryKey: ['function-order-detail'] });
    },
    onError: (err) => {
      showToast(getApiErrorMessage(err, 'Failed to update status'), 'error');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest<{ id: string; deleted: boolean }>(`/functions/${id}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      setDeleteConfirmOrder(null);
      setDetailOrderId(null);
      showToast('Function order deleted');
      void queryClient.invalidateQueries({ queryKey: ['function-orders'] });
    },
    onError: (err) => {
      setDeleteConfirmOrder(null);
      showToast(getApiErrorMessage(err, 'Failed to delete function order'), 'error');
    },
  });

  const editMutation = useMutation({
    mutationFn: async (payload: {
      id: string;
      eventDate?: string;
      eventLocation?: string;
      guestCount?: number;
      agreedTotal?: string;
      notes?: string | null;
      newItems: OrderItemDraft[];
      extraAdvance?: string;
      advanceMethod: PaymentMethod;
    }) => {
      const { id, newItems, extraAdvance, advanceMethod, ...body } = payload;
      if (Object.keys(body).length > 0) {
        await apiRequest<FunctionOrder>(`/functions/${id}`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        });
      }
      for (const item of newItems) {
        if (!item.itemName.trim()) continue;
        await apiRequest(`/functions/${id}/items`, {
          method: 'POST',
          idempotencyKey: newIdempotencyKey(),
          body: JSON.stringify({
            itemName: encodeFunctionItemName(item.meal, item.itemName),
            quantity: item.quantity,
            unitLabel: item.unitLabel.trim(),
            unitPrice: item.unitPrice || null,
          }),
        });
      }
      if (extraAdvance && Number(extraAdvance) > 0) {
        await apiRequest(`/functions/${id}/payments`, {
          method: 'POST',
          idempotencyKey: newIdempotencyKey(),
          body: JSON.stringify({
            amount: extraAdvance,
            paymentType: 'ADVANCE',
            paymentDate: todayIsoDate(),
            paymentMethod: advanceMethod,
            notes: 'Additional advance on order edit',
          }),
        });
      }
    },
    onSuccess: () => {
      setEditOrderOpen(false);
      setEditNewItems([]);
      setEditExtraAdvance('');
      setEditFieldErrors({});
      showToast('Function order updated');
      void queryClient.invalidateQueries({ queryKey: ['function-orders'] });
      void queryClient.invalidateQueries({ queryKey: ['function-order-detail'] });
    },
    onError: (err) => {
      const { fieldErrors: mapped } = getApiValidationDetails(err);
      if (Object.keys(mapped).length > 0) {
        setEditFieldErrors(mapped);
      }
      showToast(getApiErrorMessage(err, 'Failed to update order'), 'error');
    },
  });

  const openEditOrderModal = (order: FunctionOrder) => {
    setEditEventDate(order.eventDate.slice(0, 10));
    setEditEventLocation(order.eventLocation);
    setEditGuestCount(String(order.guestCount));
    setEditAgreedTotal(String(Number(order.agreedTotal)));
    setEditExtraAdvance('');
    setEditAdvanceMethod('CASH');
    setEditNewItems([]);
    setEditNotes(order.notes ?? '');
    setEditFieldErrors({});
    setEditOrderOpen(true);
  };

  const paymentMutation = useMutation({
    mutationFn: () =>
      apiRequest<FunctionOrder>(`/functions/${payOrder!.id}/payments`, {
        method: 'POST',
        idempotencyKey: newIdempotencyKey(),
        body: JSON.stringify({
          amount: payAmount,
          paymentType: payType,
          paymentDate: payDate,
          paymentMethod: payMethod,
        }),
      }),
    onSuccess: () => {
      showToast('Function payment recorded');
      setPayOrder(null);
      setPayAmount('');
      void queryClient.invalidateQueries({ queryKey: ['function-orders'] });
      void queryClient.invalidateQueries({ queryKey: ['function-order-detail'] });
    },
    onError: (err) => {
      showToast(err instanceof ApiClientError ? err.message : 'Payment failed', 'error');
    },
  });

  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [reportMode, setReportMode] = useState(false);

  const orders = ordersQuery.data?.data ?? [];
  const filteredOrders = orders.filter((o) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      o.customerName.toLowerCase().includes(q) ||
      o.customerPhone.toLowerCase().includes(q) ||
      o.eventType.toLowerCase().includes(q) ||
      (o.customEventType ?? '').toLowerCase().includes(q)
    );
  });
  const detailOrder = detailQuery.data?.data;

  useEffect(() => {
    const paramOrderId = searchParams.get('orderId');
    if (paramOrderId) {
      setDetailOrderId(paramOrderId);
      setReportMode(true);
    }
  }, [searchParams]);

  const todayIso = todayIsoDate();
  const activeOrders = orders.filter((o) => o.status !== 'CANCELLED');
  const upcomingCount = activeOrders.filter(
    (o) => o.eventDate.slice(0, 10) >= todayIso && o.status !== 'COMPLETED',
  ).length;
  const totalAgreed = activeOrders.reduce((s, o) => s + Number(o.agreedTotal || 0), 0);
  const totalCollected = activeOrders.reduce((s, o) => s + Number(o.totalPaid || 0), 0);
  const totalPending = activeOrders.reduce((s, o) => s + Number(o.outstandingBalance || 0), 0);

  const openNewOrderModal = () => {
    setOrderIdemKey(newIdempotencyKey());
    setFieldErrors({});
    setCreateOpen(true);
  };

  return (
    <div className="min-h-screen bg-ember-bg text-ember-text">
      {/* Dedicated Function & Catering Top App Bar */}
      <header className="no-print sticky top-0 z-30 border-b border-ember-primary-hover bg-ember-primary px-4 py-3 text-white shadow-sm">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              to="/"
              className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl bg-white/15 px-2.5 text-xs font-semibold text-white transition-colors hover:bg-white/25"
              aria-label="Back to Daily Hotel"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Daily Hotel</span>
            </Link>
            <div className="min-w-0 leading-tight">
              <p className="truncate text-sm font-semibold tracking-tight sm:text-base">
                {auth?.restaurant.name ?? 'Sri Murugabhavan'}
              </p>
              <p className="truncate text-[11px] text-ember-cream">
                Function &amp; Catering Workspace
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCalendarOpen(true)}
              aria-label="Open Tamil and Veg Rush Calendar"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-medium text-white transition-colors hover:bg-white/25"
            >
              <Calendar className="h-3 w-3 shrink-0 text-ember-cream" />
              <span>
                {new Date().toLocaleDateString('en-IN', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                })}
              </span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-4 px-4 pb-24 pt-5 sm:px-6 lg:pb-10">
        {/* Workspace Header + Switcher */}
        <div className="no-print flex items-center justify-between gap-3 border-b border-ember-border/80 pb-3.5">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold tracking-tight text-ember-text sm:text-2xl">
              {workspaceTab === 'home' ? 'Function & Catering Home' : 'Function Reports'}
            </h1>
            <p className="mt-0.5 text-xs text-ember-muted sm:text-sm">
              {workspaceTab === 'home'
                ? 'Manage event bookings, Tiffin/Lunch/Dinner menus, and client payments'
                : 'Summary of all function bookings, collections, and pending balances'}
            </p>
          </div>
          {workspaceTab === 'reports' && (
            <button type="button" onClick={printToPdf} className="btn-sm-secondary shrink-0">
              <Printer className="h-4 w-4 text-ember-secondary" />
              <span>Print</span>
            </button>
          )}
        </div>

        {/* Search (70%) + New Function Order (30%) on one line */}
        {workspaceTab === 'home' && (
          <div className="no-print grid grid-cols-10 items-center gap-2">
            <input
              type="search"
              placeholder="Search customer, phone, or event..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="input-field col-span-7 h-10 text-xs sm:text-sm"
            />
            <button
              type="button"
              onClick={openNewOrderModal}
              className="btn-primary col-span-3 h-10 justify-center px-2 text-center text-[11px] leading-tight sm:text-xs"
            >
              <Plus className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">New Function Order</span>
            </button>
          </div>
        )}

        {/* KPI Summary Strip */}
        {!ordersQuery.isLoading && !ordersQuery.isError && (
          <div className="card-surface grid grid-cols-3 divide-x divide-ember-border/60 overflow-hidden rounded-2xl text-center">
            <div className="bg-[#FAF7F2] px-2 py-1.5">
              <p className="text-[10px] font-medium text-ember-muted">Upcoming (வரவு)</p>
              <p className="num-cell text-sm font-semibold text-ember-text sm:text-base">{upcomingCount}</p>
            </div>
            <div className="bg-[#3F7658]/5 px-2 py-1.5">
              <p className="text-[10px] font-medium text-ember-muted">Collected (வசூல்)</p>
              <p className="num-cell truncate text-xs font-semibold text-[#3F7658] sm:text-sm">
                {formatCurrency(totalCollected)}
              </p>
            </div>
            <div className="bg-[#D49A53]/10 px-2 py-1.5">
              <p className="text-[10px] font-medium text-ember-muted">Pending Due (பாக்கி)</p>
              <p className="num-cell truncate text-xs font-semibold text-ember-primary sm:text-sm">
                {formatCurrency(totalPending)}
              </p>
            </div>
          </div>
        )}

      {ordersQuery.isLoading && <LoadingState />}
      {ordersQuery.isError && <ErrorState message="Failed to load function orders" />}
      {!ordersQuery.isLoading && orders.length === 0 && (
        <EmptyState
          title="No function orders yet"
          description="Create a booking for weddings, receptions, or catering events."
        />
      )}

      {workspaceTab === 'reports' && orders.length > 0 && (
        <div className="space-y-3">
          <div className="card-surface flex items-center justify-between rounded-2xl px-4 py-3 text-sm">
            <span className="font-medium text-ember-muted">
              Active Orders ({activeOrders.length})
            </span>
            <span className="num-cell font-semibold text-ember-text">
              Agreed Total: {formatCurrency(totalAgreed)}
            </span>
          </div>
          <div className="card-surface divide-y divide-ember-border/60 overflow-hidden rounded-2xl">
            {activeOrders.map((o) => (
              <div key={`rep-${o.id}`} className="space-y-2.5 px-3.5 py-3 text-sm sm:px-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-ember-text">{o.customerName}</p>
                    <p className="truncate text-xs text-ember-muted">
                      {formatDateDisplay(o.eventDate)} ·{' '}
                      {o.eventType === 'OTHER' ? o.customEventType : o.eventType} · {o.guestCount} Members
                    </p>
                  </div>
                  <Link to={`/functions/${o.id}`} className="btn-sm-secondary shrink-0">
                    <FileText className="h-3.5 w-3.5" />
                    <span>Sheet</span>
                  </Link>
                </div>
                <div className="grid grid-cols-3 divide-x divide-ember-border/60 rounded-xl border border-ember-border/60 bg-[#FAF7F2] py-1.5 text-center text-xs">
                  <div className="px-2">
                    <p className="text-[10px] text-ember-muted">Agreed</p>
                    <p className="num-cell truncate font-semibold text-ember-text">
                      {formatCurrency(o.agreedTotal)}
                    </p>
                  </div>
                  <div className="px-2">
                    <p className="text-[10px] text-ember-muted">Paid</p>
                    <p className="num-cell truncate font-semibold text-[#3F7658]">
                      {formatCurrency(o.totalPaid)}
                    </p>
                  </div>
                  <div className="px-2">
                    <p className="text-[10px] text-ember-muted">Due</p>
                    <p
                      className={`num-cell truncate font-semibold ${
                        Number(o.outstandingBalance) <= 0 ? 'text-[#3F7658]' : 'text-ember-primary'
                      }`}
                    >
                      {formatCurrency(o.outstandingBalance)}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {workspaceTab === 'home' && orders.length > 0 && (
        <>
          {/* Mobile Card List */}
          <div className="space-y-3 md:hidden">
            {filteredOrders.map((o) => (
              <div key={o.id} className="card-surface space-y-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-ember-text">{o.customerName}</p>
                    <p className="text-xs text-ember-muted">
                      {o.eventType === 'OTHER' ? o.customEventType : o.eventType} · {formatDateDisplay(o.eventDate)} · {o.guestCount} guests
                    </p>
                  </div>
                  <StatusBadge
                    status={o.status}
                    tone={
                      o.status === 'COMPLETED'
                        ? 'green'
                        : o.status === 'CANCELLED'
                          ? 'red'
                          : 'amber'
                    }
                  />
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-lg bg-ember-bg p-2.5 text-xs">
                  <div>
                    <p className="text-ember-muted">Agreed</p>
                    <p className="num-cell font-semibold">{formatCurrency(o.agreedTotal)}</p>
                  </div>
                  <div>
                    <p className="text-ember-muted">Paid</p>
                    <p className="num-cell font-semibold text-ember-success">{formatCurrency(o.totalPaid)}</p>
                  </div>
                  <div>
                    <p className="text-ember-muted">Balance</p>
                    <p className="num-cell font-bold text-ember-warning">{formatCurrency(o.outstandingBalance)}</p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setDetailOrderId(o.id)}
                    className="btn-sm-secondary flex-1"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>View Order</span>
                  </button>
                  <Link
                    to={`/functions/${o.id}`}
                    className="btn-sm-secondary flex-1 justify-center"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Open Page</span>
                  </Link>
                  {Number(o.outstandingBalance) > 0 && o.status !== 'CANCELLED' && (
                    <button
                      type="button"
                      onClick={() => {
                        setPayOrder(o);
                        setPayAmount(o.outstandingBalance);
                      }}
                      className="btn-sm-primary flex-1"
                    >
                      Pay
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={`Delete ${o.customerName}`}
                    onClick={() => setDeleteConfirmOrder(o)}
                    className="btn-sm-secondary border-ember-error/30 text-ember-error"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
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
                <th className="px-4 py-3">Event</th>
                <th className="px-4 py-3 text-right">Guests</th>
                <th className="px-4 py-3 text-right">Agreed Total</th>
                <th className="px-4 py-3 text-right">Paid</th>
                <th className="px-4 py-3 text-right">Balance</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ember-border/60">
              {filteredOrders.map((o) => (
                <tr key={o.id} className="table-row">
                  <td className="px-4 py-3">{formatDateDisplay(o.eventDate)}</td>
                  <td className="px-4 py-3">
                    <p className="font-semibold">{o.customerName}</p>
                    <p className="text-xs text-ember-muted">{o.customerPhone}</p>
                  </td>
                  <td className="px-4 py-3">
                    {o.eventType === 'OTHER' ? o.customEventType : o.eventType}
                  </td>
                  <td className="num-cell px-4 py-3 text-right">{o.guestCount}</td>
                  <td className="num-cell px-4 py-3 text-right font-semibold">
                    {formatCurrency(o.agreedTotal)}
                  </td>
                  <td className="num-cell px-4 py-3 text-right text-ember-success">
                    {formatCurrency(o.totalPaid)}
                  </td>
                  <td className="num-cell px-4 py-3 text-right font-bold text-ember-warning">
                    {formatCurrency(o.outstandingBalance)}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge
                      status={o.status}
                      tone={
                        o.status === 'COMPLETED'
                          ? 'green'
                          : o.status === 'CANCELLED'
                            ? 'red'
                            : 'amber'
                      }
                    />
                  </td>
                  <td className="px-4 py-3 text-right space-x-1.5">
                    <button
                      type="button"
                      onClick={() => setDetailOrderId(o.id)}
                      className="btn-sm-secondary"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      <span>View Order</span>
                    </button>
                    {Number(o.outstandingBalance) > 0 && o.status !== 'CANCELLED' && (
                      <button
                        type="button"
                        onClick={() => {
                          setPayOrder(o);
                          setPayAmount(o.outstandingBalance);
                        }}
                        className="btn-sm-primary"
                      >
                        Pay
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={`Delete ${o.customerName}`}
                      onClick={() => setDeleteConfirmOrder(o)}
                      className="btn-sm-secondary border-ember-error/30 text-ember-error"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </>
      )}

      {/* New Function Order Modal */}
      <Modal
        open={createOpen}
        title="New Function Order"
        onClose={() => {
          setCreateOpen(false);
          setFieldErrors({});
        }}
      >
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            const parsed = createOrderFormSchema.safeParse({
              customerName,
              customerPhone,
              eventType,
              customEventType,
              eventDate,
              eventLocation,
              guestCount,
              agreedTotal,
              advanceAmount,
              hasPricedItems: itemsEstimatedTotal > 0,
            });
            const nextErrors: Record<string, string> = {};
            if (!parsed.success) {
              for (const issue of parsed.error.issues) {
                const key = String(issue.path[0] ?? 'form');
                if (!nextErrors[key]) nextErrors[key] = issue.message;
              }
            }
            for (const row of draftItems) {
              if (!row.itemName.trim()) {
                nextErrors.items = 'Every menu item must have a name';
                break;
              }
              if (!(Number(row.quantity) > 0)) {
                nextErrors.items = 'Every menu item must have a quantity greater than 0';
                break;
              }
            }
            if (Object.keys(nextErrors).length > 0) {
              setFieldErrors(nextErrors);
              const firstMsg = Object.values(nextErrors)[0];
              if (firstMsg) showToast(firstMsg, 'error');
              return;
            }
            setFieldErrors({});
            createMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="fn-customer-name" className="block text-xs font-semibold">
                Customer Name *
              </label>
              <input
                id="fn-customer-name"
                type="text"
                value={customerName}
                onChange={(e) => {
                  setCustomerName(e.target.value);
                  if (fieldErrors.customerName) setFieldErrors((p) => ({ ...p, customerName: '' }));
                }}
                className="input-field mt-1 w-full"
                required
              />
              {fieldErrors.customerName && (
                <p role="alert" className="mt-1 text-xs font-medium text-ember-primary">
                  {fieldErrors.customerName}
                </p>
              )}
            </div>
            <div>
              <label htmlFor="fn-customer-phone" className="block text-xs font-semibold">
                Phone *
              </label>
              <input
                id="fn-customer-phone"
                type="text"
                inputMode="tel"
                value={customerPhone}
                onChange={(e) => {
                  setCustomerPhone(e.target.value);
                  if (fieldErrors.customerPhone) setFieldErrors((p) => ({ ...p, customerPhone: '' }));
                }}
                className="input-field mt-1 w-full"
                required
              />
              {fieldErrors.customerPhone && (
                <p role="alert" className="mt-1 text-xs font-medium text-ember-primary">
                  {fieldErrors.customerPhone}
                </p>
              )}
            </div>
            <div>
              <label htmlFor="fn-event-type" className="block text-xs font-semibold">
                Event Type *
              </label>
              <select
                id="fn-event-type"
                value={eventType}
                onChange={(e) => setEventType(e.target.value as FunctionEventType)}
                className="input-field mt-1 w-full"
              >
                {EVENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            {eventType === 'OTHER' && (
              <div>
                <label htmlFor="fn-custom-event-type" className="block text-xs font-semibold">
                  Custom Event Type *
                </label>
                <input
                  id="fn-custom-event-type"
                  type="text"
                  value={customEventType}
                  onChange={(e) => {
                    setCustomEventType(e.target.value);
                    if (fieldErrors.customEventType)
                      setFieldErrors((p) => ({ ...p, customEventType: '' }));
                  }}
                  className="input-field mt-1 w-full"
                  required
                />
                {fieldErrors.customEventType && (
                  <p role="alert" className="mt-1 text-xs font-medium text-ember-primary">
                    {fieldErrors.customEventType}
                  </p>
                )}
              </div>
            )}
            <div>
              <label htmlFor="fn-event-date" className="block text-xs font-semibold">
                Event Date *
              </label>
              <input
                id="fn-event-date"
                type="date"
                value={eventDate}
                onChange={(e) => {
                  setEventDate(e.target.value);
                  if (fieldErrors.eventDate) setFieldErrors((p) => ({ ...p, eventDate: '' }));
                }}
                className="input-field mt-1 w-full"
                required
              />
              {fieldErrors.eventDate && (
                <p role="alert" className="mt-1 text-xs font-medium text-ember-primary">
                  {fieldErrors.eventDate}
                </p>
              )}
            </div>
            <div>
              <label htmlFor="fn-guest-count" className="block text-xs font-semibold">
                Guests *
              </label>
              <input
                id="fn-guest-count"
                type="number" inputMode="numeric"
                min="1"
                value={guestCount}
                onChange={(e) => {
                  setGuestCount(e.target.value);
                  if (fieldErrors.guestCount) setFieldErrors((p) => ({ ...p, guestCount: '' }));
                }}
                className="input-field mt-1 w-full"
                required
              />
              {fieldErrors.guestCount && (
                <p role="alert" className="mt-1 text-xs font-medium text-ember-primary">
                  {fieldErrors.guestCount}
                </p>
              )}
            </div>
          </div>

          <div>
            <label htmlFor="fn-event-location" className="block text-xs font-semibold">
              Event Location *
            </label>
            <input
              id="fn-event-location"
              type="text"
              value={eventLocation}
              onChange={(e) => {
                setEventLocation(e.target.value);
                if (fieldErrors.eventLocation) setFieldErrors((p) => ({ ...p, eventLocation: '' }));
              }}
              className="input-field mt-1 w-full"
              required
            />
            {fieldErrors.eventLocation && (
              <p role="alert" className="mt-1 text-xs font-medium text-ember-primary">
                {fieldErrors.eventLocation}
              </p>
            )}
          </div>

          {/* Meal Sessions (Tiffin / Lunch / Dinner) + Food Menu Items */}
          <div className="space-y-3 border-t border-ember-border pt-3">
            <div>
              <span className="block text-xs font-bold uppercase text-ember-muted">
                Meal Sessions (Select Tiffin, Lunch, Dinner or multiple)
              </span>
              <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                {FUNCTION_MEAL_SESSIONS.map((m) => {
                  const active = selectedMeals.includes(m.code);
                  return (
                    <button
                      key={m.code}
                      type="button"
                      onClick={() => {
                        setSelectedMeals((prev) => {
                          if (prev.includes(m.code)) {
                            return prev.length > 1 ? prev.filter((x) => x !== m.code) : prev;
                          }
                          return [...prev, m.code];
                        });
                      }}
                      className={`min-h-[38px] rounded-xl border px-2 py-1.5 text-xs font-semibold transition-colors ${
                        active
                          ? 'border-ember-primary bg-ember-primary text-white'
                          : 'border-ember-border bg-ember-bg text-ember-text hover:bg-ember-cream/40'
                      }`}
                    >
                      {m.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Quick-Tick Food Checklist per selected meal */}
            <div className="space-y-2.5">
              {selectedMeals.map((mCode) => {
                const info = FUNCTION_MEAL_SESSIONS.find((x) => x.code === mCode)!;
                const presets = FUNCTION_PRESET_ITEMS[mCode];
                return (
                  <div
                    key={`checklist-${mCode}`}
                    className="rounded-xl border border-ember-border/80 bg-[#FAF7F2] p-3"
                  >
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <p className="text-xs font-bold uppercase tracking-wider text-ember-primary">
                        Tick {info.label} Items
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          setDraftItems((prev) => [...prev, emptyOrderItem(mCode, guestCount || '100')])
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-ember-primary/30 bg-white px-2.5 py-1 text-[11px] font-semibold text-ember-primary hover:bg-ember-primary/10"
                      >
                        <Plus className="h-3 w-3" />
                        <span>Add Item</span>
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                      {presets.map((preset) => {
                        const checked = draftItems.some(
                          (d) =>
                            d.meal === mCode &&
                            d.itemName.trim().toLowerCase() === preset.name.toLowerCase(),
                        );
                        return (
                          <label
                            key={`${mCode}-${preset.name}`}
                            className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors ${
                              checked
                                ? 'border-ember-primary bg-ember-primary/10 font-semibold text-ember-primary'
                                : 'border-ember-border bg-ember-card text-ember-text hover:bg-ember-cream/30'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setDraftItems((prev) => [
                                    ...prev,
                                    {
                                      key: crypto.randomUUID(),
                                      meal: mCode,
                                      itemName: preset.name,
                                      quantity: guestCount || '100',
                                      unitLabel: preset.unit,
                                      unitPrice: '',
                                    },
                                  ]);
                                } else {
                                  setDraftItems((prev) =>
                                    prev.filter(
                                      (d) =>
                                        !(
                                          d.meal === mCode &&
                                          d.itemName.trim().toLowerCase() ===
                                            preset.name.toLowerCase()
                                        ),
                                    ),
                                  );
                                }
                              }}
                              className="h-4 w-4 accent-ember-primary"
                            />
                            <span className="truncate">{preset.name}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase text-ember-muted">
                Food Items &amp; Qty
              </span>
              <div className="flex flex-wrap gap-1.5">
                {selectedMeals.map((mCode) => {
                  const info = FUNCTION_MEAL_SESSIONS.find((x) => x.code === mCode)!;
                  return (
                    <button
                      key={mCode}
                      type="button"
                      onClick={() =>
                        setDraftItems((prev) => [...prev, emptyOrderItem(mCode, guestCount || '100')])
                      }
                      className="btn-sm-secondary"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>{info.shortLabel} Item</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {draftItems.length > 0 && (
              <div className="divide-y divide-ember-border/60 overflow-hidden rounded-xl border border-ember-border/80 bg-[#FAF7F2]">
                {draftItems.map((row) => (
                  <div key={row.key} className="space-y-1.5 p-2">
                    <div className="flex items-center gap-1.5">
                      <select
                        aria-label="Meal session"
                        value={row.meal}
                        onChange={(e) =>
                          setDraftItems((prev) =>
                            prev.map((r) =>
                              r.key === row.key
                                ? { ...r, meal: e.target.value as FunctionMealSession }
                                : r,
                            ),
                          )
                        }
                        className="h-8 w-[84px] shrink-0 rounded-lg border border-ember-border bg-white px-1.5 text-[11px] font-medium text-ember-text"
                      >
                        {FUNCTION_MEAL_SESSIONS.map((m) => (
                          <option key={m.code} value={m.code}>
                            {m.shortLabel}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        placeholder="Food Item *"
                        value={row.itemName}
                        onChange={(e) =>
                          setDraftItems((prev) =>
                            prev.map((r) => (r.key === row.key ? { ...r, itemName: e.target.value } : r)),
                          )
                        }
                        className="h-8 min-w-0 flex-1 rounded-lg border border-ember-border bg-white px-2.5 text-xs font-medium text-ember-text"
                        required
                      />
                      <button
                        type="button"
                        aria-label="Remove item"
                        onClick={() => setDraftItems((prev) => prev.filter((r) => r.key !== row.key))}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-ember-error/30 bg-white text-ember-error hover:bg-ember-error/5"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-3 items-center gap-1.5 sm:grid-cols-[1fr_92px_1fr_auto]">
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.001"
                        min="0.001"
                        placeholder="Qty *"
                        value={row.quantity}
                        onKeyDown={(e) => {
                          if (['e', 'E', '+', '-'].includes(e.key)) e.preventDefault();
                        }}
                        onChange={(e) =>
                          setDraftItems((prev) =>
                            prev.map((r) => (r.key === row.key ? { ...r, quantity: e.target.value } : r)),
                          )
                        }
                        className="h-8 w-full rounded-lg border border-ember-border bg-white px-2 text-xs text-ember-text"
                        required
                      />
                      <select
                        aria-label="Unit"
                        value={row.unitLabel}
                        onChange={(e) =>
                          setDraftItems((prev) =>
                            prev.map((r) => (r.key === row.key ? { ...r, unitLabel: e.target.value } : r)),
                          )
                        }
                        className="h-8 w-full rounded-lg border border-ember-border bg-white px-1.5 text-xs text-ember-text"
                      >
                        {FUNCTION_UNIT_OPTIONS.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        min="0"
                        placeholder="Price ₹"
                        value={row.unitPrice}
                        onKeyDown={(e) => {
                          if (['e', 'E', '+', '-'].includes(e.key)) e.preventDefault();
                        }}
                        onChange={(e) =>
                          setDraftItems((prev) =>
                            prev.map((r) => (r.key === row.key ? { ...r, unitPrice: e.target.value } : r)),
                          )
                        }
                        className="h-8 w-full rounded-lg border border-ember-border bg-white px-2 text-xs text-ember-text"
                      />
                      <span className="num-cell col-span-3 text-right text-xs font-bold text-ember-primary sm:col-span-1 sm:min-w-[74px]">
                        {(Number(row.quantity) || 0) > 0 && (Number(row.unitPrice) || 0) > 0
                          ? `= ${formatCurrency((Number(row.quantity) || 0) * (Number(row.unitPrice) || 0))}`
                          : '—'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <label htmlFor="fn-agreed-total" className="block text-xs font-semibold">
              Agreed Total (₹){' '}
              {itemsEstimatedTotal > 0 ? `(Items sum: ${formatCurrency(itemsEstimatedTotal)})` : '(Optional)'}
            </label>
            <input
              id="fn-agreed-total"
              type="number" inputMode="decimal"
              step="0.01"
              min="0"
              placeholder={itemsEstimatedTotal > 0 ? String(itemsEstimatedTotal) : '0.00'}
              value={agreedTotal}
              onChange={(e) => {
                setAgreedTotal(e.target.value);
                if (fieldErrors.agreedTotal) setFieldErrors((p) => ({ ...p, agreedTotal: '' }));
              }}
              className="input-field mt-1 w-full"
            />
            {fieldErrors.agreedTotal && (
              <p role="alert" className="mt-1 text-xs font-medium text-ember-primary">
                {fieldErrors.agreedTotal}
              </p>
            )}
            {fieldErrors.items && (
              <p role="alert" className="mt-1 text-xs font-medium text-ember-primary">
                {fieldErrors.items}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div>
              <label htmlFor="fn-advance-amount" className="block text-xs font-semibold">
                Advance Amount (₹) (Optional)
              </label>
              <input
                id="fn-advance-amount"
                type="number" inputMode="decimal"
                step="0.01"
                min="0"
                placeholder="0.00"
                value={advanceAmount}
                onChange={(e) => {
                  setAdvanceAmount(e.target.value);
                  if (fieldErrors.advanceAmount) setFieldErrors((p) => ({ ...p, advanceAmount: '' }));
                }}
                className="input-field mt-1 w-full"
              />
              {fieldErrors.advanceAmount && (
                <p role="alert" className="mt-1 text-xs font-medium text-ember-primary">
                  {fieldErrors.advanceAmount}
                </p>
              )}
            </div>
            {Number(advanceAmount) > 0 && (
              <div>
                <label htmlFor="fn-advance-method" className="block text-xs font-semibold">
                  Advance Payment Mode
                </label>
                <select
                  id="fn-advance-method"
                  value={advancePaymentMethod}
                  onChange={(e) => setAdvancePaymentMethod(e.target.value as PaymentMethod)}
                  className="input-field mt-1 w-full"
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={createMutation.isPending} className="btn-primary">
              Create Order
            </button>
          </div>
        </form>
      </Modal>

      {/* Order Details, Items, Payments, Status & Individual Order Report Modal */}
      <Modal
        open={Boolean(detailOrderId)}
        title={reportMode ? `Order Report: ${detailOrder?.customerName ?? ''}` : `Function Order: ${detailOrder?.customerName ?? ''}`}
        onClose={() => {
          setDetailOrderId(null);
          setReportMode(false);
          if (searchParams.has('orderId')) {
            setSearchParams({});
          }
        }}
      >
        {detailQuery.isLoading && <LoadingState />}
        {detailOrder && (
          <div className="space-y-5 text-sm">
            <div className="no-print flex flex-wrap items-center justify-end gap-2 border-b border-ember-border/60 pb-3">
              <Link
                to={`/functions/${detailOrder.id}`}
                className="btn-sm-secondary"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Function Sheet</span>
              </Link>
              {detailOrder.status !== 'CANCELLED' && (
                <button
                  type="button"
                  onClick={() => openEditOrderModal(detailOrder)}
                  className="btn-sm-secondary"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span>Edit Order</span>
                </button>
              )}
              <button type="button" onClick={printToPdf} className="btn-sm-secondary">
                <Printer className="h-3.5 w-3.5" />
                <span>Print</span>
              </button>
            </div>

            <div className="grid gap-2 sm:grid-cols-2 rounded-lg border border-ember-border bg-ember-cream/25 p-3">
              <div>
                Customer: <strong>{detailOrder.customerName}</strong> ({detailOrder.customerPhone})
              </div>
              <div>
                Status: <strong>{detailOrder.status}</strong>
              </div>
              <div>
                Event: <strong>{detailOrder.eventType === 'OTHER' ? detailOrder.customEventType : detailOrder.eventType}</strong> on{' '}
                <strong>{formatDateDisplay(detailOrder.eventDate)}</strong>
              </div>
              <div>
                Location: <strong>{detailOrder.eventLocation}</strong> ({detailOrder.guestCount} guests)
              </div>
              <div>
                Agreed Total: <strong>{formatCurrency(detailOrder.agreedTotal)}</strong>
              </div>
              <div>
                Paid: <strong className="text-ember-success">{formatCurrency(detailOrder.totalPaid)}</strong>{' '}
                | Balance:{' '}
                <strong className="text-ember-primary">
                  {formatCurrency(detailOrder.outstandingBalance)}
                </strong>
              </div>
              {detailOrder.notes && (
                <div className="sm:col-span-2">
                  Notes: <strong>{detailOrder.notes}</strong>
                </div>
              )}
            </div>

            {/* Status Actions */}
            {detailOrder.status !== 'CANCELLED' &&
              detailOrder.status !== 'COMPLETED' &&
              !(Number(detailOrder.totalPaid) > 0 && Number(detailOrder.outstandingBalance) === 0) && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold uppercase text-ember-muted">Update Status:</span>
                {(['CONFIRMED', 'COMPLETED'] as FunctionOrderStatus[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    disabled={detailOrder.status === st || statusMutation.isPending}
                    onClick={() => statusMutation.mutate({ id: detailOrder.id, status: st })}
                    className={detailOrder.status === st ? 'btn-sm-primary' : 'btn-sm-secondary'}
                  >
                    {st}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setCancelConfirmOrder(detailOrder)}
                  className="btn-sm-secondary border-ember-accent text-ember-primary"
                >
                  Cancel Order
                </button>
              </div>
            )}

            {/* Menu Items Grouped by Tiffin / Lunch / Dinner */}
            <div className="space-y-3">
              <h4 className="font-bold">Menu Items ({detailOrder.items?.length ?? 0})</h4>
              {groupItemsByMeal(detailOrder.items ?? []).map((group) => {
                const hasPricing = group.items.some((it) => Boolean(it.unitPrice));
                return (
                <div key={group.meal} className="overflow-hidden rounded-xl border border-ember-border/80">
                  <div className="bg-[#FAF7F2] px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-ember-primary">
                    {group.label} ({group.items.length})
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="table-header">
                        <tr>
                          <th className="px-2.5 py-2">Item</th>
                          <th className="px-2.5 py-2 text-right">Qty</th>
                          {hasPricing && <th className="px-2.5 py-2 text-right">Price</th>}
                          {hasPricing && <th className="px-2.5 py-2 text-right">Total</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-ember-border/60">
                        {group.items.map((it) => (
                          <tr key={it.id}>
                            <td className="px-2.5 py-2 font-semibold">{it.displayName}</td>
                            <td className="num-cell px-2.5 py-2 text-right">
                              {formatQty(it.quantity)} {it.unitLabel}
                            </td>
                            {hasPricing && (
                              <td className="num-cell px-2.5 py-2 text-right">
                                {it.unitPrice ? formatCurrency(it.unitPrice) : '—'}
                              </td>
                            )}
                            {hasPricing && (
                              <td className="num-cell px-2.5 py-2 text-right font-bold">
                                {it.lineTotal ? formatCurrency(it.lineTotal) : '—'}
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
                );
              })}

            </div>

            {/* Payments History */}
            <div>
              <h4 className="mb-2 font-bold">Payment History ({detailOrder.payments?.length ?? 0})</h4>
              {(detailOrder.payments?.length ?? 0) === 0 ? (
                <p className="text-xs text-ember-muted">No payments recorded yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="table-header">
                      <tr>
                        <th className="px-2 py-2">Date</th>
                        <th className="px-2 py-2">Type</th>
                        <th className="px-2 py-2">Method</th>
                        <th className="px-2 py-2 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-ember-border/60">
                      {detailOrder.payments?.map((p) => (
                        <tr key={p.id}>
                          <td className="px-2 py-2">{formatDateDisplay(p.paymentDate)}</td>
                          <td className="px-2 py-2">{p.paymentType}</td>
                          <td className="px-2 py-2">{p.paymentMethod}</td>
                          <td className="num-cell px-2 py-2 text-right font-bold text-ember-success">
                            {formatCurrency(p.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Record Payment Modal */}
      <Modal
        open={Boolean(payOrder)}
        title={`Record Payment: ${payOrder?.customerName ?? ''}`}
        onClose={() => setPayOrder(null)}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            paymentMutation.mutate();
          }}
          className="space-y-4"
        >
          <p className="text-sm">
            Outstanding Balance: <strong>{formatCurrency(payOrder?.outstandingBalance)}</strong>
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              type="number" inputMode="decimal"
              step="0.01"
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
              className="input-field"
              required
            />
            <select
              value={payType}
              onChange={(e) => setPayType(e.target.value as FunctionPaymentType)}
              className="input-field"
            >
              {PAYMENT_TYPES.map((pt) => (
                <option key={pt} value={pt}>
                  {pt}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={payDate}
              onChange={(e) => setPayDate(e.target.value)}
              className="input-field"
              required
            />
            <select
              value={payMethod}
              onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
              className="input-field"
            >
              {PAYMENT_METHODS.map((pm) => (
                <option key={pm} value={pm}>
                  {pm}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPayOrder(null)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={paymentMutation.isPending} className="btn-primary">
              Record Payment
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(cancelConfirmOrder)}
        title="Cancel Function Order?"
        message={`Cancel order for ${cancelConfirmOrder?.customerName ?? ''}? Cancelled orders cannot accept new items or payments.`}
        confirmLabel="Cancel Order"
        destructive
        loading={statusMutation.isPending}
        onCancel={() => setCancelConfirmOrder(null)}
        onConfirm={() =>
          cancelConfirmOrder &&
          statusMutation.mutate({ id: cancelConfirmOrder.id, status: 'CANCELLED' })
        }
      />

      {/* Edit Function Order Modal */}
      <Modal
        open={editOrderOpen}
        title={`Edit Order: ${detailOrder?.customerName ?? ''}`}
        onClose={() => {
          setEditOrderOpen(false);
          setEditFieldErrors({});
        }}
      >
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (!detailOrder) return;
            const parsed = updateOrderFormSchema.safeParse({
              eventDate: editEventDate,
              eventLocation: editEventLocation,
              guestCount: editGuestCount,
              agreedTotal: editAgreedTotal,
              notes: editNotes,
            });
            if (!parsed.success) {
              const nextErrors: Record<string, string> = {};
              for (const issue of parsed.error.issues) {
                const key = String(issue.path[0] ?? 'form');
                if (!nextErrors[key]) nextErrors[key] = issue.message;
              }
              setEditFieldErrors(nextErrors);
              const firstMsg = Object.values(nextErrors)[0];
              if (firstMsg) showToast(firstMsg, 'error');
              return;
            }

            const payload: {
              id: string;
              eventDate?: string;
              eventLocation?: string;
              guestCount?: number;
              agreedTotal?: string;
              notes?: string | null;
              newItems: OrderItemDraft[];
              extraAdvance?: string;
              advanceMethod: PaymentMethod;
            } = {
              id: detailOrder.id,
              newItems: editNewItems,
              advanceMethod: editAdvanceMethod,
            };

            if (parsed.data.eventDate !== detailOrder.eventDate.slice(0, 10)) {
              payload.eventDate = parsed.data.eventDate;
            }
            if (parsed.data.eventLocation !== detailOrder.eventLocation) {
              payload.eventLocation = parsed.data.eventLocation;
            }
            if (parsed.data.guestCount !== detailOrder.guestCount) {
              payload.guestCount = parsed.data.guestCount;
            }
            if (Number(parsed.data.agreedTotal) !== Number(detailOrder.agreedTotal)) {
              payload.agreedTotal = parsed.data.agreedTotal;
            }
            const normalizedNotes = parsed.data.notes?.trim() ? parsed.data.notes.trim() : null;
            if (normalizedNotes !== (detailOrder.notes ?? null)) {
              payload.notes = normalizedNotes;
            }
            if (editExtraAdvance.trim() && Number(editExtraAdvance) > 0) {
              payload.extraAdvance = editExtraAdvance.trim();
            }

            setEditFieldErrors({});
            editMutation.mutate(payload);
          }}
          className="space-y-4"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="edit-fn-event-date" className="block text-xs font-semibold">
                Event Date *
              </label>
              <input
                id="edit-fn-event-date"
                type="date"
                value={editEventDate}
                onChange={(e) => {
                  setEditEventDate(e.target.value);
                  if (editFieldErrors.eventDate)
                    setEditFieldErrors((p) => ({ ...p, eventDate: '' }));
                }}
                className="input-field mt-1 w-full"
                required
              />
              {editFieldErrors.eventDate && (
                <p role="alert" className="mt-1 text-xs font-medium text-ember-primary">
                  {editFieldErrors.eventDate}
                </p>
              )}
            </div>
            <div>
              <label htmlFor="edit-fn-guest-count" className="block text-xs font-semibold">
                Guests *
              </label>
              <input
                id="edit-fn-guest-count"
                type="number" inputMode="numeric"
                min="1"
                value={editGuestCount}
                onChange={(e) => {
                  setEditGuestCount(e.target.value);
                  if (editFieldErrors.guestCount)
                    setEditFieldErrors((p) => ({ ...p, guestCount: '' }));
                }}
                className="input-field mt-1 w-full"
                required
              />
              {editFieldErrors.guestCount && (
                <p role="alert" className="mt-1 text-xs font-medium text-ember-primary">
                  {editFieldErrors.guestCount}
                </p>
              )}
            </div>
          </div>

          <div>
            <label htmlFor="edit-fn-event-location" className="block text-xs font-semibold">
              Event Location *
            </label>
            <input
              id="edit-fn-event-location"
              type="text"
              value={editEventLocation}
              onChange={(e) => {
                setEditEventLocation(e.target.value);
                if (editFieldErrors.eventLocation)
                  setEditFieldErrors((p) => ({ ...p, eventLocation: '' }));
              }}
              className="input-field mt-1 w-full"
              required
            />
            {editFieldErrors.eventLocation && (
              <p role="alert" className="mt-1 text-xs font-medium text-ember-primary">
                {editFieldErrors.eventLocation}
              </p>
            )}
          </div>

          {/* Add New Menu Items inside Edit Order */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase text-ember-muted">
                Add Menu Items ({editNewItems.length})
              </span>
              <button
                type="button"
                onClick={() =>
                  setEditNewItems((prev) => [
                    ...prev,
                    emptyOrderItem('LUNCH', editGuestCount || '100'),
                  ])
                }
                className="btn-sm-secondary"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Item</span>
              </button>
            </div>
            {editNewItems.length > 0 && (
              <div className="divide-y divide-ember-border/60 overflow-hidden rounded-xl border border-ember-border/80 bg-[#FAF7F2]">
                {editNewItems.map((row) => (
                  <div key={row.key} className="space-y-1.5 p-2">
                    <div className="flex items-center gap-1.5">
                      <select
                        aria-label="Meal session"
                        value={row.meal}
                        onChange={(e) =>
                          setEditNewItems((prev) =>
                            prev.map((r) =>
                              r.key === row.key
                                ? { ...r, meal: e.target.value as FunctionMealSession }
                                : r,
                            ),
                          )
                        }
                        className="h-8 w-[84px] shrink-0 rounded-lg border border-ember-border bg-white px-1.5 text-[11px] font-medium text-ember-text"
                      >
                        {FUNCTION_MEAL_SESSIONS.map((m) => (
                          <option key={m.code} value={m.code}>
                            {m.shortLabel}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        placeholder="Food Item *"
                        value={row.itemName}
                        onChange={(e) =>
                          setEditNewItems((prev) =>
                            prev.map((r) => (r.key === row.key ? { ...r, itemName: e.target.value } : r)),
                          )
                        }
                        className="h-8 min-w-0 flex-1 rounded-lg border border-ember-border bg-white px-2.5 text-xs font-medium text-ember-text"
                        required
                      />
                      <button
                        type="button"
                        aria-label="Remove item"
                        onClick={() => setEditNewItems((prev) => prev.filter((r) => r.key !== row.key))}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-ember-error/30 bg-white text-ember-error hover:bg-ember-error/5"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-3 items-center gap-1.5 sm:grid-cols-[1fr_92px_1fr_auto]">
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.001"
                        min="0.001"
                        placeholder="Qty *"
                        value={row.quantity}
                        onKeyDown={(e) => {
                          if (['e', 'E', '+', '-'].includes(e.key)) e.preventDefault();
                        }}
                        onChange={(e) =>
                          setEditNewItems((prev) =>
                            prev.map((r) => (r.key === row.key ? { ...r, quantity: e.target.value } : r)),
                          )
                        }
                        className="h-8 w-full rounded-lg border border-ember-border bg-white px-2 text-xs text-ember-text"
                        required
                      />
                      <select
                        aria-label="Unit"
                        value={row.unitLabel}
                        onChange={(e) =>
                          setEditNewItems((prev) =>
                            prev.map((r) => (r.key === row.key ? { ...r, unitLabel: e.target.value } : r)),
                          )
                        }
                        className="h-8 w-full rounded-lg border border-ember-border bg-white px-1.5 text-xs text-ember-text"
                      >
                        {FUNCTION_UNIT_OPTIONS.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.01"
                        min="0"
                        placeholder="Price ₹"
                        value={row.unitPrice}
                        onKeyDown={(e) => {
                          if (['e', 'E', '+', '-'].includes(e.key)) e.preventDefault();
                        }}
                        onChange={(e) =>
                          setEditNewItems((prev) =>
                            prev.map((r) => (r.key === row.key ? { ...r, unitPrice: e.target.value } : r)),
                          )
                        }
                        className="h-8 w-full rounded-lg border border-ember-border bg-white px-2 text-xs text-ember-text"
                      />
                      <span className="num-cell col-span-3 text-right text-xs font-bold text-ember-primary sm:col-span-1 sm:min-w-[74px]">
                        {(Number(row.quantity) || 0) > 0 && (Number(row.unitPrice) || 0) > 0
                          ? `= ${formatCurrency((Number(row.quantity) || 0) * (Number(row.unitPrice) || 0))}`
                          : '—'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Existing Amount + Advance Amount */}
          <div className="space-y-2.5 rounded-xl border border-ember-border/80 bg-[#FAF7F2] p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-ember-muted">
                Already Paid: <strong className="text-[#3F7658]">{formatCurrency(detailOrder?.totalPaid)}</strong>
              </span>
              <span className="text-ember-muted">
                New Balance:{' '}
                <strong className="text-ember-primary">
                  {formatCurrency(
                    Math.max(
                      0,
                      Number(editAgreedTotal || 0) -
                        Number(detailOrder?.totalPaid || 0) -
                        Number(editExtraAdvance || 0),
                    ),
                  )}
                </strong>
              </span>
            </div>
            <div>
              <label htmlFor="edit-fn-agreed-total" className="block text-xs font-semibold">
                Agreed Total (₹)
              </label>
              <input
                id="edit-fn-agreed-total"
                type="number" inputMode="decimal"
                step="0.01"
                min="0"
                value={editAgreedTotal}
                onChange={(e) => {
                  setEditAgreedTotal(e.target.value);
                  if (editFieldErrors.agreedTotal)
                    setEditFieldErrors((p) => ({ ...p, agreedTotal: '' }));
                }}
                className="input-field mt-1 w-full bg-white"
              />
              {editFieldErrors.agreedTotal && (
                <p role="alert" className="mt-1 text-xs font-medium text-ember-primary">
                  {editFieldErrors.agreedTotal}
                </p>
              )}
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <label htmlFor="edit-fn-extra-advance" className="block text-xs font-semibold">
                  Add Advance Amount (₹) (Optional)
                </label>
                <input
                  id="edit-fn-extra-advance"
                  type="number" inputMode="decimal"
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  value={editExtraAdvance}
                  onChange={(e) => setEditExtraAdvance(e.target.value)}
                  className="input-field mt-1 w-full bg-white"
                />
              </div>
              {Number(editExtraAdvance) > 0 && (
                <div>
                  <label htmlFor="edit-fn-advance-method" className="block text-xs font-semibold">
                    Payment Mode
                  </label>
                  <select
                    id="edit-fn-advance-method"
                    value={editAdvanceMethod}
                    onChange={(e) => setEditAdvanceMethod(e.target.value as PaymentMethod)}
                    className="input-field mt-1 w-full bg-white"
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </div>

          <div>
            <label htmlFor="edit-fn-notes" className="block text-xs font-semibold">
              Notes
            </label>
            <textarea
              id="edit-fn-notes"
              rows={2}
              value={editNotes}
              onChange={(e) => {
                setEditNotes(e.target.value);
                if (editFieldErrors.notes) setEditFieldErrors((p) => ({ ...p, notes: '' }));
              }}
              className="input-field mt-1 w-full"
            />
            {editFieldErrors.notes && (
              <p role="alert" className="mt-1 text-xs font-medium text-ember-primary">
                {editFieldErrors.notes}
              </p>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setEditOrderOpen(false);
                setEditFieldErrors({});
              }}
              className="btn-secondary"
            >
              Cancel
            </button>
            <button type="submit" disabled={editMutation.isPending} className="btn-primary">
              {editMutation.isPending ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteConfirmOrder)}
        title="Delete Function Order"
        message={
          deleteConfirmOrder
            ? Number(deleteConfirmOrder.totalPaid) > 0
              ? `"${deleteConfirmOrder.customerName}" has paid ${formatCurrency(deleteConfirmOrder.totalPaid)}. Orders with payments cannot be deleted, because payment records must be kept. Change the status to Cancelled instead.`
              : `Permanently delete the function order for "${deleteConfirmOrder.customerName}" (${formatDateDisplay(deleteConfirmOrder.eventDate)})? This removes its menu items.`
            : ''
        }
        confirmLabel={
          deleteConfirmOrder && Number(deleteConfirmOrder.totalPaid) > 0
            ? 'OK'
            : deleteMutation.isPending
              ? 'Deleting...'
              : 'Delete Order'
        }
        destructive={!(deleteConfirmOrder && Number(deleteConfirmOrder.totalPaid) > 0)}
        loading={deleteMutation.isPending}
        onConfirm={() => {
          if (!deleteConfirmOrder) return;
          if (Number(deleteConfirmOrder.totalPaid) > 0) {
            setDeleteConfirmOrder(null);
            return;
          }
          deleteMutation.mutate(deleteConfirmOrder.id);
        }}
        onCancel={() => setDeleteConfirmOrder(null)}
      />
      </main>

      {/* Dedicated Functions Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Functions workspace navigation"
        className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-ember-border/80 bg-ember-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-sm lg:hidden"
      >
        <div className="grid grid-cols-4 px-1 py-1">
          <button
            type="button"
            onClick={() => setWorkspaceTab('home')}
            className={`flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[11px] transition-colors ${
              workspaceTab === 'home'
                ? 'font-semibold text-ember-primary'
                : 'font-medium text-ember-muted'
            }`}
          >
            <span
              className={`flex h-7 w-11 items-center justify-center rounded-full ${
                workspaceTab === 'home' ? 'bg-ember-cream/80 text-ember-primary' : ''
              }`}
            >
              <CalendarHeart className="h-[18px] w-[18px]" />
            </span>
            <span>Functions</span>
          </button>

          <button
            type="button"
            onClick={openNewOrderModal}
            className="flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[11px] font-medium text-ember-muted hover:text-ember-primary"
          >
            <span className="flex h-7 w-11 items-center justify-center rounded-full">
              <Plus className="h-[18px] w-[18px]" />
            </span>
            <span>New Order</span>
          </button>

          <button
            type="button"
            onClick={() => setWorkspaceTab('reports')}
            className={`flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[11px] transition-colors ${
              workspaceTab === 'reports'
                ? 'font-semibold text-ember-primary'
                : 'font-medium text-ember-muted'
            }`}
          >
            <span
              className={`flex h-7 w-11 items-center justify-center rounded-full ${
                workspaceTab === 'reports' ? 'bg-ember-cream/80 text-ember-primary' : ''
              }`}
            >
              <BarChart3 className="h-[18px] w-[18px]" />
            </span>
            <span>Reports</span>
          </button>

          <Link
            to="/"
            className="flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 text-[11px] font-medium text-ember-muted hover:text-ember-primary"
          >
            <span className="flex h-7 w-11 items-center justify-center rounded-full">
              <Home className="h-[18px] w-[18px]" />
            </span>
            <span>Daily Hotel</span>
          </Link>
        </div>
      </nav>

      <TamilCalendarModal open={calendarOpen} onClose={() => setCalendarOpen(false)} />
    </div>
  );
}
