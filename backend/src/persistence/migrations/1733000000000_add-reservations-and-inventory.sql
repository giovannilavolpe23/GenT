-- Up Migration
CREATE TABLE student_profiles (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  first_name text NOT NULL,
  last_name text NOT NULL,
  course text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT student_profiles_course_check CHECK (
    course IN (
      '1°1', '1°2', '1°3', '1°4', '1°5', '1°6', '1°7', '1°8',
      '2°1', '2°2', '2°3', '2°4', '2°5', '2°6', '2°7', '2°8',
      '3°1', '3°2', '3°3', '3°4', '3°5', '3°6', '3°7', '3°8',
      '4°1', '4°2', '4°3', '4°4', '4°5', '4°6', '4°7',
      '5°1', '5°2', '5°3', '5°4', '5°5', '5°6', '5°7',
      '6°1', '6°2', '6°3', '6°4', '6°5', '6°7'
    )
  )
);

CREATE TABLE notebooks (
  number integer PRIMARY KEY,
  status text NOT NULL DEFAULT 'AVAILABLE',
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT notebooks_number_range_check CHECK (number BETWEEN 1 AND 50),
  CONSTRAINT notebooks_status_check CHECK (status IN ('AVAILABLE', 'OUT_OF_SERVICE'))
);

INSERT INTO notebooks (number)
SELECT generate_series(1, 50);

CREATE TABLE reservations (
  id uuid PRIMARY KEY,
  student_id uuid NOT NULL REFERENCES users(id),
  notebook_number integer NOT NULL REFERENCES notebooks(number),
  start_at timestamptz NOT NULL,
  end_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'CONFIRMED',
  reason text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT reservations_interval_check CHECK (end_at > start_at),
  CONSTRAINT reservations_status_check CHECK (
    status IN ('CONFIRMED', 'IN_USE', 'COMPLETED', 'CANCELLED', 'EXPIRED')
  )
);

CREATE INDEX reservations_student_interval_idx ON reservations (student_id, start_at, end_at);
CREATE INDEX reservations_notebook_interval_idx ON reservations (notebook_number, start_at, end_at);
CREATE INDEX reservations_status_deadline_idx ON reservations (status, start_at, end_at);

CREATE TABLE loans (
  id uuid PRIMARY KEY,
  reservation_id uuid NOT NULL REFERENCES reservations(id),
  student_id uuid NOT NULL REFERENCES users(id),
  notebook_number integer NOT NULL REFERENCES notebooks(number),
  delivered_at timestamptz NOT NULL,
  returned_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT loans_return_after_delivery_check CHECK (
    returned_at IS NULL OR returned_at >= delivered_at
  )
);

CREATE INDEX loans_active_notebook_idx ON loans (notebook_number) WHERE returned_at IS NULL;

ALTER TABLE reservations ADD COLUMN loan_id uuid REFERENCES loans(id);

CREATE TABLE faults (
  id uuid PRIMARY KEY,
  student_id uuid NOT NULL REFERENCES users(id),
  reservation_id uuid NOT NULL UNIQUE REFERENCES reservations(id),
  fault_type text NOT NULL,
  occurred_at timestamptz NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT faults_type_check CHECK (
    fault_type IN ('NO_SHOW', 'LATE_CANCELLATION', 'LATE_RETURN')
  )
);

CREATE INDEX faults_student_active_idx ON faults (student_id, active, occurred_at);

-- Down Migration
DROP TABLE faults;
ALTER TABLE reservations DROP COLUMN loan_id;
DROP TABLE loans;
DROP TABLE reservations;
DROP TABLE notebooks;
DROP TABLE student_profiles;
