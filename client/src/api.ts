import axios from "axios";

export type Channel = "EMAIL" | "SMS";
export type ProviderMode = "HEALTHY" | "SLOW" | "FAIL_503";
export type NotificationStatus =
  | "SCHEDULED"
  | "PROCESSING"
  | "DELIVERED"
  | "FALLBACK_PENDING"
  | "CANCELLED"
  | "FAILED";

export interface DeliveryAttempt {
  id: number;
  notification_id: number;
  channel: Channel;
  attempt_number: number;
  status: "STARTED" | "DELIVERED" | "FAILED";
  latency_ms: number | null;
  error_message: string | null;
  created_at: string;
  completed_at: string | null;
}

export interface Notification {
  id: number;
  recipient: string;
  message_body: string;
  primary_channel: Channel;
  fallback_channel: Channel | null;
  scheduled_at: string;
  status: NotificationStatus;
  bull_job_id: string | null;
  version: number;
  created_at: string;
  updated_at: string;
  attempts?: DeliveryAttempt[];
}

export interface QueueMetrics {
  waiting: number;
  delayed: number;
  active: number;
  completed: number;
  failed: number;
}

export type ProviderModes = Record<Channel, ProviderMode>;

export interface CreateNotificationPayload {
  recipient: string;
  messageBody: string;
  primaryChannel: Channel;
  fallbackChannel?: Channel | null;
  timing: "IMMEDIATE" | "DELAY";
  delaySeconds?: number;
}

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? "http://localhost:3000",
});

export async function createNotification(payload: CreateNotificationPayload) {
  const { data } = await api.post<Notification>("/api/notifications", payload);
  return data;
}

export async function burstNotifications() {
  const { data } = await api.post<{ count: number; notifications: Notification[] }>(
    "/api/notifications/burst"
  );
  return data;
}

export async function fetchNotifications(params?: {
  status?: NotificationStatus;
  channel?: Channel;
}) {
  const { data } = await api.get<Notification[]>("/api/notifications", { params });
  return data;
}

export async function cancelNotification(id: number) {
  const { data } = await api.post<Notification>(`/api/notifications/${id}/cancel`);
  return data;
}

export async function rescheduleNotification(id: number, delaySeconds: number) {
  const { data } = await api.post<Notification>(`/api/notifications/${id}/reschedule`, {
    delaySeconds,
  });
  return data;
}

export async function fetchQueueMetrics() {
  const { data } = await api.get<QueueMetrics>("/api/queue/metrics");
  return data;
}

export async function fetchProviderModes() {
  const { data } = await api.get<ProviderModes>("/api/providers");
  return data;
}

export async function updateProviderMode(channel: Channel, mode: ProviderMode) {
  const { data } = await api.put<ProviderModes>(`/api/providers/${channel}`, { mode });
  return data;
}
