import React, { useEffect } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, Inbox, Loader2, X } from 'lucide-react';

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3 border-b border-ember-border/80 pb-3.5 sm:mb-5 sm:pb-4">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold tracking-tight text-ember-text sm:text-2xl">{title}</h1>
        {subtitle && <p className="mt-0.5 text-xs text-ember-muted sm:mt-1 sm:text-sm">{subtitle}</p>}
      </div>
      {actions && <div className="no-print flex shrink-0 flex-wrap items-center justify-end gap-2">{actions}</div>}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  accent = 'default',
  icon,
}: {
  label: string;
  value: string;
  hint?: string;
  accent?: 'default' | 'emerald' | 'amber' | 'red';
  icon?: React.ReactNode;
}) {
  const iconTone =
    accent === 'emerald'
      ? 'bg-[#3F7658]/10 text-[#3F7658]'
      : accent === 'amber'
        ? 'bg-[#C58A36]/15 text-[#C58A36]'
        : accent === 'red'
          ? 'bg-[#B9433D]/10 text-[#B9433D]'
          : 'bg-ember-cream text-ember-muted';

  return (
    <div className="card-surface flex h-full flex-col justify-between p-4 transition-colors hover:border-ember-accent/70 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-xs font-medium text-ember-muted">{label}</p>
        {icon && <div className={`shrink-0 rounded-lg p-2 ${iconTone}`}>{icon}</div>}
      </div>
      <div className="mt-2.5 sm:mt-3">
        <p className="num-cell break-words text-xl font-semibold tracking-tight text-ember-text sm:text-2xl">
          {value}
        </p>
        {hint && <p className="mt-1.5 text-xs text-ember-muted">{hint}</p>}
      </div>
    </div>
  );
}

export function StatusBadge({
  status,
  tone = 'neutral',
}: {
  status: string;
  tone?: 'neutral' | 'green' | 'amber' | 'red' | 'blue';
}) {
  const styles: Record<string, string> = {
    neutral: 'bg-ember-cream/60 text-ember-muted border-ember-border',
    green: 'bg-[#3F7658]/10 text-[#3F7658] border-[#3F7658]/25',
    amber: 'bg-[#C58A36]/12 text-[#9A6A24] border-[#C58A36]/30',
    red: 'bg-[#B9433D]/10 text-[#B9433D] border-[#B9433D]/25',
    blue: 'bg-ember-cream text-ember-text border-ember-border',
  };
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${styles[tone]}`}
    >
      {status}
    </span>
  );
}

export function FormField({
  label,
  required,
  error,
  hint,
  children,
}: {
  label: string;
  required?: boolean;
  error?: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="block text-xs font-bold uppercase tracking-wide text-ember-muted">
        {label} {required && <span className="text-ember-primary">*</span>}
      </label>
      <div className="mt-1">{children}</div>
      {hint && !error && <p className="mt-1 text-xs text-ember-muted">{hint}</p>}
      {error && <p className="mt-1 text-xs font-semibold text-ember-primary">{error}</p>}
    </div>
  );
}

export function PaginationBar({
  page,
  totalPages,
  total,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  total: number;
  onPageChange: (nextPage: number) => void;
}) {
  if (totalPages <= 1 && total === 0) return null;
  return (
    <div className="no-print mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ember-border bg-ember-card px-4 py-3 text-sm">
      <p className="text-xs font-medium text-ember-muted">
        Showing page <strong className="text-ember-text">{page}</strong> of{' '}
        <strong className="text-ember-text">{Math.max(1, totalPages)}</strong> ({total} total
        records)
      </p>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="btn-sm-secondary"
        >
          <ChevronLeft className="h-4 w-4" />
          <span>Previous</span>
        </button>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="btn-sm-secondary"
        >
          <span>Next</span>
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

export function LoadingState({ message = 'Loading data...' }: { message?: string }) {
  return (
    <div className="card-surface flex flex-col items-center justify-center gap-3 p-12 text-ember-muted">
      <Loader2 className="h-6 w-6 animate-spin text-ember-primary" />
      <span className="text-sm font-medium">{message}</span>
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-ember-accent bg-ember-primary/5 p-8 text-center">
      <AlertTriangle className="h-6 w-6 text-ember-primary" />
      <p className="text-sm font-semibold text-ember-text">{message}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="btn-primary">
          Retry
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-ember-border bg-ember-cream/25 p-10 text-center">
      <Inbox className="h-7 w-7 text-ember-secondary" />
      <p className="text-base font-semibold text-ember-text">{title}</p>
      {description && <p className="max-w-md text-sm text-ember-muted">{description}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function Modal({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-ember-text/45 p-2 sm:p-4 backdrop-blur-[1px]"
    >
      <div className="max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-xl border border-ember-border bg-ember-card p-4 shadow-xl sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-2 border-b border-ember-border pb-3">
          <h2 className="min-w-0 text-base font-bold text-ember-text sm:text-lg">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg p-1.5 text-ember-muted hover:bg-ember-cream/50 hover:text-ember-text"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  destructive = false,
  loading = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  useEffect(() => {
    if (!open || loading) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, loading, onCancel]);

  if (!open) return null;
  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-ember-text/45 p-3 sm:p-4 backdrop-blur-[1px]"
    >
      <div className="w-full max-w-md rounded-xl border border-ember-border bg-ember-card p-4 shadow-xl sm:p-6">
        <h3 className="text-base font-bold text-ember-text sm:text-lg">{title}</h3>
        <p className="mt-2 text-sm text-ember-muted">{message}</p>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
          <button type="button" disabled={loading} onClick={onCancel} className="btn-secondary">
            Cancel
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className={`rounded-lg px-4 py-2.5 text-sm font-semibold text-white transition-colors disabled:opacity-50 ${
              destructive
                ? 'bg-red-700 hover:bg-red-800'
                : 'bg-ember-primary hover:bg-ember-primary-hover'
            }`}
          >
            {loading ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
