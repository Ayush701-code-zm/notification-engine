import { useQuery } from "@tanstack/react-query";
import { fetchQueueMetrics } from "../api";

const labels = ["waiting", "delayed", "active", "completed", "failed"] as const;

export function QueueMetrics() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["metrics"],
    queryFn: fetchQueueMetrics,
    refetchInterval: 1500,
  });

  return (
    <section className="rounded-2xl border border-[var(--line)] bg-[var(--panel)]/90 p-5 shadow-xl shadow-black/20">
      <h2 className="text-xl font-semibold tracking-tight">BullMQ Queue Metrics</h2>
      <p className="mt-1 text-sm text-[var(--muted)]">Live counts from the notifications queue.</p>

      {isLoading ? <p className="mt-4 text-sm text-[var(--muted)]">Loading metrics…</p> : null}
      {error ? <p className="mt-4 text-sm text-rose-300">Failed to load metrics</p> : null}

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
        {labels.map((key) => (
          <div
            key={key}
            className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3 py-4 text-center"
          >
            <div className="text-2xl font-semibold tabular-nums">{data?.[key] ?? "—"}</div>
            <div className="mt-1 text-xs uppercase tracking-wider text-[var(--muted)]">{key}</div>
          </div>
        ))}
      </div>
    </section>
  );
}
