import { AppError } from "../domain/errors/appError.js";
import { InitialAdminService } from "../services/initialAdminService.js";
import { Argon2PasswordHasher } from "../auth/passwordHasher.js";
import { createPool } from "../persistence/pool.js";
import { PgUserRepository } from "../repositories/pgUserRepository.js";
import { createInterface } from "node:readline/promises";
import { readHiddenLine } from "./terminalInput.js";

async function main(): Promise<void> {
  if (process.argv.length > 2) {
    throw new Error("El comando no acepta argumentos.");
  }
  if (
    process.stdin.isTTY !== true ||
    process.stdout.isTTY !== true ||
    typeof process.stdin.setRawMode !== "function"
  ) {
    throw new Error("El bootstrap requiere una terminal interactiva.");
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("Falta la variable DATABASE_URL.");
  }

  const prompt = createInterface({
    input: process.stdin,
    output: process.stdout
  });
  let email: string;
  try {
    email = await prompt.question("Email del administrador: ");
  } finally {
    prompt.close();
  }
  const password = await readHiddenLine(
    process.stdin,
    process.stdout,
    "Contraseña del administrador: "
  );

  const pool = createPool(databaseUrl);
  try {
    const bootstrap = new InitialAdminService(
      new PgUserRepository(pool),
      new Argon2PasswordHasher()
    );
    await bootstrap.provision(email, password);
    console.log("Administrador inicial creado.");
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  if (error instanceof AppError) {
    console.error(`${error.code}: ${error.message}`);
  } else {
    console.error(error instanceof Error ? error.message : "Falló el bootstrap.");
  }
  process.exitCode = 1;
});
