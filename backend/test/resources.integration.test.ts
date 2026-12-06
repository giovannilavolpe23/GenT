import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { after, before, describe, it } from "node:test";
import pg from "pg";
import { PgResourceRepository } from "../src/repositories/pgResourceRepository.js";

const connectionString = process.env.DATABASE_URL;
const isLocalPostgres = (() => {
  if (!connectionString) return false;
  try {
    const url = new URL(connectionString);
    return ["localhost", "127.0.0.1", "::1"].includes(url.hostname) &&
      ["postgres:", "postgresql:"].includes(url.protocol);
  } catch {
    return false;
  }
})();
const schema = `phase6_test_${randomUUID().replace(/-/g, "")}`;
let adminPool: pg.Pool;
let testPool: pg.Pool;
let repository: PgResourceRepository;
let adminUserId: string;

describe("integración PostgreSQL aislada para recursos y locks", { skip: !isLocalPostgres }, () => {
  before(async () => {
    if (!connectionString) throw new Error("DATABASE_URL no está configurado.");
    adminPool = new pg.Pool({ connectionString, options: "-c timezone=UTC" });
    await adminPool.query(`CREATE SCHEMA ${schema}`);
    testPool = new pg.Pool({
      connectionString,
      options: `-c timezone=UTC -c search_path=${schema}`,
      max: 20
    });

    const usersSql = await readFile(
      resolve(process.cwd(), "src/persistence/migrations/1732920000000_create-users.sql"),
      "utf8"
    );
    const resourcesSql = await readFile(
      resolve(process.cwd(), "src/persistence/migrations/1733000000000_add-reservations-and-inventory.sql"),
      "utf8"
    );
    const loanStatusSql = await readFile(
      resolve(process.cwd(), "src/persistence/migrations/1733000000001_add-loan-status.sql"),
      "utf8"
    );
    const loanStateConstraintSql = await readFile(
      resolve(process.cwd(), "src/persistence/migrations/1733000000002_check-loan-status.sql"),
      "utf8"
    );
    const actorAuditSql = await readFile(
      resolve(process.cwd(), "src/persistence/migrations/1733000000003_audit-resource-actors.sql"),
      "utf8"
    );
    const profileAuditSql = await readFile(
      resolve(process.cwd(), "src/persistence/migrations/1733000000004_audit-profile-actor.sql"),
      "utf8"
    );
    const disciplineSql = await readFile(
      resolve(process.cwd(), "src/persistence/migrations/1733000000005_add-discipline-support.sql"),
      "utf8"
    );
    await testPool.query(usersSql.split("-- Down Migration")[0].replace("-- Up Migration", ""));
    await testPool.query(resourcesSql.split("-- Down Migration")[0].replace("-- Up Migration", ""));
    await testPool.query(loanStatusSql.split("-- Down Migration")[0].replace("-- Up Migration", ""));
    await testPool.query(loanStateConstraintSql.split("-- Down Migration")[0].replace("-- Up Migration", ""));
    await testPool.query(actorAuditSql.split("-- Down Migration")[0].replace("-- Up Migration", ""));
    await testPool.query(profileAuditSql.split("-- Down Migration")[0].replace("-- Up Migration", ""));
    await testPool.query(disciplineSql.split("-- Down Migration")[0].replace("-- Up Migration", ""));
    repository = new PgResourceRepository(testPool);
    adminUserId = randomUUID();
    await testPool.query(
      "INSERT INTO users (id, email, password_hash, role) VALUES ($1, $2, 'test', 'ADMIN')",
      [adminUserId, `${adminUserId}@example.edu`]
    );
  });

  after(async () => {
    if (testPool) await testPool.end();
    if (adminPool) {
      await adminPool.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
      await adminPool.end();
    }
  });

  it("carga 50 equipos y serializa 50 solicitudes simultáneas sin duplicar número", async () => {
    const inventory = await testPool.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM notebooks"
    );
    assert.equal(inventory.rows[0].count, 50);

    const studentIds: string[] = [];
    for (let index = 0; index < 50; index += 1) {
      const id = randomUUID();
      studentIds.push(id);
      await testPool.query(
        "INSERT INTO users (id, email, password_hash, role) VALUES ($1, $2, 'test', 'STUDENT')",
        [id, `student-${index}@example.edu`]
      );
      await testPool.query(
        "INSERT INTO student_profiles (user_id, first_name, last_name, course) VALUES ($1, 'Test', 'Student', '1°1')",
        [id]
      );
    }

    const startAt = new Date(Date.now() + 3 * 60 * 60 * 1000);
    const endAt = new Date(startAt.getTime() + 15 * 60 * 1000);
    const assignments = await Promise.all(studentIds.map((studentId) =>
      repository.createReservation({
        id: randomUUID(),
        studentId,
        startAt,
        endAt
      })
    ));
    const numbers = assignments.map((reservation) => reservation.notebookNumber).sort((a, b) => a - b);
    assert.deepEqual(numbers, Array.from({ length: 50 }, (_, index) => index + 1));

    const overflowId = randomUUID();
    await testPool.query(
      "INSERT INTO users (id, email, password_hash, role) VALUES ($1, $2, 'test', 'STUDENT')",
      [overflowId, "overflow@example.edu"]
    );
    await testPool.query(
      "INSERT INTO student_profiles (user_id, first_name, last_name, course) VALUES ($1, 'Test', 'Overflow', '1°1')",
      [overflowId]
    );
    await assert.rejects(
      repository.createReservation({
        id: randomUUID(),
        studentId: overflowId,
        startAt,
        endAt
      }),
      (error: unknown) =>
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "NO_NOTEBOOK_AVAILABLE"
    );

    const limitedStudentId = randomUUID();
    await testPool.query(
      "INSERT INTO users (id, email, password_hash, role) VALUES ($1, $2, 'test', 'STUDENT')",
      [limitedStudentId, `${limitedStudentId}@example.edu`]
    );
    await testPool.query(
      "INSERT INTO student_profiles (user_id, first_name, last_name, course) VALUES ($1, 'Test', 'Limit', '1°1')",
      [limitedStudentId]
    );
    const limitStart = new Date(Date.now() + 5 * 60 * 60 * 1000);
    await repository.createReservation({
      id: randomUUID(),
      studentId: limitedStudentId,
      startAt: limitStart,
      endAt: new Date(limitStart.getTime() + 15 * 60 * 1000)
    });
    await assert.rejects(
      repository.createReservation({
        id: randomUUID(),
        studentId: limitedStudentId,
        startAt: new Date(limitStart.getTime() + 5 * 60 * 1000),
        endAt: new Date(limitStart.getTime() + 20 * 60 * 1000)
      }),
      (error: unknown) =>
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "STUDENT_RESERVATION_OVERLAP"
    );
    await repository.createReservation({
      id: randomUUID(),
      studentId: limitedStudentId,
      startAt: new Date(limitStart.getTime() + 30 * 60 * 1000),
      endAt: new Date(limitStart.getTime() + 45 * 60 * 1000)
    });
    await assert.rejects(
      repository.createReservation({
        id: randomUUID(),
        studentId: limitedStudentId,
        startAt: new Date(limitStart.getTime() + 60 * 60 * 1000),
        endAt: new Date(limitStart.getTime() + 75 * 60 * 1000)
      }),
      (error: unknown) =>
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "ACTIVE_RESERVATION_LIMIT"
    );
  });

  it("expone el estado real del préstamo en reservas administrativas", async () => {
    const studentId = randomUUID();
    const reservationIds = [randomUUID(), randomUUID(), randomUUID()];
    const [activeLoanId, closedLoanId] = [randomUUID(), randomUUID()];
    await testPool.query(
      "INSERT INTO users (id, email, password_hash, role) VALUES ($1, $2, 'test', 'STUDENT')",
      [studentId, `${studentId}@example.edu`]
    );
    await testPool.query(
      "INSERT INTO student_profiles (user_id, first_name, last_name, course) VALUES ($1, 'Test', 'Loan status', '1°1')",
      [studentId]
    );
    await testPool.query(
      `INSERT INTO reservations (id, student_id, notebook_number, start_at, end_at)
       VALUES
         ($1, $4, 1, clock_timestamp() + interval '1 day', clock_timestamp() + interval '1 day 15 minutes'),
         ($2, $4, 2, clock_timestamp() + interval '2 days', clock_timestamp() + interval '2 days 15 minutes'),
         ($3, $4, 3, clock_timestamp() + interval '3 days', clock_timestamp() + interval '3 days 15 minutes')`,
      [...reservationIds, studentId]
    );
    const deliveredAt = new Date();
    await testPool.query(
      `INSERT INTO loans (id, reservation_id, student_id, notebook_number, delivered_at, returned_at, status)
       VALUES
         ($1, $2, $5, 2, $6, NULL, 'ACTIVE'),
         ($3, $4, $5, 3, $6, $7, 'CLOSED')`,
      [
        activeLoanId,
        reservationIds[1],
        closedLoanId,
        reservationIds[2],
        studentId,
        deliveredAt,
        new Date(deliveredAt.getTime() + 60_000)
      ]
    );
    await testPool.query(
      "UPDATE reservations SET loan_id = $1 WHERE id = $2",
      [activeLoanId, reservationIds[1]]
    );
    await testPool.query(
      "UPDATE reservations SET loan_id = $1 WHERE id = $2",
      [closedLoanId, reservationIds[2]]
    );

    const reservations = await repository.listAdminReservations();
    const byId = new Map(reservations.map((reservation) => [reservation.id, reservation]));
    assert.equal(byId.get(reservationIds[0])?.loanId, null);
    assert.equal(byId.get(reservationIds[0])?.loanStatus, null);
    assert.equal(byId.get(reservationIds[1])?.loanId, activeLoanId);
    assert.equal(byId.get(reservationIds[1])?.loanStatus, "ACTIVE");
    assert.equal(byId.get(reservationIds[2])?.loanId, closedLoanId);
    assert.equal(byId.get(reservationIds[2])?.loanStatus, "CLOSED");
  });

  it("completa continuidad independiente del orden y nunca reabre ni vence un ticket continuo", async () => {
    const studentId = randomUUID();
    await testPool.query(
      "INSERT INTO users (id, email, password_hash, role) VALUES ($1, $2, 'test', 'STUDENT')",
      [studentId, `${studentId}@example.edu`]
    );
    await testPool.query(
      "INSERT INTO student_profiles (user_id, first_name, last_name, course) VALUES ($1, 'Test', 'Continuity', '1°1')",
      [studentId]
    );

    const firstStart = new Date("2027-02-01T12:30:00-03:00");
    const firstEnd = new Date("2027-02-01T12:45:00-03:00");
    const secondStart = new Date("2027-02-01T13:00:00-03:00");
    const secondEnd = new Date("2027-02-01T13:15:00-03:00");

    const secondCreatedFirst = await repository.createReservation({
      id: randomUUID(),
      studentId,
      startAt: secondStart,
      endAt: secondEnd
    });
    const firstCreatedSecond = await repository.createReservation({
      id: randomUUID(),
      studentId,
      startAt: firstStart,
      endAt: firstEnd
    });
    assert.equal(secondCreatedFirst.notebookNumber, firstCreatedSecond.notebookNumber);

    const delivery = await repository.deliverReservation(firstCreatedSecond.id, adminUserId);
    assert.equal(delivery.kind, "DELIVERED");
    if (delivery.kind !== "DELIVERED") return;

    const linked = await testPool.query<{ id: string; loan_id: string | null }>(
      "SELECT id, loan_id FROM reservations WHERE id = ANY($1)",
      [[firstCreatedSecond.id, secondCreatedFirst.id]]
    );
    assert.equal(linked.rows.length, 2);
    assert.ok(
      linked.rows.every((row) => row.loan_id === delivery.loan.id),
      `continuidad esperada: ${JSON.stringify(linked.rows)}`
    );

    const conflictingStudentId = randomUUID();
    await testPool.query(
      "INSERT INTO users (id, email, password_hash, role) VALUES ($1, $2, 'test', 'STUDENT')",
      [conflictingStudentId, `${conflictingStudentId}@example.edu`]
    );
    await testPool.query(
      "INSERT INTO student_profiles (user_id, first_name, last_name, course) VALUES ($1, 'Test', 'Conflict', '1°1')",
      [conflictingStudentId]
    );
    await testPool.query(
      "UPDATE notebooks SET status = 'OUT_OF_SERVICE' WHERE number <> $1",
      [secondCreatedFirst.notebookNumber]
    );
    await assert.rejects(
      repository.createReservation({
        id: randomUUID(),
        studentId: conflictingStudentId,
        startAt: secondStart,
        endAt: secondEnd
      }),
      (error: unknown) =>
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "NO_NOTEBOOK_AVAILABLE"
    );
    const existingAfterConflict = await testPool.query<{ loan_id: string | null; notebook_number: number }>(
      "SELECT loan_id, notebook_number FROM reservations WHERE id = $1",
      [firstCreatedSecond.id]
    );
    assert.equal(existingAfterConflict.rows[0].loan_id, delivery.loan.id);
    await testPool.query(
      "UPDATE notebooks SET status = 'AVAILABLE' WHERE number <> $1",
      [secondCreatedFirst.notebookNumber]
    );

    await testPool.query(
      `UPDATE reservations
       SET start_at = clock_timestamp() - interval '60 minutes',
           end_at = clock_timestamp() - interval '45 minutes'
       WHERE id = $1`,
      [secondCreatedFirst.id]
    );
    await repository.expireDueReservations();
    const notExpired = await testPool.query<{ status: string }>(
      "SELECT status FROM reservations WHERE id = $1",
      [secondCreatedFirst.id]
    );
    assert.equal(notExpired.rows[0].status, "COMPLETED");

    const returned = await repository.returnLoan(delivery.loan.id, false, adminUserId);
    assert.equal(returned.loan.status, "CLOSED");
    const linkedAfterReturn = await testPool.query<{ status: string; loan_id: string | null }>(
      "SELECT status, loan_id FROM reservations WHERE id = ANY($1)",
      [[firstCreatedSecond.id, secondCreatedFirst.id]]
    );
    assert.ok(linkedAfterReturn.rows.every((row) => row.status === "COMPLETED"));

    const independentStart = new Date("2027-02-02T12:30:00-03:00");
    const independentEnd = new Date("2027-02-02T12:45:00-03:00");
    const independentNextStart = new Date("2027-02-02T13:00:00-03:00");
    const independentNextEnd = new Date("2027-02-02T13:15:00-03:00");
    await repository.createReservation({
      id: randomUUID(),
      studentId,
      startAt: independentStart,
      endAt: independentEnd
    });
    const independentNext = await repository.createReservation({
      id: randomUUID(),
      studentId,
      startAt: independentNextStart,
      endAt: independentNextEnd
    });
    assert.equal(independentNext.loanId, null);

    const nightStudentId = randomUUID();
    await testPool.query(
      "INSERT INTO users (id, email, password_hash, role) VALUES ($1, $2, 'test', 'STUDENT')",
      [nightStudentId, `${nightStudentId}@example.edu`]
    );
    await testPool.query(
      "INSERT INTO student_profiles (user_id, first_name, last_name, course) VALUES ($1, 'Test', 'Night', '1°1')",
      [nightStudentId]
    );
    const nightFirst = await repository.createReservation({
      id: randomUUID(),
      studentId: nightStudentId,
      startAt: new Date("2027-02-03T22:00:00-03:00"),
      endAt: new Date("2027-02-03T22:15:00-03:00")
    });
    const morningAfterNight = await repository.createReservation({
      id: randomUUID(),
      studentId: nightStudentId,
      startAt: new Date("2027-02-04T07:45:00-03:00"),
      endAt: new Date("2027-02-04T08:00:00-03:00")
    });
    assert.equal(nightFirst.loanId, null);
    assert.equal(morningAfterNight.loanId, null);
  });

  it("job completa tickets enlazados sin cerrar el Loan y permite su devolución", async () => {
    const studentId = randomUUID();
    await testPool.query(
      "INSERT INTO users (id, email, password_hash, role) VALUES ($1, $2, 'test', 'STUDENT')",
      [studentId, `${studentId}@example.edu`]
    );
    await testPool.query(
      "INSERT INTO student_profiles (user_id, first_name, last_name, course) VALUES ($1, 'Test', 'CompletedLoan', '1°1')",
      [studentId]
    );

    const first = await repository.createReservation({
      id: randomUUID(),
      studentId,
      startAt: new Date("2027-04-05T12:30:00-03:00"),
      endAt: new Date("2027-04-05T12:45:00-03:00")
    });
    const next = await repository.createReservation({
      id: randomUUID(),
      studentId,
      startAt: new Date("2027-04-05T13:00:00-03:00"),
      endAt: new Date("2027-04-05T13:15:00-03:00")
    });

    const delivery = await repository.deliverReservation(first.id, adminUserId);
    assert.equal(delivery.kind, "DELIVERED");
    if (delivery.kind !== "DELIVERED") return;
    assert.equal(next.loanId, null);
    const linked = await testPool.query<{ loan_id: string | null }>(
      "SELECT loan_id FROM reservations WHERE id = $1",
      [next.id]
    );
    assert.equal(linked.rows[0].loan_id, delivery.loan.id);

    await testPool.query(
      `UPDATE reservations
       SET status = 'CONFIRMED',
           start_at = clock_timestamp() - interval '30 minutes',
           end_at = clock_timestamp() - interval '15 minutes'
       WHERE id = $1`,
      [next.id]
    );
    await repository.expireDueReservations();

    const completed = await testPool.query<{ status: string; loan_status: string }>(
      `SELECT r.status, l.status AS loan_status
       FROM reservations r JOIN loans l ON l.id = r.loan_id
       WHERE r.id = $1`,
      [next.id]
    );
    assert.equal(completed.rows[0].status, "COMPLETED");
    assert.equal(completed.rows[0].loan_status, "ACTIVE");

    await testPool.query(
      `UPDATE reservations
       SET status = 'COMPLETED',
           start_at = clock_timestamp() - interval '45 minutes',
           end_at = clock_timestamp() - interval '30 minutes'
       WHERE id = $1`,
      [first.id]
    );
    const returned = await repository.returnLoan(delivery.loan.id, false, adminUserId);
    assert.equal(returned.loan.status, "CLOSED");
  });

  it("mantiene continuidad y no registra no-show si el ticket enlazado vence antes de procesarlo", async () => {
    const studentId = randomUUID();
    const yesterday = new Date();
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    const reservationDate = yesterday.toISOString().slice(0, 10);
    await testPool.query(
      "INSERT INTO users (id, email, password_hash, role) VALUES ($1, $2, 'test', 'STUDENT')",
      [studentId, `${studentId}@example.edu`]
    );
    await testPool.query(
      "INSERT INTO student_profiles (user_id, first_name, last_name, course) VALUES ($1, 'Test', 'DelayedJob', '1°1')",
      [studentId]
    );

    const previous = await repository.createReservation({
      id: randomUUID(),
      studentId,
      startAt: new Date(`${reservationDate}T14:00:00-03:00`),
      endAt: new Date(`${reservationDate}T18:00:00-03:00`)
    });
    const loanId = randomUUID();
    await testPool.query(
      `INSERT INTO loans (
         id, reservation_id, student_id, notebook_number, delivered_at,
         status, delivered_by_user_id
       ) VALUES ($1, $2, $3, $4, $5, 'ACTIVE', $6)`,
      [
        loanId,
        previous.id,
        studentId,
        previous.notebookNumber,
        new Date(`${reservationDate}T14:00:00-03:00`),
        adminUserId
      ]
    );
    await testPool.query(
      "UPDATE reservations SET loan_id = $2 WHERE id = $1",
      [previous.id, loanId]
    );

    const next = await repository.createReservation({
      id: randomUUID(),
      studentId,
      startAt: new Date(`${reservationDate}T18:00:00-03:00`),
      endAt: new Date(`${reservationDate}T18:15:00-03:00`)
    });
    assert.equal(next.notebookNumber, previous.notebookNumber);
    assert.equal(next.loanId, loanId);

    await repository.expireDueReservations();
    const result = await testPool.query<{ status: string; fault_count: number }>(
      `SELECT r.status,
              (SELECT count(*)::int FROM faults WHERE reservation_id = r.id) AS fault_count
       FROM reservations r WHERE r.id = ANY($1) ORDER BY r.start_at`,
      [[previous.id, next.id]]
    );
    assert.equal(result.rows.length, 2);
    assert.ok(result.rows.every((row) => row.status === "COMPLETED"));
    assert.ok(result.rows.every((row) => row.fault_count === 0));
  });

  it("usa el último ticket COMPLETED válido para la demora y excluye estados terminales incompatibles", async () => {
    const studentId = randomUUID();
    await testPool.query(
      "INSERT INTO users (id, email, password_hash, role) VALUES ($1, $2, 'test', 'STUDENT')",
      [studentId, `${studentId}@example.edu`]
    );
    await testPool.query(
      "INSERT INTO student_profiles (user_id, first_name, last_name, course) VALUES ($1, 'Test', 'LastCompleted', '1°1')",
      [studentId]
    );

    const first = await repository.createReservation({
      id: randomUUID(),
      studentId,
      startAt: new Date("2027-04-06T12:30:00-03:00"),
      endAt: new Date("2027-04-06T12:45:00-03:00")
    });
    const last = await repository.createReservation({
      id: randomUUID(),
      studentId,
      startAt: new Date("2027-04-06T13:00:00-03:00"),
      endAt: new Date("2027-04-06T13:15:00-03:00")
    });
    const delivery = await repository.deliverReservation(first.id, adminUserId);
    assert.equal(delivery.kind, "DELIVERED");
    if (delivery.kind !== "DELIVERED") return;

    await testPool.query(
      `UPDATE reservations
       SET status = 'COMPLETED',
           start_at = clock_timestamp() - interval '45 minutes',
           end_at = clock_timestamp() - interval '30 minutes'
       WHERE id = $1`,
      [first.id]
    );
    await testPool.query(
      `UPDATE reservations
       SET status = 'COMPLETED',
           start_at = clock_timestamp() - interval '20 minutes',
           end_at = clock_timestamp() - interval '6 minutes'
       WHERE id = $1`,
      [last.id]
    );
    await testPool.query(
      `INSERT INTO reservations (
         id, student_id, notebook_number, start_at, end_at, status, reason, loan_id
       )
       SELECT $1, student_id, notebook_number,
              clock_timestamp() + interval '1 day',
              clock_timestamp() + interval '1 day 15 minutes',
              'CANCELLED', 'MANUAL_CANCELLATION', $2
       FROM reservations WHERE id = $3`,
      [randomUUID(), delivery.loan.id, first.id]
    );

    const returned = await repository.returnLoan(delivery.loan.id, false, adminUserId);
    assert.equal(returned.loan.status, "CLOSED");
    assert.equal(returned.faultCreated, true);
  });

  it("devuelve temprano sin dejar IN_USE cerrados ni tickets futuros ligados al Loan cerrado", async () => {
    const studentId = randomUUID();
    await testPool.query(
      "INSERT INTO users (id, email, password_hash, role) VALUES ($1, $2, 'test', 'STUDENT')",
      [studentId, `${studentId}@example.edu`]
    );
    await testPool.query(
      "INSERT INTO student_profiles (user_id, first_name, last_name, course) VALUES ($1, 'Test', 'Early', '1°1')",
      [studentId]
    );

    const first = await repository.createReservation({
      id: randomUUID(),
      studentId,
      startAt: new Date("2027-03-01T12:30:00-03:00"),
      endAt: new Date("2027-03-01T12:45:00-03:00")
    });
    const future = await repository.createReservation({
      id: randomUUID(),
      studentId,
      startAt: new Date("2027-03-01T13:00:00-03:00"),
      endAt: new Date("2027-03-01T13:15:00-03:00")
    });

    const delivery = await repository.deliverReservation(first.id, adminUserId);
    assert.equal(delivery.kind, "DELIVERED");
    if (delivery.kind !== "DELIVERED") return;
    const linkedBeforeReturn = await testPool.query<{ loan_id: string | null }>(
      "SELECT loan_id FROM reservations WHERE id = $1",
      [future.id]
    );
    assert.equal(linkedBeforeReturn.rows[0].loan_id, delivery.loan.id);

    await testPool.query(
      `UPDATE reservations
       SET start_at = clock_timestamp() - interval '10 minutes',
           end_at = clock_timestamp() + interval '5 minutes'
       WHERE id = $1`,
      [first.id]
    );

    const returned = await repository.returnLoan(delivery.loan.id, false, adminUserId);
    assert.equal(returned.loan.status, "CLOSED");
    assert.equal(returned.faultCreated, false);

    const after = await testPool.query<{ id: string; status: string; loan_id: string | null }>(
      "SELECT id, status, loan_id FROM reservations WHERE id = ANY($1)",
      [[first.id, future.id]]
    );
    const firstAfter = after.rows.find((row) => row.id === first.id);
    const futureAfter = after.rows.find((row) => row.id === future.id);
    assert.equal(firstAfter?.status, "COMPLETED");
    assert.equal(futureAfter?.status, "CONFIRMED");
    assert.equal(futureAfter?.loan_id, null);
  });

  it("calcula la demora tardía desde el último ticket válido enlazado", async () => {
    const studentId = randomUUID();
    await testPool.query(
      "INSERT INTO users (id, email, password_hash, role) VALUES ($1, $2, 'test', 'STUDENT')",
      [studentId, `${studentId}@example.edu`]
    );
    await testPool.query(
      "INSERT INTO student_profiles (user_id, first_name, last_name, course) VALUES ($1, 'Test', 'Late', '1°1')",
      [studentId]
    );

    const first = await repository.createReservation({
      id: randomUUID(),
      studentId,
      startAt: new Date("2027-03-02T12:30:00-03:00"),
      endAt: new Date("2027-03-02T12:45:00-03:00")
    });
    const last = await repository.createReservation({
      id: randomUUID(),
      studentId,
      startAt: new Date("2027-03-02T13:00:00-03:00"),
      endAt: new Date("2027-03-02T13:15:00-03:00")
    });
    const delivery = await repository.deliverReservation(first.id, adminUserId);
    assert.equal(delivery.kind, "DELIVERED");
    if (delivery.kind !== "DELIVERED") return;

    await testPool.query(
      `UPDATE reservations
       SET status = 'IN_USE',
           start_at = clock_timestamp() - interval '35 minutes',
           end_at = clock_timestamp() - interval '20 minutes'
       WHERE id = $1`,
      [first.id]
    );
    await testPool.query(
      `UPDATE reservations
       SET status = 'IN_USE',
           start_at = clock_timestamp() - interval '5 minutes',
           end_at = clock_timestamp() + interval '10 minutes'
       WHERE id = $1`,
      [last.id]
    );

    const returned = await repository.returnLoan(delivery.loan.id, false, adminUserId);
    assert.equal(returned.loan.status, "CLOSED");
    assert.equal(returned.faultCreated, false);

    const tickets = await testPool.query<{ status: string }>(
      "SELECT status FROM reservations WHERE id = ANY($1)",
      [[first.id, last.id]]
    );
    assert.ok(tickets.rows.every((row) => row.status === "COMPLETED"));
  });

  it("al devolver durante el polling incluye el ticket continuo ya iniciado aunque siga CONFIRMED", async () => {
    const studentId = randomUUID();
    await testPool.query(
      "INSERT INTO users (id, email, password_hash, role) VALUES ($1, $2, 'test', 'STUDENT')",
      [studentId, `${studentId}@example.edu`]
    );
    await testPool.query(
      "INSERT INTO student_profiles (user_id, first_name, last_name, course) VALUES ($1, 'Test', 'Polling', '1°1')",
      [studentId]
    );

    const first = await repository.createReservation({
      id: randomUUID(),
      studentId,
      startAt: new Date("2027-03-03T12:30:00-03:00"),
      endAt: new Date("2027-03-03T12:45:00-03:00")
    });
    const second = await repository.createReservation({
      id: randomUUID(),
      studentId,
      startAt: new Date("2027-03-03T13:00:00-03:00"),
      endAt: new Date("2027-03-03T13:15:00-03:00")
    });
    const delivery = await repository.deliverReservation(first.id, adminUserId);
    assert.equal(delivery.kind, "DELIVERED");
    if (delivery.kind !== "DELIVERED") return;

    await testPool.query(
      `WITH boundary AS (SELECT clock_timestamp() - interval '10 seconds' AS instant)
       UPDATE reservations AS r
       SET status = CASE WHEN r.id = $1 THEN 'COMPLETED' ELSE 'CONFIRMED' END,
           start_at = CASE WHEN r.id = $1
                       THEN boundary.instant - interval '30 minutes'
                           ELSE boundary.instant END,
           end_at = CASE WHEN r.id = $1
                     THEN boundary.instant - interval '15 minutes'
                         ELSE boundary.instant + interval '15 minutes' END
       FROM boundary
       WHERE r.id = ANY($2)`,
      [first.id, [first.id, second.id]]
    );

    const returned = await repository.returnLoan(delivery.loan.id, false, adminUserId);
    assert.equal(returned.faultCreated, false);

    const tickets = await testPool.query<{ status: string; loan_id: string | null }>(
      "SELECT status, loan_id FROM reservations WHERE id = ANY($1)",
      [[first.id, second.id]]
    );
    assert.equal(tickets.rows.length, 2);
    assert.ok(tickets.rows.every((row) => row.status === "COMPLETED"));
    assert.ok(tickets.rows.every((row) => row.loan_id === delivery.loan.id));
    const faults = await testPool.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM faults WHERE reservation_id = ANY($1)",
      [[first.id, second.id]]
    );
    assert.equal(faults.rows[0].count, 0);
  });

  it("hace atómico el vencimiento, evita faltas duplicadas y revierte fallos de transacción", async () => {
    const studentId = randomUUID();
    await testPool.query(
      "INSERT INTO users (id, email, password_hash, role) VALUES ($1, $2, 'test', 'STUDENT')",
      [studentId, `${studentId}@example.edu`]
    );
    await testPool.query(
      "INSERT INTO student_profiles (user_id, first_name, last_name, course) VALUES ($1, 'Test', 'Expiry', '1°1')",
      [studentId]
    );
    const startAt = new Date(Date.now() - 30 * 60 * 1000);
    const endAt = new Date(startAt.getTime() + 30 * 60 * 1000);
    const reservation = await repository.createReservation({
      id: randomUUID(),
      studentId,
      startAt,
      endAt
    });

    await testPool.query(`
      CREATE FUNCTION reject_fault_insert() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'injected fault insert failure'; END;
      $$;
      CREATE TRIGGER reject_fault_insert BEFORE INSERT ON faults
      FOR EACH ROW EXECUTE FUNCTION reject_fault_insert();
    `);
    await assert.rejects(repository.expireDueReservations());
    const rolledBack = await testPool.query<{ status: string }>(
      "SELECT status FROM reservations WHERE id = $1",
      [reservation.id]
    );
    assert.equal(rolledBack.rows[0].status, "CONFIRMED");
    const noFault = await testPool.query(
      "SELECT 1 FROM faults WHERE reservation_id = $1",
      [reservation.id]
    );
    assert.equal(noFault.rowCount, 0);
    await testPool.query("DROP TRIGGER reject_fault_insert ON faults");
    await testPool.query("DROP FUNCTION reject_fault_insert()");

    const raceStudentId = randomUUID();
    await testPool.query(
      "INSERT INTO users (id, email, password_hash, role) VALUES ($1, $2, 'test', 'STUDENT')",
      [raceStudentId, `${raceStudentId}@example.edu`]
    );
    await testPool.query(
      "INSERT INTO student_profiles (user_id, first_name, last_name, course) VALUES ($1, 'Test', 'Race', '1°1')",
      [raceStudentId]
    );
    const racedReservation = await repository.createReservation({
      id: randomUUID(),
      studentId: raceStudentId,
      startAt: new Date(Date.now() - 45 * 60 * 1000),
      endAt: new Date(Date.now() - 15 * 60 * 1000)
    });
    const [delivery, expiry] = await Promise.allSettled([
      repository.deliverReservation(racedReservation.id, adminUserId),
      repository.expireDueReservations()
    ]);
    if (delivery.status === "fulfilled") {
      assert.equal(delivery.value.kind, "EXPIRED");
    } else {
      assert.ok(
        typeof delivery.reason === "object" &&
        delivery.reason !== null &&
        "statusCode" in delivery.reason &&
        delivery.reason.statusCode === 409
      );
    }
    assert.equal(expiry.status, "fulfilled");
    const finalState = await testPool.query<{ status: string }>(
      "SELECT status FROM reservations WHERE id = $1",
      [racedReservation.id]
    );
    const faultCount = await testPool.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM faults WHERE reservation_id = $1",
      [racedReservation.id]
    );
    assert.equal(finalState.rows[0].status, "EXPIRED");
    assert.equal(faultCount.rows[0].count, 1);
  });

  it("revierte devolución si falla la falta y reasigna al marcar avería", async () => {
    const studentId = randomUUID();
    await testPool.query(
      "INSERT INTO users (id, email, password_hash, role) VALUES ($1, $2, 'test', 'STUDENT')",
      [studentId, `${studentId}@example.edu`]
    );
    await testPool.query(
      "INSERT INTO student_profiles (user_id, first_name, last_name, course) VALUES ($1, 'Test', 'Return', '1°1')",
      [studentId]
    );
    const startAt = new Date(Date.now() + 60 * 60 * 1000);
    const endAt = new Date(startAt.getTime() + 15 * 60 * 1000);
    const reservation = await repository.createReservation({
      id: randomUUID(),
      studentId,
      startAt,
      endAt
    });
    const nextReservationId = randomUUID();
    await testPool.query(
      `INSERT INTO reservations (id, student_id, notebook_number, start_at, end_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        nextReservationId,
        studentId,
        reservation.notebookNumber,
        new Date(startAt.getTime() + 60 * 60 * 1000),
        new Date(startAt.getTime() + 75 * 60 * 1000)
      ]
    );

    const delivery = await repository.deliverReservation(reservation.id, adminUserId);
    assert.equal(delivery.kind, "DELIVERED");
    if (delivery.kind !== "DELIVERED") return;
    await testPool.query(
      `UPDATE reservations
       SET start_at = clock_timestamp() - interval '21 minutes',
           end_at = clock_timestamp() - interval '6 minutes'
       WHERE id = $1`,
      [reservation.id]
    );
    await testPool.query(`
      CREATE FUNCTION reject_fault_insert() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'injected fault insert failure'; END;
      $$;
      CREATE TRIGGER reject_fault_insert BEFORE INSERT ON faults
      FOR EACH ROW EXECUTE FUNCTION reject_fault_insert();
    `);
    await assert.rejects(repository.returnLoan(delivery.loan.id, true, adminUserId));
    const unchanged = await testPool.query<{ status: string; loan_status: string; returned_at: Date | null }>(
      `SELECT r.status, l.status AS loan_status, l.returned_at FROM reservations r
       JOIN loans l ON l.id = r.loan_id WHERE r.id = $1`,
      [reservation.id]
    );
    assert.equal(unchanged.rows[0].status, "IN_USE");
    assert.equal(unchanged.rows[0].loan_status, "ACTIVE");
    assert.equal(unchanged.rows[0].returned_at, null);
    await testPool.query("DROP TRIGGER reject_fault_insert ON faults");
    await testPool.query("DROP FUNCTION reject_fault_insert()");

    const returned = await repository.returnLoan(delivery.loan.id, true, adminUserId);
    assert.equal(returned.faultCreated, true);
    assert.equal(returned.loan.status, "CLOSED");
    assert.equal(returned.notebookOutOfService, true);
    assert.ok(returned.affectedReservations.length >= 1);
    const reassignedNext = returned.affectedReservations.find((item) => item.id === nextReservationId);
    assert.ok(reassignedNext);
    assert.equal(reassignedNext.status, "CONFIRMED");
    assert.notEqual(reassignedNext.notebookNumber, reservation.notebookNumber);
    assert.ok(returned.affectedReservations.every((item) => item.notebookNumber !== reservation.notebookNumber));
    const cancelledForNoReplacement = returned.affectedReservations.filter((item) => item.status === "CANCELLED");
    assert.ok(cancelledForNoReplacement.length > 0);
    for (const cancelled of cancelledForNoReplacement) {
      const fault = await testPool.query(
        "SELECT 1 FROM faults WHERE reservation_id = $1",
        [cancelled.id]
      );
      assert.equal(fault.rowCount, 0);
    }

    const restored = await repository.restoreNotebook(reservation.notebookNumber, adminUserId);
    assert.equal(restored.status, "AVAILABLE");
  });

  it("busca estudiantes por apellido y curso, sin depender de reservas, nombre o email", async () => {
    const studentId = randomUUID();
    const emailMarker = `${studentId}-email-only-marker@example.edu`;
    const firstNameMarker = `${studentId}-firstname-only-marker`;
    await testPool.query(
      "INSERT INTO users (id, email, password_hash, role) VALUES ($1, $2, 'test', 'STUDENT')",
      [studentId, emailMarker]
    );
    await testPool.query(
      `INSERT INTO student_profiles (user_id, first_name, last_name, course)
       VALUES ($1, $2, $3, '4°7')`,
      [studentId, firstNameMarker, `${studentId}-pArTiAlSurname`]
    );

    const bySurname = await repository.searchAdminStudents({ lastName: "PARTIALSURNAME" });
    assert.deepEqual(bySurname.map((student) => student.userId), [studentId]);
    assert.equal(bySurname[0].email, emailMarker);
    assert.equal(bySurname[0].firstName, firstNameMarker);

    const byCourse = await repository.searchAdminStudents({ course: "°7" });
    assert.ok(byCourse.some((student) => student.userId === studentId));
    const firstNameOnly = await repository.searchAdminStudents({ lastName: firstNameMarker });
    assert.deepEqual(firstNameOnly, []);
    const emailOnly = await repository.searchAdminStudents({ lastName: `${studentId}-email-only-marker` });
    assert.deepEqual(emailOnly, []);

    const reservations = await testPool.query(
      "SELECT 1 FROM reservations WHERE student_id = $1",
      [studentId]
    );
    assert.equal(reservations.rowCount, 0);
  });

  it("recalcula ciclos, permite ajuste directo y bloquea solo nuevas reservas suspendidas", async () => {
    const studentId = randomUUID();
    await testPool.query(
      "INSERT INTO users (id, email, password_hash, role) VALUES ($1, $2, 'test', 'STUDENT')",
      [studentId, `${studentId}@example.edu`]
    );
    await testPool.query(
      "INSERT INTO student_profiles (user_id, first_name, last_name, course) VALUES ($1, 'Test', 'Discipline', '1°1')",
      [studentId]
    );

    const occurrenceDates = [
      new Date(Date.now() - 3 * 24 * 60 * 60 * 1000),
      new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
      new Date(Date.now() - 24 * 60 * 60 * 1000)
    ];
    const faultIds: string[] = [];
    for (const [index, occurredAt] of occurrenceDates.entries()) {
      const reservationId = randomUUID();
      const faultId = randomUUID();
      faultIds.push(faultId);
      await testPool.query(
        `INSERT INTO reservations (id, student_id, notebook_number, start_at, end_at, status)
         VALUES ($1, $2, 1, $3, $4, 'CANCELLED')`,
        [reservationId, studentId, occurredAt, new Date(occurredAt.getTime() + 15 * 60 * 1000)]
      );
      await testPool.query(
        `INSERT INTO faults (id, student_id, reservation_id, fault_type, occurred_at)
         VALUES ($1, $2, $3, 'NO_SHOW', $4)`,
        [faultId, studentId, reservationId, occurredAt]
      );
    }

    await repository.updateFault(faultIds[0], { active: true }, adminUserId, null);
    const afterRecalculation = await repository.getAdminDiscipline(studentId);
    assert.ok(afterRecalculation);
    assert.equal(
      afterRecalculation.suspendedUntil?.getTime(),
      occurrenceDates[2].getTime() + 504 * 60 * 60 * 1000
    );
    assert.equal(afterRecalculation.faults.filter((fault) => fault.active).length, 3);

    const startAt = new Date(Date.now() + 60 * 60 * 1000);
    await assert.rejects(
      repository.createReservation({
        id: randomUUID(),
        studentId,
        startAt,
        endAt: new Date(startAt.getTime() + 15 * 60 * 1000)
      }),
      (error: unknown) =>
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "STUDENT_SUSPENDED"
    );

    await repository.adjustSuspension(studentId, null, adminUserId, "Retiro administrativo");
    const afterAdjustment = await repository.getAdminDiscipline(studentId);
    assert.equal(afterAdjustment?.suspendedUntil, null);
    const existingReservation = await repository.createReservation({
      id: randomUUID(),
      studentId,
      startAt,
      endAt: new Date(startAt.getTime() + 15 * 60 * 1000)
    });

    await repository.updateFault(faultIds[2], { active: false }, adminUserId, "Falta corregida");
    const afterFaultCorrection = await repository.getAdminDiscipline(studentId);
    assert.equal(
      afterFaultCorrection?.suspendedUntil?.getTime(),
      occurrenceDates[1].getTime() + 168 * 60 * 60 * 1000
    );
    assert.ok(afterFaultCorrection?.audit.some((entry) => entry.operation === "SUSPENSION_ADJUSTED"));
    assert.ok(afterFaultCorrection?.audit.some((entry) => entry.operation === "FAULT_RETIRED"));
    const stillConfirmed = await testPool.query<{ status: string }>(
      "SELECT status FROM reservations WHERE id = $1",
      [existingReservation.id]
    );
    assert.equal(stillConfirmed.rows[0].status, "CONFIRMED");
  });

  it("consume el plus solo al extender la tenencia y compensa al siguiente estudiante afectado", async () => {
    const earlyStudentId = randomUUID();
    const lateStudentId = randomUUID();
    const nextStudentId = randomUUID();
    const overdueStudentId = randomUUID();
    const students: Array<[string, boolean]> = [
      [earlyStudentId, true],
      [lateStudentId, true],
      [nextStudentId, false],
      [overdueStudentId, true]
    ];
    for (const [index, [studentId, plusPending]] of students.entries()) {
      await testPool.query(
        "INSERT INTO users (id, email, password_hash, role) VALUES ($1, $2, 'test', 'STUDENT')",
        [studentId, `${studentId}-${index}@example.edu`]
      );
      await testPool.query(
        "INSERT INTO student_profiles (user_id, first_name, last_name, course, plus_pending) VALUES ($1, 'Test', 'Plus', '1°1', $2)",
        [studentId, plusPending]
      );
    }

    const earlyStart = new Date(Date.now() + 2 * 60 * 60 * 1000);
    const earlyReservation = await repository.createReservation({
      id: randomUUID(),
      studentId: earlyStudentId,
      startAt: earlyStart,
      endAt: new Date(earlyStart.getTime() + 15 * 60 * 1000)
    });
    assert.equal(earlyReservation.plusAvailable, true);
    const earlyDelivery = await repository.deliverReservation(earlyReservation.id, adminUserId, true);
    assert.equal(earlyDelivery.kind, "DELIVERED");
    if (earlyDelivery.kind !== "DELIVERED") return;
    await testPool.query(
      `UPDATE reservations
       SET start_at = clock_timestamp() - interval '5 minutes',
           end_at = clock_timestamp() + interval '10 minutes'
       WHERE id = $1`,
      [earlyReservation.id]
    );
    await repository.returnLoan(earlyDelivery.loan.id, false, adminUserId);
    const earlyState = await repository.getOwnDiscipline(earlyStudentId);
    assert.equal(earlyState.plusPending, true);

    const lateStart = new Date(Date.now() + 4 * 60 * 60 * 1000);
    const lateEnd = new Date(lateStart.getTime() + 15 * 60 * 1000);
    const lateReservation = await repository.createReservation({
      id: randomUUID(),
      studentId: lateStudentId,
      startAt: lateStart,
      endAt: lateEnd
    });
    assert.equal(lateReservation.plusAvailable, true);
    const nextReservation = await repository.createReservation({
      id: randomUUID(),
      studentId: nextStudentId,
      startAt: lateEnd,
      endAt: new Date(lateEnd.getTime() + 15 * 60 * 1000)
    });
    assert.equal(nextReservation.plusAvailable, false);
    assert.equal(nextReservation.notebookNumber, lateReservation.notebookNumber);
    const laterLateReservation = await repository.createReservation({
      id: randomUUID(),
      studentId: lateStudentId,
      startAt: new Date(lateEnd.getTime() + 15 * 60 * 1000),
      endAt: new Date(lateEnd.getTime() + 30 * 60 * 1000)
    });
    assert.equal(laterLateReservation.plusAvailable, false);
    await assert.rejects(
      repository.deliverReservation(laterLateReservation.id, adminUserId, true),
      (error: unknown) =>
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "PLUS_NOT_AVAILABLE"
    );
    const lateDelivery = await repository.deliverReservation(lateReservation.id, adminUserId, true);
    assert.equal(lateDelivery.kind, "DELIVERED");
    if (lateDelivery.kind !== "DELIVERED") return;
    assert.equal(lateDelivery.loan.plusActivated, true);
    await testPool.query(
      `UPDATE reservations
       SET start_at = clock_timestamp() - interval '25 minutes',
           end_at = clock_timestamp() - interval '10 minutes'
       WHERE id = $1`,
      [lateReservation.id]
    );
    await testPool.query(
      `UPDATE reservations
       SET start_at = clock_timestamp() - interval '12 minutes',
           end_at = clock_timestamp() + interval '3 minutes'
       WHERE id = $1`,
      [nextReservation.id]
    );
    await testPool.query(
      "UPDATE loans SET delivered_at = clock_timestamp() - interval '20 minutes' WHERE id = $1",
      [lateDelivery.loan.id]
    );

    const returned = await repository.returnLoan(lateDelivery.loan.id, false, adminUserId);
    assert.equal(returned.faultCreated, false);
    assert.equal(returned.compensationGranted, true);
    assert.equal((await repository.getOwnDiscipline(lateStudentId)).plusPending, false);
    assert.equal((await repository.getOwnDiscipline(nextStudentId)).plusPending, true);
    assert.equal(
      (await repository.listOwnReservations(nextStudentId))[0].plusAvailable,
      true
    );
    const adminNextReservation = (await repository.listAdminReservations())
      .find((reservation) => reservation.id === nextReservation.id);
    assert.equal(adminNextReservation?.plusAvailable, true);

    const overdueStart = new Date(lateEnd.getTime() + 30 * 60 * 1000);
    const overdueReservation = await repository.createReservation({
      id: randomUUID(),
      studentId: overdueStudentId,
      startAt: overdueStart,
      endAt: new Date(overdueStart.getTime() + 15 * 60 * 1000)
    });
    const overdueDelivery = await repository.deliverReservation(
      overdueReservation.id,
      adminUserId,
      true
    );
    assert.equal(overdueDelivery.kind, "DELIVERED");
    if (overdueDelivery.kind !== "DELIVERED") return;
    await testPool.query(
      `UPDATE reservations
       SET start_at = clock_timestamp() - interval '31 minutes',
           end_at = clock_timestamp() - interval '16 minutes'
       WHERE id = $1`,
      [overdueReservation.id]
    );
    await testPool.query(
      "UPDATE loans SET delivered_at = clock_timestamp() - interval '30 minutes' WHERE id = $1",
      [overdueDelivery.loan.id]
    );
    const overdueReturn = await repository.returnLoan(overdueDelivery.loan.id, false, adminUserId);
    assert.equal(overdueReturn.faultCreated, true);
    assert.equal(overdueReturn.compensationGranted, true);
    assert.equal((await repository.getOwnDiscipline(overdueStudentId)).plusPending, false);
    assert.equal((await repository.getOwnDiscipline(nextStudentId)).plusPending, true);
  });

  it("levanta una suspensión vigente de inmediato, la audita y rehabilita las reservas", async () => {
    const studentId = randomUUID();
    await testPool.query(
      "INSERT INTO users (id, email, password_hash, role) VALUES ($1, $2, 'test', 'STUDENT')",
      [studentId, `${studentId}@example.edu`]
    );
    await testPool.query(
      "INSERT INTO student_profiles (user_id, first_name, last_name, course) VALUES ($1, 'Test', 'Lift', '1°1')",
      [studentId]
    );
    await testPool.query(
      `INSERT INTO suspension_adjustments (student_id, suspended_until, source, updated_by_user_id)
       VALUES ($1, clock_timestamp() + interval '7 days', 'ADMIN', $2)`,
      [studentId, adminUserId]
    );

    const startAt = new Date(Date.now() + 60 * 60 * 1000);
    await assert.rejects(
      repository.createReservation({
        id: randomUUID(),
        studentId,
        startAt,
        endAt: new Date(startAt.getTime() + 15 * 60 * 1000)
      }),
      (error: unknown) =>
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "STUDENT_SUSPENDED"
    );

    await repository.adjustSuspension(
      studentId,
      null,
      adminUserId,
      "Suspensión aplicada por error"
    );
    const discipline = await repository.getAdminDiscipline(studentId);
    assert.ok(discipline);
    assert.equal(discipline.suspendedUntil, null);
    const adjustment = discipline.audit.find(
      (entry) => entry.operation === "SUSPENSION_ADJUSTED"
    );
    assert.ok(adjustment);
    assert.equal(adjustment.actorId, adminUserId);
    assert.equal(adjustment.reason, "Suspensión aplicada por error");
    assert.equal(adjustment.afterValue?.suspendedUntil, null);

    const stored = await testPool.query<{ suspended_until: Date | null; source: string }>(
      "SELECT suspended_until, source FROM suspension_adjustments WHERE student_id = $1",
      [studentId]
    );
    assert.equal(stored.rows[0].suspended_until, null);
    assert.equal(stored.rows[0].source, "ADMIN");

    const reservation = await repository.createReservation({
      id: randomUUID(),
      studentId,
      startAt,
      endAt: new Date(startAt.getTime() + 15 * 60 * 1000)
    });
    assert.equal(reservation.status, "CONFIRMED");
  });
});
