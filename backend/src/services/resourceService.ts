import { randomUUID } from "node:crypto";
import {
  type ReservationInput,
  type StudentProfile
} from "../domain/entities/resources.js";
import { AppError } from "../domain/errors/appError.js";
import { validateProfile, validateReservationInput } from "../domain/policies/reservationPolicy.js";
import type {
  AdminStudentSearch,
  ResourceRepository
} from "../repositories/resourceRepository.js";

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

  async deliverReservation(reservationId: string, adminId: string) {
    const result = await this.resources.deliverReservation(reservationId, adminId);
    if (result.kind === "EXPIRED") {
      throw new AppError(409, "RESERVATION_EXPIRED", "La reserva venció antes de registrar la entrega.");
    }
    return result.loan;
  }

  async returnLoan(loanId: string, markNotebookOutOfService: boolean, adminId: string) {
    return this.resources.returnLoan(loanId, markNotebookOutOfService, adminId);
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
