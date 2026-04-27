# Website Listing Lead Capture Implementation Plan

> For Hermes: use subagent-driven-development to implement this plan task-by-task.

Goal: turn the internal website listing into a real first-party lead capture page so organic traffic from shared links can be recorded directly into the Rent Finder lead pipeline.

Architecture: keep the existing schema and reuse `CampaignLead` plus campaign/publication relationships. Add a dedicated website-listing capture server action that resolves the internal-site publication server-side, writes a lead, updates campaign/publication progress, then redirects back to the listing detail page with a submission signal. Extend the listing detail and listings index pages to surface inquiry stats and the new form.

Tech Stack: Next.js 16 App Router, Prisma, existing UI components, existing formatting helpers, existing `internal-listings.ts` helper.

---

### Task 1: Add a website-listing capture action

**Objective:** Create a dedicated mutation for first-party listing inquiries so website-origin leads are linked to the correct channel/publication automatically.

**Files:**
- Modify: `src/lib/actions.ts`
- Reuse: `src/lib/internal-listings.ts`

**Implementation notes:**
- Add `captureWebsiteListingLeadAction(campaignId: string, formData: FormData)`.
- Fetch the campaign and, if present, the `website_listing` publication/channel.
- Create a `CampaignLead` with:
  - `campaignId`
  - `unitId`
  - `publicationId` = website listing publication if available
  - `sourceChannelId` = website listing channel if available
  - `status` default `NEW`
  - `contactName`, `contactMethod`, `contactValue`, `notes`, `inquiryDate`
- If a website publication exists, update it to `LEAD_RECEIVED` and stamp `leadReceivedAt` if empty.
- Call `syncCampaignProgress(campaignId)`.
- Revalidate: `/`, `/campaigns`, `/campaigns/[campaignId]`, `/leads`, `/listings`, `/listings/[campaignId]`.
- Redirect back to `/listings/[campaignId]?submitted=1`.

### Task 2: Upgrade the website listing detail page

**Objective:** Make the listing page usable as a lead capture landing page and surface first-party inquiry metrics.

**Files:**
- Modify: `src/app/listings/[campaignId]/page.tsx`
- Reuse: `src/components/section-card.tsx`, `src/components/submit-button.tsx`, `src/components/form-fields.tsx`, `src/lib/format.ts`

**Implementation notes:**
- Accept `searchParams` with `submitted`.
- Include campaign `leads` in the Prisma query, and include publication/channel context if useful.
- Resolve the website listing publication and count website-sourced leads.
- Add a success banner when `submitted=1`.
- Add operator/public metrics such as total inquiries, website inquiries, last inquiry time, channels prepared.
- Add a prominent inquiry form section with at minimum:
  - contact name (required)
  - preferred contact method
  - contact detail/value
  - optional move-in timing / message notes
- Bind the form to the new website-listing action.
- Keep the page bilingual and aligned with the Thailand rental operator context.

### Task 3: Improve the listings index for triage

**Objective:** Let operators see which internal listings are actually receiving inquiries.

**Files:**
- Modify: `src/app/listings/page.tsx`

**Implementation notes:**
- Include `leads` in the listing index query.
- Show total leads or website inquiries per campaign card.
- Surface latest inquiry timestamp if available.
- Preserve the current lightweight card layout.

### Task 4: Verify the full loop

**Objective:** Confirm the new website listing inquiry flow works end-to-end.

**Verification commands:**
- `npm run lint`
- `npm run build`
- Browser verification:
  - open `/listings/[campaignId]`
  - submit the inquiry form
  - confirm success banner or refreshed listing stats
  - confirm the lead appears in `/leads`
  - confirm no console errors
