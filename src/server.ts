import "dotenv/config";
import cors from "cors";
import express from "express";
import { closeDatabaseConnection, verifyDatabaseConnection } from "./db";
import {
  cancelNotification,
  createBurstNotifications,
  createNotification,
  getNotificationWithAttempts,
  getQueueMetrics,
  listNotifications,
  rescheduleNotification,
} from "./notification.service";
import { getProviderModes, setProviderMode } from "./providers";
import {
  channelSchema,
  createNotificationSchema,
  listNotificationsSchema,
  rescheduleSchema,
  updateProviderSchema,
} from "./validation";

const app = express();
const PORT = Number(process.env.PORT ?? 3000);

app.use(
  cors({
    origin: process.env.CORS_ORIGIN ?? "http://localhost:5173",
  })
);
app.use(express.json());

app.get("/health", (_req, res) => {
  res.status(200).json({ status: "ok", timestamp: new Date().toISOString() });
});

app.post("/api/notifications", async (req, res) => {
  const parsed = createNotificationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: parsed.error.flatten() });
    return;
  }

  try {
    const notification = await createNotification(parsed.data);
    res.status(202).json(notification);
  } catch (error) {
    console.error(error);
    res.status(500).json({
      message: error instanceof Error ? error.message : "Unable to create notification",
    });
  }
});

app.post("/api/notifications/burst", async (_req, res) => {
  try {
    const notifications = await createBurstNotifications(15);
    res.status(202).json({ count: notifications.length, notifications });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      message: error instanceof Error ? error.message : "Burst failed",
    });
  }
});

app.get("/api/notifications", async (req, res) => {
  const parsed = listNotificationsSchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: parsed.error.flatten() });
    return;
  }

  try {
    const notifications = await listNotifications(parsed.data);
    res.status(200).json(notifications);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Failed to list notifications" });
  }
});

app.get("/api/notifications/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    res.status(400).json({ message: "Invalid id" });
    return;
  }

  try {
    const notification = await getNotificationWithAttempts(id);
    if (!notification) {
      res.status(404).json({ message: "Not found" });
      return;
    }
    res.status(200).json(notification);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Failed to fetch notification" });
  }
});

app.post("/api/notifications/:id/cancel", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isFinite(id)) {
    res.status(400).json({ message: "Invalid id" });
    return;
  }

  try {
    const notification = await cancelNotification(id);
    if (!notification) {
      res.status(404).json({ message: "Not found" });
      return;
    }
    res.status(200).json(notification);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Failed to cancel notification" });
  }
});

app.post("/api/notifications/:id/reschedule", async (req, res) => {
  const id = Number(req.params.id);
  const parsed = rescheduleSchema.safeParse(req.body);
  if (!Number.isFinite(id)) {
    res.status(400).json({ message: "Invalid id" });
    return;
  }
  if (!parsed.success) {
    res.status(400).json({ message: "Validation failed", errors: parsed.error.flatten() });
    return;
  }

  try {
    const notification = await rescheduleNotification(id, parsed.data.delaySeconds);
    if (!notification) {
      res.status(404).json({ message: "Not found" });
      return;
    }
    res.status(200).json(notification);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Failed to reschedule notification" });
  }
});

app.get("/api/queue/metrics", async (_req, res) => {
  try {
    const metrics = await getQueueMetrics();
    res.status(200).json(metrics);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Failed to fetch queue metrics" });
  }
});

app.get("/api/providers", async (_req, res) => {
  try {
    const modes = await getProviderModes();
    res.status(200).json(modes);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Failed to fetch provider modes" });
  }
});

app.put("/api/providers/:channel", async (req, res) => {
  const channelParsed = channelSchema.safeParse(String(req.params.channel).toUpperCase());
  const bodyParsed = updateProviderSchema.safeParse(req.body);
  if (!channelParsed.success) {
    res.status(400).json({ message: "Invalid channel" });
    return;
  }
  if (!bodyParsed.success) {
    res.status(400).json({ message: "Validation failed", errors: bodyParsed.error.flatten() });
    return;
  }

  try {
    const modes = await setProviderMode(channelParsed.data, bodyParsed.data.mode);
    res.status(200).json(modes);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Failed to update provider mode" });
  }
});

async function shutdown() {
  await closeDatabaseConnection();
  process.exit(0);
}

process.on("SIGINT", () => {
  void shutdown();
});
process.on("SIGTERM", () => {
  void shutdown();
});

verifyDatabaseConnection()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`API listening on port ${PORT}`);
    });
  })
  .catch((error: unknown) => {
    console.error("Unable to connect to SQL", error);
    process.exit(1);
  });
