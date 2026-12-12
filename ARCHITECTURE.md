# Architecture

Scheduled multi-channel notification engine. The API accepts a send, stores it, and returns immediately. A separate worker delivers it, and falls back to the other channel when the primary provider fails.

## Components

| Piece | Process | Role |
| --- | --- | --- |
| React + Vite + Tailwind | `npm run dev:web` | Schedule form, provider panel, queue metrics, notifications table |
| TanStack Query + Axios | browser | Server state, 1.5–2s polling |
| Express + Zod | `npm run dev:api` | Validate payloads, persist, enqueue, return `202` |
| Knex + MySQL | shared | `notifications`, `delivery_attempts`, `provider_modes` |
| BullMQ + Redis | shared | Delayed/waiting/active jobs, provider mode hash, queue counts |
| Worker | `npm run dev:worker` | Claim a row, call the mock provider, write the attempt, enqueue fallback |

The API and the worker are separate Node processes. They share MySQL and Redis. Provider mode is not an in-memory variable: `PUT /api/providers/:channel` writes a Redis hash (`provider:modes`) and the `provider_modes` table. The worker reads Redis on every send, so a toggle in the UI affects a job that is already queued.

Redis is started with `appendonly yes` and `maxmemory-policy noeviction`. BullMQ jobs use 3 attempts, exponential backoff, `removeOnComplete: 1000`, and `removeOnFail: 5000`.

## Data flow

```mermaid
flowchart LR
  UI[React client] -->|Axios| API[Express API]
  API -->|insert SCHEDULED| SQL[(MySQL)]
  API -->|add job with delay| Q[Redis / BullMQ]
  Q -->|delayed then waiting| W[Worker process]
  W -->|claim PROCESSING| SQL
  W -->|read provider mode| Q
  W -->|EMAIL or SMS| P[Mock providers]
  P -->|attempt row + final status| SQL
  W -->|primary failed| Q
  UI -->|poll metrics and rows| API
```

`POST /api/notifications` validates with Zod, inserts `SCHEDULED`, enqueues a BullMQ job, and responds `202` without waiting for the provider. Immediate sends use `delay: 0`. A future send uses BullMQ `delay` equal to `scheduled_at - now`. The job id is `notification-{id}-v{version}-pri` so a reschedule cannot collide with the old job.

## Notification state machine

```mermaid
stateDiagram-v2
  [*] --> SCHEDULED: POST /api/notifications
  SCHEDULED --> PROCESSING: worker claims matching version
  PROCESSING --> DELIVERED: provider ok
  PROCESSING --> FALLBACK_PENDING: primary failed and fallback exists
  FALLBACK_PENDING --> PROCESSING: fallback job starts
  PROCESSING --> FAILED: no fallback, or fallback failed
  SCHEDULED --> CANCELLED: conditional cancel
  FALLBACK_PENDING --> CANCELLED: conditional cancel
  SCHEDULED --> SCHEDULED: reschedule bumps version and delay
  FALLBACK_PENDING --> SCHEDULED: reschedule sends primary again
  PROCESSING --> PROCESSING: stalled job retried on same version
```

Cancel is allowed only from `SCHEDULED` or `FALLBACK_PENDING`. The SQL update is conditional on that status and increments `version`. The API then removes the BullMQ job. If removal loses the race and the worker still runs, the worker exits when status is `CANCELLED` or `version` does not match the job payload.

Reschedule removes the current job, then updates `scheduled_at` and `version` only when the stored version still matches, and enqueues a new delayed job for the primary channel.

Each provider call inserts a `delivery_attempts` row: channel, attempt number, `STARTED` then `DELIVERED` or `FAILED`, latency, and error. The table expands those rows in the UI.

## Where partial failure happens

1. **SQL commit, then enqueue.** The row is `SCHEDULED` before `queue.add`. If the API process dies in that gap, MySQL has a notification and Redis has no job. Nothing delivers it until something enqueues it again.
2. **Provider success, then status write.** The worker calls the provider and only afterwards sets the notification to `DELIVERED`. A crash in between leaves the attempt `STARTED` and the notification `PROCESSING`. BullMQ retries the job.
3. **Fallback status, then fallback enqueue.** After the primary fails, the worker sets `FALLBACK_PENDING` and bumps `version`, then adds the fallback job. If it dies before `queue.add`, the row sits in `FALLBACK_PENDING` with no SMS/EMAIL job behind it.
4. **Cancel versus in-flight work.** SQL can already say `CANCELLED` while the old job is active. Delivery is suppressed only because the worker re-reads status and version. A removed delayed job can also throw if the worker has already locked it.
5. **Provider mode dual write.** The mode is written to Redis and then to MySQL. The worker trusts Redis. If the process dies after Redis and before MySQL, the dashboard and a restarted empty Redis can disagree until `ensureProviderModes` runs.

## Delivery guarantees and crash recovery

### Post-delivery crash

Today the mock send is not idempotent. Sequence:

1. Insert attempt `STARTED`.
2. Sleep 300ms (`HEALTHY`) or 2500ms (`SLOW`), or return a 503 (`FAIL_503`).
3. Mark the attempt and the notification `DELIVERED`.

If a real provider accepted the message and the worker crashed before step 3, BullMQ's stalled-job recovery runs the same job again (`attempts: 3`). The early return for `DELIVERED` does not help, because that status was never written. The retry inserts another attempt and calls the provider again. The user can get a duplicate.

What limits the damage in this build: the job carries `notificationId` and `version`. A retry after a successful status write is a no-op. A retry after cancel, or after reschedule bumped `version`, is also a no-op.

What I would add before a real SMS or email provider:

- Generate one idempotency key per notification and channel, for example `notification-{id}-{channel}`.
- Store that key on the attempt row **before** the provider call.
- Send the key to the provider. On retry, if an attempt for that channel is already `DELIVERED`, skip the call. If it is still `STARTED`, ask the provider for that key (or send the same key and let the provider dedupe) instead of minting a new message.
- Treat "provider accepted" and "SQL says DELIVERED" as two steps that a reconciler can finish. The provider acknowledgement is the source of truth for "did the user already get this?"

### Dual-write and cancel/reschedule races

`createNotification` does two writes that are not one transaction: MySQL insert, then Redis `queue.add`. MySQL and Redis cannot share a commit. If the API crashes after the insert, the notification stays `SCHEDULED` with `bull_job_id` null and is never picked up. The `202` is also never sent, so the client can retry and create a second row.

The cleanup is an outbox. In the same MySQL transaction, insert the notification and an `outbox` row. A publisher process reads unpublished outbox rows and enqueues them. Enqueue uses the deterministic job id, so publishing twice does not create two jobs. A sweeper also selects `SCHEDULED` rows older than a few seconds with a null `bull_job_id`.

Conditional updates are what make cancel and reschedule safe against the worker:

- Cancel updates only rows still in `SCHEDULED` or `FALLBACK_PENDING`, and it increments `version` in that same statement. Zero rows means the worker already moved on; the API does not pretend the cancel won.
- The worker's claim is `UPDATE ... WHERE id = ? AND version = ? AND status IN (...)`. Zero rows means cancel, deliver, or a newer version already happened.
- Every job embeds the version it was created with. A stale delayed job from before a reschedule sees a newer version and returns without sending.
- Reschedule's `UPDATE ... WHERE id = ? AND version = ?` is the compare-and-swap. Two overlapping reschedules cannot both keep the old version. Without that predicate, both requests would enqueue a job and the user would get two messages.

The remaining hole in this build: reschedule does not check that the conditional update changed a row before it enqueues again. A lost update can still add a job. The production version enqueues only when `affectedRows === 1`.

## Provider outages and production readiness

A slow or failing EMAIL provider must not block SMS.

This build uses one queue, `notifications`, with worker `concurrency: 3`. A `SLOW` EMAIL call holds a slot for about 2.5 seconds. A burst of slow EMAIL jobs can occupy every slot, so healthy SMS jobs wait behind them. `FAIL_503` is fast, so it does not block as badly, but it still shares the same workers and the same retry budget.

Before real traffic:

- One BullMQ queue per channel (`notifications-email`, `notifications-sms`), each with its own worker pool and concurrency. SMS keeps draining while EMAIL is slow.
- A hard timeout around the provider call, shorter than the BullMQ lock, so a hung SMTP socket cannot stall the job forever.
- A circuit breaker per channel. When the recent error rate or latency crosses a threshold, pause that channel's queue (`queue.pause`) and keep accepting the other channel. The UI toggle is the manual version of that pause.
- Fallback stays explicit. EMAIL failure enqueues the SMS queue. It does not retry EMAIL on the SMS workers.
- Timeouts and 503s are failures of that attempt, not a reason to block the process.

Redis settings that matter for BullMQ:

- `maxmemory-policy noeviction`. BullMQ stores jobs, locks, and delayed-job indexes in Redis. `allkeys-lru` can delete a job key and drop or duplicate a send. This compose file already sets `noeviction`.
- Persistence. `appendonly yes` (already set) plus RDB snapshots. Without them, a Redis restart deletes delayed jobs while MySQL still says `SCHEDULED`.
- Memory headroom and alerts on `used_memory` near `maxmemory`. With `noeviction`, a full Redis refuses writes and the API starts failing `queue.add` after the SQL insert. That is the dual-write hole again.
- Retention. `removeOnComplete` and `removeOnFail` are capped so completed jobs do not fill memory. Production numbers should match how long you need to debug a send.
- A lock duration longer than the provider timeout, and a stalled-interval so a dead worker's active job returns to waiting. Do not point BullMQ at a Redis Cluster hash slot you have not tested. Prefer a dedicated Redis with replicas, not a cache instance that evicts.

## Logs, metrics, alerts, and shortcuts

What exists now is `console.log` / `console.error` on job completed, job failed, and a successful mock send. The UI polls queue counts and rows, which is enough to demo a stuck send, not enough to page a person.

I would add:

- Structured logs on every transition: `notificationId`, `jobId`, `version`, `channel`, `attempt`, `providerMode`, `latencyMs`, `status`, `error`. Same fields on the API for create, cancel, and reschedule.
- Metrics: queue depth by state and by channel, oldest delayed job age, provider latency histogram, provider error rate, fallback rate, and count of `SCHEDULED` or `FALLBACK_PENDING` rows with no live job.
- Alerts: EMAIL or SMS error rate above a threshold for 5 minutes, `waiting + delayed` growing while `active` is flat, any notification still `SCHEDULED` past `scheduled_at + 1 minute`, worker process down, Redis `evicted_keys > 0` or AOF rewrite failures.
- A dead-letter view of jobs that exhausted 3 attempts, joined back to the notification id, instead of only a BullMQ failed count.

Shortcuts in this four-hour build, and how I would remove them:

- Providers are `setTimeout` plus a Redis flag. Replace `sendViaProvider` with real clients that take the idempotency key, and keep the mode switch only in non-production.
- No outbox reconciler. Add the outbox table and a sweeper before any real recipient can be written.
- One shared queue. Split by channel and add per-channel timeouts and a circuit breaker.
- Reschedule should enqueue only when the version compare-and-swap updates one row.
- Burst creates 15 rows in a loop. Batch the inserts and enqueue with `addBulk`.
- No authentication, no recipient verification, no rate limit per recipient. Add those at the API before the queue.
- No automated tests. The first tests are the state machine: cancel during delay, version mismatch skips send, EMAIL 503 then SMS success, and crash after a fake provider ack does not send twice.
- The service is local Docker only. A deploy needs the API, the worker, MySQL, and Redis as separate processes, with the worker allowed to restart without losing delayed jobs.
