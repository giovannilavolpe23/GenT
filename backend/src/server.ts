import { loadConfig } from "./config/env.js";
import { JwtTokenService } from "./auth/jwt.js";
import { Argon2PasswordHasher } from "./auth/passwordHasher.js";
import { createApp } from "./app.js";
import { PgUserRepository } from "./repositories/pgUserRepository.js";
import { createPool } from "./persistence/pool.js";
import { AuthService } from "./services/authService.js";
import { PgResourceRepository } from "./repositories/pgResourceRepository.js";
import { ResourceService } from "./services/resourceService.js";
import { startExpiryJob } from "./jobs/expiryJob.js";

const config = loadConfig();
const pool = createPool(config.databaseUrl);
const users = new PgUserRepository(pool);
const resourceRepository = new PgResourceRepository(pool);
const tokens = new JwtTokenService(config.jwtSecret);
const auth = new AuthService(users, new Argon2PasswordHasher(), tokens);
const resources = new ResourceService(resourceRepository);
const app = createApp(auth, tokens, resources);

let stopExpiryJob: (() => void) | null = null;
let server: ReturnType<typeof app.listen> | null = null;

void resources.expireDueReservations()
  .then(() => {
    stopExpiryJob = startExpiryJob(resources);
    server = app.listen(config.port, () => {
      console.log(`API escuchando en el puerto ${config.port}.`);
    });
  })
  .catch((error: unknown) => {
    console.error("No se pudo completar la recuperación inicial de vencimientos.", error);
    void pool.end().finally(() => process.exit(1));
  });

function shutdown(): void {
  stopExpiryJob?.();
  if (!server) {
    void pool.end().finally(() => process.exit(0));
    return;
  }
  server.close(() => void pool.end().finally(() => process.exit(0)));
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
