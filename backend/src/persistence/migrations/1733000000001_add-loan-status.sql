-- Up Migration
ALTER TABLE loans
  ADD COLUMN status text NOT NULL DEFAULT 'ACTIVE',
  ADD CONSTRAINT loans_status_check CHECK (status IN ('ACTIVE', 'CLOSED'));

UPDATE loans SET status = 'CLOSED' WHERE returned_at IS NOT NULL;

-- Down Migration
ALTER TABLE loans DROP CONSTRAINT loans_status_check;
ALTER TABLE loans DROP COLUMN status;
