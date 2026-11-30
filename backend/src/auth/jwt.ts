import { SignJWT, jwtVerify } from "jose";
import type { User, UserRole } from "../domain/entities/user.js";

const TOKEN_ISSUER = "et28-notebook-api";
const TOKEN_AUDIENCE = "et28-notebook-client";
const TOKEN_LIFETIME_SECONDS = 60 * 60;

export interface AuthClaims {
  userId: string;
  role: UserRole;
}

export interface TokenService {
  issue(user: Pick<User, "id" | "role">): Promise<string>;
  verify(token: string): Promise<AuthClaims>;
}

export class JwtTokenService implements TokenService {
  private readonly secretKey: Uint8Array;

  constructor(secret: string) {
    if (new TextEncoder().encode(secret).length < 32) {
      throw new Error("JWT_SECRET debe tener al menos 32 bytes.");
    }
    this.secretKey = new TextEncoder().encode(secret);
  }

  async issue(user: Pick<User, "id" | "role">): Promise<string> {
    return new SignJWT({ role: user.role })
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setSubject(user.id)
      .setIssuer(TOKEN_ISSUER)
      .setAudience(TOKEN_AUDIENCE)
      .setIssuedAt()
      .setExpirationTime(`${TOKEN_LIFETIME_SECONDS}s`)
      .sign(this.secretKey);
  }

  async verify(token: string): Promise<AuthClaims> {
    const { payload } = await jwtVerify(token, this.secretKey, {
      algorithms: ["HS256"],
      issuer: TOKEN_ISSUER,
      audience: TOKEN_AUDIENCE
    });

    if (
      typeof payload.sub !== "string" ||
      (payload.role !== "STUDENT" && payload.role !== "ADMIN")
    ) {
      throw new Error("JWT claims inválidos.");
    }

    return { userId: payload.sub, role: payload.role };
  }
}
