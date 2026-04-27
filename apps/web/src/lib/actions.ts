'use server';

import crypto from 'node:crypto';
import path from 'node:path';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import {
  BillingCycle,
  CampaignStatus,
  LeadStatus,
  LeaseStatus,
  LeaseType,
  ListingStatus,
  OccupancyStatus,
  OwnershipType,
  PaymentScheduleStatus,
  PropertyType,
  PublicationStatus,
  TenantType,
  ToneProfile,
  UnitType,
} from '@prisma/client';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { prisma } from '@/lib/prisma';
import { asDate, asInteger, asNumber, buildLeaseCode, buildPaymentSchedules, ensureNoLeaseOverlap, statusCountsAsOccupied, syncUnitOccupancy } from '@/lib/lease';
import { ACTIVE_LEASE_STATUSES, OPEN_CAMPAIGN_STATUSES } from '@/lib/options';
import { extractLeaseDataFromFile, type LeaseExtractionResult } from '@/lib/lease-extraction';
import { getListingDetailPath, isWebsiteListingChannel } from '@/lib/internal-listings';
import { generateRentFinderCopy, stringifyCampaignPayload } from '@/lib/rent-finder';
import { buildCampaignQualityWarnings, buildLocationSummary, recommendChannelCodes } from '@/lib/thailand-rent-finder';

function asString(value: FormDataEntryValue | null) {
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

async function getDefaultPortfolio() {
  return prisma.portfolio.upsert({
    where: { code: 'MAIN' },
    update: {
      name: 'Main Portfolio',
      defaultCurrency: 'THB',
      timezone: 'Asia/Bangkok',
    },
    create: {
      code: 'MAIN',
      name: 'Main Portfolio',
      defaultCurrency: 'THB',
      timezone: 'Asia/Bangkok',
    },
  });
}

async function resolveTenant(formData: FormData, fallbackName?: string) {
  const existingTenantId = asString(formData.get('existingTenantId'));
  if (existingTenantId) {
    return prisma.tenant.findUniqueOrThrow({ where: { id: existingTenantId } });
  }

  const legalName = asString(formData.get('tenantLegalName')) || fallbackName;
  if (!legalName) {
    throw new Error('Tenant name is required.');
  }

  return prisma.tenant.create({
    data: {
      tenantType: (asString(formData.get('tenantType')) as TenantType) || 'INDIVIDUAL',
      legalName,
      displayName: asString(formData.get('tenantDisplayName')) || legalName,
      primaryPhone: asString(formData.get('tenantPhone')) || null,
      email: asString(formData.get('tenantEmail')) || null,
      notes: asString(formData.get('tenantNotes')) || null,
    },
  });
}

function joinWarnings(warnings: string[]) {
  return [...new Set(warnings.filter(Boolean))].join(' | ') || null;
}

function parseCampaignPayload(raw?: string | null) {
  if (!raw) return {} as Record<string, unknown>;

  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return {} as Record<string, unknown>;
  }
}

async function syncCampaignProgress(campaignId: string) {
  const campaign = await prisma.rentFinderCampaign.findUnique({
    where: { id: campaignId },
    include: {
      publications: true,
      leads: true,
    },
  });

  if (!campaign) return;

  let nextStatus: CampaignStatus = campaign.campaignStatus;
  let closedAt = campaign.closedAt;

  if (campaign.leads.some((lead) => lead.status === 'RENTED')) {
    nextStatus = 'CONVERTED';
    closedAt = closedAt ?? new Date();
  } else if (campaign.publications.length > 0 && campaign.publications.every((publication) => ['CLOSED', 'ARCHIVED'].includes(publication.publicationStatus))) {
    nextStatus = 'CLOSED';
    closedAt = closedAt ?? new Date();
  } else if (campaign.publications.some((publication) => ['POSTED', 'LEAD_RECEIVED'].includes(publication.publicationStatus))) {
    nextStatus = 'LIVE';
    closedAt = null;
  } else if (campaign.publications.length > 0 && campaign.publications.every((publication) => publication.publicationStatus === 'READY_TO_POST')) {
    nextStatus = 'APPROVED';
    closedAt = null;
  } else {
    nextStatus = 'AWAITING_REVIEW';
    closedAt = null;
  }

  await prisma.rentFinderCampaign.update({
    where: { id: campaignId },
    data: {
      campaignStatus: nextStatus,
      closedAt,
    },
  });
}

async function buildCampaignWarnings({
  campaignId,
  unitId,
  rentAmount,
  locationSummary,
  contactMethod,
  contactValue,
  mediaCount,
  thaiHeadline,
  thaiBody,
}: {
  campaignId?: string;
  unitId: string;
  rentAmount?: number | null;
  locationSummary?: string | null;
  contactMethod?: string | null;
  contactValue?: string | null;
  mediaCount?: number | null;
  thaiHeadline?: string | null;
  thaiBody?: string | null;
}) {
  const unit = await prisma.unit.findUniqueOrThrow({ where: { id: unitId } });
  const warnings = buildCampaignQualityWarnings({
    rentAmount,
    locationSummary,
    contactMethod,
    contactValue,
    mediaCount,
    thaiHeadline,
    thaiBody,
    occupancyStatus: unit.occupancyStatus,
    campaignStatus: campaignId ? undefined : undefined,
  });

  return [...new Set(warnings)];
}

async function refreshCampaignNotes(campaignId: string) {
  const campaign = await prisma.rentFinderCampaign.findUniqueOrThrow({
    where: { id: campaignId },
  });

  const warnings = await buildCampaignWarnings({
    campaignId,
    unitId: campaign.unitId,
    rentAmount: campaign.targetRentAmount,
    locationSummary: campaign.locationSummary,
    contactMethod: campaign.contactMethod,
    contactValue: campaign.contactValue,
    mediaCount: campaign.mediaCount,
    thaiHeadline: campaign.thaiHeadline,
    thaiBody: campaign.thaiBody,
  });

  await prisma.rentFinderCampaign.update({
    where: { id: campaignId },
    data: {
      notes: joinWarnings(warnings),
    },
  });
}

async function buildChannelPayloadForCampaign(campaignId: string, channelCode: string) {
  const campaign = await prisma.rentFinderCampaign.findUniqueOrThrow({ where: { id: campaignId } });
  const payload = parseCampaignPayload(campaign.generatedPayloadJson);
  const payloads = (payload.payloads ?? {}) as Record<string, unknown>;
  return JSON.stringify(payloads[channelCode] ?? {}, null, 2);
}

async function createPublicationIfMissing(campaignId: string, channelId: string) {
  const existing = await prisma.campaignPublication.findFirst({
    where: { campaignId, channelId },
  });

  if (existing) return existing;

  const channel = await prisma.listingChannel.findUniqueOrThrow({ where: { id: channelId } });
  return prisma.campaignPublication.create({
    data: {
      campaignId,
      channelId,
      publicationStatus: 'DRAFT',
      platformPayloadJson: await buildChannelPayloadForCampaign(campaignId, channel.channelCode),
      externalUrl: isWebsiteListingChannel(channel.channelCode) ? getListingDetailPath(campaignId) : null,
    },
  });
}

async function createLeaseRecord({
  unitId,
  formData,
  uploadId,
}: {
  unitId: string;
  formData: FormData;
  uploadId?: string;
}) {
  const unit = await prisma.unit.findUnique({
    where: { id: unitId },
    include: { property: true },
  });

  if (!unit) {
    throw new Error('Unit not found.');
  }

  const tenant = await resolveTenant(formData);
  const startDate = asDate(formData.get('startDate'));
  const endDate = asDate(formData.get('endDate'));

  if (!startDate || !endDate) {
    throw new Error('Lease start and end dates are required.');
  }

  const status = ((asString(formData.get('status')) || 'ACTIVE') as LeaseStatus) || 'ACTIVE';
  if (statusCountsAsOccupied(status)) {
    await ensureNoLeaseOverlap(unitId, startDate, endDate);
  }

  const rentAmount = asNumber(formData.get('rentAmount')) ?? unit.marketRentAmount ?? 0;
  const serviceFeeAmount = asNumber(formData.get('serviceFeeAmount')) ?? 0;
  const securityDepositAmount = asNumber(formData.get('securityDepositAmount')) ?? unit.securityDepositAmount ?? 0;
  const utilityDepositAmount = asNumber(formData.get('utilityDepositAmount')) ?? 0;
  const paymentDueDay = asInteger(formData.get('paymentDueDay'), 1);
  const billingCycle = ((asString(formData.get('billingCycle')) || 'MONTHLY') as BillingCycle) || 'MONTHLY';
  const leaseType = ((asString(formData.get('leaseType')) || 'RESIDENTIAL') as LeaseType) || 'RESIDENTIAL';
  const upload = uploadId ? await prisma.leaseUpload.findUnique({ where: { id: uploadId } }) : null;

  const lease = await prisma.lease.create({
    data: {
      leaseCode: asString(formData.get('leaseCode')) || buildLeaseCode(),
      propertyId: unit.propertyId,
      unitId,
      primaryTenantId: tenant.id,
      leaseType,
      status,
      signedDate: asDate(formData.get('signedDate')),
      startDate,
      endDate,
      handoverDate: asDate(formData.get('handoverDate')),
      moveOutDate: asDate(formData.get('moveOutDate')),
      billingCycle,
      rentAmount,
      serviceFeeAmount,
      utilityDepositAmount,
      securityDepositAmount,
      paymentDueDay,
      remarks: asString(formData.get('remarks')) || null,
      contractFileUrl: upload?.fileUrl ?? null,
    },
  });

  const schedules = buildPaymentSchedules({
    leaseId: lease.id,
    unitId,
    startDate,
    endDate,
    rentAmount,
    serviceFeeAmount,
    billingCycle,
    paymentDueDay,
  });

  if (schedules.length > 0) {
    await prisma.paymentSchedule.createMany({ data: schedules });
  }

  if (uploadId) {
    await prisma.leaseUpload.update({
      where: { id: uploadId },
      data: {
        leaseId: lease.id,
        propertyId: unit.propertyId,
        unitId,
        status: 'SAVED',
      },
    });
  }

  await syncUnitOccupancy(unitId, 'Lease created');
  return lease;
}

export async function createPropertyAction(formData: FormData) {
  const portfolio = await getDefaultPortfolio();

  const property = await prisma.property.create({
    data: {
      portfolioId: portfolio.id,
      propertyCode: asString(formData.get('propertyCode')) || `PROP-${Date.now().toString().slice(-6)}`,
      propertyName: asString(formData.get('propertyName')) || 'Untitled Property',
      propertyType: (asString(formData.get('propertyType')) as PropertyType) || 'HOUSE',
      ownershipType: (asString(formData.get('ownershipType')) as OwnershipType) || 'FREEHOLD',
      titleReference: asString(formData.get('titleReference')) || null,
      addressLine1: asString(formData.get('addressLine1')) || null,
      addressLine2: asString(formData.get('addressLine2')) || null,
      subdistrict: asString(formData.get('subdistrict')) || null,
      district: asString(formData.get('district')) || null,
      province: asString(formData.get('province')) || null,
      postalCode: asString(formData.get('postalCode')) || null,
      usableAreaSqm: asNumber(formData.get('usableAreaSqm')),
      landAreaSqm: asNumber(formData.get('landAreaSqm')),
      notes: asString(formData.get('notes')) || null,
      defaultListingTitle: asString(formData.get('defaultListingTitle')) || null,
      defaultListingDescription: asString(formData.get('defaultListingDescription')) || null,
    },
  });

  revalidatePath('/');
  revalidatePath('/properties');
  redirect(`/properties/${property.id}`);
}

export async function updatePropertyAction(propertyId: string, formData: FormData) {
  await prisma.property.update({
    where: { id: propertyId },
    data: {
      propertyCode: asString(formData.get('propertyCode')) || undefined,
      propertyName: asString(formData.get('propertyName')) || undefined,
      propertyType: (asString(formData.get('propertyType')) as PropertyType) || undefined,
      ownershipType: (asString(formData.get('ownershipType')) as OwnershipType) || undefined,
      titleReference: asString(formData.get('titleReference')) || null,
      addressLine1: asString(formData.get('addressLine1')) || null,
      addressLine2: asString(formData.get('addressLine2')) || null,
      subdistrict: asString(formData.get('subdistrict')) || null,
      district: asString(formData.get('district')) || null,
      province: asString(formData.get('province')) || null,
      postalCode: asString(formData.get('postalCode')) || null,
      usableAreaSqm: asNumber(formData.get('usableAreaSqm')),
      landAreaSqm: asNumber(formData.get('landAreaSqm')),
      notes: asString(formData.get('notes')) || null,
      defaultListingTitle: asString(formData.get('defaultListingTitle')) || null,
      defaultListingDescription: asString(formData.get('defaultListingDescription')) || null,
    },
  });

  revalidatePath('/');
  revalidatePath('/properties');
  revalidatePath(`/properties/${propertyId}`);
  redirect(`/properties/${propertyId}`);
}

export async function createUnitAction(propertyId: string, formData: FormData) {
  const unit = await prisma.unit.create({
    data: {
      propertyId,
      unitCode: asString(formData.get('unitCode')) || `UNIT-${Date.now().toString().slice(-6)}`,
      unitName: asString(formData.get('unitName')) || null,
      unitType: (asString(formData.get('unitType')) as UnitType) || 'WHOLE_PROPERTY',
      floorLabel: asString(formData.get('floorLabel')) || null,
      areaSqm: asNumber(formData.get('areaSqm')),
      bedroomCount: asNumber(formData.get('bedroomCount')) ? Number(asNumber(formData.get('bedroomCount'))) : null,
      bathroomCount: asNumber(formData.get('bathroomCount')) ? Number(asNumber(formData.get('bathroomCount'))) : null,
      maxOccupancy: asNumber(formData.get('maxOccupancy')) ? Number(asNumber(formData.get('maxOccupancy'))) : null,
      marketRentAmount: asNumber(formData.get('marketRentAmount')),
      minimumRentAmount: asNumber(formData.get('minimumRentAmount')),
      securityDepositAmount: asNumber(formData.get('securityDepositAmount')),
      occupancyStatus: (asString(formData.get('occupancyStatus')) as OccupancyStatus) || 'VACANT',
      listingStatus: (asString(formData.get('listingStatus')) as ListingStatus) || 'NOT_READY',
      vacancyReason: asString(formData.get('vacancyReason')) || null,
      internalNotes: asString(formData.get('internalNotes')) || null,
      publicSummary: asString(formData.get('publicSummary')) || null,
    },
  });

  await prisma.unitStatusHistory.create({
    data: {
      unitId: unit.id,
      newOccupancy: unit.occupancyStatus,
      newListing: unit.listingStatus,
      changeReason: 'Initial unit creation',
    },
  });

  revalidatePath('/');
  revalidatePath('/properties');
  revalidatePath(`/properties/${propertyId}`);
  redirect(`/units/${unit.id}`);
}

export async function setUnitOccupancyAction(unitId: string, nextOccupancy: OccupancyStatus) {
  const unit = await prisma.unit.findUnique({ where: { id: unitId } });
  if (!unit) throw new Error('Unit not found.');

  const nextListing = nextOccupancy === 'OCCUPIED' ? 'LEASED' : unit.listingStatus === 'LEASED' ? 'READY_TO_LIST' : unit.listingStatus;

  await prisma.$transaction([
    prisma.unit.update({
      where: { id: unitId },
      data: {
        occupancyStatus: nextOccupancy,
        listingStatus: nextListing,
        availableFrom: nextOccupancy === 'VACANT' ? new Date() : null,
      },
    }),
    prisma.unitStatusHistory.create({
      data: {
        unitId,
        previousOccupancy: unit.occupancyStatus,
        newOccupancy: nextOccupancy,
        previousListing: unit.listingStatus,
        newListing: nextListing,
        changeReason: 'Manual occupancy update',
      },
    }),
  ]);

  revalidatePath('/');
  revalidatePath(`/properties/${unit.propertyId}`);
  revalidatePath(`/units/${unitId}`);
}

export async function createTenantAction(formData: FormData) {
  await prisma.tenant.create({
    data: {
      tenantType: (asString(formData.get('tenantType')) as TenantType) || 'INDIVIDUAL',
      legalName: asString(formData.get('legalName')) || 'Untitled Tenant',
      displayName: asString(formData.get('displayName')) || null,
      primaryPhone: asString(formData.get('primaryPhone')) || null,
      email: asString(formData.get('email')) || null,
      notes: asString(formData.get('notes')) || null,
    },
  });

  revalidatePath('/tenants');
  revalidatePath('/units');
  redirect('/tenants');
}

export async function createLeaseAction(unitId: string, formData: FormData) {
  const lease = await createLeaseRecord({ unitId, formData });
  const leadId = asString(formData.get('leadId')) || null;

  if (leadId) {
    const lead = await prisma.campaignLead.findFirst({
      where: {
        id: leadId,
        unitId,
      },
    });

    if (lead) {
      const conversionOutcome = `Converted to lease ${lease.leaseCode}`;
      const conversionNote = `Lease ${lease.leaseCode} created from lead conversion.`;

      await prisma.campaignLead.update({
        where: { id: lead.id },
        data: {
          status: 'RENTED',
          outcome: conversionOutcome,
          notes: [lead.notes, conversionNote].filter((value): value is string => Boolean(value)).join(' | ') || null,
        },
      });

      if (lead.publicationId) {
        await prisma.campaignPublication.update({
          where: { id: lead.publicationId },
          data: { publicationStatus: 'CLOSED' },
        });
      }

      await syncCampaignProgress(lead.campaignId);
      revalidatePath('/campaigns');
      revalidatePath('/leads');
      revalidatePath('/listings');
      revalidatePath(getListingDetailPath(lead.campaignId));
      revalidatePath(`/campaigns/${lead.campaignId}`);
    }
  }

  revalidatePath('/');
  revalidatePath('/payments');
  revalidatePath(`/units/${unitId}`);
  revalidatePath(`/properties/${lease.propertyId}`);
  redirect(`/units/${unitId}`);
}

export async function markSchedulePaidAction(scheduleId: string, formData: FormData) {
  const schedule = await prisma.paymentSchedule.findUnique({
    where: { id: scheduleId },
    include: { lease: true },
  });

  if (!schedule) {
    throw new Error('Payment schedule not found.');
  }

  const payment = await prisma.payment.create({
    data: {
      leaseId: schedule.leaseId,
      tenantId: schedule.lease.primaryTenantId,
      amount: schedule.expectedAmount,
      paymentMethod: asString(formData.get('paymentMethod')) || 'bank_transfer',
      referenceNo: asString(formData.get('referenceNo')) || null,
      notes: asString(formData.get('notes')) || null,
      receivedAt: asDate(formData.get('receivedAt')) ?? new Date(),
    },
  });

  await prisma.paymentSchedule.update({
    where: { id: scheduleId },
    data: {
      status: 'PAID',
      paymentId: payment.id,
    },
  });

  revalidatePath('/');
}


export async function activateRentFinderModeAction(unitId: string) {
  const unit = await prisma.unit.findUnique({
    where: { id: unitId },
    include: { property: true },
  });

  if (!unit) {
    throw new Error('Unit not found.');
  }

  const activeLease = await prisma.lease.findFirst({
    where: {
      unitId,
      status: { in: ACTIVE_LEASE_STATUSES },
    },
  });

  if (activeLease) {
    throw new Error('Rent Finder Mode is only available for vacant units.');
  }

  const existingCampaign = await prisma.rentFinderCampaign.findFirst({
    where: {
      unitId,
      campaignStatus: { in: OPEN_CAMPAIGN_STATUSES },
    },
  });

  if (existingCampaign) {
    redirect(`/campaigns/${existingCampaign.id}`);
  }

  const recommendedCodes = recommendChannelCodes(unit.property.propertyType).map((item) => item.code);
  const channels = await prisma.listingChannel.findMany({
    where: {
      isActive: true,
      channelCode: { in: recommendedCodes },
    },
    orderBy: { channelName: 'asc' },
  });

  const copy = await generateRentFinderCopy({
    property: unit.property,
    unit,
    channels,
  });

  const locationSummary = buildLocationSummary([unit.property.subdistrict, unit.property.district, unit.property.province]);
  const warnings = await buildCampaignWarnings({
    unitId,
    rentAmount: unit.marketRentAmount,
    locationSummary,
    contactMethod: null,
    contactValue: null,
    mediaCount: 0,
    thaiHeadline: copy.thaiHeadline,
    thaiBody: copy.thaiBody,
  });

  const campaignStatus: CampaignStatus = warnings.length > 0 ? 'AWAITING_REVIEW' : 'APPROVED';
  const publicationStatus: PublicationStatus = warnings.length > 0 ? 'DRAFT' : 'READY_TO_POST';

  const campaign = await prisma.rentFinderCampaign.create({
    data: {
      unitId,
      propertyId: unit.propertyId,
      triggerSource: 'manual',
      campaignStatus,
      toneProfile: copy.toneProfile,
      targetRentAmount: unit.marketRentAmount,
      thaiHeadline: copy.thaiHeadline,
      thaiBody: copy.thaiBody,
      englishHeadline: copy.englishHeadline,
      englishBody: copy.englishBody,
      generatedPayloadJson: stringifyCampaignPayload(copy),
      locationSummary,
      mediaCount: 0,
      notes: joinWarnings(warnings),
    },
  });

  if (channels.length > 0) {
    await prisma.campaignPublication.createMany({
      data: channels.map((channel) => ({
        campaignId: campaign.id,
        channelId: channel.id,
        publicationStatus,
        platformPayloadJson: JSON.stringify(copy.payloads[channel.channelCode] ?? {}, null, 2),
        externalUrl: isWebsiteListingChannel(channel.channelCode) ? getListingDetailPath(campaign.id) : null,
      })),
    });
  }

  await prisma.unit.update({
    where: { id: unitId },
    data: {
      occupancyStatus: 'VACANT',
      listingStatus: 'READY_TO_LIST',
      availableFrom: new Date(),
    },
  });

  await syncCampaignProgress(campaign.id);

  revalidatePath('/');
  revalidatePath('/campaigns');
  revalidatePath(`/units/${unitId}`);
  revalidatePath(`/properties/${unit.propertyId}`);
  redirect(`/campaigns/${campaign.id}`);
}

export async function regenerateCampaignCopyAction(campaignId: string) {
  const campaign = await prisma.rentFinderCampaign.findUnique({
    where: { id: campaignId },
    include: {
      property: true,
      unit: true,
      publications: {
        include: { channel: true },
      },
    },
  });

  if (!campaign) {
    throw new Error('Campaign not found.');
  }

  const channels = campaign.publications.map((publication) => publication.channel);
  const copy = await generateRentFinderCopy({
    property: campaign.property,
    unit: campaign.unit,
    channels,
  });

  const warnings = await buildCampaignWarnings({
    campaignId,
    unitId: campaign.unitId,
    rentAmount: campaign.targetRentAmount ?? campaign.unit.marketRentAmount,
    locationSummary: campaign.locationSummary ?? buildLocationSummary([campaign.property.subdistrict, campaign.property.district, campaign.property.province]),
    contactMethod: campaign.contactMethod,
    contactValue: campaign.contactValue,
    mediaCount: campaign.mediaCount,
    thaiHeadline: copy.thaiHeadline,
    thaiBody: copy.thaiBody,
  });

  await prisma.rentFinderCampaign.update({
    where: { id: campaignId },
    data: {
      toneProfile: copy.toneProfile as ToneProfile,
      thaiHeadline: copy.thaiHeadline,
      thaiBody: copy.thaiBody,
      englishHeadline: copy.englishHeadline,
      englishBody: copy.englishBody,
      generatedPayloadJson: stringifyCampaignPayload(copy),
      locationSummary: campaign.locationSummary ?? buildLocationSummary([campaign.property.subdistrict, campaign.property.district, campaign.property.province]),
      notes: joinWarnings(warnings),
    },
  });

  for (const publication of campaign.publications) {
    await prisma.campaignPublication.update({
      where: { id: publication.id },
      data: {
        publicationStatus: ['POSTED', 'LEAD_RECEIVED', 'CLOSED', 'ARCHIVED'].includes(publication.publicationStatus)
          ? publication.publicationStatus
          : warnings.length > 0
            ? 'DRAFT'
            : 'READY_TO_POST',
        platformPayloadJson: JSON.stringify(copy.payloads[publication.channel.channelCode] ?? {}, null, 2),
      },
    });
  }

  await syncCampaignProgress(campaignId);
  await refreshCampaignNotes(campaignId);

  revalidatePath('/');
  revalidatePath('/campaigns');
  revalidatePath(`/campaigns/${campaignId}`);
  revalidatePath(`/units/${campaign.unitId}`);
}

export async function updateCampaignDetailsAction(campaignId: string, formData: FormData) {
  const campaign = await prisma.rentFinderCampaign.findUniqueOrThrow({ where: { id: campaignId } });

  await prisma.rentFinderCampaign.update({
    where: { id: campaignId },
    data: {
      targetRentAmount: asNumber(formData.get('targetRentAmount')) ?? campaign.targetRentAmount,
      locationSummary: asString(formData.get('locationSummary')) || null,
      contactMethod: asString(formData.get('contactMethod')) || null,
      contactValue: asString(formData.get('contactValue')) || null,
      mapUrl: asString(formData.get('mapUrl')) || null,
      mediaCount:
        asNumber(formData.get('mediaCount')) === null ? null : Number(asNumber(formData.get('mediaCount'))),
      operatorNotes: asString(formData.get('operatorCampaignNotes')) || null,
    },
  });

  await refreshCampaignNotes(campaignId);
  await syncCampaignProgress(campaignId);

  revalidatePath('/');
  revalidatePath('/campaigns');
  revalidatePath(`/campaigns/${campaignId}`);
}

export async function addCampaignPublicationAction(campaignId: string, formData: FormData) {
  const channelId = asString(formData.get('channelId'));
  if (!channelId) {
    throw new Error('Select a channel first.');
  }

  await createPublicationIfMissing(campaignId, channelId);
  await syncCampaignProgress(campaignId);

  revalidatePath('/campaigns');
  revalidatePath(`/campaigns/${campaignId}`);
}

export async function updateCampaignPublicationAction(publicationId: string, formData: FormData) {
  const publication = await prisma.campaignPublication.findUniqueOrThrow({
    where: { id: publicationId },
    include: { campaign: true, channel: true },
  });

  const nextStatus = (asString(formData.get('publicationStatus')) as PublicationStatus) || publication.publicationStatus;

  await prisma.campaignPublication.update({
    where: { id: publicationId },
    data: {
      publicationStatus: nextStatus,
      externalUrl: asString(formData.get('externalUrl')) || (isWebsiteListingChannel(publication.channel.channelCode) ? getListingDetailPath(publication.campaignId) : null),
      operatorNotes: asString(formData.get('operatorNotes')) || null,
      lastError: asString(formData.get('lastError')) || null,
      postedAt: nextStatus === 'POSTED' ? publication.postedAt ?? new Date() : publication.postedAt,
      leadReceivedAt: nextStatus === 'LEAD_RECEIVED' ? publication.leadReceivedAt ?? new Date() : publication.leadReceivedAt,
    },
  });

  await syncCampaignProgress(publication.campaignId);
  revalidatePath('/campaigns');
  revalidatePath(`/campaigns/${publication.campaignId}`);
}

export async function addCampaignLeadAction(campaignId: string, formData: FormData) {
  const campaign = await prisma.rentFinderCampaign.findUniqueOrThrow({
    where: { id: campaignId },
  });

  const publicationId = asString(formData.get('publicationId')) || null;
  const sourceChannelId = asString(formData.get('sourceChannelId')) || null;
  const status = ((asString(formData.get('leadStatus')) || 'NEW') as LeadStatus) || 'NEW';

  await prisma.campaignLead.create({
    data: {
      campaignId,
      unitId: campaign.unitId,
      publicationId,
      sourceChannelId,
      contactName: asString(formData.get('contactName')) || 'Unknown lead',
      contactMethod: asString(formData.get('contactMethod')) || null,
      contactValue: asString(formData.get('contactValue')) || null,
      inquiryDate: asDate(formData.get('inquiryDate')) ?? new Date(),
      status,
      notes: asString(formData.get('notes')) || null,
    },
  });

  if (publicationId) {
    const publication = await prisma.campaignPublication.findUnique({ where: { id: publicationId } });
    if (publication) {
      await prisma.campaignPublication.update({
        where: { id: publicationId },
        data: {
          publicationStatus: status === 'RENTED' ? 'CLOSED' : 'LEAD_RECEIVED',
          leadReceivedAt: new Date(),
        },
      });
    }
  }

  await syncCampaignProgress(campaignId);
  revalidatePath('/');
  revalidatePath('/campaigns');
  revalidatePath('/leads');
  revalidatePath(`/campaigns/${campaignId}`);
}

export async function captureWebsiteListingLeadAction(campaignId: string, formData: FormData) {
  const campaign = await prisma.rentFinderCampaign.findUniqueOrThrow({
    where: { id: campaignId },
  });

  const websiteChannel = await prisma.listingChannel.findUnique({
    where: { channelCode: 'website_listing' },
  });
  const websitePublication = websiteChannel?.isActive ? await createPublicationIfMissing(campaignId, websiteChannel.id) : null;
  const moveInTiming = asString(formData.get('moveInTiming'));
  const notes = [moveInTiming ? `Move-in timing: ${moveInTiming}` : null, asString(formData.get('notes')) || null]
    .filter((value): value is string => Boolean(value))
    .join(' | ') || null;

  await prisma.campaignLead.create({
    data: {
      campaignId,
      unitId: campaign.unitId,
      publicationId: websitePublication?.id ?? null,
      sourceChannelId: websiteChannel?.id ?? null,
      contactName: asString(formData.get('contactName')) || 'Website inquiry',
      contactMethod: asString(formData.get('contactMethod')) || null,
      contactValue: asString(formData.get('contactValue')) || null,
      inquiryDate: new Date(),
      status: 'NEW',
      notes,
    },
  });

  if (websitePublication) {
    await prisma.campaignPublication.update({
      where: { id: websitePublication.id },
      data: {
        publicationStatus: 'LEAD_RECEIVED',
        leadReceivedAt: websitePublication.leadReceivedAt ?? new Date(),
      },
    });
  }

  await syncCampaignProgress(campaignId);
  revalidatePath('/');
  revalidatePath('/campaigns');
  revalidatePath('/leads');
  revalidatePath('/listings');
  revalidatePath(getListingDetailPath(campaignId));
  revalidatePath(`/campaigns/${campaignId}`);
  redirect(`${getListingDetailPath(campaignId)}?submitted=1`);
}

export async function updateCampaignLeadAction(leadId: string, formData: FormData) {
  const lead = await prisma.campaignLead.findUniqueOrThrow({ where: { id: leadId } });
  const status = ((asString(formData.get('leadStatus')) || lead.status) as LeadStatus) || lead.status;

  await prisma.campaignLead.update({
    where: { id: leadId },
    data: {
      status,
      notes: asString(formData.get('notes')) || null,
      outcome: asString(formData.get('outcome')) || null,
      contactMethod: asString(formData.get('contactMethod')) || lead.contactMethod,
      contactValue: asString(formData.get('contactValue')) || lead.contactValue,
    },
  });

  if (lead.publicationId && status === 'RENTED') {
    await prisma.campaignPublication.update({
      where: { id: lead.publicationId },
      data: { publicationStatus: 'CLOSED' },
    });
  }

  await syncCampaignProgress(lead.campaignId);
  revalidatePath('/');
  revalidatePath('/campaigns');
  revalidatePath('/leads');
  revalidatePath(`/campaigns/${lead.campaignId}`);
}

export async function createLeaseUploadAction(formData: FormData) {
  try {
    const file = formData.get('file');
    if (!(file instanceof File)) {
      return { error: 'Please upload a lease file.' };
    }

    const propertyId = asString(formData.get('propertyId')) || null;
    const unitId = asString(formData.get('unitId')) || null;
    const uploadsDir = path.join(process.cwd(), 'private', 'uploads');
    await mkdir(uploadsDir, { recursive: true });

    // Sanitize filename: trim whitespace, collapse internal spaces, remove special chars
    const safeName = file.name
      .trim()
      .replace(/\s+/g, ' ')
      .replace(/[^a-zA-Z0-9ก-๙\s._\-]/g, '')
      .replace(/\s+([.])/g, '$1') || `upload-${Date.now()}.bin`;

    const extension = path.extname(safeName) || '.bin';
    const storedFileName = `${Date.now()}-${crypto.randomUUID()}${extension}`;
    const filePath = path.join(uploadsDir, storedFileName);
    const buffer = Buffer.from(await file.arrayBuffer());
    await writeFile(filePath, buffer);

    const extraction = await extractLeaseDataFromFile(filePath, file.type || 'application/octet-stream').catch((_e) => {
      return {
        rawText: '',
        extracted: {} as LeaseExtractionResult['extracted'],
        warnings: ['AI extraction unavailable'],
        diagnostics: {
          rawTextMethod: 'pdf_text' as const,
          aiMode: 'unavailable' as const,
          rawTextLength: 0,
          evidence: {},
        },
      } satisfies LeaseExtractionResult;
    });

    const upload = await prisma.leaseUpload.create({
      data: {
        propertyId,
        unitId,
        originalName: safeName,
        storedFileName,
        mimeType: file.type || 'application/octet-stream',
        fileUrl: `/api/documents/uploads/${storedFileName}`,
        rawText: extraction.rawText || null,
        extractedJson: JSON.stringify(extraction, null, 2),
        extractedTenantName: extraction.extracted.tenantName ?? null,
        extractedLeaseStart: extraction.extracted.leaseStartDate ? new Date(extraction.extracted.leaseStartDate) : null,
        extractedLeaseEnd: extraction.extracted.leaseEndDate ? new Date(extraction.extracted.leaseEndDate) : null,
        extractedRentAmount: extraction.extracted.rentAmount ?? null,
        extractedDueDay: extraction.extracted.dueDay ?? null,
        extractedDeposit: extraction.extracted.deposit ?? null,
        extractedNotes: extraction.extracted.importantNotes ?? (extraction.warnings.join(' | ') || null),
        status: extraction.rawText ? 'EXTRACTED' : 'UPLOADED',
      },
    });

    revalidatePath('/lease-uploads');
    return { success: true, id: upload.id };
  } catch (error) {
    console.error('createLeaseUploadAction failed:', error);
    return { error: `Upload failed: ${String(error)}` };
  }
}

export async function finalizeLeaseUploadAction(uploadId: string, formData: FormData) {
  const upload = await prisma.leaseUpload.findUnique({ where: { id: uploadId } });
  if (!upload) throw new Error('Lease upload not found.');

  const unitId = asString(formData.get('unitId')) || upload.unitId;
  if (!unitId) {
    throw new Error('Select a unit before saving the extracted lease.');
  }

  const updatedUpload = await prisma.leaseUpload.update({
    where: { id: uploadId },
    data: {
      propertyId: asString(formData.get('propertyId')) || upload.propertyId,
      unitId,
      extractedTenantName: asString(formData.get('tenantLegalName')) || upload.extractedTenantName,
      extractedLeaseStart: asDate(formData.get('startDate')) ?? upload.extractedLeaseStart,
      extractedLeaseEnd: asDate(formData.get('endDate')) ?? upload.extractedLeaseEnd,
      extractedRentAmount: asNumber(formData.get('rentAmount')) ?? upload.extractedRentAmount,
      extractedDueDay: asNumber(formData.get('paymentDueDay')) ? Number(asNumber(formData.get('paymentDueDay'))) : upload.extractedDueDay,
      extractedDeposit: asNumber(formData.get('securityDepositAmount')) ?? upload.extractedDeposit,
      extractedNotes: asString(formData.get('remarks')) || upload.extractedNotes,
      status: 'REVIEWED',
    },
  });

  await createLeaseRecord({
    unitId,
    formData,
    uploadId: updatedUpload.id,
  });

  revalidatePath('/');
  revalidatePath('/lease-uploads');
  revalidatePath(`/lease-uploads/${uploadId}`);
  revalidatePath(`/units/${unitId}`);
  redirect(`/units/${unitId}`);
}

export async function deleteLeaseUploadAction(uploadId: string): Promise<{ success: boolean; error?: string }> {
  try {
    const { headers } = await import('next/headers');
    const { getToken } = await import('next-auth/jwt');
    const reqHeaders = await headers();
    const token = await getToken({ req: { headers: reqHeaders } as any });
    if (!token) return { success: false, error: 'Unauthorized' };

    const upload = await prisma.leaseUpload.findUnique({ where: { id: uploadId } });
    if (!upload) return { success: false, error: 'Upload not found' };

    if (upload.storedFileName) {
      const filePath = path.join(process.cwd(), 'private', 'uploads', upload.storedFileName);
      try {
        await unlink(filePath);
      } catch (error) {
        const err = error as NodeJS.ErrnoException;
        console.error('[deleteLeaseUploadAction] unlink failed', {
          filePath,
          code: err.code,
          message: err.message,
        });

        if (err.code !== 'ENOENT') {
          return { success: false, error: `File delete failed: ${err.code ?? 'UNKNOWN'}` };
        }
      }
    }

    await prisma.leaseUpload.delete({ where: { id: uploadId } });

    revalidatePath('/lease-uploads');
    revalidatePath('/');
    return { success: true };
  } catch (error) {
    const err = error as Error;
    console.error('[deleteLeaseUploadAction]', err);
    return { success: false, error: err.message || 'Delete failed' };
  }
}

export async function rerunLeaseUploadOcrAction(formData: FormData): Promise<void> {
  const uploadId = asString(formData.get('uploadId'));
  if (!uploadId) return;

  const upload = await prisma.leaseUpload.findUnique({ where: { id: uploadId } });
  if (!upload) return;

  const uploadsDir = path.join(process.cwd(), 'private', 'uploads');
  const filePath = path.join(uploadsDir, upload.storedFileName);

  try {
    const extraction = await extractLeaseDataFromFile(filePath, upload.mimeType || 'application/octet-stream');
    await prisma.leaseUpload.update({
      where: { id: uploadId },
      data: {
        rawText: extraction.rawText || null,
        extractedJson: JSON.stringify(extraction, null, 2),
        extractedTenantName: extraction.extracted.tenantName ?? null,
        extractedLeaseStart: extraction.extracted.leaseStartDate ? new Date(extraction.extracted.leaseStartDate) : null,
        extractedLeaseEnd: extraction.extracted.leaseEndDate ? new Date(extraction.extracted.leaseEndDate) : null,
        extractedRentAmount: extraction.extracted.rentAmount ?? null,
        extractedDueDay: extraction.extracted.dueDay ?? null,
        extractedDeposit: extraction.extracted.deposit ?? null,
        extractedNotes: extraction.extracted.importantNotes ?? null,
        status: upload.leaseId ? 'SAVED' : extraction.rawText ? 'EXTRACTED' : 'FAILED',
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const failedExtraction: LeaseExtractionResult = {
      rawText: '',
      extracted: {},
      warnings: [`Re-run OCR failed: ${message}`],
      diagnostics: {
        rawTextMethod: 'pdf_vision_ocr',
        aiMode: 'failed',
        rawTextLength: 0,
        evidence: {},
      },
    };

    await prisma.leaseUpload.update({
      where: { id: uploadId },
      data: {
        rawText: null,
        extractedJson: JSON.stringify(failedExtraction, null, 2),
        extractedTenantName: null,
        extractedLeaseStart: null,
        extractedLeaseEnd: null,
        extractedRentAmount: null,
        extractedDueDay: null,
        extractedDeposit: null,
        extractedNotes: null,
        status: 'FAILED',
      },
    });
  }

  revalidatePath('/lease-uploads');
  revalidatePath(`/lease-uploads/${uploadId}`);
  if (upload.unitId) revalidatePath(`/units/${upload.unitId}`);
}

export async function createRecommendedCampaignPublicationsAction(campaignId: string): Promise<void> {
  const campaign = await prisma.rentFinderCampaign.findUniqueOrThrow({
    where: { id: campaignId },
    include: {
      property: true,
      publications: true,
    },
  });

  const recommendedCodes = recommendChannelCodes(campaign.property.propertyType).map((item) => item.code);
  const activeChannels = await prisma.listingChannel.findMany({
    where: {
      channelCode: { in: recommendedCodes },
      isActive: true,
    },
  });
  const existingChannelIds = new Set(campaign.publications.map((publication) => publication.channelId));
  const missingChannels = activeChannels.filter((channel) => !existingChannelIds.has(channel.id));

  await Promise.all(missingChannels.map((channel) => createPublicationIfMissing(campaignId, channel.id)));

  await syncCampaignProgress(campaignId);
  await refreshCampaignNotes(campaignId);

  revalidatePath('/');
  revalidatePath('/campaigns');
  revalidatePath(`/campaigns/${campaignId}`);
  revalidatePath(`/units/${campaign.unitId}`);
}

export async function refreshUnitDerivedStateAction(unitId: string) {
  await syncUnitOccupancy(unitId, 'Manual status refresh');
  const unit = await prisma.unit.findUniqueOrThrow({ where: { id: unitId } });
  revalidatePath('/');
  revalidatePath(`/properties/${unit.propertyId}`);
  revalidatePath(`/units/${unitId}`);
}

export async function updateScheduleStatusAction(scheduleId: string, nextStatus: PaymentScheduleStatus) {
  const schedule = await prisma.paymentSchedule.findUnique({ where: { id: scheduleId } });
  if (!schedule) throw new Error('Schedule not found.');

  await prisma.paymentSchedule.update({
    where: { id: scheduleId },
    data: { status: nextStatus },
  });

  revalidatePath('/');
  revalidatePath('/payments');
  revalidatePath(`/units/${schedule.unitId}`);
}

export async function closeCampaignAction(campaignId: string) {
  const campaign = await prisma.rentFinderCampaign.findUniqueOrThrow({ where: { id: campaignId } });

  await prisma.rentFinderCampaign.update({
    where: { id: campaignId },
    data: {
      campaignStatus: 'CLOSED',
      closedAt: campaign.closedAt ?? new Date(),
    },
  });

  await prisma.campaignPublication.updateMany({
    where: {
      campaignId,
      publicationStatus: { notIn: ['CLOSED', 'ARCHIVED'] },
    },
    data: { publicationStatus: 'ARCHIVED' },
  });

  await prisma.unit.update({
    where: { id: campaign.unitId },
    data: { listingStatus: 'NOT_READY' },
  });

  revalidatePath('/');
  revalidatePath('/campaigns');
  revalidatePath(`/campaigns/${campaignId}`);
  revalidatePath(`/units/${campaign.unitId}`);
  revalidatePath(`/properties/${campaign.propertyId}`);
}

// ---------------------------------------------------------------------------
// Ghost Operator integration
// ---------------------------------------------------------------------------

export async function submitGhostOperatorJobAction(formData: FormData) {
  const campaignId = formData.get('campaignId') as string;
  const publicationId = formData.get('publicationId') as string;
  const platform = formData.get('platform') as string;

  if (!campaignId || !publicationId || !platform) {
    throw new Error('Missing required fields: campaignId, publicationId, platform');
  }

  const campaign = await prisma.rentFinderCampaign.findUniqueOrThrow({
    where: { id: campaignId },
    include: { property: true, unit: true },
  });

  const publication = await prisma.campaignPublication.findUniqueOrThrow({
    where: { id: publicationId },
    include: { channel: true },
  });

  const payload = campaign.generatedPayloadJson
    ? JSON.parse(campaign.generatedPayloadJson) as Record<string, unknown>
    : {};

  const variants = (payload.variants ?? {}) as {
    facebookShort?: string;
    lineShort?: string;
    portalNeutral?: string;
    headlineVariants?: string[];
  };

  const copy = {
    thaiHeadline: campaign.thaiHeadline ?? '',
    thaiBody: campaign.thaiBody ?? '',
    englishHeadline: campaign.englishHeadline ?? '',
    englishBody: campaign.englishBody ?? '',
    portalNeutral: variants.portalNeutral ?? '',
    facebookShort: variants.facebookShort ?? '',
    lineShort: variants.lineShort ?? '',
    headlineVariants: (variants.headlineVariants ?? []) as string[],
    hashtags: ((payload.hashtags ?? []) as string[]),
    callToAction: (payload.callToAction ?? '') as string,
  };

  const property = {
    propertyName: campaign.property.propertyName,
    propertyType: campaign.property.propertyType,
    subdistrict: campaign.property.subdistrict,
    district: campaign.property.district,
    province: campaign.property.province,
    usableAreaSqm: campaign.property.usableAreaSqm,
    landAreaSqm: campaign.property.landAreaSqm,
    bedroomCount: campaign.property.bedroomCount,
    bathroomCount: campaign.property.bathroomCount,
    parkingCount: campaign.property.parkingCount,
    furnishingStatus: campaign.property.furnishingStatus,
    floor: campaign.property.floorCount,
    totalFloors: campaign.property.floorCount,
  };

  const unit = {
    unitCode: campaign.unit.unitCode,
    unitName: campaign.unit.unitName,
    unitType: campaign.unit.unitType,
    areaSqm: campaign.unit.areaSqm,
    marketRentAmount: campaign.unit.marketRentAmount,
    securityDepositAmount: campaign.unit.securityDepositAmount,
    availableFrom: campaign.unit.availableFrom?.toISOString() ?? null,
    publicSummary: campaign.unit.publicSummary,
  };

  const pricing = {
    rentAmount: campaign.targetRentAmount,
    depositAmount: campaign.unit.securityDepositAmount,
  };

  const contact = {
    method: campaign.contactMethod,
    value: campaign.contactValue,
  };

  const location = {
    summary: campaign.locationSummary,
    mapUrl: campaign.mapUrl,
    nearbyTransit: ((payload.nearbyTransit ?? []) as string[]),
    nearbyLandmarks: ((payload.nearbyLandmarks ?? []) as string[]),
  };

  const images = ((payload.images ?? []) as Array<{ url: string; alt: string; order: number }>).slice(0, 10);

  const campaignMeta = {
    status: campaign.campaignStatus,
    toneProfile: campaign.toneProfile,
    operatorNotes: campaign.operatorNotes,
  };

  // Create the GhostOperatorJob record in DB first
  const ghostJob = await prisma.ghostOperatorJob.create({
    data: {
      campaignId,
      publicationId,
      platform,
      status: 'QUEUED',
    },
  });

  // Dispatch to the Ghost Operator microservice (fire-and-forget)
  const ghostOperatorUrl = process.env.GHOST_OPERATOR_URL ?? 'http://localhost:3100';

  try {
    const response = await fetch(`${ghostOperatorUrl}/api/post`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jobId: ghostJob.id,
        callbackUrl: `${process.env.NEXT_PUBLIC_BASE_URL || 'http://localhost:3002'}/api/ghost-callback`,
        campaignId,
        publicationId,
        platform,
        copy,
        property,
        unit,
        pricing: { ...pricing, rentFrequency: 'monthly' },
        contact,
        location,
        images,
        campaign: campaignMeta,
      }),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      await prisma.ghostOperatorJob.update({
        where: { id: ghostJob.id },
        data: { status: 'FAILED', errorMessage: `Ghost Operator service error: ${response.status} ${errorBody}` },
      });
      throw new Error(`Ghost Operator returned ${response.status}: ${errorBody}`);
    }
  } catch (error) {
    // If the service is unreachable, keep the job as QUEUED with error note
    const message = error instanceof Error ? error.message : String(error);
    if (!message.includes('Ghost Operator returned')) {
      await prisma.ghostOperatorJob.update({
        where: { id: ghostJob.id },
        data: { errorMessage: `Service unreachable: ${message}` },
      });
    }
    throw error;
  }

  revalidatePath(`/campaigns/${campaignId}`);
}

export async function getGhostJobsForPublication(publicationId: string) {
  return prisma.ghostOperatorJob.findMany({
    where: { publicationId },
    orderBy: { createdAt: 'desc' },
    take: 10,
  });
}
