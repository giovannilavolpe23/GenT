import { randomUUID } from "node:crypto";
import type { PublicUser } from "../domain/entities/user.js";
import { toPublicUser } from "../domain/entities/user.js";
import { AppError } from "../domain/errors/appError.js";
import {
  validateCredentials,
  normalizeAndValidateEmail,
  validatePassword
} from "../domain/policies/accountPolicy.js";
import type { PasswordHasher } from "../auth/passwordHasher.js";
import type { TokenService } from "../auth/jwt.js";
import type { UserRepository } from "../repositories/userRepository.js";

// Hash Argon2id público y dedicado a cuentas inexistentes; no corresponde a una credencial.
// Conserva los parámetros predeterminados usados al crear hashes de usuarios.
const DUMMY_PASSWORD_HASH =
  "$argon2id$v=19$m=65536,t=3,p=4$D5SxsGxyrKLKKo69fj4zdg$nIeLISOTpOIdfsInVYcLJTnfOqAx8mS3mxviB1/2aIk";

export interface AuthResult {
  accessToken: string;
  tokenType: "Bearer";
  expiresIn: 3600;
  user: PublicUser;
}

export class AuthService {
  constructor(
    private readonly users: UserRepository,
    private readonly passwords: PasswordHasher,
    private readonly tokens: TokenService
  ) {}

  async registerStudent(emailInput: unknown, passwordInput: unknown): Promise<PublicUser> {
    const email = normalizeAndValidateEmail(emailInput);
    validatePassword(passwordInput);
    const passwordHash = await this.passwords.hash(passwordInput);
    const user = await this.users.createStudent({
      id: randomUUID(),
      email,
      passwordHash,
      role: "STUDENT"
    });
    return toPublicUser(user);
  }

  async login(emailInput: unknown, passwordInput: unknown): Promise<AuthResult> {
    const { email, password } = validateCredentials(emailInput, passwordInput);
    const user = await this.users.findByEmail(email);
    const passwordHash = user?.passwordHash ?? DUMMY_PASSWORD_HASH;
    const passwordMatches = await this.passwords.verify(passwordHash, password);
    if (!user || !passwordMatches) {
      throw new AppError(401, "INVALID_CREDENTIALS", "Email o contraseña incorrectos.");
    }

    return {
      accessToken: await this.tokens.issue(user),
      tokenType: "Bearer",
      expiresIn: 3600,
      user: toPublicUser(user)
    };
  }
}
