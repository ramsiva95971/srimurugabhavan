import { Calendar, ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Modal } from './UiPrimitives';
import {
  getVegRushInfo,
  loadCustomVegRushDates,
  saveCustomVegRushDates,
  toIsoLocal,
} from '../lib/tamilCalendar';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function TamilCalendarModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const now = new Date();
  const todayIso = toIsoLocal(now);

  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth()); // 0..11
  const [selectedIso, setSelectedIso] = useState(todayIso);
  const [customDates, setCustomDates] = useState<Set<string>>(() => loadCustomVegRushDates());

  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  });

  const calendarCells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1);
    const startOffset = firstDay.getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

    const cells: Array<{ date: Date; info: ReturnType<typeof getVegRushInfo> } | null> = [];
    for (let i = 0; i < startOffset; i++) cells.push(null);
    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(viewYear, viewMonth, day);
      cells.push({ date: d, info: getVegRushInfo(d, customDates) });
    }
    return cells;
  }, [viewYear, viewMonth, customDates]);

  const selectedDateObj = useMemo(() => {
    const [y, m, d] = selectedIso.split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
  }, [selectedIso]);

  const selectedInfo = useMemo(
    () => getVegRushInfo(selectedDateObj, customDates),
    [selectedDateObj, customDates],
  );

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const toggleCustomRush = (iso: string) => {
    const next = new Set(customDates);
    if (next.has(iso)) next.delete(iso);
    else next.add(iso);
    setCustomDates(next);
    saveCustomVegRushDates(next);
  };

  return (
    <Modal open={open} title="Tamil & Veg Hotel Rush Calendar" onClose={onClose}>
      <div className="space-y-4">
        {/* Month Header */}
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            aria-label="Previous month"
            onClick={prevMonth}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-ember-border bg-ember-bg text-ember-text hover:bg-ember-cream/60"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <div className="flex items-center gap-2 text-sm font-bold text-ember-text">
            <Calendar className="h-4 w-4 text-ember-primary" />
            <span>{monthLabel}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setViewYear(now.getFullYear());
                setViewMonth(now.getMonth());
                setSelectedIso(todayIso);
              }}
              className="rounded-lg border border-ember-primary/30 bg-ember-primary/10 px-2.5 py-1.5 text-xs font-semibold text-ember-primary"
            >
              Today
            </button>
            <button
              type="button"
              aria-label="Next month"
              onClick={nextMonth}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-ember-border bg-ember-bg text-ember-text hover:bg-ember-cream/60"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-ember-border/60 bg-[#FAF7F2] px-3 py-2 text-[11px] font-medium text-ember-muted">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-full bg-[#3F7658]" />
            <span className="font-semibold text-[#28543C]">Green = High Veg Rush</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3 w-3 rounded-full border-2 border-ember-primary" />
            <span>Today</span>
          </span>
        </div>

        {/* Calendar Grid */}
        <div>
          <div className="mb-1.5 grid grid-cols-7 text-center text-[11px] font-semibold text-ember-muted">
            {WEEKDAYS.map((w) => (
              <div key={w} className="py-1">
                {w}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {calendarCells.map((cell, idx) => {
              if (!cell) return <div key={`empty-${idx}`} />;
              const { date, info } = cell;
              const isToday = info.iso === todayIso;
              const isSelected = info.iso === selectedIso;

              return (
                <button
                  key={info.iso}
                  type="button"
                  onClick={() => setSelectedIso(info.iso)}
                  className={`relative flex min-h-[48px] flex-col items-center justify-center rounded-xl border px-0.5 py-1 transition-all ${
                    info.isVegRush
                      ? 'border-[#3F7658]/50 bg-[#3F7658]/15 text-[#224A34]'
                      : 'border-ember-border/50 bg-ember-card text-ember-text hover:bg-ember-cream/40'
                  } ${isSelected ? 'ring-2 ring-ember-primary ring-offset-1' : ''} ${
                    isToday && !isSelected ? 'border-2 border-ember-primary' : ''
                  }`}
                >
                  <span className={`num-cell text-xs ${info.isVegRush ? 'font-bold' : 'font-semibold'}`}>
                    {date.getDate()}
                  </span>
                  <span className="text-[9px] leading-tight opacity-80">
                    {info.tamil.shortTamil} {info.tamil.day}
                  </span>
                  {info.isVegRush && (
                    <span className="mt-0.5 h-1.5 w-1.5 rounded-full bg-[#3F7658]" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Date Details */}
        <div
          className={`space-y-2.5 rounded-2xl border p-3.5 ${
            selectedInfo.isVegRush
              ? 'border-[#3F7658]/40 bg-[#3F7658]/10'
              : 'border-ember-border/80 bg-[#FAF7F2]'
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-sm font-bold text-ember-text">
                {selectedDateObj.toLocaleDateString('en-IN', {
                  weekday: 'long',
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                })}
              </p>
              <p className="text-xs font-semibold text-ember-primary">
                {selectedInfo.tamil.monthTamil} {selectedInfo.tamil.day} · {selectedInfo.tamil.monthName}{' '}
                {selectedInfo.tamil.day}
              </p>
            </div>
            {selectedInfo.isVegRush && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#3F7658] px-2.5 py-1 text-[11px] font-semibold text-white">
                <Sparkles className="h-3 w-3" />
                <span>High Veg Rush</span>
              </span>
            )}
          </div>

          {selectedInfo.specialTags.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {selectedInfo.specialTags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-lg border border-[#3F7658]/30 bg-white/80 px-2.5 py-1 text-xs font-semibold text-[#224A34]"
                >
                  {tag}
                </span>
              ))}
            </div>
          ) : (
            <p className="text-xs text-ember-muted">Normal day — no special Tamil fasting/rush festival.</p>
          )}

          <button
            type="button"
            onClick={() => toggleCustomRush(selectedInfo.iso)}
            className={`w-full rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
              selectedInfo.isCustomMarked
                ? 'border-[#3F7658] bg-[#3F7658] text-white'
                : 'border-ember-border bg-white text-ember-text hover:bg-ember-cream/40'
            }`}
          >
            {selectedInfo.isCustomMarked
              ? '✓ Marked Custom Veg Rush (Tap to Remove)'
              : '+ Mark This Date as Green (Veg Rush)'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
