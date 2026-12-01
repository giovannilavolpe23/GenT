const API_BASE_URL = "http://localhost:3000";

export type UserRole = "STUDENT" | "ADMIN";

export interface AuthenticatedUser {
  id: string;
  email: string;
  role: UserRole;
}

export interface SessionUser {
  id: string;
  role: UserRole;
}

interface ApiErrorBody {
  error?: {
    code?: unknown;
    message?: unknown;
  };
}

export class HttpError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string
  ) {
    super(message);
    this.name = "HttpError";
  }
}

const userErrorMessages: Record<string, string> = {
  INVALID_CREDENTIALS: "El email o la contraseña no coinciden. Revisalos e intentá de nuevo.",
  EMAIL_ALREADY_REGISTERED: "Ese email ya tiene una cuenta. Iniciá sesión o probá con otro.",
  PROFILE_REQUIRED: "Completá tu nombre, apellido y curso desde tu perfil antes de reservar.",
  INVALID_PROFILE: "Completá tu nombre, apellido y curso para guardar el perfil.",
  INVALID_COURSE: "Seleccioná un curso de la lista para guardar el perfil.",
  STUDENT_SUSPENDED: "Tu suspensión sigue vigente. Revisá su fecha de finalización en tu estado.",
  ACTIVE_RESERVATION_LIMIT: "Ya tenés dos reservas pendientes o en curso. Cancelá una que todavía puedas cancelar antes de pedir otra.",
  STUDENT_RESERVATION_OVERLAP: "Ya tenés otra reserva en ese horario. Elegí otro momento.",
  NO_NOTEBOOK_AVAILABLE: "No hay notebooks disponibles en ese horario. Probá con otro horario.",
  RESERVATION_EXPIRED: "Venció el plazo de retiro y la reserva se canceló. Podés pedir otra cuando tu estado lo permita.",
  RESERVATION_NOT_CANCELLABLE: "Esta reserva ya no se puede cancelar desde aquí. Consultá al encargado.",
  RESERVATION_NOT_DELIVERABLE: "Esta reserva no admite una entrega ahora. Actualizá la operación y verificá su estado.",
  PLUS_NOT_AVAILABLE: "El estudiante no tiene una compensación disponible para aplicar.",
  PLUS_NOT_ACTIVATABLE: "La compensación no se puede usar en esta reserva.",
  NOTEBOOK_UNAVAILABLE: "La notebook asignada no está disponible. Actualizá la operación para ver su estado.",
  LOAN_ALREADY_CLOSED: "Este préstamo ya está cerrado. Actualizá la operación para ver su estado.",
  FORBIDDEN: "No tenés permiso para realizar esta acción.",
  INTERNAL_SERVER_ERROR: "No pudimos completar la acción por un problema del servicio. Intentá nuevamente más tarde."
};

export function userFacingMessage(error: unknown): string {
  if (error instanceof HttpError) {
    return (error.code && userErrorMessages[error.code]) || error.message;
  }
  return error instanceof Error
    ? error.message
    : "No pudimos completar la acción. Intentá nuevamente.";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseRole(value: unknown): UserRole | null {
  return value === "STUDENT" || value === "ADMIN" ? value : null;
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    if (!response.ok) {
      return null;
    }
    throw new Error("No pudimos leer la respuesta. Intentá nuevamente.");
  }
}

async function requestJson(path: string, init: RequestInit): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, init);
  } catch {
    throw new Error("No pudimos conectar con el servicio. Revisá tu conexión e intentá de nuevo.");
  }

  const body = await readJson(response);
  if (!response.ok) {
    const errorBody = isRecord(body) ? (body as ApiErrorBody).error : undefined;
    const code = typeof errorBody?.code === "string" ? errorBody.code : undefined;
    const message =
      typeof errorBody?.message === "string"
        ? errorBody.message
        : "No se pudo completar la solicitud. Revisá los datos e intentá de nuevo.";
    throw new HttpError(
      message,
      response.status,
      code
    );
  }
  return body;
}

export async function authenticatedRequest<T>(
  path: string,
  token: string,
  init: RequestInit = {}
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  return (await requestJson(path, { ...init, headers })) as T;
}

export async function publicRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  return (await requestJson(path, init)) as T;
}

function parseUser(value: unknown): AuthenticatedUser {
  if (!isRecord(value)) {
    throw new Error("No pudimos validar los datos de tu cuenta. Intentá nuevamente.");
  }

  const { id, email, role } = value;
  const parsedRole = parseRole(role);
  if (typeof id !== "string" || typeof email !== "string" || !parsedRole) {
    throw new Error("No pudimos validar los datos de tu cuenta. Intentá nuevamente.");
  }
  return { id, email, role: parsedRole };
}

export async function register(email: string, password: string): Promise<AuthenticatedUser> {
  const body = await requestJson("/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password })
  });

  if (!isRecord(body) || !isRecord(body.user)) {
    throw new Error("No pudimos validar los datos de tu cuenta. Intentá nuevamente.");
  }
  const user = parseUser(body.user);
  if (user.role !== "STUDENT") {
    throw new Error("No pudimos validar tu cuenta. Contactá al encargado del establecimiento.");
  }
  return user;
}

export async function login(
  email: string,
  password: string
): Promise<{ accessToken: string; user: AuthenticatedUser }> {
  const body = await requestJson("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password })
  });

  if (!isRecord(body) || typeof body.accessToken !== "string") {
    throw new Error("No pudimos validar el inicio de sesión. Intentá de nuevo.");
  }
  if (body.tokenType !== "Bearer" || body.expiresIn !== 3600) {
    throw new Error("No pudimos validar el inicio de sesión. Intentá de nuevo.");
  }
  return { accessToken: body.accessToken, user: parseUser(body.user) };
}

export async function getCurrentUser(token: string): Promise<SessionUser> {
  const body = await requestJson("/api/auth/me", {
    method: "GET",
    headers: { Authorization: `Bearer ${token}` }
  });

  if (!isRecord(body) || !isRecord(body.user)) {
    throw new Error("No pudimos recuperar tu sesión. Iniciá sesión nuevamente.");
  }
  const { id, role } = body.user;
  const parsedRole = parseRole(role);
  if (typeof id !== "string" || !parsedRole) {
    throw new Error("No pudimos recuperar tu sesión. Iniciá sesión nuevamente.");
  }
  return { id, role: parsedRole };
}
