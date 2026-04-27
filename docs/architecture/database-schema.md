# Database Schema

## Schema strategy

Use PostgreSQL with UUID primary keys, `created_at`, `updated_at`, and optional `archived_at` on operational tables.

Naming strategy:
- tables: plural snake_case
- primary key: `id`
- foreign keys: `<table_singular>_id`
- enums stored either as PostgreSQL enums or validated text with check constraints
- all money values stored as `numeric(14,2)`
- dates use `date`; timestamps use `timestamptz`

## Core tables

### 1. portfolios
Top-level ownership or reporting container.

Columns:
- id
- code
- name
- legal_owner_name
- tax_id
- default_currency
- timezone
- notes
- created_at
- updated_at

### 2. properties
Represents a land parcel, building, commercial space, house, condo project, or other real estate asset.

Columns:
- id
- portfolio_id
- property_code
- property_name
- property_type
  - land
  - house
  - apartment_building
  - condo_unit
  - commercial_building
  - warehouse
  - office
  - mixed_use
  - other
- ownership_type
  - freehold
  - leasehold
  - managed
- title_reference
- address_line_1
- address_line_2
- subdistrict
- district
- province
- postal_code
- country_code
- latitude
- longitude
- usable_area_sqm
- land_area_sqm
- bedroom_count
- bathroom_count
- floor_count
- parking_count
- furnishing_status
- status
  - active
  - inactive
  - disposed
- default_listing_title
- default_listing_description
- notes
- created_at
- updated_at

Indexes:
- unique(portfolio_id, property_code)
- index(property_type)
- index(province, district)

### 3. buildings
Optional child of property when a site contains multiple structures.

Columns:
- id
- property_id
- building_code
- building_name
- building_type
- floor_count
- status
- created_at
- updated_at

Constraint:
- unique(property_id, building_code)

### 4. units
Rentable entity. This is the main occupancy object and primary lease target.

Columns:
- id
- property_id
- building_id nullable
- unit_code
- unit_name
- unit_type
  - whole_property
  - room
  - apartment
  - condo
  - office_suite
  - retail_space
  - warehouse_bay
  - land_plot
  - parking_space
  - other
- floor_label
- area_sqm
- bedroom_count
- bathroom_count
- max_occupancy
- market_rent_amount
- minimum_rent_amount
- security_deposit_amount
- currency_code
- occupancy_status
  - occupied
  - vacant
  - reserved
  - maintenance
  - blocked
- listing_status
  - not_ready
  - ready_to_list
  - listed
  - paused
  - leased
- available_from
- vacancy_reason
  - new_inventory
  - lease_expired
  - early_termination
  - renovation
  - manual_release
  - other
- internal_notes
- public_summary
- created_at
- updated_at

Constraints:
- unique(property_id, unit_code)
- if building_id is set, building.property_id must match unit.property_id

Indexes:
- index(occupancy_status)
- index(listing_status)
- index(available_from)

### 5. unit_status_history
Tracks all occupancy/listing status transitions.

Columns:
- id
- unit_id
- previous_occupancy_status
- new_occupancy_status
- previous_listing_status
- new_listing_status
- change_reason
- changed_by_user_id nullable
- source_type
  - manual
  - lease_event
  - automation
  - import
- source_reference
- effective_at
- created_at

### 6. tenants
Primary profile for individual or company tenant.

Columns:
- id
- tenant_type
  - individual
  - company
- legal_name
- display_name
- first_name nullable
- last_name nullable
- company_registration_no nullable
- tax_id nullable
- date_of_birth nullable
- nationality nullable
- primary_phone
- secondary_phone nullable
- email nullable
- line_id nullable
- whatsapp nullable
- billing_address_text nullable
- kyc_status
  - unverified
  - pending
  - verified
  - rejected
- notes
- created_at
- updated_at

Indexes:
- index(legal_name)
- index(primary_phone)
- index(email)

### 7. tenant_contacts
Additional contacts linked to a tenant.

Columns:
- id
- tenant_id
- contact_name
- relationship_type
- phone
- email
- is_primary
- notes
- created_at
- updated_at

### 8. leases
Core contract table (สัญญาเช่า).

Columns:
- id
- lease_code
- portfolio_id
- property_id
- unit_id
- primary_tenant_id
- lease_type
  - residential
  - commercial
  - land
  - storage
  - parking
  - mixed
- status
  - draft
  - pending_signature
  - active
  - ending_soon
  - expired
  - terminated
  - renewed
  - cancelled
- signed_date nullable
- start_date
- end_date
- handover_date nullable
- move_out_date nullable
- billing_cycle
  - monthly
  - quarterly
  - yearly
  - custom
- rent_amount
- service_fee_amount
- utility_deposit_amount
- security_deposit_amount
- late_fee_policy_text nullable
- grace_period_days default 0
- payment_due_day
- auto_generate_schedule boolean
- renewal_option_text nullable
- termination_notice_days nullable
- contract_file_url nullable
- remarks
- created_at
- updated_at

Constraints:
- unique(lease_code)
- no overlapping active/pending leases for same unit across intersecting date ranges

Indexes:
- index(unit_id, status)
- index(start_date)
- index(end_date)

### 9. lease_parties
Supports multiple tenants, guarantors, and co-signers per lease.

Columns:
- id
- lease_id
- tenant_id
- party_role
  - tenant
  - co_tenant
  - guarantor
  - occupant
  - company_representative
- is_signatory
- notes
- created_at

Constraint:
- unique(lease_id, tenant_id, party_role)

### 10. lease_terms
Normalized terms that may change over time or per renewal.

Columns:
- id
- lease_id
- term_version
- effective_start_date
- effective_end_date nullable
- base_rent_amount
- service_fee_amount
- utility_flat_fee_amount
- billing_cycle
- payment_due_day
- escalation_rule_json nullable
- discount_rule_json nullable
- created_at
- updated_at

Constraint:
- unique(lease_id, term_version)

### 11. charges
Charge ledger entries generated manually or from schedules.

Columns:
- id
- lease_id
- unit_id
- charge_type
  - rent
  - service_fee
  - utility
  - parking
  - penalty
  - deposit
  - repair
  - tax
  - other
- billing_period_start nullable
- billing_period_end nullable
- due_date
- amount
- currency_code
- status
  - draft
  - posted
  - partially_paid
  - paid
  - void
  - overdue
- reference_no
- description
- source_type
  - manual
  - scheduled
  - adjustment
  - import
- created_at
- updated_at

Indexes:
- index(lease_id, due_date)
- index(status)

### 12. payment_schedules
Expected receivable plan for a lease.

Columns:
- id
- lease_id
- schedule_type
  - rent
  - service_fee
  - utility
  - mixed
- installment_no
- period_start
- period_end
- due_date
- expected_amount
- currency_code
- generation_source
  - lease_activation
  - renewal
  - manual_regeneration
- generated_charge_id nullable
- status
  - pending
  - billed
  - partially_paid
  - paid
  - skipped
  - cancelled
- created_at
- updated_at

Constraint:
- unique(lease_id, schedule_type, installment_no)

### 13. payments
Cash receipt or payment transaction record.

Columns:
- id
- tenant_id nullable
- lease_id nullable
- received_at
- payment_method
  - cash
  - bank_transfer
  - cheque
  - promptpay
  - card
  - other
- reference_no nullable
- gross_amount
- currency_code
- payer_name nullable
- bank_account_ref nullable
- status
  - pending_verification
  - confirmed
  - rejected
  - refunded
- notes
- created_at
- updated_at

Indexes:
- index(received_at)
- index(status)

### 14. payment_allocations
Maps a payment to one or more charges.

Columns:
- id
- payment_id
- charge_id
- allocated_amount
- allocated_at
- created_at

Constraint:
- unique(payment_id, charge_id)

### 15. deposits
Security or utility deposits tracked independently from rent charges.

Columns:
- id
- lease_id
- tenant_id
- deposit_type
  - security
  - utility
  - keycard
  - other
- amount_received
- amount_held
- amount_refunded
- status
  - expected
  - received
  - partially_refunded
  - refunded
  - forfeited
- received_at nullable
- refund_due_date nullable
- refunded_at nullable
- notes
- created_at
- updated_at

### 16. documents
Generic document registry.

Columns:
- id
- related_type
  - property
  - unit
  - tenant
  - lease
  - payment
  - campaign
- related_id
- document_type
  - title_deed
  - lease_contract
  - id_copy
  - company_doc
  - payment_slip
  - photo
  - floor_plan
  - listing_media
  - other
- file_name
- mime_type
- file_url
- extracted_text nullable
- uploaded_by_user_id nullable
- created_at

Indexes:
- index(related_type, related_id)
- index(document_type)

### 17. rent_finder_campaigns
Automation container created when a unit is ready for tenant acquisition.

Columns:
- id
- unit_id
- property_id
- trigger_source
  - vacancy_event
  - manual
  - relist
- campaign_status
  - draft
  - copy_generating
  - awaiting_review
  - approved
  - publishing
  - live
  - paused
  - closed
  - converted
- tone_profile
  - residential_inviting
  - commercial_professional
  - premium_luxury
  - budget_fast_turnover
- target_rent_amount
- headline nullable
- body_copy nullable
- call_to_action nullable
- source_language default 'th'
- generated_payload_json nullable
- opened_at
- closed_at nullable
- notes
- created_at
- updated_at

Indexes:
- index(unit_id)
- index(campaign_status)

### 18. listing_channels
Master data for publication destinations.

Columns:
- id
- channel_code
- channel_name
- channel_type
  - facebook
  - x
  - instagram
  - tiktok
  - line
  - property_portal
  - internal_site
  - broker_network
- is_active
- config_json
- created_at
- updated_at

Constraint:
- unique(channel_code)

### 19. campaign_publications
Per-channel publishing attempts and live listings.

Columns:
- id
- campaign_id
- channel_id
- publication_status
  - queued
  - formatting
  - ready
  - published
  - failed
  - expired
  - archived
- external_listing_id nullable
- external_url nullable
- platform_payload_json nullable
- last_error nullable
- published_at nullable
- expires_at nullable
- metrics_json nullable
- created_at
- updated_at

Constraint:
- unique(campaign_id, channel_id)

### 20. leads
Inbound interest generated by a campaign or manual entry.

Columns:
- id
- campaign_id nullable
- unit_id
- source_channel_id nullable
- lead_name
- phone nullable
- email nullable
- preferred_contact_method nullable
- budget_amount nullable
- move_in_date nullable
- status
  - new
  - contacted
  - viewing_scheduled
  - negotiating
  - converted
  - lost
  - archived
- notes
- created_at
- updated_at

Indexes:
- index(unit_id, status)
- index(created_at)

### 21. automation_runs
Tracks asynchronous workflow executions for observability and idempotency.

Columns:
- id
- run_type
  - vacancy_detection
  - copy_generation
  - media_selection
  - channel_publish
  - reminder_dispatch
  - schedule_generation
- related_type
- related_id
- status
  - queued
  - running
  - succeeded
  - failed
  - skipped
- idempotency_key
- request_payload_json nullable
- response_payload_json nullable
- error_message nullable
- started_at nullable
- finished_at nullable
- created_at

Constraint:
- unique(idempotency_key)

### 22. audit_logs
Immutable audit trail.

Columns:
- id
- actor_user_id nullable
- actor_type
  - user
  - system
  - worker
  - integration
- action
- target_type
- target_id
- before_json nullable
- after_json nullable
- metadata_json nullable
- created_at

Indexes:
- index(target_type, target_id)
- index(created_at)

## Critical business rules

1. Lease exclusivity
   - A unit cannot have overlapping active or pending leases for overlapping dates.

2. Occupancy derivation
   - `units.occupancy_status` is the fast operational snapshot.
   - History must always be recorded in `unit_status_history`.

3. Vacancy automation trigger
   - When a unit becomes `vacant` and `listing_status` is `ready_to_list` or auto-preparable, create a rent finder campaign unless an open campaign already exists.

4. Payment integrity
   - Sum of `payment_allocations.allocated_amount` for a payment cannot exceed `payments.gross_amount`.
   - Sum of allocations toward a charge cannot exceed charge outstanding balance.

5. Deposit lifecycle
   - Deposits are not mixed into normal rent charges unless explicitly converted or forfeited.

6. Financial immutability
   - Avoid hard delete on charges, payments, and allocations. Use status transitions and audit logs.

## Suggested implementation order

1. portfolios
2. properties
3. buildings
4. units
5. tenants and tenant_contacts
6. leases and lease_parties
7. lease_terms
8. payment_schedules and charges
9. payments and payment_allocations
10. deposits
11. documents
12. rent_finder_campaigns, listing_channels, campaign_publications, leads
13. automation_runs and audit_logs
