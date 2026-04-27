import Link from 'next/link';
import { formatCurrency, formatDateTime } from '@/lib/format';
import { prisma } from '@/lib/prisma';
import { campaignStatusOptions } from '@/lib/options';
import { SectionCard } from '@/components/section-card';
import { StatCard } from '@/components/stat-card';
import { StatusBadge } from '@/components/status-badge';

type CampaignFilter = 'all' | 'open' | 'closed';

function parseFilter(raw: string | null): CampaignFilter {
  if (raw === 'open' || raw === 'closed') return raw;
  return 'all';
}

export default async function CampaignsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status: rawStatus } = await searchParams;
  const filter = parseFilter(rawStatus ?? null);

  const campaigns = await prisma.rentFinderCampaign.findMany({
    include: { property: true, unit: true, publications: { include: { channel: true }, orderBy: { createdAt: 'asc' } }, leads: true },
    orderBy: { updatedAt: 'desc' },
  });

  const allCampaigns = campaigns;
  const openCampaigns = campaigns.filter((c) => ['AWAITING_REVIEW', 'APPROVED', 'PUBLISHING', 'LIVE', 'PAUSED', 'DRAFT', 'COPY_GENERATING'].includes(c.campaignStatus));
  const closedCampaigns = campaigns.filter((c) => ['CLOSED', 'CONVERTED'].includes(c.campaignStatus));
  const filteredCampaigns = filter === 'open' ? openCampaigns : filter === 'closed' ? closedCampaigns : allCampaigns;

  const activeCount = openCampaigns.length;
  const closedCount = closedCampaigns.length;
  const postedNoLeadCount = allCampaigns.filter((c) => c.publications.some((p) => p.publicationStatus === 'POSTED') && c.leads.length === 0).length;
  const followUpCount = allCampaigns.reduce((sum, c) => sum + c.leads.filter((l) => l.status === 'FOLLOW_UP_NEEDED').length, 0);

  const filterTabs: { key: CampaignFilter; label: string; count: number }[] = [
    { key: 'all', label: 'All', count: allCampaigns.length },
    { key: 'open', label: 'Open', count: openCampaigns.length },
    { key: 'closed', label: 'Closed', count: closedCampaigns.length },
  ];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Campaigns</h1>
        <p className="mt-1 text-sm text-slate-500">Rent Finder — แคมเปญหาผู้เช่า ประกาศ และติดตาม</p>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Active" value={activeCount} description="Drafts, live, pending" accent="emerald" />
        <StatCard label="Closed" value={closedCount} description="Rented or closed" accent="slate" />
        <StatCard label="No Leads" value={postedNoLeadCount} description="Posted, no response" accent="amber" />
        <StatCard label="Follow Up" value={followUpCount} description="Leads need action" accent="rose" />
      </section>

      <SectionCard title="Rent Finder Campaigns" subtitle="Organic posting workbench for Thailand distribution">
        <div className="mb-5 flex flex-wrap gap-2">
          {filterTabs.map((tab) => (
            <Link
              key={tab.key}
              href={tab.key === 'all' ? '/campaigns' : `/campaigns?status=${tab.key}`}
              className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${filter === tab.key ? 'bg-sky-600 text-white' : 'border border-slate-200 text-slate-700 hover:border-sky-300 hover:text-sky-700'}`}
            >
              {tab.label} ({tab.count})
            </Link>
          ))}
        </div>

        <div className="mb-5 flex flex-wrap gap-2">
          {campaignStatusOptions.map((opt) => {
            const count = allCampaigns.filter((c) => c.campaignStatus === opt.value).length;
            if (count === 0) return null;
            return (
              <Link key={opt.value} href={`/campaigns?status=${['CONVERTED', 'CLOSED'].includes(opt.value) ? 'closed' : 'open'}`} className="inline-flex items-center gap-1.5 rounded-md border border-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600 hover:border-sky-200">
                <StatusBadge value={opt.value} />
                <span>{count}</span>
              </Link>
            );
          })}
        </div>

        <div className="space-y-3">
          {filteredCampaigns.length === 0 ? (
            <p className="text-sm text-slate-500">
              {filter === 'closed' ? 'No closed campaigns.' : 'No campaigns yet. Activate Rent Finder from a vacant unit.'}
            </p>
          ) : (
            filteredCampaigns.map((campaign) => (
              <Link key={campaign.id} href={`/campaigns/${campaign.id}`} className="block rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-sky-200 hover:shadow-md">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                  <div>
                    <p className="text-base font-semibold text-slate-900">{campaign.thaiHeadline ?? campaign.englishHeadline ?? 'Rent Finder draft'}</p>
                    <p className="mt-0.5 text-sm text-slate-500">{campaign.property.propertyName}{campaign.unit.unitName ? ` • ${campaign.unit.unitName}` : ` • ${campaign.unit.unitCode}`}</p>
                    <p className="mt-0.5 text-xs text-slate-400">Updated {formatDateTime(campaign.updatedAt)} • Target {formatCurrency(campaign.targetRentAmount)}</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <StatusBadge value={campaign.campaignStatus} />
                    <StatusBadge value={campaign.toneProfile} />
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  {campaign.publications.map((pub) => (
                    <span key={pub.id} className="inline-flex rounded-md border border-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
                      {pub.channel.channelName} • {pub.publicationStatus}
                    </span>
                  ))}
                </div>
                <div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-500">
                  <span>{campaign.publications.length} channels</span>
                  <span>{campaign.leads.length} leads</span>
                  <span>{campaign.locationSummary || 'No location'}</span>
                </div>
                {campaign.notes ? <p className="mt-3 text-xs text-amber-600">Notes: {campaign.notes}</p> : null}
              </Link>
            ))
          )}
        </div>
      </SectionCard>
    </div>
  );
}
