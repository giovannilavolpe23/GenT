import type {
  Loan,
  Notebook,
  Reservation,
  ReservationStatus,
  StudentProfile
} from "../domain/entities/resources.js";

export interface NewReservation {
  id: string;
  studentId: string;
  startAt: Date;
  endAt: Date;
}

export interface AdminReservation extends Reservation {
  studentEmail: string;
  firstName: string | null;
  lastName: string | null;
  course: string | null;
}

export interface AdminStudent {
  userId: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  course: string | null;
}

export interface AdminStudentSearch {
  lastName?: string;
  course?: string;
}

export interface ReassignedReservation {
  id: string;
  status: "CONFIRMED" | "CANCELLED";
  notebookNumber: number | null;
  reason: string | null;
}

export type CancelResult =
  | { kind: "CANCELLED"; reservation: Reservation }
  | { kind: "EXPIRED"; reservation: Reservation };

export type DeliveryResult =
  | { kind: "DELIVERED"; loan: Loan }
  | { kind: "EXPIRED"; reservation: Reservation };

export interface ReturnResult {
  loan: Loan;
  faultCreated: boolean;
  notebookOutOfService: boolean;
  affectedReservations: ReassignedReservation[];
}

export interface ResourceRepository {
  getProfile(studentId: string): Promise<StudentProfile | null>;
  saveProfile(profile: StudentProfile): Promise<StudentProfile>;
  createReservation(input: NewReservation): Promise<Reservation>;
  listOwnReservations(studentId: string): Promise<Reservation[]>;
  listAdminReservations(): Promise<AdminReservation[]>;
  searchAdminStudents(search: AdminStudentSearch): Promise<AdminStudent[]>;
  listNotebooks(): Promise<Notebook[]>;
  cancelReservation(reservationId: string, studentId: string): Promise<CancelResult>;
  deliverReservation(reservationId: string, adminId: string): Promise<DeliveryResult>;
  returnLoan(loanId: string, markNotebookOutOfService: boolean, adminId: string): Promise<ReturnResult>;
  restoreNotebook(number: number, adminId: string): Promise<Notebook>;
  expireDueReservations(): Promise<number>;
}

export type { Loan, Reservation, ReservationStatus, StudentProfile };
