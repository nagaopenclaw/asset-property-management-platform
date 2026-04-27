import { ListingChannel, Property, RentFinderCampaign, ToneProfile, Unit } from '@prisma/client';
import { callGatewayJson } from '@/lib/sml-gateway';
import { getRentFinderCopyModel } from '@/lib/model-routing';
import { buildCampaignQualityWarnings, buildLocationSummary, recommendChannelCodes } from '@/lib/thailand-rent-finder';

export type GeneratedChannelPayload = {
  headline: string;
  caption: string;
  callToAction: string;
  hashtags: string[];
};

export type GeneratedRentFinderCopy = {
  toneProfile: ToneProfile;
  locationSummary: string;
  recommendedChannels: { code: string; reason: string }[];
  thaiHeadline: string;
  thaiBody: string;
  englishHeadline: string;
  englishBody: string;
  variants: {
    thaiShort: string;
    thaiLong: string;
    englishShort: string;
    englishLong: string;
    facebookShort: string;
    lineShort: string;
    portalNeutral: string;
    headlineVariants: string[];
  };
  payloads: Record<string, GeneratedChannelPayload>;
  warnings: string[];
};

function uniq(values: Array<string | null | undefined>) {
  return [...new Set(values.filter((value): value is string => Boolean(value?.trim())).map((value) => value.trim()))];
}

function toSqWah(areaSqm?: number | null) {
  if (!areaSqm) return null;
  return Math.round((areaSqm / 4) * 100) / 100;
}

function buildAreaLabel(property: Property, unit: Unit) {
  const rawArea = unit.areaSqm ?? property.usableAreaSqm ?? property.landAreaSqm;
  if (!rawArea) return null;

  if (property.propertyType === 'LAND' || unit.unitType === 'LAND_PLOT') {
    const sqWah = toSqWah(rawArea);
    return sqWah ? `${rawArea} ตร.ม. (ประมาณ ${sqWah} ตร.ว.)` : `${rawArea} ตร.ม.`;
  }

  return `${rawArea} ตร.ม.`;
}

function buildNearbyHint(property: Property, unit: Unit) {
  const source = `${property.defaultListingDescription ?? ''} ${unit.publicSummary ?? ''} ${property.notes ?? ''}`;
  const match = source.match(/(BTS[^,.\n]*|MRT[^,.\n]*|ARL[^,.\n]*|Airport Rail Link[^,.\n]*)/i);
  return match?.[1]?.trim() ?? null;
}

function buildHighlights(property: Property, unit: Unit) {
  return uniq([
    buildAreaLabel(property, unit),
    unit.bedroomCount ? `${unit.bedroomCount} ห้องนอน` : null,
    unit.bathroomCount ? `${unit.bathroomCount} ห้องน้ำ` : null,
    property.parkingCount ? `ที่จอดรถ ${property.parkingCount}` : null,
    property.furnishingStatus ? `เฟอร์นิเจอร์: ${property.furnishingStatus}` : null,
    unit.securityDepositAmount ? `เงินประกัน ${new Intl.NumberFormat('th-TH').format(unit.securityDepositAmount)} บาท` : null,
  ]);
}

export function inferToneProfile(propertyType: Property['propertyType'], rentAmount?: number | null): ToneProfile {
  if (rentAmount && rentAmount >= 100000) return 'PREMIUM_LUXURY';

  if (['OFFICE', 'WAREHOUSE', 'COMMERCIAL_BUILDING', 'LAND', 'MIXED_USE'].includes(propertyType)) {
    return 'COMMERCIAL_PROFESSIONAL';
  }

  if (rentAmount && rentAmount <= 10000) {
    return 'BUDGET_FAST_TURNOVER';
  }

  return 'RESIDENTIAL_INVITING';
}

function buildFallbackVariants({
  property,
  unit,
  locationSummary,
}: {
  property: Property;
  unit: Unit;
  locationSummary: string;
}) {
  const nearbyHint = buildNearbyHint(property, unit);
  const highlights = buildHighlights(property, unit);
  const areaLabel = buildAreaLabel(property, unit);
  const rentLabel = unit.marketRentAmount ? `${new Intl.NumberFormat('th-TH').format(unit.marketRentAmount)} บาท/เดือน` : 'ราคาตามตกลง';
  const unitLabel = unit.unitName || unit.unitCode;
  const propertyLabel = `${property.propertyName}${unitLabel ? ` • ${unitLabel}` : ''}`;

  const thaiShort = uniq([
    `${propertyLabel} ปล่อยเช่า`,
    locationSummary ? `ทำเล ${locationSummary}` : null,
    nearbyHint ? `ใกล้ ${nearbyHint}` : null,
    areaLabel,
    `ค่าเช่า ${rentLabel}`,
  ]).join(' • ');

  const thaiLong = uniq([
    propertyLabel,
    locationSummary ? `ทำเล: ${locationSummary}` : null,
    nearbyHint ? `ใกล้: ${nearbyHint}` : null,
    areaLabel ? `ขนาด: ${areaLabel}` : null,
    highlights.length ? `จุดเด่น: ${highlights.join(' • ')}` : null,
    unit.publicSummary,
    'เหมาะสำหรับผู้เช่าที่ต้องการนัดดูทรัพย์และย้ายเข้าได้เร็ว',
  ]).join('\n');

  const englishShort = uniq([
    `${property.propertyName}${unitLabel ? ` • ${unitLabel}` : ''} for rent`,
    locationSummary ? `Location: ${locationSummary}` : null,
    areaLabel ? `Size: ${areaLabel}` : null,
    unit.marketRentAmount ? `Rent: ${new Intl.NumberFormat('en-US').format(unit.marketRentAmount)} THB/month` : null,
  ]).join(' • ');

  const englishLong = uniq([
    `${property.propertyName}${unitLabel ? ` ${unitLabel}` : ''}`,
    locationSummary ? `Location: ${locationSummary}` : null,
    nearbyHint ? `Nearby: ${nearbyHint}` : null,
    areaLabel ? `Size: ${areaLabel}` : null,
    highlights.length ? `Highlights: ${highlights.join(' • ')}` : null,
    unit.publicSummary,
    'Contact us to schedule a viewing or request the full rental details.',
  ]).join('\n');

  return {
    thaiShort,
    thaiLong,
    englishShort,
    englishLong,
    facebookShort: uniq([
      `${propertyLabel} ปล่อยเช่า`,
      locationSummary,
      nearbyHint ? `ใกล้ ${nearbyHint}` : null,
      `ค่าเช่า ${rentLabel}`,
      'สนใจทักแชท / โทรได้ทันที',
    ]).join(' • '),
    lineShort: uniq([
      `${propertyLabel}`,
      locationSummary,
      `เช่า ${rentLabel}`,
      'ติดต่อสอบถามได้ทันที',
    ]).join(' | '),
    portalNeutral: uniq([
      `${propertyLabel} ให้เช่า`,
      locationSummary ? `ทำเล ${locationSummary}` : null,
      nearbyHint ? `ใกล้ ${nearbyHint}` : null,
      areaLabel ? `ขนาด ${areaLabel}` : null,
      `ค่าเช่า ${rentLabel}`,
      'เหมาะสำหรับลงประกาศบนพอร์ทัลอสังหาริมทรัพย์',
    ]).join('\n'),
    headlineVariants: uniq([
      `${property.propertyName}${unitLabel ? ` • ${unitLabel}` : ''} พร้อมปล่อยเช่า`,
      `${property.propertyName}${locationSummary ? ` ${locationSummary}` : ''} ให้เช่า`,
      `${property.propertyName}${nearbyHint ? ` ใกล้ ${nearbyHint}` : ''} ค่าเช่าดี`,
      `${property.propertyName} ${unitLabel} เหมาะสำหรับผู้เช่าใหม่`,
    ]),
  };
}

function buildFallbackPayloads(copy: GeneratedRentFinderCopy, channels: ListingChannel[]) {
  return Object.fromEntries(
    channels.map((channel) => {
      const portalCaption = copy.variants.portalNeutral;
      const facebookCaption = `${copy.variants.facebookShort}\n\n${copy.thaiBody}`;
      const lineCaption = copy.variants.lineShort;
      const websiteCaption = `${copy.thaiBody}\n\n${copy.englishBody}`;

      const payload: GeneratedChannelPayload =
        channel.channelCode === 'facebook_marketplace' || channel.channelCode === 'facebook_groups'
          ? {
              headline: copy.thaiHeadline,
              caption: facebookCaption,
              callToAction: 'สนใจนัดดูทรัพย์ / ทักแชทได้ทันที',
              hashtags: ['#ปล่อยเช่า', '#เช่าคอนโด', '#เช่าบ้าน', '#อสังหาริมทรัพย์'],
            }
          : channel.channelCode === 'line_openchat'
            ? {
                headline: copy.thaiHeadline,
                caption: lineCaption,
                callToAction: 'สอบถามรายละเอียดเพิ่มเติมทาง LINE ได้เลย',
                hashtags: ['#ปล่อยเช่า', '#lineopenchat'],
              }
            : channel.channelCode === 'website_listing'
              ? {
                  headline: copy.thaiHeadline,
                  caption: websiteCaption,
                  callToAction: 'Book a viewing / นัดดูทรัพย์',
                  hashtags: ['#rentfinder', '#propertylisting'],
                }
              : {
                  headline: copy.thaiHeadline,
                  caption: portalCaption,
                  callToAction: 'ติดต่อเพื่อรับรายละเอียดและนัดดูทรัพย์',
                  hashtags: ['#ปล่อยเช่า', '#propertyportal', '#rentfinder'],
                };

      return [channel.channelCode, payload];
    }),
  );
}

export async function generateRentFinderCopy({
  property,
  unit,
  channels,
}: {
  property: Property;
  unit: Unit;
  channels: ListingChannel[];
}): Promise<GeneratedRentFinderCopy> {
  const toneProfile = inferToneProfile(property.propertyType, unit.marketRentAmount);
  const locationSummary = buildLocationSummary([property.subdistrict, property.district, property.province]);
  const nearbyHint = buildNearbyHint(property, unit);
  const highlights = buildHighlights(property, unit);
  const variants = buildFallbackVariants({ property, unit, locationSummary });
  const recommendedChannels = recommendChannelCodes(property.propertyType);
  const baseWarnings = buildCampaignQualityWarnings({
    rentAmount: unit.marketRentAmount,
    locationSummary,
    mediaCount: 0,
    contactMethod: null,
    contactValue: null,
    thaiHeadline: variants.headlineVariants[0],
    thaiBody: variants.thaiLong,
    occupancyStatus: unit.occupancyStatus,
  });

  const fallbackBase: GeneratedRentFinderCopy = {
    toneProfile,
    locationSummary,
    recommendedChannels,
    thaiHeadline: variants.headlineVariants[0] ?? `${property.propertyName} พร้อมปล่อยเช่า`,
    thaiBody: variants.thaiLong,
    englishHeadline: variants.englishShort,
    englishBody: variants.englishLong,
    variants,
    payloads: {},
    warnings: baseWarnings,
  };

  try {
    const ai = await callGatewayJson<GeneratedRentFinderCopy>({
      model: getRentFinderCopyModel(),
      system:
        'You are a Thailand rental listing formatter. Return valid JSON only with keys toneProfile, locationSummary, recommendedChannels, thaiHeadline, thaiBody, englishHeadline, englishBody, variants, payloads, warnings. Never invent facts. Use Thai-market wording for condos, houses, and land/commercial assets. Produce concise Facebook, LINE, and portal variants. Include headlineVariants for testing.',
      user: JSON.stringify(
        {
          toneProfile,
          property: {
            propertyName: property.propertyName,
            propertyType: property.propertyType,
            district: property.district,
            province: property.province,
            subdistrict: property.subdistrict,
            parkingCount: property.parkingCount,
            furnishingStatus: property.furnishingStatus,
          },
          unit: {
            unitName: unit.unitName,
            unitCode: unit.unitCode,
            unitType: unit.unitType,
            marketRentAmount: unit.marketRentAmount,
            areaSqm: unit.areaSqm,
            bedroomCount: unit.bedroomCount,
            bathroomCount: unit.bathroomCount,
            securityDepositAmount: unit.securityDepositAmount,
            publicSummary: unit.publicSummary,
          },
          nearbyHint,
          locationSummary,
          highlights,
          channels: channels.map((channel) => channel.channelCode),
          recommendedChannels,
          constraints: {
            noHallucination: true,
            organicOnly: true,
            thailandRentalMarket: true,
          },
        },
        null,
        2,
      ),
      temperature: 0.35,
    });

    if (ai?.thaiHeadline && ai.thaiBody && ai.englishHeadline && ai.englishBody) {
      const merged: GeneratedRentFinderCopy = {
        toneProfile: ai.toneProfile ?? toneProfile,
        locationSummary: ai.locationSummary || locationSummary,
        recommendedChannels: ai.recommendedChannels?.length ? ai.recommendedChannels : recommendedChannels,
        thaiHeadline: ai.thaiHeadline,
        thaiBody: ai.thaiBody,
        englishHeadline: ai.englishHeadline,
        englishBody: ai.englishBody,
        variants: {
          thaiShort: ai.variants?.thaiShort || variants.thaiShort,
          thaiLong: ai.variants?.thaiLong || ai.thaiBody,
          englishShort: ai.variants?.englishShort || variants.englishShort,
          englishLong: ai.variants?.englishLong || ai.englishBody,
          facebookShort: ai.variants?.facebookShort || variants.facebookShort,
          lineShort: ai.variants?.lineShort || variants.lineShort,
          portalNeutral: ai.variants?.portalNeutral || variants.portalNeutral,
          headlineVariants: ai.variants?.headlineVariants?.length ? ai.variants.headlineVariants : variants.headlineVariants,
        },
        payloads: ai.payloads && Object.keys(ai.payloads).length > 0 ? ai.payloads : {},
        warnings: uniq([...(ai.warnings ?? []), ...baseWarnings]),
      };

      const fallbackPayloads = buildFallbackPayloads(merged, channels);
      merged.payloads = {
        ...fallbackPayloads,
        ...merged.payloads,
      };

      for (const channel of channels) {
        if (!merged.payloads[channel.channelCode]) {
          merged.payloads[channel.channelCode] = fallbackPayloads[channel.channelCode];
        }
      }

      return merged;
    }
  } catch (error) {
    console.warn('Rent Finder AI generation failed, falling back to templates.', error);
  }

  return {
    ...fallbackBase,
    payloads: buildFallbackPayloads(fallbackBase, channels),
  };
}

export function stringifyCampaignPayload(copy: GeneratedRentFinderCopy) {
  return JSON.stringify(
    {
      toneProfile: copy.toneProfile,
      locationSummary: copy.locationSummary,
      recommendedChannels: copy.recommendedChannels,
      thaiHeadline: copy.thaiHeadline,
      thaiBody: copy.thaiBody,
      englishHeadline: copy.englishHeadline,
      englishBody: copy.englishBody,
      variants: copy.variants,
      payloads: copy.payloads,
      warnings: copy.warnings,
    },
    null,
    2,
  );
}

export function getCampaignSummary(campaign: RentFinderCampaign) {
  return campaign.thaiHeadline || campaign.englishHeadline || 'Rent Finder draft';
}
