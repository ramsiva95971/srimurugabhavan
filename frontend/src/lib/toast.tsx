import React, { createContext, useCallback, useContext, useState } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

type ToastKind = 'success' | 'error' | 'info';

interface ToastItem {
  id: string;
  kind: ToastKind;
  message: string;
}

interface ToastContextValue {
  showToast: (message: string, kind?: ToastKind) => void;
}

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const showToast = useCallback((message: string, kind: ToastKind = 'success') => {
    const id = crypto.randomUUID();
    setToasts((prev) => [...prev, { id, kind, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  }, []);

  const dismiss = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div className="no-print pointer-events-none fixed bottom-20 left-3 right-3 z-50 flex flex-col gap-2 sm:left-auto sm:right-5 sm:max-w-md lg:bottom-5">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-center gap-3 rounded-xl border px-4 py-3 text-sm font-medium shadow-md ${
              t.kind === 'success'
                ? 'border-[#3F7658]/30 bg-[#3F7658]/10 text-[#29211E]'
                : t.kind === 'error'
                  ? 'border-[#B9433D]/30 bg-[#B9433D]/10 text-[#29211E]'
                  : 'border-ember-border bg-ember-card text-ember-text'
            }`}
          >
            {t.kind === 'success' && <CheckCircle2 className="h-5 w-5 shrink-0 text-[#3F7658]" />}
            {t.kind === 'error' && <AlertCircle className="h-5 w-5 shrink-0 text-[#B9433D]" />}
            {t.kind === 'info' && <Info className="h-5 w-5 shrink-0 text-ember-muted" />}
            <span className="flex-1">{t.message}</span>
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              className="rounded p-1 hover:bg-black/5"
              aria-label="Dismiss notification"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}
