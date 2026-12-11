import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  Calendar,
  ChefHat,
  CreditCard,
  DoorOpen,
  Droplets,
  Eye,
  Pause,
  Play,
  Radio,
  Utensils,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { TamilCalendarModal } from '../components/TamilCalendarModal';
import { apiRequest } from '../lib/api';
import { useAuth } from '../lib/auth';

type VisionRole = 'STAFF' | 'CUSTOMER';
type VisionZone = 'ENTRANCE' | 'COUNTER' | 'DINING' | 'KITCHEN' | 'WASH';

interface VisionTrack {
  id: string;
  label?: string;
  role: VisionRole;
  zone: VisionZone;
  activity: string;
  x: number;
  y: number;
}

interface VisionStateResponse {
  isLive: boolean;
  lastUpdatedAt: string | null;
  visitorsToday: number;
  tracks: VisionTrack[];
}

const INITIAL_DEMO_TRACKS: VisionTrack[] = [
  { id: 's1', label: 'Master Cook', role: 'STAFF', zone: 'KITCHEN', activity: 'Cooking', x: 18, y: 22 },
  { id: 's2', label: 'Helper', role: 'STAFF', zone: 'KITCHEN', activity: 'Prep', x: 34, y: 28 },
  { id: 's3', label: 'Cashier', role: 'STAFF', zone: 'COUNTER', activity: 'Billing', x: 80, y: 20 },
  { id: 's4', label: 'Server', role: 'STAFF', zone: 'DINING', activity: 'Serving', x: 46, y: 58 },
  { id: 'c1', label: 'Guest', role: 'CUSTOMER', zone: 'DINING', activity: 'Seated', x: 24, y: 60 },
  { id: 'c2', label: 'Guest', role: 'CUSTOMER', zone: 'DINING', activity: 'Seated', x: 31, y: 66 },
  { id: 'c3', label: 'Guest', role: 'CUSTOMER', zone: 'DINING', activity: 'Seated', x: 60, y: 63 },
  { id: 'c4', label: 'Guest', role: 'CUSTOMER', zone: 'COUNTER', activity: 'Paying', x: 75, y: 31 },
  { id: 'c5', label: 'Guest', role: 'CUSTOMER', zone: 'ENTRANCE', activity: 'Entering', x: 50, y: 88 },
];

const ZONE_BOUNDS: Record<VisionZone, { minX: number; maxX: number; minY: number; maxY: number }> = {
  KITCHEN: { minX: 10, maxX: 46, minY: 12, maxY: 36 },
  COUNTER: { minX: 66, maxX: 90, minY: 12, maxY: 36 },
  DINING: { minX: 12, maxX: 68, minY: 48, maxY: 78 },
  WASH: { minX: 76, maxX: 92, minY: 54, maxY: 82 },
  ENTRANCE: { minX: 40, maxX: 60, minY: 82, maxY: 93 },
};

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function FloorLivePage() {
  const { auth } = useAuth();
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [demoRunning, setDemoRunning] = useState(true);
  const [demoTracks, setDemoTracks] = useState<VisionTrack[]>(INITIAL_DEMO_TRACKS);
  const [demoVisitors, setDemoVisitors] = useState(142);

  const visionQuery = useQuery({
    queryKey: ['vision-live-state'],
    queryFn: () => apiRequest<VisionStateResponse>('/vision/state'),
    refetchInterval: 1500,
  });

  const isLive = Boolean(visionQuery.data?.data.isLive);

  // Smooth toy movement simulation when no live CCTV worker is connected
  useEffect(() => {
    if (isLive || !demoRunning) return;
    const timer = setInterval(() => {
      setDemoTracks((prev) =>
        prev.map((t) => {
          // Staff & customers gently move within their zone; server walks across dining
          const bounds = ZONE_BOUNDS[t.zone];
          const dx = (Math.random() - 0.5) * (t.role === 'STAFF' && t.zone === 'DINING' ? 14 : 6);
          const dy = (Math.random() - 0.5) * (t.role === 'STAFF' && t.zone === 'DINING' ? 10 : 5);
          return {
            ...t,
            x: clamp(Number((t.x + dx).toFixed(1)), bounds.minX, bounds.maxX),
            y: clamp(Number((t.y + dy).toFixed(1)), bounds.minY, bounds.maxY),
          };
        }),
      );
      if (Math.random() > 0.7) {
        setDemoVisitors((v) => v + 1);
      }
    }, 1400);
    return () => clearInterval(timer);
  }, [isLive, demoRunning]);

  const tracks = isLive ? visionQuery.data?.data.tracks ?? [] : demoTracks;
  const visitorsToday = isLive ? visionQuery.data?.data.visitorsToday ?? 0 : demoVisitors;
  const staffTracks = tracks.filter((t) => t.role === 'STAFF');
  const customerTracks = tracks.filter((t) => t.role === 'CUSTOMER');

  return (
    <div className="min-h-screen bg-ember-bg text-ember-text">
      {/* Header */}
      <header className="no-print sticky top-0 z-30 border-b border-ember-primary-hover bg-ember-primary px-4 py-3 text-white shadow-sm">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              to="/"
              className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl bg-white/15 px-2.5 text-xs font-semibold text-white transition-colors hover:bg-white/25"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Daily Hotel</span>
            </Link>
            <div className="min-w-0 leading-tight">
              <p className="truncate text-sm font-semibold tracking-tight sm:text-base">
                {auth?.restaurant.name ?? 'Sri Murugabhavan'}
              </p>
              <p className="truncate text-[11px] text-ember-cream">
                Live Shop Floor View
              </p>
            </div>
          </div>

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
      </header>

      <main className="mx-auto max-w-5xl space-y-4 px-4 pb-10 pt-5 sm:px-6">
        {/* Status Banner */}
        <div className="card-surface flex flex-wrap items-center justify-between gap-2.5 rounded-2xl px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
                isLive
                  ? 'bg-[#3F7658]/15 text-[#28543C]'
                  : 'bg-[#D49A53]/15 text-[#8A5B1A]'
              }`}
            >
              <Radio className={`h-3.5 w-3.5 ${isLive ? 'animate-pulse' : ''}`} />
              <span>{isLive ? 'Live CCTV Connected' : 'Demo Simulation'}</span>
            </span>
            <span className="text-xs text-ember-muted">
              {isLive
                ? 'Tracking real-time camera positions'
                : 'Preview mode — connect shop DVR via vision/tracker.py'}
            </span>
          </div>

          {!isLive && (
            <button
              type="button"
              onClick={() => setDemoRunning((r) => !r)}
              className="btn-sm-secondary"
            >
              {demoRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              <span>{demoRunning ? 'Pause Demo' : 'Play Demo'}</span>
            </button>
          )}
        </div>

        {/* Live Counts */}
        <div className="card-surface grid grid-cols-3 divide-x divide-ember-border/60 overflow-hidden rounded-2xl text-center">
          <div className="bg-[#FAF7F2] p-3">
            <p className="text-[11px] font-medium text-ember-muted">Visitors Today</p>
            <p className="num-cell mt-0.5 text-lg font-semibold text-ember-text">{visitorsToday}</p>
          </div>
          <div className="bg-[#3F7658]/5 p-3">
            <p className="text-[11px] font-medium text-ember-muted">Customers Inside</p>
            <p className="num-cell mt-0.5 text-lg font-semibold text-[#3F7658]">
              {customerTracks.length}
            </p>
          </div>
          <div className="bg-ember-primary/5 p-3">
            <p className="text-[11px] font-medium text-ember-muted">Staff Active</p>
            <p className="num-cell mt-0.5 text-lg font-semibold text-ember-primary">
              {staffTracks.length}
            </p>
          </div>
        </div>

        {/* 2D Moving Toy Floor Map */}
        <div className="card-surface overflow-hidden rounded-2xl p-3 sm:p-4">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-ember-text">
              <Eye className="h-4 w-4 text-ember-primary" />
              <span>2D Shop Floor Map</span>
            </span>
            <div className="flex items-center gap-3 text-[11px] font-medium text-ember-muted">
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-full bg-ember-primary" />
                Staff
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2.5 w-2.5 rounded-full bg-[#3F7658]" />
                Customer
              </span>
            </div>
          </div>

          <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border-2 border-ember-border bg-[#F5EFE6] shadow-inner sm:aspect-[16/10]">
            {/* Architectural Floor Grid */}
            <div
              className="pointer-events-none absolute inset-0 opacity-35"
              style={{
                backgroundImage:
                  'linear-gradient(to right, #D8CBB8 1px, transparent 1px), linear-gradient(to bottom, #D8CBB8 1px, transparent 1px)',
                backgroundSize: '28px 28px',
              }}
            />

            {/* Kitchen Zone (Top-Left) */}
            <div className="absolute left-[3%] top-[4%] h-[39%] w-[50%] rounded-xl border-2 border-[#0B5226]/40 bg-[#EFE4D6] p-2.5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1 rounded-md bg-[#0B5226] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white sm:text-xs">
                  <ChefHat className="h-3 w-3" />
                  <span>Kitchen</span>
                </span>
                <span className="text-[10px] font-medium text-[#7B4F3B]">Cooking &amp; Prep</span>
              </div>
              {/* Stove & Prep Counter Graphics */}
              <div className="mt-2.5 grid grid-cols-3 gap-2 opacity-80">
                <div className="flex h-7 items-center justify-around rounded-md border border-[#0B5226]/40 bg-[#D9C7B2] px-1">
                  <span className="h-3 w-3 rounded-full border-2 border-[#0B5226] bg-[#F59E0B]/40" />
                  <span className="h-3 w-3 rounded-full border-2 border-[#0B5226] bg-[#F59E0B]/40" />
                </div>
                <div className="flex h-7 items-center justify-around rounded-md border border-[#0B5226]/40 bg-[#D9C7B2] px-1">
                  <span className="h-3 w-3 rounded-full border-2 border-[#0B5226] bg-[#F59E0B]/40" />
                  <span className="h-3 w-3 rounded-full border-2 border-[#0B5226] bg-[#F59E0B]/40" />
                </div>
                <div className="h-7 rounded-md border border-[#0B5226]/30 bg-white/70" />
              </div>
              {/* Serving Pass-Through Counter */}
              <div className="absolute bottom-0 left-[15%] right-[15%] h-2 rounded-t-md bg-[#0B5226]/50" />
            </div>

            {/* Billing Counter Zone (Top-Right) */}
            <div className="absolute right-[3%] top-[4%] h-[39%] w-[40%] rounded-xl border-2 border-[#C58A36]/50 bg-[#F7ECD9] p-2.5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1 rounded-md bg-[#C58A36] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white sm:text-xs">
                  <CreditCard className="h-3 w-3" />
                  <span>Billing</span>
                </span>
                <span className="text-[10px] font-medium text-[#8A5B1A]">Cashier</span>
              </div>
              {/* L-Shaped Cash Desk */}
              <div className="mt-3 flex items-center justify-end pr-2">
                <div className="flex h-9 w-24 items-center justify-center rounded-lg border-2 border-[#C58A36]/60 bg-[#E8D5B5] text-[9px] font-bold text-[#7A5218] shadow-xs">
                  POS DESK
                </div>
              </div>
            </div>

            {/* Dining Hall Zone (Center/Bottom-Left) */}
            <div className="absolute left-[3%] top-[46%] h-[39%] w-[68%] rounded-xl border-2 border-[#3F7658]/40 bg-[#EBF3EE] p-2.5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1 rounded-md bg-[#3F7658] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white sm:text-xs">
                  <Utensils className="h-3 w-3" />
                  <span>Dining Hall</span>
                </span>
                <span className="text-[10px] font-medium text-[#28543C]">Tables</span>
              </div>
              {/* Top-Down Dining Tables with Chairs */}
              <div className="mt-2.5 grid grid-cols-3 gap-3 px-2 sm:gap-5 sm:px-6">
                {[1, 2, 3, 4, 5, 6].map((tbl) => (
                  <div key={tbl} className="relative flex flex-col items-center justify-center">
                    <div className="flex items-center gap-1">
                      <span className="h-3 w-1.5 rounded-sm bg-[#3F7658]/40" />
                      <div className="flex h-6 w-10 items-center justify-center rounded-md border border-[#3F7658]/60 bg-white text-[8px] font-bold text-[#28543C] shadow-xs sm:h-7 sm:w-12">
                        T{tbl}
                      </div>
                      <span className="h-3 w-1.5 rounded-sm bg-[#3F7658]/40" />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Wash Area Zone (Bottom-Right) */}
            <div className="absolute right-[3%] top-[46%] h-[39%] w-[22%] rounded-xl border-2 border-ember-border bg-[#EFECE7] p-2 shadow-xs">
              <span className="inline-flex items-center gap-1 rounded-md bg-ember-muted px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white sm:text-[10px]">
                <Droplets className="h-3 w-3" />
                <span>Wash</span>
              </span>
              <div className="mt-3 flex flex-col items-center gap-2 opacity-75">
                <div className="h-5 w-7 rounded-full border-2 border-ember-muted/50 bg-white" />
                <div className="h-5 w-7 rounded-full border-2 border-ember-muted/50 bg-white" />
              </div>
            </div>

            {/* Entrance Door (Bottom-Center) */}
            <div className="absolute bottom-0 left-[35%] flex h-[11%] w-[30%] items-center justify-center gap-1.5 rounded-t-xl border-2 border-b-0 border-[#0B5226]/50 bg-white text-[10px] font-bold uppercase tracking-wider text-[#0B5226] shadow-sm sm:text-xs">
              <DoorOpen className="h-3.5 w-3.5" />
              <span>Main Entrance</span>
            </div>

            {/* Moving Toy Figures */}
            {tracks.map((t) => {
              const isStaff = t.role === 'STAFF';
              return (
                <div
                  key={t.id}
                  style={{ left: `${t.x}%`, top: `${t.y}%` }}
                  className="absolute z-10 -translate-x-1/2 -translate-y-1/2 transition-all duration-1000 ease-in-out"
                >
                  <div className="flex flex-col items-center">
                    {/* Mini Toy Figure SVG (Head + Body + Shadow) */}
                    <div className="relative flex flex-col items-center drop-shadow-md">
                      {isStaff && t.zone === 'KITCHEN' && (
                        <span className="-mb-1 h-2.5 w-4 rounded-t-full border border-[#0B5226] bg-white" />
                      )}
                      {/* Toy Head */}
                      <span
                        className={`h-3.5 w-3.5 rounded-full border-2 border-white sm:h-4 sm:w-4 ${
                          isStaff ? 'bg-[#FDE2C8]' : 'bg-[#F8D9C0]'
                        }`}
                      />
                      {/* Toy Shoulders / Torso */}
                      <span
                        className={`-mt-0.5 flex h-4 w-6 items-center justify-center rounded-t-xl rounded-b-md border-2 border-white text-[8px] font-bold text-white sm:h-4.5 sm:w-7 ${
                          isStaff ? 'bg-[#0B5226]' : 'bg-[#2B7A5B]'
                        }`}
                      >
                        {isStaff ? 'S' : 'G'}
                      </span>
                    </div>
                    <span className="mt-0.5 whitespace-nowrap rounded-full border border-ember-border/70 bg-white/95 px-1.5 py-0.5 text-[9px] font-semibold text-ember-text shadow-xs">
                      {t.label ?? (isStaff ? 'Staff' : 'Guest')} · {t.activity}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Live Staff & Zone Activity List */}
        <div className="card-surface overflow-hidden rounded-2xl">
          <div className="border-b border-ember-border/60 bg-[#FAF7F2] px-4 py-2.5 text-xs font-semibold uppercase tracking-wider text-ember-muted">
            Active People by Zone ({tracks.length})
          </div>
          <div className="divide-y divide-ember-border/60">
            {tracks.map((t) => (
              <div key={`row-${t.id}`} className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs sm:text-sm">
                <div className="flex items-center gap-2.5">
                  <span
                    className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                      t.role === 'STAFF' ? 'bg-ember-primary' : 'bg-[#3F7658]'
                    }`}
                  />
                  <span className="font-semibold text-ember-text">
                    {t.label ?? (t.role === 'STAFF' ? 'Staff' : 'Customer')}
                  </span>
                  <span className="text-ember-muted">· {t.zone}</span>
                </div>
                <span className="rounded-full bg-[#FAF7F2] px-2.5 py-0.5 text-xs font-medium text-ember-text">
                  {t.activity}
                </span>
              </div>
            ))}
          </div>
        </div>
      </main>

      <TamilCalendarModal open={calendarOpen} onClose={() => setCalendarOpen(false)} />
    </div>
  );
}
