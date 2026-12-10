import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Check, CheckCheck, ChevronLeft, ChevronRight, Lock, Search, Trash2, X } from 'lucide-react';
import { apiRequest, getApiErrorMessage, newIdempotencyKey } from '../lib/api';
import { formatDateDisplay, todayIsoDate } from '../lib/format';
import { useToast } from '../lib/toast';
import type { AttendanceRecord, AttendanceStatus, StaffMember } from '../lib/types';
import { EmptyState, ErrorState, LoadingState, PageHeader, StatusBadge } from '../components/UiPrimitives';

type AttendanceTab = 'mark' | 'reports';
type ReportPeriod = 'daily' | 'weekly' | 'monthly';

function shiftIsoDate(iso: string, deltaDays: number): string {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + deltaDays);
  const offsetMs = d.getTimezoneOffset() * 60_000;
  return new Date(d.getTime() - offsetMs).toISOString().slice(0, 10);
}

interface AttendanceReportSummaryRow {
  staffId: string;
  staffCode: string;
  fullName: string;
  designation: string;
  present: number;
  absent: number;
  halfDay: number;
  leave: number;
  totalMarkedDays: number;
}

interface AttendanceReportResponse {
  fromDate: string;
  toDate: string;
  staffSummary: AttendanceReportSummaryRow[];
}

function formatLocalIso(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getDateRange(period: ReportPeriod, anchorDate: string): { fromDate: string; toDate: string } {
  if (period === 'daily') {
    return { fromDate: anchorDate, toDate: anchorDate };
  }
  if (period === 'weekly') {
    const d = new Date(`${anchorDate}T00:00:00`);
    const daySinceMonday = (d.getDay() + 6) % 7;
    const monday = new Date(d);
    monday.setDate(d.getDate() - daySinceMonday);
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    const monthStart = new Date(d.getFullYear(), d.getMonth(), 1);
    const monthEnd = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    return {
      fromDate: formatLocalIso(monday < monthStart ? monthStart : monday),
      toDate: formatLocalIso(sunday > monthEnd ? monthEnd : sunday),
    };
  }
  return { fromDate: `${anchorDate.slice(0, 8)}01`, toDate: anchorDate };
}

function statusTone(status?: AttendanceStatus): 'green' | 'red' | 'amber' | 'neutral' {
  if (status === 'PRESENT') return 'green';
  if (status === 'ABSENT') return 'red';
  if (status === 'HALF_DAY' || status === 'LEAVE') return 'amber';
  return 'neutral';
}

export function AttendancePage({
  embedded = false,
  onSwitchToStaff,
}: {
  embedded?: boolean;
  onSwitchToStaff?: () => void;
}) {
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const today = todayIsoDate();
  const [tab, setTab] = useState<AttendanceTab>('mark');
  const [date, setDate] = useState(today);
  const isPastLocked = date < today;
  const [draftStatuses, setDraftStatuses] = useState<Record<string, AttendanceStatus>>({});
  const [searchTerm, setSearchTerm] = useState('');

  // Report state
  const [period, setPeriod] = useState<ReportPeriod>('monthly');
  const [anchorDate, setAnchorDate] = useState(today);
  const [selectedStaffId, setSelectedStaffId] = useState<string>('');

  const { fromDate, toDate } = getDateRange(period, anchorDate);
  const monthStart = `${anchorDate.slice(0, 8)}01`;

  const staffQuery = useQuery({
    queryKey: ['attendance-active-staff'],
    queryFn: () => apiRequest<StaffMember[]>('/staff?isActive=true&limit=100'),
  });

  const dayAttendanceQuery = useQuery({
    queryKey: ['attendance-day', date],
    queryFn: () => apiRequest<AttendanceRecord[]>(`/attendance?date=${date}&limit=100`),
  });

  const reportQuery = useQuery({
    queryKey: ['attendance-report', fromDate, toDate],
    enabled: tab === 'reports',
    queryFn: () =>
      apiRequest<AttendanceReportResponse>(
        `/attendance/report?fromDate=${fromDate}&toDate=${toDate}`,
      ),
  });

  const staffHistoryQuery = useQuery({
    queryKey: ['attendance-staff-history', selectedStaffId, fromDate, toDate],
    enabled: tab === 'reports' && Boolean(selectedStaffId),
    queryFn: () =>
      apiRequest<AttendanceRecord[]>(
        `/attendance?staffId=${selectedStaffId}&fromDate=${fromDate}&toDate=${toDate}&limit=100`,
      ),
  });

  const staffMonthlyQuery = useQuery({
    queryKey: ['attendance-staff-monthly', selectedStaffId, monthStart, anchorDate],
    enabled: tab === 'reports' && Boolean(selectedStaffId),
    queryFn: () =>
      apiRequest<AttendanceReportResponse>(
        `/attendance/report?fromDate=${monthStart}&toDate=${anchorDate}`,
      ),
  });

  const staff = staffQuery.data?.data ?? [];
  const markedMap = useMemo(
    () => new Map((dayAttendanceQuery.data?.data ?? []).map((a) => [a.staffId, a])),
    [dayAttendanceQuery.data?.data],
  );

  // Pending changes that differ from saved records
  const pendingChanges = useMemo(() => {
    const changes: Array<{
      staffId: string;
      existing?: AttendanceRecord;
      status: AttendanceStatus;
    }> = [];
    for (const s of staff) {
      const draft = draftStatuses[s.id];
      if (!draft) continue;
      const existing = markedMap.get(s.id);
      if (existing?.status !== draft) {
        changes.push({ staffId: s.id, existing, status: draft });
      }
    }
    return changes;
  }, [staff, draftStatuses, markedMap]);

  const saveAllMutation = useMutation({
    mutationFn: async () => {
      for (const ch of pendingChanges) {
        if (ch.existing) {
          await apiRequest<AttendanceRecord>(`/attendance/${ch.existing.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ status: ch.status }),
          });
        } else {
          await apiRequest<AttendanceRecord>('/attendance', {
            method: 'POST',
            idempotencyKey: newIdempotencyKey(),
            body: JSON.stringify({
              staffId: ch.staffId,
              attendanceDate: date,
              status: ch.status,
            }),
          });
        }
      }
    },
    onSuccess: () => {
      showToast(`Attendance saved for ${pendingChanges.length} staff member(s)`);
      setDraftStatuses({});
      void queryClient.invalidateQueries({ queryKey: ['attendance-day', date] });
      void queryClient.invalidateQueries({ queryKey: ['attendance-report'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard-attendance-today'] });
    },
    onError: (err) => {
      showToast(getApiErrorMessage(err, 'Failed to save attendance'), 'error');
    },
  });

  const deleteAttendanceMutation = useMutation({
    mutationFn: (attendanceId: string) =>
      apiRequest<{ id: string; deleted: boolean }>(`/attendance/${attendanceId}`, {
        method: 'DELETE',
      }),
    onSuccess: (_res, attendanceId) => {
      showToast('Attendance cleared · வருகை பதிவு நீக்கப்பட்டது');
      const clearedRecord = (dayAttendanceQuery.data?.data ?? []).find((a) => a.id === attendanceId);
      if (clearedRecord) {
        setDraftStatuses((prev) => {
          const next = { ...prev };
          delete next[clearedRecord.staffId];
          return next;
        });
      }
      void queryClient.invalidateQueries({ queryKey: ['attendance-day', date] });
      void queryClient.invalidateQueries({ queryKey: ['attendance-report'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard-attendance-today'] });
    },
    onError: (err) => {
      showToast(getApiErrorMessage(err, 'Failed to delete attendance'), 'error');
    },
  });

  // Live counts for selected date (reflecting saved + draft)
  let presentCount = 0;
  let halfDayCount = 0;
  let absentCount = 0;
  let notMarkedCount = 0;
  for (const s of staff) {
    const effective = draftStatuses[s.id] ?? markedMap.get(s.id)?.status;
    if (effective === 'PRESENT') presentCount += 1;
    else if (effective === 'HALF_DAY') halfDayCount += 1;
    else if (effective === 'ABSENT') absentCount += 1;
    else if (!effective) notMarkedCount += 1;
  }

  const filteredStaff = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return staff.filter((s) => {
      if (!q) return true;
      return (
        s.fullName.toLowerCase().includes(q) ||
        s.designation.toLowerCase().includes(q) ||
        s.staffCode.toLowerCase().includes(q)
      );
    });
  }, [staff, searchTerm]);

  const reportSummary = reportQuery.data?.data.staffSummary ?? [];
  const selectedStaff = staff.find((s) => s.id === selectedStaffId);
  const selectedStaffPeriodRow = reportSummary.find((r) => r.staffId === selectedStaffId);
  const selectedStaffMonthlyRow = (staffMonthlyQuery.data?.data.staffSummary ?? []).find(
    (r) => r.staffId === selectedStaffId,
  );
  const selectedStaffHistory = staffHistoryQuery.data?.data ?? [];

  const periodPresent = selectedStaffPeriodRow?.present ?? 0;
  const periodAbsent = selectedStaffPeriodRow?.absent ?? 0;
  const periodRecorded = selectedStaffPeriodRow?.totalMarkedDays ?? 0;
  const periodPct =
    periodRecorded > 0 ? Math.round((periodPresent / periodRecorded) * 100) : null;

  return (
    <div className="space-y-4 sm:space-y-5">
      {!embedded && (
        <PageHeader
          title="Staff Attendance"
          subtitle={tab === 'mark' ? `Attendance for ${formatDateDisplay(date)}` : `${fromDate} to ${toDate}`}
        />
      )}

      {tab === 'reports' && (
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setTab('mark')}
            className="inline-flex items-center gap-1 rounded-lg border border-ember-border bg-white px-2.5 py-1.5 text-xs font-semibold text-ember-text hover:bg-[#FAF7F2]"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            <span>Back to Attendance</span>
          </button>
          <span className="rounded-full border border-ember-border bg-[#FAF7F2] px-3 py-1 text-[11px] font-medium text-ember-muted">
            {fromDate === toDate ? formatDateDisplay(fromDate) : `${formatDateDisplay(fromDate)} – ${formatDateDisplay(toDate)}`}
          </span>
        </div>
      )}

      {tab === 'mark' && (
        <div className="space-y-4">
          {/* Unified Date & Live Summary Card */}
          <div className="card-surface overflow-hidden rounded-2xl">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ember-border/60 bg-[#FAF7F2] px-3 py-2.5">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Previous day"
                  onClick={() => {
                    setDate((d) => shiftIsoDate(d, -1));
                    setDraftStatuses({});
                  }}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-ember-border bg-white text-ember-text hover:bg-ember-cream/60"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <input
                  id="att-date"
                  type="date"
                  max={today}
                  value={date}
                  onChange={(e) => {
                    if (e.target.value) {
                      setDate(e.target.value > today ? today : e.target.value);
                      setDraftStatuses({});
                    }
                  }}
                  className="input-field h-8 w-auto bg-white py-0.5 text-xs sm:text-sm"
                />
                <button
                  type="button"
                  aria-label="Next day"
                  disabled={date >= today}
                  onClick={() => {
                    setDate((d) => {
                      const next = shiftIsoDate(d, 1);
                      return next > today ? today : next;
                    });
                    setDraftStatuses({});
                  }}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-ember-border bg-white text-ember-text hover:bg-ember-cream/60 disabled:opacity-40"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
              <div className="flex items-center gap-2">
                {date !== today && (
                  <button
                    type="button"
                    onClick={() => {
                      setDate(today);
                      setDraftStatuses({});
                    }}
                    className="rounded-lg border border-ember-primary/30 bg-ember-primary/10 px-2.5 py-1 text-xs font-semibold text-ember-primary hover:bg-ember-primary/15"
                  >
                    Today
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setTab('reports')}
                  className="px-1.5 py-1 text-xs font-semibold text-ember-primary hover:underline"
                >
                  Reports →
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#FAF7F2]/60 px-3 py-1.5 text-xs">
              <div className="flex items-center gap-3">
                <span className="font-medium text-[#3F7658]">
                  Present (வருகை) <strong className="num-cell">{presentCount}</strong>
                  {halfDayCount > 0 && (
                    <span className="ml-0.5 text-amber-700">+{halfDayCount}½</span>
                  )}
                </span>
                <span className="text-ember-border">·</span>
                <span className="font-medium text-ember-error">
                  Absent (இல்லை) <strong className="num-cell">{absentCount}</strong>
                </span>
                <span className="text-ember-border">·</span>
                <span className="font-medium text-ember-muted">
                  Pending (பாக்கி) <strong className="num-cell text-ember-text">{notMarkedCount}</strong>
                </span>
              </div>
            </div>
            {isPastLocked && (
              <div className="flex items-center gap-2 border-t border-ember-border/60 bg-amber-50/80 px-3.5 py-2 text-xs font-medium text-amber-900">
                <Lock className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                <span>Locked — attendance can only be changed on the same day before 11:59 PM.</span>
              </div>
            )}
          </div>

          {(staffQuery.isLoading || dayAttendanceQuery.isLoading) && <LoadingState />}
          {staffQuery.isError && <ErrorState message="Failed to load staff list" />}

          {!staffQuery.isLoading && staff.length === 0 && (
            <EmptyState
              title="No active staff found"
              description="Add staff members first to start marking daily attendance."
              action={
                onSwitchToStaff ? (
                  <button type="button" onClick={onSwitchToStaff} className="btn-primary">
                    Add Staff Member
                  </button>
                ) : undefined
              }
            />
          )}

          {staff.length > 0 && (
            <>
              {staff.length > 5 && (
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ember-muted" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Search staff..."
                    className="input-field h-9 w-full pl-8 text-xs sm:text-sm"
                  />
                </div>
              )}

              <div className="card-surface overflow-hidden rounded-2xl">
                <div className="flex items-center justify-between gap-2 border-b border-ember-border/60 bg-[#FAF7F2] px-4 py-2.5">
                  <span className="text-xs font-semibold uppercase tracking-wider text-ember-muted">
                    Team ({staff.length})
                  </span>
                  {!isPastLocked && (
                    <button
                      type="button"
                      onClick={() => {
                        const next: Record<string, AttendanceStatus> = { ...draftStatuses };
                        for (const s of staff) {
                          if (!markedMap.get(s.id)?.status && !next[s.id]) {
                            next[s.id] = 'PRESENT';
                          }
                        }
                        setDraftStatuses(next);
                      }}
                      disabled={notMarkedCount === 0}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#3F7658] hover:underline disabled:opacity-40"
                    >
                      <CheckCheck className="h-3.5 w-3.5" />
                      <span>Mark All Present</span>
                    </button>
                  )}
                </div>

                <div className="divide-y divide-ember-border/60">
                  {filteredStaff.length === 0 && (
                    <div className="p-6 text-center text-xs text-ember-muted">
                      No staff match the search.
                    </div>
                  )}
                  {filteredStaff.map((s) => {
                    const saved = markedMap.get(s.id);
                    const currentStatus = draftStatuses[s.id] ?? saved?.status;
                    const isDirty = Boolean(draftStatuses[s.id] && draftStatuses[s.id] !== saved?.status);

                    return (
                      <div
                        key={s.id}
                        className="flex items-center justify-between gap-3 px-4 py-3"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-ember-text">
                            {s.fullName}
                          </p>
                          <p className="truncate text-xs text-ember-muted">
                            {s.designation}
                            {isDirty && (
                              <span className="ml-1.5 font-semibold text-amber-700">· Unsaved</span>
                            )}
                          </p>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            aria-label={`Mark ${s.fullName} Present`}
                            title="Present"
                            disabled={isPastLocked}
                            onClick={() =>
                              setDraftStatuses((prev) => ({ ...prev, [s.id]: 'PRESENT' }))
                            }
                            className={`flex h-9 w-9 items-center justify-center rounded-full border text-xs font-bold transition-all disabled:cursor-not-allowed disabled:opacity-50 ${
                              currentStatus === 'PRESENT'
                                ? 'border-ember-success bg-ember-success text-white shadow-xs'
                                : 'border-ember-border bg-[#FAF7F2] text-ember-muted hover:border-ember-success/50 hover:text-ember-success'
                            }`}
                          >
                            <Check className="h-4 w-4" />
                          </button>

                          <button
                            type="button"
                            aria-label={`Mark ${s.fullName} Half Day`}
                            title="Half Day"
                            disabled={isPastLocked}
                            onClick={() =>
                              setDraftStatuses((prev) => ({ ...prev, [s.id]: 'HALF_DAY' }))
                            }
                            className={`flex h-9 w-9 items-center justify-center rounded-full border text-xs font-bold transition-all disabled:cursor-not-allowed disabled:opacity-50 ${
                              currentStatus === 'HALF_DAY'
                                ? 'border-[#C58A36] bg-[#C58A36] text-white shadow-xs'
                                : 'border-ember-border bg-[#FAF7F2] text-ember-muted hover:border-[#C58A36]/50 hover:text-[#9A6820]'
                            }`}
                          >
                            <span>½</span>
                          </button>

                          <button
                            type="button"
                            aria-label={`Mark ${s.fullName} Absent`}
                            title="Absent"
                            disabled={isPastLocked}
                            onClick={() =>
                              setDraftStatuses((prev) => ({ ...prev, [s.id]: 'ABSENT' }))
                            }
                            className={`flex h-9 w-9 items-center justify-center rounded-full border text-xs font-bold transition-all disabled:cursor-not-allowed disabled:opacity-50 ${
                              currentStatus === 'ABSENT'
                                ? 'border-ember-error bg-ember-error text-white shadow-xs'
                                : 'border-ember-border bg-[#FAF7F2] text-ember-muted hover:border-ember-error/50 hover:text-ember-error'
                            }`}
                          >
                            <X className="h-4 w-4" />
                          </button>

                          {!isPastLocked && saved && (
                            <button
                              type="button"
                              aria-label={`Clear ${s.fullName} attendance`}
                              title="Delete today's attendance · நீக்கு"
                              disabled={deleteAttendanceMutation.isPending}
                              onClick={() => deleteAttendanceMutation.mutate(saved.id)}
                              className="flex h-9 w-9 items-center justify-center rounded-full border border-ember-border bg-white text-ember-muted transition-all hover:border-ember-error/50 hover:text-ember-error disabled:opacity-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {pendingChanges.length > 0 && (
                <div className="sticky bottom-20 z-20 lg:bottom-4">
                  <div className="card-surface flex items-center justify-between gap-3 border-ember-primary/30 bg-ember-card/95 p-3 shadow-lg backdrop-blur-sm">
                    <span className="text-xs font-semibold text-ember-text sm:text-sm">
                      {pendingChanges.length} unsaved change{pendingChanges.length === 1 ? '' : 's'}
                    </span>
                    <button
                      type="button"
                      disabled={saveAllMutation.isPending}
                      onClick={() => saveAllMutation.mutate()}
                      className="btn-primary rounded-xl px-5 py-2.5 text-xs sm:text-sm"
                    >
                      {saveAllMutation.isPending
                        ? 'Saving...'
                        : `Save Attendance (${pendingChanges.length})`}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {tab === 'reports' && (
        <div className="space-y-3">
          {/* Period Switcher + Compact Filter Row */}
          <div className="grid grid-cols-3 gap-1 rounded-xl border border-ember-border bg-[#FAF7F2] p-1">
            {(
              [
                { id: 'daily', label: 'Daily' },
                { id: 'weekly', label: 'Weekly' },
                { id: 'monthly', label: 'Monthly' },
              ] as Array<{ id: ReportPeriod; label: string }>
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriod(p.id)}
                className={`min-h-[38px] rounded-lg px-2 py-1.5 text-xs font-medium transition-colors ${
                  period === p.id
                    ? 'bg-ember-card font-semibold text-ember-primary shadow-sm'
                    : 'text-ember-muted hover:text-ember-text'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <input
              type="date"
              aria-label={period === 'daily' ? 'Date' : period === 'weekly' ? 'Week date' : 'Month date'}
              value={anchorDate}
              onChange={(e) => setAnchorDate(e.target.value)}
              className="input-field h-10 text-xs sm:text-sm"
            />
            <select
              aria-label="Staff Member"
              value={selectedStaffId}
              onChange={(e) => setSelectedStaffId(e.target.value)}
              className="input-field h-10 text-xs sm:text-sm"
            >
              <option value="">All Staff ({reportSummary.length})</option>
              {staff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName}
                </option>
              ))}
            </select>
          </div>

          {reportQuery.isLoading && <LoadingState />}

          {/* Individual Staff Attendance Report */}
          {selectedStaffId && selectedStaff ? (
            <div className="space-y-3">
              <div className="card-surface overflow-hidden rounded-2xl p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#A64F3C]/10 text-xs font-semibold text-[#A64F3C]">
                      {selectedStaff.fullName
                        .split(' ')
                        .slice(0, 2)
                        .map((w) => w[0]?.toUpperCase() ?? '')
                        .join('')}
                    </div>
                    <div className="min-w-0">
                      <h2 className="truncate text-sm font-semibold text-ember-text">
                        {selectedStaff.fullName}
                      </h2>
                      <p className="truncate text-xs text-ember-muted">
                        {selectedStaff.designation}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedStaffId('')}
                    className="shrink-0 rounded-lg border border-ember-border px-2.5 py-1 text-xs font-semibold text-ember-primary hover:bg-[#FAF7F2]"
                  >
                    All Staff
                  </button>
                </div>

                {/* 4-Pill KPI Strip */}
                <div className="mt-3 grid grid-cols-4 gap-2 text-center">
                  <div className="rounded-xl bg-[#3F7658]/10 px-2 py-2">
                    <p className="num-cell text-base font-bold text-[#3F7658]">{periodPresent}</p>
                    <p className="text-[11px] font-medium text-[#3F7658]">Present</p>
                  </div>
                  <div className="rounded-xl bg-ember-error/10 px-2 py-2">
                    <p className="num-cell text-base font-bold text-ember-error">{periodAbsent}</p>
                    <p className="text-[11px] font-medium text-ember-error">Absent</p>
                  </div>
                  <div className="rounded-xl bg-[#D49A53]/15 px-2 py-2">
                    <p className="num-cell text-base font-bold text-[#9A6320]">
                      {(selectedStaffPeriodRow?.halfDay ?? 0) + (selectedStaffPeriodRow?.leave ?? 0)}
                    </p>
                    <p className="text-[11px] font-medium text-[#9A6320]">Half / Leave</p>
                  </div>
                  <div className="rounded-xl bg-[#FAF7F2] px-2 py-2">
                    <p className="num-cell text-base font-bold text-ember-primary">
                      {periodPct !== null ? `${periodPct}%` : '—'}
                    </p>
                    <p className="text-[11px] font-medium text-ember-muted">
                      {periodRecorded} days
                    </p>
                  </div>
                </div>

                {periodPct !== null && (
                  <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-ember-border/50">
                    <div
                      className="h-full rounded-full bg-[#3F7658] transition-all"
                      style={{ width: `${periodPct}%` }}
                    />
                  </div>
                )}

                {selectedStaffMonthlyRow && (
                  <p className="mt-2.5 text-center text-[11px] text-ember-muted">
                    This month ({monthStart.slice(0, 7)}):{' '}
                    <strong className="text-[#3F7658]">{selectedStaffMonthlyRow.present} Present</strong> ·{' '}
                    <strong className="text-ember-error">{selectedStaffMonthlyRow.absent} Absent</strong>{' '}
                    ({selectedStaffMonthlyRow.totalMarkedDays} marked)
                  </p>
                )}
              </div>

              {/* Date-Wise History */}
              <div className="space-y-1.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-ember-muted">
                  Daily Log
                </h3>
                {staffHistoryQuery.isLoading ? (
                  <LoadingState />
                ) : selectedStaffHistory.length === 0 ? (
                  <EmptyState
                    title="No recorded attendance"
                    description="Unmarked days are not counted as absent."
                  />
                ) : (
                  <div className="card-surface divide-y divide-ember-border/60 rounded-2xl">
                    {selectedStaffHistory.map((rec) => (
                      <div
                        key={rec.id}
                        className="flex items-center justify-between px-3.5 py-2.5 text-sm"
                      >
                        <span className="font-medium text-ember-text">
                          {formatDateDisplay(rec.attendanceDate)}
                        </span>
                        <StatusBadge
                          status={rec.status.replace('_', ' ')}
                          tone={statusTone(rec.status)}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* All Staff Summary List */
            !reportQuery.isLoading && (
              <>
                {reportSummary.length === 0 ? (
                  <EmptyState
                    title="No attendance recorded"
                    description={`No saved attendance records between ${fromDate} and ${toDate}.`}
                  />
                ) : (
                  <div className="space-y-2">
                    {reportSummary.map((row) => {
                      const pct =
                        row.totalMarkedDays > 0
                          ? Math.round((row.present / row.totalMarkedDays) * 100)
                          : 0;
                      const initials = row.fullName
                        .split(' ')
                        .slice(0, 2)
                        .map((w) => w[0]?.toUpperCase() ?? '')
                        .join('');
                      return (
                        <button
                          key={row.staffId}
                          type="button"
                          onClick={() => setSelectedStaffId(row.staffId)}
                          className="card-surface block w-full space-y-2 rounded-2xl p-3 text-left transition-colors hover:border-ember-primary/50"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2.5">
                              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#A64F3C]/10 text-xs font-semibold text-[#A64F3C]">
                                {initials}
                              </div>
                              <div className="min-w-0">
                                <p className="truncate text-sm font-semibold text-ember-text">
                                  {row.fullName}
                                </p>
                                <p className="truncate text-[11px] text-ember-muted">
                                  {row.designation}
                                </p>
                              </div>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <span
                                className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                                  pct >= 80
                                    ? 'bg-[#3F7658]/10 text-[#3F7658]'
                                    : pct >= 50
                                      ? 'bg-[#D49A53]/15 text-[#9A6320]'
                                      : 'bg-ember-error/10 text-ember-error'
                                }`}
                              >
                                {pct}%
                              </span>
                              <ChevronRight className="h-4 w-4 text-ember-muted" />
                            </div>
                          </div>

                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-ember-border/50">
                            <div
                              className="h-full rounded-full bg-[#3F7658] transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium">
                            <span className="rounded-md bg-[#3F7658]/10 px-2 py-0.5 text-[#3F7658]">
                              Present: {row.present}
                            </span>
                            <span className="rounded-md bg-ember-error/10 px-2 py-0.5 text-ember-error">
                              Absent: {row.absent}
                            </span>
                            {row.halfDay > 0 && (
                              <span className="rounded-md bg-[#D49A53]/15 px-2 py-0.5 text-[#9A6320]">
                                Half: {row.halfDay}
                              </span>
                            )}
                            {row.leave > 0 && (
                              <span className="rounded-md bg-black/5 px-2 py-0.5 text-ember-muted">
                                Leave: {row.leave}
                              </span>
                            )}
                            <span className="ml-auto text-ember-muted">
                              {row.totalMarkedDays} days
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </>
            )
          )}
        </div>
      )}
    </div>
  );
}
