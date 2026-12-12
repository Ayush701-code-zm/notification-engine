import { z } from "zod";

export const channelSchema = z.enum(["EMAIL", "SMS"]);
export const providerModeSchema = z.enum(["HEALTHY", "SLOW", "FAIL_503"]);

export const createNotificationSchema = z
  .object({
    recipient: z.string().min(1).max(255),
    messageBody: z.string().min(1).max(5000),
    primaryChannel: channelSchema,
    fallbackChannel: channelSchema.nullable().optional(),
    timing: z.enum(["IMMEDIATE", "DELAY"]),
    delaySeconds: z.number().int().min(0).max(86400).optional(),
  })
  .superRefine((value, ctx) => {
    if (
      value.fallbackChannel != null &&
      value.fallbackChannel === value.primaryChannel
    ) {
      ctx.addIssue({
        code: "custom",
        message: "fallbackChannel must differ from primaryChannel",
        path: ["fallbackChannel"],
      });
    }
    if (value.timing === "DELAY" && value.delaySeconds == null) {
      ctx.addIssue({
        code: "custom",
        message: "delaySeconds is required when timing is DELAY",
        path: ["delaySeconds"],
      });
    }
  });

export const rescheduleSchema = z.object({
  delaySeconds: z.number().int().min(0).max(86400),
});

export const updateProviderSchema = z.object({
  mode: providerModeSchema,
});

export const listNotificationsSchema = z.object({
  status: z
    .enum([
      "SCHEDULED",
      "PROCESSING",
      "DELIVERED",
      "FALLBACK_PENDING",
      "CANCELLED",
      "FAILED",
    ])
    .optional(),
  channel: channelSchema.optional(),
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
});
