-- Up Migration
ALTER TABLE student_profiles
  ADD COLUMN plus_pending boolean NOT NULL DEFAULT false;

ALTER TABLE loans
  ADD COLUMN plus_activated boolean NOT NULL DEFAULT false;

CREATE TABLE suspension_adjustments (
  student_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  suspended_until timestamptz,
  source text NOT NULL DEFAULT 'FAULTS',
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by_user_id uuid REFERENCES users(id),
  CONSTRAINT suspension_adjustments_source_check CHECK (source IN ('FAULTS', 'ADMIN'))
);

CREATE TABLE administrative_audit (
  id uuid PRIMARY KEY,
  subject_user_id uuid NOT NULL REFERENCES users(id),
  actor_user_id uuid REFERENCES users(id),
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  operation text NOT NULL,
  before_value jsonb,
  after_value jsonb,
  reason text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT administrative_audit_entity_type_check
    CHECK (entity_type IN ('FAULT', 'SUSPENSION'))
);

CREATE INDEX administrative_audit_subject_idx
  ON administrative_audit (subject_user_id, created_at, id);

-- Down Migration
DROP TABLE administrative_audit;
DROP TABLE suspension_adjustments;
ALTER TABLE loans DROP COLUMN plus_activated;
ALTER TABLE student_profiles DROP COLUMN plus_pending;
