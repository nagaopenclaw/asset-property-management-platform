import Link from 'next/link';
import { addDays, startOfDay } from 'date-fns';
import { activateRentFinderModeAction } from '@/lib/actions';
import { prisma } from '@/lib/prisma';
import { ACTIVE_LEASE_STATUSES, OPEN_CAMPAIGN_STATUSES } from '@/lib/options';
import { dueSoon, formatCurrency, formatDate, getScheduleDisplayStatus, humanizeEnum } from '@/lib/format';
import { SectionCard } from '@/components/section-card';
import { StatCard } from '@/components/stat-card';
import { StatusBadge } from '@/components/status-badge';
import { SubmitButton } from '@/components/submit-button';

export default async function DashboardPage() {
  const today = startOfDay(new Date());
  const next14Days = addDays(today, 14);
  const next30Days = addDays(today, 30);

  const [
    totalProperties,
    totalUnits,
    occupiedUnits,
    vacantUnitsCount,
    expiringLeases,
    upcomingSchedules,
    overdueSchedules,
    activeCampaigns,
    recentProperties,
    vacantUnits,
    campaignOperations,
    vacantUnitsWithoutCampaign,
  ] = await Promise.all([
    prisma.property.count(),
    prisma.unit.count(),
    prisma.unit.count({ where: { occupancyStatus: 'OCCUPIED' } }),
    prisma.unit.count({ where: { occupancyStatus: 'VACANT' } }),
    prisma.lease.findMany({
      where: {
        status: { in: ACTIVE_LEASE_STATUSES },
        endDate: { gte: today, lte: next30Days },
      },
      include: { property: true, unit: true, primaryTenant: true },
      orderBy: { endDate: 'asc' },
      take: 8,
    }),
    prisma.paymentSchedule.findMany({
      where: {
        dueDate: { gte: today, lte: next14Days },
        status: { notIn: ['PAID', 'SKIPPED', 'CANCELLED'] },
      },
      include: { lease: { include: { primaryTenant: true } }, unit: { include: { property: true } } },
      orderBy: { dueDate: 'asc' },
      take: 10,
    }),
    prisma.paymentSchedule.findMany({
      where: {
        dueDate: { lt: today },
        status: { notIn: ['PAID', 'SKIPPED', 'CANCELLED'] },
      },
      include: { lease: { include: { primaryTenant: true } }, unit: { include: { property: true } } },
      orderBy: { dueDate: 'asc' },
      take: 10,
    }),
    prisma.rentFinderCampaign.findMany({
      where: { campaignStatus: { in: OPEN_CAMPAIGN_STATUSES } },
      include: { property: true, unit: true },
      orderBy: { updatedAt: 'desc' },
      take: 6,
    }),
    prisma.property.findMany({
      include: { units: true },
      orderBy: { updatedAt: 'desc' },
      take: 6,
    }),
    prisma.unit.findMany({
      where: { occupancyStatus: 'VACANT' },
      include: { property: true, campaigns: { where: { campaignStatus: { in: OPEN_CAMPAIGN_STATUSES } }, orderBy: { updatedAt: 'desc' }, take: 1 } },
      orderBy: { updatedAt: 'desc' },
      take: 8,
    }),
    prisma.rentFinderCampaign.findMany({
      include: { property: true, unit: true, publications: true, leads: { include: { sourceChannel: true } } },
      orderBy: { updatedAt: 'desc' },
    }),
    prisma.unit.findMany({
      where: { occupancyStatus: 'VACANT', campaigns: { none: { campaignStatus: { in: OPEN_CAMPAIGN_STATUSES } } } },
      include: { property: true },
      orderBy: { updatedAt: 'desc' },
      take: 6,
    }),
  ]);

  const postedButNoLeads = campaignOperations.filter(
    (c) => c.publications.some((p) => p.publicationStatus === 'POSTED') && c.leads.length === 0,
  );
  const leadsNeedingFollowUp = campaignOperations.flatMap((c) =>
    c.leads.filter((l) => l.status === 'FOLLOW_UP_NEEDED').map((l) => ({ lead: l, campaign: c })),
  );
  const topLeadSources = Array.from(
    campaignOperations
      .flatMap((c) => c.leads)
      .reduce((map, lead) => {
        const key = lead.sourceChannel?.channelName ?? 'Unknown source';
        map.set(key, (map.get(key) ?? 0) + 1);
        return map;
      }, new Map<string, number>()),
  ).sort((a, b) => b[1] - a[1]).slice(0, 5);

  return (
    <div className="space-y-8">
      {/* Page header */}
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Dashboard</h1>
        <p className="mt-1 text-sm text-slate-500">ภาพรวมทรัพย์สิน — ยูนิต สัญญา การชำระ และ Rent Finder</p>
      </div>

      {/* Stats row */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Total Properties" value={totalProperties} description="ทรัพย์สินทั้งหมด" accent="slate" />
        <StatCard label="Total Units" value={totalUnits} description="ยูนิตที่ติดตาม" accent="blue" />
        <StatCard label="Occupied" value={occupiedUnits} description="มีสัญญาใช้งาน" accent="emerald" />
        <StatCard label="Vacant" value={vacantUnitsCount} description="ว่าง — พร้อมติดตาม" accent="amber" />
      </section>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Expiring Soon" value={expiringLeases.length} description="หมดสัญญาใน 30 วัน" accent="violet" />
        <StatCard label="Due Payments" value={upcomingSchedules.length} description="ชำระใน 14 วัน" accent="blue" />
        <StatCard label="Overdue" value={overdueSchedules.length} description="เลยกำหนดชำระ" accent="rose" />
        <StatCard label="Active Campaigns" value={activeCampaigns.length} description="แคมเปญหาผู้เช่า" accent="emerald" />
      </section>

      {/* Quick actions */}
      <div className="flex flex-wrap gap-3">
        <Link href="/properties" className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-sky-500">
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" /></svg>
          Add Property
        </Link>
        <Link href="/lease-uploads" className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-sky-300 hover:text-sky-700">
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5m-13.5-9L12 3m0 0 4.5 4.5M12 3v13.5" /></svg>
          Upload Lease
        </Link>
        <Link href="/payments" className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-sky-300 hover:text-sky-700">
          Review Payments
        </Link>
        <Link href="/campaigns" className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-sky-300 hover:text-sky-700">
          Rent Finder
        </Link>
        <Link href="/leads?status=actionable" className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:border-sky-300 hover:text-sky-700">
          Follow Up Leads
        </Link>
      </div>

      {/* Rent Finder operations + Vacant no campaign */}
      <div className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
        <SectionCard title="Rent Finder Operations" subtitle="Thailand distribution progress">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: 'Awaiting review', value: campaignOperations.filter(c => c.campaignStatus === 'AWAITING_REVIEW').length },
              { label: 'Posted, no leads', value: postedButNoLeads.length },
              { label: 'Follow-up needed', value: leadsNeedingFollowUp.length },
              { label: 'Vacant, no campaign', value: vacantUnitsWithoutCampaign.length },
            ].map((item) => (
              <div key={item.label} className="rounded-lg bg-slate-50 px-4 py-3">
                <p className="text-xs font-medium uppercase tracking-wider text-slate-500">{item.label}</p>
                <p className="mt-1 text-2xl font-bold text-slate-900">{item.value}</p>
              </div>
            ))}
          </div>
          <div className="mt-4 flex gap-3">
            <Link href="/campaigns" className="text-sm font-semibold text-sky-600 hover:text-sky-500">Open campaigns →</Link>
            <Link href="/leads?status=actionable" className="text-sm font-semibold text-sky-600 hover:text-sky-500">Leads inbox →</Link>
          </div>
        </SectionCard>

        <SectionCard title="Vacant — No Campaign" subtitle="ยูนิตว่างที่ยังไม่มีแคมเปญ">
          <div className="space-y-3">
            {vacantUnitsWithoutCampaign.length === 0 ? (
              <div className="flex items-center gap-2 rounded-lg bg-emerald-50 px-4 py-3">
                <svg className="h-5 w-5 text-emerald-500" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" /></svg>
                <p className="text-sm text-emerald-700">All vacant units have campaigns.</p>
              </div>
            ) : (
              vacantUnitsWithoutCampaign.map((unit) => {
                const unitWithCampaigns = vacantUnits.find((u) => u.id === unit.id);
                const hasActiveCampaign = (unitWithCampaigns?.campaigns?.length ?? 0) > 0;
                if (hasActiveCampaign) return null;
                const action = activateRentFinderModeAction.bind(null, unit.id);
                return (
                  <div key={unit.id} className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50/50 px-4 py-3">
                    <Link href={`/units/${unit.id}`} className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-slate-900">{unit.property.propertyName}{unit.unitName ? ` • ${unit.unitName}` : ` • ${unit.unitCode}`}</p>
                      <p className="mt-0.5 text-xs text-slate-500">{unit.property.province ?? 'Unknown'} • {formatCurrency(unit.marketRentAmount)}</p>
                    </Link>
                    <form action={action}>
                      <SubmitButton label="Activate" pendingLabel="Activating…" className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-400" />
                    </form>
                  </div>
                );
              })
            )}
          </div>
        </SectionCard>
      </div>

      {/* Top lead sources + Vacant units */}
      <div className="grid gap-6 xl:grid-cols-[0.8fr_1.2fr]">
        <SectionCard title="Top Lead Sources" subtitle="Best-performing channels" action={<Link href="/leads" className="text-sm font-semibold text-sky-600 hover:text-sky-500">All leads →</Link>}>
          <div className="space-y-2">
            {topLeadSources.length === 0 ? (
              <p className="text-sm text-slate-500">No leads yet.</p>
            ) : (
              topLeadSources.map(([source, count]) => (
                <div key={source} className="flex items-center justify-between rounded-lg border border-slate-100 px-4 py-2.5">
                  <span className="text-sm font-medium text-slate-900">{source}</span>
                  <span className="inline-flex items-center rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-semibold text-sky-700">{count} leads</span>
                </div>
              ))
            )}
          </div>
        </SectionCard>

        <SectionCard title="Vacant Units" subtitle="ยูนิตว่างที่ต้องปล่อยเช่า" action={<Link href="/properties" className="text-sm font-semibold text-sky-600 hover:text-sky-500">Manage →</Link>}>
          <div className="space-y-3">
            {vacantUnits.length === 0 ? (
              <p className="text-sm text-slate-500">No vacant units.</p>
            ) : (
              vacantUnits.map((unit) => (
                <Link key={unit.id} href={`/units/${unit.id}`} className="block rounded-lg border border-slate-100 px-4 py-3 transition hover:border-sky-200 hover:bg-sky-50/30">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{unit.property.propertyName}{unit.unitName ? ` • ${unit.unitName}` : ` • ${unit.unitCode}`}</p>
                      <p className="mt-0.5 text-xs text-slate-500">{unit.property.province ?? 'Unknown location'}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <StatusBadge value={unit.occupancyStatus} />
                      <StatusBadge value={unit.listingStatus} />
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                    <span>Rent: {formatCurrency(unit.marketRentAmount)}</span>
                    <span>Area: {unit.areaSqm ? `${unit.areaSqm} sqm` : '—'}</span>
                    <span>Campaign: {unit.campaigns[0] ? humanizeEnum(unit.campaigns[0].campaignStatus) : 'Not started'}</span>
                  </div>
                </Link>
              ))
            )}
          </div>
        </SectionCard>
      </div>

      {/* Recent properties + Expiring leases */}
      <div className="grid gap-6 xl:grid-cols-2">
        <SectionCard title="Recent Properties" subtitle="Latest portfolio activity">
          <div className="space-y-3">
            {recentProperties.length === 0 ? (
              <div className="text-center py-8">
                <p className="text-sm text-slate-500">No properties yet.</p>
                <Link href="/properties" className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-sky-600 hover:text-sky-500">
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" /></svg>
                  Create your first property
                </Link>
              </div>
            ) : (
              recentProperties.map((property) => {
                const occupied = property.units.filter((u) => u.occupancyStatus === 'OCCUPIED').length;
                const vacant = property.units.filter((u) => u.occupancyStatus === 'VACANT').length;
                return (
                  <Link key={property.id} href={`/properties/${property.id}`} className="block rounded-lg border border-slate-100 px-4 py-3 transition hover:border-sky-200 hover:bg-sky-50/30">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{property.propertyName}</p>
                        <p className="mt-0.5 text-xs text-slate-500">{property.propertyCode} • {property.province ?? 'Unknown'}</p>
                      </div>
                      <StatusBadge value={property.status} />
                    </div>
                    <div className="mt-2 flex gap-4 text-xs text-slate-500">
                      <span>{property.units.length} units</span>
                      <span className="text-emerald-600">{occupied} occupied</span>
                      <span className="text-amber-600">{vacant} vacant</span>
                    </div>
                  </Link>
                );
              })
            )}
          </div>
        </SectionCard>

        <SectionCard title="Leases Expiring Soon" subtitle="Renewals or vacancy preparation">
          <div className="overflow-x-auto">
            <table className="min-w-full text-left">
              <thead>
                <tr className="border-b border-slate-100">
                  <th className="pb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">Property / Unit</th>
                  <th className="pb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">Tenant</th>
                  <th className="pb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">End Date</th>
                  <th className="pb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {expiringLeases.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-sm text-slate-500">
                      No leases expiring in 30 days.
                    </td>
                  </tr>
                ) : (
                  expiringLeases.map((lease) => (
                    <tr key={lease.id} className="hover:bg-slate-50/50">
                      <td className="py-2.5 pr-4">
                        <Link href={`/units/${lease.unitId}`} className="text-sm font-medium text-slate-900 hover:text-sky-600">
                          {lease.property.propertyName}{lease.unit.unitName ? ` • ${lease.unit.unitName}` : ` • ${lease.unit.unitCode}`}
                        </Link>
                      </td>
                      <td className="py-2.5 pr-4 text-sm text-slate-600">{lease.primaryTenant.legalName}</td>
                      <td className="py-2.5 pr-4 text-sm text-slate-600">{formatDate(lease.endDate)}</td>
                      <td className="py-2.5"><StatusBadge value={lease.status} /></td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </SectionCard>
      </div>

      {/* Payments + Active campaigns */}
      <div className="grid gap-6 xl:grid-cols-2">
        <SectionCard title="Upcoming + Overdue Payments" subtitle="Receivables overview" action={<Link href="/payments" className="text-sm font-semibold text-sky-600 hover:text-sky-500">All payments →</Link>}>
          <div className="space-y-3">
            {[...overdueSchedules, ...upcomingSchedules].slice(0, 8).map((schedule) => (
              <div key={schedule.id} className="rounded-lg border border-slate-100 px-4 py-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <Link href={`/units/${schedule.unitId}`} className="text-sm font-medium text-slate-900 hover:text-sky-600">
                      {schedule.unit.property.propertyName}{schedule.unit.unitName ? ` • ${schedule.unit.unitName}` : ` • ${schedule.unit.unitCode}`}
                    </Link>
                    <p className="mt-0.5 text-xs text-slate-500">{schedule.lease.primaryTenant.legalName}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-semibold text-slate-900">{formatCurrency(schedule.expectedAmount)}</p>
                    <p className="text-xs text-slate-500">Due {formatDate(schedule.dueDate)}</p>
                  </div>
                </div>
                <div className="mt-2 flex items-center gap-1.5">
                  <StatusBadge value={getScheduleDisplayStatus(schedule.dueDate, schedule.status)} />
                  {dueSoon(schedule.dueDate) && schedule.status !== 'PAID' ? <StatusBadge value="DUE_SOON" /> : null}
                </div>
              </div>
            ))}
            {overdueSchedules.length === 0 && upcomingSchedules.length === 0 ? (
              <div className="flex items-center gap-2 rounded-lg bg-emerald-50 px-4 py-3">
                <svg className="h-5 w-5 text-emerald-500" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" /></svg>
                <p className="text-sm text-emerald-700">All payments up to date.</p>
              </div>
            ) : null}
          </div>
        </SectionCard>

        <SectionCard title="Active Rent Finder Campaigns" subtitle="Thai/English listing & platform readiness" action={<Link href="/campaigns" className="text-sm font-semibold text-sky-600 hover:text-sky-500">All campaigns →</Link>}>
          <div className="grid gap-3 sm:grid-cols-2">
            {activeCampaigns.length === 0 ? (
              <p className="text-sm text-slate-500">No active campaigns. Activate from a vacant unit.</p>
            ) : (
              activeCampaigns.map((campaign) => (
                <Link key={campaign.id} href={`/campaigns/${campaign.id}`} className="block rounded-lg border border-slate-100 px-4 py-3 transition hover:border-sky-200 hover:bg-sky-50/30">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">{campaign.property.propertyName}{campaign.unit.unitName ? ` • ${campaign.unit.unitName}` : ` • ${campaign.unit.unitCode}`}</p>
                      <p className="mt-0.5 text-xs text-slate-500 truncate">{campaign.thaiHeadline ?? campaign.englishHeadline ?? 'Draft pending'}</p>
                    </div>
                    <StatusBadge value={campaign.campaignStatus} />
                  </div>
                  <p className="mt-2 text-sm font-medium text-slate-700">Target: {formatCurrency(campaign.targetRentAmount)}</p>
                </Link>
              ))
            )}
          </div>
        </SectionCard>
      </div>
    </div>
  );
}
