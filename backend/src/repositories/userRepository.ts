import type { User, UserRole } from "../domain/entities/user.js";

export interface NewUser {
  id: string;
  email: string;
  passwordHash: string;
  role: UserRole;
}

export interface UserRepository {
  createStudent(input: NewUser): Promise<User>;
  findByEmail(email: string): Promise<User | null>;
  createInitialAdmin(input: NewUser): Promise<User>;
}
