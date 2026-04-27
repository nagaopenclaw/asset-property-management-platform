export type PlatformCode =
  | 'livinginsider'
  | 'renthub'
  | 'ddproperty'
  | 'kaidee'
  | 'dotproperty'
  | 'hipflat'
  | 'fazwaz'
  | 'baania'
  | 'condothai'
  | 'zmyhome'
  | 'prakard';

export type JobStatus = 'QUEUED' | 'RUNNING' | 'SUCCESS' | 'FAILED' | 'ACTION_REQUIRED' | 'TIMEOUT';

export type GhostOperatorRequest = {
  jobId: string;
  callbackUrl: string;
  campaignId: string;
  publicationId: string;
  platform: PlatformCode;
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
    rentFrequency: 'monthly';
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
  metadata?: {
    amenities?: Record<string, boolean>;
    [key: string]: unknown;
  };
};

export type GhostOperatorResult = {
  jobId: string;
  campaignId: string;
  publicationId: string;
  platform: PlatformCode;
  status: 'SUCCESS' | 'FAILED' | 'ACTION_REQUIRED' | 'TIMEOUT';
  externalUrl?: string;
  postedAt?: string;
  errorCode?: string;
  errorMessage?: string;
  failedStep?: string;
  actionRequired?: 'REAUTH' | 'CAPTCHA' | 'MANUAL_REVIEW' | 'SELECTOR_UPDATE';
  actionDetail?: string;
  screenshotPath?: string;
  durationMs: number;
  logs: Array<{ timestamp: string; level: 'info' | 'warn' | 'error'; message: string }>;
};

export type JobEntry = {
  id: string;
  status: JobStatus;
  result?: GhostOperatorResult;
  createdAt: number;
  platform: PlatformCode;
};
