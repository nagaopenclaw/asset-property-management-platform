import Link from 'next/link';
import type { LeadStatus } from '@prisma/client';
import { updateCampaignLeadAction } from '@/lib/actions';
import { formatDate, formatDateTime } from '@/lib/format';
import { leadStatusOptions } from '@/lib/options';
import { prisma } from '@/lib/prisma';
import { FormGrid, SelectField, TextAreaField, TextField } from '@/components/form-fields';
import { SectionCard } from '@/components/section-card';
import { StatCard } from '@/components/stat-card';
import { StatusBadge } from '@/components/status-badge';
import { SubmitButton } from '@/components/submit-button';

type LeadStatusFilter = 'all' | 'actionable' | LeadStatus;

const ACTIONABLE_LEAD_STATUSES: LeadStatus[] = ['NEW', 'CONTACTED', 'FOLLOW_UP_NEEDED', 'VIEWING_SCHEDULED', 'NEGOTIATING'];
const PRIORITY_LEAD_STATUSES: LeadStatus[] = ['NEW', 'FOLLOW_UP_NEEDED'];

function parseStatusFilter(raw?: string | null): LeadStatusFilter {
  if (raw === 'actionable') return raw;
  if (leadStatusOptions.some((o) => o.value === raw)) return raw as LeadStatus;
  return 'all';
}

function buildLeadsHref(status: LeadStatusFilter, channelId?: string | null) {
  const params = new URLSearchParams();
  if (status !== 'all') params.set('status', status);
  if (channelId) params.set('channel', channelId);
  const q = params.toString();
  return q ? `/leads?${q}` : '/leads';
}

function buildLeadLogHref(campaignId: string, sourceChannelId?: string | null, publicationId?: string | null) {
  const params = new URLSearchParams();
  if (sourceChannelId) params.set('sourceChannelId', sourceChannelId);
  if (publicationId) params.set('publicationId', publicationId);
  const q = params.toString();
  return `/campaigns/${campaignId}${q ? `?${q}` : ''}#lead-log-section`;
}

function buildLeadConversionHref(unitId: string, leadId: string) {
  return `/units/${unitId}?leadId=${leadId}#create-lease-section`;
}

export default async function LeadsPage({ searchParams }: { searchParams: Promise<{ status?: string; channel?: string }> }) {
  const { status: rawStatus, channel: rawChannel } = await searchParams;
  const statusFilter = parseStatusFilter(rawStatus ?? null);
  const channelFilter = rawChannel ?? null;

  const leads = await prisma.campaignLead.findMany({
    include: { campaign: { include: { property: true, unit: true } }, sourceChannel: true, publication: { include: { channel: true } } },
    orderBy: [{ inquiryDate: 'desc' }, { updatedAt: 'desc' }],
  });

  const leadRows = leads.map((lead) => ({
    lead,
    campaign: lead.campaign,
    property: lead.campaign.property,
    unit: lead.campaign.unit,
    resolvedChannel: lead.sourceChannel ?? lead.publication?.channel ?? null,
    publicationChannel: lead.publication?.channel ?? null,
  }));

  const leadStatusCounts = leadRows.reduce<Record<string, number>>((c, r) => { c[r.lead.status] = (c[r.lead.status] ?? 0) + 1; return c; }, {});
  const channelMap = leadRows.reduce((m, r) => { if (r.resolvedChannel) m.set(r.resolvedChannel.id, r.resolvedChannel); return m; }, new Map<string, NonNullable<(typeof leadRows)[number]['resolvedChannel']>>());
  const channelOptions = Array.from(channelMap.values()).sort((a, b) => a.channelName.localeCompare(b.channelName));
  const actionableLeadRows = leadRows.filter((r) => ACTIONABLE_LEAD_STATUSES.includes(r.lead.status));
  const priorityLeadRows = leadRows.filter((r) => PRIORITY_LEAD_STATUSES.includes(r.lead.status));
  const viewingPipelineCount = leadRows.filter((r) => ['VIEWING_SCHEDULED', 'NEGOTIATING'].includes(r.lead.status)).length;
  const selectedChannel = channelFilter ? channelMap.get(channelFilter) ?? null : null;

  const visibleLeadRows = leadRows.filter((r) => {
    const ms = statusFilter === 'all' ? true : statusFilter === 'actionable' ? ACTIONABLE_LEAD_STATUSES.includes(r.lead.status) : r.lead.status === statusFilter;
    const mc = channelFilter ? r.resolvedChannel?.id === channelFilter : true;
    return ms && mc;
  });

  const statusFilters: { key: LeadStatusFilter; label: string; count: number }[] = [
    { key: 'all', label: 'All', count: leadRows.length },
    { key: 'actionable', label: 'Actionable', count: actionableLeadRows.length },
    { key: 'NEW', label: 'New', count: leadStatusCounts.NEW ?? 0 },
    { key: 'FOLLOW_UP_NEEDED', label: 'Follow-up', count: leadStatusCounts.FOLLOW_UP_NEEDED ?? 0 },
    { key: 'VIEWING_SCHEDULED', label: 'Viewing', count: leadStatusCounts.VIEWING_SCHEDULED ?? 0 },
    { key: 'NEGOTIATING', label: 'Negotiating', count: leadStatusCounts.NEGOTIATING ?? 0 },
    { key: 'RENTED', label: 'Rented', count: leadStatusCounts.RENTED ?? 0 },
    { key: 'LOST', label: 'Lost', count: leadStatusCounts.LOST ?? 0 },
  ];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Leads Inbox</h1>
        <p className="mt-1 text-sm text-slate-500">ผู้สนใจเช่า — ติดตาม อัปเดต และแปลงเป็นสัญญา</p>
      </div>

      <section className="grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
        <StatCard label="Total" value={leadRows.length} description="ผู้สนใจทั้งหมด" accent="slate" />
        <StatCard label="Actionable" value={actionableLeadRows.length} description="Need follow-up" accent="amber" />
        <StatCard label="Priority" value={priorityLeadRows.length} description="New + follow-up" accent="rose" />
        <StatCard label="Pipeline" value={viewingPipelineCount} description="Viewing / negotiation" accent="blue" />
        <StatCard label="Closed" value={`${leadStatusCounts.RENTED ?? 0} / ${leadStatusCounts.LOST ?? 0}`} description="Rented / Lost" accent="violet" />
      </section>

      <SectionCard title="Lead Records" subtitle={`Showing ${visibleLeadRows.length} of ${leadRows.length}`}
        action={
          <div className="flex gap-2">
            <Link href="/campaigns" className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 hover:border-sky-300 hover:text-sky-700">Campaigns</Link>
            <Link href="/leads?status=actionable" className="rounded-lg bg-sky-600 px-3 py-2 text-sm font-semibold text-white hover:bg-sky-500">Actionable</Link>
          </div>
        }
      >
        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Status</p>
          <div className="flex flex-wrap gap-2">
            {statusFilters.map((f) => (
              <Link key={f.key} href={buildLeadsHref(f.key, channelFilter)} className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition ${statusFilter === f.key ? 'bg-sky-600 text-white' : 'border border-slate-200 text-slate-700 hover:border-sky-300'}`}>
                {f.label} ({f.count})
              </Link>
            ))}
          </div>
        </div>

        {channelOptions.length > 0 && (
          <div className="mt-4 space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Channels</p>
            <div className="flex flex-wrap gap-2">
              <Link href={buildLeadsHref(statusFilter)} className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition ${!channelFilter ? 'bg-slate-900 text-white' : 'border border-slate-200 text-slate-700 hover:border-sky-300'}`}>
                All ({leadRows.length})
              </Link>
              {channelOptions.map((ch) => {
                const cnt = leadRows.filter((r) => r.resolvedChannel?.id === ch.id).length;
                return <Link key={ch.id} href={buildLeadsHref(statusFilter, ch.id)} className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition ${channelFilter === ch.id ? 'bg-slate-900 text-white' : 'border border-slate-200 text-slate-700 hover:border-sky-300'}`}>{ch.channelName} ({cnt})</Link>;
              })}
            </div>
          </div>
        )}
      </SectionCard>

      <div className="grid gap-6 xl:grid-cols-[0.95fr_1.05fr]">
        <SectionCard title="Priority Follow-Up" subtitle="Start with these">
          <div className="space-y-3">
            {priorityLeadRows.length === 0 ? (
              <div className="flex items-center gap-2 rounded-lg bg-emerald-50 px-4 py-3">
                <svg className="h-5 w-5 text-emerald-500" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" /></svg>
                <p className="text-sm text-emerald-700">No priority leads.</p>
              </div>
            ) : (
              priorityLeadRows.slice(0, 8).map((row) => (
                <div key={row.lead.id} className="rounded-lg border border-amber-200 bg-amber-50/40 px-4 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-slate-900">{row.lead.contactName}</p>
                      <p className="text-xs text-slate-500">{row.property.propertyName}{row.unit.unitName ? ` • ${row.unit.unitName}` : ` • ${row.unit.unitCode}`}</p>
                      <p className="text-xs text-slate-400">{row.resolvedChannel?.channelName ?? 'Unknown'} • {formatDate(row.lead.inquiryDate)}</p>
                    </div>
                    <StatusBadge value={row.lead.status} />
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Link href={`/campaigns/${row.campaign.id}`} className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:border-sky-200">Campaign</Link>
                    {!['RENTED', 'LOST'].includes(row.lead.status) && <Link href={buildLeadConversionHref(row.unit.id, row.lead.id)} className="rounded-md border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-700 hover:bg-sky-100">Create lease</Link>}
                    <Link href={buildLeadLogHref(row.campaign.id, row.resolvedChannel?.id, row.lead.publicationId)} className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:border-sky-200">Log lead</Link>
                  </div>
                </div>
              ))
            )}
          </div>
        </SectionCard>

        <SectionCard title="All Leads" subtitle="Update status, notes, and outcomes">
          <div className="space-y-4">
            {visibleLeadRows.length === 0 ? (
              <p className="text-sm text-slate-500">No leads match the current filters.</p>
            ) : (
              visibleLeadRows.map((row) => {
                async function updateLeadAction(formData: FormData) {
                  'use server';
                  await updateCampaignLeadAction(row.lead.id, formData);
                }
                return (
                  <form key={row.lead.id} action={updateLeadAction} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="flex flex-col gap-2 lg:flex-row lg:items-start lg:justify-between">
                      <div>
                        <p className="text-base font-semibold text-slate-900">{row.lead.contactName}</p>
                        <p className="text-sm text-slate-500">{row.property.propertyName}{row.unit.unitName ? ` • ${row.unit.unitName}` : ` • ${row.unit.unitCode}`}</p>
                        <p className="text-xs text-slate-400">{row.lead.contactMethod ?? 'Unknown'}{row.lead.contactValue ? ` • ${row.lead.contactValue}` : ''}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge value={row.lead.status} />
                        <span className="text-xs text-slate-400">{formatDateTime(row.lead.updatedAt)}</span>
                      </div>
                    </div>

                    <div className="mt-4 grid gap-4 lg:grid-cols-2">
                      <div className="rounded-lg bg-slate-50 p-4">
                        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Inquiry</p>
                        <div className="mt-2 space-y-1 text-sm text-slate-600">
                          <p>Date: {formatDate(row.lead.inquiryDate)}</p>
                          <p>Channel: {row.resolvedChannel?.channelName ?? 'Unknown'}</p>
                          <p>Publication: {row.publicationChannel?.channelName ?? 'Unlinked'}</p>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <Link href={`/campaigns/${row.campaign.id}`} className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:border-sky-200">Campaign</Link>
                          {!['RENTED', 'LOST'].includes(row.lead.status) && <Link href={buildLeadConversionHref(row.unit.id, row.lead.id)} className="rounded-md border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-700 hover:bg-sky-100">Create lease</Link>}
                          <Link href={buildLeadLogHref(row.campaign.id, row.resolvedChannel?.id, row.lead.publicationId)} className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:border-sky-200">Log lead</Link>
                        </div>
                      </div>
                      <div className="rounded-lg bg-slate-50 p-4">
                        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Campaign</p>
                        <div className="mt-2 flex gap-1.5">
                          <StatusBadge value={row.campaign.campaignStatus} />
                          <StatusBadge value={row.campaign.toneProfile} />
                        </div>
                      </div>
                    </div>

                    <div className="mt-4">
                      <FormGrid columns={2}>
                        <SelectField label="Lead status" name="leadStatus" options={leadStatusOptions} defaultValue={row.lead.status} />
                        <TextField label="Outcome" name="outcome" defaultValue={row.lead.outcome} placeholder="Viewing booked / deposit paid / lost" />
                        <TextField label="Contact method" name="contactMethod" defaultValue={row.lead.contactMethod} placeholder="LINE / phone / Facebook" />
                        <TextField label="Contact value" name="contactValue" defaultValue={row.lead.contactValue} placeholder="@lineid / phone / link" />
                      </FormGrid>
                    </div>
                    <div className="mt-4">
                      <TextAreaField label="Notes" name="notes" defaultValue={row.lead.notes} rows={3} placeholder="Next action, pricing feedback, timeline" />
                    </div>
                    <div className="mt-4">
                      <SubmitButton label="Update lead" pendingLabel="Updating…" />
                    </div>
                  </form>
                );
              })
            )}
          </div>
        </SectionCard>
      </div>
    </div>
  );
}
