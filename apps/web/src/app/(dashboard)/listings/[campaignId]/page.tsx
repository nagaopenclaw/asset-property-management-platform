import Link from 'next/link';
import { notFound } from 'next/navigation';
import { captureWebsiteListingLeadAction } from '@/lib/actions';
import { formatCurrency, formatDateTime } from '@/lib/format';
import { OPEN_CAMPAIGN_STATUSES } from '@/lib/options';
import { prisma } from '@/lib/prisma';
import { FormGrid, TextAreaField, TextField } from '@/components/form-fields';
import { SectionCard } from '@/components/section-card';
import { StatusBadge } from '@/components/status-badge';
import { SubmitButton } from '@/components/submit-button';

function buildFactList(values: Array<string | null | undefined>) {
  return values.filter((value): value is string => Boolean(value?.trim()));
}

export default async function ListingDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ campaignId: string }>;
  searchParams: Promise<{ submitted?: string }>;
}) {
  const { campaignId } = await params;
  const { submitted } = await searchParams;

  const campaign = await prisma.rentFinderCampaign.findUnique({
    where: { id: campaignId },
    include: {
      property: true,
      unit: true,
      publications: {
        include: {
          channel: true,
        },
        orderBy: { createdAt: 'asc' },
      },
      leads: {
        include: {
          sourceChannel: true,
          publication: {
            include: {
              channel: true,
            },
          },
        },
        orderBy: [{ inquiryDate: 'desc' }, { createdAt: 'desc' }],
      },
    },
  });

  if (!campaign || !OPEN_CAMPAIGN_STATUSES.includes(campaign.campaignStatus)) {
    notFound();
  }

  const facts = buildFactList([
    campaign.locationSummary,
    campaign.unit.areaSqm ? `${campaign.unit.areaSqm} ตร.ม.` : null,
    campaign.unit.bedroomCount ? `${campaign.unit.bedroomCount} ห้องนอน` : null,
    campaign.unit.bathroomCount ? `${campaign.unit.bathroomCount} ห้องน้ำ` : null,
    campaign.property.parkingCount ? `ที่จอดรถ ${campaign.property.parkingCount}` : null,
    campaign.property.furnishingStatus ? `เฟอร์นิเจอร์ ${campaign.property.furnishingStatus}` : null,
    campaign.unit.securityDepositAmount ? `เงินประกัน ${formatCurrency(campaign.unit.securityDepositAmount)}` : null,
  ]);

  const channelNames = campaign.publications.map((publication) => publication.channel.channelName);
  const websitePublication = campaign.publications.find((publication) => publication.channel.channelCode === 'website_listing') ?? null;
  const websiteInquiries = campaign.leads.filter(
    (lead) => lead.sourceChannel?.channelCode === 'website_listing' || lead.publication?.channel.channelCode === 'website_listing',
  );
  const latestInquiry = campaign.leads[0] ?? null;
  const latestWebsiteInquiry = websiteInquiries[0] ?? null;
  const captureInquiryAction = captureWebsiteListingLeadAction.bind(null, campaign.id);
  const showSubmittedBanner = submitted === '1';

  return (
    <div className="space-y-6">
      <SectionCard
        title={campaign.thaiHeadline ?? campaign.englishHeadline ?? 'Website listing'}
        subtitle="Internal website listing / first-party organic landing page"
        action={<Link href="/listings" className="text-sm font-semibold text-emerald-700">Back to listings</Link>}
      >
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge value={campaign.campaignStatus} />
          <StatusBadge value={campaign.toneProfile} />
          {websitePublication ? <StatusBadge value={websitePublication.publicationStatus} /> : null}
          {channelNames.slice(0, 4).map((channelName) => (
            <span key={channelName} className="inline-flex rounded-full border border-zinc-200 px-3 py-1 text-xs font-semibold text-zinc-700">
              {channelName}
            </span>
          ))}
        </div>

        {showSubmittedBanner ? (
          <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
            Inquiry submitted successfully. ทีมงานสามารถเห็น lead นี้ใน Leads Inbox และ campaign workflow ได้ทันที.
          </div>
        ) : null}

        <div className="mt-5 grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
          <div>
            <p className="text-sm text-zinc-500">
              {campaign.property.propertyName}
              {campaign.unit.unitName ? ` • ${campaign.unit.unitName}` : ` • ${campaign.unit.unitCode}`}
            </p>
            <p className="mt-4 text-3xl font-bold text-zinc-950">
              {formatCurrency(campaign.targetRentAmount ?? campaign.unit.marketRentAmount)}
              <span className="ml-2 text-base font-medium text-zinc-500">/ month</span>
            </p>

            <div className="mt-4 flex flex-wrap gap-2">
              {facts.map((fact) => (
                <span key={fact} className="inline-flex rounded-full bg-zinc-100 px-3 py-1 text-sm font-medium text-zinc-700">
                  {fact}
                </span>
              ))}
            </div>

            {campaign.thaiBody ? (
              <div className="mt-6 rounded-2xl bg-zinc-950 p-5 text-zinc-100">
                <p className="text-xs uppercase tracking-wide text-zinc-400">Thai listing</p>
                <pre className="mt-3 whitespace-pre-wrap text-sm leading-7">{campaign.thaiBody}</pre>
              </div>
            ) : null}

            {campaign.englishBody ? (
              <div className="mt-4 rounded-2xl border border-zinc-200 bg-white p-5">
                <p className="text-xs uppercase tracking-wide text-zinc-500">English listing</p>
                <pre className="mt-3 whitespace-pre-wrap text-sm leading-7 text-zinc-700">{campaign.englishBody}</pre>
              </div>
            ) : null}
          </div>

          <div className="space-y-4">
            <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
              <p className="text-xs uppercase tracking-wide text-zinc-500">Contact</p>
              <p className="mt-3 text-lg font-semibold text-zinc-950">{campaign.contactMethod ?? 'Contact channel pending'}</p>
              <p className="mt-1 text-sm text-zinc-600">{campaign.contactValue ?? 'Update campaign contact details to publish a direct response route.'}</p>
            </div>

            <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
              <p className="text-xs uppercase tracking-wide text-zinc-500">Inquiry signal</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl bg-zinc-50 p-3">
                  <p className="text-xs uppercase tracking-wide text-zinc-500">All inquiries</p>
                  <p className="mt-2 text-lg font-semibold text-zinc-950">{campaign.leads.length}</p>
                </div>
                <div className="rounded-xl bg-zinc-50 p-3">
                  <p className="text-xs uppercase tracking-wide text-zinc-500">Website inquiries</p>
                  <p className="mt-2 text-lg font-semibold text-zinc-950">{websiteInquiries.length}</p>
                </div>
              </div>
              <p className="mt-3 text-sm text-zinc-700">Latest inquiry: {latestInquiry ? formatDateTime(latestInquiry.inquiryDate) : 'No inquiry yet'}</p>
              <p className="mt-1 text-sm text-zinc-700">Latest website inquiry: {latestWebsiteInquiry ? formatDateTime(latestWebsiteInquiry.inquiryDate) : 'No website inquiry yet'}</p>
            </div>

            <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
              <p className="text-xs uppercase tracking-wide text-zinc-500">Location</p>
              <p className="mt-3 text-sm text-zinc-700">{campaign.locationSummary ?? campaign.property.province ?? 'Thailand'}</p>
              {campaign.mapUrl ? (
                <a href={campaign.mapUrl} target="_blank" rel="noreferrer" className="mt-3 inline-flex text-sm font-semibold text-emerald-700 hover:text-emerald-600">
                  Open map
                </a>
              ) : null}
            </div>

            <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
              <p className="text-xs uppercase tracking-wide text-zinc-500">Campaign activity</p>
              <p className="mt-3 text-sm text-zinc-700">Updated {formatDateTime(campaign.updatedAt)}</p>
              <p className="mt-1 text-sm text-zinc-700">{campaign.publications.length} distribution channels prepared</p>
              <p className="mt-1 text-sm text-zinc-700">{campaign.mediaCount ?? 0} media assets logged</p>
            </div>
          </div>
        </div>
      </SectionCard>

      <SectionCard title="สนใจเช่าทรัพย์นี้ / Interested in this property?" subtitle="Leave your contact details and the inquiry will be captured directly into the Rent Finder lead inbox.">
        <form action={captureInquiryAction} className="space-y-4">
          <FormGrid columns={3}>
            <TextField label="Your name / ชื่อผู้สนใจ" name="contactName" placeholder="Required" required />
            <TextField label="Preferred contact method / ช่องทางติดต่อ" name="contactMethod" placeholder="LINE / phone / email" />
            <TextField label="Contact detail / รายละเอียดติดต่อ" name="contactValue" placeholder="@lineid / phone / email" required />
            <TextField label="Move-in timing / ต้องการเข้าอยู่เมื่อไร" name="moveInTiming" placeholder="เช่น พร้อมเข้าอยู่ทันที / next month" />
          </FormGrid>
          <TextAreaField label="Message / รายละเอียดเพิ่มเติม" name="notes" rows={4} placeholder="Budget, viewing time, questions, preferred lease term" />
          <div className="flex flex-wrap items-center gap-3">
            <SubmitButton label="Send inquiry" pendingLabel="Sending…" />
            <p className="text-sm text-zinc-500">This first-party form routes straight into the operator lead workflow.</p>
          </div>
        </form>
      </SectionCard>
    </div>
  );
}
