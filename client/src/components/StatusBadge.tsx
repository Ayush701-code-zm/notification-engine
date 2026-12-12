import type { NotificationStatus } from "../api";

const styles: Record<NotificationStatus, string> = {
  SCHEDULED: "bg-sky-500/20 text-sky-300 ring-sky-500/30",
  PROCESSING: "bg-amber-500/20 text-amber-300 ring-amber-500/30",
  DELIVERED: "bg-emerald-500/20 text-emerald-300 ring-emerald-500/30",
  FALLBACK_PENDING: "bg-violet-500/20 text-violet-300 ring-violet-500/30",
  CANCELLED: "bg-slate-500/20 text-slate-300 ring-slate-500/30",
  FAILED: "bg-rose-500/20 text-rose-300 ring-rose-500/30",
};

export function StatusBadge({ status }: { status: NotificationStatus }) {
  return (
    <span
      className={`inline-flex rounded-md px-2 py-0.5 text-xs font-semibold tracking-wide ring-1 ${styles[status]}`}
    >
      {status}
    </span>
  );
}
