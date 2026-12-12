import { Worker, type Job } from "bullmq";
import { db } from "./db";
import { sendViaProvider } from "./providers";
import {
  QUEUE_NAME,
  notificationQueue,
  redisConnection,
  type NotificationJobData,
} from "./queue";
import type { NotificationRow } from "./types";

async function nextAttemptNumber(
  notificationId: number,
  channel: string
): Promise<number> {
  const row = await db("delivery_attempts")
    .where({ notification_id: notificationId, channel })
    .max<{ maxAttempt: number | null }>("attempt_number as maxAttempt")
    .first();
  return Number(row?.maxAttempt ?? 0) + 1;
}

async function processNotificationJob(
  job: Job<NotificationJobData>
): Promise<void> {
  const { notificationId, version, channel, isFallback } = job.data;

  const notification = await db<NotificationRow>("notifications")
    .where({ id: notificationId })
    .first();

  if (!notification) {
    return;
  }

  if (notification.status === "CANCELLED" || notification.status === "DELIVERED") {
    return;
  }

  if (notification.version !== version) {
    return;
  }

  const claimed = await db("notifications")
    .where({ id: notificationId, version })
    .whereIn("status", ["SCHEDULED", "FALLBACK_PENDING", "PROCESSING"])
    .update({ status: "PROCESSING" });

  if (claimed === 0) {
    const latest = await db<NotificationRow>("notifications")
      .where({ id: notificationId })
      .first();
    if (!latest || latest.status === "DELIVERED" || latest.status === "CANCELLED") {
      return;
    }
  }

  const attemptNumber = await nextAttemptNumber(notificationId, channel);
  const [attemptId] = await db("delivery_attempts").insert({
    notification_id: notificationId,
    channel,
    attempt_number: attemptNumber,
    status: "STARTED",
  });

  const result = await sendViaProvider(
    channel,
    notification.recipient,
    notification.message_body
  );

  if (result.ok) {
    await db("delivery_attempts")
      .where({ id: attemptId })
      .update({
        status: "DELIVERED",
        latency_ms: result.latencyMs,
        completed_at: db.fn.now(),
      });

    await db("notifications")
      .where({ id: notificationId })
      .whereNotIn("status", ["CANCELLED"])
      .update({ status: "DELIVERED" });
    return;
  }

  await db("delivery_attempts")
    .where({ id: attemptId })
    .update({
      status: "FAILED",
      latency_ms: result.latencyMs,
      error_message: result.error,
      completed_at: db.fn.now(),
    });

  if (
    !isFallback &&
    notification.fallback_channel &&
    notification.fallback_channel !== channel
  ) {
    const fallbackVersion = notification.version + 1;
    await db("notifications")
      .where({ id: notificationId, version: notification.version })
      .whereNotIn("status", ["CANCELLED", "DELIVERED"])
      .update({
        status: "FALLBACK_PENDING",
        version: fallbackVersion,
      });

    const refreshed = await db<NotificationRow>("notifications")
      .where({ id: notificationId })
      .first();

    if (!refreshed || refreshed.status === "CANCELLED") {
      return;
    }

    const jobId = `notification-${notificationId}-v${fallbackVersion}-fb`;
    const fbJob = await notificationQueue.add(
      "deliver",
      {
        notificationId,
        version: fallbackVersion,
        channel: notification.fallback_channel,
        isFallback: true,
      } satisfies NotificationJobData,
      { jobId, delay: 0 }
    );

    await db("notifications")
      .where({ id: notificationId })
      .update({ bull_job_id: String(fbJob.id) });
    return;
  }

  await db("notifications")
    .where({ id: notificationId })
    .whereNotIn("status", ["CANCELLED", "DELIVERED"])
    .update({ status: "FAILED" });
}

export function startNotificationWorker(): Worker<NotificationJobData> {
  const worker = new Worker<NotificationJobData>(
    QUEUE_NAME,
    processNotificationJob,
    {
      connection: redisConnection,
      concurrency: 3,
    }
  );

  worker.on("completed", (job) => {
    console.log(`Job ${job.id} completed`);
  });

  worker.on("failed", (job, error) => {
    console.error(`Job ${job?.id} failed`, error.message);
  });

  return worker;
}
