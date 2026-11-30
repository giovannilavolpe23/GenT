-- Up Migration
ALTER TABLE reservations
  ADD COLUMN updated_by_user_id uuid REFERENCES users(id);

ALTER TABLE loans
  ADD COLUMN delivered_by_user_id uuid REFERENCES users(id),
  ADD COLUMN returned_by_user_id uuid REFERENCES users(id);

ALTER TABLE faults
  ADD COLUMN recorded_by_user_id uuid REFERENCES users(id);

ALTER TABLE notebooks
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  ADD COLUMN updated_by_user_id uuid REFERENCES users(id);

-- Down Migration
ALTER TABLE notebooks
  DROP COLUMN updated_by_user_id,
  DROP COLUMN updated_at;
ALTER TABLE faults DROP COLUMN recorded_by_user_id;
ALTER TABLE loans
  DROP COLUMN returned_by_user_id,
  DROP COLUMN delivered_by_user_id;
ALTER TABLE reservations DROP COLUMN updated_by_user_id;
