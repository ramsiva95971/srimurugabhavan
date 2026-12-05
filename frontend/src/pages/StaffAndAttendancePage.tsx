import { useEffect, useState } from 'react';
import { CalendarCheck, Users } from 'lucide-react';
import { PageHeader } from '../components/UiPrimitives';
import { AttendancePage } from './AttendancePage';
import { StaffPage } from './StaffPage';

export type StaffAttendanceTab = 'staff' | 'attendance';

export function StaffAndAttendancePage({
  initialTab = 'attendance',
}: {
  initialTab?: StaffAttendanceTab;
}) {
  const [tab, setTab] = useState<StaffAttendanceTab>(initialTab);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader
        title="Staff & Attendance"
        subtitle="ஊழியர் & வருகை பதிவு · Manage team & attendance"
      />

      <div className="grid grid-cols-2 gap-1 rounded-xl border border-ember-border bg-[#FAF7F2] p-1 shadow-xs">
        <button
          type="button"
          onClick={() => setTab('attendance')}
          className={`flex min-h-[42px] items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-colors sm:text-sm ${
            tab === 'attendance'
              ? 'bg-ember-card font-semibold text-ember-primary shadow-sm'
              : 'text-ember-muted hover:text-ember-text'
          }`}
        >
          <CalendarCheck className="h-4 w-4 shrink-0" />
          <span>Attendance (வருகை)</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('staff')}
          className={`flex min-h-[42px] items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-medium transition-colors sm:text-sm ${
            tab === 'staff'
              ? 'bg-ember-card font-semibold text-ember-primary shadow-sm'
              : 'text-ember-muted hover:text-ember-text'
          }`}
        >
          <Users className="h-4 w-4 shrink-0" />
          <span>Staff Directory (ஊழியர்கள்)</span>
        </button>
      </div>

      {tab === 'staff' ? (
        <StaffPage embedded />
      ) : (
        <AttendancePage embedded onSwitchToStaff={() => setTab('staff')} />
      )}
    </div>
  );
}
