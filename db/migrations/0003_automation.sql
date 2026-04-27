CREATE TYPE document_related_type_enum AS ENUM (
    'property',
    'unit',
    'tenant',
    'lease',
    'payment',
    'campaign'
);

CREATE TYPE document_type_enum AS ENUM (
    'title_deed',
    'lease_contract',
    'id_copy',
    'company_doc',
    'payment_slip',
    'photo',
    'floor_plan',
    'listing_media',
    'other'
);

CREATE TYPE campaign_trigger_source_enum AS ENUM (
    'vacancy_event',
    'manual',
    'relist'
);

CREATE TYPE campaign_status_enum AS ENUM (
    'draft',
    'copy_generating',
    'awaiting_review',
    'approved',
    'publishing',
    'live',
    'paused',
    'closed',
    'converted'
);

CREATE TYPE tone_profile_enum AS ENUM (
    'residential_inviting',
    'commercial_professional',
    'premium_luxury',
    'budget_fast_turnover'
);

CREATE TYPE listing_channel_type_enum AS ENUM (
    'facebook',
    'x',
    'instagram',
    'tiktok',
    'line',
    'property_portal',
    'internal_site',
    'broker_network'
);

CREATE TYPE publication_status_enum AS ENUM (
    'queued',
    'formatting',
    'ready',
    'published',
    'failed',
    'expired',
    'archived'
);

CREATE TYPE lead_status_enum AS ENUM (
    'new',
    'contacted',
    'viewing_scheduled',
    'negotiating',
    'converted',
    'lost',
    'archived'
);

CREATE TYPE automation_run_type_enum AS ENUM (
    'vacancy_detection',
    'copy_generation',
    'media_selection',
    'channel_publish',
    'reminder_dispatch',
    'schedule_generation'
);

CREATE TYPE automation_status_enum AS ENUM (
    'queued',
    'running',
    'succeeded',
    'failed',
    'skipped'
);

CREATE TYPE audit_actor_type_enum AS ENUM (
    'user',
    'system',
    'worker',
    'integration'
);

CREATE TABLE documents (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    related_type document_related_type_enum NOT NULL,
    related_id uuid NOT NULL,
    document_type document_type_enum NOT NULL,
    file_name text NOT NULL,
    mime_type text,
    file_url text NOT NULL,
    extracted_text text,
    uploaded_by_user_id uuid,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE rent_finder_campaigns (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    unit_id uuid NOT NULL,
    property_id uuid NOT NULL,
    trigger_source campaign_trigger_source_enum NOT NULL,
    campaign_status campaign_status_enum NOT NULL DEFAULT 'draft',
    tone_profile tone_profile_enum NOT NULL,
    target_rent_amount numeric(14,2),
    headline text,
    body_copy text,
    call_to_action text,
    source_language text NOT NULL DEFAULT 'th',
    generated_payload_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    opened_at timestamptz NOT NULL DEFAULT now(),
    closed_at timestamptz,
    notes text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT rent_finder_campaigns_unit_property_fk FOREIGN KEY (unit_id, property_id)
        REFERENCES units(id, property_id),
    CONSTRAINT rent_finder_campaigns_target_rent_nonnegative CHECK (
        target_rent_amount IS NULL OR target_rent_amount >= 0
    )
);

CREATE TABLE listing_channels (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    channel_code text NOT NULL UNIQUE,
    channel_name text NOT NULL,
    channel_type listing_channel_type_enum NOT NULL,
    is_active boolean NOT NULL DEFAULT true,
    config_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE campaign_publications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    campaign_id uuid NOT NULL REFERENCES rent_finder_campaigns(id) ON DELETE CASCADE,
    channel_id uuid NOT NULL REFERENCES listing_channels(id),
    publication_status publication_status_enum NOT NULL DEFAULT 'queued',
    external_listing_id text,
    external_url text,
    platform_payload_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    last_error text,
    published_at timestamptz,
    expires_at timestamptz,
    metrics_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT campaign_publications_unique UNIQUE (campaign_id, channel_id)
);

CREATE TABLE leads (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    campaign_id uuid REFERENCES rent_finder_campaigns(id) ON DELETE SET NULL,
    unit_id uuid NOT NULL REFERENCES units(id),
    source_channel_id uuid REFERENCES listing_channels(id) ON DELETE SET NULL,
    lead_name text NOT NULL,
    phone text,
    email text,
    preferred_contact_method text,
    budget_amount numeric(14,2),
    move_in_date date,
    status lead_status_enum NOT NULL DEFAULT 'new',
    notes text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT leads_budget_nonnegative CHECK (budget_amount IS NULL OR budget_amount >= 0)
);

CREATE TABLE automation_runs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    run_type automation_run_type_enum NOT NULL,
    related_type text NOT NULL,
    related_id uuid,
    status automation_status_enum NOT NULL DEFAULT 'queued',
    idempotency_key text NOT NULL UNIQUE,
    request_payload_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    response_payload_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    error_message text,
    started_at timestamptz,
    finished_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE audit_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_user_id uuid,
    actor_type audit_actor_type_enum NOT NULL,
    action text NOT NULL,
    target_type text NOT NULL,
    target_id uuid,
    before_json jsonb,
    after_json jsonb,
    metadata_json jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_documents_related_lookup ON documents(related_type, related_id);
CREATE INDEX idx_documents_document_type ON documents(document_type);
CREATE INDEX idx_rent_finder_campaigns_unit_id ON rent_finder_campaigns(unit_id);
CREATE INDEX idx_rent_finder_campaigns_status ON rent_finder_campaigns(campaign_status);
CREATE UNIQUE INDEX idx_rent_finder_campaigns_one_open_per_unit
    ON rent_finder_campaigns(unit_id)
    WHERE campaign_status IN (
        'draft',
        'copy_generating',
        'awaiting_review',
        'approved',
        'publishing',
        'live',
        'paused'
    );
CREATE INDEX idx_campaign_publications_status ON campaign_publications(publication_status);
CREATE INDEX idx_leads_unit_status ON leads(unit_id, status);
CREATE INDEX idx_leads_created_at ON leads(created_at DESC);
CREATE INDEX idx_automation_runs_status ON automation_runs(status);
CREATE INDEX idx_automation_runs_related ON automation_runs(related_type, related_id);
CREATE INDEX idx_audit_logs_target ON audit_logs(target_type, target_id);
CREATE INDEX idx_audit_logs_created_at ON audit_logs(created_at DESC);

CREATE TRIGGER trg_rent_finder_campaigns_set_updated_at
BEFORE UPDATE ON rent_finder_campaigns
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_listing_channels_set_updated_at
BEFORE UPDATE ON listing_channels
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_campaign_publications_set_updated_at
BEFORE UPDATE ON campaign_publications
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_leads_set_updated_at
BEFORE UPDATE ON leads
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_automation_runs_set_updated_at
BEFORE UPDATE ON automation_runs
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();
