# Scheduled Multi-Channel Notification & Fallback Engine

Full-stack notification service with EMAIL/SMS scheduling, BullMQ delayed jobs, channel fallback, cancel/reschedule, and shared mock provider outage controls.

## Stack

- React + TypeScript + Vite + Tailwind CSS
- TanStack Query + Axios
- Express + TypeScript + Zod
- MySQL + Knex
- BullMQ + Redis (API and Worker are separate processes)

## Quick start

```bash
docker compose up -d
npm install
cd client && npm install && cd ..
npm run dev:api
npm run dev:worker
npm run dev:web
```

- API: http://localhost:3000
- UI: http://localhost:5173
- MySQL: `root` / `root` on `localhost:3307`
- Redis: `localhost:6380`

Schema is applied from `schema.sql` on first MySQL container boot.
