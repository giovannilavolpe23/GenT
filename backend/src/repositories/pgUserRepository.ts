import type { Pool, PoolClient } from "pg";
import type { User } from "../domain/entities/user.js";
import { AppError } from "../domain/errors/appError.js";
import type { NewUser, UserRepository } from "./userRepository.js";

const INITIAL_ADMIN_LOCK_ID = 284731905;

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  role: "STUDENT" | "ADMIN";
  created_at: Date;
}

function mapUser(row: UserRow): User {
  return {
    id: row.id,
    email: row.email,
    passwordHash: row.password_hash,
    role: row.role,
    createdAt: row.created_at
  };
}

function isDuplicateEmailError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const pgError = error as { code?: string; constraint?: string };
  return pgError.code === "23505" && pgError.constraint === "users_email_unique";
}

function throwIfDuplicateEmail(error: unknown): never {
  if (isDuplicateEmailError(error)) {
    throw new AppError(
      409,
      "EMAIL_ALREADY_REGISTERED",
      "Ya existe una cuenta con ese email."
    );
  }
  throw error;
}

async function insertUser(client: Pool | PoolClient, input: NewUser): Promise<User> {
  try {
    const result = await client.query<UserRow>(
      `INSERT INTO users (id, email, password_hash, role)
       VALUES ($1, $2, $3, $4)
       RETURNING id, email, password_hash, role, created_at`,
      [input.id, input.email, input.passwordHash, input.role]
    );
    return mapUser(result.rows[0]);
  } catch (error) {
    throwIfDuplicateEmail(error);
  }
}

export class PgUserRepository implements UserRepository {
  constructor(private readonly pool: Pool) {}

  async createStudent(input: NewUser): Promise<User> {
    return insertUser(this.pool, input);
  }

  async findByEmail(email: string): Promise<User | null> {
    const result = await this.pool.query<UserRow>(
      `SELECT id, email, password_hash, role, created_at
       FROM users
       WHERE email = $1`,
      [email]
    );
    return result.rows[0] ? mapUser(result.rows[0]) : null;
  }

  async createInitialAdmin(input: NewUser): Promise<User> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock($1)", [INITIAL_ADMIN_LOCK_ID]);

      const existingAdmin = await client.query(
        "SELECT 1 FROM users WHERE role = 'ADMIN' LIMIT 1"
      );
      if (existingAdmin.rowCount && existingAdmin.rowCount > 0) {
        throw new AppError(
          409,
          "INITIAL_ADMIN_EXISTS",
          "Ya existe un administrador; el bootstrap solo puede ejecutarse una vez."
        );
      }

      const user = await insertUser(client, input);
      await client.query("COMMIT");
      return user;
    } catch (error) {
      await client.query("ROLLBACK");
      throwIfDuplicateEmail(error);
    } finally {
      client.release();
    }
  }
}
