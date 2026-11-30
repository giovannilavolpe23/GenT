import type { ResourceService } from "../services/resourceService.js";

const POLL_INTERVAL_MS = 30_000;

export function startExpiryJob(resources: ResourceService): () => void {
  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    void resources.expireDueReservations()
      .catch((error: unknown) => {
        console.error("No se pudieron procesar vencimientos de reservas.", error);
      })
      .finally(() => {
        running = false;
      });
  }, POLL_INTERVAL_MS);
  timer.unref();
  return () => clearInterval(timer);
}
