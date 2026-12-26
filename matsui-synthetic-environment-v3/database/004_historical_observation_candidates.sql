
BEGIN;

CREATE TABLE IF NOT EXISTS historical_observation_candidates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    source_id TEXT NOT NULL,
    customer_id UUID REFERENCES customers(id) ON DELETE RESTRICT,

    plant_id UUID,
    machine_id UUID,
    ticket_id UUID,

    extracted_plant_reference TEXT,
    extracted_machine_model TEXT,
    extracted_serial_number TEXT,
    extracted_ticket_reference TEXT,

    incident_date DATE,
    symptoms JSONB NOT NULL DEFAULT '[]'::jsonb,
    error_codes JSONB NOT NULL DEFAULT '[]'::jsonb,
    observations JSONB NOT NULL DEFAULT '[]'::jsonb,
    actions_taken JSONB NOT NULL DEFAULT '[]'::jsonb,
    components_replaced JSONB NOT NULL DEFAULT '[]'::jsonb,

    outcome TEXT,
    root_cause TEXT,
    root_cause_confidence TEXT NOT NULL DEFAULT 'unknown',

    evidence_passage TEXT NOT NULL,
    evidence_hash TEXT NOT NULL,
    uncertainties JSONB NOT NULL DEFAULT '[]'::jsonb,

    extraction_model TEXT NOT NULL,
    prompt_version TEXT NOT NULL,

    review_status TEXT NOT NULL DEFAULT 'pending_review',
    extraction_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_historical_root_cause_confidence
        CHECK (root_cause_confidence IN ('confirmed', 'suspected', 'unknown')),

    CONSTRAINT chk_historical_review_status
        CHECK (review_status IN ('pending_review', 'approved', 'rejected')),

    CONSTRAINT chk_historical_outcome
        CHECK (
            outcome IS NULL OR
            outcome IN ('resolved', 'partially_resolved', 'unresolved', 'unknown')
        ),

    CONSTRAINT fk_historical_machine_tenant
        FOREIGN KEY (customer_id, machine_id)
        REFERENCES machines(customer_id, id),

    CONSTRAINT fk_historical_ticket_tenant
        FOREIGN KEY (customer_id, machine_id, ticket_id)
        REFERENCES tickets(customer_id, machine_id, id)
);

CREATE INDEX IF NOT EXISTS idx_historical_candidates_source
    ON historical_observation_candidates(source_id);

CREATE INDEX IF NOT EXISTS idx_historical_candidates_customer_date
    ON historical_observation_candidates(customer_id, incident_date DESC);

CREATE INDEX IF NOT EXISTS idx_historical_candidates_machine
    ON historical_observation_candidates(customer_id, machine_id);

CREATE INDEX IF NOT EXISTS idx_historical_candidates_review
    ON historical_observation_candidates(review_status, created_at);

CREATE UNIQUE INDEX IF NOT EXISTS uq_historical_candidate_evidence
    ON historical_observation_candidates(source_id, evidence_hash);

CREATE TABLE IF NOT EXISTS historical_duplicate_candidates (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source_id TEXT NOT NULL,
    duplicate_of_source_id TEXT,
    duplicate_type TEXT NOT NULL,
    reason TEXT NOT NULL,
    confidence NUMERIC(5,4),
    review_status TEXT NOT NULL DEFAULT 'pending_review',
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_historical_duplicate_type
        CHECK (duplicate_type IN ('exact', 'forwarded', 'near_duplicate', 'possible_recurring_incident')),

    CONSTRAINT chk_historical_duplicate_review
        CHECK (review_status IN ('pending_review', 'confirmed_duplicate', 'not_duplicate')),

    CONSTRAINT chk_historical_duplicate_confidence
        CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1))
);

CREATE INDEX IF NOT EXISTS idx_historical_duplicates_source
    ON historical_duplicate_candidates(source_id);

CREATE TABLE IF NOT EXISTS historical_observation_reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    observation_id UUID NOT NULL
        REFERENCES historical_observation_candidates(id) ON DELETE RESTRICT,
    decision TEXT NOT NULL,
    reviewer TEXT NOT NULL,
    comments TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_historical_review_decision
        CHECK (decision IN ('approved', 'rejected'))
);

CREATE INDEX IF NOT EXISTS idx_historical_reviews_observation
    ON historical_observation_reviews(observation_id, created_at DESC);

COMMIT;
