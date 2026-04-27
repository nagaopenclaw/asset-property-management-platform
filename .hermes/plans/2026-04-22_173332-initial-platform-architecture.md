# Asset and Property Management Platform Initial Architecture Plan

> For Hermes: use subagent-driven-development for implementation tasks after this architecture baseline is approved.

Goal: establish the first durable project structure, domain model, database schema direction, and delegation payloads for the asset/property management platform.

Architecture: use a modular monorepo with separate web, API, and worker applications over a shared PostgreSQL data model. Treat vacancy as an event-driven trigger so Rent Finder automation is a first-class workflow rather than an afterthought.

Tech Stack: PostgreSQL, monorepo apps (`web`, `api`, `worker`), shared domain package, shared UI package, object storage, external publishing integrations.

---

## Current context / assumptions

- Project root was created at `/opt/data/workspace/asset-property-management-platform`.
- No existing codebase was present in the new project folder.
- Current scope is architecture and schema definition, not full application implementation.
- The platform must support Thai business terminology in the UI while keeping internal technical naming in English.
- Rent Finder automation must activate when a rentable unit becomes vacant.

## Proposed approach

1. Define the business domain around rentable `units` as the main operational entity.
2. Keep `properties` for master asset data and optional `buildings` for multi-structure sites.
3. Treat `leases` as contract truth, `payment_schedules` and `charges` as billing truth, and `payments` plus `payment_allocations` as cash truth.
4. Add first-class campaign tables for Rent Finder automation instead of burying marketing state inside units.
5. Offload heavy SQL generation and copy-template drafting to `glm-5-turbo` via SML Gateway payloads.

## Step-by-step plan

### Step 1: Architecture baseline
Completed:
- create repo scaffold directories
- create root README
- create system overview doc
- create database schema doc
- create Rent Finder workflow doc

### Step 2: SQL generation handoff
Next:
- send `docs/delegation/glm5turbo-generate-postgres-schema.json`
- receive PostgreSQL DDL in structured JSON
- convert output into `db/migrations/0001_initial_schema.sql`
- review constraints for lease overlap, payment integrity, and campaign idempotency

### Step 3: Domain package foundation
Planned files:
- `packages/domain/src/enums/*`
- `packages/domain/src/types/*`
- `packages/domain/src/events/*`
- `packages/domain/src/validators/*`

Initial focus:
- unit status enums
- lease status enums
- campaign status enums
- bilingual label map for UI rendering

### Step 4: API foundation
Planned areas:
- assets/properties CRUD
- units CRUD and vacancy transitions
- tenants CRUD
- leases create/activate/terminate flows
- payment schedule generation endpoint
- campaign trigger endpoint or event handler

### Step 5: Worker foundation
Planned jobs:
- vacancy detection / dedupe
- rent schedule generation
- overdue reminders
- copy generation handoff
- channel publication handoff

### Step 6: Rent Finder content automation
Next delegation:
- send `docs/delegation/glm5turbo-rent-finder-copy-template.json`
- use returned JSON schema as template for future campaign generation and publishing workflows

## Files likely to change next

- `db/migrations/0001_initial_schema.sql`
- `db/seeds/001_listing_channels.sql`
- `packages/domain/src/enums/*`
- `packages/domain/src/events/unit-events.ts`
- `packages/domain/src/types/*.ts`
- `apps/api/src/modules/assets/*`
- `apps/api/src/modules/leases/*`
- `apps/worker/src/jobs/rent-finder/*`

## Validation

Architecture validation:
- confirm every core business object has a table owner
- confirm vacancy can trigger automation without manual joins or ad hoc logic
- confirm payment records and charges are separate for clean accounting

Future implementation validation:
- schema migration applies cleanly on PostgreSQL
- seed data loads for listing channels
- unit cannot have overlapping active leases
- vacancy event creates at most one open campaign per unit
- payment allocation cannot exceed charge balance or payment amount

## Risks and tradeoffs

1. Whole-property versus unit-level leasing complexity
   - mitigated by allowing `units.unit_type = whole_property`

2. Premature channel-specific modeling
   - mitigated by storing platform payloads in JSON until stable patterns emerge

3. Copy automation hallucination risk
   - mitigated by structured fact payloads and human approval option

4. Financial record mutability risk
   - mitigated by status transitions plus audit logs instead of hard deletes

## Open questions to resolve during implementation

- final application framework choice for `web` and `api`
- whether publishing is fully automated or approval-gated by default
- whether portfolios must support multiple legal entities from day one
- whether utility billing needs metered usage tables in v1
