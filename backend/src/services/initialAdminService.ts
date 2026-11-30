import { randomUUID } from "node:crypto";
import type { PublicUser } from "../domain/entities/user.js";
import { toPublicUser } from "../domain/entities/user.js";
import {
  normalizeAndValidateEmail,
  validatePassword
} from "../domain/policies/accountPolicy.js";
import type { PasswordHasher } from "../auth/passwordHasher.js";
import type { UserRepository } from "../repositories/userRepository.js";

export class InitialAdminService {
  constructor(
    private readonly users: UserRepository,
    private readonly passwords: PasswordHasher
  ) {}

  async provision(emailInput: unknown, passwordInput: unknown): Promise<PublicUser> {
    const email = normalizeAndValidateEmail(emailInput);
    validatePassword(passwordInput);
    const passwordHash = await this.passwords.hash(passwordInput);
    const user = await this.users.createInitialAdmin({
      id: randomUUID(),
      email,
      passwordHash,
      role: "ADMIN"
    });
    return toPublicUser(user);
  }
}
