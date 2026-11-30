import type { RequestHandler } from "express";
import type { UserRole } from "../domain/entities/user.js";
import { AppError } from "../domain/errors/appError.js";
import type { TokenService } from "./jwt.js";

export function authenticate(tokenService: TokenService): RequestHandler {
  return async (request, _response, next) => {
    const authorization = request.header("authorization");
    const match = authorization?.match(/^Bearer ([^\s]+)$/i);
    if (!match) {
      next(new AppError(401, "AUTHENTICATION_REQUIRED", "Se requiere un token Bearer válido."));
      return;
    }

    try {
      request.auth = await tokenService.verify(match[1]);
      next();
    } catch {
      next(new AppError(401, "INVALID_TOKEN", "El token no es válido o expiró."));
    }
  };
}

export function requireRoles(...roles: UserRole[]): RequestHandler {
  return (request, _response, next) => {
    if (!request.auth) {
      next(new AppError(401, "AUTHENTICATION_REQUIRED", "Se requiere autenticación."));
      return;
    }
    if (!roles.includes(request.auth.role)) {
      next(new AppError(403, "FORBIDDEN", "No tenés permiso para realizar esta operación."));
      return;
    }
    next();
  };
}
