import { db } from "./db";
import { redisConnection } from "./queue";
import type { Channel, ProviderMode } from "./types";

const REDIS_KEY = "provider:modes";

const DEFAULT_MODES: Record<Channel, ProviderMode> = {
  EMAIL: "HEALTHY",
  SMS: "HEALTHY",
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function ensureProviderModes(): Promise<void> {
  const existing = await redisConnection.hgetall(REDIS_KEY);
  if (!existing.EMAIL || !existing.SMS) {
    await redisConnection.hset(REDIS_KEY, {
      EMAIL: existing.EMAIL ?? DEFAULT_MODES.EMAIL,
      SMS: existing.SMS ?? DEFAULT_MODES.SMS,
    });
  }

  const rows = await db("provider_modes").select("channel", "mode");
  if (rows.length === 0) {
    await db("provider_modes").insert([
      { channel: "EMAIL", mode: "HEALTHY" },
      { channel: "SMS", mode: "HEALTHY" },
    ]);
  }
}

export async function getProviderModes(): Promise<Record<Channel, ProviderMode>> {
  await ensureProviderModes();
  const data = await redisConnection.hgetall(REDIS_KEY);
  return {
    EMAIL: (data.EMAIL as ProviderMode) || "HEALTHY",
    SMS: (data.SMS as ProviderMode) || "HEALTHY",
  };
}

export async function setProviderMode(
  channel: Channel,
  mode: ProviderMode
): Promise<Record<Channel, ProviderMode>> {
  await redisConnection.hset(REDIS_KEY, channel, mode);
  const updated = await db("provider_modes").where({ channel }).update({ mode });
  if (updated === 0) {
    await db("provider_modes").insert({ channel, mode });
  }
  return getProviderModes();
}

export async function sendViaProvider(
  channel: Channel,
  recipient: string,
  messageBody: string
): Promise<{ ok: true; latencyMs: number } | { ok: false; latencyMs: number; error: string }> {
  const modes = await getProviderModes();
  const mode = modes[channel];
  const started = Date.now();

  if (mode === "SLOW") {
    await sleep(2500);
  } else {
    await sleep(300);
  }

  const latencyMs = Date.now() - started;

  if (mode === "FAIL_503") {
    return {
      ok: false,
      latencyMs,
      error: `${channel} provider returned 503 Service Unavailable`,
    };
  }

  console.log(`[${channel}] delivered to ${recipient}: ${messageBody.slice(0, 80)}`);
  return { ok: true, latencyMs };
}
