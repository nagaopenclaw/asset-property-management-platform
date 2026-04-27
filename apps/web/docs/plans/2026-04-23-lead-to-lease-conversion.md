# Lead to Lease Conversion Implementation Plan

> For Hermes: use subagent-driven-development to implement this plan task-by-task.

Goal: close the operator loop from inquiry to signed lease by letting leads open a prefilled lease form and automatically convert to a rented lead when the lease is created.

Architecture: reuse the existing unit lease creation flow rather than building a separate conversion subsystem. Pass a lead context into the unit page through query params, prefill the tenant/lease form from the selected lead, and let `createLeaseAction` finalize both the lease record and lead conversion state in one submission.

Tech Stack: Next.js 16 App Router, Prisma, existing server actions in `src/lib/actions.ts`, existing unit and lead pages, shared form components.

---

### Task 1: Add lease conversion handling to lease creation

Objective: when the unit lease form is submitted with a linked lead, create the lease and mark that lead as converted.

Files:
- Modify: `src/lib/actions.ts`

Implementation notes:
- Extend `createLeaseAction` to read optional `leadId` from `formData`.
- Validate that the lead belongs to the same unit.
- After lease creation, update the lead to:
  - `status = RENTED`
  - `outcome = Converted to lease <leaseCode>`
  - append/retain notes appropriately
- If the lead has a publication, mark it `CLOSED`.
- Call `syncCampaignProgress` for that lead’s campaign.
- Revalidate `/leads`, `/campaigns`, and `/campaigns/[campaignId]` in addition to the existing unit/property paths.

### Task 2: Add prefilled lead conversion mode on the unit page

Objective: let the operator open a unit page with a selected lead and create a lease without retyping the lead data.

Files:
- Modify: `src/app/units/[unitId]/page.tsx`
- Reuse: `src/lib/format.ts`

Implementation notes:
- Accept `searchParams` with `leadId`.
- Load the linked `CampaignLead` for the current unit when present.
- Show a conversion banner with lead identity, source, and campaign link.
- Add a hidden `leadId` input to the lease form when in conversion mode.
- Prefill useful fields such as tenant name and contextual notes.
- Add a `tenantNotes` field to preserve non-phone/email contact details like LINE IDs and source notes.
- Add `id="create-lease-section"` to the section to support deep links.

### Task 3: Expose conversion CTA from lead workflows

Objective: make lease conversion reachable from the places operators already manage leads.

Files:
- Modify: `src/app/leads/page.tsx`
- Modify: `src/app/campaigns/[campaignId]/page.tsx`

Implementation notes:
- Add a `Create lease` CTA for leads that are not already `RENTED` or `LOST`.
- Link to `/units/[unitId]?leadId=<leadId>#create-lease-section`.
- Keep existing update/log lead actions intact.

### Task 4: Verify the conversion loop

Objective: confirm a lead can flow into a lease and campaign state updates accordingly.

Verification commands:
- `npm run lint`
- `npm run build`
- Browser verification:
  - open `/leads`
  - use `Create lease` on a non-converted lead
  - confirm unit page shows conversion banner and prefilled form
  - submit lease form
  - confirm lead becomes `RENTED` and campaign/publication status updates
