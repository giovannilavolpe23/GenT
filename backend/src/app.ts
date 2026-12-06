import express, { type ErrorRequestHandler } from "express";
import type { AuthService } from "./services/authService.js";
import type { TokenService } from "./auth/jwt.js";
import { authenticate, requireRoles } from "./auth/middleware.js";
import { createAuthController } from "./controllers/authController.js";
import { AppError } from "./domain/errors/appError.js";
import type { ResourceService } from "./services/resourceService.js";
import { createResourceController } from "./controllers/resourceController.js";
import { COURSES } from "./domain/entities/resources.js";

const DEFAULT_FRONTEND_ORIGINS = ["http://localhost:5173"];
const CORS_ALLOWED_METHODS = ["GET", "POST", "PUT", "PATCH", "OPTIONS"];
const CORS_ALLOWED_HEADERS = ["content-type", "authorization"];

function allowedFrontendOrigins(): string[] {
  const configured = process.env.FRONTEND_ORIGIN;
  if (!configured) return DEFAULT_FRONTEND_ORIGINS;
  return configured
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}

export function createApp(
  auth: AuthService,
  tokens: TokenService,
  resources?: ResourceService
): express.Express {
  const app = express();
  const allowedOrigins = allowedFrontendOrigins();
  const controller = createAuthController(auth);
  const resourceController = resources ? createResourceController(resources) : null;

  app.disable("x-powered-by");
  app.use((request, response, next) => {
    const origin = request.get("Origin");
    const isAllowedOrigin = origin !== undefined && allowedOrigins.includes(origin);

    if (isAllowedOrigin) {
      response.vary("Origin");
      if (request.method === "OPTIONS" || CORS_ALLOWED_METHODS.includes(request.method)) {
        response.setHeader("Access-Control-Allow-Origin", origin);
      }
    }

    if (request.method !== "OPTIONS") {
      next();
      return;
    }

    if (!isAllowedOrigin) {
      response.sendStatus(403);
      return;
    }

    const requestedMethod = request.get("Access-Control-Request-Method")?.toUpperCase();
    const requestedHeaders = request
      .get("Access-Control-Request-Headers")
      ?.split(",")
      .map((header) => header.trim().toLowerCase())
      .filter(Boolean) ?? [];

    if (
      (requestedMethod && !CORS_ALLOWED_METHODS.includes(requestedMethod)) ||
      requestedHeaders.some((header) => !CORS_ALLOWED_HEADERS.includes(header))
    ) {
      response.sendStatus(403);
      return;
    }

    response.setHeader("Access-Control-Allow-Methods", CORS_ALLOWED_METHODS.join(", "));
    response.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    response.sendStatus(204);
  });
  app.use(express.json({ limit: "16kb" }));
  app.post("/api/auth/register", controller.register);
  app.post("/api/auth/login", controller.login);
  app.get("/api/auth/me", authenticate(tokens), controller.me);
  app.get("/api/courses", (_request, response) => {
    response.status(200).json({ courses: COURSES });
  });
  if (resourceController) {
    const authenticated = authenticate(tokens);
    app.get(
      "/api/profile/me",
      authenticated,
      requireRoles("STUDENT"),
      resourceController.getProfile
    );
    app.put(
      "/api/profile/me",
      authenticated,
      requireRoles("STUDENT"),
      resourceController.updateProfile
    );
    app.post(
      "/api/reservations",
      authenticated,
      requireRoles("STUDENT"),
      resourceController.createReservation
    );
    app.get(
      "/api/reservations/me",
      authenticated,
      requireRoles("STUDENT"),
      resourceController.ownReservations
    );
    app.get(
      "/api/discipline/me",
      authenticated,
      requireRoles("STUDENT"),
      resourceController.ownDiscipline
    );
    app.post(
      "/api/reservations/:reservationId/cancel",
      authenticated,
      requireRoles("STUDENT"),
      resourceController.cancelReservation
    );
    app.get(
      "/api/admin/reservations",
      authenticated,
      requireRoles("ADMIN"),
      resourceController.adminReservations
    );
    app.get(
      "/api/admin/students",
      authenticated,
      requireRoles("ADMIN"),
      resourceController.adminStudents
    );
    app.get(
      "/api/admin/students/:studentId/discipline",
      authenticated,
      requireRoles("ADMIN"),
      resourceController.adminDiscipline
    );
    app.put(
      "/api/admin/students/:studentId/suspension",
      authenticated,
      requireRoles("ADMIN"),
      resourceController.adjustSuspension
    );
    app.patch(
      "/api/admin/faults/:faultId",
      authenticated,
      requireRoles("ADMIN"),
      resourceController.updateFault
    );
    app.get(
      "/api/admin/notebooks",
      authenticated,
      requireRoles("ADMIN"),
      resourceController.notebooks
    );
    app.post(
      "/api/admin/reservations/:reservationId/delivery",
      authenticated,
      requireRoles("ADMIN"),
      resourceController.deliverReservation
    );
    app.post(
      "/api/admin/loans/:loanId/return",
      authenticated,
      requireRoles("ADMIN"),
      resourceController.returnLoan
    );
    app.post(
      "/api/admin/notebooks/:number/restore-service",
      authenticated,
      requireRoles("ADMIN"),
      resourceController.restoreNotebook
    );
  }
  app.use((_request, response) => {
    response.status(404).json({
      error: { code: "NOT_FOUND", message: "No se encontró la ruta solicitada." }
    });
  });

  const handleErrors: ErrorRequestHandler = (error, _request, response, _next) => {
    if (error instanceof AppError) {
      response.status(error.statusCode).json({
        error: { code: error.code, message: error.message }
      });
      return;
    }

    if (
      typeof error === "object" &&
      error !== null &&
      "type" in error &&
      error.type === "entity.parse.failed"
    ) {
      response.status(400).json({
        error: { code: "INVALID_JSON", message: "El cuerpo JSON no es válido." }
      });
      return;
    }

    if (
      typeof error === "object" &&
      error !== null &&
      "type" in error &&
      error.type === "entity.too.large"
    ) {
      response.status(413).json({
        error: { code: "REQUEST_TOO_LARGE", message: "El cuerpo supera el tamaño permitido." }
      });
      return;
    }

    console.error("Error interno de la API", error);
    response.status(500).json({
      error: { code: "INTERNAL_SERVER_ERROR", message: "Ocurrió un error interno." }
    });
  };
  app.use(handleErrors);

  return app;
}
