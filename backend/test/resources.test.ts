import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import type { AddressInfo } from "node:net";
import express from "express";
import type { Reservation, StudentProfile, Notebook } from "../src/domain/entities/resources.js";
import type {
  AdminStudentDiscipline,
  AdminReservation,
  AdminStudent,
  CancelResult,
  DeliveryResult,
  FaultCorrection,
  ResourceRepository,
  ReturnResult
} from "../src/repositories/resourceRepository.js";
import type { StudentDiscipline } from "../src/domain/entities/resources.js";
import { AppError } from "../src/domain/errors/appError.js";
import {
  validateProfile,
  validateReservationInput,
  isNoShowDue,
  lateCancellationIsFault,
  lateReturnIsFault,
  isConsecutiveTurnTransition
} from "../src/domain/policies/reservationPolicy.js";
import { calculateSuspensionEnd } from "../src/domain/policies/disciplinePolicy.js";
import { COURSES } from "../src/domain/entities/resources.js";
import { createApp } from "../src/app.js";
import { JwtTokenService } from "../src/auth/jwt.js";
import { AuthService } from "../src/services/authService.js";
import { ResourceService } from "../src/services/resourceService.js";
import type { User } from "../src/domain/entities/user.js";
import type { NewUser, UserRepository } from "../src/repositories/userRepository.js";

const SECRET = "resource-test-secret-with-at-least-32-bytes";
const STUDENT_ID = "00000000-0000-4000-8000-000000000101";
const OTHER_STUDENT_ID = "00000000-0000-4000-8000-000000000102";
const ADMIN_ID = "00000000-0000-4000-8000-000000000103";
const RESERVATION_ID = "00000000-0000-4000-8000-000000000201";

class TestUsers implements UserRepository {
  private readonly users = new Map<string, User>();

  async createStudent(input: NewUser): Promise<User> {
    return this.insert(input);
  }

  async createInitialAdmin(input: NewUser): Promise<User> {
    return this.insert(input);
  }

  async findByEmail(email: string): Promise<User | null> {
    return [...this.users.values()].find((user) => user.email === email) ?? null;
  }

  private insert(input: NewUser): User {
    const user = { ...input, createdAt: new Date("2026-01-01T00:00:00.000Z") };
    this.users.set(user.id, user);
    return user;
  }
}

class TestHasher {
  async hash(password: string): Promise<string> {
    return password;
  }

  async verify(hash: string, password: string): Promise<boolean> {
    return hash === password;
  }
}

class MemoryResources implements ResourceRepository {
  readonly profiles = new Map<string, StudentProfile>();
  readonly reservations = new Map<string, Reservation>();
  readonly students: AdminStudent[] = [];

  async getProfile(studentId: string): Promise<StudentProfile | null> {
    return this.profiles.get(studentId) ?? null;
  }

  async saveProfile(profile: StudentProfile): Promise<StudentProfile> {
    this.profiles.set(profile.userId, profile);
    return profile;
  }

  async createReservation(): Promise<Reservation> {
    throw new Error("not used");
  }

  async listOwnReservations(studentId: string): Promise<Reservation[]> {
    return [...this.reservations.values()].filter((item) => item.studentId === studentId);
  }

  async listAdminReservations(): Promise<AdminReservation[]> {
    return [...this.reservations.values()].map((item) => ({
      ...item,
      studentEmail: `${item.studentId}@example.edu`,
      firstName: null,
      lastName: null,
      course: null,
      loanStatus: null
    }));
  }

  async searchAdminStudents(search: { lastName?: string; course?: string }): Promise<AdminStudent[]> {
    const normalize = (value: string) => value.toLocaleLowerCase();
    return this.students.filter((student) =>
      (search.lastName === undefined ||
        normalize(student.lastName ?? "").includes(normalize(search.lastName))) &&
      (search.course === undefined ||
        normalize(student.course ?? "").includes(normalize(search.course)))
    );
  }

  async listNotebooks(): Promise<Notebook[]> {
    return [{ number: 1, status: "AVAILABLE" }];
  }

  async cancelReservation(reservationId: string, studentId: string): Promise<CancelResult> {
    const reservation = this.reservations.get(reservationId);
    if (!reservation || reservation.studentId !== studentId) {
      throw new AppError(404, "RESERVATION_NOT_FOUND", "No se encontró.");
    }
    return { kind: "CANCELLED", reservation };
  }

  async deliverReservation(): Promise<DeliveryResult> {
    throw new Error("not used");
  }

  async returnLoan(): Promise<ReturnResult> {
    throw new Error("not used");
  }

  async getOwnDiscipline(studentId: string): Promise<StudentDiscipline> {
    return { studentId, faults: [], suspendedUntil: null, plusPending: false };
  }

  async getAdminDiscipline(studentId: string): Promise<AdminStudentDiscipline | null> {
    return {
      studentId,
      faults: [],
      suspendedUntil: null,
      plusPending: false,
      audit: []
    };
  }

  async updateFault(
    _faultId: string,
    _correction: FaultCorrection,
    _adminId: string,
    _reason: string | null
  ): Promise<string> {
    return STUDENT_ID;
  }

  async adjustSuspension(): Promise<void> {}

  async restoreNotebook(number: number): Promise<Notebook> {
    return { number, status: "AVAILABLE" };
  }

  async expireDueReservations(): Promise<number> {
    return 0;
  }
}

describe("catálogo, perfil y políticas temporales", () => {
  it("expone exactamente los cursos aprobados y no incluye 6°6", () => {
    assert.equal(COURSES.length, 44);
    assert.ok(COURSES.includes("1°8"));
    assert.ok(COURSES.includes("4°7"));
    assert.ok(COURSES.includes("5°7"));
    assert.ok(COURSES.includes("6°7"));
    assert.equal(COURSES.includes("6°6" as never), false);
  });

  it("no impone formato ni límite de longitud a nombre y apellido, pero exige valores presentes", () => {
    const unusualName = `${"x".repeat(300)} / O'Connor`;
    assert.deepEqual(validateProfile(unusualName, "Apellido (III)", "6°7"), {
      firstName: unusualName,
      lastName: "Apellido (III)",
      course: "6°7"
    });
    assert.throws(() => validateProfile("   ", "Apellido", "1°1"), (error: unknown) =>
      error instanceof AppError && error.code === "INVALID_PROFILE"
    );
    assert.throws(() => validateProfile("Nombre", "Apellido", "6°6"), (error: unknown) =>
      error instanceof AppError && error.code === "INVALID_COURSE"
    );
  });

  it("acepta el inicio inmediato a cinco minutos, cuatro horas y el horizonte exacto", () => {
    const now = new Date("2026-11-30T17:55:00-03:00");
    const immediate = validateReservationInput(
      { startAt: "2026-11-30T18:00:00-03:00", durationMinutes: 240 },
      now
    );
    assert.equal(immediate.endAt.toISOString(), "2026-12-01T01:00:00.000Z");
    const horizonNow = new Date("2026-11-30T18:00:00-03:00");
    const horizon = validateReservationInput(
      { startAt: "2026-12-07T18:00:00-03:00", durationMinutes: 15 },
      horizonNow
    );
    assert.equal(horizon.startAt.getTime() - horizonNow.getTime(), 168 * 60 * 60 * 1000);
  });

  it("aplica la ventana de cinco minutos solo para la fecha local actual y conserva el horizonte futuro", () => {
    const now = new Date("2026-11-30T10:10:00-03:00");
    const controlledClock = () => new Date(now);

    const immediate = validateReservationInput(
      { startAt: "2026-11-30T10:15:00-03:00", durationMinutes: 15 },
      controlledClock()
    );
    assert.equal(immediate.startAt.toISOString(), "2026-11-30T13:15:00.000Z");

    assert.throws(
      () => validateReservationInput(
        { startAt: "2026-11-30T10:30:00-03:00", durationMinutes: 15 },
        controlledClock()
      ),
      (error: unknown) => error instanceof AppError && error.code === "INVALID_START_TIME"
    );

    const future = validateReservationInput(
      { startAt: "2026-12-07T10:00:00-03:00", durationMinutes: 15 },
      controlledClock()
    );
    assert.equal(future.startAt.toISOString(), "2026-12-07T13:00:00.000Z");

    assert.throws(
      () => validateReservationInput(
        { startAt: "2026-12-07T10:15:00-03:00", durationMinutes: 15 },
        controlledClock()
      ),
      (error: unknown) => error instanceof AppError && error.code === "INVALID_START_TIME"
    );
  });

  it("rechaza formato/slot, duración, anticipación excesiva y cruce de turno", () => {
    const now = new Date("2026-11-30T10:00:00-03:00");
    const cases = [
      { startAt: "2026-11-30T10:01:00-03:00", durationMinutes: 15 },
      { startAt: "2026-11-30T10:15:00-03:00", durationMinutes: 14 },
      { startAt: "2026-11-30T10:15:00", durationMinutes: 15 },
      { startAt: "2026-02-30T10:15:00-03:00", durationMinutes: 15 },
      { startAt: "2026-12-07T10:15:00-03:00", durationMinutes: 15 },
      { startAt: "2026-11-30T12:30:00-03:00", durationMinutes: 30 }
    ];
    for (const input of cases) {
      assert.throws(() => validateReservationInput(input, now), AppError);
    }
  });

  it("acepta cierres exactos de turnos y evita extender reservas fuera del horario", () => {
    const now = new Date("2026-11-29T00:00:00Z");
    const validSlots = [
      "2026-11-30T07:45:00-03:00",
      "2026-11-30T12:30:00-03:00",
      "2026-11-30T13:00:00-03:00",
      "2026-11-30T17:45:00-03:00",
      "2026-11-30T18:00:00-03:00",
      "2026-11-30T22:45:00-03:00"
    ];
    for (const startAt of validSlots) {
      assert.doesNotThrow(() => validateReservationInput({ startAt, durationMinutes: 15 }, now));
    }
    assert.throws(
      () => validateReservationInput(
        { startAt: "2026-11-30T22:45:00-03:00", durationMinutes: 30 },
        now
      ),
      (error: unknown) => error instanceof AppError && error.code === "OUTSIDE_ALLOWED_HOURS"
    );
  });

  it("rechaza reservas que caen en sábado o domingo según la fecha local", () => {
    const now = new Date("2026-11-30T10:00:00-03:00");
    for (const startAt of [
      "2026-12-05T10:00:00-03:00",
      "2026-12-06T10:00:00-03:00"
    ]) {
      assert.throws(
        () => validateReservationInput({ startAt, durationMinutes: 15 }, now),
        (error: unknown) =>
          error instanceof AppError &&
          error.statusCode === 400 &&
          error.code === "WEEKEND_NOT_ALLOWED"
      );
    }

    assert.doesNotThrow(() =>
      validateReservationInput(
        { startAt: "2026-12-04T22:45:00-03:00", durationMinutes: 15 },
        now
      )
    );
  });

  it("aplica los límites exactos de no-show, cancelación y devolución", () => {
    const start = new Date("2026-11-30T10:00:00Z");
    const end15 = new Date(start.getTime() + 15 * 60_000);
    assert.equal(isNoShowDue(start, end15, new Date(end15.getTime() - 1)), false);
    assert.equal(isNoShowDue(start, end15, end15), true);

    const end30 = new Date(start.getTime() + 30 * 60_000);
    assert.equal(isNoShowDue(start, end30, new Date(start.getTime() + 20 * 60_000 - 1)), false);
    assert.equal(isNoShowDue(start, end30, new Date(start.getTime() + 20 * 60_000)), true);

    assert.equal(lateCancellationIsFault(start, new Date(start.getTime() - 10 * 60_000)), false);
    assert.equal(lateCancellationIsFault(start, new Date(start.getTime() - 10 * 60_000 + 1)), true);
    assert.equal(lateReturnIsFault(end30, new Date(end30.getTime() + 5 * 60_000)), false);
    assert.equal(lateReturnIsFault(end30, new Date(end30.getTime() + 5 * 60_000 + 1)), true);
    assert.equal(lateReturnIsFault(end30, new Date(end30.getTime() + 15 * 60_000), true), false);
    assert.equal(lateReturnIsFault(end30, new Date(end30.getTime() + 15 * 60_000 + 1), true), true);
  });

  it("calcula ciclos de tres faltas con suspensiones solapadas y reinicio", () => {
    const first = new Date("2026-01-01T00:00:00Z");
    const second = new Date("2026-01-02T00:00:00Z");
    const third = new Date("2026-01-03T00:00:00Z");
    assert.equal(
      calculateSuspensionEnd([
        { occurredAt: third },
        { occurredAt: first },
        { occurredAt: second }
      ])?.toISOString(),
      "2026-01-24T00:00:00.000Z"
    );
    assert.equal(
      calculateSuspensionEnd([
        { occurredAt: first },
        { occurredAt: second },
        { occurredAt: third },
        { occurredAt: new Date("2026-01-25T00:00:00Z") }
      ])?.toISOString(),
      "2026-02-01T00:00:00.000Z"
    );
    assert.equal(calculateSuspensionEnd([]), null);
  });

  it("reconoce solo continuidad exacta entre turnos consecutivos del mismo día", () => {
    const morning = {
      startAt: new Date("2026-11-30T09:45:00Z"),
      endAt: new Date("2026-11-30T15:45:00Z")
    };
    const midday = {
      startAt: new Date("2026-11-30T16:00:00Z"),
      endAt: new Date("2026-11-30T18:00:00Z")
    };
    assert.equal(isConsecutiveTurnTransition(morning, midday), true);

    const night = {
      startAt: new Date("2026-12-01T21:00:00Z"),
      endAt: new Date("2026-12-02T02:00:00Z")
    };
    const nextMorning = {
      startAt: new Date("2026-12-02T10:45:00Z"),
      endAt: new Date("2026-12-02T11:00:00Z")
    };
    assert.equal(isConsecutiveTurnTransition(night, nextMorning), false);

    const gapSecond = {
      startAt: new Date("2026-11-30T16:15:00Z"),
      endAt: new Date("2026-11-30T18:15:00Z")
    };
    assert.equal(isConsecutiveTurnTransition(morning, gapSecond), false);
  });
});

describe("contrato HTTP de perfil y acceso a recursos", () => {
  const users = new TestUsers();
  const tokenService = new JwtTokenService(SECRET);
  const auth = new AuthService(users, new TestHasher(), tokenService);
  const memoryResources = new MemoryResources();
  const app = createApp(auth, tokenService, new ResourceService(memoryResources));
  let server: ReturnType<typeof app.listen>;
  let baseUrl: string;
  let studentToken: string;
  let otherToken: string;
  let adminToken: string;

  before(async () => {
    await users.createStudent({
      id: STUDENT_ID, email: "one@example.edu", passwordHash: "pw", role: "STUDENT"
    });
    await users.createStudent({
      id: OTHER_STUDENT_ID, email: "two@example.edu", passwordHash: "pw", role: "STUDENT"
    });
    await users.createInitialAdmin({
      id: ADMIN_ID, email: "admin@example.edu", passwordHash: "pw", role: "ADMIN"
    });
    studentToken = await tokenService.issue({ id: STUDENT_ID, role: "STUDENT" });
    otherToken = await tokenService.issue({ id: OTHER_STUDENT_ID, role: "STUDENT" });
    adminToken = await tokenService.issue({ id: ADMIN_ID, role: "ADMIN" });

    memoryResources.reservations.set(RESERVATION_ID, {
      id: RESERVATION_ID,
      studentId: OTHER_STUDENT_ID,
      notebookNumber: 1,
      startAt: new Date("2026-12-01T13:00:00Z"),
      endAt: new Date("2026-12-01T13:15:00Z"),
      status: "CONFIRMED",
      reason: null,
      loanId: null,
      createdAt: new Date("2026-01-01T00:00:00Z"),
      plusAvailable: false
    });
    memoryResources.students.push(
      {
        userId: STUDENT_ID,
        email: "private-email-marker@example.edu",
        firstName: "SearchFirstMarker",
        lastName: "McDonaldson",
        course: "4°7"
      },
      {
        userId: OTHER_STUDENT_ID,
        email: "other@example.edu",
        firstName: "Donald",
        lastName: "Rivera",
        course: "4°1"
      }
    );

    server = app.listen(0);
    await new Promise<void>((resolve) => server.once("listening", resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  after(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    );
  });

  async function send(path: string, token?: string, init?: RequestInit): Promise<Response> {
    const headers = new Headers(init?.headers);
    if (token) headers.set("authorization", `Bearer ${token}`);
    return fetch(`${baseUrl}${path}`, { ...init, headers });
  }

  it("permite consultar el catálogo y guardar perfil con campos exactos", async () => {
    const catalog = await send("/api/courses");
    assert.equal(catalog.status, 200);
    const courses = await catalog.json() as { courses: string[] };
    assert.equal(courses.courses.length, 44);

    const saved = await send("/api/profile/me", studentToken, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ firstName: "Ana / B.", lastName: "Del Río", course: "4°7" })
    });
    assert.equal(saved.status, 200);
    assert.deepEqual((await saved.json() as { profile: StudentProfile }).profile, {
      userId: STUDENT_ID,
      firstName: "Ana / B.",
      lastName: "Del Río",
      course: "4°7"
    });
  });

  it("rechaza por HTTP una reserva que cae en fin de semana", async () => {
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Argentina/Buenos_Aires",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    });
    const parts = Object.fromEntries(
      formatter.formatToParts(new Date())
        .filter((part) => part.type !== "literal")
        .map((part) => [part.type, part.value])
    );
    const today = new Date(
      Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), 12)
    );
    const weekday = today.getUTCDay();
    const daysUntilWeekend = weekday === 0 ? 6 : weekday === 6 ? 1 : 6 - weekday;
    const weekend = new Date(today.getTime() + daysUntilWeekend * 24 * 60 * 60 * 1000);
    const startAt = `${weekend.toISOString().slice(0, 10)}T10:00:00-03:00`;

    const response = await send("/api/reservations", studentToken, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ startAt, durationMinutes: 15 })
    });
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), {
      error: {
        code: "WEEKEND_NOT_ALLOWED",
        message: "No se pueden reservar notebooks los sábados ni los domingos."
      }
    });
  });

  it("rechaza campos extra, roles incorrectos y accesos a reservas ajenas", async () => {
    const invalid = await send("/api/profile/me", studentToken, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ firstName: "Ana", lastName: "Río", course: "1°1", extra: true })
    });
    assert.equal(invalid.status, 400);

    const studentAdminView = await send("/api/admin/reservations", studentToken);
    assert.equal(studentAdminView.status, 403);
    const adminProfile = await send("/api/profile/me", adminToken);
    assert.equal(adminProfile.status, 403);
    const otherStudentCancel = await send(`/api/reservations/${RESERVATION_ID}/cancel`, studentToken, {
      method: "POST"
    });
    assert.equal(otherStudentCancel.status, 404);

    const own = await send("/api/reservations/me", studentToken);
    assert.equal(own.status, 200);
    assert.deepEqual((await own.json() as { reservations: Reservation[] }).reservations, []);

    const otherOwn = await send("/api/reservations/me", otherToken);
    assert.equal((await otherOwn.json() as { reservations: Reservation[] }).reservations.length, 1);
  });

  it("permite al administrador ver reservas y notebooks, no a estudiantes", async () => {
    const adminReservations = await send("/api/admin/reservations", adminToken);
    assert.equal(adminReservations.status, 200);
    const adminReservationsBody = await adminReservations.json() as {
      reservations: AdminReservation[];
    };
    assert.equal(adminReservationsBody.reservations[0]?.loanStatus, null);
    const adminNotebooks = await send("/api/admin/notebooks", adminToken);
    assert.equal(adminNotebooks.status, 200);
    const studentNotebooks = await send("/api/admin/notebooks", studentToken);
    assert.equal(studentNotebooks.status, 403);
  });

  it("permite buscar estudiantes por apellido y curso parcial sin distinguir mayúsculas", async () => {
    const surname = await send("/api/admin/students?lastName=dOnAlD", adminToken);
    assert.equal(surname.status, 200);
    const surnameResult = await surname.json() as { students: AdminStudent[] };
    assert.deepEqual(surnameResult.students.map((student) => student.userId), [STUDENT_ID]);

    const course = await send("/api/admin/students?course=%C2%B07", adminToken);
    assert.equal(course.status, 200);
    const courseResult = await course.json() as { students: AdminStudent[] };
    assert.deepEqual(courseResult.students.map((student) => student.userId), [STUDENT_ID]);
    assert.equal(surnameResult.students[0].lastName, "McDonaldson");

    const combined = await send(
      "/api/admin/students?lastName=dOnAlD&course=4%C2%B07",
      adminToken
    );
    assert.deepEqual(
      (await combined.json() as { students: AdminStudent[] }).students.map((student) => student.userId),
      [STUDENT_ID]
    );
    const mismatch = await send(
      "/api/admin/students?lastName=dOnAlD&course=1%C2%B01",
      adminToken
    );
    assert.deepEqual((await mismatch.json() as { students: AdminStudent[] }).students, []);
  });

  it("solo filtra por apellido/curso e incluye estudiantes sin reservas", async () => {
    const result = await send("/api/admin/students?lastName=McDonald", adminToken);
    assert.equal(result.status, 200);
    const body = await result.json() as { students: AdminStudent[] };
    assert.deepEqual(body.students.map((student) => student.userId), [STUDENT_ID]);
    assert.equal(memoryResources.reservations.has(STUDENT_ID), false);

    const firstNameOnly = await send("/api/admin/students?lastName=SearchFirstMarker", adminToken);
    assert.deepEqual((await firstNameOnly.json() as { students: AdminStudent[] }).students, []);
    const emailOnly = await send("/api/admin/students?lastName=private-email-marker", adminToken);
    assert.deepEqual((await emailOnly.json() as { students: AdminStudent[] }).students, []);
  });

  it("rechaza búsqueda de estudiantes sin permiso o con query inválido usando error estándar", async () => {
    const forbidden = await send("/api/admin/students?lastName=McDonald", studentToken);
    assert.equal(forbidden.status, 403);
    assert.deepEqual(await forbidden.json(), {
      error: { code: "FORBIDDEN", message: "No tenés permiso para realizar esta operación." }
    });

    const invalid = await send("/api/admin/students?firstName=Ana", adminToken);
    assert.equal(invalid.status, 400);
    assert.deepEqual(await invalid.json(), {
      error: {
        code: "INVALID_REQUEST",
        message: "Solo se admiten los filtros apellido y curso."
      }
    });
    const missingFilter = await send("/api/admin/students", adminToken);
    assert.equal(missingFilter.status, 400);
    assert.equal((await missingFilter.json() as { error: { code: string } }).error.code, "INVALID_REQUEST");
  });

  it("limita el estado disciplinario propio y las operaciones disciplinarias al administrador", async () => {
    const own = await send("/api/discipline/me", studentToken);
    assert.equal(own.status, 200);
    assert.equal(
      (await own.json() as { discipline: StudentDiscipline }).discipline.studentId,
      STUDENT_ID
    );

    const otherStudent = await send(
      `/api/admin/students/${STUDENT_ID}/discipline`,
      otherToken
    );
    assert.equal(otherStudent.status, 403);
    const adminView = await send(
      `/api/admin/students/${STUDENT_ID}/discipline`,
      adminToken
    );
    assert.equal(adminView.status, 200);
    assert.equal(
      (await adminView.json() as { discipline: AdminStudentDiscipline }).discipline.audit.length,
      0
    );

    const invalidFaultUpdate = await send("/api/admin/faults/00000000-0000-4000-8000-000000000301", adminToken, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ active: "false" })
    });
    assert.equal(invalidFaultUpdate.status, 400);
    const forbiddenFaultUpdate = await send(
      "/api/admin/faults/00000000-0000-4000-8000-000000000301",
      studentToken,
      {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ active: false })
      }
    );
    assert.equal(forbiddenFaultUpdate.status, 403);

    const invalidAdjustment = await send(
      `/api/admin/students/${STUDENT_ID}/suspension`,
      adminToken,
      {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ suspendedUntil: "tomorrow" })
      }
    );
    assert.equal(invalidAdjustment.status, 400);
    const impossibleDate = await send("/api/admin/faults/00000000-0000-4000-8000-000000000301", adminToken, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ occurredAt: "2026-02-30T12:00:00Z" })
    });
    assert.equal(impossibleDate.status, 400);
    const invalidPlus = await send(
      `/api/admin/reservations/${RESERVATION_ID}/delivery`,
      adminToken,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ activatePlus: "true" })
      }
    );
    assert.equal(invalidPlus.status, 400);
  });
});
