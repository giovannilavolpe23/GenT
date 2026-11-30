-- Up Migration
ALTER TABLE loans ADD CONSTRAINT loans_status_returned_at_check CHECK (
  (status = 'ACTIVE' AND returned_at IS NULL) OR
  (status = 'CLOSED' AND returned_at IS NOT NULL)
);

-- Down Migration
ALTER TABLE loans DROP CONSTRAINT loans_status_returned_at_check;
