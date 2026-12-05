import { useEffect, useState } from 'react';
import { ReceiptText, Truck } from 'lucide-react';
import { PageHeader } from '../components/UiPrimitives';
import { PurchasesPage } from './PurchasesPage';
import { SuppliersPage } from './SuppliersPage';

export type PurchasesSuppliersTab = 'purchases' | 'suppliers';

export function PurchasesAndSuppliersPage({
  initialTab = 'purchases',
}: {
  initialTab?: PurchasesSuppliersTab;
}) {
  const [tab, setTab] = useState<PurchasesSuppliersTab>(initialTab);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <PageHeader
        title="Purchases & Suppliers"
        subtitle="Record vendor bills, returns, and pending payments"
      />

      <div className="grid grid-cols-2 gap-1 rounded-xl border border-ember-border bg-[#FAF7F2] p-1 shadow-xs">
        <button
          type="button"
          onClick={() => setTab('purchases')}
          className={`flex min-h-[42px] items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-colors sm:text-sm ${
            tab === 'purchases'
              ? 'bg-ember-card font-semibold text-ember-primary shadow-sm'
              : 'text-ember-muted hover:text-ember-text'
          }`}
        >
          <ReceiptText className="h-4 w-4 shrink-0" />
          <span>Purchase Bills</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('suppliers')}
          className={`flex min-h-[42px] items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-colors sm:text-sm ${
            tab === 'suppliers'
              ? 'bg-ember-card font-semibold text-ember-primary shadow-sm'
              : 'text-ember-muted hover:text-ember-text'
          }`}
        >
          <Truck className="h-4 w-4 shrink-0" />
          <span>Suppliers</span>
        </button>
      </div>

      <div className="rounded-xl border border-ember-border/80 bg-ember-cream/25 px-3.5 py-2.5 text-xs text-ember-text">
        {tab === 'purchases'
          ? 'Record supplier bills here to update stock and track pending vendor dues.'
          : 'Add your ingredient vendors here and view their total balance due.'}
      </div>

      {tab === 'purchases' ? <PurchasesPage embedded /> : <SuppliersPage embedded />}
    </div>
  );
}
