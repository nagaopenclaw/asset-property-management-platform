import type { GhostCallbackPayload } from '@/app/api/ghost-callback/route';

const GHOST_OPERATOR_URL = process.env.GHOST_OPERATOR_URL ?? 'http://localhost:3100';

/**
 * Submit a posting job to the Ghost Operator service.
 * Returns the jobId on success, throws on failure.
 */
export async function triggerGhostOperatorPost(params: {
  campaignId: string;
  publicationId: string;
  platform: string;
  copy: {
    thaiHeadline: string;
    thaiBody: string;
    englishHeadline: string;
    englishBody: string;
    portalNeutral: string;
    facebookShort: string;
    lineShort: string;
    headlineVariants: string[];
    hashtags: string[];
    callToAction: string;
  };
  property: {
    propertyName: string;
    propertyType: string;
    subdistrict: string | null;
    district: string | null;
    province: string | null;
    usableAreaSqm: number | null;
    landAreaSqm: number | null;
    bedroomCount: number | null;
    bathroomCount: number | null;
    parkingCount: number | null;
    furnishingStatus: string | null;
    floor: number | null;
    totalFloors: number | null;
  };
  unit: {
    unitCode: string;
    unitName: string | null;
    unitType: string;
    areaSqm: number | null;
    marketRentAmount: number | null;
    securityDepositAmount: number | null;
    availableFrom: string | null;
    publicSummary: string | null;
  };
  pricing: {
    rentAmount: number | null;
    depositAmount: number | null;
  };
  contact: {
    method: string | null;
    value: string | null;
  };
  location: {
    summary: string | null;
    mapUrl: string | null;
    nearbyTransit: string[];
    nearbyLandmarks: string[];
  };
  images: Array<{ url: string; alt: string; order: number }>;
  campaign: {
    status: string;
    toneProfile: string;
    operatorNotes: string | null;
  };
}): Promise<{ jobId: string; status: string }> {
  const jobId = crypto.randomUUID();

  const payload = {
    jobId,
    callbackUrl: GHOST_OPERATOR_URL,
    campaignId: params.campaignId,
    publicationId: params.publicationId,
    platform: params.platform,
    copy: params.copy,
    property: params.property,
    unit: params.unit,
    pricing: { ...params.pricing, rentFrequency: 'monthly' as const },
    contact: params.contact,
    location: params.location,
    images: params.images,
    campaign: params.campaign,
  };

  const response = await fetch(`${GHOST_OPERATOR_URL}/api/post`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`Ghost Operator returned ${response.status}: ${errorBody}`);
  }

  return response.json() as Promise<{ jobId: string; status: string }>;
}

/**
 * Poll the status of a ghost operator job.
 */
export async function getGhostOperatorJobStatus(jobId: string): Promise<{
  jobId: string;
  status: string;
  platform: string;
  createdAt: number;
  result: GhostCallbackPayload | null;
} | null> {
  const response = await fetch(`${GHOST_OPERATOR_URL}/api/status/${jobId}`);

  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw new Error(`Ghost Operator status returned ${response.status}`);
  }

  return response.json() as Promise<{
    jobId: string;
    status: string;
    platform: string;
    createdAt: number;
    result: GhostCallbackPayload | null;
  }>;
}
