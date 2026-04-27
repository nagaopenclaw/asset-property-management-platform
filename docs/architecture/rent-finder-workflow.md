# Rent Finder Workflow

## Trigger condition

Rent Finder Mode starts when all of the following are true:
- a `unit` changes to `occupancy_status = vacant`
- there is no overlapping `active`, `pending_signature`, or `ending_soon` lease for that unit
- the unit is not blocked by maintenance or legal hold
- the unit has minimum publishable data and media, or a task is created to complete missing data

## Workflow stages

### Stage 1: Vacancy detection
Source events:
- lease expired
- lease terminated early
- manual vacancy update
- import sync from another system

Worker actions:
1. validate vacancy state
2. write `unit_status_history`
3. create or reuse `automation_runs` row with idempotency key
4. create `rent_finder_campaigns` row with status `draft`

### Stage 2: Listing readiness assessment
Required inputs:
- rent price
- usable area / land area
- location text
- unit or property type
- basic amenity/features
- at least one usable photo

If missing:
- set campaign note with missing fields
- move campaign to `awaiting_review`
- create operator task for completion

If complete:
- move campaign to `copy_generating`

### Stage 3: Tone selection
Use property type and audience to choose tone profile.

Mapping:
- residential house / condo / apartment -> `residential_inviting`
- office / retail / warehouse / land for business use -> `commercial_professional`
- premium inventory -> `premium_luxury`
- fast-turnover low-cost inventory -> `budget_fast_turnover`

### Stage 4: Copy generation
Sub-agent responsibility:
- generate headline, body copy, CTA, short caption, long-form caption, and hashtag suggestions
- produce channel-specific variants for Facebook, TikTok caption, property portal, Line, etc.
- preserve factual accuracy; never invent unavailable amenities or dimensions

Suggested output structure:
- headline
- short_caption
- long_caption
- bullet_highlights[]
- call_to_action
- hashtags[]
- warnings_or_missing_data[]

### Stage 5: Media packaging
Vision-enabled flow may be used to:
- classify best cover photo
- describe room or land visuals
- flag blurry or unsuitable media
- select platform-specific aspect ratios and ordering

### Stage 6: Publishing
For each enabled `listing_channel`:
1. build channel-specific payload
2. write `campaign_publications` row
3. publish or queue external action
4. update publication status and external URL

### Stage 7: Lead capture and conversion
Inbound leads should attach to:
- campaign
- unit
- source channel

Lead stages:
- new
- contacted
- viewing_scheduled
- negotiating
- converted
- lost

If converted:
- close campaign with status `converted`
- mark other publications for archive/pause
- proceed to draft lease creation

## Automation guardrails

1. Idempotency
   - repeated vacancy events for the same unit should not create duplicate open campaigns

2. Approval policy
   - support `auto_publish = false` per channel or portfolio so a human can approve copy before going live

3. Truthfulness
   - copy generation must only use structured facts from the database and approved media metadata

4. Channel compliance
   - output length and format should adapt by platform

5. Feedback loop
   - failed publications must capture `last_error` and create retryable worker jobs

## Minimum payload for copy generation

Structured facts to send to a sub-agent:
- property_name
- property_type
- unit_name
- unit_type
- province / district / subdistrict
- rent_amount
- area_sqm
- bedrooms
- bathrooms
- furnishing_status
- notable_features[]
- nearby_places[]
- tone_profile
- language preference
- target channels[]

## Recommended operator dashboard views

1. Vacancy board
   - newly vacant inventory
   - missing data blockers
   - ready-to-list units

2. Campaign board
   - draft
   - awaiting review
   - approved
   - live
   - failed
   - converted

3. Lead pipeline
   - channel attribution
   - response SLA
   - viewing schedule
   - conversion rate
