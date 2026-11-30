import type { Request, RequestHandler } from "express";
import type { AuthService } from "../services/authService.js";

function hasOnlyKeys(request: Request, allowed: string[]): boolean {
  const body: unknown = request.body;
  return (
    typeof body === "object" &&
    body !== null &&
    !Array.isArray(body) &&
    Object.keys(body).every((key) => allowed.includes(key))
  );
}

function invalidBody(response: Parameters<RequestHandler>[1]): void {
  response.status(400).json({
    error: { code: "INVALID_REQUEST", message: "El cuerpo de la solicitud no es válido." }
  });
}

export function createAuthController(auth: AuthService): {
  register: RequestHandler;
  login: RequestHandler;
  me: RequestHandler;
} {
  return {
    register: async (request, response, next) => {
      if (!hasOnlyKeys(request, ["email", "password"])) {
        invalidBody(response);
        return;
      }
      const { email, password } = request.body as { email?: unknown; password?: unknown };
      try {
        const user = await auth.registerStudent(email, password);
        response.status(201).json({ user });
      } catch (error) {
        next(error);
      }
    },
    login: async (request, response, next) => {
      if (!hasOnlyKeys(request, ["email", "password"])) {
        invalidBody(response);
        return;
      }
      const { email, password } = request.body as { email?: unknown; password?: unknown };
      try {
        response.status(200).json(await auth.login(email, password));
      } catch (error) {
        next(error);
      }
    },
    me: (request, response, next) => {
      if (!request.auth) {
        next(new Error("Ruta /me sin middleware de autenticación."));
        return;
      }
      response.status(200).json({
        user: { id: request.auth.userId, role: request.auth.role }
      });
    }
  };
}
