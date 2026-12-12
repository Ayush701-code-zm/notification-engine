export type Channel = "EMAIL" | "SMS";
export type ProviderMode = "HEALTHY" | "SLOW" | "FAIL_503";
export type NotificationStatus =
  | "SCHEDULED"
  | "PROCESSING"
  | "DELIVERED"
  | "FALLBACK_PENDING"
  | "CANCELLED"
  | "FAILED";
export type AttemptStatus = "STARTED" | "DELIVERED" | "FAILED";

export interface NotificationRow {
  id: number;
  recipient: string;
  message_body: string;
  primary_channel: Channel;
  fallback_channel: Channel | null;
  scheduled_at: Date;
  status: NotificationStatus;
  bull_job_id: string | null;
  version: number;
  created_at: Date;
  updated_at: Date;
}

export interface DeliveryAttemptRow {
  id: number;
  notification_id: number;
  channel: Channel;
  attempt_number: number;
  status: AttemptStatus;
  latency_ms: number | null;
  error_message: string | null;
  created_at: Date;
  completed_at: Date | null;
}
