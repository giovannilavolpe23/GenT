import { randomUUID } from "node:crypto";
import type { Pool, PoolClient, QueryResultRow } from "pg";
import { AppError } from "../domain/errors/appError.js";
import type {
  AdministrativeAudit,
  Fault,
  FaultType,
  Notebook,
  Reservation,
  StudentDiscipline,
  StudentProfile
} from "../domain/entities/resources.js";
import { calculateSuspensionEnd } from "../domain/policies/disciplinePolicy.js";
import {
  isNoShowDue,
  lateCancellationIsFault,
  lateReturnIsFault,
  isConsecutiveTurnTransition
} from "../domain/policies/reservationPolicy.js";
import type {
  AdminReservation,
  AdminStudent,
  AdminStudentSearch,
  CancelResult,
  DeliveryResult,
  FaultCorrection,
  NewReservation,
  ResourceRepository,
  ReturnResult
} from "./resourceRepository.js";

interface ProfileRow extends QueryResultRow {
  user_id: string;
  first_name: string;
  last_name: string;
  course: string;
}

interface ReservationRow extends QueryResultRow {
  id: string;
  student_id: string;
  notebook_number: number;
  start_at: Date;
  end_at: Date;
  status: Reservation["status"];
  reason: string | null;
  loan_id: string | null;
  created_at: Date;
  plus_available?: boolean;
}

interface LoanRow extends QueryResultRow {
  id: string;
  reservation_id: string;
  student_id: string;
  notebook_number: number;
  status: "ACTIVE" | "CLOSED";
  delivered_at: Date;
  returned_at: Date | null;
  plus_activated?: boolean;
}

interface FaultRow extends QueryResultRow {
  id: string;
  student_id: string;
  reservation_id: string;
  fault_type: FaultType;
  occurred_at: Date;
  active: boolean;
}

interface AuditRow extends QueryResultRow {
  id: string;
  actor_user_id: string | null;
  operation: string;
  entity_type: "FAULT" | "SUSPENSION";
  entity_id: string;
  before_value: Record<string, unknown> | null;
  after_value: Record<string, unknown> | null;
  reason: string | null;
  created_at: Date;
}

interface NotebookRow extends QueryResultRow {
  number: number;
  status: Notebook["status"];
}

function mapProfile(row: ProfileRow): StudentProfile {
  return {
    userId: row.user_id,
    firstName: row.first_name,
    lastName: row.last_name,
    course: row.course
  };
}

function mapReservation(row: ReservationRow, plusAvailable = row.plus_available ?? false): Reservation {
  return {
    id: row.id,
    studentId: row.student_id,
    notebookNumber: row.notebook_number,
    startAt: row.start_at,
    endAt: row.end_at,
    status: row.status,
    reason: row.reason,
    loanId: row.loan_id,
    createdAt: row.created_at,
    plusAvailable
  };
}

function mapLoan(row: LoanRow): {
  id: string;
  reservationId: string;
  studentId: string;
  notebookNumber: number;
  status: "ACTIVE" | "CLOSED";
  deliveredAt: Date;
  returnedAt: Date | null;
  plusActivated: boolean;
} {
  return {
    id: row.id,
    reservationId: row.reservation_id,
    studentId: row.student_id,
    notebookNumber: row.notebook_number,
    status: row.status,
    deliveredAt: row.delivered_at,
    returnedAt: row.returned_at,
    plusActivated: row.plus_activated ?? false
  };
}

function mapFault(row: FaultRow): Fault {
  return {
    id: row.id,
    studentId: row.student_id,
    reservationId: row.reservation_id,
    type: row.fault_type,
    occurredAt: row.occurred_at,
    active: row.active
  };
}

function mapAudit(row: AuditRow): AdministrativeAudit {
  return {
    id: row.id,
    actorId: row.actor_user_id,
    operation: row.operation,
    entityType: row.entity_type,
    entityId: row.entity_id,
    beforeValue: row.before_value,
    afterValue: row.after_value,
    reason: row.reason,
    createdAt: row.created_at
  };
}

async function inTransaction<T>(pool: Pool, action: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await action(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function inReadTransaction<T>(
  pool: Pool,
  action: (client: PoolClient) => Promise<T>
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const result = await action(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function lockInventory(client: PoolClient): Promise<NotebookRow[]> {
  const result = await client.query<NotebookRow>(
    "SELECT number, status FROM notebooks ORDER BY number FOR UPDATE"
  );
  return result.rows;
}

async function lockStudent(client: PoolClient, studentId: string): Promise<void> {
  const result = await client.query(
    "SELECT id FROM users WHERE id = $1 FOR UPDATE",
    [studentId]
  );
  if (result.rowCount !== 1) {
    throw new AppError(404, "STUDENT_NOT_FOUND", "No se encontró el estudiante.");
  }
}

async function databaseNow(client: PoolClient): Promise<Date> {
  const result = await client.query<{ now: Date }>("SELECT clock_timestamp() AS now");
  return result.rows[0].now;
}

async function insertFault(
  client: PoolClient,
  studentId: string,
  reservationId: string,
  faultType: FaultType,
  occurredAt: Date,
  recordedByUserId: string | null
): Promise<void> {
  const faultId = randomUUID();
  await client.query(
    `INSERT INTO faults (id, student_id, reservation_id, fault_type, occurred_at, recorded_by_user_id)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [faultId, studentId, reservationId, faultType, occurredAt, recordedByUserId]
  );
  await recalculateSuspension(client, studentId, recordedByUserId);
  await insertAdministrativeAudit(client, {
    studentId,
    actorId: recordedByUserId,
    entityType: "FAULT",
    entityId: faultId,
    operation: "FAULT_RECORDED",
    beforeValue: null,
    afterValue: {
      reservationId,
      type: faultType,
      occurredAt: occurredAt.toISOString(),
      active: true
    },
    reason: null
  });
}

async function insertAdministrativeAudit(
  client: PoolClient,
  input: {
    studentId: string;
    actorId: string | null;
    entityType: "FAULT" | "SUSPENSION";
    entityId: string;
    operation: string;
    beforeValue: Record<string, unknown> | null;
    afterValue: Record<string, unknown> | null;
    reason: string | null;
  }
): Promise<void> {
  await client.query(
    `INSERT INTO administrative_audit (
       id, subject_user_id, actor_user_id, entity_type, entity_id, operation,
       before_value, after_value, reason
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9)`,
    [
      randomUUID(),
      input.studentId,
      input.actorId,
      input.entityType,
      input.entityId,
      input.operation,
      input.beforeValue === null ? null : JSON.stringify(input.beforeValue),
      input.afterValue === null ? null : JSON.stringify(input.afterValue),
      input.reason
    ]
  );
}

async function recalculateSuspension(
  client: PoolClient,
  studentId: string,
  actorId: string | null
): Promise<void> {
  const faults = await client.query<{ occurred_at: Date }>(
    `SELECT occurred_at FROM faults
     WHERE student_id = $1 AND active = true
     ORDER BY occurred_at, id`,
    [studentId]
  );
  const suspendedUntil = calculateSuspensionEnd(
    faults.rows.map((fault) => ({ occurredAt: fault.occurred_at }))
  );
  const previous = await client.query<{ suspended_until: Date | null }>(
    `SELECT suspended_until FROM suspension_adjustments WHERE student_id = $1 FOR UPDATE`,
    [studentId]
  );
  const previousValue = previous.rows[0]?.suspended_until ?? null;
  await client.query(
    `INSERT INTO suspension_adjustments (
       student_id, suspended_until, source, updated_at, updated_by_user_id
     )
     VALUES ($1, $2, 'FAULTS', clock_timestamp(), $3)
     ON CONFLICT (student_id) DO UPDATE
     SET suspended_until = EXCLUDED.suspended_until,
         source = 'FAULTS',
         updated_at = EXCLUDED.updated_at,
         updated_by_user_id = EXCLUDED.updated_by_user_id`,
    [studentId, suspendedUntil, actorId]
  );
  await insertAdministrativeAudit(client, {
    studentId,
    actorId,
    entityType: "SUSPENSION",
    entityId: studentId,
    operation: "SUSPENSION_RECALCULATED",
    beforeValue: { suspendedUntil: previousValue?.toISOString() ?? null },
    afterValue: { suspendedUntil: suspendedUntil?.toISOString() ?? null },
    reason: null
  });
}

function deadlineSql(alias: string): string {
  return `(CASE WHEN ${alias}.end_at - ${alias}.start_at = interval '15 minutes'
    THEN ${alias}.end_at ELSE ${alias}.start_at + interval '20 minutes' END)`;
}

export class PgResourceRepository implements ResourceRepository {
  constructor(private readonly pool: Pool) {}

  async getProfile(studentId: string): Promise<StudentProfile | null> {
    const result = await this.pool.query<ProfileRow>(
      `SELECT user_id, first_name, last_name, course
       FROM student_profiles WHERE user_id = $1`,
      [studentId]
    );
    return result.rows[0] ? mapProfile(result.rows[0]) : null;
  }

  async saveProfile(profile: StudentProfile): Promise<StudentProfile> {
    const result = await this.pool.query<ProfileRow>(
      `INSERT INTO student_profiles (user_id, first_name, last_name, course, updated_by_user_id)
       VALUES ($1, $2, $3, $4, $1)
       ON CONFLICT (user_id) DO UPDATE
       SET first_name = EXCLUDED.first_name,
           last_name = EXCLUDED.last_name,
           course = EXCLUDED.course,
           updated_at = clock_timestamp(),
           updated_by_user_id = EXCLUDED.updated_by_user_id
       RETURNING user_id, first_name, last_name, course`,
      [profile.userId, profile.firstName, profile.lastName, profile.course]
    );
    return mapProfile(result.rows[0]);
  }

  async createReservation(input: NewReservation): Promise<Reservation> {
    return inTransaction(this.pool, async (client) => {
      const notebooks = await lockInventory(client);
      await lockStudent(client, input.studentId);
      const now = await databaseNow(client);

      const profile = await client.query<{ plus_pending: boolean }>(
        "SELECT plus_pending FROM student_profiles WHERE user_id = $1",
        [input.studentId]
      );
      if (profile.rowCount !== 1) {
        throw new AppError(409, "PROFILE_REQUIRED", "Completá tu perfil antes de reservar.");
      }

      const suspension = await client.query<{ suspended_until: Date | null }>(
        "SELECT suspended_until FROM suspension_adjustments WHERE student_id = $1",
        [input.studentId]
      );
      if (suspension.rows[0]?.suspended_until && suspension.rows[0].suspended_until > now) {
        throw new AppError(409, "STUDENT_SUSPENDED", "No podés reservar mientras tu suspensión esté activa.");
      }

      const active = await client.query(
        `SELECT count(*)::int AS count
         FROM reservations
         WHERE student_id = $1 AND status IN ('CONFIRMED', 'IN_USE')`,
        [input.studentId]
      );
      if (active.rows[0].count >= 2) {
        throw new AppError(409, "ACTIVE_RESERVATION_LIMIT", "Ya tenés dos reservas pendientes o en curso.");
      }

      const overlap = await client.query(
        `SELECT 1 FROM reservations
         WHERE student_id = $1
           AND status IN ('CONFIRMED', 'IN_USE')
           AND start_at < $3 AND end_at > $2
         LIMIT 1`,
        [input.studentId, input.startAt, input.endAt]
      );
      if (overlap.rowCount) {
        throw new AppError(409, "STUDENT_RESERVATION_OVERLAP", "No podés tener reservas propias superpuestas.");
      }

      const adjacent = await client.query<ReservationRow>(
        `SELECT id, student_id, notebook_number, start_at, end_at, status, reason, loan_id, created_at
         FROM reservations
         WHERE student_id = $1
           AND status IN ('CONFIRMED', 'IN_USE', 'COMPLETED')
         ORDER BY start_at, id
         FOR UPDATE`,
        [input.studentId]
      );

      let continuousLoanId: string | null = null;
      let selectedNumber: number | null = null;
      for (const existing of adjacent.rows) {
        const isExistingFirst = existing.start_at.getTime() <= input.startAt.getTime();
        const pair = isExistingFirst
          ? {
              first: { startAt: existing.start_at, endAt: existing.end_at },
              second: { startAt: input.startAt, endAt: input.endAt }
            }
          : {
              first: { startAt: input.startAt, endAt: input.endAt },
              second: { startAt: existing.start_at, endAt: existing.end_at }
            };
        if (!isConsecutiveTurnTransition(
          { startAt: pair.first.startAt, endAt: pair.first.endAt },
          { startAt: pair.second.startAt, endAt: pair.second.endAt }
        )) continue;

        if (!existing.loan_id) continue;
        const loanResult = await client.query<LoanRow>(
          `SELECT id, reservation_id, student_id, notebook_number, status, delivered_at,
                  returned_at, plus_activated
           FROM loans WHERE id = $1 FOR UPDATE`,
          [existing.loan_id]
        );
        const loan = loanResult.rows[0];
        const hasActiveLinkedLoan = loan?.status === "ACTIVE" &&
          loan.returned_at === null &&
          loan.student_id === input.studentId &&
          loan.notebook_number === existing.notebook_number;
        if (!hasActiveLinkedLoan) {
          if (existing.status === "CONFIRMED" && this.isDue(existing, now)) continue;
          continue;
        }

        const notebook = notebooks.find((item) => item.number === existing.notebook_number);
        if (!notebook || notebook.status !== "AVAILABLE") {
          throw new AppError(409, "NO_NOTEBOOK_AVAILABLE", "La notebook del préstamo continuo no está disponible.");
        }
        const conflict = await client.query(
          `SELECT 1
           FROM reservations r
           WHERE r.id <> $1
             AND r.notebook_number = $2
             AND r.status IN ('CONFIRMED', 'IN_USE')
             AND r.start_at < $4 AND r.end_at > $3
           LIMIT 1`,
          [existing.id, existing.notebook_number, input.startAt, input.endAt]
        );
        if (conflict.rowCount) {
          throw new AppError(409, "NO_NOTEBOOK_AVAILABLE", "La notebook del préstamo continuo tiene conflicto de disponibilidad.");
        }

        selectedNumber = existing.notebook_number;
        continuousLoanId = loan.id;
        break;
      }

      if (selectedNumber === null) {
        for (const notebook of notebooks) {
          if (notebook.status !== "AVAILABLE") continue;
          const conflict = await client.query(
            `SELECT 1
             FROM reservations r
             WHERE r.notebook_number = $1
               AND r.status IN ('CONFIRMED', 'IN_USE')
               AND r.start_at < $3 AND r.end_at > $2
             UNION ALL
             SELECT 1
             FROM loans l
             WHERE l.notebook_number = $1 AND l.status = 'ACTIVE' AND l.returned_at IS NULL
             LIMIT 1`,
            [notebook.number, input.startAt, input.endAt]
          );
          if (!conflict.rowCount) {
            selectedNumber = notebook.number;
            break;
          }
        }
      }
      if (selectedNumber === null) {
        throw new AppError(409, "NO_NOTEBOOK_AVAILABLE", "No hay notebooks disponibles para ese intervalo.");
      }

      const status = continuousLoanId && input.startAt <= now ? "IN_USE" : "CONFIRMED";
      const result = await client.query<ReservationRow>(
        `INSERT INTO reservations (id, student_id, notebook_number, start_at, end_at, status, loan_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id, student_id, notebook_number, start_at, end_at, status, reason, loan_id, created_at`,
        [input.id, input.studentId, selectedNumber, input.startAt, input.endAt, status, continuousLoanId]
      );
      const nextReservation = await client.query<{ id: string }>(
        `SELECT id FROM reservations
         WHERE student_id = $1 AND status IN ('CONFIRMED', 'IN_USE')
         ORDER BY start_at, id
         LIMIT 1`,
        [input.studentId]
      );
      return mapReservation(
        result.rows[0],
        profile.rows[0].plus_pending && nextReservation.rows[0]?.id === result.rows[0].id
      );
    });
  }

  async listOwnReservations(studentId: string): Promise<Reservation[]> {
    const result = await this.pool.query<ReservationRow>(
      `SELECT r.id, r.student_id, r.notebook_number, r.start_at, r.end_at, r.status, r.reason,
              r.loan_id, r.created_at,
              (p.plus_pending AND r.id = (
                SELECT r2.id FROM reservations r2
                WHERE r2.student_id = r.student_id AND r2.status IN ('CONFIRMED', 'IN_USE')
                ORDER BY r2.start_at, r2.id LIMIT 1
              )) AS plus_available
       FROM reservations r
       JOIN student_profiles p ON p.user_id = r.student_id
       WHERE r.student_id = $1
       ORDER BY r.start_at DESC, r.id`,
      [studentId]
    );
    return result.rows.map((row) => mapReservation(row));
  }

  async listAdminReservations(): Promise<AdminReservation[]> {
    const result = await this.pool.query<ReservationRow & {
      email: string;
      first_name: string | null;
      last_name: string | null;
      course: string | null;
      loan_status: "ACTIVE" | "CLOSED" | null;
    }>(
      `SELECT r.id, r.student_id, r.notebook_number, r.start_at, r.end_at, r.status, r.reason,
              r.loan_id, r.created_at,
              (p.plus_pending AND r.id = (
                SELECT r2.id FROM reservations r2
                WHERE r2.student_id = r.student_id AND r2.status IN ('CONFIRMED', 'IN_USE')
                ORDER BY r2.start_at, r2.id LIMIT 1
              )) AS plus_available, u.email,
              p.first_name, p.last_name, p.course, l.status AS loan_status
       FROM reservations r
       JOIN users u ON u.id = r.student_id
       LEFT JOIN student_profiles p ON p.user_id = r.student_id
       LEFT JOIN loans l ON l.id = r.loan_id
       ORDER BY r.start_at DESC, r.id`
    );
    return result.rows.map((row) => ({
      ...mapReservation(row),
      studentEmail: row.email,
      firstName: row.first_name,
      lastName: row.last_name,
      course: row.course,
      loanStatus: row.loan_id === null ? null : row.loan_status!
    }));
  }

  async searchAdminStudents(search: AdminStudentSearch): Promise<AdminStudent[]> {
    const values: string[] = [];
    const conditions: string[] = ["u.role = 'STUDENT'"];

    if (search.lastName !== undefined) {
      values.push(`%${search.lastName.replace(/[\\%_]/g, "\\$&")}%`);
      conditions.push(`p.last_name ILIKE $${values.length} ESCAPE E'\\\\'`);
    }
    if (search.course !== undefined) {
      values.push(`%${search.course.replace(/[\\%_]/g, "\\$&")}%`);
      conditions.push(`p.course ILIKE $${values.length} ESCAPE E'\\\\'`);
    }

    const result = await this.pool.query<{
      user_id: string;
      email: string;
      first_name: string | null;
      last_name: string | null;
      course: string | null;
    }>(
      `SELECT u.id AS user_id, u.email, p.first_name, p.last_name, p.course
       FROM users u
       LEFT JOIN student_profiles p ON p.user_id = u.id
       WHERE ${conditions.join(" AND ")}
       ORDER BY p.last_name NULLS LAST, p.first_name NULLS LAST, u.id`,
      values
    );
    return result.rows.map((row) => ({
      userId: row.user_id,
      email: row.email,
      firstName: row.first_name,
      lastName: row.last_name,
      course: row.course
    }));
  }

  async listNotebooks(): Promise<Notebook[]> {
    const result = await this.pool.query<NotebookRow>(
      "SELECT number, status FROM notebooks ORDER BY number"
    );
    return result.rows.map((row) => ({ number: row.number, status: row.status }));
  }

  async getOwnDiscipline(studentId: string): Promise<StudentDiscipline> {
    return inReadTransaction(this.pool, async (client) => {
      const discipline = await this.loadDiscipline(client, studentId);
      if (!discipline) {
        throw new AppError(404, "STUDENT_NOT_FOUND", "No se encontró el estudiante.");
      }
      return discipline;
    });
  }

  async getAdminDiscipline(studentId: string) {
    return inReadTransaction(this.pool, async (client) => {
      const discipline = await this.loadDiscipline(client, studentId);
      if (!discipline) return null;
      const audit = await client.query<AuditRow>(
        `SELECT id, actor_user_id, operation, entity_type, entity_id, before_value,
                after_value, reason, created_at
         FROM administrative_audit
         WHERE subject_user_id = $1
         ORDER BY created_at DESC, id DESC`,
        [studentId]
      );
      return { ...discipline, audit: audit.rows.map(mapAudit) };
    });
  }

  async updateFault(
    faultId: string,
    correction: FaultCorrection,
    adminId: string,
    reason: string | null
  ): Promise<string> {
    const initial = await this.pool.query<{ student_id: string }>(
      "SELECT student_id FROM faults WHERE id = $1",
      [faultId]
    );
    if (!initial.rows[0]) {
      throw new AppError(404, "FAULT_NOT_FOUND", "No se encontró la falta.");
    }
    const studentId = initial.rows[0].student_id;

    return inTransaction(this.pool, async (client) => {
      await lockStudent(client, studentId);
      const current = await client.query<FaultRow>(
        `SELECT id, student_id, reservation_id, fault_type, occurred_at, active
         FROM faults WHERE id = $1 FOR UPDATE`,
        [faultId]
      );
      const fault = current.rows[0];
      if (!fault || fault.student_id !== studentId) {
        throw new AppError(404, "FAULT_NOT_FOUND", "No se encontró la falta.");
      }

      const next = {
        type: correction.type ?? fault.fault_type,
        occurredAt: correction.occurredAt ?? fault.occurred_at,
        active: correction.active ?? fault.active
      };
      await client.query(
        `UPDATE faults
         SET fault_type = $2, occurred_at = $3, active = $4
         WHERE id = $1`,
        [faultId, next.type, next.occurredAt, next.active]
      );
      await insertAdministrativeAudit(client, {
        studentId,
        actorId: adminId,
        entityType: "FAULT",
        entityId: faultId,
        operation: next.active ? "FAULT_CORRECTED" : "FAULT_RETIRED",
        beforeValue: {
          type: fault.fault_type,
          occurredAt: fault.occurred_at.toISOString(),
          active: fault.active
        },
        afterValue: {
          type: next.type,
          occurredAt: next.occurredAt.toISOString(),
          active: next.active
        },
        reason
      });
      await recalculateSuspension(client, studentId, adminId);
      return studentId;
    });
  }

  async adjustSuspension(
    studentId: string,
    suspendedUntil: Date | null,
    adminId: string,
    reason: string | null
  ): Promise<void> {
    await inTransaction(this.pool, async (client) => {
      await lockStudent(client, studentId);
      const student = await client.query(
        "SELECT id FROM users WHERE id = $1 AND role = 'STUDENT'",
        [studentId]
      );
      if (student.rowCount !== 1) {
        throw new AppError(404, "STUDENT_NOT_FOUND", "No se encontró el estudiante.");
      }
      const current = await client.query<{ suspended_until: Date | null }>(
        `SELECT suspended_until FROM suspension_adjustments
         WHERE student_id = $1 FOR UPDATE`,
        [studentId]
      );
      const previous = current.rows[0]?.suspended_until ?? null;
      await client.query(
        `INSERT INTO suspension_adjustments (
           student_id, suspended_until, source, updated_at, updated_by_user_id
         )
         VALUES ($1, $2, 'ADMIN', clock_timestamp(), $3)
         ON CONFLICT (student_id) DO UPDATE
         SET suspended_until = EXCLUDED.suspended_until,
             source = 'ADMIN',
             updated_at = EXCLUDED.updated_at,
             updated_by_user_id = EXCLUDED.updated_by_user_id`,
        [studentId, suspendedUntil, adminId]
      );
      await insertAdministrativeAudit(client, {
        studentId,
        actorId: adminId,
        entityType: "SUSPENSION",
        entityId: studentId,
        operation: "SUSPENSION_ADJUSTED",
        beforeValue: { suspendedUntil: previous?.toISOString() ?? null },
        afterValue: { suspendedUntil: suspendedUntil?.toISOString() ?? null },
        reason
      });
    });
  }

  async cancelReservation(reservationId: string, studentId: string): Promise<CancelResult> {
    const initial = await this.pool.query<ReservationRow>(
      `SELECT id, student_id, notebook_number, start_at, end_at, status, reason, loan_id, created_at
       FROM reservations WHERE id = $1`,
      [reservationId]
    );
    if (!initial.rows[0] || initial.rows[0].student_id !== studentId) {
      throw new AppError(404, "RESERVATION_NOT_FOUND", "No se encontró la reserva.");
    }

    return inTransaction(this.pool, async (client) => {
      await lockInventory(client);
      await lockStudent(client, studentId);
      const locked = await client.query<ReservationRow>(
        `SELECT id, student_id, notebook_number, start_at, end_at, status, reason, loan_id, created_at
         FROM reservations WHERE id = $1 FOR UPDATE`,
        [reservationId]
      );
      const row = locked.rows[0];
      if (!row || row.student_id !== studentId) {
        throw new AppError(404, "RESERVATION_NOT_FOUND", "No se encontró la reserva.");
      }
      if (row.status !== "CONFIRMED") {
        throw new AppError(409, "RESERVATION_NOT_CANCELLABLE", "Solo se puede cancelar una reserva sin entrega.");
      }
      if (row.loan_id) {
        await client.query(
          `SELECT id FROM loans WHERE id = $1 FOR UPDATE`,
          [row.loan_id]
        );
      }

      const now = await databaseNow(client);
      const profile = await client.query<{ plus_pending: boolean }>(
        "SELECT plus_pending FROM student_profiles WHERE user_id = $1",
        [studentId]
      );
      if (this.isDue(row, now)) {
        const activeLoan = row.loan_id
          ? await client.query(
              `SELECT 1 FROM loans
               WHERE id = $1 AND status = 'ACTIVE' AND returned_at IS NULL
               FOR UPDATE`,
              [row.loan_id]
            )
          : { rowCount: 0 };
        const expired = await this.expireLockedReservation(client, row, now, activeLoan.rowCount === 0);
        return { kind: "EXPIRED", reservation: expired };
      }

      const isFault = lateCancellationIsFault(row.start_at, now);
      const result = await client.query<ReservationRow>(
        `UPDATE reservations
         SET status = 'CANCELLED', reason = 'MANUAL_CANCELLATION',
             loan_id = NULL,
             updated_at = $2, updated_by_user_id = $3
         WHERE id = $1
         RETURNING id, student_id, notebook_number, start_at, end_at, status, reason, loan_id, created_at`,
        [reservationId, now, studentId]
      );
      if (isFault) {
        await insertFault(client, studentId, reservationId, "LATE_CANCELLATION", now, studentId);
      }
      return {
        kind: "CANCELLED",
        reservation: mapReservation(result.rows[0], false)
      };
    });
  }

  async deliverReservation(
    reservationId: string,
    adminId: string,
    activatePlus = false
  ): Promise<DeliveryResult> {
    const initial = await this.pool.query<ReservationRow>(
      `SELECT id, student_id, notebook_number, start_at, end_at, status, reason, loan_id, created_at
       FROM reservations WHERE id = $1`,
      [reservationId]
    );
    if (!initial.rows[0]) {
      throw new AppError(404, "RESERVATION_NOT_FOUND", "No se encontró la reserva.");
    }
    const { student_id: studentId } = initial.rows[0];

    return inTransaction(this.pool, async (client) => {
      const inventory = await lockInventory(client);
      await lockStudent(client, studentId);
      const profile = await client.query<{ plus_pending: boolean }>(
        "SELECT plus_pending FROM student_profiles WHERE user_id = $1 FOR UPDATE",
        [studentId]
      );
      const result = await client.query<ReservationRow>(
        `SELECT id, student_id, notebook_number, start_at, end_at, status, reason, loan_id, created_at
         FROM reservations WHERE id = $1 FOR UPDATE`,
        [reservationId]
      );
      const reservation = result.rows[0];
      if (!reservation || reservation.student_id !== studentId) {
        throw new AppError(404, "RESERVATION_NOT_FOUND", "No se encontró la reserva.");
      }
      if (reservation.status !== "CONFIRMED") {
        throw new AppError(409, "RESERVATION_NOT_DELIVERABLE", "La reserva ya no admite una entrega.");
      }
      const now = await databaseNow(client);
      const linkedLoan = reservation.loan_id
        ? await client.query<LoanRow>(
            `SELECT id, reservation_id, student_id, notebook_number, status, delivered_at,
                    returned_at, plus_activated
             FROM loans WHERE id = $1 FOR UPDATE`,
            [reservation.loan_id]
          )
        : null;
      const loan = linkedLoan?.rows[0];
      const hasActiveLinkedLoan = loan?.status === "ACTIVE" &&
        loan.returned_at === null &&
        loan.student_id === studentId &&
        loan.notebook_number === reservation.notebook_number;
      if (this.isDue(reservation, now) && !hasActiveLinkedLoan) {
        const expired = await this.expireLockedReservation(client, reservation, now);
        return { kind: "EXPIRED", reservation: expired };
      }
      if (activatePlus && !profile.rows[0]?.plus_pending) {
        throw new AppError(409, "PLUS_NOT_AVAILABLE", "El estudiante no tiene un plus pendiente.");
      }
      if (activatePlus) {
        const nextReservation = await client.query<{ id: string }>(
          `SELECT id FROM reservations
           WHERE student_id = $1 AND status IN ('CONFIRMED', 'IN_USE')
           ORDER BY start_at, id
           LIMIT 1`,
          [studentId]
        );
        if (nextReservation.rows[0]?.id !== reservationId) {
          throw new AppError(409, "PLUS_NOT_AVAILABLE", "El plus corresponde a la próxima reserva del estudiante.");
        }
      }

      const notebook = inventory.find((item) => item.number === reservation.notebook_number);
      if (!notebook || notebook.status !== "AVAILABLE") {
        throw new AppError(409, "NOTEBOOK_UNAVAILABLE", "La notebook asignada no está disponible.");
      }

      if (hasActiveLinkedLoan && loan) {
        if (activatePlus) {
          throw new AppError(409, "PLUS_NOT_ACTIVATABLE", "Una reserva continua no registra una nueva entrega física.");
        }
        if (now.getTime() < reservation.start_at.getTime()) {
          throw new AppError(409, "RESERVATION_NOT_DELIVERABLE", "La reserva continua aún no comenzó.");
        }
        await client.query(
          `UPDATE reservations
           SET status = 'IN_USE', updated_at = $2, updated_by_user_id = $3
           WHERE id = $1`,
          [reservationId, now, adminId]
        );
        return { kind: "DELIVERED", loan: mapLoan(loan) };
      }

      const adjacentToDelivery = await client.query<ReservationRow>(
        `SELECT id, student_id, notebook_number, start_at, end_at, status, reason, loan_id, created_at
         FROM reservations
         WHERE student_id = $1
           AND notebook_number = $2
           AND status IN ('CONFIRMED', 'IN_USE', 'COMPLETED')
           AND loan_id IS NULL
         ORDER BY start_at, id
         FOR UPDATE`,
        [studentId, reservation.notebook_number]
      );
      const loanId = randomUUID();
      const loanResult = await client.query<LoanRow>(
        `INSERT INTO loans (
           id, reservation_id, student_id, notebook_number, delivered_at, delivered_by_user_id,
           plus_activated
         )
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           RETURNING id, reservation_id, student_id, notebook_number, status, delivered_at,
                     returned_at, plus_activated`,
          [loanId, reservation.id, studentId, reservation.notebook_number, now, adminId, activatePlus]
      );
      for (const adjacent of adjacentToDelivery.rows) {
        if (adjacent.status === "CONFIRMED" && this.isDue(adjacent, now)) continue;
        const pair = adjacent.start_at.getTime() <= reservation.start_at.getTime()
          ? {
              first: { startAt: adjacent.start_at, endAt: adjacent.end_at },
              second: { startAt: reservation.start_at, endAt: reservation.end_at }
            }
          : {
              first: { startAt: reservation.start_at, endAt: reservation.end_at },
              second: { startAt: adjacent.start_at, endAt: adjacent.end_at }
            };
        if (!isConsecutiveTurnTransition(pair.first, pair.second)) continue;
        await client.query(
          `UPDATE reservations
           SET loan_id = $2,
               status = CASE WHEN $3::timestamptz >= start_at AND status = 'CONFIRMED' THEN 'IN_USE' ELSE status END,
               updated_at = $4,
               updated_by_user_id = $5
           WHERE id = $1`,
          [adjacent.id, loanId, now, now, adminId]
        );
      }
      await client.query(
        `UPDATE reservations
         SET status = 'IN_USE', loan_id = $2, updated_at = $3, updated_by_user_id = $4
         WHERE id = $1`,
        [reservationId, loanId, now, adminId]
      );
      return {
        kind: "DELIVERED",
        loan: {
          id: loanResult.rows[0].id,
          reservationId: loanResult.rows[0].reservation_id,
          studentId: loanResult.rows[0].student_id,
          notebookNumber: loanResult.rows[0].notebook_number,
          status: loanResult.rows[0].status,
          deliveredAt: loanResult.rows[0].delivered_at,
          returnedAt: loanResult.rows[0].returned_at,
          plusActivated: loanResult.rows[0].plus_activated ?? false
        }
      };
    });
  }

  async returnLoan(
    loanId: string,
    markNotebookOutOfService: boolean,
    adminId: string
  ): Promise<ReturnResult> {
    const initial = await this.pool.query<LoanRow>(
      `SELECT id, reservation_id, student_id, notebook_number, status, delivered_at,
              returned_at, plus_activated
       FROM loans WHERE id = $1`,
      [loanId]
    );
    if (!initial.rows[0]) {
      throw new AppError(404, "LOAN_NOT_FOUND", "No se encontró el préstamo.");
    }
    const initialLoan = initial.rows[0];

    return inTransaction(this.pool, async (client) => {
      const inventory = await lockInventory(client);
      const affectedRows = markNotebookOutOfService
        ? await client.query<ReservationRow>(
          `SELECT id, student_id, notebook_number, start_at, end_at, status, reason, loan_id, created_at
           FROM reservations
           WHERE notebook_number = $1 AND status = 'CONFIRMED' AND start_at > clock_timestamp()
           ORDER BY student_id, id`,
          [initialLoan.notebook_number]
        )
        : { rows: [] as ReservationRow[] };
      const linkedRows = await client.query<ReservationRow>(
        `SELECT id, student_id, notebook_number, start_at, end_at, status, reason, loan_id, created_at
         FROM reservations WHERE loan_id = $1
         ORDER BY start_at, id`,
        [loanId]
      );
      const currentValidRows = linkedRows.rows.filter(
        (row) => row.status === "IN_USE" || row.status === "COMPLETED"
      );
      const currentLastRow = currentValidRows.length
        ? currentValidRows.reduce(
            (latest, row) => row.end_at.getTime() > latest.end_at.getTime() ? row : latest,
            currentValidRows[0]
          )
        : linkedRows.rows[0];
      if (!currentLastRow) {
        throw new AppError(404, "LOAN_NOT_FOUND", "No se encontró el préstamo.");
      }
      const nextReservationResult = await client.query<ReservationRow>(
        `SELECT id, student_id, notebook_number, start_at, end_at, status, reason, loan_id, created_at
         FROM reservations
         WHERE notebook_number = $1
           AND student_id <> $2
           AND loan_id IS DISTINCT FROM $3
           AND status IN ('CONFIRMED', 'IN_USE')
           AND start_at >= $4
         ORDER BY start_at, id
         LIMIT 1`,
        [
          initialLoan.notebook_number,
          initialLoan.student_id,
          loanId,
          initialLoan.delivered_at
        ]
      );
      const nextReservation = nextReservationResult.rows[0] ?? null;

      const studentIds = [...new Set([
        initialLoan.student_id,
        ...affectedRows.rows.map((row) => row.student_id),
        ...linkedRows.rows.map((row) => row.student_id),
        ...(nextReservation ? [nextReservation.student_id] : [])
      ])].sort();
      for (const studentId of studentIds) {
        await lockStudent(client, studentId);
      }

      const reservationIds = [...new Set([
        initialLoan.reservation_id,
        ...affectedRows.rows.map((row) => row.id),
        ...linkedRows.rows.map((row) => row.id),
        ...(nextReservation ? [nextReservation.id] : [])
      ])].sort();
      const lockedReservations = new Map<string, ReservationRow>();
      for (const reservationId of reservationIds) {
        const locked = await client.query<ReservationRow>(
          `SELECT id, student_id, notebook_number, start_at, end_at, status, reason, loan_id, created_at
           FROM reservations WHERE id = $1 FOR UPDATE`,
          [reservationId]
        );
        if (locked.rows[0]) lockedReservations.set(reservationId, locked.rows[0]);
      }
      const reservation = lockedReservations.get(initialLoan.reservation_id);
      const loans = await client.query<LoanRow>(
        `SELECT id, reservation_id, student_id, notebook_number, status, delivered_at,
                returned_at, plus_activated
         FROM loans WHERE id = $1 FOR UPDATE`,
        [loanId]
      );
      const loan = loans.rows[0];
      if (!loan || !reservation) {
        throw new AppError(404, "LOAN_NOT_FOUND", "No se encontró el préstamo.");
      }
      if (
        loan.status !== "ACTIVE" ||
        loan.returned_at ||
        !["IN_USE", "COMPLETED"].includes(reservation.status) ||
        reservation.loan_id !== loanId
      ) {
        throw new AppError(409, "LOAN_ALREADY_CLOSED", "El préstamo ya está cerrado.");
      }

      const now = await databaseNow(client);
      const validLinkedRows = linkedRows.rows
        .map((row) => lockedReservations.get(row.id) ?? row)
        .filter((row) =>
          row.status === "IN_USE" ||
          row.status === "COMPLETED" ||
          (row.status === "CONFIRMED" && row.start_at <= now)
        );
      const lastValidRow = validLinkedRows.length
        ? validLinkedRows.reduce(
            (latest, row) => row.end_at.getTime() > latest.end_at.getTime() ? row : latest,
            validLinkedRows[0]
          )
        : reservation;
      const lastValidEndAt = lastValidRow.end_at;
      const faultCreated = lateReturnIsFault(lastValidEndAt, now, loan.plus_activated ?? false);
      const compensationGranted = Boolean(
        nextReservation &&
        lockedReservations.has(nextReservation.id) &&
        nextReservation.start_at < now &&
        lateReturnIsFault(lastValidEndAt, now)
      );
      const updatedLoan = await client.query<LoanRow>(
        `UPDATE loans
         SET returned_at = $2, status = 'CLOSED', returned_by_user_id = $3
         WHERE id = $1
         RETURNING id, reservation_id, student_id, notebook_number, status, delivered_at,
                   returned_at, plus_activated`,
        [loanId, now, adminId]
      );
      await client.query(
        `UPDATE reservations
         SET status = 'COMPLETED', reason = NULL, updated_at = $2, updated_by_user_id = $3
         WHERE loan_id = $1
           AND (status = 'IN_USE' OR (status = 'CONFIRMED' AND start_at <= $2))`,
        [loanId, now, adminId]
      );
      await client.query(
        `UPDATE reservations
         SET loan_id = NULL, updated_at = $2, updated_by_user_id = $3
         WHERE loan_id = $1 AND status = 'CONFIRMED' AND start_at > $2`,
        [loanId, now, adminId]
      );
      if (faultCreated) {
        await insertFault(client, loan.student_id, lastValidRow.id, "LATE_RETURN", now, adminId);
      }
      if (loan.plus_activated && now > lastValidEndAt) {
        await client.query(
          "UPDATE student_profiles SET plus_pending = false WHERE user_id = $1",
          [loan.student_id]
        );
      }
      if (compensationGranted && nextReservation) {
        await client.query(
          "UPDATE student_profiles SET plus_pending = true WHERE user_id = $1",
          [nextReservation.student_id]
        );
      }

      const affectedReservations = markNotebookOutOfService
        ? await this.disableNotebookAndReassign(
          client,
          inventory,
          loan.notebook_number,
          now,
          affectedRows.rows,
          adminId
        )
        : [];
      return {
        loan: mapLoan(updatedLoan.rows[0]),
        faultCreated,
        compensationGranted,
        notebookOutOfService: markNotebookOutOfService,
        affectedReservations
      };
    });
  }

  private async disableNotebookAndReassign(
    client: PoolClient,
    inventory: NotebookRow[],
    number: number,
    now: Date,
    futureRows: ReservationRow[],
    adminId: string
  ): Promise<ReturnResult["affectedReservations"]> {
    const target = inventory.find((notebook) => notebook.number === number);
    if (!target) {
      throw new AppError(404, "NOTEBOOK_NOT_FOUND", "No se encontró la notebook.");
    }
    if (target.status === "OUT_OF_SERVICE") {
      throw new AppError(409, "NOTEBOOK_ALREADY_OUT_OF_SERVICE", "La notebook ya está fuera de servicio.");
    }
    await client.query(
      `UPDATE notebooks SET status = 'OUT_OF_SERVICE', updated_at = $2, updated_by_user_id = $3
       WHERE number = $1`,
      [number, now, adminId]
    );
    target.status = "OUT_OF_SERVICE";

    const output: ReturnResult["affectedReservations"] = [];
    for (const current of futureRows) {
      if (current.status !== "CONFIRMED" || current.notebook_number !== number || current.start_at <= now) continue;

      let replacement: number | null = null;
      for (const candidate of inventory) {
        if (candidate.number === number || candidate.status !== "AVAILABLE") continue;
        const conflict = await client.query(
          `SELECT 1 FROM reservations r
           WHERE r.notebook_number = $1
             AND r.status IN ('CONFIRMED', 'IN_USE')
             AND r.start_at < $3 AND r.end_at > $2
           UNION ALL
           SELECT 1 FROM loans l
           WHERE l.notebook_number = $1 AND l.status = 'ACTIVE' AND l.returned_at IS NULL
           LIMIT 1`,
          [candidate.number, current.start_at, current.end_at]
        );
        if (!conflict.rowCount) {
          replacement = candidate.number;
          break;
        }
      }

      if (replacement !== null) {
        await client.query(
          `UPDATE reservations
           SET notebook_number = $2, loan_id = NULL, updated_at = $3, updated_by_user_id = $4
           WHERE id = $1`,
          [current.id, replacement, now, adminId]
        );
        output.push({
          id: current.id,
          status: "CONFIRMED",
          notebookNumber: replacement,
          reason: null
        });
      } else {
        await client.query(
          `UPDATE reservations
           SET status = 'CANCELLED',
               reason = 'NOTEBOOK_OUT_OF_SERVICE_NO_REPLACEMENT',
               updated_at = $2,
               updated_by_user_id = $3
           WHERE id = $1`,
          [current.id, now, adminId]
        );
        output.push({
          id: current.id,
          status: "CANCELLED",
          notebookNumber: null,
          reason: "NOTEBOOK_OUT_OF_SERVICE_NO_REPLACEMENT"
        });
      }
    }
    return output;
  }

  async restoreNotebook(number: number, adminId: string): Promise<Notebook> {
    return inTransaction(this.pool, async (client) => {
      const inventory = await lockInventory(client);
      const notebook = inventory.find((item) => item.number === number);
      if (!notebook) {
        throw new AppError(404, "NOTEBOOK_NOT_FOUND", "No se encontró la notebook.");
      }
      if (notebook.status === "AVAILABLE") {
        throw new AppError(409, "NOTEBOOK_ALREADY_AVAILABLE", "La notebook ya está disponible.");
      }
      await client.query(
        `UPDATE notebooks
         SET status = 'AVAILABLE', updated_at = clock_timestamp(), updated_by_user_id = $2
         WHERE number = $1`,
        [number, adminId]
      );
      return { number, status: "AVAILABLE" };
    });
  }

  async expireDueReservations(): Promise<number> {
    const activatable = await this.pool.query<{ id: string; student_id: string }>(
      `SELECT r.id, r.student_id
       FROM reservations r
       JOIN loans l ON l.id = r.loan_id
       WHERE r.status = 'CONFIRMED'
         AND r.start_at <= clock_timestamp()
         AND l.status = 'ACTIVE' AND l.returned_at IS NULL
       ORDER BY r.start_at, r.id`
    );
    for (const item of activatable.rows) {
      await inTransaction(this.pool, async (client) => {
        await lockInventory(client);
        await lockStudent(client, item.student_id);
        const locked = await client.query<ReservationRow>(
          `SELECT id, student_id, notebook_number, start_at, end_at, status, reason, loan_id, created_at
           FROM reservations WHERE id = $1 FOR UPDATE`,
          [item.id]
        );
        const row = locked.rows[0];
        if (!row || row.status !== "CONFIRMED" || !row.loan_id) return;
        const now = await databaseNow(client);
        if (now.getTime() < row.start_at.getTime()) return;
        const loan = await client.query(
          `SELECT 1 FROM loans
           WHERE id = $1 AND status = 'ACTIVE' AND returned_at IS NULL FOR UPDATE`,
          [row.loan_id]
        );
        if (!loan.rowCount) return;
        await client.query(
          `UPDATE reservations
           SET status = 'IN_USE', updated_at = $2
           WHERE id = $1`,
          [row.id, now]
        );
      });
    }

    const completable = await this.pool.query<{ id: string; student_id: string }>(
      `SELECT r.id, r.student_id
       FROM reservations r
       JOIN loans l ON l.id = r.loan_id
       WHERE r.status = 'IN_USE'
         AND r.end_at <= clock_timestamp()
         AND l.status = 'ACTIVE' AND l.returned_at IS NULL
       ORDER BY r.end_at, r.id`
    );
    for (const item of completable.rows) {
      await inTransaction(this.pool, async (client) => {
        await lockInventory(client);
        await lockStudent(client, item.student_id);
        const locked = await client.query<ReservationRow>(
          `SELECT id, student_id, notebook_number, start_at, end_at, status, reason, loan_id, created_at
           FROM reservations WHERE id = $1 FOR UPDATE`,
          [item.id]
        );
        const row = locked.rows[0];
        if (!row || row.status !== "IN_USE" || !row.loan_id) return;
        const now = await databaseNow(client);
        if (now.getTime() < row.end_at.getTime()) return;
        const loan = await client.query(
          `SELECT 1 FROM loans
           WHERE id = $1 AND status = 'ACTIVE' AND returned_at IS NULL FOR UPDATE`,
          [row.loan_id]
        );
        if (!loan.rowCount) return;
        await client.query(
          `UPDATE reservations
           SET status = 'COMPLETED', reason = NULL, updated_at = $2
           WHERE id = $1`,
          [row.id, now]
        );
      });
    }

    const due = await this.pool.query<{ id: string }>(
      `SELECT r.id FROM reservations r
       WHERE r.status = 'CONFIRMED'
         AND ${deadlineSql("r")} <= clock_timestamp()
         AND NOT EXISTS (
           SELECT 1 FROM loans l
           WHERE l.id = r.loan_id AND l.status = 'ACTIVE' AND l.returned_at IS NULL
         )
       ORDER BY ${deadlineSql("r")}, r.id`
    );
    let expired = 0;
    for (const item of due.rows) {
      const initial = await this.pool.query<ReservationRow>(
        `SELECT id, student_id, notebook_number, start_at, end_at, status, reason, loan_id, created_at
         FROM reservations WHERE id = $1`,
        [item.id]
      );
      if (!initial.rows[0]) continue;
      const changed = await inTransaction(this.pool, async (client) => {
        await lockInventory(client);
        await lockStudent(client, initial.rows[0].student_id);
        const locked = await client.query<ReservationRow>(
          `SELECT id, student_id, notebook_number, start_at, end_at, status, reason, loan_id, created_at
           FROM reservations WHERE id = $1 FOR UPDATE`,
          [item.id]
        );
        const row = locked.rows[0];
        if (!row || row.status !== "CONFIRMED") return false;
        const now = await databaseNow(client);
        if (!this.isDue(row, now)) return false;
        const activeLoan = await client.query(
          `SELECT 1 FROM loans
           WHERE id = $1 AND status = 'ACTIVE' AND returned_at IS NULL
           FOR UPDATE`,
          [row.loan_id]
        );
        if (activeLoan.rowCount) return false;
        await this.expireLockedReservation(client, row, now);
        return true;
      });
      if (changed) expired += 1;
    }
    return expired;
  }

  private isDue(row: ReservationRow, now: Date): boolean {
    return isNoShowDue(row.start_at, row.end_at, now);
  }

  private async loadDiscipline(client: PoolClient, studentId: string): Promise<StudentDiscipline | null> {
    const state = await client.query<{
      student_id: string;
      suspended_until: Date | null;
      plus_pending: boolean | null;
    }>(
      `SELECT u.id AS student_id, s.suspended_until, p.plus_pending
       FROM users u
       LEFT JOIN suspension_adjustments s ON s.student_id = u.id
       LEFT JOIN student_profiles p ON p.user_id = u.id
       WHERE u.id = $1 AND u.role = 'STUDENT'`,
      [studentId]
    );
    if (!state.rows[0]) return null;
    const faults = await client.query<FaultRow>(
      `SELECT id, student_id, reservation_id, fault_type, occurred_at, active
       FROM faults WHERE student_id = $1
       ORDER BY occurred_at DESC, id DESC`,
      [studentId]
    );
    return {
      studentId,
      faults: faults.rows.map(mapFault),
      suspendedUntil: state.rows[0].suspended_until,
      plusPending: state.rows[0].plus_pending ?? false
    };
  }

  private async expireLockedReservation(
    client: PoolClient,
    row: ReservationRow,
    now: Date,
    createFault = true
  ): Promise<Reservation> {
    const result = await client.query<ReservationRow>(
      `UPDATE reservations
       SET status = 'EXPIRED', reason = 'NO_SHOW', loan_id = NULL,
           updated_at = $2, updated_by_user_id = NULL
       WHERE id = $1
       RETURNING id, student_id, notebook_number, start_at, end_at, status, reason, loan_id, created_at`,
      [row.id, now]
    );
    if (createFault) {
      await insertFault(client, row.student_id, row.id, "NO_SHOW", now, null);
    }
    return mapReservation(result.rows[0]);
  }
}
