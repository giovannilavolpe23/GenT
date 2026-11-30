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
    await testPool.query(usersSql.split("-- Down Migration")[0].replace("-- Up Migration", ""));
    await testPool.query(resourcesSql.split("-- Down Migration")[0].replace("-- Up Migration", ""));
    await testPool.query(loanStatusSql.split("-- Down Migration")[0].replace("-- Up Migration", ""));
    await testPool.query(loanStateConstraintSql.split("-- Down Migration")[0].replace("-- Up Migration", ""));
    await testPool.query(actorAuditSql.split("-- Down Migration")[0].replace("-- Up Migration", ""));
    await testPool.query(profileAuditSql.split("-- Down Migration")[0].replace("-- Up Migration", ""));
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
});
