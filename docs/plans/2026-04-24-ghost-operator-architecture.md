# Ghost Operator: Outbound Rent-Finder Automation Pipeline

**Version:** 1.0.0  
**Date:** 2026-04-24  
**Status:** Architecture Plan (no code yet)

---

## 1. Overview

The "Ghost Operator" is a headless browser automation service that receives listing data from the Next.js dashboard, logs into Thai property portals, fills submission forms, uploads media, and captures the resulting live URLs. It reports results back to the dashboard via a callback webhook.

**Scope (PoC):** LivingInsider + RentHub first, then expand to the remaining 8 platforms.

---

## 2. Infrastructure

### 2.1 Service Container: `ghost-operator`

A standalone Node.js service running Playwright with persistent browser contexts.

```
ghost-operator/
  package.json
  tsconfig.json
  src/
    server.ts              # Express/Fastify HTTP server (port 3100)
    routes/
      post-listing.ts      # POST /api/post — main entry point
      status.ts            # GET /api/status/:jobId — poll job status
      callback.ts          # POST /api/callback — receive dashboard webhooks
    engines/
      base-engine.ts       # Abstract class: login, navigate, fill, upload, submit, capture
      livinginsider.ts     # LivingInsider-specific form selectors & flow
      renthub.ts           # RentHub-specific form selectors & flow
      kaidee.ts            # Kaidee Property (phase 2)
      ddproperty.ts        # DDproperty (phase 2)
      hipflat.ts           # Hipflat (phase 2)
      dotproperty.ts       # Dot Property / Proppit (phase 2)
      fazwaz.ts            # FazWaz (phase 2)
      baania.ts            # Baania (phase 2)
      condothai.ts         # CondoThai (phase 2)
      zmyhome.ts           # ZmyHome (phase 2)
      prakard.ts           # Prakard.com (phase 2)
    lib/
      session-store.ts     # Cookie/auth persistence layer
      screenshot.ts        # Screenshot capture utility
      anti-detect.ts       # UA rotation, viewport randomization, timing jitter
      media-resolve.ts     # Download images to local tmp before upload
      job-queue.ts         # In-memory job queue (single-worker, no Redis needed for PoC)
    sessions/              # Gitignored — persistent browser profiles
      livinginsider/
        cookies.json
        localStorage.json
      renthub/
        cookies.json
        localStorage.json
```

### 2.2 Process Model

```
Next.js (port 3002)
  │
  │  POST http://localhost:3100/api/post
  │  (JSON payload — see §3)
  │
  ▼
ghost-operator (port 3100)
  │
  ├─► Resolves images to local files
  ├─► Loads persisted session (cookies + localStorage)
  ├─► Launches Playwright Chromium (headless, persistent context)
  ├─► Executes engine flow (login → navigate → fill → upload → submit → capture)
  ├─► Takes success/failure screenshot
  ├─► Saves updated session
  │
  │  POST http://localhost:3002/api/ghost-operator/callback
  │  (JSON result — see §5)
  │
  ▼
Next.js Dashboard
  └─► Updates CampaignPublication.externalUrl
  └─► Updates CampaignPublication.publicationStatus
  └─► Stores screenshot path + logs
```

### 2.3 Session Persistence Strategy

Each platform gets an isolated Playwright `BrowserContext` with its own storage state:

```
sessions/<platform>/cookies.json      ← Playwright storageState.cookies
sessions/<platform>/localStorage.json ← Playwright storageState.origins
```

**Anti-detection measures:**
- **Persistent context** (not incognito): each platform sees a returning "user" with stable cookies, localStorage, and fingerprint.
- **User-Agent rotation**: pool of 10+ realistic Chrome UAs, rotated per session init but stable within a single posting job.
- **Viewport randomization**: common laptop resolutions (1366x768, 1440x900, 1536x864, 1920x1080), randomized once per platform and stored.
- **Timing jitter**: random 800-2500ms delays between actions (typing, clicking, scrolling). `humanType()` helper types character-by-character with variable delay.
- **Session warming**: on first launch or when cookies expire, the engine navigates to the homepage, scrolls, waits 3-5s before navigating to the login page. This prevents the "instant login from cold start" pattern that triggers CAPTCHAs.
- **Re-auth cadence**: if a posting job fails with a 401/session-expired, the engine flags `actionRequired: "REAUTH"` and pauses. The operator re-authenticates manually (or via a 1-time guided flow), and the updated cookies are saved.

### 2.4 Why Not Docker-in-Docker / n8n Worker

- **n8n is an orchestration tool, not a browser runtime.** Using n8n's HTTP Request node to call the ghost-operator service keeps concerns separated.
- **No Docker-in-Docker needed.** The ghost-operator runs as a sibling process on the host (or in a sidecar container with Chromium installed). It does NOT need to spawn containers itself.
- **Single worker is fine for PoC.** One listing at a time per platform. Job queue is in-memory. If scaling becomes needed later, swap to BullMQ + Redis.

### 2.5 Deployment (WSL2 / Dev)

```bash
# Install Chromium for Playwright
cd ghost-operator && npx playwright install chromium

# Dev mode
cd ghost-operator && npm run dev    # port 3100, tsx watch

# Production
cd ghost-operator && npm run build && npm start
```

No Docker Compose addition needed for PoC. Just a second `npm run dev` terminal.

---

## 3. Data Contract: Webhook Payload (Next.js → Ghost Operator)

### POST /api/post

```typescript
type GhostOperatorRequest = {
  // Job identification
  jobId: string;                    // UUID — generated by Next.js
  callbackUrl: string;              // e.g. http://localhost:3002/api/ghost-operator/callback
  campaignId: string;
  publicationId: string;

  // Target
  platform: PlatformCode;           // "livinginsider" | "renthub" | "ddproperty" | ...

  // Copy — AI-generated listing text
  copy: {
    thaiHeadline: string;
    thaiBody: string;
    englishHeadline: string;
    englishBody: string;
    portalNeutral: string;          // Platform-agnostic Thai variant
    facebookShort: string;
    lineShort: string;
    headlineVariants: string[];
    hashtags: string[];
    callToAction: string;
  };

  // Structured property specs — form field mapping
  property: {
    propertyName: string;
    propertyType: string;           // CONDO | HOUSE | TOWNHOUSE | LAND | COMMERCIAL_BUILDING | ...
    subdistrict: string | null;     // แขวง/ตำบล
    district: string | null;        // เขต/อำเภอ
    province: string | null;        // จังหวัด
    usableAreaSqm: number | null;
    landAreaSqm: number | null;
    bedroomCount: number | null;
    bathroomCount: number | null;
    parkingCount: number | null;
    furnishingStatus: string | null; // FULLY_FURNISHED | PARTIALLY_FURNISHED | UNFURNISHED
    floor: number | null;           // Unit floor number (for condos)
    totalFloors: number | null;     // Building total floors
  };

  unit: {
    unitCode: string;
    unitName: string | null;
    unitType: string;
    areaSqm: number | null;
    marketRentAmount: number | null;
    securityDepositAmount: number | null;
    availableFrom: string | null;   // ISO date
    publicSummary: string | null;
  };

  // Pricing
  pricing: {
    rentAmount: number | null;      // Monthly rent in THB
    depositAmount: number | null;   // Security deposit in THB
    rentFrequency: 'monthly';       // Always monthly for Thai residential
  };

  // Contact
  contact: {
    method: string | null;          // "LINE" | "phone" | "Facebook"
    value: string | null;           // "@lineid" | "08x-xxx-xxxx" | "page link"
  };

  // Location
  location: {
    summary: string | null;         // "อโศก, วัฒนา, ใกล้ BTS อโศก"
    mapUrl: string | null;          // Google Maps link
    nearbyTransit: string[];        // ["BTS อโศก", "MRT สุขุมวิท"]
    nearbyLandmarks: string[];      // ["Terminal 21", "เซ็นทรัล เอ็มบาสซี"]
  };

  // Media
  images: Array<{
    url: string;                    // Authenticated or public URL
    alt: string;                    // Description for alt text / order hint
    order: number;                  // 0 = hero image
  }>;

  // Campaign metadata
  campaign: {
    status: string;
    toneProfile: string;
    operatorNotes: string | null;
  };
};
```

### Platform-Specific Field Mapping (Internal to Ghost Operator)

Each engine (`livinginsider.ts`, `renthub.ts`, etc.) contains a `FIELD_MAP` that maps the generic `GhostOperatorRequest` fields to the platform's specific form selectors. Example:

```typescript
// livinginsider.ts
const FIELD_MAP = {
  title:         { selector: '#post-title',       source: 'copy.thaiHeadline' },
  description:   { selector: '#post-description', source: 'copy.portalNeutral' },
  price:         { selector: '#price-input',      source: 'pricing.rentAmount', format: 'number' },
  propertyType:  { selector: '#property-type',    source: 'property.propertyType', format: 'livinginsider-type' },
  district:      { selector: '#district-select',  source: 'property.district',   format: 'livinginsider-district' },
  province:      { selector: '#province-select',  source: 'property.province',   format: 'livinginsider-province' },
  area:          { selector: '#area-input',       source: 'property.usableAreaSqm', format: 'number' },
  bedrooms:      { selector: '#bedroom-input',    source: 'property.bedroomCount', format: 'number' },
  bathrooms:     { selector: '#bathroom-input',   source: 'property.bathroomCount', format: 'number' },
  contactName:   { selector: '#contact-name',     source: 'contact.method' },
  contactValue:  { selector: '#contact-value',    source: 'contact.value' },
  // ...
};
```

These selectors are **scraped and maintained per platform**. They will break when platforms update their UI. The engine must include a `validateSelectors()` pre-check that loads the form page and confirms selectors exist before attempting to fill them.

---

## 4. Logic Flow: LivingInsider & RentHub PoC

### 4.1 Shared Base Flow (`base-engine.ts`)

```
1. RECEIVE JOB
   ├─ Parse GhostOperatorRequest
   ├─ Set job status: QUEUED
   └─ Emit log: "Job {jobId} received for {platform}"

2. RESOLVE MEDIA
   ├─ Download each image URL to /tmp/ghost-operator/{jobId}/images/
   ├─ Validate: non-zero file size, image MIME type
   └─ Fail early if < 1 valid image

3. LOAD SESSION
   ├─ Read sessions/{platform}/cookies.json + localStorage.json
   ├─ If missing/empty → set job status: ACTION_REQUIRED, reason: "REAUTH"
   └─ Return (operator must authenticate first)

4. LAUNCH BROWSER
   ├─ Create Playwright persistent context from saved storage state
   ├─ Set randomized UA + viewport (from stored profile or new)
   ├─ Navigate to platform homepage (warm-up)
   ├─ Wait 2-4s (jitter)
   └─ Check for session validity (look for login/avatar element)

5. VALIDATE SESSION
   ├─ If login element found → session valid, proceed
   └─ If not → set job status: ACTION_REQUIRED, reason: "REAUTH"
       ├─ Take screenshot of current page
       └─ Return with screenshot path

6. EXECUTE PLATFORM ENGINE
   ├─ Call engine.run(request, context, jobLogger)
   └─ Returns: { success, externalUrl, screenshot, error? }

7. CAPTURE RESULT
   ├─ Take final screenshot (full page)
   ├─ Extract live listing URL from page (or from redirect)
   ├─ Save updated session state (cookies may have changed)
   └─ Cleanup /tmp/ghost-operator/{jobId}/

8. REPORT CALLBACK
   ├─ POST to callbackUrl with GhostOperatorResult (see §5)
   └─ Set job status: COMPLETED / FAILED / ACTION_REQUIRED
```

### 4.2 LivingInsider Engine (`livinginsider.ts`)

**Platform:** https://www.livinginsider.com/  
**Login:** Email + password (form-based, not OAuth)

```
STEP 1: NAVIGATE TO LOGIN
  ├─ page.goto("https://www.livinginsider.com/login")
  ├─ Wait for #email or #username field
  └─ If already logged in (redirected to dashboard) → skip to STEP 4

STEP 2: FILL LOGIN FORM
  ├─ humanType("#email", credentials.email)
  ├─ humanType("#password", credentials.password)
  ├─ Wait 800-1500ms
  └─ click("#login-btn" or button[type="submit"])

STEP 3: VERIFY LOGIN
  ├─ Wait for navigation or dashboard element
  ├─ If CAPTCHA detected → ACTION_REQUIRED("CAPTCHA")
  ├─ If error message → FAILED("Login failed: {error}")
  └─ Save session state

STEP 4: NAVIGATE TO POST LISTING
  ├─ page.goto("https://www.livinginsider.com/post")
  ├─ Or: click nav element "ลงประกาศ" / "Post Listing"
  └─ Wait for form to load

STEP 5: SELECT PROPERTY TYPE
  ├─ Click the matching property type radio/selector
  ├─ Options: คอนโด / บ้าน / ทาวน์เฮ้าส์ / ที่ดิน / สำนักงาน
  └─ Map from: property.propertyType → LivingInsider category code

STEP 6: SELECT LISTING TYPE
  ├─ Click "ให้เช่า" (For Rent)
  └─ Wait for form fields to update (may be conditional)

STEP 7: FILL TEXT FIELDS
  ├─ humanType(titleSelector, copy.thaiHeadline)
  ├─ humanType(descriptionSelector, copy.portalNeutral)
  ├─ fill(priceSelector, pricing.rentAmount.toString())
  ├─ fill(areaSelector, property.usableAreaSqm?.toString())
  ├─ fill(bedroomSelector, property.bedroomCount?.toString())
  ├─ fill(bathroomSelector, property.bathroomCount?.toString())
  ├─ Select district from dropdown (search/filter for property.district)
  ├─ Select province from dropdown (property.province)
  └─ Wait 500-1000ms between each field

STEP 8: FILL CONTACT
  ├─ humanType(contactSelector, contact.value)
  └─ If LINE → prefix with "LINE: "

STEP 9: UPLOAD IMAGES
  ├─ Locate file input(s): input[type="file"]
  ├─ setInputFiles(heroImage) — first image as cover
  ├─ If multi-upload supported → setInputFiles(remainingImages)
  ├─ If single-upload → loop: click add button, setInputFiles(nextImage), wait for upload indicator
  └─ Wait for all thumbnails to appear (max 30s timeout)

STEP 10: SUBMIT
  ├─ Scroll to submit button
  ├─ Wait 1000-2000ms (human-like pause before submit)
  ├─ click(submitButtonSelector)
  └─ Wait for navigation or success message

STEP 11: CAPTURE RESULT
  ├─ If success message or redirect to listing page:
  │   ├─ Extract listing URL from page URL or success message
  │   ├─ Take full-page screenshot
  │   └─ Return { success: true, externalUrl, screenshot }
  ├─ If error:
  │   ├─ Take screenshot
  │   ├─ Parse error message
  │   └─ Return { success: false, error, screenshot }
  └─ If CAPTCHA:
      ├─ Take screenshot
      └─ Return { success: false, actionRequired: "CAPTCHA", screenshot }
```

### 4.3 RentHub Engine (`renthub.ts`)

**Platform:** https://renthub.in.th/  
**Login:** Email + password (or Google OAuth — prefer email for automation)

```
STEP 1: NAVIGATE TO LOGIN
  ├─ page.goto("https://renthub.in.th/login")
  └─ Wait for login form

STEP 2: FILL LOGIN FORM
  ├─ humanType("#email", credentials.email)
  ├─ humanType("#password", credentials.password)
  ├─ click("button[type='submit']")
  └─ Wait for redirect to dashboard

STEP 3: VERIFY LOGIN
  ├─ Check for user avatar or dashboard element
  ├─ If Google OAuth wall → ACTION_REQUIRED("REAUTH_OAUTH")
  └─ Save session state

STEP 4: NAVIGATE TO CREATE LISTING
  ├─ page.goto("https://renthub.in.th/listings/create")
  └─ Wait for form

STEP 5: SELECT CATEGORY
  ├─ Click property type category (คอนโด / บ้าน / อพาร์ตเมนต์)
  └─ Map from property.propertyType → RentHub category

STEP 6: SELECT TRANSACTION TYPE
  ├─ Click "เช่า" (Rent)
  └─ Wait for rent-specific fields to appear

STEP 7: FILL LISTING DETAILS
  ├─ humanType(titleSelector, copy.thaiHeadline)
  ├─ humanType(descriptionSelector, copy.portalNeutral)
  ├─ fill(priceSelector, pricing.rentAmount)
  ├─ fill(depositSelector, pricing.depositAmount)
  ├─ fill(areaSelector, property.usableAreaSqm)
  ├─ fill(bedroomSelector, property.bedroomCount)
  ├─ fill(bathroomSelector, property.bathroomCount)
  ├─ fill(floorSelector, property.floor)
  ├─ Select district/province from dropdowns
  └─ Fill furnishing status dropdown

STEP 8: FILL CONTACT
  ├─ humanType(contactNameSelector, "Owner")
  ├─ humanType(phoneSelector, contact.value)  // RentHub prefers phone
  └─ If LINE ID provided → fill LINE field

STEP 9: UPLOAD IMAGES
  ├─ Locate file input or drag-drop zone
  ├─ setInputFiles(allImages) — RentHub typically supports batch upload
  └─ Wait for upload progress bars to complete

STEP 10: SUBMIT
  ├─ click(submitButton)
  ├─ Wait for success page or listing preview
  └─ Extract listing URL

STEP 11: CAPTURE RESULT
  ├─ Same pattern as LivingInsider STEP 11
  └─ Return GhostOperatorResult
```

### 4.4 Anti-Detection: `humanType()` Implementation

```typescript
async function humanType(page: Page, selector: string, text: string) {
  const element = await page.waitForSelector(selector);
  await element.click();
  await delay(300 + Math.random() * 400);  // Pause before typing

  for (const char of text) {
    await page.keyboard.type(char, { delay: 50 + Math.random() * 100 });
    // Random chance of micro-pause (simulates thinking)
    if (Math.random() < 0.05) {
      await delay(500 + Math.random() * 1000);
    }
  }
}

function delay(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms));
}
```

---

## 5. Reporting & Feedback: Callback Payload

### POST /api/ghost-operator/callback (Ghost Operator → Next.js)

```typescript
type GhostOperatorResult = {
  jobId: string;
  campaignId: string;
  publicationId: string;
  platform: PlatformCode;

  status: 'SUCCESS' | 'FAILED' | 'ACTION_REQUIRED' | 'TIMEOUT';

  // On success
  externalUrl?: string;              // Live listing URL on the portal
  postedAt?: string;                 // ISO timestamp

  // On failure
  errorCode?: string;                // "LOGIN_FAILED" | "FORM_ERROR" | "CAPTCHA" | "SESSION_EXPIRED" | "SELECTOR_BROKEN" | "UPLOAD_FAILED" | "UNKNOWN"
  errorMessage?: string;             // Human-readable error detail
  failedStep?: string;               // Which step failed (e.g., "STEP_9_UPLOAD_IMAGES")

  // On action required
  actionRequired?: 'REAUTH' | 'CAPTCHA' | 'MANUAL_REVIEW' | 'SELECTOR_UPDATE';
  actionDetail?: string;             // "Session cookies expired, re-authenticate"

  // Always present
  screenshotPath?: string;           // Local path to screenshot PNG
  durationMs: number;                // Total job execution time
  logs: Array<{
    timestamp: string;
    level: 'info' | 'warn' | 'error';
    message: string;
  }>;
};
```

### Dashboard Integration (Next.js Side)

New API route: `app/api/ghost-operator/callback/route.ts`

```typescript
// Pseudocode for the callback handler
export async function POST(request: Request) {
  const result: GhostOperatorResult = await request.json();

  // 1. Update CampaignPublication
  await prisma.campaignPublication.update({
    where: { id: result.publicationId },
    data: {
      publicationStatus: result.status === 'SUCCESS' ? 'POSTED' : 'DRAFT',
      externalUrl: result.externalUrl ?? null,
      postedAt: result.postedAt ? new Date(result.postedAt) : null,
      lastError: result.errorMessage ?? null,
      operatorNotes: [
        existing.operatorNotes,
        `[Ghost Operator] ${result.status}`,
        result.errorMessage,
        result.actionRequired ? `Action: ${result.actionRequired} — ${result.actionDetail}` : null,
      ].filter(Boolean).join('\n'),
    },
  });

  // 2. Store job log (new table — see §6)
  await prisma.ghostOperatorJob.create({
    data: {
      id: result.jobId,
      campaignId: result.campaignId,
      publicationId: result.publicationId,
      platform: result.platform,
      status: result.status,
      externalUrl: result.externalUrl,
      errorCode: result.errorCode,
      errorMessage: result.errorMessage,
      screenshotPath: result.screenshotPath,
      durationMs: result.durationMs,
      logs: JSON.stringify(result.logs),
    },
  });

  // 3. Revalidate campaign page
  revalidatePath(`/campaigns/${result.campaignId}`);

  return Response.json({ received: true });
}
```

### Dashboard UI Changes

On the Campaign Detail page (`/campaigns/[campaignId]`), within each publication card:

1. **New button:** "Auto-post" (next to the existing "Save channel workflow" button)
   - Only shown when `publicationStatus === 'DRAFT'` and platform is in the supported list
   - Calls a server action that constructs the `GhostOperatorRequest` and POSTs to `localhost:3100/api/post`

2. **Status indicator:** Shows job progress inline
   - QUEUED → spinning indicator
   - RUNNING → progress text (current step)
   - SUCCESS → green badge + live URL link
   - FAILED → red badge + error message + "View screenshot" button
   - ACTION_REQUIRED → amber badge + "Re-authenticate" or "Solve CAPTCHA" button

3. **Screenshot viewer:** Modal or collapsible section showing the captured screenshot when available

4. **Job history:** Expandable log section showing timestamped step-by-step logs from the ghost operator

---

## 6. Schema Additions (Prisma)

```prisma
model GhostOperatorJob {
  id               String              @id @default(uuid())
  campaignId       String
  campaign         RentFinderCampaign  @relation(fields: [campaignId], references: [id], onDelete: Cascade)
  publicationId    String
  publication      CampaignPublication @relation(fields: [publicationId], references: [id], onDelete: Cascade)
  platform         String              // livinginsider, renthub, ddproperty, etc.
  status           GhostJobStatus      @default(QUEUED)
  externalUrl      String?
  errorCode        String?
  errorMessage     String?
  screenshotPath   String?
  actionRequired   String?             // REAUTH, CAPTCHA, MANUAL_REVIEW, SELECTOR_UPDATE
  actionDetail     String?
  durationMs       Int?
  logs             String?             // JSON array of log entries
  createdAt        DateTime            @default(now())
  updatedAt        DateTime            @updatedAt

  @@index([campaignId])
  @@index([publicationId])
  @@index([status])
}

enum GhostJobStatus {
  QUEUED
  RUNNING
  SUCCESS
  FAILED
  ACTION_REQUIRED
  TIMEOUT
}
```

---

## 7. Platform Priority & Expansion Roadmap

| Phase | Platform | Login Type | Automation Level | Est. Effort |
|-------|----------|-----------|-----------------|-------------|
| **PoC** | LivingInsider | Email + Password | Full auto | 2-3 days |
| **PoC** | RentHub | Email + Password | Full auto | 2-3 days |
| Phase 2 | DDproperty | Email + Password | Full auto | 2 days |
| Phase 2 | Kaidee Property | Email + Phone OTP | Semi-auto (OTP pause) | 3 days |
| Phase 2 | Dot Property / Proppit | Email + Password | Full auto | 2 days |
| Phase 3 | Hipflat | Agent portal (approval needed) | Semi-auto | 3 days |
| Phase 3 | FazWaz | Agent portal | Semi-auto | 3 days |
| Phase 3 | Baania | Agent portal | Semi-auto | 3 days |
| Phase 4 | CondoThai | Email + Password | Full auto | 2 days |
| Phase 4 | ZmyHome | Email + Password | Full auto | 2 days |
| Phase 4 | Prakard.com | Forum post (BBCode) | Template-assisted | 2 days |

**Semi-auto** = the engine pauses for human input (OTP, CAPTCHA, approval click) and resumes.

---

## 8. Credential Storage

Platform credentials stored in environment variables on the ghost-operator service:

```env
# ghost-operator/.env
LIVINGINSIDER_EMAIL=operator@example.com
LIVINGINSIDER_PASSWORD=encrypted_password_here
RENTHUB_EMAIL=operator@example.com
RENTHUB_PASSWORD=encrypted_password_here
# ... per platform
```

For PoC, plain env vars are acceptable. For production:
- Encrypt at rest with a master key
- Store in the shared `.env` or a secrets manager
- Never log credentials

---

## 9. Risk Register

| Risk | Impact | Mitigation |
|------|--------|-----------|
| Platform changes HTML/selector | Engine breaks | `validateSelectors()` pre-check + `SELECTOR_UPDATE` action required callback |
| CAPTCHA on login/post | Job blocks | Screenshot + ACTION_REQUIRED callback → operator solves manually, cookies re-saved |
| Rate limiting / IP ban | Cannot post | Random delays, persistent sessions, single-worker sequential posting |
| Session expiry mid-job | Partial failure | Check auth state before each major step; re-auth flag |
| Image upload timeout | Job fails | 30s timeout per image, configurable; retry once before failing |
| Portal requires phone OTP | Cannot fully automate | ACTION_REQUIRED("OTP") with instructions; operator enters OTP, engine resumes |
| Wrong data posted (hallucinated) | Listing error | Pre-fill validation step that shows a diff of what will be entered before submitting |
| Ghost operator process crashes | Orphaned job | Next.js polls GET /api/status/:jobId with 60s timeout; marks TIMEOUT if no response |

---

## 10. Implementation Order (Vertical Slices)

### Slice 1: Infrastructure + LivingInsider PoC
1. Scaffold `ghost-operator/` service with Express + Playwright
2. Implement `base-engine.ts` (session load, browser launch, screenshot, callback)
3. Implement `livinginsider.ts` engine (scrape selectors, build field map, implement flow)
4. Add `GhostOperatorJob` model to Prisma schema + migration
5. Add `POST /api/ghost-operator/callback` route to Next.js
6. Add "Auto-post" button to campaign detail publication cards
7. Browser-test: trigger auto-post from dashboard, verify LivingInsider receives and processes

### Slice 2: RentHub + Dashboard UI
1. Implement `renthub.ts` engine
2. Add job status polling + inline progress UI on campaign page
3. Add screenshot viewer modal
4. Add job history expandable log section
5. Browser-test both platforms end-to-end

### Slice 3: Error Handling + Operator Recovery Flow
1. Implement REAUTH flow (manual login in browser → save cookies → retry)
2. Implement CAPTCHA pause flow (screenshot → operator solves → resume)
3. Add retry logic (max 2 retries with exponential backoff)
4. Add job timeout handling (Next.js polls status, marks TIMEOUT)

### Slice 4: Remaining Platforms (Phase 2+)
1. Add engines per the roadmap in §7
2. Update `ORGANIC_POSTING_CHANNELS` `automationLevel` from `browser_assisted` to `internal_automated` as each platform is onboarded

---

## 11. Key Files to Create/Modify

### New files
- `ghost-operator/` — entire service (see §2.1 tree)
- `apps/web/src/app/api/ghost-operator/callback/route.ts` — callback handler
- `apps/web/src/lib/ghost-operator-client.ts` — HTTP client to call ghost-operator

### Modified files
- `apps/web/prisma/schema.prisma` — add `GhostOperatorJob` model + `GhostJobStatus` enum
- `apps/web/src/lib/actions.ts` — add `triggerAutoPostAction`, `retryAutoPostAction`
- `apps/web/src/app/campaigns/[campaignId]/page.tsx` — add auto-post button + job status UI
- `apps/web/src/lib/organic-posting.ts` — update `automationLevel` for automated platforms
- `apps/web/src/components/publication-pack-viewer.tsx` — add auto-post trigger option

---

## 12. Success Criteria for PoC

1. Operator clicks "Auto-post" on a LivingInsider publication card in the dashboard
2. Ghost operator receives the payload, logs in (from saved session), fills the form, uploads images, submits
3. Dashboard updates the publication status to POSTED and shows the live external URL
4. If anything fails, the dashboard shows the error + screenshot + actionable next step
5. Same flow works for RentHub

---

*End of architecture plan. Ready for implementation on approval.*
