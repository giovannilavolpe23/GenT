import { AppError } from "../errors/appError.js";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_EMAIL_LENGTH = 254;

export function normalizeAndValidateEmail(value: unknown): string {
  if (typeof value !== "string") {
    throw new AppError(400, "INVALID_EMAIL", "El email no es válido.");
  }

  const email = value.trim().toLowerCase();
  if (
    email.length > MAX_EMAIL_LENGTH ||
    !EMAIL_PATTERN.test(email)
  ) {
    throw new AppError(400, "INVALID_EMAIL", "El email no es válido.");
  }

  return email;
}

export function validatePassword(value: unknown): asserts value is string {
  if (typeof value !== "string") {
    throw new AppError(400, "INVALID_PASSWORD", "La contraseña no es válida.");
  }

  if ([...value].length < 12) {
    throw new AppError(
      400,
      "PASSWORD_TOO_SHORT",
      "La contraseña debe tener al menos 12 caracteres."
    );
  }
}

export function validateCredentials(email: unknown, password: unknown): {
  email: string;
  password: string;
} {
  const normalizedEmail = normalizeAndValidateEmail(email);
  if (typeof password !== "string" || password.length === 0) {
    throw new AppError(400, "INVALID_PASSWORD", "La contraseña no es válida.");
  }

  return { email: normalizedEmail, password };
}
