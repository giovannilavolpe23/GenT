import type { Request, RequestHandler } from "express";
import type { ResourceService } from "../services/resourceService.js";
import { AppError } from "../domain/errors/appError.js";

type ControllerHandlers = {
  getProfile: RequestHandler;
  updateProfile: RequestHandler;
  createReservation: RequestHandler;
  ownReservations: RequestHandler;
  cancelReservation: RequestHandler;
  adminReservations: RequestHandler;
  adminStudents: RequestHandler;
  notebooks: RequestHandler;
  deliverReservation: RequestHandler;
  returnLoan: RequestHandler;
  restoreNotebook: RequestHandler;
  ownDiscipline: RequestHandler;
  adminDiscipline: RequestHandler;
  updateFault: RequestHandler;
  adjustSuspension: RequestHandler;
};

function isObjectBody(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(body: unknown, allowed: string[]): body is Record<string, unknown> {
  return isObjectBody(body) && Object.keys(body).every((key) => allowed.includes(key));
}

function hasNoBody(request: Request): boolean {
  return request.body === undefined || hasOnlyKeys(request.body, []);
}

function invalidBody(response: Parameters<RequestHandler>[1]): void {
  response.status(400).json({
    error: { code: "INVALID_REQUEST", message: "El cuerpo de la solicitud no es válido." }
  });
}

function requireStudentId(request: Request): string {
  if (!request.auth || request.auth.role !== "STUDENT") {
    throw new AppError(403, "FORBIDDEN", "La operación requiere un estudiante autenticado.");
  }
  return request.auth.userId;
}

function requireAdmin(request: Request): string {
  if (!request.auth || request.auth.role !== "ADMIN") {
    throw new AppError(403, "FORBIDDEN", "La operación requiere permisos de administrador.");
  }
  return request.auth.userId;
}

function requirePathId(value: string | string[] | undefined, field: string): string {
  if (
    typeof value !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  ) {
    throw new AppError(400, "INVALID_ID", `${field} debe ser un UUID válido.`);
  }
  return value;
}

function run(
  action: (request: Parameters<RequestHandler>[0], response: Parameters<RequestHandler>[1]) => Promise<void>
): RequestHandler {
  return (request, response, next) => {
    void action(request, response).catch(next);
  };
}

export function createResourceController(service: ResourceService): ControllerHandlers {
  return {
    getProfile: run(async (request, response) => {
      const profile = await service.getProfile(requireStudentId(request));
      response.status(200).json({ profile });
    }),
    updateProfile: run(async (request, response) => {
      if (!hasOnlyKeys(request.body, ["firstName", "lastName", "course"])) {
        invalidBody(response);
        return;
      }
      const profile = await service.updateProfile(
        requireStudentId(request),
        request.body.firstName,
        request.body.lastName,
        request.body.course
      );
      response.status(200).json({ profile });
    }),
    createReservation: run(async (request, response) => {
      if (!hasOnlyKeys(request.body, ["startAt", "durationMinutes"])) {
        invalidBody(response);
        return;
      }
      const reservation = await service.createReservation(requireStudentId(request), {
        startAt: request.body.startAt as string,
        durationMinutes: request.body.durationMinutes as number
      });
      response.status(201).json({ reservation });
    }),
    ownReservations: run(async (request, response) => {
      const reservations = await service.listOwnReservations(requireStudentId(request));
      response.status(200).json({ reservations });
    }),
    cancelReservation: run(async (request, response) => {
      if (!hasNoBody(request)) {
        invalidBody(response);
        return;
      }
      const id = requirePathId(request.params.reservationId, "reservationId");
      const reservation = await service.cancelReservation(id, requireStudentId(request));
      response.status(200).json({ reservation });
    }),
    adminReservations: run(async (request, response) => {
      requireAdmin(request);
      const reservations = await service.listAdminReservations();
      response.status(200).json({ reservations });
    }),
    adminStudents: run(async (request, response) => {
      requireAdmin(request);
      if (Object.keys(request.query).some((key) => key !== "lastName" && key !== "course")) {
        throw new AppError(400, "INVALID_REQUEST", "Solo se admiten los filtros apellido y curso.");
      }
      const students = await service.searchAdminStudents(
        request.query.lastName,
        request.query.course
      );
      response.status(200).json({ students });
    }),
    notebooks: run(async (request, response) => {
      requireAdmin(request);
      const notebooks = await service.listNotebooks();
      response.status(200).json({ notebooks });
    }),
    ownDiscipline: run(async (request, response) => {
      const discipline = await service.getOwnDiscipline(requireStudentId(request));
      response.status(200).json({ discipline });
    }),
    adminDiscipline: run(async (request, response) => {
      requireAdmin(request);
      const studentId = requirePathId(request.params.studentId, "studentId");
      const discipline = await service.getAdminDiscipline(studentId);
      response.status(200).json({ discipline });
    }),
    updateFault: run(async (request, response) => {
      const adminId = requireAdmin(request);
      const faultId = requirePathId(request.params.faultId, "faultId");
      if (!hasOnlyKeys(request.body, ["type", "occurredAt", "active", "reason"])) {
        invalidBody(response);
        return;
      }
      const discipline = await service.updateFault(faultId, request.body, adminId);
      response.status(200).json({ discipline });
    }),
    adjustSuspension: run(async (request, response) => {
      const adminId = requireAdmin(request);
      const studentId = requirePathId(request.params.studentId, "studentId");
      if (
        !hasOnlyKeys(request.body, ["suspendedUntil", "reason"]) ||
        !Object.prototype.hasOwnProperty.call(request.body, "suspendedUntil")
      ) {
        invalidBody(response);
        return;
      }
      const discipline = await service.adjustSuspension(
        studentId,
        {
          suspendedUntil: request.body.suspendedUntil,
          reason: request.body.reason
        },
        adminId
      );
      response.status(200).json({ discipline });
    }),
    deliverReservation: run(async (request, response) => {
      const adminId = requireAdmin(request);
      const id = requirePathId(request.params.reservationId, "reservationId");
      if (request.body !== undefined && !hasOnlyKeys(request.body, ["activatePlus"])) {
        invalidBody(response);
        return;
      }
      const activatePlus = request.body?.activatePlus ?? false;
      if (typeof activatePlus !== "boolean") {
        invalidBody(response);
        return;
      }
      const loan = await service.deliverReservation(id, adminId, activatePlus);
      response.status(201).json({ loan });
    }),
    returnLoan: run(async (request, response) => {
      const adminId = requireAdmin(request);
      const id = requirePathId(request.params.loanId, "loanId");
      let markNotebookOutOfService = false;
      if (request.body !== undefined) {
        if (!hasOnlyKeys(request.body, ["markNotebookOutOfService"])) {
          invalidBody(response);
          return;
        }
        const flag = request.body.markNotebookOutOfService;
        if (flag !== undefined && typeof flag !== "boolean") {
          invalidBody(response);
          return;
        }
        markNotebookOutOfService = flag === true;
      }
      const result = await service.returnLoan(id, markNotebookOutOfService, adminId);
      response.status(200).json({
        loan: result.loan,
        faultCreated: result.faultCreated,
        compensationGranted: result.compensationGranted,
        notebookStatus: result.notebookOutOfService ? "OUT_OF_SERVICE" : "AVAILABLE",
        affectedReservations: result.affectedReservations
      });
    }),
    restoreNotebook: run(async (request, response) => {
      const adminId = requireAdmin(request);
      if (!hasNoBody(request)) {
        invalidBody(response);
        return;
      }
      const number = Number(request.params.number);
      if (typeof request.params.number !== "string" || !/^\d+$/.test(request.params.number)) {
        throw new AppError(400, "INVALID_NOTEBOOK_NUMBER", "El número de notebook no es válido.");
      }
      const notebook = await service.restoreNotebook(number, adminId);
      response.status(200).json({ notebook });
    })
  };
}
