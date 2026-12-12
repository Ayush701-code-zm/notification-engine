import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, useMemo, useState } from "react";
import {
  cancelNotification,
  fetchNotifications,
  rescheduleNotification,
  type Channel,
  type NotificationStatus,
} from "../api";
import { StatusBadge } from "./StatusBadge";

export function NotificationsTable() {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<NotificationStatus | "">("");
  const [channel, setChannel] = useState<Channel | "">("");
  const [expanded, setExpanded] = useState<number | null>(null);

  const { data, isLoading, error, isFetching } = useQuery({
    queryKey: ["notifications", status, channel],
    queryFn: () =>
      fetchNotifications({
        status: status || undefined,
        channel: channel || undefined,
      }),
    refetchInterval: 2000,
  });

  const cancelMutation = useMutation({
    mutationFn: cancelNotification,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
      void queryClient.invalidateQueries({ queryKey: ["metrics"] });
    },
  });

  const rescheduleMutation = useMutation({
    mutationFn: ({ id, delaySeconds }: { id: number; delaySeconds: number }) =>
      rescheduleNotification(id, delaySeconds),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
      void queryClient.invalidateQueries({ queryKey: ["metrics"] });
    },
  });

  const rows = useMemo(() => data ?? [], [data]);

  return (
    <section className="rounded-2xl border border-[var(--line)] bg-[var(--panel)]/90 p-5 shadow-xl shadow-black/20">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">Notifications</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Filterable table with expandable delivery attempts.
            {isFetching ? " Refreshing…" : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-sm outline-none"
            value={status}
            onChange={(e) => setStatus(e.target.value as NotificationStatus | "")}
          >
            <option value="">All statuses</option>
            <option value="SCHEDULED">SCHEDULED</option>
            <option value="PROCESSING">PROCESSING</option>
            <option value="DELIVERED">DELIVERED</option>
            <option value="FALLBACK_PENDING">FALLBACK_PENDING</option>
            <option value="CANCELLED">CANCELLED</option>
            <option value="FAILED">FAILED</option>
          </select>
          <select
            className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-sm outline-none"
            value={channel}
            onChange={(e) => setChannel(e.target.value as Channel | "")}
          >
            <option value="">All channels</option>
            <option value="EMAIL">EMAIL</option>
            <option value="SMS">SMS</option>
          </select>
        </div>
      </div>

      {isLoading ? <p className="text-sm text-[var(--muted)]">Loading notifications…</p> : null}
      {error ? <p className="text-sm text-rose-300">Failed to load notifications</p> : null}

      <div className="overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-[var(--line)] text-xs uppercase tracking-wider text-[var(--muted)]">
            <tr>
              <th className="px-2 py-3">ID</th>
              <th className="px-2 py-3">Recipient</th>
              <th className="px-2 py-3">Channels</th>
              <th className="px-2 py-3">Scheduled</th>
              <th className="px-2 py-3">Status</th>
              <th className="px-2 py-3">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const open = expanded === row.id;
              const canMutate =
                row.status === "SCHEDULED" || row.status === "FALLBACK_PENDING";
              return (
                <Fragment key={row.id}>
                  <tr className="border-b border-[var(--line)]/70 hover:bg-white/5">
                    <td className="px-2 py-3 tabular-nums">
                      <button
                        type="button"
                        className="text-[var(--accent)] hover:underline"
                        onClick={() => setExpanded(open ? null : row.id)}
                      >
                        #{row.id}
                      </button>
                    </td>
                    <td className="px-2 py-3">{row.recipient}</td>
                    <td className="px-2 py-3">
                      {row.primary_channel}
                      {row.fallback_channel ? ` → ${row.fallback_channel}` : ""}
                    </td>
                    <td className="px-2 py-3 text-[var(--muted)]">
                      {new Date(row.scheduled_at).toLocaleString()}
                    </td>
                    <td className="px-2 py-3">
                      <StatusBadge status={row.status} />
                    </td>
                    <td className="px-2 py-3">
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={!canMutate || cancelMutation.isPending}
                          onClick={() => cancelMutation.mutate(row.id)}
                          className="rounded-lg bg-rose-500/15 px-2 py-1 text-xs text-rose-300 ring-1 ring-rose-500/30 disabled:opacity-40"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={!canMutate || rescheduleMutation.isPending}
                          onClick={() =>
                            rescheduleMutation.mutate({ id: row.id, delaySeconds: 15 })
                          }
                          className="rounded-lg bg-sky-500/15 px-2 py-1 text-xs text-sky-300 ring-1 ring-sky-500/30 disabled:opacity-40"
                        >
                          +15s
                        </button>
                      </div>
                    </td>
                  </tr>
                  {open ? (
                    <tr className="border-b border-[var(--line)]/70">
                      <td colSpan={6} className="bg-black/20 px-4 py-3">
                        <p className="mb-2 text-xs uppercase tracking-wider text-[var(--muted)]">
                          Delivery attempts
                        </p>
                        {(row.attempts?.length ?? 0) === 0 ? (
                          <p className="text-sm text-[var(--muted)]">No attempts yet.</p>
                        ) : (
                          <div className="overflow-x-auto">
                            <table className="min-w-full text-left text-xs">
                              <thead className="text-[var(--muted)]">
                                <tr>
                                  <th className="py-1 pr-3">#</th>
                                  <th className="py-1 pr-3">Channel</th>
                                  <th className="py-1 pr-3">Status</th>
                                  <th className="py-1 pr-3">Latency</th>
                                  <th className="py-1 pr-3">Error</th>
                                </tr>
                              </thead>
                              <tbody>
                                {row.attempts?.map((attempt) => (
                                  <tr key={attempt.id}>
                                    <td className="py-1 pr-3">{attempt.attempt_number}</td>
                                    <td className="py-1 pr-3">{attempt.channel}</td>
                                    <td className="py-1 pr-3">{attempt.status}</td>
                                    <td className="py-1 pr-3">
                                      {attempt.latency_ms != null
                                        ? `${attempt.latency_ms}ms`
                                        : "—"}
                                    </td>
                                    <td className="py-1 pr-3 text-rose-300">
                                      {attempt.error_message ?? "—"}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                        <p className="mt-2 text-xs text-[var(--muted)]">
                          Message: {row.message_body}
                        </p>
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
        {!isLoading && rows.length === 0 ? (
          <p className="mt-4 text-sm text-[var(--muted)]">No notifications yet.</p>
        ) : null}
      </div>
    </section>
  );
}
