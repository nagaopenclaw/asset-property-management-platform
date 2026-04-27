import { CampaignPublication, ListingChannel, Property, Unit } from '@prisma/client';
import { buildCampaignQualityWarnings, buildLocationSummary } from './thailand-rent-finder';
import { getOrganicPostingChannel } from './organic-posting';

export type PublicationReadinessInput = {
  campaign: {
    targetRentAmount?: number | null;
    locationSummary?: string | null;
    contactMethod?: string | null;
    contactValue?: string | null;
    mediaCount?: number | null;
    thaiHeadline?: string | null;
    thaiBody?: string | null;
    englishHeadline?: string | null;
    englishBody?: string | null;
    mapUrl?: string | null;
    notes?: string | null;
    campaignStatus?: string | null;
  };
  property: Pick<
    Property,
    | 'propertyName'
    | 'propertyType'
    | 'subdistrict'
    | 'district'
    | 'province'
    | 'usableAreaSqm'
    | 'landAreaSqm'
    | 'bedroomCount'
    | 'bathroomCount'
    | 'parkingCount'
    | 'furnishingStatus'
    | 'defaultListingTitle'
    | 'defaultListingDescription'
    | 'notes'
  >;
  unit: Pick<
    Unit,
    | 'unitCode'
    | 'unitName'
    | 'unitType'
    | 'areaSqm'
    | 'bedroomCount'
    | 'bathroomCount'
    | 'securityDepositAmount'
    | 'publicSummary'
    | 'vacancyReason'
    | 'availableFrom'
    | 'occupancyStatus'
  >;
  publication: Pick<CampaignPublication, 'platformPayloadJson' | 'externalUrl' | 'publicationStatus' | 'lastError' | 'operatorNotes' | 'postedAt' | 'leadReceivedAt'>;
  channel: ListingChannel;
};

export type PublicationReadiness = {
  isReady: boolean;
  missingFields: string[];
  warnings: string[];
  headline: string;
  caption: string;
  callToAction: string;
  platformUrl: string;
  postingPackText: string;
};

function parsePayload(raw?: string | null) {
  if (!raw) return {} as Record<string, unknown>;

  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return {} as Record<string, unknown>;
  }
}

function asText(value: unknown) {
  if (typeof value !== 'string') return '';
  return value.trim();
}

function firstText(...values: Array<unknown>) {
  for (const value of values) {
    const text = asText(value);
    if (text) return text;
  }
  return '';
}

function formatNumber(value: number | null | undefined) {
  if (value === null || value === undefined || Number.isNaN(value)) return '';
  return new Intl.NumberFormat('th-TH').format(value);
}

function buildSizeSummary(property: PublicationReadinessInput['property'], unit: PublicationReadinessInput['unit']) {
  const rawArea = unit.areaSqm ?? property.usableAreaSqm ?? property.landAreaSqm;
  if (!rawArea) return '';

  if (property.propertyType === 'LAND' || unit.unitType === 'LAND_PLOT') {
    const sqWah = Math.round((rawArea / 4) * 100) / 100;
    return sqWah ? `${rawArea} ตร.ม. (ประมาณ ${sqWah} ตร.ว.)` : `${rawArea} ตร.ม.`;
  }

  return `${rawArea} ตร.ม.`;
}

function buildHighlightList(property: PublicationReadinessInput['property'], unit: PublicationReadinessInput['unit']) {
  return [
    buildSizeSummary(property, unit),
    unit.bedroomCount ? `${unit.bedroomCount} ห้องนอน` : '',
    unit.bathroomCount ? `${unit.bathroomCount} ห้องน้ำ` : '',
    property.parkingCount ? `ที่จอดรถ ${property.parkingCount}` : '',
    property.furnishingStatus ? `เฟอร์นิเจอร์ ${property.furnishingStatus}` : '',
    unit.securityDepositAmount ? `เงินประกัน ${formatNumber(unit.securityDepositAmount)} บาท` : '',
  ].filter(Boolean);
}

function satisfiesRequirement(
  requirement: string,
  ctx: PublicationReadinessInput,
  payload: Record<string, unknown>,
  locationSummary: string,
  sizeSummary: string,
) {
  const normalized = requirement.toLowerCase();
  const hasHeadline = Boolean(firstText(payload.headline, payload.title, ctx.campaign.thaiHeadline, ctx.campaign.englishHeadline, ctx.property.defaultListingTitle));
  const hasCaption = Boolean(firstText(payload.caption, payload.description, ctx.campaign.thaiBody, ctx.campaign.englishBody, ctx.property.defaultListingDescription));
  const hasContact = Boolean(ctx.campaign.contactMethod?.trim() && ctx.campaign.contactValue?.trim());
  const hasPhotos = Boolean(ctx.campaign.mediaCount && ctx.campaign.mediaCount > 0);
  const hasMap = Boolean(ctx.campaign.mapUrl?.trim() || locationSummary);
  const hasSize = Boolean(sizeSummary);
  const hasRent = Boolean(ctx.campaign.targetRentAmount && ctx.campaign.targetRentAmount > 0);
  const hasPropertyType = Boolean(ctx.property.propertyType);
  const hasEnglish = Boolean(ctx.campaign.englishHeadline?.trim() && ctx.campaign.englishBody?.trim());

  if (normalized.includes('title') || normalized.includes('headline')) return hasHeadline;
  if (normalized.includes('body') || normalized.includes('caption') || normalized.includes('short version')) return hasCaption;
  if (normalized.includes('price') || normalized.includes('rent')) return hasRent;
  if (normalized.includes('location') || normalized.includes('district') || normalized.includes('province')) return Boolean(locationSummary);
  if (normalized.includes('photo') || normalized.includes('image') || normalized.includes('media')) return hasPhotos;
  if (normalized.includes('contact')) return hasContact;
  if (normalized.includes('size')) return hasSize;
  if (normalized.includes('property type') || normalized.includes('category')) return hasPropertyType;
  if (normalized.includes('map')) return hasMap;
  if (normalized.includes('english')) return hasEnglish;

  return true;
}

export function buildPublicationReadiness(input: PublicationReadinessInput): PublicationReadiness {
  const channelConfig = getOrganicPostingChannel(input.channel.channelCode);
  const payload = parsePayload(input.publication.platformPayloadJson);
  const locationSummary = firstText(
    input.campaign.locationSummary,
    buildLocationSummary([input.property.subdistrict, input.property.district, input.property.province]),
  );
  const sizeSummary = buildSizeSummary(input.property, input.unit);
  const headline = firstText(
    payload.headline,
    payload.title,
    input.campaign.thaiHeadline,
    input.campaign.englishHeadline,
    input.property.defaultListingTitle,
    input.property.propertyName,
  );
  const caption = firstText(
    payload.caption,
    payload.description,
    input.campaign.thaiBody,
    input.campaign.englishBody,
    input.property.defaultListingDescription,
    input.unit.publicSummary,
  );
  const callToAction = firstText(
    payload.callToAction,
    input.campaign.contactMethod && input.campaign.contactValue ? `${input.campaign.contactMethod} • ${input.campaign.contactValue}` : '',
    input.campaign.mapUrl ? 'Open map and schedule a viewing' : '',
  );

  const warnings = buildCampaignQualityWarnings({
    rentAmount: input.campaign.targetRentAmount,
    locationSummary,
    contactMethod: input.campaign.contactMethod,
    contactValue: input.campaign.contactValue,
    mediaCount: input.campaign.mediaCount,
    thaiHeadline: input.campaign.thaiHeadline,
    thaiBody: input.campaign.thaiBody,
    occupancyStatus: input.unit.occupancyStatus,
    campaignStatus: input.campaign.campaignStatus,
  });

  if (input.campaign.mediaCount !== null && input.campaign.mediaCount !== undefined && input.campaign.mediaCount > 0 && input.campaign.mediaCount < 3) {
    warnings.push('Too few photos for stronger Thailand channel performance (recommended at least 3)');
  }

  if (input.campaign.mapUrl && !input.campaign.mapUrl.trim()) {
    warnings.push('Map URL is blank');
  }

  const missingFields = channelConfig
    ? channelConfig.requiredFields.filter((field) => !satisfiesRequirement(field, input, payload, locationSummary, sizeSummary))
    : ['Unsupported channel'];

  const checklistLines = channelConfig?.checklist.length
    ? channelConfig.checklist.map((item) => `- ${item}`).join('\n')
    : '- Review platform-specific instructions before posting';

  const requiredLines = channelConfig?.requiredFields.length
    ? channelConfig.requiredFields.map((item) => `- ${item}`).join('\n')
    : '- No channel metadata available';

  const highlights = buildHighlightList(input.property, input.unit);
  const postingPackText = [
    `Channel: ${channelConfig?.label ?? input.channel.channelName}`,
    `Publication status: ${input.publication.publicationStatus}`,
    `Title: ${headline || '—'}`,
    `Caption: ${caption || '—'}`,
    callToAction ? `Call to action: ${callToAction}` : null,
    locationSummary ? `Location: ${locationSummary}` : null,
    sizeSummary ? `Size: ${sizeSummary}` : null,
    input.campaign.targetRentAmount ? `Price: ${formatNumber(input.campaign.targetRentAmount)} บาท/เดือน` : null,
    input.unit.securityDepositAmount ? `Deposit: ${formatNumber(input.unit.securityDepositAmount)} บาท` : null,
    input.campaign.contactMethod && input.campaign.contactValue ? `Contact: ${input.campaign.contactMethod} • ${input.campaign.contactValue}` : null,
    input.campaign.mapUrl ? `Map: ${input.campaign.mapUrl}` : null,
    '',
    'Highlights:',
    highlights.length ? highlights.map((item) => `- ${item}`).join('\n') : '- None',
    '',
    input.publication.externalUrl ? `Posted URL: ${input.publication.externalUrl}` : null,
    '',
    'Required fields:',
    requiredLines,
    '',
    'Checklist:',
    checklistLines,
    '',
    `Platform URL: ${channelConfig?.platformUrl ?? '—'}`,
  ]
    .filter((line) => line !== null)
    .join('\n');

  return {
    isReady: missingFields.length === 0 && warnings.length === 0,
    missingFields,
    warnings,
    headline,
    caption,
    callToAction,
    platformUrl: channelConfig?.platformUrl ?? '',
    postingPackText,
  };
}
