export interface AppConfig {
  databaseUrl: string;
  jwtSecret: string;
  port: number;
}

export function loadConfig(environment: NodeJS.ProcessEnv = process.env): AppConfig {
  const databaseUrl = environment.DATABASE_URL;
  const jwtSecret = environment.JWT_SECRET;
  const port = Number(environment.PORT ?? "3000");

  if (!databaseUrl) throw new Error("Falta la variable DATABASE_URL.");
  if (!jwtSecret) throw new Error("Falta la variable JWT_SECRET.");
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT debe ser un puerto válido.");
  }

  return { databaseUrl, jwtSecret, port };
}
