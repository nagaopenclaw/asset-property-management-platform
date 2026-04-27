import Link from 'next/link';
import { addDays, startOfDay } from 'date-fns';
import { markSchedulePaidAction } from '@/lib/actions';
import { dueSoon, formatCurrency, formatDate, formatDateTime, getScheduleDisplayStatus } from '@/lib/format';
import { prisma } from '@/lib/prisma';
import { SectionCard } from '@/components/section-card';
import { StatusBadge } from '@/components/status-badge';
import { SubmitButton } from '@/components/submit-button';

export default async function PaymentsPage() {
  const today = startOfDay(new Date());
  const next14Days = addDays(today, 14);

  const [overdueSchedules, upcomingSchedules, recentPayments] = await Promise.all([
    prisma.paymentSchedule.findMany({
      where: { dueDate: { lt: today }, status: { notIn: ['PAID', 'SKIPPED', 'CANCELLED'] } },
      include: { unit: { include: { property: true } }, lease: { include: { primaryTenant: true } } },
      orderBy: { dueDate: 'asc' },
    }),
    prisma.paymentSchedule.findMany({
      where: { dueDate: { gte: today, lte: next14Days }, status: { notIn: ['PAID', 'SKIPPED', 'CANCELLED'] } },
      include: { unit: { include: { property: true } }, lease: { include: { primaryTenant: true } } },
      orderBy: { dueDate: 'asc' },
    }),
    prisma.payment.findMany({
      include: { lease: { include: { unit: { include: { property: true } }, primaryTenant: true } }, tenant: true },
      orderBy: { receivedAt: 'desc' },
      take: 30,
    }),
  ]);

  const scheduleCard = (schedule: (typeof overdueSchedules)[number]) => (
    <div key={schedule.id} className="rounded-lg border border-slate-100 px-4 py-3">
      <div className="flex flex-col gap-2 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <Link href={`/units/${schedule.unitId}`} className="text-sm font-medium text-slate-900 hover:text-sky-600">
            {schedule.unit.property.propertyName}{schedule.unit.unitName ? ` • ${schedule.unit.unitName}` : ` • ${schedule.unit.unitCode}`}
          </Link>
          <p className="mt-0.5 text-xs text-slate-500">Tenant: {schedule.lease.primaryTenant.legalName}</p>
          <p className="text-xs text-slate-500">Due {formatDate(schedule.dueDate)} • {formatCurrency(schedule.expectedAmount)}</p>
        </div>
        <div className="flex items-center gap-1.5">
          <StatusBadge value={getScheduleDisplayStatus(schedule.dueDate, schedule.status)} />
          {dueSoon(schedule.dueDate) && schedule.status !== 'PAID' ? <StatusBadge value="DUE_SOON" /> : null}
        </div>
      </div>
      <form action={markSchedulePaidAction.bind(null, schedule.id)} className="mt-3 flex flex-wrap items-center gap-2">
        <input type="hidden" name="paymentMethod" value="bank_transfer" />
        <input type="hidden" name="receivedAt" value={new Date().toISOString().slice(0, 10)} />
        <input name="referenceNo" placeholder="Reference / slip no." className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-900 outline-none focus:border-sky-400 placeholder:text-slate-400" />
        <SubmitButton label="Mark paid" pendingLabel="Recording…" className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500" />
      </form>
    </div>
  );

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Payments</h1>
        <p className="mt-1 text-sm text-slate-500">การชำระเงิน — ติดตาม ยืนยัน และดูประวัติ</p>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <SectionCard title="Overdue" subtitle="Past-due items needing confirmation">
          <div className="space-y-3">
            {overdueSchedules.length === 0 ? (
              <div className="flex items-center gap-2 rounded-lg bg-emerald-50 px-4 py-3">
                <svg className="h-5 w-5 text-emerald-500" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" /></svg>
                <p className="text-sm text-emerald-700">No overdue payments.</p>
              </div>
            ) : overdueSchedules.map(scheduleCard)}
          </div>
        </SectionCard>

        <SectionCard title="Upcoming" subtitle="Due within 14 days">
          <div className="space-y-3">
            {upcomingSchedules.length === 0 ? (
              <p className="text-sm text-slate-500">No upcoming schedules.</p>
            ) : upcomingSchedules.map(scheduleCard)}
          </div>
        </SectionCard>
      </div>

      <SectionCard title="Payment History" subtitle="Recorded receipts across all leases">
        <div className="overflow-x-auto">
          <table className="min-w-full text-left">
            <thead>
              <tr className="border-b border-slate-100">
                <th className="pb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">Received</th>
                <th className="pb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">Amount</th>
                <th className="pb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">Tenant</th>
                <th className="pb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">Unit</th>
                <th className="pb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">Method</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {recentPayments.length === 0 ? (
                <tr><td colSpan={5} className="py-6 text-center text-sm text-slate-500">No payments recorded yet.</td></tr>
              ) : (
                recentPayments.map((payment) => (
                  <tr key={payment.id} className="hover:bg-slate-50/50">
                    <td className="py-2.5 pr-4 text-sm text-slate-600">{formatDateTime(payment.receivedAt)}</td>
                    <td className="py-2.5 pr-4 text-sm font-medium text-slate-900">{formatCurrency(payment.amount)}</td>
                    <td className="py-2.5 pr-4 text-sm text-slate-600">{payment.tenant?.legalName ?? payment.lease?.primaryTenant.legalName ?? '—'}</td>
                    <td className="py-2.5 pr-4 text-sm text-slate-600">
                      {payment.lease ? (
                        <Link href={`/units/${payment.lease.unitId}`} className="hover:text-sky-600">
                          {payment.lease.unit.property.propertyName}{payment.lease.unit.unitName ? ` • ${payment.lease.unit.unitName}` : ` • ${payment.lease.unit.unitCode}`}
                        </Link>
                      ) : '—'}
                    </td>
                    <td className="py-2.5 text-sm text-slate-600">{payment.paymentMethod}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
}
