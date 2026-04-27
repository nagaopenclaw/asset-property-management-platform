import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  addCampaignLeadAction,
  addCampaignPublicationAction,
  closeCampaignAction,
  createRecommendedCampaignPublicationsAction,
  regenerateCampaignCopyAction,
  submitGhostOperatorJobAction,
  updateCampaignDetailsAction,
  updateCampaignLeadAction,
  updateCampaignPublicationAction,
} from '@/lib/actions';
import { formatCurrency, formatDate, formatDateTime } from '@/lib/format';
import { getOrganicPostingChannel } from '@/lib/organic-posting';
import { leadStatusOptions, publicationStatusOptions } from '@/lib/options';
import { prisma } from '@/lib/prisma';
import { buildPublicationReadiness } from '@/lib/publication-helper';
import { buildCampaignQualityWarnings, recommendChannelCodes } from '@/lib/thailand-rent-finder';
import { CopyButton } from '@/components/copy-button';
import { FormGrid, SelectField, TextAreaField, TextField } from '@/components/form-fields';
import { GhostOperatorPanel } from '@/components/ghost-operator-panel';
import { GhostAutoPostButton } from '@/components/ghost-auto-post-button';
import { PublicationPackViewer } from '@/components/publication-pack-viewer';
import { SectionCard } from '@/components/section-card';
import { StatusBadge } from '@/components/status-badge';
import { SubmitButton } from '@/components/submit-button';

function parsePayload(raw?: string | null) {
  if (!raw) return {} as Record<string, unknown>;
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return {} as Record<string, unknown>;
  }
}

export default async function CampaignDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ campaignId: string }>;
  searchParams: Promise<{ sourceChannelId?: string; publicationId?: string }>;
}) {
  const { campaignId } = await params;
  const { sourceChannelId: rawSourceChannelId, publicationId: rawPublicationId } = await searchParams;

  const [campaign, allChannels] = await Promise.all([
    prisma.rentFinderCampaign.findUnique({
      where: { id: campaignId },
      include: {
        property: true,
        unit: true,
        publications: {
          include: {
            channel: true,
            leads: true,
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
    }),
    prisma.listingChannel.findMany({
      where: { isActive: true },
      orderBy: { channelName: 'asc' },
    }),
  ]);

  if (!campaign) {
    notFound();
  }

  const campaignIdValue = campaign.id;

  async function regenerateAction() {
    'use server';
    await regenerateCampaignCopyAction(campaignIdValue);
  }

  async function updateCampaignAction(formData: FormData) {
    'use server';
    await updateCampaignDetailsAction(campaignIdValue, formData);
  }

  async function addPublicationAction(formData: FormData) {
    'use server';
    await addCampaignPublicationAction(campaignIdValue, formData);
  }

  async function addLeadAction(formData: FormData) {
    'use server';
    await addCampaignLeadAction(campaignIdValue, formData);
  }

  async function closeCampaignBoundAction() {
    'use server';
    await closeCampaignAction(campaignIdValue);
  }

  async function addRecommendedChannelsAction() {
    'use server';
    await createRecommendedCampaignPublicationsAction(campaignIdValue);
  }
  const recommendations = recommendChannelCodes(campaign.property.propertyType);
  const recommendedChannelCards = recommendations.map((item) => {
    const channel = allChannels.find((candidate) => candidate.channelCode === item.code) ?? null;
    const publication = channel ? campaign.publications.find((candidate) => candidate.channelId === channel.id) ?? null : null;
    return { ...item, channel, publication };
  });

  const payload = parsePayload(campaign.generatedPayloadJson);
  const variants = (payload.variants ?? {}) as {
    facebookShort?: string;
    lineShort?: string;
    portalNeutral?: string;
    headlineVariants?: string[];
  };
  const qualityWarnings = buildCampaignQualityWarnings({
    rentAmount: campaign.targetRentAmount,
    locationSummary: campaign.locationSummary,
    contactMethod: campaign.contactMethod,
    contactValue: campaign.contactValue,
    mediaCount: campaign.mediaCount,
    thaiHeadline: campaign.thaiHeadline,
    thaiBody: campaign.thaiBody,
    occupancyStatus: campaign.unit.occupancyStatus,
    campaignStatus: campaign.campaignStatus,
  });
  const existingChannelIds = new Set(campaign.publications.map((publication) => publication.channelId));
  const availableChannels = allChannels.filter((channel) => !existingChannelIds.has(channel.id));
  const prefilledPublication = campaign.publications.find((publication) => publication.id === rawPublicationId) ?? null;
  const prefilledSourceChannelId = campaign.publications.some((publication) => publication.channelId === rawSourceChannelId)
    ? rawSourceChannelId ?? ''
    : prefilledPublication?.channelId ?? '';
  const prefilledPublicationId = prefilledPublication?.id ?? '';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.25em] text-emerald-600">Thailand organic Rent Finder</p>
          <h2 className="mt-2 text-2xl font-bold text-zinc-950">{campaign.thaiHeadline ?? campaign.englishHeadline ?? 'Rent Finder draft'}</h2>
          <p className="mt-1 text-sm text-zinc-500">
            {campaign.property.propertyName}
            {campaign.unit.unitName ? ` • ${campaign.unit.unitName}` : ` • ${campaign.unit.unitCode}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge value={campaign.campaignStatus} />
          <StatusBadge value={campaign.toneProfile} />
          <Link href="/campaigns" className="rounded-xl border border-zinc-200 px-3 py-2 text-sm font-semibold text-zinc-700 transition hover:border-emerald-300 hover:text-emerald-700">
            Back to campaigns
          </Link>
          <Link href={`/units/${campaign.unitId}`} className="rounded-xl border border-zinc-200 px-3 py-2 text-sm font-semibold text-zinc-700 transition hover:border-emerald-300 hover:text-emerald-700">
            Open unit
          </Link>
          {!['CLOSED', 'CONVERTED'].includes(campaign.campaignStatus) ? (
            <form action={closeCampaignBoundAction}>
              <button type="submit" className="rounded-xl border border-rose-200 px-3 py-2 text-sm font-semibold text-rose-700 transition hover:border-rose-400 hover:bg-rose-50">
                Close campaign
              </button>
            </form>
          ) : null}
        </div>
      </div>

      <SectionCard title="Campaign control" subtitle="Operator-facing review, quality checks, and Thailand posting readiness.">
        <div className="grid gap-4 lg:grid-cols-4">
          <div className="rounded-2xl bg-zinc-50 p-4">
            <p className="text-xs uppercase tracking-wide text-zinc-500">Target rent</p>
            <p className="mt-2 text-xl font-semibold text-zinc-950">{formatCurrency(campaign.targetRentAmount)}</p>
          </div>
          <div className="rounded-2xl bg-zinc-50 p-4">
            <p className="text-xs uppercase tracking-wide text-zinc-500">Channels active</p>
            <p className="mt-2 text-xl font-semibold text-zinc-950">{campaign.publications.length}</p>
          </div>
          <div className="rounded-2xl bg-zinc-50 p-4">
            <p className="text-xs uppercase tracking-wide text-zinc-500">Leads logged</p>
            <p className="mt-2 text-xl font-semibold text-zinc-950">{campaign.leads.length}</p>
          </div>
          <div className="rounded-2xl bg-zinc-50 p-4">
            <p className="text-xs uppercase tracking-wide text-zinc-500">Last updated</p>
            <p className="mt-2 text-base font-semibold text-zinc-950">{formatDateTime(campaign.updatedAt)}</p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {recommendations.map((item) => (
            <span key={item.code} className="inline-flex rounded-full border border-zinc-200 px-3 py-1 text-xs font-semibold text-zinc-700">
              {item.code}
            </span>
          ))}
        </div>

        {qualityWarnings.length > 0 ? (
          <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            <p className="font-semibold">Quality warnings</p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {qualityWarnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
            All required Thailand operator fields are currently present.
          </div>
        )}

        <form action={updateCampaignAction} className="mt-4 space-y-4">
          <FormGrid columns={3}>
            <TextField label="Target rent" name="targetRentAmount" type="number" min={0} step="0.01" defaultValue={campaign.targetRentAmount} />
            <TextField label="Location summary" name="locationSummary" defaultValue={campaign.locationSummary} placeholder="เช่น อโศก, วัฒนา, ใกล้ BTS อโศก" />
            <TextField label="Media count" name="mediaCount" type="number" min={0} step="1" defaultValue={campaign.mediaCount} />
            <TextField label="Contact method" name="contactMethod" defaultValue={campaign.contactMethod} placeholder="LINE / phone / Facebook" />
            <TextField label="Contact value" name="contactValue" defaultValue={campaign.contactValue} placeholder="@lineid / 08x-xxx-xxxx / page link" />
            <TextField label="Map URL" name="mapUrl" defaultValue={campaign.mapUrl} placeholder="https://maps.google.com/..." />
          </FormGrid>
          <TextAreaField label="Operator campaign notes" name="operatorCampaignNotes" defaultValue={campaign.operatorNotes} rows={4} />
          <div className="flex flex-wrap gap-3">
            <SubmitButton label="Save campaign details" pendingLabel="Saving…" />
          </div>
        </form>
        <form action={regenerateAction} className="mt-3">
          <SubmitButton label="Regenerate copy variants" pendingLabel="Regenerating…" className="inline-flex items-center justify-center rounded-xl border border-zinc-200 px-4 py-2 text-sm font-semibold text-zinc-700 transition hover:border-emerald-300 hover:text-emerald-700" />
        </form>
      </SectionCard>

      <SectionCard title="Recommended channels" subtitle="Auto-seed the operator distribution pack for Thailand organic posting.">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-zinc-200 bg-zinc-50 p-4">
          <div className="space-y-1">
            <p className="text-sm font-semibold text-zinc-950">Seed the Thailand starter pack</p>
            <p className="text-sm text-zinc-600">
              This creates the highest-value channel records for the current property type. Use the manual channel dropdown below to add or override any extra publication.
            </p>
          </div>
          <form action={addRecommendedChannelsAction}>
            <SubmitButton
              label="Add recommended channels"
              pendingLabel="Adding…"
              className="inline-flex items-center justify-center rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-500"
            />
          </form>
        </div>
        <div className="space-y-4">
          <p className="text-sm text-zinc-600">
            The cards below show which channels are already present, which ones need creation, and how each channel fits the organic posting workflow.
          </p>
          <div className="grid gap-3 lg:grid-cols-2">
            {recommendedChannelCards.map((item) => {
              const publication = item.publication;
              const isActiveChannel = Boolean(item.channel);

              return (
                <div key={item.code} className="rounded-2xl border border-zinc-200 bg-zinc-50 p-4">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div>
                      <p className="text-sm font-semibold text-zinc-950">{item.channel?.channelName ?? item.code}</p>
                      <p className="mt-1 text-sm text-zinc-600">{item.reason}</p>
                    </div>
                    {publication ? (
                      <StatusBadge value={publication.publicationStatus} />
                    ) : (
                      <span className="inline-flex rounded-full border border-zinc-200 px-3 py-1 text-xs font-semibold text-zinc-600">
                        {isActiveChannel ? 'Not added' : 'Inactive'}
                      </span>
                    )}
                  </div>
                  <p className="mt-3 text-xs uppercase tracking-wide text-zinc-500">Why this channel matters</p>
                  <p className="mt-1 text-sm text-zinc-700">
                    {publication
                      ? publication.externalUrl
                        ? 'Publication exists and an external URL is already stored.'
                        : 'Publication exists and is ready to be posted or edited.'
                      : isActiveChannel
                        ? 'Ready to create a publication record from the recommended starter pack.'
                        : 'Channel is not active in the registry right now.'}
                  </p>
                  {publication ? (
                    <p className="mt-2 text-xs text-zinc-500">{publication.externalUrl ? `URL captured: ${publication.externalUrl}` : 'No external URL captured yet.'}</p>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </SectionCard>

      <div className="grid gap-6 xl:grid-cols-2">
        <SectionCard title="Thai listing set" subtitle="Primary Thailand-facing copy variants.">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-xs uppercase tracking-wide text-zinc-500">Headline</p>
              <CopyButton text={campaign.thaiHeadline ?? ''} label="Copy headline" />
            </div>
            <p className="mt-2 text-lg font-semibold text-zinc-950">{campaign.thaiHeadline ?? '—'}</p>
            <div className="flex items-center justify-between">
              <p className="text-xs uppercase tracking-wide text-zinc-500">Long body</p>
              <CopyButton text={campaign.thaiBody ?? ''} label="Copy body" />
            </div>
            <pre className="mt-2 whitespace-pre-wrap rounded-2xl bg-zinc-950 p-4 text-sm leading-6 text-zinc-100">{campaign.thaiBody ?? '—'}</pre>
            <div className="grid gap-4 lg:grid-cols-2">
              <div>
                <div className="flex items-center justify-between">
                  <p className="text-xs uppercase tracking-wide text-zinc-500">Facebook short</p>
                  <CopyButton text={variants.facebookShort ?? ''} label="Copy" />
                </div>
                <pre className="mt-2 whitespace-pre-wrap rounded-2xl bg-zinc-100 p-4 text-sm leading-6 text-zinc-900">{variants.facebookShort ?? '—'}</pre>
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <p className="text-xs uppercase tracking-wide text-zinc-500">LINE short</p>
                  <CopyButton text={variants.lineShort ?? ''} label="Copy" />
                </div>
                <pre className="mt-2 whitespace-pre-wrap rounded-2xl bg-zinc-100 p-4 text-sm leading-6 text-zinc-900">{variants.lineShort ?? '—'}</pre>
              </div>
            </div>
            <div>
              <p className="text-xs uppercase tracking-wide text-zinc-500">Headline variants</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {(variants.headlineVariants ?? []).map((headline: string) => (
                  <span key={headline} className="inline-flex rounded-full border border-zinc-200 px-3 py-1 text-xs font-semibold text-zinc-700">
                    {headline}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </SectionCard>

        <SectionCard title="English + portal variants" subtitle="Bilingual output for portals and website listing use.">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-xs uppercase tracking-wide text-zinc-500">Headline</p>
              <CopyButton text={campaign.englishHeadline ?? ''} label="Copy headline" />
            </div>
            <p className="mt-2 text-lg font-semibold text-zinc-950">{campaign.englishHeadline ?? '—'}</p>
            <div className="flex items-center justify-between">
              <p className="text-xs uppercase tracking-wide text-zinc-500">Long body</p>
              <CopyButton text={campaign.englishBody ?? ''} label="Copy body" />
            </div>
            <pre className="mt-2 whitespace-pre-wrap rounded-2xl bg-zinc-950 p-4 text-sm leading-6 text-zinc-100">{campaign.englishBody ?? '—'}</pre>
            <div className="flex items-center justify-between">
              <p className="text-xs uppercase tracking-wide text-zinc-500">Portal-neutral Thai version</p>
              <CopyButton text={variants.portalNeutral ?? ''} label="Copy" />
            </div>
            <pre className="mt-2 whitespace-pre-wrap rounded-2xl bg-zinc-100 p-4 text-sm leading-6 text-zinc-900">{variants.portalNeutral ?? '—'}</pre>
            <div>
              <p className="text-xs uppercase tracking-wide text-zinc-500">Full generated payload</p>
              <pre className="mt-2 max-h-[320px] overflow-auto whitespace-pre-wrap rounded-2xl bg-zinc-950 p-4 text-xs leading-6 text-zinc-100">{campaign.generatedPayloadJson ?? '{}'}</pre>
            </div>
          </div>
        </SectionCard>
      </div>

      <SectionCard title="Channel workflow" subtitle="Draft, review, open target platform, post, retry, capture URL, and track lead state per channel.">
        <div className="mb-4 flex flex-wrap gap-3">
          {availableChannels.length > 0 ? (
            <form action={addPublicationAction} className="flex flex-wrap items-center gap-3">
              <select name="channelId" defaultValue="" className="rounded-xl border border-zinc-200 px-3 py-2 text-sm text-zinc-900 outline-none transition focus:border-emerald-400">
                <option value="">Add recommended / optional channel</option>
                {availableChannels.map((channel) => (
                  <option key={channel.id} value={channel.id}>
                    {channel.channelName}
                  </option>
                ))}
              </select>
              <SubmitButton label="Add channel" pendingLabel="Adding…" className="inline-flex items-center justify-center rounded-xl border border-zinc-200 px-4 py-2 text-sm font-semibold text-zinc-700 transition hover:border-emerald-300 hover:text-emerald-700" />
            </form>
          ) : null}
        </div>

        <div className="space-y-4">
          {campaign.publications.length === 0 ? (
            <p className="text-sm text-zinc-500">No channel records yet.</p>
          ) : (
            campaign.publications.map((publication) => {
              const organicChannel = getOrganicPostingChannel(publication.channel.channelCode);

              async function updatePublicationAction(formData: FormData) {
                'use server';
                await updateCampaignPublicationAction(publication.id, formData);
              }

              const readiness = buildPublicationReadiness({
                campaign: {
                  targetRentAmount: campaign.targetRentAmount,
                  locationSummary: campaign.locationSummary,
                  contactMethod: campaign.contactMethod,
                  contactValue: campaign.contactValue,
                  mediaCount: campaign.mediaCount,
                  thaiHeadline: campaign.thaiHeadline,
                  thaiBody: campaign.thaiBody,
                  englishHeadline: campaign.englishHeadline,
                  englishBody: campaign.englishBody,
                  mapUrl: campaign.mapUrl,
                  notes: campaign.operatorNotes,
                  campaignStatus: campaign.campaignStatus,
                },
                property: campaign.property,
                unit: campaign.unit,
                publication,
                channel: publication.channel,
              });

              return (
                <div key={publication.id} className="rounded-2xl border border-zinc-200 p-5">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div>
                      <p className="text-lg font-semibold text-zinc-950">{publication.channel.channelName}</p>
                      <p className="mt-1 text-sm text-zinc-500">{publication.channel.channelCode}</p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge value={publication.publicationStatus} />
                      {publication.postedAt ? <span className="text-xs text-zinc-500">Posted {formatDateTime(publication.postedAt)}</span> : null}
                    </div>
                  </div>

                  {organicChannel ? (
                    <div className="mt-4 grid gap-4 xl:grid-cols-2">
                      <div className="rounded-2xl bg-zinc-50 p-4">
                        <p className="text-xs uppercase tracking-wide text-zinc-500">Channel metadata</p>
                        <p className="mt-2 text-sm text-zinc-700">Type: {organicChannel.type}</p>
                        <p className="mt-1 text-sm text-zinc-700">Posting mode: {organicChannel.postingMode}</p>
                        <p className="mt-1 text-sm text-zinc-700">Automation: {organicChannel.automationLevel}</p>
                        <p className="mt-3 text-xs uppercase tracking-wide text-zinc-500">Evidence</p>
                        <p className="mt-2 text-sm text-zinc-700">{organicChannel.evidence}</p>
                      </div>
                      <div className="rounded-2xl bg-zinc-50 p-4">
                        <p className="text-xs uppercase tracking-wide text-zinc-500">Posting checklist</p>
                        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-zinc-700">
                          {organicChannel.checklist.map((item) => (
                            <li key={item}>{item}</li>
                          ))}
                        </ul>
                        <p className="mt-3 text-xs uppercase tracking-wide text-zinc-500">Required fields</p>
                        <div className="mt-2 flex flex-wrap gap-2">
                          {organicChannel.requiredFields.map((item) => (
                            <span key={item} className="inline-flex rounded-full border border-zinc-200 px-3 py-1 text-xs font-semibold text-zinc-700">
                              {item}
                            </span>
                          ))}
                        </div>
                        <p className="mt-3 text-xs uppercase tracking-wide text-zinc-500">Operator notes</p>
                        <p className="mt-2 text-sm text-zinc-700">{organicChannel.operatorNotes}</p>
                      </div>
                    </div>
                  ) : null}

                  <PublicationPackViewer readiness={readiness} channelName={publication.channel.channelName} />

                  <GhostOperatorPanel publicationId={publication.id} campaignId={campaignId} />

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <CopyButton text={publication.platformPayloadJson ?? ''} label="Copy payload" />
                    {organicChannel ? (
                      <a href={organicChannel.platformUrl} target="_blank" rel="noreferrer" className="inline-flex items-center justify-center rounded-xl border border-zinc-200 px-3 py-1.5 text-xs font-semibold text-zinc-700 transition hover:border-emerald-300 hover:text-emerald-700">
                        Open platform
                      </a>
                    ) : null}
                    {publication.externalUrl ? (
                      <a href={publication.externalUrl} target="_blank" rel="noreferrer" className="inline-flex items-center justify-center rounded-xl border border-zinc-200 px-3 py-1.5 text-xs font-semibold text-zinc-700 transition hover:border-blue-300 hover:text-blue-700">
                        Open posted URL
                      </a>
                    ) : null}
                    <Link
                      href={`/campaigns/${campaign.id}?sourceChannelId=${publication.channelId}&publicationId=${publication.id}#lead-log-section`}
                      className="inline-flex items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 transition hover:border-emerald-400 hover:bg-emerald-100"
                    >
                      Log lead from {publication.channel.channelName}
                    </Link>
                    <GhostAutoPostButton
                      campaignId={campaign.id}
                      publicationId={publication.id}
                      channelCode={publication.channel.channelCode}
                      channelName={publication.channel.channelName}
                    />
                  </div>

                  <form action={updatePublicationAction} className="mt-4 space-y-4">
                    <FormGrid columns={3}>
                      <SelectField label="Workflow status" name="publicationStatus" options={publicationStatusOptions} defaultValue={publication.publicationStatus} />
                      <TextField label="Posted URL" name="externalUrl" defaultValue={publication.externalUrl} placeholder="Paste the live listing URL" />
                      <TextField label="Retry / error note" name="lastError" defaultValue={publication.lastError} placeholder="Reason if retry is needed" />
                    </FormGrid>
                    <TextAreaField label="Operator notes" name="operatorNotes" defaultValue={publication.operatorNotes} rows={3} />
                    <div className="flex flex-wrap gap-3">
                      <SubmitButton label="Save channel workflow" pendingLabel="Saving…" />
                    </div>
                  </form>
                </div>
              );
            })
          )}
        </div>
      </SectionCard>

      <SectionCard id="lead-log-section" title="Lead log" subtitle="Track inquiries by source channel and follow-up state.">
        {prefilledPublication ? (
          <div className="mb-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
            Lead form prefilled from {prefilledPublication.channel.channelName}. Add contact details and save the inquiry.
          </div>
        ) : null}
        <form action={addLeadAction} className="mb-6 space-y-4 rounded-2xl border border-zinc-200 p-4">
          <FormGrid columns={3}>
            <TextField label="Contact name" name="contactName" placeholder="Lead / prospect name" required />
            <TextField label="Contact method" name="contactMethod" placeholder="LINE / phone / Facebook" />
            <TextField label="Contact value" name="contactValue" placeholder="@lineid / phone / profile link" />
            <TextField label="Inquiry date" name="inquiryDate" type="date" defaultValue={new Date().toISOString().slice(0, 10)} />
            <SelectField label="Lead status" name="leadStatus" options={leadStatusOptions} defaultValue="NEW" />
            <label className="flex flex-col gap-2 text-sm font-medium text-zinc-700">
              <span>Source channel</span>
              <select name="sourceChannelId" defaultValue={prefilledSourceChannelId} className="rounded-xl border border-zinc-200 px-3 py-2 text-sm text-zinc-900 outline-none transition focus:border-emerald-400">
                <option value="">Select channel</option>
                {campaign.publications.map((publication) => (
                  <option key={publication.id} value={publication.channelId}>
                    {publication.channel.channelName}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-2 text-sm font-medium text-zinc-700">
              <span>Linked publication</span>
              <select name="publicationId" defaultValue={prefilledPublicationId} className="rounded-xl border border-zinc-200 px-3 py-2 text-sm text-zinc-900 outline-none transition focus:border-emerald-400">
                <option value="">Select publication</option>
                {campaign.publications.map((publication) => (
                  <option key={publication.id} value={publication.id}>
                    {publication.channel.channelName}
                  </option>
                ))}
              </select>
            </label>
          </FormGrid>
          <TextAreaField label="Lead notes" name="notes" placeholder="Inquiry details, preferred move-in, follow-up timing" rows={3} />
          <SubmitButton label="Add lead" pendingLabel="Adding lead…" />
        </form>

        <div className="space-y-4">
          {campaign.leads.length === 0 ? (
            <p className="text-sm text-zinc-500">No leads logged yet.</p>
          ) : (
            campaign.leads.map((lead) => {
              async function updateLeadAction(formData: FormData) {
                'use server';
                await updateCampaignLeadAction(lead.id, formData);
              }

              return (
                <form key={lead.id} action={updateLeadAction} className="rounded-2xl border border-zinc-200 p-4">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div>
                      <p className="text-sm font-semibold text-zinc-950">{lead.contactName}</p>
                      <p className="mt-1 text-sm text-zinc-500">
                        {lead.contactMethod ?? 'Unknown method'}
                        {lead.contactValue ? ` • ${lead.contactValue}` : ''}
                      </p>
                      <p className="mt-1 text-sm text-zinc-500">
                        Inquiry {formatDate(lead.inquiryDate)}
                        {lead.sourceChannel ? ` • ${lead.sourceChannel.channelName}` : ''}
                      </p>
                    </div>
                    <StatusBadge value={lead.status} />
                  </div>
                  <div className="mt-4 grid gap-4 md:grid-cols-2">
                    <SelectField label="Lead status" name="leadStatus" options={leadStatusOptions} defaultValue={lead.status} />
                    <TextField label="Outcome" name="outcome" defaultValue={lead.outcome} placeholder="Viewing booked / rented / lost reason" />
                    <TextField label="Contact method" name="contactMethod" defaultValue={lead.contactMethod} placeholder="LINE / phone / Facebook" />
                    <TextField label="Contact value" name="contactValue" defaultValue={lead.contactValue} placeholder="@lineid / phone / profile link" />
                  </div>
                  <TextAreaField label="Notes" name="notes" defaultValue={lead.notes} rows={3} />
                  <div className="mt-4 flex flex-wrap gap-3">
                    {['RENTED', 'LOST'].includes(lead.status) ? null : (
                      <Link
                        href={`/units/${campaign.unitId}?leadId=${lead.id}#create-lease-section`}
                        className="inline-flex items-center justify-center rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 transition hover:border-blue-400 hover:bg-blue-100"
                      >
                        Create lease
                      </Link>
                    )}
                    <SubmitButton label="Update lead" pendingLabel="Updating…" />
                  </div>
                </form>
              );
            })
          )}
        </div>
      </SectionCard>
    </div>
  );
}
