-- Up Migration
CREATE TABLE users (
  id uuid PRIMARY KEY,
  email varchar(254) NOT NULL,
  password_hash text NOT NULL,
  role text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT users_email_unique UNIQUE (email),
  CONSTRAINT users_role_check CHECK (role IN ('STUDENT', 'ADMIN')),
  CONSTRAINT users_email_length_check CHECK (char_length(email) BETWEEN 3 AND 254)
);

-- Down Migration
DROP TABLE users;
