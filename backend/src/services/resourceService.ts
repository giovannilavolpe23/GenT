import { randomUUID } from "node:crypto";
import {
  type FaultType,
  type ReservationInput,
  type StudentProfile
} from "../domain/entities/resources.js";
import { AppError } from "../domain/errors/appError.js";
import {
  validateProfile,
  validateReservationInput
} from "../domain/policies/reservationPolicy.js";
import type {
  AdminStudentSearch,
  FaultCorrection,
  ResourceRepository
} from "../repositories/resourceRepository.js";

const ISO_INSTANT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|([+-])(\d{2}):(\d{2}))$/i;
const FAULT_TYPES: FaultType[] = ["NO_SHOW", "LATE_CANCELLATION", "LATE_RETURN"];

function parseInstant(value: unknown, field: string): Date {
  if (typeof value !== "string") {
    throw new AppError(400, "INVALID_REQUEST", `${field} debe ser una fecha ISO 8601 con zona horaria.`);
  }
  const match = value.match(ISO_INSTANT);
  if (!match) {
    throw new AppError(400, "INVALID_REQUEST", `${field} debe ser una fecha ISO 8601 con zona horaria.`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6] ?? "0");
  const offsetHour = Number(match[10] ?? "0");
  const offsetMinute = Number(match[11] ?? "0");
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > daysInMonth[month - 1] ||
    hour > 23 ||
    minute > 59 ||
    second > 59 ||
    offsetHour > 14 ||
    offsetMinute > 59 ||
    (offsetHour === 14 && offsetMinute !== 0)
  ) {
    throw new AppError(400, "INVALID_REQUEST", `${field} debe ser una fecha válida.`);
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new AppError(400, "INVALID_REQUEST", `${field} debe ser una fecha válida.`);
  }
  return date;
}

function parseReason(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string") {
    throw new AppError(400, "INVALID_REQUEST", "reason debe ser texto.");
  }
  return value.trim() || null;
}

export class ResourceService {
  constructor(private readonly resources: ResourceRepository) {}

  async getProfile(studentId: string): Promise<StudentProfile | null> {
    return this.resources.getProfile(studentId);
  }

  async updateProfile(studentId: string, firstName: unknown, lastName: unknown, course: unknown) {
    const profile = validateProfile(firstName, lastName, course);
    return this.resources.saveProfile({ userId: studentId, ...profile });
  }

  async createReservation(studentId: string, input: ReservationInput) {
    const validated = validateReservationInput(input, new Date());
    return this.resources.createReservation({
      id: randomUUID(),
      studentId,
      startAt: validated.startAt,
      endAt: validated.endAt
    });
  }

  async listOwnReservations(studentId: string) {
    return this.resources.listOwnReservations(studentId);
  }

  async listAdminReservations() {
    return this.resources.listAdminReservations();
  }

  async searchAdminStudents(lastName: unknown, course: unknown) {
    const search: AdminStudentSearch = {};
    for (const [field, value] of [["lastName", lastName], ["course", course]] as const) {
      if (value === undefined) continue;
      if (typeof value !== "string" || value.trim().length === 0) {
        throw new AppError(400, "INVALID_REQUEST", "La búsqueda debe incluir apellido o curso no vacío.");
      }
      search[field] = value.trim();
    }
    if (search.lastName === undefined && search.course === undefined) {
      throw new AppError(400, "INVALID_REQUEST", "La búsqueda debe incluir apellido o curso.");
    }
    return this.resources.searchAdminStudents(search);
  }

  async listNotebooks() {
    return this.resources.listNotebooks();
  }

  async cancelReservation(reservationId: string, studentId: string) {
    const result = await this.resources.cancelReservation(reservationId, studentId);
    if (result.kind === "EXPIRED") {
      throw new AppError(409, "RESERVATION_EXPIRED", "La reserva venció por falta de entrega y se registró la falta.");
    }
    return result.reservation;
  }

  async deliverReservation(reservationId: string, adminId: string, activatePlus: boolean) {
    const result = await this.resources.deliverReservation(reservationId, adminId, activatePlus);
    if (result.kind === "EXPIRED") {
      throw new AppError(409, "RESERVATION_EXPIRED", "La reserva venció antes de registrar la entrega.");
    }
    return result.loan;
  }

  async returnLoan(loanId: string, markNotebookOutOfService: boolean, adminId: string) {
    return this.resources.returnLoan(loanId, markNotebookOutOfService, adminId);
  }

  async getOwnDiscipline(studentId: string) {
    return this.resources.getOwnDiscipline(studentId);
  }

  async getAdminDiscipline(studentId: string) {
    const discipline = await this.resources.getAdminDiscipline(studentId);
    if (!discipline) {
      throw new AppError(404, "STUDENT_NOT_FOUND", "No se encontró el estudiante.");
    }
    return discipline;
  }

  async updateFault(faultId: string, input: Record<string, unknown>, adminId: string) {
    const correction: FaultCorrection = {};
    if ("type" in input) {
      if (typeof input.type !== "string" || !FAULT_TYPES.includes(input.type as FaultType)) {
        throw new AppError(400, "INVALID_REQUEST", "type no es un tipo de falta válido.");
      }
      correction.type = input.type as FaultType;
    }
    if ("occurredAt" in input) {
      correction.occurredAt = parseInstant(input.occurredAt, "occurredAt");
    }
    if ("active" in input) {
      if (typeof input.active !== "boolean") {
        throw new AppError(400, "INVALID_REQUEST", "active debe ser booleano.");
      }
      correction.active = input.active;
    }
    if (Object.keys(correction).length === 0) {
      throw new AppError(400, "INVALID_REQUEST", "Indicá al menos un campo para corregir.");
    }
    const studentId = await this.resources.updateFault(
      faultId,
      correction,
      adminId,
      parseReason(input.reason)
    );
    return this.getAdminDiscipline(studentId);
  }

  async adjustSuspension(
    studentId: string,
    input: { suspendedUntil: unknown; reason?: unknown },
    adminId: string
  ) {
    const suspendedUntil = input.suspendedUntil === null
      ? null
      : parseInstant(input.suspendedUntil, "suspendedUntil");
    await this.resources.adjustSuspension(
      studentId,
      suspendedUntil,
      adminId,
      parseReason(input.reason)
    );
    return this.getAdminDiscipline(studentId);
  }

  async restoreNotebook(number: number, adminId: string) {
    if (!Number.isInteger(number) || number < 1 || number > 50) {
      throw new AppError(400, "INVALID_NOTEBOOK_NUMBER", "El número de notebook debe estar entre 1 y 50.");
    }
    return this.resources.restoreNotebook(number, adminId);
  }

  async expireDueReservations(): Promise<number> {
    return this.resources.expireDueReservations();
  }
}
