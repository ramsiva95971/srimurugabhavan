import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Copy, Eye, EyeOff, KeyRound, MessageSquare, Plus, Send } from 'lucide-react';
import {
  apiRequest,
  getApiErrorMessage,
  getApiValidationDetails,
  getStoredAuth,
  newIdempotencyKey,
  setStoredAuth,
} from '../lib/api';
import { useToast } from '../lib/toast';
import type { ExpenseCategory, OwnerProfile, RestaurantProfile } from '../lib/types';
import { LoadingState, PageHeader, StatusBadge } from '../components/UiPrimitives';

export function SettingsPage() {
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const [waToken, setWaToken] = useState('');
  const [waPhoneId, setWaPhoneId] = useState('');
  const [waToPhone, setWaToPhone] = useState('');
  const [waTemplate, setWaTemplate] = useState('');
  const [waDailyTime, setWaDailyTime] = useState('22:05');
  const [showWaToken, setShowWaToken] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [credErrors, setCredErrors] = useState<Record<string, string>>({});

  const whatsappConfigQuery = useQuery({
    queryKey: ['settings-whatsapp-config'],
    queryFn: () =>
      apiRequest<{
        phoneNumberId: string;
        recipientPhone: string;
        templateName: string;
        dailyTime: string;
        hasAccessToken: boolean;
        accessTokenMasked: string;
        verification: {
          working: boolean;
          reason: string;
          displayPhoneNumber?: string;
          verifiedName?: string;
        };
      }>('/whatsapp/config'),
  });

  useEffect(() => {
    const cfg = whatsappConfigQuery.data?.data;
    if (!cfg) return;
    setWaPhoneId(cfg.phoneNumberId);
    setWaToPhone(cfg.recipientPhone);
    setWaTemplate(cfg.templateName);
    setWaDailyTime(cfg.dailyTime || '22:05');
  }, [whatsappConfigQuery.data]);

  const saveWhatsAppConfigMutation = useMutation({
    mutationFn: () =>
      apiRequest<{
        verification: { working: boolean; reason: string };
      }>('/whatsapp/config', {
        method: 'PUT',
        body: JSON.stringify({
          ...(waToken.trim() ? { accessToken: waToken.trim() } : {}),
          phoneNumberId: waPhoneId.trim(),
          recipientPhone: waToPhone.trim(),
          templateName: waTemplate.trim(),
          dailyTime: waDailyTime,
        }),
      }),
    onSuccess: (res) => {
      setWaToken('');
      void queryClient.invalidateQueries({ queryKey: ['settings-whatsapp-config'] });
      void queryClient.invalidateQueries({ queryKey: ['settings-whatsapp-preview'] });
      if (res.data.verification.working) {
        showToast('WhatsApp connected & verified (100% working)!');
      } else {
        showToast(`Saved, but check failed: ${res.data.verification.reason}`, 'error');
      }
    },
    onError: (err) => {
      showToast(getApiErrorMessage(err, 'Failed to save WhatsApp settings'), 'error');
    },
  });

  const whatsappPreviewQuery = useQuery({
    queryKey: ['settings-whatsapp-preview'],
    queryFn: () =>
      apiRequest<{
        dateIso: string;
        text: string;
        configured: boolean;
        dailyTime: string;
        recipientMasked: string | null;
      }>('/whatsapp/preview'),
  });

  const sendWhatsAppTestMutation = useMutation({
    mutationFn: async () => {
      if (waPhoneId.trim() && waToPhone.trim()) {
        await apiRequest('/whatsapp/config', {
          method: 'PUT',
          body: JSON.stringify({
            ...(waToken.trim() ? { accessToken: waToken.trim() } : {}),
            phoneNumberId: waPhoneId.trim(),
            recipientPhone: waToPhone.trim(),
            templateName: waTemplate.trim(),
            dailyTime: waDailyTime,
          }),
        });
        setWaToken('');
        void queryClient.invalidateQueries({ queryKey: ['settings-whatsapp-config'] });
      }
      return apiRequest<{ messageId?: string; to?: string; mode?: 'template' | 'text'; dateIso: string }>('/whatsapp/send-test', {
        method: 'POST',
        body: JSON.stringify(waToPhone.trim() ? { toPhone: waToPhone.trim() } : {}),
      });
    },
    onSuccess: (res) => {
      const target = res.data.to || waToPhone.trim();
      if (res.data.mode === 'template') {
        showToast(`Template test sent to ${target}!`);
      } else {
        showToast(
          `Text sent to ${target}! If not received, enter Template Name (e.g. hello_world) or message your Business number first.`,
        );
      }
    },
    onError: (err) => {
      showToast(getApiErrorMessage(err, 'Failed to send WhatsApp message'), 'error');
    },
  });

  const profileQuery = useQuery({
    queryKey: ['settings-profile'],
    queryFn: () =>
      apiRequest<{ owner: OwnerProfile; restaurant: RestaurantProfile }>('/auth/me'),
  });

  const updateCredentialsMutation = useMutation({
    mutationFn: () =>
      apiRequest<{
        owner: OwnerProfile;
        emailUpdated: boolean;
        passwordUpdated: boolean;
      }>('/auth/credentials', {
        method: 'PATCH',
        body: JSON.stringify({
          currentPassword,
          ...(newEmail.trim() ? { newEmail: newEmail.trim() } : {}),
          ...(newPassword ? { newPassword } : {}),
        }),
      }),
    onSuccess: (res) => {
      setCredErrors({});
      setCurrentPassword('');
      setNewEmail('');
      setNewPassword('');
      const stored = getStoredAuth();
      if (stored) {
        setStoredAuth({ ...stored, owner: res.data.owner });
      }
      void queryClient.invalidateQueries({ queryKey: ['settings-profile'] });
      showToast('Login email / password updated · உள்நுழைவு விவரங்கள் மாற்றப்பட்டது');
    },
    onError: (err) => {
      const { fieldErrors: mapped } = getApiValidationDetails(err);
      if (Object.keys(mapped).length > 0) {
        setCredErrors(mapped);
      }
      showToast(getApiErrorMessage(err, 'Failed to update login credentials'), 'error');
    },
  });

  const healthQuery = useQuery({
    queryKey: ['settings-health'],
    queryFn: () =>
      apiRequest<{ status: string; database: string; uptimeSeconds: number }>('/health', {
        skipAuth: true,
      }),
  });

  const categoriesQuery = useQuery({
    queryKey: ['expense-categories'],
    queryFn: () => apiRequest<ExpenseCategory[]>('/expenses/categories'),
  });

  const createCatMutation = useMutation({
    mutationFn: () =>
      apiRequest('/expenses/categories', {
        method: 'POST',
        idempotencyKey: newIdempotencyKey(),
        body: JSON.stringify({ name: catName, description: catDesc || null }),
      }),
    onSuccess: () => {
      showToast('Expense category added');
      setCatName('');
      setCatDesc('');
      setFieldErrors({});
      void queryClient.invalidateQueries({ queryKey: ['expense-categories'] });
    },
    onError: (err) => {
      const { fieldErrors: mapped } = getApiValidationDetails(err);
      if (Object.keys(mapped).length > 0) {
        setFieldErrors(mapped);
      }
      showToast(getApiErrorMessage(err, 'Failed to add category'), 'error');
    },
  });

  return (
    <div className="mx-auto max-w-4xl space-y-4 sm:space-y-5">
      <PageHeader
        title="Settings"
        subtitle="அமைப்புகள் · Restaurant, WhatsApp & expense categories"
      />

      {profileQuery.isLoading && <LoadingState />}

      {profileQuery.data && (
        <div className="grid gap-6 md:grid-cols-2">
          <div className="card-surface p-5">
            <h2 className="mb-3 text-base font-semibold">Restaurant &amp; Owner Profile</h2>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-ember-muted">Restaurant Name</dt>
                <dd className="font-semibold">{profileQuery.data.data.restaurant.name}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ember-muted">Tamil Name</dt>
                <dd className="font-semibold">{profileQuery.data.data.restaurant.tamilName ?? '—'}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ember-muted">Owner</dt>
                <dd className="font-semibold">{profileQuery.data.data.owner.fullName}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ember-muted">Email</dt>
                <dd className="font-semibold">{profileQuery.data.data.owner.email}</dd>
              </div>
            </dl>
          </div>

          <div className="card-surface p-5">
            <h2 className="mb-3 text-base font-semibold">Backend System Health</h2>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-ember-muted">API Status</dt>
                <dd>
                  <StatusBadge
                    status={healthQuery.data?.data.status ?? 'checking'}
                    tone={healthQuery.data?.data.status === 'ok' ? 'green' : 'amber'}
                  />
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ember-muted">PostgreSQL Database</dt>
                <dd className="font-semibold">{healthQuery.data?.data.database ?? '—'}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ember-muted">Server Uptime</dt>
                <dd className="font-semibold">{healthQuery.data?.data.uptimeSeconds ?? 0}s</dd>
              </div>
            </dl>
          </div>
        </div>
      )}

      {/* Change Login Email & Password Card */}
      <div className="card-surface space-y-3.5 p-5">
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-ember-primary" />
          <div>
            <h2 className="text-base font-semibold">
              Change Login Email &amp; Password · மின்னஞ்சல் &amp; கடவுச்சொல் மாற்றம்
            </h2>
            <p className="text-xs text-ember-muted">
              Update your Gmail / login email or password anytime (leave either new field blank to keep unchanged).
            </p>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            const errs: Record<string, string> = {};
            if (!currentPassword) errs.currentPassword = 'Enter current password';
            if (!newEmail.trim() && !newPassword) {
              errs.newEmail = 'Enter a new email or new password';
            }
            if (newPassword && newPassword.length < 4) {
              errs.newPassword = 'Password must be at least 4 characters';
            }
            if (Object.keys(errs).length > 0) {
              setCredErrors(errs);
              return;
            }
            setCredErrors({});
            updateCredentialsMutation.mutate();
          }}
          className="grid gap-3 sm:grid-cols-3"
        >
          <div>
            <label htmlFor="cred-current-password" className="block text-xs font-semibold text-ember-text">
              Current Password · தற்போதைய கடவுச்சொல் *
            </label>
            <div className="relative mt-1">
              <input
                id="cred-current-password"
                type={showCurrentPassword ? 'text' : 'password'}
                placeholder="Enter current password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="input-field w-full pr-9 text-sm"
              />
              <button
                type="button"
                onClick={() => setShowCurrentPassword((s) => !s)}
                aria-label="Toggle current password visibility"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ember-muted hover:text-ember-text"
              >
                {showCurrentPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {credErrors.currentPassword && (
              <p className="mt-1 text-xs text-ember-error">{credErrors.currentPassword}</p>
            )}
          </div>

          <div>
            <label htmlFor="cred-new-email" className="block text-xs font-semibold text-ember-text">
              New Email / Gmail · புதிய மின்னஞ்சல்
            </label>
            <input
              id="cred-new-email"
              type="email"
              placeholder={profileQuery.data?.data.owner.email ?? 'name@gmail.com'}
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              className="input-field mt-1 w-full text-sm"
            />
            {credErrors.newEmail && (
              <p className="mt-1 text-xs text-ember-error">{credErrors.newEmail}</p>
            )}
          </div>

          <div>
            <label htmlFor="cred-new-password" className="block text-xs font-semibold text-ember-text">
              New Password · புதிய கடவுச்சொல்
            </label>
            <div className="relative mt-1">
              <input
                id="cred-new-password"
                type={showNewPassword ? 'text' : 'password'}
                placeholder="Min 4 characters"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="input-field w-full pr-9 text-sm"
              />
              <button
                type="button"
                onClick={() => setShowNewPassword((s) => !s)}
                aria-label="Toggle new password visibility"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ember-muted hover:text-ember-text"
              >
                {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {credErrors.newPassword && (
              <p className="mt-1 text-xs text-ember-error">{credErrors.newPassword}</p>
            )}
          </div>

          <div className="sm:col-span-3 flex justify-end">
            <button
              type="submit"
              disabled={updateCredentialsMutation.isPending}
              className="btn-primary text-xs"
            >
              {updateCredentialsMutation.isPending
                ? 'Updating... · புதுப்பிக்கிறது...'
                : 'Update Email / Password · மாற்றத்தை சேமி'}
            </button>
          </div>
        </form>
      </div>

      {/* Daily WhatsApp Automation Card */}
      <div className="card-surface space-y-3.5 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-[#25D366]" />
            <h2 className="text-base font-semibold">
              Daily WhatsApp Summary (Auto {whatsappPreviewQuery.data?.data.dailyTime ?? '22:05'} IST)
            </h2>
          </div>
          {(() => {
            const ver = whatsappConfigQuery.data?.data.verification;
            const isWorking = Boolean(ver?.working);
            return (
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                  isWorking
                    ? 'bg-[#3F7658]/15 text-[#3F7658]'
                    : 'bg-ember-error/15 text-ember-error'
                }`}
              >
                <span
                  className={`h-2.5 w-2.5 rounded-full ${
                    isWorking ? 'bg-[#3F7658]' : 'bg-ember-error'
                  }`}
                />
                <span>{isWorking ? 'Working (100%)' : 'Not Working'}</span>
              </span>
            );
          })()}
        </div>

        {whatsappConfigQuery.data?.data.verification && (
          <p
            className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
              whatsappConfigQuery.data.data.verification.working
                ? 'bg-[#3F7658]/10 text-[#3F7658]'
                : 'bg-ember-error/10 text-ember-error'
            }`}
          >
            {whatsappConfigQuery.data.data.verification.reason}
          </p>
        )}

        {/* Owner WhatsApp Credentials Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveWhatsAppConfigMutation.mutate();
          }}
          className="space-y-2.5 rounded-xl border border-ember-border/80 bg-[#FAF7F2] p-3.5"
        >
          <p className="text-xs font-bold uppercase tracking-wider text-ember-muted">
            WhatsApp Cloud API Setup
          </p>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <div>
              <label htmlFor="wa-token" className="block text-xs font-semibold text-ember-text">
                Access Token
              </label>
              <div className="relative mt-1">
                <input
                  id="wa-token"
                  type={showWaToken ? 'text' : 'password'}
                  placeholder={
                    whatsappConfigQuery.data?.data.hasAccessToken
                      ? `Saved (${whatsappConfigQuery.data.data.accessTokenMasked})`
                      : 'Paste Meta Access Token'
                  }
                  value={waToken}
                  onChange={(e) => setWaToken(e.target.value)}
                  className="input-field w-full bg-white pr-9 text-xs"
                />
                <button
                  type="button"
                  onClick={() => setShowWaToken((s) => !s)}
                  aria-label="Toggle access token visibility"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ember-muted hover:text-ember-text"
                >
                  {showWaToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div>
              <label htmlFor="wa-phone-id" className="block text-xs font-semibold text-ember-text">
                Phone Number ID
              </label>
              <input
                id="wa-phone-id"
                type="text"
                placeholder="e.g. 123456789012345"
                value={waPhoneId}
                onChange={(e) => setWaPhoneId(e.target.value)}
                className="input-field mt-1 w-full bg-white text-xs"
                required
              />
            </div>
            <div>
              <label htmlFor="wa-to-phone" className="block text-xs font-semibold text-ember-text">
                To Number (with 91)
              </label>
              <input
                id="wa-to-phone"
                type="tel"
                placeholder="e.g. 919876543210"
                value={waToPhone}
                onChange={(e) => setWaToPhone(e.target.value)}
                className="input-field mt-1 w-full bg-white text-xs"
                required
              />
            </div>
            <div>
              <label htmlFor="wa-template" className="block text-xs font-semibold text-ember-text">
                Template Name (Optional)
              </label>
              <input
                id="wa-template"
                type="text"
                placeholder="e.g. hello_world (blank = full text)"
                value={waTemplate}
                onChange={(e) => setWaTemplate(e.target.value)}
                className="input-field mt-1 w-full bg-white text-xs"
              />
            </div>
            <div>
              <label htmlFor="wa-daily-time" className="block text-xs font-semibold text-ember-text">
                Auto-Send Time (IST)
              </label>
              <input
                id="wa-daily-time"
                type="time"
                value={waDailyTime}
                onChange={(e) => setWaDailyTime(e.target.value)}
                className="input-field mt-1 w-full bg-white text-xs"
                required
              />
            </div>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              disabled={sendWhatsAppTestMutation.isPending || saveWhatsAppConfigMutation.isPending}
              onClick={() => sendWhatsAppTestMutation.mutate()}
              className="btn-sm-secondary"
            >
              <Send className="h-3.5 w-3.5 text-[#25D366]" />
              <span>{sendWhatsAppTestMutation.isPending ? 'Sending...' : 'Test Msg'}</span>
            </button>
            <button
              type="submit"
              disabled={saveWhatsAppConfigMutation.isPending || sendWhatsAppTestMutation.isPending}
              className="btn-sm-primary"
            >
              {saveWhatsAppConfigMutation.isPending ? 'Verifying...' : 'Save & Verify'}
            </button>
          </div>
        </form>

        {whatsappPreviewQuery.data?.data.text && (
          <pre className="max-h-56 overflow-y-auto whitespace-pre-wrap rounded-xl border border-ember-border/80 bg-[#FAF7F2] p-3 font-sans text-xs text-ember-text">
            {whatsappPreviewQuery.data.data.text}
          </pre>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!whatsappPreviewQuery.data?.data.text}
            onClick={() => {
              const text = whatsappPreviewQuery.data?.data.text;
              if (!text) return;
              void navigator.clipboard.writeText(text);
              showToast('Summary copied');
            }}
            className="btn-sm-secondary"
          >
            <Copy className="h-3.5 w-3.5" />
            <span>Copy</span>
          </button>
          {whatsappPreviewQuery.data?.data.text && (
            <a
              href={`https://wa.me/?text=${encodeURIComponent(whatsappPreviewQuery.data.data.text)}`}
              target="_blank"
              rel="noreferrer"
              className="btn-sm-secondary"
            >
              <MessageSquare className="h-3.5 w-3.5 text-[#25D366]" />
              <span>Share in WhatsApp</span>
            </a>
          )}
        </div>
      </div>

      <div className="card-surface p-5">
        <h2 className="mb-4 text-base font-semibold">Expense Categories</h2>
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (!catName.trim()) {
              setFieldErrors({ name: 'Category name is required' });
              showToast('Category name is required', 'error');
              return;
            }
            setFieldErrors({});
            createCatMutation.mutate();
          }}
          className="mb-4 flex flex-wrap items-start gap-3"
        >
          <div className="w-full sm:w-auto">
            <input
              type="text"
              aria-label="New category name"
              placeholder="New category name"
              value={catName}
              onChange={(e) => {
                setCatName(e.target.value);
                if (fieldErrors.name) setFieldErrors((p) => ({ ...p, name: '' }));
              }}
              className="input-field w-full sm:w-auto"
              required
            />
            {fieldErrors.name && (
              <p role="alert" className="mt-1 text-xs font-medium text-ember-primary">
                {fieldErrors.name}
              </p>
            )}
          </div>
          <input
            type="text"
            placeholder="Description (optional)"
            value={catDesc}
            onChange={(e) => setCatDesc(e.target.value)}
            className="input-field w-full sm:flex-1 sm:min-w-[200px]"
          />
          <button type="submit" disabled={createCatMutation.isPending} className="btn-primary py-2">
            <Plus className="h-4 w-4" />
            <span>Add Category</span>
          </button>
        </form>

        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {(categoriesQuery.data?.data ?? []).map((c) => (
            <div key={c.id} className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm">
              <span className="font-semibold">{c.name}</span>
              <StatusBadge status={c.isActive ? 'Active' : 'Inactive'} tone={c.isActive ? 'green' : 'neutral'} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
