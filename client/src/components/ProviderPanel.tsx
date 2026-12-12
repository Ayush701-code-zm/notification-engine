import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  fetchProviderModes,
  updateProviderMode,
  type Channel,
  type ProviderMode,
} from "../api";

const modes: ProviderMode[] = ["HEALTHY", "SLOW", "FAIL_503"];
const channels: Channel[] = ["EMAIL", "SMS"];

export function ProviderPanel() {
  const queryClient = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ["providers"],
    queryFn: fetchProviderModes,
    refetchInterval: 2000,
  });

  const mutation = useMutation({
    mutationFn: ({ channel, mode }: { channel: Channel; mode: ProviderMode }) =>
      updateProviderMode(channel, mode),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["providers"] });
    },
  });

  return (
    <section className="rounded-2xl border border-[var(--line)] bg-[var(--panel)]/90 p-5 shadow-xl shadow-black/20">
      <h2 className="text-xl font-semibold tracking-tight">Mock Provider Control Panel</h2>
      <p className="mt-1 text-sm text-[var(--muted)]">
        Modes are shared via Redis across API and Worker processes.
      </p>

      {isLoading ? <p className="mt-4 text-sm text-[var(--muted)]">Loading providers…</p> : null}
      {error ? <p className="mt-4 text-sm text-rose-300">Failed to load provider modes</p> : null}

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {channels.map((channel) => (
          <div
            key={channel}
            className="rounded-xl border border-[var(--line)] bg-[var(--panel-2)] p-4"
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-semibold tracking-wide">{channel}</h3>
              <span className="text-xs text-[var(--muted)]">{data?.[channel] ?? "—"}</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {modes.map((mode) => {
                const active = data?.[channel] === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    disabled={mutation.isPending}
                    onClick={() => mutation.mutate({ channel, mode })}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? "bg-[var(--accent)] text-slate-950"
                        : "bg-black/20 text-[var(--muted)] ring-1 ring-[var(--line)] hover:text-white"
                    }`}
                  >
                    {mode === "HEALTHY"
                      ? "HEALTHY (~300ms)"
                      : mode === "SLOW"
                        ? "SLOW (~2500ms)"
                        : "FAIL 503"}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
