# System Overview

## Goal

Build a bilingual asset and property management platform that can:
- register owned assets and rentable inventory
- manage tenants and lease contracts (สัญญาเช่า)
- track rent schedules, invoices, and payments
- monitor occupancy and vacancy status
- automatically launch Rent Finder workflows when a property/unit becomes vacant

## Design principles

1. English technical identifiers, Thai-facing labels
   - Database columns, API contracts, and internal enums stay in English snake_case
   - UI labels and templates can map to Thai business language such as ทรัพย์สิน, สัญญา, ผู้เช่า, ค่างวด, สถานะว่าง

2. Asset hierarchy first
   - A platform must support both whole-property leasing and unit-level leasing
   - Model portfolio -> property -> building -> unit as optional hierarchy, with leases attached to the actual rentable entity

3. Lease lifecycle is the system core
   - Asset records are the master data
   - Lease records are the operational heartbeat
   - Occupancy, payment schedules, and Rent Finder automation all derive from lease and unit state

4. Event-driven automation around vacancy
   - Vacancy should not just be a status flag
   - It should emit a domain event that can trigger copy generation, listing creation, media preparation, and publication workflows

5. Auditability
   - Keep status history, document links, campaign runs, and payment events for each operational object

## Recommended logical architecture

### 1. apps/web
Primary operator UI for:
- asset registry
- tenant and lease workspace
- collections dashboard
- vacancy board
- Rent Finder campaign review and performance tracking

### 2. apps/api
Main business API for:
- CRUD and search
- validation and policy enforcement
- lease state transitions
- payment schedule generation
- event emission
- external integration endpoints

### 3. apps/worker
Asynchronous worker for:
- rent schedule generation
- reminder and overdue jobs
- vacancy-triggered automation
- marketing copy generation handoff
- social/rental-platform publishing queues
- webhook/event processing

### 4. PostgreSQL database
Single source of truth for:
- assets
- units
- tenants
- leases
- schedules
- payments
- campaigns
- audit logs

### 5. Object storage
Store:
- lease scans
- title deeds
- property photos
- floor plans
- generated marketing images or videos

### 6. Integration layer
Handles:
- social media publishing
- rental platform posting
- OCR/vision extraction for lease documents and photos
- notification channels

## Core bounded contexts

### A. Asset Registry
Tracks owned inventory, classification, location, valuation, and operational readiness.

### B. Leasing Operations
Handles tenant profiles, lease negotiation, contract metadata, deposits, renewal, termination, and compliance.

### C. Billing and Collections
Produces due schedules, charges, invoices, receipts, payment application, arrears, and aging summaries.

### D. Occupancy and Availability
Determines whether a rentable unit is vacant, occupied, reserved, or unavailable.

### E. Rent Finder Automation
Transforms a vacancy event into:
1. campaign creation
2. copy generation
3. photo/media selection
4. platform-specific post formatting
5. publishing actions
6. lead capture and conversion tracking

## Key event flow

### Vacancy-triggered automation
1. Lease ends, terminates, or a unit is manually set to vacant
2. API validates there is no overlapping active/future lease
3. System writes occupancy history change
4. System emits `unit.vacant_detected`
5. Worker creates a `rent_finder_campaign`
6. Copy/media generation tasks are dispatched
7. Publishing tasks are created per configured channel
8. Performance and inbound leads are attached back to the campaign and unit

## Initial role model

- Portfolio owner/admin
- Asset manager
- Leasing officer
- Finance/collections officer
- Marketing automation operator
- Read-only auditor

## Non-functional priorities

- full audit trail for lease and payment changes
- deterministic automation triggers
- bilingual UI support
- unit-level search and reporting
- soft-delete avoidance for financial records; prefer archived/inactive states
- idempotent worker jobs for vacancy and publishing flows
