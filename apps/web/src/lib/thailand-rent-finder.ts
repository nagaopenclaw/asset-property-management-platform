import { PropertyType } from '@prisma/client';

export type ChannelRecommendation = {
  code: string;
  reason: string;
};

const CONDO_CODES = ['website_listing', 'facebook_marketplace', 'facebook_groups', 'line_openchat', 'livinginsider', 'ddproperty', 'dotproperty'];
const HOUSE_CODES = ['website_listing', 'facebook_marketplace', 'facebook_groups', 'line_openchat', 'ddproperty', 'kaidee_property', 'dotproperty'];
const LAND_COMMERCIAL_CODES = ['ddproperty', 'dotproperty', 'kaidee_property', 'website_listing', 'facebook_groups'];

export function recommendChannelCodes(propertyType: PropertyType): ChannelRecommendation[] {
  const codes =
    propertyType === 'HOUSE'
      ? HOUSE_CODES
      : ['LAND', 'COMMERCIAL_BUILDING', 'OFFICE', 'WAREHOUSE', 'MIXED_USE'].includes(propertyType)
        ? LAND_COMMERCIAL_CODES
        : ['CONDO_UNIT', 'APARTMENT_BUILDING'].includes(propertyType)
          ? CONDO_CODES
          : HOUSE_CODES;

  return codes.map((code) => ({
    code,
    reason:
      code === 'livinginsider'
        ? 'Strong fit for condo/apartment rental discovery in Thailand.'
        : code === 'ddproperty'
          ? 'Useful Thai property portal for high-intent rental search.'
          : code === 'dotproperty'
            ? 'Useful Thai property-network listing channel.'
            : code === 'kaidee_property'
              ? 'Useful marketplace-style property listing channel.'
              : code === 'website_listing'
                ? 'Best first-party organic destination controlled by the operator.'
                : 'Useful organic reach channel for Thai renters.',
  }));
}

export type CampaignQualityInput = {
  rentAmount?: number | null;
  locationSummary?: string | null;
  contactMethod?: string | null;
  contactValue?: string | null;
  mediaCount?: number | null;
  thaiHeadline?: string | null;
  thaiBody?: string | null;
  occupancyStatus?: string | null;
  campaignStatus?: string | null;
};

export function buildCampaignQualityWarnings(input: CampaignQualityInput): string[] {
  const warnings: string[] = [];

  if (!input.rentAmount || input.rentAmount <= 0) {
    warnings.push('Missing rent amount');
  }

  if (!input.locationSummary?.trim()) {
    warnings.push('Missing location summary');
  }

  if (!input.contactMethod?.trim() || !input.contactValue?.trim()) {
    warnings.push('Missing contact method');
  }

  if (!input.mediaCount || input.mediaCount <= 0) {
    warnings.push('No photos uploaded');
  } else if (input.mediaCount < 3) {
    warnings.push('Too few photos (recommended at least 3)');
  }

  if (!input.thaiHeadline?.trim() || !input.thaiBody?.trim()) {
    warnings.push('Missing Thai copy');
  }

  if (input.occupancyStatus === 'OCCUPIED') {
    warnings.push('Vacancy state is inconsistent: unit is still marked occupied');
  }

  return warnings;
}

export function buildLocationSummary(parts: Array<string | null | undefined>): string {
  return parts.filter((part): part is string => Boolean(part?.trim())).join(', ');
}
