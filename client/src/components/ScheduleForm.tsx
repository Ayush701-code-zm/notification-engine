import { useMutation, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { useState } from "react";
import {
  burstNotifications,
  createNotification,
  type Channel,
} from "../api";

function errorMessage(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as { message?: string } | undefined;
    return data?.message ?? err.message;
  }
  return err instanceof Error ? err.message : "Request failed";
}

export function ScheduleForm() {
  const queryClient = useQueryClient();
  const [recipient, setRecipient] = useState("user@example.com");
  const [messageBody, setMessageBody] = useState("Hello from the notification engine");
  const [primaryChannel, setPrimaryChannel] = useState<Channel>("EMAIL");
  const [fallbackChannel, setFallbackChannel] = useState<Channel | "">("SMS");
  const [timing, setTiming] = useState<"IMMEDIATE" | "DELAY">("IMMEDIATE");
  const [delaySeconds, setDelaySeconds] = useState(10);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    void queryClient.invalidateQueries({ queryKey: ["metrics"] });
  };

  const createMutation = useMutation({
    mutationFn: createNotification,
    onSuccess: (data) => {
      setError(null);
      setSuccess(`Queued #${data.id} (${data.status})`);
      invalidate();
    },
    onError: (err: unknown) => {
      setSuccess(null);
      setError(errorMessage(err));
    },
  });

  const burstMutation = useMutation({
    mutationFn: burstNotifications,
    onSuccess: (data) => {
      setError(null);
      setSuccess(`Burst queued ${data.count} notifications`);
      invalidate();
    },
    onError: (err: unknown) => {
      setSuccess(null);
      setError(errorMessage(err));
    },
  });

  const otherChannel: Channel = primaryChannel === "EMAIL" ? "SMS" : "EMAIL";

  return (
    <section className="rounded-2xl border border-[var(--line)] bg-[var(--panel)]/90 p-5 shadow-xl shadow-black/20">
      <div className="mb-4 flex items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">Schedule Notification</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Immediate or delayed delivery with optional channel fallback.
          </p>
        </div>
        <button
          type="button"
          onClick={() => burstMutation.mutate()}
          disabled={burstMutation.isPending}
          className="rounded-xl bg-[var(--accent-2)] px-4 py-2 text-sm font-semibold text-slate-950 transition hover:brightness-110 disabled:opacity-60"
        >
          {burstMutation.isPending ? "Bursting…" : "Burst 15 Test Notifications"}
        </button>
      </div>

      <form
        className="grid gap-4 md:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          createMutation.mutate({
            recipient,
            messageBody,
            primaryChannel,
            fallbackChannel: fallbackChannel || null,
            timing,
            delaySeconds: timing === "DELAY" ? delaySeconds : undefined,
          });
        }}
      >
        <label className="grid gap-1 text-sm">
          <span className="text-[var(--muted)]">Recipient</span>
          <input
            className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 outline-none ring-[var(--accent)] focus:ring-2"
            value={recipient}
            onChange={(e) => setRecipient(e.target.value)}
            required
          />
        </label>

        <label className="grid gap-1 text-sm">
          <span className="text-[var(--muted)]">Primary channel</span>
          <select
            className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 outline-none ring-[var(--accent)] focus:ring-2"
            value={primaryChannel}
            onChange={(e) => {
              const next = e.target.value as Channel;
              setPrimaryChannel(next);
              if (fallbackChannel === next) {
                setFallbackChannel(next === "EMAIL" ? "SMS" : "EMAIL");
              }
            }}
          >
            <option value="EMAIL">EMAIL</option>
            <option value="SMS">SMS</option>
          </select>
        </label>

        <label className="grid gap-1 text-sm md:col-span-2">
          <span className="text-[var(--muted)]">Message body</span>
          <textarea
            className="min-h-24 rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 outline-none ring-[var(--accent)] focus:ring-2"
            value={messageBody}
            onChange={(e) => setMessageBody(e.target.value)}
            required
          />
        </label>

        <label className="grid gap-1 text-sm">
          <span className="text-[var(--muted)]">Fallback channel</span>
          <select
            className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 outline-none ring-[var(--accent)] focus:ring-2"
            value={fallbackChannel}
            onChange={(e) => setFallbackChannel(e.target.value as Channel | "")}
          >
            <option value="">None</option>
            <option value={otherChannel}>{otherChannel}</option>
          </select>
        </label>

        <label className="grid gap-1 text-sm">
          <span className="text-[var(--muted)]">Delivery timing</span>
          <select
            className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 outline-none ring-[var(--accent)] focus:ring-2"
            value={timing}
            onChange={(e) => setTiming(e.target.value as "IMMEDIATE" | "DELAY")}
          >
            <option value="IMMEDIATE">Immediate</option>
            <option value="DELAY">Delay by X seconds</option>
          </select>
        </label>

        {timing === "DELAY" ? (
          <label className="grid gap-1 text-sm">
            <span className="text-[var(--muted)]">Delay seconds</span>
            <input
              type="number"
              min={0}
              className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 outline-none ring-[var(--accent)] focus:ring-2"
              value={delaySeconds}
              onChange={(e) => setDelaySeconds(Number(e.target.value))}
              required
            />
          </label>
        ) : null}

        <div className="flex items-center gap-3 md:col-span-2">
          <button
            type="submit"
            disabled={createMutation.isPending}
            className="rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:brightness-110 disabled:opacity-60"
          >
            {createMutation.isPending ? "Scheduling…" : "Schedule"}
          </button>
          {success ? <p className="text-sm text-emerald-300">{success}</p> : null}
          {error ? <p className="text-sm text-rose-300">{error}</p> : null}
        </div>
      </form>
    </section>
  );
}
