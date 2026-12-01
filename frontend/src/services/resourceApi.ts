import { authenticatedRequest, publicRequest } from "./authApi";

export type ReservationStatus =
  | "CONFIRMED"
  | "IN_USE"
  | "COMPLETED"
  | "CANCELLED"
  | "EXPIRED";
export type LoanStatus = "ACTIVE" | "CLOSED";
export type FaultType = "NO_SHOW" | "LATE_CANCELLATION" | "LATE_RETURN";
export type NotebookStatus = "AVAILABLE" | "OUT_OF_SERVICE";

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
  startAt: string;
  endAt: string;
  status: ReservationStatus;
  reason: string | null;
  loanId: string | null;
  createdAt: string;
  plusAvailable: boolean;
}

export interface AdminReservation extends Reservation {
  studentEmail: string;
  firstName: string | null;
  lastName: string | null;
  course: string | null;
  loanStatus: LoanStatus | null;
}

export interface Fault {
  id: string;
  reservationId: string;
  type: FaultType;
  occurredAt: string;
  active: boolean;
}

export interface AuditEntry {
  id: string;
  actorId: string | null;
  operation: string;
  entityType: "FAULT" | "SUSPENSION";
  entityId: string;
  beforeValue: Record<string, unknown> | null;
  afterValue: Record<string, unknown> | null;
  reason: string | null;
  createdAt: string;
}

export interface Discipline {
  studentId: string;
  faults: Fault[];
  suspendedUntil: string | null;
  plusPending: boolean;
}

export interface AdminDiscipline extends Discipline {
  audit: AuditEntry[];
}

export interface AdminStudent {
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
  course: string;
}

export interface Notebook {
  number: number;
  status: NotebookStatus;
}

export interface ReturnResult {
  loan: { id: string; status: "CLOSED"; returnedAt: string };
  faultCreated: boolean;
  compensationGranted: boolean;
  notebookStatus: NotebookStatus;
  affectedReservations: Array<{
    id: string;
    status: ReservationStatus;
    notebookNumber: number | null;
  }>;
}

function jsonBody(value: unknown): Pick<RequestInit, "headers" | "body"> {
  return {
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(value)
  };
}

export async function getCourses(): Promise<string[]> {
  const response = await publicRequest<{ courses: string[] }>("/api/courses");
  return response.courses;
}

export async function getProfile(token: string): Promise<StudentProfile | null> {
  const response = await authenticatedRequest<{ profile: StudentProfile | null }>(
    "/api/profile/me",
    token
  );
  return response.profile;
}

export async function saveProfile(
  token: string,
  profile: Pick<StudentProfile, "firstName" | "lastName" | "course">
): Promise<StudentProfile> {
  const response = await authenticatedRequest<{ profile: StudentProfile }>(
    "/api/profile/me",
    token,
    { method: "PUT", ...jsonBody(profile) }
  );
  return response.profile;
}

export async function getOwnReservations(token: string): Promise<Reservation[]> {
  const response = await authenticatedRequest<{ reservations: Reservation[] }>(
    "/api/reservations/me",
    token
  );
  return response.reservations;
}

export async function createReservation(
  token: string,
  startAt: string,
  durationMinutes: number
): Promise<Reservation> {
  const response = await authenticatedRequest<{ reservation: Reservation }>(
    "/api/reservations",
    token,
    { method: "POST", ...jsonBody({ startAt, durationMinutes }) }
  );
  return response.reservation;
}

export async function cancelReservation(token: string, reservationId: string): Promise<void> {
  await authenticatedRequest<{ reservation: Reservation }>(
    `/api/reservations/${encodeURIComponent(reservationId)}/cancel`,
    token,
    { method: "POST" }
  );
}

export async function getOwnDiscipline(token: string): Promise<Discipline> {
  const response = await authenticatedRequest<{ discipline: Discipline }>(
    "/api/discipline/me",
    token
  );
  return response.discipline;
}

export async function getAdminReservations(token: string): Promise<AdminReservation[]> {
  const response = await authenticatedRequest<{ reservations: AdminReservation[] }>(
    "/api/admin/reservations",
    token
  );
  return response.reservations;
}

export async function searchStudents(
  token: string,
  lastName: string,
  course: string
): Promise<AdminStudent[]> {
  const params = new URLSearchParams();
  if (lastName.trim()) params.set("lastName", lastName.trim());
  if (course.trim()) params.set("course", course.trim());
  const response = await authenticatedRequest<{ students: AdminStudent[] }>(
    `/api/admin/students?${params.toString()}`,
    token
  );
  return response.students;
}

export async function getAdminDiscipline(
  token: string,
  studentId: string
): Promise<AdminDiscipline> {
  const response = await authenticatedRequest<{ discipline: AdminDiscipline }>(
    `/api/admin/students/${encodeURIComponent(studentId)}/discipline`,
    token
  );
  return response.discipline;
}

export async function updateFault(
  token: string,
  faultId: string,
  update: Partial<Pick<Fault, "type" | "occurredAt" | "active">> & { reason?: string }
): Promise<AdminDiscipline> {
  const response = await authenticatedRequest<{ discipline: AdminDiscipline }>(
    `/api/admin/faults/${encodeURIComponent(faultId)}`,
    token,
    { method: "PATCH", ...jsonBody(update) }
  );
  return response.discipline;
}

export async function adjustSuspension(
  token: string,
  studentId: string,
  suspendedUntil: string | null,
  reason: string
): Promise<AdminDiscipline> {
  const response = await authenticatedRequest<{ discipline: AdminDiscipline }>(
    `/api/admin/students/${encodeURIComponent(studentId)}/suspension`,
    token,
    {
      method: "PUT",
      ...jsonBody({ suspendedUntil, ...(reason.trim() ? { reason: reason.trim() } : {}) })
    }
  );
  return response.discipline;
}

export async function getNotebooks(token: string): Promise<Notebook[]> {
  const response = await authenticatedRequest<{ notebooks: Notebook[] }>(
    "/api/admin/notebooks",
    token
  );
  return response.notebooks;
}

export async function deliverReservation(
  token: string,
  reservationId: string,
  activatePlus: boolean
): Promise<void> {
  await authenticatedRequest(
    `/api/admin/reservations/${encodeURIComponent(reservationId)}/delivery`,
    token,
    { method: "POST", ...jsonBody({ activatePlus }) }
  );
}

export async function returnLoan(
  token: string,
  loanId: string,
  markNotebookOutOfService: boolean
): Promise<ReturnResult> {
  return authenticatedRequest(
    `/api/admin/loans/${encodeURIComponent(loanId)}/return`,
    token,
    { method: "POST", ...jsonBody({ markNotebookOutOfService }) }
  );
}

export async function restoreNotebook(token: string, number: number): Promise<void> {
  await authenticatedRequest(
    `/api/admin/notebooks/${number}/restore-service`,
    token,
    { method: "POST" }
  );
}
