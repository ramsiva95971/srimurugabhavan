import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Plus } from 'lucide-react';
import {
  apiRequest,
  getApiErrorMessage,
  getApiValidationDetails,
  newIdempotencyKey,
} from '../lib/api';
import { formatCurrency } from '../lib/format';
import { useToast } from '../lib/toast';
import type { Supplier } from '../lib/types';
import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  LoadingState,
  Modal,
  PageHeader,
  StatusBadge,
} from '../components/UiPrimitives';

export function SuppliersPage({ embedded = false }: { embedded?: boolean }) {
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [onlyOutstanding, setOnlyOutstanding] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Supplier | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [deactivateTarget, setDeactivateTarget] = useState<Supplier | null>(null);

  const suppliersQuery = useQuery({
    queryKey: ['suppliers', search, onlyOutstanding],
    queryFn: () => {
      const params = new URLSearchParams({ limit: '100' });
      if (search.trim()) params.set('search', search.trim());
      if (onlyOutstanding) params.set('hasOutstanding', 'true');
      return apiRequest<Supplier[]>(`/purchases/suppliers?${params.toString()}`);
    },
  });

  const saveMutation = useMutation({
    mutationFn: () => {
      const body = JSON.stringify({
        name,
        phone: phone || null,
        address: address || null,
        gstNumber: gstNumber || null,
      });
      if (editing) {
        return apiRequest<Supplier>(`/purchases/suppliers/${editing.id}`, {
          method: 'PATCH',
          body,
        });
      }
      return apiRequest<Supplier>('/purchases/suppliers', {
        method: 'POST',
        idempotencyKey: newIdempotencyKey(),
        body,
      });
    },
    onSuccess: () => {
      showToast(editing ? 'Supplier updated' : 'Supplier added');
      setModalOpen(false);
      setEditing(null);
      setName('');
      setPhone('');
      setAddress('');
      setGstNumber('');
      setFieldErrors({});
      void queryClient.invalidateQueries({ queryKey: ['suppliers'] });
    },
    onError: (err) => {
      const { fieldErrors: mapped } = getApiValidationDetails(err);
      if (Object.keys(mapped).length > 0) {
        setFieldErrors(mapped);
      }
      showToast(getApiErrorMessage(err, 'Failed to save supplier'), 'error');
    },
  });

  const toggleActiveMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      apiRequest<Supplier>(`/purchases/suppliers/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive }),
      }),
    onSuccess: () => {
      setDeactivateTarget(null);
      showToast('Supplier status updated');
      void queryClient.invalidateQueries({ queryKey: ['suppliers'] });
    },
  });

  const suppliers = suppliersQuery.data?.data ?? [];

  const addSupplierButton = (
    <button
      type="button"
      onClick={() => {
        setEditing(null);
        setName('');
        setPhone('');
        setAddress('');
        setGstNumber('');
        setModalOpen(true);
      }}
      className="btn-primary"
    >
      <Plus className="h-4 w-4" />
      <span>Add Supplier</span>
    </button>
  );

  return (
    <div>
      {!embedded ? (
        <PageHeader
          title="Suppliers"
          subtitle="Contacts and open balances"
          actions={addSupplierButton}
        />
      ) : (
        <div className="mb-4 flex justify-end">{addSupplierButton}</div>
      )}

      <div className="card-surface mb-6 flex flex-wrap items-center gap-4 p-4">
        <input
          type="text"
          placeholder="Search supplier name or phone..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="input-field w-full sm:w-64"
        />
        <label className="flex items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            checked={onlyOutstanding}
            onChange={(e) => setOnlyOutstanding(e.target.checked)}
          />
          <span>Only with outstanding balance</span>
        </label>
      </div>

      {suppliersQuery.isLoading && <LoadingState />}
      {suppliersQuery.isError && <ErrorState message="Failed to load suppliers" />}
      {!suppliersQuery.isLoading && suppliers.length === 0 && (
        <EmptyState title="No suppliers found" description="Add a supplier to start recording purchase bills." />
      )}

      {suppliers.length > 0 && (
        <>
          {/* Mobile Card List */}
          <div className="space-y-3 md:hidden">
            {suppliers.map((s) => (
              <div key={s.id} className="card-surface space-y-3 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-ember-text">{s.name}</p>
                    <p className="text-xs text-ember-muted">
                      {s.phone ?? 'No phone'} {s.gstNumber ? `· GST: ${s.gstNumber}` : ''}
                    </p>
                  </div>
                  <StatusBadge
                    status={s.isActive ? 'Active' : 'Inactive'}
                    tone={s.isActive ? 'green' : 'neutral'}
                  />
                </div>
                <div className="flex items-center justify-between rounded-lg bg-ember-bg px-3 py-2 text-xs">
                  <span className="text-ember-muted">Outstanding</span>
                  <span className="num-cell font-bold text-ember-error">
                    {formatCurrency(s.outstandingBalance)}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(s);
                      setName(s.name);
                      setPhone(s.phone ?? '');
                      setAddress(s.address ?? '');
                      setGstNumber(s.gstNumber ?? '');
                      setModalOpen(true);
                    }}
                    className="btn-sm-secondary flex-1"
                  >
                    Edit
                  </button>
                  {s.isActive && (
                    <button
                      type="button"
                      onClick={() => setDeactivateTarget(s)}
                      className="btn-sm-secondary flex-1 border-ember-error/30 text-ember-error"
                    >
                      Deactivate
                    </button>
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
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3">GST</th>
                <th className="px-4 py-3 text-right">Outstanding</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ember-border/60">
              {suppliers.map((s) => (
                <tr key={s.id}>
                  <td className="px-4 py-3 font-semibold">{s.name}</td>
                  <td className="px-4 py-3">{s.phone ?? '—'}</td>
                  <td className="px-4 py-3">{s.gstNumber ?? '—'}</td>
                  <td className="px-4 py-3 text-right font-bold text-ember-error">
                    {formatCurrency(s.outstandingBalance)}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge
                      status={s.isActive ? 'Active' : 'Inactive'}
                      tone={s.isActive ? 'green' : 'neutral'}
                    />
                  </td>
                  <td className="px-4 py-3 text-right space-x-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(s);
                        setName(s.name);
                        setPhone(s.phone ?? '');
                        setAddress(s.address ?? '');
                        setGstNumber(s.gstNumber ?? '');
                        setModalOpen(true);
                      }}
                      className="rounded-lg border border-ember-border px-3 py-1 text-xs font-semibold"
                    >
                      Edit
                    </button>
                    {s.isActive && (
                      <button
                        type="button"
                        onClick={() => setDeactivateTarget(s)}
                        className="rounded-lg border border-ember-error/30 px-3 py-1 text-xs font-semibold text-ember-error"
                      >
                        Deactivate
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </>
      )}

      <Modal
        open={modalOpen}
        title={editing ? 'Edit Supplier' : 'Add Supplier'}
        onClose={() => {
          setModalOpen(false);
          setFieldErrors({});
        }}
      >
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            const nextErrors: Record<string, string> = {};
            if (!name.trim()) nextErrors.name = 'Supplier name is required';
            if (phone.trim() && phone.trim().length < 5) {
              nextErrors.phone = 'Phone number must be at least 5 characters';
            }
            if (Object.keys(nextErrors).length > 0) {
              setFieldErrors(nextErrors);
              showToast(Object.values(nextErrors)[0], 'error');
              return;
            }
            setFieldErrors({});
            saveMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label htmlFor="sup-name" className="block text-xs font-semibold">
              Supplier Name *
            </label>
            <input
              id="sup-name"
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (fieldErrors.name) setFieldErrors((p) => ({ ...p, name: '' }));
              }}
              className="mt-1 w-full rounded-lg border border-ember-border px-3 py-2 text-sm"
              required
            />
            {fieldErrors.name && (
              <p role="alert" className="mt-1 text-xs font-medium text-ember-primary">
                {fieldErrors.name}
              </p>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="sup-phone" className="block text-xs font-semibold">
                Phone
              </label>
              <input
                id="sup-phone"
                type="text"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  if (fieldErrors.phone) setFieldErrors((p) => ({ ...p, phone: '' }));
                }}
                className="mt-1 w-full rounded-lg border border-ember-border px-3 py-2 text-sm"
              />
              {fieldErrors.phone && (
                <p role="alert" className="mt-1 text-xs font-medium text-ember-primary">
                  {fieldErrors.phone}
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold">GST Number</label>
              <input
                type="text"
                value={gstNumber}
                onChange={(e) => setGstNumber(e.target.value)}
                className="mt-1 w-full rounded-lg border border-ember-border px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold">Address</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="mt-1 w-full rounded-lg border border-ember-border px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border px-4 py-2 text-sm font-semibold">
              Cancel
            </button>
            <button type="submit" disabled={saveMutation.isPending} className="rounded-lg bg-ember-primary hover:bg-ember-primary-hover px-4 py-2 text-sm font-semibold text-white">
              Save
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deactivateTarget)}
        title="Deactivate Supplier?"
        message={`Deactivate "${deactivateTarget?.name ?? ''}"? Existing purchase bills and payment history will be preserved.`}
        confirmLabel="Deactivate"
        destructive
        loading={toggleActiveMutation.isPending}
        onCancel={() => setDeactivateTarget(null)}
        onConfirm={() =>
          deactivateTarget &&
          toggleActiveMutation.mutate({ id: deactivateTarget.id, isActive: false })
        }
      />
    </div>
  );
}
