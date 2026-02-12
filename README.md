# Weavy — Workflow Builder

A visual workflow builder (mini n8n / Langflow-style) with DAG execution, node-level history, Gemini (vision), FFmpeg via Trigger.dev, PostgreSQL, and Clerk auth.

## Features

- **Canvas**: React Flow with node palette, undo/redo, DAG validation
- **Nodes**: Text, Upload Image/Video, LLM (Gemini), Crop Image, Extract Frame
- **Execution**: Trigger.dev orchestrator, parallel branches, run history with outputs
- **Persistence**: Save / auto-save, export/import JSON, Marketing Kit template
- **Auth**: Clerk; user-scoped workflows and runs

## Prerequisites

- Node.js 18+
- PostgreSQL (e.g. [Neon](https://neon.tech))
- [Clerk](https://clerk.com) app
- [Trigger.dev](https://trigger.dev) project
- [Google AI](https://aistudio.google.com/apikey) (Gemini API key)

## Environment

Copy `.env.example` to `.env` and set:

| Variable | Required | Description |
|----------|----------|-------------|
| `DATABASE_URL` | Yes | PostgreSQL connection string (e.g. Neon) |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | Yes | Clerk publishable key |
| `CLERK_SECRET_KEY` | Yes | Clerk secret key |
| `GEMINI_API_KEY` | Yes | Google Gemini API key (for LLM node) |
| `TRANSLOADIT_KEY` | Yes | Transloadit key (for future uploads) |
| `TRANSLOADIT_SECRET` | Yes | Transloadit secret |
| `TRIGGER_SECRET_KEY` | Yes | Trigger.dev dev secret (starts with `tr_dev_`) |
| `TRIGGER_PROJECT_REF` | Yes | Trigger.dev project ref (e.g. `proj_xxx`) |

## Local development

1. **Install and DB**

   ```bash
   npm install
   npx prisma migrate dev
   npm run db:seed
   ```

2. **Run Next.js**

   ```bash
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000). Sign in with Clerk, then go to **Workflows**.

3. **Run Trigger.dev** (for workflow execution)

   In a second terminal:

   ```bash
   npm run dev:trigger
   ```

   Leave it running so that **Run** in the builder triggers tasks (orchestrator, LLM, crop, extract frame).

## Deployment

### 1. Database

- Use a hosted Postgres (Neon, Supabase, Railway).
- Set `DATABASE_URL` in your deployment env.
- Run migrations on deploy or once: `npx prisma migrate deploy`.

### 2. Vercel (Next.js)

- Import the repo in [Vercel](https://vercel.com).
- Add all env vars from `.env.example` (use production Clerk keys for production).
- Deploy. The app will use `DATABASE_URL` and Trigger.dev from env.

### 3. Trigger.dev

- Deploy tasks so runs execute in the cloud:

  ```bash
  npx trigger.dev@latest deploy
  ```

- In production, set `TRIGGER_SECRET_KEY` to your **production** Trigger secret (not `tr_dev_`).
- Set `TRIGGER_PROJECT_REF` to your project ref.

### 4. Clerk

- Create a production Clerk application and set production keys in Vercel.
- Configure allowed redirect URLs for your production domain.

## Scripts

| Script | Description |
|--------|-------------|
| `npm run dev` | Next.js dev server |
| `npm run dev:trigger` | Trigger.dev dev server (run workflows locally) |
| `npm run build` | Next.js production build |
| `npm run db:seed` | Seed demo user + Marketing Kit workflow |
| `npm run prisma:migrate` | Run Prisma migrations |

## Project structure

- `src/app/(app)/workflows` — Workflow list and builder pages + actions
- `src/modules/workflow` — Canvas, nodes, store, types
- `src/modules/execution` — DAG validation
- `trigger/` — Trigger.dev tasks (orchestrator, LLM, crop, extract frame)
- `prisma/` — Schema, migrations, seed

## License

Private / use as needed.
