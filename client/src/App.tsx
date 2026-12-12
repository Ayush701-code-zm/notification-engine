import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NotificationsTable } from "./components/NotificationsTable";
import { ProviderPanel } from "./components/ProviderPanel";
import { QueueMetrics } from "./components/QueueMetrics";
import { ScheduleForm } from "./components/ScheduleForm";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <header className="mb-8">
          <p className="text-sm uppercase tracking-[0.25em] text-[var(--accent)]">
            Notification Engine
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
            Scheduled Multi-Channel Delivery
          </h1>
          <p className="mt-2 max-w-2xl text-[var(--muted)]">
            Schedule EMAIL/SMS sends with BullMQ delays, shared provider outage controls, and
            automatic channel fallback.
          </p>
        </header>

        <div className="grid gap-6">
          <ScheduleForm />
          <div className="grid gap-6 lg:grid-cols-2">
            <ProviderPanel />
            <QueueMetrics />
          </div>
          <NotificationsTable />
        </div>
      </div>
    </QueryClientProvider>
  );
}
