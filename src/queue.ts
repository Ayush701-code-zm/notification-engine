import "dotenv/config";
import { Queue } from "bullmq";
import IORedis from "ioredis";

export const redisConnection = new IORedis(
  process.env.REDIS_URL ?? "redis://127.0.0.1:6379",
  {
    maxRetriesPerRequest: null,
  }
);

redisConnection.on("connect", () => {
  console.log("Redis connected");
});

redisConnection.on("error", (error: Error) => {
  console.error("Redis connection error", error.message);
});

export const QUEUE_NAME = "notifications";

export const notificationQueue = new Queue(QUEUE_NAME, {
  connection: redisConnection,
  defaultJobOptions: {
    attempts: 3,
    backoff: {
      type: "exponential",
      delay: 1000,
    },
    removeOnComplete: 1000,
    removeOnFail: 5000,
  },
});

export type NotificationJobData = {
  notificationId: number;
  version: number;
  channel: "EMAIL" | "SMS";
  isFallback: boolean;
};
