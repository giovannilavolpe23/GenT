export type NotebookStatus = "AVAILABLE" | "OUT_OF_SERVICE";
export type ReservationStatus =
  | "CONFIRMED"
  | "IN_USE"
  | "COMPLETED"
  | "CANCELLED"
  | "EXPIRED";
export type FaultType = "NO_SHOW" | "LATE_CANCELLATION" | "LATE_RETURN";

export interface StudentProfile {
  userId: string;
  firstName: string;
  lastName: string;
  course: string;
}

export interface Reservation {
  id: string;
  studentId: string;
  notebookNumber: number;
  startAt: Date;
  endAt: Date;
  status: ReservationStatus;
  reason: string | null;
  loanId: string | null;
  createdAt: Date;
  plusAvailable: boolean;
}

export interface Loan {
  id: string;
  reservationId: string;
  studentId: string;
  notebookNumber: number;
  status: "ACTIVE" | "CLOSED";
  deliveredAt: Date;
  returnedAt: Date | null;
  plusActivated: boolean;
}

export interface Fault {
  id: string;
  studentId: string;
  reservationId: string;
  type: FaultType;
  occurredAt: Date;
  active: boolean;
}

export interface AdministrativeAudit {
  id: string;
  actorId: string | null;
  operation: string;
  entityType: "FAULT" | "SUSPENSION";
  entityId: string;
  beforeValue: Record<string, unknown> | null;
  afterValue: Record<string, unknown> | null;
  reason: string | null;
  createdAt: Date;
}

export interface StudentDiscipline {
  studentId: string;
  faults: Fault[];
  suspendedUntil: Date | null;
  plusPending: boolean;
}

export interface AdminStudentDiscipline extends StudentDiscipline {
  audit: AdministrativeAudit[];
}

export interface Notebook {
  number: number;
  status: NotebookStatus;
}

export interface ReservationInput {
  startAt: string;
  durationMinutes: number;
}

export const COURSES = [
  ...Array.from({ length: 5 }, (_, year) =>
    Array.from({ length: year === 3 || year === 4 ? 7 : 8 }, (_, index) => `${year + 1}°${index + 1}`)
  ).flat(),
  "6°1",
  "6°2",
  "6°3",
  "6°4",
  "6°5",
  "6°7"
] as const;
