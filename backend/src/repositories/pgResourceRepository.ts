import { randomUUID } from "node:crypto";
import type { Pool, PoolClient, QueryResultRow } from "pg";
import { AppError } from "../domain/errors/appError.js";
import type { FaultType, Notebook, Reservation, StudentProfile } from "../domain/entities/resources.js";
import {
  isNoShowDue,
  lateCancellationIsFault,
  lateReturnIsFault
} from "../domain/policies/reservationPolicy.js";
import type {
  AdminReservation,
  AdminStudent,
  AdminStudentSearch,
  CancelResult,
  DeliveryResult,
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
}

interface LoanRow extends QueryResultRow {
  id: string;
  reservation_id: string;
  student_id: string;
  notebook_number: number;
  status: "ACTIVE" | "CLOSED";
  delivered_at: Date;
  returned_at: Date | null;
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

function mapReservation(row: ReservationRow): Reservation {
  return {
    id: row.id,
    studentId: row.student_id,
    notebookNumber: row.notebook_number,
    startAt: row.start_at,
    endAt: row.end_at,
    status: row.status,
    reason: row.reason,
    loanId: row.loan_id,
    createdAt: row.created_at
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
} {
  return {
    id: row.id,
    reservationId: row.reservation_id,
    studentId: row.student_id,
    notebookNumber: row.notebook_number,
    status: row.status,
    deliveredAt: row.delivered_at,
    returnedAt: row.returned_at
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
  await client.query(
    `INSERT INTO faults (id, student_id, reservation_id, fault_type, occurred_at, recorded_by_user_id)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [randomUUID(), studentId, reservationId, faultType, occurredAt, recordedByUserId]
  );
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

      const profile = await client.query(
        "SELECT 1 FROM student_profiles WHERE user_id = $1",
        [input.studentId]
      );
      if (profile.rowCount !== 1) {
        throw new AppError(409, "PROFILE_REQUIRED", "Completá tu perfil antes de reservar.");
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

      let selectedNumber: number | null = null;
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
      if (selectedNumber === null) {
        throw new AppError(409, "NO_NOTEBOOK_AVAILABLE", "No hay notebooks disponibles para ese intervalo.");
      }

      const result = await client.query<ReservationRow>(
        `INSERT INTO reservations (id, student_id, notebook_number, start_at, end_at)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, student_id, notebook_number, start_at, end_at, status, reason, loan_id, created_at`,
        [input.id, input.studentId, selectedNumber, input.startAt, input.endAt]
      );
      return mapReservation(result.rows[0]);
    });
  }

  async listOwnReservations(studentId: string): Promise<Reservation[]> {
    const result = await this.pool.query<ReservationRow>(
      `SELECT id, student_id, notebook_number, start_at, end_at, status, reason, loan_id, created_at
       FROM reservations WHERE student_id = $1
       ORDER BY start_at DESC, id`,
      [studentId]
    );
    return result.rows.map(mapReservation);
  }

  async listAdminReservations(): Promise<AdminReservation[]> {
    const result = await this.pool.query<ReservationRow & {
      email: string;
      first_name: string | null;
      last_name: string | null;
      course: string | null;
    }>(
      `SELECT r.id, r.student_id, r.notebook_number, r.start_at, r.end_at, r.status, r.reason,
              r.loan_id, r.created_at, u.email, p.first_name, p.last_name, p.course
       FROM reservations r
       JOIN users u ON u.id = r.student_id
       LEFT JOIN student_profiles p ON p.user_id = r.student_id
       ORDER BY r.start_at DESC, r.id`
    );
    return result.rows.map((row) => ({
      ...mapReservation(row),
      studentEmail: row.email,
      firstName: row.first_name,
      lastName: row.last_name,
      course: row.course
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

      const now = await databaseNow(client);
      if (this.isDue(row, now)) {
        const expired = await this.expireLockedReservation(client, row, now);
        return { kind: "EXPIRED", reservation: expired };
      }

      const isFault = lateCancellationIsFault(row.start_at, now);
      const result = await client.query<ReservationRow>(
        `UPDATE reservations
         SET status = 'CANCELLED', reason = 'MANUAL_CANCELLATION',
             updated_at = $2, updated_by_user_id = $3
         WHERE id = $1
         RETURNING id, student_id, notebook_number, start_at, end_at, status, reason, loan_id, created_at`,
        [reservationId, now, studentId]
      );
      if (isFault) {
        await insertFault(client, studentId, reservationId, "LATE_CANCELLATION", now, studentId);
      }
      return { kind: "CANCELLED", reservation: mapReservation(result.rows[0]) };
    });
  }

  async deliverReservation(reservationId: string, adminId: string): Promise<DeliveryResult> {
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
      if (this.isDue(reservation, now)) {
        const expired = await this.expireLockedReservation(client, reservation, now);
        return { kind: "EXPIRED", reservation: expired };
      }

      const notebook = inventory.find((item) => item.number === reservation.notebook_number);
      if (!notebook || notebook.status !== "AVAILABLE") {
        throw new AppError(409, "NOTEBOOK_UNAVAILABLE", "La notebook asignada no está disponible.");
      }

      const loanId = randomUUID();
      const loanResult = await client.query<LoanRow>(
        `INSERT INTO loans (
           id, reservation_id, student_id, notebook_number, delivered_at, delivered_by_user_id
         )
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, reservation_id, student_id, notebook_number, status, delivered_at, returned_at`,
        [loanId, reservation.id, studentId, reservation.notebook_number, now, adminId]
      );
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
          returnedAt: loanResult.rows[0].returned_at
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
      `SELECT id, reservation_id, student_id, notebook_number, status, delivered_at, returned_at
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

      const studentIds = [...new Set([
        initialLoan.student_id,
        ...affectedRows.rows.map((row) => row.student_id)
      ])].sort();
      for (const studentId of studentIds) {
        await lockStudent(client, studentId);
      }

      const reservationIds = [...new Set([
        initialLoan.reservation_id,
        ...affectedRows.rows.map((row) => row.id)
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
        `SELECT id, reservation_id, student_id, notebook_number, status, delivered_at, returned_at
         FROM loans WHERE id = $1 FOR UPDATE`,
        [loanId]
      );
      const loan = loans.rows[0];
      if (!loan || !reservation) {
        throw new AppError(404, "LOAN_NOT_FOUND", "No se encontró el préstamo.");
      }
      if (loan.status !== "ACTIVE" || loan.returned_at || reservation.status !== "IN_USE" || reservation.loan_id !== loanId) {
        throw new AppError(409, "LOAN_ALREADY_CLOSED", "El préstamo ya está cerrado.");
      }

      const now = await databaseNow(client);
      const faultCreated = lateReturnIsFault(reservation.end_at, now);
      const updatedLoan = await client.query<LoanRow>(
        `UPDATE loans
         SET returned_at = $2, status = 'CLOSED', returned_by_user_id = $3
         WHERE id = $1
         RETURNING id, reservation_id, student_id, notebook_number, status, delivered_at, returned_at`,
        [loanId, now, adminId]
      );
      await client.query(
        `UPDATE reservations
         SET status = 'COMPLETED', reason = NULL, updated_at = $2, updated_by_user_id = $3
         WHERE id = $1`,
        [reservation.id, now, adminId]
      );
      if (faultCreated) {
        await insertFault(client, loan.student_id, reservation.id, "LATE_RETURN", now, adminId);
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
           SET notebook_number = $2, updated_at = $3, updated_by_user_id = $4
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
          "SELECT 1 FROM loans WHERE id = $1 AND status = 'ACTIVE' AND returned_at IS NULL",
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

  private async expireLockedReservation(
    client: PoolClient,
    row: ReservationRow,
    now: Date
  ): Promise<Reservation> {
    const result = await client.query<ReservationRow>(
      `UPDATE reservations
       SET status = 'EXPIRED', reason = 'NO_SHOW', updated_at = $2, updated_by_user_id = NULL
       WHERE id = $1
       RETURNING id, student_id, notebook_number, start_at, end_at, status, reason, loan_id, created_at`,
      [row.id, now]
    );
    await insertFault(client, row.student_id, row.id, "NO_SHOW", now, null);
    return mapReservation(result.rows[0]);
  }
}
