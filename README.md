# Asset and Property Management Platform

แพลตฟอร์มจัดการทรัพย์สิน / อสังหาริมทรัพย์ สำหรับติดตามทรัพย์สิน, สัญญาเช่า, การรับชำระ, สถานะการครอบครอง, และระบบ Rent Finder อัตโนมัติเมื่อทรัพย์ว่าง

## Current phase

Phase 0: architecture, domain model, database design, and delegation payload setup.

## Core product domains

1. Asset Registry
   - Track owned lands, buildings, projects, and rentable units
   - Keep legal, financial, and operational metadata per asset

2. Lease Management
   - Maintain tenant records
   - Manage lease lifecycle from draft to renewal/termination
   - Generate rent schedules, deposit tracking, and payment collection status

3. Occupancy Control
   - Know which asset/unit is occupied, reserved, vacant, or under maintenance
   - Preserve occupancy history and vacancy reasons

4. Rent Finder Automation
   - Trigger when a unit/property becomes vacant
   - Generate marketing copy and listing payloads
   - Push publishing tasks to social or rental-platform workflows
   - Track campaign status and lead intake

## Recommended architecture

- apps/web: operator dashboard and leasing workspace
- apps/api: business API and orchestration endpoints
- apps/worker: asynchronous jobs, automation, notifications, publishing
- db: migrations and seed data
- packages/domain: shared domain types, validation, enums, event contracts
- packages/ui: shared UI components and bilingual labels
- docs/architecture: platform design, schema, workflow docs
- docs/delegation: SML Gateway payloads for offloaded sub-agent work

## Initial repo layout

```text
asset-property-management-platform/
├── .hermes/plans/
├── apps/
│   ├── api/
│   ├── web/
│   └── worker/
├── db/
│   ├── migrations/
│   └── seeds/
├── docs/
│   ├── architecture/
│   └── delegation/
├── packages/
│   ├── domain/
│   └── ui/
└── README.md
```

## Initial deliverables already prepared

- `docs/architecture/system-overview.md`
- `docs/architecture/database-schema.md`
- `docs/architecture/rent-finder-workflow.md`
- `.hermes/plans/2026-04-22_173332-initial-platform-architecture.md`
- `docs/delegation/glm5turbo-generate-postgres-schema.json`
- `docs/delegation/glm5turbo-rent-finder-copy-template.json`
- `docs/delegation/sml-auto-0001-core-leasing.json`
- `docs/delegation/sml-auto-0002-finance.json`
- `docs/delegation/sml-auto-0003-automation.json`
- `docs/delegation/sml-thai-rent-finder-copy-template.json`
- `db/migrations/0001_core_leasing.sql`
- `db/migrations/0002_finance.sql`
- `db/migrations/0003_automation.sql`
- `db/seeds/001_listing_channels.sql`

## Immediate next build sequence

1. Generate typed domain models and API contracts from the new SQL baseline
2. Build CRUD for assets, units, tenants, and leases
3. Add payment schedule generation and collections dashboard
4. Wire vacancy events to Rent Finder automation
5. Add listing approval, publishing, and lead-tracking loop
6. Add OCR / vision-assisted document ingestion for leases and property media
