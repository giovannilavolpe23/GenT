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
    throw new Error("La respuesta del servidor no contiene JSON válido.");
  }
}

async function requestJson(path: string, init: RequestInit): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, init);
  } catch {
    throw new Error(
      "No se pudo conectar con el servidor. Comprobá que el backend esté activo en http://localhost:3000."
    );
  }

  const body = await readJson(response);
  if (!response.ok) {
    const errorBody = isRecord(body) ? (body as ApiErrorBody).error : undefined;
    const code = typeof errorBody?.code === "string" ? errorBody.code : undefined;
    const message =
      typeof errorBody?.message === "string"
        ? errorBody.message
        : `La solicitud falló (HTTP ${response.status}).`;
    throw new HttpError(
      code ? `${code}: ${message}` : message,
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
    throw new Error("La respuesta de autenticación no contiene un usuario válido.");
  }

  const { id, email, role } = value;
  const parsedRole = parseRole(role);
  if (typeof id !== "string" || typeof email !== "string" || !parsedRole) {
    throw new Error("La respuesta de autenticación no contiene un usuario válido.");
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
    throw new Error("La respuesta de registro no contiene un usuario válido.");
  }
  const user = parseUser(body.user);
  if (user.role !== "STUDENT") {
    throw new Error("El registro público no devolvió un usuario estudiante.");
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
    throw new Error("La respuesta de inicio de sesión no contiene un token válido.");
  }
  if (body.tokenType !== "Bearer" || body.expiresIn !== 3600) {
    throw new Error("La respuesta de inicio de sesión tiene un formato inesperado.");
  }
  return { accessToken: body.accessToken, user: parseUser(body.user) };
}

export async function getCurrentUser(token: string): Promise<SessionUser> {
  const body = await requestJson("/api/auth/me", {
    method: "GET",
    headers: { Authorization: `Bearer ${token}` }
  });

  if (!isRecord(body) || !isRecord(body.user)) {
    throw new Error("La respuesta de sesión no contiene un usuario válido.");
  }
  const { id, role } = body.user;
  const parsedRole = parseRole(role);
  if (typeof id !== "string" || !parsedRole) {
    throw new Error("La respuesta de sesión no contiene un usuario válido.");
  }
  return { id, role: parsedRole };
}
