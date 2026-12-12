import { db } from "./db";
import {
  notificationQueue,
  type NotificationJobData,
} from "./queue";
import type {
  Channel,
  DeliveryAttemptRow,
  NotificationRow,
  NotificationStatus,
} from "./types";

export interface CreateNotificationInput {
  recipient: string;
  messageBody: string;
  primaryChannel: Channel;
  fallbackChannel?: Channel | null;
  timing: "IMMEDIATE" | "DELAY";
  delaySeconds?: number;
}

function computeScheduledAt(
  timing: "IMMEDIATE" | "DELAY",
  delaySeconds?: number
): Date {
  if (timing === "IMMEDIATE") {
    return new Date();
  }
  return new Date(Date.now() + (delaySeconds ?? 0) * 1000);
}

async function enqueueNotification(
  notification: NotificationRow,
  channel: Channel,
  isFallback: boolean
): Promise<string> {
  const delay = Math.max(0, new Date(notification.scheduled_at).getTime() - Date.now());
  const jobId = `notification-${notification.id}-v${notification.version}-${isFallback ? "fb" : "pri"}`;

  const job = await notificationQueue.add(
    "deliver",
    {
      notificationId: notification.id,
      version: notification.version,
      channel,
      isFallback,
    } satisfies NotificationJobData,
    {
      jobId,
      delay: isFallback ? 0 : delay,
    }
  );

  await db("notifications")
    .where({ id: notification.id })
    .update({ bull_job_id: String(job.id) });

  return String(job.id);
}

export async function createNotification(
  input: CreateNotificationInput
): Promise<NotificationRow> {
  const scheduledAt = computeScheduledAt(input.timing, input.delaySeconds);

  const [id] = await db("notifications").insert({
    recipient: input.recipient,
    message_body: input.messageBody,
    primary_channel: input.primaryChannel,
    fallback_channel: input.fallbackChannel ?? null,
    scheduled_at: scheduledAt,
    status: "SCHEDULED",
  });

  const notification = await getNotificationById(Number(id));
  if (!notification) {
    throw new Error("Failed to load created notification");
  }

  await enqueueNotification(notification, notification.primary_channel, false);
  return (await getNotificationById(notification.id))!;
}

export async function createBurstNotifications(
  count: number
): Promise<NotificationRow[]> {
  const created: NotificationRow[] = [];
  for (let i = 0; i < count; i += 1) {
    const n = await createNotification({
      recipient: `burst-${i + 1}@example.com`,
      messageBody: `Burst test notification #${i + 1}`,
      primaryChannel: i % 2 === 0 ? "EMAIL" : "SMS",
      fallbackChannel: i % 2 === 0 ? "SMS" : "EMAIL",
      timing: "IMMEDIATE",
    });
    created.push(n);
  }
  return created;
}

export async function getNotificationById(
  id: number
): Promise<NotificationRow | undefined> {
  return db<NotificationRow>("notifications").where({ id }).first();
}

export async function getNotificationWithAttempts(id: number) {
  const notification = await getNotificationById(id);
  if (!notification) {
    return undefined;
  }
  const attempts = await db<DeliveryAttemptRow>("delivery_attempts")
    .where({ notification_id: id })
    .orderBy("attempt_number", "asc");
  return { ...notification, attempts };
}

export async function listNotifications(filters: {
  status?: NotificationStatus;
  channel?: Channel;
  limit: number;
}): Promise<(NotificationRow & { attempts: DeliveryAttemptRow[] })[]> {
  let query = db<NotificationRow>("notifications").select("*").orderBy("id", "desc");

  if (filters.status) {
    query = query.where("status", filters.status);
  }
  if (filters.channel) {
    query = query.where(function () {
      this.where("primary_channel", filters.channel!).orWhere(
        "fallback_channel",
        filters.channel!
      );
    });
  }

  const rows = await query.limit(filters.limit);
  const ids = rows.map((r) => r.id);
  if (ids.length === 0) {
    return [];
  }

  const attempts = await db<DeliveryAttemptRow>("delivery_attempts")
    .whereIn("notification_id", ids)
    .orderBy([
      { column: "notification_id", order: "asc" },
      { column: "attempt_number", order: "asc" },
    ]);

  const byNotification = new Map<number, DeliveryAttemptRow[]>();
  for (const attempt of attempts) {
    const list = byNotification.get(attempt.notification_id) ?? [];
    list.push(attempt);
    byNotification.set(attempt.notification_id, list);
  }

  return rows.map((row) => ({
    ...row,
    attempts: byNotification.get(row.id) ?? [],
  }));
}

export async function cancelNotification(
  id: number
): Promise<NotificationRow | undefined> {
  const updated = await db("notifications")
    .where({ id })
    .whereIn("status", ["SCHEDULED", "FALLBACK_PENDING"])
    .update({
      status: "CANCELLED",
      version: db.raw("version + 1"),
    });

  if (updated === 0) {
    return getNotificationById(id);
  }

  const notification = await getNotificationById(id);
  if (notification?.bull_job_id) {
    const job = await notificationQueue.getJob(notification.bull_job_id);
    if (job) {
      try {
        await job.remove();
      } catch {
      }
    }
  }

  return notification;
}

export async function rescheduleNotification(
  id: number,
  delaySeconds: number
): Promise<NotificationRow | undefined> {
  const scheduledAt = new Date(Date.now() + delaySeconds * 1000);

  const current = await getNotificationById(id);
  if (!current || !["SCHEDULED", "FALLBACK_PENDING"].includes(current.status)) {
    return current;
  }

  if (current.bull_job_id) {
    const job = await notificationQueue.getJob(current.bull_job_id);
    if (job) {
      try {
        await job.remove();
      } catch {
      }
    }
  }

  await db("notifications")
    .where({ id, version: current.version })
    .whereIn("status", ["SCHEDULED", "FALLBACK_PENDING"])
    .update({
      scheduled_at: scheduledAt,
      status: "SCHEDULED",
      version: current.version + 1,
    });

  const updated = await getNotificationById(id);
  if (!updated || updated.status === "CANCELLED") {
    return updated;
  }

  await enqueueNotification(updated, updated.primary_channel, false);
  return getNotificationById(id);
}

export async function getQueueMetrics() {
  const [waiting, delayed, active, completed, failed] = await Promise.all([
    notificationQueue.getWaitingCount(),
    notificationQueue.getDelayedCount(),
    notificationQueue.getActiveCount(),
    notificationQueue.getCompletedCount(),
    notificationQueue.getFailedCount(),
  ]);

  return { waiting, delayed, active, completed, failed };
}
