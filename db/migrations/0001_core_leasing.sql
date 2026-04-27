CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TYPE property_type_enum AS ENUM (
    'land',
    'house',
    'apartment_building',
    'condo_unit',
    'commercial_building',
    'warehouse',
    'office',
    'mixed_use',
    'other'
);

CREATE TYPE ownership_type_enum AS ENUM (
    'freehold',
    'leasehold',
    'managed'
);

CREATE TYPE property_status_enum AS ENUM (
    'active',
    'inactive',
    'disposed'
);

CREATE TYPE building_status_enum AS ENUM (
    'active',
    'inactive',
    'under_maintenance'
);

CREATE TYPE unit_type_enum AS ENUM (
    'whole_property',
    'room',
    'apartment',
    'condo',
    'office_suite',
    'retail_space',
    'warehouse_bay',
    'land_plot',
    'parking_space',
    'other'
);

CREATE TYPE occupancy_status_enum AS ENUM (
    'occupied',
    'vacant',
    'reserved',
    'maintenance',
    'blocked'
);

CREATE TYPE listing_status_enum AS ENUM (
    'not_ready',
    'ready_to_list',
    'listed',
    'paused',
    'leased'
);

CREATE TYPE unit_status_source_type_enum AS ENUM (
    'manual',
    'lease_event',
    'automation',
    'import'
);

CREATE TYPE tenant_type_enum AS ENUM (
    'individual',
    'company'
);

CREATE TYPE kyc_status_enum AS ENUM (
    'unverified',
    'pending',
    'verified',
    'rejected'
);

CREATE TYPE lease_type_enum AS ENUM (
    'residential',
    'commercial',
    'land',
    'storage',
    'parking',
    'mixed'
);

CREATE TYPE lease_status_enum AS ENUM (
    'draft',
    'pending_signature',
    'active',
    'ending_soon',
    'expired',
    'terminated',
    'renewed',
    'cancelled'
);

CREATE TYPE party_role_enum AS ENUM (
    'tenant',
    'co_tenant',
    'guarantor',
    'occupant',
    'company_representative'
);

CREATE TYPE billing_cycle_enum AS ENUM (
    'monthly',
    'quarterly',
    'yearly',
    'custom'
);

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$;

CREATE TABLE portfolios (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code text NOT NULL UNIQUE,
    name text NOT NULL,
    legal_owner_name text,
    tax_id text,
    default_currency text NOT NULL DEFAULT 'THB',
    timezone text NOT NULL DEFAULT 'Asia/Bangkok',
    notes text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE properties (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    portfolio_id uuid NOT NULL REFERENCES portfolios(id),
    property_code text NOT NULL,
    property_name text NOT NULL,
    property_type property_type_enum NOT NULL,
    ownership_type ownership_type_enum NOT NULL,
    title_reference text,
    address_line_1 text,
    address_line_2 text,
    subdistrict text,
    district text,
    province text,
    postal_code text,
    country_code text NOT NULL DEFAULT 'TH',
    latitude numeric(10,7),
    longitude numeric(10,7),
    usable_area_sqm numeric(12,2),
    land_area_sqm numeric(12,2),
    bedroom_count integer,
    bathroom_count integer,
    floor_count integer,
    parking_count integer,
    furnishing_status text,
    status property_status_enum NOT NULL DEFAULT 'active',
    default_listing_title text,
    default_listing_description text,
    notes text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT properties_portfolio_code_key UNIQUE (portfolio_id, property_code),
    CONSTRAINT properties_id_portfolio_unique UNIQUE (id, portfolio_id),
    CONSTRAINT properties_area_nonnegative CHECK (
        COALESCE(usable_area_sqm, 0) >= 0
        AND COALESCE(land_area_sqm, 0) >= 0
    )
);

CREATE TABLE buildings (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    property_id uuid NOT NULL REFERENCES properties(id),
    building_code text NOT NULL,
    building_name text,
    building_type text,
    floor_count integer,
    status building_status_enum NOT NULL DEFAULT 'active',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT buildings_property_code_key UNIQUE (property_id, building_code),
    CONSTRAINT buildings_id_property_unique UNIQUE (id, property_id),
    CONSTRAINT buildings_floor_count_nonnegative CHECK (COALESCE(floor_count, 0) >= 0)
);

CREATE TABLE units (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    property_id uuid NOT NULL REFERENCES properties(id),
    building_id uuid,
    unit_code text NOT NULL,
    unit_name text,
    unit_type unit_type_enum NOT NULL,
    floor_label text,
    area_sqm numeric(12,2),
    bedroom_count integer,
    bathroom_count integer,
    max_occupancy integer,
    market_rent_amount numeric(14,2),
    minimum_rent_amount numeric(14,2),
    security_deposit_amount numeric(14,2),
    currency_code text NOT NULL DEFAULT 'THB',
    occupancy_status occupancy_status_enum NOT NULL DEFAULT 'vacant',
    listing_status listing_status_enum NOT NULL DEFAULT 'not_ready',
    available_from date,
    vacancy_reason text,
    internal_notes text,
    public_summary text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT units_property_code_key UNIQUE (property_id, unit_code),
    CONSTRAINT units_id_property_unique UNIQUE (id, property_id),
    CONSTRAINT units_property_building_fk FOREIGN KEY (building_id, property_id)
        REFERENCES buildings(id, property_id)
        DEFERRABLE INITIALLY IMMEDIATE,
    CONSTRAINT units_counts_nonnegative CHECK (
        COALESCE(area_sqm, 0) >= 0
        AND COALESCE(bedroom_count, 0) >= 0
        AND COALESCE(bathroom_count, 0) >= 0
        AND COALESCE(max_occupancy, 0) >= 0
    ),
    CONSTRAINT units_amounts_nonnegative CHECK (
        COALESCE(market_rent_amount, 0) >= 0
        AND COALESCE(minimum_rent_amount, 0) >= 0
        AND COALESCE(security_deposit_amount, 0) >= 0
    )
);

CREATE TABLE unit_status_history (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    unit_id uuid NOT NULL REFERENCES units(id),
    previous_occupancy_status occupancy_status_enum,
    new_occupancy_status occupancy_status_enum,
    previous_listing_status listing_status_enum,
    new_listing_status listing_status_enum,
    change_reason text,
    changed_by_user_id uuid,
    source_type unit_status_source_type_enum NOT NULL DEFAULT 'manual',
    source_reference text,
    effective_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT unit_status_history_change_required CHECK (
        previous_occupancy_status IS DISTINCT FROM new_occupancy_status
        OR previous_listing_status IS DISTINCT FROM new_listing_status
    )
);

CREATE TABLE tenants (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_type tenant_type_enum NOT NULL,
    legal_name text NOT NULL,
    display_name text,
    first_name text,
    last_name text,
    company_registration_no text,
    tax_id text,
    date_of_birth date,
    nationality text,
    primary_phone text,
    secondary_phone text,
    email text,
    line_id text,
    whatsapp text,
    billing_address_text text,
    kyc_status kyc_status_enum NOT NULL DEFAULT 'unverified',
    notes text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tenant_contacts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    contact_name text NOT NULL,
    relationship_type text,
    phone text,
    email text,
    is_primary boolean NOT NULL DEFAULT false,
    notes text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE leases (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    lease_code text NOT NULL UNIQUE,
    portfolio_id uuid NOT NULL,
    property_id uuid NOT NULL,
    unit_id uuid NOT NULL,
    primary_tenant_id uuid NOT NULL REFERENCES tenants(id),
    lease_type lease_type_enum NOT NULL,
    status lease_status_enum NOT NULL DEFAULT 'draft',
    signed_date date,
    start_date date NOT NULL,
    end_date date NOT NULL,
    handover_date date,
    move_out_date date,
    billing_cycle billing_cycle_enum NOT NULL DEFAULT 'monthly',
    rent_amount numeric(14,2) NOT NULL,
    service_fee_amount numeric(14,2) NOT NULL DEFAULT 0,
    utility_deposit_amount numeric(14,2) NOT NULL DEFAULT 0,
    security_deposit_amount numeric(14,2) NOT NULL DEFAULT 0,
    late_fee_policy_text text,
    grace_period_days integer NOT NULL DEFAULT 0,
    payment_due_day integer,
    auto_generate_schedule boolean NOT NULL DEFAULT true,
    renewal_option_text text,
    termination_notice_days integer,
    contract_file_url text,
    remarks text,
    lease_period daterange GENERATED ALWAYS AS (daterange(start_date, end_date, '[]')) STORED,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT leases_property_portfolio_fk FOREIGN KEY (property_id, portfolio_id)
        REFERENCES properties(id, portfolio_id),
    CONSTRAINT leases_unit_property_fk FOREIGN KEY (unit_id, property_id)
        REFERENCES units(id, property_id),
    CONSTRAINT leases_date_order CHECK (end_date >= start_date),
    CONSTRAINT leases_amounts_nonnegative CHECK (
        rent_amount >= 0
        AND service_fee_amount >= 0
        AND utility_deposit_amount >= 0
        AND security_deposit_amount >= 0
        AND grace_period_days >= 0
        AND (payment_due_day IS NULL OR payment_due_day BETWEEN 1 AND 31)
        AND (termination_notice_days IS NULL OR termination_notice_days >= 0)
    ),
    CONSTRAINT leases_no_overlap EXCLUDE USING gist (
        unit_id WITH =,
        lease_period WITH &&
    ) WHERE (status IN ('pending_signature', 'active', 'ending_soon'))
);

CREATE TABLE lease_parties (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    lease_id uuid NOT NULL REFERENCES leases(id) ON DELETE CASCADE,
    tenant_id uuid NOT NULL REFERENCES tenants(id),
    party_role party_role_enum NOT NULL,
    is_signatory boolean NOT NULL DEFAULT false,
    notes text,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT lease_parties_unique_role UNIQUE (lease_id, tenant_id, party_role)
);

CREATE TABLE lease_terms (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    lease_id uuid NOT NULL REFERENCES leases(id) ON DELETE CASCADE,
    term_version integer NOT NULL,
    effective_start_date date NOT NULL,
    effective_end_date date,
    base_rent_amount numeric(14,2) NOT NULL,
    service_fee_amount numeric(14,2) NOT NULL DEFAULT 0,
    utility_flat_fee_amount numeric(14,2) NOT NULL DEFAULT 0,
    billing_cycle billing_cycle_enum NOT NULL,
    payment_due_day integer,
    escalation_rule_json jsonb,
    discount_rule_json jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT lease_terms_version_unique UNIQUE (lease_id, term_version),
    CONSTRAINT lease_terms_dates_valid CHECK (
        effective_end_date IS NULL OR effective_end_date >= effective_start_date
    ),
    CONSTRAINT lease_terms_amounts_nonnegative CHECK (
        base_rent_amount >= 0
        AND service_fee_amount >= 0
        AND utility_flat_fee_amount >= 0
        AND (payment_due_day IS NULL OR payment_due_day BETWEEN 1 AND 31)
    )
);

CREATE INDEX idx_properties_type ON properties(property_type);
CREATE INDEX idx_properties_location ON properties(province, district);
CREATE INDEX idx_buildings_property_id ON buildings(property_id);
CREATE INDEX idx_units_occupancy_status ON units(occupancy_status);
CREATE INDEX idx_units_listing_status ON units(listing_status);
CREATE INDEX idx_units_available_from ON units(available_from);
CREATE INDEX idx_unit_status_history_unit_effective_at ON unit_status_history(unit_id, effective_at DESC);
CREATE INDEX idx_tenants_legal_name ON tenants(legal_name);
CREATE INDEX idx_tenants_primary_phone ON tenants(primary_phone);
CREATE INDEX idx_tenants_email ON tenants(email);
CREATE INDEX idx_tenant_contacts_tenant_id ON tenant_contacts(tenant_id);
CREATE INDEX idx_leases_unit_status ON leases(unit_id, status);
CREATE INDEX idx_leases_start_date ON leases(start_date);
CREATE INDEX idx_leases_end_date ON leases(end_date);
CREATE INDEX idx_lease_parties_lease_id ON lease_parties(lease_id);
CREATE INDEX idx_lease_parties_tenant_id ON lease_parties(tenant_id);
CREATE INDEX idx_lease_terms_lease_id ON lease_terms(lease_id);

CREATE TRIGGER trg_portfolios_set_updated_at
BEFORE UPDATE ON portfolios
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_properties_set_updated_at
BEFORE UPDATE ON properties
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_buildings_set_updated_at
BEFORE UPDATE ON buildings
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_units_set_updated_at
BEFORE UPDATE ON units
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_tenants_set_updated_at
BEFORE UPDATE ON tenants
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_tenant_contacts_set_updated_at
BEFORE UPDATE ON tenant_contacts
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_leases_set_updated_at
BEFORE UPDATE ON leases
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_lease_terms_set_updated_at
BEFORE UPDATE ON lease_terms
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();
