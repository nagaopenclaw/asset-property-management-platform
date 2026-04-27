import { humanizeEnum } from '@/lib/format';

const colorMap: Record<string, string> = {
  // Green / positive
  VACANT: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  READY_TO_LIST: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  READY_TO_POST: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  APPROVED: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  SAVED: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  LEASE_SAVED: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  // Blue / active
  OCCUPIED: 'bg-blue-50 text-blue-700 ring-blue-600/20',
  ACTIVE: 'bg-blue-50 text-blue-700 ring-blue-600/20',
  PAID: 'bg-blue-50 text-blue-700 ring-blue-600/20',
  POSTED: 'bg-blue-50 text-blue-700 ring-blue-600/20',
  LIVE: 'bg-blue-50 text-blue-700 ring-blue-600/20',
  CONTACTED: 'bg-blue-50 text-blue-700 ring-blue-600/20',
  EXTRACTED: 'bg-sky-50 text-sky-700 ring-sky-600/20',
  IN_PROGRESS: 'bg-sky-50 text-sky-700 ring-sky-600/20',
  // Red / negative
  OVERDUE: 'bg-red-50 text-red-700 ring-red-600/20',
  FAILED: 'bg-red-50 text-red-700 ring-red-600/20',
  TERMINATED: 'bg-red-50 text-red-700 ring-red-600/20',
  LOST: 'bg-red-50 text-red-700 ring-red-600/20',
  EMERGENCY: 'bg-red-50 text-red-700 ring-red-600/20',
  // Amber / warning
  ENDING_SOON: 'bg-amber-50 text-amber-700 ring-amber-600/20',
  AWAITING_REVIEW: 'bg-amber-50 text-amber-700 ring-amber-600/20',
  RETRY: 'bg-amber-50 text-amber-700 ring-amber-600/20',
  FOLLOW_UP_NEEDED: 'bg-amber-50 text-amber-700 ring-amber-600/20',
  LEAD_RECEIVED: 'bg-amber-50 text-amber-700 ring-amber-600/20',
  PENDING: 'bg-amber-50 text-amber-700 ring-amber-600/20',
  MEDIUM: 'bg-amber-50 text-amber-700 ring-amber-600/20',
  URGENT: 'bg-orange-50 text-orange-700 ring-orange-600/20',
  // Purple / resolved
  CLOSED: 'bg-violet-50 text-violet-700 ring-violet-600/20',
  CONVERTED: 'bg-violet-50 text-violet-700 ring-violet-600/20',
  RENTED: 'bg-violet-50 text-violet-700 ring-violet-600/20',
  RESOLVED: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
  LOW: 'bg-slate-50 text-slate-700 ring-slate-600/20',
};

export function StatusBadge({ value }: { value?: string | null }) {
  const label = humanizeEnum(value);
  const color = colorMap[value ?? ''] ?? 'bg-slate-50 text-slate-700 ring-slate-600/20';

  return (
    <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${color}`}>
      {label}
    </span>
  );
}
