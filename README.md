# ContextBridge — Cross-AI Conversation Continuity Platform

ContextBridge lets you capture ongoing AI conversations from **ChatGPT**, **Google Gemini**, **Claude**, **Microsoft Copilot**, **Perplexity**, **DeepSeek** and **Grok** (plus best-effort support for Poe, Mistral and HuggingChat), package them into structured **Context Capsules**, and transfer them to another AI platform without losing your original transcript, code snippets, requirements, or stopping point.

## Architecture

- `packages/shared` (`@contextbridge/shared`): Core TypeScript domain contracts, JSON import/export validation, 12-section rule-based Context Capsule Engine (`generateStructuredSummary`), continuation prompt builder (`buildContinuationPrompt`), and Markdown exporter (`exportCapsuleToMarkdown`).
- `apps/dashboard` (`@contextbridge/dashboard`): React + TypeScript + Vite + Tailwind CSS + shadcn/ui + Zustand web dashboard with local-first IndexedDB storage, search/platform filters, summary/continuation editor, preserved transcript viewer, JSON/Markdown export, and optional FastAPI + Supabase cloud sync.
- `apps/extension` (`@contextbridge/extension`): Chrome Extension Manifest V3 with one isolated adapter per site (`src/content/adapters/`), full-chat capture with an integrity report, best-effort usage-limit detection, storage per profile (kept until deleted; without a profile, erased when the browser closes), a two-way link with the dashboard, and user-controlled prompt insertion (**never auto-submits**).
- `backend/`: Python + FastAPI + Pydantic + Supabase REST API and PostgreSQL Row Level Security schema (`backend/supabase/schema.sql`).

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how the parts work together and [docs/AUDIT_AND_ROADMAP.md](docs/AUDIT_AND_ROADMAP.md) for the audit, known limits and next phases.

## Getting Started

### 1. Install Dependencies & Build
```bash
npm install
npm run build
```

### 2. Run the Web Dashboard
```bash
npm run dev:dashboard
```
Open `http://localhost:5173` in your browser.

### 3. Load the Chrome Extension
1. Run `npm run build:extension` (included in `npm run build`).
2. Open `chrome://extensions` in Chrome.
3. Enable **Developer mode**.
4. Click **Load unpacked** and select `apps/extension/dist`.

### 4. Optional: Run the FastAPI + Supabase Backend
1. In the Supabase SQL editor, run `backend/supabase/schema.sql`, then `backend/supabase/migrations/0002_working_sync.sql`. If you ran `schema.sql` before, run only the migration.
2. Copy `backend/.env.example` to `backend/.env` and set `SUPABASE_URL` and `SUPABASE_ANON_KEY`.
3. Install Python dependencies and start Uvicorn:
   ```bash
   python -m venv backend/.venv
   backend/.venv/Scripts/python.exe -m pip install -r backend/requirements.txt
   cd backend
   .venv/Scripts/python.exe -m uvicorn app.main:app --reload --port 8000
   ```

## Deploy

1. **Dashboard (Vercel):** import the repository at vercel.com/new and keep the root directory as it is; `vercel.json` has the build settings. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as environment variables.
2. **Google sign-in:** add the dashboard's address to Supabase (Authentication, URL Configuration, Redirect URLs) and to the Google client's authorised JavaScript origins.
3. **Extension:** put `VITE_DASHBOARD_URL=https://your-dashboard.vercel.app` in `apps/extension/.env.production` and run `npm run build:extension`. The extension then talks to that address only.
4. **Cloud sync (optional, Render):** create a Blueprint from `render.yaml`, then set `VITE_API_URL` in Vercel to its address and redeploy.

## Verification

Run all TypeScript builds, typechecks, and unit/integration tests:
```bash
npm run build
npm run typecheck
npm run test
```

Run the end-to-end test (real browser, local copies of the AI pages):
```bash
npx playwright install chromium
VITE_DASHBOARD_URL=http://localhost:5173 npm run build:extension
npm run test:e2e
```

Run backend FastAPI tests:
```bash
$env:PYTHONPATH="backend"
backend/.venv/Scripts/python.exe -m pip install -r backend/requirements-dev.txt
backend/.venv/Scripts/python.exe -m pytest backend/tests -v
```
