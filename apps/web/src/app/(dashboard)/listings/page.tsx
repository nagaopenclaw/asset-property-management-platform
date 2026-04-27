import Link from 'next/link';
import { OPEN_CAMPAIGN_STATUSES } from '@/lib/options';
import { formatCurrency, formatDateTime } from '@/lib/format';
import { prisma } from '@/lib/prisma';
import { SectionCard } from '@/components/section-card';
import { StatusBadge } from '@/components/status-badge';

export default async function ListingsIndexPage() {
  const campaigns = await prisma.rentFinderCampaign.findMany({
    where: { campaignStatus: { in: OPEN_CAMPAIGN_STATUSES } },
    include: { property: true, unit: true, publications: { include: { channel: true } }, leads: { include: { sourceChannel: true, publication: { include: { channel: true } } }, orderBy: [{ inquiryDate: 'desc' }, { createdAt: 'desc' }] } },
    orderBy: { updatedAt: 'desc' },
  });

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Website Listings</h1>
        <p className="mt-1 text-sm text-slate-500">ประกาศเช่า — หน้าเว็บสำหรับแคมเปญที่เปิดอยู่</p>
      </div>

      <SectionCard title="Active Listings" subtitle={`ทั้งหมด ${campaigns.length} ประกาศ`}>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {campaigns.length === 0 ? (
            <div className="text-center py-12 rounded-lg border border-dashed border-slate-300">
              <svg className="mx-auto h-10 w-10 text-slate-400" fill="none" viewBox="0 0 24 24" strokeWidth={1} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M12 21a9.004 9.004 0 0 0 8.716-6.747M12 21a9.004 9.004 0 0 1-8.716-6.747M12 21c2.485 0 4.5-4.03 4.5-9S14.485 3 12 3m0 18c-2.485 0-4.5-4.03-4.5-9S9.515 3 12 3m0 0a8.997 8.997 0 0 1 7.843 4.582M12 3a8.997 8.997 0 0 0-7.843 4.582m15.686 0A11.953 11.953 0 0 1 12 10.5c-2.998 0-5.74-1.1-7.843-2.918m15.686 0A8.959 8.959 0 0 1 21 12c0 .778-.099 1.533-.284 2.253m0 0A17.919 17.919 0 0 1 12 16.5c-3.162 0-6.133-.815-8.716-2.247m0 0A9.015 9.015 0 0 1 3 12c0-1.605.42-3.113 1.157-4.418" /></svg>
              <p className="mt-3 text-sm text-slate-500">No active listings yet.</p>
            </div>
          ) : (
            campaigns.map((campaign) => {
              const websitePublication = campaign.publications.find((p) => p.channel.channelCode === 'website_listing') ?? null;
              const websiteInquiries = campaign.leads.filter((l) => l.sourceChannel?.channelCode === 'website_listing' || l.publication?.channel.channelCode === 'website_listing');
              const latestWebsiteInquiry = websiteInquiries[0] ?? null;

              return (
                <Link key={campaign.id} href={`/listings/${campaign.id}`} className="block rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-sky-200 hover:shadow-md">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-base font-semibold text-slate-900">{campaign.thaiHeadline ?? campaign.englishHeadline ?? 'Listing'}</p>
                      <p className="mt-0.5 text-sm text-slate-500">{campaign.property.propertyName}{campaign.unit.unitName ? ` • ${campaign.unit.unitName}` : ` • ${campaign.unit.unitCode}`}</p>
                    </div>
                    <StatusBadge value={campaign.campaignStatus} />
                  </div>
                  <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-500">
                    <span className="font-medium text-slate-700">{formatCurrency(campaign.targetRentAmount ?? campaign.unit.marketRentAmount)}</span>
                    <span>{campaign.locationSummary ?? campaign.property.province ?? 'Thailand'}</span>
                    <span>{campaign.publications.length} channels</span>
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-3">
                    <div className="rounded-lg bg-slate-50 px-3 py-2 text-center">
                      <p className="text-xs text-slate-500">Inquiries</p>
                      <p className="text-lg font-bold text-slate-900">{websiteInquiries.length}</p>
                    </div>
                    <div className="rounded-lg bg-slate-50 px-3 py-2 text-center">
                      <p className="text-xs text-slate-500">Latest</p>
                      <p className="text-sm font-semibold text-slate-900">{latestWebsiteInquiry ? formatDateTime(latestWebsiteInquiry.inquiryDate) : '—'}</p>
                    </div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    {websitePublication ? <StatusBadge value={websitePublication.publicationStatus} /> : null}
                    {campaign.publications.slice(0, 3).map((pub) => (
                      <span key={pub.id} className="rounded-md border border-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">{pub.channel.channelName}</span>
                    ))}
                  </div>
                </Link>
              );
            })
          )}
        </div>
      </SectionCard>
    </div>
  );
}
