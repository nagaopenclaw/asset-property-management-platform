# Leads Inbox Implementation Plan

> For Hermes: execute this plan with delegated implementation and post-implementation review.

Goal: add a dedicated operator-facing Leads Inbox page for Thailand Rent Finder workflows so follow-up work is no longer buried inside individual campaign pages.

Architecture: keep Prisma schema unchanged and reuse the existing `CampaignLead` model plus `addCampaignLeadAction` / `updateCampaignLeadAction`. Build a new server-rendered `/leads` page in the App Router that reads from Prisma, supports lightweight query-string filters, and lets operators update lead state inline. Wire navigation and dashboard entry points into the new inbox.

Tech stack: Next.js App Router, Prisma, existing shared components (`SectionCard`, `StatCard`, `StatusBadge`, `FormGrid`, field helpers), existing server actions in `src/lib/actions.ts`.

---

### Task 1: Add the leads inbox route
Objective: create `src/app/leads/page.tsx` as a server page showing inbox stats, status/channel filters, and an actionable lead queue.

Files:
- Create: `src/app/leads/page.tsx`
- Reuse: `src/components/section-card.tsx`, `src/components/stat-card.tsx`, `src/components/status-badge.tsx`, `src/components/form-fields.tsx`
- Read: `src/app/campaigns/[campaignId]/page.tsx`, `src/app/campaigns/page.tsx`, `src/lib/options.ts`, `src/lib/format.ts`

Implementation notes:
- Read `searchParams` for at least `status` and `channel`.
- Support default `all`, a special actionable view, and direct `LeadStatus` values.
- Fetch leads with campaign, unit, property, source channel, and publication/channel context.
- Show high-level stats: total leads, actionable/follow-up, viewings/negotiation, rented, lost.
- Show filter chips for status and source channel.
- Render lead cards ordered by most recent inquiry/update.
- Each card must show property/unit, campaign link, source/publication, inquiry date, status badge, notes, and inline update form using `updateCampaignLeadAction`.
- Provide a “jump back to campaign” link and a “log another lead” link into the campaign page.

Verification:
- Page loads at `/leads`.
- Filters change the visible cards without TypeScript or runtime errors.
- Inline lead updates submit successfully.

### Task 2: Revalidate and wire entry points
Objective: make sure lead mutations refresh the new inbox and add obvious navigation into it.

Files:
- Modify: `src/lib/actions.ts`
- Modify: `src/components/site-nav.tsx`
- Modify: `src/app/page.tsx`

Implementation notes:
- Add `revalidatePath('/leads')` to lead creation/update actions.
- Add `Leads Inbox` to the top nav.
- Add dashboard links from Rent Finder operations / quick actions into `/leads`, especially an actionable follow-up view.

Verification:
- Creating or updating a lead refreshes `/leads`.
- Nav shows the new page.
- Dashboard offers direct entry into lead operations.

### Task 3: Validate and polish
Objective: preserve current app quality and verify the new route in-browser.

Files:
- Inspect resulting modified files only.

Verification commands:
- `npm run lint`
- `npm run build`
- Open `/leads` and confirm stats, filters, cards, and update controls render without console errors.
