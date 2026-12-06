const API_BASE_URL = import.meta.env.VITE_API_URL ?? "http://localhost:3000";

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
  INVALID_CREDENTIALS: "El correo electrónico o la contraseña no coinciden. Revisá los datos e intentá de nuevo.",
  EMAIL_ALREADY_REGISTERED: "Ese correo electrónico ya tiene una cuenta. Iniciá sesión o usá otro.",
  INVALID_EMAIL: "Revisá el formato del correo electrónico e intentá de nuevo.",
  INVALID_PASSWORD: "Ingresá una contraseña válida e intentá de nuevo.",
  PASSWORD_TOO_SHORT: "La contraseña debe tener al menos 12 caracteres.",
  INVALID_REQUEST: "Revisá los datos ingresados e intentá de nuevo.",
  INVALID_JSON: "No pudimos procesar los datos enviados. Revisalos e intentá de nuevo.",
  REQUEST_TOO_LARGE: "Hay demasiada información para completar esta acción. Revisá los datos e intentá de nuevo.",
  AUTHENTICATION_REQUIRED: "Tu sesión ya no está disponible. Iniciá sesión nuevamente.",
  INVALID_TOKEN: "Tu sesión venció o ya no es válida. Iniciá sesión nuevamente.",
  NOT_FOUND: "No encontramos lo que buscabas. Actualizá la pantalla e intentá de nuevo.",
  PROFILE_REQUIRED: "Completá tu nombre, apellido y curso desde tu perfil antes de reservar.",
  INVALID_PROFILE: "Completá tu nombre, apellido y curso para guardar el perfil.",
  INVALID_COURSE: "Seleccioná un curso de la lista para guardar el perfil.",
  INVALID_RESERVATION: "Revisá la fecha, el horario y la duración de la reserva.",
  INVALID_DURATION: "Elegí una duración permitida para ese horario.",
  INVALID_SLOT: "Elegí un horario válido dentro de los turnos disponibles.",
  INVALID_START_TIME: "Elegí una hora de inicio válida para la reserva.",
  OUTSIDE_ALLOWED_HOURS: "Elegí un horario dentro de los turnos disponibles.",
  WEEKEND_NOT_ALLOWED: "No se pueden reservar notebooks los sábados ni los domingos. Elegí un día de semana.",
  INVALID_ID: "No pudimos identificar el elemento seleccionado. Actualizá la pantalla e intentá de nuevo.",
  STUDENT_SUSPENDED: "No podés hacer nuevas reservas mientras siga vigente la suspensión. Revisá su fecha de finalización.",
  ACTIVE_RESERVATION_LIMIT: "Ya tenés dos reservas pendientes o en curso. Cancelá una que todavía puedas cancelar antes de pedir otra.",
  STUDENT_RESERVATION_OVERLAP: "Ya tenés otra reserva en ese horario. Elegí otro momento.",
  NO_NOTEBOOK_AVAILABLE: "No hay notebooks disponibles en ese horario. Probá con otro horario.",
  RESERVATION_EXPIRED: "Venció el plazo para retirar la notebook y se registró una falta. Revisá tu estado antes de pedir otra reserva.",
  RESERVATION_NOT_CANCELLABLE: "Esta reserva ya no se puede cancelar desde aquí. Actualizá la pantalla y, si necesitás ayuda, consultá al encargado.",
  RESERVATION_NOT_FOUND: "No encontramos esa reserva. Actualizá la pantalla e intentá de nuevo.",
  RESERVATION_NOT_DELIVERABLE: "No se puede registrar la entrega en este momento. Actualizá la pantalla y verificá el estado de la reserva.",
  PLUS_NOT_AVAILABLE: "No hay un plus pendiente para activar en esta entrega.",
  PLUS_NOT_ACTIVATABLE: "El plus no se puede activar en esta entrega. Revisá el estado de la reserva.",
  NOTEBOOK_UNAVAILABLE: "La notebook asignada no está disponible. Actualizá la pantalla para revisar la reserva.",
  NOTEBOOK_ALREADY_OUT_OF_SERVICE: "La notebook ya está fuera de servicio. Actualizá la pantalla para revisar su estado.",
  NOTEBOOK_ALREADY_AVAILABLE: "La notebook ya está disponible. Actualizá la pantalla para revisar su estado.",
  INVALID_NOTEBOOK_NUMBER: "No pudimos identificar esa notebook. Actualizá la pantalla e intentá de nuevo.",
  NOTEBOOK_NOT_FOUND: "No encontramos esa notebook. Actualizá la pantalla e intentá de nuevo.",
  LOAN_ALREADY_CLOSED: "La devolución ya está registrada. Actualizá la pantalla para revisar el estado.",
  LOAN_NOT_FOUND: "No encontramos ese préstamo. Actualizá la pantalla e intentá de nuevo.",
  STUDENT_NOT_FOUND: "No encontramos a ese estudiante. Volvé a buscarlo e intentá de nuevo.",
  FAULT_NOT_FOUND: "No encontramos esa falta. Actualizá la pantalla e intentá de nuevo.",
  FORBIDDEN: "No tenés permiso para realizar esta acción.",
  INTERNAL_SERVER_ERROR: "No pudimos completar la acción. Intentá nuevamente más tarde."
};

const safeLocalErrorMessages: Record<string, string> = {
  "No pudimos conectar con el servicio. Revisá tu conexión e intentá de nuevo.":
    "No pudimos conectarnos. Revisá tu conexión e intentá de nuevo.",
  "No pudimos leer la respuesta. Intentá nuevamente.":
    "No pudimos completar la acción. Intentá de nuevo.",
  "No pudimos validar los datos de tu cuenta. Intentá nuevamente.":
    "No pudimos validar los datos de tu cuenta. Intentá de nuevo.",
  "No pudimos validar tu cuenta. Contactá al encargado del establecimiento.":
    "No pudimos validar tu cuenta. Contactá al encargado del establecimiento.",
  "No pudimos validar el inicio de sesión. Intentá de nuevo.":
    "No pudimos validar el inicio de sesión. Intentá de nuevo.",
  "No pudimos recuperar tu sesión. Iniciá sesión nuevamente.":
    "No pudimos recuperar tu sesión. Iniciá sesión nuevamente.",
  "Ingresá una fecha y hora válidas.": "Ingresá una fecha y hora válidas.",
  "Ese horario local no existe en la zona horaria del establecimiento.":
    "Ese horario no está disponible. Elegí otra fecha u hora."
};

const genericErrorMessage = "No pudimos completar la acción. Revisá los datos e intentá de nuevo.";

export function userFacingMessage(error: unknown): string {
  if (error instanceof HttpError) {
    if (error.code && userErrorMessages[error.code]) return userErrorMessages[error.code];
    if (error.status === 401) return userErrorMessages.INVALID_TOKEN;
    if (error.status === 403) return userErrorMessages.FORBIDDEN;
    if (error.status === 404) return userErrorMessages.NOT_FOUND;
    if (error.status >= 500) return userErrorMessages.INTERNAL_SERVER_ERROR;
    return genericErrorMessage;
  }
  if (error instanceof Error) return safeLocalErrorMessages[error.message] ?? genericErrorMessage;
  return genericErrorMessage;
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
    throw new HttpError(genericErrorMessage, response.status, code);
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
