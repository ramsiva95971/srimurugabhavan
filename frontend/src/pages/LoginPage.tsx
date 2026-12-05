import React, { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { AlertCircle, Eye, EyeOff, Loader2, Lock, Mail, UtensilsCrossed } from 'lucide-react';
import { z } from 'zod';
import { ApiClientError } from '../lib/api';
import { useAuth } from '../lib/auth';

const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

export function LoginPage() {
  const { isAuthenticated, login } = useAuth();
  const [email, setEmail] = useState('owner@srimurugabhavan.local');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Invalid login inputs');
      return;
    }

    setSubmitting(true);
    try {
      await login(parsed.data.email, parsed.data.password);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else {
        setError('Unable to reach server. Check that the backend is running.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-ember-bg px-4 py-8 sm:px-6">
      <div className="w-full max-w-lg rounded-2xl border border-ember-border bg-ember-card p-8 shadow-[0_18px_45px_-20px_rgba(162,52,56,0.18)] sm:p-10">
        <div className="mb-7 rounded-xl border border-ember-border/80 bg-ember-cream/40 px-6 py-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-ember-primary text-white shadow-sm">
            <UtensilsCrossed className="h-6 w-6" />
          </div>
          <span className="inline-block rounded-full border border-ember-peach bg-white px-3 py-0.5 text-[11px] font-bold uppercase tracking-widest text-ember-primary">
            RestaurantOS
          </span>
          <h1 className="mt-2.5 text-2xl font-bold tracking-tight text-ember-text sm:text-3xl">
            Sri Murugabhavan
          </h1>
          <p className="mt-1 text-sm font-medium text-ember-muted">
            ஸ்ரீ முருகபவன் — Owner Sign In
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-5 flex items-start gap-2.5 rounded-xl border border-ember-accent bg-ember-primary/10 px-4 py-3 text-sm font-medium text-ember-primary"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
          <div>
            <label htmlFor="email" className="block text-sm font-semibold text-ember-text">
              Owner Email
            </label>
            <div className="relative mt-1.5">
              <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ember-muted" />
              <input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={submitting}
                className="input-field w-full py-3 pl-10 pr-4 text-base"
                autoComplete="email"
                required
              />
            </div>
          </div>

          <div>
            <label htmlFor="password" className="block text-sm font-semibold text-ember-text">
              Password
            </label>
            <div className="relative mt-1.5">
              <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ember-muted" />
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={submitting}
                placeholder="Enter your password"
                className="input-field w-full py-3 pl-10 pr-12 text-base"
                autoComplete="current-password"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                disabled={submitting}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-ember-muted transition-colors hover:bg-ember-cream/50 hover:text-ember-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember-primary"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="btn-primary mt-2 w-full py-3.5 text-base shadow-sm"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Signing in...</span>
              </>
            ) : (
              <span>Sign In</span>
            )}
          </button>
        </form>

        <p className="mt-6 text-center text-xs text-ember-muted">
          Secure owner access for daily operations, payroll, and catering management.
        </p>
      </div>
    </div>
  );
}
