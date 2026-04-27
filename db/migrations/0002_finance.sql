CREATE TYPE charge_type_enum AS ENUM (
    'rent',
    'service_fee',
    'utility',
    'parking',
    'penalty',
    'deposit',
    'repair',
    'tax',
    'other'
);

CREATE TYPE charge_status_enum AS ENUM (
    'draft',
    'posted',
    'partially_paid',
    'paid',
    'void',
    'overdue'
);

CREATE TYPE charge_source_type_enum AS ENUM (
    'manual',
    'scheduled',
    'adjustment',
    'import'
);

CREATE TYPE schedule_type_enum AS ENUM (
    'rent',
    'service_fee',
    'utility',
    'mixed'
);

CREATE TYPE schedule_status_enum AS ENUM (
    'pending',
    'billed',
    'partially_paid',
    'paid',
    'skipped',
    'cancelled'
);

CREATE TYPE schedule_generation_source_enum AS ENUM (
    'lease_activation',
    'renewal',
    'manual_regeneration'
);

CREATE TYPE payment_method_enum AS ENUM (
    'cash',
    'bank_transfer',
    'cheque',
    'promptpay',
    'card',
    'other'
);

CREATE TYPE payment_status_enum AS ENUM (
    'pending_verification',
    'confirmed',
    'rejected',
    'refunded'
);

CREATE TYPE deposit_type_enum AS ENUM (
    'security',
    'utility',
    'keycard',
    'other'
);

CREATE TYPE deposit_status_enum AS ENUM (
    'expected',
    'received',
    'partially_refunded',
    'refunded',
    'forfeited'
);

CREATE TABLE charges (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    lease_id uuid NOT NULL REFERENCES leases(id),
    unit_id uuid NOT NULL REFERENCES units(id),
    charge_type charge_type_enum NOT NULL,
    billing_period_start date,
    billing_period_end date,
    due_date date NOT NULL,
    amount numeric(14,2) NOT NULL,
    currency_code text NOT NULL DEFAULT 'THB',
    status charge_status_enum NOT NULL DEFAULT 'draft',
    reference_no text,
    description text,
    source_type charge_source_type_enum NOT NULL DEFAULT 'manual',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT charges_amount_nonnegative CHECK (amount >= 0),
    CONSTRAINT charges_billing_period_valid CHECK (
        billing_period_end IS NULL
        OR billing_period_start IS NULL
        OR billing_period_end >= billing_period_start
    )
);

CREATE TABLE payment_schedules (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    lease_id uuid NOT NULL REFERENCES leases(id),
    schedule_type schedule_type_enum NOT NULL,
    installment_no integer NOT NULL,
    period_start date NOT NULL,
    period_end date NOT NULL,
    due_date date NOT NULL,
    expected_amount numeric(14,2) NOT NULL,
    currency_code text NOT NULL DEFAULT 'THB',
    generation_source schedule_generation_source_enum NOT NULL,
    generated_charge_id uuid REFERENCES charges(id) ON DELETE SET NULL,
    status schedule_status_enum NOT NULL DEFAULT 'pending',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT payment_schedules_unique_installment UNIQUE (lease_id, schedule_type, installment_no),
    CONSTRAINT payment_schedules_dates_valid CHECK (period_end >= period_start),
    CONSTRAINT payment_schedules_installment_valid CHECK (installment_no > 0),
    CONSTRAINT payment_schedules_expected_amount_nonnegative CHECK (expected_amount >= 0)
);

CREATE TABLE payments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id uuid REFERENCES tenants(id),
    lease_id uuid REFERENCES leases(id),
    received_at timestamptz NOT NULL DEFAULT now(),
    payment_method payment_method_enum NOT NULL,
    reference_no text,
    gross_amount numeric(14,2) NOT NULL,
    currency_code text NOT NULL DEFAULT 'THB',
    payer_name text,
    bank_account_ref text,
    status payment_status_enum NOT NULL DEFAULT 'pending_verification',
    notes text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT payments_gross_amount_positive CHECK (gross_amount > 0)
);

CREATE TABLE payment_allocations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_id uuid NOT NULL REFERENCES payments(id) ON DELETE CASCADE,
    charge_id uuid NOT NULL REFERENCES charges(id) ON DELETE CASCADE,
    allocated_amount numeric(14,2) NOT NULL,
    allocated_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT payment_allocations_unique UNIQUE (payment_id, charge_id),
    CONSTRAINT payment_allocations_amount_positive CHECK (allocated_amount > 0)
);

CREATE TABLE deposits (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    lease_id uuid NOT NULL REFERENCES leases(id),
    tenant_id uuid NOT NULL REFERENCES tenants(id),
    deposit_type deposit_type_enum NOT NULL,
    amount_received numeric(14,2) NOT NULL DEFAULT 0,
    amount_held numeric(14,2) NOT NULL DEFAULT 0,
    amount_refunded numeric(14,2) NOT NULL DEFAULT 0,
    status deposit_status_enum NOT NULL DEFAULT 'expected',
    received_at timestamptz,
    refund_due_date date,
    refunded_at timestamptz,
    notes text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT deposits_amounts_nonnegative CHECK (
        amount_received >= 0
        AND amount_held >= 0
        AND amount_refunded >= 0
        AND amount_refunded <= amount_received
    )
);

CREATE OR REPLACE FUNCTION validate_payment_allocation_totals()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
    payment_total numeric(14,2);
    payment_allocated numeric(14,2);
    charge_total numeric(14,2);
    charge_allocated numeric(14,2);
BEGIN
    SELECT gross_amount INTO payment_total
    FROM payments
    WHERE id = NEW.payment_id
    FOR UPDATE;

    IF payment_total IS NULL THEN
        RAISE EXCEPTION 'Payment % does not exist', NEW.payment_id;
    END IF;

    SELECT amount INTO charge_total
    FROM charges
    WHERE id = NEW.charge_id
    FOR UPDATE;

    IF charge_total IS NULL THEN
        RAISE EXCEPTION 'Charge % does not exist', NEW.charge_id;
    END IF;

    SELECT COALESCE(SUM(allocated_amount), 0)
    INTO payment_allocated
    FROM payment_allocations
    WHERE payment_id = NEW.payment_id
      AND id IS DISTINCT FROM NEW.id;

    IF payment_allocated + NEW.allocated_amount > payment_total THEN
        RAISE EXCEPTION 'Allocated total %.2f exceeds payment gross amount %.2f', payment_allocated + NEW.allocated_amount, payment_total;
    END IF;

    SELECT COALESCE(SUM(allocated_amount), 0)
    INTO charge_allocated
    FROM payment_allocations
    WHERE charge_id = NEW.charge_id
      AND id IS DISTINCT FROM NEW.id;

    IF charge_allocated + NEW.allocated_amount > charge_total THEN
        RAISE EXCEPTION 'Allocated total %.2f exceeds charge amount %.2f', charge_allocated + NEW.allocated_amount, charge_total;
    END IF;

    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION validate_payment_gross_amount_update()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
    allocated_total numeric(14,2);
BEGIN
    SELECT COALESCE(SUM(allocated_amount), 0)
    INTO allocated_total
    FROM payment_allocations
    WHERE payment_id = NEW.id;

    IF allocated_total > NEW.gross_amount THEN
        RAISE EXCEPTION 'Existing allocations %.2f exceed new payment gross amount %.2f', allocated_total, NEW.gross_amount;
    END IF;

    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION validate_charge_amount_update()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
    allocated_total numeric(14,2);
BEGIN
    SELECT COALESCE(SUM(allocated_amount), 0)
    INTO allocated_total
    FROM payment_allocations
    WHERE charge_id = NEW.id;

    IF allocated_total > NEW.amount THEN
        RAISE EXCEPTION 'Existing allocations %.2f exceed new charge amount %.2f', allocated_total, NEW.amount;
    END IF;

    RETURN NEW;
END;
$$;

CREATE INDEX idx_charges_lease_due_date ON charges(lease_id, due_date);
CREATE INDEX idx_charges_status ON charges(status);
CREATE INDEX idx_charges_unit_id ON charges(unit_id);
CREATE INDEX idx_payment_schedules_lease_due_date ON payment_schedules(lease_id, due_date);
CREATE INDEX idx_payment_schedules_status ON payment_schedules(status);
CREATE INDEX idx_payments_received_at ON payments(received_at);
CREATE INDEX idx_payments_status ON payments(status);
CREATE INDEX idx_payments_lease_id ON payments(lease_id);
CREATE INDEX idx_payment_allocations_payment_id ON payment_allocations(payment_id);
CREATE INDEX idx_payment_allocations_charge_id ON payment_allocations(charge_id);
CREATE INDEX idx_deposits_status ON deposits(status);
CREATE INDEX idx_deposits_lease_id ON deposits(lease_id);

CREATE TRIGGER trg_charges_set_updated_at
BEFORE UPDATE ON charges
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_payment_schedules_set_updated_at
BEFORE UPDATE ON payment_schedules
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_payments_set_updated_at
BEFORE UPDATE ON payments
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_deposits_set_updated_at
BEFORE UPDATE ON deposits
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();

CREATE TRIGGER trg_payment_allocations_validate_totals
BEFORE INSERT OR UPDATE OF payment_id, charge_id, allocated_amount ON payment_allocations
FOR EACH ROW
EXECUTE FUNCTION validate_payment_allocation_totals();

CREATE TRIGGER trg_payments_validate_gross_amount_update
BEFORE UPDATE OF gross_amount ON payments
FOR EACH ROW
EXECUTE FUNCTION validate_payment_gross_amount_update();

CREATE TRIGGER trg_charges_validate_amount_update
BEFORE UPDATE OF amount ON charges
FOR EACH ROW
EXECUTE FUNCTION validate_charge_amount_update();
