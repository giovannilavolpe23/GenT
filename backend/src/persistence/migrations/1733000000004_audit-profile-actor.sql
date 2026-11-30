-- Up Migration
ALTER TABLE student_profiles
  ADD COLUMN IF NOT EXISTS updated_by_user_id uuid REFERENCES users(id);

-- Down Migration
ALTER TABLE student_profiles DROP COLUMN updated_by_user_id;
