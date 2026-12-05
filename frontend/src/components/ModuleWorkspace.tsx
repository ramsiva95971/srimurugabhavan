import { ArrowLeft, Calendar, Home } from 'lucide-react';
import { useState } from 'react';
import { Link, Outlet } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { TamilCalendarModal } from './TamilCalendarModal';

export function ModuleWorkspace({
  title,
  subtitle,
}: {
  title?: string;
  subtitle?: string;
}) {
  const { auth } = useAuth();
  const [calendarOpen, setCalendarOpen] = useState(false);

  return (
    <div className="min-h-screen bg-ember-bg text-ember-text">
      <header className="no-print sticky top-0 z-30 border-b border-ember-primary-hover bg-ember-primary px-4 py-3 text-white shadow-sm">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              to="/"
              className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl bg-white/15 px-2.5 text-xs font-semibold text-white transition-colors hover:bg-white/25"
              aria-label="Back to Daily Hotel"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Daily Hotel</span>
            </Link>
            <div className="min-w-0 leading-tight">
              <p className="truncate text-sm font-semibold tracking-tight sm:text-base">
                {title ?? auth?.restaurant.name ?? 'Sri Murugabhavan'}
              </p>
              <p className="truncate text-[11px] text-ember-cream">
                {subtitle ?? auth?.restaurant.name ?? 'Sri Murugabhavan'}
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

      <main className="mx-auto max-w-5xl px-4 pb-24 pt-5 sm:px-6 lg:pb-10">
        <Outlet />
      </main>

      {/* Simple bottom bar to return to Daily Hotel Home */}
      <div className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-ember-border/80 bg-ember-card/95 px-4 py-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] backdrop-blur-sm lg:hidden">
        <div className="mx-auto flex max-w-md items-center justify-center">
          <Link
            to="/"
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-ember-border bg-[#FAF7F2] px-4 py-2.5 text-xs font-semibold text-ember-text transition-colors hover:border-ember-primary/40 hover:text-ember-primary"
          >
            <Home className="h-4 w-4 text-ember-primary" />
            <span>Back to Daily Hotel Home</span>
          </Link>
        </div>
      </div>

      <TamilCalendarModal open={calendarOpen} onClose={() => setCalendarOpen(false)} />
    </div>
  );
}
