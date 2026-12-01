import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import type { AddressInfo } from "node:net";
import type { User } from "../src/domain/entities/user.js";
import { AppError } from "../src/domain/errors/appError.js";
import { JwtTokenService } from "../src/auth/jwt.js";
import { jwtVerify } from "jose";
import { Argon2PasswordHasher, type PasswordHasher } from "../src/auth/passwordHasher.js";
import { authenticate, requireRoles } from "../src/auth/middleware.js";
import { createApp } from "../src/app.js";
import { AuthService } from "../src/services/authService.js";
import { InitialAdminService } from "../src/services/initialAdminService.js";
import type { NewUser, UserRepository } from "../src/repositories/userRepository.js";
import express from "express";

const TEST_SECRET = "test-only-secret-that-is-at-least-32-bytes";

class MemoryUsers implements UserRepository {
  private readonly byEmail = new Map<string, User>();

  async createStudent(input: NewUser): Promise<User> {
    return this.insert(input);
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.byEmail.get(email) ?? null;
  }

  async createInitialAdmin(input: NewUser): Promise<User> {
    if ([...this.byEmail.values()].some((user) => user.role === "ADMIN")) {
      throw new AppError(409, "INITIAL_ADMIN_EXISTS", "Ya existe un administrador.");
    }
    return this.insert(input);
  }

  private insert(input: NewUser): User {
    if (this.byEmail.has(input.email)) {
      throw new AppError(409, "EMAIL_ALREADY_REGISTERED", "Email duplicado.");
    }
    const user: User = {
      ...input,
      createdAt: new Date("2026-01-01T00:00:00.000Z")
    };
    this.byEmail.set(user.email, user);
    return user;
  }
}

class TestHasher implements PasswordHasher {
  async hash(password: string): Promise<string> {
    return `test-hash:${password}`;
  }

  async verify(hash: string, password: string): Promise<boolean> {
    return hash === `test-hash:${password}`;
  }
}

const users = new MemoryUsers();
const tokens = new JwtTokenService(TEST_SECRET);
const auth = new AuthService(users, new TestHasher(), tokens);
const app = createApp(auth, tokens);
let server: ReturnType<typeof app.listen>;
let baseUrl: string;

before(async () => {
  server = app.listen(0);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve()))
  );
});

async function request(path: string, init?: RequestInit): Promise<Response> {
  return fetch(`${baseUrl}${path}`, init);
}

function json(body: unknown): RequestInit {
  return {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body)
  };
}

describe("registro y autenticación", () => {
  it("registra una cuenta estudiante y normaliza el email", async () => {
    const response = await request(
      "/api/auth/register",
      json({ email: "  Student@Example.edu  ", password: "abcdefgh1234" })
    );
    const payload = await response.json() as { user: { email: string; role: string } };
    assert.equal(response.status, 201);
    assert.equal(payload.user.email, "student@example.edu");
    assert.equal(payload.user.role, "STUDENT");
  });

  it("rechaza duplicados sin distinguir mayúsculas", async () => {
    const response = await request(
      "/api/auth/register",
      json({ email: "STUDENT@example.edu", password: "abcdefgh1234" })
    );
    const payload = await response.json() as { error: { code: string } };
    assert.equal(response.status, 409);
    assert.equal(payload.error.code, "EMAIL_ALREADY_REGISTERED");
  });

  it("exige un mínimo de doce caracteres y no aplica composición", async () => {
    const short = await request(
      "/api/auth/register",
      json({ email: "short@example.edu", password: "12345678901" })
    );
    const accepted = await request(
      "/api/auth/register",
      json({ email: "simple@example.edu", password: "abcdefghijkl" })
    );
    assert.equal(short.status, 400);
    assert.equal((await short.json() as { error: { code: string } }).error.code, "PASSWORD_TOO_SHORT");
    assert.equal(accepted.status, 201);
  });

  it("no permite elegir el rol ni registrar un administrador públicamente", async () => {
    const response = await request(
      "/api/auth/register",
      json({ email: "admin@example.edu", password: "abcdefgh1234", role: "ADMIN" })
    );
    assert.equal(response.status, 400);
  });

  it("inicia sesión, emite JWT de una hora y autoriza /me", async () => {
    const response = await request(
      "/api/auth/login",
      json({ email: "STUDENT@example.edu", password: "abcdefgh1234" })
    );
    const payload = await response.json() as {
      accessToken: string;
      expiresIn: number;
      user: { role: string };
    };
    assert.equal(response.status, 200);
    assert.equal(payload.expiresIn, 3600);
    assert.equal(payload.user.role, "STUDENT");

    const claims = await tokens.verify(payload.accessToken);
    assert.equal(claims.role, "STUDENT");
    const verified = await jwtVerify(payload.accessToken, new TextEncoder().encode(TEST_SECRET));
    assert.equal((verified.payload.exp ?? 0) - (verified.payload.iat ?? 0), 3600);
    const me = await request("/api/auth/me", {
      headers: { authorization: `Bearer ${payload.accessToken}` }
    });
    assert.equal(me.status, 200);
    assert.deepEqual(await me.json(), { user: { id: claims.userId, role: "STUDENT" } });
  });

  it("responde con error genérico ante credenciales incorrectas", async () => {
    const response = await request(
      "/api/auth/login",
      json({ email: "student@example.edu", password: "otra-contrasena" })
    );
    assert.equal(response.status, 401);
    assert.equal(
      (await response.json() as { error: { code: string } }).error.code,
      "INVALID_CREDENTIALS"
    );
  });

  it("verifica Argon2 también para emails inexistentes con el mismo error genérico", async () => {
    const argonHasher = new Argon2PasswordHasher();
    const verificationHashes: string[] = [];
    const trackedHasher: PasswordHasher = {
      hash: (password) => argonHasher.hash(password),
      verify: async (hash, password) => {
        verificationHashes.push(hash);
        return argonHasher.verify(hash, password);
      }
    };
    const isolatedUsers = new MemoryUsers();
    const storedHash = await argonHasher.hash("correct-long-password");
    await isolatedUsers.createStudent({
      id: "00000000-0000-4000-8000-000000000002",
      email: "known@example.edu",
      passwordHash: storedHash,
      role: "STUDENT"
    });
    const isolatedAuth = new AuthService(isolatedUsers, trackedHasher, tokens);

    async function getInvalidCredentialsError(email: string, password: string): Promise<AppError> {
      try {
        await isolatedAuth.login(email, password);
      } catch (error) {
        assert.ok(error instanceof AppError);
        return error;
      }
      assert.fail("Se esperaba INVALID_CREDENTIALS.");
    }

    const wrongPassword = await getInvalidCredentialsError("known@example.edu", "wrong-password");
    const missingEmail = await getInvalidCredentialsError("missing@example.edu", "wrong-password");

    assert.deepEqual(
      { status: missingEmail.statusCode, code: missingEmail.code, message: missingEmail.message },
      { status: wrongPassword.statusCode, code: wrongPassword.code, message: wrongPassword.message }
    );
    assert.equal(verificationHashes.length, 2);
    assert.equal(verificationHashes[0], storedHash);
    assert.match(verificationHashes[1], /^\$argon2id\$v=19\$m=65536,t=3,p=4\$/);
    assert.notEqual(verificationHashes[1], storedHash);
  });

  it("rechaza solicitudes protegidas sin token o con token inválido", async () => {
    const missing = await request("/api/auth/me");
    const invalid = await request("/api/auth/me", {
      headers: { authorization: "Bearer invalid.token" }
    });
    assert.equal(missing.status, 401);
    assert.equal(invalid.status, 401);
  });

  it("aplica autorización básica por rol", async () => {
    const roleApp = express();
    roleApp.get(
      "/admin-only",
      authenticate(tokens),
      requireRoles("ADMIN"),
      (_request, response) => response.sendStatus(204)
    );
    roleApp.use(
      (_error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
        response.sendStatus(403);
      }
    );
    const roleServer = roleApp.listen(0);
    await new Promise<void>((resolve) => roleServer.once("listening", resolve));
    const address = roleServer.address() as AddressInfo;
    try {
      const login = await request(
        "/api/auth/login",
        json({ email: "student@example.edu", password: "abcdefgh1234" })
      );
      const { accessToken } = await login.json() as { accessToken: string };
      const response = await fetch(`http://127.0.0.1:${address.port}/admin-only`, {
        headers: { authorization: `Bearer ${accessToken}` }
      });
      assert.equal(response.status, 403);

      const adminToken = await tokens.issue({
        id: "00000000-0000-4000-8000-000000000001",
        role: "ADMIN"
      });
      const allowed = await fetch(`http://127.0.0.1:${address.port}/admin-only`, {
        headers: { authorization: `Bearer ${adminToken}` }
      });
      assert.equal(allowed.status, 204);
    } finally {
      await new Promise<void>((resolve, reject) =>
        roleServer.close((error) => (error ? reject(error) : resolve()))
      );
    }
  });

  it("usa hashes Argon2id verificables", async () => {
    const hasher = new Argon2PasswordHasher();
    const hash = await hasher.hash("a-simple-long-password");
    assert.match(hash, /^\$argon2id\$/);
    assert.equal(await hasher.verify(hash, "a-simple-long-password"), true);
    assert.equal(await hasher.verify(hash, "incorrecta"), false);
  });

  it("maneja JSON malformado con respuesta 400", async () => {
    const response = await request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{"
    });
    assert.equal(response.status, 400);
    assert.equal((await response.json() as { error: { code: string } }).error.code, "INVALID_JSON");
  });

  it("responde 404 en formato JSON para rutas no implementadas", async () => {
    const response = await request("/api/not-implemented");
    assert.equal(response.status, 404);
    assert.equal((await response.json() as { error: { code: string } }).error.code, "NOT_FOUND");
  });

  it("permite CORS solo desde el origen local autorizado", async () => {
    const response = await request("/api/auth/me", {
      headers: { origin: "http://localhost:5173" }
    });
    assert.equal(response.status, 401);
    assert.equal(response.headers.get("access-control-allow-origin"), "http://localhost:5173");
    assert.equal(response.headers.get("access-control-allow-credentials"), null);
  });

  it("responde al preflight con los métodos y headers permitidos", async () => {
    const response = await request("/api/auth/login", {
      method: "OPTIONS",
      headers: {
        origin: "http://localhost:5173",
        "access-control-request-method": "PUT",
        "access-control-request-headers": "content-type, authorization"
      }
    });
    assert.equal(response.status, 204);
    assert.equal(response.headers.get("access-control-allow-origin"), "http://localhost:5173");
    assert.equal(
      response.headers.get("access-control-allow-methods"),
      "GET, POST, PUT, PATCH, OPTIONS"
    );
    assert.equal(response.headers.get("access-control-allow-headers"), "Content-Type, Authorization");
    assert.equal(response.headers.get("access-control-allow-credentials"), null);
  });

  it("rechaza el preflight de un origen no autorizado", async () => {
    const response = await request("/api/auth/login", {
      method: "OPTIONS",
      headers: {
        origin: "http://localhost:5174",
        "access-control-request-method": "POST"
      }
    });
    assert.equal(response.status, 403);
    assert.equal(response.headers.get("access-control-allow-origin"), null);
  });

  it("provisiona el primer administrador y bloquea ejecuciones posteriores", async () => {
    const bootstrap = new InitialAdminService(users, new TestHasher());
    const admin = await bootstrap.provision(
      "first-admin@example.edu",
      "administrator-password"
    );
    assert.equal(admin.role, "ADMIN");
    await assert.rejects(
      bootstrap.provision("second-admin@example.edu", "administrator-password"),
      (error: unknown) =>
        error instanceof AppError && error.code === "INITIAL_ADMIN_EXISTS"
    );
  });
});
