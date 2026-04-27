import type { Page, BrowserContext } from 'playwright';
import type { GhostOperatorRequest } from '../types.js';
import type { JobLogger } from '../lib/logger.js';
import { BaseEngine } from './base-engine.js';
import { delay } from '../lib/delay.js';
import { resolveImages } from '../lib/media-resolve.js';

/**
 * RentHub.in.th automation engine — GraphQL API approach.
 *
 * Instead of browser form-filling (insurmountable issues with Google Maps widget,
 * overlay popups, custom dropdowns), this engine logs in via Playwright to obtain
 * a JWT token, then calls the RentHub GraphQL API directly.
 *
 * API:     https://api.renthub.in.th/graphql
 * Auth:    Bearer token from login cookies
 * APQ:     Apollo Persisted Queries (sha256Hash + full query fallback)
 *
 * Schema reverse-engineered 2026-04-25 via introspection on live RentHub dashboard.
 * Listing 71049 created successfully via direct GraphQL mutation.
 */

const RENTHUB_GRAPHQL = 'https://api.renthub.in.th/graphql';
const LOGIN_URL = 'https://dashboard.renthub.in.th/login';

// ---------------------------------------------------------------------------
// GraphQL operations
// ---------------------------------------------------------------------------
const CREATE_LISTING_MUTATION = `mutation createListing($name: TranslationAttribute!, $title: TranslationAttribute!, $description: TranslationOptionalAttribute, $propertyType: PropertyTypeItem!, $contactInformation: [ContactInformationAttribute!], $houseNumber: TranslationAttribute!, $road: TranslationOptionalAttribute, $street: TranslationOptionalAttribute, $provinceCode: Int!, $districtCode: Int!, $subdistrictCode: Int!, $postCode: Int, $location: LocationCoordinatesAttributes!, $fee: FeeAttribute!, $rooms: [RoomAttribute!]!, $amenities: AmenitiesAttribute!, $promotion: PromotionAttribute!, $roomPictures: [Int!], $linkYoutube: String) { dashboard { createListing(createListingAttribute: { name: $name title: $title description: $description propertyType: $propertyType contactInformation: $contactInformation houseNumber: $houseNumber road: $road street: $street provinceCode: $provinceCode districtCode: $districtCode subdistrictCode: $subdistrictCode postCode: $postCode location: $location fee: $fee rooms: $rooms amenities: $amenities promotion: $promotion roomPictures: $roomPictures linkYoutube: $linkYoutube }) { status result { id displayStatus reviewStatus } error { message } } } }`;
const UPDATE_LISTING_MUTATION = `mutation updateListing($id: ID!, $updateListingAttribute: ListingAttribute!) { dashboard { updateListing(id: $id, updateListingAttribute: $updateListingAttribute) { status result { id displayStatus reviewStatus } error { message } } } }`;

const GET_DISTRICTS_QUERY = `query getDistrictAndSubdistrictByProvinceCode($provinceCode: Int!) { getDistrictAndSubdistrictByProvinceCode(provinceCode: $provinceCode) { status error { message } result { districts { districtCode name englishName center { lat lng } } subdistricts { districtCode subdistricts { subdistrictCode name } } } } }`;

const UPLOAD_PICTURE_MUTATION = `mutation uploadListingPicture($file: Upload!) { dashboard { uploadListingPicture(file: $file) { status result { id assetId assetType assetUrl contentType filename caption fileId createdAt } error { message } } } }`;

// ---------------------------------------------------------------------------
// Enums (introspected from RentHub GraphQL schema)
// ---------------------------------------------------------------------------
type PropertyType = 'APARTMENT' | 'HOSTEL' | 'SERVICE_APARTMENT';
type RoomType = 'STUDIO' | 'ONE_BED_ROOM' | 'TWO_BED_ROOM' | 'THREE_BED_ROOM' | 'FOUR_BED_ROOM' | 'FIVE_BED_ROOM' | 'OTHER';
type PromotionType = 'ONLY_FOR_RENTHUB' | 'GENERAL' | 'NO_PROMOTION';
type FeeType = 'INCLUDED' | 'NOT_INCLUDED' | 'CALL' | 'NO_INTERNET' | 'NO_PHONE';

// Province code mapping (RentHub uses integer codes)
const PROVINCE_CODES: Record<string, number> = {
  'กรุงเทพมหานคร': 10,
  'bangkok': 10,
  'กรุงเทพ': 10,
  'bkk': 10,
  'เชียงใหม่': 50,
  'chiang mai': 50,
  'ภูเก็ต': 83,
  'phuket': 83,
  'พัทยา': 20,
  'pattaya': 20,
  'ชลบุรี': 20,
  'chonburi': 20,
};

// Room type mapping from our unit types to RentHub enum
const ROOM_TYPE_MAP: Record<string, RoomType> = {
  'studio': 'STUDIO',
  '1br': 'ONE_BED_ROOM',
  '1 bedroom': 'ONE_BED_ROOM',
  '2br': 'TWO_BED_ROOM',
  '2 bedroom': 'TWO_BED_ROOM',
  '3br': 'THREE_BED_ROOM',
  '3 bedroom': 'THREE_BED_ROOM',
  '4br': 'FOUR_BED_ROOM',
  '4 bedroom': 'FOUR_BED_ROOM',
};

// Default amenities (safe defaults — can be overridden from request metadata)
const DEFAULT_AMENITIES = {
  hasPhone: false, hasAir: true, hasFan: false, hasTV: false,
  hasRefrigerator: false, hasFurniture: false, hasWaterHeater: false,
  hasInternet: false, allowPet: false, allowSmoking: false,
  hasKeyCardAccess: false, hasFingerPrintAccess: false,
  hasSecurity: true, hasCCTV: false, hasBicycleParking: false,
  hasParking: false, hasPool: false, hasFitness: false,
  hasLaundry: false, hasSalon: false, hasLift: false,
  hasShop: false, hasRestaurant: false, hasCableTV: false,
  hasEvCharger: false, hasSofa: false, hasDesk: false, hasKitchenStove: false,
};

export class RentHubEngine extends BaseEngine {
  platform = 'renthub' as const;

  // =========================================================================
  // Override BaseEngine.run() — GraphQL approach bypasses form steps
  // =========================================================================
  async run(
    request: GhostOperatorRequest,
    context: BrowserContext,
    logger: JobLogger,
    screenshotsDir: string,
    sessionsDir: string,
  ) {
    const startTime = Date.now();
    const page = await context.newPage();

    try {
      // 1. Session warm-up
      logger.log('info', 'Step 1: Session warm-up...');
      try {
        await page.goto('https://www.renthub.in.th/', { waitUntil: 'domcontentloaded', timeout: 15000 });
        await delay(2000 + Math.random() * 2000);
        await page.evaluate(() => window.scrollBy(0, 300));
        await delay(1000);
      } catch {
        logger.log('warn', 'Homepage warm-up timed out, proceeding');
      }

      // 2. Login
      logger.log('info', 'Step 2: Login...');
      const token = await this.loginForToken(page, context, logger);
      if (!token) {
        throw Object.assign(new Error('Login failed — no token obtained'), {
          actionRequired: 'REAUTH' as const,
          actionDetail: 'Could not obtain RentHub JWT token from login cookies',
        });
      }
      logger.log('info', `Token acquired (${token.length} chars)`);

      // 3. Resolve district/subdistrict codes from province
      logger.log('info', 'Step 3: Resolving geo...');
      const geo = await this.resolveGeo(page, token, request, logger);
      logger.log('info', `Geo: province=${geo.provinceCode}, district=${geo.districtCode} (${geo.districtName}), subdistrict=${geo.subdistrictCode} (${geo.subdistrictName}), center=${geo.lat},${geo.lng}`);

      // 4. Build GraphQL payload
      logger.log('info', 'Step 4: Building createListing variables...');
      const variables = this.buildPayload(request, geo);

      // 5. Execute createListing mutation (with retry)
      logger.log('info', 'Step 5: createListing mutation...');
      const result = await this.graphqlCallWithRetry(page, token, CREATE_LISTING_MUTATION, 'createListing', variables);

      const listing = result?.data?.dashboard?.createListing;
      if (!listing) {
        const gqlErrors = result?.errors?.map((e: any) => e.message).join('; ') || 'Unknown error';
        throw new Error(`GraphQL error: ${gqlErrors}`);
      }

      if (listing.status !== 'SUCCESS') {
        throw new Error(`RentHub rejected listing: ${listing.error?.message || listing.status}`);
      }

      const listingId = listing.result.id;
      const listingUrl = `https://renthub.in.th/rent/${listingId}`;
      logger.log('info', `Listing created! ID=${listingId}, status=${listing.result.displayStatus}, review=${listing.result.reviewStatus}`);
      logger.log('info', `URL: ${listingUrl}`);

      // 6. Upload images if any
      let uploadedPictureIds: number[] = [];
      if (request.images.length > 0) {
        logger.log('info', `Step 6: Uploading ${request.images.length} images...`);
        uploadedPictureIds = await this.uploadListingImages(page, token, listingId, request.images, logger);
        logger.log('info', `Uploaded ${uploadedPictureIds.length}/${request.images.length} images`);

        // Update listing with uploaded picture IDs
        if (uploadedPictureIds.length > 0) {
          logger.log('info', 'Updating listing with picture IDs...');
          const updateVars = {
            ...variables,
            roomPictures: uploadedPictureIds,
          };
          const updateResult = await this.graphqlCallWithRetry(
            page,
            token,
            UPDATE_LISTING_MUTATION,
            'updateListing',
            { id: listingId, updateListingAttribute: updateVars },
          );

          const updateListing = updateResult?.data?.dashboard?.updateListing;
          if (updateListing?.status !== 'SUCCESS') {
            throw new Error(`RentHub update failed: ${updateListing?.error?.message || updateListing?.status || 'unknown'}`);
          }
          logger.log('info', 'Listing updated with pictures');
        }
      }

      // 7. Save session
      try {
        const state = await context.storageState();
        const fs = await import('fs');
        const path = await import('path');
        const dir = path.join(sessionsDir, 'renthub');
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify(state, null, 2));
        logger.log('info', 'Session state saved');
      } catch {
        logger.log('warn', 'Failed to save session state');
      }

      return {
        jobId: request.jobId,
        campaignId: request.campaignId,
        publicationId: request.publicationId,
        platform: request.platform,
        status: 'SUCCESS' as const,
        externalUrl: listingUrl,
        postedAt: new Date().toISOString(),
        durationMs: Date.now() - startTime,
        logs: logger.getLogs(),
      };
    } catch (error) {
      const err = error as Error & { actionRequired?: string; actionDetail?: string };
      logger.log('error', `Job failed: ${err.message}`);

      // Save session even on failure
      try {
        const state = await context.storageState();
        const fs = await import('fs');
        const path = await import('path');
        const dir = path.join(sessionsDir, 'renthub');
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify(state, null, 2));
      } catch { /* best-effort */ }

      if (err.actionRequired) {
        return {
          jobId: request.jobId,
          campaignId: request.campaignId,
          publicationId: request.publicationId,
          platform: request.platform,
          status: 'ACTION_REQUIRED' as const,
          actionRequired: err.actionRequired as 'REAUTH' | 'CAPTCHA' | 'MANUAL_REVIEW' | 'SELECTOR_UPDATE',
          actionDetail: err.actionDetail ?? err.message,
          durationMs: Date.now() - startTime,
          logs: logger.getLogs(),
        };
      }

      return {
        jobId: request.jobId,
        campaignId: request.campaignId,
        publicationId: request.publicationId,
        platform: request.platform,
        status: 'FAILED' as const,
        errorCode: 'ENGINE_ERROR',
        errorMessage: err.message,
        failedStep: 'UNKNOWN',
        durationMs: Date.now() - startTime,
        logs: logger.getLogs(),
      };
    } finally {
      await page.close();
    }
  }

  // =========================================================================
  // Login — Playwright form fill, extract JWT from cookies
  // =========================================================================
  private async loginForToken(page: Page, ctx: BrowserContext, logger: JobLogger): Promise<string | null> {
    await page.goto(LOGIN_URL, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await delay(2000);

    // Check if already logged in (session state redirected to dashboard)
    const currentUrl = page.url();
    if (currentUrl.includes('/members/') && !currentUrl.includes('/login')) {
      logger.log('info', 'Already logged in (session state active), skipping login form');
      const cookies = await ctx.cookies();
      const token = cookies.find(c => c.name === 'token')?.value || null;
      if (token) return token;
      logger.log('warn', 'On dashboard but no token cookie — re-logging in');
      await page.goto(LOGIN_URL, { waitUntil: 'domcontentloaded', timeout: 20000 });
      await delay(2000);
    }

    // Fill login form
    const emailInput = page.locator('input[name="email"]');
    await emailInput.waitFor({ state: 'visible', timeout: 10000 });
    await page.fill('input[name="email"]', process.env.RENTHUB_EMAIL || '');
    await page.fill('input[name="password"]', process.env.RENTHUB_PASSWORD || '');
    await page.press('input[name="password"]', 'Enter');

    try {
      await page.waitForURL('**/members/**', { timeout: 15000 });
    } catch {
      logger.log('warn', 'No redirect to /members after login');
    }

    await delay(2000);

    const cookies = await ctx.cookies();
    return cookies.find(c => c.name === 'token')?.value || null;
  }

  // =========================================================================
  // Resolve geography — province → district → subdistrict → coordinates
  // =========================================================================
  private async resolveGeo(
    page: Page,
    token: string,
    request: GhostOperatorRequest,
    logger: JobLogger,
  ): Promise<{
    provinceCode: number;
    districtCode: number;
    districtName: string;
    subdistrictCode: number;
    subdistrictName: string;
    lat: number;
    lng: number;
  }> {
    const provinceName = request.property.province || '';
    const provinceKey = provinceName.toLowerCase().trim();
    const provinceCode = PROVINCE_CODES[provinceKey] ?? PROVINCE_CODES[request.location.nearbyTransit[0]?.toLowerCase()] ?? 10;

    const result = await this.graphqlCallWithRetry(page, token, GET_DISTRICTS_QUERY, 'getDistrictAndSubdistrictByProvinceCode', { provinceCode });
    const geoData = result?.data?.getDistrictAndSubdistrictByProvinceCode?.result;
    const districts = geoData?.districts || [];
    const allSubdistricts = geoData?.subdistricts || [];

    if (districts.length === 0) {
      logger.log('warn', `No districts found for province code ${provinceCode}`);
      return {
        provinceCode,
        districtCode: 1033,
        districtName: 'Khlong Toei',
        subdistrictCode: 103301,
        subdistrictName: 'Khlong Toei',
        lat: 13.73,
        lng: 100.55,
      };
    }

    const districtName = request.property.district || '';
    const subdistrictName = request.property.subdistrict || '';

    let target = districts[0];

    if (districtName) {
      target = districts.find((d: any) =>
        d.name.includes(districtName) ||
        d.englishName?.toLowerCase().includes(districtName.toLowerCase())
      ) || target;
    }

    const distSubs = allSubdistricts.find((s: any) => s.districtCode === target.districtCode);
    const subdistricts = distSubs?.subdistricts || [];

    let subdistrict = subdistricts[0];
    if (subdistrictName && subdistricts.length > 0) {
      subdistrict = subdistricts.find((s: any) => s.name.includes(subdistrictName)) || subdistrict;
    }

    return {
      provinceCode,
      districtCode: target.districtCode,
      districtName: target.englishName || target.name,
      subdistrictCode: subdistrict?.subdistrictCode || target.districtCode * 100 + 1,
      subdistrictName: subdistrict?.name || 'Unknown',
      lat: target.center?.lat || 13.7563,
      lng: target.center?.lng || 100.5018,
    };
  }

  // =========================================================================
  // Upload images — download from URLs, then upload via GraphQL multipart
  // =========================================================================
  private async uploadListingImages(
    page: Page,
    token: string,
    listingId: number,
    images: Array<{ url: string; alt: string; order: number }>,
    logger: JobLogger,
  ): Promise<number[]> {
    const pictureIds: number[] = [];

    // Download images to local temp files
    const imagePaths = await resolveImages(images, `listing-${listingId}`, logger);

    for (let i = 0; i < imagePaths.length; i++) {
      const imgPath = imagePaths[i];
      try {
        // Read file as base64
        const fs = await import('fs');
        const path = await import('path');
        const buffer = fs.readFileSync(imgPath);
        const ext = path.extname(imgPath).slice(1).toLowerCase();
        const mimeType = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : ext === 'gif' ? 'image/gif' : 'image/jpeg';
        const base64 = buffer.toString('base64');

        // Use GraphQL multipart upload via page context
        const uploadResult = await page.evaluate(
          async ({ token, listingId, base64, fileName, mimeType, endpoint, mutation, operationName }) => {
            // Use standard GraphQL multipart upload with real binary file data.
            const ops = JSON.stringify({
              operationName,
              query: mutation,
              variables: { listingId, file: null },
            });
            const map = JSON.stringify({ '0': ['variables.file'] });

            const raw = atob(base64);
            const bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0));
            const blob = new Blob([bytes], { type: mimeType });
            const form = new FormData();
            form.append('operations', ops);
            form.append('map', map);
            form.append('0', blob, fileName);

            const resp = await fetch(endpoint, {
              method: 'POST',
              headers: {
                authorization: `Bearer ${token}`,
              },
              body: form,
            });

            return await resp.json();
          },
          {
            token,
            listingId,
            base64,
            fileName: `image-${i}.${ext}`,
            mimeType,
            endpoint: RENTHUB_GRAPHQL,
            mutation: UPLOAD_PICTURE_MUTATION,
            operationName: 'uploadListingPicture',
          },
        );

        const upload = uploadResult?.data?.dashboard?.uploadListingPicture;
        if (upload?.status === 'SUCCESS' && upload.result?.id) {
          const pictureId = Number(upload.result.id);
          pictureIds.push(pictureId);
          logger.log('info', `Uploaded image ${i}: assetId=${pictureId}`);
        } else {
          logger.log('warn', `Image ${i} upload failed: ${upload?.error?.message || JSON.stringify(uploadResult?.errors) || 'unknown'}`);
        }

        // Small delay between uploads to avoid rate limiting
        await delay(1000);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        logger.log('warn', `Image ${i} upload error: ${msg}`);
      }
    }

    return pictureIds;
  }

  // =========================================================================
  // Build GraphQL variables from GhostOperatorRequest
  // =========================================================================
  private buildPayload(
    request: GhostOperatorRequest,
    geo: { provinceCode: number; districtCode: number; subdistrictCode: number; lat: number; lng: number },
  ): Record<string, any> {
    const copy = request.copy;
    const property = request.property;
    const unit = request.unit;
    const pricing = request.pricing;
    const contact = request.contact;

    const roomType = this.resolveRoomType(unit.unitType, property.bedroomCount);
    const monthlyPrice = pricing.rentAmount;
    const propertyType = this.resolvePropertyType(property.propertyType);

    // Merge amenities from request metadata if provided
    const amenities = request.metadata?.amenities
      ? { ...DEFAULT_AMENITIES, ...request.metadata.amenities }
      : { ...DEFAULT_AMENITIES };

    return {
      name: {
        th: copy.thaiHeadline || property.propertyName || 'ทรัพย์สินให้เช่า',
        en: copy.englishHeadline || property.propertyName || 'Property for Rent',
      },
      title: {
        th: copy.thaiHeadline || property.propertyName || 'ทรัพย์สินให้เช่า',
        en: copy.englishHeadline || property.propertyName || 'Property for Rent',
      },
      description: {
        th: copy.thaiBody || unit.publicSummary || '',
        en: copy.englishBody || unit.publicSummary || '',
      },
      propertyType,
      contactInformation: [{
        name: 'ผู้ดูแล',
        email: (contact.method === 'email' ? contact.value : '') || process.env.RENTHUB_EMAIL || '',
        phone: (contact.method === 'phone' ? contact.value : '') || process.env.RENTHUB_PHONE || '',
        lineId: contact.method === 'line' ? (contact.value || '') : '',
        whatsApp: '',
      }],
      houseNumber: {
        th: request.location.summary || '-',
        en: request.location.summary || '-',
      },
      road: { th: '', en: '' },
      street: { th: '', en: '' },
      provinceCode: geo.provinceCode,
      districtCode: geo.districtCode,
      subdistrictCode: geo.subdistrictCode,
      postCode: null,
      location: { lat: geo.lat, lng: geo.lng },
      fee: {
        water: { type: 'INCLUDED' as FeeType },
        electric: { type: 'INCLUDED' as FeeType },
        service: { type: 'CALL' as FeeType },
        internet: { type: 'NO_INTERNET' as FeeType },
        phone: { type: 'NO_PHONE' as FeeType },
        advancePayment: { type: 'MONTH' as const, month: 1 },
        deposit: { type: 'MONTH' as const, month: pricing.depositAmount ? Math.round(pricing.depositAmount / Math.max(pricing.rentAmount || 1, 1)) : 1 },
      },
      rooms: [{
        roomType,
        translations: {
          name: {
            th: unit.unitName || copy.thaiHeadline || 'ห้องเช่า',
            en: unit.unitName || copy.englishHeadline || 'Room for Rent',
          },
        },
        size: unit.areaSqm
          ? { minSize: Math.max(1, Math.round(unit.areaSqm)), maxSize: Math.max(1, Math.round(unit.areaSqm * 1.1)) }
          : undefined,
        price: {
          monthly: monthlyPrice
            ? { type: 'AMOUNT' as const, minPrice: monthlyPrice, maxPrice: monthlyPrice }
            : { type: 'CALL' as const },
          daily: { type: 'NO_DAILY_RENTAL' as const },
        },
        availability: true,
        shortContract: false,
      }],
      amenities,
      promotion: { type: 'NO_PROMOTION' as PromotionType },
      roomPictures: [],
      linkYoutube: '',
    };
  }

  // =========================================================================
  // Helpers
  // =========================================================================
  private resolveRoomType(unitType: string, bedroomCount: number | null): RoomType {
    const key = unitType.toLowerCase().trim();
    if (ROOM_TYPE_MAP[key]) return ROOM_TYPE_MAP[key];
    if (bedroomCount === 0 || key.includes('studio')) return 'STUDIO';
    if (bedroomCount === 1) return 'ONE_BED_ROOM';
    if (bedroomCount === 2) return 'TWO_BED_ROOM';
    if (bedroomCount === 3) return 'THREE_BED_ROOM';
    if (bedroomCount && bedroomCount >= 4) return 'FOUR_BED_ROOM';
    return 'ONE_BED_ROOM';
  }

  private resolvePropertyType(propertyType: string): PropertyType {
    const key = (propertyType || '').toLowerCase();
    if (key.includes('serviced') || key.includes('เซอร์วิส')) return 'SERVICE_APARTMENT';
    if (key.includes('hostel') || key.includes('โฮสเทล')) return 'HOSTEL';
    return 'APARTMENT';
  }

  // =========================================================================
  // GraphQL call with exponential backoff retry
  // =========================================================================
  private async graphqlCallWithRetry(
    page: Page,
    token: string,
    query: string,
    operationName: string,
    variables: Record<string, any>,
  ): Promise<any> {
    const maxRetries = 3;
    const baseDelay = 1000;
    const maxDelay = 10000;
    let lastError: Error | null = null;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const result = await this.graphqlCall(page, token, query, operationName, variables);

        // GraphQL-level errors (validation, etc) — don't retry
        if (result?.errors) {
          return result;
        }

        // RentHub API-level error with 5xx status
        const apiStatus = result?.data?.dashboard?.[operationName]?.status;
        if (apiStatus && apiStatus !== 'SUCCESS' && attempt < maxRetries) {
          lastError = new Error(`RentHub status: ${apiStatus}`);
          const delay = Math.min(baseDelay * Math.pow(2, attempt) + Math.random() * 500, maxDelay);
          console.log(`[RentHub] Retry ${attempt + 1}/${maxRetries} after ${Math.round(delay)}ms`);
          await new Promise(r => setTimeout(r, delay));
          continue;
        }

        return result;
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
        if (attempt < maxRetries) {
          const delay = Math.min(baseDelay * Math.pow(2, attempt) + Math.random() * 500, maxDelay);
          console.log(`[RentHub] Retry ${attempt + 1}/${maxRetries} after ${Math.round(delay)}ms — ${lastError.message}`);
          await new Promise(r => setTimeout(r, delay));
        }
      }
    }

    throw lastError ?? new Error('All retry attempts exhausted');
  }

  // =========================================================================
  // GraphQL call — executed inside page context (uses browser cookies)
  // =========================================================================
  private async graphqlCall(
    page: Page,
    token: string,
    query: string,
    operationName: string,
    variables: Record<string, any>,
  ): Promise<any> {
    return page.evaluate(
      async ({ token, query, operationName, variables, endpoint }) => {
        // Compute APQ sha256Hash
        const normalized = query.replace(/\s+/g, ' ').trim();
        const encoder = new TextEncoder();
        const data = encoder.encode(normalized);
        const hashBuffer = await crypto.subtle.digest('SHA-256', data);
        const hashArray = Array.from(new Uint8Array(hashBuffer));
        const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');

        const resp = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'authorization': `Bearer ${token}`,
          },
          body: JSON.stringify({
            operationName,
            variables,
            query,
            extensions: { persistedQuery: { version: 1, sha256Hash: hashHex } },
          }),
        });
        return await resp.json();
      },
      { token, query, operationName, variables, endpoint: RENTHUB_GRAPHQL },
    );
  }

  // =========================================================================
  // Stubs — BaseEngine abstract methods (not used in GraphQL approach)
  // =========================================================================
  async login(_page: Page, _credentials: { email: string; password: string }, _logger: JobLogger): Promise<void> {
    throw new Error('Use run() override — login handled internally');
  }
  async navigateToPostForm(_page: Page, _logger: JobLogger): Promise<void> {
    throw new Error('Use run() override — no form navigation in GraphQL approach');
  }
  async fillForm(_page: Page, _request: GhostOperatorRequest, _logger: JobLogger): Promise<void> {
    throw new Error('Use run() override — no form fill in GraphQL approach');
  }
  async uploadImages(_page: Page, _imagePaths: string[], _logger: JobLogger): Promise<void> {
    throw new Error('Use run() override — image upload handled in run()');
  }
  async submit(_page: Page, _logger: JobLogger): Promise<{ success: boolean; externalUrl?: string; error?: string }> {
    throw new Error('Use run() override — submit handled via GraphQL mutation');
  }
}
