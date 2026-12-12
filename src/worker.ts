import "dotenv/config";
import { closeDatabaseConnection, verifyDatabaseConnection } from "./db";
import { startNotificationWorker } from "./notification.workers";
import { ensureProviderModes } from "./providers";
import { redisConnection } from "./queue";

async function main() {
  await verifyDatabaseConnection();
  await ensureProviderModes();
  const worker = startNotificationWorker();
  console.log("Notification worker started");

  const shutdown = async () => {
    await worker.close();
    await redisConnection.quit();
    await closeDatabaseConnection();
    process.exit(0);
  };

  process.on("SIGINT", () => {
    void shutdown();
  });
  process.on("SIGTERM", () => {
    void shutdown();
  });
}

main().catch((error: unknown) => {
  console.error("Worker failed to start", error);
  process.exit(1);
});
